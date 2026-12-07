/**
 * Nimbus device API and technician actions (docs/03-api-contract.md, architecture 3, 4a, 7).
 * Device handlers run without ServiceNow sign-in (guest) and trust only the contract's tokens:
 * the claim token from boot/hello and the job token, both stored as SHA-256 hashes. An
 * assignment hands over a job token only when one of these holds: the caller's address (as
 * ServiceNow sees it) is an office address in nimbus.hello.assigned_sources; the hello's hardware
 * UUID matches the one ServiceNow already knows for the serial (CMDB cmdb_serial_number, type
 * uuid, or the Nimbus agent record); or it is a lab serial and nimbus.lab.enabled is true. Any
 * other hello gets a claim code and IT gets a timeline event; a second hello for a running
 * assigned job revokes its token. Nothing a device can call creates, approves or claims a job:
 * that is the tech* handlers, which need a signed-in user holding x_intune_imaging exactly
 * (IntuneImagingUtil.requireRole; a ServiceNow admin without it is refused). Called through
 * IntuneImagingRest; each handler returns
 * { status, body } or throws IntuneImagingUtil.fail(...). Never log tokens or secret values.
 * Source of truth: servicenow/script_includes/IntuneImagingProcessor.js.
 */
var IntuneImagingProcessor = Class.create();
IntuneImagingProcessor.prototype = {
    PHASES: ['boot', 'engine', 'firstboot', 'agent', 'enroll'],
    STATUSES: ['started', 'progress', 'succeeded', 'failed', 'skipped', 'cancelled', 'info'],
    COMMANDS: ['none', 'retry', 'skip', 'abort'],
    LIVE_STATES: ['starting', 'imaging', 'first_boot', 'needs_attention'],

    // ctx: { params, query, body (raw text), token (Bearer value) }
    initialize: function (ctx) {
        this.ctx = ctx || { params: {}, query: {} };
        this.settings = IntuneImagingUtil.loadSettings();
        this.planner = new IntuneImagingPlan(this.settings);
        this.base = String(gs.getProperty('glide.servlet.uri') || '').replace(/\/*$/, '/');
    },

    // ================= device endpoints =================

    hello: function () {
        var U = IntuneImagingUtil, T = U.TABLES;
        var b = this.jsonBody();
        var serial = this.str(b.serial, 100, 'serial');
        if (!serial) U.fail(400, 'bad_request', 'serial is required');
        if (!/^[A-Za-z0-9 ._\/-]+$/.test(serial)) U.fail(400, 'bad_request', 'serial has characters that are not allowed');
        if (!b.mode) U.fail(400, 'bad_request', 'mode is required');
        if (b.mode === 'remote') U.fail(400, 'bad_request', 'Remote boots are not available yet');
        if (b.mode !== 'walkup') U.fail(400, 'bad_request', 'mode must be walkup or remote');
        var facts = this.factsFrom(b);
        var source = String(this.ctx.clientIp || '');
        this.throttle(serial, source);
        var variables = U.globalVariables();

        // (58c) A device that restarted itself to get past a frozen step says hello again (before s2 its disk holds no job record).
        // Within 30 minutes of that job's own restart event it gets the same job back, as if assigned. Checked before the duplicate
        // guard below, which would otherwise stop the job it is coming back to.
        var resumed = this.restartPickup(serial, facts, source, variables);
        if (resumed) return resumed;

        // Two devices saying hello with one serial: the running assigned job loses its token.
        this.revokeDuplicates(serial, source);

        var found = this.findAssignment(serial);
        var handover = found ? this.handoverFor(found.job, serial, facts, source) : null;
        if (handover && handover.refusal) this.noteShowedCode(found.job, handover);
        if (handover && handover.by) {
            var job = found.job;
            found.assignment.setValue('u_state', 'used');
            found.assignment.update();
            var issued = this.issueJobToken(job, facts, source, handover);
            return { status: 200, body: {
                status: 'assigned', jobId: issued.jobId, jobToken: issued.jobToken, expiresAt: issued.expiresAt,
                variables: variables, engine: this.planner.helloEngine(),
                assignment: {
                    sequence: String(job.u_sequence.getDisplayValue() || ''), deviceName: String(job.getValue('u_device_name') || ''),
                    jobNumber: String(job.getValue('u_number') || ''), assignedBy: String(job.u_requested_by.getDisplayValue() || 'ServiceNow'),
                    // The owner (2026-12-01): a job can be cancelled at the device only when its name is picked there. A name ServiceNow
                    // already set (every assignment but an unknown site) starts at once, with no countdown to cancel it.
                    countdownSeconds: this.namePredefined(job) ? 0 : (parseInt(job.getValue('u_countdown_seconds'), 10) || 0),
                    // (81) Bulk Imaging, additive: { id, number, index, total, text: "Batch for a technician: device N of M", responsible }, or null.
                    batch: IntuneImagingBatch.deviceInfo(job)
                } } };
        }
        var out = this.newClaim(serial, facts, source, variables);
        // (21) One bit, no details: a job set up in advance waits for this serial, so the screen can say to scan the code.
        if (out && out.body) { out.body.engine = this.planner.helloEngine(); out.body.waitingJob = !!found; }
        // Contract draft 4: boot images with the menu (ui 2) get status menu or pin instead of a bare claim.
        if (Number(b.ui) >= 2) return new IntuneImagingMenu(this.ctx, this).helloAnswer(out, this.lastClaimId, serial, source);
        return out;
    },

    // Not assigned (or the assignment was not handed over): open a claim code.
    newClaim: function (serial, facts, source, variables) {
        var U = IntuneImagingUtil, T = U.TABLES;
        // One open claim per serial: a new hello replaces the old code, except a code under a minute
        // old that another device (another address or uuid) is showing: then this hello waits.
        var fresh = U.later(-60).getValue();
        var old = new GlideRecord(T.claim);
        old.addQuery('u_serial', serial);
        old.addQuery('u_state', 'open');
        old.addQuery('sys_created_on', '>=', fresh);
        old.query();
        while (old.next()) {
            var of = U.parseJson(old.getValue('u_facts'), {});
            if (String(old.getValue('u_source_ip') || '') !== source || String(of.uuid || '') !== String(facts.uuid || '')) {
                U.fail(429, 'too_many_requests', 'Another code for this serial was shown less than a minute ago; wait a minute', { 'Retry-After': '60' });
            }
        }
        old = new GlideRecord(T.claim);
        old.addQuery('u_serial', serial);
        old.addQuery('u_state', 'open');
        old.query();
        while (old.next()) { old.setValue('u_state', 'replaced'); old.update(); }

        var pepper = U.pepper();
        var code, codeHash, tries = 0;
        do {
            code = U.newClaimCode();
            codeHash = U.codeHash(code, pepper);
            tries++;
        } while (this.openClaim(codeHash) && tries < 20);
        var claimToken = U.newToken();
        var minutes = U.getInt(this.settings, 'nimbus.claim.minutes', 1, 60);
        var expires = U.later(minutes * 60);
        var c = new GlideRecord(T.claim);
        c.initialize();
        c.setValue('u_serial', serial);
        c.setValue('u_code_hash', codeHash);
        c.setValue('u_token_hash', U.sha256(claimToken));
        c.setValue('u_facts', JSON.stringify(facts));
        c.setValue('u_state', 'open');
        c.setValue('u_expires', expires.getValue());
        c.setValue('u_ip', facts.network && facts.network.ip ? String(facts.network.ip).slice(0, 45) : '');
        c.setValue('u_source_ip', source);
        this.lastClaimId = c.insert();
        return { status: 200, body: {
            status: 'claim', claimCode: code.substr(0, 3) + '-' + code.substr(3), claimToken: claimToken,
            claimUrl: this.link('nimbus.links.claim_url', { code: code }),
            expiresAt: U.iso(expires), expiresInSeconds: minutes * 60,
            pollSeconds: U.getInt(this.settings, 'nimbus.claim.poll_seconds', 2, 60),
            variables: variables } };
    },

    claimPoll: function () {
        var U = IntuneImagingUtil, T = U.TABLES;
        // An unknown code and a wrong token get the same answer, so codes cannot be probed.
        var code = U.normalizeCode(this.ctx.params.code);
        if (!U.isClaimCode(code)) U.fail(401, 'unauthorized', 'Wrong claim code or claim token');
        var c = new GlideRecord(T.claim);
        c.addQuery('u_code_hash', U.codeHash(code, U.pepper()));
        c.orderByDesc('sys_created_on');
        c.setLimit(1);
        c.query();
        if (!c.next() || !U.tokenMatches(this.ctx.token, c.getValue('u_token_hash'))) U.fail(401, 'unauthorized', 'Wrong claim code or claim token');
        var state = String(c.getValue('u_state'));
        if ((state === 'open' || state === 'claimed') && U.isPast(c.getValue('u_expires'))) {
            if (state === 'claimed') this.cancelJob(c.getValue('u_job'), 'The claim expired before the device picked it up');
            c.setValue('u_state', 'expired');
            c.update();
            state = 'expired';
        }
        if (state !== 'open' && state !== 'claimed') U.fail(410, 'expired', 'Claim code expired or used; say hello again');
        if (state === 'open') {
            // Contract draft 7: a phone scan unlocked this device for a technician (tech/claims/{code}/unlock). A boot image that said
            // hello with ui 3 or later gets the device menu for that technician here. Older boot images keep getting waiting (they
            // only act on claimed), and the scan stays on the claim, so a tech code typed on the device or a claim works as before.
            var scanned = String(c.getValue('u_menu_source') || '') === 'scan' && Number((U.parseJson(c.getValue('u_facts'), {}) || {}).ui) >= 3 ?
                new IntuneImagingMenu(this.ctx, this).scanAnswer(c) : null;
            if (scanned) return { status: 200, body: scanned };
            return { status: 200, body: { status: 'waiting', expiresAt: U.iso(c.getValue('u_expires')) } };
        }

        var job = new GlideRecord(T.job);
        if (!job.get(c.getValue('u_job')) || job.getValue('u_state') !== 'scheduled') {
            c.setValue('u_state', 'expired');
            c.update();
            U.fail(410, 'expired', 'The claimed job is no longer waiting; say hello again');
        }
        // (58g) Start screens that know about an open job on the serial send replace=false first, then replace=true after the tech
        // says Start Over. Without the parameter (older start screens) nothing changes.
        // (64g) replace=true ends every open job of the serial, not only the newest.
        var rq = String(this.ctx.query.replace || ''), openOld = rq === 'true' || rq === 'false' ? this.openJobsCheck(String(c.getValue('u_serial') || ''), job.getUniqueValue()) : null;
        if (openOld && rq !== 'true') return { status: 200, body: { status: 'existingJob', existingJob: openOld.info, expiresAt: U.iso(c.getValue('u_expires')) } };
        var issued = this.issueJobToken(job, U.parseJson(c.getValue('u_facts'), {}), String(this.ctx.clientIp || ''),
            { by: 'claim', why: 'claimed by ' + (c.u_claimed_by.getDisplayValue() || 'a technician') });
        if (openOld) this.replaceOpenJobs(openOld, job, String(c.u_claimed_by.getDisplayValue() || 'a technician'));
        c.setValue('u_state', 'handed_over');
        c.update();
        return { status: 200, body: {
            status: 'claimed', jobId: issued.jobId, jobToken: issued.jobToken, expiresAt: issued.expiresAt,
            variables: U.globalVariables(),
            assignment: {
                sequence: String(job.u_sequence.getDisplayValue() || ''), deviceName: String(job.getValue('u_device_name') || ''),
                jobNumber: String(job.getValue('u_number') || ''), claimedBy: String(c.u_claimed_by.getDisplayValue() || 'ServiceNow'),
                countdownSeconds: 0
            } } };
    },

    plan: function () {
        var job = this.authJob();
        if (this.isDone(job)) IntuneImagingUtil.fail(401, 'unauthorized', 'The job is over');
        var body = this.planner.build(job, this.base);
        // (58c, 60g) The freeze watch and the self-restart for a frozen step, with the steps this job already restarted for.
        body.freeze = this.planner.freezeFor(job);
        // (58f, 60f) Each step's usual seconds, learned from earlier Ready jobs. Never breaks the plan.
        try {
            var timing = this.planner.timingFor(job);
            if (timing) body.timing = timing;
        } catch (te) { gs.warn('Nimbus learned step times failed for ' + job.getValue('u_number') + ': ' + (te && te.message ? te.message : te)); }
        // (58d, 58e) The rules learned for this model (BIOS settings to leave out, missing drivers), active ones only. Never breaks the plan.
        try {
            var mr = new IntuneImagingModelRules().forPlan(job);
            if (mr) body.model = mr;
        } catch (me) { gs.warn('Nimbus model rules failed for ' + job.getValue('u_number') + ': ' + (me && me.message ? me.message : me)); }
        // (29a) The drivers the newest Ready job of this model and pack installed, added in WinPE too. Never breaks the plan.
        try { this.addLearned(job, body.driverPack); } catch (le) { gs.warn('Nimbus learned drivers failed for ' + job.getValue('u_number') + ': ' + (le && le.message ? le.message : le)); }
        // (29b) A model's first image proves Azure Boot once (per loader version). Never breaks the plan.
        try {
            var abt = new IntuneImagingAzureTest().forPlan(job, body);
            if (abt) body.azureBootTest = abt;
        } catch (ae) { gs.warn('Nimbus Azure Boot test plan failed for ' + job.getValue('u_number') + ': ' + (ae && ae.message ? ae.message : ae)); }
        // Hybrid jobs: at the first plan fetch (Start, the name is final) ServiceNow asks Nimbus Server whether the name is already
        // in Active Directory (read only). The domain join file is asked once that check is clear (domainCheckState), while Windows
        // downloads. A failure here never breaks the plan; GET domain-check and the join step report it.
        try {
            var dj = IntuneImagingPlan.domainJoinOf(body.steps, body.variables, false);
            if (dj && !this.domainCheckRequest(job) && !this.domainJoinRequest(job)) this.askDomainCheck(job, dj, false);
        } catch (e) {
            try { this.serverEvent(job, 'Active Directory check could not be asked of Nimbus Server: ' + String(e && e.message ? e.message : e).slice(0, 500)); } catch (e2) { }
        }
        return { status: 200, body: body };
    },

    // GET /v1/job/{jobId}/driverpack: the drivers step asks while the plan said pending (a model ServiceNow had
    // no row for, asked of Nimbus Server). 200 with the pack once it answered, 202 while it works, 404 none.
    driverpack: function () {
        var U = IntuneImagingUtil;
        var job = this.authJob();
        if (this.isDone(job)) U.fail(401, 'unauthorized', 'The job is over');
        var r = this.planner.driverPackNow(U.parseJson(job.getValue('u_facts'), {}), this.planner.releaseOf(job));
        if (r.pending) return { status: 202, body: { pending: true, message: r.message } };
        if (r.none) U.fail(404, 'none', r.message);
        try { this.addLearned(job, r); } catch (le) { gs.warn('Nimbus learned drivers failed for ' + job.getValue('u_number') + ': ' + (le && le.message ? le.message : le)); }
        return { status: 200, body: { driverPack: r } };
    },

    // (29a) Drivers learned per model: the pack's identity (name and SHA-256) goes on the job (u_driver_pack), and pack.learned is
    // the union of infPath from data.drivers and data.driversLate of the newest job of the same maker, model, pack and lab or real
    // that reached Ready (the newest of the last 5 that reported any infPath). Absent when none. facts.driversLearned = { from,
    // fromId, count } for the job page. Rows without infPath are ignored; paths are relative to the unpacked pack.
    LEARNED_MAX: 3000,
    addLearned: function (job, pack) {
        var U = IntuneImagingUtil;
        if (!U.isObject(pack) || pack.pending || pack.none || !pack.name) return null;
        var key = (String(pack.name) + '|' + String(pack.sha256 || pack.url || '')).slice(0, 300), changed = false;
        if (String(job.getValue('u_driver_pack') || '') !== key) { job.setValue('u_driver_pack', key); changed = true; }
        var maker = String(job.getValue('u_manufacturer') || ''), model = String(job.getValue('u_model') || ''), found = null;
        if (maker && model) {
            var g = new GlideRecord(U.TABLES.job);
            g.addQuery('u_manufacturer', maker);
            g.addQuery('u_model', model);
            g.addQuery('u_driver_pack', key);
            g.addQuery('u_lab', this.isLabJob(job));
            g.addQuery('u_state', 'IN', 'ready,closed');
            g.addNotNullQuery('u_finished');
            g.addQuery('sys_id', '!=', job.getUniqueValue());
            g.orderByDesc('u_finished');
            g.setLimit(5);
            g.query();
            while (!found && g.next()) {
                var list = this.infPathsOf(g.getUniqueValue());
                if (list.length) found = { from: String(g.getValue('u_number') || ''), fromId: g.getUniqueValue(), list: list };
            }
        }
        var facts = U.parseJson(job.getValue('u_facts'), {}) || {}, was = facts.driversLearned || null;
        var now = found ? { from: found.from, fromId: found.fromId, count: found.list.length } : null;
        if (JSON.stringify(was) !== JSON.stringify(now)) {
            if (now) facts.driversLearned = now; else delete facts.driversLearned;
            job.setValue('u_facts', JSON.stringify(facts));
            changed = true;
        }
        if (changed) job.update();
        if (found) pack.learned = found.list;
        return found;
    },
    infPathsOf: function (jobId) {
        var U = IntuneImagingUtil, seen = {}, out = [], max = this.LEARNED_MAX;
        var ev = new GlideRecord(U.TABLES.event);
        ev.addQuery('u_job', jobId);
        ev.addQuery('u_data', 'CONTAINS', 'infPath');
        ev.query();
        while (ev.next()) {
            var d = U.parseJson(ev.getValue('u_data'), {}) || {};
            [d.drivers, d.driversLate].forEach(function (rows) {
                if (!U.isArray(rows)) return;
                for (var i = 0; i < rows.length && out.length < max; i++) {
                    var p = rows[i] && rows[i].infPath;
                    if (typeof p !== 'string') continue;
                    p = p.replace(/\\/g, '/').replace(/^\s+|\s+$/g, '').replace(/^\.\//, '');
                    if (!p || p.length > 260 || /^\/|^[A-Za-z]:|(^|\/)\.\.(\/|$)|[<>:"|?*\u0000-\u001f]/.test(p)) continue;
                    var k = p.toLowerCase();
                    if (seen[k]) continue;
                    seen[k] = true;
                    out.push(p);
                }
            });
        }
        out.sort(function (a, b) { var x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; });
        return out;
    },

    event: function () {
        var U = IntuneImagingUtil, T = U.TABLES;
        var job = this.authJob();
        var b = this.jsonBody();
        if (typeof b.seq !== 'number' || b.seq % 1 !== 0 || b.seq < 0) U.fail(400, 'bad_request', 'seq must be a non-negative integer');
        if (this.PHASES.indexOf(b.phase) < 0) U.fail(400, 'bad_request', 'unknown phase');
        if (this.STATUSES.indexOf(b.status) < 0) U.fail(400, 'bad_request', 'unknown status');
        // (32) An Enrollment Repair job reports phase enroll only, and only it does; applyEvent hands its events to IntuneImagingEnroll with the data.
        if ((b.phase === 'enroll') !== IntuneImagingEnroll.isEnroll(job)) U.fail(400, 'bad_request', 'unknown phase');
        this.eventRaw = b.data;
        var step = (b.step === null || b.step === undefined || b.step === '') ? null : this.str(b.step, 100, 'step');
        var percent = (typeof b.percent === 'number' && isFinite(b.percent)) ? Math.max(0, Math.min(100, Math.round(b.percent))) : null;
        // Known secret values never reach the timeline, even when a device echoes one.
        var secrets = this.releasedValues(job);
        // BitLocker recovery keys (eight groups of six digits) never reach the timeline, whatever sent them.
        var BITLOCKER = /\b\d{6}(?:-\d{6}){7}\b/g;
        var message = U.scrub(b.message === null || b.message === undefined ? '' : b.message, secrets).replace(BITLOCKER, '[BitLocker recovery key]').slice(0, 2000);
        var data = '';

        // seq makes retries safe: the same event sent again (same seq, phase, step, status, message and data) is accepted and ignored.
        // (48a) A different event that only shares a seq with an older one is kept: older boot images numbered every return to the
        // boot image the same, so a device looping USB, Windows, USB showed one line. At most 20 rows share a seq.
        var dup = new GlideRecord(T.event);
        dup.addQuery('u_job', job.getUniqueValue());
        dup.addQuery('u_seq', b.seq);
        dup.addQuery('u_phase', '!=', 'server');
        dup.setLimit(20);
        dup.query();
        // (56d) The freeze watch (engine 0.14.23): an info event with data.frozen says the step has not moved. It is kept on the
        // timeline and as facts.frozen, but it never counts as the device being fine: no state change, no lost-contact reset.
        var frozen = b.status === 'info' && !!step && U.isObject(b.data) && U.isObject(b.data.frozen);
        if (!frozen) {
            this.clearFrozen(job);
            this.noteImagingTime(job, b.data);
            this.keepTokenForWait(job, b.data);
        }
        if (b.status === 'started' || b.status === 'progress') this.noteEta(job, b.data);
        if (b.status === 'progress') {
            this.applyEvent(job, b.phase, step, b.status, percent, message);
        } else if (!this.isResend(dup, b.phase, step, b.status, message, (data = this.eventData(b.data, secrets, BITLOCKER)))) {
            var ev = new GlideRecord(T.event);
            ev.initialize();
            ev.setValue('u_job', job.getUniqueValue());
            ev.setValue('u_seq', b.seq);
            ev.setValue('u_phase', b.phase);
            ev.setValue('u_step', step || '');
            ev.setValue('u_status', b.status);
            if (percent !== null) ev.setValue('u_percent', percent);
            ev.setValue('u_message', message);
            ev.setValue('u_data', data);
            ev.setValue('u_device_time', b.time ? String(b.time).slice(0, 40) : '');
            ev.insert();
            if (frozen) { this.noteFrozen(job, step, b.data); var fc = String(job.getValue('u_control') || 'none'); if (fc === 'abort') this.handAbort(job); return { status: 200, body: { ok: true, control: fc } }; }
            this.applyEvent(job, b.phase, step, b.status, percent, message);
            // (55b) BIOS settings that were refused or not applied (engine 0.14.22): the step succeeded and imaging carried on, so this
            // is a plain follow-up for IT, never Needs Attention.
            if (step && U.isObject(b.data) && b.data.carriedOn === true && (U.isArray(b.data.refused) || b.data.notApplied === true)) this.noteBiosFollowUp(job, step, b.data, secrets);
            // (58i, 60c) Device health, read in Windows right after Ready (engine 0.14.26): the job's Device health line, and worn
            // parts as a follow-up for IT. Never Needs Attention.
            if (U.isObject(b.data) && U.isObject(b.data.health)) { try { this.noteHealth(job, b.data.health, secrets); if (/^(ready|closed)$/.test(String(job.getValue('u_state')))) this.resolvePrior(job); } catch (he) { gs.warn('Nimbus device health note failed: ' + (he && he.message ? he.message : he)); } }
            // (58d, 58e) Model quirk learning: the BIOS step's refused and notOnModel settings, and first boot's problemDevices, from
            // real jobs only. Never throws.
            if (b.status === 'succeeded' && U.isObject(b.data) && (U.isArray(b.data.refused) || U.isArray(b.data.notOnModel) || U.isArray(b.data.problemDevices))) new IntuneImagingModelRules().learnFromEvent(job, b.phase, step, b.status, U.cleanData(b.data, secrets, 0));
            // (65f) s13's driverRules (engine 0.14.31): what this job saw of each driver rule, kept on the job for its page, and counted
            // on the rules from real jobs (after problemDevices above, so a missing device is counted once).
            if (step && U.isObject(b.data) && U.isArray(b.data.driverRules)) this.noteDriverRules(job, U.cleanData(b.data.driverRules, secrets, 0));
            if (step && U.isObject(b.data) && (b.data.fingerprint !== undefined || b.data.lapsRotated === true)) this.checkFingerprint(job, step, b.data);
            // After Ready (engine 0.13.66): Intune's first check-in came, or the device gave up waiting for it.
            if (U.isObject(b.data) && (b.data.intuneCheckIn === 'ok' || b.data.intuneCheckIn === 'missing')) this.noteIntuneCheckIn(job, b.data);
            // (7) The ready check's Azure Boot answer (engine 0.13.91): kept on the job, and an IT alert at Ready when it is blocked.
            if (U.isObject(b.data) && /^(ready|blocked|unknown)$/.test(String(b.data.azureBoot || ''))) this.noteAzureBoot(job, b.data);
            // (29b, 31a) The Azure Boot test restart: starting or skipped (s12), WinPE's boot info from Azure (redirected), back in
            // Windows, or failed (first boot's word).
            if (U.isObject(b.data) && (/^(starting|skipped|back|failed)$/.test(String(b.data.azureBootTest || '')) || b.data.redirected === true)) {
                try { new IntuneImagingAzureTest().noteEvent(job, b.data); } catch (ate) { gs.warn('Nimbus Azure Boot test note failed: ' + (ate && ate.message ? ate.message : ate)); }
            }
            // After Ready (engine 0.13.85): a background app step installed, or was still missing when its wait ended.
            if (step && U.isObject(b.data) && (b.data.backgroundApp === 'ok' || b.data.backgroundApp === 'missing')) this.noteBackgroundApp(job, step, b.data, message);
            // The wait for the first VPN sign-in is over: a Skip sent for it must not skip a later Needs attention.
            // (26) The same for the dashboard setup: once it is done or skipped, a Skip sent for it is used up.
            var pwv = U.isObject(b.data) ? (b.data.firstSignIn !== undefined ? b.data.firstSignIn : b.data.dashboardSetup) : undefined;
            if (pwv !== undefined && pwv !== 'waiting' && pwv !== 'refused' && String(job.getValue('u_control')) === 'skip' && String(job.getValue('u_state')) !== 'needs_attention') { job.setValue('u_control', 'none'); job.update(); }
        }
        var control = String(job.getValue('u_control') || 'none');
        if (control === 'abort') this.handAbort(job);
        return { status: 200, body: { ok: true, control: control } };
    },

    // (48a) Whether an event is one already stored with its seq (dup: the rows with that seq): a resend matches one of them in phase,
    // step, status, message and stored data. 20 rows with one seq are the most kept; anything more with that seq is dropped.
    isResend: function (dup, phase, step, status, message, data) {
        var n = 0;
        while (dup.next()) {
            n++;
            if (String(dup.getValue('u_phase') || '') === phase && String(dup.getValue('u_step') || '') === (step || '') && String(dup.getValue('u_status') || '') === status &&
                String(dup.getValue('u_message') || '') === message && String(dup.getValue('u_data') || '') === data) return true;
        }
        return n >= 20;
    },
    // An event's data as stored: secrets masked, at most 8,000 characters, else {"truncated":true}. (28b) A drivers report
    // (data.drivers, one row per driver, engine 0.14.2) may use up to DRIVERS_DATA_MAX so the Drivers tab lists every driver; when
    // even that is too long, rows come off the end and data.driversOmitted counts them (with any the device left out itself).
    EVENT_DATA_MAX: 8000,
    DRIVERS_DATA_MAX: 100000,
    LOG_TAIL_DATA_MAX: 20000,
    eventData: function (raw, secrets, bitlocker) {
        var U = IntuneImagingUtil, d = U.isObject(raw) ? raw : {}, s = '{}';
        var drivers = U.isArray(d.drivers) || U.isArray(d.driversLate), max = drivers || U.isArray(d.checks) ? this.DRIVERS_DATA_MAX : this.EVENT_DATA_MAX;
        var omittedBefore = typeof d.driversOmitted === 'number' && isFinite(d.driversOmitted) && d.driversOmitted > 0 ? Math.round(d.driversOmitted) : 0;
        var dump = function (o) { try { return JSON.stringify(U.cleanData(o, secrets, 0)).replace(bitlocker, '[BitLocker recovery key]'); } catch (e) { return '{}'; } };
        if (!drivers && U.isArray(d.logTail)) {
            var lt = {}, k0;
            for (k0 in d) if (d.hasOwnProperty(k0)) lt[k0] = d[k0];
            lt.logTail = d.logTail.slice(-30).map(function (x) { return String(x === null || x === undefined ? '' : x).slice(0, 400); });
            max = this.LOG_TAIL_DATA_MAX;
            while (lt.logTail.length && dump(lt).length > max) lt.logTail.shift();
            d = lt;
        }
        if (!drivers) { s = dump(d); return s.length <= max ? s : '{"truncated":true}'; }
        // Every other key stays; as many driver rows as fit in both lists (each row cleaned on its own, so a list may keep more than
        // cleanData's 200: (30c) first boot lists reach 90,000 characters), the rest counted in driversOmitted.
        var base = {}, k, keys = ['drivers', 'driversLate'].filter(function (x) { return U.isArray(d[x]); }), lists = {}, all = 0;
        for (k in d) if (d.hasOwnProperty(k) && keys.indexOf(k) < 0 && k !== 'driversOmitted') base[k] = d[k];
        keys.forEach(function (x) { all += d[x].length; lists[x] = d[x].slice(0, 2000).map(function (r) { return U.cleanData(r, secrets, 1); }); });
        var cleanBase = U.cleanData(base, secrets, 0) || {};
        while (true) {
            var copy = {}, kept = 0;
            for (k in cleanBase) if (cleanBase.hasOwnProperty(k)) copy[k] = cleanBase[k];
            keys.forEach(function (x) { copy[x] = lists[x]; kept += lists[x].length; });
            if (all > kept || omittedBefore) copy.driversOmitted = omittedBefore + all - kept;
            try { s = JSON.stringify(copy).replace(bitlocker, '[BitLocker recovery key]'); } catch (e) { s = '{}'; }
            if (s.length <= max) return s;
            if (!kept) return '{"truncated":true}';
            keys.forEach(function (x) { lists[x] = lists[x].slice(0, Math.floor(lists[x].length * 0.8)); });
        }
    },

    secret: function () {
        var U = IntuneImagingUtil, T = U.TABLES;
        var job = this.authJob();
        var name = String(this.ctx.params.name || '');
        if (IntuneImagingEnroll.isEnroll(job)) return IntuneImagingEnroll.packageSecret(this, job, name);
        if (this.isDone(job)) U.fail(410, 'already_released', 'The job is over; no more secrets are released');
        // (42) bitlockerKey is only ever a repair's; a repair's enrollmentPackage follows the enroll path's rules (docs/17).
        if (name === 'bitlockerKey' || IntuneImagingEnroll.isBootRepair(job)) return IntuneImagingEnroll.repairSecret(this, job, name);
        // Only secrets a step of this job's own plan names (for bios-settings, the device's maker only). With ?step=,
        // once for that step (the BIOS password for BIOS settings in WinPE and again for BIOS updates at first boot).
        var steps = this.planner.snapshotOf(job).steps || [], step = String(this.ctx.query.step || '');
        if (step) {
            if (!/^[A-Za-z0-9._-]{1,40}$/.test(step)) U.fail(404, 'unknown_secret', 'No such secret for this job');
            steps = steps.filter(function (s) { return s && s.id === step; });
        }
        var allowed = IntuneImagingPlan.secretNames(steps, IntuneImagingPlan.vendorOf(job.getValue('u_manufacturer')));
        if (!/^[A-Za-z0-9._-]{1,100}$/.test(name) || !allowed.hasOwnProperty(name)) U.fail(404, 'unknown_secret', 'No such secret for this job');
        // A step that failed and runs again may ask once more per retry (?retry=1 or 2), each its own logged release, so a retried
        // step is never stuck without its secret. Still one value per request, and only while the job is live.
        var retry = parseInt(this.ctx.query.retry, 10) || 0;
        if (retry < 0 || retry > 2) U.fail(404, 'unknown_secret', 'No such secret for this job');
        var tag = step ? name + '@' + step : name;
        if (retry) tag = (step ? tag : tag + '@') + '#r' + retry;
        var released = String(job.getValue('u_released_secrets') || '').split(',').filter(function (x) { return x !== ''; });
        if (released.indexOf(tag) >= 0) U.fail(410, 'already_released', 'Secret already released for this ' + (step ? 'step' : 'job') + (retry < 2 ? '; a retried step asks again with ?retry=' + (retry + 1) : ''));
        // Rows marked for devices; lab jobs get TEST values only and other jobs never get one.
        // usmt-key is this job's own (derived, never stored); bitlocker-recovery comes from Entra through the IntuneSync bridge,
        // only for a job keeping the user's files; the rest are credential rows.
        var derived = '', joinFile = null;
        // Hybrid join: the file Nimbus Server made for this job, from the answer to its domain-join request.
        var dj = IntuneImagingPlan.hasType(steps, 'offline-domain-join') ? IntuneImagingPlan.domainJoinOf(steps, this.domainJoinVariables(job), true) : null;
        if (dj && dj.secret === name) { joinFile = this.domainJoinFile(job, dj); derived = joinFile.blob; }
        else if (name === 'usmt-key') derived = this.usmtKey(job);
        else if (name === 'bitlocker-recovery') {
            if (String((U.parseJson(job.getValue('u_variables'), {}) || {}).KeepUserData) !== 'true') U.fail(404, 'unknown_secret', 'This job does not keep the user\'s files');
            var bk = new IntuneImagingBridge().bitlockerKey(String(job.getValue('u_serial')), 'Nimbus job ' + job.getValue('u_number') + ', keeping the user\'s files');
            if (!bk.key) {
                this.serverEvent(job, 'BitLocker recovery key not released: ' + bk.problem);
                U.fail(404, 'unknown_secret', 'No BitLocker recovery key was released for this device: ' + bk.problem);
            }
            derived = bk.key;
        }
        // The enrollment package goes only to a job holding a test slot (when the instance limits test devices in Intune); such a
        // job gets the real package even in the lab. A package uploaded in Device Secrets is media:<id>: a read link to it is made now.
        var ppkg = name === 'provisioning-package', slot = ppkg ? this.planner.intuneSlot(job, false) : null;
        if (slot && !slot.ok) U.fail(404, 'unknown_secret', slot.why);
        var row = derived ? null : U.credentialRow(name, { device: true, test: ppkg && slot && slot.ok ? false : this.isLabJob(job) });
        // (82) The lab test job of a package renewal gets the new package, pinned to that one job (IntuneImagingRenew.pinnedFor).
        var pinned = ppkg ? IntuneImagingRenew.pinnedFor(job.getUniqueValue()) : '';
        var ppkgLink = ppkg && row ? this.packageLink(row, pinned) : '';
        if (!derived && !row) U.fail(404, 'unknown_secret', name === 'bitlocker-recovery' ? 'No BitLocker recovery key was released for this device' : 'No such secret for this job');
        // Released once, even when two requests arrive at the same moment: each writes its release
        // row first, then counts the rows for this job and name, and only a request that finds its
        // own row alone gets the value. Two at once may both lose (410): that fails closed. (The
        // dictionary marks u_key unique, but on dev that made no database index: proven 2026-10-02.)
        var key = job.getUniqueValue() + ':' + tag;
        var rel = new GlideRecord(T.release);
        rel.initialize();
        rel.setValue('u_key', key);
        rel.setValue('u_job', job.getUniqueValue());
        rel.setValue('u_name', name);
        rel.setValue('u_source_ip', String(this.ctx.clientIp || ''));
        if (!rel.insert()) U.fail(410, 'already_released', 'Secret already released for this job');
        var count = new GlideAggregate(T.release);
        count.addQuery('u_key', key);
        count.addAggregate('COUNT');
        count.query();
        if (!count.next() || parseInt(count.getAggregate('COUNT'), 10) !== 1) {
            this.serverEvent(job, 'Secret ' + name + ' was asked for twice at once; neither request got it (from ' + (this.ctx.clientIp || 'an unknown address') + ')');
            U.fail(410, 'already_released', 'Secret already released for this job');
        }
        var value = derived || ppkgLink || row.u_value.getDecryptedValue();
        if (ppkg) this.planner.intuneSlot(job, true);
        value = value ? String(value) : '';
        if (!value) U.fail(404, 'unknown_secret', 'No such secret for this job');
        released.push(tag);
        job.setValue('u_released_secrets', released.join(','));
        job.update();
        var proof = this.releaseProof(job, name, tag, row, value);
        if (joinFile) {
            this.dropJoinFile(job, joinFile);
            proof.text = 'Domain join file sent to the device (made by Nimbus Server, request ' + joinFile.request + ', fingerprint ' + proof.data.fingerprint + ')';
        }
        if (retry) proof.text += ' (sent again for retry ' + retry + ' of the step)';
        this.serverEvent(job, proof.text, proof.data);
        var answer = { name: name, value: value, fingerprint: proof.data.fingerprint };
        if (ppkgLink) answer.sha256 = IntuneImagingPlan.packageHash(pinned);
        return { status: 200, body: answer };
    },

    // GET /v1/job/{jobId}/domain-check (job token), polled by the preflight before the wipe: { state, text, retryAfter }.
    // pending while Nimbus Server has not answered (retryAfter 5); clear once the name is free in Active Directory (or reused) and
    // the domain join file is asked; exists or failed stop the job before anything is erased, showing text. An exists or failed
    // answer older than 30 seconds is asked again, so Retry checks Active Directory again.
    domainCheck: function () {
        var U = IntuneImagingUtil, job = this.authJob();
        if (this.isDone(job)) U.fail(401, 'unauthorized', 'The job is over');
        var steps = this.planner.snapshotOf(job).steps || [];
        var dj = IntuneImagingPlan.hasType(steps, 'offline-domain-join') ? IntuneImagingPlan.domainJoinOf(steps, this.domainJoinVariables(job), true) : null;
        if (!dj) return { status: 200, body: { state: 'clear', text: 'This job does not join a domain.', retryAfter: 0 } };
        try {
            return { status: 200, body: this.domainCheckState(job, dj) };
        } catch (e) {
            if (!U.isError(e)) throw e;
            // Nothing was recorded, so the next call tries again.
            return { status: 200, body: { state: e.code === 'not_ready' ? 'pending' : 'failed', text: String(e.message || '').replace(/([^.!?])$/, '$1.'), retryAfter: 5 } };
        }
    },
    // The variables a hybrid job joins with, as the plan resolves them (Settings, Domain Join when the sequence and job name none).
    domainJoinVariables: function (job) {
        var U = IntuneImagingUtil, snap = this.planner.snapshotOf(job);
        var v = U.mergeVariables([U.globalVariables(), U.isObject(snap.variables) ? snap.variables : {}, U.parseJson(job.getValue('u_variables'), {})]);
        if (!v.DomainName) v.DomainName = U.get(this.settings, 'nimbus.domain.name');
        if (!v.DomainOU) v.DomainOU = U.get(this.settings, 'nimbus.domain.ou');
        return v;
    },
    // The Nimbus Server object for hybrid join requests, one per call (tests replace it).
    joinServer: function () {
        if (!this.domainServer) this.domainServer = new IntuneImagingServer(this.settings);
        return this.domainServer;
    },
    // The wait at the connect screen for the user's first VPN sign-in is not imaging time. Its events (data.firstSignIn) keep
    // facts.imaging = { imagedAt, imagingMinutes, waitedMinutes, waiting, waitKind, seen } on the job. seen is when the newest one
    // arrived: the keep-alives every 10 minutes are progress events, which never reach the timeline. Other facts keys are left
    // alone. (26) The dashboard setup (data.dashboardSetup) is kept the same way, waitKind telling them apart; waiting is true while
    // the device waits (or was refused and keeps waiting), which makes the job "Imaged, waiting" (IntuneImagingUtil.personWaitOf).
    noteImagingTime: function (job, data) {
        var U = IntuneImagingUtil;
        if (!U.isObject(data) || (data.firstSignIn === undefined && data.dashboardSetup === undefined)) return;
        var kind = data.firstSignIn !== undefined ? 'firstSignIn' : 'dashboardSetup', v = data[kind];
        var facts = U.parseJson(job.getValue('u_facts'), {}) || {}, im = U.isObject(facts.imaging) ? facts.imaging : null;
        var iso = U.deviceIso(data.imagedAt);
        // facts.imaging may also hold only the time waited for IT (noteItWait); the connect screen wait starts with imagedAt.
        if (!iso && !(im && im.imagedAt)) return;
        im = im || {};
        if (iso) im.imagedAt = iso;
        if (typeof data.imagingMinutes === 'number' && isFinite(data.imagingMinutes)) im.imagingMinutes = Math.max(0, Math.round(data.imagingMinutes));
        var now = U.nowMs(), t0 = U.msOfIso(im.imagedAt), waiting = v === 'waiting' || v === 'refused';
        im.waitKind = kind;
        if (!waiting && typeof data.minutes === 'number' && isFinite(data.minutes)) im.waitedMinutes = Math.max(0, Math.round(data.minutes));
        else if (t0 && now > t0) im.waitedMinutes = Math.round((now - t0) / 60000);
        im.waiting = waiting;
        im.seen = U.iso(String(new GlideDateTime().getValue()));
        facts.imaging = im;
        job.setValue('u_facts', JSON.stringify(facts));
        job.update();
    },
    // (22) The connect screen (data.firstSignIn) and the dashboard setup (data.dashboardSetup) wait for a person, often for hours
    // after the start, so the token's lifetime from the start (nimbus.job_token.hours) ran out mid-wait, and three 401s in a row
    // read as a cancel on the device (IMG0001251). While the device reports such a wait (its info event, then a progress beat
    // every 10 minutes; refused keeps waiting), and once more when the wait ends (done or skipped, so Ready can still be posted),
    // the token lasts at least one more hour, never past WAIT_TOKEN_HOURS after ServiceNow first saw a wait on this job (the
    // device's own limit for those waits). facts.tokenWait.since is set once per start, so changing the kind of wait never resets
    // it. Never shortens a token and never applies to a finished job: Ready shortens it as usual, and the plan and the secrets
    // stay closed after Ready. Updates the job when it changes anything.
    WAIT_TOKEN_HOURS: 72,
    keepTokenForWait: function (job, data) {
        var U = IntuneImagingUtil;
        if (!U.isObject(data) || this.LIVE_STATES.indexOf(String(job.getValue('u_state'))) < 0) return;
        var v = data.firstSignIn !== undefined ? data.firstSignIn : data.dashboardSetup;
        if (['waiting', 'refused', 'done', 'skipped'].indexOf(v) < 0) return;
        var facts = U.parseJson(job.getValue('u_facts'), {}) || {}, now = U.nowMs(), changed = false;
        var since = U.isObject(facts.tokenWait) ? U.msOfIso(facts.tokenWait.since) : 0;
        if (!since) {
            since = now;
            facts.tokenWait = { since: U.iso(String(new GlideDateTime().getValue())) };
            job.setValue('u_facts', JSON.stringify(facts));
            changed = true;
        }
        // (26b) While the device waits (or was refused and keeps waiting) the token goes straight to the cap, so a laptop off or
        // asleep overnight still has it; the end of the wait keeps the old one more hour. tokenWait.seen: its last word in the wait.
        var waitingNow = v === 'waiting' || v === 'refused', cap = U.waitCapMs(facts, since);
        if (waitingNow) { facts.tokenWait.seen = U.iso(String(new GlideDateTime().getValue())); job.setValue('u_facts', JSON.stringify(facts)); changed = true; }
        var until = waitingNow ? cap : Math.min(now + 3600000, cap), cur = job.getValue('u_token_expires');
        if (!cur || U.msOf(cur) < until) {
            var g = new GlideDateTime();
            g.setNumericValue(until);
            job.setValue('u_token_expires', g.getValue());
            changed = true;
        }
        if (changed) job.update();
    },
    // Time left (engine 0.13.97): started and progress events carry data.etaSeconds, the seconds left the device screen shows.
    // facts.eta = { seconds, at } keeps the newest one; a started or progress event without it clears it (older engines, the
    // VPN connect screen). Sets u_facts only; applyEvent updates the job.
    noteEta: function (job, data) {
        var U = IntuneImagingUtil, facts = U.parseJson(job.getValue('u_facts'), {}) || {};
        var s = U.isObject(data) && typeof data.etaSeconds === 'number' && isFinite(data.etaSeconds) && data.etaSeconds >= 0 ? Math.min(86400, Math.round(data.etaSeconds)) : null;
        if (s === null && !facts.eta) return;
        if (s === null) delete facts.eta;
        else facts.eta = { seconds: s, at: U.iso(String(new GlideDateTime().getValue())) };
        job.setValue('u_facts', JSON.stringify(facts));
    },
    // Time stopped in Needs Attention waiting for IT is not imaging time either: from the failure event that stopped the job to
    // the device's next action after Retry or Skip. facts.imaging.itSince marks a wait going on now and itMinutes keeps the
    // running total; Insights and the job page take it off the imaging time (u_finished never changes). Sets u_facts only; the
    // caller updates the job.
    noteItWait: function (job, starting) {
        var U = IntuneImagingUtil, facts = U.parseJson(job.getValue('u_facts'), {}) || {}, im = U.isObject(facts.imaging) ? facts.imaging : {};
        if (starting) {
            if (im.itSince) return;
            im.itSince = U.iso(String(new GlideDateTime().getValue()));
        } else {
            if (!im.itSince) return;
            var t0 = U.msOfIso(im.itSince), now = U.nowMs(), had = typeof im.itMinutes === 'number' && isFinite(im.itMinutes) ? im.itMinutes : 0;
            im.itMinutes = Math.max(0, had + (t0 && now > t0 ? Math.round((now - t0) / 60000) : 0));
            delete im.itSince;
        }
        facts.imaging = im;
        job.setValue('u_facts', JSON.stringify(facts));
    },
    // After Ready the device posts one firstboot info event about Intune's first check-in (engine 0.13.66): ok with the minutes
    // after Ready, or missing when Intune had not listed it by the end of its wait. Kept as facts.intune = { checkIn, minutes, at }
    // (other facts keys stay). missing is a red flag on the Ready job, which stays Ready (the device is usable; only Intune and its
    // apps are late), and an alert to IT for a real device. handoffCheck clears the flag once Intune lists the device.
    noteIntuneCheckIn: function (job, d) {
        var U = IntuneImagingUtil, st = String(job.getValue('u_state'));
        if (st !== 'ready' && st !== 'closed') return null;
        var facts = U.parseJson(job.getValue('u_facts'), {}) || {}, it = U.isObject(facts.intune) ? facts.intune : {};
        it.checkIn = d.intuneCheckIn;
        it.minutes = typeof d.minutesAfterReady === 'number' && isFinite(d.minutesAfterReady) ? Math.max(0, Math.round(d.minutesAfterReady * 10) / 10) : null;
        it.at = U.iso(String(new GlideDateTime().getValue()));
        // Engine 0.13.67 names the Intune device here once it has checked in (the Ready event may only say 0).
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(d.intuneDeviceId || ''))) it.deviceId = String(d.intuneDeviceId).toLowerCase();
        // Engine 0.13.68 adds the Entra join as Windows shows it then (a hybrid device can be Entra joined later than Ready).
        if (d.entraJoined === true || d.entraJoined === false) it.entraJoined = d.entraJoined;
        delete it.resolvedAt;
        facts.intune = it;
        job.setValue('u_facts', JSON.stringify(facts));
        job.update();
        if (it.checkIn === 'missing' && !this.isLabJob(job)) {
            this.alertIt('bad', this.deviceLabel(job) + ': Intune has not listed this device yet' + (it.minutes === null ? ' after Ready' : ', ' + this.minutesText(it.minutes) + ' after Ready') +
                ', so its apps may not install. Check it in Intune.');
        }
        return it;
    },
    // A background app step (params.background, engine 0.13.85) is confirmed after Ready by the ready watch, which posts one info
    // event on the step: backgroundApp ok (installed, minutesAfterReady) or missing (not installed when its wait ended, after one
    // more try). Kept as facts.background = { <step id>: { name, result, minutes, at } } (other facts keys stay). missing is a
    // red warning on the Ready job, which stays Ready, and an alert to IT for a real device, as a missing Intune check-in.
    noteBackgroundApp: function (job, step, d, said) {
        var U = IntuneImagingUtil, st = String(job.getValue('u_state'));
        if (st !== 'ready' && st !== 'closed') return null;
        var facts = U.parseJson(job.getValue('u_facts'), {}) || {}, all = U.isObject(facts.background) ? facts.background : {}, name = '';
        try {
            var steps = this.planner.snapshotOf(job).steps || [];
            for (var i = 0; i < steps.length; i++) if (steps[i] && steps[i].id === step) name = String(steps[i].name || '');
        } catch (e) { name = ''; }
        var it = { name: name.slice(0, 100) || step, result: d.backgroundApp,
            minutes: typeof d.minutesAfterReady === 'number' && isFinite(d.minutesAfterReady) ? Math.max(0, Math.round(d.minutesAfterReady * 10) / 10) : null,
            at: U.iso(String(new GlideDateTime().getValue())) };
        // The ConfigMgr client (engine 0.14.22): the device waits up to 20 minutes for CcmExec and sends ccmsetup's own return code
        // and last error (configMgrSetup). A "missing" without ccmsetup's return code, under 20 minutes after Ready, is not the final
        // answer (ccmsetup may still be running, as on IMG0001347 after 2 minutes): it is kept as pending with no alert, and the
        // 5-minute check raises the alert only if no final answer comes (pendingBackground).
        var setup = U.isObject(d.configMgrSetup) ? d.configMgrSetup : U.isObject(d.configMgr) && U.isObject(d.configMgr.setup) ? d.configMgr.setup : null;
        var cm = !!setup || U.isObject(d.configMgr) || /ConfigMgr|SCCM|CcmExec/i.test(it.name + ' ' + String(d.proof || ''));
        if (U.isObject(d.configMgr) && d.configMgr.text) it.checkIn = String(d.configMgr.text).slice(0, 240);
        if (setup && typeof setup.exitCode === 'number' && isFinite(setup.exitCode)) it.setupCode = setup.exitCode;
        if (setup && setup.error) it.setupError = String(setup.error).slice(0, 240);
        // (56c) Engine 0.14.23: ccmsetup still running 20 minutes after the time limit is sent as missing with stillRunning: true. That
        // is the final answer (none comes after it), so it is never kept as pending.
        if (d.stillRunning === true) it.stillRunning = true;
        if (setup && setup.exitCode === null) it.setupRunning = true;
        if (said && (it.stillRunning || it.result === 'missing')) it.said = String(said).slice(0, 400);
        var isFinal = it.result !== 'missing' || !cm || it.stillRunning === true || it.setupCode !== undefined || (it.minutes !== null && it.minutes >= 20);
        if (!isFinal) it.pending = true;
        all[step] = it;
        facts.background = all;
        job.setValue('u_facts', JSON.stringify(facts));
        job.update();
        if (isFinal && it.result === 'missing' && !this.isLabJob(job)) this.alertIt('bad', this.missingAppText(job, it));
        return it;
    },
    // The alert for a background app the device says did not install, with ccmsetup's return code and last error when it sent them
    // (the error is left out when the whole line would not fit the alert log's 220 characters).
    missingAppText: function (job, it) {
        var head = this.deviceLabel(job) + ': ' + IntuneImagingProcessor.appWords(it.name) + ' did not install';
        if (it.stillRunning) {
            return this.deviceLabel(job) + ': ' + IntuneImagingProcessor.appWords(it.name) + ' is not installed yet: its setup (ccmsetup) was still running' +
                (it.minutes === null ? ' after Ready' : ' ' + this.minutesText(it.minutes) + ' after Ready') + '. Check the device.';
        }
        if (it.setupCode === undefined) {
            return head + (it.minutes === null ? ' after Ready' : ' in the ' + this.minutesText(it.minutes) + ' after Ready') + '. Check the device.';
        }
        head += ': ccmsetup ended with code ' + it.setupCode + (it.setupCode === 7 ? ' (a restart is needed)' : it.setupCode === 0 ? '' : ' (failed)') + '.';
        var err = it.setupError ? ' Its last error: ' + String(it.setupError).replace(/([^.!?])$/, '$1.') : '';
        return head + ((head + err + ' Check the device.').length <= 220 ? err : '') + ' Check the device.';
    },
    // (55b) facts.bios = { step, refused (setting names), notApplied, error, text, at } from a BIOS step that carried on (engine 0.14.22).
    // text is the follow-up the job page and the brief show.
    noteBiosFollowUp: function (job, step, d, secrets) {
        var U = IntuneImagingUtil, facts = U.parseJson(job.getValue('u_facts'), {}) || {};
        var names = U.isArray(d.refused) ? d.refused.slice(0, 40).map(function (x) { return U.scrub(String(x === null || x === undefined ? '' : x), secrets).replace(/\s*\(.*$/, '').replace(/^\s+|\s+$/g, '').slice(0, 80); }).filter(function (x) { return x !== ''; }) : [];
        var fb = { step: step, refused: names, notApplied: d.notApplied === true, error: d.notApplied === true ? U.scrub(String(d.error || ''), secrets).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').slice(0, 300) : '',
            at: U.iso(String(new GlideDateTime().getValue())) };
        fb.text = IntuneImagingProcessor.biosText(fb);
        if (!fb.text) return;
        facts.bios = fb;
        job.setValue('u_facts', JSON.stringify(facts));
        job.update();
    },
    // (56d) facts.frozen = { step, name, quietMinutes, lastBeat, stepStarted, at } from the newest freeze watch event. Saved without
    // touching sys_updated_on, which the lost-contact check reads as the device's last word.
    noteFrozen: function (job, step, d) {
        var U = IntuneImagingUtil;
        if (this.isDone(job)) return;
        var fz = d.frozen, facts = U.parseJson(job.getValue('u_facts'), {}) || {};
        facts.frozen = { step: String(fz.step || step).slice(0, 100), name: String(fz.name || '').slice(0, 200),
            quietMinutes: typeof fz.quietMinutes === 'number' && isFinite(fz.quietMinutes) ? Math.max(0, Math.round(fz.quietMinutes)) : null,
            lastBeat: fz.lastBeat ? String(fz.lastBeat).slice(0, 40) : '', stepStarted: fz.stepStarted ? String(fz.stepStarted).slice(0, 40) : '',
            at: U.iso(String(new GlideDateTime().getValue())) };
        if (fz.restart === true) this.noteRestart(facts, facts.frozen.step);
        job.setValue('u_facts', JSON.stringify(facts));
        job.autoSysFields(false);
        job.update();
        job.autoSysFields(true);
    },
    // Any other event from the device: the step moved, so the stuck state ends. Sets u_facts only; the caller updates the job.
    // (58c) A restart the device has not come back from yet is closed too, once the device reports normally again more than two
    // minutes after it (it came back on its own, so the hello pickup is no longer needed).
    clearFrozen: function (job) {
        var U = IntuneImagingUtil, facts = U.parseJson(job.getValue('u_facts'), {}) || {}, changed = false, rp = facts.restartPickup;
        if (facts.frozen) { delete facts.frozen; changed = true; }
        if (U.isObject(rp) && !rp.used && U.nowMs() - (U.msOfIso(rp.at) || 0) > 120000) { rp.used = true; rp.usedBy = 'device'; changed = true; }
        if (changed) job.setValue('u_facts', JSON.stringify(facts));
    },
    // (58c) A freeze watch event with data.frozen.restart true: the device is about to restart itself to get past this step. It arms
    // one hello pickup (facts.restartPickup) and adds the step to facts.restartedSteps, which the plan sends back as
    // freeze.restartedSteps so the device never restarts for the same step twice. Only this route, behind the job's own token,
    // arms a pickup; a resent event (same seq) never reaches here. Sets u_facts only; noteFrozen saves it.
    noteRestart: function (facts, step) {
        var U = IntuneImagingUtil, s = String(step || '').slice(0, 40);
        facts.restartPickup = { step: s, at: U.iso(String(new GlideDateTime().getValue())), used: false };
        var list = U.isArray(facts.restartedSteps) ? facts.restartedSteps : [];
        if (s && list.indexOf(s) < 0) list.push(s);
        facts.restartedSteps = list.slice(-20);
    },
    RESTART_PICKUP_MS: 1800000,
    // (58c) The hello answer for a device coming back from its own restart, or null. Only an open job on exactly this serial, with a
    // pickup armed by its own restart event in the last 30 minutes and not used yet, whose token was never revoked, and only when
    // the hardware matches what the job saw (hardware UUID, and a shared network adapter when both list any). The pickup is used up
    // at once, so one restart event gives at most one hello. No tech, no claim: the device gets a new token for the same job.
    restartPickup: function (serial, facts, source, variables) {
        var U = IntuneImagingUtil, now = U.nowMs();
        var job = new GlideRecord(U.TABLES.job);
        job.addQuery('u_serial', serial);
        job.addQuery('u_state', 'IN', this.LIVE_STATES.join(','));
        job.addNotNullQuery('u_token_hash');
        job.orderByDesc('u_started');
        job.setLimit(5);
        job.query();
        while (job.next()) {
            if (String(job.getValue('u_serial')) !== serial) continue;
            var f = U.parseJson(job.getValue('u_facts'), {}) || {}, rp = U.isObject(f.restartPickup) ? f.restartPickup : null, at = rp ? U.msOfIso(rp.at) : 0;
            if (!rp || rp.used || !at || now - at > this.RESTART_PICKUP_MS || at - now > 60000) continue;
            // Other hardware never gets the job, and never uses the pickup up, so the real device can still come back. Said once.
            if (!this.sameHardware(f, facts)) {
                if (!rp.refusedAt) {
                    rp.refusedAt = U.iso(String(new GlideDateTime().getValue()));
                    job.setValue('u_facts', JSON.stringify(f));
                    job.update();
                    this.serverEvent(job, 'A device with this serial said hello after the job restarted itself, but its hardware did not match, so it did not get the job back. Check which device is real.');
                }
                continue;
            }
            var token = U.newToken(), expires = U.later(U.getInt(this.settings, 'nimbus.job_token.hours', 1, 24) * 3600);
            rp.used = true;
            rp.usedBy = 'hello';
            rp.usedAt = U.iso(String(new GlideDateTime().getValue()));
            job.setValue('u_facts', JSON.stringify(f));
            job.setValue('u_token_hash', U.sha256(token));
            job.setValue('u_token_expires', expires.getValue());
            job.setValue('u_source_ip', source || '');
            job.update();
            this.serverEvent(job, 'Picked up its job again after restarting itself', { restartPickup: { step: rp.step, from: source || '' } });
            return { status: 200, body: {
                // (64c) seq: the boot image starts its numbers from nothing after its own restart; it numbers the next event seq + 1.
                status: 'assigned', resumed: 'restart', seq: this.maxDeviceSeq(job), jobId: job.getUniqueValue(), jobToken: token, expiresAt: U.iso(expires),
                variables: variables, engine: this.planner.helloEngine(),
                assignment: {
                    sequence: String(job.u_sequence.getDisplayValue() || ''), deviceName: String(job.getValue('u_device_name') || ''),
                    jobNumber: String(job.getValue('u_number') || ''), assignedBy: 'ServiceNow', countdownSeconds: 0
                } } };
        }
        return null;
    },
    // Whether a hello's hardware fits the job's: the same hardware UUID when both know one, and one network adapter in common when
    // both list any.
    sameHardware: function (jobFacts, facts) {
        var U = IntuneImagingUtil, a = U.normalizeUuid(jobFacts.uuid), b = U.normalizeUuid(facts.uuid);
        if (a && b && a !== b) return false;
        var mac = function (l) { return (U.isArray(l) ? l : []).map(function (x) { return String(x || '').toUpperCase().replace(/[^0-9A-F]/g, ''); }).filter(function (x) { return x.length === 12; }); };
        var m1 = mac(jobFacts.mac), m2 = mac(facts.mac);
        if (!m1.length || !m2.length) return true;
        for (var i = 0; i < m1.length; i++) if (m2.indexOf(m1[i]) >= 0) return true;
        return false;
    },
    // (58i, 60c) facts.health = { text, warnings, at } from the device health event after Ready: one line in a tech's words (the most
    // worn disk, its uncorrected errors and temperature, the battery against its design) and the device's own warnings, which are
    // the follow-up for IT. Never changes the job's state. Updates the job.
    noteHealth: function (job, h, secrets) {
        var U = IntuneImagingUtil, facts = U.parseJson(job.getValue('u_facts'), {}) || {};
        var num = function (v) { return typeof v === 'number' && isFinite(v) ? v : null; };
        var disks = U.isArray(h.disks) ? h.disks.slice(0, 8).filter(function (d) { return U.isObject(d); }) : [], worst = null;
        for (var i = 0; i < disks.length; i++) if (!worst || (num(disks[i].wear) || 0) > (num(worst.wear) || 0)) worst = disks[i];
        var parts = [];
        if (worst) {
            var errs = (num(worst.readErrorsUncorrected) || 0) + (num(worst.writeErrorsUncorrected) || 0), t = num(worst.temperature), dw = num(worst.wear);
            var dp = dw !== null ? 'disk wear ' + Math.round(dw) + '%' : 'disk wear not reported';
            if (errs > 0) dp += ', ' + Math.round(errs) + ' uncorrected error' + (errs === 1 ? '' : 's');
            if (t !== null && t > 0) dp += ', ' + Math.round(t) + ' °C';
            parts.push(dp);
        }
        var bat = U.isObject(h.battery) ? h.battery : null, bh = bat ? num(bat.healthPercent) : null;
        if (bh !== null) parts.push('battery health ' + Math.round(bh) + '% of its design' + (num(bat.cycles) !== null ? ' after ' + Math.round(bat.cycles) + ' charge cycle' + (Math.round(bat.cycles) === 1 ? '' : 's') : ''));
        var warns = U.isArray(h.warnings) ? h.warnings.slice(0, 4).map(function (w) {
            var s = U.scrub(String(w === null || w === undefined ? '' : w), secrets).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').slice(0, 160);
            return s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/([^.!?])$/, '$1.') : '';
        }).filter(function (x) { return x !== ''; }) : [];
        var text = parts.length ? parts.join('; ') : 'nothing measured';
        facts.health = { text: text.charAt(0).toUpperCase() + text.slice(1) + '.', warnings: warns, at: U.iso(String(new GlideDateTime().getValue())) };
        job.setValue('u_facts', JSON.stringify(facts));
        job.update();
    },

    // ================= (58b) screenshots =================

    SCREEN_MAX: 409600,
    SCREEN_KEEP: 12,
    // POST /v1/job/{jobId}/screen (job token): a JPEG of the device's screen, stored as an attachment on the job record (no Azure),
    // named screen-<step>-<reason>-<n>.jpg. At most 12 per job: the oldest screenshot attachment this route made goes first (the one
    // deletion this route does). 413 over 400 KB of base64, 429 more than one a minute per job. Answers { ok, id }.
    screen: function () {
        var U = IntuneImagingUtil;
        var job = this.authJob();
        var b = this.jsonBody();
        var reason = String(b.reason || '');
        if (!/^(attention|stuck|restart)$/.test(reason)) U.fail(400, 'bad_request', 'reason must be attention, stuck or restart');
        if (b.contentType !== undefined && b.contentType !== null && String(b.contentType).toLowerCase() !== 'image/jpeg') U.fail(400, 'bad_request', 'contentType must be image/jpeg');
        var data = typeof b.data === 'string' ? b.data.replace(/\s+/g, '') : '';
        if (!data) U.fail(400, 'bad_request', 'data is required');
        if (data.length > this.SCREEN_MAX) U.fail(413, 'too_large', 'The picture is larger than 400 KB of base64');
        if (data.length % 4 !== 0 || !/^[A-Za-z0-9+\/]+={0,2}$/.test(data)) U.fail(400, 'bad_request', 'data is not base64');
        if (data.slice(0, 4) !== '/9j/') U.fail(400, 'bad_request', 'data is not a JPEG picture');
        var step = (b.step === null || b.step === undefined || b.step === '' ? '' : String(b.step)).replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || 'none';
        var list = this.screensOf(job), now = U.nowMs(), newest = list.length ? list[list.length - 1] : null;
        if (newest && now - newest.ms < 60000) {
            U.fail(429, 'too_many', 'One picture a minute per job', { 'Retry-After': String(Math.max(1, Math.ceil((60000 - (now - newest.ms)) / 1000))) });
        }
        var n = 1;
        for (var i = 0; i < list.length; i++) if (list[i].n >= n) n = list[i].n + 1;
        var gsa = new GlideSysAttachment();
        // GlideSysAttachment.deleteAttachment does nothing in the device's guest session (proven on dev), so the oldest screenshot
        // row is removed directly; screensOf only lists this job's screen-*.jpg attachments.
        while (list.length >= this.SCREEN_KEEP) {
            var old = new GlideRecord('sys_attachment');
            if (old.get(list[0].id) && String(old.getValue('table_sys_id')) === job.getUniqueValue() && /^screen-/.test(String(old.getValue('file_name')))) old.deleteRecord();
            list.shift();
        }
        // GlideSysAttachment.writeBase64 is not there in the global scope; write() with the decoded bytes is (proven on dev).
        var id = gsa.write(job, 'screen-' + step + '-' + reason + '-' + n + '.jpg', 'image/jpeg', GlideStringUtil.base64DecodeAsBytes(data));
        if (!id) U.fail(500, 'server_error', 'The picture could not be stored');
        return { status: 200, body: { ok: true, id: String(id) } };
    },
    // The job's screenshots, oldest first: [{ id, name, step, reason, n, ms, received, bytes }]. Only names this route makes.
    // (58d, 58e) The learned rules this job's plan used, for "Learned rules used" on the job page. Never breaks the job page.
    // (65f) facts.driverRules: [{ key, state, name, code }] from the newest s13 report (any job, lab too), then the counts on the rules.
    noteDriverRules: function (job, list) {
        var U = IntuneImagingUtil, rows = [], facts;
        try {
            for (var i = 0; i < list.length && rows.length < IntuneImagingModelRules.MAX_PLAN; i++) {
                var x = list[i], st = U.isObject(x) ? String(x.state || '') : '';
                if (!U.isObject(x) || !/^(missing|fixed|absent)$/.test(st) || !x.key) continue;
                rows.push({ key: String(x.key).slice(0, 300), state: st, name: x.name ? String(x.name).slice(0, 120) : '', code: x.code === null || x.code === undefined ? '' : String(x.code).slice(0, 10) });
            }
            facts = U.parseJson(job.getValue('u_facts'), {}) || {};
            facts.driverRules = rows;
            job.setValue('u_facts', JSON.stringify(facts));
            job.update();
        } catch (e) { gs.warn('Nimbus driver rules note failed: ' + (e && e.message ? e.message : e)); }
        new IntuneImagingModelRules().noteDriverRules(job, list);
    },
    learnedRulesOf: function (facts) {
        try { return new IntuneImagingModelRules().usedBy(facts); } catch (e) { gs.warn('Nimbus learned rules read failed: ' + (e && e.message ? e.message : e)); return []; }
    },
    screensOf: function (job) {
        var U = IntuneImagingUtil, out = [], a = new GlideRecord('sys_attachment');
        a.addQuery('table_name', U.TABLES.job);
        a.addQuery('table_sys_id', job.getUniqueValue());
        a.addQuery('file_name', 'STARTSWITH', 'screen-');
        a.orderBy('sys_created_on');
        a.setLimit(50);
        a.query();
        while (a.next()) {
            var nm = String(a.getValue('file_name') || ''), m = /^screen-([A-Za-z0-9]+)-(attention|stuck|restart)-(\d+)\.jpg$/.exec(nm);
            if (!m) continue;
            out.push({ id: a.getUniqueValue(), name: nm, step: m[1] === 'none' ? null : m[1], reason: m[2], n: parseInt(m[3], 10) || 0,
                ms: U.msOf(a.getValue('sys_created_on')), received: U.iso(a.getValue('sys_created_on')), bytes: parseInt(a.getValue('size_bytes'), 10) || 0 });
        }
        out.sort(function (x, y) { return x.n - y.n; });
        return out;
    },

    // ================= (58g) an open job on the serial at a start =================

    // The serial's open job (starting, imaging, first boot or needs attention), newest first, or null.
    openJobOn: function (serial, exceptId) {
        var U = IntuneImagingUtil, j = new GlideRecord(U.TABLES.job);
        j.addQuery('u_serial', serial);
        j.addQuery('u_state', 'IN', this.LIVE_STATES.join(','));
        if (exceptId) j.addQuery('sys_id', '!=', exceptId);
        j.orderByDesc('u_started');
        j.setLimit(1);
        j.query();
        return j.next() ? j : null;
    },
    // (64g, 65d) Every open job of the serial, newest first (at most 10), as records of their own. A serial can hold more than one
    // (an older proof left open, then an assignment), and a Start Over ends them all, so the tech is asked once.
    openJobsOn: function (serial, exceptId) {
        var U = IntuneImagingUtil, j = new GlideRecord(U.TABLES.job), ids = [], out = [];
        if (!serial) return out;
        j.addQuery('u_serial', serial);
        j.addQuery('u_state', 'IN', this.LIVE_STATES.join(','));
        if (exceptId) j.addQuery('sys_id', '!=', exceptId);
        j.orderByDesc('u_started');
        j.setLimit(10);
        j.query();
        while (j.next()) if (String(j.getValue('u_serial')) === serial) ids.push(j.getUniqueValue());
        for (var i = 0; i < ids.length; i++) {
            var r = new GlideRecord(U.TABLES.job);
            if (r.get(ids[i])) out.push(r);
        }
        return out;
    },
    // The open jobs of a serial at a start that knows about them: null when there are none, else { jobs, info }. info is the newest
    // job's existingJob, with alsoOpen naming the others. Refuses (409 imaging_elsewhere) when any of them is imaging elsewhere now.
    openJobsCheck: function (serial, exceptId) {
        var olds = this.openJobsOn(serial, exceptId);
        if (!olds.length) return null;
        var info = null, also = [];
        for (var i = 0; i < olds.length; i++) {
            var one = this.existingJobOf(olds[i]);
            this.checkImagingElsewhere(olds[i], one);
            if (!info) info = one; else also.push(one.number);
        }
        info.alsoOpen = also;
        return { jobs: olds, info: info };
    },
    // replace: true ends every open job of the serial, each with its own "Replaced at the device by ..." line.
    replaceOpenJobs: function (open, job, by) {
        if (!open || !open.jobs) return;
        for (var i = 0; i < open.jobs.length; i++) this.replaceOpenJob(open.jobs[i], job, by);
    },
    // (64c) The highest event seq the device has sent on this job (server lines excluded), or 0.
    maxDeviceSeq: function (job) {
        var e = new GlideRecord(IntuneImagingUtil.TABLES.event);
        e.addQuery('u_job', job.getUniqueValue());
        e.addQuery('u_phase', '!=', 'server');
        e.addNotNullQuery('u_seq');
        e.orderByDesc('u_seq');
        e.setLimit(1);
        e.query();
        return e.next() ? (parseInt(e.getValue('u_seq'), 10) || 0) : 0;
    },
    // The job's newest step from the device { step, name, phase, pastWipe }. pastWipe: s2 (the wipe) has started, or a later step,
    // or the job is in Windows already.
    jobStepNow: function (job) {
        var U = IntuneImagingUtil, e = new GlideRecord(U.TABLES.event);
        e.addQuery('u_job', job.getUniqueValue());
        e.addQuery('u_phase', '!=', 'server');
        e.addNotNullQuery('u_step');
        e.orderByDesc('sys_created_on');
        e.orderByDesc('u_seq');
        e.setLimit(1);
        e.query();
        var out = { step: null, name: null, phase: String(job.getValue('u_phase') || ''), pastWipe: false };
        if (e.next()) { out.step = String(e.getValue('u_step')); out.phase = String(e.getValue('u_phase') || ''); }
        var steps = [];
        try { steps = this.planner.snapshotOf(job).steps || []; } catch (se) { steps = []; }
        var at = -1, wipe = -1;
        for (var i = 0; i < steps.length; i++) {
            var sid = String(steps[i] && steps[i].id || '');
            if (sid === 's2') wipe = i;
            if (out.step && sid === out.step) { at = i; out.name = String(steps[i].name || '') || null; }
        }
        var num = /^s(\d+)/.exec(out.step || '');
        out.pastWipe = out.phase === 'firstboot' || out.phase === 'agent' || (at >= 0 && wipe >= 0 ? at >= wipe : !!num && parseInt(num[1], 10) >= 2);
        return out;
    },
    // existingJob: { number, sequence, state, step, stepName, startedBy, startedHow, minutesAgo, lastHeardMinutes, pastWipe }
    // (openJobsCheck adds alsoOpen: the numbers of the serial's other open jobs).
    existingJobOf: function (job) {
        var U = IntuneImagingUtil, now = U.nowMs(), st = this.jobStepNow(job);
        var started = U.msOf(job.getValue('u_started')) || U.msOf(job.getValue('sys_created_on')), heard = U.msOf(job.getValue('sys_updated_on')) || started;
        var sb = U.parseJson(job.getValue('u_started_by'), null), how = '';
        try { how = String(IntuneImagingMenu.startedByText(job) || ''); } catch (e) { how = ''; }
        return { number: String(job.getValue('u_number') || ''), sequence: String(job.u_sequence.getDisplayValue() || ''), state: String(job.getValue('u_state') || ''), step: st.step, stepName: st.name,
            startedBy: sb && sb.name ? String(sb.name) : String(job.u_requested_by.getDisplayValue() || ''), startedHow: how,
            minutesAgo: Math.max(0, Math.floor((now - started) / 60000)), lastHeardMinutes: Math.max(0, Math.floor((now - heard) / 60000)), pastWipe: st.pastWipe };
    },
    // (59b, 60e) Never replace a job that is imaging somewhere else right now: from s2 on, with a live token, and a word from its device
    // in the last 10 minutes. 409 imaging_elsewhere with the sentence the device shows.
    checkImagingElsewhere: function (job, info) {
        var U = IntuneImagingUtil, live = !!job.getValue('u_token_hash') && !U.isPast(job.getValue('u_token_expires'));
        if (!info.pastWipe || !live || info.lastHeardMinutes >= 10) return;
        var n = info.lastHeardMinutes, ago = n < 1 ? 'less than a minute ago' : n === 1 ? '1 minute ago' : n + ' minutes ago';
        U.fail(409, 'imaging_elsewhere', 'This device\'s serial is imaging elsewhere right now (' + info.number + ', at ' + (info.stepName || info.step || 'a step') + ', ' + ago + '). Check the serial.',
            null, { existingJob: info });
    },
    // replace: true. The old open job ends Cancelled, its token and assignment end, and both timelines say why. A redo of a job that
    // was not stopped for IT is a wrong pick, so it leaves every figure as a job cancelled at the device does; a job that was in
    // Needs Attention stays in the figures (its failure was real).
    replaceOpenJob: function (old, job, by) {
        var U = IntuneImagingUtil, now = new GlideDateTime(), f = U.parseJson(old.getValue('u_facts'), {}) || {}, wasStopped = String(old.getValue('u_state')) === 'needs_attention';
        var why = 'Replaced at the device by ' + String(job.getValue('u_number')) + ', started by ' + (by || 'a technician');
        f.cancelled = { where: wasStopped ? 'replaced' : 'device', screen: 'replaced', kind: 'replaced', by: String(job.getValue('u_number')), at: U.iso(String(now.getValue())), message: why };
        old.setValue('u_facts', JSON.stringify(f));
        old.setValue('u_state', 'cancelled');
        old.setValue('u_finished', now.getValue());
        old.setValue('u_control', 'none');
        old.setValue('u_token_hash', '');
        old.setValue('u_last_message', why);
        old.update();
        var a = new GlideRecord(U.TABLES.assignment);
        a.addQuery('u_job', old.getUniqueValue());
        a.addQuery('u_state', 'active');
        a.query();
        while (a.next()) { a.setValue('u_state', 'cancelled'); a.update(); }
        this.serverEvent(old, why + '.');
        this.serverEvent(job, 'Replaced ' + String(old.getValue('u_number')) + ', the open job on this serial, at the device.');
    },
    // Background apps kept as pending (no final answer yet): 30 minutes after their "missing" the alert goes out anyway, saying the
    // device sent no final answer. Run by the 5-minute check for jobs Ready in the last day. Returns how many it alerted.
    pendingBackground: function (job) {
        var U = IntuneImagingUtil, facts = U.parseJson(job.getValue('u_facts'), {}) || {}, all = U.isObject(facts.background) ? facts.background : null, n = 0;
        if (!all) return 0;
        for (var k in all) {
            if (!all.hasOwnProperty(k) || !all[k] || all[k].pending !== true) continue;
            var it = all[k], ms = U.msOfIso(it.at);
            if (!ms || U.nowMs() - ms < 30 * 60000) continue;
            it.pending = false;
            it.noFinal = true;
            n++;
            if (!this.isLabJob(job)) {
                this.alertIt('bad', this.deviceLabel(job) + ': ' + IntuneImagingProcessor.appWords(it.name) + ' was not installed when the device last checked' +
                    (it.minutes === null ? '' : ', ' + this.minutesText(it.minutes) + ' after Ready') + ', and it sent no final answer. Check the device.');
            }
        }
        if (n) { facts.background = all; job.setValue('u_facts', JSON.stringify(facts)); job.update(); }
        return n;
    },
    // (7) facts.azureBoot = { state (ready, blocked, unknown), entry, position, why, at } from the ready check (other facts keys stay).
    noteAzureBoot: function (job, d) {
        var U = IntuneImagingUtil, facts = U.parseJson(job.getValue('u_facts'), {}) || {};
        facts.azureBoot = { state: String(d.azureBoot), entry: d.azureBootEntry ? String(d.azureBootEntry).slice(0, 100) : null,
            position: typeof d.azureBootPosition === 'number' && isFinite(d.azureBootPosition) ? d.azureBootPosition : null,
            why: d.azureBootWhy ? String(d.azureBootWhy).slice(0, 600) : null, at: U.iso(String(new GlideDateTime().getValue())) };
        job.setValue('u_facts', JSON.stringify(facts));
        job.update();
        return facts.azureBoot;
    },
    // (7) A physical device (not a virtual machine, not a lab job) that reaches Ready with Azure Boot blocked: IT hears it, because a
    // remote reimage of it then needs a USB stick. Never fails the event that called it.
    alertAzureBoot: function (job) {
        try {
            var U = IntuneImagingUtil, facts = U.parseJson(job.getValue('u_facts'), {}) || {}, ab = U.isObject(facts.azureBoot) ? facts.azureBoot : null;
            if (!ab || ab.state !== 'blocked' || this.isLabJob(job) || IntuneImagingNaming.isVirtualMachine(facts)) return false;
            // The alert log keeps 220 characters: the reason goes in when it fits, else the job page's Ready Check has it.
            var base = this.deviceLabel(job) + ': Azure Boot is blocked, so a remote reimage of it needs a USB stick.';
            var why = ab.why ? ' Why: ' + String(ab.why).replace(/([^.!?])$/, '$1.') : '';
            this.alertIt('warn', base + (why && (base + why).length <= 220 ? why : ' The job\'s Ready Check says why.'));
            return true;
        } catch (e) { gs.warn('Nimbus: the Azure Boot alert was not recorded: ' + (e && e.message ? e.message : e)); return false; }
    },
    // (75b) Follow-ups proven gone on the same device. When a real job reaches Ready, and again when its device health comes in after
    // Ready, the newest 5 earlier finished jobs of the same serial get each follow-up this job proves fixed marked resolved (never
    // deleted): facts.bios.resolved (this job's BIOS step applied every setting), facts.health.resolved (this job's health check no
    // longer reports any of the earlier warnings) and facts.azureBoot.resolved (Azure Boot is ready now). Each is { by, at, engine },
    // with a server event on the earlier job (its history) and, for Azure Boot, which alerted IT, a recovered line in the alert log.
    // Never throws.
    resolvePrior: function (job) {
        try {
            var U = IntuneImagingUtil, serial = String(job.getValue('u_serial') || '');
            if (!serial || this.isLabJob(job)) return 0;
            var facts = U.parseJson(job.getValue('u_facts'), {}) || {}, num = String(job.getValue('u_number')), eng = String(job.getValue('u_engine_version') || '');
            // Numbers change between checks (a battery at 45% then 44%), so a warning is compared by its words only.
            var shape = function (w) { return String(w || '').toLowerCase().replace(/[0-9.,%]+/g, '#'); };
            var hw = U.isObject(facts.health) ? (U.isArray(facts.health.warnings) ? facts.health.warnings : []).map(shape) : null;
            var abOk = U.isObject(facts.azureBoot) && facts.azureBoot.state === 'ready';
            var biosClean = !U.isObject(facts.bios) && this.biosPassed(job);
            if (!biosClean && !hw && !abOk) return 0;
            var j = new GlideRecord(U.TABLES.job), n = 0, now = U.iso(String(new GlideDateTime().getValue()));
            j.addQuery('u_serial', serial);
            j.addQuery('u_state', 'IN', 'ready,closed');
            j.addQuery('sys_id', '!=', job.getUniqueValue());
            j.addQuery('u_finished', '<', job.getValue('u_started') || job.getValue('sys_created_on'));
            j.orderByDesc('u_finished');
            j.setLimit(5);
            j.query();
            while (j.next()) {
                var f = U.parseJson(j.getValue('u_facts'), {}) || {}, said = [], ab = false, proof = { by: num, at: now, engine: eng };
                if (biosClean && U.isObject(f.bios) && f.bios.text && !f.bios.resolved) { f.bios.resolved = proof; said.push('BIOS settings: ' + num + ' applied every setting'); }
                if (hw && U.isObject(f.health) && U.isArray(f.health.warnings) && f.health.warnings.length && !f.health.resolved) {
                    var still = f.health.warnings.filter(function (w) { return hw.indexOf(shape(w)) >= 0; });
                    if (!still.length) { f.health.resolved = proof; said.push('Device health: the check on ' + num + ' no longer reports ' + (f.health.warnings.length === 1 ? 'that warning' : 'those warnings')); }
                }
                if (abOk && U.isObject(f.azureBoot) && f.azureBoot.state === 'blocked' && !f.azureBoot.resolved) { f.azureBoot.resolved = proof; ab = true; said.push('Azure Boot: ready on ' + num); }
                if (!said.length) continue;
                j.setValue('u_facts', JSON.stringify(f));
                j.update();
                this.serverEvent(j, 'Follow-up resolved by Nimbus, proven by ' + num + (eng ? ' on engine ' + eng : '') + '. ' + said.join('. ') + '.');
                if (ab) this.alertIt('ok', this.deviceLabel(j) + ': Azure Boot works now, proven by ' + num + '.');
                n++;
            }
            return n;
        } catch (e) { gs.warn('Nimbus follow-up resolve failed: ' + (e && e.message ? e.message : e)); return 0; }
    },
    // (75b) True when the job's plan has a BIOS step and it ended succeeded without carrying on past a refusal (capped read).
    biosPassed: function (job) {
        var U = IntuneImagingUtil, snap = U.parseJson(job.getValue('u_plan_snapshot'), null), list = snap && U.isArray(snap.steps) ? snap.steps : [], ids = [];
        for (var i = 0; i < list.length; i++) if (list[i] && list[i].id && /bios/i.test(String(list[i].name || ''))) ids.push(String(list[i].id));
        if (!ids.length) return false;
        var ev = new GlideRecord(U.TABLES.event), ok = false;
        ev.addQuery('u_job', job.getUniqueValue());
        ev.addQuery('u_step', 'IN', ids.join(','));
        ev.addQuery('u_status', 'IN', 'succeeded,failed');
        ev.setLimit(10);
        ev.query();
        while (ev.next()) {
            if (String(ev.getValue('u_status')) !== 'succeeded') return false;
            if (String(ev.getValue('u_data') || '').replace(/ /g, '').indexOf('"carriedOn":true') >= 0) return false;
            ok = true;
        }
        return ok;
    },
    deviceLabel: function (job) {
        return String(job.getValue('u_device_name') || job.getValue('u_serial') || 'A device') + ' (' + job.getValue('u_number') + ')';
    },
    minutesText: function (m) {
        var n = Math.round(Number(m) || 0);
        return Number(m) < 1 ? 'under a minute' : n === 1 ? '1 minute' : n < 120 ? n + ' minutes' : Math.round(n / 60) + ' hours';
    },
    // An entry in Imaging Status's alert log, with its email to nimbus.alerts.email, as the 5-minute check records one.
    alertIt: function (state, text) {
        try { (this.statusObj || new IntuneImagingStatus()).addAlert(state, text); } catch (e) { gs.warn('Nimbus alert not recorded: ' + (e && e.message ? e.message : e)); }
    },
    // The bridge to IntuneSync, one per call (tests replace it).
    bridge: function () {
        if (!this.bridgeObj) this.bridgeObj = new IntuneImagingBridge();
        return this.bridgeObj;
    },
    // After Ready: has the device reached IntuneSync? facts.handoff = { checkedAt, cmdbAt, cmdbName, intuneName, intuneAt, problem }.
    // cmdbAt: when a CMDB computer with the job's serial was updated after Ready (IntuneSync writes it when it syncs the device).
    // intuneName and intuneAt: the Intune record this job made (enrolled after Start, or checked in after Ready) and its newest
    // check-in, through the bridge's intuneDevice. Checked only when the job page loads and by the 5-minute check for jobs Ready in
    // the last 24 hours (maxMs), at most once in 4 minutes per job, and never again once both are found and, for a job that finishes
    // Entra or Hybrid, the Microsoft Entra join too: entraTrust and joinType from the matched Intune device, and entraJoined with
    // entraAt (when ServiceNow first saw it joined) once entraTrust is AzureAd or ServerAd. A Hybrid device joins Entra after Ready,
    // so it is checked again until then (no alert). A check-in after Ready also clears a missing Intune check-in flag
    // (facts.intune.resolvedAt), with a recovered entry in the alert log.
    HANDOFF_EVERY_MS: 240000,
    handoffCheck: function (job, maxMs) {
        var U = IntuneImagingUtil, st = String(job.getValue('u_state')), now = U.nowMs(), readyMs = U.msOf(job.getValue('u_finished'));
        if ((st !== 'ready' && st !== 'closed') || !readyMs || now - readyMs > maxMs) return null;
        var facts = U.parseJson(job.getValue('u_facts'), {}) || {}, h = U.isObject(facts.handoff) ? facts.handoff : {};
        var it = U.isObject(facts.intune) ? facts.intune : null, flagged = !!(it && it.checkIn === 'missing' && !it.resolvedAt);
        var inIntune = function () { return !!h.intuneAt && U.msOfIso(h.intuneAt) >= readyMs; };
        var fin = String(job.getValue('u_finish') || ''), needEntra = (fin === 'hybrid' || fin === 'entra') && h.entraJoined !== true;
        if (h.cmdbAt && inIntune() && !flagged && !needEntra) return null;
        if (h.checkedAt && now - U.msOfIso(h.checkedAt) < this.HANDOFF_EVERY_MS) return null;
        var serial = String(job.getValue('u_serial') || '');
        if (!h.cmdbAt && serial) {
            var c = new GlideRecord('cmdb_ci_computer');
            c.addQuery('serial_number', serial);
            c.addQuery('sys_updated_on', '>', job.getValue('u_finished'));
            c.orderByDesc('sys_updated_on');
            c.setLimit(1);
            c.query();
            if (c.next()) { h.cmdbAt = U.iso(c.getValue('sys_updated_on')); h.cmdbName = String(c.getValue('name') || ''); }
        }
        if (!inIntune() || flagged || needEntra) {
            var r;
            try { r = this.bridge().intuneDevice(serial); } catch (e) { r = { problem: 'The Intune lookup failed: ' + (e && e.message ? e.message : e) }; }
            h.problem = r && r.problem ? String(r.problem).slice(0, 200) : '';
            var startMs = U.msOf(job.getValue('u_started')) || readyMs, list = r && U.isArray(r.devices) ? r.devices : [];
            for (var i = 0; i < list.length; i++) {
                var last = U.msOfIso(list[i].lastCheckIn), enrolled = U.msOfIso(list[i].enrolled);
                if (!(enrolled >= startMs - 60000 || last >= readyMs)) continue;
                h.intuneName = String(list[i].name || '');
                if (list[i].entraId) h.entraId = String(list[i].entraId);
                if (last > 0) h.intuneAt = U.deviceIso(list[i].lastCheckIn);
                h.entraTrust = String(list[i].entraTrust || '');
                h.joinType = String(list[i].joinType || '');
                if (h.entraTrust === 'AzureAd' || h.entraTrust === 'ServerAd') { h.entraJoined = true; h.entraAt = h.entraAt || U.iso(String(new GlideDateTime().getValue())); }
                break;
            }
        }
        h.checkedAt = U.iso(String(new GlideDateTime().getValue()));
        facts.handoff = h;
        var cleared = flagged && inIntune();
        if (cleared) { it.resolvedAt = h.intuneAt; facts.intune = it; }
        job.setValue('u_facts', JSON.stringify(facts));
        job.update();
        if (cleared && !this.isLabJob(job)) this.alertIt('ok', this.deviceLabel(job) + ' is in Intune now: it checked in ' + this.minutesText((U.msOfIso(h.intuneAt) - readyMs) / 60000) + ' after Ready.');
        return h;
    },
    // The 5-minute check's part: every job Ready in the last 24 hours that is not handed over yet (handoffCheck limits each one).
    handoffSweep: function () {
        var U = IntuneImagingUtil, j = new GlideRecord(U.TABLES.job), since = new GlideDateTime(), n = 0;
        since.addSeconds(-86400);
        j.addQuery('u_state', 'IN', 'ready,closed');
        j.addQuery('u_finished', '>=', since);
        j.orderByDesc('u_finished');
        j.setLimit(40);
        j.query();
        while (j.next()) {
            try { if (this.handoffCheck(j, 86400000)) n++; } catch (e) { gs.warn('Nimbus handoff check failed for ' + j.getValue('u_number') + ': ' + (e && e.message ? e.message : e)); }
            try { this.pendingBackground(j); } catch (e3) { gs.warn('Nimbus background app check failed for ' + j.getValue('u_number') + ': ' + (e3 && e3.message ? e3.message : e3)); }
            try { this.entraDuplicates(j, 86400000); } catch (e2) { gs.warn('Nimbus Entra device check failed for ' + j.getValue('u_number') + ': ' + (e2 && e2.message ? e2.message : e2)); }
        }
        // (24) Live jobs: the old Intune_ groups of the device's previous Microsoft Entra record.
        try { this.groupSweep(); } catch (ge) { gs.warn('Nimbus group cleanup sweep failed: ' + (ge && ge.message ? ge.message : ge)); }
        return n;
    },
    // ================= (24) Old Intune_ groups, (27c) old Microsoft Entra devices =================
    // (24) At the job's start (the 5-minute check, or the job page's first load), the device's previous Microsoft Entra record(s)
    // leave every assigned group whose name contains Intune_, so apps matched to the old record do not come back; the job's own
    // software picks are added after this by IntuneSync's hand-over, which comes after Ready. Old records: the Entra devices of
    // the Intune records with the job's serial enrolled before Start, and the Entra devices with the job's name registered
    // before Start. Dynamic groups are left alone (they recompute). Only before Ready (a Hybrid device keeps its object, so a
    // later run could take its new groups); a failure is shown on the job and never stops imaging (tried up to 3 times).
    // The task sequence's switch u_clean_groups (empty means on) turns it off. facts.entraGroups = { state: done, none, off,
    // failed or retry, at, tries, devices: [{ objectId, name, trust }], removed: [{ id, name, device }], dynamic, failed, problem, stub }.
    GROUP_TRIES: 3,
    GROUP_LIVE: ['starting', 'imaging', 'first_boot', 'needs_attention'],
    groupCleanup: function (job) {
        var U = IntuneImagingUtil, facts = U.parseJson(job.getValue('u_facts'), {}) || {}, cur = U.isObject(facts.entraGroups) ? facts.entraGroups : null;
        if (cur && cur.state !== 'retry') return null;
        // (32) An Enrollment Repair job only after a repaired outcome, and never touching the device's own Entra record (a hybrid repair keeps it).
        var enr = IntuneImagingEnroll.isEnroll(job) || IntuneImagingEnroll.isBootRepair(job) ? IntuneImagingEnroll.factsOf(job) : null, keepId = enr && enr.enrolled ? String(enr.enrolled.entraDeviceId || '') : '';
        if (enr && enr.outcome !== 'repaired') return null;
        if (!enr && (this.GROUP_LIVE.indexOf(String(job.getValue('u_state'))) < 0 || !job.getValue('u_started'))) return null;
        var steps = this.planner.snapshotOf(job).steps || [];
        for (var w = 0; w < steps.length; w++) if (steps[w] && steps[w].type === 'secure-erase' && steps[w].disabled !== true) return null;
        var self = this, out = { state: 'done', at: '', tries: (cur && cur.tries || 0) + 1, devices: [], removed: [], dynamic: [], failed: [], problem: '' };
        var save = function () {
            out.at = U.iso(String(new GlideDateTime().getValue()));
            var fresh = new GlideRecord(U.TABLES.job);
            if (!fresh.get(job.getUniqueValue())) return out;
            var f = U.parseJson(fresh.getValue('u_facts'), {}) || {};
            f.entraGroups = out;
            fresh.setValue('u_facts', JSON.stringify(f));
            fresh.update();
            return out;
        };
        var seq = new GlideRecord(U.TABLES.sequence);
        if (seq.get(job.getValue('u_sequence')) && /^(0|false)$/.test(String(seq.getValue('u_clean_groups')))) {
            out.state = 'off';
            this.serverEvent(job, 'Old Intune_ groups kept: the task sequence has "Remove the device from its old Intune_ groups on a reimage" turned off.', { entraGroups: out });
            return save();
        }
        var B = this.groupBridge(job), startMs = U.msOf(job.getValue('u_started')), name = String(job.getValue('u_device_name') || ''), seen = {};
        if (B.stub) out.stub = true;
        var add = function (d, via) {
            if (!d || !d.objectId || seen[d.objectId] || (keepId && (d.deviceId === keepId || d.objectId === keepId))) return;
            seen[d.objectId] = true;
            out.devices.push({ objectId: d.objectId, deviceId: d.deviceId, name: d.name, trust: d.trust, registered: d.registered, via: via });
        };
        var problems = [];
        var r = B.intuneDevice(String(job.getValue('u_serial') || ''));
        if (r && r.problem) problems.push(r.problem);
        var list = r && U.isArray(r.devices) ? r.devices : [];
        for (var i = 0; i < list.length; i++) {
            var en = U.msOfIso(list[i].enrolled);
            if (!list[i].entraId || (en && en >= startMs - 60000)) continue;
            var e = B.entraDeviceById(list[i].entraId);
            if (e && e.problem) problems.push(e.problem); else if (e && e.device) add(e.device, 'intune');
        }
        if (name) {
            var byName = B.entraDevicesByName(name);
            if (byName && byName.problem) problems.push(byName.problem);
            var nl = byName && U.isArray(byName.devices) ? byName.devices : [];
            for (var n = 0; n < nl.length; n++) { var reg = U.msOfIso(nl[n].registered); if (!reg || reg < startMs - 60000) add(nl[n], 'name'); }
        }
        for (var d = 0; d < out.devices.length; d++) {
            var dev = out.devices[d], g = B.deviceGroups(dev.objectId);
            if (g && g.problem) { problems.push(g.problem); continue; }
            var gl = g && U.isArray(g.groups) ? g.groups : [];
            for (var k = 0; k < gl.length; k++) {
                if (gl[k].dynamic) { out.dynamic.push({ id: gl[k].id, name: gl[k].name, device: dev.name }); continue; }
                var rm = B.removeFromGroup(gl[k].id, dev.objectId);
                if (rm && rm.removed) out.removed.push({ id: gl[k].id, name: gl[k].name, device: dev.name });
                else out.failed.push({ id: gl[k].id, name: gl[k].name, device: dev.name, problem: String(rm && rm.problem || 'No answer') });
            }
        }
        if (problems.length) out.problem = String(problems[0]).slice(0, 200);
        if (out.failed.length || problems.length) {
            if (!out.removed.length && !out.failed.length && out.tries < this.GROUP_TRIES) { out.state = 'retry'; return save(); }
            out.state = 'failed';
        } else if (!out.devices.length) out.state = 'none';
        var gw = function (x) { return x.name + ' (' + x.id + ')'; };
        var who = out.devices.map(function (x) { return x.name + (x.trust ? ', ' + self.trustWords(x.trust) : ''); }).join('; ');
        var text = '';
        if (out.state === 'none') text = 'No previous Microsoft Entra record for this device, so there were no old Intune_ groups to remove.';
        else if (out.removed.length) text = 'Removed the previous Microsoft Entra record (' + who + ') from ' + out.removed.length + (out.removed.length === 1 ? ' old Intune_ group' : ' old Intune_ groups') +
            ', so their old apps do not come back: ' + out.removed.map(gw).join(', ') + '. To put one back, add the device to that group again in Microsoft Entra.';
        else if (out.state === 'done') text = 'The previous Microsoft Entra record (' + who + ') was in no assigned Intune_ groups, so nothing was removed.';
        if (out.state === 'failed') text = (text ? text + ' ' : '') + 'Old Intune_ groups could not all be removed: ' +
            (out.failed.length ? out.failed.map(function (x) { return x.name + ' (' + x.problem + ')'; }).join(', ') : out.problem) +
            '. Imaging carries on. Check the device\'s groups in Microsoft Entra before its apps install.';
        if (out.dynamic.length) text += ' Dynamic groups are left alone because they update by themselves: ' + out.dynamic.map(function (x) { return x.name; }).join(', ') + '.';
        if (out.stub) text = 'Lab test, nothing changed in Microsoft Entra. ' + text;
        this.serverEvent(job, text, { entraGroups: out });
        return save();
    },
    trustWords: function (t) { return ({ AzureAd: 'Microsoft Entra joined', ServerAd: 'hybrid joined', Workplace: 'registered' })[t] || t; },
    // The bridge, or for a lab job with the variable NimbusGroupCleanupTest=stub a stand-in that answers one old record in two
    // assigned Intune_ groups and one dynamic one and changes nothing in Microsoft Entra (lab proof of the flow and the page).
    groupBridge: function (job) {
        var U = IntuneImagingUtil;
        if (this.isLabJob(job) && String((U.parseJson(job.getValue('u_variables'), {}) || {}).NimbusGroupCleanupTest) === 'stub') {
            var nm = String(job.getValue('u_device_name') || 'LAB-DEVICE'), old = '2025-04-30T15:00:00Z';
            var obj = { objectId: '00000000-0000-4000-8000-00000000a001', deviceId: '00000000-0000-4000-8000-00000000b001', name: nm, trust: 'ServerAd', registered: old, lastSignIn: old, enabled: true };
            return { stub: true,
                intuneDevice: function () { return { devices: [{ name: nm, entraId: obj.deviceId, enrolled: old, lastCheckIn: old }] }; },
                entraDeviceById: function () { return { device: obj }; },
                entraDevicesByName: function () { return { devices: [obj] }; },
                deviceGroups: function () { return { groups: [{ id: '00000000-0000-4000-8000-00000000c001', name: 'Intune_Lab_Old_App_A', dynamic: false },
                    { id: '00000000-0000-4000-8000-00000000c002', name: 'Intune_Lab_Old_App_B', dynamic: false }, { id: '00000000-0000-4000-8000-00000000c003', name: 'Intune_Lab_All_Devices', dynamic: true }] }; },
                removeFromGroup: function () { return { removed: true }; } };
        }
        return this.bridge();
    },
    // The 5-minute check's part: live jobs started in the last 12 hours whose groups are not cleaned yet.
    groupSweep: function () {
        var U = IntuneImagingUtil, j = new GlideRecord(U.TABLES.job), since = new GlideDateTime(), n = 0;
        since.addSeconds(-43200);
        j.addQuery('u_state', 'IN', this.GROUP_LIVE.join(','));
        j.addQuery('u_started', '>=', since);
        j.orderByDesc('u_started');
        j.setLimit(30);
        j.query();
        while (j.next()) {
            try { if (this.groupCleanup(j)) n++; } catch (e) { gs.warn('Nimbus group cleanup failed for ' + j.getValue('u_number') + ': ' + (e && e.message ? e.message : e)); }
        }
        return n;
    },

    // (27c) After Ready: the Microsoft Entra devices named like the job. live: the one Intune's device record (made by this job)
    // points to. Kept: that one, any registered after Start (this job's new Entra or hybrid object), any signed in since Start.
    // The rest are old records. nimbus.entra.cleanup_mode: report (the default) only lists what would be removed; off skips it.
    // Removing them waits for a bridge method (not available yet). Checked at most every 30 minutes for a day after Ready (a
    // hybrid object syncs late), and on the job page's first load for 7 days. facts.entraCleanup = { mode, checkedAt, liveId,
    // devices: [{ objectId, deviceId, name, trust, enabled, registered, lastSignIn, role: live, new, active or old, why }], wouldRemove, problem, canRemove }.
    ENTRA_EVERY_MS: 1800000,
    entraDuplicates: function (job, maxMs) {
        var U = IntuneImagingUtil, mode = String(U.get(this.settings, 'nimbus.entra.cleanup_mode') || 'report');
        if (mode === 'off') return null;
        var st = String(job.getValue('u_state')), now = U.nowMs(), readyMs = U.msOf(job.getValue('u_finished')), fin = String(job.getValue('u_finish') || '');
        if ((st !== 'ready' && st !== 'closed') || !readyMs || now - readyMs > maxMs || (fin !== 'entra' && fin !== 'hybrid')) return null;
        var facts = U.parseJson(job.getValue('u_facts'), {}) || {}, c = U.isObject(facts.entraCleanup) ? facts.entraCleanup : null;
        if (c && c.checkedAt && now - U.msOfIso(c.checkedAt) < this.ENTRA_EVERY_MS) return null;
        var name = String(job.getValue('u_device_name') || ''), startMs = U.msOf(job.getValue('u_started')) || readyMs, B = this.bridge();
        var h = U.isObject(facts.handoff) ? facts.handoff : {}, liveId = String(h.entraId || ''), problem = '';
        if (!liveId) {
            var r = B.intuneDevice(String(job.getValue('u_serial') || ''));
            if (r && r.problem) problem = r.problem;
            var list = r && U.isArray(r.devices) ? r.devices : [];
            for (var i = 0; i < list.length; i++) {
                var last = U.msOfIso(list[i].lastCheckIn), en = U.msOfIso(list[i].enrolled);
                if ((en >= startMs - 60000 || last >= readyMs) && list[i].entraId) { liveId = String(list[i].entraId); break; }
            }
        }
        var out = { mode: mode, checkedAt: U.iso(String(new GlideDateTime().getValue())), liveId: liveId, devices: [], wouldRemove: 0, problem: '', canRemove: false };
        var byName = B.entraDevicesByName(name), nl = byName && U.isArray(byName.devices) ? byName.devices : [];
        if (byName && byName.problem) problem = byName.problem;
        for (var k = 0; k < nl.length; k++) {
            var d = nl[k], reg = U.msOfIso(d.registered), sign = U.msOfIso(d.lastSignIn), row = { objectId: d.objectId, deviceId: d.deviceId, name: d.name, trust: d.trust,
                enabled: d.enabled, registered: d.registered, lastSignIn: d.lastSignIn, role: 'old', why: '' };
            if (liveId && d.deviceId === liveId) { row.role = 'live'; row.why = 'Intune\'s record of this device points to it.'; }
            else if (reg && reg >= startMs - 60000) { row.role = 'new'; row.why = 'Registered by this job.'; }
            else if (sign && sign >= startMs) { row.role = 'active'; row.why = d.trust === 'ServerAd' && fin === 'hybrid' ? 'The hybrid joined record of the Active Directory computer this job joined; it signed in after Start.' : 'Signed in since this job started, so it is kept.'; }
            else { row.why = 'From before this job and not used since it started.'; out.wouldRemove++; }
            out.devices.push(row);
        }
        out.problem = problem ? String(problem).slice(0, 200) : '';
        var fresh = new GlideRecord(U.TABLES.job);
        if (!fresh.get(job.getUniqueValue())) return out;
        var f = U.parseJson(fresh.getValue('u_facts'), {}) || {}, before = U.isObject(f.entraCleanup) ? f.entraCleanup : null;
        f.entraCleanup = out;
        fresh.setValue('u_facts', JSON.stringify(f));
        fresh.update();
        // One timeline line when old records are first found (or their number changes), never on every check.
        if (out.wouldRemove && (!before || before.wouldRemove !== out.wouldRemove)) {
            var olds = out.devices.filter(function (x) { return x.role === 'old'; });
            this.serverEvent(job, 'Microsoft Entra has ' + out.devices.length + ' devices named ' + name + '. ' + (olds.length === 1 ? 'One is an old record' : olds.length + ' are old records') +
                ' from before this job (' + olds.map(function (x) { return (x.registered ? 'registered ' + String(x.registered).slice(0, 10) : 'no registration date') + ', device ID ' + x.deviceId; }).join('; ') +
                '). Report only: nothing was removed.', { entraCleanup: out });
        }
        return out;
    },
    // (26a) A live job whose device waits for a person: the newest device event naming firstSignIn (the VPN connect screen) or
    // dashboardSetup says waiting or refused. { kind, value, since, seen, capAt, capMs, over } or null. since: when ServiceNow
    // first saw a wait (facts.tokenWait.since); seen: the device's last word (that event, or a newer keep-alive); the cap is
    // since + WAIT_TOKEN_HOURS, after which the job goes to Needs Attention. Off or asleep in such a wait is normal.
    personWait: function (job) {
        var U = IntuneImagingUtil;
        if (this.LIVE_STATES.indexOf(String(job.getValue('u_state'))) < 0) return null;
        var ev = new GlideRecord(U.TABLES.event);
        ev.addQuery('u_job', job.getUniqueValue());
        ev.addQuery('u_phase', '!=', 'server');
        ev.addQuery('u_data', 'CONTAINS', 'firstSignIn').addOrCondition('u_data', 'CONTAINS', 'dashboardSetup');
        ev.orderByDesc('sys_created_on');
        ev.setLimit(1);
        ev.query();
        if (!ev.next()) return null;
        var d = U.parseJson(ev.getValue('u_data'), {}) || {}, kind = d.firstSignIn !== undefined ? 'firstSignIn' : d.dashboardSetup !== undefined ? 'dashboardSetup' : '';
        if (!kind || (d[kind] !== 'waiting' && d[kind] !== 'refused')) return null;
        var facts = U.parseJson(job.getValue('u_facts'), {}) || {}, tw = U.isObject(facts.tokenWait) ? facts.tokenWait : {};
        var at = U.msOf(ev.getValue('sys_created_on')), since = U.msOfIso(tw.since) || at, seen = Math.max(at, U.msOfIso(tw.seen) || 0);
        var im = facts.imaging;
        if (kind === 'firstSignIn' && im && im.waiting && im.seen) seen = Math.max(seen, U.msOfIso(im.seen) || 0);
        var cap = U.waitCapMs(facts, since), g = function (ms) { var x = new GlideDateTime(); x.setNumericValue(ms); return U.iso(String(x.getValue())); };
        return { kind: kind, value: String(d[kind]), since: g(since), seen: g(seen), capAt: g(cap), capMs: cap, over: U.nowMs() >= cap };
    },
    // Whether the device waits at its connect screen for the user's first VPN sign-in: the newest device event whose data
    // names firstSignIn says waiting (the "Still waiting" rows in between may carry no data).
    firstSignInWaiting: function (job) {
        var ev = new GlideRecord(IntuneImagingUtil.TABLES.event);
        ev.addQuery('u_job', job.getUniqueValue());
        ev.addQuery('u_phase', '!=', 'server');
        ev.addQuery('u_data', 'CONTAINS', 'firstSignIn');
        ev.orderByDesc('sys_created_on');
        ev.setLimit(1);
        ev.query();
        if (!ev.next()) return false;
        var d = IntuneImagingUtil.parseJson(ev.getValue('u_data'), {}) || {};
        return d.firstSignIn === 'waiting';
    },
    // The newest timeline row ServiceNow wrote for this job whose message starts with prefix: { data, message }, or null.
    newestServerEvent: function (job, prefix) {
        var ev = new GlideRecord(IntuneImagingUtil.TABLES.event);
        ev.addQuery('u_job', job.getUniqueValue());
        ev.addQuery('u_phase', 'server');
        ev.addQuery('u_message', 'STARTSWITH', prefix);
        ev.orderByDesc('sys_created_on');
        ev.setLimit(1);
        ev.query();
        if (!ev.next()) return null;
        return { data: IntuneImagingUtil.parseJson(ev.getValue('u_data'), {}) || {}, message: String(ev.getValue('u_message') || '') };
    },
    // The newest domain-join request this job sent Nimbus Server ({ request, reuse, at }), from its timeline, or null.
    domainJoinRequest: function (job) {
        var ev = this.newestServerEvent(job, 'Domain join file asked of Nimbus Server'), d = ev ? ev.data : {};
        return d.domainJoinRequest ? { request: String(d.domainJoinRequest), reuse: d.reuse === true, at: d.at || '' } : null;
    },
    // The newest domain-computer-check request this job sent Nimbus Server ({ request }), from its timeline, or null.
    domainCheckRequest: function (job) {
        var ev = this.newestServerEvent(job, 'Active Directory check asked of Nimbus Server'), d = ev ? ev.data : {};
        return d.domainCheckRequest ? { request: String(d.domainCheckRequest) } : null;
    },
    // Asks Nimbus Server whether the job's name is already in Active Directory (domain-computer-check, read only: nothing changes
    // in AD) and notes the request on the timeline. Returns the request id.
    askDomainCheck: function (job, dj, again) {
        var U = IntuneImagingUtil, name = String(job.getValue('u_device_name') || ''), number = String(job.getValue('u_number') || '');
        if (!name) U.fail(409, 'not_ready', 'The device has no name yet, so Active Directory cannot be checked');
        if (!dj.domain) U.fail(404, 'unknown_secret', 'No domain is set for this job: set DomainName in the task sequence, or the domain in Settings, Domain Join');
        var id = this.joinServer().send('domain-computer-check', 'Active Directory check for ' + name, number, { jobId: number, name: name, domain: dj.domain, ou: dj.ou });
        this.serverEvent(job, 'Active Directory check asked of Nimbus Server for ' + name + ' (' + dj.domain + ', ' + (dj.ou || 'the default OU') + ')' +
            (again === true ? ', again after Retry' : ''), { domainCheckRequest: id, atMs: U.nowMs() });
        return id;
    },
    // Where a hybrid job stands with its Active Directory check (GET domain-check), sending what is due: the check when none was
    // sent, the domain join file once the check is clear (reuse: true only when the setting allows it and the join account may
    // reset the computer), the check again for an exists or failed answer older than 30 seconds. An older Nimbus Server that does
    // not know the check gets the domain join file asked directly, as before, and its answer decides.
    domainCheckState: function (job, dj) {
        var U = IntuneImagingUtil, name = String(job.getValue('u_device_name') || 'The device');
        var yes = function (x) { return x === true || String(x).toLowerCase() === 'true'; };
        var checking = { state: 'pending', text: 'Checking Active Directory for ' + name + '.', retryAfter: 5 };
        var sent = this.domainCheckRequest(job);
        if (!sent) { this.askDomainCheck(job, dj, false); return checking; }
        var last = this.newestServerEvent(job, 'Active Directory check: ');
        var d = last && last.data.domainCheckRequest === sent.request ? last.data : null;
        if (d && (d.domainCheck === 'exists' || d.domainCheck === 'failed')) {
            var age = Math.floor((U.nowMs() - (Number(d.atMs) || 0)) / 1000);
            if (age < 30) return { state: d.domainCheck, text: String(d.text || ''), retryAfter: 30 - age };
            this.askDomainCheck(job, dj, true);
            return checking;
        }
        if (d && d.domainCheck === 'clear') return { state: 'clear', text: String(d.text || ''), retryAfter: 0 };
        if (d && d.domainCheck === 'fallback') return this.domainJoinState(job, dj, sent, name);
        var res = null;
        try { res = this.joinServer().getJson('results/' + sent.request + '.json'); } catch (e) { res = null; }
        if (!res || (res.state !== 'done' && res.state !== 'failed')) return checking;
        if (res.state === 'failed') {
            var why = String(res.message || 'no reason given').slice(0, 500);
            if (/does not know requests of kind/i.test(why)) {
                // An older Nimbus Server: the domain join file is asked directly, and its answer decides.
                this.answerDomainCheck(job, sent, 'fallback', 'Nimbus Server does not know this check yet (an older server), so the domain join file was asked without it.');
                this.askDomainJoin(job, dj, false);
                return { state: 'pending', text: 'Nimbus Server is making the domain join file for ' + name + '.', retryAfter: 5 };
            }
            return this.answerDomainCheck(job, sent, 'failed', 'Nimbus Server could not check Active Directory for ' + name + ': ' + why);
        }
        var c = res.result && U.isObject(res.result.computer) ? res.result.computer : null;
        if (!c) return this.answerDomainCheck(job, sent, 'failed', 'Nimbus Server answered the Active Directory check for ' + name + ' without a result.');
        if (!yes(c.exists)) {
            this.askDomainJoin(job, dj, false);
            return this.answerDomainCheck(job, sent, 'clear', name + ' is not in Active Directory yet, so the domain join file was asked of Nimbus Server.');
        }
        if (c.visible === false || String(c.visible).toLowerCase() === 'false') {
            // Found by a name lookup only, in a place the join account cannot read (server 0.1.79), so it can never be reused.
            return this.answerDomainCheck(job, sent, 'exists', String(c.reason || (name + ' is already in Active Directory, in a place the join account cannot see.' +
                ' Remove it from Active Directory, or give the join account read and Reset Password where it is, then press Retry.')).slice(0, 500));
        }
        var off = c.enabled === false || String(c.enabled).toLowerCase() === 'false';
        var where = (c.dn ? String(c.dn).slice(0, 300) : dj.domain) + (off ? ', turned off' : '') + '; ' + this.adLastLogon(c.lastLogon);
        var reuse = U.get(this.settings, 'nimbus.domain.existing').toLowerCase() === 'reuse';
        if (reuse && yes(c.canReset) && off) {
            // A reused account that stays turned off cannot sign anyone in to the domain, so the job stops before the wipe.
            var at = String(c.where || c.dn || dj.domain).slice(0, 300);
            return this.answerDomainCheck(job, sent, 'exists', name + ' is turned off in Active Directory (' + at + '). Turn it on or delete it in Active Directory, then press Retry.');
        }
        if (reuse && yes(c.canReset)) {
            this.askDomainJoin(job, dj, true, ', reusing the computer account already in Active Directory (the setting allows reuse)');
            var tw = this.wouldTidyWords(c.wouldTidy);
            return this.answerDomainCheck(job, sent, 'clear', name + ' already exists in Active Directory (' + where + '). The join account may reset it, so it is reset and reused.' + (tw ? ' ' + tw : ''),
                U.isObject(c.wouldTidy) ? { moveFrom: c.wouldTidy.moveFrom || null, moveTo: c.wouldTidy.moveTo || null, clearDescription: c.wouldTidy.clearDescription === true } : null);
        }
        // (28d) A domain controller, a server or an object that is not a computer is never reused, whatever the rights (server 0.1.121).
        var refusal = /never resets those/i.test(String(c.reason || '')) ? String(c.reason).slice(0, 400) : '';
        if (refusal) {
            var kind = /domain controller or server/i.test(refusal) ? 'a domain controller or a server' : 'not a computer account';
            return this.answerDomainCheck(job, sent, 'exists', name + ' already exists in Active Directory (' + where + '). It is ' + kind +
                ', and Nimbus never reuses those. Rename or remove that object in Active Directory, then press Retry.');
        }
        return this.answerDomainCheck(job, sent, 'exists', name + ' already exists in Active Directory (' + where + ').' +
            (reuse ? ' The join account may not reset it, so it cannot be reused.' : '') + ' Remove it in AD, then press Retry.');
    },
    // An OU path as people read it, top down: OU=Physical,OU=Computers,DC=corp,DC=example is "Computers / Physical" (as Nimbus
    // Server's Format-NimbusAdPath). '' for none.
    adPath: function (dn) {
        var parts = String(dn || '').match(/(?:[^,\\]|\\.)+/g) || [], out = [];
        for (var i = 0; i < parts.length; i++) {
            var p = parts[i].replace(/^\s+|\s+$/g, '');
            if (/^(OU|CN)=/i.test(p)) out.unshift(p.replace(/^(OU|CN)=/i, '').replace(/\\(.)/g, '$1'));
        }
        return out.join(' / ');
    },
    // (27e) What a reuse would tidy, from the check's wouldTidy { moveFrom, moveTo, clearDescription }, in words ('' for nothing).
    wouldTidyWords: function (w) {
        if (!IntuneImagingUtil.isObject(w)) return '';
        var move = w.moveTo ? 'moved from ' + (this.adPath(w.moveFrom) || 'where it is') + ' to ' + this.adPath(w.moveTo) : '';
        var clear = w.clearDescription === true || String(w.clearDescription).toLowerCase() === 'true';
        if (move && clear) return 'Before the join it is ' + move + ' and its old description is cleared.';
        if (move) return 'Before the join it is ' + move + '.';
        if (clear) return 'Before the join its old description is cleared; it is already in the right OU.';
        return 'It is already in the right OU with no description, so it is reused as it is.';
    },
    // (27e) What a reuse tidied, from the domain-join answer's tidy { moved, from, to, descriptionCleared, errors }, in plain words.
    // An error means the join account lacks a right; the join itself went on.
    tidyWords: function (t) {
        var U = IntuneImagingUtil, yes = function (x) { return x === true || String(x).toLowerCase() === 'true'; };
        var from = this.adPath(t.from), to = this.adPath(t.to), errors = U.isArray(t.errors) ? t.errors : [], out = [], i, e;
        var moveFailed = false, clearFailed = false;
        for (i = 0; i < errors.length; i++) { e = String(errors[i] || ''); if (/could not be moved/i.test(e)) moveFailed = true; if (/description .*could not be cleared/i.test(e)) clearFailed = true; }
        if (yes(t.moved) && yes(t.descriptionCleared)) out.push('Moved the computer from ' + (from || 'its old OU') + ' to ' + (to || 'the job\'s OU') + ' and cleared its old description.');
        else if (yes(t.moved)) out.push('Moved the computer from ' + (from || 'its old OU') + ' to ' + (to || 'the job\'s OU') + '.');
        else if (yes(t.descriptionCleared)) out.push('Cleared the computer\'s old description' + (moveFailed ? '.' : '; it was already in the right OU.'));
        for (i = 0; i < errors.length; i++) {
            e = String(errors[i] || '');
            if (/could not be moved/i.test(e)) out.push('Could not move the computer from ' + (from || 'its old OU') + ' to ' + (to || 'the job\'s OU') + ': the join account lacks the rights to move it (Delete Computer objects on the old OU and Create Computer objects on the new one). It stays where it was.');
            else if (/description .*could not be cleared/i.test(e)) out.push('Could not clear the computer\'s old description: the join account lacks the right to change it (write description on the computer).');
            else if (/no writable domain controller/i.test(e)) out.push('Could not tidy the computer: no domain controller answered, so it stays where it was with its description.');
            else if (/not a plain computer account/i.test(e)) out.push('Left the computer where it is with its description: it is not a plain computer account.');
            else if (e) out.push(e.slice(0, 300).replace(/([^.!?])$/, '$1.'));
        }
        if (!out.length) out.push('The computer was already in the right OU with no description, so nothing was changed.');
        return { text: out.join(' '), ok: !errors.length, moveFailed: moveFailed, clearFailed: clearFailed };
    },
    // (27e) Records the tidy of a reused computer account once per domain-join request, on the timeline (data.domainTidy).
    noteTidy: function (job, request, res) {
        var U = IntuneImagingUtil, t = res && res.result && U.isObject(res.result.tidy) ? res.result.tidy : null;
        if (!t) return;
        var last = this.newestServerEvent(job, 'Active Directory: ');
        if (last && last.data.domainJoinRequest === request) return;
        var w = this.tidyWords(t);
        this.serverEvent(job, 'Active Directory: ' + w.text, { domainJoinRequest: request, domainTidy: { moved: t.moved === true, from: t.from || null, to: t.to || null,
            descriptionCleared: t.descriptionCleared === true, errors: U.isArray(t.errors) ? t.errors.slice(0, 5) : [] }, text: w.text, ok: w.ok });
    },
    // An older server's answer to the domain-join request, for GET domain-check: pending, clear once the file is made, failed with
    // its message.
    domainJoinState: function (job, dj, sent, name) {
        var making = { state: 'pending', text: 'Nimbus Server is making the domain join file for ' + name + '.', retryAfter: 5 };
        var join = this.domainJoinRequest(job);
        if (!join) { this.askDomainJoin(job, dj, false); return making; }
        var res = null;
        try { res = this.joinServer().getJson('results/' + join.request + '.json'); } catch (e) { res = null; }
        if (!res || (res.state !== 'done' && res.state !== 'failed')) return making;
        if (res.state === 'failed') return this.answerDomainCheck(job, sent, 'failed', String(res.message || 'Nimbus Server could not make the domain join file').slice(0, 500));
        return this.answerDomainCheck(job, sent, 'clear', 'Nimbus Server made the domain join file for ' + name + ' (an older server, so Active Directory was not checked first).');
    },
    // Records an answer of the Active Directory check on the timeline (plain words, never a secret) and returns it as GET
    // domain-check answers.
    answerDomainCheck: function (job, sent, state, text, wouldTidy) {
        var t = String(text || '').replace(/([^.!?])$/, '$1.'), d = { domainCheckRequest: sent.request, domainCheck: state, text: t, atMs: IntuneImagingUtil.nowMs() };
        if (wouldTidy) d.wouldTidy = wouldTidy;
        this.serverEvent(job, 'Active Directory check: ' + t, d);
        return { state: state === 'fallback' ? 'pending' : state, text: t, retryAfter: state === 'clear' ? 0 : state === 'fallback' ? 5 : 30 };
    },
    // "last signed in Oct 12" (with the year when it is not this year) or "never signed in", from the server's lastLogon (an ISO
    // date, epoch milliseconds or a Windows file time).
    adLastLogon: function (v) {
        var s = v === null || v === undefined ? '' : String(v), ms = NaN, m = null;
        if (s === '' || s === '0' || /^9223372036854775807/.test(s)) return 'never signed in';
        if (/^\d+$/.test(s)) { ms = Number(s); if (ms > 1e15) ms = ms / 10000 - 11644473600000; }
        else { m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])); }
        if (isNaN(ms) || ms <= 0) return 'last signed in ' + s.slice(0, 40);
        var dt = new Date(ms), mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][dt.getUTCMonth()];
        return 'last signed in ' + mon + ' ' + dt.getUTCDate() + (dt.getUTCFullYear() !== new Date().getUTCFullYear() ? ', ' + dt.getUTCFullYear() : '');
    },
    // Asks Nimbus Server for this job's domain join file (reuse: for the computer account an earlier request made) and notes
    // the request on the timeline (note: why it reuses an account, for the timeline). Returns the request id.
    askDomainJoin: function (job, dj, reuse, note) {
        var U = IntuneImagingUtil, name = String(job.getValue('u_device_name') || ''), number = String(job.getValue('u_number') || '');
        if (!name) U.fail(409, 'not_ready', 'The device has no name yet, so no domain join file can be made');
        if (!dj.domain) U.fail(404, 'unknown_secret', 'No domain is set for this job: set DomainName in the task sequence, or the domain in Settings, Domain Join');
        var id = this.joinServer().send('domain-join', 'Domain join file for ' + name, number,
            { jobId: number, computerName: name, domain: dj.domain, ou: dj.ou, reuse: reuse === true });
        this.serverEvent(job, 'Domain join file asked of Nimbus Server for ' + name + ' (' + dj.domain + ', ' + (dj.ou || 'the default OU') + ')' +
            (note ? note : reuse === true ? ', again for a retried step, reusing its computer account' : ''), { domainJoinRequest: id, reuse: reuse === true, at: U.iso(new GlideDateTime()) });
        return id;
    },
    // The join file for a hybrid job's secret, from the answer to its domain-join request (asked once Active Directory is checked). 409 not_ready
    // while Nimbus Server works, 404 with its message when it failed. The file itself is never logged.
    domainJoinFile: function (job, dj) {
        var U = IntuneImagingUtil, wait = 'Nimbus Server is still making the domain join file', sent = this.domainJoinRequest(job);
        if (!sent) {
            // The file is asked only once Active Directory is checked: exists or failed stop the join step with the reason.
            var st = this.domainCheckState(job, dj);
            if (st.state === 'exists' || st.state === 'failed') U.fail(404, 'unknown_secret', st.text);
            U.fail(409, 'not_ready', st.state === 'clear' ? wait : st.text.replace(/\.$/, ''), { 'Retry-After': '15' });
        }
        var res = null;
        try { res = this.joinServer().getJson('results/' + sent.request + '.json'); } catch (e) { res = null; }
        if (!res || (res.state !== 'done' && res.state !== 'failed')) U.fail(409, 'not_ready', wait, { 'Retry-After': '15' });
        this.noteTidy(job, sent.request, res);
        if (res.state === 'failed') {
            var why = String(res.message || 'Nimbus Server could not make the domain join file').slice(0, 500);
            var yes = function (x) { return x === true || String(x).toLowerCase() === 'true'; };
            var c = res.result && yes(res.result.exists) && U.isObject(res.result.computer) ? res.result.computer : null;
            var reuse = U.get(this.settings, 'nimbus.domain.existing').toLowerCase() === 'reuse';
            if (c && !sent.reuse && reuse && yes(c.canReset) && !(c.enabled === false || String(c.enabled).toLowerCase() === 'false')) {
                // djoin found the account after all (0x8b0, missed by the check): the setting allows reuse and the join account
                // may reset it, so the file is asked again for that account, once.
                this.serverEvent(job, 'Domain join file not made by Nimbus Server: ' + why);
                this.askDomainJoin(job, dj, true, ', reusing the computer account djoin found in Active Directory (' +
                    String(c.where || c.dn || dj.domain).slice(0, 300) + '; the setting allows reuse)');
                U.fail(409, 'not_ready', wait, { 'Retry-After': '15' });
            }
            this.serverEvent(job, 'Domain join file not made by Nimbus Server: ' + why);
            U.fail(404, 'unknown_secret', why);
        }
        var join = res.result && res.result.join, blob = join && typeof join.blob === 'string' ? join.blob : '';
        if (!blob) {
            // Sent before, so the file left Azure: a retried step gets a new one for the same computer account.
            this.askDomainJoin(job, dj, true);
            U.fail(409, 'not_ready', wait, { 'Retry-After': '15' });
        }
        return { request: sent.request, blob: blob, answer: res };
    },
    // Once the device has the join file, the answer is written again without it, so the file never stays in Azure.
    dropJoinFile: function (job, jf) {
        try {
            var join = jf.answer.result.join, kept = {};
            for (var k in join) if (join.hasOwnProperty(k) && k !== 'blob') kept[k] = join[k];
            jf.answer.result.join = kept;
            this.joinServer().putText('results/' + jf.request + '.json', JSON.stringify(jf.answer));
        } catch (e) {
            this.serverEvent(job, 'The domain join file could not be removed from Azure (results/' + jf.request + '.json): ' + String(e && e.message ? e.message : e).slice(0, 300));
        }
    },
    // A package uploaded in Device Secrets (credential value media:<id>): a 30-minute read link to that one file. A pasted link
    // is sent as it is. Fails before anything is marked released, so the step can try again.
    packageLink: function (row, pinned) {
        var U = IntuneImagingUtil, v = pinned ? 'media:' + pinned : String(row.u_value.getDecryptedValue() || ''), m = /^media:([0-9a-f]{32})$/.exec(v);
        if (!m) return '';
        var r = new GlideRecord(U.TABLES.media), az = U.azure(this.settings);
        if (!r.get(m[1]) || !r.getValue('u_path')) U.fail(404, 'unknown_secret', 'The uploaded enrollment package is missing; upload it again in Settings, Device Secrets');
        if (!az) U.fail(409, 'not_configured', 'Azure is not set up, so the enrollment package cannot be sent');
        var container = U.get(this.settings, 'nimbus.azure.media_container'), path = String(r.getValue('u_path'));
        var sas = U.blobSas({ account: az.account, key: az.key, container: container, permissions: 'r', resource: 'b', path: path, minutes: 30 });
        return az.endpoint + '/' + container + '/' + U.encodePath(path) + '?' + sas.query;
    },

    logsas: function () {
        var U = IntuneImagingUtil;
        var job = this.authJob();
        var az = U.azure(this.settings);
        if (!az) U.fail(409, 'not_configured', 'Log upload is not configured yet (Nimbus setting nimbus.azure.account and the storage key credential)');
        var container = U.get(this.settings, 'nimbus.azure.logs_container');
        // A directory SAS on this job's folder only (sr=d, needs hierarchical namespace on the logs
        // account): create and write inside <jobId>/, nothing else in the container.
        var sas = U.blobSas({ account: az.account, key: az.key, container: container, permissions: 'cw',
            minutes: U.getInt(this.settings, 'nimbus.logsas.minutes', 1, 120), resource: 'd', path: job.getUniqueValue() });
        return { status: 200, body: { uploadUrl: az.endpoint + '/' + container + '/' + job.getUniqueValue() + '/?' + sas.query, expiresAt: sas.expiresAt } };
    },

    control: function () {
        var job = this.authJob();
        // A cancelled job keeps its token a while (techCancel, deviceControl, handAbort) so the device hears it, not a 401.
        if (String(job.getValue('u_state')) === 'cancelled') return { status: 200, body: { command: 'cancelled' } };
        var command = String(job.getValue('u_control') || 'none');
        if (command === 'abort') this.handAbort(job);
        return { status: 200, body: { command: command } };
    },

    // POST /v1/job/{jobId}/device-control { command: retry|skip|cancel, techCode }: the device's own Needs Attention screen, so a
    // tech at the bench needs no ServiceNow. The code is checked like the device menu's (the global tech password, or a fresh
    // personal code that is then used up); wrong codes count toward the device's lock; the timeline says who pressed what.
    deviceControl: function () {
        var U = IntuneImagingUtil, T = U.TABLES;
        var job = this.authJob(), b = this.jsonBody();
        var command = String(b.command || '');
        if (['retry', 'skip', 'cancel'].indexOf(command) < 0) U.fail(400, 'bad_request', 'command must be retry, skip or cancel');
        if (String(job.getValue('u_state')) !== 'needs_attention') U.fail(409, 'conflict', 'Retry, Skip and Cancel only work while the device waits for IT');
        var who = new IntuneImagingMenu(this.ctx, this).jobCode(job, this.str(b.techCode, 12, 'techCode'), command);
        // The timeline says which kind of code the person typed.
        var how = who.kind === 'personal' || who.kind === 'vendor' ? ' with their tech code' : who.kind === 'five_minute' ? ' with a 5-minute code' : '';
        if (command === 'cancel') {
            var a = new GlideRecord(T.assignment);
            a.addQuery('u_job', job.getUniqueValue());
            a.addQuery('u_state', 'active');
            a.query();
            while (a.next()) { a.setValue('u_state', 'cancelled'); a.update(); }
            job.setValue('u_state', 'cancelled');
            var cnow = new GlideDateTime(), cf = U.parseJson(job.getValue('u_facts'), {}) || {};
            cf.cancelled = { where: 'device', screen: 'it', by: String(who.label || ''), at: U.iso(String(cnow.getValue())), message: 'Cancelled on the device by ' + who.label + how };
            job.setValue('u_facts', JSON.stringify(cf));
            job.setValue('u_finished', cnow.getValue());
            this.shortenToken(job, 3600);
            job.update();
            this.serverEvent(job, 'Cancelled on the device by ' + who.label + how);
            return { status: 200, body: { ok: true, command: 'cancelled' } };
        }
        job.setValue('u_control', command);
        job.update();
        this.serverEvent(job, (command === 'retry' ? 'Retry' : 'Skip') + ' pressed on the device by ' + who.label + how);
        return { status: 200, body: { ok: true, command: command } };
    },

    // ================= technician endpoints (signed in, x_intune_imaging) =================

    techAssign: function () {
        this.requireTech();
        return { status: 201, body: this.commitAssign(this.prepareAssign(this.jsonBody()), null) };
    },
    // One serial assignment, checked: every rule of tech/assignments (serial, sequence and version, software, owner, site and site
    // scope, name length, variables, user files) runs here and fails with the usual error; nothing is saved. Bulk Imaging
    // (IntuneImagingBatch) checks every device of a batch this way before it saves any of them.
    prepareAssign: function (b) {
        var U = IntuneImagingUtil, N = IntuneImagingNaming;
        // A scanned label QR code (a Dell link, a Lenovo 1S code) becomes the bare serial first.
        var serial = this.str(U.serialFromScan(b.serial), 100, 'serial');
        if (!serial || !/^[A-Za-z0-9 ._\/-]+$/.test(serial)) U.fail(400, 'bad_request', 'Enter the device serial: letters, digits, spaces and . _ / - only.');
        var lab = this.isLab(serial);
        var sequence = this.findSequence(b.sequence);
        var version = this.planner.versionFor(sequence, lab);
        var software = IntuneImagingStart.softwareChoice(b.software, this.confirmWipe(version, serial, b));
        var owner = this.findUser(b.owner);
        // A technician may type a site Sites does not have yet (a new office): the device is named with it and the admins are told.
        var site = N.resolveSite({ code: this.str(b.site, 10, 'site'), owner: owner, serial: serial, office: false, lab: lab, allowNew: true });
        if (!site) U.fail(400, 'site_required', 'Pick the site: the new owner has no location mapped to a Nimbus site, and the device has no last known name that starts with one');
        this.checkSiteAccess(site.code);
        var deviceName = this.labName(b.deviceName, lab);
        if (!deviceName) N.checkLength(site.code, serial);
        var countdown = (typeof b.countdownSeconds === 'number' && b.countdownSeconds % 1 === 0 && b.countdownSeconds >= 0 && b.countdownSeconds <= 600)
            ? b.countdownSeconds : U.getInt(this.settings, 'nimbus.countdown.seconds', 0, 600);
        var variables = this.jobVariables(b.variables);
        owner = this.keepUserData(b, serial, owner, variables);
        var ticket = this.str(b.ticket, 40, 'ticket');
        return { serial: serial, lab: lab, sequence: sequence, version: version, software: software, owner: owner, site: site,
            deviceName: deviceName, countdown: countdown, variables: variables, ticket: ticket };
    },
    // Saves a checked assignment (prepareAssign) and its scheduled job; returns the tech/assignments answer. batch (Bulk Imaging,
    // or null): { id, number, index, total, closes (GlideDateTime) }. A batch job carries the batch and its place in it, and its
    // assignment lasts until the batch window closes instead of nimbus.assignment.hours.
    commitAssign: function (p, batch) {
        var U = IntuneImagingUtil, T = U.TABLES;
        var serial = p.serial, sequence = p.sequence, site = p.site, deviceName = p.deviceName, owner = p.owner, software = p.software;
        var ticket = p.ticket, variables = p.variables, countdown = p.countdown;
        // One active assignment per serial: a new one replaces the old.
        this.cancelAssignments(serial, batch ? 'Replaced by batch ' + batch.number : 'Replaced by a new assignment');
        // A batch device may boot days later: its software choice lasts until a day after the window closes.
        if (software && batch) { var swEnd = new GlideDateTime(batch.closes.getValue()); swEnd.addSeconds(86400); software.expires = U.iso(swEnd); }

        var job = this.newJob({ serial: serial, sequence: sequence, version: p.version, source: 'assignment', site: site.code,
            owner: owner, ticket: ticket, variables: variables, countdown: countdown, deviceName: deviceName, lab: p.lab, software: software, batch: batch });
        // Hours, not days (at most 8): an assignment is a standing offer of a job token. A batch's lasts its window (7 days at most).
        var expires = batch ? new GlideDateTime(batch.closes.getValue()) : U.later(U.getInt(this.settings, 'nimbus.assignment.hours', 1, 24) * 3600);
        var asg = new GlideRecord(T.assignment);
        asg.initialize();
        asg.setValue('u_serial', serial);
        asg.setValue('u_sequence', sequence.getUniqueValue());
        asg.setValue('u_site_code', site.code);
        asg.setValue('u_device_name', deviceName);
        if (owner) asg.setValue('u_owner', owner);
        asg.setValue('u_ticket', ticket);
        asg.setValue('u_variables', JSON.stringify(variables));
        asg.setValue('u_countdown_seconds', countdown);
        asg.setValue('u_state', 'active');
        asg.setValue('u_expires', expires.getValue());
        asg.setValue('u_job', job.getUniqueValue());
        asg.setValue('u_assigned_by', gs.getUserID());
        if (batch) asg.setValue('u_batch', batch.id);
        var assignmentId = asg.insert();
        job.setValue('u_assignment', assignmentId);
        job.update();
        this.serverEvent(job, 'Serial ' + serial + ' assigned by ' + gs.getUserDisplayName() + (batch ? ' in batch ' + batch.number + ', device ' + batch.index + ' of ' + batch.total +
            ', under their name and their responsibility' : '') + ' (site ' + site.code + ', from ' + site.from + ')');
        if (site.isNew) this.newSiteEvent(job, site.code, gs.getUserDisplayName());
        if (software) { this.serverEvent(job, 'Software after the device joins Intune: ' + IntuneImagingStart.softwareText(software)); IntuneImagingStart.handOverSoftware(job); }
        return {
            assignmentId: assignmentId, jobId: job.getUniqueValue(), jobNumber: String(job.getValue('u_number')),
            serial: serial, sequence: String(sequence.getValue('u_name')), siteCode: site.code, siteFrom: site.from, newSite: !!site.isNew,
            deviceName: deviceName || null, state: 'scheduled', expiresAt: U.iso(expires), software: software };
    },

    // Open claims (codes are stored as hashes only, so they are never listed).
    techClaims: function () {
        var U = IntuneImagingUtil, N = IntuneImagingNaming;
        this.requireTech();
        var c = new GlideRecord(U.TABLES.claim);
        c.addQuery('u_state', 'open');
        c.addQuery('u_expires', '>', new GlideDateTime().getValue());
        if (this.ctx.query.serial) c.addQuery('u_serial', String(this.ctx.query.serial));
        c.orderByDesc('sys_created_on');
        c.setLimit(50);
        c.query();
        var out = [];
        while (c.next()) {
            var f = U.parseJson(c.getValue('u_facts'), {});
            var lab = this.isLab(c.getValue('u_serial'));
            var site = N.suggestSite({ ip: f.network && f.network.ip, serial: String(c.getValue('u_serial')), office: N.officeOf(c), lab: lab });
            out.push({ serial: String(c.getValue('u_serial')), created: U.iso(c.getValue('sys_created_on')), expiresAt: U.iso(c.getValue('u_expires')),
                manufacturer: f.manufacturer || null, model: f.model || null, ip: (f.network && f.network.ip) || null,
                site: site ? site.code : 'UNK', siteFrom: site ? site.from : null,
                suggestedName: site ? N.buildName(site.code, N.chassisLetter(f.chassisTypes), c.getValue('u_serial')) : null });
        }
        return { status: 200, body: out };
    },

    techClaim: function () {
        var U = IntuneImagingUtil, T = U.TABLES, N = IntuneImagingNaming;
        this.requireTech();
        var code = U.normalizeCode(this.ctx.params.code);
        var c = new GlideRecord(T.claim);
        if (U.isClaimCode(code)) {
            c.addQuery('u_code_hash', U.codeHash(code, U.pepper()));
            c.addQuery('u_state', 'open');
            c.addQuery('u_expires', '>', new GlideDateTime().getValue());
            c.orderByDesc('sys_created_on');
            c.setLimit(1);
            c.query();
        }
        if (!U.isClaimCode(code) || !c.next()) U.fail(404, 'not_found', 'No open claim with that code');
        var b = this.jsonBody();
        var serial = String(c.getValue('u_serial'));
        var facts = U.parseJson(c.getValue('u_facts'), {});
        var lab = this.isLab(serial);
        var sequence = this.findSequence(b.sequence);
        var version = this.planner.versionFor(sequence, lab);
        var wipe = this.confirmWipe(version, serial, b);
        var software = IntuneImagingStart.softwareChoice(b.software, wipe), carried = false;
        // The tech is at the device: a job set up in advance for this serial is replaced by this claim, but when the claim
        // brings no software choice, the waiting job's choice comes along (never into a wipe).
        if (!software && (b.software === null || b.software === undefined)) {
            var waiting = this.findAssignment(serial);
            software = this.carrySoftware(waiting ? waiting.job : null, wipe);
            carried = !!software;
        }
        var owner = this.findUser(b.owner);
        var site = N.resolveSite({ code: this.str(b.site, 10, 'site'), owner: owner, ip: facts.network && facts.network.ip, serial: serial, office: N.officeOf(c), lab: lab, allowNew: true });
        if (!site) U.fail(400, 'site_required', 'The site is UNK: pick the site before Start');
        this.checkSiteAccess(site.code);
        var name = this.labName(b.deviceName, lab);
        if (!name) { N.checkLength(site.code, serial); name = N.buildName(site.code, N.chassisLetter(facts.chassisTypes), serial); }
        var inUse = N.nameInUse(name, serial);
        if (inUse) U.fail(409, 'name_in_use', name + ' is already used in ' + inUse);
        var claimVars = this.jobVariables(b.variables);
        owner = this.keepUserData(b, serial, owner, claimVars);
        // (65c) The claim page asks about an open job on the serial before the claim starts: it sends replace: false first and gets
        // existingJob (200, nothing started), then replace: true after the tech presses Start Over, which ends every open job of the
        // serial. A job imaging elsewhere right now is never replaced (409). Without replace (other callers) nothing changes.
        var openOld = b.replace === true || b.replace === false ? this.openJobsCheck(serial, null) : null;
        if (openOld && b.replace !== true) return { status: 200, body: { status: 'existingJob', existingJob: openOld.info, serial: serial } };
        // (81) A batch device that showed a code (off the office network) and was claimed stays in its batch, in the same place.
        var inBatch = this.findAssignment(serial), batchOf = inBatch && inBatch.job.getValue('u_batch') ?
            { id: String(inBatch.job.getValue('u_batch')), index: parseInt(inBatch.job.getValue('u_batch_index'), 10) || 0 } : null;
        var job = this.newJob({ serial: serial, sequence: sequence, version: version, source: 'claim', site: site.code, owner: owner,
            ticket: this.str(b.ticket, 40, 'ticket'), variables: claimVars, countdown: 0, deviceName: name, lab: lab,
            claim: c.getUniqueValue(), software: software, batch: batchOf });
        c.setValue('u_state', 'claimed');
        c.setValue('u_claimed_by', gs.getUserID());
        c.setValue('u_claimed_on', new GlideDateTime().getValue());
        c.setValue('u_job', job.getUniqueValue());
        c.update();
        // The tech confirmed the device on its screen: an open assignment for the serial is replaced.
        this.cancelAssignments(serial, 'Replaced by a walk-up claim');
        if (openOld) this.replaceOpenJobs(openOld, job, gs.getUserDisplayName() + ' on the claim page');
        this.serverEvent(job, 'Claimed by ' + gs.getUserDisplayName() + ' with code ' + code.substr(0, 3) + '-' + code.substr(3) + ' (site ' + site.code +
            (site.source === 'chosen' || site.source === 'lab' || site.source === 'typed' ? '' : ', from ' + site.from) + ')');
        if (site.isNew) this.newSiteEvent(job, site.code, gs.getUserDisplayName());
        this.serverEvent(job, N.networkCheck(String(c.getValue('u_source_ip') || ''), facts, { domain: U.get(this.settings, 'nimbus.domain.name') }).text);
        if (software) { this.serverEvent(job, (carried ? 'Software carried over from the job set up in advance: ' : 'Software after the device joins Intune: ') + IntuneImagingStart.softwareText(software)); IntuneImagingStart.handOverSoftware(job); }
        return { status: 201, body: { jobId: job.getUniqueValue(), jobNumber: String(job.getValue('u_number')), serial: serial,
            deviceName: name, siteCode: site.code, siteFrom: site.from, newSite: !!site.isNew, sequence: String(sequence.getValue('u_name')), software: software } };
    },

    // POST /v1/tech/claims/{code}/unlock (contract draft 7): the technician scanned the code on a device's screen with the phone app,
    // which is signed in as them, so the device opens its menu for them in place of a tech code. They still pick the task sequence,
    // the site and the rest on the device. A tech code or a claim keeps working. The newest scan wins; each one is kept on the claim.
    techUnlock: function () {
        var U = IntuneImagingUtil;
        this.requireTech();
        var uid = gs.getUserID(), me = new GlideRecord('sys_user');
        if (!me.get(uid) || !/^(1|true)$/.test(String(me.getValue('active'))) || !U.isTechnician(uid)) U.fail(403, 'forbidden', 'Needs the Nimbus Technician role (x_intune_imaging)');
        var c = IntuneImagingStart.claimByCode(this.ctx.params.code).claim;
        var name = String(me.getDisplayValue() || 'A technician');
        var before = String(c.getValue('u_menu_user') || ''), was = before && before !== uid ? String(c.u_menu_user.getDisplayValue() || 'another technician') : '';
        c.setValue('u_menu_source', 'scan');
        c.setValue('u_menu_user', uid);
        c.setValue('u_menu_code', '');
        c.setValue('u_menu_code_made', '');
        var line = String(U.iso(new GlideDateTime()) || '').replace('T', ' ').slice(0, 16) + ' UTC: Unlocked by ' + name + ' with a phone scan' + (was ? ', replacing ' + was : '') + '.';
        var log = String(c.getValue('u_unlock_log') || '');
        c.setValue('u_unlock_log', (line + (log ? '\n' + log : '')).slice(0, 1000));
        c.update();
        var serial = String(c.getValue('u_serial'));
        gs.info('Nimbus device ' + serial + ' unlocked by ' + name + ' with a phone scan' + (was ? ', replacing ' + was : '') + '.');
        var facts = U.parseJson(c.getValue('u_facts'), {}) || {};
        // The name the device's menu will suggest first for this technician (their bench site, else the naming rule), or '' at UNK.
        var naming = new IntuneImagingMenu(this.ctx, this).menu(c, uid).naming;
        return { status: 200, body: { unlocked: true, serial: serial, deviceName: naming.site ? naming.site + naming.suffix : '', model: String(facts.model || ''),
            expiresInSeconds: Math.max(0, Math.round((U.msOf(c.getValue('u_expires')) - U.nowMs()) / 1000)),
            // false: an older boot image keeps its code screen; type a tech code on the device, or claim it from the phone.
            menuOnDevice: Number(facts.ui) >= 3, unlockedBefore: was || null } };
    },

    techJob: function () {
        var U = IntuneImagingUtil;
        this.requireTech();
        var job = this.findJob(this.ctx.params.jobId);
        // The job page's first fetch (no from) checks lazily whether a Ready device has reached IntuneSync (Ready in the last 7 days).
        var isEnroll = IntuneImagingEnroll.isEnroll(job);
        if (!(parseInt(this.ctx.query.from, 10) > 0) && isEnroll) {
            try { this.groupCleanup(job); } catch (ge2) { gs.warn('Nimbus group cleanup failed for ' + job.getValue('u_number') + ': ' + (ge2 && ge2.message ? ge2.message : ge2)); }
            job = this.findJob(this.ctx.params.jobId);
        } else if (!(parseInt(this.ctx.query.from, 10) > 0)) {
            try { this.handoffCheck(job, 7 * 86400000); } catch (he) { gs.warn('Nimbus handoff check failed for ' + job.getValue('u_number') + ': ' + (he && he.message ? he.message : he)); }
            try { this.groupCleanup(job); } catch (ge) { gs.warn('Nimbus group cleanup failed for ' + job.getValue('u_number') + ': ' + (ge && ge.message ? ge.message : ge)); }
            try { this.entraDuplicates(job, 7 * 86400000); } catch (ee) { gs.warn('Nimbus Entra device check failed for ' + job.getValue('u_number') + ': ' + (ee && ee.message ? ee.message : ee)); }
            job = this.findJob(this.ctx.params.jobId);
        }
        var facts = U.parseJson(job.getValue('u_facts'), {}) || {};
        var events = [];
        var ev = new GlideRecord(U.TABLES.event);
        ev.addQuery('u_job', job.getUniqueValue());
        ev.orderBy('sys_created_on');
        ev.orderBy('u_seq');
        ev.setLimit(500);
        ev.query();
        while (ev.next()) {
            events.push({ seq: ev.getValue('u_seq') === null ? null : parseInt(ev.getValue('u_seq'), 10), phase: String(ev.getValue('u_phase') || ''),
                step: ev.getValue('u_step') || null, status: String(ev.getValue('u_status') || ''),
                percent: ev.getValue('u_percent') === null ? null : parseInt(ev.getValue('u_percent'), 10),
                message: String(ev.getValue('u_message') || ''), received: U.iso(ev.getValue('sys_created_on')),
                when: (function (d) { return d && d.when ? d.when : null; })(U.parseJson(ev.getValue('u_data'), null)), data: U.parseJson(ev.getValue('u_data'), null) });
        }
        return { status: 200, body: {
            jobId: job.getUniqueValue(), jobNumber: String(job.getValue('u_number')), serial: String(job.getValue('u_serial')),
            deviceName: String(job.getValue('u_device_name') || ''), state: String(job.getValue('u_state')),
            kind: IntuneImagingUtil.isArray(facts.chassisTypes) && facts.chassisTypes.length ? IntuneImagingInsights.deviceType(facts, job.getValue('u_manufacturer')) : '',
            source: String(job.getValue('u_source') || ''), sequence: String(job.u_sequence.getDisplayValue() || ''),
            percent: parseInt(job.getValue('u_percent'), 10) || 0, control: String(job.getValue('u_control') || 'none'),
            started: U.iso(job.getValue('u_started')), finished: U.iso(job.getValue('u_finished')),
            imaging: facts.imaging || null, cancelled: facts.cancelled || null, personWait: this.personWait(job), waitState: U.personWaitOf(job.getValue('u_state'), facts), showedCode: String(job.getValue('u_state')) === 'scheduled' && facts.showedCode ? facts.showedCode : null,
            showedCodeText: String(job.getValue('u_state')) === 'scheduled' && facts.showedCode ? String(facts.showedCodeText || this.SHOWED_CODE_TEXT.network) : null,
            etaLeft: U.etaLeft(facts, String(job.getValue('u_state'))), intune: facts.intune || null, handoff: facts.handoff || null, software: facts.software || null, background: facts.background || null,
            bios: facts.bios || null, frozen: facts.frozen || null, network: this.jobNetwork(job, facts),
            // (58i) Device health after Ready; (58b) the device's screenshots, newest first; (58h, 58g) a cancel that is not a failure.
            health: facts.health || null, cancelLabel: U.cancelLabel(job.getValue('u_state'), facts),
            screens: this.screensOf(job).reverse().map(function (x) { return { id: x.id, name: x.name, step: x.step, reason: x.reason, n: x.n, received: x.received, bytes: x.bytes }; }),
            entraGroups: facts.entraGroups || null, entraCleanup: facts.entraCleanup || null,
            azureBootTest: facts.azureBootTest || null, driversLearned: facts.driversLearned || null, learnedRules: this.learnedRulesOf(facts),
            startedBy: IntuneImagingMenu.startedByText(job), startedWith: String(job.getValue('u_started_with') || ''),
            releasedSecrets: String(job.getValue('u_released_secrets') || '').split(',').map(function (x) { return x.split('@')[0]; }).filter(function (x, i, a) { return x !== '' && a.indexOf(x) === i; }),
            handover: job.getValue('u_handover') ? String(job.getValue('u_handover')) : null,
            jobKind: isEnroll ? 'enroll' : IntuneImagingEnroll.isBootRepair(job) ? 'repair' : 'image',
            enroll: isEnroll ? IntuneImagingEnroll.view(job) : IntuneImagingEnroll.isBootRepair(job) ? IntuneImagingEnroll.bootView(job) : null,
            history: (isEnroll || IntuneImagingEnroll.isBootRepair(job)) && !(parseInt(this.ctx.query.from, 10) > 0) ? IntuneImagingEnroll.history(String(job.getValue('u_serial'))) : undefined,
            lastMessage: String(job.getValue('u_last_message') || ''), eventCount: events.length, sanitization: this.sanitizationOf(job), certificate: IntuneImagingUtil.parseJson(job.getValue('u_certificate'), null),
            events: parseInt(this.ctx.query.from, 10) > 0 ? events.slice(parseInt(this.ctx.query.from, 10)) : events } };
    },

    // The job page's network line (IntuneImagingNaming.jobNetwork), or null. Never fails the job page.
    jobNetwork: function (job, facts) {
        try { return IntuneImagingNaming.jobNetwork(job, facts, this.settings); } catch (e) { gs.warn('Nimbus: the job network line failed: ' + (e && e.message ? e.message : e)); return null; }
    },

    // POST /v1/tech/jobs/{jobId}/cancel: a job the device has not started ends Cancelled, with its serial
    // assignment. A job running on a device stops with Abort (in Needs attention) instead.
    // GET /v1/tech/jobs/{jobId}/logs: the logs the device uploaded (at every phase and whenever something fails),
    // each with a read link that works for 15 minutes. Listed on request, never on every poll of the job page.
    techLogs: function () {
        var U = IntuneImagingUtil;
        this.requireTech();
        var job = this.findJob(this.ctx.params.jobId);
        if (!U.azure(this.settings)) return { status: 200, body: { files: [], problem: 'Azure is not set up yet, so devices cannot upload logs.' } };
        var srv = new IntuneImagingServer(this.settings), container = U.get(this.settings, 'nimbus.azure.logs_container');
        var list = srv.blobUrl(container, '', 'rl', 5, 'c');
        var r = srv.http('GET', list.url + '&prefix=' + encodeURIComponent(job.getUniqueValue() + '/') + '&maxresults=200');
        if (r.status !== 200) return { status: 200, body: { files: [], problem: 'The logs could not be listed: Azure answered ' + (r.status || 'nothing') + '.' } };
        var files = [], re = /<Blob>([\s\S]*?)<\/Blob>/g, m;
        while ((m = re.exec(String(r.body || ''))) !== null) {
            var b = m[1], tag = function (n) { var x = new RegExp('<' + n + '>([^<]*)</' + n + '>').exec(b); return x ? x[1] : ''; };
            var name = tag('Name'), size = parseInt(tag('Content-Length'), 10) || 0;
            // Folder entries of a Data Lake account have no content.
            if (!name || !size || /hdi_isfolder/i.test(b)) continue;
            files.push({ name: name.slice(name.indexOf('/') + 1), size: size, modified: tag('Last-Modified'), url: srv.blobUrl(container, name, 'r', 15, 'b').url });
        }
        return { status: 200, body: { files: files, linksMinutes: 15 } };
    },
    techCancel: function () {
        var U = IntuneImagingUtil;
        this.requireTech();
        var job = this.findJob(this.ctx.params.jobId), st = String(job.getValue('u_state')), why = 'before the device started';
        if (st === 'needs_attention') {
            // Stopped on a failure and waiting for IT: cancel always works. The device keeps its screen until a tech turns it off or starts again.
            var newer = new GlideRecord(U.TABLES.job);
            newer.addQuery('u_serial', job.getValue('u_serial'));
            newer.addQuery('sys_created_on', '>', job.getValue('sys_created_on'));
            newer.setLimit(1);
            newer.query();
            var ev = new GlideRecord(U.TABLES.event);
            ev.addQuery('u_job', job.getUniqueValue());
            ev.addQuery('u_phase', '!=', 'server');
            ev.orderByDesc('sys_created_on');
            ev.setLimit(1);
            ev.query();
            var quiet = !ev.next() || U.nowMs() - U.msOf(ev.getValue('sys_created_on')) > 1800000;
            if (newer.hasNext()) why = 'a newer job took over this serial';
            else if (quiet) why = 'the device stopped reporting';
            else why = 'cancelled while the device waited for IT';
            job.setValue('u_finished', new GlideDateTime().getValue());
        } else if (this.LIVE_STATES.indexOf(st) >= 0 && IntuneImagingEnroll.isEnroll(job)) {
            // (32) An Enrollment Repair the script is running: the job ends here and the token stops at once, so its next report is refused.
            why = 'the repair was stopped in ServiceNow; the device may have finished some steps';
            job.setValue('u_token_hash', '');
            job.setValue('u_finished', new GlideDateTime().getValue());
        } else if (this.LIVE_STATES.indexOf(st) >= 0 && this.personWait(job)) {
            // (26) Imaged and waiting for a person: the device answers 'cancelled' at its next word.
            why = this.personWait(job).kind === 'dashboardSetup' ? 'cancelled while the device waited for the dashboard setup' : 'cancelled while the device waited for the user to sign in';
            job.setValue('u_finished', new GlideDateTime().getValue());
        } else if (['scheduled', 'awaiting_approval', 'deferred', 'draft'].indexOf(st) < 0) {
            U.fail(409, 'conflict', 'Only a job that has not started, or one stuck in Needs Attention without its device, can be cancelled.');
        }
        var a = new GlideRecord(U.TABLES.assignment);
        a.addQuery('u_job', job.getUniqueValue());
        a.addQuery('u_state', 'active');
        a.query();
        while (a.next()) { a.setValue('u_state', 'cancelled'); a.update(); }
        job.setValue('u_state', 'cancelled');
        // The device may still be waiting: its token lives one more hour so control answers 'cancelled' (secrets and the plan
        // already refuse a finished job).
        this.shortenToken(job, 3600);
        job.update();
        this.serverEvent(job, 'Cancelled by ' + gs.getUserDisplayName() + ': ' + why);
        return { status: 200, body: { ok: true, state: 'cancelled' } };
    },
    techControl: function () {
        var U = IntuneImagingUtil;
        this.requireTech();
        var job = this.findJob(this.ctx.params.jobId);
        var command = String(this.jsonBody().command || '');
        // (26) keep-waiting: a job at its person wait's cap waits 3 more days. Never sent to the device.
        if (command === 'keep-waiting') return this.keepWaiting(job);
        if (this.COMMANDS.indexOf(command) < 0) U.fail(400, 'bad_request', 'command must be none, retry, skip, abort or keep-waiting');
        // Skip also works while a live job's device waits for a person: the user's first VPN sign-in at its connect screen, or the
        // tech's dashboard setup (26). The device acts on it at its next word: the sign-in screen without a remembered company
        // sign-in, or the display's sign-in screen.
        var st = String(job.getValue('u_state')), pw = command === 'skip' && this.LIVE_STATES.indexOf(st) >= 0 ? this.personWait(job) : null;
        var waitSkip = !!pw && (st !== 'needs_attention' || pw.over);
        if (command !== 'none' && st !== 'needs_attention' && !waitSkip) U.fail(409, 'conflict', 'Retry, skip and abort only apply in Needs attention. Skip also works while the device waits for the first VPN sign-in or the dashboard setup.');
        // At the cap the job is Needs Attention and the device's token has ended: the skip gives the wait 3 more days, so the
        // device can still hear it when it is turned on.
        if (waitSkip && st === 'needs_attention') this.extendWait(job, pw);
        job.setValue('u_control', command);
        job.update();
        this.serverEvent(job, waitSkip ? gs.getUserDisplayName() + (pw.kind === 'dashboardSetup' ? ' skipped the dashboard setup' : ' skipped the VPN sign-in') : 'Control set to ' + command + ' by ' + gs.getUserDisplayName());
        return { status: 200, body: { ok: true, control: command } };
    },
    // (26) Keep Waiting 3 More Days (technician role): a job whose person wait reached its cap (Needs Attention, "The user has not
    // signed in for 3 days.") goes back to the wait. The cap and the device's token move 72 hours on, from the old cap or from now
    // when that is later; recorded on the timeline.
    keepWaiting: function (job) {
        var U = IntuneImagingUtil, pw = this.personWait(job);
        if (String(job.getValue('u_state')) !== 'needs_attention' || !pw || !pw.over) U.fail(409, 'conflict', 'Keep Waiting only applies to a job whose wait for a person reached its 3-day limit.');
        var capMs = this.extendWait(job, pw);
        job.update();
        var g = new GlideDateTime();
        g.setNumericValue(capMs);
        this.serverEvent(job, gs.getUserDisplayName() + ' chose to keep waiting 3 more days, until ' + String(g.getValue()).slice(0, 16) + ' UTC.', { keepWaiting: { capAt: U.iso(String(g.getValue())) } });
        return { status: 200, body: { ok: true, state: String(job.getValue('u_state')), capAt: U.iso(String(g.getValue())) } };
    },
    // Moves a person wait's cap (and the token) 72 hours past the old cap or now, whichever is later, and puts the job back in the
    // wait (First Boot). Does not update the record. Returns the new cap in ms.
    extendWait: function (job, pw) {
        var U = IntuneImagingUtil, facts = U.parseJson(job.getValue('u_facts'), {}) || {}, now = U.nowMs();
        facts.tokenWait = U.isObject(facts.tokenWait) ? facts.tokenWait : {};
        var since = U.msOfIso(facts.tokenWait.since) || U.msOfIso(pw.since) || now, oldCap = U.waitCapMs(facts, since);
        if (!facts.tokenWait.since) { var s0 = new GlideDateTime(); s0.setNumericValue(since); facts.tokenWait.since = U.iso(String(s0.getValue())); }
        facts.tokenWait.extraHours = Math.round(((Math.max(oldCap, now) + this.WAIT_TOKEN_HOURS * 3600000 - since) / 3600000 - U.WAIT_HOURS) * 1000) / 1000;
        var capMs = U.waitCapMs(facts, since);
        job.setValue('u_facts', JSON.stringify(facts));
        job.setValue('u_state', 'first_boot');
        job.setValue('u_last_message', pw.kind === 'dashboardSetup' ? 'Waiting for the dashboard setup. The device may be off or asleep.' : 'Waiting for the user to connect and sign in. The device may be off or asleep.');
        if (job.getValue('u_token_hash') && U.msOf(job.getValue('u_token_expires')) < capMs) { var t = new GlideDateTime(); t.setNumericValue(capMs); job.setValue('u_token_expires', t.getValue()); }
        return capMs;
    },

    // ================= internals =================

    jsonBody: function () {
        var text = this.ctx.body === null || this.ctx.body === undefined ? '' : String(this.ctx.body);
        if (!text.replace(/\s/g, '')) return {};
        var o;
        try { o = JSON.parse(text); } catch (e) { IntuneImagingUtil.fail(400, 'bad_request', 'Body is not valid JSON'); }
        if (!IntuneImagingUtil.isObject(o)) IntuneImagingUtil.fail(400, 'bad_request', 'Body must be a JSON object');
        return o;
    },
    str: function (v, max, field) {
        if (v === null || v === undefined) return '';
        if (typeof v !== 'string' && typeof v !== 'number') IntuneImagingUtil.fail(400, 'bad_request', field + ' must be text');
        var s = String(v).replace(/^\s+|\s+$/g, '');
        if (s.length > max) IntuneImagingUtil.fail(400, 'bad_request', field + ' is too long');
        return s;
    },
    factsFrom: function (b) {
        var net = IntuneImagingUtil.isObject(b.network) ? b.network : {};
        var list = function (v, n) { return IntuneImagingUtil.isArray(v) ? v.slice(0, n) : []; };
        return {
            time: IntuneImagingUtil.iso(new GlideDateTime()),
            uuid: this.str(b.uuid, 64, 'uuid') || null,
            manufacturer: this.str(b.manufacturer, 100, 'manufacturer') || null,
            model: this.str(b.model, 100, 'model') || null,
            sku: (typeof b.sku === 'string' ? b.sku.replace(/^\s+|\s+$/g, '').slice(0, 64) : '') || null,
            chassisTypes: list(b.chassisTypes, 10).map(function (x) { return Number(x); }),
            mac: list(b.mac, 10).map(function (x) { return String(x).slice(0, 32); }),
            network: this.networkFrom(net),
            bootImageVersion: this.str(b.bootImageVersion, 40, 'bootImageVersion') || null,
            // The boot image's screens (hello ui). 3 and later also open the menu a phone scan unlocked (claim poll status menu).
            ui: Number(b.ui) >= 1 ? Math.min(99, Math.floor(Number(b.ui))) : null
        };
    },
    // The device's own network. Newer engines add the office evidence (IntuneImagingNaming.networkCheck): the DHCP DNS suffix, the
    // DHCP server and a domain controller check { name, address, answered }; kept only when sent, so an older engine stays visible.
    networkFrom: function (net) {
        var U = IntuneImagingUtil, s = function (v, n, re) { return v ? String(v).replace(re || /[^\x21-\x7e]/g, '').slice(0, n) || null : null; };
        var out = { ip: net.ip ? String(net.ip).slice(0, 45) : null, prefixLength: typeof net.prefixLength === 'number' ? net.prefixLength : null,
            gateway: net.gateway ? String(net.gateway).slice(0, 45) : null };
        if (net.dnsSuffix !== undefined) out.dnsSuffix = s(net.dnsSuffix, 255, /[^A-Za-z0-9.-]/g);
        if (net.dhcpServer !== undefined) out.dhcpServer = s(net.dhcpServer, 45);
        if (net.dc !== undefined) out.dc = U.isObject(net.dc) ? { name: s(net.dc.name, 255, /[^A-Za-z0-9._-]/g), address: s(net.dc.address, 45), answered: net.dc.answered === true } : null;
        return out;
    },
    link: function (setting, values) {
        var t = IntuneImagingUtil.get(this.settings, setting).replace('{base}', this.base);
        for (var k in values) if (values.hasOwnProperty(k)) t = t.replace('{' + k + '}', encodeURIComponent(values[k]));
        return t;
    },
    openClaim: function (codeHash) {
        var c = new GlideRecord(IntuneImagingUtil.TABLES.claim);
        c.addQuery('u_code_hash', codeHash);
        c.addQuery('u_state', 'IN', 'open,claimed');
        c.addQuery('u_expires', '>', new GlideDateTime().getValue());
        c.setLimit(1);
        c.query();
        return c.hasNext();
    },
    // Unauthenticated budget (architecture 7): all hellos, hellos from one address that is not a
    // corporate one, and hellos for one serial from one address. 429 with Retry-After.
    countClaims: function (conds, seconds) {
        var g = new GlideAggregate(IntuneImagingUtil.TABLES.claim);
        for (var k in conds) if (conds.hasOwnProperty(k)) g.addQuery(k, conds[k]);
        g.addQuery('sys_created_on', '>=', IntuneImagingUtil.later(-seconds).getValue());
        g.addAggregate('COUNT');
        g.query();
        return g.next() ? parseInt(g.getAggregate('COUNT'), 10) : 0;
    },
    throttle: function (serial, source) {
        var U = IntuneImagingUtil, s = this.settings, msg = 'Too many hellos; wait a few minutes';
        if (this.countClaims({}, 900) >= U.getInt(s, 'nimbus.hello.global_limit', 10, 100000)) U.fail(429, 'too_many_requests', msg, { 'Retry-After': '120' });
        var corporate = !!U.officeSource(source, s);
        if (!corporate && this.countClaims({ u_source_ip: source }, 300) >= U.getInt(s, 'nimbus.hello.per_source_limit', 1, 10000)) {
            U.fail(429, 'too_many_requests', msg, { 'Retry-After': '120' });
        }
        if (this.countClaims({ u_serial: serial, u_source_ip: source }, 300) >= U.getInt(s, 'nimbus.hello.per_serial_limit', 1, 1000)) {
            U.fail(429, 'too_many_requests', msg, { 'Retry-After': '120' });
        }
    },
    // A running assigned job whose serial says hello again: two devices claim one serial. Revoke
    // the token, stop the job in Needs attention and tell IT (the new hello gets a claim code).
    revokeDuplicates: function (serial, source) {
        var U = IntuneImagingUtil;
        var job = new GlideRecord(U.TABLES.job);
        job.addQuery('u_serial', serial);
        job.addQuery('u_source', 'assignment');
        job.addQuery('u_state', 'IN', this.LIVE_STATES.join(','));
        job.addNotNullQuery('u_token_hash');
        job.query();
        while (job.next()) {
            if (U.isPast(job.getValue('u_token_expires'))) continue;
            var first = job.getValue('u_source_ip') || 'an unknown address';
            job.setValue('u_token_hash', '');
            job.setValue('u_state', 'needs_attention');
            job.setValue('u_last_message', 'A second device said hello with this serial; the job was stopped');
            job.update();
            // (70) Neither address is ever learned as an office address, and a learned one stops being trusted.
            try { new IntuneImagingStatus().flagSources([source, job.getValue('u_source_ip')]); } catch (fe) { gs.warn('Nimbus: duplicate addresses not flagged: ' + fe); }
            this.serverEvent(job, 'A second device said hello with serial ' + serial + ' from ' + (source || 'an unknown address') +
                ' while this job was running (its token went to ' + first + '). The job token was revoked. Check which device is real before assigning it again.');
        }
    },
    // The serial's active, unexpired assignment and its scheduled job, or null. Not used yet: the
    // caller marks it used only when the token is handed over.
    findAssignment: function (serial) {
        var U = IntuneImagingUtil, T = U.TABLES;
        var maxMs = U.getInt(this.settings, 'nimbus.assignment.hours', 1, 24) * 3600000;
        var a = new GlideRecord(T.assignment);
        a.addQuery('u_serial', serial);
        a.addQuery('u_state', 'active');
        a.orderByDesc('sys_created_on');
        a.query();
        while (a.next()) {
            // Expired by its own date, or older than the lifetime limit (24 hours at most; a Bulk Imaging batch's window, 7 days at most).
            var inBatch = !!a.getValue('u_batch'), life = inBatch ? IntuneImagingBatch.MAX_DAYS * 86400000 + 3600000 : maxMs;
            if (U.isPast(a.getValue('u_expires')) || U.msOf(a.getValue('sys_created_on')) + life <= U.nowMs()) {
                a.setValue('u_state', 'expired');
                a.update();
                this.cancelJob(a.getValue('u_job'), inBatch ? 'The batch window closed before the device booted into Nimbus' : 'The serial assignment expired');
                continue;
            }
            var job = new GlideRecord(T.job);
            if (job.get(a.getValue('u_job')) && job.getValue('u_state') === 'scheduled') return { assignment: a, job: job };
            a.setValue('u_state', 'cancelled');
            a.update();
        }
        return null;
    },
    // Whether this hello may take the assigned job's token: { by, why } when it may (by is source,
    // hardware or lab), else { refusal } with a timeline message for IT. Safe by default: with no
    // office addresses set, no known hardware UUID and the lab off, every hello gets a claim code.
    // The device is never told why: it gets a claim code like any unassigned device.
    handoverFor: function (job, serial, facts, source) {
        var U = IntuneImagingUtil, N = IntuneImagingNaming;
        var from = source || 'an unknown address';
        var out = null;
        // SECURITY: a listed office address (seen by ServiceNow), the hardware ID or a lab serial. Never the device's own network
        // evidence (subnet, DNS suffix, domain controller): a hand-made hello can claim it, and this hands over the job's token.
        // (70) Typed in Settings, or learned from imaging (proven by jobs technicians started in person, never by a hand-over).
        var office = U.officeSource(source, this.settings);
        if (office) {
            out = { by: 'source', why: office === 'learned' ? 'an office network address learned from imaging' : 'an office network address' };
        } else {
            var known = this.knownHardware(serial, facts.uuid);
            if (known) out = { by: 'hardware', why: 'its hardware ID matches ' + known };
            else if (this.isLab(serial) && this.isLabJob(job)) out = { by: 'lab', why: 'a lab serial, with lab serials turned on in Settings' };
        }
        if (!out) {
            return { why: 'network', refusal: 'A device with this serial connected from ' + from + ', but that is not a known office network address ' +
                '(Settings, Office Network Addresses, typed or learned from imaging), its hardware ID ' + (U.normalizeUuid(facts.uuid) ? 'does not match' : 'was missing or could not be used for') +
                ' what ServiceNow knows for this serial (the CMDB, the Nimbus agent, or an earlier job a technician started at the device ' +
                'that reached Ready), and it is not a lab serial. So it is waiting for a technician: enter a tech code on the device and ' +
                'pick the scheduled job, or scan the code on its screen with the app. This line repeats at most once an hour.' };
        }
        if (!job.getValue('u_device_name')) {
            var name = N.buildName(job.getValue('u_site_code') || 'UNK', N.chassisLetter(facts.chassisTypes), job.getValue('u_serial'));
            var inUse = N.nameInUse(name, job.getValue('u_serial'));
            if (inUse) return { why: 'name', refusal: 'The device said hello, but ' + name + ' is already used in ' + inUse + ', so it is waiting for a technician. Check the name, then enter a tech code on the device and pick the scheduled job.' };
            job.setValue('u_device_name', name);
        }
        return out;
    },
    // Where ServiceNow already knows this serial with this hardware UUID, or null. The Nimbus agent
    // record (u_intune_img_agent.u_uuid, active), else the CMDB: cmdb_serial_number rows of type
    // uuid (valid, not absent) whose CI carries this serial, and no CI with another serial holds
    // the same UUID (cloned or placeholder boards). Anyone who can read the CMDB can see a UUID, so
    // this is weaker than an office address; it never applies without an assignment a tech made. (20b) Also an earlier job on
    // this serial that a technician started in person and that reached Ready with this UUID (pastJobHardware).
    knownHardware: function (serial, uuid) {
        var U = IntuneImagingUtil, N = IntuneImagingNaming;
        var u = U.normalizeUuid(uuid);
        if (!u) return null;
        var a = new GlideRecord(U.TABLES.agent);
        a.addQuery('u_serial', serial);
        a.addQuery('u_state', 'active');
        a.addQuery('u_uuid', u);
        a.setLimit(1);
        a.query();
        if (a.hasNext()) return 'the Nimbus agent record';
        var want = N.cleanSerial(serial), match = false, other = false;
        var sn = new GlideRecord('cmdb_serial_number');
        sn.addQuery('serial_number_type', 'uuid');
        sn.addQuery('serial_number', u);
        sn.addEncodedQuery('valid=true^ORvalidISEMPTY');
        sn.addEncodedQuery('absent=false^ORabsentISEMPTY');
        sn.setLimit(20);
        sn.query();
        while (sn.next()) {
            if (!sn.getValue('cmdb_ci')) continue;
            var ciSerial = N.cleanSerial(sn.getElement('cmdb_ci.serial_number').toString());
            if (ciSerial && ciSerial === want) match = true;
            else other = true;
        }
        if (match && !other) return 'the CMDB';
        var past = other ? '' : this.pastJobHardware(serial, u);
        return past ? past + ', an earlier job a technician started at the device that reached Ready' : null;
    },
    // (20b) The newest job on this serial that a technician started in person and that reached Ready (ready, or closed for a lab
    // job) with this same hardware UUID, as its number, or ''. In person: a claim (the code on the device's screen, typed or
    // scanned), or the device menu opened with a personal tech code, a 5-minute code or a user ID and PIN (u_started_with, or
    // the claim's u_menu_source for jobs saved before that field). Never a job handed over by itself (an assignment, a remote
    // reimage, the office or lab menu, the global tech password, a vendor code), so this trust cannot grow from itself. Like the
    // CMDB check, a UUID that a job on another serial also reported (cloned or placeholder boards) is never trusted.
    pastJobHardware: function (serial, u) {
        var U = IntuneImagingUtil, T = U.TABLES;
        var WITH = ['personal', 'five_minute', 'userpin', 'scan'], MENU = ['pin', 'userpin', 'techcode'], hit = '';
        var j = new GlideRecord(T.job);
        j.addQuery('u_serial', serial);
        j.addQuery('u_state', 'IN', 'ready,closed');
        j.orderByDesc('u_finished');
        j.setLimit(50);
        j.query();
        while (!hit && j.next()) {
            if (U.normalizeUuid((U.parseJson(j.getValue('u_facts'), {}) || {}).uuid) !== u) continue;
            var w = String(j.getValue('u_started_with') || ''), src = String(j.getValue('u_source') || '');
            var inPerson = WITH.indexOf(w) >= 0 || src === 'claim' ||
                (src === 'menu' && !w && !!j.getValue('u_claim') && MENU.indexOf(String(j.u_claim.u_menu_source || '')) >= 0);
            if (inPerson) hit = String(j.getValue('u_number') || 'an earlier job');
        }
        if (!hit) return '';
        var o = new GlideRecord(T.job);
        o.addQuery('u_serial', '!=', serial);
        o.addQuery('u_facts', 'CONTAINS', u);
        o.setLimit(20);
        o.query();
        while (o.next()) if (U.normalizeUuid((U.parseJson(o.getValue('u_facts'), {}) || {}).uuid) === u) return '';
        return hit;
    },
    // (21) A waiting job's device said hello and was refused, so it waits for a technician: kept as facts.showedCode (when) and
    // facts.showedCodeText (what to do, in plain words), which the job page, the job API and the app's brief show. The job's start
    // replaces the facts, so they go. (70) The refusal goes on the timeline once an hour per job at most (facts.refusedAt), not once
    // per hello: a device says hello every 15 minutes while it waits.
    SHOWED_CODE_TEXT: {
        network: 'The device booted, but this network is not a known office address yet, so it is waiting for a technician: enter your tech code on the device and pick the scheduled job.',
        name: 'The device booted, but its name is already used by another device, so it is waiting for a technician: check the name, then enter your tech code on the device and pick the scheduled job.'
    },
    // True when ServiceNow already decided the device name (a site was found), so nothing is left to pick at the device.
    namePredefined: function (job) {
        var n = String(job.getValue('u_device_name') || '');
        return !!n && !/^UNK-/i.test(n);
    },
    noteShowedCode: function (job, handover) {
        var U = IntuneImagingUtil, facts = U.parseJson(job.getValue('u_facts'), {}) || {}, now = U.nowMs();
        var why = handover && handover.why === 'name' ? 'name' : 'network';
        if (handover && handover.refusal && !(U.msOfIso(facts.refusedAt) > now - 3600000 && facts.refusedWhy === why)) {
            this.serverEvent(job, handover.refusal);
            facts.refusedAt = U.iso(String(new GlideDateTime().getValue()));
            facts.refusedWhy = why;
        }
        facts.showedCode = U.iso(String(new GlideDateTime().getValue()));
        facts.showedCodeText = this.SHOWED_CODE_TEXT[why];
        job.setValue('u_facts', JSON.stringify(facts));
        job.update();
    },
    // A waiting job's software choice, copied for a new job at the same device (24 hours to apply, like a new choice), or null
    // for a wipe or when it had none.
    carrySoftware: function (job, wipe) {
        var U = IntuneImagingUtil;
        var sw = job ? (U.parseJson(job.getValue('u_facts'), {}) || {}).software : null;
        if (wipe || !sw || !U.isObject(sw) || sw.mode === 'none') return null;
        return { mode: String(sw.mode || ''), profile: sw.profile || null, apps: sw.apps || [], expires: U.iso(U.later(24 * 3600)) };
    },
    cancelAssignments: function (serial, why) {
        var a = new GlideRecord(IntuneImagingUtil.TABLES.assignment);
        a.addQuery('u_serial', serial);
        a.addQuery('u_state', 'active');
        a.query();
        while (a.next()) {
            a.setValue('u_state', 'cancelled');
            a.update();
            this.cancelJob(a.getValue('u_job'), why);
        }
    },
    // handover: { by, why }, why the token goes to this caller (kept on the job and the timeline).
    issueJobToken: function (job, facts, source, handover) {
        var U = IntuneImagingUtil;
        handover = handover || {};
        if (!job.getValue('u_device_name')) U.fail(409, 'conflict', 'This device has no name yet; ask IT');
        if (!job.getValue('u_plan_snapshot')) {
            var snapVersion = new GlideRecord(U.TABLES.version);
            if (snapVersion.get(job.getValue('u_sequence_version'))) job.setValue('u_plan_snapshot', JSON.stringify(this.planner.snapshot(snapVersion)));
        }
        var token = U.newToken();
        var expires = U.later(U.getInt(this.settings, 'nimbus.job_token.hours', 1, 24) * 3600);
        var version = new GlideRecord(U.TABLES.version);
        version.get(job.getValue('u_sequence_version'));
        var lab = String(job.getValue('u_lab')) === '1';
        var w = this.planner.resolveWindows(version, lab, job);
        if (w) job.setValue('u_windows_version', w.getUniqueValue());
        job.setValue('u_engine_version', this.planner.engineVersion(version, job));
        job.setValue('u_token_hash', U.sha256(token));
        job.setValue('u_token_expires', expires.getValue());
        job.setValue('u_state', 'starting');
        job.setValue('u_started', new GlideDateTime().getValue());
        // The device's facts replace the job's, except the technician's software choice kept since the job was assigned or claimed.
        var kept = U.parseJson(job.getValue('u_facts'), {}) || {}, merged = {};
        for (var fk in facts) if (facts.hasOwnProperty(fk) && fk !== 'software') merged[fk] = facts[fk];
        if (U.isObject(kept.software)) merged.software = kept.software;
        job.setValue('u_facts', JSON.stringify(merged));
        job.setValue('u_manufacturer', facts.manufacturer || '');
        job.setValue('u_model', facts.model || '');
        job.setValue('u_ip', facts.network && facts.network.ip ? facts.network.ip : '');
        job.setValue('u_source_ip', source || '');
        job.setValue('u_handover', handover.by || '');
        job.update();
        this.serverEvent(job, 'The device connected from ' + (source || 'an unknown address') + ' and picked up its job' + (handover.why ? ' (' + handover.why + ')' : ''));
        // A company device on a network in no site: Imaging Status hears once per network (Suggested Subnets). Never fails the job.
        try { IntuneImagingNaming.subnetHello(job, merged, this.settings); } catch (sh) { gs.warn('Nimbus: the new network check failed: ' + (sh && sh.message ? sh.message : sh)); }
        return { jobId: job.getUniqueValue(), jobToken: token, expiresAt: U.iso(expires) };
    },
    authJob: function () {
        var U = IntuneImagingUtil;
        var id = String(this.ctx.params.jobId || '');
        var job = new GlideRecord(U.TABLES.job);
        if (!U.isSysId(id) || !job.get(id) || !job.getValue('u_token_hash') || U.isPast(job.getValue('u_token_expires')) ||
            !U.tokenMatches(this.ctx.token, job.getValue('u_token_hash'))) {
            U.fail(401, 'unauthorized', 'Missing or invalid job token');
        }
        return job;
    },
    isDone: function (job) {
        return IntuneImagingUtil.DONE_STATES.indexOf(String(job.getValue('u_state'))) >= 0;
    },
    isLab: function (serial) {
        return IntuneImagingUtil.labEnabled(this.settings) && IntuneImagingNaming.isLabSerial(serial);
    },
    isLabJob: function (job) {
        var v = String(job.getValue('u_lab'));
        return v === '1' || v === 'true';
    },
    // The token may be used for at most this many more seconds (a retried final event, a log upload).
    shortenToken: function (job, seconds) {
        var cap = IntuneImagingUtil.later(seconds);
        var cur = job.getValue('u_token_expires');
        if (!cur || IntuneImagingUtil.msOf(cur) > Number(cap.getNumericValue())) job.setValue('u_token_expires', cap.getValue());
    },
    // How long the token lasts after Ready: 60 minutes, or longer when a background app step (params.background) keeps checking
    // for more than 45 minutes after Ready (its waitMinutes plus 15 for the report and the log upload). At most 3 hours.
    readyTokenSeconds: function (job) {
        var mins = 60;
        try {
            var steps = this.planner.snapshotOf(job).steps || [];
            for (var i = 0; i < steps.length; i++) {
                var p = steps[i] && !steps[i].disabled && steps[i].params;
                if (p && p.background === true && typeof p.waitMinutes === 'number' && isFinite(p.waitMinutes)) mins = Math.max(mins, Math.ceil(p.waitMinutes) + 15);
            }
        } catch (e) { mins = 60; }
        return Math.min(180, mins) * 60;
    },
    // The device has just been handed abort: the job ends Cancelled.
    handAbort: function (job) {
        if (this.isDone(job)) return;
        job.setValue('u_state', 'cancelled');
        job.setValue('u_finished', new GlideDateTime().getValue());
        this.shortenToken(job, 600);
        job.update();
        this.serverEvent(job, 'Aborted by IT: the device was told to stop, and the job is cancelled');
    },
    // The key that encrypts this job's user-state store: the claim pepper keyed with the job, so nothing is stored.
    usmtKey: function (job) {
        var U = IntuneImagingUtil, pepper = U.pepper();
        if (!pepper) U.fail(409, 'not_configured', 'The user files key needs the server key (nimbus-claim-pepper)');
        return U.sha256(String(new GlideCertificateEncryption().generateMac(pepper, 'HmacSHA256', 'usmt:' + job.getUniqueValue())));
    },
    // Values of the secrets already released to this job, in memory only, for scrubbing.
    releasedValues: function (job) {
        var names = String(job.getValue('u_released_secrets') || '').split(',');
        var out = [];
        for (var i = 0; i < names.length; i++) {
            if (!names[i]) continue;
            var nm = names[i].split('@')[0];
            if (nm === 'usmt-key') { var k = this.usmtKey(job); if (k) out.push(k); continue; }
            // The real and the TEST row both, so the value is scrubbed whichever row this job was sent.
            var real = IntuneImagingUtil.credentialValue(nm, { device: true, test: false }), lab = IntuneImagingUtil.credentialValue(nm, { device: true, test: true });
            if (real) out.push(real);
            if (lab) out.push(lab);
        }
        return out;
    },
    applyEvent: function (job, phase, step, status, percent, message) {
        if (IntuneImagingEnroll.isEnroll(job)) return IntuneImagingEnroll.applyEvent(this, job, step, status, percent, message, this.eventRaw);
        var state = String(job.getValue('u_state')), was = state;
        if (this.isDone(job)) return;
        // (42) A repair from the boot menu runs as a job does; its parts, what it found and its outcome go into facts.enroll (docs/17).
        var bootRepair = IntuneImagingEnroll.isBootRepair(job) ? IntuneImagingEnroll.bootEvent(job, phase, step, status, message, this.eventRaw) : null;
        if (percent !== null && phase !== 'agent') job.setValue('u_percent', percent);
        job.setValue('u_phase', phase);
        if (message) job.setValue('u_last_message', message.slice(0, 1000));
        var lost = this.lostOpen(job);
        if ((phase === 'boot' || (phase === 'engine' && !step)) && status === 'cancelled') {
            // (27b, 28a) Cancelled at the device: the start screens (phase boot) or the engine's progress screen (phase engine,
            // Esc then confirm, engine 0.14.2). The serial assignment and the name are freed, the token ends, and the job keeps no
            // imaging time. A later event from that device is refused (no token) and a finished job never changes state.
            state = 'cancelled';
            this.endAtDevice(job, message, phase);
        } else if ((phase === 'engine' || phase === 'firstboot') && !step && status === 'succeeded' && percent === 100) {
            state = this.isLabJob(job) ? 'closed' : 'ready';
            job.setValue('u_finished', new GlideDateTime().getValue());
            // Plan and secrets stop now. Events and log uploads go on while the ready watch runs: Intune's first check-in and
            // background apps report after Ready, so the token lasts 60 minutes, or the longest background wait plus 15.
            this.shortenToken(job, this.readyTokenSeconds(job));
            if (state === 'ready') this.alertAzureBoot(job);
            // (75b) Follow-ups on this device's earlier jobs that this job proves gone (BIOS settings, Azure Boot) resolve now.
            if (state === 'ready') this.resolvePrior(job);
            // Errors this job may have proven fixed resolve now (a light read; the 5-minute check does the full one).
            if (state === 'ready') { try { new IntuneImagingInsights().autoResolve(true); } catch (eAR) { gs.warn('Nimbus automatic resolve failed: ' + (eAR && eAR.message ? eAR.message : eAR)); } }
            // (10) A wipe that finished with its erase step succeeded gets its Certificate of Sanitization now, once.
            try { IntuneImagingProcessor.certificate(job, this.sanitizationOf(job), 'finish'); } catch (eC) { /* the Wipes page issues it on its next load */ }
        } else if (status === 'failed' && !step) {
            state = 'needs_attention';
        } else if (state === 'needs_attention' && (status === 'started' || status === 'progress' || (lost && status !== 'failed'))) {
            // After a failure the device goes on with its next action; after lost contact, with any report that is not a failure.
            state = phase === 'firstboot' ? 'first_boot' : 'imaging';
            job.setValue('u_control', 'none');
        } else if (phase === 'firstboot' && (state === 'starting' || state === 'imaging')) {
            state = 'first_boot';
        } else if (state === 'starting' && status !== 'failed') {
            state = 'imaging';
        }
        // The wait for IT starts at the failure and ends at the device's next action (after Retry or Skip).
        if (state === 'needs_attention' && status === 'failed' && !step) this.noteItWait(job, true);
        else if (was === 'needs_attention' && state !== 'needs_attention') this.noteItWait(job, false);
        // (27a) The device reports again after lost contact: the gap since its last word is kept apart, never imaging time.
        if (lost && state !== 'cancelled') this.noteLostContact(job, null);
        job.setValue('u_state', state);
        job.update();
        // (42) After a repaired outcome: the old Intune_ groups and the old Entra records, as the script repair does, keeping the
        // device's own new Entra record.
        if (bootRepair && bootRepair.outcome === 'repaired' && (state === 'ready' || state === 'closed')) {
            try { this.groupCleanup(job); } catch (ge) { gs.warn('Nimbus group cleanup failed for ' + job.getValue('u_number') + ': ' + (ge && ge.message ? ge.message : ge)); }
            try { this.entraDuplicates(job, 86400000); } catch (ee) { gs.warn('Nimbus Entra device check failed for ' + job.getValue('u_number') + ': ' + (ee && ee.message ? ee.message : ee)); }
        }
    },
    // (27a) Lost contact is not imaging time. facts.imaging.lostSince is the device's last word when the 5-minute check marked the
    // job lost (IntuneImagingStatus.heal); when it reports again the gap goes into lost = [{ from, to }] (newest 20) and lostMinutes,
    // which the job page draws apart and IntuneImagingUtil.itMinutes takes off imaging time. since: an ISO time to open a gap, or
    // null to close the open one. Sets u_facts only; the caller updates the job.
    lostOpen: function (job) {
        var f = IntuneImagingUtil.parseJson(job.getValue('u_facts'), {}) || {};
        return !!(f.imaging && f.imaging.lostSince);
    },
    // words (from lostWords): the device's last word and the hint, kept as lostSaid and lostHint while the gap is open.
    noteLostContact: function (job, since, words) {
        var U = IntuneImagingUtil, facts = U.parseJson(job.getValue('u_facts'), {}) || {}, im = U.isObject(facts.imaging) ? facts.imaging : {};
        if (since) {
            if (im.lostSince) return;
            im.lostSince = since;
            if (words && words.said) im.lostSaid = words.said;
            if (words && words.hint) im.lostHint = words.hint;
        } else {
            delete im.lostSaid;
            delete im.lostHint;
            if (!im.lostSince) return;
            var t0 = U.msOfIso(im.lostSince), now = U.nowMs(), had = typeof im.lostMinutes === 'number' && isFinite(im.lostMinutes) ? im.lostMinutes : 0;
            if (t0 && now > t0) {
                im.lostMinutes = Math.max(0, Math.round((had + (now - t0) / 60000) * 10) / 10);
                im.lost = (U.isArray(im.lost) ? im.lost : []).concat([{ from: im.lostSince, to: U.iso(String(new GlideDateTime().getValue())) }]).slice(-20);
            }
            delete im.lostSince;
        }
        facts.imaging = im;
        job.setValue('u_facts', JSON.stringify(facts));
    },
    // (48e) What the device said last before it went quiet (its newest event's message), and for a device lost after the restart into
    // Windows (the plan's restart step ran, or Windows or a return to the boot image reported), what to do: the boot image (0.9.20)
    // sends Windows' logs and restarts into Windows. A device whose last word was Windows starting its own setup (engine 0.14.22's
    // windows-start) most likely stopped on "Windows installation cannot proceed". Returns { said, hint, text }.
    lostWords: function (job) {
        var U = IntuneImagingUtil, out = { said: '', hint: '', text: '' };
        var ev = new GlideRecord(U.TABLES.event);
        ev.addQuery('u_job', job.getUniqueValue());
        ev.addQuery('u_phase', '!=', 'server');
        ev.orderByDesc('sys_created_on');
        ev.orderByDesc('u_seq');
        ev.setLimit(1);
        ev.query();
        if (!ev.next()) return out;
        var step = String(ev.getValue('u_step') || '');
        out.said = String(ev.getValue('u_message') || '').replace(/\s+/g, ' ').replace(/[\s.;:,]+$/, '').slice(0, 200);
        var restartId = '';
        try {
            var steps = this.planner.snapshotOf(job).steps || [];
            for (var i = 0; i < steps.length; i++) if (steps[i] && steps[i].type === 'restart') { restartId = String(steps[i].id || ''); break; }
        } catch (e) { restartId = ''; }
        var w = new GlideRecord(U.TABLES.event);
        w.addQuery('u_job', job.getUniqueValue());
        w.addEncodedQuery('u_phase=firstboot^ORu_dataLIKE"redirected":true' + (/^[A-Za-z0-9_-]{1,60}$/.test(restartId) ? '^ORu_step=' + restartId : ''));
        w.setLimit(1);
        w.query();
        var inWindows = w.next();
        if (step === 'windows-start') out.hint = 'Windows started its setup but never finished it (probably "Windows installation cannot proceed"): boot it once from the Nimbus USB and it images itself again.';
        else if (inWindows) out.hint = 'Boot it once from the Nimbus USB: it sends Windows\' logs and restarts into Windows.';
        out.text = (out.said ? ' Its last word: "' + out.said + '".' : '') + (out.hint ? ' ' + out.hint : '');
        return out;
    },
    // (27b, 28a) The job ends Cancelled at the device, as the job page Cancel ends it: the serial assignment is released (so
    // the serial and the name are free for a new job), the time it ended is kept and the token ends at once (the boot path's
    // rule: the device has stopped and restarts into Nimbus). facts.cancelled says where, when and the device's own words, and
    // tells Insights and the job page to count no imaging time. Sets fields only; applyEvent updates the job.
    endAtDevice: function (job, message, phase) {
        var U = IntuneImagingUtil, a = new GlideRecord(U.TABLES.assignment);
        a.addQuery('u_job', job.getUniqueValue());
        a.addQuery('u_state', 'active');
        a.query();
        while (a.next()) { a.setValue('u_state', 'cancelled'); a.update(); }
        var now = new GlideDateTime(), facts = U.parseJson(job.getValue('u_facts'), {}) || {};
        facts.cancelled = { where: 'device', screen: phase === 'boot' ? 'start' : 'progress', at: U.iso(String(now.getValue())), message: String(message || '').slice(0, 500) };
        // (58h) The B key on the device before s2 (Wrong name or sequence?): a change of choice, not a failure.
        if (U.isObject(this.eventRaw) && this.eventRaw.cancelledAt === 'device-before-wipe') facts.cancelled.kind = 'before-wipe';
        job.setValue('u_facts', JSON.stringify(facts));
        job.setValue('u_finished', now.getValue());
        job.setValue('u_control', 'none');
        job.setValue('u_token_hash', '');
    },
    // Timeline rows written by ServiceNow itself (phase server, no seq). Never a token or secret value.
    serverEvent: function (job, message, data) {
        var ev = new GlideRecord(IntuneImagingUtil.TABLES.event);
        ev.initialize();
        ev.setValue('u_job', job.getUniqueValue());
        ev.setValue('u_phase', 'server');
        ev.setValue('u_status', 'info');
        ev.setValue('u_message', String(message).slice(0, 2000));
        if (data) ev.setValue('u_data', JSON.stringify(data));
        ev.insert();
    },
    // Proof of a release for the timeline: the row it came from (name and sys_id) and a fingerprint of the value. The device gets
    // the same fingerprint and posts its own of the value it actually used, so the two are compared (checkFingerprint).
    releaseProof: function (job, name, tag, row, value) {
        var named = { localadmin: 'Local administrator password', 'bios-lenovo': 'Lenovo BIOS password', 'bios-dell': 'Dell BIOS password', 'bios-dell-old': 'Previous Dell BIOS password', 'provisioning-package': 'Provisioning package', 'usmt-key': 'User files key', 'bitlocker-recovery': 'BitLocker recovery key (from Entra, through IntuneSync)' }[name];
        var fp = this.fingerprint(job, value), testRow = !!row && /^(1|true)$/.test(String(row.getValue('u_test_value')));
        var from = row ? 'from the ' + name + (testRow ? ' TEST' : '') + ' row' : name === 'usmt-key' ? 'made for this job' : 'from Entra';
        return { text: (named || 'Secret ' + name) + ' sent to the device (' + from + ', fingerprint ' + fp + ')',
            data: { release: tag, row: row ? name : '', rowId: row ? row.getUniqueValue() : '', testRow: testRow, fingerprint: fp } };
    },
    // The first 12 hex characters of SHA-256 of "<job number>:<value>" (UTF-8). Shown and compared; never the value itself.
    fingerprint: function (job, value) {
        return IntuneImagingUtil.sha256(String(job.getValue('u_number') || '') + ':' + String(value)).slice(0, 12);
    },
    // A step result carrying the fingerprint of the secret the device actually used (the local admin step), or saying Intune
    // LAPS changed that password since: compared with the fingerprint recorded when ServiceNow sent it, written on the timeline.
    // Never fails the event.
    checkFingerprint: function (job, step, d) {
        try {
            var s = (this.planner.snapshotOf(job).steps || []).filter(function (x) { return x && x.id === step; })[0];
            if (!s) return;
            var names = Object.keys(IntuneImagingPlan.secretNames([s], IntuneImagingPlan.vendorOf(job.getValue('u_manufacturer'))));
            var what = s.type === 'local-admin' ? 'local administrator password' : 'secret ' + (names.join(', ') || 'of step ' + step);
            if (d.lapsRotated === true) this.serverEvent(job, 'The device says Intune LAPS has changed the ' + what + ' since imaging set it. Read the current one in Intune.');
            if (d.fingerprint === undefined || d.fingerprint === null) return;
            var got = String(d.fingerprint).toLowerCase();
            if (!/^[0-9a-f]{12}$/.test(got)) { this.serverEvent(job, 'Warning: the device sent an unreadable fingerprint for the ' + what + ', so it was not compared.'); return; }
            var sent = this.sentProof(job, names, step);
            if (!sent) this.serverEvent(job, 'The device sent fingerprint ' + got + ' for the ' + what + ', but ServiceNow has no record of what it sent to compare with.');
            else if (sent.fingerprint === got) this.serverEvent(job, 'Checked the ' + what + ' on the device: it matches what ServiceNow sent (' + (sent.row ? 'the ' + sent.row + (sent.testRow ? ' TEST' : '') + ' row, ' : '') + 'fingerprint ' + got + ').');
            else this.serverEvent(job, 'Warning: the ' + what + ' on the device does not match what ServiceNow sent. The device reported fingerprint ' + got + ', ServiceNow sent ' + sent.fingerprint + (sent.row ? ' from the ' + sent.row + (sent.testRow ? ' TEST' : '') + ' row' : '') + '. The device did not set the password it was sent.');
        } catch (e) {
            gs.warn('Nimbus fingerprint check failed for ' + job.getValue('u_number') + ': ' + e);
        }
    },
    // The newest release proof this job's timeline holds for one of these secret names (for this step when released per step).
    sentProof: function (job, names, step) {
        var U = IntuneImagingUtil, ev = new GlideRecord(U.TABLES.event);
        ev.addQuery('u_job', job.getUniqueValue());
        ev.addQuery('u_phase', 'server');
        ev.addQuery('u_data', 'CONTAINS', 'fingerprint');
        ev.orderByDesc('sys_created_on');
        ev.query();
        while (ev.next()) {
            var x = U.parseJson(ev.getValue('u_data'), {}) || {}, tag = String(x.release || '').split('@');
            if (names.indexOf(tag[0]) >= 0 && (tag.length === 1 || tag[1] === step) && /^[0-9a-f]{12}$/.test(String(x.fingerprint))) return x;
        }
        return null;
    },
    cancelJob: function (jobId, why) {
        var job = new GlideRecord(IntuneImagingUtil.TABLES.job);
        if (!jobId || !job.get(jobId) || job.getValue('u_state') !== 'scheduled') return;
        job.setValue('u_state', 'cancelled');
        job.setValue('u_token_hash', '');
        job.update();
        this.serverEvent(job, 'Cancelled: ' + why);
    },
    newJob: function (o) {
        var U = IntuneImagingUtil;
        var job = new GlideRecord(U.TABLES.job);
        job.initialize();
        job.setValue('u_serial', o.serial);
        job.setValue('u_state', 'scheduled');
        job.setValue('u_source', o.source);
        job.setValue('u_sequence', o.sequence.getUniqueValue());
        job.setValue('u_sequence_version', o.version.getUniqueValue());
        job.setValue('u_finish', o.sequence.getValue('u_finish') || 'entra');
        job.setValue('u_variables', JSON.stringify(o.variables || {}));
        job.setValue('u_site_code', o.site);
        if (o.owner) job.setValue('u_owner', o.owner);
        job.setValue('u_requested_by', o.requestedBy !== undefined ? o.requestedBy : gs.getUserID());
        job.setValue('u_ticket', o.ticket || '');
        job.setValue('u_countdown_seconds', o.countdown);
        // (42) A repair from the boot menu is its own kind (kept out of imaging figures, which count jobs with no kind) and never
        // renames: the job carries the name the device already has (IntuneSync's record, else Nimbus's last job), when one is known.
        var repairJob = IntuneImagingPlan.isRepair(o.version);
        if (repairJob) {
            job.setValue('u_job_kind', 'repair');
            var known = IntuneImagingNaming.lastKnownName(o.serial);
            if (known && known.name) o.deviceName = known.name;
            o.software = null;
        }
        job.setValue('u_device_name', o.deviceName || '');
        job.setValue('u_lab', o.lab ? true : false);
        job.setValue('u_control', 'none');
        job.setValue('u_percent', 0);
        job.setValue('u_plan_snapshot', JSON.stringify(this.planner.snapshot(o.version)));
        if (o.claim) job.setValue('u_claim', o.claim);
        // Bulk Imaging: the batch and the device's place in it (device N of M).
        if (o.batch) { job.setValue('u_batch', o.batch.id); job.setValue('u_batch_index', o.batch.index); }
        // How a device-menu job was opened (draft 6): personal, vendor, userpin, five_minute, global, office or lab, the code row
        // used and, for a vendor, their name, company and the admin who issued the code, as they were at Start.
        if (o.startedWith) job.setValue('u_started_with', o.startedWith);
        if (o.techCode) job.setValue('u_tech_code', o.techCode);
        if (o.startedBy) job.setValue('u_started_by', JSON.stringify(o.startedBy));
        // The technician's software choice (IntuneImagingStart.softwareChoice), for IntuneSync to read from the job.
        if (o.software) job.setValue('u_facts', JSON.stringify({ software: o.software }));
        var id = job.insert();
        var out = new GlideRecord(U.TABLES.job);
        out.get(id);
        return out;
    },
    // A typed site Sites does not have yet (IntuneImagingNaming.typedSite): the job says so, and the admins hear once per code.
    newSiteEvent: function (job, code, by) {
        var told = IntuneImagingNaming.noteNewSite(code, job, by);
        this.serverEvent(job, 'Site ' + code + ' is not in Sites yet. ' + (told ? 'The admins were told to add it.' : 'The admins were already told to add it.'));
    },
    // Exact role check (never gs.hasRole, which always passes a ServiceNow admin).
    requireTech: function () {
        IntuneImagingUtil.requireRole('tech');
    },
    // Site scope (u_intune_img_access): when the tech's grants list sites, the job's site must be one.
    // userId: the technician whose PIN opened a device menu; empty means the signed-in user.
    checkSiteAccess: function (code, userId) {
        if (code === 'LAB' || IntuneImagingUtil.isNimbusAdmin(userId)) return;
        var uid = userId || gs.getUserID(), groups = [];
        var gm = new GlideRecord('sys_user_grmember');
        gm.addQuery('user', uid);
        gm.query();
        while (gm.next()) groups.push(gm.getValue('group'));
        var acc = new GlideRecord(IntuneImagingUtil.TABLES.access);
        acc.addQuery('u_active', true);
        var q = acc.addQuery('u_user', uid);
        if (groups.length) q.addOrCondition('u_group', 'IN', groups.join(','));
        acc.query();
        var limited = false, allowed = {};
        while (acc.next()) {
            // Only access grants carry a technician's site scope. Tech PIN, personal code and vendor rows never widen or narrow it.
            if (String(acc.getValue('u_kind') || 'grant') !== 'grant') continue;
            var sites = String(acc.getValue('u_sites') || '');
            if (!sites) return;
            limited = true;
            var s = new GlideRecord(IntuneImagingUtil.TABLES.site);
            s.addQuery('sys_id', 'IN', sites);
            s.query();
            while (s.next()) allowed[String(s.getValue('u_code')).toUpperCase()] = true;
        }
        if (limited && !allowed[code]) IntuneImagingUtil.fail(403, 'forbidden', 'Your Nimbus access does not include site ' + code);
    },
    findSequence: function (ref) {
        var r = this.str(ref, 100, 'sequence');
        if (!r) IntuneImagingUtil.fail(400, 'bad_request', 'sequence is required');
        var s = new GlideRecord(IntuneImagingUtil.TABLES.sequence);
        if (IntuneImagingUtil.isSysId(r) && s.get(r)) return s;
        s = new GlideRecord(IntuneImagingUtil.TABLES.sequence);
        s.addQuery('u_name', r);
        s.setLimit(1);
        s.query();
        if (!s.next()) IntuneImagingUtil.fail(404, 'not_found', 'No such task sequence');
        return s;
    },
    findUser: function (ref) {
        var r = this.str(ref, 100, 'owner');
        if (!r) return null;
        var u = new GlideRecord('sys_user');
        if (IntuneImagingUtil.isSysId(r) && u.get(r)) return u.getUniqueValue();
        u = new GlideRecord('sys_user');
        u.addQuery('user_name', r);
        u.setLimit(1);
        u.query();
        if (!u.next()) IntuneImagingUtil.fail(400, 'bad_request', 'No such owner');
        return u.getUniqueValue();
    },
    findJob: function (ref) {
        var r = String(ref || '');
        var job = new GlideRecord(IntuneImagingUtil.TABLES.job);
        if (IntuneImagingUtil.isSysId(r) && job.get(r)) return job;
        job = new GlideRecord(IntuneImagingUtil.TABLES.job);
        job.addQuery('u_number', r.toUpperCase());
        job.setLimit(1);
        job.query();
        if (!job.next()) IntuneImagingUtil.fail(404, 'not_found', 'No such job');
        return job;
    },
    // Only the site part of a name ever changes; a full name is for lab serials only.
    labName: function (name, lab) {
        var n = this.str(name, 15, 'deviceName');
        if (!n) return '';
        if (!lab) IntuneImagingUtil.fail(400, 'bad_request', 'Only the site part of a name can change; deviceName is for lab serials only');
        if (!IntuneImagingNaming.isValidName(n)) IntuneImagingUtil.fail(400, 'bad_request', 'deviceName: up to 15 letters, digits and hyphens');
        return n.toUpperCase();
    },
    // A technician's choices (level three). Shown and logged, so never secrets.
    // A wipe erases the device for good: the technician types the serial's last four characters, and no files can be kept.
    // (42) A repair (IntuneImagingPlan.isRepair) installs nothing either: it returns true too, so no software choice rides along,
    // and it keeps everything, so there are no user files to keep apart. A repair needs no serial typed: nothing is erased.
    confirmWipe: function (version, serial, b) {
        var U = IntuneImagingUtil;
        if (IntuneImagingPlan.isRepair(version)) {
            if (b.keepUserData === true) U.fail(400, 'bad_request', 'A repair keeps everything on the device, so there are no files to keep apart');
            return true;
        }
        if (!IntuneImagingPlan.isWipe(U.parseJson(version.getValue('u_steps'), []) || [])) return false;
        if (b.keepUserData === true) U.fail(400, 'bad_request', 'A wipe cannot keep the user\'s files');
        var typed = String(b.confirmSerial || '').replace(/\s+/g, '').toUpperCase(), want = String(serial).replace(/\s+/g, '').slice(-4).toUpperCase();
        if (!typed || typed !== want) U.fail(409, 'confirm_serial', 'Type the last four characters of the serial number to confirm the wipe');
        return true;
    },
    // The Certificate of Sanitization: what the job's secure-erase step reported per drive (NIST SP 800-88 Rev. 1 fields),
    // null for a job without one, { pending: true } until the step has finished.
    sanitizationOf: function (job) {
        var U = IntuneImagingUtil, ids = [], steps = this.planner.snapshotOf(job).steps || [];
        for (var i = 0; i < steps.length; i++) if (steps[i] && steps[i].type === 'secure-erase' && steps[i].disabled !== true) ids.push(String(steps[i].id));
        if (!ids.length) return null;
        var ev = new GlideRecord(U.TABLES.event);
        ev.addQuery('u_job', job.getUniqueValue());
        ev.addQuery('u_step', 'IN', ids.join(','));
        ev.addQuery('u_status', 'IN', 'succeeded,failed');
        ev.orderByDesc('sys_created_on');
        ev.setLimit(1);
        ev.query();
        if (!ev.next()) return { pending: true };
        var d = U.parseJson(ev.getValue('u_data'), {}) || {};
        return { pending: false, status: String(ev.getValue('u_status')), at: U.iso(ev.getValue('sys_created_on')), message: String(ev.getValue('u_message') || ''),
            method: String(d.method || ''), disks: U.isArray(d.disks) ? d.disks : [] };
    },
    // Keep the user's files (KeepUserData): only when the device goes back to its last user, who is then the owner.
    keepUserData: function (b, serial, owner, variables) {
        var U = IntuneImagingUtil;
        if (b.keepUserData !== true) return owner;
        var last = IntuneImagingNaming.lastOwner(serial);
        if (!last) U.fail(409, 'no_user_files', 'No earlier user is known for this device, so there are no files to keep');
        if (owner && owner !== last.id) U.fail(409, 'owner_changed', 'Keeping the user\'s files only works when the device goes back to the same person');
        variables.KeepUserData = true;
        return last.id;
    },
    jobVariables: function (v) {
        var U = IntuneImagingUtil;
        if (v === null || v === undefined) return {};
        if (!U.isObject(v)) U.fail(400, 'bad_request', 'variables must be an object');
        var out = {}, n = 0;
        for (var k in v) {
            if (!v.hasOwnProperty(k)) continue;
            if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(k)) U.fail(400, 'bad_request', 'Bad variable name ' + k);
            var x = v[k], t = typeof x;
            if (!(t === 'string' || t === 'number' || t === 'boolean' || U.isArray(x))) U.fail(400, 'bad_request', 'Variable ' + k + ' must be text, a number, true or false, or a list');
            out[k] = x;
            if (++n > 100) U.fail(400, 'bad_request', 'Too many variables');
        }
        if (JSON.stringify(out).length > 8000) U.fail(400, 'bad_request', 'variables are too large');
        return out;
    },

    type: 'IntuneImagingProcessor'
};

// Ready devices Intune has not listed yet: facts.intune says missing and nothing cleared it, Ready in the last 7 days, newest
// first. Real devices only (state ready); lab ones too (closed) when lab is true. For the Overview count and the Status item.
IntuneImagingProcessor.intuneMissing = function (lab) {
    var U = IntuneImagingUtil, out = [], j = new GlideRecord(U.TABLES.job), since = new GlideDateTime();
    since.addSeconds(-7 * 86400);
    j.addQuery('u_state', 'IN', lab ? 'ready,closed' : 'ready');
    j.addQuery('u_finished', '>=', since);
    j.addQuery('u_facts', 'CONTAINS', '"checkIn":"missing"');
    j.orderByDesc('u_finished');
    j.setLimit(50);
    j.query();
    while (j.next()) {
        var it = (U.parseJson(j.getValue('u_facts'), {}) || {}).intune;
        if (!U.isObject(it) || it.checkIn !== 'missing' || it.resolvedAt) continue;
        out.push({ id: j.getUniqueValue(), number: String(j.getValue('u_number') || ''), name: String(j.getValue('u_device_name') || j.getValue('u_serial') || ''),
            minutes: typeof it.minutes === 'number' ? it.minutes : null, finished: U.iso(j.getValue('u_finished')) });
    }
    return out;
};

// A background app step's name as the thing installed, for "X installed 14 minutes after Ready": without a leading "Install" and
// a trailing note in brackets ("ConfigMgr client (until SCCM is retired)" is "ConfigMgr client"). The step name when nothing is left.
// (55b) The BIOS follow-up in a tech's words, or '' when there is nothing to say.
IntuneImagingProcessor.biosText = function (fb) {
    if (!fb) return '';
    var names = fb.refused || [];
    if (names.length) return 'BIOS: left as ' + (names.length === 1 ? 'it was' : 'they were') + ': ' + names.join(', ') + '. IT can set ' + (names.length === 1 ? 'it' : 'them') + ' in the BIOS.';
    if (fb.notApplied) return 'BIOS settings were not applied' + (fb.error ? ': ' + String(fb.error).replace(/[\s.]+$/, '') : '') + '. IT can set them in the BIOS.';
    return '';
};
IntuneImagingProcessor.appWords = function (name) {
    var s = String(name || '').replace(/^\s*install(s|ing)?\s+(the\s+)?/i, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/^\s+|\s+$/g, '');
    if (!s) s = String(name || 'The background app');
    return s.charAt(0).toUpperCase() + s.slice(1);
};

// (10) The Certificate of Sanitization, issued once. When a wipe job finishes (Ready, or Closed for a lab job) with its erase step
// succeeded, the job keeps u_certificate = { number, issued, hash, body }: body is the exact JSON text the SHA-256 hash covers, so
// any copy can be checked against it. A job that has one is never written again, so the certificate never changes once issued.
// number: SAN- and the job number's digits (one wipe per job); issued: when the job finished. mode 'finish': the job is finishing
// now (the caller sets the state and updates it); mode 'save': a job that finished before certificates existed gets its own now,
// written on a fresh record without business rules. san: sanitizationOf(job) when the caller has it. Returns it, or null.
IntuneImagingProcessor.certificate = function (job, san, mode) {
    var U = IntuneImagingUtil, have = U.parseJson(job.getValue('u_certificate'), null);
    if (have && have.number && have.hash && have.body) return have;
    var st = String(job.getValue('u_state') || '');
    if (mode !== 'finish' && st !== 'ready' && st !== 'closed') return null;
    if (!job.getValue('u_finished')) return null;
    if (san === undefined) san = new IntuneImagingProcessor({ params: {}, query: {} }).sanitizationOf(job);
    if (!san || san.pending || san.status !== 'succeeded') return null;
    var by = String(job.u_requested_by.getDisplayValue() || ''), sb = U.parseJson(job.getValue('u_started_by'), null);
    if (sb && sb.name) by = String(sb.name);
    var how = '';
    try { how = String(IntuneImagingMenu.startedByText(job) || ''); } catch (e) { how = ''; }
    var drives = [], keys = ['model', 'serial', 'bus', 'sizeGB', 'size', 'method', 'technique', 'tool', 'verified', 'samples', 'samplesChanged', 'result', 'note', 'ata', 'started', 'finished'];
    for (var i = 0; i < san.disks.length && i < 16; i++) {
        var x = san.disks[i] || {}, d = {};
        for (var k = 0; k < keys.length; k++) if (x[keys[k]] !== undefined && x[keys[k]] !== null && x[keys[k]] !== '') d[keys[k]] = x[keys[k]];
        if (!d.method && san.method) d.method = san.method;
        drives.push(d);
    }
    var num = String(job.getValue('u_number') || ''), body = { number: 'SAN-' + (num.replace(/\D/g, '') || job.getUniqueValue().slice(0, 8)),
        issued: U.iso(job.getValue('u_finished')), job: num, device: String(job.getValue('u_device_name') || ''), serial: String(job.getValue('u_serial') || ''),
        manufacturer: String(job.getValue('u_manufacturer') || ''), model: String(job.getValue('u_model') || ''),
        sequence: String(job.u_sequence.getDisplayValue() || ''), version: String(job.u_sequence_version.u_version || ''),
        startedBy: by, startedHow: how || String(job.u_source.getDisplayValue() || ''), started: U.iso(job.getValue('u_started')), completed: san.at,
        result: 'Completed', destination: 'Retired', standard: 'NIST SP 800-88 Rev. 1', message: san.message, drives: drives };
    var text = JSON.stringify(body), cert = { number: body.number, issued: body.issued, hash: U.sha256(text), body: text }, saved = JSON.stringify(cert);
    if (mode === 'save') {
        var w = new GlideRecord(U.TABLES.job);
        if (!w.get(job.getUniqueValue())) return null;
        var now = U.parseJson(w.getValue('u_certificate'), null);
        if (now && now.number && now.hash && now.body) return now;
        w.setValue('u_certificate', saved);
        w.setWorkflow(false);
        w.autoSysFields(false);
        w.update();
    }
    job.setValue('u_certificate', saved);
    return cert;
};
// (10) Imaging, Wipes: every wipe job (a sequence version with an enabled secure-erase step), newest first, with its erase
// results and certificate. A finished job that has no certificate yet gets it here (IntuneImagingProcessor.certificate 'save').
IntuneImagingProcessor.wipes = function (limit) {
    var U = IntuneImagingUtil, ids = [], out = [], p = new IntuneImagingProcessor({ params: {}, query: {} });
    var v = new GlideRecord(U.TABLES.version);
    v.addQuery('u_steps', 'CONTAINS', 'secure-erase');
    v.query();
    while (v.next()) if (IntuneImagingPlan.isWipe(U.parseJson(v.getValue('u_steps'), []) || [])) ids.push(v.getUniqueValue());
    if (!ids.length) return out;
    var j = new GlideRecord(U.TABLES.job);
    j.addQuery('u_sequence_version', 'IN', ids.join(','));
    j.orderByDesc('sys_created_on');
    j.setLimit(limit || 300);
    j.query();
    while (j.next()) {
        var san = null, cert = null, facts = U.parseJson(j.getValue('u_facts'), {}) || {};
        try { san = p.sanitizationOf(j); cert = IntuneImagingProcessor.certificate(j, san, 'save'); } catch (e) { san = san || null; }
        out.push({ id: j.getUniqueValue(), number: String(j.getValue('u_number') || ''), name: String(j.getValue('u_device_name') || ''), serial: String(j.getValue('u_serial') || ''),
            manufacturer: String(j.getValue('u_manufacturer') || ''), model: String(j.getValue('u_model') || ''), lab: String(j.getValue('u_lab')) === '1' || String(j.getValue('u_lab')) === 'true',
            state: String(j.getValue('u_state') || ''), stateLabel: String(j.u_state.getDisplayValue() || ''), created: U.iso(j.getValue('sys_created_on')),
            started: U.iso(j.getValue('u_started')), finished: U.iso(j.getValue('u_finished')), sequence: String(j.u_sequence.getDisplayValue() || ''),
            version: String(j.u_sequence_version.u_version || ''), by: String(j.u_requested_by.getDisplayValue() || ''), source: String(j.getValue('u_source') || ''),
            howText: (function () { try { return String(IntuneImagingMenu.startedByText(j) || ''); } catch (e) { return ''; } })(),
            message: String(j.getValue('u_last_message') || ''), san: san, cert: cert, asset: U.isObject(facts.asset) ? facts.asset : null });
    }
    return out;
};
