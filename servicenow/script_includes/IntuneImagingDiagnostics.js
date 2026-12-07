/**
 * Nimbus job diagnostics (the Diagnostics card on intune_imaging_job): what the device reported about its drivers, its network
 * and download, and where the time went, plus a viewer for the logs it uploaded to Azure. Nimbus Admin only
 * (IntuneImagingUtil.requireRole('admin'); a ServiceNow admin without the role is refused). Reads only: nothing here writes a
 * record or a blob. Log text is scrubbed before it leaves ServiceNow: every secret value released to the job
 * (IntuneImagingProcessor.releasedValues), anything shaped like a SAS signature (sig=...) and BitLocker recovery keys.
 *   GET /v1/admin/jobs/{jobId}/diagnostics          diagJob
 *   GET /v1/admin/jobs/{jobId}/logs                 diagLogs
 *   GET /v1/admin/jobs/{jobId}/logs/{name}          diagLogRead (at most the last 2 MB)
 *   GET /v1/admin/jobs/{jobId}/logs/{name}/link     diagLogLink (a read link for 15 minutes, saved as a file)
 *   GET /v1/tech/jobs/{jobId}/logs/{name}           diagTechLogRead (the same read for a Nimbus Technician: the phone app shows
 *                                                   a log in the page, since its Azure link would leave the app)
 * Source of truth: servicenow/script_includes/IntuneImagingDiagnostics.js.
 */
var IntuneImagingDiagnostics = Class.create();
IntuneImagingDiagnostics.prototype = {
    // The first engine that sends each part, for the line shown when an older one ran the job.
    // Parts with '' are not sent by any engine yet (asked for in docs/HANDOFF.md on 2026-10-19).
    SENT_FROM: { adapters: '0.13.24', tuning: '0.13.23', packOffline: '0.13.23', nicDriver: '0.13.31', nicTune: '0.13.32', speedProbe: '0.13.33',
        driverList: '', problemDevices: '', nicDriverFile: '', downloadTool: '', downloadAttempts: '', packVersion: '' },
    MAX_READ: 2097152,
    LINK_MINUTES: 15,
    STEP_NAMES: { 'engine-download': 'Download the engine', preflight: 'Check before the wipe', 'windows-start': 'Windows started its setup', 'windows-setup': 'Windows setup', 'failure-logs': 'Upload the failure logs' },

    initialize: function (ctx) {
        this.ctx = ctx || { params: {}, query: {} };
        this.settings = IntuneImagingUtil.loadSettings();
    },

    // ================= GET /v1/admin/jobs/{jobId}/diagnostics =================
    diagJob: function () {
        var U = IntuneImagingUtil;
        U.requireRole('admin');
        var job = new IntuneImagingProcessor(this.ctx).findJob(this.ctx.params.jobId);
        var plan = U.parseJson(job.getValue('u_plan_snapshot'), {}) || {};
        var steps = {}, list = U.isArray(plan.steps) ? plan.steps : [];
        for (var i = 0; i < list.length; i++) if (list[i] && list[i].id) steps[String(list[i].id)] = { name: String(list[i].name || ''), type: String(list[i].type || '') };
        var facts = U.parseJson(job.getValue('u_facts'), {}) || {};
        var events = this.events(job);
        var engines = {};
        for (var e = 0; e < events.length; e++) {
            var ev = events[e];
            if (!ev.step && ev.status === 'started' && ev.data && ev.data.engineVersion) engines[ev.phase === 'firstboot' ? 'firstboot' : 'winpe'] = String(ev.data.engineVersion);
        }
        return { status: 200, body: {
            jobId: job.getUniqueValue(), jobNumber: String(job.getValue('u_number')), state: String(job.getValue('u_state') || ''),
            engine: String(job.getValue('u_engine_version') || engines.firstboot || engines.winpe || ''), engines: engines, sentFrom: this.SENT_FROM,
            drivers: this.drivers(events, steps),
            network: this.network(job, facts, events, steps),
            download: this.download(events, steps),
            time: this.time(job, events, steps)
        } };
    },

    // Every timeline row of the job, oldest first: received (ServiceNow's clock) and device (the device's own, when it sent one), in ms.
    events: function (job) {
        var U = IntuneImagingUtil, out = [];
        var ev = new GlideRecord(U.TABLES.event);
        ev.addQuery('u_job', job.getUniqueValue());
        ev.orderBy('sys_created_on');
        ev.orderBy('u_seq');
        ev.setLimit(2000);
        ev.query();
        while (ev.next()) {
            out.push({ seq: ev.getValue('u_seq') === null ? null : parseInt(ev.getValue('u_seq'), 10), phase: String(ev.getValue('u_phase') || ''),
                step: String(ev.getValue('u_step') || ''), status: String(ev.getValue('u_status') || ''), message: String(ev.getValue('u_message') || ''),
                percent: ev.getValue('u_percent') === null ? null : parseInt(ev.getValue('u_percent'), 10),
                data: U.parseJson(ev.getValue('u_data'), null), received: U.msOf(ev.getValue('sys_created_on')), device: this.isoMs(ev.getValue('u_device_time')) });
        }
        return out;
    },
    // "2026-10-19T18:02:46.8233962Z" (or with an offset) to ms; 0 when it is not a full ISO time with a zone.
    isoMs: function (s) {
        var m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d):(\d\d)(?:\.(\d+))?(Z|[+-]\d\d:?\d\d)?$/.exec(String(s || ''));
        if (!m || !m[8]) return 0;
        var ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) + (m[7] ? Math.round(Number('0.' + m[7]) * 1000) : 0);
        if (m[8] !== 'Z') {
            var z = /([+-])(\d\d):?(\d\d)/.exec(m[8]);
            ms -= (z[1] === '-' ? -1 : 1) * (Number(z[2]) * 60 + Number(z[3])) * 60000;
        }
        return ms;
    },
    isoOf: function (ms) {
        if (!ms) return null;
        var g = new GlideDateTime();
        g.setNumericValue(ms);
        return IntuneImagingUtil.iso(String(g.getValue()));
    },
    // Per step of one type in the given phases: its last event (any status) and its last finishing one.
    stepRuns: function (events, steps, type, phases) {
        var runs = {}, order = [];
        for (var i = 0; i < events.length; i++) {
            var e = events[i], s = steps[e.step];
            if (!e.step || !s || s.type !== type || phases.indexOf(e.phase) < 0) continue;
            var k = e.phase + '|' + e.step;
            if (!runs[k]) { runs[k] = { phase: e.phase, step: e.step, name: s.name, last: null, done: null }; order.push(k); }
            runs[k].last = e;
            if (['succeeded', 'failed', 'skipped', 'cancelled'].indexOf(e.status) >= 0) runs[k].done = e;
        }
        return order.map(function (k) { return runs[k]; });
    },
    brief: function (run) {
        if (!run) return null;
        var e = run.done || run.last;
        return { step: run.step, phase: run.phase, name: run.name || this.STEP_NAMES[run.step] || run.step, status: e.status, message: e.message,
            percent: e.percent, at: this.isoOf(e.received), data: IntuneImagingUtil.isObject(e.data) ? e.data : {} };
    },

    drivers: function (events, steps) {
        var U = IntuneImagingUtil;
        var winpe = this.stepRuns(events, steps, 'drivers', ['engine']), windows = this.stepRuns(events, steps, 'drivers', ['firstboot']);
        var a = this.brief(winpe.length ? winpe[winpe.length - 1] : null), b = this.brief(windows.length ? windows[windows.length - 1] : null);
        var name = (a && a.data.name) || (b && b.data.name) || '';
        var str = function (v, n) { return v === null || v === undefined ? '' : String(v).slice(0, n || 200); };
        // Each driver as the engine reports it (a later engine), from the run that added them.
        var from = (a && U.isArray(a.data.drivers)) ? a : (b && U.isArray(b.data.drivers)) ? b : null, raw = from ? from.data.drivers : null;
        // Rows the device or ServiceNow left out to keep the report in size (data.driversOmitted).
        var omitted = from && typeof from.data.driversOmitted === 'number' && from.data.driversOmitted > 0 ? Math.round(from.data.driversOmitted) : 0;
        var listed = raw ? raw.slice(0, 500).map(function (d) {
            d = U.isObject(d) ? d : {};
            return { device: str(d.device || d.name), hardwareId: str(d.hardwareId), inf: str(d.inf), provider: str(d.provider), version: str(d.version, 80),
                result: str(d.result, 120), code: d.code === null || d.code === undefined ? '' : str(d.code, 20) };
        }) : null;
        // Problem devices once Windows runs (a later engine): the newest report from first boot wins.
        var problems = null, problemsAt = 0;
        for (var i = 0; i < events.length; i++) {
            var e = events[i];
            if (e.phase === 'firstboot' && U.isObject(e.data) && U.isArray(e.data.problemDevices)) { problems = e.data.problemDevices; problemsAt = e.received; }
        }
        if (problems) problems = problems.slice(0, 300).map(function (p) {
            p = U.isObject(p) ? p : {};
            return { name: str(p.name || p.device), hardwareId: str(p.hardwareId), code: p.code === null || p.code === undefined ? '' : str(p.code, 20), problem: str(p.problem || p.status, 120) };
        });
        return { winpe: a, windows: b, pack: name ? this.packRow(name) : null, list: listed, omitted: omitted, problemDevices: problems, problemsAt: this.isoOf(problemsAt),
            running: this.runningStep(events, steps, 'drivers') };
    },
    // The driver pack row the job used: its file (which carries the maker's version or date), Windows release and format. Never the link.
    packRow: function (name) {
        var gr = new GlideRecord(IntuneImagingUtil.TABLES.driver);
        gr.addQuery('u_name', name);
        gr.orderByDesc('sys_updated_on');
        gr.setLimit(1);
        gr.query();
        if (!gr.next()) return { name: name, file: '', release: '', format: '', maker: '' };
        var url = String(gr.getValue('u_url') || '').split('?')[0].split('#')[0];
        var file = url.slice(url.lastIndexOf('/') + 1);
        try { file = decodeURIComponent(file); } catch (e) { /* keep as is */ }
        return { name: name, file: file.slice(0, 160), release: String(gr.getValue('u_windows_release') || ''), format: String(gr.u_format.getDisplayValue() || gr.getValue('u_format') || ''),
            maker: String(gr.getValue('u_manufacturer') || '') };
    },
    // A step of this type that is running now (started, no finish yet), with its last progress message.
    runningStep: function (events, steps, type) {
        var runs = this.stepRuns(events, steps, type, ['engine', 'firstboot']);
        for (var i = runs.length - 1; i >= 0; i--) {
            var l = runs[i].last;
            if (l && (l.status === 'started' || l.status === 'progress')) return { step: runs[i].step, phase: runs[i].phase, name: runs[i].name, message: l.message, percent: l.percent, at: this.isoOf(l.received) };
        }
        return null;
    },

    network: function (job, facts, events, steps) {
        var U = IntuneImagingUtil;
        var run = this.stepRuns(events, steps, 'facts', ['engine']), f = run.length ? this.brief(run[run.length - 1]) : null;
        var d = f ? f.data : {};
        var office = null;
        for (var i = 0; i < events.length; i++) {
            var e = events[i];
            if (e.phase === 'server' && /^(Office network|Not an office network)/.test(e.message)) office = { text: e.message, at: this.isoOf(e.received), office: /^Office network/.test(e.message) };
        }
        if (!office && U.isObject(facts.network)) {
            try { var c = IntuneImagingNaming.networkCheck(String(job.getValue('u_source_ip') || ''), facts); office = { text: c.text, office: c.office, at: null, computed: true }; } catch (x) { office = null; }
        }
        return { reported: !!f, net: U.isObject(facts.network) ? facts.network : null, publicIp: String(job.getValue('u_source_ip') || ''),
            adapters: U.isArray(d.adapters) ? d.adapters : null, nicDriver: U.isObject(d.nicDriver) ? d.nicDriver : null, nicTune: U.isObject(d.nicTune) ? d.nicTune : null,
            tuning: U.isObject(d.tuning) ? d.tuning : null, speedProbe: U.isObject(d.speedProbe) ? d.speedProbe : null, office: office };
    },

    download: function (events, steps) {
        var run = this.stepRuns(events, steps, 'windows-apply', ['engine']);
        var a = run.length ? this.brief(run[run.length - 1]) : null;
        if (!a) return null;
        var d = a.data, m = a.message || '';
        var size = /([\d.]+) GB download/.exec(m), tool = /,\s*(curl|dotnet|bits)\s*[,)]/i.exec(m);
        var tries = 0;
        for (var i = 0; i < events.length; i++) if (events[i].phase === 'engine' && events[i].step === a.step && events[i].status === 'started') tries++;
        return { status: a.status, message: m, at: a.at, imageName: d.imageName || '', index: d.index === undefined ? null : d.index,
            mbps: typeof d.downloadMBps === 'number' ? d.downloadMBps : null, seconds: typeof d.downloadSeconds === 'number' ? d.downloadSeconds : null,
            streams: typeof d.streams === 'number' ? d.streams : null, route: d.route || '', resumedFrom: typeof d.resumedFrom === 'number' ? d.resumedFrom : null,
            sizeGB: size ? Number(size[1]) : null, tool: d.tool ? String(d.tool) : (tool ? tool[1].toLowerCase() : ''), toolFrom: d.tool ? 'data' : (tool ? 'message' : ''),
            attempts: typeof d.attempts === 'number' ? d.attempts : null, stepTries: tries };
    },

    // Each step's time from the timeline (the device's own clock within a phase, so a late upload does not stretch it), and the
    // Windows setup gap: from "Restarting into Windows" to the first thing first boot reported.
    time: function (job, events, steps) {
        var U = IntuneImagingUtil, keys = {}, order = [], self = this;
        for (var i = 0; i < events.length; i++) {
            var e = events[i];
            if (!e.step || e.phase === 'server') continue;
            var k = e.phase + '|' + e.step;
            if (!keys[k]) { keys[k] = { phase: e.phase, step: e.step, first: e, end: null, status: e.status, tries: 0 }; order.push(k); }
            // A step that ran again (a retry, or the engine starting over) is timed by its last run.
            if (e.status === 'started') { keys[k].tries++; if (keys[k].tries > 1) { keys[k].first = e; keys[k].end = null; } }
            if (['succeeded', 'failed', 'skipped', 'cancelled'].indexOf(e.status) >= 0) { keys[k].end = e; keys[k].status = e.status; }
            else if (!keys[k].end) keys[k].status = e.status;
        }
        var rows = [];
        order.forEach(function (k) {
            var r = keys[k];
            if (!r.end || r.end === r.first) return;
            var same = r.first.device && r.end.device && r.first.phase === r.end.phase;
            var ms = same ? r.end.device - r.first.device : r.end.received - r.first.received;
            if (ms < 0 || ms > 86400000) ms = r.end.received - r.first.received;
            var s = steps[r.step] || {};
            rows.push({ phase: r.phase, step: r.step, name: s.name || self.STEP_NAMES[r.step] || r.step, type: s.type || '', status: r.status,
                seconds: Math.max(0, Math.round(ms / 1000)), start: self.isoOf(r.first.received), tries: r.tries });
        });
        // Windows setup: the engine's last report in WinPE (the restart) to the first report from Windows.
        var restart = null, first = null;
        for (var j = 0; j < events.length; j++) {
            var x = events[j];
            if (x.phase === 'engine') { restart = x; first = null; }
            else if (x.phase === 'firstboot' && restart && !first) first = x;
        }
        var setup = null;
        if (restart && first) {
            var end = first.received;
            // A first report sent late (no network yet) carries its real time; trust it when it is close and not after arrival.
            if (first.device && first.device <= first.received + 5000 && first.received - first.device < 3600000) end = Math.min(end, first.device);
            setup = { seconds: Math.max(0, Math.round((end - restart.received) / 1000)), from: this.isoOf(restart.received), to: this.isoOf(end),
                fromText: restart.message, toText: first.message };
        }
        var st = U.msOf(job.getValue('u_started')), fin = U.msOf(job.getValue('u_finished'));
        // After the last step: the wait for Ready (Windows finishing its own setup), when the job reached it.
        var lastEnd = 0, tail = null;
        for (var t = 0; t < events.length; t++) {
            var y = events[t];
            if (y.step && y.phase !== 'server' && ['succeeded', 'failed', 'skipped', 'cancelled'].indexOf(y.status) >= 0 && y.received > lastEnd) lastEnd = y.received;
        }
        var state = String(job.getValue('u_state') || '');
        if ((state === 'ready' || state === 'closed') && fin && lastEnd && fin - lastEnd >= 5000) tail = { seconds: Math.round((fin - lastEnd) / 1000), from: this.isoOf(lastEnd), to: this.isoOf(fin) };
        return { steps: rows, setup: setup, tail: tail, totalSeconds: st && fin && fin > st ? Math.round((fin - st) / 1000) : null, started: this.isoOf(st), finished: this.isoOf(fin) };
    },

    // ================= logs =================
    // GET /v1/admin/jobs/{jobId}/logs: the job's log files in Azure (no links; the viewer reads them through ServiceNow).
    diagLogs: function () {
        var U = IntuneImagingUtil;
        U.requireRole('admin');
        var job = new IntuneImagingProcessor(this.ctx).findJob(this.ctx.params.jobId);
        if (!U.azure(this.settings)) return { status: 200, body: { files: [], problem: 'Azure is not set up yet, so devices cannot upload logs.' } };
        var files = this.listLogs(job);
        if (files === null) return { status: 200, body: { files: [], problem: 'The logs could not be listed. Azure did not answer; try again in a minute.' } };
        return { status: 200, body: { files: files, maxBytes: this.MAX_READ } };
    },
    // GET /v1/admin/jobs/{jobId}/logs/{name}: one log's text, scrubbed, at most the last 2 MB, with the device clock's offset.
    diagLogRead: function () {
        IntuneImagingUtil.requireRole('admin');
        return this.readLog();
    },
    // GET /v1/tech/jobs/{jobId}/logs/{name}: the same for a technician, who already gets each log's read link from techLogs.
    diagTechLogRead: function () {
        IntuneImagingUtil.requireRole('tech');
        return this.readLog();
    },
    readLog: function () {
        var U = IntuneImagingUtil;
        var proc = new IntuneImagingProcessor(this.ctx), job = proc.findJob(this.ctx.params.jobId);
        var f = this.logFile(job);
        var start = f.size > this.MAX_READ ? f.size - this.MAX_READ : 0;
        var srv = new IntuneImagingServer(this.settings), container = U.get(this.settings, 'nimbus.azure.logs_container');
        var u = srv.blobUrl(container, job.getUniqueValue() + '/' + f.name, 'r', 5, 'b');
        var r = srv.http('GET', u.url, null, start ? { 'x-ms-range': 'bytes=' + start + '-' + (f.size - 1) } : null);
        if (r.status !== 200 && r.status !== 206) U.fail(502, 'azure_error', 'Azure did not return the log (' + (r.status ? 'HTTP ' + r.status : 'no answer') + '). Try again in a minute.');
        var text = String(r.body || '');
        // A read from the middle starts inside a line: it is dropped, so every line shown is whole.
        if (start) { var nl = text.indexOf('\n'); text = nl >= 0 ? text.slice(nl + 1) : text; }
        text = this.scrub(text.replace(/^﻿/, ''), proc.releasedValues(job));
        return { status: 200, body: { name: f.name, kind: f.kind, size: f.size, modified: f.modified, truncated: start > 0, shownBytes: f.size - start,
            text: text, clock: this.clock(text, f, this.events(job)) } };
    },
    // GET /v1/admin/jobs/{jobId}/logs/{name}/link: a read link to that one file for 15 minutes; the browser saves it as a file.
    diagLogLink: function () {
        var U = IntuneImagingUtil;
        U.requireRole('admin');
        var job = new IntuneImagingProcessor(this.ctx).findJob(this.ctx.params.jobId);
        var f = this.logFile(job);
        var az = U.azure(this.settings), container = U.get(this.settings, 'nimbus.azure.logs_container');
        var path = job.getUniqueValue() + '/' + f.name;
        var sas = U.blobSas({ account: az.account, key: az.key, container: container, permissions: 'r', resource: 'b', path: path, minutes: this.LINK_MINUTES,
            disposition: 'attachment; filename="' + String(job.getValue('u_number')) + '-' + f.name + '"' });
        return { status: 200, body: { url: az.endpoint + '/' + container + '/' + U.encodePath(path) + '?' + sas.query, expiresAt: sas.expiresAt, minutes: this.LINK_MINUTES } };
    },

    // The {name} of the request, checked, and its row in the job's listing (404 when the job has no such log).
    logFile: function (job) {
        var U = IntuneImagingUtil;
        var name = String(this.ctx.params.name || '');
        if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/.test(name) || name.indexOf('..') >= 0) U.fail(400, 'bad_request', 'That is not a log file name');
        if (!U.azure(this.settings)) U.fail(409, 'not_configured', 'Azure is not set up yet, so devices cannot upload logs.');
        var files = this.listLogs(job);
        if (files === null) U.fail(502, 'azure_error', 'The logs could not be listed. Azure did not answer; try again in a minute.');
        for (var i = 0; i < files.length; i++) if (files[i].name === name) return files[i];
        U.fail(404, 'not_found', 'This job has no log named ' + name);
        return null;
    },
    // The job's files under <jobId>/ in the logs container, newest first: name, size, modified (ISO), kind. null when Azure did not answer.
    listLogs: function (job) {
        var U = IntuneImagingUtil, self = this;
        var srv = new IntuneImagingServer(this.settings), container = U.get(this.settings, 'nimbus.azure.logs_container');
        var list = srv.blobUrl(container, '', 'rl', 5, 'c');
        var r = srv.http('GET', list.url + '&prefix=' + encodeURIComponent(job.getUniqueValue() + '/') + '&maxresults=200');
        if (r.status !== 200) return null;
        var files = [], re = /<Blob>([\s\S]*?)<\/Blob>/g, m;
        while ((m = re.exec(String(r.body || ''))) !== null) {
            var b = m[1], tag = function (n) { var x = new RegExp('<' + n + '>([^<]*)</' + n + '>').exec(b); return x ? x[1] : ''; };
            var full = tag('Name'), size = parseInt(tag('Content-Length'), 10) || 0;
            // Folder entries of a Data Lake account have no content.
            if (!full || !size || /hdi_isfolder/i.test(b)) continue;
            var name = full.slice(full.indexOf('/') + 1);
            files.push({ name: name, size: size, modified: self.httpDateIso(tag('Last-Modified')), kind: self.kindOf(name) });
        }
        files.sort(function (a, c) { return a.modified < c.modified ? 1 : a.modified > c.modified ? -1 : (a.name < c.name ? -1 : 1); });
        return files;
    },
    kindOf: function (name) {
        return /^nimbus-/i.test(name) ? 'Boot image and Windows install' : /^firstboot-run/i.test(name) ? 'First boot steps' :
            /^firstboot-setup/i.test(name) ? 'First boot setup' : /^ready-watch/i.test(name) ? 'Ready watch' : /^agent/i.test(name) ? 'Agent' : 'Log';
    },
    // "Mon, 19 Oct 2026 15:43:14 GMT" to "2026-10-19T15:43:14Z".
    httpDateIso: function (s) {
        var m = /(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d\d):(\d\d):(\d\d)/.exec(String(s || ''));
        if (!m) return '';
        var mon = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[2]) / 3 + 1;
        return m[3] + '-' + (mon < 10 ? '0' : '') + mon + '-' + (m[1].length < 2 ? '0' : '') + m[1] + 'T' + m[4] + ':' + m[5] + ':' + m[6] + 'Z';
    },
    // Known secret values, SAS signatures and BitLocker recovery keys never leave ServiceNow in log text.
    scrub: function (text, secrets) {
        return IntuneImagingUtil.scrub(text, secrets || [])
            .replace(/\bsig=[^&\s"'<>]+/gi, 'sig=***')
            .replace(/\bsig%3D[^&\s"'<>]+/gi, 'sig%3D***')
            .replace(/\b\d{6}(?:-\d{6}){7}\b/g, '[BitLocker recovery key]');
    },
    // The device writes its log times on its own clock, without a zone. The offset that turns a line's time into UTC:
    // from a "UTC offset +hh:mm" line when the engine writes one; else from the step lines matched to the same steps on the
    // timeline (ServiceNow's clock, the median of the differences); else from the upload time and the last line (whole quarter hours).
    clock: function (text, file, events) {
        var head = text.slice(0, 20000), z = /UTC offset ([+-])(\d{1,2}):?(\d{2})/.exec(head);
        if (z) return { offsetSeconds: -(z[1] === '-' ? -1 : 1) * (Number(z[2]) * 3600 + Number(z[3]) * 60), from: 'log' };
        var phases = /^nimbus-/i.test(file.name) ? ['boot', 'engine'] : /^(firstboot|ready)/i.test(file.name) ? ['firstboot'] : ['boot', 'engine', 'firstboot', 'agent'];
        var want = {};
        for (var i = 0; i < events.length; i++) {
            var e = events[i];
            if (!e.step || phases.indexOf(e.phase) < 0) continue;
            var k = e.step + '|' + e.status;
            (want[k] = want[k] || []).push(e.received);
        }
        var re = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d) (?:\[[A-Z]+\] )?Step (\S+?)(?: \(([^)]*)\))?( done:| failed:| skipped:|:)/;
        var diffs = [], last = 0, lines = text.split(/\r?\n/);
        for (var l = 0; l < lines.length; l++) {
            var t = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)/.exec(lines[l]);
            if (!t) continue;
            var at = Date.UTC(+t[1], +t[2] - 1, +t[3], +t[4], +t[5], +t[6]);
            last = at;
            var m = re.exec(lines[l]);
            if (!m) continue;
            var st = m[9] === ' done:' ? 'succeeded' : m[9] === ' failed:' ? 'failed' : m[9] === ' skipped:' ? 'skipped' : 'started';
            var got = want[m[7] + '|' + st];
            if (got) for (var g = 0; g < got.length; g++) diffs.push(Math.round((got[g] - at) / 1000));
        }
        if (diffs.length) {
            diffs.sort(function (a, b) { return a - b; });
            return { offsetSeconds: diffs[Math.floor(diffs.length / 2)], from: 'timeline', matched: diffs.length };
        }
        var up = this.isoMs(file.modified);
        if (up && last) return { offsetSeconds: Math.round((up - last) / 900000) * 900, from: 'upload' };
        return { offsetSeconds: null, from: '' };
    },

    type: 'IntuneImagingDiagnostics'
};
