// Nimbus lab mock of the ServiceNow device API (docs/03-api-contract.md).
// Lab only: listens on loopback, holds fake secrets, never deploy it anywhere.
// Usage: node server.js --pfx <file> --passphrase-file <file> --state-dir <dir>
//        [--port 8787] [--public-base https://10.0.2.2:8787] [--engine-dir <repo>/engine]
//        [--claim-minutes 15] [--windows-json <file>] [--branding-dir <dir>]
//        [--variables-json <file>] [--driver-pack-json <file>]
// --variables-json: ServiceNow's global task sequence variables (NimbusCompanyName and so on).
// --driver-pack-json: the lab driver pack (lab/New-NimbusLabDriverPack.ps1).
// --server-secret-file: the lab client secret of the stand-in Microsoft Entra app registration
//   (Nimbus Server's Azure sign-in tests). Lab only.
// --windows-json: {"url": "https://...esd", "sha1" or "sha256": "...", "imageName": "Windows 11 Enterprise",
//   "cacheFile": "<optional local copy>"}. With a cacheFile, VMs download it from this mock (same
//   hash) instead of from Microsoft: a lab-only cache to save bandwidth, never part of the product.
'use strict';

const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const args = parseArgs(process.argv.slice(2));
const cfg = {
  host: args.host || '127.0.0.1',
  port: Number(args.port || 8787),
  pfx: required('pfx'),
  passphrase: fs.readFileSync(required('passphrase-file'), 'utf8').trim(),
  // Without --public-base, URLs follow the Host the device used: 10.0.2.2 from a VirtualBox
  // NAT guest, 127.0.0.1 from a simulation on this machine.
  publicBase: args['public-base'] ? args['public-base'].replace(/\/$/, '') : null,
  engineDir: path.resolve(args['engine-dir'] || path.join(__dirname, '..', '..', 'engine')),
  stateDir: path.resolve(required('state-dir')),
  claimMinutes: Number(args['claim-minutes'] || 15),
  windows: args['windows-json'] ? readJsonFile(args['windows-json']) : null,
  // lockscreen.jpg and wallpaper.jpg for the branding step (lab/New-NimbusLabBranding.ps1).
  brandingDir: args['branding-dir'] || null,
  globalVariables: args['variables-json'] ? readJsonFile(args['variables-json']) : {},
  driverPack: args['driver-pack-json'] ? readJsonFile(args['driver-pack-json']) : null,
  // Real OEM packs for VMs that pretend to be a Lenovo or Dell model (lab/New-NimbusLabOemPacks.ps1).
  oemPacks: args['oem-packs-json'] ? [].concat(readJsonFile(args['oem-packs-json'])) : [],
  // Windows releases a sequence can pick with OSDWindowsRelease (lab/New-NimbusLabWindowsReleases.ps1).
  windowsReleases: args['windows-releases-json'] ? readJsonFile(args['windows-releases-json']) : {},
  scriptsDir: path.join(__dirname, '..', 'scripts'),
  serverClientSecret: args['server-secret-file'] ? fs.readFileSync(args['server-secret-file'], 'utf8').trim() : null,
};
const API = '/api/nimbus/v1/';
const LAB_SIG = 'lab';
const CODE_ALPHABET = 'ACDEFGHJKMNPQRTUVWXY34679'; // no 0/O, 1/I/L, 2/Z, 5/S, 8/B
const LAB_TECH = 'Lab Tech';

fs.mkdirSync(path.join(cfg.stateDir, 'blobs'), { recursive: true });
const jobs = new Map();
const claims = new Map();
// Lab faults, to test the device's failover (docs/05-servicenow-down.md): 'down' answers every API
// call with 503, 'webpage' with a 200 HTML page (a hibernating or maintenance instance), 'reject'
// with 403. apiHits counts API calls, so a test can tell which service a device used.
let fault = 'none';
let apiHits = 0;
// Lab setting: the oldest boot image ServiceNow still serves (contract: hello answers 426
// boot_image_outdated below it). Empty: no minimum.
let minBootImageVersion = '';
const olderThan = (a, b) => {
  const pa = String(a || '0').split('.').map(Number); const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0); }
  return false;
};
// Download tests that already cut their connection once (see /lab/media/test).
const droppedDownloads = new Set();
const FAULTS = new Set(['none', 'down', 'webpage', 'reject', 'throttle']);

// ---------- helpers ----------
function parseArgs(list) {
  const out = {};
  for (let i = 0; i < list.length; i++) {
    if (list[i].startsWith('--')) {
      out[list[i].slice(2)] = list[i + 1];
      i++;
    }
  }
  return out;
}
// Windows PowerShell 5.1 writes UTF-8 with a byte order mark, which JSON.parse rejects.
function readJsonFile(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
}
function required(name) {
  if (!args[name]) { console.error(`missing --${name}`); process.exit(2); }
  return args[name];
}
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
const now = () => new Date();
const iso = (d) => d.toISOString();
const sameSecret = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

function send(res, status, body, wrap) {
  const payload = JSON.stringify(wrap ? { result: body } : body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(payload);
}

function readBody(req, limit = 10 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new ApiError(413, 'too_large', 'Body too large')); req.destroy(); }
      else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req);
  if (!buf.length) return {};
  try { return JSON.parse(buf.toString('utf8')); }
  catch { throw new ApiError(400, 'bad_request', 'Body is not valid JSON'); }
}

function baseFor(req) {
  if (cfg.publicBase) return cfg.publicBase;
  const host = String(req.headers.host || '');
  if (!/^[\w.-]+(:\d+)?$/.test(host)) throw new ApiError(400, 'bad_request', 'Bad Host header');
  return `https://${host}`;
}

function bearer(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7) : '';
}

function saveState() {
  fs.writeFileSync(path.join(cfg.stateDir, 'jobs.json'), JSON.stringify([...jobs.values()].map(publicJob), null, 2));
}

function publicJob(j) {
  // Never expose tokens or secrets.
  return {
    jobId: j.jobId, jobNumber: j.jobNumber, serial: j.serial, state: j.state, deviceName: j.deviceName, source: j.source,
    assignedBy: j.assignedBy, created: j.created, started: j.started, hello: j.hello,
    eventCount: j.events.length, lastEvent: j.events[j.events.length - 1] || null,
  };
}

// ---------- engine media ----------
// engine.json "sources" maps a path prefix to a folder beside the engine ("Splash/" is boot/splash).
function engineSource(spec, p) {
  const prefix = Object.keys(spec.sources || {}).find((k) => p.startsWith(k));
  return path.join(cfg.engineDir, prefix ? spec.sources[prefix] + p.slice(prefix.length) : p);
}

function engineManifest() {
  const spec = readJsonFile(path.join(cfg.engineDir, 'engine.json'));
  const files = spec.files.map((p) => {
    const data = fs.readFileSync(engineSource(spec, p));
    return { path: p, sha256: sha256(data), size: data.length };
  });
  const text = JSON.stringify({ version: spec.version, entry: spec.entry, bootstrap: spec.bootstrap, files }, null, 2);
  return { version: spec.version, text, sha256: sha256(Buffer.from(text, 'utf8')) };
}

// ---------- jobs, assignments, claims ----------
function defaultSteps() {
  return [
    { id: 's1', type: 'facts', name: 'Collect device facts', params: {}, continueOnError: false },
    { id: 's2', type: 'wait', name: 'Lab pause', params: { seconds: 2 }, continueOnError: false },
    { id: 's3', type: 'secret-check', name: 'Fetch LocalAdmin default', params: { name: 'localadmin' }, continueOnError: false },
    { id: 's4', type: 'log-upload', name: 'Upload logs', params: {}, continueOnError: true },
  ];
}

// The lab task sequence's own variables (a real one gets them from ServiceNow's sequence record).
const LAB_REMOVED_APPS = ['Microsoft.BingNews', 'Microsoft.BingWeather', 'Microsoft.GamingApp', 'Microsoft.Xbox*',
  'Microsoft.MicrosoftSolitaireCollection', 'Microsoft.ZuneMusic', 'Microsoft.GetHelp', 'Clipchamp.Clipchamp'];
function imagingVariables(job) {
  return {
    OSDTimeZone: 'Eastern Standard Time', OSDUILanguage: 'en-US', OSDInputLocale: '0409:00000409', OSDWindowsRelease: '24H2',
    NimbusRestartDelaySeconds: 3, NimbusReadyCountdownSeconds: 10,
    LabMarker: `nimbus-lab-${job.jobNumber}`, LabRemovedApps: LAB_REMOVED_APPS.join(';'),
    LabDriverInf: oemPackFor(job) ? '' : (cfg.driverPack ? cfg.driverPack.inf : ''),
    // Lab VMs have no Lenovo or Dell BIOS, even when they pretend to be one.
    LabVirtual: String(job.serial).startsWith('NIMTEST') ? 'yes' : '',
  };
}

// The Entra skeleton in a VM: wipe, apply Windows, first boot, ready gate, with every choice from
// the task sequence: variables in params, a condition (BIOS on Lenovo and Dell only, so skipped in
// a VM), offline registry, built-in apps removed, and a lab script that checks it all landed.
function imagingSteps() {
  return [
    { id: 's1', type: 'facts', name: 'Collect device facts', params: {}, continueOnError: false },
    { id: 's2', type: 'partition', name: 'Partition the disk', params: {}, continueOnError: false },
    { id: 's3', type: 'windows-apply', name: 'Apply Windows', params: {}, continueOnError: false },
    { id: 's3a', type: 'appx-remove', name: 'Remove built-in apps', params: { packages: LAB_REMOVED_APPS }, continueOnError: false },
    { id: 's4', type: 'drivers', name: 'Add drivers', params: {}, continueOnError: false },
    { id: 's4a', type: 'bios-settings', name: 'BIOS settings', when: [{ var: 'Vendor', in: ['lenovo', 'dell'] }, { var: 'LabVirtual', exists: false }],
      params: { lenovo: { loadDefaults: true, settings: { SecureBoot: 'Enable' } } }, continueOnError: false },
    { id: 's5', type: 'unattend', name: 'Name and language', continueOnError: false,
      params: { language: '{{OSDUILanguage}}', inputLocale: '{{OSDInputLocale}}', timeZone: '{{OSDTimeZone}}' } },
    { id: 's5a', type: 'registry', name: 'Lab registry settings', title: 'Applying company settings', detail: 'Writing the task sequence settings into Windows', continueOnError: false,
      params: { values: [
        { key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent', name: 'DisableWindowsConsumerFeatures', type: 'DWord', value: 1 },
        { key: 'HKLM\\SOFTWARE\\Nimbus\\Lab', name: 'Marker', value: '{{LabMarker}}' },
        { key: 'HKLM\\SOFTWARE\\Nimbus\\Lab', name: 'JobNumber', value: '{{JobNumber}}' },
        { key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\NimbusLab', name: 'Marker', value: '{{LabMarker}}' },
        { key: 'HKDU\\Software\\Nimbus\\Lab', name: 'Marker', value: '{{LabMarker}}' },
      ] } },
    { id: 's6', type: 'stage-firstboot', name: 'Stage first boot', params: {}, continueOnError: false },
    { id: 's7', type: 'restart', name: 'Restart into Windows', params: {}, continueOnError: false },
    // Driver packs staged in the boot image (extractIn: windows) are installed here; otherwise a no-op.
    { id: 's7a', type: 'drivers', phase: 'firstboot', name: 'Install staged drivers', rail: 3, params: {}, continueOnError: false },
    // A restart in the middle of first boot, so every lab run proves the job carries on after one.
    { id: 's7b', type: 'restart', phase: 'firstboot', name: 'Restart to finish drivers', title: 'Restarting to finish the drivers', detail: 'Setup continues by itself after the restart', weight: 4, rail: 3, params: {}, continueOnError: false },
    { id: 's8', type: 'local-admin', phase: 'firstboot', name: 'Set the local admin', params: { account: 'LocalAdmin', secret: 'localadmin' }, continueOnError: false },
    // Filled in per plan from --branding-dir (URLs follow the device's host); left out without it.
    ...(cfg.brandingDir ? [{ id: 's9', type: 'branding', phase: 'firstboot', name: 'Lock screen and wallpaper', params: {}, continueOnError: false }] : []),
    { id: 's10', type: 'sign-in-screen', phase: 'firstboot', name: 'Blank sign-in screen', params: { hideLastUser: true }, continueOnError: false },
    { id: 's10a', type: 'run-script', phase: 'firstboot', name: 'Lab image check', title: 'Checking the new Windows', detail: 'Making sure every task sequence setting is in place', continueOnError: false,
      params: { script: 'lab:Test-NimbusLabImage.ps1', arguments: { Marker: '{{LabMarker}}', TimeZone: '{{OSDTimeZone}}', DriverInf: '{{LabDriverInf|}}', RemovedApps: '{{LabRemovedApps}}' } } },
    { id: 's11', type: 'gate', phase: 'firstboot', name: 'Ready gate', params: {}, continueOnError: false },
    { id: 's12', type: 'log-upload', phase: 'firstboot', name: 'Upload logs', params: {}, continueOnError: true },
  ];
}

// Lab scripts (lab/scripts) are served like Blob files; "lab:<name>" in a step becomes url + sha256.
function scriptRef(name, base) {
  const file = path.join(cfg.scriptsDir, name);
  return { url: `${base}/lab/media/scripts/${encodeURIComponent(name)}?sig=${LAB_SIG}`, sha256: sha256(fs.readFileSync(file)) };
}
// As ServiceNow will: the pack for the device's maker and model (from its hello), else none.
function oemPackFor(job) {
  const f = job.hello || {};
  const maker = String(f.manufacturer || '').toLowerCase();
  return cfg.oemPacks.find((p) => maker.startsWith(String(p.manufacturer).toLowerCase()) && (p.products || []).includes(String(f.model || ''))) || null;
}
function driverPackFor(base, job) {
  const oem = oemPackFor(job);
  if (oem) return { name: oem.name, url: oem.url, sha256: oem.sha256, format: oem.format, extractArgs: oem.extractArgs || null, extractIn: oem.extractIn || 'winpe' };
  const d = cfg.driverPack;
  if (!d || !d.file || !fs.existsSync(d.file)) return null;
  return { name: d.name, url: `${base}/lab/media/drivers/${path.basename(d.file)}?sig=${LAB_SIG}`, sha256: sha256(fs.readFileSync(d.file)), format: d.format || 'zip', extractArgs: null };
}
function stepsFor(job, base) {
  return job.steps.map((st) => {
    if (st.type === 'branding' && !Object.keys(st.params || {}).length) return { ...st, params: brandingFor(base) };
    if (st.type === 'run-script' && typeof (st.params || {}).script === 'string' && st.params.script.startsWith('lab:')) {
      return { ...st, params: { ...st.params, script: scriptRef(st.params.script.slice(4), base) } };
    }
    return st;
  });
}

const BRANDING_FILES = { lockScreen: 'lockscreen.jpg', wallpaper: 'wallpaper.jpg' };
function brandingFor(base) {
  const params = {};
  for (const [key, name] of Object.entries(BRANDING_FILES)) {
    const file = cfg.brandingDir && path.join(cfg.brandingDir, name);
    if (!file || !fs.existsSync(file)) continue;
    params[key] = { url: `${base}/lab/media/branding/${name}?sig=${LAB_SIG}`, sha256: sha256(fs.readFileSync(file)) };
  }
  return params;
}

// The device's ready check: one item per step that must finish before sign-in, in ServiceNow's
// words. The keys are the engine's gate keys (engine/Invoke-NimbusEngine.ps1, StepText).
const GATE_ITEMS = {
  'windows-apply': { key: 'windows', text: 'Windows installed' },
  'drivers': { key: 'drivers', text: 'Drivers' },
  'bios-settings': { key: 'bios', text: 'BIOS settings' },
  'provisioning-package': { key: 'joined', text: 'Joined to Microsoft Entra' },
  'local-admin': { key: 'admin', text: 'Local administrator' },
  'branding': { key: 'branding', text: 'Lock screen and wallpaper' },
};
function gateFor(steps, windows) {
  // One row per check: a sequence may have a step type twice (drivers in the boot image and at first boot).
  const seen = new Set();
  return steps.map((s) => GATE_ITEMS[s.type]).filter((g) => g && !seen.has(g.key) && seen.add(g.key))
    .map((g) => (g.key === 'windows' ? { ...g, detail: windows.imageName } : { ...g }));
}

function newJob(serial, opts, source, state) {
  const imaging = opts.sequence === 'imaging';
  if (imaging && !cfg.windows) throw new ApiError(400, 'bad_request', 'The imaging sequence needs the mock started with --windows-json');
  // As ServiceNow will: a job is never saved for a release with no approved build (a typo must not
  // quietly image the default release).
  const release = imaging && ((opts.variables && opts.variables.OSDWindowsRelease) || cfg.globalVariables.OSDWindowsRelease);
  if (release && Object.keys(cfg.windowsReleases).length && !cfg.windowsReleases[release]) {
    throw new ApiError(400, 'bad_request', `No approved Windows build for release ${release}`);
  }
  const job = {
    jobId: crypto.randomUUID(),
    // The number people see (splash, ServiceNow list), like a ServiceNow task number.
    jobNumber: `IMG${String(1042 + jobs.size).padStart(7, '0')}`,
    serial: String(serial),
    deviceName: opts.deviceName || `LAB-L${String(serial).slice(-10)}`,
    sequence: imaging ? 'Lab Entra skeleton' : (opts.sequence || 'Lab skeleton'),
    steps: opts.steps || (imaging ? imagingSteps() : defaultSteps()),
    imaging,
    // The job's own variables (a tech's choices in ServiceNow); they override the sequence's.
    variables: opts.variables || {},
    finish: opts.finish || 'entra',
    countdownSeconds: Number.isInteger(opts.countdownSeconds) ? opts.countdownSeconds : 30,
    assignedBy: opts.by || LAB_TECH,
    source, state,
    secrets: { localadmin: 'Lab-Only-' + crypto.randomBytes(6).toString('hex') },
    released: new Set(), events: [], seqs: new Set(), control: 'none',
    created: iso(now()), started: null, hello: null, token: null, tokenExpires: null,
  };
  jobs.set(job.jobId, job);
  return job;
}

function issueJobToken(job, hello) {
  job.token = crypto.randomBytes(32).toString('hex');
  job.tokenExpires = new Date(Date.now() + 4 * 3600000);
  job.state = 'Starting';
  job.started = iso(now());
  if (hello) job.hello = hello;
  saveState();
  return { jobId: job.jobId, jobToken: job.token, expiresAt: iso(job.tokenExpires) };
}

function assign(body) {
  if (!body.serial) throw new ApiError(400, 'bad_request', 'serial is required');
  for (const j of jobs.values()) {
    if (j.serial === String(body.serial) && j.state === 'Assigned') j.state = 'Cancelled';
  }
  const job = newJob(body.serial, body, 'assignment', 'Assigned');
  saveState();
  return { jobId: job.jobId, serial: job.serial, deviceName: job.deviceName };
}

function newClaimCode() {
  let raw = '';
  for (let i = 0; i < 6; i++) raw += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  return raw;
}
const normalizeCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function hello(body, req) {
  for (const f of ['serial', 'mode']) {
    if (!body[f]) throw new ApiError(400, 'bad_request', `${f} is required`);
  }
  if (body.mode === 'remote') throw new ApiError(400, 'bad_request', 'Remote boots are not in the lab mock yet');
  if (body.mode !== 'walkup') throw new ApiError(400, 'bad_request', 'mode must be walkup or remote');
  const serial = String(body.serial);
  if (minBootImageVersion && olderThan(body.bootImageVersion, minBootImageVersion)) {
    throw new ApiError(426, 'boot_image_outdated', `Boot image ${body.bootImageVersion || 'unknown'} is older than ${minBootImageVersion}; update the boot media`);
  }
  const facts = {
    time: iso(now()), manufacturer: body.manufacturer || null, model: body.model || null,
    chassisTypes: body.chassisTypes || [], network: body.network || null, bootImageVersion: body.bootImageVersion || null,
  };

  // Contract draft 3: a second hello for a serial whose job is already running revokes that job's
  // token and stops it in Needs attention (two devices claim one serial); this hello gets a code.
  for (const j of jobs.values()) {
    if (j.serial === serial && (j.state === 'Starting' || j.state === 'Imaging') && j.token) {
      j.token = null;
      j.state = 'Needs attention';
      j.events.push({ seq: -1, time: iso(now()), received: iso(now()), phase: 'boot', step: null, status: 'info', percent: null,
        message: 'A second hello for this serial while the job was running: token revoked, job stopped', data: {} });
      saveState();
    }
  }
  // A placeholder serial (serialQuality 'junk', e.g. 'To be filled by O.E.M.') is no identity:
  // never hand an assignment over by it; the device gets a claim code like any unknown device.
  const junkSerial = body.serialQuality === 'junk';
  const assigned = junkSerial ? null : [...jobs.values()].find((j) => j.serial === serial && j.state === 'Assigned');
  if (assigned) {
    return {
      status: 'assigned', ...issueJobToken(assigned, facts), variables: cfg.globalVariables,
      assignment: { sequence: assigned.sequence, deviceName: assigned.deviceName, jobNumber: assigned.jobNumber,
        assignedBy: assigned.assignedBy, countdownSeconds: assigned.countdownSeconds },
    };
  }

  // One open claim per serial: a new hello replaces the old code.
  for (const c of claims.values()) if (c.serial === serial && !c.jobId) c.expires = new Date(0);
  let raw;
  do { raw = newClaimCode(); } while (claims.has(raw));
  const claimToken = crypto.randomBytes(32).toString('hex');
  const claim = { code: raw, serial, facts, tokenHash: sha256(claimToken), created: iso(now()),
    expires: new Date(Date.now() + cfg.claimMinutes * 60000), jobId: null, claimedBy: null, handedOver: false };
  claims.set(raw, claim);
  const display = `${raw.slice(0, 3)}-${raw.slice(3)}`;
  return {
    status: 'claim', claimCode: display, claimToken, variables: cfg.globalVariables,
    claimUrl: `${baseFor(req)}/lab/claim?code=${raw}`, expiresAt: iso(claim.expires),
    expiresInSeconds: Math.round((claim.expires - now()) / 1000), pollSeconds: 3,
    // The Current engine, as plan.engine: a stick with an older bootstrap fetches the engine's (handoff 2026-10-09 22:40).
    engine: engineRef(baseFor(req)),
  };
}

function engineRef(base) {
  const m = engineManifest();
  return { version: m.version, manifestUrl: `${base}/lab/media/engine/${m.version}/manifest.json?sig=${LAB_SIG}`, manifestSha256: m.sha256 };
}

function pollClaim(code, req) {
  const claim = claims.get(normalizeCode(code));
  if (!claim) throw new ApiError(404, 'not_found', 'No such claim code');
  const token = bearer(req);
  if (!token || !sameSecret(sha256(token), claim.tokenHash)) throw new ApiError(401, 'unauthorized', 'Wrong claim token');
  if (claim.handedOver || claim.expires < now()) throw new ApiError(410, 'expired', 'Claim code expired or used; say hello again');
  if (!claim.jobId) return { status: 'waiting', expiresAt: iso(claim.expires) };
  const job = jobs.get(claim.jobId);
  claim.handedOver = true;
  return {
    status: 'claimed', ...issueJobToken(job, claim.facts), variables: cfg.globalVariables,
    assignment: { sequence: job.sequence, deviceName: job.deviceName, jobNumber: job.jobNumber, claimedBy: claim.claimedBy, countdownSeconds: 0 },
  };
}

function labClaim(code, body) {
  const claim = claims.get(normalizeCode(code));
  if (!claim || claim.expires < now() || claim.jobId) throw new ApiError(404, 'not_found', 'No open claim with that code');
  const job = newJob(claim.serial, { ...body, countdownSeconds: 0 }, 'claim', 'Claimed');
  claim.jobId = job.jobId;
  claim.claimedBy = body.by || LAB_TECH;
  saveState();
  return { jobId: job.jobId, serial: job.serial, deviceName: job.deviceName };
}

function authJob(req, jobId) {
  const job = jobs.get(jobId);
  const token = bearer(req);
  if (!job || !job.token || !token || job.tokenExpires < now() || !sameSecret(token, job.token)) {
    throw new ApiError(401, 'unauthorized', 'Missing or invalid job token');
  }
  return job;
}

// As ServiceNow will: the sequence's release (its latest approved build) to a download and its hash.
function windowsFor(base, release) {
  const w = (release && cfg.windowsReleases[release]) || cfg.windows;
  const out = { build: (w && w.build) || '26100', release: (w && w.release) || '24H2', edition: 'Enterprise', language: 'en-us', activation: 'Volume',
    imageName: (w && w.imageName) || 'Windows 11 Enterprise', url: null, sha256: null, sha1: null };
  if (!w) return out;
  out.sha256 = w.sha256 || null;
  out.sha1 = w.sha1 || null;
  const cached = w.cacheFile && fs.existsSync(w.cacheFile);
  out.url = cached ? `${base}/lab/media/windows/${path.basename(w.cacheFile)}?sig=${LAB_SIG}` : w.url;
  return out;
}

function plan(job, base) {
  const m = engineManifest();
  const variables = { ...cfg.globalVariables, ...(job.imaging ? imagingVariables(job) : {}), ...job.variables };
  const windows = windowsFor(base, job.imaging ? variables.OSDWindowsRelease : null);
  return {
    jobId: job.jobId, jobNumber: job.jobNumber, state: job.state,
    device: { serial: job.serial, name: job.deviceName },
    sequence: { id: 'lab-seq-1', name: job.sequence, version: 1 },
    finish: job.finish,
    windows,
    driverPack: job.imaging ? driverPackFor(base, job) : null,
    // Task sequence variables, merged as ServiceNow will: global, then the sequence's, then the job's.
    variables,
    // For the splash's Needs attention QR: where IT opens this job (a short link in ServiceNow).
    links: { job: `${base}/lab/job/${job.jobId}` },
    // Elapsed time on the splash: devices work out their clock offset from serverTime, because
    // WinPE and Windows read the hardware clock in different time zones.
    startedAt: job.started, serverTime: iso(now()),
    engine: { version: m.version,
      manifestUrl: `${base}/lab/media/engine/${m.version}/manifest.json?sig=${LAB_SIG}`,
      manifestSha256: m.sha256 },
    steps: stepsFor(job, base),
    gate: gateFor(job.steps, windows),
  };
}

const STATUSES = new Set(['started', 'progress', 'succeeded', 'failed', 'skipped', 'cancelled', 'info']);
const PHASES = new Set(['boot', 'engine', 'firstboot', 'agent']);

function addEvent(job, body) {
  if (!Number.isInteger(body.seq) || body.seq < 0) throw new ApiError(400, 'bad_request', 'seq must be a non-negative integer');
  if (!PHASES.has(body.phase)) throw new ApiError(400, 'bad_request', 'unknown phase');
  if (!STATUSES.has(body.status)) throw new ApiError(400, 'bad_request', 'unknown status');
  if (!job.seqs.has(body.seq)) {
    job.seqs.add(body.seq);
    const ev = { seq: body.seq, time: body.time || iso(now()), received: iso(now()), phase: body.phase,
      step: body.step || null, status: body.status,
      percent: typeof body.percent === 'number' ? body.percent : null,
      message: String(body.message || '').slice(0, 2000), data: body.data || {} };
    job.events.push(ev);
    fs.appendFileSync(path.join(cfg.stateDir, `events-${job.jobId}.jsonl`), JSON.stringify(ev) + '\n');
    console.log(`[event] ${job.serial} #${ev.seq} ${ev.phase}/${ev.step || '-'} ${ev.status} ${ev.percent ?? ''} ${ev.message}`);
    if (ev.phase === 'boot' && ev.step === null && ev.status === 'started') job.state = 'Imaging';
    if (ev.phase === 'boot' && ev.status === 'cancelled') { job.state = 'Cancelled'; job.token = null; }
    if (ev.phase === 'engine' && ev.step === null && ev.status === 'succeeded') job.state = 'Done (lab)';
    if (ev.status === 'failed' && ev.step === null) job.state = 'Needs attention';
    saveState();
  }
  return { ok: true, control: job.control };
}

function releaseSecret(job, name) {
  if (!(name in job.secrets)) throw new ApiError(404, 'unknown_secret', 'No such secret for this job');
  if (job.released.has(name)) throw new ApiError(410, 'already_released', 'Secret already released for this job');
  job.released.add(name);
  return { name, value: job.secrets[name] };
}

// ---------- Azure sign-in stand-ins (Nimbus Server tests) ----------
// Nimbus Server never talks to ServiceNow: it reads signed requests from a Blob container
// (docs/03-api-contract.md). These only stand in for Microsoft Entra and a managed identity.
function labJwt(tenant, appId) {
  // Shaped like a Microsoft Entra token for Azure Storage; Azurite (--oauth basic) checks the
  // audience, issuer and times, not the signature. Lab only.
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const t = Math.floor(Date.now() / 1000);
  return [b64({ alg: 'RS256', typ: 'JWT' }), b64({ aud: 'https://storage.azure.com', iss: `https://sts.windows.net/${tenant}/`,
    iat: t - 60, nbf: t - 60, exp: t + 3600, oid: crypto.randomUUID(), tid: tenant, appid: appId }), crypto.randomBytes(32).toString('base64url')].join('.');
}
async function readForm(req) {
  return Object.fromEntries(new URLSearchParams((await readBody(req, 16 * 1024)).toString('utf8')));
}

// ---------- routing ----------
async function route(req, res) {
  const url = new URL(req.url, 'https://localhost');
  const p = url.pathname;
  const m = (re) => p.match(re);
  let r;

  if (req.method === 'GET' && p === '/lab/health') return send(res, 200, { ok: true });
  if (req.method === 'GET' && p === '/lab/stats') return send(res, 200, { apiHits, fault });
  if (req.method === 'POST' && p === '/lab/settings') {
    const b = await readJson(req);
    if ('minBootImageVersion' in b) minBootImageVersion = String(b.minBootImageVersion || '');
    return send(res, 200, { minBootImageVersion });
  }
  if (req.method === 'POST' && p === '/lab/fault') {
    const mode = (await readJson(req)).mode || 'none';
    if (!FAULTS.has(mode)) throw new ApiError(400, 'bad_request', `fault must be one of ${[...FAULTS].join(', ')}`);
    fault = mode;
    return send(res, 200, { fault });
  }

  // Lab stand-ins for Microsoft Entra and a managed identity endpoint, which hand out
  // Azurite-shaped storage tokens (Nimbus Server's Azure sign-in tests).
  if (req.method === 'POST' && (r = m(/^\/lab\/entra\/([\w-]+)\/oauth2\/v2\.0\/token$/))) {
    const f = await readForm(req);
    if (f.client_id !== 'lab-storage-app' || !cfg.serverClientSecret || f.client_secret !== cfg.serverClientSecret || f.scope !== 'https://storage.azure.com/.default') {
      return send(res, 401, { error: 'invalid_client', error_description: 'AADSTS7000215: Invalid client secret provided.' });
    }
    return send(res, 200, { token_type: 'Bearer', expires_in: 3599, access_token: labJwt(r[1], f.client_id) });
  }
  if (req.method === 'GET' && p === '/lab/imds') {
    if (req.headers.metadata !== 'true' || url.searchParams.get('resource') !== 'https://storage.azure.com/') throw new ApiError(400, 'bad_request', 'Metadata header and resource required');
    return send(res, 200, { token_type: 'Bearer', expires_in: '3599', resource: 'https://storage.azure.com/', access_token: labJwt('lab-tenant', 'lab-managed-identity') });
  }

  // What a tech does in ServiceNow.
  if (req.method === 'POST' && p === '/lab/assignments') return send(res, 201, assign(await readJson(req)));
  if (req.method === 'GET' && p === '/lab/claims') {
    const serial = url.searchParams.get('serial');
    const open = [...claims.values()].filter((c) => (!serial || c.serial === serial) && !c.jobId && c.expires > now())
      .map((c) => ({ code: `${c.code.slice(0, 3)}-${c.code.slice(3)}`, serial: c.serial, created: c.created, expiresAt: iso(c.expires) }));
    return send(res, 200, open);
  }
  if (req.method === 'POST' && (r = m(/^\/lab\/claims\/([\w-]+)\/claim$/))) return send(res, 201, labClaim(r[1], await readJson(req)));
  if (req.method === 'GET' && (r = m(/^\/lab\/jobs\/([\w-]+)$/))) {
    const j = jobs.get(r[1]); if (!j) throw new ApiError(404, 'not_found', 'No such job');
    return send(res, 200, publicJob(j));
  }
  if (req.method === 'GET' && (r = m(/^\/lab\/jobs\/([\w-]+)\/events$/))) {
    const j = jobs.get(r[1]); if (!j) throw new ApiError(404, 'not_found', 'No such job');
    return send(res, 200, j.events);
  }
  if (req.method === 'POST' && (r = m(/^\/lab\/jobs\/([\w-]+)\/control$/))) {
    const j = jobs.get(r[1]); if (!j) throw new ApiError(404, 'not_found', 'No such job');
    j.control = (await readJson(req)).command || 'none';
    return send(res, 200, { ok: true, control: j.control });
  }

  // Engine media, served like a Blob container with a SAS query.
  if (req.method === 'GET' && (r = m(/^\/lab\/media\/engine\/([\w.-]+)\/(.+)$/))) {
    if (url.searchParams.get('sig') !== LAB_SIG) throw new ApiError(403, 'AuthenticationFailed', 'Missing SAS');
    const manifest = engineManifest();
    if (r[1] !== manifest.version) throw new ApiError(404, 'BlobNotFound', 'Unknown engine version');
    if (r[2] === 'manifest.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(manifest.text);
    }
    const listed = JSON.parse(manifest.text).files.find((f) => f.path === r[2]);
    if (!listed) throw new ApiError(404, 'BlobNotFound', 'Not in manifest');
    // With a length, as Blob storage sends it: downloads report progress from it.
    const data = fs.readFileSync(engineSource(readJsonFile(path.join(cfg.engineDir, 'engine.json')), listed.path));
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': data.length });
    return res.end(data);
  }

  // Lab branding images (see --branding-dir), with a length like Blob storage.
  r = p.match(/^\/lab\/media\/branding\/(lockscreen\.jpg|wallpaper\.jpg)$/);
  if (req.method === 'GET' && r) {
    if (url.searchParams.get('sig') !== LAB_SIG) throw new ApiError(403, 'AuthenticationFailed', 'Bad signature');
    const file = cfg.brandingDir && path.join(cfg.brandingDir, r[1]);
    if (!file || !fs.existsSync(file)) throw new ApiError(404, 'BlobNotFound', 'No such image');
    const data = fs.readFileSync(file);
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': data.length });
    return res.end(data);
  }

  // Lab scripts and the lab driver pack, with a length like Blob storage.
  r = p.match(/^\/lab\/media\/(scripts|drivers)\/([\w.%-]+)$/);
  if (req.method === 'GET' && r) {
    if (url.searchParams.get('sig') !== LAB_SIG) throw new ApiError(403, 'AuthenticationFailed', 'Bad signature');
    const name = decodeURIComponent(r[2]);
    const file = r[1] === 'scripts' ? path.join(cfg.scriptsDir, name) : (cfg.driverPack && path.basename(cfg.driverPack.file) === name ? cfg.driverPack.file : null);
    if (!file || name.includes('..') || !fs.existsSync(file)) throw new ApiError(404, 'BlobNotFound', 'No such file');
    const data = fs.readFileSync(file);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': data.length });
    return res.end(data);
  }

  // Download tests: N bytes of a fixed pattern (byte i is (i*31+7) % 251), with HTTP ranges as
  // Blob storage and Microsoft's ESD hosts serve them. ?drop=K cuts the connection after byte K,
  // once per ?key; ?norange=1 ignores Range like a host without range support. ?trickle=K slows to 1 KB a second
  // after byte K, once per ?key (NIMTEST-02, 2026-10-09: a Windows download sat at under 2% for 74 minutes).
  if ((req.method === 'GET' || req.method === 'HEAD') && (r = m(/^\/lab\/media\/test\/(\d+)$/))) {
    if (url.searchParams.get('sig') !== LAB_SIG) throw new ApiError(403, 'AuthenticationFailed', 'Missing SAS');
    const size = Math.min(Number(r[1]), 256 * 1024 * 1024);
    const ranged = url.searchParams.get('norange') !== '1';
    // Open (bytes=N-) and closed (bytes=N-M) ranges, as Blob storage serves them (parallel downloads use closed ones).
    const rm = ranged && /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    const start = rm ? Math.min(Number(rm[1]), size) : 0;
    const last = rm && rm[2] !== '' ? Math.min(Number(rm[2]), size - 1) : size - 1;
    // ?drop=K1,K2,...: each cut once per ?key, the first one inside this request's range (a line that drops again and again).
    let drop = 0;
    for (const d of String(url.searchParams.get('drop') || '').split(',').map(Number).filter((n) => n > 0)) {
      const dropKey = `${url.searchParams.get('key') || ''}:${d}`;
      if (req.method !== 'HEAD' && d > start && d <= last && !droppedDownloads.has(dropKey)) { drop = d; droppedDownloads.add(dropKey); break; }
    }
    const cut = drop > 0;
    const trickle = Number(url.searchParams.get('trickle') || 0);
    const trickleKey = `${url.searchParams.get('key') || ''}:t${trickle}`;
    const slow = req.method !== 'HEAD' && trickle > start && trickle <= last && !droppedDownloads.has(trickleKey);
    if (slow) droppedDownloads.add(trickleKey);
    // ?stall=K goes silent after byte K (the connection stays open, nothing more comes), once per ?key; ?refuse=K answers
    // 403 to every range that starts at or after byte K, as Blob storage does when a link has expired mid-download.
    const stall = Number(url.searchParams.get('stall') || 0);
    const stallKey = `${url.searchParams.get('key') || ''}:s${stall}`;
    const silent = req.method !== 'HEAD' && stall > start && stall <= last && !droppedDownloads.has(stallKey);
    if (silent) droppedDownloads.add(stallKey);
    const refuse = Number(url.searchParams.get('refuse') || 0);
    if (req.method !== 'HEAD' && refuse && rm && start >= refuse) throw new ApiError(403, 'AuthenticationFailed', 'Signature not valid in the specified time frame');
    // ?range416=K answers 416 (Range Not Satisfiable) once per ?key to the first range holding byte K, though it is inside the size
    // HEAD gave: Microsoft's ESD host did that to one piece in a network blip (IMG0001493, 2026-12-05).
    const r416 = Number(url.searchParams.get('range416') || 0);
    const r416Key = `${url.searchParams.get('key') || ''}:r416`;
    if (req.method !== 'HEAD' && r416 && rm && r416 >= start && r416 <= last && !droppedDownloads.has(r416Key)) {
      droppedDownloads.add(r416Key);
      res.writeHead(416, { 'Content-Range': `bytes */${size}`, 'Content-Length': 0 });
      return res.end();
    }
    const headers = { 'Content-Type': 'application/octet-stream', 'Content-Length': last + 1 - start };
    if (ranged) headers['Accept-Ranges'] = 'bytes';
    if (rm) headers['Content-Range'] = `bytes ${start}-${last}/${size}`;
    if (req.method === 'HEAD') { headers['Content-Length'] = size; res.writeHead(200, headers); return res.end(); }
    res.writeHead(rm ? 206 : 200, headers);
    const end = cut ? drop : last + 1;
    const chunk = 64 * 1024;
    for (let pos = start; pos < end; pos += chunk) {
      if (silent && pos >= stall) {
        // Nothing more on this connection; the socket is closed only when the client gives up on it.
        await new Promise((ok) => { res.socket.once('close', ok); setTimeout(ok, 120000); });
        return;
      }
      if (slow && pos >= trickle) {
        // 1 KB a second until the client gives up on this connection.
        if (res.destroyed || res.socket.destroyed) return;
        const b = Buffer.allocUnsafe(1024);
        for (let i = 0; i < 1024; i++) b[i] = ((pos + i) * 31 + 7) % 251;
        res.write(b); pos += 1024 - chunk;
        await new Promise((ok) => setTimeout(ok, 1000));
        continue;
      }
      const n = Math.min(chunk, end - pos);
      const buf = Buffer.allocUnsafe(n);
      for (let i = 0; i < n; i++) buf[i] = ((pos + i) * 31 + 7) % 251;
      if (!res.write(buf)) await new Promise((ok) => res.once('drain', ok));
    }
    if (cut) { res.socket.destroy(); return; }
    return res.end();
  }

  // Lab-only Windows cache (see --windows-json), streamed so multi-GB files do not load in memory.
  if (req.method === 'GET' && (r = m(/^\/lab\/media\/windows\/([\w.-]+)$/))) {
    if (url.searchParams.get('sig') !== LAB_SIG) throw new ApiError(403, 'AuthenticationFailed', 'Missing SAS');
    const file = cfg.windows && cfg.windows.cacheFile;
    if (!file || path.basename(file) !== r[1] || !fs.existsSync(file)) throw new ApiError(404, 'BlobNotFound', 'Not cached');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': fs.statSync(file).size });
    return new Promise((resolve, reject) => {
      fs.createReadStream(file).on('error', reject).pipe(res).on('finish', resolve).on('error', reject);
    });
  }

  // Log uploads, shaped like Azure Blob PUT with a SAS.
  if (req.method === 'PUT' && (r = m(/^\/lab\/blob\/nimbus-logs\/([\w-]+)\/([\w.-]+)$/))) {
    if (url.searchParams.get('sig') !== LAB_SIG) throw new ApiError(403, 'AuthenticationFailed', 'Missing SAS');
    if (req.headers['x-ms-blob-type'] !== 'BlockBlob') throw new ApiError(400, 'MissingRequiredHeader', 'x-ms-blob-type');
    const dir = path.join(cfg.stateDir, 'blobs', r[1]);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, r[2]), await readBody(req, 50 * 1024 * 1024));
    res.writeHead(201); return res.end();
  }

  if (!p.startsWith(API)) throw new ApiError(404, 'not_found', 'No such route');
  const rest = p.slice(API.length);
  apiHits++;
  if (fault === 'down') throw new ApiError(503, 'unavailable', 'Lab fault: the service is down');
  if (fault === 'reject') throw new ApiError(403, 'forbidden', 'Lab fault: refused');
  if (fault === 'throttle') {
    // As ServiceNow's rate limits answer (contract draft 3): 429 with Retry-After.
    res.setHeader('Retry-After', '5');
    throw new ApiError(429, 'too_many_requests', 'Lab fault: slow down');
  }
  if (fault === 'webpage') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end('<html><body><h1>Your instance is hibernating</h1></body></html>');
  }

  if (req.method === 'POST' && rest === 'boot/hello') return send(res, 200, hello(await readJson(req), req), true);
  if (req.method === 'GET' && (r = rest.match(/^boot\/claim\/([\w-]+)$/))) return send(res, 200, pollClaim(r[1], req), true);
  if ((r = rest.match(/^job\/([\w-]+)\/(plan|event|secret\/([\w-]+)|logsas|control)$/))) {
    const job = authJob(req, r[1]);
    if (req.method === 'GET' && r[2] === 'plan') return send(res, 200, plan(job, baseFor(req)), true);
    if (req.method === 'POST' && r[2] === 'event') return send(res, 200, addEvent(job, await readJson(req)), true);
    if (req.method === 'GET' && r[3]) return send(res, 200, releaseSecret(job, r[3]), true);
    if (req.method === 'POST' && r[2] === 'logsas') {
      return send(res, 200, {
        uploadUrl: `${baseFor(req)}/lab/blob/nimbus-logs/${job.jobId}/?sig=${LAB_SIG}`,
        expiresAt: iso(new Date(Date.now() + 15 * 60000)),
      }, true);
    }
    if (req.method === 'GET' && r[2] === 'control') return send(res, 200, { command: job.control }, true);
  }
  throw new ApiError(404, 'not_found', 'No such route');
}

const server = https.createServer({ pfx: fs.readFileSync(cfg.pfx), passphrase: cfg.passphrase }, (req, res) => {
  const started = Date.now();
  route(req, res).catch((err) => {
    const status = err instanceof ApiError ? err.status : 500;
    if (!(err instanceof ApiError)) console.error(err);
    send(res, status, { error: { code: err.code || 'server_error', message: err.message } });
  }).finally(() => {
    // Path only: query strings can hold SAS tokens, headers hold job and claim tokens.
    console.log(`${req.method} ${req.url.split('?')[0]} ${res.statusCode} ${Date.now() - started}ms`);
  });
});

// Longer than any client's idle gap. With Node's 5 s default, .NET clients that wait a few
// seconds reuse a connection the server already closed ("The request was canceled").
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

server.listen(cfg.port, cfg.host, () => {
  console.log(`Nimbus lab mock on https://${cfg.host}:${cfg.port} (device URLs: ${cfg.publicBase || 'from Host header'})`);
});
