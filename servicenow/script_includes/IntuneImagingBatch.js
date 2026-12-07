/**
 * Nimbus Bulk Imaging (Image a Device, Bulk Imaging; HANDOFF 81). The owner's decisions (2026-12-03):
 * - Anyone who can image (Nimbus Technician) may start a batch, with no approval. The batch is under their name and they are
 *   responsible for it: it is recorded on the batch (u_responsible) and on every job (requested by, and the timeline).
 * - Up to 100 devices per batch (MAX_DEVICES), enforced here. The list is serials only: a CSV or an Excel file (.xlsx, read here
 *   with GlideExcelParser from the file attached to a draft batch) or typed. Most serials are not in the CMDB yet; that is normal.
 * - A window: 3 days by default, 7 at most. It closes by itself: every assignment of the batch expires then, and a device that has
 *   not booted into Nimbus by then does not start. Devices already imaging finish.
 * - One normal assignment per serial through IntuneImagingProcessor.prepareAssign and commitAssign (tech/assignments), so every
 *   rule of one device holds: naming and uniqueness, the hand-over check, the tech code at the device, one job per device, the
 *   default sequence. Each job carries u_batch and u_batch_index; the hello and the menu show deviceInfo.
 * - Choices for all devices, and per device (sequence, software, site, owner, ticket). Wipe and Retire, and repairs, stay out.
 * - Cancel Batch (optionally also the devices imaging now) and Cancel One: by the technician who started it or a Nimbus Admin.
 * Routes (technician only; every action is on the batch's audit and the jobs' timelines):
 *   POST /v1/tech/batches/check { serials: [text] }               the Check the List rows
 *   POST /v1/tech/batches/excel { fileName, content (base64) }   reads an .xlsx into serials (first column), then checks them
 *   POST /v1/tech/batches { devices, choices, days, draftId?, name?, source? }   starts a batch
 *   GET  /v1/tech/batches                                           recent batches
 *   GET  /v1/tech/batches/{batchId}                                 the live batch page
 *   POST /v1/tech/batches/{batchId}/cancel { stopRunning }         Cancel Batch
 *   POST /v1/tech/batches/{batchId}/jobs/{jobId}/cancel            Cancel One
 * Source of truth: servicenow/script_includes/IntuneImagingBatch.js.
 */
var IntuneImagingBatch = Class.create();
IntuneImagingBatch.MAX_DEVICES = 100;
IntuneImagingBatch.DEFAULT_DAYS = 3;
IntuneImagingBatch.MAX_DAYS = 7;
// The longest list Check the List reads (so a tech can see and trim a list that is too long), and the largest Excel file.
IntuneImagingBatch.CHECK_MAX = 500;
IntuneImagingBatch.FILE_MAX = 1048576;
IntuneImagingBatch.devices = function (n) { return n + (n === 1 ? ' device' : ' devices'); };
IntuneImagingBatch.LIMIT_TEXT = 'Up to 100 devices per batch.';
IntuneImagingBatch.prototype = {
    initialize: function (ctx) {
        this.ctx = ctx || { params: {}, query: {}, body: '' };
        this.p = new IntuneImagingProcessor(this.ctx);
        this.settings = this.p.settings;
    },

    // POST /v1/tech/batches/check { serials }: one row per line, nothing saved.
    batchCheck: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        var b = this.p.jsonBody(), lines = U.isArray(b.serials) ? b.serials : null;
        if (!lines) U.fail(400, 'bad_request', 'serials must be a list of serial numbers');
        if (lines.length > IntuneImagingBatch.CHECK_MAX) U.fail(400, 'too_many', 'That list has ' + lines.length + ' lines. ' + IntuneImagingBatch.LIMIT_TEXT + ' Split it into batches of 100 or fewer.');
        return { status: 200, body: { limit: IntuneImagingBatch.MAX_DEVICES, limitText: IntuneImagingBatch.LIMIT_TEXT, rows: this.check(lines) } };
    },

    // POST /v1/tech/batches/excel { fileName, content }: the file is kept on a draft batch (the batch's source when it starts) and
    // read with ServiceNow's GlideExcelParser: the first sheet, the first column, a header row named serial optional.
    batchExcel: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        var b = this.p.jsonBody();
        var name = String(b.fileName || '').replace(/[\\\/:*?"<>|]/g, '').replace(/^\s+|\s+$/g, '').slice(0, 120);
        if (/\.xls$/i.test(name)) U.fail(400, 'bad_file', 'That is an old Excel file (.xls). Save it as .xlsx or as a CSV, then add it again.');
        if (!/\.xlsx$/i.test(name)) U.fail(400, 'bad_file', 'Add a CSV file or an Excel file (.xlsx).');
        var content = String(b.content || '').replace(/\s+/g, '');
        if (!content || !/^[A-Za-z0-9+\/]+=*$/.test(content)) U.fail(400, 'bad_file', 'The file did not arrive. Add it again.');
        if (content.length > Math.ceil(IntuneImagingBatch.FILE_MAX / 3) * 4) U.fail(400, 'too_large', 'The file is larger than 1 MB. A list of serials is far smaller: save only the serial column.');
        var g = new GlideRecord(U.TABLES.batch);
        g.initialize();
        g.setValue('u_state', 'draft');
        g.setValue('u_responsible', gs.getUserID());
        g.setValue('u_source', 'Excel file ' + name);
        g.setValue('u_log', this.line('Excel file ' + name + ' added by ' + gs.getUserDisplayName() + '.'));
        var draftId = g.insert();
        // GlideSysAttachment.writeBase64 is not there in the global scope; write() with the decoded bytes is (as the job screenshots).
        var attId = new GlideSysAttachment().write(g, name, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', GlideStringUtil.base64DecodeAsBytes(content));
        if (!attId) U.fail(500, 'server_error', 'The file could not be kept. Add it again.');
        var lines = this.readExcel(attId);
        if (lines.length > IntuneImagingBatch.CHECK_MAX) U.fail(400, 'too_many', 'The file has ' + lines.length + ' rows. ' + IntuneImagingBatch.LIMIT_TEXT + ' Split it into batches of 100 or fewer.');
        gs.info('Nimbus Bulk Imaging: ' + gs.getUserDisplayName() + ' added the Excel file ' + name + ' (' + lines.length + ' rows) to draft ' + g.getValue('u_number') + '.');
        return { status: 200, body: { draftId: draftId, fileName: name, serials: lines, limit: IntuneImagingBatch.MAX_DEVICES,
            limitText: IntuneImagingBatch.LIMIT_TEXT, rows: this.check(lines) } };
    },
    // The first column of the first sheet, as text. A first row whose first cell is a header (serial, serial number, service tag)
    // is left out; any other first row is a serial.
    readExcel: function (attId) {
        var U = IntuneImagingUtil, out = [], parser = new sn_impex.GlideExcelParser();
        var ok = false, why = '';
        try { ok = parser.parse(new GlideSysAttachment().getContentStream(attId)); if (!ok) why = String(parser.getErrorMessage() || ''); } catch (e) { ok = false; why = String(e && e.message ? e.message : e); }
        if (!ok) {
            gs.warn('Nimbus Bulk Imaging: an Excel file could not be read: ' + why.slice(0, 300));
            U.fail(400, 'bad_file', 'The Excel file could not be read. Open it in Excel, save it as .xlsx (or as a CSV) and add it again.', null, { detail: why.slice(0, 300) });
        }
        var heads = parser.getColumnHeaders(), first = heads && heads.length ? String(heads[0]) : '';
        var cell = function (v) {
            var s = String(v === null || v === undefined ? '' : v).replace(/^\s+|\s+$/g, '');
            return /^\d+\.0+$/.test(s) ? s.replace(/\.0+$/, '') : s;
        };
        if (first && !/^(serial|serial ?number|serial ?no\.?|service ?tag|sn)$/i.test(cell(first)) && !/^column/i.test(first)) out.push(cell(first));
        while (parser.next()) {
            var row = parser.getRow();
            out.push(cell(row[first]));
            if (out.length > IntuneImagingBatch.CHECK_MAX + 1) break;
        }
        try { parser.close(); } catch (ce) { /* closed already */ }
        // Trailing empty rows are not part of the list.
        while (out.length && !out[out.length - 1]) out.pop();
        return out;
    },

    // Check the List: { line, raw, serial, fromScan, status, text, fix, cmdb, job } per non-empty line. status: ok, bad, repeat,
    // open_job (fix: replace), imaging (no fix), scheduled (fix: move) or other_maker (no fix).
    check: function (lines) {
        var U = IntuneImagingUtil, rows = [], serials = [], seen = {}, i;
        for (i = 0; i < lines.length; i++) {
            var raw = String(lines[i] === null || lines[i] === undefined ? '' : lines[i]).replace(/^\s+|\s+$/g, '').slice(0, 300);
            if (!raw) continue;
            var serial = String(U.serialFromScan(raw) || '').replace(/^\s+|\s+$/g, '').toUpperCase();
            var r = { line: i + 1, raw: raw, serial: serial, fromScan: serial !== raw.toUpperCase(), status: 'ok', text: '', fix: null, cmdb: null, job: null };
            if (!serial || serial.length < 4 || serial.length > 30 || !/^[A-Z0-9._\/-]+$/.test(serial)) {
                r.status = 'bad';
                r.text = 'This cannot be a serial number: use letters, digits and . _ / - only, 4 to 30 characters.';
            } else if (seen[serial]) {
                r.status = 'repeat';
                r.text = 'A repeat of line ' + seen[serial] + '.';
            } else {
                seen[serial] = r.line;
                serials.push(serial);
            }
            rows.push(r);
        }
        var cmdb = this.cmdbOf(serials), open = this.openJobsOf(serials), sched = this.scheduledOf(serials);
        for (i = 0; i < rows.length; i++) {
            var x = rows[i];
            if (x.status !== 'ok') continue;
            x.cmdb = cmdb[x.serial] || null;
            if (open[x.serial]) {
                x.job = open[x.serial];
                x.status = x.job.elsewhere ? 'imaging' : 'open_job';
                x.text = x.job.elsewhere ? 'Imaging somewhere else right now (' + x.job.number + '). It cannot join the batch.' :
                    'Has an open job, ' + x.job.number + ' (' + x.job.stateText + '). Start Over ends it as replaced.';
                x.fix = x.job.elsewhere ? null : 'replace';
            } else if (sched[x.serial]) {
                x.job = sched[x.serial];
                x.status = 'scheduled';
                x.text = 'Already scheduled: ' + x.job.number + ', set up by ' + x.job.by + (x.job.batch ? ' in batch ' + x.job.batch : '') + '. Move It Here cancels that one.';
                x.fix = 'move';
            } else if (x.cmdb && x.cmdb.maker && !this.p.isLab(x.serial) && !/lenovo|dell/i.test(x.cmdb.maker)) {
                x.status = 'other_maker';
                x.text = 'The CMDB lists it as ' + x.cmdb.maker + '. Nimbus images Lenovo and Dell only.';
            } else {
                x.text = x.cmdb ? (x.cmdb.name ? x.cmdb.name + ', ' : '') + (x.cmdb.model || x.cmdb.maker || 'in the CMDB') :
                    'Not in the CMDB yet. That is normal for a new device: its model is read when it boots.';
            }
        }
        return rows;
    },
    // Serial (upper case) to { name, model, maker, owner } from the CMDB.
    cmdbOf: function (serials) {
        var out = {};
        if (!serials.length) return out;
        var ci = new GlideRecord('cmdb_ci_computer');
        ci.addQuery('serial_number', 'IN', serials.join(','));
        ci.setLimit(serials.length * 3);
        ci.query();
        while (ci.next()) {
            var s = String(ci.getValue('serial_number') || '').toUpperCase();
            if (!s || out[s]) continue;
            out[s] = { name: String(ci.getValue('name') || ''), model: String(ci.model_id.getDisplayValue() || ''),
                maker: String(ci.manufacturer.getDisplayValue() || ''), owner: String(ci.assigned_to.getDisplayValue() || '') };
        }
        return out;
    },
    // Serial to its open (live) job: { number, state, stateText, elsewhere }.
    openJobsOf: function (serials) {
        var U = IntuneImagingUtil, out = {};
        if (!serials.length) return out;
        var j = new GlideRecord(U.TABLES.job);
        j.addQuery('u_serial', 'IN', serials.join(','));
        j.addQuery('u_state', 'IN', this.p.LIVE_STATES.join(','));
        j.orderByDesc('sys_created_on');
        j.query();
        while (j.next()) {
            var s = String(j.getValue('u_serial')).toUpperCase();
            if (out[s]) continue;
            var info = this.p.existingJobOf(j), elsewhere = false;
            try { this.p.checkImagingElsewhere(j, info); } catch (e) { elsewhere = true; }
            out[s] = { number: info.number, state: info.state, stateText: String(j.u_state.getDisplayValue() || info.state), elsewhere: elsewhere, id: j.getUniqueValue() };
        }
        return out;
    },
    // Serial to its active, unexpired assignment: { number, by, batch }.
    scheduledOf: function (serials) {
        var U = IntuneImagingUtil, out = {};
        if (!serials.length) return out;
        var a = new GlideRecord(U.TABLES.assignment);
        a.addQuery('u_serial', 'IN', serials.join(','));
        a.addQuery('u_state', 'active');
        a.addQuery('u_expires', '>', new GlideDateTime().getValue());
        a.orderByDesc('sys_created_on');
        a.query();
        while (a.next()) {
            var s = String(a.getValue('u_serial')).toUpperCase();
            if (out[s] || String(a.u_job.u_state) !== 'scheduled') continue;
            out[s] = { number: String(a.u_job.u_number || ''), by: String(a.u_assigned_by.getDisplayValue() || 'a technician'),
                batch: a.getValue('u_batch') ? String(a.u_batch.u_number || '') : '', id: String(a.getValue('u_job') || '') };
        }
        return out;
    },

    // POST /v1/tech/batches: { devices: [{ serial, resolve?, sequence?, software?, site?, owner?, ticket? }], choices: { sequence,
    // software, site, owner, ticket }, days, draftId?, name?, source? }. A device's own values win over the choices for all. Every
    // device is checked first (prepareAssign and the batch rules); any problem is 409 batch_problems with the list, nothing saved.
    batchCreate: function () {
        var U = IntuneImagingUtil, B = IntuneImagingBatch, p = this.p;
        U.requireRole('tech');
        var b = p.jsonBody(), list = U.isArray(b.devices) ? b.devices : null, ch = U.isObject(b.choices) ? b.choices : {};
        if (!list || !list.length) U.fail(400, 'bad_request', 'Add at least one device.');
        if (list.length > B.MAX_DEVICES) U.fail(400, 'too_many', 'This batch has ' + list.length + ' devices. ' + B.LIMIT_TEXT + ' Split it into batches of 100 or fewer.',
            null, { limit: B.MAX_DEVICES, count: list.length });
        var days = b.days === undefined || b.days === null || b.days === '' ? B.DEFAULT_DAYS : Number(b.days);
        if (!(days % 1 === 0 && days >= 1 && days <= B.MAX_DAYS)) U.fail(400, 'bad_request', 'The window is 1 to 7 days (3 by default).');
        var name = String(b.name || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').slice(0, 100);
        var draft = null;
        if (b.draftId) {
            draft = new GlideRecord(U.TABLES.batch);
            if (!U.isSysId(String(b.draftId)) || !draft.get(String(b.draftId)) || draft.getValue('u_state') !== 'draft' || draft.getValue('u_responsible') !== gs.getUserID()) draft = null;
        }
        var has = function (o, k) { return o.hasOwnProperty(k) && o[k] !== undefined; };
        var preps = [], problems = [], seen = {}, wipeOf = {}, cmdbSerials = [], i;
        for (i = 0; i < list.length; i++) {
            var d = U.isObject(list[i]) ? list[i] : { serial: list[i] };
            var serial = String(U.serialFromScan(d.serial) || '').replace(/^\s+|\s+$/g, '').toUpperCase();
            if (serial && !seen[serial]) cmdbSerials.push(serial);
            if (seen[serial]) { problems.push({ serial: serial, code: 'repeat', message: serial + ' is in the list twice.' }); continue; }
            seen[serial] = true;
            var one = { serial: serial, sequence: has(d, 'sequence') && d.sequence ? d.sequence : ch.sequence, software: has(d, 'software') ? d.software : ch.software,
                site: has(d, 'site') && d.site ? d.site : ch.site, owner: has(d, 'owner') ? d.owner : ch.owner, ticket: has(d, 'ticket') ? d.ticket : ch.ticket };
            try {
                // Wipe and Retire (and repairs) stay on One Device: checked before prepareAssign, which would ask for the typed serial.
                var seq = p.findSequence(one.sequence), lab = p.isLab(serial), wk = seq.getUniqueValue() + (lab ? ':lab' : '');
                if (wipeOf[wk] === undefined) {
                    var v = p.planner.versionFor(seq, lab);
                    wipeOf[wk] = IntuneImagingPlan.isRepair(v) || IntuneImagingPlan.isWipe(U.parseJson(v.getValue('u_steps'), []) || []);
                }
                if (wipeOf[wk]) U.fail(400, 'no_wipe', seq.getValue('u_name') + ' is a wipe or a repair. It stays on One Device and cannot be in a batch.');
                var prep = p.prepareAssign(one);
                prep.resolve = String(d.resolve || '');
                prep.open = p.openJobsOn(prep.serial).length ? p.openJobsCheck(prep.serial, null) : null;
                if (prep.open && prep.resolve !== 'replace') U.fail(409, 'open_job', prep.serial + ' has an open job, ' + prep.open.info.number + '. Pick Start Over or take it out of the batch.');
                var waiting = p.findAssignment(prep.serial);
                if (waiting && prep.resolve !== 'move' && prep.resolve !== 'replace') U.fail(409, 'scheduled', prep.serial + ' is already scheduled (' + waiting.job.getValue('u_number') + '). Pick Move It Here or take it out of the batch.');
                preps.push(prep);
            } catch (e) {
                if (!U.isError(e)) throw e;
                problems.push({ serial: serial || String(d.serial || ''), code: e.code, message: e.message });
            }
        }
        var cmdb = this.cmdbOf(cmdbSerials);
        for (i = 0; i < preps.length; i++) {
            var c = cmdb[preps[i].serial];
            if (c && c.maker && !preps[i].lab && !/lenovo|dell/i.test(c.maker)) problems.push({ serial: preps[i].serial, code: 'other_maker', message: 'The CMDB lists ' + preps[i].serial + ' as ' + c.maker + '. Nimbus images Lenovo and Dell only.' });
        }
        if (problems.length) U.fail(409, 'batch_problems', problems.length === 1 ? problems[0].message : problems.length + ' devices need a look before the batch can start. Nothing was saved.', null, { problems: problems });

        var g = draft || new GlideRecord(U.TABLES.batch);
        if (!draft) g.initialize();
        var closes = U.later(days * 86400), me = gs.getUserDisplayName();
        var src = U.isObject(b.source) ? b.source : {};
        var srcText = draft ? String(draft.getValue('u_source') || '') : src.kind === 'csv' ? 'CSV file ' + String(src.fileName || '').slice(0, 120) : 'Serials typed or pasted';
        g.setValue('u_state', 'open');
        g.setValue('u_name', name || ((preps[0].site && preps[0].site.code) || 'Batch') + ', ' + String(new GlideDateTime().getDisplayValue()).slice(0, 10));
        g.setValue('u_responsible', gs.getUserID());
        g.setValue('u_opens', new GlideDateTime().getValue());
        g.setValue('u_closes', closes.getValue());
        g.setValue('u_days', days);
        g.setValue('u_count', preps.length);
        g.setValue('u_source', srcText);
        g.setValue('u_left_out', Math.max(0, parseInt(src.leftOut, 10) || 0));
        g.setValue('u_choices', JSON.stringify({ sequence: ch.sequence || null, software: ch.software || null, site: ch.site || null, owner: ch.owner || null, ticket: ch.ticket || null,
            ownValues: this.ownCount(list) }).slice(0, 8000));
        var batchId = draft ? (g.update(), g.getUniqueValue()) : g.insert();
        g = new GlideRecord(U.TABLES.batch);
        g.get(batchId);
        var number = String(g.getValue('u_number'));
        var made = [], failed = [];
        for (i = 0; i < preps.length; i++) {
            try {
                var res = p.commitAssign(preps[i], { id: batchId, number: number, index: i + 1, total: preps.length, closes: closes });
                if (preps[i].open) {
                    var nj = p.findJob(res.jobId);
                    p.replaceOpenJobs(preps[i].open, nj, me + ' in batch ' + number);
                }
                made.push(res.jobNumber);
            } catch (ce) {
                failed.push(preps[i].serial + ': ' + (U.isError(ce) ? ce.message : String(ce && ce.message ? ce.message : ce)));
            }
        }
        this.log(g, 'Started by ' + me + ' with ' + made.length + ' devices, under their name and their responsibility. Closes by itself on ' +
            String(closes.getValue()).slice(0, 16) + ' UTC. ' + srcText + '.' + (failed.length ? ' Not saved: ' + failed.join('; ') : ''));
        if (failed.length) { g.setValue('u_count', made.length); g.update(); }
        gs.info('Nimbus Bulk Imaging: ' + me + ' started batch ' + number + ' with ' + made.length + ' devices (closes ' + closes.getValue() + ' UTC).');
        return { status: 201, body: this.view(g, failed) };
    },
    ownCount: function (list) {
        var n = 0;
        for (var i = 0; i < list.length; i++) {
            var d = list[i];
            if (IntuneImagingUtil.isObject(d) && (d.sequence || d.software !== undefined || d.site || d.owner !== undefined || d.ticket !== undefined)) n++;
        }
        return n;
    },

    // GET /v1/tech/batches?mine=1: the newest 30 batches (yours only with mine=1).
    batchList: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        var g = new GlideRecord(U.TABLES.batch), out = [];
        g.addQuery('u_state', '!=', 'draft');
        if (this.ctx.query.mine === '1') g.addQuery('u_responsible', gs.getUserID());
        g.orderByDesc('sys_created_on');
        g.setLimit(30);
        g.query();
        while (g.next()) {
            this.sweep(g);
            out.push({ id: g.getUniqueValue(), number: String(g.getValue('u_number')), name: String(g.getValue('u_name') || ''), state: String(g.getValue('u_state')),
                responsible: String(g.u_responsible.getDisplayValue() || ''), mine: g.getValue('u_responsible') === gs.getUserID(),
                count: parseInt(g.getValue('u_count'), 10) || 0, created: U.iso(g.getValue('sys_created_on')), closes: U.iso(g.getValue('u_closes')) });
        }
        return { status: 200, body: { batches: out, limit: IntuneImagingBatch.MAX_DEVICES } };
    },

    // GET /v1/tech/batches/{batchId}: the batch and each device's state, step and percent.
    batchGet: function () {
        IntuneImagingUtil.requireRole('tech');
        var g = this.findBatch(this.ctx.params.batchId);
        this.sweep(g);
        return { status: 200, body: this.view(g, null) };
    },

    // POST /v1/tech/batches/{batchId}/cancel { stopRunning }: every device that has not started will not start; with stopRunning the
    // devices imaging now stop too. The technician who started the batch, or a Nimbus Admin.
    batchCancel: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        var g = this.findBatch(this.ctx.params.batchId), b = this.p.jsonBody(), stop = b.stopRunning === true, me = gs.getUserDisplayName();
        this.mayChange(g);
        if (g.getValue('u_state') === 'cancelled') U.fail(409, 'conflict', 'This batch is already cancelled.');
        var jobs = this.jobsOf(g), waiting = 0, stopped = 0, left = 0;
        for (var i = 0; i < jobs.length; i++) {
            var j = jobs[i], st = String(j.getValue('u_state'));
            if (st === 'scheduled') { this.endJob(j, 'Cancelled with batch ' + g.getValue('u_number') + ' by ' + me + ', before the device started', false); waiting++; }
            else if (this.p.LIVE_STATES.indexOf(st) >= 0) {
                if (stop) { this.endJob(j, 'Stopped with batch ' + g.getValue('u_number') + ' by ' + me + ' while imaging', true); stopped++; } else left++;
            }
        }
        g.setValue('u_state', 'cancelled');
        g.setValue('u_cancelled_by', gs.getUserID());
        g.setValue('u_cancelled_on', new GlideDateTime().getValue());
        g.update();
        var D = IntuneImagingBatch.devices;
        this.log(g, 'Cancelled by ' + me + ': ' + D(waiting) + ' not started will not start' + (stop ? ', ' + D(stopped) + ' imaging stopped' : left ? ', ' + D(left) + ' imaging will finish' : '') + '.');
        gs.info('Nimbus Bulk Imaging: ' + me + ' cancelled batch ' + g.getValue('u_number') + ' (' + waiting + ' waiting, ' + stopped + ' stopped).');
        return { status: 200, body: this.view(g, null) };
    },

    // POST /v1/tech/batches/{batchId}/jobs/{jobId}/cancel: one device. Not started: it will not start. Imaging or Needs Attention:
    // it stops at its step. The rest of the batch carries on.
    batchCancelOne: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        var g = this.findBatch(this.ctx.params.batchId), me = gs.getUserDisplayName();
        this.mayChange(g);
        var j = this.p.findJob(this.ctx.params.jobId);
        if (String(j.getValue('u_batch')) !== g.getUniqueValue()) U.fail(404, 'not_found', 'That job is not in this batch.');
        var st = String(j.getValue('u_state'));
        if (st === 'scheduled') this.endJob(j, 'Cancelled by ' + me + ' from batch ' + g.getValue('u_number') + ', before the device started', false);
        else if (this.p.LIVE_STATES.indexOf(st) >= 0) this.endJob(j, 'Stopped by ' + me + ' from batch ' + g.getValue('u_number') + ' at its current step', true);
        else U.fail(409, 'conflict', 'This device\'s job is over already (' + String(j.u_state.getDisplayValue() || st) + ').');
        this.log(g, me + ' cancelled ' + j.getValue('u_number') + ' (' + j.getValue('u_serial') + ').');
        gs.info('Nimbus Bulk Imaging: ' + me + ' cancelled ' + j.getValue('u_number') + ' in batch ' + g.getValue('u_number') + '.');
        return { status: 200, body: this.view(g, null) };
    },

    // ================= internals =================
    findBatch: function (ref) {
        var U = IntuneImagingUtil, r = String(ref || ''), g = new GlideRecord(U.TABLES.batch);
        if (U.isSysId(r) && g.get(r) && g.getValue('u_state') !== 'draft') return g;
        g = new GlideRecord(U.TABLES.batch);
        g.addQuery('u_number', r.toUpperCase());
        g.addQuery('u_state', '!=', 'draft');
        g.setLimit(1);
        g.query();
        if (!g.next()) U.fail(404, 'not_found', 'No such batch');
        return g;
    },
    mayChange: function (g) {
        if (g.getValue('u_responsible') === gs.getUserID() || IntuneImagingUtil.isNimbusAdmin()) return;
        IntuneImagingUtil.fail(403, 'forbidden', 'This batch is under ' + (g.u_responsible.getDisplayValue() || 'another technician') + '\'s name. Only they or a Nimbus Admin can cancel it.');
    },
    // The batch's jobs, newest per place (a device claimed at its code screen has a newer job in the same place), in order.
    jobsOf: function (g) {
        var U = IntuneImagingUtil, j = new GlideRecord(U.TABLES.job), byIdx = {}, idx = [];
        j.addQuery('u_batch', g.getUniqueValue());
        j.orderByDesc('sys_created_on');
        j.setLimit(400);
        j.query();
        while (j.next()) {
            var k = parseInt(j.getValue('u_batch_index'), 10) || 0;
            if (byIdx[k]) continue;
            var r = new GlideRecord(U.TABLES.job);
            r.get(j.getUniqueValue());
            byIdx[k] = r;
            idx.push(k);
        }
        idx.sort(function (a, b) { return a - b; });
        var out = [];
        for (var i = 0; i < idx.length; i++) out.push(byIdx[idx[i]]);
        return out;
    },
    // Ends one job of the batch: its assignment ends, the job is Cancelled, and a device that is imaging hears "cancelled" at its next
    // word (its token lives one more hour for that). The timeline and facts.cancelled say who and why.
    endJob: function (j, why, running) {
        var U = IntuneImagingUtil, now = new GlideDateTime(), f = U.parseJson(j.getValue('u_facts'), {}) || {};
        var a = new GlideRecord(U.TABLES.assignment);
        a.addQuery('u_job', j.getUniqueValue());
        a.addQuery('u_state', 'active');
        a.query();
        while (a.next()) { a.setValue('u_state', 'cancelled'); a.update(); }
        f.cancelled = { where: 'servicenow', screen: 'batch', kind: running ? 'batch_stop' : 'batch', by: gs.getUserDisplayName(), at: U.iso(String(now.getValue())), message: why };
        j.setValue('u_facts', JSON.stringify(f));
        j.setValue('u_state', 'cancelled');
        j.setValue('u_control', 'none');
        j.setValue('u_last_message', why);
        if (running) { j.setValue('u_finished', now.getValue()); this.p.shortenToken(j, 3600); } else j.setValue('u_token_hash', '');
        j.update();
        this.p.serverEvent(j, why + '.');
    },
    // A batch past its window is closed: the devices still waiting will not start (their assignments expire and their jobs end).
    sweep: function (g) {
        var U = IntuneImagingUtil;
        if (g.getValue('u_state') !== 'open' || !U.isPast(g.getValue('u_closes'))) return;
        var jobs = this.jobsOf(g), n = 0;
        for (var i = 0; i < jobs.length; i++) {
            if (String(jobs[i].getValue('u_state')) !== 'scheduled') continue;
            var a = new GlideRecord(U.TABLES.assignment);
            a.addQuery('u_job', jobs[i].getUniqueValue());
            a.addQuery('u_state', 'active');
            a.query();
            while (a.next()) { a.setValue('u_state', 'expired'); a.update(); }
            this.p.cancelJob(jobs[i].getUniqueValue(), 'The batch window closed before the device booted into Nimbus');
            n++;
        }
        g.setValue('u_state', 'closed');
        g.update();
        this.log(g, 'The window closed by itself' + (n ? ': ' + IntuneImagingBatch.devices(n) + ' that had not started will not start.' : '.'));
    },
    line: function (text) {
        return String(IntuneImagingUtil.iso(new GlideDateTime()) || '').replace('T', ' ').slice(0, 16) + ' UTC: ' + text;
    },
    log: function (g, text) {
        var old = String(g.getValue('u_log') || '');
        g.setValue('u_log', (this.line(text) + (old ? '\n' + old : '')).slice(0, 4000));
        g.update();
    },
    group: function (st) {
        if (st === 'scheduled') return 'wait';
        if (st === 'needs_attention') return 'att';
        if (st === 'ready' || st === 'closed') return 'ready';
        if (st === 'cancelled' || st === 'rolled_back') return 'cx';
        return 'img';
    },
    // The live page's view of a batch.
    view: function (g, failed) {
        var U = IntuneImagingUtil, jobs = this.jobsOf(g), devices = [], counts = { wait: 0, img: 0, ready: 0, att: 0, cx: 0 };
        for (var i = 0; i < jobs.length; i++) {
            var j = jobs[i], st = String(j.getValue('u_state')), gr = this.group(st), facts = U.parseJson(j.getValue('u_facts'), {}) || {}, step = '';
            counts[gr]++;
            if (gr === 'img' || gr === 'att') { try { var sn = this.p.jobStepNow(j); step = sn.name || ''; } catch (se) { step = ''; } }
            devices.push({ index: parseInt(j.getValue('u_batch_index'), 10) || 0, jobId: j.getUniqueValue(), jobNumber: String(j.getValue('u_number')),
                serial: String(j.getValue('u_serial')), deviceName: String(j.getValue('u_device_name') || ''), state: st, stateText: String(j.u_state.getDisplayValue() || st), group: gr,
                percent: parseInt(j.getValue('u_percent'), 10) || 0, step: step, message: String(j.getValue('u_last_message') || ''),
                model: String(j.getValue('u_model') || ''), maker: String(j.getValue('u_manufacturer') || ''), sequence: String(j.u_sequence.getDisplayValue() || ''),
                site: String(j.getValue('u_site_code') || ''), owner: String(j.u_owner.getDisplayValue() || ''), ticket: String(j.getValue('u_ticket') || ''),
                software: IntuneImagingStart.softwareText(facts.software || null) || 'No software', cancelled: facts.cancelled || null });
        }
        var ch = U.parseJson(g.getValue('u_choices'), {}) || {};
        return { id: g.getUniqueValue(), number: String(g.getValue('u_number')), name: String(g.getValue('u_name') || ''), state: String(g.getValue('u_state')),
            responsible: String(g.u_responsible.getDisplayValue() || ''), mine: g.getValue('u_responsible') === gs.getUserID(),
            canCancel: g.getValue('u_responsible') === gs.getUserID() || U.isNimbusAdmin(),
            opens: U.iso(g.getValue('u_opens')), closes: U.iso(g.getValue('u_closes')), days: parseInt(g.getValue('u_days'), 10) || 0,
            count: parseInt(g.getValue('u_count'), 10) || devices.length, leftOut: parseInt(g.getValue('u_left_out'), 10) || 0, source: String(g.getValue('u_source') || ''),
            ownValues: ch.ownValues || 0, cancelledBy: String(g.u_cancelled_by.getDisplayValue() || ''), cancelledOn: U.iso(g.getValue('u_cancelled_on')),
            log: String(g.getValue('u_log') || '').split('\n').filter(function (x) { return x !== ''; }).slice(0, 30),
            limit: IntuneImagingBatch.MAX_DEVICES, counts: counts, devices: devices, notSaved: failed && failed.length ? failed : null };
    },

    type: 'IntuneImagingBatch'
};

// (81) What a batch job's device shows (the hello's assignment.batch, the menu's scheduledJob.batch, menuStart's assignment.batch):
// { id, number, index, total, text: "Batch for a technician: device N of M", responsible } or null. Never fails a hello.
IntuneImagingBatch.deviceInfo = function (job) {
    try {
        if (!job || !job.getValue('u_batch')) return null;
        var g = new GlideRecord(IntuneImagingUtil.TABLES.batch);
        if (!g.get(job.getValue('u_batch'))) return null;
        var n = parseInt(job.getValue('u_batch_index'), 10) || 0, m = parseInt(g.getValue('u_count'), 10) || 0;
        return { id: g.getUniqueValue(), number: String(g.getValue('u_number') || ''), index: n, total: m,
            text: 'Batch for a technician: device ' + n + ' of ' + m, responsible: String(g.u_responsible.getDisplayValue() || '') };
    } catch (e) {
        gs.warn('Nimbus: batch info for the device failed: ' + (e && e.message ? e.message : e));
        return null;
    }
};
