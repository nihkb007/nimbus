#!/usr/bin/env node
// Nimbus data move package builder (docs/19-prod-readiness.md, M3 and 4.4). Reads dev (GET only) and writes the
// shipping configuration as one background script: servicenow/tools/nim_data_loader.js with the package inside.
//
//   node servicenow/tools/nim_build_datamove.js             build dist/Nimbus_data_<version>.js and its manifest
//   node servicenow/tools/nim_build_datamove.js --dry-dev   also run the built loader's dry run against dev, read only
//                                                           (the same script, on a GlideRecord stand-in that reads dev
//                                                           through the Table API; it must report everything Present)
//   options: --version <v> (default servicenow/addon.json)   --env <file>
//
// What ships (the real, non-lab configuration the plan lists): the shipping task sequences and the current version of
// each (as Awaiting Approval, decision D3), the content items their steps use, the Current engine row, the approved
// Windows builds of the releases they use, every site, the device variables, the model rules, the driver packs, and
// the default sequence setting's value. Kept out: lab and test sequences, jobs and everything tied to a job, access
// rows, credentials, every other setting value, boot images, the test dashboard. Every record keeps dev's sys_id.
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const vm = require('vm');
const D = require('./nim_defs.js');

const DEV_HOSTS = ['example.service-now.com'];
const DIST = path.join(D.ROOT, 'dist');
const args = {};
process.argv.slice(2).forEach((a, i, l) => { if (a.startsWith('--')) args[a.slice(2)] = l[i + 1] && !l[i + 1].startsWith('--') ? l[i + 1] : true; });
const VERSION = String(args.version || D.readJson('addon.json').version);
const ENV_FILE = args.env || path.resolve(D.ROOT, '..', '..', 'IntuneSync-Dev', '.env');
function die(m) { console.error('nim_build_datamove: ' + m); process.exit(2); }

// The plan's shipping list (3a). group: an optional group the loader leaves out unless the owner turns it on.
const SHIP = [
  { name: 'Windows 11 25H2 (Hybrid)' },
  { name: 'Windows 11 25H2' },
  { name: 'Windows 10 22H2 (Hybrid)' },
  { name: 'Wipe and Retire', group: 'wipe', prodOnly: { u_menu: 'false' } },
  { name: 'Windows 10 22H2', group: 'w10entra' }
];
const DEFAULT_SETTING = 'nimbus.menu.default_sequence';

let HOST = '', AUTH = '';
function loadEnv() {
  if (!fs.existsSync(ENV_FILE)) die('No .env at ' + ENV_FILE);
  const env = {};
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  HOST = String(env.SN_INSTANCE || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^([^.]+)$/, '$1.service-now.com').toLowerCase();
  if (!DEV_HOSTS.includes(HOST)) die('reads dev only; this .env points elsewhere');
  AUTH = 'Basic ' + Buffer.from(env.SN_USER + ':' + env.SN_PASS).toString('base64');
}
function get(p) {
  return new Promise((resolve, reject) => {
    https.request({ host: HOST, path: p, method: 'GET', headers: { Accept: 'application/json', Authorization: AUTH }, timeout: 120000 }, (res) => {
      const c = [];
      res.on('data', (d) => c.push(d));
      res.on('end', () => {
        if (res.statusCode >= 300) return reject(new Error('GET ' + p.split('?')[0] + ' answered ' + res.statusCode));
        try { resolve(JSON.parse(Buffer.concat(c).toString('utf8')).result); } catch (e) { reject(e); }
      });
    }).on('error', reject).end();
  });
}
const rows = (t, q) => get('/api/now/table/' + t + '?sysparm_limit=10000&sysparm_exclude_reference_link=true&sysparm_query=' + encodeURIComponent(q || ''));

const OWN = (row) => { const o = {}; Object.keys(row).filter((k) => k.startsWith('u_')).sort().forEach((k) => { o[k] = row[k] == null ? '' : String(row[k]); }); return o; };
const HEX = /\b[0-9a-f]{32}\b/g;

async function build() {
  const records = [];
  const settings = [];
  const add = (table, row, label, extra) => {
    const fields = OWN(row);
    const e = extra || {};
    // Fields that differ on Prod on purpose (dev users and dev jobs cleared, approvals reset) go in prod_only: the
    // loader inserts those values and never counts them as a difference.
    const prodOnly = Object.assign({}, e.prodOnly || {});
    (e.clear || []).forEach((f) => { if (f in fields) { fields[f] = ''; prodOnly[f] = ''; } });
    const r = { table, sys_id: row.sys_id, label, fields };
    if (e.group) r.group = e.group;
    if (Object.keys(prodOnly).length) r.prod_only = prodOnly;
    if (e.natural) r.natural = e.natural;
    if (e.refs) r.refs = e.refs;
    records.push(r);
    return r;
  };
  const seqs = await rows('u_intune_img_sequence', 'u_lab=false');
  const media = await rows('u_intune_img_media', '');
  const mediaById = {};
  media.forEach((m) => { mediaById[m.sys_id] = m; });
  const used = {};
  const releases = {};
  for (const s of SHIP) {
    const sq = seqs.filter((x) => x.u_name === s.name);
    if (sq.length !== 1) die('shipping sequence "' + s.name + '" found ' + sq.length + ' times on dev');
    const seq = sq[0];
    if (!seq.u_current_version) die(s.name + ' has no current version');
    const v = (await rows('u_intune_img_sequence_version', 'sys_id=' + seq.u_current_version))[0];
    if (!v || v.u_state !== 'approved') die(s.name + ': the current version is not approved');
    add('u_intune_img_sequence', seq, seq.u_name, { group: s.group, natural: ['u_name'],
      prodOnly: Object.assign({ u_current_version: '' }, s.prodOnly || {}) });
    add('u_intune_img_sequence_version', v, seq.u_name + ' v' + v.u_version, { group: s.group, clear: [],
      prodOnly: { u_state: 'awaiting_approval', u_approved_by: '', u_approved_on: '' }, refs: { u_windows_version: 'u_intune_img_windows_version' } });
    if (v.u_windows_release) releases[v.u_windows_release] = true;
    const text = [v.u_steps, v.u_variables, v.u_gate].join('\n');
    for (const id of text.match(HEX) || []) {
      if (mediaById[id]) { used[id] = used[id] || []; if (s.group) used[id].push(s.group); else used[id].push(''); }
    }
  }
  // A content item used only by optional sequences follows their group.
  for (const id of Object.keys(used).sort((a, b) => mediaById[a].u_name.localeCompare(mediaById[b].u_name))) {
    const m = mediaById[id];
    if (m.u_type === 'boot_image') die('a step names a boot image row: ' + m.u_name);
    const groups = used[id];
    const group = groups.includes('') ? undefined : groups[0];
    add('u_intune_img_media', m, m.u_name + ' (' + m.u_type + ' v' + m.u_version + ')', { group, clear: ['u_requested_by'], natural: ['u_type', 'u_name', 'u_version'] });
  }
  const engines = media.filter((m) => m.u_type === 'engine' && m.u_state === 'current');
  if (engines.length !== 1) die('expected one Current engine row, found ' + engines.length);
  add('u_intune_img_media', engines[0], engines[0].u_name + ' (Current engine)', { clear: ['u_requested_by'], natural: ['u_type', 'u_name', 'u_version'] });
  const wins = await rows('u_intune_img_windows_version', 'u_status=approved');
  const relKeys = Object.keys(releases);
  for (const w of wins) {
    if (relKeys.length && !relKeys.some((r) => String(w.u_release) === r || String(w.u_name).indexOf(r) > -1)) continue;
    add('u_intune_img_windows_version', w, w.u_name, { natural: ['u_name'] });
  }
  for (const s of await rows('u_intune_img_site', 'ORDERBYu_code')) add('u_intune_img_site', s, s.u_code + ' ' + s.u_name, { natural: ['u_code'], refs: { u_location: 'cmn_location' } });
  for (const v of await rows('u_intune_img_variable', 'ORDERBYu_name')) add('u_intune_img_variable', v, v.u_name, { natural: ['u_name'] });
  const testRules = [];
  for (const m of await rows('u_intune_img_model_rule', 'ORDERBYu_model_key')) {
    if (/nimtest|nimcontract/i.test(JSON.stringify(OWN(m)))) { testRules.push(m.u_model_key + ' ' + m.u_key); continue; }
    add('u_intune_img_model_rule', m, m.u_model_key + ' ' + m.u_kind + ' ' + m.u_key, { natural: ['u_model_key', 'u_kind', 'u_key'],
      clear: ['u_learned_from', 'u_last_job', 'u_last_fixed_job', 'u_off_by'] });
  }
  // Dev has a pack twice (same name, models and link): ship one, the active one first.
  const packSeen = {};
  const dupPacks = [];
  for (const p of await rows('u_intune_img_driver_pack', 'ORDERBYDESCu_active^ORDERBYu_name^ORDERBYsys_created_on')) {
    const k = [p.u_name, p.u_products, p.u_url].join('|');
    if (packSeen[k]) { dupPacks.push(p.u_name + ' ' + p.sys_id + ' (same as ' + packSeen[k] + ')'); continue; }
    packSeen[k] = p.sys_id;
    add('u_intune_img_driver_pack', p, p.u_name, { natural: ['u_name', 'u_products', 'u_url'] });
  }
  const def = (await rows('u_intune_img_setting', 'u_name=' + DEFAULT_SETTING))[0];
  if (def && def.u_value) {
    if (!records.some((r) => r.table === 'u_intune_img_sequence' && r.sys_id === def.u_value && !r.group)) die('the default sequence is not a shipping sequence');
    settings.push({ name: DEFAULT_SETTING, value: def.u_value });
  }
  const dashboards = await rows('u_intune_img_dashboard', '');
  return { records, settings, left: { dashboards: dashboards.map((d) => d.u_name), rules: testRules, packs: dupPacks, lab: seqs.filter((s) => !SHIP.some((x) => x.name === s.u_name)).map((s) => s.u_name) } };
}

// Nothing secret, nothing lab, nothing that names dev.
const BAD = [/TEST-ONLY/i, /NIMTEST/i, /NIMCONTRACT/i, /exampledev/i, /[?&]sig=/i, /[?&]sv=20\d\d/i, /password\s*[:=]\s*\S/i, /AccountKey=/i, /-----BEGIN/];

function buildLoader(pkg) {
  const tpl = fs.readFileSync(path.join(__dirname, 'nim_data_loader.js'), 'utf8');
  const marker = 'var PKG = null; /*NIMBUS_PACKAGE*/';
  if (tpl.indexOf(marker) < 0) die('loader template has no package marker');
  // JSON is valid ES5; non-ASCII as \u escapes, and </ broken so the text is safe anywhere it is pasted.
  const json = JSON.stringify(pkg, null, 1).replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).replace(/<\//g, '<\\/');
  return tpl.replace(marker, () => 'var PKG = ' + json + ';');
}

// A GlideRecord stand-in over rows read from dev (read only), to run the loader's dry run against dev.
function makeGlide(store, log) {
  function GlideRecord(t) { this.t = t; this.row = null; this.q = []; this.res = []; this.i = -1; }
  GlideRecord.prototype.isValid = function () { return !!store[this.t]; };
  GlideRecord.prototype.get = function (id) { this.row = (store[this.t] || {})[id] || null; return !!this.row; };
  GlideRecord.prototype.getValue = function (f) { const v = this.row ? this.row[f] : null; return v === '' || v == null ? null : String(v); };
  GlideRecord.prototype.getUniqueValue = function () { return this.row ? this.row.sys_id : null; };
  GlideRecord.prototype.addQuery = function (f, v) { this.q.push([f, String(v == null ? '' : v)]); };
  GlideRecord.prototype.query = function () { const all = Object.values(store[this.t] || {}); this.res = all.filter((r) => this.q.every(([f, v]) => String(r[f] == null ? '' : r[f]) === v)); this.i = -1; };
  GlideRecord.prototype.next = function () { this.i++; this.row = this.res[this.i] || null; return !!this.row; };
  ['initialize', 'setNewGuidValue', 'setValue', 'setWorkflow', 'insert', 'update'].forEach((m) => {
    GlideRecord.prototype[m] = function () { throw new Error('the dry run tried to write (' + m + ')'); };
  });
  return { GlideRecord, gs: { print: log } };
}

(async () => {
  loadEnv();
  console.log('Reading the shipping configuration from ' + HOST + ' (read only)');
  const b = await build();
  const pkg = { version: VERSION, built: new Date().toISOString().slice(0, 19).replace('T', ' '), source: 'dev', records: b.records, settings: b.settings };
  const text = JSON.stringify(pkg);
  // Natural keys must be unique inside the package, or the loader's conflict check would stop the second row.
  const seen = {};
  for (const r of b.records) {
    if (!r.natural) continue;
    const k = r.table + '|' + r.natural.map((f) => r.fields[f]).join('|');
    if (seen[k]) die('two rows share the natural key ' + k + ' (' + seen[k] + ', ' + r.sys_id + ')');
    seen[k] = r.sys_id;
  }
  for (const re of BAD) if (re.test(text)) die('the package matches ' + re + ': fix the source row or leave it out');
  const loader = buildLoader(pkg);
  new Function(loader);   // parses
  fs.mkdirSync(DIST, { recursive: true });
  const file = path.join(DIST, 'Nimbus_data_' + VERSION + '.js');
  fs.writeFileSync(file, loader);
  const counts = {};
  b.records.forEach((r) => { const k = r.table + (r.group ? ' (optional: ' + r.group + ')' : ''); counts[k] = (counts[k] || 0) + 1; });
  const blobs = b.records.filter((r) => r.table === 'u_intune_img_media').map((r) => ({ name: r.label, path: r.fields.u_path, sha256: r.fields.u_sha256, group: r.group || '' }));
  const manifest = { version: VERSION, built: pkg.built, file: path.basename(file), counts, settings: b.settings,
    blobs, left_out: { dashboards: b.left.dashboards, test_model_rules: b.left.rules, duplicate_driver_packs: b.left.packs, sequences: b.left.lab, note: 'Lab sequences (u_lab true), jobs, claims, assignments, batches, access rows, credentials, other setting values and boot images never ship.' },
    records: b.records.map((r) => ({ table: r.table, sys_id: r.sys_id, label: r.label, group: r.group || '', arrives_as: r.prod_only || undefined })) };
  fs.writeFileSync(path.join(DIST, 'Nimbus_data_' + VERSION + '.manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
  console.log('\n' + path.basename(file) + ': ' + (fs.statSync(file).size / 1024).toFixed(0) + ' KB, ' + b.records.length + ' records, ' + b.settings.length + ' setting value');
  for (const [k, n] of Object.entries(counts)) console.log('  ' + (k + ' ').padEnd(52, '.') + ' ' + n);
  console.log('Blob files the content rows point at (copy them first if Prod gets its own containers, D2):');
  blobs.forEach((x) => console.log('  ' + x.path + '  (' + x.name + (x.group ? ', optional ' + x.group : '') + ')'));
  console.log('Left out: dashboards [' + b.left.dashboards.join(', ') + '], test model rules [' + b.left.rules.join(', ') + '], duplicate driver packs [' + b.left.packs.join(', ') + '], sequences [' + b.left.lab.join(', ') + ']');

  if (args['dry-dev']) {
    // Read every table the loader touches, then run the built file itself with DRY_RUN true and every group on.
    const store = {};
    const tables = Array.from(new Set(b.records.map((r) => r.table).concat(['u_intune_img_setting'])));
    for (const t of tables) { store[t] = {}; (await rows(t, '')).forEach((r) => { store[t][r.sys_id] = r; }); }
    const out = [];
    const g = makeGlide(store, (s) => out.push(s));
    const src = loader.replace('var INCLUDE = { wipe: false, w10entra: false };', 'var INCLUDE = { wipe: true, w10entra: true };');
    if (!/var DRY_RUN = true;/.test(src)) die('the loader is not in dry-run mode');
    vm.runInNewContext(src, g, { filename: path.basename(file) });
    const report = out.join('\n');
    fs.writeFileSync(path.join(DIST, 'Nimbus_data_' + VERSION + '.dryrun-dev.txt'), report + '\n');
    console.log('\nDry run against dev (every optional group on):');
    console.log(report.split('\n').filter((l) => !/^Present: /.test(l)).join('\n'));
  }
})().catch((e) => die(e.message));
