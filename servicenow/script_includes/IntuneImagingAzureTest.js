/**
 * Nimbus (29b, 30b): Azure Boot proven once per model. A model's first image (per maker and model, and per loader version,
 * setting nimbus.azureboot.loader) gets azureBootTest = { nonce, loader } in its plan. At the end of the boot image phase (31a:
 * s12's restart into Windows, before Windows ever starts), the device restarts once through Azure Boot: the loader reports its stages with plain GETs (iPXE has no POST) to
 * boot/azure-test/{nonce}?stage=, the start screens post boot/azure-test/{nonce}/done from WinPE and restart into Windows, and
 * first boot reports back (or posts that the test failed). The result is kept on the job (u_azure_test "<state>|<loader>",
 * facts.azureBootTest); a model with a proven or failed result for the loader is not tested again until an admin presses Retry
 * on Insights. The test's minutes are shown apart and never counted as imaging time.
 * The two device routes are opened like boot/hello (no ServiceNow sign-in, auth false in rest/api.json). The nonce is the only
 * key: an HMAC of the job with the server key, stored as a SHA-256 hash, valid for one job while it is live and for 30 minutes
 * from the first report, at most MAX_CALLS calls, and it takes no other data.
 * Source of truth: servicenow/script_includes/IntuneImagingAzureTest.js.
 */
var IntuneImagingAzureTest = Class.create();
IntuneImagingAzureTest.prototype = {
    initialize: function (ctx) {
        this.ctx = ctx || { params: {}, query: {}, body: '' };
        this.settings = IntuneImagingUtil.loadSettings();
    },

    STAGES: ['dhcp', 'files', 'booting'],
    WINDOW_MINUTES: 30,
    MAX_CALLS: 20,

    // The current loader version, or '' when tests are off (setting "off").
    loader: function () {
        var l = IntuneImagingUtil.get(this.settings, 'nimbus.azureboot.loader');
        return /^[A-Za-z0-9._-]{1,40}$/.test(l) && l.toLowerCase() !== 'off' ? l : '';
    },
    nonceOf: function (job, loader) {
        var U = IntuneImagingUtil, pepper = U.pepper();
        if (!pepper) return '';
        return U.sha256(String(new GlideCertificateEncryption().generateMac(pepper, 'HmacSHA256', 'azuretest:' + job.getUniqueValue() + ':' + loader))).slice(0, 40);
    },
    isLab: function (job) { var v = String(job.getValue('u_lab')); return v === '1' || v === 'true'; },
    stateOf: function (job) {
        var v = String(job.getValue('u_azure_test') || ''), i = v.indexOf('|');
        return i < 0 ? { state: '', loader: '' } : { state: v.slice(0, i), loader: v.slice(i + 1) };
    },
    facts: function (job) { return IntuneImagingUtil.parseJson(job.getValue('u_facts'), {}) || {}; },
    save: function (job, facts, t) {
        job.setValue('u_facts', JSON.stringify(facts));
        if (t) job.setValue('u_azure_test', t);
        job.update();
    },
    now: function () { return IntuneImagingUtil.iso(String(new GlideDateTime().getValue())); },

    // The plan's azureBootTest for this job, or null. body: the plan built so far (steps, variables). Marks the job planned.
    // Tested: a physical device, or any job whose variables say NimbusAzureBootTest=true (a lab proof in a VM).
    forPlan: function (job, body) {
        var U = IntuneImagingUtil, T = U.TABLES, loader = this.loader();
        if (!loader || !body || !IntuneImagingPlan.hasType(body.steps || [], 'windows-apply')) return null;
        var maker = String(job.getValue('u_manufacturer') || ''), model = String(job.getValue('u_model') || '');
        if (!maker || !model) return null;
        var force = body.variables && String(body.variables.NimbusAzureBootTest) === 'true';
        if (!force && IntuneImagingNaming.isVirtualMachine(this.facts(job))) return null;
        var mine = this.stateOf(job);
        if (mine.loader === loader && (mine.state === 'planned' || mine.state === 'testing')) return { nonce: this.nonceOf(job, loader), loader: loader };
        if (mine.loader === loader && mine.state) return null;
        // One test per model and loader: none when the model is proven or failed (until Retry), or another live job is testing it.
        var g = new GlideRecord(T.job);
        g.addQuery('u_manufacturer', maker);
        g.addQuery('u_model', model);
        g.addQuery('u_lab', this.isLab(job));
        g.addQuery('u_azure_test', 'IN', ['proven|' + loader, 'failed|' + loader, 'planned|' + loader, 'testing|' + loader].join(','));
        g.addQuery('sys_id', '!=', job.getUniqueValue());
        g.query();
        while (g.next()) {
            var s = this.stateOf(g).state;
            if (s === 'proven' || s === 'failed') return null;
            if (U.DONE_STATES.indexOf(String(g.getValue('u_state'))) < 0) return null;
        }
        var nonce = this.nonceOf(job, loader);
        if (!nonce) return null;
        var f = this.facts(job);
        f.azureBootTest = { loader: loader, state: 'planned', plannedAt: this.now(), stages: [] };
        job.setValue('u_azure_nonce', U.sha256(nonce));
        this.save(job, f, 'planned|' + loader);
        return { nonce: nonce, loader: loader };
    },

    // The live job a nonce belongs to, with its test still open and inside its window; counts the call. Fails 404 for an unknown
    // nonce, 410 when the test is over or its 30 minutes are up, 429 past MAX_CALLS.
    jobOfNonce: function () {
        var U = IntuneImagingUtil, nonce = String(this.ctx.params.nonce || '');
        if (!/^[0-9a-f]{40}$/.test(nonce)) U.fail(404, 'not_found', 'No such test');
        var job = new GlideRecord(U.TABLES.job);
        job.addQuery('u_azure_nonce', U.sha256(nonce));
        job.setLimit(1);
        job.query();
        if (!job.next()) U.fail(404, 'not_found', 'No such test');
        var st = this.stateOf(job), f = this.facts(job), t = U.isObject(f.azureBootTest) ? f.azureBootTest : null;
        if (!t || (st.state !== 'planned' && st.state !== 'testing') || st.loader !== t.loader || U.DONE_STATES.indexOf(String(job.getValue('u_state'))) >= 0) {
            U.fail(410, 'over', 'This test is over');
        }
        var started = U.msOfIso(t.startedAt);
        if (started && U.nowMs() - started > this.WINDOW_MINUTES * 60000) U.fail(410, 'over', 'This test is over');
        t.calls = (t.calls || 0) + 1;
        if (t.calls > this.MAX_CALLS) U.fail(429, 'too_many_requests', 'Too many reports for this test', { 'Retry-After': '600' });
        if (!t.startedAt) t.startedAt = this.now();
        return { job: job, facts: f, test: t };
    },
    word: function (v, max, re) {
        var s = String(v === undefined || v === null ? '' : v).replace(/^\s+|\s+$/g, '').slice(0, max);
        return re.test(s) ? s : '';
    },

    // GET /v1/boot/azure-test/{nonce}?stage=dhcp|files|booting&chip=&errno= (no sign-in): the loader got that far.
    azureTestStage: function () {
        var U = IntuneImagingUtil, q = this.ctx.query || {}, stage = String(q.stage || '');
        if (this.STAGES.indexOf(stage) < 0) U.fail(400, 'bad_request', 'stage must be dhcp, files or booting');
        var o = this.jobOfNonce(), t = o.test;
        var row = { stage: stage, at: this.now() };
        var chip = this.word(q.chip, 60, /^[A-Za-z0-9 ._:()-]*$/), errno = this.word(q.errno, 16, /^[-0-9A-Fa-fx]*$/);
        if (chip) row.chip = chip;
        if (errno) row.errno = errno;
        t.stages = (U.isArray(t.stages) ? t.stages : []).concat([row]).slice(-8);
        t.stage = stage;
        t.state = 'testing';
        o.facts.azureBootTest = t;
        this.save(o.job, o.facts, 'testing|' + t.loader);
        return { status: 200, body: { ok: true } };
    },

    // POST /v1/boot/azure-test/{nonce}/done (no sign-in) { model, firmware, nic, bootSigning, seconds }: WinPE started from
    // Azure Boot, so the model is proven for this loader.
    azureTestDone: function () {
        var U = IntuneImagingUtil, b = {};
        try { b = this.ctx.body ? JSON.parse(this.ctx.body) : {}; } catch (e) { U.fail(400, 'bad_request', 'The body is not JSON'); }
        if (!U.isObject(b)) b = {};
        var o = this.jobOfNonce(), t = o.test, safe = /^[^<>\u0000-\u001f]*$/;
        var proof = { model: this.word(b.model, 100, safe), firmware: this.word(b.firmware, 100, safe), nic: this.word(b.nic, 120, safe), bootSigning: this.word(b.bootSigning, 20, safe) };
        if (typeof b.seconds === 'number' && isFinite(b.seconds) && b.seconds >= 0) proof.seconds = Math.round(Math.min(b.seconds, 86400));
        t.proof = proof;
        t.state = 'proven';
        t.doneAt = this.now();
        t.stage = 'winpe';
        o.facts.azureBootTest = t;
        this.save(o.job, o.facts, 'proven|' + t.loader);
        new IntuneImagingProcessor().serverEvent(o.job, 'Azure Boot test passed: this model started Nimbus from Azure Boot' + (typeof proof.seconds === 'number' ? ' in ' + proof.seconds + ' seconds' : '') +
            ' (loader ' + t.loader + '). Other devices of this model are not tested again.');
        return { status: 200, body: { ok: true } };
    },

    // A device event about the test (31a: it runs at the end of the boot image phase, at s12's restart into Windows):
    // - data.azureBootTest 'starting' (s12 succeeded; azureBootTestEntry, azureBootTestLoader): the test restart begins.
    // - 'skipped' (s12; azureBootTestWhy): this device cannot test. Neither proven nor failed, so the model's next device tests.
    // - data.redirected true (WinPE's boot info event): an older boot image from Azure sends no done, so this event, after a
    //   booting GET with no error in the same open test, counts as done (proven).
    // - 'back' (first boot: Windows started again; azureBootTestSeconds is the test's wait, restart to done) or 'failed'
    //   (azureBootTestStage notConfirmed: WinPE never confirmed; the words use ServiceNow's own last stage from the GETs).
    // Updates the job; never fails the event.
    noteEvent: function (job, d) {
        var U = IntuneImagingUtil, kind = String(d.azureBootTest || ''), f = this.facts(job), t = U.isObject(f.azureBootTest) ? f.azureBootTest : null;
        if (!t) return null;
        var st = this.stateOf(job), now = this.now(), open = st.loader === t.loader && (st.state === 'planned' || st.state === 'testing');
        if (kind === 'starting') {
            if (!t.startedAt) t.startedAt = now;
            var entry = this.word(d.azureBootTestEntry, 40, /^[A-Za-z0-9 ._:-]*$/), dl = this.word(d.azureBootTestLoader, 120, /^[^<>\u0000-\u001f]*$/);
            if (entry) t.entry = entry;
            if (dl) t.deviceLoader = dl;
            f.azureBootTest = t;
            this.save(job, f, null);
            return t;
        }
        if (kind === 'skipped') {
            if (!open || t.stages && t.stages.length) return null;
            t.state = 'skipped';
            t.skippedAt = now;
            t.why = this.sentence(d.azureBootTestWhy) || 'The device could not run the test.';
            f.azureBootTest = t;
            this.save(job, f, 'skipped|' + t.loader);
            return t;
        }
        if (d.redirected === true && kind !== 'back' && kind !== 'failed') {
            var last = U.isArray(t.stages) && t.stages.length ? t.stages[t.stages.length - 1] : null;
            if (!open || st.state !== 'testing' || !last || last.stage !== 'booting' || last.errno) return null;
            t.proof = { via: 'redirected' };
            t.state = 'proven';
            t.doneAt = now;
            t.stage = 'winpe';
            f.azureBootTest = t;
            this.save(job, f, 'proven|' + t.loader);
            new IntuneImagingProcessor().serverEvent(job, 'Azure Boot test passed: this model started Nimbus from Azure Boot (loader ' + t.loader + '). Other devices of this model are not tested again.');
            return t;
        }
        if (kind !== 'back' && kind !== 'failed') return null;
        if (st.state === 'skipped' || (st.state === 'failed' && t.endedAt)) return null;
        t.endedAt = now;
        // The test's wait is the device's own count (restart to done). Never the gap from starting to back: back comes after
        // Windows setup, which is imaging time. Without a count: done's seconds, else ServiceNow's own times (start to done or
        // to the last GET).
        var secs = typeof d.azureBootTestSeconds === 'number' && isFinite(d.azureBootTestSeconds) && d.azureBootTestSeconds >= 0 ? Math.min(d.azureBootTestSeconds, 86400) : null;
        if (secs === null && t.proof && typeof t.proof.seconds === 'number') secs = t.proof.seconds;
        if (secs === null) {
            var from = U.msOfIso(t.startedAt), lastRow = U.isArray(t.stages) && t.stages.length ? t.stages[t.stages.length - 1] : null;
            var to = U.msOfIso(t.doneAt) || (lastRow ? U.msOfIso(lastRow.at) : 0);
            if (from && to && to >= from) secs = (to - from) / 1000;
        }
        t.minutes = secs !== null ? Math.round(secs / 6) / 10 : 0;
        if (secs !== null) t.seconds = Math.round(secs);
        var label = null;
        if (st.state !== 'proven') {
            t.state = 'failed';
            var ds = this.word(d.azureBootTestStage, 20, /^[A-Za-z]*$/);
            if (ds) t.deviceStage = ds;
            if (!t.stage && this.STAGES.indexOf(ds) >= 0) t.stage = ds;
            var lr = U.isArray(t.stages) && t.stages.length ? t.stages[t.stages.length - 1] : null;
            if (lr && lr.errno) t.errno = lr.errno;
            t.failedAt = now;
            label = 'failed|' + t.loader;
            new IntuneImagingProcessor().serverEvent(job, 'Azure Boot test failed: ' + this.stageWords(t.stage, t.errno) + ' The device went back to Windows and imaging went on. ' +
                'An admin can press Retry on Insights, Azure Boot by Model, to test this model again.');
        }
        f.azureBootTest = t;
        this.save(job, f, label);
        return t;
    },
    // A device's sentence (azureBootTestWhy) made safe and plain: one line, capitalized, ending with a full stop.
    sentence: function (v) {
        var s = String(v === undefined || v === null ? '' : v).replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').slice(0, 240);
        if (!s) return '';
        s = s.charAt(0).toUpperCase() + s.slice(1);
        return /[.!?]$/.test(s) ? s : s + '.';
    },
    stageWords: function (s, errno) {
        var w = ({ '': 'the device never reached Azure Boot (no report from the loader).', planned: 'the device never reached Azure Boot (no report from the loader).',
            dhcp: 'the loader got a network address, then stopped before the files downloaded.', files: 'the files downloaded, then the boot stopped before WinPE started.',
            booting: 'WinPE began to start, then never reported.', winpe: 'WinPE started.' })[String(s || '')] || 'the last stage seen was ' + s + '.';
        return errno ? w.replace(/\.$/, '') + ' (loader error ' + errno + ').' : w;
    },

    // Insights, Azure Boot by Model: every model with a test for the current loader (proven, failed with its stage, testing), plus
    // the models imaged in jobs (Ready, in Insights' period) with none: untested. jobs: Insights' job rows ({ maker, model, ready }).
    byModel: function (lab, jobs) {
        var U = IntuneImagingUtil, loader = this.loader(), by = {}, out = [];
        if (!loader) return { loader: '', models: [] };
        var g = new GlideRecord(U.TABLES.job);
        g.addQuery('u_azure_test', 'ENDSWITH', '|' + loader);
        if (!lab) g.addQuery('u_lab', '!=', true);
        g.orderByDesc('sys_updated_on');
        g.setLimit(2000);
        g.query();
        while (g.next()) {
            var st = this.stateOf(g), key = (String(g.getValue('u_manufacturer') || '') + '|' + String(g.getValue('u_model') || '')).toLowerCase();
            if (st.state === 'planned' || st.state === 'retry' || st.state === 'skipped') continue;
            if (by[key] && by[key].rank >= this.RANK[st.state]) continue;
            var t = this.facts(g).azureBootTest || {};
            by[key] = { rank: this.RANK[st.state] || 0, maker: String(g.getValue('u_manufacturer') || ''), model: String(g.getValue('u_model') || ''), state: st.state,
                job: String(g.getValue('u_number') || ''), jobId: g.getUniqueValue(), at: t.doneAt || t.failedAt || t.startedAt || U.iso(g.getValue('sys_updated_on')),
                stage: st.state === 'failed' ? String(t.stage || '') : '', stageText: st.state === 'failed' ? this.stageWords(t.stage, t.errno) : '', minutes: typeof t.minutes === 'number' ? t.minutes : null, loader: loader };
        }
        (jobs || []).forEach(function (x) {
            if (!x.ready || !x.md || x.vm) return;
            var key = (String(x.mk || '') + '|' + String(x.md || '')).toLowerCase();
            if (!by[key]) by[key] = { rank: 0, maker: x.mk || '', model: x.md, state: 'untested', job: x.number || '', jobId: x.id || '', at: null, stage: '', loader: loader, images: 0 };
            if (by[key].state === 'untested') by[key].images++;
        });
        for (var k in by) if (by.hasOwnProperty(k)) { delete by[k].rank; out.push(by[k]); }
        var order = { failed: 0, testing: 1, untested: 2, proven: 3 };
        out.sort(function (a, b) { return (order[a.state] - order[b.state]) || (a.maker + a.model < b.maker + b.model ? -1 : 1); });
        return { loader: loader, models: out };
    },
    // A proven result beats a failed one, which beats one still testing (newest first within each).
    RANK: { proven: 3, failed: 2, testing: 1 },

    // Retry on Insights: the model's failed results for the current loader become retry (kept on their jobs, never deleted), so
    // the next device of the model is tested again. Returns how many were set.
    retry: function (maker, model, lab) {
        var U = IntuneImagingUtil, loader = this.loader(), n = 0;
        if (!loader) U.fail(409, 'off', 'Azure Boot tests are turned off (setting nimbus.azureboot.loader).');
        var g = new GlideRecord(U.TABLES.job);
        g.addQuery('u_manufacturer', maker);
        g.addQuery('u_model', model);
        g.addQuery('u_azure_test', 'failed|' + loader);
        if (!lab) g.addQuery('u_lab', '!=', true);
        g.query();
        var p = new IntuneImagingProcessor();
        while (g.next()) {
            g.setValue('u_azure_test', 'retry|' + loader);
            g.update();
            p.serverEvent(g, 'An admin asked for the Azure Boot test to run again on the next device of this model.');
            n++;
        }
        if (!n) U.fail(404, 'not_found', 'This model has no failed Azure Boot test to retry.');
        return n;
    },

    type: 'IntuneImagingAzureTest'
};
