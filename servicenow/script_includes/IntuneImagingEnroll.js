/**
 * Nimbus (32) Enrollment Repair: the ServiceNow side of NimbusEnroll.ps1 (docs/15-enrollment-repair.md, final API).
 * POST tech/enroll/codes (Technician or Nimbus Admin, no admin bypass) opens an enroll job (an IMG job with u_job_kind enroll,
 * no task sequence, no wipe) with a 6-character code bound to the serial, single use, nimbus.enroll.code_minutes long. One open
 * code per serial: a new one cancels the older waiting job. POST enroll/claim (no sign-in; the code is the secret; wrong tries
 * are rate limited) hands the script the job token. The code hash stays on the job, so a used, replaced or expired code is 410. The script then reports on POST job/{id}/event, phase enroll: e1 the check
 * report, e2 to e9 a repair, and an end event (step null) with data.outcome. Every repair, on the domain or not, joins Entra and
 * enrolls in Intune with the enrollment package (2026-11-19, HANDOFF (41): there is no other way to enroll); it is released on
 * GET job/{id}/secret/enrollmentPackage, only for a repair, after a clean e1, once. e1's data.path (hybrid or entra) only words
 * the report. Enroll jobs are kept out of every imaging and speed figure.
 * (42) The same repair from the Nimbus boot menu (docs/17): a job of kind repair, started like an imaging job from a version
 * flagged u_repair, runs repair-offline, restart, repair-online and log-upload; bootEvent keeps its parts, what it found and its
 * outcome in facts.enroll (the shape view reads), and repairSecret releases its BitLocker recovery key and enrollment package once.
 * Never stores or logs a code or a token in clear. Source of truth: servicenow/script_includes/IntuneImagingEnroll.js.
 */
var IntuneImagingEnroll = Class.create();

IntuneImagingEnroll.STEPS = [
    ['e1', 'Check the device'], ['e2', 'Leave the old Entra join, if needed'], ['e3', 'Clear the old Intune enrollment'],
    ['e4', 'Clear what blocks enrollment'], ['e5', 'Apply the enrollment package'], ['e6', 'Confirm the Entra join'],
    ['e7', 'Confirm Intune and the first check-in'], ['e8', 'Put back BitLocker and LAPS'], ['e9', 'Clean up']];
// needs_hybrid_join and the stop needsHybridJoin came only from NimbusEnroll.ps1 0.3.0; 0.4.0 never sends them. They stay mapped so
// an older script or an old job still reads right.
IntuneImagingEnroll.OUTCOMES = { repaired: 'Repaired', not_needed: 'Not needed', checked: 'Checked', needs_network: 'Needs network',
    needs_hybrid_join: 'Needs the office network', needs_reimage: 'Needs a reimage', failed: 'Failed' };
// Stop ids the script may send (docs/15, (34), (41)) and what they mean for the job. Any other stop id ends the job failed, in the
// script's own words. domainJoined is not a stop since 2026-11-18; a script that still stops on it is told to update.
IntuneImagingEnroll.STOPS = {
    network: ['needs_network', 'The device is only on a network Intune set up, which a repair would remove. Connect it by cable or to another network, then run Repair again.'],
    endpoints: ['needs_network', 'The device cannot reach Microsoft Entra or Intune (a proxy or firewall). Fix the connection, then run Repair again.'],
    needsHybridJoin: ['needs_hybrid_join', 'The device is on the domain but not hybrid joined to Microsoft Entra. Connect it to the office network or VPN, then run Repair again.'],
    windowsEdition: ['needs_reimage', 'This Windows edition cannot enroll in Intune. Reimage the device with Nimbus.'],
    windowsVersion: ['needs_reimage', 'This Windows version is too old to enroll. Reimage the device with Nimbus.'],
    tpm: ['needs_reimage', 'The TPM is not ready, so the device cannot hold its join keys. Reimage the device, or fix the TPM in the BIOS.'],
    pendingRestart: ['failed', 'Windows is waiting for a restart. Restart the device, then run Check again.'],
    diskFree: ['failed', 'The disk is almost full. Free at least 2 GB, then run Check again.'],
    domainJoined: ['failed', 'The script on the device is an older version that stops on domain-joined devices. Run the line again once the newer script is published.']
};
// Windows' enrollment error codes the script reports when Intune does not take the package (HANDOFF (41c)), in words for the tech.
IntuneImagingEnroll.ERRORS = {
    '0x8018002b': 'The MDM user scope does not cover the account it enrolls with, or that account\'s UPN cannot enroll (Intune admin center, Windows automatic enrollment).',
    '0x80180014': 'An Intune enrollment restriction blocks this device: Windows (MDM) or personally owned Windows devices are blocked.',
    '0x80180026': 'The ConfigMgr enrollment flag (MmpcEnrollmentFlag) blocks it. Run Repair again so the script clears it.',
    '0x80180018': 'The account it enrolls with has no Intune license.',
    '0x80180003': 'Intune does not allow this enrollment: an enrollment restriction, or the account is not allowed to enroll.',
    '0x80180002': 'Intune could not authenticate the device (its Entra join or its token).',
    '0x80180013': 'The account it enrolls with has reached its device limit.',
    '0x8018000a': 'The device is already enrolled: another enrollment is still recorded.'
};
IntuneImagingEnroll.errorCodeIn = function (text) {
    var m = /\b0x[0-9a-f]{8}\b/i.exec(String(text || ''));
    return m ? m[0].toLowerCase() : '';
};
IntuneImagingEnroll.errorWhy = function (code) {
    var words = IntuneImagingEnroll.ERRORS[code];
    return 'Intune did not take the enrollment (Windows error ' + code + '). ' + (words || 'Open the logs for Windows\' own words about this code.');
};
IntuneImagingEnroll.isEnroll = function (job) {
    return !!job && String(job.getValue('u_job_kind') || '') === 'enroll';
};
// (42) A repair started from the Nimbus boot menu (a version flagged u_repair).
IntuneImagingEnroll.isBootRepair = function (job) {
    return !!job && String(job.getValue('u_job_kind') || '') === 'repair';
};
// (42) The parts the repair steps report (docs/17), in plain words for the job page.
IntuneImagingEnroll.PARTS = { read: 'Read the device', unlock: 'Unlock the drive', copy: 'Save a copy of what it removes', clean: 'Remove the broken enrollment',
    stage: 'Stage the enrollment package', leave: 'Leave the old Entra join', apply: 'Apply the enrollment package', entra: 'Confirm the Entra join',
    intune: 'Confirm Intune and the first check-in', protect: 'Back up BitLocker and LAPS' };
IntuneImagingEnroll.REPAIR_STEPS = ['repair-offline', 'repair-online'];
IntuneImagingEnroll.factsOf = function (job) {
    var f = IntuneImagingUtil.parseJson(job.getValue('u_facts'), {}) || {};
    return IntuneImagingUtil.isObject(f.enroll) ? f.enroll : {};
};
IntuneImagingEnroll.saveFacts = function (job, e) {
    var f = IntuneImagingUtil.parseJson(job.getValue('u_facts'), {}) || {};
    f.enroll = e;
    job.setValue('u_facts', JSON.stringify(f));
};
IntuneImagingEnroll.modeOf = function (job) {
    var v = IntuneImagingUtil.parseJson(job.getValue('u_variables'), {}) || {};
    return v.mode === 'check' ? 'check' : 'repair';
};
IntuneImagingEnroll.stepName = function (id) {
    for (var i = 0; i < IntuneImagingEnroll.STEPS.length; i++) if (IntuneImagingEnroll.STEPS[i][0] === id) return IntuneImagingEnroll.STEPS[i][1];
    return id;
};
// Technician (x_intune_imaging) or Nimbus Admin (x_intune_imaging_admin), as exact roles: a ServiceNow admin without them is refused.
IntuneImagingEnroll.requireTech = function () {
    var U = IntuneImagingUtil;
    if (!gs.getSession().isLoggedIn() || gs.getUserName() === 'guest') U.fail(401, 'unauthorized', 'Sign in to ServiceNow');
    if (!U.isTechnician() && !U.isNimbusAdmin()) U.fail(403, 'forbidden', 'Needs the Nimbus Technician role (x_intune_imaging) or the Nimbus Admin role (x_intune_imaging_admin)');
};
IntuneImagingEnroll.apiBase = function () {
    var ws = new GlideRecord('sys_ws_definition');
    ws.addQuery('service_id', 'nimbus');
    ws.setLimit(1);
    ws.query();
    var base = String(gs.getProperty('glide.servlet.uri') || '').replace(/\/*$/, '');
    return ws.next() ? base + String(ws.getValue('base_uri')) + '/v1' : base + '/api/nimbus/v1';
};

// Called by IntuneImagingProcessor.event for an enroll job (instead of applyEvent): the check report, the step, the end.
IntuneImagingEnroll.applyEvent = function (p, job, step, status, percent, message, data) {
    var U = IntuneImagingUtil, d = U.isObject(data) ? data : {};
    if (p.isDone(job)) return;
    var e = IntuneImagingEnroll.factsOf(job);
    job.setValue('u_phase', 'enroll');
    if (message) job.setValue('u_last_message', String(message).slice(0, 1000));
    if (step === 'e1' && status === 'succeeded') {
        e.checked = true;
        e.checkedAt = U.iso(new GlideDateTime());
        e.checks = U.isArray(d.checks) ? U.cleanData(d.checks, p.releasedValues(job), 1) : [];
        e.verdict = String(d.verdict || '').slice(0, 40);
        e.stopId = d.stopId ? String(d.stopId).slice(0, 60) : '';
        if (d.scriptVersion) e.scriptVersion = String(d.scriptVersion).slice(0, 40);
        e.path = d.path === 'hybrid' || d.path === 'entra' ? d.path : '';
        e.verdictText = String(message || '').replace(/^Checked the device:\s*/, '').slice(0, 500);
    }
    if (step && /^e[1-9]$/.test(step)) {
        e.step = step;
        e.stepStatus = status;
        var n = parseInt(step.slice(1), 10);
        job.setValue('u_percent', Math.min(95, status === 'succeeded' ? n * 10 + 5 : n * 10));
        if (status === 'failed') {
            e.failedStep = step; e.failedText = String(message || '').slice(0, 500);
            var code = IntuneImagingEnroll.errorCodeIn(message);
            if (code) e.errorCode = code;
        }
    }
    if (!step && status === 'cancelled') {
        e.outcome = 'failed'; e.why = 'The script stopped before it finished: ' + String(message || 'cancelled on the device').slice(0, 400);
        IntuneImagingEnroll.saveFacts(job, e);
        IntuneImagingEnroll.finish(p, job, 'cancelled');
        return;
    }
    if (!step && (status === 'succeeded' || status === 'failed')) {
        IntuneImagingEnroll.resolve(e, d, status, message);
        IntuneImagingEnroll.saveFacts(job, e);
        IntuneImagingEnroll.finish(p, job, 'closed');
        return;
    }
    IntuneImagingEnroll.saveFacts(job, e);
    job.update();
};
// The outcome from the end event: a known stop id decides it (domainJoined is never needs_reimage), then the script's own outcome,
// then failed. why: the plain words the job page and the case drawer show.
IntuneImagingEnroll.resolve = function (e, d, status, message) {
    var O = IntuneImagingEnroll.OUTCOMES, stopId = d.stopId ? String(d.stopId).slice(0, 60) : (e.stopId || '');
    var said = String(d.outcome || ''), map = stopId && IntuneImagingEnroll.STOPS.hasOwnProperty(stopId) ? IntuneImagingEnroll.STOPS[stopId] : null;
    var text = String(message || '').slice(0, 500);
    if (stopId) e.stopId = stopId;
    if (map) { e.outcome = map[0]; e.why = map[1]; }
    else if (stopId && said !== 'needs_hybrid_join') { e.outcome = 'failed'; e.why = text; }
    else if (O.hasOwnProperty(said)) { e.outcome = said; e.why = text; }
    else { e.outcome = status === 'succeeded' && !stopId ? 'checked' : 'failed'; e.why = text; }
    if (e.outcome === 'failed' && !map) {
        var code = e.errorCode || IntuneImagingEnroll.errorCodeIn(text);
        if (code) { e.errorCode = code; e.why = IntuneImagingEnroll.errorWhy(code); }
    }
    if (e.outcome === 'failed' && !e.why) e.why = 'The repair did not finish. Open the timeline and the logs for the reason.';
    if (e.outcome === 'repaired' && IntuneImagingUtil.isObject(d.enrolled)) {
        e.enrolled = { entraDeviceId: String(d.enrolled.entraDeviceId || '').slice(0, 64), intuneDeviceId: String(d.enrolled.intuneDeviceId || '').slice(0, 64),
            checkIn: String(d.enrolled.checkIn || '').slice(0, 40) };
    }
    e.outcomeText = O[e.outcome];
};
// The job ends (closed or cancelled): the token lives 30 more minutes for the log upload. After repaired: the old Intune_ groups
// (24) and the old Entra records report (27c), as for an imaged device, keeping the device's own Entra record (enrolled.entraDeviceId).
IntuneImagingEnroll.finish = function (p, job, state) {
    var U = IntuneImagingUtil, e = IntuneImagingEnroll.factsOf(job), hybrid = e.path === 'hybrid', checks = U.isArray(e.checks) ? e.checks : [];
    for (var i = 0; i < checks.length && !e.path; i++) if (checks[i] && U.isObject(checks[i].data) && checks[i].data.domainJoined === true) hybrid = true;
    job.setValue('u_finish', hybrid ? 'hybrid' : 'entra');
    job.setValue('u_state', state);
    job.setValue('u_percent', 100);
    job.setValue('u_finished', new GlideDateTime().getValue());
    p.shortenToken(job, 1800);
    job.update();
    p.serverEvent(job, state === 'cancelled' ? 'Enrollment Repair stopped on the device.' : 'Enrollment Repair finished: ' + (e.outcomeText || 'Failed') + '.', { outcome: e.outcome || 'failed' });
    if (e.outcome !== 'repaired') return;
    try { p.groupCleanup(job); } catch (ge) { gs.warn('Nimbus group cleanup failed for ' + job.getValue('u_number') + ': ' + (ge && ge.message ? ge.message : ge)); }
    try { p.entraDuplicates(job, 86400000); } catch (ee) { gs.warn('Nimbus Entra device check failed for ' + job.getValue('u_number') + ': ' + (ee && ee.message ? ee.message : ee)); }
};
// GET job/{id}/secret/enrollmentPackage for an enroll job: { url } (a 30-minute read link) or { base64 }, with sha256 when known.
// Only for a repair (on the domain or not), while the job is live, after an e1 with no stop, once (a second call is 410). Recorded
// on the timeline.
IntuneImagingEnroll.packageSecret = function (p, job, name) {
    var U = IntuneImagingUtil, T = U.TABLES, e = IntuneImagingEnroll.factsOf(job);
    if (name !== 'enrollmentPackage') U.fail(404, 'unknown_secret', 'No such secret for this job');
    if (p.isDone(job)) U.fail(410, 'already_released', 'The job is over; no more secrets are released');
    if (IntuneImagingEnroll.modeOf(job) !== 'repair') U.fail(403, 'forbidden', 'A check-only job never gets the enrollment package');
    if (!e.checked || e.stopId || e.verdict === 'stop') U.fail(409, 'conflict', 'The package is released only after a check with no stop');
    var released = String(job.getValue('u_released_secrets') || '').split(',').filter(function (x) { return x !== ''; });
    if (released.indexOf(name) >= 0) U.fail(410, 'already_released', 'The enrollment package was already released for this job');
    var row = U.credentialRow('provisioning-package', { device: true, test: p.isLabJob(job) });
    if (!row) U.fail(404, 'unknown_secret', 'No enrollment package is set up. A Nimbus admin uploads it in Settings, Device Secrets.');
    var key = job.getUniqueValue() + ':' + name, rel = new GlideRecord(T.release);
    rel.initialize();
    rel.setValue('u_key', key);
    rel.setValue('u_job', job.getUniqueValue());
    rel.setValue('u_name', name);
    rel.setValue('u_source_ip', String(p.ctx.clientIp || ''));
    if (!rel.insert()) U.fail(410, 'already_released', 'The enrollment package was already released for this job');
    var count = new GlideAggregate(T.release);
    count.addQuery('u_key', key);
    count.addAggregate('COUNT');
    count.query();
    if (!count.next() || parseInt(count.getAggregate('COUNT'), 10) !== 1) U.fail(410, 'already_released', 'The enrollment package was already released for this job');
    return IntuneImagingEnroll.packageAnswer(p, job, name, row, released, e, 'after a clean check');
};
// The package answer once its single release row is in: { url, sha256 } or { base64 }, recorded on the job and the timeline.
IntuneImagingEnroll.packageAnswer = function (p, job, name, row, released, e, when) {
    var U = IntuneImagingUtil, link = p.packageLink(row), answer = {};
    if (link) { answer.url = link; answer.sha256 = IntuneImagingPlan.packageHash() || null; }
    else {
        var v = String(row.u_value.getDecryptedValue() || '');
        if (!v) U.fail(404, 'unknown_secret', 'The enrollment package row is empty. A Nimbus admin uploads it in Settings, Device Secrets.');
        answer.base64 = v;
    }
    released.push(name);
    job.setValue('u_released_secrets', released.join(','));
    e.packageReleased = U.iso(new GlideDateTime());
    IntuneImagingEnroll.saveFacts(job, e);
    job.update();
    var proof = p.releaseProof(job, 'provisioning-package', name, row, link || answer.base64);
    p.serverEvent(job, 'Enrollment package released to the device once, ' + when + ' (' + (link ? 'a 30-minute read link' : 'inline') + ', fingerprint ' + proof.data.fingerprint + ').', proof.data);
    return { status: 200, body: answer };
};
// One release row per job and name, or 410: each request writes its row, then counts; only a request that finds its own row alone
// goes on (two at once both lose, failing closed), as IntuneImagingProcessor.secret does.
IntuneImagingEnroll.releaseOnce = function (p, job, name, what) {
    var U = IntuneImagingUtil, T = U.TABLES, key = job.getUniqueValue() + ':' + name, rel = new GlideRecord(T.release);
    rel.initialize();
    rel.setValue('u_key', key);
    rel.setValue('u_job', job.getUniqueValue());
    rel.setValue('u_name', name);
    rel.setValue('u_source_ip', String(p.ctx.clientIp || ''));
    if (!rel.insert()) U.fail(410, 'already_released', what + ' was already released for this job');
    var count = new GlideAggregate(T.release);
    count.addQuery('u_key', key);
    count.addAggregate('COUNT');
    count.query();
    if (!count.next() || parseInt(count.getAggregate('COUNT'), 10) !== 1) U.fail(410, 'already_released', what + ' was already released for this job');
};
// (42) GET job/{id}/secret/{name} for a repair from the boot menu (docs/17), only while the job is live:
// - bitlockerKey?keyId=<recovery password protector id>: { recoveryPassword }, the one key with that id, read from Microsoft Entra
//   through IntuneSync's bridge, only when it belongs to this job's device (its serial), once. Audited on the timeline (the key id
//   and that it was released, never the key) and in IntuneSync's credential audit. A lab job with the variable
//   NimbusBitlockerKeyTest=stub gets a stand-in from a fixed lab device instead of the bridge (nothing is read from Entra).
// - enrollmentPackage: as the script repair's, once per job: { url, sha256 } or { base64 }.
// Any other name, or bitlockerKey for a job that is not a repair: 403 or 404.
IntuneImagingEnroll.STUB_KEY_SERIAL = 'NIMTEST-BLK1';
IntuneImagingEnroll.STUB_KEY_ID = 'b17c0042-0000-4000-8000-000000000001';
IntuneImagingEnroll.repairSecret = function (p, job, name) {
    var U = IntuneImagingUtil, e = IntuneImagingEnroll.factsOf(job);
    if (!IntuneImagingEnroll.isBootRepair(job)) U.fail(403, 'forbidden', 'Only a repair job gets a BitLocker recovery key');
    if (p.isDone(job)) U.fail(410, 'already_released', 'The job is over; no more secrets are released');
    var released = String(job.getValue('u_released_secrets') || '').split(',').filter(function (x) { return x !== ''; });
    if (name === 'enrollmentPackage') {
        if (released.indexOf(name) >= 0) U.fail(410, 'already_released', 'The enrollment package was already released for this job');
        var row = U.credentialRow('provisioning-package', { device: true, test: p.isLabJob(job) });
        if (!row) U.fail(404, 'unknown_secret', 'No enrollment package is set up. A Nimbus admin uploads it in Settings, Device Secrets.');
        IntuneImagingEnroll.releaseOnce(p, job, name, 'The enrollment package');
        return IntuneImagingEnroll.packageAnswer(p, job, name, row, released, e, 'for the repair');
    }
    if (name !== 'bitlockerKey') U.fail(404, 'unknown_secret', 'No such secret for this job');
    var keyId = String(p.ctx.query.keyId || '').replace(/^\{|\}$/g, '').toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(keyId)) U.fail(400, 'bad_request', 'keyId must be the recovery password protector id (a GUID)');
    if (released.indexOf(name) >= 0) U.fail(410, 'already_released', 'The BitLocker recovery key was already released for this job');
    var serial = String(job.getValue('u_serial') || ''), vars = U.parseJson(job.getValue('u_variables'), {}) || {}, stub = p.isLabJob(job) && String(vars.NimbusBitlockerKeyTest) === 'stub';
    var shortId = keyId.slice(0, 8), bk;
    if (stub) {
        bk = keyId !== IntuneImagingEnroll.STUB_KEY_ID ? { problem: 'Microsoft Entra holds no recovery key with that id', status: 404 } :
            serial.toUpperCase() !== IntuneImagingEnroll.STUB_KEY_SERIAL ? { problem: 'That recovery key belongs to another device, not serial ' + serial, status: 403 } :
            { key: '111111-222222-333333-444444-555555-666666-777777-888888', stub: true };
    } else {
        var known = IntuneImagingNaming.lastKnownName(serial);
        bk = p.bridge().bitlockerKeyById(serial, keyId, known && known.name ? [known.name] : [], 'Nimbus repair ' + job.getValue('u_number') + ', unlocking the drive');
    }
    if (!bk.key) {
        p.serverEvent(job, 'BitLocker recovery key ' + shortId + ' not released: ' + bk.problem + (stub ? ' (lab stand-in)' : '') + '.', { keyId: keyId, released: false });
        U.fail(bk.status === 403 ? 403 : 404, bk.status === 403 ? 'forbidden' : 'unknown_secret', 'No BitLocker recovery key was released: ' + bk.problem);
    }
    IntuneImagingEnroll.releaseOnce(p, job, name, 'The BitLocker recovery key');
    released.push(name);
    job.setValue('u_released_secrets', released.join(','));
    e.keyReleased = U.iso(new GlideDateTime());
    e.keyId = keyId;
    IntuneImagingEnroll.saveFacts(job, e);
    job.update();
    p.serverEvent(job, 'BitLocker recovery key ' + shortId + ' released to the device once to unlock the drive for the repair (' + (stub ? 'lab stand-in, nothing read from Microsoft Entra' : 'from Microsoft Entra') + ').',
        { keyId: keyId, released: true, stub: !!stub });
    return { status: 200, body: { recoveryPassword: String(bk.key) } };
};
// (42) A repair job's event, before IntuneImagingProcessor.applyEvent moves its state: the parts of repair-offline and
// repair-online (info events with data.part), a failed part (data.part, data.code), and the outcome on the last event
// (step null: data.outcome repaired or failed, data.found, data.enrolled). Updates facts.enroll; the caller saves the job.
IntuneImagingEnroll.bootEvent = function (job, phase, step, status, message, data) {
    var U = IntuneImagingUtil, d = U.isObject(data) ? data : {}, e = IntuneImagingEnroll.factsOf(job);
    // A part's info event says the step has reached it: the parts before it in the same step are done. The step's succeeded end
    // marks its running parts done; a failure with data.part marks that part failed.
    var part = typeof d.part === 'string' && IntuneImagingEnroll.PARTS.hasOwnProperty(d.part) ? d.part : '';
    var parts = U.isArray(e.parts) ? e.parts : [], at = U.iso(new GlideDateTime()), sid = step ? String(step).slice(0, 40) : '';
    if (step && part) {
        var row = null;
        for (var i = 0; i < parts.length; i++) {
            if (parts[i].id === part) row = parts[i];
            else if (parts[i].step === sid && parts[i].status === 'running') { parts[i].status = 'done'; parts[i].updated = at; }
        }
        if (!row) { row = { id: part, name: IntuneImagingEnroll.PARTS[part], step: sid, started: at }; parts.push(row); }
        row.status = status === 'failed' ? 'failed' : status === 'succeeded' ? 'done' : 'running';
        row.text = String(message || '').slice(0, 300);
        row.updated = at;
        e.part = part;
    }
    if (step && status === 'succeeded') for (var k = 0; k < parts.length; k++) if (parts[k].step === sid && parts[k].status === 'running') { parts[k].status = 'done'; parts[k].updated = at; }
    if (parts.length) e.parts = parts.slice(0, 20);
    if (step && status === 'failed') {
        e.failedStep = String(step).slice(0, 40);
        if (part) e.failedPart = part;
        e.failedText = String(message || '').slice(0, 500);
        var code = /^0x[0-9a-f]{8}$/i.test(String(d.code || '')) ? String(d.code).toLowerCase() : IntuneImagingEnroll.errorCodeIn(message);
        if (code) e.errorCode = code;
    }
    if (step && U.isObject(d.found) && !e.found) e.found = U.cleanData(d.found, [], 1);
    if (!step && (status === 'succeeded' || status === 'failed') && (d.outcome === 'repaired' || d.outcome === 'failed' || status === 'failed')) {
        e.outcome = d.outcome === 'repaired' && status === 'succeeded' ? 'repaired' : 'failed';
        if (U.isObject(d.found)) e.found = U.cleanData(d.found, [], 1);
        if (e.outcome === 'repaired' && U.isObject(d.enrolled)) {
            e.enrolled = { entraDeviceId: String(d.enrolled.entraDeviceId || '').slice(0, 64), intuneDeviceId: String(d.enrolled.intuneDeviceId || '').slice(0, 64),
                checkIn: String(d.enrolled.checkIn || '').slice(0, 40) };
        }
        e.why = e.outcome === 'repaired' ? String(message || 'Repaired. The device is joined to Microsoft Entra and enrolled in Intune again.').slice(0, 500) :
            e.errorCode ? IntuneImagingEnroll.errorWhy(e.errorCode) :
            String(message || e.failedText || 'The repair did not finish. Open the timeline and the logs for the reason.').slice(0, 500);
        e.outcomeText = IntuneImagingEnroll.OUTCOMES[e.outcome];
        e.endedAt = U.iso(new GlideDateTime());
    }
    IntuneImagingEnroll.saveFacts(job, e);
    return e;
};
// (42) What the job page reads for a repair from the boot menu, in view's shape where they share a meaning (outcome, why, enrolled,
// errorCode, packageReleased), plus its parts and what the read part found.
IntuneImagingEnroll.bootView = function (job) {
    var e = IntuneImagingEnroll.factsOf(job);
    return { source: 'boot', mode: 'repair', stateText: e.outcomeText || String(job.u_state.getDisplayValue() || ''),
        outcome: e.outcome || null, outcomeText: e.outcome ? IntuneImagingEnroll.OUTCOMES[e.outcome] || e.outcome : null, why: e.why || null,
        found: e.found || null, enrolled: e.enrolled || null, errorCode: e.errorCode || null, failedStep: e.failedStep || null, failedPart: e.failedPart || null,
        failedText: e.failedText || null, part: e.part || null, parts: IntuneImagingUtil.isArray(e.parts) ? e.parts : [],
        packageReleased: e.packageReleased || null, keyReleased: e.keyReleased || null, endedAt: e.endedAt || null };
};
// The state in plain words for an enroll job.
IntuneImagingEnroll.stateText = function (job, e) {
    var st = String(job.getValue('u_state'));
    if (st === 'scheduled') return IntuneImagingUtil.isPast(job.getValue('u_enroll_code_expires')) ? 'Code ran out' : 'Waiting for the script';
    if (st === 'cancelled') return 'Cancelled';
    if (IntuneImagingUtil.DONE_STATES.indexOf(st) >= 0) return e.outcomeText || 'Finished';
    if (!e.checked) return 'Checking';
    return e.step && e.step !== 'e1' ? 'Repairing' : 'Checked, starting the repair';
};
// What the job page, the brief and the case drawer read: { mode, caseId, state words, current step, checks, outcome, stopId, why }.
IntuneImagingEnroll.view = function (job) {
    var U = IntuneImagingUtil, e = IntuneImagingEnroll.factsOf(job), st = String(job.getValue('u_state')), live = U.DONE_STATES.indexOf(st) < 0 && st !== 'scheduled';
    var v = U.parseJson(job.getValue('u_variables'), {}) || {};
    var cur = null;
    if (live) {
        var sid = !e.checked ? 'e1' : (e.step || 'e1'), n = parseInt(sid.slice(1), 10);
        if (e.stepStatus === 'succeeded' && n < 9 && e.checked && IntuneImagingEnroll.modeOf(job) === 'repair') n++;
        sid = 'e' + n;
        cur = { id: sid, name: IntuneImagingEnroll.stepName(sid), index: n, total: IntuneImagingEnroll.modeOf(job) === 'check' ? 1 : 9 };
    }
    return { deviceName: e.deviceName || null, mode: IntuneImagingEnroll.modeOf(job), caseId: v.caseId || null, stateText: IntuneImagingEnroll.stateText(job, e), current: cur,
        codeExpiresAt: st === 'scheduled' ? U.iso(job.getValue('u_enroll_code_expires')) : null,
        checked: !!e.checked, checkedAt: e.checkedAt || null, verdict: e.verdict || null, verdictText: e.verdictText || null, checks: U.isArray(e.checks) ? e.checks : [],
        stopId: e.stopId || null, outcome: e.outcome || null, outcomeText: e.outcome ? IntuneImagingEnroll.OUTCOMES[e.outcome] || e.outcome : null, why: e.why || null,
        failedStep: e.failedStep || null, enrolled: e.enrolled || null, scriptVersion: e.scriptVersion || null, packageReleased: e.packageReleased || null,
        path: e.path || null, errorCode: e.errorCode || null,
        steps: IntuneImagingEnroll.STEPS.map(function (s) { return { id: s[0], name: s[1] }; }) };
};
// The device's repairs and images, newest first (the job page's Repairs on This Device).
IntuneImagingEnroll.history = function (serial) {
    var U = IntuneImagingUtil, out = [], j = new GlideRecord(U.TABLES.job);
    j.addQuery('u_serial', serial);
    j.addQuery('u_state', '!=', 'draft');
    j.orderByDesc('sys_created_on');
    j.setLimit(10);
    j.query();
    while (j.next()) {
        var en = IntuneImagingEnroll.isEnroll(j), br = IntuneImagingEnroll.isBootRepair(j), e = en || br ? IntuneImagingEnroll.factsOf(j) : null;
        out.push({ jobId: j.getUniqueValue(), number: String(j.getValue('u_number') || ''), when: U.iso(j.getValue('u_started') || j.getValue('sys_created_on')),
            kind: en ? 'enroll' : br ? 'repair' : 'image', mode: en ? IntuneImagingEnroll.modeOf(j) : br ? 'repair' : null, state: String(j.getValue('u_state')),
            outcome: en || br ? (e.outcome || null) : null, text: en ? IntuneImagingEnroll.stateText(j, e) : br && e.outcomeText ? e.outcomeText : String(j.u_state.getDisplayValue() || ''),
            why: en ? (e.why || e.verdictText || '') : br ? (e.why || '') : String(j.u_sequence.getDisplayValue() || '') });
    }
    return out;
};
// (42) Imaging, Enrollment Repairs: every repair, from the boot menu (kind repair) and from the script (kind enroll, mode repair; a
// check only is not a repair), newest first, for the page's g:evaluate (it checks the Technician role first).
IntuneImagingEnroll.repairs = function (limit) {
    var U = IntuneImagingUtil, out = [], j = new GlideRecord(U.TABLES.job);
    j.addQuery('u_job_kind', 'IN', 'repair,enroll');
    j.addQuery('u_state', '!=', 'draft');
    j.orderByDesc('sys_created_on');
    j.setLimit(limit || 300);
    j.query();
    while (j.next()) {
        var boot = IntuneImagingEnroll.isBootRepair(j);
        if (!boot && IntuneImagingEnroll.modeOf(j) === 'check') continue;
        var e = IntuneImagingEnroll.factsOf(j), st = String(j.getValue('u_state')), fix = [], v = boot ? null : IntuneImagingEnroll.view(j);
        if (v) for (var i = 0; i < v.checks.length && fix.length < 6; i++) if (v.checks[i].result === 'fix' || v.checks[i].result === 'stop') fix.push(String(v.checks[i].area || v.checks[i].id || '').slice(0, 60));
        out.push({ id: j.getUniqueValue(), number: String(j.getValue('u_number') || ''), path: boot ? 'boot' : 'script',
            name: String(j.getValue('u_device_name') || e.deviceName || ''), serial: String(j.getValue('u_serial') || ''),
            manufacturer: String(j.getValue('u_manufacturer') || ''), model: String(j.getValue('u_model') || ''), lab: /^(1|true)$/.test(String(j.getValue('u_lab'))),
            state: st, done: U.DONE_STATES.indexOf(st) >= 0, stateText: v ? v.stateText : String(j.u_state.getDisplayValue() || ''),
            now: boot ? (e.part && IntuneImagingEnroll.PARTS[e.part]) || '' : v.current ? v.current.name : '',
            created: U.iso(j.getValue('sys_created_on')), started: U.iso(j.getValue('u_started')), finished: U.iso(j.getValue('u_finished')),
            by: String(j.u_requested_by.getDisplayValue() || ''),
            howText: boot ? (function () { try { return String(IntuneImagingMenu.startedByText(j) || ''); } catch (x) { return ''; } })() : '',
            outcome: e.outcome || null, outcomeText: e.outcome ? IntuneImagingEnroll.OUTCOMES[e.outcome] || e.outcome : null, why: e.why || '',
            errorCode: e.errorCode || null, failedPart: e.failedPart ? IntuneImagingEnroll.PARTS[e.failedPart] || e.failedPart : null,
            failedStep: boot ? e.failedStep || null : e.failedStep ? IntuneImagingEnroll.stepName(e.failedStep) : null, stopId: e.stopId || null,
            found: boot && U.isObject(e.found) ? e.found : null, fix: fix, verdict: v ? v.verdictText || '' : '' });
    }
    return out;
};
// GET tech/jobs/{id}/brief for an enroll job (the case drawer polls it every 5 seconds).
IntuneImagingEnroll.brief = function (job) {
    var U = IntuneImagingUtil, v = IntuneImagingEnroll.view(job);
    return { jobId: job.getUniqueValue(), number: String(job.getValue('u_number') || ''), jobNumber: String(job.getValue('u_number') || ''),
        kind: 'enroll', kindLabel: 'Enrollment Repair', mode: v.mode, caseId: v.caseId,
        deviceName: String(job.getValue('u_device_name') || IntuneImagingEnroll.factsOf(job).deviceName || ''), serial: String(job.getValue('u_serial') || ''),
        state: String(job.getValue('u_state')), stateLabel: v.stateText, percent: parseInt(job.getValue('u_percent'), 10) || 0, lab: /^(1|true)$/.test(String(job.getValue('u_lab'))),
        current: v.current, codeExpiresAt: v.codeExpiresAt, message: v.why || String(job.getValue('u_last_message') || ''),
        checked: v.checked, verdict: v.verdict, verdictText: v.verdictText, checks: v.checks, stopId: v.stopId,
        outcome: v.outcome, outcomeText: v.outcomeText, why: v.why, failedStep: v.failedStep, enrolled: v.enrolled, scriptVersion: v.scriptVersion,
        packageReleased: v.packageReleased, started: U.iso(job.getValue('u_started')), finished: U.iso(job.getValue('u_finished')),
        updated: U.iso(job.getValue('sys_updated_on')) };
};

IntuneImagingEnroll.prototype = {
    initialize: function (ctx) {
        this.ctx = ctx || { params: {}, query: {}, body: '' };
        this.p = new IntuneImagingProcessor(this.ctx);
        this.settings = this.p.settings;
    },

    FAILS: 'nimbus.state.enroll_claim_failures',
    FAIL_BUDGET: 30,
    FAIL_PER_SOURCE: 10,

    // ================= POST /v1/tech/enroll/codes { serial, mode, caseId? } =================
    enrollCode: function () {
        var U = IntuneImagingUtil, T = U.TABLES, p = this.p;
        IntuneImagingEnroll.requireTech();
        var b = p.jsonBody();
        var serial = p.str(b.serial, 100, 'serial');
        if (!/^[A-Za-z0-9][A-Za-z0-9 ._\/-]{1,99}$/.test(serial)) U.fail(400, 'bad_request', 'Give the device serial number');
        var mode = String(b.mode || '');
        if (mode !== 'check' && mode !== 'repair') U.fail(400, 'bad_request', 'mode must be check or repair');
        var caseId = p.str(b.caseId, 64, 'caseId');
        if (caseId && !/^[A-Za-z0-9._:-]{1,64}$/.test(caseId)) U.fail(400, 'bad_request', 'caseId has characters it cannot have');
        // One open code per serial: an older waiting job ends.
        var old = new GlideRecord(T.job);
        old.addQuery('u_job_kind', 'enroll');
        old.addQuery('u_serial', serial);
        old.addQuery('u_state', 'scheduled');
        old.query();
        while (old.next()) {
            old.setValue('u_state', 'cancelled');
            old.setValue('u_finished', new GlideDateTime().getValue());
            old.update();
            p.serverEvent(old, 'Cancelled: a new Enrollment Repair code was made for this device.');
        }
        var minutes = Math.max(5, Math.min(60, parseInt(U.get(this.settings, 'nimbus.enroll.code_minutes'), 10) || 15));
        var code = U.newClaimCode(), expires = U.later(minutes * 60);
        var name = '', prev = new GlideRecord(T.job);
        prev.addQuery('u_serial', serial);
        prev.addNotNullQuery('u_device_name');
        prev.orderByDesc('sys_created_on');
        prev.setLimit(1);
        prev.query();
        if (prev.next()) name = String(prev.getValue('u_device_name'));
        var job = new GlideRecord(T.job);
        job.initialize();
        job.setValue('u_serial', serial);
        job.setValue('u_job_kind', 'enroll');
        job.setValue('u_state', 'scheduled');
        job.setValue('u_variables', JSON.stringify(caseId ? { mode: mode, caseId: caseId } : { mode: mode }));
        job.setValue('u_requested_by', gs.getUserID());
        job.setValue('u_lab', p.isLab(serial) ? true : false);
        job.setValue('u_control', 'none');
        job.setValue('u_percent', 0);
        job.setValue('u_enroll_code_hash', U.codeHash(code, U.pepper()));
        job.setValue('u_enroll_code_expires', expires.getValue());
        // The name its last Nimbus job gave it, for the page only: only an imaging job sets a device name (u_device_name).
        job.setValue('u_facts', JSON.stringify({ enroll: name ? { deviceName: name } : {} }));
        var id = job.insert();
        job = new GlideRecord(T.job);
        job.get(id);
        p.serverEvent(job, (mode === 'check' ? 'Check Enrollment' : 'Repair Enrollment') + ' code made by ' + gs.getUserDisplayName() + '. It works once, for this serial, for ' + minutes + ' minutes.');
        var api = IntuneImagingEnroll.apiBase(), url = U.get(this.settings, 'nimbus.enroll.script_url'), thumb = String(U.get(this.settings, 'nimbus.enroll.signer_thumbprint') || '').replace(/\s+/g, '').toUpperCase();
        var run = "& $f -Code " + code + " -Api '" + api + "'";
        var ready = /^https:\/\/[^\s'"]+$/.test(url) && /^[0-9A-F]{40}$/.test(thumb);
        var line = ready ? "$f = 'C:\\ProgramData\\Nimbus\\NimbusEnroll.ps1'; New-Item (Split-Path $f) -ItemType Directory -Force | Out-Null; " +
            "Invoke-WebRequest '" + url + "' -OutFile $f -UseBasicParsing; if ((Get-AuthenticodeSignature $f).SignerCertificate.Thumbprint -eq '" + thumb + "') { " + run +
            " } else { 'Not signed by your company: not run' }" : null;
        return { status: 201, body: { jobId: id, jobNumber: String(job.getValue('u_number')), code: code, expiresAt: U.iso(expires), line: line,
            localLine: "& 'C:\\ProgramData\\Nimbus\\NimbusEnroll.ps1' -Code " + code + " -Api '" + api + "'", mode: mode,
            scriptReady: ready, problem: ready ? null : 'The line is not ready: a Nimbus admin has not set the enrollment script link and its signer thumbprint in Nimbus Settings yet. If the script is already on the device, use the short line instead.' } };
    },

    // ================= POST /v1/enroll/claim { code, serial, manufacturer, model, scriptVersion } =================
    enrollClaim: function () {
        var U = IntuneImagingUtil, T = U.TABLES, p = this.p, self = this;
        var source = String(this.ctx.clientIp || '');
        this.budget(source, false);
        var b = p.jsonBody();
        var code = U.normalizeCode(p.str(b.code, 20, 'code')), serial = p.str(b.serial, 100, 'serial');
        var wrong = function (status, c, msg) { self.budget(source, true); U.fail(status, c, msg); };
        if (!U.isClaimCode(code)) wrong(404, 'not_found', 'Unknown code');
        var job = new GlideRecord(T.job);
        job.addQuery('u_job_kind', 'enroll');
        job.addQuery('u_enroll_code_hash', U.codeHash(code, U.pepper()));
        job.orderByDesc('sys_created_on');
        job.setLimit(1);
        job.query();
        if (!job.next()) wrong(404, 'not_found', 'Unknown code');
        if (String(job.getValue('u_state')) !== 'scheduled') wrong(410, 'gone', 'This code was used already or its job ended');
        if (U.isPast(job.getValue('u_enroll_code_expires'))) {
            job.setValue('u_state', 'cancelled');
            job.setValue('u_finished', new GlideDateTime().getValue());
            job.update();
            p.serverEvent(job, 'Cancelled: the code ran out before the script used it.');
            wrong(410, 'gone', 'This code ran out');
        }
        if (!serial || serial.toUpperCase() !== String(job.getValue('u_serial')).toUpperCase()) {
            p.serverEvent(job, 'A script tried this code from ' + (source || 'an unknown address') + ' on a device with another serial. It was refused; the code still works on the right device.');
            wrong(409, 'conflict', 'This code is for another device');
        }
        var token = U.newToken(), e = IntuneImagingEnroll.factsOf(job);
        e.scriptVersion = p.str(b.scriptVersion, 40, 'scriptVersion');
        e.claimedAt = U.iso(new GlideDateTime());
        IntuneImagingEnroll.saveFacts(job, e);
        job.setValue('u_token_hash', U.sha256(token));
        job.setValue('u_token_expires', U.later(7200).getValue());
        job.setValue('u_state', 'imaging');
        job.setValue('u_phase', 'enroll');
        job.setValue('u_started', new GlideDateTime().getValue());
        job.setValue('u_manufacturer', p.str(b.manufacturer, 100, 'manufacturer'));
        job.setValue('u_model', p.str(b.model, 100, 'model'));
        job.setValue('u_source_ip', source);
        job.setValue('u_last_message', 'The script claimed the code and is checking the device.');
        job.update();
        p.serverEvent(job, 'The script claimed the code from ' + (source || 'an unknown address') + ' (NimbusEnroll.ps1 ' + (e.scriptVersion || 'version unknown') + ').');
        var s = this.settings;
        return { status: 200, body: { jobId: job.getUniqueValue(), jobNumber: String(job.getValue('u_number')), token: token, mode: IntuneImagingEnroll.modeOf(job),
            apiBase: IntuneImagingEnroll.apiBase(),
            settings: { removeConfigMgr: /^(1|true)$/.test(String(U.get(s, 'nimbus.enroll.remove_configmgr'))),
                staleDays: Math.max(1, Math.min(365, parseInt(U.get(s, 'nimbus.enroll.stale_days'), 10) || 14)),
                maxMinutes: Math.max(10, Math.min(120, parseInt(U.get(s, 'nimbus.enroll.max_minutes'), 10) || 30)) } } };
    },
    // Wrong claims: at most FAIL_BUDGET in 15 minutes on the instance and FAIL_PER_SOURCE from one address, then 429 for the rest
    // of the window. add: count one more wrong try.
    budget: function (source, add) {
        var U = IntuneImagingUtil, st = new IntuneImagingStatus(), b = st.getState(this.FAILS) || {}, now = U.nowMs();
        if (!b.since || now - b.since > 900000) b = { since: now, n: 0, by: {} };
        if (!U.isObject(b.by)) b.by = {};
        var wait = String(Math.max(60, Math.round((b.since + 900000 - now) / 1000)));
        if (!add) {
            if (b.n >= this.FAIL_BUDGET || (source && (b.by[source] || 0) >= this.FAIL_PER_SOURCE)) U.fail(429, 'too_many_requests', 'Too many wrong codes; wait a few minutes', { 'Retry-After': wait });
            return;
        }
        b.n++;
        if (source) b.by[source] = (b.by[source] || 0) + 1;
        st.setState(this.FAILS, b);
    },

    type: 'IntuneImagingEnroll'
};
