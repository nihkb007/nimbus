/**
 * Nimbus for the phone app (IntuneSync's Deskside app, Imaging tab). Signed-in routes under /v1/tech, each checking the exact
 * Nimbus roles (IntuneImagingUtil.requireRole; a ServiceNow admin without them gets 403):
 *   GET  tech/me                    roles, can claim, the caller's tech code state and the sites they image at, in one call;
 *   GET  tech/jobs?mine=1           the caller's recent jobs (started, claimed or assigned), newest first, at most 30;
 *   GET  tech/jobs/{jobId}/brief    one job in a few lines (groups, current step, Needs attention, time left), polled every 5 s;
 *   GET  tech/notifications?since=  the caller's own notifications, at most 50, newest first; polled every 45 s;
 *   POST tech/notifications/read    { ids } or { all: true } marks them read;
 *   GET  tech/dashboard?scope=mine|all&page=1&size=10   the imaging dashboard: counts, Needs attention, Imaging, Waiting (each at
 *                                   most 50) and a page of finished jobs; polled every 15 s. A technician gets their own jobs, an
 *                                   admin all jobs (scope=all, their default) or their own (scope=mine).
 *                                   Lab runs only for an admin with lab=1 (Show lab); never in the counts otherwise.
 * Built to be cheap: nothing here loads every setting or reads a whole timeline; step progress comes from one aggregate over
 * the job's events. Notifications are computed from data that is already kept (jobs, their events, the tech code row, Imaging
 * Status's alert log, vendor codes, versions waiting for approval), each with a stable id, so one event never gives two items.
 * Read state is a short list of id hashes in the person's own user preference (sys_user_preference, theirs only), plus the time
 * they first opened notifications (older items count as read). Never returns a code, token or secret value.
 * Source of truth: servicenow/script_includes/IntuneImagingApp.js.
 */
var IntuneImagingApp = Class.create();
IntuneImagingApp.prototype = {
    LIVE: ['starting', 'imaging', 'first_boot', 'needs_attention'],
    WAITING: ['draft', 'awaiting_approval', 'deferred', 'scheduled', 'prestaging'],
    // Status words (sentence case). scheduled: the job waits for its device to start.
    LABELS: { draft: 'Draft', awaiting_approval: 'Awaiting approval', deferred: 'Deferred', scheduled: 'Waiting for the device', prestaging: 'Pre-staging',
        starting: 'Starting', imaging: 'Imaging', first_boot: 'First boot', needs_attention: 'Needs attention', ready: 'Ready', closed: 'Closed',
        cancelled: 'Cancelled', rolled_back: 'Rolled back' },
    // The brief's groups, in order. Prepare is the time before the first plan step (the claim, the boot image, the download).
    GROUPS: [['prepare', 'Prepare'], ['windows', 'Install Windows'], ['drivers', 'Drivers and BIOS'], ['joins', 'Joins'], ['firstboot', 'First boot'], ['ready', 'Ready check']],
    // Step types that move the brief to a later group. Any other step stays in the group of the step before it, so groups never go back.
    TYPE_RANK: { facts: 1, partition: 1, 'windows-apply': 1, 'secure-erase': 1, drivers: 2, 'bios-settings': 2, 'oem-updates': 2,
        'provisioning-package': 3, 'offline-domain-join': 3, 'domain-join': 3, 'entra-join': 3, restart: 4, gate: 5 },
    END: { succeeded: 1, skipped: 1 },
    DAY: 86400000,
    PREF_READ: 'nimbus.app.notices.read',
    PREF_FROM: 'nimbus.app.notices.from',
    READ_MAX: 400,
    MAX_ITEMS: 50,

    initialize: function (ctx) {
        this.ctx = ctx || { params: {}, query: {} };
        this.snaps = {};
    },

    // ================= GET /v1/tech/me =================
    appMe: function () {
        var U = IntuneImagingUtil;
        IntuneImagingApp.requireTech();
        var uid = gs.getUserID(), admin = U.isNimbusAdmin(), scope = admin ? null : IntuneImagingApp.siteScope(uid);
        var sites = [], s = new GlideRecord(U.TABLES.site);
        s.addQuery('u_active', true);
        if (scope) s.addQuery('u_code', 'IN', scope.join(','));
        s.orderBy('u_code');
        s.setLimit(500);
        s.query();
        while (s.next()) sites.push({ code: String(s.getValue('u_code') || '').toUpperCase(), name: String(s.getValue('u_name') || '') });
        return { status: 200, body: {
            roles: { imaging: true, admin: admin },
            canClaim: !scope || scope.length > 0,
            techCode: this.techCodeState(uid),
            sites: sites,
            siteScoped: !!scope,
            // A technician with every site may also type a site code Sites does not have yet (2 to 5 letters or digits, sitePattern).
            siteTypable: !scope, sitePattern: IntuneImagingNaming.SITE_PATTERN,
            user: { name: String(gs.getUserDisplayName() || '') },
            serverTime: U.iso(new GlideDateTime()) } };
    },

    // ================= GET /v1/tech/jobs?mine=1 =================
    appJobs: function () {
        var U = IntuneImagingUtil;
        IntuneImagingApp.requireTech();
        var mine = String(this.ctx.query.mine || '1');
        if (mine !== '1' && mine !== 'true') U.fail(400, 'bad_request', 'Only your own jobs can be listed here. Use mine=1.');
        var uid = gs.getUserID(), j = new GlideRecord(U.TABLES.job), out = [];
        j.addEncodedQuery(IntuneImagingApp.mineQuery(uid));
        j.orderByDesc('sys_created_on');
        j.setLimit(30);
        j.query();
        while (j.next()) out.push(this.row(j));
        return { status: 200, body: { jobs: out, serverTime: U.iso(new GlideDateTime()) } };
    },

    // ================= GET /v1/tech/jobs/{jobId}/brief =================
    appBrief: function () {
        var U = IntuneImagingUtil;
        IntuneImagingApp.requireTech();
        var job = this.findJob(this.ctx.params.jobId), st = String(job.getValue('u_state'));
        // (32) An Enrollment Repair job: its own brief (state words, check report, outcome, stopId), polled by the case drawer.
        if (IntuneImagingEnroll.isEnroll(job)) return { status: 200, body: IntuneImagingEnroll.brief(job) };
        var facts = U.parseJson(job.getValue('u_facts'), {}) || {}, steps = this.planSteps(job), P = this.progress(job, steps);
        var cur = P.cur >= 0 && P.cur < steps.length ? steps[P.cur] : null;
        var E = this.eta(job, st, facts), usual = E.usual, eta = E.eta;
        var sw = this.software(job, facts, true), na = st === 'needs_attention' ? this.attention(job, steps, P) : null, pw = this.waitOf(st, facts);
        // (21) A waiting job whose device said hello and was refused: it waits for a technician's tech code (or a scan of its code).
        // (70) showedCodeText says what to do, in plain words (IntuneImagingProcessor.SHOWED_CODE_TEXT).
        var code = st === 'scheduled' && facts.showedCode ? String(facts.showedCode) : null;
        var codeText = code ? String(facts.showedCodeText || IntuneImagingProcessor.prototype.SHOWED_CODE_TEXT.network) : null;
        return { status: 200, body: {
            jobId: job.getUniqueValue(), number: String(job.getValue('u_number') || ''),
            deviceName: String(job.getValue('u_device_name') || ''), serial: String(job.getValue('u_serial') || ''),
            sequence: String(job.u_sequence.getDisplayValue() || ''), state: st, stateLabel: pw && !pw.atCap ? pw.statusText : this.LABELS[st] || st,
            percent: this.isReady(st) ? 100 : parseInt(job.getValue('u_percent'), 10) || 0, lab: this.isLabJob(job),
            personWait: pw,
            groups: this.groups(job, steps, P),
            current: cur && this.LIVE.indexOf(st) >= 0 ? { id: String(cur.id || ''), name: this.stepName(cur), index: P.cur + 1, total: steps.length } : null,
            needsAttention: na,
            control: String(job.getValue('u_control') || 'none'),
            message: na ? na.message : code ? codeText : pw ? pw.text : this.cleanText(String(job.getValue('u_last_message') || ''), steps),
            showedCode: code, showedCodeText: codeText,
            started: U.iso(job.getValue('u_started')), finished: U.iso(job.getValue('u_finished')),
            etaMinutes: eta, etaLeft: E.etaLeft === undefined ? null : E.etaLeft, usualMinutes: usual,
            software: sw,
            // (55b) Plain follow-ups for IT that never stop the job (BIOS settings left as they were).
            // (58i) Worn parts from the device health check after Ready are follow-ups too, never attention.
            followUps: (U.isObject(facts.bios) && facts.bios.text && !facts.bios.resolved ? [String(facts.bios.text)] : []).concat(U.isObject(facts.health) && U.isArray(facts.health.warnings) && !facts.health.resolved ? facts.health.warnings.map(function (w) { return 'Device health: ' + String(w); }) : []),
            health: U.isObject(facts.health) ? String(facts.health.text || '') : '',
            // (56d) The freeze watch: the step has not moved for a while (cleared by the device's next normal event).
            stuck: U.isObject(facts.frozen) && this.LIVE.indexOf(st) >= 0 ? facts.frozen : null,
            updated: U.iso(job.getValue('sys_updated_on')) } };
    },

    // ================= GET /v1/tech/notifications?since= =================
    appNotes: function () {
        var U = IntuneImagingUtil;
        IntuneImagingApp.requireTech();
        var all = this.notes(), since = this.sinceMs(all.floor), items = [];
        for (var i = 0; i < all.items.length && items.length < this.MAX_ITEMS; i++) if (all.items[i].ms >= since) items.push(this.publicItem(all.items[i]));
        return { status: 200, body: { unread: all.unread, items: items, serverTime: U.iso(new GlideDateTime()) } };
    },

    // ================= POST /v1/tech/notifications/read =================
    appNotesRead: function () {
        var U = IntuneImagingUtil;
        IntuneImagingApp.requireTech();
        var b = this.jsonBody(), ids = [];
        if (b.all === true) {
            var cur = this.notes();
            for (var i = 0; i < cur.items.length; i++) ids.push(cur.items[i].id);
        } else {
            if (!U.isArray(b.ids) || !b.ids.length) U.fail(400, 'bad_request', 'Send ids, the list of notification ids to mark read, or all: true.');
            if (b.ids.length > 200) U.fail(400, 'bad_request', 'Mark at most 200 notifications read at a time.');
            for (var k = 0; k < b.ids.length; k++) {
                if (typeof b.ids[k] !== 'string' || !/^[a-z0-9-]{3,80}$/.test(b.ids[k])) U.fail(400, 'bad_request', 'Each id must be a notification id from GET tech/notifications.');
                ids.push(b.ids[k]);
            }
        }
        var read = this.readSet(), list = read.list, added = 0;
        for (var n = 0; n < ids.length; n++) {
            var h = IntuneImagingApp.hash(ids[n]);
            if (read.has[h]) continue;
            read.has[h] = true;
            list.push(h);
            added++;
        }
        if (added) gs.getUser().savePreference(this.PREF_READ, list.slice(-this.READ_MAX).join(','));
        return { status: 200, body: { ok: true, marked: added, unread: this.notes().unread } };
    },

    // ================= GET /v1/tech/dashboard?scope=mine|all&page=1&size=10 =================
    // Polled every 15 s while the app shows it, so it stays small: one aggregate for every count, one for Ready today, one query
    // per live list (at most 50 each), one aggregate for the steps of every live job, one query for their failure texts and one
    // page of finished jobs. Sequences, people and usual times are read once per request.
    DASH_IMAGING: ['starting', 'prestaging', 'imaging', 'first_boot'],
    DASH_FINISHED: ['ready', 'closed', 'cancelled', 'rolled_back'],
    DASH_FIELDS: ['u_number', 'u_device_name', 'u_serial', 'u_state', 'u_sequence', 'u_lab', 'u_started', 'u_finished', 'u_facts', 'u_last_message',
        'u_control', 'u_percent', 'sys_created_on', 'sys_updated_on'],
    appDashboard: function () {
        var U = IntuneImagingUtil, T = U.TABLES, q = this.ctx.query || {}, i, k;
        IntuneImagingApp.requireTech();
        var uid = gs.getUserID(), admin = U.isNimbusAdmin();
        var sc = String(q.scope || ''), ps = String(q.page || ''), ss = String(q.size || '');
        if (sc && sc !== 'mine' && sc !== 'all') U.fail(400, 'bad_request', 'Scope must be mine or all.');
        var page = !ps ? 1 : /^\d{1,5}$/.test(ps) ? parseInt(ps, 10) : 0;
        if (page < 1) U.fail(400, 'bad_request', 'Page must be a whole number from 1.');
        var size = !ss ? 10 : /^\d{1,3}$/.test(ss) ? parseInt(ss, 10) : 0;
        if (size < 1 || size > 25) U.fail(400, 'bad_request', 'Size must be a whole number from 1 to 25.');
        // A technician always gets their own jobs, whatever scope says. Lab runs are left out of the counts and lists unless an
        // admin asks for them with lab=1 (Show lab); a technician who is not an admin never sees them.
        var scope = admin && sc !== 'mine' ? 'all' : 'mine', base = scope === 'mine' ? IntuneImagingApp.mineQuery(uid) : '';
        var showLab = admin && String(q.lab || '') === '1';
        if (!showLab) base += (base ? '^' : '') + IntuneImagingApp.NO_LAB;
        this.dash = { admin: admin, names: {}, seqs: {} };

        // Counts: every live and finished state in one aggregate, then Ready today.
        // (26) counts.personWait: jobs in imaging that are imaged and waiting for a person (included in counts.imaging).
        var counts = { attention: 0, imaging: 0, waiting: 0, personWait: 0, readyToday: 0 }, finishedTotal = 0;
        var ga = new GlideAggregate(T.job);
        ga.addNullQuery('u_job_kind');
        if (base) ga.addEncodedQuery(base);
        ga.addQuery('u_state', 'IN', ['needs_attention', 'scheduled'].concat(this.DASH_IMAGING, this.DASH_FINISHED).join(','));
        ga.groupBy('u_state');
        ga.addAggregate('COUNT');
        ga.query();
        while (ga.next()) {
            var n = parseInt(ga.getAggregate('COUNT'), 10) || 0, gst = String(ga.getValue('u_state'));
            if (gst === 'needs_attention') counts.attention += n;
            else if (gst === 'scheduled') counts.waiting += n;
            else if (this.DASH_IMAGING.indexOf(gst) >= 0) counts.imaging += n;
            else finishedTotal += n;
        }
        var rt = new GlideAggregate(T.job);
        rt.addNullQuery('u_job_kind');
        if (base) rt.addEncodedQuery(base);
        rt.addQuery('u_state', 'IN', 'ready,closed');
        rt.addQuery('u_finished', '>=', IntuneImagingApp.gdt(IntuneImagingApp.midnightMs()).getValue());
        rt.addAggregate('COUNT');
        rt.query();
        if (rt.next()) counts.readyToday = parseInt(rt.getAggregate('COUNT'), 10) || 0;

        // Live lists. Steps and failure texts for every live job come from one aggregate and one query.
        var att = counts.attention ? this.dashLive(base, ['needs_attention'], 'sys_updated_on') : [];
        var img = counts.imaging ? this.dashLive(base, this.DASH_IMAGING, 'sys_created_on') : [];
        var wait = counts.waiting ? this.dashLive(base, ['scheduled'], 'sys_created_on') : [];
        var liveIds = [], attIds = [];
        for (i = 0; i < att.length; i++) { liveIds.push(att[i].id); attIds.push(att[i].id); }
        for (i = 0; i < img.length; i++) if (this.WAITING.indexOf(img[i].st) < 0) liveIds.push(img[i].id);
        var rows = this.stepRows(liveIds), fails = this.dashFailures(attIds);

        var needs = [];
        for (i = 0; i < att.length; i++) {
            var a = att[i], P = this.progress(a.job, a.steps, rows[a.id] || []), fk = a.id + '|' + P.failedId, f = P.failedId ? fails[fk] : null;
            var na = this.attention(a.job, a.steps, P, f ? f.msg : undefined), at = -1;
            for (k = 0; k < a.steps.length; k++) if (na.stepId && a.steps[k].id === na.stepId) { at = k; break; }
            var since = f && f.ms ? f.ms : U.msOf(a.job.getValue('sys_updated_on'));
            needs.push(this.dashItem(a, { step: na.step, stepId: na.stepId, index: at >= 0 ? at + 1 : null, total: a.steps.length, message: na.message,
                since: U.iso(IntuneImagingApp.gdt(since)), lostContact: na.lostContact, canRetry: na.canRetry, canSkip: na.canSkip, canKeepWaiting: na.canKeepWaiting, pending: na.pending,
                personWait: na.personWait }, since));
        }
        needs.sort(function (x, y) { return x.ms - y.ms; });
        for (i = 0; i < needs.length; i++) delete needs[i].ms;

        var imaging = [];
        for (i = 0; i < img.length; i++) {
            var m = img[i], MP = this.progress(m.job, m.steps, rows[m.id] || []), inRange = MP.cur >= 0 && MP.cur < m.steps.length, mw = this.waitOf(m.st, m.facts);
            if (mw) counts.personWait++;
            imaging.push(this.dashItem(m, { personWait: mw, stateLabel: mw ? mw.statusText : this.LABELS[m.st] || m.st, stepName: inRange ? this.stepName(m.steps[MP.cur]) : null,
                index: inRange ? MP.cur + 1 : MP.cur >= m.steps.length ? m.steps.length : 0, total: m.steps.length,
                percent: parseInt(m.job.getValue('u_percent'), 10) || 0, etaMinutes: this.eta(m.job, m.st, m.facts).eta, etaLeft: U.etaLeft(m.facts, m.st),
                started: U.iso(m.job.getValue('u_started')),
                // The app's Imaging Now rows: the same stuck and follow-up fields as the job brief.
                stuck: U.isObject(m.facts.frozen) ? m.facts.frozen : null, followUps: this.followUpsOf(m.facts) }));
        }

        var waiting = [];
        for (i = 0; i < wait.length; i++) waiting.push(this.dashItem(wait[i], { created: U.iso(wait[i].job.getValue('sys_created_on')) }));

        // One page of finished jobs, newest first.
        var items = [];
        if ((page - 1) * size < finishedTotal) {
            var j = new GlideRecord(T.job);
            if (base) j.addEncodedQuery(base);
            j.addQuery('u_state', 'IN', this.DASH_FINISHED.join(','));
            j.orderByDesc('u_finished');
            j.orderByDesc('sys_created_on');
            j.chooseWindow((page - 1) * size, page * size);
            j.query();
            while (j.next()) {
                var base1 = this.dashBase(j);
                if (base1.lab && !admin) continue;
                var st = String(j.getValue('u_state')), facts = U.parseJson(j.getValue('u_facts'), {}) || {};
                var fin = U.msOf(j.getValue('u_finished')), stm = U.msOf(j.getValue('u_started')), mins = null;
                if (this.isReady(st) && fin && stm) {
                    var mm = Math.round(((U.imagedMs(j) || fin) - stm) / 60000 - U.itMinutes(j));
                    mins = mm >= 0 ? mm : null;
                }
                var sw = facts.software, h = U.isObject(sw) && sw.mode ? this.handOver(j, sw) : null;
                items.push(this.dashItem({ base: base1 }, { state: st, stateLabel: this.LABELS[st] || st, finished: U.iso(j.getValue('u_finished') || j.getValue('sys_updated_on')),
                    minutes: mins, software: h ? { state: h.state, text: h.text } : null }));
            }
        }

        var tc = this.techCodeState(uid);
        return { status: 200, body: {
            scope: scope, lab: showLab, canScopeAll: admin, isAdmin: admin, serverTime: U.iso(new GlideDateTime()),
            techCode: { state: tc.state, expiresOn: tc.expiresOn, daysLeft: tc.daysLeft, warn: tc.warn },
            counts: counts,
            needsAttention: needs, imaging: imaging, waiting: waiting,
            finished: { items: items, page: page, size: size, total: finishedTotal } } };
    },
    // One live list: at most 50 jobs in the given states, oldest first. Each job is kept as plain values (a GlideRecord is reused
    // as it moves), with its plan steps read while the record is current.
    dashLive: function (base, states, order) {
        var j = new GlideRecord(IntuneImagingUtil.TABLES.job), out = [];
        if (base) j.addEncodedQuery(base);
        j.addQuery('u_state', 'IN', states.join(','));
        j.orderBy(order);
        j.setLimit(this.MAX_ITEMS);
        j.query();
        while (j.next()) {
            var b = this.dashBase(j);
            if (b.lab && !this.dash.admin) continue;
            var st = String(j.getValue('u_state'));
            out.push({ id: j.getUniqueValue(), st: st, base: b, job: IntuneImagingApp.frozen(j, this.DASH_FIELDS),
                steps: st === 'scheduled' ? [] : this.planSteps(j), facts: IntuneImagingUtil.parseJson(j.getValue('u_facts'), {}) || {} });
        }
        return out;
    },
    // The fields every dashboard item starts with, then the list's own fields, then lab and startedBy.
    dashBase: function (job) {
        var seq = this.dashSeq(job), serial = String(job.getValue('u_serial') || '');
        return { jobId: job.getUniqueValue(), number: String(job.getValue('u_number') || ''), deviceName: String(job.getValue('u_device_name') || ''),
            serial: serial, sequence: seq.name, lab: this.isLabJob(job) || seq.lab || /^NIM(TEST|CONTRACT)/i.test(serial), startedBy: this.dashWho(job) };
    },
    // Plain follow-ups for IT, as the job brief lists them: BIOS settings left as they were, worn parts; resolved ones left out.
    followUpsOf: function (facts) {
        var U = IntuneImagingUtil, f = facts || {};
        return (U.isObject(f.bios) && f.bios.text && !f.bios.resolved ? [String(f.bios.text)] : []).concat(U.isObject(f.health) && U.isArray(f.health.warnings) && !f.health.resolved ? f.health.warnings.map(function (w) { return 'Device health: ' + String(w); }) : []);
    },
    dashItem: function (x, own, ms) {
        var b = x.base, o = { jobId: b.jobId, number: b.number, deviceName: b.deviceName, serial: b.serial, sequence: b.sequence };
        for (var k in own) if (own.hasOwnProperty(k)) o[k] = own[k];
        o.lab = b.lab;
        o.startedBy = b.startedBy;
        if (ms !== undefined) o.ms = ms;
        return o;
    },
    // The task sequence's name and whether it is a lab sequence, read once per sequence.
    dashSeq: function (job) {
        var id = String(job.getValue('u_sequence') || '');
        if (!id) return { name: '', lab: false };
        if (!this.dash.seqs[id]) {
            var s = new GlideRecord(IntuneImagingUtil.TABLES.sequence), v;
            this.dash.seqs[id] = s.get(id) ? { name: String(s.getDisplayValue() || ''), lab: (v = String(s.getValue('u_lab'))) === '1' || v === 'true' } : { name: '', lab: false };
        }
        return this.dash.seqs[id];
    },
    // Who started the job: the vendor or contractor label, else the person (started, claimed or assigned), else how it started.
    dashWho: function (job) {
        var U = IntuneImagingUtil, w = String(job.getValue('u_started_with') || '');
        if (w === 'vendor') {
            var v = U.parseJson(job.getValue('u_started_by'), null);
            return U.isObject(v) && v.name ? String(v.name) + ' (' + (v.company ? String(v.company) + ', ' : '') + 'contractor)' : 'A vendor or contractor';
        }
        if (w === 'scan') {
            var sv = U.parseJson(job.getValue('u_started_by'), null);
            if (U.isObject(sv) && sv.name) return String(sv.name);
        }
        var who = String(job.getValue('u_requested_by') || '');
        if (!who && job.getValue('u_claim')) who = String(job.u_claim.u_claimed_by || '');
        if (!who && job.getValue('u_assignment')) who = String(job.u_assignment.u_assigned_by || '');
        if (U.isSysId(who)) {
            if (this.dash.names[who] === undefined) {
                var u = new GlideRecord('sys_user');
                this.dash.names[who] = u.get(who) ? String(u.getDisplayValue() || '') : '';
            }
            if (this.dash.names[who]) return this.dash.names[who];
        }
        var HOW = { office: 'Office network', global: 'Global tech password', lab: 'Lab device menu' };
        return HOW.hasOwnProperty(w) ? HOW[w] : null;
    },
    // The last failure text of each stopped step, for many jobs in one query: { 'jobId|stepId': { msg, ms } }.
    dashFailures: function (ids) {
        var U = IntuneImagingUtil, out = {};
        if (!ids.length) return out;
        var ev = new GlideRecord(U.TABLES.event);
        ev.addQuery('u_job', 'IN', ids.join(','));
        ev.addQuery('u_status', 'IN', 'failed,cancelled');
        ev.addNotNullQuery('u_step');
        ev.orderByDesc('sys_created_on');
        ev.setLimit(300);
        ev.query();
        while (ev.next()) {
            var key = ev.getValue('u_job') + '|' + ev.getValue('u_step');
            if (!out[key]) out[key] = { msg: String(ev.getValue('u_message') || ''), ms: U.msOf(ev.getValue('sys_created_on')) };
        }
        return out;
    },

    // ================= jobs =================

    findJob: function (ref) {
        var U = IntuneImagingUtil, r = String(ref || ''), job = new GlideRecord(U.TABLES.job);
        if (U.isSysId(r) && job.get(r)) return job;
        job = new GlideRecord(U.TABLES.job);
        if (/^IMG\d{4,10}$/i.test(r)) {
            job.addQuery('u_number', r.toUpperCase());
            job.setLimit(1);
            job.query();
            if (job.next()) return job;
        }
        U.fail(404, 'not_found', 'There is no imaging job with that ID.');
        return null;
    },
    isLabJob: function (job) {
        var v = String(job.getValue('u_lab'));
        return v === '1' || v === 'true';
    },
    isReady: function (st) { return st === 'ready' || st === 'closed'; },
    deviceText: function (job) {
        return String(job.getValue('u_device_name') || job.getValue('u_serial') || 'A device');
    },
    // One compact row of GET tech/jobs?mine=1.
    row: function (job) {
        var U = IntuneImagingUtil, st = String(job.getValue('u_state')), facts = U.parseJson(job.getValue('u_facts'), {}) || {};
        var step = null, msg = String(job.getValue('u_last_message') || ''), steps = null;
        if (this.LIVE.indexOf(st) >= 0) {
            steps = this.planSteps(job);
            var P = this.progress(job, steps), cur = P.cur >= 0 && P.cur < steps.length ? steps[P.cur] : null;
            if (cur) step = { name: this.stepName(cur), index: P.cur + 1, total: steps.length };
            if (st === 'needs_attention') {
                var na = this.attention(job, steps, P);
                if (na) msg = na.message;
            }
        }
        var sw = this.software(job, facts, false), pw = this.waitOf(st, facts);
        return { jobId: job.getUniqueValue(), number: String(job.getValue('u_number') || ''), deviceName: String(job.getValue('u_device_name') || ''),
            serial: String(job.getValue('u_serial') || ''), sequence: String(job.u_sequence.getDisplayValue() || ''), state: st, stateLabel: pw && !pw.atCap ? pw.statusText : this.LABELS[st] || st,
            percent: this.isReady(st) ? 100 : parseInt(job.getValue('u_percent'), 10) || 0, currentStep: step, personWait: pw,
            message: pw && !pw.atCap ? pw.text : steps ? this.cleanText(msg, steps) : msg.replace(/^Step \S+ failed: /, ''),
            created: U.iso(job.getValue('sys_created_on')), started: U.iso(job.getValue('u_started')), finished: U.iso(job.getValue('u_finished')),
            lab: this.isLabJob(job), software: sw };
    },
    // The plan's steps as the device got them (the job's snapshot), cached per job for this request.
    planSteps: function (job) {
        var id = job.getUniqueValue();
        if (this.snaps[id]) return this.snaps[id];
        var U = IntuneImagingUtil, snap = U.parseJson(job.getValue('u_plan_snapshot'), null), steps = [];
        if (!U.isObject(snap) || !U.isArray(snap.steps)) {
            try { snap = new IntuneImagingPlan({}).snapshotOf(job); } catch (e) { snap = { steps: [] }; }
        }
        var list = U.isArray(snap.steps) ? snap.steps : [];
        for (var i = 0; i < list.length; i++) if (U.isObject(list[i]) && list[i].disabled !== true) steps.push({ id: String(list[i].id || ''), type: String(list[i].type || ''), name: String(list[i].name || '') });
        this.snaps[id] = steps;
        return steps;
    },
    // A wipe sequence: it erases the drives and installs no Windows.
    isWipe: function (steps) {
        var wipe = false, win = false;
        for (var i = 0; i < steps.length; i++) { if (steps[i].type === 'secure-erase') wipe = true; if (steps[i].type === 'windows-apply') win = true; }
        return wipe && !win;
    },
    stepName: function (s) {
        return s ? (s.name || this.typeWords(s.type)) : '';
    },
    typeWords: function (t) {
        var w = String(t || 'A step').replace(/-/g, ' ');
        return w.charAt(0).toUpperCase() + w.slice(1);
    },
    // Where the job is: one aggregate over its device events (per step and status, the first and last report), never the timeline.
    // cur: the plan index of the step running or next to run, -1 before the first plan step, steps.length after the last.
    // rows: the job's rows from stepRows when the caller fetched many jobs at once; left out, this job's are read here.
    progress: function (job, steps, rows) {
        var st = String(job.getValue('u_state')), idx = {}, per = {}, i;
        for (i = 0; i < steps.length; i++) if (steps[i].id && idx[steps[i].id] === undefined) idx[steps[i].id] = i;
        var out = { cur: -1, status: '', per: per, failedId: '' };
        if (this.WAITING.indexOf(st) >= 0) return out;
        if (rows === undefined) rows = this.stepRows([job.getUniqueValue()])[job.getUniqueValue()] || [];
        var RANK = { started: 0, progress: 1, info: 1, succeeded: 2, skipped: 2, failed: 3, cancelled: 3 };
        for (var r = 0; r < rows.length; r++) {
            var id = rows[r].step, status = rows[r].status;
            if (idx[id] === undefined) continue;
            var a = rows[r].a, b = rows[r].b;
            var p = per[id] || (per[id] = { first: a, last: 0, status: '' });
            if (a && a < p.first) p.first = a;
            if (b > p.last || (b === p.last && (RANK[status] || 0) > (RANK[p.status] || 0))) { p.last = b; p.status = status; }
        }
        var top = -1, topAt = 0;
        for (var sid in per) {
            if (!per.hasOwnProperty(sid)) continue;
            if (per[sid].last > topAt || (per[sid].last === topAt && idx[sid] > top)) { topAt = per[sid].last; top = idx[sid]; }
        }
        if (this.isReady(st)) { out.cur = steps.length; return out; }
        if (top < 0) return out;
        var last = per[steps[top].id].status;
        out.status = last;
        out.cur = this.END[last] ? top + 1 : top;
        if (last === 'failed' || last === 'cancelled') out.failedId = steps[top].id;
        return out;
    },
    // One aggregate over the device events of many jobs (per job, step and status, the first and last report): { jobId: [rows] }.
    stepRows: function (ids) {
        var U = IntuneImagingUtil, out = {};
        if (!ids.length) return out;
        var ga = new GlideAggregate(U.TABLES.event);
        ga.addQuery('u_job', 'IN', ids.join(','));
        ga.addQuery('u_phase', 'IN', 'boot,engine,firstboot');
        ga.addNotNullQuery('u_step');
        ga.groupBy('u_job');
        ga.groupBy('u_step');
        ga.groupBy('u_status');
        ga.addAggregate('MIN', 'sys_created_on');
        ga.addAggregate('MAX', 'sys_created_on');
        ga.query();
        while (ga.next()) {
            var j = String(ga.getValue('u_job') || '');
            (out[j] || (out[j] = [])).push({ step: String(ga.getValue('u_step') || ''), status: String(ga.getValue('u_status') || ''),
                a: U.msOf(ga.getAggregate('MIN', 'sys_created_on')), b: U.msOf(ga.getAggregate('MAX', 'sys_created_on')) });
        }
        return out;
    },
    // The plan step at index i belongs to group rank (1 to 5); ranks never go down along the plan.
    ranks: function (steps) {
        var out = [], r = 1;
        for (var i = 0; i < steps.length; i++) {
            var t = this.TYPE_RANK[steps[i].type];
            if (t && t > r) r = t;
            out.push(r);
        }
        return out;
    },
    groups: function (job, steps, P) {
        var U = IntuneImagingUtil, st = String(job.getValue('u_state')), ranks = this.ranks(steps), out = [], g, i;
        var live = this.LIVE.indexOf(st) >= 0, wipe = this.isWipe(steps);
        for (g = 0; g < this.GROUPS.length; g++) {
            var key = this.GROUPS[g][0], name = this.GROUPS[g][1], lo = -1, hi = -1;
            if (g === 0) { lo = -1; hi = -1; }
            else {
                for (i = 0; i < steps.length; i++) if (ranks[i] === g) { if (lo < 0) lo = i; hi = i; }
                if (lo < 0) continue;
            }
            if (key === 'windows' && wipe) name = 'Wipe drives';
            var state = 'todo', at = null, k, p;
            if (g === 0) {
                state = this.WAITING.indexOf(st) >= 0 || (live && P.cur < 0) ? 'now' : P.cur >= 0 ? 'done' : 'todo';
                if (state === 'done') {
                    var first = 0;
                    for (k = 0; k < steps.length; k++) { p = P.per[steps[k].id]; if (p && p.first && (!first || p.first < first)) first = p.first; }
                    at = first ? U.iso(IntuneImagingApp.gdt(first)) : U.iso(job.getValue('u_started'));
                } else if (state === 'now') at = U.iso(job.getValue('u_started') || job.getValue('sys_created_on'));
            } else if (P.cur > hi) {
                state = 'done';
                var lastAt = 0;
                for (k = lo; k <= hi; k++) { p = P.per[steps[k].id]; if (p && p.last > lastAt) lastAt = p.last; }
                at = key === 'ready' && job.getValue('u_finished') && this.isReady(st) ? U.iso(job.getValue('u_finished')) : lastAt ? U.iso(IntuneImagingApp.gdt(lastAt)) : null;
            } else if (P.cur >= lo && live) {
                state = 'now';
                var firstAt = 0;
                for (k = lo; k <= hi; k++) { p = P.per[steps[k].id]; if (p && p.first && (!firstAt || p.first < firstAt)) firstAt = p.first; }
                at = firstAt ? U.iso(IntuneImagingApp.gdt(firstAt)) : null;
            }
            out.push({ key: key, name: name, state: state, at: at });
        }
        return out;
    },
    // Needs attention: the stopped step by its own name, the device's reason in plain words, and whether Retry and Skip can go.
    // failed: the stopped step's last failure text when the caller already read it for many jobs at once (dashFailures).
    attention: function (job, steps, P, failed) {
        var U = IntuneImagingUtil, s = null, i, msg = '', last = String(job.getValue('u_last_message') || '');
        var id = P.failedId || (P.cur >= 0 && P.cur < steps.length ? steps[P.cur].id : '');
        for (i = 0; i < steps.length; i++) if (steps[i].id === id) s = steps[i];
        if (P.failedId && typeof failed === 'string') msg = failed;
        else if (P.failedId) {
            var ev = new GlideRecord(U.TABLES.event);
            ev.addQuery('u_job', job.getUniqueValue());
            ev.addQuery('u_step', P.failedId);
            ev.addQuery('u_status', 'IN', 'failed,cancelled');
            ev.orderByDesc('sys_created_on');
            ev.setLimit(1);
            ev.query();
            if (ev.next()) msg = String(ev.getValue('u_message') || '');
        }
        var lost = /^Lost contact/i.test(last), pending = String(job.getValue('u_control') || 'none') !== 'none';
        // (26) At a person wait's 3-day cap nothing failed: Keep Waiting 3 More Days, Skip the Sign-In (or the Dashboard Setup) or Cancel.
        var pw = this.waitOf(String(job.getValue('u_state')), U.parseJson(job.getValue('u_facts'), {}) || {});
        if (pw && pw.atCap) return { step: null, stepId: null, message: pw.text, lostContact: false, canRetry: false, canSkip: !pending, canKeepWaiting: !pending,
            pending: pending ? String(job.getValue('u_control')) : null, personWait: pw };
        if (lost || !msg) msg = last || 'The device stopped and is waiting for IT.';
        msg = this.cleanText(msg, steps);
        return { step: s ? this.stepName(s) : null, stepId: s ? s.id : null, message: msg, lostContact: lost,
            canRetry: !lost && !pending, canSkip: !lost && !pending, canKeepWaiting: false, pending: pending ? String(job.getValue('u_control')) : null, personWait: null };
    },
    // (26) IntuneImagingUtil.personWaitOf plus text: one sentence for the app, the same words as the job page. who is user or tech;
    // statusText is the status ("Waiting on the user"); atCap is the 3-day limit (Needs Attention, Keep Waiting 3 More Days).
    waitOf: function (st, facts) {
        var pw = IntuneImagingUtil.personWaitOf(st, facts);
        if (!pw) return null;
        var tech = pw.kind === 'dashboardSetup', took = pw.imagingMinutes !== null ? 'Imaging done in ' + IntuneImagingApp.minutes(pw.imagingMinutes) + '. ' : 'Imaging done. ';
        pw.text = pw.atCap ? (tech ? 'The dashboard setup has not been finished for 3 days.' : 'The user has not signed in for 3 days.') :
            took + (tech ? 'Waiting for the tech to pick a dashboard and type its password on the device.' : 'Waiting for the user to connect the VPN and sign in once.') +
            (pw.quiet ? ' The device may be off or asleep, which is normal while it waits.' : '');
        return pw;
    },
    // A device message without raw step ids: "Step s7 failed: " goes, and "step s17b" reads as the step's name.
    cleanText: function (text, steps) {
        // Log stamps ("2026-11-06 18:05:31") and machine markers ("NIMBUS-SET Name=value") are for the logs, not for a person.
        var t = String(text || '').replace(/^Step \S+ failed: /, '').replace(/\s*\b\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d\b\s*/g, ' ')
            .replace(/\s*NIMBUS-SET \S+/g, '').replace(/\s{2,}/g, ' ').replace(/^\s+|\s+$/g, ''), names = {};
        for (var i = 0; i < steps.length; i++) if (steps[i].id) names[steps[i].id.toLowerCase()] = this.stepName(steps[i]);
        t = t.replace(/\b([Ss]tep)\s+([A-Za-z0-9_-]{1,20})\b/g, function (m, w, id) { var n = names[id.toLowerCase()]; return n ? w + ' "' + n + '"' : m; });
        return t.charAt(0).toUpperCase() + t.slice(1);
    },
    // The sequence's usual minutes from Start to Ready: the median of its last 10 finished jobs (lab jobs for a lab job, real ones
    // otherwise), time waiting for IT left out. null with fewer than 3.
    usualMinutes: function (job) {
        // A job that has not finished is never among the 10, so its answer is the sequence's: kept per sequence for this request.
        var key = this.isReady(String(job.getValue('u_state'))) ? '' : job.getValue('u_sequence') + '|' + this.isLabJob(job);
        if (key) {
            this.usualCache = this.usualCache || {};
            if (this.usualCache.hasOwnProperty(key)) return this.usualCache[key];
            return (this.usualCache[key] = this.usualOf(job));
        }
        return this.usualOf(job);
    },
    usualOf: function (job) {
        var U = IntuneImagingUtil, j = new GlideRecord(U.TABLES.job), mins = [];
        j.addQuery('u_sequence', job.getValue('u_sequence'));
        j.addQuery('u_state', 'IN', 'ready,closed');
        j.addQuery('u_lab', this.isLabJob(job));
        j.addNotNullQuery('u_started');
        j.addNotNullQuery('u_finished');
        j.addQuery('sys_id', '!=', job.getUniqueValue());
        j.orderByDesc('u_finished');
        j.setLimit(10);
        j.query();
        while (j.next()) {
            var st = U.msOf(j.getValue('u_started')), done = U.imagedMs(j) || U.msOf(j.getValue('u_finished'));
            var m = (done - st) / 60000 - U.itMinutes(j);
            if (m >= 3 && m <= 600) mins.push(m);
        }
        if (mins.length < 3) return null;
        mins.sort(function (a, b) { return a - b; });
        var h = Math.floor(mins.length / 2);
        return Math.round(mins.length % 2 ? mins[h] : (mins[h - 1] + mins[h]) / 2);
    },
    // Minutes left: the usual minutes before the start, then the usual minutes less the time since Start (time waiting for IT left
    // out); null once past the usual time or without a usual time. { usual, eta }.
    eta: function (job, st, facts) {
        var U = IntuneImagingUtil, usual = this.usualMinutes(job), eta = null;
        // The device's own count comes first (engine 0.13.97); 0 means Almost done.
        var left = U.etaLeft(facts, st);
        if (left !== null) return { usual: usual, eta: left < 45 ? 0 : Math.max(1, Math.round(left / 60)), etaLeft: left };
        if (usual !== null) {
            if (this.WAITING.indexOf(st) >= 0) eta = usual;
            else if (this.LIVE.indexOf(st) >= 0 && job.getValue('u_started')) {
                var it = facts.imaging && typeof facts.imaging.itMinutes === 'number' ? facts.imaging.itMinutes : 0;
                var gone = (U.nowMs() - U.msOf(job.getValue('u_started'))) / 60000 - it;
                eta = gone < usual ? Math.max(1, Math.round(usual - gone)) : null;
            }
        }
        return { usual: usual, eta: eta };
    },
    // The software choice (facts.software) and where its hand-over to IntuneSync stands. The bridge (IntuneDeployBridge.jobStatus)
    // answers when IntuneSync has it; until then facts.software.handedOver, else waiting or expired.
    software: function (job, facts, withApps) {
        var U = IntuneImagingUtil, sw = facts && facts.software;
        if (!U.isObject(sw) || !sw.mode) return null;
        var apps = U.isArray(sw.apps) ? sw.apps : [];
        var name = sw.mode === 'profile' ? (sw.profile && sw.profile.name ? 'The ' + sw.profile.name + ' profile' : 'A deployment profile') :
            sw.mode === 'apps' ? apps.length + (apps.length === 1 ? ' app' : ' apps') : 'Nothing extra';
        var out = { mode: String(sw.mode), name: name, handOver: this.handOver(job, sw) };
        if (withApps) out.apps = apps.slice(0, 100).map(function (a) { return String(a && a.name || ''); });
        return out;
    },
    handOver: function (job, sw) {
        var U = IntuneImagingUtil, st = String(job.getValue('u_state')), b = this.bridge();
        if (b) {
            try {
                var r = b.jobStatus(job.getUniqueValue());
                if (r && /^(waiting|done|failed|expired)$/.test(String(r.state))) return { state: String(r.state), text: String(r.text || '').slice(0, 300), at: r.at ? String(r.at) : null, bridge: true };
            } catch (e) { gs.warn('Nimbus: IntuneDeployBridge.jobStatus failed for ' + job.getValue('u_number') + ': ' + (e && e.message ? e.message : e)); }
        }
        if (sw.handedOver) return { state: 'done', text: 'IntuneSync has the software list.', at: typeof sw.handedOver === 'string' ? sw.handedOver : null, bridge: !!b };
        if (st === 'cancelled' || st === 'rolled_back') return { state: 'expired', text: 'The job ended, so no software is handed over.', at: null, bridge: !!b };
        if (sw.expires && U.msOfIso(sw.expires) && U.msOfIso(sw.expires) < U.nowMs()) return { state: 'expired', text: 'The software choice expired before IntuneSync picked it up.', at: String(sw.expires), bridge: !!b };
        return { state: 'waiting', text: this.isReady(st) ? 'Waiting for IntuneSync to pick up the software list.' : 'IntuneSync installs it after the device joins Intune.', at: null, bridge: !!b };
    },
    bridge: function () {
        if (this.bridgeObj !== undefined) return this.bridgeObj;
        this.bridgeObj = null;
        try {
            if (typeof IntuneDeployBridge !== 'undefined') {
                var b = new IntuneDeployBridge();
                if (typeof b.jobStatus === 'function') this.bridgeObj = b;
            }
        } catch (e) { this.bridgeObj = null; }
        return this.bridgeObj;
    },

    // ================= tech code =================
    // The caller's own code without its value: none, current, warn, expired or off. Two small queries, as the page banner.
    techCodeState: function (uid) {
        var U = IntuneImagingUtil, M = IntuneImagingMenu, out = { state: 'none', expiresOn: null, expiresAt: null, daysLeft: null, warn: false, warnDays: null };
        var days = M.tcDays(IntuneImagingApp.settingsOf(['nimbus.techcode.expire_days', 'nimbus.techcode.warn_days']));
        out.warnDays = days.warn;
        var r = this.codeRow(uid);
        if (!r) return out;
        if (String(r.getValue('u_active')) === '0' || String(r.getValue('u_active')) === 'false') { out.state = 'off'; return out; }
        var exp = M.tcExpiresMs(r, days), now = U.nowMs();
        if (!exp || !r.getValue('u_code_hash')) return out;
        out.expiresAt = U.iso(M.gdt(exp));
        out.expiresOn = M.localDay(exp);
        if (exp <= now) { out.state = 'expired'; out.daysLeft = 0; out.warn = true; return out; }
        out.daysLeft = M.daysLeft(exp, now);
        out.state = out.daysLeft <= days.warn ? 'warn' : 'current';
        out.warn = out.state === 'warn';
        return out;
    },
    codeRow: function (uid) {
        if (!IntuneImagingUtil.isSysId(uid)) return null;
        var r = IntuneImagingMenu.accessGr();
        r.addQuery('u_kind', 'techcode');
        r.addQuery('u_user', uid);
        r.orderByDesc('sys_created_on');
        r.setLimit(1);
        r.query();
        return r.next() ? r : null;
    },

    // ================= notifications =================
    // Every notification of the last 7 days for the caller, newest first, with unread counted over all of them.
    notes: function () {
        var U = IntuneImagingUtil, uid = gs.getUserID(), admin = U.isNimbusAdmin(), now = U.nowMs(), floor = now - 7 * this.DAY, items = [];
        this.jobNotes(uid, admin, floor, items);
        this.codeNotes(uid, now, items);
        if (admin) this.adminNotes(now, floor, items);
        var seen = {}, list = [];
        items.sort(function (a, b) { return b.ms - a.ms; });
        for (var i = 0; i < items.length; i++) {
            if (items[i].ms < floor || items[i].ms > now + 60000 || seen[items[i].id]) continue;
            seen[items[i].id] = true;
            list.push(items[i]);
        }
        var read = this.readSet(), from = this.readFrom(now), unread = 0;
        for (var k = 0; k < list.length; k++) {
            list[k].read = list[k].ms < from || !!read.has[IntuneImagingApp.hash(list[k].id)];
            if (!list[k].read) unread++;
        }
        return { items: list, unread: unread, floor: floor };
    },
    publicItem: function (x) {
        var link = { screen: x.screen };
        if (x.jobId) link.jobId = x.jobId;
        if (x.url) link.url = x.url;
        var o = { id: x.id, at: IntuneImagingUtil.iso(IntuneImagingApp.gdt(x.ms)), kind: x.kind, severity: x.severity, title: x.title, text: x.text, link: link, read: !!x.read };
        if (x.lab) o.lab = true;
        return o;
    },
    sinceMs: function (floor) {
        var s = String(this.ctx.query.since || '');
        if (!s) return floor;
        var ms = IntuneImagingUtil.msOfIso(s);
        if (!ms) IntuneImagingUtil.fail(400, 'bad_request', 'since must be a UTC time such as 2026-11-06T18:00:00Z.');
        return Math.max(ms, floor);
    },
    readSet: function () {
        var v = String(gs.getUser().getPreference(this.PREF_READ) || ''), list = v ? v.split(',') : [], has = {};
        for (var i = 0; i < list.length; i++) if (list[i]) has[list[i]] = true;
        return { list: list.filter(function (x) { return !!x; }), has: has };
    },
    // When the caller first opened notifications: anything older counts as read, so a new app user does not start with a week of
    // unread items. Saved once, on the first call.
    readFrom: function (now) {
        var v = String(gs.getUser().getPreference(this.PREF_FROM) || '');
        var ms = v && v !== 'null' ? IntuneImagingUtil.msOfIso(v) : 0;
        if (ms) return ms;
        gs.getUser().savePreference(this.PREF_FROM, IntuneImagingUtil.iso(IntuneImagingApp.gdt(now)));
        return now;
    },
    // The caller's jobs: Needs attention (with the step's own name), Ready (with the imaging time), cancelled or rolled back,
    // lost contact, and the software hand-over once IntuneSync answers. A technician who is not an admin never sees lab runs;
    // an admin sees them flagged.
    jobNotes: function (uid, admin, floor, items) {
        var U = IntuneImagingUtil, T = U.TABLES, jobs = {}, ids = [], floorGdt = IntuneImagingApp.gdt(floor);
        var j = new GlideRecord(T.job);
        j.addEncodedQuery(IntuneImagingApp.mineQuery(uid));
        j.addQuery('sys_updated_on', '>=', floorGdt.getValue());
        if (!admin) j.addEncodedQuery('u_lab!=true');
        j.orderByDesc('sys_updated_on');
        j.setLimit(60);
        j.query();
        while (j.next()) {
            var id = j.getUniqueValue(), st = String(j.getValue('u_state')), lab = this.isLabJob(j), dev = this.deviceText(j), num = String(j.getValue('u_number') || '');
            jobs[id] = { dev: dev, num: num, lab: lab, gr: null };
            ids.push(id);
            var fin = U.msOf(j.getValue('u_finished')), url = 'intune_imaging_job.do?job=' + id + '&inapp=1';
            if (this.isReady(st) && fin) {
                var mins = Math.round(((U.imagedMs(j) || fin) - U.msOf(j.getValue('u_started') || j.getValue('sys_created_on'))) / 60000 - U.itMinutes(j));
                var wiped = this.isWipe(this.planSteps(j));
                items.push({ id: 'rd-' + id, ms: fin, kind: 'ready', severity: 'info', title: dev + (wiped ? ' is wiped' : ' is ready'), lab: lab, screen: 'job', jobId: id, url: url,
                    text: num + ' finished ' + String(j.u_sequence.getDisplayValue() || 'its task sequence') + (mins >= 1 ? ' in ' + IntuneImagingApp.minutes(mins) : '') + '.' });
            } else if (st === 'cancelled' || st === 'rolled_back') {
                var at = fin || U.msOf(j.getValue('sys_updated_on'));
                var why = String(j.getValue('u_last_message') || '');
                items.push({ id: 'cx-' + id, ms: at, kind: st, severity: 'warn', title: dev + (st === 'cancelled' ? ' was cancelled' : ' was rolled back'), lab: lab, screen: 'job', jobId: id, url: url,
                    text: num + (st === 'cancelled' ? ' was cancelled' : ' was rolled back') + (why && !/^Ready/.test(why) ? ': ' + IntuneImagingApp.sentence(this.cleanText(why, this.planSteps(j))) : '.') });
            }
            var facts = U.parseJson(j.getValue('u_facts'), {}) || {};
            if (U.isObject(facts.software) && (facts.software.handedOver || this.bridge())) {
                var h = this.handOver(j, facts.software);
                if (h.state === 'done' || h.state === 'failed') {
                    var hms = h.at ? U.msOfIso(h.at) : 0;
                    items.push({ id: 'sw-' + id + '-' + h.state, ms: hms || U.msOf(j.getValue('sys_updated_on')), kind: 'software', severity: h.state === 'done' ? 'info' : 'bad',
                        title: h.state === 'done' ? 'Software handed over for ' + dev : 'Software hand-over failed for ' + dev, text: IntuneImagingApp.sentence(h.text), lab: lab, screen: 'job', jobId: id, url: url });
                }
            }
        }
        if (!ids.length) return;
        // Stops on a failed step (the device's own summary event, no step) and lost contact (ServiceNow's 5-minute check). A cancel the
        // caller pressed themselves is not news to them.
        var ev = new GlideRecord(T.event), base = 'u_jobIN' + ids.join(',') + '^sys_created_on>=' + floorGdt.getValue();
        ev.addEncodedQuery(base + '^u_phaseINboot,engine,firstboot^u_status=failed^u_stepISEMPTY^NQ' + base + '^u_phase=server^u_messageSTARTSWITHLost contact^ORu_messageSTARTSWITHCancelled by ^ORu_messageSTARTSWITHThe user has not signed in^ORu_messageSTARTSWITHThe dashboard setup has not');
        ev.orderByDesc('sys_created_on');
        ev.setLimit(60);
        ev.query();
        var me = 'Cancelled by ' + gs.getUserDisplayName() + ':', looked = 0;
        while (ev.next()) {
            var jid = String(ev.getValue('u_job')), J = jobs[jid], ems = U.msOf(ev.getValue('sys_created_on')), msg = String(ev.getValue('u_message') || '');
            if (!J) continue;
            var jurl = 'intune_imaging_job.do?job=' + jid + '&inapp=1';
            if (String(ev.getValue('u_phase')) === 'server') {
                if (msg.indexOf(me) === 0) { for (var x = 0; x < items.length; x++) if (items[x].id === 'cx-' + jid) items[x].mine = true; continue; }
                if (/^Lost contact/.test(msg)) items.push({ id: 'lc-' + ev.getUniqueValue(), ms: ems, kind: 'lost_contact', severity: 'bad', title: J.dev + ' lost contact', lab: J.lab, screen: 'job', jobId: jid, url: jurl,
                    text: J.num + ': nothing from the device for 30 minutes. It carries on by itself if the device reports again.' });
                // (26) A person wait reached its 3-day cap.
                else if (/^The (user|dashboard setup) has not/.test(msg)) items.push({ id: 'wc-' + ev.getUniqueValue(), ms: ems, kind: 'needs_attention', severity: 'bad', title: J.dev + ' needs attention', lab: J.lab, screen: 'job', jobId: jid, url: jurl,
                    text: J.num + ': ' + (/^The user/.test(msg) ? 'The user has not signed in for 3 days.' : 'The dashboard setup has not been finished for 3 days.') + ' Keep waiting, skip it, or cancel the job.' });
                continue;
            }
            // The failed step before this stop, by its own name (at most 10 lookups per call).
            var stepName = '', why = '';
            if (looked++ < 10) {
                var f = new GlideRecord(T.event);
                f.addQuery('u_job', jid);
                f.addQuery('u_status', 'failed');
                f.addNotNullQuery('u_step');
                f.addQuery('sys_created_on', '<=', ev.getValue('sys_created_on'));
                f.orderByDesc('sys_created_on');
                f.setLimit(1);
                f.query();
                if (f.next()) {
                    if (!J.gr) { J.gr = new GlideRecord(T.job); J.gr.get(jid); }
                    var steps = this.planSteps(J.gr), sid = String(f.getValue('u_step'));
                    for (var s = 0; s < steps.length; s++) if (steps[s].id === sid) stepName = this.stepName(steps[s]);
                    why = this.cleanText(String(f.getValue('u_message') || ''), steps);
                }
            }
            items.push({ id: 'na-' + ev.getUniqueValue(), ms: ems, kind: 'needs_attention', severity: 'bad', title: J.dev + ' needs attention', lab: J.lab, screen: 'job', jobId: jid, url: jurl,
                text: (stepName ? stepName + ' failed' : 'A step failed') + (why ? ': ' + IntuneImagingApp.sentence(why) : '. Open the job to retry or skip it.') });
        }
        for (var y = items.length - 1; y >= 0; y--) if (items[y].mine) items.splice(y, 1);
    },
    // The caller's own tech code: once when it enters the warning days, once 1 day before it ends, then when it has expired. The
    // ids carry the code's made time, so a new code starts fresh.
    codeNotes: function (uid, now, items) {
        var U = IntuneImagingUtil, M = IntuneImagingMenu, r = this.codeRow(uid);
        if (!r || String(r.getValue('u_active')) === '0' || String(r.getValue('u_active')) === 'false' || !r.getValue('u_code_hash')) return;
        var days = M.tcDays(IntuneImagingApp.settingsOf(['nimbus.techcode.expire_days', 'nimbus.techcode.warn_days'])), exp = M.tcExpiresMs(r, days);
        if (!exp) return;
        var made = U.msOf(r.getValue('u_code_made')), on = M.dayText(exp, false), url = 'intune_imaging_overview.do?inapp=1#my-tech-code';
        var warnAt = exp - days.warn * this.DAY, dayAt = exp - this.DAY;
        if (now >= warnAt && warnAt > made && days.warn > 1) items.push({ id: 'tc-w-' + made, ms: warnAt, kind: 'techcode_warning', severity: 'warn', title: 'Your tech code ends soon', screen: 'techcode', url: url,
            text: 'Your tech code stops working on ' + on + '. Get a new code before then.' });
        if (now >= dayAt && dayAt > made) items.push({ id: 'tc-d-' + made, ms: dayAt, kind: 'techcode_last_day', severity: 'warn', title: 'Your tech code ends tomorrow', screen: 'techcode', url: url,
            text: 'Your tech code stops working on ' + on + '. Get a new code now so devices keep accepting it.' });
        if (now >= exp) items.push({ id: 'tc-x-' + made, ms: exp, kind: 'techcode_expired', severity: 'bad', title: 'Your tech code has expired', screen: 'techcode', url: url,
            text: 'Devices no longer accept your tech code. Get a new code in My Tech Code.' });
    },
    // For Nimbus Admins: the IT alerts of Imaging Status's log that need someone (a device locked after wrong codes, a background
    // app missing after Ready, Nimbus Server offline and back, a link, certificate or sign-in expiring, a new site a technician
    // typed that Sites does not have yet), vendor codes ending and
    // task sequence versions waiting for approval. Each links to the Nimbus page that fixes it.
    adminNotes: function (now, floor, items) {
        var U = IntuneImagingUtil, M = IntuneImagingMenu, T = U.TABLES;
        var log = U.parseJson(IntuneImagingApp.settingsOf(['nimbus.state.alerts'])['nimbus.state.alerts'] || '', []) || [];
        var media = 'intune_imaging_media.do?inapp=1', settings = 'intune_imaging_settings.do?inapp=1';
        var EXP = { 'Server Links': ['The Nimbus Server links', media, true], 'Request Signing': ['The request signing certificate', settings + '#server', false],
            'Update Sign-In': ['The Nimbus Server update sign-in', media, false], 'Entra Enrollment Package': ['The Entra enrollment package', settings + '#secrets', false] };
        for (var i = 0; U.isArray(log) && i < log.length; i++) {
            var e = log[i], text = String(e && e.text || ''), ms = e && e.at ? U.msOfIso(e.at) : 0, m;
            if (!ms || ms < floor) continue;
            var id = 'al-' + IntuneImagingApp.hash(String(e.at) + '|' + text), it = null;
            if ((m = /^Device (\S+) locked for (\d+) minutes after (\d+) wrong tech codes/.exec(text))) {
                it = { kind: 'device_locked', severity: 'warn', title: 'A device was locked after wrong tech codes', text: text, screen: 'admin', url: settings + '#access' };
            } else if ((m = /^(.*) \((IMG\d+)\): (.*) did not install/.exec(text))) {
                it = { kind: 'app_missing', severity: 'bad', title: 'An app did not install on ' + m[1], text: text, screen: 'job', url: null, num: m[2] };
            } else if ((m = /^Nimbus Server: (Offline|Late|Not Installed)\. ?(.*)$/.exec(text))) {
                it = { kind: 'server_offline', severity: e.state === 'bad' ? 'bad' : 'warn', title: m[1] === 'Not Installed' ? 'Nimbus Server is not installed' : m[1] === 'Late' ? 'Nimbus Server is late checking in' : 'Nimbus Server is offline',
                    text: m[2] || text, screen: 'admin', url: media };
            } else if (/^Nimbus Server( \([^)]*\))? recovered\./.test(text)) {
                it = { kind: 'server_online', severity: 'info', title: 'Nimbus Server is back online', text: text, screen: 'admin', url: media };
            } else if ((m = /^New site ([A-Z0-9]{2,5}) was used on (IMG\d+) by /.exec(text))) {
                // A technician typed a site Sites does not have yet (once per code): the admin adds it under Settings, Sites and Naming.
                it = { kind: 'new_site', severity: 'warn', title: 'New site ' + m[1] + ' needs adding to Sites', text: text, screen: 'admin', url: settings + '#naming' };
            } else if ((m = /^New Windows release (.+?) found: /.exec(text))) {
                // The daily Windows check found a release it had not seen: it is in Testing for a lab run, then an admin approves it.
                it = { kind: 'new_windows_release', severity: 'warn', title: 'New Windows release ' + m[1] + ' found', text: text, screen: 'admin', url: 'intune_imaging_content.do?inapp=1' };
            } else if ((m = /^(Server Links|Request Signing|Update Sign-In|Entra Enrollment Package): (Expiring|Expired)\.? ?(.*)$/.exec(text))) {
                var x = EXP[m[1]];
                it = { kind: 'expiring', severity: m[2] === 'Expired' || e.state === 'bad' ? 'bad' : 'warn', text: m[3] || text, screen: 'admin', url: x[1],
                    title: x[0] + (m[2] === 'Expired' ? (x[2] ? ' have expired' : ' has expired') : (x[2] ? ' expire soon' : ' expires soon')) };
            }
            if (!it) continue;
            it.id = id;
            it.ms = ms;
            if (it.num) {
                var jg = new GlideRecord(T.job);
                jg.addQuery('u_number', it.num);
                jg.setLimit(1);
                jg.query();
                if (jg.next()) { it.jobId = jg.getUniqueValue(); it.url = 'intune_imaging_job.do?job=' + it.jobId + '&inapp=1'; it.lab = this.isLabJob(jg); }
                else { it.screen = 'admin'; it.url = 'intune_imaging_jobs.do?inapp=1'; }
            }
            items.push(it);
        }
        // Vendor and contractor codes that end within the warning days (or ended this week).
        var days = M.tcDays(IntuneImagingApp.settingsOf(['nimbus.techcode.expire_days', 'nimbus.techcode.warn_days']));
        var v = M.accessGr();
        v.addQuery('u_kind', 'vendor');
        v.addQuery('u_active', true);
        v.addNotNullQuery('u_code_made');
        v.setLimit(200);
        v.query();
        while (v.next()) {
            var exp = M.tcExpiresMs(v, days);
            if (!exp || !v.getValue('u_code_hash')) continue;
            var startAt = exp - days.warn * this.DAY, who = String(v.getValue('u_vendor_name') || 'A vendor'), co = String(v.getValue('u_vendor_company') || '');
            if (now < startAt || exp < floor) continue;
            var ended = exp <= now;
            items.push({ id: 'vc-' + IntuneImagingApp.hash(v.getUniqueValue() + '|' + exp), ms: ended ? exp : startAt, kind: ended ? 'vendor_code_ended' : 'vendor_code_ending', severity: ended ? 'bad' : 'warn',
                title: ended ? 'A vendor code has ended' : 'A vendor code ends soon', screen: 'admin', url: settings + '#access',
                text: 'The tech code for ' + who + (co ? ' (' + co + ')' : '') + (ended ? ' stopped working on ' : ' stops working on ') + M.dayText(exp, false) + '. ' + (ended ? 'Give them a new code if they still need one.' : 'Give them a new code if they still need one after that.') });
        }
        // Task sequence versions waiting for an admin.
        var q = new GlideRecord(T.version);
        q.addQuery('u_state', 'awaiting_approval');
        q.orderByDesc('sys_updated_on');
        q.setLimit(20);
        q.query();
        while (q.next()) {
            var seqName = String(q.u_sequence.getDisplayValue() || 'A task sequence'), ver = parseInt(q.getValue('u_version'), 10) || 0;
            var vlab = String(q.u_sequence.u_lab) === 'true' || String(q.u_sequence.u_lab) === '1';
            items.push({ id: 'vw-' + q.getUniqueValue(), ms: U.msOf(q.getValue('sys_updated_on')), kind: 'version_waiting', severity: 'info', lab: vlab,
                title: 'A task sequence version waits for approval', screen: 'admin', url: 'intune_imaging_sequence.do?id=' + q.getValue('u_sequence') + '&inapp=1',
                text: seqName + (ver ? ' version ' + ver : '') + ' waits for an admin to review and approve it.' });
        }
    },

    jsonBody: function () {
        var text = this.ctx.body === null || this.ctx.body === undefined ? '' : String(this.ctx.body);
        if (!text.replace(/\s/g, '')) return {};
        var o;
        try { o = JSON.parse(text); } catch (e) { IntuneImagingUtil.fail(400, 'bad_request', 'The body is not valid JSON.'); }
        if (!IntuneImagingUtil.isObject(o)) IntuneImagingUtil.fail(400, 'bad_request', 'The body must be a JSON object.');
        return o;
    },

    type: 'IntuneImagingApp'
};

// 401 when not signed in, 403 without the exact Nimbus Technician role (the Nimbus Admin role contains it; a ServiceNow admin
// without it is refused). The same check as IntuneImagingUtil.requireRole, in plain sentences for the app.
IntuneImagingApp.requireTech = function () {
    var U = IntuneImagingUtil;
    if (!gs.getSession().isLoggedIn() || gs.getUserName() === 'guest') U.fail(401, 'unauthorized', 'Sign in to ServiceNow first.');
    if (!U.pageAllowed('tech')) U.fail(403, 'forbidden', 'You need the Nimbus Technician role to use Imaging. Ask a Nimbus admin to add you.');
};
// The caller's jobs: the ones they started (or a device menu opened with their code), claimed, or assigned.
IntuneImagingApp.mineQuery = function (uid) {
    return 'u_requested_by=' + uid + '^ORu_claim.u_claimed_by=' + uid + '^ORu_assignment.u_assigned_by=' + uid;
};
// Lab runs left out (a lab job, a lab serial or a lab task sequence), for technicians who are not admins.
IntuneImagingApp.NO_LAB = 'u_lab!=true^u_serialNOT LIKENIMTEST^ORu_serialISEMPTY^u_serialNOT LIKENIMCONTRACT^ORu_serialISEMPTY' +
    '^u_sequence.u_lab!=true^ORu_sequenceISEMPTY';
// A job's values as they are now, read through getValue and getUniqueValue like the record, for lists kept past the record's loop.
IntuneImagingApp.frozen = function (gr, fields) {
    var v = {}, id = gr.getUniqueValue();
    for (var i = 0; i < fields.length; i++) v[fields[i]] = gr.getValue(fields[i]);
    return { getValue: function (f) { return v.hasOwnProperty(f) ? v[f] : null; }, getUniqueValue: function () { return id; } };
};
// Midnight today in the system time zone (the instance's default, as tech code days), in ms.
IntuneImagingApp.midnightMs = function () {
    var M = IntuneImagingMenu, now = IntuneImagingUtil.nowMs(), g = M.sysGdt(now);
    try { g.setDisplayValueInternal(M.localDay(now) + ' 00:00:00'); } catch (e) { return now - 86400000; }
    return g.getNumericValue();
};
// A few settings rows by name (never the whole settings table).
IntuneImagingApp.settingsOf = function (names) {
    var out = {}, s = new GlideRecord(IntuneImagingUtil.TABLES.setting);
    s.addQuery('u_name', 'IN', names.join(','));
    s.query();
    while (s.next()) out[String(s.getValue('u_name'))] = String(s.getValue('u_value') || '');
    return out;
};
// The site codes a technician is limited to (Settings, Access), or null for every site. As IntuneImagingMenu.siteScope.
IntuneImagingApp.siteScope = function (uid) {
    var U = IntuneImagingUtil, groups = [], gm = new GlideRecord('sys_user_grmember');
    gm.addQuery('user', uid);
    gm.query();
    while (gm.next()) groups.push(gm.getValue('group'));
    var acc = IntuneImagingMenu.accessGr();
    acc.addQuery('u_active', true);
    acc.addQuery('u_kind', 'grant');
    var q = acc.addQuery('u_user', uid);
    if (groups.length) q.addOrCondition('u_group', 'IN', groups.join(','));
    acc.query();
    var limited = false, ids = [];
    while (acc.next()) {
        var sites = String(acc.getValue('u_sites') || '');
        if (!sites) return null;
        limited = true;
        ids.push(sites);
    }
    if (!limited) return null;
    var codes = {}, s = new GlideRecord(U.TABLES.site);
    s.addQuery('sys_id', 'IN', ids.join(','));
    s.query();
    while (s.next()) codes[String(s.getValue('u_code')).toUpperCase()] = true;
    return Object.keys(codes).sort();
};
// FNV-1a, 8 hex characters: the read list keeps these, not the ids.
IntuneImagingApp.hash = function (s) {
    var h = 0x811c9dc5, t = String(s);
    for (var i = 0; i < t.length; i++) {
        h ^= t.charCodeAt(i);
        h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
};
IntuneImagingApp.minutes = function (m) {
    var n = Math.round(m);
    if (n < 1) return 'under a minute';
    if (n === 1) return '1 minute';
    if (n < 120) return n + ' minutes';
    return Math.floor(n / 60) + ' h ' + (n % 60) + ' min';
};
// Text as a sentence: a capital first letter and a full stop.
IntuneImagingApp.sentence = function (t) {
    var s = String(t || '').replace(/^\s+|\s+$/g, '');
    if (!s) return '';
    s = s.charAt(0).toUpperCase() + s.slice(1);
    return /[.!?]$/.test(s) ? s : s + '.';
};
IntuneImagingApp.gdt = function (ms) {
    var g = new GlideDateTime();
    g.setNumericValue(ms);
    return g;
};
