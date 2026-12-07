/**
 * Nimbus task sequence builder API (Imaging > Task sequences). Sequence Builders (and Nimbus
 * Admins) create task sequences, edit Draft versions, and submit them; only a Nimbus Admin approves
 * or retires a version (also enforced by the business rule roleLimits.js; approved versions are
 * frozen for everyone). Approving makes the version the sequence's current one, which is what the
 * device menu, claims and assignments run. Steps are validated against the engine's step types
 * (docs/03-api-contract.md); secrets are only ever names of Nimbus credentials released to devices.
 * Source of truth: servicenow/script_includes/IntuneImagingBuilder.js.
 */
var IntuneImagingBuilder = Class.create();
IntuneImagingBuilder.prototype = {
    // Engine 0.6.0 step types: where each may run. any = boot image or first boot.
    TYPES: {
        'facts': 'any', 'partition': 'winpe', 'windows-apply': 'winpe', 'drivers': 'any', 'bios-settings': 'winpe',
        'provisioning-package': 'winpe', 'unattend': 'winpe', 'stage-firstboot': 'winpe', 'restart': 'any',
        'local-admin': 'firstboot', 'branding': 'firstboot', 'sign-in-screen': 'firstboot', 'gate': 'firstboot',
        'registry': 'any', 'run-script': 'any', 'appx-remove': 'any', 'wait': 'any', 'secret-check': 'any', 'log-upload': 'any',
        'offline-domain-join': 'winpe', 'oem-updates': 'firstboot', 'windows-update': 'firstboot', 'office-install': 'firstboot', 'intune-app': 'firstboot', 'secure-client': 'firstboot',
        'user-capture': 'winpe', 'user-restore': 'firstboot', 'secure-erase': 'winpe', 'power-off': 'any', 'custom': 'any',
        'dashboard': 'firstboot',
        // (42) Enrollment repair from the boot menu (docs/17): only in a repair version (u_repair), never anywhere else.
        'repair-offline': 'winpe', 'repair-online': 'firstboot'
    },
    // (42) A repair version (u_repair true) holds only these step types, in this order: repair-offline, restart, repair-online,
    // log-upload. repair-offline and repair-online are each there once and on. Nothing that erases or installs.
    REPAIR_ORDER: ['repair-offline', 'restart', 'repair-online', 'log-upload'],
    REPAIR_ONLY: ['repair-offline', 'repair-online'],
    // Step types the Builder knows but the engine does not run yet: allowed only while turned off.
    PLANNED: { 'oem-updates': 'Drivers, BIOS and firmware updates from the maker\'s tool need the next engine release; keep the step turned off for now.',
        'user-capture': 'Keeping the user\'s files is coming for Hybrid (domain joined) sequences only; keep the step turned off for now.',
        'user-restore': 'Keeping the user\'s files is coming for Hybrid (domain joined) sequences only; keep the step turned off for now.' },
    TESTS: ['in', 'equals', 'notEquals', 'match', 'exists'],

    initialize: function (ctx) {
        this.ctx = ctx || { params: {}, query: {} };
        this.p = new IntuneImagingProcessor(this.ctx);
    },

    // Step types the engine cannot run yet, with why: PLANNED, plus intune-app until the Current engine's release lists
    // 'intune-app' in its features (engine.json), so the step turns on by itself when that engine is published.
    planned: function () {
        var out = {}, k;
        for (k in this.PLANNED) if (this.PLANNED.hasOwnProperty(k)) out[k] = this.PLANNED[k];
        var plan = new IntuneImagingPlan(), cur = plan.engineMedia('');
        var feats = cur ? plan.engineFeatures(String(cur.getValue('u_version'))) : [];
        if (feats.indexOf('intune-app') < 0) out['intune-app'] = 'Installing an Intune app needs the next engine release; keep the step turned off for now.';
        // Cisco Secure Client the same way: on by itself once the Current engine lists 'secure-client'.
        if (feats.indexOf('secure-client') < 0) out['secure-client'] = 'The Cisco Secure Client step needs the next engine release; keep the step turned off for now.';
        // Its connect screen for the first sign-in away from the office: on once the Current engine lists 'first-sign-in-connect'.
        if (feats.indexOf('first-sign-in-connect') < 0) out['secure-client:connect'] = 'The connect screen needs the next engine release; a step that uses it can only be saved turned off for now.';
        return out;
    },
    // How a Cisco Secure Client step helps the first sign-in away from the office: connect (the connect screen, default),
    // start-before-logon or off. Steps saved before firstSignIn existed: startBeforeLogon off is off, anything else connect.
    firstSignInOf: function (p) {
        p = p || {};
        if (p.firstSignIn === 'connect' || p.firstSignIn === 'start-before-logon' || p.firstSignIn === 'off') return p.firstSignIn;
        return p.startBeforeLogon === 'off' ? 'off' : 'connect';
    },
    // Whether a Content Library id is a published, live file of this kind.
    libraryKind: function (id, kind) {
        var r = new GlideRecord(IntuneImagingUtil.TABLES.media);
        return !!(r.get(id) && String(r.getValue('u_type')) === kind && r.getValue('u_path') && r.getValue('u_state') !== 'retired');
    },
    // The version an admin gave an Installer (MSI) in the Content Library, or ''.
    libraryVersion: function (id) {
        var r = new GlideRecord(IntuneImagingUtil.TABLES.media);
        if (!r.get(id)) return '';
        var d = IntuneImagingUtil.parseJson(r.getValue('u_details'), {}) || {};
        return typeof d.productVersion === 'string' ? d.productVersion : '';
    },

    // GET /v1/sequences
    seqList: function () {
        var U = IntuneImagingUtil, T = U.TABLES;
        U.requireRole('builder');
        var usage = this.usage();
        var out = [];
        var s = new GlideRecord(T.sequence);
        s.orderBy('u_order');
        s.orderBy('u_name');
        s.query();
        while (s.next()) {
            var id = s.getUniqueValue(), latest = this.latestVersion(id), cur = null;
            if (s.getValue('u_current_version')) { cur = new GlideRecord(T.version); if (!cur.get(s.getValue('u_current_version'))) cur = null; }
            var u = usage[id] || { jobs: 0, ready: 0, failed: 0, last: null };
            out.push({ id: id, name: String(s.getValue('u_name')), description: String(s.getValue('u_description') || ''), finish: String(s.getValue('u_finish') || 'entra'),
                active: this.flag(s.getValue('u_active')), lab: this.flag(s.getValue('u_lab')), menu: s.getValue('u_menu') === null ? true : this.flag(s.getValue('u_menu')),
                models: String(s.getValue('u_models') || ''), minutes: parseInt(s.getValue('u_minutes'), 10) || null,
                current: cur ? { id: cur.getUniqueValue(), version: parseInt(cur.getValue('u_version'), 10), state: String(cur.getValue('u_state')), windows: String(cur.getValue('u_windows_release') || ''), repair: this.flag(cur.getValue('u_repair')),
                    wipe: IntuneImagingPlan.isWipe(U.parseJson(cur.getValue('u_steps'), []) || []) } : null, order: parseInt(s.getValue('u_order'), 10) || 100,
                latest: latest ? { id: latest.getUniqueValue(), version: parseInt(latest.getValue('u_version'), 10), state: String(latest.getValue('u_state')) } : null,
                jobs30: u.jobs, ready30: u.ready, failed30: u.failed, lastUsed: u.last, updated: U.iso(s.getValue('sys_updated_on')) });
        }
        return { status: 200, body: { sequences: out, canApprove: U.isNimbusAdmin() } };
    },

    // GET /v1/sequences/{id}?version=<sys_id>
    seqGet: function () {
        var U = IntuneImagingUtil, T = U.TABLES;
        U.requireRole('builder');
        var s = this.sequenceRow(this.ctx.params.id);
        var versions = [], pick = String(this.ctx.query.version || ''), chosen = null;
        var v = new GlideRecord(T.version);
        v.addQuery('u_sequence', s.getUniqueValue());
        v.orderByDesc('u_version');
        v.query();
        while (v.next()) {
            versions.push({ id: v.getUniqueValue(), version: parseInt(v.getValue('u_version'), 10), state: String(v.getValue('u_state')),
                stateLabel: String(v.u_state.getDisplayValue()), notes: String(v.getValue('u_notes') || ''),
                approvedBy: String(v.u_approved_by.getDisplayValue() || ''), approvedOn: U.iso(v.getValue('u_approved_on')),
                updatedBy: String(v.getValue('sys_updated_by') || ''), updated: U.iso(v.getValue('sys_updated_on')), current: v.getUniqueValue() === s.getValue('u_current_version') });
        }
        if (!pick) {
            for (var i = 0; i < versions.length && !pick; i++) if (versions[i].state === 'draft' || versions[i].state === 'awaiting_approval') pick = versions[i].id;
            if (!pick && s.getValue('u_current_version')) pick = String(s.getValue('u_current_version'));
            if (!pick && versions.length) pick = versions[0].id;
        }
        if (pick) chosen = this.versionBody(pick, s);
        if (chosen) chosen.proof = this.stepProof(chosen.steps, s.getUniqueValue());
        var base = s.getValue('u_current_version') && s.getValue('u_current_version') !== pick ? this.versionBody(String(s.getValue('u_current_version')), s) : null;
        return { status: 200, body: { sequence: this.sequenceBody(s), versions: versions, version: chosen, base: base,
            windows: this.windowsReleases(), secrets: this.secretNames(), planned: this.planned(), canApprove: U.isNimbusAdmin(), usage: this.usage()[s.getUniqueValue()] || null, modelsUsed: this.modelsUsed(s.getUniqueValue()), dashboards: IntuneImagingDashboards.list(true),
            template: chosen && chosen.repair ? { steps: this.repairTemplate(), variables: {} } : { steps: this.template(String(s.getValue('u_finish') || 'entra')), variables: this.templateVariables(String(s.getValue('u_finish') || 'entra')) } } };
    },

    // Test proof for each step: the newest run of a step with exactly the same type, settings and condition, in any task
    // sequence (a lab copy proves the real one). A step of this sequence that ran before but has changed since is "changed".
    // Returns { byId: { stepId: { state: proven|failed|changed|untested|off, runs: [{ job, jobId, result, secs, at, sequence }],
    // medianSecs } }, proven, total }.
    stepProof: function (steps, sequenceId) {
        var U = IntuneImagingUtil, T = U.TABLES, keyOf = function (st) { return JSON.stringify({ t: st.type, p: st.params || {}, w: st.when || null }); };
        var jobs = [], j = new GlideRecord(T.job);
        j.addNotNullQuery('u_plan_snapshot');
        j.addNotNullQuery('u_started');
        j.orderByDesc('u_started');
        j.setLimit(80);
        j.query();
        while (j.next()) {
            var snap = U.parseJson(j.getValue('u_plan_snapshot'), null), keys = {};
            (snap && U.isArray(snap.steps) ? snap.steps : []).forEach(function (st) { if (st && st.id) keys[st.id] = keyOf(st); });
            jobs.push({ id: j.getUniqueValue(), number: String(j.getValue('u_number') || ''), seq: String(j.getValue('u_sequence') || ''),
                seqName: String(j.u_sequence.getDisplayValue() || ''), keys: keys });
        }
        var res = {};
        for (var c = 0; c < jobs.length; c += 40) {
            var e = new GlideRecord(T.event);
            e.addQuery('u_job', 'IN', jobs.slice(c, c + 40).map(function (x) { return x.id; }).join(','));
            e.addQuery('u_status', 'IN', 'started,succeeded,failed');
            e.addNotNullQuery('u_step');
            e.orderBy('sys_created_on');
            e.setLimit(20000);
            e.query();
            while (e.next()) {
                var k = e.getValue('u_job') + ':' + e.getValue('u_step'), at = U.msOf(e.getValue('sys_created_on')), stt = String(e.getValue('u_status'));
                if (stt === 'started') { res[k] = res[k] || {}; res[k].start = res[k].start || at; continue; }
                res[k] = res[k] || {};
                res[k].result = stt === 'succeeded' ? 'passed' : 'failed';
                res[k].at = at;
                if (res[k].start && at >= res[k].start) res[k].secs = Math.round((at - res[k].start) / 1000);
            }
        }
        var out = { byId: {}, proven: 0, total: 0 };
        (steps || []).forEach(function (st) {
            if (!st || !st.id) return;
            var key = keyOf(st), runs = [], older = [];
            jobs.forEach(function (jb) {
                for (var sid in jb.keys) {
                    if (!jb.keys.hasOwnProperty(sid)) continue;
                    var r = res[jb.id + ':' + sid];
                    if (!r || !r.result) continue;
                    var run = { job: jb.number, jobId: jb.id, result: r.result, secs: r.secs === undefined ? null : r.secs, at: U.iso(IntuneImagingBuilder.gdt(r.at)), sequence: jb.seqName };
                    if (jb.keys[sid] === key) { runs.push(run); break; }
                    if (sid === st.id && jb.seq === sequenceId) older.push(run);
                }
            });
            var secs = runs.filter(function (r2) { return r2.result === 'passed' && r2.secs !== null; }).slice(0, 10).map(function (r2) { return r2.secs; }).sort(function (x, y) { return x - y; });
            var state = st.disabled === true ? 'off' : runs.length ? (runs[0].result === 'passed' ? 'proven' : 'failed') : older.length ? 'changed' : 'untested';
            if (st.disabled !== true) { out.total++; if (state === 'proven') out.proven++; }
            out.byId[st.id] = { state: state, runs: (runs.length ? runs : older).slice(0, 5), medianSecs: secs.length ? secs[Math.floor(secs.length / 2)] : null };
        });
        return out;
    },

    // POST /v1/sequences { name, description, finish, template }. template 'repair' (42): an Enrollment Repair, its first version
    // flagged repair with the four repair steps.
    seqCreate: function () {
        var U = IntuneImagingUtil, T = U.TABLES;
        U.requireRole('builder');
        var b = this.p.jsonBody();
        var name = this.p.str(b.name, 100, 'name');
        if (!name) U.fail(400, 'bad_request', 'Give the task sequence a name');
        var dup = new GlideRecord(T.sequence);
        dup.addQuery('u_name', name);
        dup.setLimit(1);
        dup.query();
        if (dup.hasNext()) U.fail(409, 'conflict', 'A task sequence named ' + name + ' already exists');
        var finish = b.finish === 'hybrid' ? 'hybrid' : 'entra';
        var s = new GlideRecord(T.sequence);
        s.initialize();
        s.setValue('u_name', name);
        s.setValue('u_description', this.p.str(b.description, 1000, 'description'));
        s.setValue('u_finish', finish);
        s.setValue('u_active', true);
        s.setValue('u_lab', false);
        s.setValue('u_menu', true);
        s.setValue('u_order', 100);
        var sid = s.insert();
        var v = new GlideRecord(T.version);
        v.initialize();
        v.setValue('u_sequence', sid);
        v.setValue('u_version', 1);
        v.setValue('u_name', name + ' v1');
        v.setValue('u_state', 'draft');
        v.setValue('u_windows_release', '25H2');
        var rep = b.template === 'repair';
        v.setValue('u_repair', rep);
        v.setValue('u_steps', JSON.stringify(rep ? this.repairTemplate() : b.template === 'empty' ? [] : this.template(finish)));
        v.setValue('u_variables', JSON.stringify(rep || b.template === 'empty' ? {} : this.templateVariables(finish)));
        v.setValue('u_notes', 'Created in the Builder by ' + gs.getUserDisplayName());
        v.insert();
        return { status: 201, body: { id: sid } };
    },

    // POST /v1/sequences/{id} { name, description, finish, active, menu, cleanGroups, models, minutes, order, lab }
    seqUpdate: function () {
        var U = IntuneImagingUtil;
        U.requireRole('builder');
        var s = this.sequenceRow(this.ctx.params.id);
        var b = this.p.jsonBody();
        if (b.name !== undefined) { var n = this.p.str(b.name, 100, 'name'); if (!n) U.fail(400, 'bad_request', 'The name cannot be empty'); s.setValue('u_name', n); }
        if (b.description !== undefined) s.setValue('u_description', this.p.str(b.description, 1000, 'description'));
        if (b.finish !== undefined) s.setValue('u_finish', b.finish === 'hybrid' ? 'hybrid' : 'entra');
        if (b.models !== undefined) s.setValue('u_models', this.p.str(b.models, 1000, 'models'));
        if (b.minutes !== undefined) s.setValue('u_minutes', b.minutes === null || b.minutes === '' ? '' : Math.max(1, Math.min(600, parseInt(b.minutes, 10) || 0)) || '');
        if (b.order !== undefined) s.setValue('u_order', Math.max(0, Math.min(9999, parseInt(b.order, 10) || 100)));
        if (b.menu !== undefined) s.setValue('u_menu', !!b.menu);
        if (b.cleanGroups !== undefined) s.setValue('u_clean_groups', !!b.cleanGroups);
        if (b.active !== undefined) s.setValue('u_active', !!b.active);
        if (b.lab !== undefined) {
            if (!U.isNimbusAdmin() && !!b.lab !== this.flag(s.getValue('u_lab'))) U.fail(403, 'forbidden', 'Only a Nimbus Admin changes Lab only');
            s.setValue('u_lab', !!b.lab);
        }
        s.update();
        return { status: 200, body: { sequence: this.sequenceBody(s) } };
    },

    // POST /v1/sequences/{id}/versions { from }: a new Draft copied from a version (default the current one).
    seqNewVersion: function () {
        var U = IntuneImagingUtil, T = U.TABLES;
        U.requireRole('builder');
        var s = this.sequenceRow(this.ctx.params.id);
        var open = new GlideRecord(T.version);
        open.addQuery('u_sequence', s.getUniqueValue());
        open.addQuery('u_state', 'IN', 'draft,awaiting_approval');
        open.setLimit(1);
        open.query();
        if (open.next()) U.fail(409, 'conflict', 'Version ' + open.getValue('u_version') + ' is still ' + open.u_state.getDisplayValue() + '. Finish or discard it first.');
        var fromId = String(this.p.jsonBody().from || s.getValue('u_current_version') || '');
        var src = new GlideRecord(T.version);
        if (!U.isSysId(fromId) || !src.get(fromId) || src.getValue('u_sequence') !== s.getUniqueValue()) U.fail(404, 'not_found', 'No version to copy from');
        var latest = this.latestVersion(s.getUniqueValue());
        var n = (latest ? parseInt(latest.getValue('u_version'), 10) : 0) + 1;
        var v = new GlideRecord(T.version);
        v.initialize();
        v.setValue('u_sequence', s.getUniqueValue());
        v.setValue('u_version', n);
        v.setValue('u_name', String(s.getValue('u_name')) + ' v' + n);
        v.setValue('u_state', 'draft');
        var fields = ['u_steps', 'u_variables', 'u_gate', 'u_windows_release', 'u_windows_version', 'u_engine_version', 'u_repair'];
        for (var i = 0; i < fields.length; i++) v.setValue(fields[i], src.getValue(fields[i]));
        v.setValue('u_notes', 'Copied from v' + src.getValue('u_version') + ' by ' + gs.getUserDisplayName());
        var id = v.insert();
        return { status: 201, body: { id: id, version: n } };
    },

    // POST /v1/versions/{id} { steps, variables, windowsRelease, notes, gate }: Draft only.
    seqSaveVersion: function () {
        var U = IntuneImagingUtil;
        U.requireRole('builder');
        var v = this.versionRow(this.ctx.params.id);
        if (v.getValue('u_state') !== 'draft') U.fail(409, 'conflict', 'Only a Draft version can change. Make a new version, or move this one back to Draft.');
        var b = this.p.jsonBody();
        var problems = [];
        // (42) repair: true makes the version an Enrollment Repair (docs/17); its steps are checked by the repair rules, so a change of
        // the flag checks the saved steps again.
        if (b.repair !== undefined) {
            if (typeof b.repair !== 'boolean') U.fail(400, 'bad_request', 'repair is true or false');
            v.setValue('u_repair', b.repair);
        }
        this._repair = this.flag(v.getValue('u_repair'));
        if (b.steps !== undefined || b.repair !== undefined) {
            this._lab = this.flag(this.sequenceRow(v.getValue('u_sequence')).getValue('u_lab'));
            var steps = this.checkSteps(b.steps !== undefined ? b.steps : (U.parseJson(v.getValue('u_steps'), []) || []), problems);
            if (problems.length) U.fail(400, 'bad_steps', problems.join(' '));
            v.setValue('u_steps', JSON.stringify(steps));
        }
        if (b.variables !== undefined) v.setValue('u_variables', JSON.stringify(this.p.jobVariables(b.variables)));
        if (b.windowsRelease !== undefined) {
            var rel = this.p.str(b.windowsRelease, 20, 'windowsRelease');
            // Windows 11 releases are 25H2; Windows 10 releases carry W10 first (W10 22H2), as in the Windows versions table.
            // W11 and W10 ask for the newest approved build of any Windows 11 (or 10) release.
            if (rel && !/^((W10 )?\d{2}H\d|W11|W10)$/i.test(rel)) U.fail(400, 'bad_request', 'Windows release looks like 25H2, W10 22H2 for Windows 10, or W11 for the newest Windows 11');
            v.setValue('u_windows_release', rel.toUpperCase());
        }
        if (b.gate !== undefined) {
            if (b.gate !== null && !U.isArray(b.gate)) U.fail(400, 'bad_request', 'gate must be a list or null');
            v.setValue('u_gate', b.gate === null ? '' : JSON.stringify(b.gate));
        }
        if (b.notes !== undefined) v.setValue('u_notes', this.p.str(b.notes, 1000, 'notes'));
        // (47d) A Lab only sequence's version can pin its own engine (an Available or Current engine row), so a new engine
        // reaches Ready on a lab VM before it goes Current. Empty or null clears the pin on any sequence.
        if (b.engineVersion !== undefined) {
            var ev = b.engineVersion === null ? '' : this.p.str(b.engineVersion, 40, 'engineVersion');
            if (ev) {
                if (!this.flag(this.sequenceRow(v.getValue('u_sequence')).getValue('u_lab'))) U.fail(400, 'bad_request', 'Only a Lab only task sequence can pin an engine version.');
                var em = new GlideRecord(U.TABLES.media);
                em.addQuery('u_type', 'engine');
                em.addQuery('u_version', ev);
                em.addQuery('u_state', 'IN', 'available,current');
                em.setLimit(1);
                em.query();
                if (!em.next()) U.fail(400, 'bad_request', 'Engine ' + ev + ' is not an Available or Current engine. Pick an engine that is not retired.');
            }
            v.setValue('u_engine_version', ev);
        }
        v.update();
        return { status: 200, body: { version: this.versionBody(v.getUniqueValue(), null) } };
    },

    // POST /v1/versions/{id}/state { state, notes }: submit, back to draft, approve, retire.
    seqVersionState: function () {
        var U = IntuneImagingUtil, T = U.TABLES;
        U.requireRole('builder');
        var v = this.versionRow(this.ctx.params.id);
        var b = this.p.jsonBody();
        var to = String(b.state || ''), from = String(v.getValue('u_state'));
        var admin = U.isNimbusAdmin();
        if ((to === 'approved' || to === 'retired') && !admin) U.fail(403, 'forbidden', 'Only a Nimbus Admin approves or retires a version');
        var ok = { draft: ['awaiting_approval', 'retired'], awaiting_approval: ['draft', 'approved', 'retired'], approved: ['retired'], retired: [] };
        if (!ok[from] || ok[from].indexOf(to) < 0) U.fail(409, 'conflict', 'A ' + v.u_state.getDisplayValue() + ' version cannot become ' + to);
        if (to === 'awaiting_approval' || to === 'approved') {
            var problems = [];
            this._lab = this.flag(this.sequenceRow(v.getValue('u_sequence')).getValue('u_lab'));
            this._repair = this.flag(v.getValue('u_repair'));
            this.checkSteps(U.parseJson(v.getValue('u_steps'), []), problems);
            if (!problems.length && !U.parseJson(v.getValue('u_steps'), []).length) problems.push('The version has no steps.');
            if (!this._lab && v.getValue('u_engine_version')) problems.push('Only a Lab only task sequence can pin an engine version. Clear the engine pin first.');
            // (79) A dashboard display is a kiosk that signs in as an Entra service account and is managed by Intune only: never Hybrid.
            if (String(this.sequenceRow(v.getValue('u_sequence')).getValue('u_finish') || 'entra') === 'hybrid' && (U.parseJson(v.getValue('u_steps'), []) || []).some(function (st) { return st && st.type === 'dashboard' && st.disabled !== true; }))
                problems.push('A dashboard display finishes as Entra only (Intune): it signs in as a Microsoft 365 service account. This task sequence finishes Hybrid. Change Finishes as to Entra only, or turn the Dashboard display step off.');
            if (problems.length) U.fail(400, 'bad_steps', problems.join(' '));
        }
        var s = this.sequenceRow(v.getValue('u_sequence'));
        if (to === 'retired' && s.getValue('u_current_version') === v.getUniqueValue()) U.fail(409, 'conflict', 'This is the current version. Approve another version first, or turn the task sequence off.');
        v.setValue('u_state', to);
        if (to === 'approved') {
            v.setValue('u_approved_by', gs.getUserID());
            v.setValue('u_approved_on', new GlideDateTime().getValue());
        }
        if (b.notes) v.setValue('u_notes', this.p.str(b.notes, 1000, 'notes'));
        v.update();
        if (to === 'approved') {
            s.setValue('u_current_version', v.getUniqueValue());
            s.update();
        }
        gs.info('Nimbus task sequence ' + s.getValue('u_name') + ' v' + v.getValue('u_version') + ' set to ' + to + ' by ' + gs.getUserName());
        return { status: 200, body: { ok: true, state: to } };
    },

    // ================= internals =================
    flag: function (x) { return String(x) === '1' || String(x) === 'true'; },
    sequenceRow: function (id) {
        var s = new GlideRecord(IntuneImagingUtil.TABLES.sequence);
        if (!IntuneImagingUtil.isSysId(id) || !s.get(id)) IntuneImagingUtil.fail(404, 'not_found', 'No such task sequence');
        return s;
    },
    versionRow: function (id) {
        var v = new GlideRecord(IntuneImagingUtil.TABLES.version);
        if (!IntuneImagingUtil.isSysId(id) || !v.get(id)) IntuneImagingUtil.fail(404, 'not_found', 'No such task sequence version');
        return v;
    },
    latestVersion: function (sid) {
        var v = new GlideRecord(IntuneImagingUtil.TABLES.version);
        v.addQuery('u_sequence', sid);
        v.orderByDesc('u_version');
        v.setLimit(1);
        v.query();
        return v.next() ? v : null;
    },
    sequenceBody: function (s) {
        return { id: s.getUniqueValue(), name: String(s.getValue('u_name')), description: String(s.getValue('u_description') || ''),
            finish: String(s.getValue('u_finish') || 'entra'), active: this.flag(s.getValue('u_active')), lab: this.flag(s.getValue('u_lab')),
            menu: s.getValue('u_menu') === null ? true : this.flag(s.getValue('u_menu')), models: String(s.getValue('u_models') || ''),
            cleanGroups: !/^(0|false)$/.test(String(s.getValue('u_clean_groups'))),
            minutes: parseInt(s.getValue('u_minutes'), 10) || null, order: parseInt(s.getValue('u_order'), 10) || 100,
            currentVersion: String(s.getValue('u_current_version') || '') };
    },
    versionBody: function (id, s) {
        var U = IntuneImagingUtil;
        var v = new GlideRecord(U.TABLES.version);
        if (!v.get(id)) return null;
        return { id: v.getUniqueValue(), version: parseInt(v.getValue('u_version'), 10), state: String(v.getValue('u_state')), stateLabel: String(v.u_state.getDisplayValue()),
            steps: U.parseJson(v.getValue('u_steps'), []) || [], variables: U.parseJson(v.getValue('u_variables'), {}) || {}, gate: U.parseJson(v.getValue('u_gate'), null),
            windowsRelease: String(v.getValue('u_windows_release') || ''), windowsPinned: String(v.u_windows_version.getDisplayValue() || ''),
            engineVersion: String(v.getValue('u_engine_version') || ''), notes: String(v.getValue('u_notes') || ''), repair: this.flag(v.getValue('u_repair')),
            approvedBy: String(v.u_approved_by.getDisplayValue() || ''), approvedOn: U.iso(v.getValue('u_approved_on')),
            updatedBy: String(v.getValue('sys_updated_by') || ''), updated: U.iso(v.getValue('sys_updated_on')) };
    },
    windowsReleases: function () {
        var out = {}, list = [];
        var w = new GlideRecord(IntuneImagingUtil.TABLES.windows);
        w.query();
        while (w.next()) {
            var rel = String(w.getValue('u_release') || '').toUpperCase();
            if (!rel) continue;
            var st = String(w.getValue('u_status') || 'new');
            if (!out[rel]) out[rel] = { release: rel, approved: 0, testing: 0, other: 0 };
            if (st === 'approved') out[rel].approved++; else if (st === 'testing') out[rel].testing++; else out[rel].other++;
        }
        for (var k in out) if (out.hasOwnProperty(k)) list.push(out[k]);
        list.sort(function (a, b) { return a.release < b.release ? 1 : -1; });
        return list;
    },
    secretNames: function () {
        var out = [];
        var c = new GlideRecord(IntuneImagingUtil.TABLES.credential);
        c.addQuery('u_release_to_device', true);
        c.orderBy('u_name');
        c.query();
        while (c.next()) out.push({ name: String(c.getValue('u_name')), description: String(c.getValue('u_description') || ''), set: !!c.getValue('u_value') });
        return out;
    },
    // How many different device models real (not lab) jobs of this sequence ran on so far, from the model each job recorded.
    modelsUsed: function (sequenceId) {
        var ga = new GlideAggregate(IntuneImagingUtil.TABLES.job), n = 0;
        ga.addQuery('u_sequence', sequenceId);
        ga.addNotNullQuery('u_model');
        ga.addEncodedQuery('u_lab=false^ORu_labISEMPTY');
        ga.groupBy('u_model');
        ga.addAggregate('COUNT');
        ga.query();
        while (ga.next()) n++;
        return n;
    },
    usage: function () {
        var U = IntuneImagingUtil, out = {};
        var since = U.later(-30 * 86400).getValue();
        var ga = new GlideAggregate(U.TABLES.job);
        ga.addQuery('sys_created_on', '>=', since);
        ga.addNotNullQuery('u_sequence');
        ga.addEncodedQuery('u_lab=false^ORu_labISEMPTY');
        ga.groupBy('u_sequence');
        ga.groupBy('u_state');
        ga.addAggregate('COUNT');
        ga.addAggregate('MAX', 'sys_created_on');
        ga.query();
        while (ga.next()) {
            var sid = String(ga.getValue('u_sequence')), st = String(ga.getValue('u_state')), n = parseInt(ga.getAggregate('COUNT'), 10) || 0;
            if (!out[sid]) out[sid] = { jobs: 0, ready: 0, failed: 0, last: null };
            out[sid].jobs += n;
            if (st === 'ready' || st === 'closed') out[sid].ready += n;
            if (st === 'needs_attention' || st === 'rolled_back') out[sid].failed += n;
            var last = U.iso(ga.getAggregate('MAX', 'sys_created_on'));
            if (last && (!out[sid].last || last > out[sid].last)) out[sid].last = last;
        }
        return out;
    },
    // Problems are plain sentences for the Builder; the steps come back cleaned.
    checkSteps: function (steps, problems) {
        var U = IntuneImagingUtil;
        if (!U.isArray(steps)) { problems.push('Steps must be a list.'); return []; }
        if (steps.length > 200) problems.push('A task sequence has at most 200 steps.');
        var ids = {}, secrets = {}, out = [], seenFirst = false, staged = false, repair = this._repair === true, rank = -1, seenRepair = {};
        var known = this.secretNames(), planned = this.planned();
        for (var k = 0; k < known.length; k++) secrets[known[k].name] = true;
        for (var i = 0; i < steps.length; i++) {
            var s = steps[i], where = 'Step ' + (i + 1);
            if (!U.isObject(s)) { problems.push(where + ' is not a step.'); continue; }
            var type = String(s.type || '');
            if (!this.TYPES[type]) { problems.push(where + ' has an unknown type (' + type + ').'); continue; }
            where = 'Step ' + (i + 1) + ' (' + (s.name || type) + ')';
            if (repair) {
                var rk = this.REPAIR_ORDER.indexOf(type);
                if (rk < 0) { problems.push(where + ': a repair sequence erases and installs nothing, so it can only hold Repair in the boot image, Restart, Repair in Windows and Upload logs.'); continue; }
                if (rk < rank) problems.push(where + ' is out of order. A repair runs Repair in the boot image, Restart, Repair in Windows, then Upload logs.');
                rank = Math.max(rank, rk);
                if (this.REPAIR_ONLY.indexOf(type) >= 0) {
                    if (seenRepair[type]) problems.push(where + ' repeats a repair step; a repair sequence has it once.');
                    if (s.disabled === true) problems.push(where + ' cannot be turned off; a repair sequence needs it.');
                    seenRepair[type] = true;
                }
            } else if (this.REPAIR_ONLY.indexOf(type) >= 0) problems.push(where + ' only runs in a repair sequence (an Enrollment Repair version).');
            var id = String(s.id || '');
            if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) problems.push(where + ' needs an id of letters and digits.');
            else if (ids[id]) problems.push(where + ' repeats the id ' + id + '.');
            ids[id] = true;
            if (!s.name || String(s.name).length > 100) problems.push(where + ' needs a name up to 100 characters.');
            var phase = s.phase ? String(s.phase) : 'winpe';
            if (phase !== 'winpe' && phase !== 'firstboot') problems.push(where + ' has an unknown phase.');
            var allowed = this.TYPES[type];
            if (allowed !== 'any' && allowed !== phase) problems.push(where + ' only runs ' + (allowed === 'winpe' ? 'in the boot image' : 'at first boot') + '.');
            if (phase === 'firstboot') seenFirst = true;
            else if (seenFirst) problems.push(where + ' runs in the boot image but comes after first-boot steps.');
            // (42) Repair in the boot image arms Windows' setup hook, which runs the Windows steps before sign-in: it stages first boot.
            if (type === 'stage-firstboot' || (repair && type === 'repair-offline')) staged = true;
            if (phase === 'firstboot' && !staged) problems.push(where + ' runs at first boot, but no Stage first boot step comes before it.');
            var params = s.params === undefined ? {} : s.params;
            if (!U.isObject(params)) problems.push(where + ' has params that are not an object.');
            var names = this.secretRefs(params);
            // A domain join step's secret is the file Nimbus Server makes for the job, not a credential row.
            for (var n = 0; n < names.length; n++) if (!secrets[names[n]] && type !== 'offline-domain-join') problems.push(where + ' names the secret ' + names[n] + ', which is not a Nimbus credential sent to devices.');
            if (planned[type] && s.disabled !== true) problems.push(where + ': ' + planned[type]);
            if (type === 'secure-client' && s.disabled !== true && planned['secure-client:connect'] && this.firstSignInOf(params) === 'connect') problems.push(where + ': ' + planned['secure-client:connect']);
            // USMT moves a profile domain to domain only; Microsoft does not support it for Entra-joined devices.
            if ((type === 'user-capture' || type === 'user-restore') && s.disabled !== true && !steps.some(function (o) { return o && o.type === 'offline-domain-join' && o.disabled !== true; })) {
                problems.push(where + ': keeping the user\'s files needs a sequence that joins the domain (an Offline domain join step that is on). Microsoft\'s USMT cannot put a profile on an Entra-joined device.');
            }
            this.checkParams(type, params, where, problems);
            // The VPN must be ready before the ready check lets anyone sign in.
            if (type === 'secure-client' && s.disabled !== true && steps.slice(0, i).some(function (o) { return o && o.type === 'gate' && o.disabled !== true; })) problems.push(where + ': Cisco Secure Client must come before the Ready check.');
            if (s.when !== undefined && !this.checkWhen(s.when)) problems.push(where + ' has a condition the engine does not understand.');
            var clean = { id: id, type: type, name: String(s.name || '').slice(0, 100), params: params, continueOnError: !!s.continueOnError };
            if (s.phase === 'firstboot') clean.phase = 'firstboot';
            if (s.when !== undefined) clean.when = s.when;
            var extra = ['title', 'detail', 'done', 'weight', 'gate', 'rail', 'disabled', 'group'];
            for (var e = 0; e < extra.length; e++) if (s[extra[e]] !== undefined && s[extra[e]] !== '' && s[extra[e]] !== null) clean[extra[e]] = s[extra[e]];
            out.push(clean);
        }
        if (repair) for (var rq = 0; rq < this.REPAIR_ONLY.length; rq++) if (!seenRepair[this.REPAIR_ONLY[rq]]) problems.push('A repair sequence needs ' + (this.REPAIR_ONLY[rq] === 'repair-offline' ? 'Repair in the boot image' : 'Repair in Windows') + '.');
        if (JSON.stringify(out).length > 60000) problems.push('The steps are too large to save.');
        return out;
    },
    // Secret names in params: keys ending in secret or Secret (secret, passwordSecret, currentPasswordSecret) and secret-check name.
    secretRefs: function (o, out) {
        out = out || [];
        if (IntuneImagingUtil.isArray(o)) { for (var i = 0; i < o.length; i++) this.secretRefs(o[i], out); return out; }
        if (!IntuneImagingUtil.isObject(o)) return out;
        for (var k in o) {
            if (!o.hasOwnProperty(k)) continue;
            if (/secret$/i.test(k) && typeof o[k] === 'string' && o[k] && !/\{\{/.test(o[k])) out.push(o[k]);
            else this.secretRefs(o[k], out);
        }
        return out;
    },
    checkParams: function (type, p, where, problems) {
        var U = IntuneImagingUtil;
        if (!U.isObject(p)) return;
        // A link may be a variable ({{Name}}), filled from the task sequence or job variables at run time.
        var isVar = function (v) { return /^\{\{[A-Za-z][A-Za-z0-9_]*(\|[^}]*)?\}\}$/.test(String(v || '')); };
        var https = function (x) { return U.isObject(x) && (U.isSysId(x.content) || ((isVar(x.url) || /^https:\/\//i.test(String(x.url || ''))) && (isVar(x.sha256) || /^[0-9a-f]{64}$/i.test(String(x.sha256 || ''))))); };
        // Dashboard display (engine 0.13.98): the displays a tech picks from after every step passes, each signed in by itself.
        // Checked, never changed, so the editor saves the params exactly as they came; the device fills the defaults.
        if (type === 'dashboard') {
            var ds = p.dashboards, bool = function (v) { return v === undefined || v === true || v === false; };
            // (79) Picked from the Dashboards list by reference (dashboardIds); the job's plan carries them as they are at its start.
            // Copies in the step (dashboards) still work for versions made before the list.
            if (p.dashboardIds !== undefined) {
                var dids = p.dashboardIds, DB = IntuneImagingDashboards;
                if (U.isArray(ds) && ds.length) problems.push(where + ' has dashboards from the list and its own copies. Keep only the ones picked from the list.');
                if (!U.isArray(dids) || !dids.length) problems.push(where + ' needs at least one dashboard from the Dashboards list.');
                else if (dids.length > DB.MAX_PICKED) problems.push(where + ' picks more than ' + DB.MAX_PICKED + ' dashboards.');
                else for (var dj = 0; dj < dids.length; dj++) {
                    var dg = new GlideRecord(DB.TABLE);
                    if (!U.isSysId(String(dids[dj] || '')) || !dg.get(String(dids[dj]))) problems.push(where + ': dashboard ' + (dj + 1) + ' is not in the Dashboards list.');
                    else if (dids.indexOf(dids[dj]) !== dj) problems.push(where + ' picks ' + dg.getValue('u_name') + ' twice.');
                }
            }
            else if (!U.isArray(ds) || !ds.length) problems.push(where + ' needs at least one dashboard.');
            else if (ds.length > 500) problems.push(where + ' has more than 500 dashboards.');
            else for (var di = 0; di < ds.length; di++) {
                var d = ds[di], dw = where + ', dashboard ' + (di + 1);
                if (!U.isObject(d)) { problems.push(dw + ' is not a dashboard.'); continue; }
                if (typeof d.name !== 'string' || !d.name.replace(/\s+/g, '')) problems.push(dw + ' needs a name.');
                else if (d.name.length > 100) problems.push(dw + ' has a name over 100 characters.');
                if (!U.isArray(d.pages) || !d.pages.length) problems.push(dw + ' needs at least one page.');
                else if (d.pages.length > 50) problems.push(dw + ' has more than 50 pages.');
                else for (var pi = 0; pi < d.pages.length; pi++) {
                    if (typeof d.pages[pi] !== 'string' || !/^https:\/\/[^\s\/]+\S*$/i.test(d.pages[pi]) || d.pages[pi].length > 2000) problems.push(dw + ': page ' + (pi + 1) + ' must be a link that starts with https://.');
                }
                if (d.everySeconds !== undefined && (typeof d.everySeconds !== 'number' || d.everySeconds % 1 !== 0 || d.everySeconds < 10 || d.everySeconds > 3600)) problems.push(dw + ' must turn its pages every 10 to 3600 seconds.');
                if (!bool(d.kiosk)) problems.push(dw + ': full screen must be on or off.');
                if (!bool(d.teams)) problems.push(dw + ': opening Teams must be on or off.');
                if (d.account !== undefined && d.account !== '' && (typeof d.account !== 'string' || d.account.length > 256 || /\s/.test(d.account))) problems.push(dw + ' has an account that is not a sign-in name.');
            }
            if (!bool(p.keepHello)) problems.push(where + ': keeping the Windows Hello PIN set-up must be on or off.');
            if (p.domain !== undefined && (typeof p.domain !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9.-]{0,99}$/.test(p.domain))) problems.push(where + ' has a sign-in domain that is not a domain name, like AzureAD.');
            if (!bool(p.allowLocal) || !bool(p.createLocal)) problems.push(where + ': stand-in local accounts must be on or off.');
            else if ((p.allowLocal || p.createLocal) && !this._lab) problems.push(where + ' uses stand-in local accounts, which only a Lab only sequence may use.');
        }
        // (42) The two repair steps take no settings in docs/17 draft 1 other than an optional time limit; anything else waits for the contract.
        if (type === 'repair-offline' || type === 'repair-online') {
            for (var rpk in p) if (p.hasOwnProperty(rpk) && rpk !== 'timeoutMinutes') problems.push(where + ' has a setting it does not take (' + rpk + '). This step takes only a time limit.');
            if (p.timeoutMinutes !== undefined && !(typeof p.timeoutMinutes === 'number' && p.timeoutMinutes % 1 === 0 && p.timeoutMinutes >= 5 && p.timeoutMinutes <= 120)) problems.push(where + ' needs a time limit from 5 to 120 minutes.');
        }
        if (type === 'custom') {
            var def = new GlideRecord(U.TABLES.media);
            if (!U.isSysId(p.definition) || !def.get(p.definition) || def.getValue('u_type') !== 'step') problems.push(where + ' needs a custom step from the Step library.');
            else {
                var fd = (U.parseJson(def.getValue('u_details'), {}) || {}).fields || [], vals = U.isObject(p.values) ? p.values : {};
                for (var q = 0; q < fd.length; q++) if (fd[q].required && (vals[fd[q].key] === undefined || vals[fd[q].key] === '') && (fd[q]['default'] === undefined || fd[q]['default'] === '')) problems.push(where + ' needs ' + fd[q].label + '.');
            }
        }
        if (type === 'run-script' && !https(p.script)) problems.push(where + ' needs the script as an https URL with its SHA-256.');
        if (type === 'branding') {
            if (!p.lockScreen && !p.wallpaper) problems.push(where + ' needs a lock screen or a wallpaper.');
            if ((p.lockScreen && !https(p.lockScreen)) || (p.wallpaper && !https(p.wallpaper))) problems.push(where + ' needs each image as an https URL with its SHA-256.');
        }
        if (type === 'registry') {
            if (!U.isArray(p.values) || !p.values.length) problems.push(where + ' needs at least one registry value.');
            else for (var i = 0; i < p.values.length; i++) {
                var r = p.values[i] || {};
                if (!/^(HKLM\\SOFTWARE|HKLM\\SYSTEM|HKDU)(\\|$)/i.test(String(r.key || ''))) problems.push(where + ', value ' + (i + 1) + ': the key must start with HKLM\\SOFTWARE, HKLM\\SYSTEM or HKDU.');
                if (!r['delete'] && ['String', 'ExpandString', 'DWord', 'QWord', 'MultiString', 'Binary'].indexOf(String(r.type)) < 0) problems.push(where + ', value ' + (i + 1) + ': unknown type.');
            }
        }
        if (type === 'appx-remove' && (!U.isArray(p.packages) || !p.packages.length)) problems.push(where + ' needs at least one app to remove.');
        // Microsoft 365 Apps through the Office Deployment Tool: the configuration XML pasted in (config.content), or a link with its
        // SHA-256 or a Content Library file. It runs in the background at first boot; the ready check waits for it.
        if (type === 'office-install') {
            var oc = p.config, xml = U.isObject(oc) && typeof oc.content === 'string' && !U.isSysId(oc.content) ? oc.content : '';
            if (xml) { if (xml.length > 20000 || !/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<Configuration[\s>]/i.test(xml)) problems.push(where + ' needs an Office Deployment Tool configuration that starts with <Configuration> and is under 20,000 characters.'); }
            else if (U.isObject(oc) && U.isSysId(oc.content)) { if (!this.libraryKind(oc.content, 'office_xml')) problems.push(where + ' needs an Office configuration (XML) from the Content Library.'); }
            else if (!https(oc)) problems.push(where + ' needs the Office configuration XML, pasted in or as an https URL with its SHA-256.');
            if (p.timeoutMinutes !== undefined && !(typeof p.timeoutMinutes === 'number' && p.timeoutMinutes >= 5 && p.timeoutMinutes <= 120)) problems.push(where + ' needs a time limit from 5 to 120 minutes.');
            if (p.background !== undefined && typeof p.background !== 'boolean') problems.push(where + ': run in the background is true or false.');
        }
        // An Intune app (.intunewin): the package from the Content Library ({ content: id }; a bare id is taken too) or a link
        // with its SHA-256, the install command (run as SYSTEM from the unpacked folder), an optional proof that it worked
        // ({ file } or { registry: { key, name, value } }) and a time limit. It runs at first boot, before the ready check.
        if (type === 'intune-app') {
            var pk = p['package'];
            if (typeof pk === 'string' && U.isSysId(pk)) { pk = { content: pk }; p['package'] = pk; }
            if (U.isObject(pk) && U.isSysId(pk.content)) { if (!this.libraryKind(pk.content, 'intunewin')) problems.push(where + ' needs an Intune app (.intunewin) from the Content Library.'); }
            else if (!https(pk)) problems.push(where + ' needs the Intune app package: a .intunewin from the Content Library, or an https URL with its SHA-256.');
            if (typeof p.command !== 'string' || !p.command.replace(/\s+/g, '') || p.command.length > 1000) problems.push(where + ' needs the install command, up to 1,000 characters.');
            var ck = p.check;
            if (ck !== undefined) {
                var rg = U.isObject(ck) ? ck.registry : null;
                var fileOk = U.isObject(ck) && !rg && typeof ck.file === 'string' && ck.file.length <= 260 && /^([A-Za-z]:\\|%[A-Za-z_]+%\\)./.test(ck.file);
                var regOk = U.isObject(rg) && ck.file === undefined && /^(HKLM|HKEY_LOCAL_MACHINE)\\./i.test(String(rg.key || '')) && typeof rg.name === 'string' &&
                    (rg.value === undefined || typeof rg.value === 'string' || typeof rg.value === 'number');
                if (!fileOk && !regOk) problems.push(where + ': the proof is the full path of a file (like C:\\Windows\\Web\\Wallpaper\\picture.jpg), or a registry value under HKLM with its name.');
            }
            if (p.timeoutMinutes !== undefined && !(typeof p.timeoutMinutes === 'number' && p.timeoutMinutes >= 1 && p.timeoutMinutes <= 120)) problems.push(where + ' needs a time limit from 1 to 120 minutes.');
            // Background (engine 0.13.85): Ready does not wait; the ready watch confirms the proof for waitMinutes (5 to 120, 45 when
            // empty) from the start of the install, runs the command again if it stopped, and reports on the step after Ready.
            if (p.background !== undefined && typeof p.background !== 'boolean') problems.push(where + ': install in the background is true or false.');
            if (p.waitMinutes !== undefined && !(typeof p.waitMinutes === 'number' && p.waitMinutes >= 5 && p.waitMinutes <= 120)) problems.push(where + ' keeps checking for 5 to 120 minutes.');
        }
        // Cisco Secure Client (first boot, before the ready check): the VPN installer (core), the Start Before Login module (sbl,
        // needed only when firstSignIn is start-before-logon) and the profile, each a Content Library id ({ content: id }; a bare id is taken
        // too) or a link with its SHA-256; the profile's file name on the device, the version both installers must be, Start
        // Before Logon only until the first sign-in (default) or off, and a time limit (1 to 60 minutes, 10 sent when empty).
        if (type === 'secure-client') {
            var self = this, vers = {}, vRe = /^\d{1,5}(\.\d{1,6}){1,3}$/;
            ['version', 'profileName', 'firstSignIn', 'startBeforeLogon', 'core', 'sbl', 'profile'].forEach(function (k) { if (p[k] === '' || p[k] === null) delete p[k]; });
            if (p.firstSignIn !== undefined && p.firstSignIn !== 'connect' && p.firstSignIn !== 'start-before-logon' && p.firstSignIn !== 'off') problems.push(where + ': the first sign-in away from the office is connect (the connect screen), start-before-logon or off.');
            // Engines before firstSignIn read startBeforeLogon, so it follows firstSignIn: off when off, first-sign-in otherwise.
            else if (p.firstSignIn !== undefined) p.startBeforeLogon = p.firstSignIn === 'off' ? 'off' : 'first-sign-in';
            var sbOn = this.firstSignInOf(p) === 'start-before-logon';
            var scItem = function (key, kind, label, need) {
                var v = p[key];
                if (typeof v === 'string' && U.isSysId(v)) { v = { content: v }; p[key] = v; }
                if (v === undefined) { if (need) problems.push(where + ' needs ' + label + '.'); return; }
                if (U.isObject(v) && U.isSysId(v.content)) {
                    if (!self.libraryKind(v.content, kind)) problems.push(where + ' needs ' + label + ' from the Content Library.');
                    else if (kind === 'msi') vers[key] = self.libraryVersion(v.content);
                } else if (!https(v)) problems.push(where + ' needs ' + label + ' from the Content Library, or as an https URL with its SHA-256.');
            };
            scItem('core', 'msi', 'the Secure Client VPN installer (MSI)', true);
            if (sbOn) scItem('sbl', 'msi', 'the Start Before Login module installer (MSI)', true);
            scItem('profile', 'vpn_profile', 'the Secure Client profile (XML)', true);
            if (p.startBeforeLogon !== undefined && p.startBeforeLogon !== 'first-sign-in' && p.startBeforeLogon !== 'off') problems.push(where + ': Start Before Logon is first-sign-in (only until the first sign-in) or off.');
            var verOk = typeof p.version === 'string' && vRe.test(p.version);
            if (p.version !== undefined && !verOk) problems.push(where + ': the version is numbers and dots, like 5.1.18.314.');
            var want = verOk ? p.version : (vers.core || '');
            if (p.version === undefined && !want) problems.push(where + ' needs the Secure Client version, like 5.1.18.314. Both installers must be that version.');
            if (want && vers.core && vers.core !== want) problems.push(where + ': the VPN installer is version ' + vers.core + ', not ' + want + '.');
            if (want && vers.sbl && sbOn && vers.sbl !== want) problems.push(where + ': the Start Before Login module is version ' + vers.sbl + ', not ' + want + '. It must match the VPN installer.');
            if (p.profileName !== undefined && !(typeof p.profileName === 'string' && /^[A-Za-z0-9][A-Za-z0-9._ -]{0,95}\.xml$/i.test(p.profileName))) problems.push(where + ': the profile file name is a plain file name ending in .xml, like Company-VPN.xml.');
            if (p.profileName === undefined && U.isObject(p.profile) && !U.isSysId(p.profile.content) && p.profile.url) problems.push(where + ' needs the profile file name when the profile is a link, like Company-VPN.xml.');
            if (p.timeoutMinutes !== undefined && !(typeof p.timeoutMinutes === 'number' && p.timeoutMinutes >= 1 && p.timeoutMinutes <= 60)) problems.push(where + ' needs a time limit from 1 to 60 minutes.');
        }
        if (type === 'wait' && !(typeof p.seconds === 'number' && p.seconds >= 1 && p.seconds <= 3600)) problems.push(where + ' needs seconds from 1 to 3600.');
        if (type === 'secret-check' && !p.name) problems.push(where + ' needs the secret name.');
        if (type === 'local-admin' && (!p.account || !p.secret)) problems.push(where + ' needs the account name and its secret.');
    },
    checkWhen: function (w) {
        var U = IntuneImagingUtil, self = this;
        if (U.isArray(w)) { for (var i = 0; i < w.length; i++) if (!self.checkWhen(w[i])) return false; return true; }
        if (!U.isObject(w)) return false;
        if (w.any !== undefined) return U.isArray(w.any) && w.any.length > 0 && self.checkWhen(w.any);
        if (!w['var'] || !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(String(w['var']))) return false;
        var tests = 0;
        for (var t = 0; t < this.TESTS.length; t++) if (w[this.TESTS[t]] !== undefined) tests++;
        if (tests !== 1) return false;
        if (w['in'] !== undefined && !U.isArray(w['in'])) return false;
        if (w.match !== undefined) { try { new RegExp(String(w.match)); } catch (e) { return false; } }
        return true;
    },
    // A new task sequence starts from the default: the proven Entra skeleton plus the company steps. No Update Windows step
    // (Intune updates Windows after the join), and the lock screen and wallpaper step is there but off until images are picked.
    // JoinMethod (a variable) picks the join: entra runs the provisioning package (Entra join and
    // Intune enrollment); hybrid runs the offline domain join, the backup, once it is available.
    // (42) The Enrollment Repair plan (docs/17): nothing erased, nothing installed.
    repairTemplate: function () {
        return [
            { id: 'r1', type: 'repair-offline', name: 'Repair in the boot image', title: 'Removing the broken enrollment', params: {}, continueOnError: false },
            { id: 'r2', type: 'restart', name: 'Restart into Windows', params: {}, continueOnError: false },
            { id: 'r3', type: 'repair-online', phase: 'firstboot', name: 'Repair in Windows before sign-in', title: 'Joining Microsoft Entra and Intune again', params: {}, continueOnError: false },
            { id: 'r4', type: 'log-upload', phase: 'firstboot', name: 'Upload logs', params: {}, continueOnError: true }
        ];
    },
    template: function (finish) {
        var join = [{ 'var': 'JoinMethod', equals: 'entra' }], odj = [{ 'var': 'JoinMethod', equals: 'hybrid' }];
        var steps = [
            { id: 's1', type: 'facts', name: 'Collect device facts', params: {}, continueOnError: false },
            { id: 's1u', type: 'user-capture', name: 'Copy the user\'s files off', title: 'Copying the user\'s files', when: [{ 'var': 'KeepUserData', exists: true }], disabled: true,
                params: { maxGB: 50, skipOneDrive: true }, continueOnError: false },
            { id: 's2', type: 'partition', name: 'Erase the drives and partition', params: { targetDisk: 'fastest', allDisks: true, otherDisks: 'data' }, continueOnError: false },
            { id: 's3', type: 'windows-apply', name: 'Apply Windows', params: {}, continueOnError: false },
            { id: 's4', type: 'appx-remove', name: 'Remove consumer apps', continueOnError: false,
                params: { packages: ['Microsoft.BingNews', 'Microsoft.BingWeather', 'Microsoft.GamingApp', 'Microsoft.Xbox*', 'Microsoft.MicrosoftSolitaireCollection',
                    'Microsoft.ZuneMusic', 'Microsoft.ZuneVideo', 'Microsoft.GetHelp', 'Microsoft.People', 'Clipchamp.Clipchamp', 'Microsoft.549981C3F5F10'] } },
            { id: 's5', type: 'drivers', name: 'Add drivers', params: {}, continueOnError: false },
            { id: 's6', type: 'bios-settings', name: 'BIOS settings', continueOnError: false,
                when: [{ 'var': 'Vendor', 'in': ['lenovo', 'dell'] }, { 'var': 'LabVirtual', exists: false }],
                params: { lenovo: { settings: { SecureBoot: 'Enable' }, passwordSecret: 'bios-lenovo' }, dell: { settings: { SecureBoot: 'Enabled' }, passwordSecret: 'bios-dell' } } },
            { id: 's7', type: 'provisioning-package', name: 'Join Entra and enroll in Intune', title: 'Joining Microsoft Entra and Intune', when: join,
                params: { secret: 'provisioning-package' }, continueOnError: false },
            { id: 's8', type: 'offline-domain-join', name: 'Join the domain (offline, backup)', title: 'Joining the company domain', when: odj, disabled: true,
                params: { domain: '{{DomainName}}', ou: '{{DomainOU}}' }, continueOnError: false },
            { id: 's9', type: 'unattend', name: 'Name, language and time zone', params: { language: '{{OSDUILanguage}}', inputLocale: '{{OSDInputLocale}}', timeZone: '{{OSDTimeZone}}' }, continueOnError: false },
            { id: 's10', type: 'registry', name: 'Company settings', title: 'Applying company settings', continueOnError: false,
                params: { values: [
                    { key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent', name: 'DisableWindowsConsumerFeatures', type: 'DWord', value: 1 },
                    { key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent', name: 'DisableConsumerAccountStateContent', type: 'DWord', value: 1 },
                    { key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System', name: 'DisableAutomaticRestartSignOn', type: 'DWord', value: 1 }] } },
            { id: 's11', type: 'stage-firstboot', name: 'Stage first boot', params: {}, continueOnError: false },
            { id: 's12', type: 'restart', name: 'Restart into Windows', params: {}, continueOnError: false },
            { id: 's13', type: 'drivers', phase: 'firstboot', name: 'Install staged drivers', params: {}, continueOnError: false },
            { id: 's14', type: 'restart', phase: 'firstboot', name: 'Restart to finish drivers', title: 'Restarting to finish the drivers', detail: 'Setup continues by itself after the restart', params: {}, continueOnError: false },
            { id: 's15', type: 'local-admin', phase: 'firstboot', name: 'Set the local admin', params: { account: '{{LocalAdminAccount}}', secret: 'localadmin' }, continueOnError: false },
            { id: 's16', type: 'branding', phase: 'firstboot', name: 'Lock screen and wallpaper', continueOnError: true, disabled: true,
                params: { lockScreen: { url: '{{LockScreenUrl|}}', sha256: '{{LockScreenSha256|}}' }, wallpaper: { url: '{{WallpaperUrl|}}', sha256: '{{WallpaperSha256|}}' } } },
            { id: 's17', type: 'sign-in-screen', phase: 'firstboot', name: 'Blank sign-in screen', params: { hideLastUser: true }, continueOnError: false },
            { id: 's17u', type: 'user-restore', phase: 'firstboot', name: 'Put the user\'s files back', title: 'Putting the user\'s files back', when: [{ 'var': 'KeepUserData', exists: true }],
                disabled: true, params: {}, continueOnError: false },
            { id: 's17o', type: 'oem-updates', phase: 'firstboot', name: 'Update drivers, BIOS and firmware', title: 'Updating drivers, BIOS and firmware', disabled: true,
                when: [{ 'var': 'LabVirtual', exists: false }], continueOnError: true,
                params: { bios: true, maxRounds: 3, dell: { passwordSecret: 'bios-dell' }, lenovo: { passwordSecret: 'bios-lenovo' }, hp: { passwordSecret: 'bios-hp' } } },
            { id: 's18', type: 'gate', phase: 'firstboot', name: 'Ready check', params: {}, continueOnError: false },
            { id: 's19', type: 'log-upload', phase: 'firstboot', name: 'Upload logs', params: {}, continueOnError: true }
        ];
        var groups = this.templateGroups();
        for (var i = 0; i < steps.length; i++) if (groups[steps[i].id]) steps[i].group = groups[steps[i].id];
        return steps;
    },
    // The default's groups, by step id: the first step of each group carries its name.
    templateGroups: function () {
        return { s1: 'Prepare the disk', s3: 'Install Windows', s5: 'Drivers and firmware', s7: 'Join', s9: 'Set up Windows', s13: 'First boot', s15: 'Security and branding', s17u: 'Updates', s18: 'Finish' };
    },
    templateVariables: function (finish) {
        return { OSDTimeZone: 'Central Standard Time', OSDUILanguage: 'en-US', OSDInputLocale: '0409:00000409',
            JoinMethod: finish === 'hybrid' ? 'hybrid' : 'entra', LocalAdminAccount: 'LocalAdmin', DomainName: '', DomainOU: '',
            WallpaperUrl: '', WallpaperSha256: '', LockScreenUrl: '', LockScreenSha256: '' };
    },

    type: 'IntuneImagingBuilder'
};
IntuneImagingBuilder.gdt = function (ms) { var g = new GlideDateTime(); g.setNumericValue(ms); return g; };
