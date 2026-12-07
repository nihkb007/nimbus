/**
 * Nimbus (IntuneSync Imaging): shared helpers for the device API (docs/03-api-contract.md).
 * Errors, tokens and hashes, time, settings, task sequence variables, credentials and Azure Blob
 * SAS signing. Never log a token, a secret, a claim code or a SAS signature.
 * Source of truth: servicenow/script_includes/IntuneImagingUtil.js (deployed by nim_push.js).
 */
var IntuneImagingUtil = Class.create();
IntuneImagingUtil.prototype = {
    initialize: function () {},
    type: 'IntuneImagingUtil'
};

IntuneImagingUtil.TABLES = {
    job: 'u_intune_img_job', event: 'u_intune_img_job_event', claim: 'u_intune_img_claim',
    assignment: 'u_intune_img_assignment', sequence: 'u_intune_img_sequence',
    version: 'u_intune_img_sequence_version', windows: 'u_intune_img_windows_version',
    driver: 'u_intune_img_driver_pack', site: 'u_intune_img_site', access: 'u_intune_img_access',
    agent: 'u_intune_img_agent', media: 'u_intune_img_media', credential: 'u_intune_img_credential',
    setting: 'u_intune_img_setting', variable: 'u_intune_img_variable', release: 'u_intune_img_secret_release',
    errorNote: 'u_intune_img_error_note', modelRule: 'u_intune_img_model_rule', batch: 'u_intune_img_batch'
};
IntuneImagingUtil.TECH_ROLE = 'x_intune_imaging';
IntuneImagingUtil.BUILDER_ROLE = 'x_intune_imaging_builder';
IntuneImagingUtil.ADMIN_ROLE = 'x_intune_imaging_admin';
// No 0/O, 1/I/L, 2/Z, 5/S, 8/B (contract: unambiguous alphabet).
IntuneImagingUtil.CODE_ALPHABET = 'ACDEFGHJKMNPQRTUVWXY34679';
IntuneImagingUtil.SAS_VERSION = '2022-11-02';

// Built-in defaults when a u_intune_img_setting row is missing or empty.
IntuneImagingUtil.DEFAULTS = {
    'nimbus.azureboot.loader': 'wimboot-1',
    'nimbus.claim.minutes': '15',
    'nimbus.claim.poll_seconds': '3',
    'nimbus.menu.enabled': 'true',
    'nimbus.menu.pin_enabled': 'true',
    'nimbus.menu.confirm_hold_seconds': '0',
    'nimbus.menu.group_order': 'w11,w10,repair,other,wipe',
    'nimbus.menu.default_sequence': '',
    'nimbus.pin.max_tries': '5',
    'nimbus.pin.lock_minutes': '15',
    'nimbus.hello.per_serial_limit': '10',
    'nimbus.hello.per_source_limit': '30',
    'nimbus.hello.global_limit': '300',
    'nimbus.hello.assigned_sources': '',
    'nimbus.hello.learn_sources': 'true',
    'nimbus.lab.enabled': 'false',
    'nimbus.lab.code_test': 'false',
    'nimbus.assignment.hours': '8',
    'nimbus.deploy.user': '',
    'nimbus.countdown.seconds': '30',
    'nimbus.job_token.hours': '4',
    'nimbus.jobs.stale_hours': '4',
    'nimbus.links.claim_url': '{base}intune_imaging_start.do?code={code}',
    'nimbus.links.job_url': '{base}intune_imaging_job.do?job={id}',
    'nimbus.azure.key_credential': 'azure-storage-key',
    'nimbus.azure.logs_container': 'nimbus-logs',
    'nimbus.azure.media_container': 'nimbus-media',
    'nimbus.azure.engine_container': 'nimbus-engine',
    'nimbus.azure.requests_container': 'nimbus-requests',
    'nimbus.azure.userstate_container': 'nimbus-userstate',
    'nimbus.domain.name': '',
    'nimbus.subnets.lookback_days': '90',
    'nimbus.subnets.min_devices': '2',
    'nimbus.freeze.restart': 'false',
    'nimbus.freeze.restart_minutes': '20',
    'nimbus.domain.ou': '',
    'nimbus.domain.existing': 'stop',
    'nimbus.entra.cleanup_mode': 'report',
    'nimbus.windows.monthly_images': 'false',
    'nimbus.windows.auto_approve': 'true',
    'nimbus.test.intune_limit': '',
    'nimbus.menu.always_code': 'true',
    'nimbus.techcode.expire_days': '90',
    'nimbus.techcode.warn_days': '14',
    'nimbus.savings.tool_cost': '',
    'nimbus.savings.tech_rate': '35',
    'nimbus.savings.old_minutes': '45',
    'nimbus.savings.nimbus_minutes': '3',
    // Azure Prices (Insights, Costs): Azure Blob Hot LRS in a US region, in US dollars. Admins copy their own from the invoice.
    'nimbus.prices.storage_gb_month': '0.0208',
    'nimbus.prices.egress_gb': '0.087',
    'nimbus.prices.free_egress_gb': '100',
    'nimbus.prices.write_10k': '0.065',
    'nimbus.prices.read_10k': '0.005',
    'nimbus.logsas.minutes': '15',
    'nimbus.media_sas.minutes': '30',
    'nimbus.repairs.page_enabled': 'false'
};
// Credential row the server uses itself (claim code hashing) and never releases.
IntuneImagingUtil.PEPPER_CREDENTIAL = 'nimbus-claim-pepper';
// Job states where the device's work is over: events no longer change the state, and plan and
// secrets are refused (event and logsas keep working until the token expires).
IntuneImagingUtil.DONE_STATES = ['ready', 'closed', 'cancelled', 'rolled_back'];

// ---------- errors (the contract's shape: HTTP status plus { error: { code, message } }) ----------
IntuneImagingUtil.fail = function (status, code, message, headers, extra) {
    throw { nimbusError: true, status: status, code: code, message: message, headers: headers || null, extra: extra || null };
};
IntuneImagingUtil.isError = function (e) {
    return !!(e && e.nimbusError === true);
};

// ---------- access: exact Nimbus roles (the IntuneSync way) ----------
// gs.hasRole() always answers true for a ServiceNow admin, so Nimbus never uses it. A person has a
// Nimbus role only when sys_user_has_role holds it for them: granted directly, through a group,
// or contained in another role they hold (Nimbus Admin contains Nimbus Technician). Being an admin
// alone gives nothing. Use these in every technician resource and every future Nimbus page.
IntuneImagingUtil.hasExactRole = function (roleName, userId) {
    var uid = String(userId || gs.getUserID() || '');
    if (!uid || !roleName) return false;
    if (!userId && (!gs.getSession().isLoggedIn() || gs.getUserName() === 'guest')) return false;
    var gr = new GlideRecord('sys_user_has_role');
    gr.addQuery('user', uid);
    gr.addQuery('role.name', String(roleName));
    gr.addEncodedQuery('state=active^ORstateISEMPTY');
    gr.setLimit(1);
    gr.query();
    return gr.hasNext();
};
IntuneImagingUtil.isTechnician = function (userId) {
    return IntuneImagingUtil.hasExactRole(IntuneImagingUtil.TECH_ROLE, userId);
};
IntuneImagingUtil.isNimbusAdmin = function (userId) {
    return IntuneImagingUtil.hasExactRole(IntuneImagingUtil.ADMIN_ROLE, userId);
};
// Nimbus Sequence Builder, or a Nimbus Admin (the admin role contains it).
IntuneImagingUtil.isSequenceBuilder = function (userId) {
    return IntuneImagingUtil.hasExactRole(IntuneImagingUtil.BUILDER_ROLE, userId) || IntuneImagingUtil.isNimbusAdmin(userId);
};
// For pages: 'tech', 'builder' or 'admin'. Anyone without the role is denied, admins included.
IntuneImagingUtil.pageAllowed = function (level) {
    if (level === 'admin') return IntuneImagingUtil.isNimbusAdmin();
    if (level === 'builder') return IntuneImagingUtil.isSequenceBuilder();
    return IntuneImagingUtil.isTechnician();
};
// For technician resources: 401 when not signed in, 403 without the exact role.
IntuneImagingUtil.requireRole = function (level) {
    if (!gs.getSession().isLoggedIn() || gs.getUserName() === 'guest') IntuneImagingUtil.fail(401, 'unauthorized', 'Sign in to ServiceNow');
    if (!IntuneImagingUtil.pageAllowed(level)) {
        IntuneImagingUtil.fail(403, 'forbidden', level === 'admin' ? 'Needs the Nimbus Admin role (x_intune_imaging_admin)' :
            level === 'builder' ? 'Needs the Nimbus Sequence Builder role (x_intune_imaging_builder)' : 'Needs the Nimbus Technician role (x_intune_imaging)');
    }
};

// ---------- hardware identity ----------
// A serial typed or scanned by a technician. A maker's label QR code holds a link or a coded string, not the bare serial:
// Dell's link carries the service tag as t= (https://www.dell.com/support?s=Q3&t=BSR2CP4), other links use serial, sn, tag or
// servicetag, and Lenovo's label code is 1S + the 10-character machine type + the serial (1S20QSS0DU01PF1DZM6N). Anything
// else comes back trimmed and unchanged.
IntuneImagingUtil.serialFromScan = function (text) {
    var s = String(text === undefined || text === null ? '' : text).replace(/^\s+|\s+$/g, ''), m;
    if (/^https?:\/\//i.test(s) || /[?&](t|sn|serial|serialnumber|tag|servicetag|st)=/i.test(s)) {
        var keys = ['t', 'servicetag', 'tag', 'st', 'serialnumber', 'serial', 'sn'], q = s.indexOf('?') >= 0 ? s.slice(s.indexOf('?') + 1).split('#')[0] : '', parts = q.split('&'), found = {}, i;
        for (i = 0; i < parts.length; i++) {
            var kv = parts[i].split('='), k = String(kv[0] || '').toLowerCase(), v = '';
            try { v = decodeURIComponent(String(kv[1] || '').replace(/\+/g, ' ')); } catch (e) { v = String(kv[1] || ''); }
            if (k && v) found[k] = v.replace(/^\s+|\s+$/g, '');
        }
        for (i = 0; i < keys.length; i++) if (found[keys[i]] && /^[A-Za-z0-9-]{4,30}$/.test(found[keys[i]])) return found[keys[i]].toUpperCase();
        // A link that ends in the serial, as some support pages do (.../servicetag/BSR2CP4 or .../serial/PF1DZM6N).
        if ((m = /\/(?:servicetag|serial|sn|tag)\/([A-Za-z0-9-]{4,30})\/?(?:[?#].*)?$/i.exec(s))) return m[1].toUpperCase();
        return s;
    }
    if ((m = /^1S([A-Za-z0-9]{10})([A-Za-z0-9]{8})$/i.exec(s))) return m[2].toUpperCase();
    return s;
};

// The SMBIOS UUID as 8-4-4-4-12 upper-case hex, or null for anything else and for the placeholder
// values many boards ship with (all one digit, or 03000200-0400-0500-0006-000700080009).
IntuneImagingUtil.normalizeUuid = function (uuid) {
    var u = String(uuid || '').replace(/[{}\s]/g, '').toUpperCase();
    if (!/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/.test(u)) return null;
    if (/^([0-9A-F])\1{7}-\1{4}-\1{4}-\1{4}-\1{12}$/.test(u) || u === '03000200-0400-0500-0006-000700080009') return null;
    return u;
};

// ---------- tokens, claim codes, hashes ----------
// 256 bits from the platform's SecureRandom, as 64 hex characters.
IntuneImagingUtil.newToken = function () {
    var hex = '0123456789abcdef', out = '';
    for (var i = 0; i < 64; i++) out += hex.charAt(GlideSecureRandomUtil.getSecureRandomIntBound(16));
    return out;
};
IntuneImagingUtil.newClaimCode = function () {
    var a = IntuneImagingUtil.CODE_ALPHABET, out = '';
    for (var i = 0; i < 6; i++) out += a.charAt(GlideSecureRandomUtil.getSecureRandomIntBound(a.length));
    return out;
};
IntuneImagingUtil.normalizeCode = function (code) {
    return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
};
IntuneImagingUtil.isClaimCode = function (code) {
    return /^[ACDEFGHJKMNPQRTUVWXY34679]{6}$/.test(String(code || ''));
};
IntuneImagingUtil.sha256 = function (text) {
    return String(new GlideDigest().getSHA256Hex(String(text))).toLowerCase();
};
// Claim codes are short (about 28 bits), so their hash is keyed with a server-side pepper (a
// u_intune_img_credential row never released to devices). Plain SHA-256 only while it is missing.
IntuneImagingUtil.pepper = function () {
    var v = IntuneImagingUtil.credentialValue(IntuneImagingUtil.PEPPER_CREDENTIAL, {});
    return v ? v : '';
};
IntuneImagingUtil.codeHash = function (code, pepper) {
    if (!pepper) return IntuneImagingUtil.sha256(code);
    return IntuneImagingUtil.sha256(String(new GlideCertificateEncryption().generateMac(pepper, 'HmacSHA256', String(code))));
};
// Constant time for equal lengths; both sides are SHA-256 hex in practice.
IntuneImagingUtil.safeEqual = function (a, b) {
    a = String(a || '');
    b = String(b || '');
    if (!a.length || !b.length) return false;
    var diff = a.length ^ b.length;
    for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length);
    return diff === 0;
};
// A presented token against the stored hash. Only hashes are ever stored.
IntuneImagingUtil.tokenMatches = function (token, hash) {
    token = String(token || '');
    if (!hash || !/^[A-Za-z0-9_-]{16,256}$/.test(token)) return false;
    return IntuneImagingUtil.safeEqual(IntuneImagingUtil.sha256(token), String(hash));
};
IntuneImagingUtil.isSysId = function (id) {
    return /^[0-9a-f]{32}$/.test(String(id || ''));
};

// ---------- time (ISO 8601 UTC; GlideDateTime values are UTC) ----------
// Seconds left by the device's own count (facts.eta, see IntuneImagingProcessor.noteEta) less the time since that event.
// null when the job is not running or the newest started or progress event had none. Below 45 reads Almost done.
IntuneImagingUtil.etaLeft = function (facts, state) {
    if (!facts || !facts.eta || typeof facts.eta.seconds !== 'number' || ['starting', 'imaging', 'first_boot'].indexOf(state) < 0) return null;
    var t = IntuneImagingUtil.msOfIso(facts.eta.at);
    if (!t) return null;
    return Math.round(facts.eta.seconds - (IntuneImagingUtil.nowMs() - t) / 1000);
};
IntuneImagingUtil.nowMs = function () {
    return Number(new GlideDateTime().getNumericValue());
};
IntuneImagingUtil.later = function (seconds) {
    var g = new GlideDateTime();
    g.addSeconds(Math.round(seconds));
    return g;
};
IntuneImagingUtil.iso = function (value) {
    if (!value) return null;
    var v = typeof value === 'string' ? value : String(value.getValue());
    return v ? v.replace(' ', 'T') + 'Z' : null;
};
IntuneImagingUtil.msOf = function (value) {
    if (!value) return 0;
    return Number(new GlideDateTime(String(value)).getNumericValue());
};
// An ISO UTC time a device sent ("2026-10-26T13:30:00Z", any fraction of a second) as "yyyy-MM-ddTHH:mm:ssZ", or ''.
IntuneImagingUtil.deviceIso = function (value) {
    var m = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d:\d\d)/.exec(String(value || ''));
    return m ? m[1] + 'T' + m[2] + 'Z' : '';
};
IntuneImagingUtil.msOfIso = function (value) {
    var s = IntuneImagingUtil.deviceIso(value);
    return s ? IntuneImagingUtil.msOf(s.slice(0, 10) + ' ' + s.slice(11, 19)) : 0;
};
// When the device finished imaging (facts.imaging.imagedAt, before any wait at its connect screen for the first VPN sign-in)
// as epoch ms, or 0 when the job has none (its imaging time then runs Start to Ready).
IntuneImagingUtil.imagedMs = function (job) {
    var f = IntuneImagingUtil.parseJson(job.getValue('u_facts'), {}) || {};
    return f.imaging && f.imaging.imagedAt ? IntuneImagingUtil.msOfIso(f.imaging.imagedAt) : 0;
};
// Minutes imaging time leaves out: the job stood in Needs Attention waiting for IT (facts.imaging.itMinutes), or had lost contact
// with its device (27a, facts.imaging.lostMinutes, closed gaps only; an open one ends the job's time at the device's last word).
IntuneImagingUtil.itMinutes = function (job) {
    var f = IntuneImagingUtil.parseJson(job.getValue('u_facts'), {}) || {}, im = f.imaging || {}, out = 0;
    // (29b) The Azure Boot test restart on a model's first image is shown apart too, never imaging time.
    var abt = f.azureBootTest && typeof f.azureBootTest.minutes === 'number' ? f.azureBootTest.minutes : 0;
    [im.itMinutes, im.lostMinutes, abt].forEach(function (m) { if (typeof m === 'number' && isFinite(m) && m > 0) out += m; });
    return out;
};
// (27a) A job cancelled at or from the device (a wrong pick, facts.cancelled.where device) counts no imaging time and is left
// out of speed figures and success numbers.
// (26) A job imaged and waiting for a person: the device sits at its VPN connect screen for the user's first sign-in
// (firstSignIn) or at the dashboard setup for the tech (dashboardSetup). Not a u_state of its own: u_state stays live (First
// Boot), so the device's token, events, Ready and every live-state filter work as before, and each reader shows the wait from
// facts.imaging (waiting, waitKind, imagedAt, kept by IntuneImagingProcessor.noteImagingTime). Never in failures or Needs
// Attention before the cap (72 hours from the first wait, plus any Keep Waiting, facts.tokenWait.extraHours); at the cap the job
// is Needs Attention and atCap is true. Counted as a finished image (Start to imagedAt) with the wait shown apart. null when the
// job is not waiting. state and facts are the job's u_state and parsed u_facts.
IntuneImagingUtil.WAIT_HOURS = 72;
IntuneImagingUtil.waitCapMs = function (facts, sinceMs) {
    var tw = facts && IntuneImagingUtil.isObject(facts.tokenWait) ? facts.tokenWait : {}, extra = Number(tw.extraHours);
    return sinceMs + (IntuneImagingUtil.WAIT_HOURS + (isFinite(extra) && extra > 0 ? extra : 0)) * 3600000;
};
IntuneImagingUtil.personWaitOf = function (state, facts) {
    var U = IntuneImagingUtil, im = facts && U.isObject(facts.imaging) ? facts.imaging : null;
    state = String(state || '');
    if (!im || im.waiting !== true || !im.imagedAt || ['starting', 'imaging', 'first_boot', 'needs_attention'].indexOf(state) < 0) return null;
    var tw = U.isObject(facts.tokenWait) ? facts.tokenWait : {}, now = U.nowMs(), at = U.msOfIso(im.imagedAt);
    var cap = U.waitCapMs(facts, U.msOfIso(tw.since) || at), seen = Math.max(U.msOfIso(im.seen), U.msOfIso(tw.seen), at);
    if (state === 'needs_attention' && now < cap) return null;
    var tech = im.waitKind === 'dashboardSetup', g = function (ms) { var x = new GlideDateTime(); x.setNumericValue(ms); return U.iso(String(x.getValue())); };
    return { kind: tech ? 'dashboardSetup' : 'firstSignIn', who: tech ? 'tech' : 'user',
        label: state === 'needs_attention' ? 'Needs attention' : tech ? 'Imaged, waiting for the tech' : 'Imaged, waiting for the user',
        statusText: tech ? 'Waiting on the tech' : 'Waiting on the user', since: im.imagedAt,
        imagingMinutes: typeof im.imagingMinutes === 'number' ? im.imagingMinutes : null, waitMinutes: Math.max(0, Math.round((now - at) / 60000)),
        seen: g(seen), quiet: now - seen >= 900000, capAt: g(cap), atCap: state === 'needs_attention' };
};
IntuneImagingUtil.cancelledAtDevice = function (job) {
    var f = IntuneImagingUtil.parseJson(job.getValue('u_facts'), {}) || {};
    return String(job.getValue('u_state')) === 'cancelled' && !!f.cancelled && f.cancelled.where === 'device';
};
// (58h, 58g) The words for a job cancelled at the device that is not a failure, or '': changed before the wipe (the B key on the
// device), or replaced by a new start on the same serial.
IntuneImagingUtil.cancelLabel = function (state, facts) {
    var c = facts && facts.cancelled;
    if (String(state) !== 'cancelled' || !c) return '';
    if (c.kind === 'before-wipe') return 'Changed at the device before the wipe';
    if (c.kind === 'replaced') return 'Replaced at the device';
    return '';
};
IntuneImagingUtil.isPast = function (value) {
    return !value || IntuneImagingUtil.msOf(value) <= IntuneImagingUtil.nowMs();
};

// ---------- JSON ----------
IntuneImagingUtil.isArray = function (v) {
    return Object.prototype.toString.call(v) === '[object Array]';
};
IntuneImagingUtil.isObject = function (v) {
    return !!v && typeof v === 'object' && !IntuneImagingUtil.isArray(v);
};
IntuneImagingUtil.parseJson = function (text, fallback) {
    var t = text === null || text === undefined ? '' : String(text);
    if (!t) return fallback;
    try { return JSON.parse(t); } catch (e) { return fallback; }
};

// ---------- settings (u_intune_img_setting) ----------
IntuneImagingUtil.loadSettings = function () {
    var map = {};
    var gr = new GlideRecord(IntuneImagingUtil.TABLES.setting);
    gr.query();
    while (gr.next()) map[String(gr.getValue('u_name'))] = String(gr.getValue('u_value') || '');
    return map;
};
IntuneImagingUtil.get = function (settings, name) {
    var v = settings && settings[name];
    if (v !== undefined && v !== null && String(v) !== '') return String(v);
    return IntuneImagingUtil.DEFAULTS[name] || '';
};
IntuneImagingUtil.getInt = function (settings, name, min, max) {
    var n = parseInt(IntuneImagingUtil.get(settings, name), 10);
    if (isNaN(n)) n = parseInt(IntuneImagingUtil.DEFAULTS[name] || '0', 10);
    return Math.max(min, Math.min(max, n));
};
// Lab serials and lab task sequences only on instances that turn the lab on (dev).
IntuneImagingUtil.labEnabled = function (settings) {
    return /^(true|yes|1)$/i.test(IntuneImagingUtil.get(settings, 'nimbus.lab.enabled'));
};
// The Enrollment Repairs page (Settings, Advanced, Features). Off (the default) hides its row from the Imaging menu and shows a
// turned-off notice on the page; the REST routes, repair jobs and the boot menu's repair sequences keep working either way.
IntuneImagingUtil.REPAIRS_PAGE = 'intune_imaging_repairs';
IntuneImagingUtil.REPAIRS_ITEM = { label: 'Enrollment Repairs', page: 'intune_imaging_repairs', icon: 'build' };
IntuneImagingUtil.repairsPageOn = function (settings) {
    var v;
    if (settings) v = IntuneImagingUtil.get(settings, 'nimbus.repairs.page_enabled');
    else {
        var s = new GlideRecord(IntuneImagingUtil.TABLES.setting);
        v = s.get('u_name', 'nimbus.repairs.page_enabled') ? String(s.getValue('u_value') || '') : '';
        if (v === '') v = IntuneImagingUtil.DEFAULTS['nimbus.repairs.page_enabled'];
    }
    return /^(true|yes|1)$/i.test(String(v));
};
// Puts the Enrollment Repairs row in, or takes it out of, the Nimbus entry of IntuneSync's add-on menu (system property
// intunesync.addons, the same list nim_addons.js writes), so the menu on IntuneSync and Imaging pages follows the setting with
// no flash. Only the Nimbus entry changes; another add-on's entry is never touched. Returns true when the property changed.
IntuneImagingUtil.syncRepairsMenu = function (on) {
    var p = new GlideRecord('sys_properties');
    if (!p.get('name', 'intunesync.addons')) return false;
    var list = IntuneImagingUtil.parseJson(p.getValue('value'), null), entry = null, i;
    if (!list || typeof list.length !== 'number') return false;
    for (i = 0; i < list.length; i++) if (list[i] && list[i].id === 'nimbus') { entry = list[i]; break; }
    if (!entry || !entry.items || typeof entry.items.length !== 'number') return false;
    var items = entry.items, at = -1;
    for (i = 0; i < items.length; i++) if (items[i] && items[i].page === IntuneImagingUtil.REPAIRS_PAGE) { at = i; break; }
    if (on && at > -1) return false;
    if (!on && at < 0) return false;
    if (on) {
        // Back in its usual place: after Wipes, else before USB and Boot Media, else at the end.
        var put = items.length;
        for (i = 0; i < items.length; i++) {
            if (items[i] && items[i].page === 'intune_imaging_wipes') { put = i + 1; break; }
            if (items[i] && items[i].page === 'intune_imaging_media') { put = i; break; }
        }
        var it = IntuneImagingUtil.REPAIRS_ITEM;
        items.splice(put, 0, { label: it.label, page: it.page, icon: it.icon });
    } else items.splice(at, 1);
    p.setValue('value', JSON.stringify(list));
    p.update();
    return true;
};
// Keeping the user's files (KeepUserData) is offered only once the engine runs its steps: while the Builder still lists
// user-capture or user-restore as planned (allowed only while turned off), nobody is offered it. Unknown: off.
IntuneImagingUtil.userFilesAvailable = function () {
    try {
        var planned = IntuneImagingBuilder.prototype.PLANNED;
        return !!planned && !planned['user-capture'] && !planned['user-restore'];
    } catch (e) { return false; }
};

// ---------- client addresses ----------
IntuneImagingUtil.ipv4 = function (ip) {
    var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip || '').replace(/^\s+|\s+$/g, ''));
    if (!m) return null;
    var n = 0;
    for (var i = 1; i <= 4; i++) { var o = parseInt(m[i], 10); if (o > 255) return null; n = n * 256 + o; }
    return n;
};
// True when ip is in a comma or newline separated list of IPv4 addresses and CIDR ranges (or an
// exact IPv6 address). An empty list matches nothing.
IntuneImagingUtil.ipInList = function (ip, list) {
    ip = String(ip || '').replace(/^\s+|\s+$/g, '').toLowerCase();
    if (!ip) return false;
    var n = IntuneImagingUtil.ipv4(ip);
    var items = String(list || '').split(/[\s,;]+/);
    for (var i = 0; i < items.length; i++) {
        var item = items[i].toLowerCase();
        if (!item) continue;
        if (item.indexOf(':') >= 0) { if (item === ip) return true; continue; }
        var parts = item.split('/');
        var base = IntuneImagingUtil.ipv4(parts[0]);
        var bits = parts.length > 1 ? parseInt(parts[1], 10) : 32;
        if (base === null || n === null || isNaN(bits) || bits < 0 || bits > 32) continue;
        var size = Math.pow(2, 32 - bits);
        if (Math.floor(n / size) === Math.floor(base / size)) return true;
    }
    return false;
};

// (70) Office addresses learned from imaging (Settings, Learned From Imaging): a public source address that real jobs, started
// in person by a technician, proved to be an office (IntuneImagingStatus.learnSources). The state row keeps the trusted list
// (removed ones already left out) with its proof. Empty when nimbus.hello.learn_sources is off.
IntuneImagingUtil.LEARNED_SOURCES = 'nimbus.state.learned_sources';
IntuneImagingUtil.learnOn = function (settings) {
    return !/^(false|no|0|off)$/i.test(IntuneImagingUtil.get(settings, 'nimbus.hello.learn_sources'));
};
IntuneImagingUtil.learnedSources = function (settings) {
    var U = IntuneImagingUtil, out = [];
    if (!U.learnOn(settings)) return out;
    var st = U.parseJson(U.get(settings, U.LEARNED_SOURCES), null), list = st && U.isArray(st.list) ? st.list : [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].ip) out.push(String(list[i].ip));
    return out;
};
// How ServiceNow knows the caller's address is an office: 'typed' (Settings, Office Network Addresses), 'learned' (from
// imaging), or '' for neither. SECURITY: only for hand-overs of a job a technician assigned and for the hello budget; the
// code-free office menu still opens for typed addresses only.
IntuneImagingUtil.officeSource = function (ip, settings) {
    var U = IntuneImagingUtil;
    if (U.ipInList(ip, U.get(settings, 'nimbus.hello.assigned_sources'))) return 'typed';
    var learned = U.learnedSources(settings);
    return learned.length && U.ipInList(ip, learned.join(',')) ? 'learned' : '';
};
// A public IPv4 address (not private, loopback, link-local, shared carrier space or multicast), or false. Only these are learned.
IntuneImagingUtil.publicIpv4 = function (ip) {
    var n = IntuneImagingUtil.ipv4(ip);
    if (n === null) return false;
    var a = Math.floor(n / 16777216), b = Math.floor(n / 65536) % 256;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 169 && b === 254) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    return true;
};

// ---------- task sequence variables ----------
IntuneImagingUtil.typedValue = function (value, type) {
    var v = String(value);
    if (type === 'number') { var n = Number(v); return isNaN(n) ? v : n; }
    if (type === 'boolean') return /^(true|yes|1)$/i.test(v);
    if (type === 'json') return IntuneImagingUtil.parseJson(v, v);
    if (type === 'list') {
        var list = IntuneImagingUtil.parseJson(v, null);
        if (IntuneImagingUtil.isArray(list)) return list;
        return v.split(/\s*[;\n]\s*/).filter(function (x) { return x !== ''; });
    }
    return v;
};
// Level one of three: the global variables. Empty values are left out, so the device default applies.
IntuneImagingUtil.globalVariables = function () {
    var out = {};
    var gr = new GlideRecord(IntuneImagingUtil.TABLES.variable);
    gr.addQuery('u_active', true);
    gr.orderBy('u_name');
    gr.query();
    while (gr.next()) {
        var v = String(gr.getValue('u_value') || '');
        if (v === '') continue;
        out[String(gr.getValue('u_name'))] = IntuneImagingUtil.typedValue(v, String(gr.getValue('u_type') || 'string'));
    }
    return out;
};
// Global, then the task sequence's, then the job's: later wins, names ignore case (the first
// spelling is kept). Null means not set. An empty string means not set at the global level and
// for Nimbus* settings (their default applies); elsewhere it blanks the value.
IntuneImagingUtil.mergeVariables = function (levels) {
    var out = {}, names = {};
    for (var i = 0; i < levels.length; i++) {
        var level = levels[i];
        if (!IntuneImagingUtil.isObject(level)) continue;
        for (var k in level) {
            if (!level.hasOwnProperty(k)) continue;
            var v = level[k];
            if (v === null || v === undefined) continue;
            if (v === '' && (i === 0 || /^nimbus/i.test(k))) continue;
            var low = k.toLowerCase();
            if (!names[low]) names[low] = k;
            out[names[low]] = v;
        }
    }
    return out;
};

// ---------- credentials (u_intune_img_credential, admin only) ----------
// The active row, or null. o.device: only rows marked Release to devices. o.test: true only
// TEST values (lab jobs), false only real values (every other job), undefined either.
IntuneImagingUtil.credentialRow = function (name, o) {
    o = o || {};
    var gr = new GlideRecord(IntuneImagingUtil.TABLES.credential);
    gr.addQuery('u_name', String(name));
    gr.addQuery('u_active', true);
    if (o.device) gr.addQuery('u_release_to_device', true);
    if (o.test === true) gr.addQuery('u_test_value', true);
    if (o.test === false) gr.addQuery('u_test_value', '!=', true);
    // Newest first: the row Settings saved last, when more than one matches.
    gr.orderByDesc('sys_updated_on');
    gr.setLimit(1);
    gr.query();
    return gr.next() ? gr : null;
};
// The decrypted value, '' when the row has no value, null when there is no such active row.
IntuneImagingUtil.credentialValue = function (name, o) {
    var gr = IntuneImagingUtil.credentialRow(name, o);
    if (!gr) return null;
    var v = gr.u_value.getDecryptedValue();
    return v ? String(v) : '';
};
// Replaces every known secret value in text with ***. Values are never logged.
IntuneImagingUtil.scrub = function (text, values) {
    var t = String(text === null || text === undefined ? '' : text);
    for (var i = 0; i < values.length; i++) {
        var v = values[i];
        if (v && v.length >= 4) t = t.split(v).join('***');
    }
    return t;
};
// Device data with password, secret and token keys masked and known secret values scrubbed.
IntuneImagingUtil.cleanData = function (obj, values, depth) {
    depth = depth || 0;
    if (depth > 8) return null;
    if (IntuneImagingUtil.isArray(obj)) return obj.slice(0, 200).map(function (x) { return IntuneImagingUtil.cleanData(x, values, depth + 1); });
    if (IntuneImagingUtil.isObject(obj)) {
        var out = {};
        for (var k in obj) {
            if (!obj.hasOwnProperty(k)) continue;
            out[k] = /password|secret|token/i.test(k) ? '***' : IntuneImagingUtil.cleanData(obj[k], values, depth + 1);
        }
        return out;
    }
    if (typeof obj === 'string') return IntuneImagingUtil.scrub(obj, values);
    return obj;
};

// ---------- Azure Blob (configured in Imaging > Settings; null until an admin sets it up) ----------
IntuneImagingUtil.azure = function (settings) {
    var account = IntuneImagingUtil.get(settings, 'nimbus.azure.account');
    if (!/^[a-z0-9]{3,24}$/.test(account)) return null;
    var key = IntuneImagingUtil.credentialValue(IntuneImagingUtil.get(settings, 'nimbus.azure.key_credential'), {});
    if (!key) return null;
    var endpoint = IntuneImagingUtil.get(settings, 'nimbus.azure.blob_endpoint') || ('https://' + account + '.blob.core.windows.net');
    if (!/^https:\/\//.test(endpoint)) return null;
    return { account: account, key: key, endpoint: endpoint.replace(/\/+$/, '') };
};
IntuneImagingUtil.encodePath = function (p) {
    return String(p).split('/').map(function (s) { return encodeURIComponent(s); }).join('/');
};
// Service SAS signed with the account key (version 2022-11-02 string-to-sign, HTTPS only).
// o: account, key (base64), container, permissions (in Azure order, e.g. 'r' or 'cw'), minutes,
// resource ('c' container, 'b' blob, 'd' directory: needs hierarchical namespace), path (the blob
// for 'b', the directory for 'd'; the signature then covers only that path), disposition (optional: the
// Content-Disposition Azure answers with, e.g. 'attachment; filename="x.log"', so a browser saves the file).
IntuneImagingUtil.blobSas = function (o) {
    var sv = IntuneImagingUtil.SAS_VERSION;
    var st = IntuneImagingUtil.iso(IntuneImagingUtil.later(-300));
    var se = IntuneImagingUtil.iso(IntuneImagingUtil.later(o.minutes * 60));
    var path = String(o.path || '').replace(/^\/+|\/+$/g, '');
    if ((o.resource === 'b' || o.resource === 'd') && !path) IntuneImagingUtil.fail(500, 'server_error', 'SAS path missing');
    var canonical = '/blob/' + o.account + '/' + o.container + (o.resource === 'c' ? '' : '/' + path);
    var rscd = o.disposition ? String(o.disposition) : '';
    var toSign = [o.permissions, st, se, canonical, '', '', 'https', sv, o.resource, '', '', '', rscd, '', '', ''].join('\n');
    var sig = String(new GlideCertificateEncryption().generateMac(o.key, 'HmacSHA256', toSign));
    return {
        query: 'sv=' + sv + '&spr=https&st=' + encodeURIComponent(st) + '&se=' + encodeURIComponent(se) +
            '&sr=' + o.resource + (o.resource === 'd' ? '&sdd=' + path.split('/').length : '') +
            '&sp=' + o.permissions + (rscd ? '&rscd=' + encodeURIComponent(rscd) : '') + '&sig=' + encodeURIComponent(sig),
        expiresAt: se
    };
};
