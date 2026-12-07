/**
 * Nimbus (58d, 58e): model quirk learning. What one real device of a model taught ServiceNow, kept as a rule per model in
 * u_intune_img_model_rule, so the next device of that model leaves out what cannot work up front.
 * - bios-skip: from the BIOS step's succeeded data (engine 0.14.22 and later): `refused` (["Name (why)"], the BIOS said no and
 *   imaging carried on) and `notOnModel` (setting names this model does not have). key = the setting name, value = the value
 *   the job asked for when known.
 * - driver: from first boot's `problemDevices` (devices Windows still had no working driver for after the pack). key = the
 *   hardware ID, value = the maker's package that fixed it once one is found (empty until then).
 * Every rule has one plain sentence (why) that names the job and the day it was learned. Lab jobs, lab serials, virtual
 * machines and Enrollment Repairs never teach a rule. A rule seen again on another job counts up (times seen, last seen).
 * Rules are never deleted: a Nimbus Admin switches one off (or on again) with a reason, and every switch is kept in its
 * history. Plans carry model: { key, rules: [{ kind, key, value, why, from }] } with the active rules only, and the job keeps
 * which rules its plan used (facts.modelRules) for "Learned rules used" on the job page.
 * (65f) First boot's drivers step (s13, engine 0.14.31) reports every driver rule of the plan in data.driverRules
 * [{ key, from, state: missing|fixed|absent, name?, code? }]. On a real job, fixed counts up times fixed, last fixed and the
 * run of real jobs fixed in a row; missing counts up times seen (as a new problem device does) and ends the run; absent changes
 * nothing. A rule fixed on SOLVED_RUN real jobs in a row with no missing since is solved: shown so, never switched off by itself.
 * Source of truth: servicenow/script_includes/IntuneImagingModelRules.js.
 */
var IntuneImagingModelRules = Class.create();
IntuneImagingModelRules.prototype = {
    initialize: function () {},

    // Learns from one stored device event. Never throws (a failure is logged and the event goes on as before). Returns the
    // number of rules learned or counted again.
    learnFromEvent: function (job, phase, step, status, data) {
        try {
            var M = IntuneImagingModelRules, U = IntuneImagingUtil;
            if (String(status) !== 'succeeded' || !U.isObject(data)) return 0;
            var found = [];
            if (String(phase) === 'engine' && (U.isArray(data.refused) || U.isArray(data.notOnModel))) found = M.biosCandidates(data);
            else if (String(phase) === 'firstboot' && U.isArray(data.problemDevices)) found = M.driverCandidates(data);
            if (!found.length || !M.teaches(job)) return 0;
            var key = M.modelKey(job.getValue('u_manufacturer'), job.getValue('u_model'));
            if (!key) return 0;
            var number = String(job.getValue('u_number') || ''), day = M.dayText(new GlideDateTime().getDisplayValueInternal()), n = 0;
            for (var i = 0; i < found.length; i++) if (this.keep(job, key, found[i], M.whySentence(found[i], number, day))) n++;
            if (n) gs.info('Nimbus model rules: ' + number + ' taught or confirmed ' + n + ' rule(s) for ' + key + ' (' + (step || phase) + ').');
            return n;
        } catch (e) {
            gs.warn('Nimbus model rule learning failed: ' + (e && e.message ? e.message : e));
            return 0;
        }
    },

    // Saves one candidate: a new rule, or a known one seen again on another job (times seen, last seen). An admin's off stays off.
    keep: function (job, modelKey, c, why) {
        var U = IntuneImagingUtil, T = U.TABLES.modelRule, now = new GlideDateTime();
        var r = new GlideRecord(T);
        r.addQuery('u_model_key', modelKey);
        r.addQuery('u_kind', c.kind);
        r.addQuery('u_key', c.key);
        r.setLimit(1);
        r.query();
        if (r.next()) {
            if (String(r.getValue('u_last_job') || '') === job.getUniqueValue()) return false;
            r.setValue('u_times_seen', (parseInt(r.getValue('u_times_seen'), 10) || 0) + 1);
            r.setValue('u_last_seen', now);
            r.setValue('u_last_job', job.getUniqueValue());
            if (!r.getValue('u_value') && c.value) r.setValue('u_value', c.value);
            r.update();
            return true;
        }
        r.initialize();
        r.setValue('u_model_key', modelKey);
        r.setValue('u_maker', String(job.getValue('u_manufacturer') || '').slice(0, 100));
        r.setValue('u_model', String(job.getValue('u_model') || '').slice(0, 160));
        r.setValue('u_kind', c.kind);
        r.setValue('u_key', c.key);
        r.setValue('u_value', c.value || '');
        r.setValue('u_why', why);
        r.setValue('u_learned_from', job.getUniqueValue());
        r.setValue('u_learned_at', now);
        r.setValue('u_times_seen', 1);
        r.setValue('u_last_seen', now);
        r.setValue('u_last_job', job.getUniqueValue());
        r.setValue('u_state', 'active');
        r.insert();
        return true;
    },

    // (65f) Counts one job's s13 driverRules on the rules (real jobs only, once per job and rule). Never throws. Returns how many
    // rules changed.
    noteDriverRules: function (job, list) {
        try {
            var M = IntuneImagingModelRules, U = IntuneImagingUtil;
            if (!U.isArray(list) || !list.length || !M.teaches(job)) return 0;
            var key = M.modelKey(job.getValue('u_manufacturer'), job.getValue('u_model'));
            if (!key) return 0;
            var jid = job.getUniqueValue(), now = new GlideDateTime(), seen = {}, n = 0;
            for (var i = 0; i < list.length && i < M.MAX_PLAN; i++) {
                var x = list[i], st = U.isObject(x) ? String(x.state || '') : '', k = U.isObject(x) ? String(x.key || '').replace(/^\s+|\s+$/g, '') : '';
                if ((st !== 'fixed' && st !== 'missing') || !k || k.length > 300 || seen[k.toUpperCase()]) continue;
                seen[k.toUpperCase()] = true;
                var r = new GlideRecord(U.TABLES.modelRule);
                r.addQuery('u_model_key', key);
                r.addQuery('u_kind', 'driver');
                r.addQuery('u_key', k);
                r.setLimit(1);
                r.query();
                if (!r.next()) continue;
                var t = M.driverTally({ timesSeen: parseInt(r.getValue('u_times_seen'), 10) || 0, timesFixed: parseInt(r.getValue('u_times_fixed'), 10) || 0,
                    run: parseInt(r.getValue('u_fixed_run'), 10) || 0, lastJob: String(r.getValue('u_last_job') || ''), lastFixedJob: String(r.getValue('u_last_fixed_job') || '') }, st, jid);
                if (!t) continue;
                r.setValue('u_times_seen', t.timesSeen);
                r.setValue('u_times_fixed', t.timesFixed);
                r.setValue('u_fixed_run', t.run);
                if (t.seenNow) { r.setValue('u_last_seen', now); r.setValue('u_last_job', jid); }
                if (t.fixedNow) { r.setValue('u_last_fixed', now); r.setValue('u_last_fixed_job', jid); }
                r.update();
                n++;
            }
            if (n) gs.info('Nimbus model rules: ' + String(job.getValue('u_number') || '') + ' counted ' + n + ' driver rule sighting(s) for ' + key + '.');
            return n;
        } catch (e) {
            gs.warn('Nimbus driver rule counting failed: ' + (e && e.message ? e.message : e));
            return 0;
        }
    },

    // plan.model = { key, rules: [{ kind, key, value, why, from }] }, active rules only (at most MAX_PLAN), or null when the job
    // has no maker and model yet. Keeps the rules used on the job (facts.modelRules) when they changed.
    forPlan: function (job) {
        var M = IntuneImagingModelRules, U = IntuneImagingUtil;
        var key = M.modelKey(job.getValue('u_manufacturer'), job.getValue('u_model'));
        if (!key) return null;
        var rules = [], used = [];
        var r = new GlideRecord(U.TABLES.modelRule);
        r.addQuery('u_model_key', key);
        r.addQuery('u_state', 'active');
        r.orderBy('u_kind');
        r.orderBy('u_learned_at');
        r.setLimit(M.MAX_PLAN);
        r.query();
        while (r.next()) {
            rules.push({ kind: String(r.getValue('u_kind')), key: String(r.getValue('u_key') || ''), value: String(r.getValue('u_value') || ''),
                why: String(r.getValue('u_why') || ''), from: String(r.u_learned_from.u_number || '') });
            used.push(r.getUniqueValue());
        }
        var facts = U.parseJson(job.getValue('u_facts'), {}) || {}, was = U.isArray(facts.modelRules) ? facts.modelRules.join(',') : '';
        if (was !== used.join(',')) {
            if (used.length) facts.modelRules = used; else delete facts.modelRules;
            job.setValue('u_facts', JSON.stringify(facts));
            job.update();
        }
        return { key: key, rules: rules };
    },

    // The rules this job's plan used, for the job page: [{ id, kind, key, value, why, from, state, offWhy, timesFixed, fixedRun,
    // solved, here }]. here: what this job's s13 said of a driver rule (missing, fixed or absent), or '' when it did not say.
    usedBy: function (facts) {
        var U = IntuneImagingUtil, ids = U.isObject(facts) && U.isArray(facts.modelRules) ? facts.modelRules.slice(0, IntuneImagingModelRules.MAX_PLAN) : [];
        if (!ids.length) return [];
        var out = [], r = new GlideRecord(U.TABLES.modelRule);
        r.addQuery('sys_id', 'IN', ids.join(','));
        r.orderBy('u_kind');
        r.orderBy('u_learned_at');
        r.query();
        var here = {}, dr = U.isObject(facts) && U.isArray(facts.driverRules) ? facts.driverRules : [];
        for (var i = 0; i < dr.length; i++) if (U.isObject(dr[i]) && dr[i].key) here[String(dr[i].key).toUpperCase()] = String(dr[i].state || '');
        while (r.next()) {
            var o = this.row(r, false);
            o.here = o.kind === 'driver' ? here[o.key.toUpperCase()] || '' : '';
            out.push(o);
        }
        return out;
    },

    // One rule for a page. full adds the counts, the off details and the history.
    row: function (r, full) {
        var U = IntuneImagingUtil, o = { id: r.getUniqueValue(), kind: String(r.getValue('u_kind')), key: String(r.getValue('u_key') || ''),
            value: String(r.getValue('u_value') || ''), why: String(r.getValue('u_why') || ''), from: String(r.u_learned_from.u_number || ''),
            state: String(r.getValue('u_state') || 'active'), offWhy: String(r.getValue('u_off_why') || '') };
        o.timesFixed = parseInt(r.getValue('u_times_fixed'), 10) || 0;
        o.fixedRun = parseInt(r.getValue('u_fixed_run'), 10) || 0;
        o.solved = o.kind === 'driver' && o.fixedRun >= IntuneImagingModelRules.SOLVED_RUN;
        if (!full) return o;
        o.lastFixed = U.iso(r.getValue('u_last_fixed'));
        o.lastFixedJob = String(r.u_last_fixed_job.u_number || '');
        o.kindText = IntuneImagingModelRules.KIND_TEXT[o.kind] || o.kind;
        o.learnedAt = U.iso(r.getValue('u_learned_at'));
        o.timesSeen = parseInt(r.getValue('u_times_seen'), 10) || 0;
        o.lastSeen = U.iso(r.getValue('u_last_seen'));
        o.lastJob = String(r.u_last_job.u_number || '');
        o.offBy = String(r.u_off_by.getDisplayValue() || '');
        o.offAt = U.iso(r.getValue('u_off_at'));
        o.history = String(r.getValue('u_history') || '').split('\n').filter(function (x) { return x !== ''; });
        return o;
    },

    // GET admin/models/rules[?model=<key>]: every model with rules (or one), newest learning first inside each model.
    list: function (modelKey) {
        var U = IntuneImagingUtil, by = {}, order = [], r = new GlideRecord(U.TABLES.modelRule);
        if (modelKey) r.addQuery('u_model_key', modelKey);
        r.orderBy('u_model_key');
        r.orderByDesc('u_learned_at');
        r.setLimit(2000);
        r.query();
        while (r.next()) {
            var k = String(r.getValue('u_model_key') || '');
            if (!by[k]) { by[k] = { key: k, maker: String(r.getValue('u_maker') || ''), model: String(r.getValue('u_model') || ''), active: 0, off: 0, rules: [] }; order.push(k); }
            var row = this.row(r, true);
            by[k].rules.push(row);
            if (row.state === 'active') by[k].active++; else by[k].off++;
        }
        return order.map(function (k) { return by[k]; });
    },

    // POST admin/models/rules/state { id, state: "active"|"off", why }: switches one rule off or on again, with a reason. The
    // switch is kept in the rule's history and the system log (who, when, why). Nimbus Admin only (checked by the caller).
    setState: function (id, state, why) {
        var U = IntuneImagingUtil;
        if (!U.isSysId(id)) U.fail(400, 'bad_request', 'Say which rule to change.');
        if (state !== 'active' && state !== 'off') U.fail(400, 'bad_request', 'The state must be active or off.');
        var reason = String(why || '').replace(/[\r\n]+/g, ' ').replace(/^\s+|\s+$/g, '').slice(0, 300);
        if (reason.length < 5) U.fail(400, 'bad_request', 'Write a short reason, so the next admin knows why the rule was changed.');
        var r = new GlideRecord(U.TABLES.modelRule);
        if (!r.get(id)) U.fail(404, 'not_found', 'No such learned rule.');
        var was = String(r.getValue('u_state') || 'active');
        if (was === state) U.fail(409, 'conflict', state === 'off' ? 'This rule is already off.' : 'This rule is already on.');
        var now = new GlideDateTime(), who = String(gs.getUserDisplayName() || gs.getUserName());
        if (state === 'off') {
            r.setValue('u_off_by', gs.getUserID());
            r.setValue('u_off_why', reason);
            r.setValue('u_off_at', now);
        } else {
            r.setValue('u_off_by', '');
            r.setValue('u_off_why', '');
            r.setValue('u_off_at', '');
        }
        r.setValue('u_state', state);
        var line = String(now.getValue()).slice(0, 16) + ' UTC: ' + (state === 'off' ? 'Switched off' : 'Switched on again') + ' by ' + who + ': ' + reason;
        var hist = String(r.getValue('u_history') || '');
        r.setValue('u_history', (hist ? hist + '\n' : '') + line);
        r.update();
        gs.info('Nimbus model rule ' + r.getValue('u_model_key') + ' ' + r.getValue('u_kind') + ' ' + r.getValue('u_key') + ' switched ' +
            (state === 'off' ? 'off' : 'on') + ' by ' + gs.getUserName() + ': ' + reason);
        return this.row(r, true);
    },

    type: 'IntuneImagingModelRules'
};

IntuneImagingModelRules.MAX_PLAN = 60;
IntuneImagingModelRules.MAX_PER_EVENT = 40;
IntuneImagingModelRules.SOLVED_RUN = 3;
IntuneImagingModelRules.KIND_TEXT = { 'bios-skip': 'BIOS setting left out', driver: 'Missing driver' };

// (65f) One driver rule sighting on one job: the rule's new counts, or null when this job was counted already. o: { timesSeen,
// timesFixed, run, lastJob, lastFixedJob }. fixed: times fixed and the run count up. missing: times seen counts up (unless this job
// already counted it, as a new problem device does) and the run starts again from 0.
IntuneImagingModelRules.driverTally = function (o, state, jobId) {
    var t = { timesSeen: o.timesSeen, timesFixed: o.timesFixed, run: o.run, seenNow: false, fixedNow: false };
    if (state === 'fixed') {
        if (o.lastFixedJob === jobId) return null;
        t.timesFixed++;
        t.run++;
        t.fixedNow = true;
        return t;
    }
    if (state !== 'missing') return null;
    if (o.lastJob !== jobId) { t.timesSeen++; t.seenNow = true; }
    t.run = 0;
    return t.seenNow || o.run !== 0 ? t : null;
};

// "Dell Inc.|Dell Pro 5 14 P514260": maker and model as the device reported them, or '' when either is missing.
IntuneImagingModelRules.modelKey = function (maker, model) {
    var a = String(maker || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, ''), b = String(model || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    return a && b ? (a + '|' + b).slice(0, 300) : '';
};

// A job teaches rules only when it is a real job on a real device: never a lab job, a lab serial, a virtual machine or an
// Enrollment Repair.
IntuneImagingModelRules.teaches = function (job) {
    var lab = String(job.getValue('u_lab'));
    if (lab === '1' || lab === 'true') return false;
    if (String(job.getValue('u_job_kind') || '')) return false;
    if (IntuneImagingNaming.isLabSerial(job.getValue('u_serial'))) return false;
    return !IntuneImagingNaming.isVirtualMachine({ manufacturer: job.getValue('u_manufacturer') || '', model: job.getValue('u_model') || '' });
};

// The BIOS step's succeeded data to bios-skip candidates: [{ kind, key, value, how: "refused"|"notOnModel", detail }].
// Only the top-level lists (never thirdPartyCa's). A refused "Name=Value (why)" keeps its value; otherwise the value comes from
// the step's own actions (Dell "--Name=Value", Lenovo "SetBiosSetting(Name,Value,"). Masked values are never kept.
IntuneImagingModelRules.biosCandidates = function (data) {
    var M = IntuneImagingModelRules, out = [], seen = {}, actions = IntuneImagingUtil.isArray(data.actions) ? data.actions.join(' ') : '';
    function add(raw, how) {
        var s = String(raw === null || raw === undefined ? '' : raw).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
        var m = /^([^()]*?)\s*\((.*)\)\s*$/.exec(s), head = m ? m[1] : s, detail = m ? m[2] : '';
        var eq = head.indexOf('='), key = eq > 0 ? head.slice(0, eq) : head, value = eq > 0 ? head.slice(eq + 1) : '';
        key = key.replace(/^-+/, '').replace(/^\s+|\s+$/g, '');
        if (!/^[A-Za-z0-9_.\- ]{1,80}$/.test(key) || seen[key.toLowerCase()]) return;
        if (!value && how === 'refused') value = M.valueFromActions(actions, key);
        if (/\*\*\*/.test(value) || !/^[^\r\n]{0,120}$/.test(value)) value = '';
        seen[key.toLowerCase()] = true;
        out.push({ kind: 'bios-skip', key: key, value: value, how: how, detail: detail.replace(/\*\*\*/g, '').slice(0, 120) });
    }
    var i, refused = IntuneImagingUtil.isArray(data.refused) ? data.refused : [], nom = IntuneImagingUtil.isArray(data.notOnModel) ? data.notOnModel : [];
    for (i = 0; i < refused.length && out.length < M.MAX_PER_EVENT; i++) add(refused[i], 'refused');
    for (i = 0; i < nom.length && out.length < M.MAX_PER_EVENT; i++) add(nom[i], 'notOnModel');
    return out;
};
IntuneImagingModelRules.valueFromActions = function (actions, key) {
    var k = String(key).replace(/[.\-]/g, function (c) { return '\\' + c; });
    var m = new RegExp('--' + k + '=([^\\s]+)').exec(actions) || new RegExp('SetBiosSetting\\(' + k + ',([^,)]+)').exec(actions);
    return m ? m[1] : '';
};

// First boot's problemDevices to driver candidates: [{ kind, key (hardware ID), value: "", name, detail }]. One rule per
// hardware ID (the first ID when a device lists several).
IntuneImagingModelRules.driverCandidates = function (data) {
    var U = IntuneImagingUtil, out = [], seen = {}, list = data.problemDevices;
    for (var i = 0; i < list.length && out.length < IntuneImagingModelRules.MAX_PER_EVENT; i++) {
        var d = list[i];
        if (!U.isObject(d)) continue;
        var id = d.hardwareId || (U.isArray(d.hardwareIds) && d.hardwareIds.length ? d.hardwareIds[0] : '');
        id = String(id || '').replace(/^\s+|\s+$/g, '');
        if (!id || id.length > 300 || /[\r\n]/.test(id) || seen[id.toUpperCase()]) continue;
        seen[id.toUpperCase()] = true;
        var name = String(d.name || d['class'] || 'A device').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').slice(0, 120);
        var code = d.code === null || d.code === undefined || d.code === '' ? '' : String(d.code).slice(0, 10);
        var problem = String(d.problem || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').slice(0, 120);
        out.push({ kind: 'driver', key: id, value: '', name: name, detail: (code ? 'code ' + code : '') + (code && problem ? ', ' : '') + problem });
    }
    return out;
};

// "Nov 19" from a "2026-11-19 ..." date (the instance's own time zone), or '' when it cannot tell.
IntuneImagingModelRules.dayText = function (internal) {
    var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(internal || ''));
    if (!m) return '';
    var mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][parseInt(m[2], 10) - 1];
    return mon ? mon + ' ' + parseInt(m[3], 10) : '';
};

// The one plain sentence a rule keeps, naming the job and the day:
// "Learned from IMG0001376 on Nov 19: this model's BIOS refused UefiBootPathSecurity=AlwaysExceptInternalHddPxe (cctk 41)."
IntuneImagingModelRules.whySentence = function (c, number, day) {
    var head = 'Learned from ' + (number || 'a job') + (day ? ' on ' + day : '') + ': ', tail;
    if (c.kind === 'driver') tail = 'Windows still had no working driver for ' + c.name + ' after the driver pack' + (c.detail ? ' (' + c.detail + ')' : '');
    else if (c.how === 'notOnModel') tail = "this model's BIOS has no " + c.key + ' setting, so it is left out';
    else tail = "this model's BIOS refused " + c.key + (c.value ? '=' + c.value : '') + (c.detail ? ' (' + c.detail + ')' : '');
    return (head + tail).replace(/\.+$/, '').slice(0, 990) + '.';
};
