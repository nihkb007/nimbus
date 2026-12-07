/**
 * Nimbus "Image a device" (intune_imaging_start): what a technician needs to start a job, in one
 * place. A code shown on a device's screen is looked up here (the device, its owner from the CMDB,
 * the task sequences it may run with the recommended one first, and the name parts). A device that
 * is not booted yet is found by name, serial or owner and gets the same task sequence list. Starting
 * uses the technician API that already exists (tech/claims/{code}/claim, tech/assignments).
 * Signed-in Nimbus Technicians only (IntuneImagingUtil.requireRole).
 * Source of truth: servicenow/script_includes/IntuneImagingStart.js.
 */
var IntuneImagingStart = Class.create();
IntuneImagingStart.prototype = {
    initialize: function (ctx) {
        this.ctx = ctx || { params: {}, query: {} };
        this.p = new IntuneImagingProcessor(this.ctx);
        this.settings = this.p.settings;
    },

    // GET /v1/start/code/{code}: the device showing this code, and what it can get.
    startCode: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        var found = IntuneImagingStart.claimByCode(this.ctx.params.code), c = found.claim, code = found.code;
        var facts = U.parseJson(c.getValue('u_facts'), {});
        var serial = String(c.getValue('u_serial'));
        var menu = new IntuneImagingMenu(this.ctx, this.p).menu(c, gs.getUserID(), true);
        var device = this.deviceBody(serial, facts);
        // The new owner defaults to the CMDB owner here, so the owner's location comes first, as on Start.
        var mine = IntuneImagingNaming.siteForUser(device.ownerId);
        if (mine) { menu.naming.site = mine.code; menu.naming.siteFrom = mine.source; menu.naming.siteText = 'the owner\'s location'; }
        return { status: 200, body: {
            code: code.substr(0, 3) + '-' + code.substr(3), expiresInSeconds: Math.max(0, Math.round((U.msOf(c.getValue('u_expires')) - U.nowMs()) / 1000)),
            device: device, naming: menu.naming, sequences: menu.sequences, defaultSequenceId: menu.defaultSequenceId || null, userFilesAvailable: U.userFilesAvailable() } };
    },

    // GET /v1/start/devices?q=: devices to get ready, from the CMDB (name, serial or the owner's name).
    startDevices: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        var q = String(this.ctx.query.q || '').replace(/[\^=]/g, '').replace(/^\s+|\s+$/g, '');
        if (q.length < 3) return { status: 200, body: [] };
        var out = [], seen = {};
        var ci = new GlideRecordSecure('cmdb_ci_computer');
        ci.addEncodedQuery('nameLIKE' + q + '^ORserial_numberLIKE' + q + '^ORassigned_to.nameLIKE' + q);
        ci.orderBy('name');
        ci.setLimit(12);
        ci.query();
        while (ci.next()) {
            var serial = String(ci.getValue('serial_number') || '');
            if (!serial || seen[serial]) continue;
            seen[serial] = true;
            out.push({ serial: serial, name: String(ci.getValue('name') || ''), model: String(ci.model_id.getDisplayValue() || ''),
                owner: String(ci.assigned_to.getDisplayValue() || ''), ownerId: String(ci.getValue('assigned_to') || ''),
                agent: this.agentState(serial) });
        }
        // A serial the CMDB does not have (a new device, or a lab VM) is offered by the page itself as "Use this serial".
        return { status: 200, body: out };
    },

    // GET /v1/start/options?serial=: what a device that has not booted yet can get.
    startOptions: function () {
        var U = IntuneImagingUtil, T = U.TABLES;
        U.requireRole('tech');
        var serial = U.serialFromScan(this.ctx.query.serial);
        if (!serial) U.fail(400, 'bad_request', 'serial is required');
        var lab = this.p.isLab(serial);
        var list = [];
        var q = new GlideRecord(T.sequence);
        q.addQuery('u_active', true);
        q.query();
        while (q.next()) {
            var isLabSeq = String(q.getValue('u_lab')) === '1' || String(q.getValue('u_lab')) === 'true';
            if (isLabSeq && !lab) continue;
            var v = new GlideRecord(T.version);
            if (!q.getValue('u_current_version') || !v.get(q.getValue('u_current_version')) || v.getValue('u_state') !== 'approved') continue;
            // Wipe sequences are kept off the device menu but always offered here (with the serial check).
            var wipe = IntuneImagingPlan.isWipe(U.parseJson(v.getValue('u_steps'), []) || []);
            if ((String(q.getValue('u_menu')) === '0' || String(q.getValue('u_menu')) === 'false') && !wipe) continue;
            var rel = String(v.getValue('u_windows_release') || '');
            list.push({ id: q.getUniqueValue(), name: String(q.getValue('u_name')), description: String(q.getValue('u_description') || ''),
                windows: IntuneImagingPlan.releaseLabel(rel), finish: String(q.getValue('u_finish') || 'entra'),
                minutes: parseInt(q.getValue('u_minutes'), 10) || null, order: parseInt(q.getValue('u_order'), 10) || 100, wipe: wipe, lab: isLabSeq });
        }
        list.sort(function (a, b) { return ((a.wipe ? 1 : 0) - (b.wipe ? 1 : 0)) || (a.order - b.order) || (a.name < b.name ? -1 : 1); });
        // No sequence is marked Recommended here: the page cannot know which fits the device. (73) The admin's default sequence
        // (Settings, Boot Menu) carries default: true and is preselected; with none offered, the first one is.
        var defaultId = IntuneImagingMenu.markDefault(list, this.settings);
        var sites = [];
        var s = new GlideRecord(T.site);
        s.addQuery('u_active', true);
        s.orderBy('u_code');
        s.query();
        while (s.next()) sites.push({ code: String(s.getValue('u_code')).toUpperCase(), name: String(s.getValue('u_name') || '') });
        if (lab) sites.unshift({ code: 'LAB', name: 'Lab' });
        var device = this.deviceBody(serial, {}), N = IntuneImagingNaming, last = N.lastKnownName(serial);
        var site = N.siteForUser(device.ownerId) || N.suggestSite({ serial: serial, office: false, lab: lab, last: last });
        // siteTypable: the technician may also type a code Sites does not have yet (sitePattern), unless they are limited to some sites.
        var typable = !new IntuneImagingMenu(this.ctx, this.p).siteScope(gs.getUserID());
        var naming = { site: site ? site.code : null, siteFrom: site ? site.source : 'none', siteText: site ? (site.source === 'owner' ? 'the owner\'s location' : site.from) : '', lastName: last ? last.name : null,
            siteTypable: typable, sitePattern: N.SITE_PATTERN };
        return { status: 200, body: { device: device, naming: naming, sequences: list, defaultSequenceId: defaultId, sites: sites, hours: U.getInt(this.settings, 'nimbus.assignment.hours', 1, 24), userFilesAvailable: U.userFilesAvailable() } };
    },

    // GET /v1/start/software?q=: what IntuneSync can install after the device joins Intune, for the Software step. Read only:
    // IntuneSync's deployment profiles (its Deployment Catalog build profiles) and its mapped apps; q narrows the apps by name.
    startSoftware: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        var q = String(this.ctx.query.q || '').replace(/^\s+|\s+$/g, '').toLowerCase();
        var lib = IntuneImagingStart.software();
        var apps = q ? lib.apps.filter(function (a) { return a.name.toLowerCase().indexOf(q) >= 0; }) : lib.apps;
        return { status: 200, body: { available: lib.available, profiles: lib.profiles, apps: apps, totalApps: lib.apps.length } };
    },

    // POST /v1/start/jobs/{jobId}/software { software }: change a job's software choice (the job page's Change, which opens the
    // Software step here) until IntuneSync has applied it. Not for a job that is over, nor a wipe (it installs nothing).
    startJobSoftware: function () {
        var U = IntuneImagingUtil, p = this.p;
        U.requireRole('tech');
        var job = p.findJob(this.ctx.params.jobId), st = String(job.getValue('u_state'));
        if (st === 'closed' || st === 'cancelled' || st === 'rolled_back') U.fail(409, 'job_over', 'This job is over, so its software cannot change.');
        if (IntuneImagingPlan.isWipe(p.planner.snapshotOf(job).steps || [])) U.fail(409, 'wipe', 'A wipe installs nothing, so there is no software to change.');
        var facts = U.parseJson(job.getValue('u_facts'), {}) || {}, old = U.isObject(facts.software) ? facts.software : null;
        if (old && old.handedOver) U.fail(409, 'handed_over', 'IntuneSync has already applied the software for this job. Change it in IntuneSync.');
        var b = p.jsonBody();
        var sw = IntuneImagingStart.softwareChoice(b.software, false);
        if (!sw) U.fail(400, 'bad_request', 'software is required');
        if (old && old.expires) sw.expires = old.expires;
        facts.software = sw;
        job.setValue('u_facts', JSON.stringify(facts));
        job.update();
        p.serverEvent(job, 'Software changed by ' + gs.getUserDisplayName() + ': ' + IntuneImagingStart.softwareText(sw));
        IntuneImagingStart.handOverSoftware(job);
        return { status: 200, body: { jobId: job.getUniqueValue(), software: sw } };
    },

    // GET /v1/start/live?lab=1: the live board on Home. Jobs that need help first, then the ones
    // imaging, then the ones waiting to start; lab and test jobs only when lab=1.
    startLive: function () {
        var U = IntuneImagingUtil, T = U.TABLES;
        U.requireRole('tech');
        var lab = String(this.ctx.query.lab || '') === '1', out = [];
        var j = new GlideRecord(T.job);
        j.addQuery('u_state', 'IN', 'needs_attention,starting,imaging,first_boot,prestaging,scheduled');
        j.addNullQuery('u_job_kind');
        if (!lab) j.addEncodedQuery('u_lab=false^ORu_labISEMPTY');
        j.orderByDesc('sys_updated_on');
        j.setLimit(60);
        j.query();
        var rank = { needs_attention: 0, imaging: 1, first_boot: 1, starting: 1, prestaging: 1, scheduled: 2 };
        while (j.next()) {
            var lf = U.parseJson(j.getValue('u_facts'), {}) || {};
            out.push({ id: j.getUniqueValue(), number: String(j.getValue('u_number') || ''), name: String(j.getValue('u_device_name') || ''), serial: String(j.getValue('u_serial') || ''),
                sequence: String(j.u_sequence.getDisplayValue() || ''), owner: String(j.u_owner.getDisplayValue() || ''), state: String(j.getValue('u_state')),
                stateLabel: String(j.u_state.getDisplayValue() || ''), percent: parseInt(j.getValue('u_percent'), 10) || 0, phase: String(j.getValue('u_phase') || ''),
                message: String(j.getValue('u_last_message') || ''), etaLeft: U.etaLeft(lf, String(j.getValue('u_state'))), wait: U.personWaitOf(j.getValue('u_state'), lf), started: U.iso(j.getValue('u_started')), created: U.iso(j.getValue('sys_created_on')),
                model: String(j.getValue('u_model') || ''), source: String(j.getValue('u_source') || ''), sourceLabel: String(j.u_source.getDisplayValue() || ''), lab: String(j.getValue('u_lab')) === '1' || String(j.getValue('u_lab')) === 'true', control: String(j.getValue('u_control') || 'none'),
                engine: String(j.getValue('u_engine_version') || ''),
                // (56d) The freeze watch: the step has not moved (facts.frozen, cleared by the device's next normal event).
                stuck: lf.frozen && String(j.getValue('u_state')) !== 'scheduled' ? lf.frozen : null });
        }
        // (58b) The newest screenshot of each job that needs help, for the small picture on the Overview's Needs You card.
        var shots = IntuneImagingStart.newestScreens(out.filter(function (x) { return x.state === 'needs_attention' || !!x.stuck; }).map(function (x) { return x.id; }));
        out.forEach(function (x) { if (shots[x.id]) x.screen = shots[x.id]; });
        var rk = function (x) { return x.stuck ? 0 : rank[x.state]; };
        out.sort(function (a, b) { return (rk(a) - rk(b)) || (a.created < b.created ? 1 : -1); });
        var done = new GlideAggregate(T.job);
        done.addEncodedQuery('u_stateINready,closed^u_finishedONToday@javascript:gs.beginningOfToday()@javascript:gs.endOfToday()' + (lab ? '' : '^u_lab=false^ORu_labISEMPTY') + '^u_job_kindISEMPTY');
        done.addAggregate('COUNT');
        done.query();
        var body = { jobs: out, readyToday: done.next() ? parseInt(done.getAggregate('COUNT'), 10) || 0 : 0, serverTime: U.iso(new GlideDateTime()) };
        // summary=1: the rest of the Imaging overview's numbers, so the page refreshes them with the board (summaryLab=1 counts lab and test too).
        if (String(this.ctx.query.summary || '') === '1') body.summary = IntuneImagingStart.summary(String(this.ctx.query.summaryLab || '') === '1');
        return { status: 200, body: body };
    },

    // ================= internals =================
    deviceBody: function (serial, facts) {
        var out = { serial: serial, maker: String(facts.manufacturer || ''), model: String(facts.model || ''), modelName: String(facts.modelName || ''),
            ip: facts.network && facts.network.ip ? String(facts.network.ip) : '', lab: this.p.isLab(serial), name: '', owner: '', ownerId: '', agent: this.agentState(serial) };
        var ci = new GlideRecordSecure('cmdb_ci_computer');
        ci.addQuery('serial_number', serial);
        ci.setLimit(1);
        ci.query();
        if (ci.next()) {
            out.name = String(ci.getValue('name') || '');
            out.owner = String(ci.assigned_to.getDisplayValue() || '');
            out.ownerId = String(ci.getValue('assigned_to') || '');
            if (!out.model) out.model = String(ci.model_id.getDisplayValue() || '');
        }
        return out;
    },
    agentState: function (serial) {
        var a = new GlideRecord(IntuneImagingUtil.TABLES.agent);
        a.addQuery('u_serial', serial);
        a.addQuery('u_state', 'active');
        a.setLimit(1);
        a.query();
        if (!a.next()) return null;
        return { lastSeen: IntuneImagingUtil.iso(a.getValue('u_last_checkin')), bootEntry: String(a.getValue('u_partition_present')) === '1' || String(a.getValue('u_partition_present')) === 'true' };
    },

    type: 'IntuneImagingStart'
};

// The claim of the device showing this code (Image a Device, the phone app's scan): { claim, code } with the code normalized.
// 400 for something that is not a code, 404 when no device shows it, 409 once a job started from it, 410 when it expired or
// the device has a newer code.
IntuneImagingStart.claimByCode = function (raw) {
    var U = IntuneImagingUtil;
    var code = U.normalizeCode(raw);
    if (!U.isClaimCode(code)) U.fail(400, 'bad_request', 'A code is 6 letters and digits, like K7Q-4MZ');
    var c = new GlideRecord(U.TABLES.claim);
    c.addQuery('u_code_hash', U.codeHash(code, U.pepper()));
    c.orderByDesc('sys_created_on');
    c.setLimit(1);
    c.query();
    if (!c.next()) U.fail(404, 'not_found', 'No device is showing that code. Check it on the screen; codes change every 15 minutes.');
    var state = String(c.getValue('u_state'));
    if (state === 'claimed' || state === 'handed_over') U.fail(409, 'already_started', 'This device already started. Find it under Jobs.');
    if (state !== 'open' || U.isPast(c.getValue('u_expires'))) U.fail(410, 'expired', 'That code expired. The device shows a new one; type that.');
    return { claim: c, code: code };
};

// The Imaging overview's numbers beside the live board: waiting for approval, finished today (ready, closed or rolled back),
// and the last 30 days. One definition for the page's first draw (its g:evaluate) and every poll
// (start/live?summary=1), so the header sentence, the tiles and the cards always agree. Lab and test jobs stay out
// unless lab is true. Times are the stored UTC values, like the page's.
// (58b) The newest screenshot (screen-*.jpg attachment) of each of these jobs: { jobId: { id, received } }. One query for all of
// them, newest first, so the Overview's Needs You cards get their picture without a query per card.
IntuneImagingStart.newestScreens = function (ids) {
    var U = IntuneImagingUtil, out = {};
    if (!ids || !ids.length) return out;
    try {
        var a = new GlideRecord('sys_attachment');
        a.addQuery('table_name', U.TABLES.job);
        a.addQuery('table_sys_id', 'IN', ids.slice(0, 40).join(','));
        a.addQuery('file_name', 'STARTSWITH', 'screen-');
        a.orderByDesc('sys_created_on');
        a.setLimit(400);
        a.query();
        while (a.next()) {
            var j = String(a.getValue('table_sys_id'));
            if (out[j] || !/^screen-[A-Za-z0-9]+-(attention|stuck|restart)-[0-9]+[.]jpg$/.test(String(a.getValue('file_name') || ''))) continue;
            out[j] = { id: a.getUniqueValue(), received: U.iso(a.getValue('sys_created_on')) };
        }
    } catch (e) { gs.warn('Nimbus newest screenshots read failed: ' + (e && e.message ? e.message : e)); }
    return out;
};

IntuneImagingStart.summary = function (lab) {
    var U = IntuneImagingUtil, T = U.TABLES;
    // (32) Enrollment Repair jobs are not imaging: never on the live board or in its counts.
    var NOLAB = (lab ? '' : '^u_lab=false^ORu_labISEMPTY') + '^u_job_kindISEMPTY';
    var TODAY = '@javascript:gs.beginningOfToday()@javascript:gs.endOfToday()';
    var out = { counts: {}, approval: [], finished: [], days30: { ok: 0, bad: 0 } };
    function count(table, enc) {
        var a = new GlideAggregate(table);
        a.addEncodedQuery(enc);
        a.addAggregate('COUNT');
        a.query();
        return a.next() ? parseInt(a.getAggregate('COUNT'), 10) || 0 : 0;
    }
    function row(j) {
        return { id: j.getUniqueValue(), number: String(j.getValue('u_number') || ''), name: String(j.getValue('u_device_name') || ''), serial: String(j.getValue('u_serial') || ''),
            sequence: String(j.u_sequence.getDisplayValue() || ''), owner: String(j.u_owner.getDisplayValue() || ''), state: String(j.getValue('u_state') || ''),
            stateLabel: String(j.u_state.getDisplayValue() || ''), percent: parseInt(j.getValue('u_percent'), 10) || 0, message: String(j.getValue('u_last_message') || ''),
            source: String(j.getValue('u_source') || ''), sourceLabel: String(j.u_source.getDisplayValue() || ''), lab: String(j.getValue('u_lab')) === '1' || String(j.getValue('u_lab')) === 'true',
            requestedBy: String(j.u_requested_by.getDisplayValue() || ''), ticket: String(j.getValue('u_ticket') || ''), created: String(j.getValue('sys_created_on') || ''),
            started: String(j.getValue('u_started') || ''), finished: String(j.getValue('u_finished') || ''), model: String(j.getValue('u_model') || '') };
    }
    function list(key, enc, order, max) {
        out.counts[key] = count(T.job, enc + NOLAB);
        var j = new GlideRecord(T.job);
        j.addEncodedQuery(enc + NOLAB);
        j.orderByDesc(order);
        j.setLimit(max);
        j.query();
        while (j.next()) out[key].push(row(j));
    }
    list('approval', 'u_state=awaiting_approval', 'sys_created_on', 20);
    list('finished', 'u_stateINready,closed,rolled_back^u_finishedONToday' + TODAY, 'u_finished', 20);
    var LAST30 = '^u_finishedONLast 30 days@javascript:gs.beginningOfLast30Days()@javascript:gs.endOfLast30Days()';
    out.days30.ok = count(T.job, 'u_stateINready,closed' + LAST30 + NOLAB);
    // (26) A job imaged and waiting for a person (the VPN sign-in, the dashboard setup) is a finished image: it counts in Finished
    // Today (imaged today) and the 30 days (imaged in them), its row carrying wait. counts.finishedWaiting: how many of today's.
    var dayStart = U.msOf(gs.beginningOfToday()), d30 = U.msOf(gs.beginningOfLast30Days()), wj = new GlideRecord(T.job), wrows = [];
    wj.addEncodedQuery('u_stateINstarting,imaging,first_boot,needs_attention' + NOLAB);
    wj.setLimit(300);
    wj.query();
    while (wj.next()) {
        var pw = U.personWaitOf(wj.getValue('u_state'), U.parseJson(wj.getValue('u_facts'), {}) || {}), at = pw ? U.msOfIso(pw.since) : 0;
        if (!pw || at < d30) continue;
        out.days30.ok++;
        if (at < dayStart) continue;
        var wr = row(wj);
        wr.wait = pw;
        wr.stateLabel = pw.label;
        wr.finished = pw.since.replace('T', ' ').replace('Z', '');
        wrows.push(wr);
    }
    out.counts.finishedWaiting = wrows.length;
    if (wrows.length) {
        out.counts.finished += wrows.length;
        out.finished = out.finished.concat(wrows).sort(function (a, b) { return a.finished < b.finished ? 1 : a.finished > b.finished ? -1 : 0; }).slice(0, 20);
    }
    out.days30.bad = count(T.job, 'u_state=rolled_back' + LAST30 + NOLAB);
    // Ready devices Intune has not listed yet (the device said so after Ready).
    var nin = IntuneImagingProcessor.intuneMissing(lab);
    out.counts.intuneMissing = nin.length;
    out.intuneMissing = nin.slice(0, 5);
    return out;
};

// IntuneSync's software, read only (Image a Device, Software step). Profiles are its Deployment Catalog build profiles
// (u_intune_deploy_template, the app list stored as JSON with each app's map id); apps are its mapped software
// (u_intune_software_map). Printers in the Deployment Catalog stay out. An instance without these tables gets available: false.
IntuneImagingStart.SW = { map: 'u_intune_software_map', profile: 'u_intune_deploy_template', deployable: 'u_intune_deployable' };
IntuneImagingStart.software = function () {
    var U = IntuneImagingUtil, SW = IntuneImagingStart.SW, out = { available: false, profiles: [], apps: [] }, byId = {};
    var m = new GlideRecord(SW.map);
    if (!m.isValid()) return out;
    out.available = true;
    m.addQuery('u_active', true);
    m.orderBy('u_software_name');
    m.setLimit(1000);
    m.query();
    while (m.next()) {
        var a = { id: m.getUniqueValue(), name: String(m.getValue('u_software_name') || ''), publisher: '',
            forOwner: String(m.getValue('u_target_type') || '').toLowerCase() === 'user', seats: parseInt(m.getValue('u_license_count'), 10) || 0 };
        if (!a.name) continue;
        byId[a.id] = a;
        // Apps for a user follow the user, so they are not offered for a device (profiles still list them).
        if (!a.forOwner) out.apps.push(a);
    }
    // The publisher is kept on the Deployment Catalog item made from each mapped app (often empty).
    var d = new GlideRecord(SW.deployable);
    if (d.isValid()) {
        d.addQuery('u_type', 'software');
        d.addNotNullQuery('u_source_map');
        d.addNotNullQuery('u_publisher');
        d.setLimit(1000);
        d.query();
        while (d.next()) {
            var t = byId[String(d.getValue('u_source_map'))];
            if (t && !t.publisher) t.publisher = String(d.getValue('u_publisher') || '');
        }
    }
    var p = new GlideRecord(SW.profile);
    if (p.isValid()) {
        p.addEncodedQuery('u_active=true^ORu_activeISEMPTY');
        p.orderBy('u_name');
        p.setLimit(200);
        p.query();
        while (p.next()) {
            var list = U.parseJson(p.getValue('u_apps'), []), apps = [];
            if (!U.isArray(list)) list = [];
            for (var i = 0; i < list.length; i++) {
                var x = list[i] || {}, id = String(x.map_id || ''), known = byId[id];
                if (!id) continue;
                apps.push({ id: id, name: known ? known.name : String(x.name || ''), forOwner: known ? known.forOwner : false });
            }
            out.profiles.push({ id: p.getUniqueValue(), name: String(p.getValue('u_name') || ''), description: String(p.getValue('u_description') || ''),
                shared: String(p.getValue('u_shared')) === '1' || String(p.getValue('u_shared')) === 'true', apps: apps });
        }
    }
    return out;
};

// The technician's software choice (POST tech/assignments and tech/claims/{code}/claim, body.software), checked against
// IntuneSync's tables and kept on the job as u_facts.software from the moment it is assigned or claimed:
//   { mode: 'none' | 'profile' | 'apps', profile: { id, name } or null, apps: [ { id, name } ], expires: ISO time }
// profile.id is a u_intune_deploy_template sys_id; apps[].id are u_intune_software_map sys_ids (device-targeted only: apps
// for a user follow the user). 'none' is nothing extra (the standard apps already go to every device). expires is 24 hours
// after the choice was made with the assignment or claim. A wipe installs nothing, so it keeps nothing. IntuneSync reads
// it from the job (handOverSoftware); handedOver is set once IntuneSync has applied it, and then it no longer changes.
IntuneImagingStart.softwareChoice = function (v, wipe) {
    var U = IntuneImagingUtil, SW = IntuneImagingStart.SW;
    if (v === null || v === undefined || wipe) return null;
    if (!U.isObject(v)) U.fail(400, 'bad_request', 'software must be an object');
    var mode = String(v.mode || '');
    var out = { mode: mode, profile: null, apps: [], expires: U.iso(U.later(24 * 3600)) };
    if (mode === 'none') return out;
    if (mode === 'profile') {
        var pid = String(v.profile && U.isObject(v.profile) ? v.profile.id || '' : v.profile || '');
        var p = new GlideRecord(SW.profile);
        if (!U.isSysId(pid) || !p.isValid() || !p.get(pid)) U.fail(400, 'bad_request', 'That deployment profile is not in IntuneSync any more. Pick another.');
        out.profile = { id: pid, name: String(p.getValue('u_name') || '') };
        return out;
    }
    if (mode !== 'apps') U.fail(400, 'bad_request', 'software.mode must be none, profile or apps');
    var ids = U.isArray(v.apps) ? v.apps : [], seen = {};
    if (ids.length > 100) U.fail(400, 'bad_request', 'Pick at most 100 apps');
    for (var i = 0; i < ids.length; i++) {
        var id = String(U.isObject(ids[i]) ? ids[i].id || '' : ids[i] || '');
        if (seen[id]) continue;
        seen[id] = true;
        var m = new GlideRecord(SW.map);
        if (!U.isSysId(id) || !m.isValid() || !m.get(id) || String(m.getValue('u_active')) === '0' || String(m.getValue('u_active')) === 'false') U.fail(400, 'bad_request', 'An app you picked is not mapped in IntuneSync any more. Pick the apps again.');
        if (String(m.getValue('u_target_type') || '').toLowerCase() === 'user') U.fail(400, 'bad_request', m.getValue('u_software_name') + ' follows the user, so it is not picked for a device.');
        out.apps.push({ id: id, name: String(m.getValue('u_software_name') || '') });
    }
    return out;
};
// The choice in plain words, for the job's timeline.
IntuneImagingStart.softwareText = function (sw) {
    if (!sw) return '';
    if (sw.mode === 'profile' && sw.profile) return 'the ' + sw.profile.name + ' profile from IntuneSync';
    if (sw.mode === 'apps' && sw.apps.length) {
        var names = [];
        for (var i = 0; i < sw.apps.length && i < 5; i++) names.push(sw.apps[i].name);
        return sw.apps.length + (sw.apps.length === 1 ? ' app' : ' apps') + ' from IntuneSync (' + names.join(', ') + (sw.apps.length > 5 ? ', and more' : '') + ')';
    }
    return 'nothing extra (the standard apps already go to every device)';
};
// The hand-over to IntuneSync (it applies the profile or apps and adds the device to their groups, valid 24 hours). Called when
// a choice is stored or changed. The contract with IntuneSync is not agreed yet, so it only notes that it waits.
IntuneImagingStart.handOverSoftware = function (job) {
    gs.info('Nimbus: Software hand-over waits for IntuneSync (' + job.getValue('u_number') + ')');
};
