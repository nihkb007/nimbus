/**
 * Nimbus Insights (Imaging > Insights, intune_imaging_insights): everything the jobs and their step timeline say about imaging,
 * for one period. Speed (time to Ready, each step's time), devices (type, maker, model, hardware), places (country and site),
 * process (how jobs start, sequences, joins, Windows builds, engines, technicians), reliability (failed and self-healed steps)
 * and uptime (whether a device could image, from the 5-minute status check; IntuneImagingStatus keeps it).
 * Costs: an estimate of the month's Azure Storage bill, from what the Nimbus containers hold (listed, kept 6 hours in the state
 * value nimbus.state.azure_usage), what the last 30 days of jobs downloaded, and the prices in Settings, Azure Prices.
 * Nimbus Admin only. Reads only, apart from that state value. Source of truth: servicenow/script_includes/IntuneImagingInsights.js.
 */
var IntuneImagingInsights = Class.create();
IntuneImagingInsights.prototype = {
    initialize: function (ctx) {
        this.ctx = ctx || { params: {}, query: {} };
    },

    // GET /v1/insights?days=30&lab=0 (days 7, 30, 90 or 0 for all time; lab=1 includes lab jobs)
    // GET /v1/insights?part=costs&lab=0&measure=1: only the Azure storage cost; measure=1 lists the containers again.
    insightsGet: function () {
        var U = IntuneImagingUtil;
        U.requireRole('admin');
        var q = this.ctx.query || {}, days = parseInt(q.days, 10);
        if ([1, 7, 30, 90, 0].indexOf(days) < 0) days = 30;
        var lab = String(q.lab) === '1';
        if (String(q.part) === 'costs') return { status: 200, body: { costs: this.costs(lab, String(q.measure) === '1') } };
        return { status: 200, body: this.build(days, lab) };
    },

    // POST /v1/insights/azure-boot/retry { maker, model, lab }: test the model's Azure Boot again on its next device (Nimbus Admin).
    insightsAzureRetry: function () {
        var U = IntuneImagingUtil;
        U.requireRole('admin');
        var b = {};
        try { b = this.ctx.body ? JSON.parse(this.ctx.body) : {}; } catch (e) { U.fail(400, 'bad_request', 'The body is not JSON'); }
        var maker = String((b && b.maker) || '').slice(0, 100), model = String((b && b.model) || '').slice(0, 100);
        if (!maker || !model) U.fail(400, 'bad_request', 'maker and model are needed');
        var n = new IntuneImagingAzureTest().retry(maker, model, b.lab === true);
        return { status: 200, body: { ok: true, reset: n, message: 'The next ' + model + ' that is imaged tests Azure Boot again.' } };
    },

    build: function (days, lab) {
        var U = IntuneImagingUtil, T = U.TABLES, I = IntuneImagingInsights, now = U.nowMs();
        var since = days ? now - days * 86400000 : 0, prevSince = days ? since - days * 86400000 : 0;
        var jobs = [], prev = { jobs: 0, mins: [] }, allTime = 0;
        var sites = this.siteCountries();
        var j = new GlideRecord(T.job);
        j.addNotNullQuery('u_started');
        j.addNullQuery('u_job_kind');
        if (!lab) j.addQuery('u_lab', '!=', true);
        if (days) j.addQuery('u_started', '>=', this.glide(prevSince));
        j.orderByDesc('u_started');
        j.setLimit(4000);
        j.query();
        while (j.next()) {
            // Imaging time runs Start to imagedAt (any wait at the connect screen for the first VPN sign-in left out), else Start to Ready,
            // less the time stopped in Needs Attention waiting for IT (facts.imaging.itMinutes).
            // (27a) A job cancelled at or from the device (a wrong pick) is left out of every figure here.
            if (U.cancelledAtDevice(j)) continue;
            var st = U.msOf(j.getValue('u_started')), fin = U.imagedMs(j) || U.msOf(j.getValue('u_finished')), state = String(j.getValue('u_state') || '');
            // (26) Imaged and waiting for a person (the VPN sign-in, the dashboard setup): a finished image, Start to imaged.
            var pwait = U.personWaitOf(state, U.parseJson(j.getValue('u_facts'), {}) || {});
            var ready = state === 'ready' || state === 'closed' || !!pwait, min = ready && fin > st ? Math.max(0, (fin - st) / 60000 - U.itMinutes(j)) : null;
            if (days && st < since) { prev.jobs++; if (min !== null) prev.mins.push(min); continue; }
            var f = U.parseJson(j.getValue('u_facts'), {}) || {}, local = new GlideDateTime(j.getValue('u_started'));
            var disp = String(local.getDisplayValueInternal() || '');
            // (11) The user's wait at the VPN connect screen, listed apart from imaging time (Start to imaged).
            var uw = ready && f.imaging && f.imaging.waitKind !== 'dashboardSetup' && typeof f.imaging.waitedMinutes === 'number' && f.imaging.waitedMinutes >= 1 ? f.imaging.waitedMinutes : null;
            if (pwait) uw = pwait.kind === 'firstSignIn' && pwait.waitMinutes >= 1 ? pwait.waitMinutes : null;
            jobs.push({ id: j.getUniqueValue(), number: String(j.getValue('u_number') || ''), state: state, ready: ready, waiting: !!pwait, min: min, userWait: uw, started: st,
                day: disp.slice(0, 10), hour: parseInt(disp.slice(11, 13), 10) || 0, weekday: local.getDayOfWeekLocalTime(),
                site: String(j.getValue('u_site_code') || 'UNK').toUpperCase(), source: String(j.getValue('u_source') || ''),
                finish: String(j.getValue('u_finish') || ''), sequence: String(j.u_sequence.getDisplayValue() || ''),
                windows: String(j.u_windows_version.getDisplayValue() || ''), engine: String(j.getValue('u_engine_version') || ''),
                maker: I.maker(j.getValue('u_manufacturer') || f.manufacturer), model: I.modelName(String(j.getValue('u_model') || f.model || 'Unknown'), f.sku),
                mk: String(j.getValue('u_manufacturer') || ''), md: String(j.getValue('u_model') || ''), vm: IntuneImagingNaming.isVirtualMachine(f),
                serial: String(j.getValue('u_serial') || '').toUpperCase(), net: I.net24(f.network && f.network.ip), pub: String(j.getValue('u_source_ip') || ''),
                type: I.deviceType(f, j.getValue('u_manufacturer')), boot: String(f.bootImageVersion || ''), tech: String(j.u_requested_by.getDisplayValue() || ''),
                keep: String((U.parseJson(j.getValue('u_variables'), {}) || {}).KeepUserData) === 'true', lab: String(j.getValue('u_lab')) === '1',
                names: I.stepNames(j.getValue('u_plan_snapshot')) });
        }
        var all = new GlideAggregate(T.job);
        all.addNotNullQuery('u_started');
        all.addNullQuery('u_job_kind');
        if (!lab) all.addQuery('u_lab', '!=', true);
        all.addAggregate('COUNT');
        all.query();
        if (all.next()) allTime = parseInt(all.getAggregate('COUNT'), 10) || 0;
        var steps = this.stepTimes(jobs);
        jobs.forEach(function (x) { delete x.names; });
        var out = { days: days, lab: lab, generatedAt: U.iso(new GlideDateTime()), allTime: allTime };
        var finished = jobs.filter(function (x) { return x.ready || x.state === 'needs_attention' || x.state === 'cancelled'; });
        var firstTry = jobs.filter(function (x) { return x.ready && !steps.failedJobs[x.id]; }).length;
        var mins = jobs.filter(function (x) { return x.min !== null; }).map(function (x) { return x.min; });
        out.totals = { jobs: jobs.length, ready: jobs.filter(function (x) { return x.ready; }).length, attention: jobs.filter(function (x) { return x.state === 'needs_attention'; }).length,
            cancelled: jobs.filter(function (x) { return x.state === 'cancelled'; }).length, running: jobs.filter(function (x) { return !x.ready && ['starting', 'imaging', 'first_boot'].indexOf(x.state) >= 0; }).length,
            waitingOnPerson: jobs.filter(function (x) { return x.waiting; }).length,
            medianMin: I.median(mins), p90Min: I.pct(mins, 0.9), fastestMin: I.median(mins.filter(function (x) { return x >= 3; }).sort(function (a, b) { return a - b; }).slice(0, 1)),
            // firstTry and readyAfterIt (Insights redesign): the counts behind the tiles; with attention they add up to the finished jobs.
            firstTry: firstTry, readyAfterIt: jobs.filter(function (x) { return x.ready && steps.failedJobs[x.id]; }).length,
            firstTryPct: finished.length ? Math.round(100 * firstTry / finished.length) : null, healed: steps.healed, keptFiles: jobs.filter(function (x) { return x.keep; }).length,
            wipes: jobs.filter(function (x) { return /wipe|retire/i.test(x.sequence); }).length };
        var waits = jobs.filter(function (x) { return x.userWait !== null; }).map(function (x) { return x.userWait; });
        out.totals.userWaitJobs = waits.length;
        out.totals.userWaitMin = I.median(waits);
        out.previous = days ? { jobs: prev.jobs, medianMin: I.median(prev.mins) } : null;
        out.perDay = this.perDay(jobs, days, steps.failedJobs);
        out.perHour = I.counts(jobs, function (x) { return x.hour; }, 24);
        out.perWeekday = I.counts(jobs, function (x) { return x.weekday - 1; }, 7);
        out.byType = I.groupBy(jobs, function (x) { return x.type; });
        out.byMaker = I.groupBy(jobs, function (x) { return x.maker; });
        out.byModel = I.groupBy(jobs, function (x) { return x.maker + '|' + x.model; }).map(function (g) {
            var parts = g.key.split('|');
            g.maker = parts[0]; g.model = parts[1];
            var dm = [];
            g.ids.forEach(function (id) {
                var jd = steps.jobDur[id], tot = 0, any = false;
                if (!jd) return;
                for (var nm in jd) if (jd.hasOwnProperty(nm) && /driver/i.test(nm)) { tot += jd[nm]; any = true; }
                if (any) dm.push(tot / 60);
            });
            g.driversMin = I.median(dm);
            return g;
        }).slice(0, 25);
        out.bySite = I.groupBy(jobs, function (x) { return x.site; }).map(function (g) { g.country = sites[g.key] || ''; return g; });
        // Country from the site whose subnets the device was on (its own address, not the site picked for the name); on no site's
        // network it is Remote. Networks: every device network jobs came from, so a new office network can be added to Sites.
        var netSite = {}, siteOf = function (n) {
            if (!netSite.hasOwnProperty(n)) { var s = n ? IntuneImagingNaming.siteForIp(n.replace(/x$/, '1')) : null; netSite[n] = s ? s.code : ''; }
            return netSite[n];
        };
        out.byCountry = I.groupBy(jobs, function (x) { if (x.lab) return 'Lab'; var s = siteOf(x.net); return !s ? 'Remote' : (sites[s] || s + ' (no location set)'); });
        var nets = {}, netList = [];
        jobs.forEach(function (x) {
            if (!x.net || x.lab) return;
            var n = nets[x.net];
            if (!n) { n = nets[x.net] = { net: x.net, pubs: [], jobs: 0, last: '', site: siteOf(x.net) }; netList.push(n); }
            n.jobs++;
            if (x.pub && n.pubs.indexOf(x.pub) < 0 && n.pubs.length < 3) n.pubs.push(x.pub);
            if (x.day > n.last) n.last = x.day;
        });
        out.networks = netList.sort(function (a, b) { return b.jobs - a.jobs; }).slice(0, 30);
        out.bySource = I.groupBy(jobs, function (x) { return ({ menu: 'Device menu', claim: 'Claim code', assignment: 'Assigned ahead', remote: 'Remote reimage', code: 'Tech code' })[x.source] || x.source || 'Other'; });
        out.bySequence = I.groupBy(jobs, function (x) { return x.sequence || 'Unknown'; });
        out.byFinish = I.groupBy(jobs, function (x) { return /wipe|retire/i.test(x.sequence) ? 'Wiped and retired' : x.finish === 'hybrid' ? 'Hybrid (domain)' : 'Entra and Intune'; });
        out.byWindows = I.groupBy(jobs, function (x) { return x.windows || 'Unknown'; });
        out.byEngine = I.groupBy(jobs, function (x) { return x.engine || 'Unknown'; });
        out.byBoot = I.groupBy(jobs, function (x) { return x.boot || 'Unknown'; });
        out.byTech = I.groupBy(jobs, function (x) { return x.tech || 'Unknown'; }).slice(0, 12);
        out.hardware = steps.hardware;
        // The admin's own cost figures (Settings, Advanced, Cost Comparison); the page works out the savings from them.
        var S = U.loadSettings(), num = function (n) { var v = parseFloat(U.get(S, n)); return isNaN(v) ? null : v; };
        out.savings = { toolCost: num('nimbus.savings.tool_cost'), techRate: num('nimbus.savings.tech_rate'), oldMinutes: num('nimbus.savings.old_minutes'), nimbusMinutes: num('nimbus.savings.nimbus_minutes') };
        // (29b) Azure Boot by Model: proven, failed (with the stage), testing, and models imaged here but never tested.
        try { out.azureBoot = new IntuneImagingAzureTest().byModel(lab, jobs.filter(function (x) { return x.started >= since; })); } catch (ae) { out.azureBoot = { error: String(ae && ae.message ? ae.message : ae), models: [] }; }
        out.steps = steps.list;
        out.failures = steps.messages;
        try { out.uptime = new IntuneImagingStatus().uptimeReport(days); } catch (ue) { out.uptime = { tracking: false, error: String(ue && ue.message ? ue.message : ue) }; }
        // From the last measurement only, so Insights opens fast; the page asks for a new one when it is older than 6 hours.
        try { out.costs = this.costs(lab, false); } catch (ce) { out.costs = { error: String(ce && ce.message ? ce.message : ce) }; }
        var busiest = out.perDay.slice().sort(function (a, b) { return (b.ready + b.it) - (a.ready + a.it); })[0];
        var fast = jobs.filter(function (x) { return x.min !== null && x.min >= 3; }).sort(function (a, b) { return a.min - b.min; })[0];
        var slowStep = steps.list.slice().sort(function (a, b) { return (b.medianSec || 0) - (a.medianSec || 0); })[0];
        out.facts = { fastest: fast ? { number: fast.number, min: fast.min, model: fast.model, site: fast.site } : null,
            busiestDay: busiest && (busiest.ready + busiest.it) ? busiest : null, topModel: out.byModel[0] || null, slowestStep: slowStep || null,
            peakHour: out.perHour.indexOf(Math.max.apply(null, out.perHour.concat([0]))) };
        // Each group's median time to Ready and first-try rate.
        var byId = {};
        jobs.forEach(function (x) { byId[x.id] = x; });
        ['byType', 'byMaker', 'byModel', 'bySite', 'byCountry', 'bySource', 'bySequence', 'byFinish', 'byWindows', 'byTech'].forEach(function (k) {
            out[k].forEach(function (g) {
                var m = [], ok = 0, done = 0;
                g.ids.forEach(function (id) { var x = byId[id]; if (x.min !== null) m.push(x.min); if (x.ready || x.state === 'needs_attention' || x.state === 'cancelled') { done++; if (x.ready && !steps.failedJobs[id]) ok++; } });
                g.medianMin = I.median(m);
                g.firstTryPct = done ? Math.round(100 * ok / done) : null;
                g.it = g.ids.filter(function (id) { return steps.failedJobs[id] || byId[id].state === 'needs_attention'; }).length;
                delete g.ids;
            });
        });
        return out;
    },

    // ================= Errors (the Errors tab) =================
    // One row per problem: failed step events grouped by the step's name, the task sequence, the device model and the reason with
    // what varies from job to job taken out (IntuneImagingInsights.cleanReason). Each row carries its jobs in the window, how
    // those jobs ended, its first and last time, and its notes and fix from u_intune_img_error_note (kept forever, never deleted).

    // GET /v1/admin/errors?days=7&lab=0 (days 1, 7, 30, 90 or 0 for all time; lab=1 keeps lab runs). Nimbus Technician reads;
    // the Insights page itself is Nimbus Admin.
    insightsErrors: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        var q = this.ctx.query || {}, days = parseInt(q.days, 10);
        if ([1, 7, 30, 90, 0].indexOf(days) < 0) days = 7;
        return { status: 200, body: this.errors(days, String(q.lab) === '1') };
    },

    // POST /v1/admin/errors/{key}/notes { text, fixed, error: { title, step, sequence, model, reason, jobs, devices } }: a What We
    // Did note, or with fixed true what fixed it (the error moves to Fixed until it happens again). Nimbus Admin. The error's
    // words are kept with the note, so the Fixed list still names it when its jobs are long past. Notes are never changed.
    insightsErrorNote: function () {
        var U = IntuneImagingUtil, b = {};
        U.requireRole('admin');
        var key = String((this.ctx.params || {}).key || '').toLowerCase();
        if (!/^[0-9a-f]{64}$/.test(key)) U.fail(400, 'bad_request', 'That is not an error from the Errors list.');
        try { b = this.ctx.body ? JSON.parse(this.ctx.body) : {}; } catch (e) { U.fail(400, 'bad_request', 'The body is not JSON'); }
        b = U.isObject(b) ? b : {};
        var fixed = b.fixed === true, text = String(b.text || '').replace(/^\s+|\s+$/g, ''), e = U.isObject(b.error) ? b.error : {};
        if (!text) U.fail(400, 'bad_request', fixed ? 'Say what fixed it before you mark it fixed.' : 'Write the note first.');
        if (text.length > 2000) U.fail(400, 'bad_request', 'The note is too long. Keep it under 2,000 characters.');
        var str = function (v, n) { return String(v === null || v === undefined ? '' : v).slice(0, n); };
        var gr = new GlideRecord(U.TABLES.errorNote);
        gr.initialize();
        gr.setValue('u_key', key);
        gr.setValue('u_kind', fixed ? 'fixed' : 'note');
        gr.setValue('u_text', text);
        gr.setValue('u_by', gs.getUserID());
        gr.setValue('u_title', str(e.title, 400));
        gr.setValue('u_step', str(e.step, 100));
        gr.setValue('u_sequence', str(e.sequence, 160));
        gr.setValue('u_model', str(e.model, 160));
        gr.setValue('u_reason', str(e.reason, 1000));
        gr.setValue('u_jobs', parseInt(e.jobs, 10) || 0);
        gr.setValue('u_devices', parseInt(e.devices, 10) || 0);
        if (!gr.insert()) U.fail(500, 'not_saved', 'The note was not saved. Try again.');
        return { status: 200, body: { ok: true, note: { at: U.nowMs(), by: String(gs.getUserDisplayName() || ''), text: text, fixed: fixed },
            message: fixed ? 'Marked fixed. It moved to the Fixed list.' : 'Note added.' } };
    },

    // Every error group seen in the window, open and fixed, newest first. Failures from the 90 days before the window are read
    // too (or every failure, newest 5,000, for all time), so an error seen before the window says so and keeps its first date.
    errors: function (days, lab) {
        var U = IntuneImagingUtil, I = IntuneImagingInsights, now = U.nowMs(), since = days ? now - days * 86400000 : 0;
        var d = new IntuneImagingStatus().failedSteps(days ? this.glide(since - 90 * 86400000) : null, 5000);
        var groups = {}, list = [], pairs = {}, jobIds = [], stepIds = [], labOnly = {};
        for (var i = 0; i < d.fails.length; i++) {
            var f = d.fails[i], job = d.jobs[f.job];
            if (!job) continue;
            var step = job.names[f.step] || I.stepLabel(f.step), reason = I.cleanReason(f.message);
            var maker = I.maker(job.maker), model = job.model || 'Unknown model', pretty = I.modelName(job.model, job.sku), full = I.makerModel(maker, model);
            var key = U.sha256([step, job.sequence, full, reason].join('|').toLowerCase());
            // Lab runs hidden: their errors are left out, and so is a fix for one of them.
            if (job.lab && !lab) { if (!groups[key]) labOnly[key] = true; continue; }
            delete labOnly[key];
            var g = groups[key];
            if (!g) {
                g = groups[key] = { key: key, step: step, stepNo: job.order[f.step] || null, sequence: job.sequence, version: job.version, model: full,
                    modelName: pretty && pretty !== job.model ? pretty : '', reason: reason, title: I.errorTitle(step, maker, model, job.sequence, reason),
                    message: f.message, messageJob: job.number, jobs: {}, older: 0, first: f.at, firstJob: job.number, last: f.at, lastJob: job.number };
                list.push(g);
            }
            // Events come newest first: the first time a job shows up is its newest failure in this group.
            if (f.at < g.first) { g.first = f.at; g.firstJob = job.number; }
            if (since && f.at < since) { g.older = g.older && g.older < f.at ? g.older : f.at; continue; }
            if (!g.jobs[job.id]) g.jobs[job.id] = { id: job.id, number: job.number, device: job.device || job.serial, serial: job.serial, at: f.at, step: f.step, lab: job.lab };
            if (!pairs[job.id]) { pairs[job.id] = true; jobIds.push(job.id); }
            if (stepIds.indexOf(f.step) < 0) stepIds.push(f.step);
        }
        // How each job got past the failure: the step passed later (worked on a retry), IT skipped it, or it stopped the job.
        var after = {};
        for (var c = 0; c < jobIds.length; c += 150) {
            var ev = new GlideRecord(U.TABLES.event);
            ev.addQuery('u_job', 'IN', jobIds.slice(c, c + 150).join(','));
            ev.addQuery('u_status', 'IN', 'succeeded,skipped');
            ev.addQuery('u_step', 'IN', stepIds.join(','));
            ev.setLimit(20000);
            ev.query();
            while (ev.next()) {
                var ak = String(ev.getValue('u_job')) + ':' + String(ev.getValue('u_step')).toLowerCase();
                (after[ak] = after[ak] || []).push({ status: String(ev.getValue('u_status')), at: U.msOf(ev.getValue('sys_created_on')) });
            }
        }
        var notes = this.errorNotes(), out = [], proof = (new IntuneImagingStatus().getState(I.PROOF_STATE) || {}).waiting || {};
        for (var n = 0; n < list.length; n++) {
            var gr = list[n], rows = [], devices = {}, ends = { retry: 0, skipped: 0, stopped: 0 }, anyLab = false;
            for (var jid in gr.jobs) {
                if (!gr.jobs.hasOwnProperty(jid)) continue;
                var x = gr.jobs[jid], end = 'stopped', next = after[jid + ':' + x.step] || [], best = 0;
                for (var a = 0; a < next.length; a++) if (next[a].at >= x.at && (!best || next[a].at < best)) { best = next[a].at; end = next[a].status === 'skipped' ? 'skipped' : 'retry'; }
                ends[end]++;
                devices[x.serial || x.id] = true;
                if (x.lab) anyLab = true;
                rows.push({ id: x.id, number: x.number, device: x.device, at: x.at, end: end, lab: x.lab });
            }
            var fix = notes.fix[gr.key] || null, ndev = 0;
            for (var dv in devices) if (devices.hasOwnProperty(dv)) ndev++;
            if (!rows.length && !fix) continue;
            rows.sort(function (p, q2) { return q2.at - p.at; });
            var state = fix ? (gr.last > fix.at ? 'back' : 'fixed') : gr.older ? 'before' : 'new';
            if (state === 'fixed' && !rows.length && since && fix.at < since) continue;
            out.push({ key: gr.key, state: state, title: gr.title, step: gr.step, stepNo: gr.stepNo, sequence: gr.sequence, version: gr.version, model: gr.model,
                modelName: gr.modelName, reason: gr.reason, message: gr.message.slice(0, 2000), messageJob: gr.messageJob, jobs: rows.length, devices: ndev, ends: ends,
                first: gr.first, firstJob: gr.firstJob, last: gr.last, lastJob: gr.lastJob, older: gr.older || null, lab: anyLab, fix: fix,
                notes: notes.byKey[gr.key] || [], list: rows.slice(0, 50), proof: state === 'fixed' ? null : proof[gr.key] || { have: 0, need: I.AUTO_NEED, since: (I.engineFix(gr.step, gr.reason) || {}).version || '', jobs: [] } });
            notes.fix[gr.key] = null;
        }
        // Fixed errors with no failure read here (fixed long ago, or their jobs are past the 90 days): from the words kept with the fix.
        for (var fk in notes.fix) {
            if (!notes.fix.hasOwnProperty(fk) || !notes.fix[fk] || labOnly[fk]) continue;
            var fx = notes.fix[fk];
            if (since && fx.at < since) continue;
            out.push({ key: fk, state: 'fixed', title: fx.title, step: fx.step, stepNo: null, sequence: fx.sequence, version: null, model: fx.model, modelName: '',
                reason: fx.reason, message: '', messageJob: '', jobs: fx.jobs, devices: fx.devices, ends: { retry: 0, skipped: 0, stopped: 0 }, first: null, firstJob: '',
                last: null, lastJob: '', older: null, lab: false, fix: fx, notes: notes.byKey[fk] || [], list: [] });
        }
        // Came back first, then the newest, then the ones that hit the most jobs.
        out.sort(function (p, q2) {
            var pb = p.state === 'back' ? 1 : 0, qb = q2.state === 'back' ? 1 : 0;
            if (pb !== qb) return qb - pb;
            var pl = p.last || (p.fix && p.fix.at) || 0, ql = q2.last || (q2.fix && q2.fix.at) || 0;
            if (pl !== ql) return ql - pl;
            return q2.jobs - p.jobs;
        });
        return { days: days, lab: lab, since: since || null, generatedAt: U.iso(new GlideDateTime()), now: now, canWrite: U.isNimbusAdmin(), errors: out };
    },

    // ================= Automatic resolve (proof from real imaging, never time alone) =================
    // An open error group (no fix, or it came back after one) is resolved when later real jobs prove it fixed: AUTO_NEED real jobs
    // (not lab, not a VM serial) of the same model pass the same step after the error last happened. For a failure the engine
    // caused (ENGINE_FIXES), jobs on that engine version or later count for any model. A pass that carried on (BIOS since 0.14.22)
    // is a pass. The resolve is a new u_intune_img_error_note row of kind auto (never an edit and never a delete), so a manual
    // Mark Fixed note is never overwritten, and the group comes back by itself when the same failure happens after it.
    // Runs in the 5-minute status check and when a job reaches Ready (light: fewer rows read). Groups still waiting are kept in
    // nimbus.state.error_proof so the Errors tab can say how many proving jobs it has.
    autoResolve: function (light) {
        var U = IntuneImagingUtil, I = IntuneImagingInsights, S = new IntuneImagingStatus(), now = U.nowMs();
        var d = S.failedSteps(this.glide(now - 90 * 86400000), light ? 600 : 3000), groups = {}, open = [], oldest = 0;
        for (var i = 0; i < d.fails.length; i++) {
            var f = d.fails[i], job = d.jobs[f.job];
            if (!job || job.lab) continue;
            var step = job.names[f.step] || I.stepLabel(f.step), reason = I.cleanReason(f.message), maker = I.maker(job.maker);
            var full = I.makerModel(maker, job.model || 'Unknown model');
            var key = U.sha256([step, job.sequence, full, reason].join('|').toLowerCase());
            if (groups[key]) continue;
            // Fails come newest first, so the first one read is the group's last time.
            groups[key] = { key: key, stepId: f.step, step: step, sequence: job.sequence, model: full, reason: reason, last: f.at, lastJob: job.number,
                title: I.errorTitle(step, maker, job.model || 'Unknown model', job.sequence, reason), fix: I.engineFix(step, reason) };
        }
        var notes = this.errorNotes(), stepIds = [];
        for (var k in groups) {
            if (!groups.hasOwnProperty(k)) continue;
            var fx = notes.fix[k];
            if (fx && fx.at >= groups[k].last) continue;
            open.push(groups[k]);
            if (stepIds.indexOf(groups[k].stepId) < 0) stepIds.push(groups[k].stepId);
            if (!oldest || groups[k].last < oldest) oldest = groups[k].last;
        }
        var waiting = {}, done = [];
        if (open.length) {
            var p = S.failedSteps(this.glide(oldest), light ? 1500 : 5000, 'succeeded', stepIds);
            for (var o = 0; o < open.length; o++) {
                var g = open[o], seen = {}, proof = [], engines = [];
                // Passes come newest first; walk oldest first so the proof names the first jobs that proved it.
                for (var e = p.fails.length - 1; e >= 0 && proof.length < I.AUTO_NEED; e--) {
                    var ps = p.fails[e], pj = p.jobs[ps.job];
                    if (!pj || pj.lab || ps.at <= g.last || seen[pj.id] || IntuneImagingNaming.isVirtualMachine({ manufacturer: pj.maker, model: pj.model })) continue;
                    if ((pj.names[ps.step] || I.stepLabel(ps.step)) !== g.step) continue;
                    if (g.fix ? !I.versionAtLeast(pj.engine, g.fix.version) : I.makerModel(I.maker(pj.maker), pj.model || 'Unknown model') !== g.model) continue;
                    seen[pj.id] = true;
                    proof.push(pj.number);
                    if (pj.engine && engines.indexOf(pj.engine) < 0) engines.push(pj.engine);
                }
                if (proof.length >= I.AUTO_NEED) {
                    this.autoNote(g, proof, engines);
                    done.push({ key: g.key, jobs: proof });
                } else waiting[g.key] = { have: proof.length, need: I.AUTO_NEED, since: g.fix ? g.fix.version : '', jobs: proof };
            }
        }
        // Light runs (Ready) only add resolves; the 5-minute check rewrites the waiting list.
        if (!light) S.setState(I.PROOF_STATE, { at: now, waiting: waiting });
        return { open: open.length, resolved: done, waiting: waiting };
    },

    // The automatic resolve note: who resolved it, the proving jobs and the engine, with the error's words kept beside it.
    autoNote: function (g, proof, engines) {
        var U = IntuneImagingUtil, gr = new GlideRecord(U.TABLES.errorNote);
        gr.initialize();
        gr.setValue('u_key', g.key);
        gr.setValue('u_kind', 'auto');
        gr.setValue('u_text', 'Nimbus (proven by ' + proof.join(', ') + ')' + (engines.length ? ' on engine' + (engines.length > 1 ? 's ' : ' ') + engines.join(' and ') : '') + '.');
        gr.setValue('u_title', String(g.title || '').slice(0, 400));
        gr.setValue('u_step', String(g.step || '').slice(0, 100));
        gr.setValue('u_sequence', String(g.sequence || '').slice(0, 160));
        gr.setValue('u_model', String(g.model || '').slice(0, 160));
        gr.setValue('u_reason', String(g.reason || '').slice(0, 1000));
        gr.setWorkflow(false);
        return !!gr.insert();
    },

    // Every note and fix, oldest first per error: { byKey: { key: [note] }, fix: { key: the newest fix with the words kept with it } }.
    errorNotes: function () {
        var U = IntuneImagingUtil, byKey = {}, fix = {}, users = {};
        var gr = new GlideRecord(U.TABLES.errorNote);
        gr.orderBy('sys_created_on');
        gr.setLimit(5000);
        gr.query();
        while (gr.next()) {
            var key = String(gr.getValue('u_key') || ''), uid = String(gr.getValue('u_by') || '');
            if (uid && !users.hasOwnProperty(uid)) users[uid] = String(gr.u_by.getDisplayValue() || '');
            var kind = String(gr.getValue('u_kind') || ''), auto = kind === 'auto';
            var n = { at: U.msOf(gr.getValue('sys_created_on')), by: auto ? 'Nimbus' : users[uid] || '', text: String(gr.getValue('u_text') || ''), fixed: kind === 'fixed' || auto, auto: auto };
            // The automatic note reads Nimbus (proven by IMG1, IMG2) on engine 0.14.22. proof is the part the page shows: proven by IMG1 and IMG2 on engine 0.14.22.
            if (auto) n.proof = IntuneImagingInsights.proofWords(n.text);
            (byKey[key] = byKey[key] || []).push(n);
            if (n.fixed) fix[key] = { at: n.at, by: n.by, text: n.text, auto: auto, proof: n.proof || '', title: String(gr.getValue('u_title') || ''), step: String(gr.getValue('u_step') || ''),
                sequence: String(gr.getValue('u_sequence') || ''), model: String(gr.getValue('u_model') || ''), reason: String(gr.getValue('u_reason') || ''),
                jobs: parseInt(gr.getValue('u_jobs'), 10) || 0, devices: parseInt(gr.getValue('u_devices'), 10) || 0 };
        }
        return { byKey: byKey, fix: fix };
    },

    // Step times from the timeline: a step runs from its "started" event to its result (succeeded, failed or skipped). Named by the
    // started event's text, which is the step's name. Also: failures, healed retries, and hardware from the facts step.
    stepTimes: function (jobs) {
        var U = IntuneImagingUtil, I = IntuneImagingInsights, ids = jobs.map(function (x) { return x.id; }), named = {};
        jobs.forEach(function (x) { named[x.id] = x.names || {}; });
        // Hardware once per device: a job's facts step runs again on every retry, and a device can image more than once.
        var device = {}, hwDone = {};
        jobs.forEach(function (x) { device[x.id] = x.serial || x.id; });
        var per = {}, failedJobs = {}, healed = 0, messages = {}, hw = { tpm2: 0, secureBoot: 0, uefi: 0, nvme: 0, sata: 0, seen: 0, disks: 0, memory: [], bios: {} };
        var jobStep = {}, jobDur = {};
        for (var c = 0; c < ids.length; c += 150) {
            var e = new GlideRecord(U.TABLES.event);
            e.addQuery('u_job', 'IN', ids.slice(c, c + 150).join(','));
            e.addQuery('u_status', 'IN', 'started,succeeded,failed,skipped');
            e.addNotNullQuery('u_step');
            e.orderBy('sys_created_on');
            e.setLimit(60000);
            e.query();
            var open = {};
            while (e.next()) {
                var job = String(e.getValue('u_job')), step = String(e.getValue('u_step')), status = String(e.getValue('u_status')), at = U.msOf(e.getValue('sys_created_on'));
                if (!/^s[0-9a-z]+$/i.test(step)) continue;
                var key = job + ':' + step, msg = String(e.getValue('u_message') || '');
                var planned = (named[job] || {})[step];
                if (status === 'started') { open[key] = { at: at, name: (planned || msg).replace(/\s*\(try \d+\)\s*$/i, '').slice(0, 80) }; continue; }
                var o = open[key], name = o ? o.name : planned;
                if (!name) { delete open[key]; continue; }
                if (!per[name]) per[name] = { name: name, secs: [], runs: 0, failed: 0, skipped: 0, healed: 0 };
                var p = per[name];
                if (status === 'skipped') { p.skipped++; delete open[key]; continue; }
                p.runs++;
                if (o && at >= o.at) {
                    p.secs.push((at - o.at) / 1000);
                    jobDur[job] = jobDur[job] || {};
                    jobDur[job][name] = (jobDur[job][name] || 0) + (at - o.at) / 1000;
                }
                delete open[key];
                jobStep[key] = jobStep[key] || { failed: false };
                if (status === 'failed') {
                    p.failed++;
                    failedJobs[job] = true;
                    jobStep[key].failed = true;
                    var whole = name + ': ' + msg.replace(/\s+/g, ' ');
                    var why = whole.length > 140 ? whole.slice(0, 137).replace(/\s+\S*$/, '') + '...' : whole;
                    messages[why] = (messages[why] || 0) + 1;
                } else if (jobStep[key].failed) {
                    p.healed++;
                    healed++;
                    jobStep[key].failed = false;
                }
                if (status === 'succeeded' && /device facts/i.test(name) && !hwDone['f:' + device[job]]) { hwDone['f:' + device[job]] = true; I.hardware(hw, U.parseJson(e.getValue('u_data'), {}) || {}, msg); }
                if (status === 'succeeded' && /partition|erase/i.test(name) && !hwDone['d:' + device[job]]) { hwDone['d:' + device[job]] = true; I.disks(hw, U.parseJson(e.getValue('u_data'), {}) || {}); }
            }
        }
        // A job whose failed step later passed (healed or retried) still counts as needing a second try.
        var list = [];
        for (var n in per) {
            if (!per.hasOwnProperty(n)) continue;
            var s = per[n];
            list.push({ name: s.name, runs: s.runs, failed: s.failed, skipped: s.skipped, healed: s.healed, medianSec: I.median(s.secs), p90Sec: I.pct(s.secs, 0.9) });
        }
        var msgList = [];
        for (var m in messages) if (messages.hasOwnProperty(m)) msgList.push({ text: m, count: messages[m] });
        msgList.sort(function (a, b) { return b.count - a.count; });
        var memory = hw.memory;
        var bios = [];
        for (var b in hw.bios) if (hw.bios.hasOwnProperty(b)) bios.push({ key: b, count: hw.bios[b] });
        bios.sort(function (x, y) { return y.count - x.count; });
        return { list: list, failedJobs: failedJobs, healed: healed, messages: msgList.slice(0, 12), jobDur: jobDur,
            hardware: { seen: hw.seen, tpm2: hw.tpm2, secureBoot: hw.secureBoot, uefi: hw.uefi, nvme: hw.nvme, sata: hw.sata, disks: hw.disks,
                memoryMedianGB: I.median(memory), bios: bios.slice(0, 8) } };
    },

    // Site code to country, from each site's location.
    siteCountries: function () {
        var out = {}, s = new GlideRecord(IntuneImagingUtil.TABLES.site);
        s.query();
        while (s.next()) {
            var c = '';
            try { c = String(s.u_location.country.getDisplayValue() || s.u_location.getDisplayValue() || ''); } catch (e) { c = ''; }
            out[String(s.getValue('u_code') || '').toUpperCase()] = c;
        }
        out.LAB = 'Lab';
        return out;
    },
    perDay: function (jobs, days, failedJobs) {
        // The last 24 hours span two calendar days. Finished jobs only: cancelled jobs are left out of the chart.
        var n = days === 1 ? 2 : days || 30, map = {}, out = [];
        jobs.forEach(function (x) { if (!map[x.day]) map[x.day] = { ready: 0, it: 0 }; if (x.ready && !failedJobs[x.id]) map[x.day].ready++; else map[x.day].it += (x.ready || x.state === 'needs_attention') ? 1 : 0; });
        var g = new GlideDateTime();
        for (var i = n - 1; i >= 0; i--) {
            var d = new GlideDateTime(g);
            d.addDaysLocalTime(-i);
            var key = String(d.getLocalDate().getValue());
            out.push({ day: key, ready: map[key] ? map[key].ready : 0, it: map[key] ? map[key].it : 0 });
        }
        return out;
    },
    glide: function (ms) {
        var g = new GlideDateTime();
        g.setNumericValue(ms);
        return g.getValue();
    },

    // ================= Azure storage cost (the Costs tab) =================
    // A month of Azure Storage: what is stored (GB x price per GB-month), what devices download out of Azure (GB x price, after
    // the free allowance) and the operations (count / 10,000 x price). Windows and drivers come from Microsoft and the makers, so
    // they are not counted. An estimate with its formula on the page; the Azure invoice is the real figure. Names and sizes only,
    // never a link.
    COST_STATE: 'nimbus.state.azure_usage',
    COST_HOURS: 6,
    COST_CONTAINERS: [['media', 'Boot media and library files'], ['engine', 'Engine'], ['logs', 'Device logs'], ['requests', 'Nimbus Server requests'], ['userstate', 'User files']],
    PRICE_SETTINGS: { storage: 'nimbus.prices.storage_gb_month', egress: 'nimbus.prices.egress_gb', free: 'nimbus.prices.free_egress_gb',
        writes: 'nimbus.prices.write_10k', reads: 'nimbus.prices.read_10k' },

    // The estimate from the last measurement; measure lists every container first (and keeps it for the next 6 hours).
    costs: function (lab, measure) {
        var U = IntuneImagingUtil, S = U.loadSettings(), st = new IntuneImagingStatus();
        var out = { azure: !!U.azure(S), lab: lab, prices: this.prices(S), keepHours: this.COST_HOURS };
        var usage = st.getState(this.COST_STATE);
        if (measure && out.azure) usage = this.measureAzure(S, st);
        if (!usage || !usage.ms || !U.isArray(usage.c)) { out.stale = true; return out; }
        out.measured = U.iso(String(this.glide(usage.ms)));
        out.stale = U.nowMs() - usage.ms > this.COST_HOURS * 3600000;
        return this.estimate(out, usage, lab);
    },
    // Settings, Azure Prices; an empty or unreadable value uses the default (Azure Blob Hot LRS, a US region).
    prices: function (S) {
        var U = IntuneImagingUtil, P = this.PRICE_SETTINGS, out = { changed: [] };
        for (var k in P) {
            if (!P.hasOwnProperty(k)) continue;
            var dflt = parseFloat(U.DEFAULTS[P[k]]), raw = String(S[P[k]] === undefined || S[P[k]] === null ? '' : S[P[k]]).replace(/^\s*\$?\s*|\s+$/g, ''), v = parseFloat(raw);
            out[k] = raw !== '' && /^\d*\.?\d+$/.test(raw) && !isNaN(v) && v < 100000 ? v : dflt;
            if (out[k] !== dflt) out.changed.push(k);
        }
        return out;
    },

    // Every blob in every Nimbus container (pages of 5,000), summed: count and bytes per container, what was added in the last 30
    // days, the 5 largest, each engine version's size, log files per job and Nimbus Server requests. Folder entries of a Data Lake
    // account are not blobs and are skipped. Kept as a state value, so it must stay under 4,000 characters.
    measureAzure: function (S, st) {
        var U = IntuneImagingUtil, I = IntuneImagingInsights, srv = new IntuneImagingServer(S), now = U.nowMs(), month = now - 30 * 86400000;
        var res = { ms: now, c: [], top: [], eng: {}, cur: '', hns: false, logs: { jobs: 0, files: 0 }, req: { all: 0, month: 0, results: 0 } };
        var top = [], eng = {}, logJobs = {};
        this.COST_CONTAINERS.forEach(function (c) {
            var key = c[0], name = U.get(S, 'nimbus.azure.' + key + '_container'), row = { k: key, n: name, blobs: 0, bytes: 0, added: 0, addedBytes: 0 };
            res.c.push(row);
            if (!name) { row.none = 1; return; }
            var r = I.listAll(srv, name, function (x) {
                row.blobs++;
                row.bytes += x.size;
                if (x.created >= month) { row.added++; row.addedBytes += x.size; }
                I.keepTop(top, { c: key, n: x.name.length > 90 ? '...' + x.name.slice(-87) : x.name, s: x.size }, 5);
                var p = key === 'engine' ? /^engine\/(\d+\.\d+\.\d+)\/(.+)$/.exec(x.name) : null;
                if (p) {
                    var e = eng[p[1]] || (eng[p[1]] = [0, 0, 0, 0]);
                    e[0] += x.size;
                    e[1]++;
                    // What every device fetches at its start, before the job: the manifest, Bootstrap and Splash files.
                    if (/^(Bootstrap|Splash)\//i.test(p[2]) || p[2] === 'manifest.json') { e[2] += x.size; e[3]++; }
                }
                if (key === 'logs') { logJobs[x.name.split('/')[0]] = 1; res.logs.files++; }
                if (key === 'requests' && /^requests\//.test(x.name)) { res.req.all++; if (x.created >= month) res.req.month++; }
                if (key === 'requests' && /^results\//.test(x.name)) res.req.results++;
            });
            if (r.missing) row.missing = 1;
            if (r.error) row.error = r.error;
            if (r.partial) row.partial = 1;
            if (r.hns) res.hns = true;
        });
        for (var j in logJobs) if (logJobs.hasOwnProperty(j)) res.logs.jobs++;
        var versions = [];
        for (var v in eng) if (eng.hasOwnProperty(v)) versions.push(v);
        versions.sort(function (a, b) { return IntuneImagingPlan.compareBuilds(b, a); });
        var cm = new GlideRecord(U.TABLES.media);
        cm.addQuery('u_type', 'engine');
        cm.addQuery('u_state', 'current');
        cm.orderByDesc('sys_created_on');
        cm.setLimit(1);
        cm.query();
        res.cur = cm.next() ? String(cm.getValue('u_version') || '') : (versions[0] || '');
        var keep = versions.slice(0, 16);
        if (res.cur && eng[res.cur] && keep.indexOf(res.cur) < 0) keep.push(res.cur);
        keep.forEach(function (x) { res.eng[x] = eng[x]; });
        res.top = top;
        // Saved before the boot media count, which reads the system log and can be slow.
        I.saveUsage(st, this.COST_STATE, res);
        res.boot = this.bootDownloads(month);
        I.saveUsage(st, this.COST_STATE, res);
        return res;
    },
    // Boot media downloads: each "download link made" line in the system log (USB and Boot Media, Download) counted as one whole
    // ISO of that version and signing. The log keeps a few weeks, so this can only count less than really happened.
    bootDownloads: function (sinceMs) {
        var U = IntuneImagingUtil, out = { links: 0, bytes: 0, chunks: 0, known: true }, size = {}, typical = 0, newest = '';
        var m = new GlideRecord(U.TABLES.media);
        m.addQuery('u_type', 'boot_image');
        m.query();
        while (m.next()) {
            var det = U.parseJson(m.getValue('u_details'), null) || {}, list = U.isArray(det.media) ? det.media : [], ver = String(m.getValue('u_version') || '');
            for (var i = 0; i < list.length; i++) {
                var iso = list[i] && list[i].iso, n = iso ? parseInt(iso.size, 10) || 0 : 0;
                if (!n) continue;
                size[ver + '|' + String(list[i].bootSigning || '')] = n;
                if (!newest || IntuneImagingPlan.compareBuilds(ver, newest) > 0) { newest = ver; typical = n; }
            }
        }
        try {
            var g = new GlideRecord('syslog');
            g.addQuery('sys_created_on', '>=', this.glide(sinceMs));
            g.addQuery('source', '*** Script');
            g.addQuery('message', 'STARTSWITH', 'Nimbus boot image ');
            g.setLimit(2000);
            g.query();
            while (g.next()) {
                var x = /^Nimbus boot image (\S+) \(([^)]*)\) download link made/.exec(String(g.getValue('message') || ''));
                if (!x) continue;
                var b = size[x[1] + '|' + x[2]] || typical;
                out.links++;
                out.bytes += b;
                out.chunks += Math.max(1, Math.ceil(b / 4194304));
            }
        } catch (e) { out.known = false; }
        return out;
    },

    // The month from the measurement and the jobs of the last 30 days (whatever period the page shows).
    estimate: function (out, usage, lab) {
        var U = IntuneImagingUtil, T = U.TABLES, I = IntuneImagingInsights, P = out.prices, GB = 1073741824, since = U.nowMs() - 30 * 86400000;
        var eng = usage.eng || {}, cur = usage.cur && eng[usage.cur] ? eng[usage.cur] : null;
        var dl = { engine: 0, engineFiles: 0, library: 0, libraryFiles: 0, windows: 0, windowsJobs: 0, uploads: 0 }, jobs = 0, plans = {}, media = {}, wins = {};
        var j = new GlideRecord(T.job);
        j.addQuery('u_started', '>=', this.glide(since));
        j.addNullQuery('u_job_kind');
        if (!lab) j.addQuery('u_lab', '!=', true);
        j.setLimit(5000);
        j.query();
        while (j.next()) {
            jobs++;
            // At its start every device fetches the Current engine's manifest, Bootstrap and Splash files, then the job's whole engine.
            var e = eng[String(j.getValue('u_engine_version') || '')] || cur;
            if (e) { dl.engine += e[0] + (cur ? cur[2] : 0); dl.engineFiles += e[1] + (cur ? cur[3] : 0); }
            var snap = U.parseJson(j.getValue('u_plan_snapshot'), null), key = snap && snap.versionId ? String(snap.versionId) + ':' + String(snap.version || '') : '';
            var plan = key && plans[key] ? plans[key] : I.planFiles(snap, media);
            if (key) plans[key] = plan;
            dl.library += plan.bytes;
            dl.libraryFiles += plan.files;
            // The plan's log upload steps, and the start screens' own upload when WinPE ends.
            dl.uploads += plan.uploads + 1;
            // Windows comes from Microsoft, unless the job got a Nimbus image (monthly images, kept in the media container).
            var w = String(j.getValue('u_windows_version') || '');
            if (w && !wins.hasOwnProperty(w)) { var wr = new GlideRecord(T.windows); wins[w] = wr.get(w) && String(wr.getValue('u_source')) === 'nimbus' ? parseInt(wr.getValue('u_size'), 10) || 0 : 0; }
            if (w && wins[w]) { dl.windows += wins[w]; dl.windowsJobs++; }
        }
        // The enrollment package: once for each job it was released to (Join Entra), at the size of the newest package uploaded.
        var ppkg = { n: 0, size: 0 }, ra = new GlideAggregate(T.release);
        ra.addQuery('u_name', 'provisioning-package');
        ra.addQuery('sys_created_on', '>=', this.glide(since));
        if (!lab) ra.addQuery('u_job.u_lab', '!=', true);
        ra.addAggregate('COUNT');
        ra.query();
        if (ra.next()) ppkg.n = parseInt(ra.getAggregate('COUNT'), 10) || 0;
        var pm = new GlideRecord(T.media);
        pm.addQuery('u_type', 'ppkg');
        pm.addQuery('u_state', '!=', 'retired');
        pm.orderByDesc('sys_updated_on');
        pm.setLimit(1);
        pm.query();
        if (pm.next()) ppkg.size = parseInt(pm.getValue('u_size'), 10) || 0;
        var rows = [], stored = 0, growth = 0, userFiles = { bytes: 0, files: 0 };
        var labels = {};
        this.COST_CONTAINERS.forEach(function (c) { labels[c[0]] = c[1]; });
        usage.c.forEach(function (c) {
            rows.push({ key: c.k, label: labels[c.k] || c.k, name: c.n || '', blobs: c.blobs || 0, bytes: c.bytes || 0, added: c.added || 0, addedBytes: c.addedBytes || 0,
                cost: (c.bytes || 0) / GB * P.storage, missing: !!c.missing, error: c.error || '', partial: !!c.partial, none: !!c.none });
            stored += c.bytes || 0;
            growth += c.addedBytes || 0;
            // User files saved in the last 30 days are each read back once, after the wipe.
            if (c.k === 'userstate') { userFiles.bytes = c.addedBytes || 0; userFiles.files = c.added || 0; }
        });
        var boot = usage.boot || { links: 0, bytes: 0, chunks: 0, known: false };
        var hns = !!usage.hns, reads4 = function (files, bytes) { return hns ? Math.max(files, Math.ceil(bytes / 4194304)) : files; };
        var downloads = [
            { key: 'engine', count: jobs, files: dl.engineFiles, bytes: dl.engine },
            { key: 'library', count: jobs, files: dl.libraryFiles, bytes: dl.library },
            { key: 'ppkg', count: ppkg.n, files: ppkg.n, bytes: ppkg.n * ppkg.size, each: ppkg.size },
            { key: 'boot', count: boot.links, files: boot.links, bytes: boot.bytes, known: boot.known !== false },
            { key: 'userstate', count: userFiles.files, files: userFiles.files, bytes: userFiles.bytes }
        ];
        if (dl.windows) downloads.push({ key: 'windows', count: dl.windowsJobs, files: dl.windowsJobs, bytes: dl.windows });
        var dlBytes = 0;
        downloads.forEach(function (d) { dlBytes += d.bytes; });
        // Background traffic: Nimbus Server's turn every 60 seconds (its default) writes its status, lists requests and results
        // (a list is billed like a write on the Hot tier) and reads the boot image states; the 5-minute status check lists the
        // server folder and the engine container and reads each server's status.
        var servers = I.activeServers(), cycles = 30 * 86400 / 60, checks = 30 * 288, req = usage.req || { all: 0, month: 0, results: 0 };
        var lists = Math.max(1, Math.ceil((req.all || 0) / 5000)) + Math.max(1, Math.ceil((req.results || 0) / 5000));
        var logs = usage.logs || { jobs: 0, files: 0 }, perJob = logs.jobs ? logs.files / logs.jobs : 4;
        var writes = [
            { key: 'logs', count: Math.round(dl.uploads * perJob), uploads: dl.uploads, perJob: Math.round(perJob * 10) / 10 },
            { key: 'requests', count: (req.month || 0) * 2, requests: req.month || 0 },
            { key: 'server', count: servers * cycles * (1 + lists), servers: servers, lists: lists },
            { key: 'status', count: checks * 2 }
        ];
        var readsList = [
            { key: 'downloads', count: reads4(dl.engineFiles, dl.engine) + reads4(dl.libraryFiles, dl.library) + ppkg.n + boot.chunks + reads4(userFiles.files, userFiles.bytes) + reads4(dl.windowsJobs, dl.windows) },
            { key: 'requests', count: (req.month || 0) * 3, requests: req.month || 0 },
            { key: 'server', count: servers * cycles, servers: servers },
            { key: 'status', count: checks * servers, servers: servers }
        ];
        var wN = 0, rN = 0;
        writes.forEach(function (x) { wN += x.count; });
        readsList.forEach(function (x) { rN += x.count; });
        var r2 = function (n) { return Math.round(n * 10000) / 10000; };
        var dlGb = dlBytes / GB, charged = Math.max(0, dlGb - P.free), ops = wN / 10000 * P.writes + rN / 10000 * P.reads;
        out.jobs = jobs;
        out.hns = hns;
        out.containers = rows;
        out.top = (usage.top || []).map(function (t) { return { key: t.c, label: labels[t.c] || t.c, name: t.n, bytes: t.s }; });
        out.storage = { bytes: stored, growthBytes: growth, cost: r2(stored / GB * P.storage), mid: r2((stored + growth / 2) / GB * P.storage), high: r2((stored + growth) / GB * P.storage) };
        out.downloads = { items: downloads, bytes: dlBytes, chargedGb: r2(charged), cost: r2(charged * P.egress), costNoFree: r2(dlGb * P.egress), engineVersion: usage.cur || '' };
        out.writes = { items: writes, count: wN, cost: r2(wN / 10000 * P.writes) };
        out.reads = { items: readsList, count: rN, cost: r2(rN / 10000 * P.reads) };
        // Low: today's storage, the free allowance applies. About: storage halfway through another month like the last one.
        // High: a month's growth added, no free allowance (other services in the subscription may use it) and twice the operations.
        out.total = { low: r2(out.storage.cost + out.downloads.cost + ops), mid: r2(out.storage.mid + out.downloads.cost + ops), high: r2(out.storage.high + out.downloads.costNoFree + 2 * ops) };
        return out;
    },

    type: 'IntuneImagingInsights'
};

// ---------- Azure storage cost helpers ----------
// Lists a whole container through a 5-minute list link, page by page (NextMarker), calling each(blob) with { name, size, created }.
// Returns { missing, error, partial, hns }; the error is in plain words and never holds the link.
IntuneImagingInsights.listAll = function (srv, container, each) {
    var I = IntuneImagingInsights, marker = '', pages = 0, out = { hns: false };
    do {
        var r = srv.http('GET', srv.blobUrl(container, '', 'rl', 5, 'c').url + '&maxresults=5000' + (marker ? '&marker=' + encodeURIComponent(marker) : ''));
        if (r.status === 404) { out.missing = true; return out; }
        if (r.status !== 200) { out.error = r.status ? 'Azure answered HTTP ' + r.status : 'Azure did not answer'; return out; }
        var body = String(r.body || ''), re = /<Blob>([\s\S]*?)<\/Blob>/g, m;
        while ((m = re.exec(body)) !== null) {
            var b = m[1];
            if (b.indexOf('<ResourceType>') >= 0) out.hns = true;
            if (b.indexOf('<ResourceType>directory</ResourceType>') >= 0 || /hdi_isfolder/i.test(b)) continue;
            var nm = /<Name>([^<]*)<\/Name>/.exec(b), cl = /<Content-Length>(\d+)<\/Content-Length>/.exec(b), ct = /<Creation-Time>([^<]*)<\/Creation-Time>/.exec(b);
            each({ name: nm ? I.xmlText(nm[1]) : '', size: cl ? parseInt(cl[1], 10) || 0 : 0, created: ct ? I.httpMs(ct[1]) : 0 });
        }
        var nx = /<NextMarker>([^<]*)<\/NextMarker>/.exec(body);
        marker = nx ? I.xmlText(nx[1]) : '';
        pages++;
    } while (marker && pages < 60);
    out.partial = !!marker;
    return out;
};
// Keeps the n largest items (by s), largest first.
IntuneImagingInsights.keepTop = function (list, item, n) {
    if (list.length >= n && item.s <= list[list.length - 1].s) return;
    list.push(item);
    list.sort(function (a, b) { return b.s - a.s; });
    if (list.length > n) list.length = n;
};
IntuneImagingInsights.xmlText = function (s) {
    return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
};
// Azure's Creation-Time, like Mon, 19 Oct 2026 17:46:18 GMT, in ms.
IntuneImagingInsights.httpMs = function (s) {
    var m = /(\d{1,2}) ([A-Za-z]{3}) (\d{4}) (\d{2}):(\d{2}):(\d{2})/.exec(String(s)), mon = m ? 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[2]) / 3 : -1;
    if (!m || mon < 0 || mon % 1) { var t = Date.parse(String(s)); return isNaN(t) ? 0 : t; }
    return Date.UTC(parseInt(m[3], 10), mon, parseInt(m[1], 10), parseInt(m[4], 10), parseInt(m[5], 10), parseInt(m[6], 10));
};
// The state value must stay under 4,000 characters: fewer engine versions and shorter names when it would not.
IntuneImagingInsights.saveUsage = function (st, name, res) {
    var text = JSON.stringify(res);
    if (text.length > 3900) {
        var keys = [];
        for (var k in res.eng) if (res.eng.hasOwnProperty(k)) keys.push(k);
        keys.sort(function (a, b) { return IntuneImagingPlan.compareBuilds(b, a); });
        var small = {};
        keys.slice(0, 4).forEach(function (x) { small[x] = res.eng[x]; });
        if (res.cur && res.eng[res.cur]) small[res.cur] = res.eng[res.cur];
        res.eng = small;
        res.top.forEach(function (t) { if (t.n.length > 50) t.n = '...' + t.n.slice(-47); });
    }
    st.setState(name, res);
};
// Library files a job's plan downloads (content references, and a custom step's script and content fields), and how many log
// upload steps it has. media caches the rows by id.
IntuneImagingInsights.planFiles = function (snap, media) {
    var U = IntuneImagingUtil, out = { bytes: 0, files: 0, uploads: 0 }, seen = {};
    var row = function (id) {
        if (!U.isSysId(id)) return null;
        if (!media.hasOwnProperty(id)) {
            var r = new GlideRecord(U.TABLES.media);
            media[id] = r.get(id) ? { size: parseInt(r.getValue('u_size'), 10) || 0, type: String(r.getValue('u_type') || ''),
                def: String(r.getValue('u_type')) === 'step' ? U.parseJson(r.getValue('u_details'), null) : null } : null;
        }
        return media[id];
    };
    var add = function (id) {
        var m = row(id);
        if (!m || m.type === 'step' || seen[id]) return;
        seen[id] = true;
        out.bytes += m.size;
        out.files++;
    };
    var walk = function (v) {
        var i;
        if (U.isArray(v)) { for (i = 0; i < v.length; i++) walk(v[i]); return; }
        if (!U.isObject(v)) return;
        if (typeof v.content === 'string') add(v.content);
        for (var k in v) if (v.hasOwnProperty(k) && k !== 'content') walk(v[k]);
    };
    var steps = snap && U.isArray(snap.steps) ? snap.steps : [];
    for (var i = 0; i < steps.length; i++) {
        var s = steps[i];
        if (!s || s.disabled === true) continue;
        if (s.type === 'log-upload') out.uploads++;
        if (s.type !== 'custom') { walk(s.params || {}); continue; }
        var p = U.isObject(s.params) ? s.params : {}, d = row(p.definition), def = d && U.isObject(d.def) ? d.def : null;
        if (!def) continue;
        add(def.script);
        var vals = U.isObject(p.values) ? p.values : {}, fields = U.isArray(def.fields) ? def.fields : [];
        for (var f = 0; f < fields.length; f++) if (fields[f] && fields[f].type === 'content') add(vals[fields[f].key] !== undefined ? vals[fields[f].key] : fields[f]['default']);
    }
    return out;
};
// Nimbus Servers that checked in during the last 7 days (each one polls Azure all day).
IntuneImagingInsights.activeServers = function () {
    var n = 0, list = new IntuneImagingServer().servers(), weekAgo = IntuneImagingUtil.nowMs() - 7 * 86400000;
    for (var i = 0; i < list.length; i++) {
        var t = list[i] && list[i].lastSeen ? IntuneImagingInsights.isoMs(list[i].lastSeen) : 0;
        if (t >= weekAgo) n++;
    }
    return n;
};
// An ISO 8601 time (with or without fractions of a second) in ms, or 0.
IntuneImagingInsights.isoMs = function (s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(String(s || ''));
    return m ? Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), parseInt(m[4], 10), parseInt(m[5], 10), parseInt(m[6], 10)) : 0;
};

// Step id to name, from the job's plan snapshot (the names the technician sees).
IntuneImagingInsights.stepNames = function (snapText) {
    var snap = IntuneImagingUtil.parseJson(snapText, null), out = {};
    var list = snap && IntuneImagingUtil.isArray(snap.steps) ? snap.steps : [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id) out[String(list[i].id)] = String(list[i].name || list[i].type || list[i].id).slice(0, 80);
    return out;
};
// (Errors) The reason a step failed, with what changes from job to job taken out, so every job with the same problem lands on one
// row: the "Step s6 failed:" lead, try counts, dates and times, GUIDs, job numbers, links, file paths, long ids and hashes,
// long numbers, and the number in a duration or a size. What was taken out reads as "...". Exit codes and short numbers stay.
IntuneImagingInsights.cleanReason = function (msg) {
    var s = String(msg || '').replace(/\s+/g, ' ');
    s = s.replace(/^(Needs attention: )?Step \S+ failed: /i, '').replace(/\(try \d+\)/gi, '');
    s = s.replace(/\b\d{4}-\d{2}-\d{2}([T ]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?/g, '');
    s = s.replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, '').replace(/\b\d{1,2}:\d{2}(:\d{2})?( ?[AP]M)?\b/gi, '');
    s = s.replace(/\{?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}?/gi, '\u2026');
    s = s.replace(/\bIMG\d{4,}\b/g, '\u2026').replace(/https?:\/\/\S+/gi, '\u2026');
    s = s.replace(/(?:\b[A-Za-z]:\\|\\\\)[^\s'"(),;]*/g, '\u2026').replace(/(?:^|\s)\/(?:[\w.-]+\/)+[\w.-]*/g, ' \u2026');
    s = s.replace(/\b[0-9a-f]{16,}\b/gi, '\u2026').replace(/\b\d{5,}\b/g, '\u2026');
    s = s.replace(/\b\d+(\.\d+)? ?(ms|s|secs?|seconds?|mins?|minutes?|h|hours?|KB|MB|GB|bytes|%)(?![A-Za-z])/gi, '\u2026 $2');
    s = s.replace(/\u2026(\s*\u2026)+/g, '\u2026').replace(/\s+([:;,.)])/g, '$1').replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').replace(/^[\s:;,.-]+|[\s:;,-]+$/g, '');
    return (s || 'No reason was given').slice(0, 300);
};
// A step the job's plan does not name: the engine's own checks.
IntuneImagingInsights.stepLabel = function (id) {
    return ({ preflight: 'Checks before erasing', facts: 'Collect device facts', ready: 'Ready check' })[id] || 'Step ' + id;
};
// "Dell Latitude 5450", and "Dell Pro 14" (not "Dell Dell Pro 14") when the model already starts with the maker.
IntuneImagingInsights.makerModel = function (maker, model) {
    return String(model).toLowerCase().indexOf(String(maker).toLowerCase() + ' ') === 0 ? String(model) : maker + ' ' + model;
};
// "BIOS settings failed on a Lenovo 11U6S3AJ00, Windows 11 25H2 (Hybrid): the reason".
IntuneImagingInsights.errorTitle = function (step, maker, model, sequence, reason) {
    var dev = maker === 'Virtual machine' ? 'a virtual machine (' + model + ')' : maker === 'Unknown' ? 'an unknown model' :
        (/^[AEIOU]|^HP\b/i.test(maker) ? 'an ' : 'a ') + IntuneImagingInsights.makerModel(maker, model);
    var why = reason.length > 180 ? reason.slice(0, 177).replace(/\s+\S*$/, '') + '\u2026' : reason;
    return step + ' failed on ' + dev + (sequence ? ', ' + sequence : '') + ': ' + why;
};
IntuneImagingInsights.median = function (arr) {
    if (!arr || !arr.length) return null;
    var a = arr.slice().sort(function (x, y) { return x - y; }), m = Math.floor(a.length / 2);
    return Math.round(10 * (a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2)) / 10;
};
IntuneImagingInsights.pct = function (arr, p) {
    if (!arr || !arr.length) return null;
    var a = arr.slice().sort(function (x, y) { return x - y; });
    return Math.round(10 * a[Math.min(a.length - 1, Math.floor(p * a.length))]) / 10;
};
IntuneImagingInsights.counts = function (list, fn, size) {
    var out = [];
    for (var i = 0; i < size; i++) out.push(0);
    list.forEach(function (x) { var k = fn(x); if (k >= 0 && k < size) out[k]++; });
    return out;
};
// The model people know: Lenovo reports a type number (20L8S5C50P) as its model and the name in its SKU
// (LENOVO_MT_20L8_BU_Think_FM_ThinkPad T480s), so a Lenovo becomes "ThinkPad T480s (20L8)"; others keep their model.
IntuneImagingInsights.modelName = function (model, sku) {
    var m = /_FM_(.+)$/.exec(String(sku || '')), name = m ? m[1].replace(/^\s+|\s+$/g, '') : '';
    if (!name) return model;
    var type = /^[0-9A-Z]{4}/.test(model) ? model.slice(0, 4) : '';
    return name + (type ? ' (' + type + ')' : '');
};
IntuneImagingInsights.groupBy = function (list, fn) {
    var map = {}, out = [];
    list.forEach(function (x) { var k = String(fn(x)); if (!map[k]) { map[k] = { key: k, jobs: 0, ids: [] }; out.push(map[k]); } map[k].jobs++; map[k].ids.push(x.id); });
    out.sort(function (a, b) { return b.jobs - a.jobs; });
    return out;
};
IntuneImagingInsights.maker = function (m) {
    var s = String(m || '').toLowerCase();
    if (s.indexOf('lenovo') === 0) return 'Lenovo';
    if (s.indexOf('dell') === 0) return 'Dell';
    if (s.indexOf('hp') === 0 || s.indexOf('hewlett') === 0) return 'HP';
    if (s.indexOf('microsoft') === 0) return 'Microsoft';
    if (s.indexOf('nimbus') === 0 || s.indexOf('innotek') === 0 || s.indexOf('vmware') === 0 || s.indexOf('qemu') === 0) return 'Virtual machine';
    return m ? String(m) : 'Unknown';
};
// SMBIOS chassis types to the kinds of device people talk about.
IntuneImagingInsights.deviceType = function (facts, manufacturer) {
    if (IntuneImagingInsights.maker(manufacturer || facts.manufacturer) === 'Virtual machine') return 'Virtual machine';
    var t = IntuneImagingUtil.isArray(facts.chassisTypes) ? facts.chassisTypes : [], c = parseInt(t[0], 10);
    if ([8, 9, 10, 14].indexOf(c) >= 0) return 'Laptop';
    if ([31, 32].indexOf(c) >= 0) return '2-in-1';
    if (c === 30) return 'Tablet';
    if ([3, 4, 5, 6, 7, 15, 16].indexOf(c) >= 0) return 'Desktop';
    if ([35, 36].indexOf(c) >= 0) return 'Mini PC';
    if (c === 13) return 'All-in-one';
    if ([17, 23, 28].indexOf(c) >= 0) return 'Server';
    return 'Other';
};
IntuneImagingInsights.hardware = function (hw, d, msg) {
    hw.seen++;
    var text = (JSON.stringify(d) + ' ' + msg).toLowerCase();
    if (/tpm[^a-z0-9]{0,6}2\.0|"tpmversion":"2/.test(text)) hw.tpm2++;
    if (/secure ?boot[^a-z]{0,4}(true|on|enabled)|"secureboot":true/.test(text)) hw.secureBoot++;
    if (/uefi/.test(text)) hw.uefi++;
    var mem = d.memoryGB || d.ramGB || d.memoryGb;
    if (typeof mem === 'number') hw.memory.push(mem);
    if (d.biosVersion) { var k = String(d.biosVersion).slice(0, 40); hw.bios[k] = (hw.bios[k] || 0) + 1; }
};
IntuneImagingInsights.disks = function (hw, d) {
    var list = IntuneImagingUtil.isArray(d.disks) ? d.disks : [];
    list.forEach(function (x) { hw.disks++; var bus = String((x && x.bus) || '').toUpperCase(); if (bus === 'NVME') hw.nvme++; else if (bus === 'SATA') hw.sata++; });
};

// Automatic resolve (autoResolve): how many real jobs must pass the step after the error, and where the waiting groups are kept.
IntuneImagingInsights.AUTO_NEED = 2;
IntuneImagingInsights.PROOF_STATE = 'nimbus.state.error_proof';
// Failures the engine caused, with the engine version that fixed them: from that version on, a pass on any model proves it.
// BIOS settings refused by the firmware stop no job since 0.14.22 (the step carries on and the job page shows a follow-up).
IntuneImagingInsights.ENGINE_FIXES = [{ step: /^bios settings$/i, reason: /bios refused the change/i, version: '0.14.22' }];
IntuneImagingInsights.engineFix = function (step, reason) {
    var L = IntuneImagingInsights.ENGINE_FIXES;
    for (var i = 0; i < L.length; i++) if (L[i].step.test(String(step || '')) && L[i].reason.test(String(reason || ''))) return { version: L[i].version };
    return null;
};
// The automatic note's words for the page: Nimbus (proven by IMG1, IMG2) on engine 0.14.22. becomes proven by IMG1 and IMG2 on engine 0.14.22.
IntuneImagingInsights.proofWords = function (text) {
    var m = /^Nimbus \(proven by ([^)]*)\)(.*?)\.?$/.exec(String(text || ''));
    if (!m) return String(text || '');
    var jobs = m[1].split(', ');
    return 'proven by ' + (jobs.length > 1 ? jobs.slice(0, -1).join(', ') + ' and ' + jobs[jobs.length - 1] : jobs[0]) + m[2];
};
// True when version a (like 0.14.31) is v or later. An empty or unreadable version is not.
IntuneImagingInsights.versionAtLeast = function (a, v) {
    var x = String(a || '').split('.'), y = String(v || '').split('.');
    if (!/^\d/.test(x[0] || '')) return false;
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
        var p = parseInt(x[i], 10) || 0, q = parseInt(y[i], 10) || 0;
        if (p !== q) return p > q;
    }
    return true;
};

// The device's /24 network, like 192.168.15.x, or ''.
IntuneImagingInsights.net24 = function (ip) {
    var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/.exec(String(ip || ''));
    return m ? m[1] + '.' + m[2] + '.' + m[3] + '.x' : '';
};
