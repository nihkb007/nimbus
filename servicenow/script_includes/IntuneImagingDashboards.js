/**
 * Nimbus (HANDOFF 74e, 79): the Dashboards list for kiosk displays (u_intune_img_dashboard). Each dashboard has a name, its pages
 * (https links, one per line), the seconds each page shows, full screen, Teams, the service account it signs in with (its
 * Microsoft 365 sign-in name only: never a password, never a shared kiosk account), optional sites and active.
 * - A task sequence's Dashboard display step keeps only references (params.dashboardIds). When a job starts, its plan copy
 *   (u_plan_snapshot) takes the referenced dashboards as they are then (snapshotFor), and every plan of that job sends them as
 *   plan.dashboards in the engine's shape { name, pages, everySeconds, kiosk, teams, account } (forPlan), so an edited page
 *   reaches the next job with no new sequence version. The engine reads params.dashboards first, then plan.dashboards.
 * - Dashboards are never deleted: a Nimbus Admin turns one off. A turned-off dashboard is left out of new jobs.
 * - Sites narrow the list a device at that site is offered; a device whose site no dashboard names is offered them all.
 * Routes: GET /v1/dashboards (Technicians read), POST /v1/dashboards (Nimbus Admins add, change, turn off or on).
 * Source of truth: servicenow/script_includes/IntuneImagingDashboards.js.
 */
var IntuneImagingDashboards = Class.create();
IntuneImagingDashboards.prototype = {
    initialize: function (ctx) {
        this.ctx = ctx || { params: {}, query: {}, body: '' };
    },

    // GET /v1/dashboards: every dashboard, active first, with the task sequences that pick it. { dashboards, canEdit, sites }.
    dashList: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        var used = IntuneImagingDashboards.usedBy(), list = IntuneImagingDashboards.list(true);
        for (var i = 0; i < list.length; i++) list[i].usedBy = used[list[i].id] || [];
        var sites = [], s = new GlideRecord(U.TABLES.site);
        s.addQuery('u_active', true);
        s.orderBy('u_code');
        s.query();
        while (s.next()) sites.push({ code: String(s.getValue('u_code') || '').toUpperCase(), name: String(s.getValue('u_name') || '') });
        return { status: 200, body: { dashboards: list, canEdit: U.isNimbusAdmin(), sites: sites } };
    },

    // POST /v1/dashboards { id?, name, pages (list or text, one link per line), everySeconds, kiosk, teams, account, sites, active }:
    // adds a dashboard, or changes one (only the fields sent change; { id, active: false } turns it off). Returns { dashboard }.
    dashSave: function () {
        var U = IntuneImagingUtil, D = IntuneImagingDashboards, b = this.jsonBody();
        U.requireRole('admin');
        var id = String(b.id || ''), g = new GlideRecord(IntuneImagingDashboards.TABLE), was = null;
        if (id) {
            if (!U.isSysId(id) || !g.get(id)) U.fail(404, 'not_found', 'No such dashboard');
            was = D.body(g);
        }
        var has = function (k) { return b.hasOwnProperty(k) && b[k] !== undefined; };
        var name = String(has('name') ? b.name : (was ? was.name : '')).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
        if (!name) U.fail(400, 'bad_request', 'Give the dashboard a name. The technician picks it by this name on the device.');
        if (name.length > 100) U.fail(400, 'bad_request', 'Keep the name to 100 characters or fewer.');
        var dup = new GlideRecord(IntuneImagingDashboards.TABLE);
        dup.addQuery('u_name', name);
        if (id) dup.addQuery('sys_id', '!=', id);
        dup.setLimit(1);
        dup.query();
        if (dup.next()) U.fail(409, 'conflict', 'A dashboard named ' + name + ' already exists. Technicians pick dashboards by name, so each name is used once.');
        var pages = D.cleanPages(has('pages') ? b.pages : (was ? was.pages : []));
        var every = has('everySeconds') && b.everySeconds !== null && String(b.everySeconds) !== '' ? Number(b.everySeconds) : (has('everySeconds') || !was ? 60 : was.everySeconds);
        if (!(every % 1 === 0 && every >= 10 && every <= 3600)) U.fail(400, 'bad_request', 'Each page shows for a whole number of seconds from 10 to 3600.');
        var account = String(has('account') ? (b.account === null ? '' : b.account) : (was ? was.account : '')).replace(/^\s+|\s+$/g, '');
        if (!account) U.fail(400, 'bad_request', 'Type the service account the display signs in with, as its Microsoft 365 sign-in, like svc-board@company.com.');
        if (!D.ACCOUNT.test(account) || account.length > 256) U.fail(400, 'bad_request', account + ' is not a Microsoft 365 sign-in. Type it like svc-board@company.com.');
        var sites = D.cleanSites(has('sites') ? b.sites : (was ? was.sites : []));
        var flag = function (k, def) {
            if (!has(k)) return was ? was[k] : def;
            if (b[k] !== true && b[k] !== false) U.fail(400, 'bad_request', k + ' must be true or false.');
            return b[k];
        };
        var kiosk = flag('kiosk', true), teams = flag('teams', false), active = flag('active', true);
        if (!id) g.initialize();
        g.setValue('u_name', name);
        g.setValue('u_pages', pages.join('\n'));
        g.setValue('u_every_seconds', every);
        g.setValue('u_kiosk', kiosk);
        g.setValue('u_teams', teams);
        g.setValue('u_account', account);
        g.setValue('u_sites', sites.join('\n'));
        g.setValue('u_active', active);
        if (id) g.update();
        else id = g.insert();
        if (!id) U.fail(500, 'server_error', 'The dashboard could not be saved.');
        gs.info('Nimbus dashboard ' + name + (was ? (was.active && !active ? ' turned off' : !was.active && active ? ' turned on' : ' changed') : ' added') + ' by ' + gs.getUserName());
        var r = new GlideRecord(IntuneImagingDashboards.TABLE);
        r.get(id);
        var out = D.body(r);
        out.usedBy = D.usedBy()[id] || [];
        return { status: 200, body: { dashboard: out } };
    },

    jsonBody: function () {
        var text = this.ctx.body === null || this.ctx.body === undefined ? '' : String(this.ctx.body);
        if (!text.replace(/\s/g, '')) return {};
        var o;
        try { o = JSON.parse(text); } catch (e) { IntuneImagingUtil.fail(400, 'bad_request', 'Body is not valid JSON'); }
        if (!IntuneImagingUtil.isObject(o)) IntuneImagingUtil.fail(400, 'bad_request', 'Body must be a JSON object');
        return o;
    },

    type: 'IntuneImagingDashboards'
};

IntuneImagingDashboards.TABLE = 'u_intune_img_dashboard';
// The engine's own check (Test-NimbusDashboardAccount): a Microsoft 365 sign-in, name@company.com.
IntuneImagingDashboards.ACCOUNT = /^[^@\s\\\/"]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
IntuneImagingDashboards.MAX_PAGES = 50;
// A step picks up to this many dashboards, so a job's plan copy stays well inside its field.
IntuneImagingDashboards.MAX_PICKED = 10;

// Pages from a list or from text (one link per line): each an https link with a host, no user name or password in it,
// up to 2000 characters; up to 50 pages and 4000 characters in all. Throws a 400 with the reason.
IntuneImagingDashboards.cleanPages = function (v) {
    var U = IntuneImagingUtil, D = IntuneImagingDashboards;
    var arr = U.isArray(v) ? v : String(v === null || v === undefined ? '' : v).split(/\r?\n/), out = [];
    for (var i = 0; i < arr.length; i++) {
        var x = String(arr[i] === null || arr[i] === undefined ? '' : arr[i]).replace(/^\s+|\s+$/g, '');
        if (!x) continue;
        if (x.length > 2000 || !/^https:\/\/[^\s\/?#]+[^\s]*$/i.test(x)) U.fail(400, 'bad_request', 'Page ' + (out.length + 1) + ' is not a link that starts with https://.');
        if (/^https:\/\/[^\/?#]*@/i.test(x)) U.fail(400, 'bad_request', 'Page ' + (out.length + 1) + ' holds a user name or password. Put the plain link; the display signs in as its service account.');
        out.push(x);
    }
    if (!out.length) U.fail(400, 'bad_request', 'Add at least one page link, one per line.');
    if (out.length > D.MAX_PAGES) U.fail(400, 'bad_request', 'A dashboard holds up to ' + D.MAX_PAGES + ' pages.');
    if (out.join('\n').length > 4000) U.fail(400, 'bad_request', 'The page links come to more than 4000 characters. Use fewer or shorter links.');
    return out;
};
// Site codes (list or text), each an active Nimbus site. Empty means every site.
IntuneImagingDashboards.cleanSites = function (v) {
    var U = IntuneImagingUtil, arr = U.isArray(v) ? v : String(v === null || v === undefined ? '' : v).split(/[\s,;]+/), out = [];
    for (var i = 0; i < arr.length; i++) {
        var c = String(arr[i] === null || arr[i] === undefined ? '' : arr[i]).replace(/^\s+|\s+$/g, '').toUpperCase();
        if (!c || out.indexOf(c) > -1) continue;
        if (!IntuneImagingNaming.siteByCode(c)) U.fail(400, 'bad_request', c + ' is not an active Nimbus site. Pick sites from the list.');
        out.push(c);
    }
    if (out.length > 100) U.fail(400, 'bad_request', 'A dashboard names up to 100 sites.');
    return out;
};

IntuneImagingDashboards.flag = function (x) { return String(x) === '1' || String(x) === 'true'; };
IntuneImagingDashboards.body = function (g) {
    var U = IntuneImagingUtil, D = IntuneImagingDashboards, every = parseInt(g.getValue('u_every_seconds'), 10);
    var kiosk = g.getValue('u_kiosk');
    return { id: g.getUniqueValue(), name: String(g.getValue('u_name') || ''),
        pages: String(g.getValue('u_pages') || '').split(/\r?\n/).filter(function (x) { return x !== ''; }),
        everySeconds: every >= 10 && every <= 3600 ? every : 60, kiosk: kiosk === null || kiosk === '' ? true : D.flag(kiosk), teams: D.flag(g.getValue('u_teams')),
        account: String(g.getValue('u_account') || ''), sites: String(g.getValue('u_sites') || '').split(/[\s,;]+/).filter(function (x) { return x !== ''; }),
        active: D.flag(g.getValue('u_active')), updated: U.iso(g.getValue('sys_updated_on')), updatedBy: String(g.getValue('sys_updated_by') || '') };
};
// Every dashboard (all: turned-off ones too), active first, then by name.
IntuneImagingDashboards.list = function (all) {
    var g = new GlideRecord(IntuneImagingDashboards.TABLE), out = [];
    if (!all) g.addQuery('u_active', true);
    g.orderByDesc('u_active');
    g.orderBy('u_name');
    g.query();
    while (g.next()) out.push(IntuneImagingDashboards.body(g));
    return out;
};
// The dashboard ids a list of steps picks (Dashboard display steps turned on), in order, each once.
IntuneImagingDashboards.idsOf = function (steps) {
    var U = IntuneImagingUtil, ids = [];
    for (var i = 0; U.isArray(steps) && i < steps.length; i++) {
        var s = steps[i];
        if (!U.isObject(s) || s.type !== 'dashboard' || s.disabled === true || !U.isObject(s.params) || !U.isArray(s.params.dashboardIds)) continue;
        for (var k = 0; k < s.params.dashboardIds.length; k++) {
            var id = String(s.params.dashboardIds[k] || '');
            if (U.isSysId(id) && ids.indexOf(id) < 0) ids.push(id);
        }
    }
    return ids;
};
// Which task sequence versions (not retired) pick each dashboard: { dashboardId: [{ sequenceId, sequence, version, state }] }.
IntuneImagingDashboards.usedBy = function () {
    var U = IntuneImagingUtil, out = {}, v = new GlideRecord(U.TABLES.version);
    v.addQuery('u_steps', 'CONTAINS', 'dashboardIds');
    v.addQuery('u_state', '!=', 'retired');
    v.orderBy('u_version');
    v.query();
    while (v.next()) {
        var ids = IntuneImagingDashboards.idsOf(U.parseJson(v.getValue('u_steps'), []));
        for (var i = 0; i < ids.length; i++) {
            if (!out[ids[i]]) out[ids[i]] = [];
            out[ids[i]].push({ sequenceId: String(v.getValue('u_sequence') || ''), sequence: String(v.u_sequence.getDisplayValue() || ''),
                version: parseInt(v.getValue('u_version'), 10) || 0, state: String(v.getValue('u_state') || '') });
        }
    }
    return out;
};
// For a job's plan copy, when the job starts: the picked dashboards that are on, as they are now, with their sites.
IntuneImagingDashboards.snapshotFor = function (steps) {
    var ids = IntuneImagingDashboards.idsOf(steps), out = [];
    for (var i = 0; i < ids.length; i++) {
        var g = new GlideRecord(IntuneImagingDashboards.TABLE);
        if (!g.get(ids[i])) continue;
        var d = IntuneImagingDashboards.body(g);
        if (!d.active) continue;
        out.push({ id: d.id, name: d.name, pages: d.pages, everySeconds: d.everySeconds, kiosk: d.kiosk, teams: d.teams, account: d.account, sites: d.sites });
    }
    return out;
};
// plan.dashboards in the engine's shape (Get-NimbusDashboardList) for a device at site (code). Dashboards that name sites are
// offered only at those sites; when that leaves none, the device is offered them all, so a display never fails over its site.
IntuneImagingDashboards.forPlan = function (list, site) {
    var U = IntuneImagingUtil, all = U.isArray(list) ? list : [], code = String(site || '').toUpperCase(), here = [];
    for (var i = 0; i < all.length; i++) if (U.isObject(all[i]) && (!U.isArray(all[i].sites) || !all[i].sites.length || all[i].sites.indexOf(code) > -1)) here.push(all[i]);
    if (!here.length) here = all;
    return here.map(function (d) { return { name: d.name, pages: d.pages, everySeconds: d.everySeconds, kiosk: d.kiosk, teams: d.teams, account: d.account }; });
};
