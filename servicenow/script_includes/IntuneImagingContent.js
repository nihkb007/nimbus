/**
 * Nimbus content library and step library (Imaging > Content library, Step library). Windows images
 * (u_intune_img_windows_version) and driver packs (u_intune_img_driver_pack) are registered here;
 * files (scripts, images, provisioning packages, answer files) and custom steps are u_intune_img_media
 * rows (u_type script, image, ppkg, unattend, intunewin, office_xml, msi, vpn_profile, step). A file is uploaded to ServiceNow as an
 * attachment on its row, then published: hashed (SHA-256) and copied to the media container, where
 * devices download it through a read link made when the plan is built. A custom step wraps a script
 * from the library with questions a builder answers; the plan turns it into a run-script step. Nimbus reads a
 * script's own help and param() block (readPowerShell, never run), so each setting becomes a question and nobody
 * types a parameter name. Items are retired, never deleted: a retired item leaves the lists and the pickers.
 * In steps, content is referenced as { "content": "<media sys_id>" }. Sequence Builders and Nimbus
 * Admins only; approving Windows builds stays with admins (roleLimits.js), except the automatic approval of a newer build (autoMap).
 * Source of truth: servicenow/script_includes/IntuneImagingContent.js.
 */
var IntuneImagingContent = Class.create();
IntuneImagingContent.prototype = {
    FILE_KINDS: ['script', 'image', 'ppkg', 'unattend', 'intunewin', 'office_xml', 'msi', 'vpn_profile'],
    FIELD_TYPES: ['text', 'longtext', 'number', 'boolean', 'dropdown', 'content'],

    initialize: function (ctx) {
        this.ctx = ctx || { params: {}, query: {} };
        this.settings = IntuneImagingUtil.loadSettings();
        this.mapLog = [];
    },

    // GET /v1/content: everything the library and the Builder's pickers show.
    contentList: function () {
        var U = IntuneImagingUtil, T = U.TABLES;
        U.requireRole('builder');
        var used = this.usage();
        var out = { windows: [], drivers: [], files: [], steps: [], retired: [], canApprove: U.isNimbusAdmin(), azure: !!U.azure(this.settings) };
        var w = new GlideRecord(T.windows);
        w.orderByDesc('u_release');
        w.orderByDesc('u_build');
        w.query();
        while (w.next()) {
            var rel = String(w.getValue('u_release') || '');
            out.windows.push({ id: w.getUniqueValue(), name: String(w.getValue('u_name') || ''), release: rel, build: String(w.getValue('u_build') || ''),
                edition: String(w.getValue('u_edition') || ''), language: String(w.getValue('u_language') || ''), imageName: String(w.getValue('u_image_name') || ''),
                url: String(w.getValue('u_url') || ''), sha1: String(w.getValue('u_sha1') || ''), sha256: String(w.getValue('u_sha256') || ''),
                status: String(w.getValue('u_status') || 'new'), supportEnd: String(w.getValue('u_support_end') || ''), notes: String(w.getValue('u_notes') || ''),
                source: String(w.getValue('u_source')) === 'nimbus' ? 'nimbus' : 'microsoft', catalog: String(w.getValue('u_catalog') || ''), size: parseInt(w.getValue('u_size'), 10) || 0,
                updates: U.parseJson(w.getValue('u_updates'), []) || [], usedBy: used.release[rel.toUpperCase()] || 0 });
        }
        this.imageInfo(out);
        var d = new GlideRecord(T.driver);
        d.orderBy('u_manufacturer');
        d.orderBy('u_name');
        d.query();
        while (d.next()) {
            out.drivers.push({ id: d.getUniqueValue(), name: String(d.getValue('u_name') || ''), manufacturer: String(d.getValue('u_manufacturer') || ''),
                products: String(d.getValue('u_products') || ''), url: String(d.getValue('u_url') || ''), sha256: String(d.getValue('u_sha256') || ''),
                format: String(d.getValue('u_format') || 'cab'), extractArgs: String(d.getValue('u_extract_args') || ''), extractIn: String(d.getValue('u_extract_in') || 'winpe'),
                release: String(d.getValue('u_windows_release') || ''), active: this.flag(d.getValue('u_active')) });
        }
        var m = new GlideRecord(T.media);
        m.addQuery('u_type', 'IN', this.FILE_KINDS.concat(['step']).join(','));
        m.orderBy('u_name');
        m.orderByDesc('u_version');
        m.query();
        // Retired items stay out of the lists and pickers (out.retired, for Bring Back). A published script carries its own
        // words: its synopsis and the settings it asks for (scriptAbout).
        while (m.next()) {
            var row = this.mediaBody(m);
            row.usedBy = used.ids[row.id] || 0;
            if (row.state === 'retired') { out.retired.push(row); continue; }
            if (row.kind === 'script') row.about = this.scriptAbout(m, row);
            if (row.kind === 'step') out.steps.push(row); else out.files.push(row);
        }
        var st = new IntuneImagingStatus(), asks = st.getState('nimbus.state.driver_requests') || {};
        out.windowsSync = st.getState('nimbus.state.windows_sync');
        out.autoApprove = String(U.get(this.settings, 'nimbus.windows.auto_approve')) !== 'false';
        out.pinnedRetired = IntuneImagingPlan.pinnedToRetired();
        out.pinnedRetiredText = IntuneImagingPlan.pinnedToRetiredText(out.pinnedRetired);
        out.driverAsks = [];
        for (var k in asks) {
            if (!asks.hasOwnProperty(k) || !asks[k]) continue;
            out.driverAsks.push({ maker: asks[k].maker || '', model: asks[k].model || '', sku: asks[k].sku || '', os: asks[k].os || '',
                state: asks[k].state || '', message: asks[k].message || '', at: asks[k].ms || 0 });
        }
        this.useCounts(out.files.concat(out.retired));
        out.builtIn = this.builtIn();
        return { status: 200, body: out };
    },

    // Updated images for the Windows tab: the last request per release, the releases one can be built for, the next monthly date.
    imageInfo: function (out) {
        var U = IntuneImagingUtil, srv = new IntuneImagingServer(this.settings), rels = {}, list = [];
        // A build being waited for: read Nimbus Server's answers first (at most every 30 seconds unless one is open).
        var open = new GlideRecord(U.TABLES.media);
        open.addQuery('u_type', 'windows_image');
        open.addQuery('u_state', 'IN', srv.OPEN.join(','));
        open.setLimit(1);
        open.query();
        if (open.hasNext()) srv.sync(false);
        var m = new GlideRecord(U.TABLES.media);
        m.addQuery('u_type', 'windows_image');
        m.orderByDesc('sys_created_on');
        m.setLimit(100);
        m.query();
        while (m.next()) {
            var rel = String(m.getValue('u_version') || '');
            if (rels[rel]) continue;
            rels[rel] = { release: rel, state: String(m.getValue('u_state') || ''), message: String(m.getValue('u_message') || ''),
                at: U.msOf(m.getValue('sys_updated_on')), asked: U.msOf(m.getValue('sys_created_on')) };
        }
        var seen = {};
        for (var i = 0; i < out.windows.length; i++) {
            var w = out.windows[i];
            if (w.source !== 'microsoft' || w.status === 'retired' || !w.url || seen[w.release] || !IntuneImagingPlan.releaseRank(w.release)) continue;
            seen[w.release] = true;
            list.push({ release: w.release, inUse: w.usedBy > 0, last: rels[w.release] || null });
        }
        list.sort(function (a, b) { return IntuneImagingPlan.releaseRank(b.release) - IntuneImagingPlan.releaseRank(a.release); });
        var today = String(new GlideDateTime().getLocalDate().getValue()), y = parseInt(today.slice(0, 4), 10), mo = parseInt(today.slice(5, 7), 10);
        var day = IntuneImagingServer.dayAfterPatchTuesday(y, mo);
        if (parseInt(today.slice(8, 10), 10) > day) { mo++; if (mo > 12) { mo = 1; y++; } day = IntuneImagingServer.dayAfterPatchTuesday(y, mo); }
        out.images = { releases: list, monthly: U.get(this.settings, 'nimbus.windows.monthly_images') !== 'false',
            next: y + '-' + (mo < 10 ? '0' : '') + mo + '-' + (day < 10 ? '0' : '') + day, serverProblem: srv.channelReady() };
    },
    // POST /v1/content/windows/build { release }: Build Updated Image. Nimbus Server adds the newest monthly updates to
    // Microsoft's build of the release; the result arrives as a New build (an hour or more later).
    contentWindowsBuild: function () {
        var U = IntuneImagingUtil, b = this.body();
        U.requireRole('builder');
        // Updated Windows images are parked (Windows updates come from Intune): no build, so nothing can hold up a live job.
        if (String(U.get(this.settings, 'nimbus.windows.monthly_images')) !== 'true') U.fail(409, 'parked', 'Updated Windows images are turned off: devices get Microsoft\'s image and Intune installs the updates. Turn on Monthly Updated Windows Images in Settings to build one.');
        return { status: 200, body: new IntuneImagingServer(this.settings).buildWindowsImage(this.str(b.release, 20), 'library') };
    },

    // POST /v1/content/windows { id?, name, release, build, edition, language, imageName, url, sha1, sha256, status, supportEnd, notes }
    // A Nimbus image keeps its file, build and hash (they come from Nimbus Server); only its name, state, support date and notes change.
    contentWindowsSave: function () {
        var U = IntuneImagingUtil, b = this.body();
        U.requireRole('builder');
        var w = new GlideRecord(U.TABLES.windows);
        if (b.id) { if (!U.isSysId(b.id) || !w.get(b.id)) U.fail(404, 'not_found', 'No such Windows image'); } else w.initialize();
        if (b.id && String(w.getValue('u_source')) === 'nimbus') return this.saveNimbusImage(w, b);
        var rel = this.str(b.release, 20).toUpperCase();
        if (!/^(W10 )?\d{2}H\d$/.test(rel)) U.fail(400, 'bad_request', 'Release looks like 25H2, or W10 22H2 for Windows 10');
        var url = this.str(b.url, 1000);
        if (!IntuneImagingPlan.windowsUrlAllowed(url)) U.fail(400, 'bad_request', 'The download must be https, or http on Microsoft\'s ESD hosts');
        var sha1 = this.str(b.sha1, 40).toLowerCase(), sha256 = this.str(b.sha256, 64).toLowerCase();
        if (!(/^[0-9a-f]{40}$/.test(sha1) || /^[0-9a-f]{64}$/.test(sha256))) U.fail(400, 'bad_request', 'A SHA-1 or SHA-256 from Microsoft\'s catalog is required');
        var status = String(b.status || 'new');
        if (['new', 'testing', 'approved', 'retired'].indexOf(status) < 0) U.fail(400, 'bad_request', 'Unknown status');
        if ((status === 'approved' || status === 'retired') && !U.isNimbusAdmin()) U.fail(403, 'forbidden', 'Only a Nimbus Admin approves or retires a Windows image');
        var set = { u_name: this.str(b.name, 200) || ('Windows ' + (/^W10 /.test(rel) ? '10 ' + rel.slice(4) : '11 ' + rel) + ' ' + this.str(b.build, 40)),
            u_release: rel, u_build: this.str(b.build, 40), u_edition: this.str(b.edition, 60) || 'Enterprise', u_language: this.str(b.language, 20) || 'en-US',
            u_image_name: this.str(b.imageName, 200), u_url: url, u_sha1: sha1, u_sha256: sha256, u_status: status, u_notes: this.str(b.notes, 1000) };
        if (!set.u_image_name) U.fail(400, 'bad_request', 'The image name inside the ESD is required (for example Windows 11 Enterprise)');
        if (b.supportEnd !== undefined) set.u_support_end = this.str(b.supportEnd, 20);
        if (!b.id) set.u_catalog = 'Added by hand';
        for (var k in set) if (set.hasOwnProperty(k)) w.setValue(k, set[k]);
        var id = b.id ? (w.update(), w.getUniqueValue()) : w.insert();
        if (!id) U.fail(409, 'conflict', 'ServiceNow refused the change (only a Nimbus Admin changes an approved Windows image)');
        return { status: 200, body: { id: id } };
    },

    saveNimbusImage: function (w, b) {
        var U = IntuneImagingUtil, status = String(b.status || 'new');
        if (['new', 'testing', 'approved', 'retired'].indexOf(status) < 0) U.fail(400, 'bad_request', 'Unknown status');
        if ((status === 'approved' || status === 'retired') && !U.isNimbusAdmin()) U.fail(403, 'forbidden', 'Only a Nimbus Admin approves or retires a Windows image');
        if (b.name) w.setValue('u_name', this.str(b.name, 160));
        w.setValue('u_status', status);
        if (b.supportEnd !== undefined) w.setValue('u_support_end', this.str(b.supportEnd, 20));
        if (b.notes !== undefined) w.setValue('u_notes', this.str(b.notes, 1000));
        if (!w.update()) U.fail(409, 'conflict', 'ServiceNow refused the change (only a Nimbus Admin changes an approved Windows image)');
        return { status: 200, body: { id: w.getUniqueValue() } };
    },

    // POST /v1/content/windows/sync: reads Microsoft's media catalogs (products.xml, as the Media
    // Creation Tool does) and adds every Enterprise volume x64 build it does not have yet, as New,
    // with Microsoft's link and hash. Catalogs that Microsoft ships as a cabinet (MSCF) are left to
    // Nimbus Server, which can open them. Never changes or removes a build it already has.
    contentWindowsSync: function () {
        IntuneImagingUtil.requireRole('builder');
        return { status: 200, body: this.syncWindowsCatalog(gs.getUserDisplayName()) };
    },
    // Reads Microsoft's catalogs and adds new builds as New. No role check here: the API above checks the
    // caller, and the daily scheduled job runs it as the system. Records when it ran for Imaging > Status.
    syncWindowsCatalog: function (by) {
        var U = IntuneImagingUtil, T = U.TABLES;
        var cats = IntuneImagingContent.catalogLinks(U.get(this.settings, 'nimbus.windows.catalogs'));
        var lang = (U.get(this.settings, 'nimbus.windows.language') || 'en-us').toLowerCase();
        var out = { checked: [], added: [], waiting: [] };
        for (var ci = 0; ci < cats.length; ci++) {
            var rel = cats[ci].release || 'Microsoft\'s catalog' + (cats.length > 1 ? ' ' + (ci + 1) : '');
            var rm = new sn_ws.RESTMessageV2();
            rm.setEndpoint(cats[ci].url);
            rm.setHttpMethod('get');
            rm.setHttpTimeout(60000);
            var resp = rm.execute(), body = String(resp.getBody() || '');
            if (resp.getStatusCode() !== 200) { out.waiting.push(rel + ': Microsoft did not answer (' + (resp.getStatusCode() || resp.getErrorMessage()) + ')'); continue; }
            if (body.indexOf('MSCF') === 0) { out.waiting.push(rel + ': Microsoft ships this catalog as a cabinet; Nimbus Server reads it'); continue; }
            out.checked.push(rel);
            var re = /<File\b[^>]*>([\s\S]*?)<\/File>/g, m;
            while ((m = re.exec(body)) !== null) {
                var f = m[1], tag = function (n) { var x = new RegExp('<' + n + '>([^<]*)</' + n + '>').exec(f); return x ? x[1] : ''; };
                var name = tag('FileName');
                if (name.indexOf('CLIENTBUSINESS_VOL_x64FRE_') < 0 || tag('LanguageCode').toLowerCase() !== lang || tag('Architecture') !== 'x64') continue;
                var url = tag('FilePath'), sha256 = tag('Sha256').toLowerCase(), sha1 = tag('Sha1').toLowerCase();
                if (!url || !(sha256 || sha1)) continue;
                // The release comes from Microsoft's own file name (26h2 gives 26H2), else from the link's label in the setting.
                var parts = name.split('.'), fileRel = IntuneImagingContent.releaseOfFile(name) || cats[ci].release;
                if (!fileRel) { if (out.waiting.indexOf(rel + ': a file without a release in its name was left out') < 0) out.waiting.push(rel + ': a file without a release in its name was left out'); continue; }
                // A Windows 10 catalog (builds 1904x) files its releases as W10 22H2.
                var w10f = /^1904d$/.test(parts[0]);
                var a = this.addCatalogFile({ url: url, sha256: sha256, sha1: sha1, build: parts[0] + '.' + parts[1], release: (w10f && !/^W10 /i.test(fileRel) ? 'W10 ' : '') + fileRel,
                    family: w10f ? 'W10' : 'W11', source: this.MICROSOFT, fileName: name, by: 'ServiceNow' }, null);
                if (a) out.added.push(a);
            }
        }
        // Microsoft's Media Creation Tool catalogs (Windows 10, and Windows 11 releases ServiceNow has no link for yet) are
        // cabinet files: Nimbus Server opens them (windows-catalog). Read the last answer, then ask again.
        var asked = this.catalogAnswer(out), srv = new IntuneImagingServer(this.settings);
        if (!srv.channelReady()) {
            try {
                asked = { request: srv.send('windows-catalog', 'Windows catalogs (' + lang + ')', 'Windows', { language: lang }), requestAt: U.iso(new GlideDateTime()) };
                out.waiting.push('Nimbus Server is reading Microsoft\'s other catalogs; new builds from them show up within a few minutes');
            } catch (e) { out.waiting.push('Nimbus Server could not be asked to read Microsoft\'s other catalogs'); }
        }
        var prev = new IntuneImagingStatus().getState('nimbus.state.windows_sync') || {};
        new IntuneImagingStatus().setState('nimbus.state.windows_sync', { at: U.iso(new GlideDateTime()), by: by || 'schedule', checked: out.checked, added: out.added, waiting: out.waiting,
            request: asked ? asked.request : '', requestAt: asked ? asked.requestAt : '', sources: out.sources || prev.sources || null,
            osdVersion: out.osdVersion || prev.osdVersion || '', catalogAt: out.catalogAt || prev.catalogAt || '', mapped: this.keepMapped(prev.mapped, this.mapLog) });
        out.mapped = this.mapLog.slice(0);
        return out;
    },
    MICROSOFT: 'Microsoft (Media Creation Tool catalog)',
    // The last automatic approvals and retirements (newest first, at most 10), for the Content page.
    keepMapped: function (old, add) {
        var at = IntuneImagingUtil.iso(new GlideDateTime()), list = [];
        for (var i = 0; i < add.length; i++) list.push({ at: at, text: add[i] });
        return list.concat(IntuneImagingUtil.isArray(old) ? old : []).slice(0, 10);
    },
    isOsd: function (catalog) { return /^OSDCloud/i.test(String(catalog || '')); },
    // Whether OSDCloud's catalog has builds of a Windows family (W10 or W11): from the server's last answer (sources per family)
    // when it says, else from the builds already here.
    osdHasFamily: function (w10, osdFam) {
        var fam = w10 ? 'W10' : 'W11';
        if (osdFam && osdFam.hasOwnProperty(fam)) return osdFam[fam] === true;
        var gr = new GlideRecord(IntuneImagingUtil.TABLES.windows);
        gr.addQuery('u_catalog', 'STARTSWITH', 'OSDCloud');
        gr.addQuery('u_release', w10 ? 'STARTSWITH' : 'NOT LIKE', 'W10');
        gr.setLimit(1);
        gr.query();
        return gr.hasNext();
    },
    // A release is in use when an approved task sequence version for real devices names it (lab sequences are left out).
    releaseInUse: function (rel) {
        var v = new GlideRecord(IntuneImagingUtil.TABLES.version);
        v.addQuery('u_state', 'approved');
        v.addQuery('u_windows_release', rel);
        v.query();
        while (v.next()) {
            var sq = v.u_sequence.getRefRecord();
            var lab = sq && sq.isValidRecord() ? String(sq.getValue('u_lab')) : '';
            if (lab !== '1' && lab !== 'true') return true;
        }
        return false;
    },
    // Windows builds map themselves (nimbus.windows.auto_approve, on by default): a build newer than every build of its release
    // becomes the build devices get, and every older build of that release is retired (a status change; nothing is deleted),
    // so "release, latest approved build" always resolves to the newest and no device installs an old image. OSDCloud's
    // catalog comes first: a Microsoft build is approved only for a family OSDCloud has nothing for and a release with no
    // approved OSDCloud build. Only a release in use (an approved build, or an approved task sequence that names it) is
    // approved; the first build of a new release waits for an admin. Nimbus images are left as they are. The rule is
    // the admin's (the setting), not the caller's, so the role check of the Windows versions rule is passed over
    // (setWorkflow false) for these status changes only. dry: decide and say, change nothing.
    // Returns { approved, retired: [], note } and adds a line to this.mapLog for each change.
    autoMap: function (id, osdFam, dry) {
        var U = IntuneImagingUtil, P = IntuneImagingPlan, out = { approved: '', retired: [], note: '' };
        if (String(U.get(this.settings, 'nimbus.windows.auto_approve')) === 'false') { out.note = 'Automatic approval is off in Settings.'; return out; }
        var w = new GlideRecord(U.TABLES.windows);
        if (!w.get(id) || String(w.getValue('u_source')) === 'nimbus') { out.note = 'Not a catalog build.'; return out; }
        var rel = String(w.getValue('u_release') || ''), build = String(w.getValue('u_build') || ''), status = String(w.getValue('u_status') || 'new');
        var osd = this.isOsd(w.getValue('u_catalog')), w10 = /^W10 /.test(rel), label = rel + ' ' + build;
        if (status === 'retired') { out.note = label + ' is retired, so it is left as it is.'; return out; }
        var all = new GlideRecord(U.TABLES.windows), older = [], inUse = false, osdApproved = false;
        all.addQuery('u_release', rel);
        all.addQuery('u_source', '!=', 'nimbus');
        all.query();
        while (all.next()) {
            if (all.getUniqueValue() === id) continue;
            var ob = String(all.getValue('u_build') || ''), os = String(all.getValue('u_status') || 'new');
            if (P.compareBuilds(ob, build) >= 0) { out.note = label + ' is not the newest build of ' + rel + ' (' + ob + ' is here), so it is left as it is.'; return out; }
            if (os === 'approved') { inUse = true; if (this.isOsd(all.getValue('u_catalog'))) osdApproved = true; }
            if (os !== 'retired') older.push({ id: all.getUniqueValue(), build: ob, status: os, osd: this.isOsd(all.getValue('u_catalog')) });
        }
        if (!osd && (this.osdHasFamily(w10, osdFam) || osdApproved)) {
            out.note = label + ' comes from Microsoft\'s catalog, which is only the backup: OSDCloud has builds of Windows ' + (w10 ? '10' : '11') + ', so it stays ' + status + '.';
            return out;
        }
        if (!inUse && status !== 'approved') inUse = this.releaseInUse(rel);
        if (!inUse && status !== 'approved') { out.note = 'No build of ' + rel + ' is approved and no approved task sequence uses ' + rel + ' yet, so ' + label + ' waits for an admin.'; return out; }
        var day = String(new GlideDateTime().getDate()), from = osd ? 'OSDCloud' : 'Microsoft';
        if (status !== 'approved') {
            out.approved = label;
            if (!dry) {
                w.setValue('u_status', 'approved');
                w.setValue('u_notes', (String(w.getValue('u_notes') || '') + ' Approved automatically on ' + day + ': the newest build of ' + rel + ' (from ' + from + ').').replace(/^ /, '').slice(0, 1000));
                w.setWorkflow(false);
                w.update();
                this.mapLog.push('Approved ' + label + ' (' + from + ')');
            }
        }
        for (var i = 0; i < older.length; i++) {
            out.retired.push(rel + ' ' + older[i].build + ' (was ' + older[i].status + ')');
            if (dry) continue;
            var o = new GlideRecord(U.TABLES.windows);
            if (!o.get(older[i].id)) continue;
            o.setValue('u_status', 'retired');
            o.setValue('u_notes', (String(o.getValue('u_notes') || '') + ' Retired automatically on ' + day + ': ' + build + ' (from ' + from + ') is the newest build of ' + rel + '.').replace(/^ /, '').slice(0, 1000));
            o.setWorkflow(false);
            o.update();
            this.mapLog.push('Retired ' + rel + ' ' + older[i].build + ', ' + build + ' replaced it');
        }
        return out;
    },
    // Nimbus Server's answer to the last windows-catalog request, when it has come: new builds are added as New. Returns the
    // request still waiting for an answer (to keep it in the state), or null. Called by the check above and by Nimbus Server's sync.
    catalogAnswer: function (out) {
        var U = IntuneImagingUtil, st = new IntuneImagingStatus(), state = st.getState('nimbus.state.windows_sync') || {};
        if (!state.request) return null;
        var res = null;
        try { res = new IntuneImagingServer(this.settings).getJson('results/' + state.request + '.json'); } catch (e) { res = null; }
        if (!res || (res.state !== 'done' && res.state !== 'failed')) return { request: state.request, requestAt: state.requestAt };
        var mine = !out;
        out = out || { added: [], waiting: [] };
        if (res.state === 'failed') out.waiting.push('Nimbus Server could not read Microsoft\'s catalogs: ' + String(res.message || '').slice(0, 200));
        var win = res.result && U.isObject(res.result.windows) ? res.result.windows : {};
        var files = U.isArray(win.files) ? win.files : [];
        // Which catalog answered each family (OSDCloud first, Microsoft's Media Creation Tool catalog as the backup).
        var osdFam = null;
        if (U.isObject(win.sources)) {
            out.sources = {};
            osdFam = {};
            for (var fam in win.sources) {
                if (!win.sources.hasOwnProperty(fam)) continue;
                out.sources[String(fam)] = String(win.sources[fam] || '').slice(0, 120);
                osdFam[String(fam)] = this.isOsd(win.sources[fam]);
            }
        }
        if (win.osdVersion) out.osdVersion = String(win.osdVersion).slice(0, 40);
        out.catalogAt = U.iso(new GlideDateTime());
        for (var i = 0; i < files.length; i++) { var a = this.addCatalogFile(files[i], osdFam); if (a) out.added.push(a); }
        if (mine) {
            state.request = '';
            state.added = (state.added || []).concat(out.added);
            state.waiting = out.waiting;
            state.catalogAt = out.catalogAt;
            if (out.sources) state.sources = out.sources;
            if (out.osdVersion) state.osdVersion = out.osdVersion;
            state.mapped = this.keepMapped(state.mapped, this.mapLog);
            st.setState('nimbus.state.windows_sync', state);
        }
        return null;
    },
    // One file from the catalogs Nimbus Server reads (OSDCloud's first, Microsoft's as the backup) as a New build, when it is
    // newer than every build of its release here (a release older than the family's newest one here is not added). Without a
    // release, it must be newer than every build of its family; it is named as the next release, and the notes say to check it.
    // Its source (f.source) is kept in Found in and the notes; then autoMap decides whether devices get it (osdFam: which
    // families OSDCloud answered).
    addCatalogFile: function (f, osdFam) {
        var U = IntuneImagingUtil, T = U.TABLES, url = String(f.url || ''), w10 = String(f.family) === 'W10';
        var sha256 = String(f.sha256 || '').toLowerCase(), sha1 = String(f.sha1 || '').toLowerCase(), build = String(f.build || '');
        if (!url || !IntuneImagingPlan.windowsUrlAllowed(url) || !/^\d+\.\d+$/.test(build)) return '';
        if (!/^[0-9a-f]{64}$/.test(sha256) && !/^[0-9a-f]{40}$/.test(sha1)) return '';
        var P = IntuneImagingPlan, rel = f.release ? String(f.release).toUpperCase() : '', guessed = false;
        var have = new GlideRecord(T.windows), newest = '', newestRel = '', topRank = 0, relNewest = '', relSeen = false;
        have.query();
        while (have.next()) {
            if (String(have.getValue('u_url')) === url) return '';
            var rel0 = String(have.getValue('u_release') || '');
            if (/^W10 /.test(rel0) !== w10 || String(have.getValue('u_source')) === 'nimbus') continue;
            var b0 = String(have.getValue('u_build') || '');
            if (!newest || P.compareBuilds(b0, newest) > 0) { newest = b0; newestRel = rel0; }
            topRank = Math.max(topRank, P.releaseRank(rel0));
            if (rel && rel0.toUpperCase() === rel) { relSeen = true; if (!relNewest || P.compareBuilds(b0, relNewest) > 0) relNewest = b0; }
        }
        if (rel) {
            if (relSeen ? P.compareBuilds(build, relNewest) <= 0 : P.releaseRank(rel) < topRank) return '';
        } else if (newest && P.compareBuilds(build, newest) <= 0) return '';
        if (!rel) {
            var m = /^(W10 )?(\d{2})H(\d)$/.exec(newestRel);
            rel = m ? (m[1] || '') + (parseInt(m[2], 10) + 1) + 'H2' : (w10 ? 'W10 22H2' : '26H2');
            guessed = true;
        }
        var lang = String((this.settings && U.get(this.settings, 'nimbus.windows.language')) || 'en-us').toLowerCase();
        var w = new GlideRecord(T.windows);
        w.initialize();
        w.setValue('u_name', (w10 ? 'Windows 10 Enterprise ' + rel.replace(/^W10 /, '') : 'Windows 11 Enterprise ' + rel) + ' ' + build + ' ' + lang);
        w.setValue('u_release', rel);
        w.setValue('u_build', build);
        w.setValue('u_edition', 'Enterprise');
        w.setValue('u_language', lang);
        w.setValue('u_image_name', w10 ? 'Windows 10 Enterprise' : 'Windows 11 Enterprise');
        w.setValue('u_url', url);
        if (/^[0-9a-f]{64}$/.test(sha256)) w.setValue('u_sha256', sha256);
        if (/^[0-9a-f]{40}$/.test(sha1)) w.setValue('u_sha1', sha1);
        // An older Nimbus Server reads only Microsoft's Media Creation Tool catalog and sends no source.
        var src = String(f.source || '').slice(0, 200) || this.MICROSOFT;
        w.setValue('u_status', 'new');
        w.setValue('u_catalog', src);
        w.setValue('u_notes', ('Source: ' + src + '. Found by ' + (f.by || 'Nimbus Server') + ' on ' + new GlideDateTime().getDate() + ' (' + String(f.fileName || '') + ').' +
            (guessed ? ' The catalog has not named this release for Nimbus yet: ' + rel + ' is a guess from the build, so check the name before you approve it.' : '')).slice(0, 1000));
        var id = w.insert();
        if (!id) return '';
        // A known release goes through the automatic rule. A new or guessed one never: it goes to Testing for a lab run and an
        // admin approves it (a guessed name is checked first).
        if (!guessed && relSeen) this.autoMap(id, osdFam, false);
        else this.newRelease(id, rel, build, guessed);
        return rel + ' ' + build;
    },
    // The first build of a release Nimbus has not seen: it goes to Testing (lab devices only, the same lab proof as a monthly
    // build gets; never Approved here), and the admins get an alert (email and the phone app). A status change the admin's
    // automatic rule makes, so the role check of the Windows versions rule is passed over (setWorkflow false).
    newRelease: function (id, rel, build, guessed) {
        var U = IntuneImagingUtil, w = new GlideRecord(U.TABLES.windows), label = IntuneImagingPlan.releaseLabel(rel);
        if (!w.get(id)) return;
        var testing = String(w.getValue('u_status')) === 'new';
        if (testing) {
            w.setValue('u_status', 'testing');
            w.setValue('u_notes', (String(w.getValue('u_notes') || '') + ' Moved to Testing automatically on ' + new GlideDateTime().getDate() +
                ': a new release, so lab devices image it first.').replace(/^ /, '').slice(0, 1000));
            w.setWorkflow(false);
            w.update();
            this.mapLog.push('Moved ' + rel + ' ' + build + ' to Testing (a new release)');
        }
        var text = 'New Windows release ' + rel + ' found: ' + label + ' build ' + build + (testing ? ' is in Testing for a lab run.' : ' was added.') +
            (guessed ? ' Check the release name, then approve it once the lab run passes.' : ' Approve it in Content once the lab run passes.');
        try { new IntuneImagingStatus().addAlert('warn', text); } catch (e) { gs.warn('Nimbus new Windows release alert not recorded: ' + (e && e.message ? e.message : e)); }
    },

    // POST /v1/content/drivers { id?, name, manufacturer, products, url, sha256, format, extractArgs, extractIn, release, active }
    contentDriverSave: function () {
        var U = IntuneImagingUtil, b = this.body();
        U.requireRole('builder');
        var d = new GlideRecord(U.TABLES.driver);
        if (b.id) { if (!U.isSysId(b.id) || !d.get(b.id)) U.fail(404, 'not_found', 'No such driver pack'); } else d.initialize();
        var url = this.str(b.url, 1000), sha = this.str(b.sha256, 64).toLowerCase();
        if (!/^https:\/\//i.test(url)) U.fail(400, 'bad_request', 'The driver pack must download over https');
        if (!/^[0-9a-f]{64}$/.test(sha)) U.fail(400, 'bad_request', 'The driver pack needs its SHA-256');
        var fmt = ['cab', 'zip', 'exe', 'msi'].indexOf(String(b.format)) > -1 ? String(b.format) : 'cab';
        var set = { u_name: this.str(b.name, 200), u_manufacturer: this.str(b.manufacturer, 60), u_products: this.str(b.products, 2000), u_url: url, u_sha256: sha,
            u_format: fmt, u_extract_args: this.str(b.extractArgs, 400), u_extract_in: b.extractIn === 'windows' ? 'windows' : 'winpe',
            u_windows_release: this.str(b.release, 20).toUpperCase(), u_active: b.active !== false };
        if (!set.u_name || !set.u_products) U.fail(400, 'bad_request', 'Give the pack a name and the models it covers');
        for (var k in set) if (set.hasOwnProperty(k)) d.setValue(k, set[k]);
        var id = b.id ? (d.update(), d.getUniqueValue()) : d.insert();
        return { status: 200, body: { id: id } };
    },

    // POST /v1/content/files { kind, name, notes, from? }: a new file row (the next version of name), ready for its upload.
    contentFileNew: function () {
        var U = IntuneImagingUtil, b = this.body();
        U.requireRole('builder');
        var kind = String(b.kind || '');
        if (this.FILE_KINDS.indexOf(kind) < 0) U.fail(400, 'bad_request', 'kind must be script, image, ppkg, unattend, intunewin, office_xml, msi or vpn_profile');
        var name = this.str(b.name, 120);
        if (!name) U.fail(400, 'bad_request', 'Give the file a name');
        // An installer carries the version an admin gives it (its ProductVersion), so steps can check a pair matches.
        var pv = kind === 'msi' ? this.str(b.productVersion, 40) : '';
        if (kind === 'msi' && !/^\d{1,5}(\.\d{1,6}){1,3}$/.test(pv)) U.fail(400, 'bad_request', 'Give the installer\'s version, numbers and dots like 5.1.18.314');
        var row = new GlideRecord(U.TABLES.media);
        row.initialize();
        row.setValue('u_type', kind);
        row.setValue('u_name', name);
        row.setValue('u_version', String(this.nextVersion(kind, name)));
        row.setValue('u_state', 'available');
        row.setValue('u_message', 'Waiting for the upload');
        row.setValue('u_notes', this.str(b.notes, 1000));
        if (pv) row.setValue('u_details', JSON.stringify({ productVersion: pv }));
        row.setValue('u_requested_by', gs.getUserID());
        return { status: 201, body: { id: row.insert() } };
    },

    // POST /v1/content/files/{id}/publish: hash the uploaded attachment and copy it to Azure.
    contentFilePublish: function () {
        var U = IntuneImagingUtil;
        U.requireRole('builder');
        var row = this.mediaRow(this.ctx.params.id);
        if (this.FILE_KINDS.indexOf(String(row.getValue('u_type'))) < 0) U.fail(400, 'bad_request', 'Only files are published here');
        if (row.getValue('u_path')) U.fail(409, 'conflict', 'This version is already published; upload a new version instead');
        var az = U.azure(this.settings);
        if (!az) U.fail(409, 'not_configured', 'Set the storage account and the storage key in Imaging > Settings first');
        var att = this.latestFile(row.getUniqueValue());
        if (!att) U.fail(409, 'conflict', 'Upload the file first');
        var size = parseInt(att.getValue('size_bytes'), 10) || 0, kindNow = String(row.getValue('u_type')), rawName = String(att.getValue('file_name') || 'file');
        // An Intune app package may be up to 2 GB; every other file up to 200 MB. An Office configuration is checked before it is published.
        this.fileRules(kindNow, rawName, size);
        // A Secure Client profile is checked before it is published; its contents are never shown or logged (internal host names).
        if (kindNow === 'vpn_profile') {
            if (!/\.xml$/i.test(rawName)) U.fail(400, 'bad_request', 'A Secure Client profile is a .xml file');
            var vwhy = this.vpnProfileProblem(size >= 204800 ? null : this.attachmentText(att.getUniqueValue(), 204800));
            if (vwhy) U.fail(400, 'bad_request', vwhy);
        }
        if (kindNow === 'office_xml') {
            var why = this.officeXmlProblem(size > 100000 ? null : this.attachmentText(att.getUniqueValue(), 20000));
            if (why) U.fail(400, 'bad_request', why);
        }
        var fileName = rawName.replace(/[^A-Za-z0-9._-]/g, '_');
        var sha;
        try { sha = String(new GlideDigest().getSHA256HexFromInputStream(new GlideSysAttachment().getContentStream(att.getUniqueValue()))).toLowerCase(); }
        catch (e) { U.fail(500, 'server_error', 'ServiceNow could not hash the file'); }
        var path = this.blobPath(row, fileName);
        var container = U.get(this.settings, 'nimbus.azure.media_container');
        var sas = U.blobSas({ account: az.account, key: az.key, container: container, permissions: 'cw', minutes: 30, resource: 'b', path: path });
        var rm = new sn_ws.RESTMessageV2();
        rm.setEndpoint(az.endpoint + '/' + container + '/' + U.encodePath(path) + '?' + sas.query);
        rm.setHttpMethod('put');
        rm.setHttpTimeout(Math.min(900000, Math.max(120000, Math.ceil(size / 1048576) * 1000)));
        rm.setRequestHeader('x-ms-version', U.SAS_VERSION);
        rm.setRequestHeader('x-ms-blob-type', 'BlockBlob');
        rm.setRequestHeader('Content-Type', String(att.getValue('content_type') || 'application/octet-stream'));
        rm.setRequestBodyFromAttachment(att.getUniqueValue());
        var resp = rm.execute();
        if (resp.getStatusCode() !== 201) U.fail(502, 'azure_failed', 'Azure did not take the file (' + (resp.getStatusCode() || resp.getErrorMessage()) + ')');
        row.setValue('u_path', path);
        row.setValue('u_sha256', sha);
        row.setValue('u_size', String(size));
        row.setValue('u_message', 'Published ' + fileName);
        // A published script never changes, so what it asks for is read once here and kept with it (scriptAbout).
        if (kindNow === 'script' && /\.ps1$/i.test(rawName)) {
            var det0 = U.parseJson(row.getValue('u_details'), {}) || {};
            det0.read = this.aboutOf(this.readScript(row));
            row.setValue('u_details', JSON.stringify(det0));
        }
        row.update();
        gs.info('Nimbus content ' + row.getValue('u_name') + ' v' + row.getValue('u_version') + ' published by ' + gs.getUserName());
        return { status: 200, body: this.mediaBody(row) };
    },

    // POST /v1/content/files/{id}/parts-publish { parts: [attachment sys_ids in order], size, sha256, fileName }: a large file the
    // page uploaded in 50 MB pieces (<fileName>.part0001 and on, each an attachment on the row, so no request runs into a
    // ServiceNow time limit). Checked with publish's rules, then the plan is saved on the row (u_details.upload) and
    // parts-continue copies the pieces to Azure. The SHA-256 is the page's; devices check it again before they use the file,
    // so a wrong hash fails safely. Office configurations and Secure Client profiles are small and keep the one-piece publish.
    contentFilePartsPublish: function () {
        var U = IntuneImagingUtil, b = this.body();
        U.requireRole('builder');
        var row = this.mediaRow(this.ctx.params.id), kind = String(row.getValue('u_type'));
        if (this.FILE_KINDS.indexOf(kind) < 0) U.fail(400, 'bad_request', 'Only files are published here');
        if (kind === 'office_xml' || kind === 'vpn_profile') U.fail(400, 'bad_request', 'Upload this kind of file in one piece');
        if (row.getValue('u_path')) U.fail(409, 'conflict', 'This version is already published; upload a new version instead');
        if (!U.azure(this.settings)) U.fail(409, 'not_configured', 'Set the storage account and the storage key in Imaging > Settings first');
        var rawName = this.str(b.fileName, 200), size = Number(b.size), sha = this.str(b.sha256, 64).toLowerCase(), ids = b.parts;
        if (!rawName) U.fail(400, 'bad_request', 'fileName is required');
        if (!(size > 0) || Math.floor(size) !== size) U.fail(400, 'bad_request', 'size must be the file size in bytes');
        if (!/^[0-9a-f]{64}$/.test(sha)) U.fail(400, 'bad_request', 'sha256 must be 64 hex characters');
        if (!ids || typeof ids !== 'object' || typeof ids.length !== 'number' || ids.length < 1 || ids.length > 100) U.fail(400, 'bad_request', 'parts must list 1 to 100 uploaded pieces in order');
        this.fileRules(kind, rawName, size);
        var fileName = rawName.replace(/[^A-Za-z0-9._-]/g, '_'), seen = {}, list = [], sum = 0, type = '';
        for (var i = 0; i < ids.length; i++) {
            var id = String(ids[i]), want = fileName + '.part' + this.pad4(i + 1);
            if (!U.isSysId(id) || seen[id]) U.fail(400, 'bad_request', 'Part ' + (i + 1) + ' is not a valid attachment');
            seen[id] = 1;
            var a = new GlideRecord('sys_attachment');
            if (!a.get(id) || String(a.getValue('table_name')) !== U.TABLES.media || String(a.getValue('table_sys_id')) !== row.getUniqueValue()) U.fail(400, 'bad_request', 'Part ' + (i + 1) + ' is not uploaded to this item');
            if (String(a.getValue('file_name') || '').replace(/[^A-Za-z0-9._-]/g, '_') !== want) U.fail(400, 'bad_request', 'Part ' + (i + 1) + ' must be named ' + want);
            var ps = parseInt(a.getValue('size_bytes'), 10) || 0;
            if (ps < 1 || ps > 100 * 1048576) U.fail(400, 'bad_request', 'Part ' + (i + 1) + ' must be 1 byte to 100 MB');
            sum += ps;
            if (!type) type = String(a.getValue('content_type') || '');
            list.push(id);
        }
        if (sum !== size) U.fail(400, 'bad_request', 'The parts add up to ' + sum + ' bytes, not ' + size);
        var d = U.parseJson(row.getValue('u_details'), {});
        if (!U.isObject(d)) d = {};
        d.upload = { parts: list, size: size, sha256: sha, file: fileName, path: this.blobPath(row, fileName), type: type || 'application/octet-stream', copied: 0, by: gs.getUserName() };
        var text = JSON.stringify(d);
        if (text.length > 16000) U.fail(400, 'bad_request', 'Too many parts');
        row.setValue('u_details', text);
        row.setValue('u_message', 'Copying to Azure: 0 of ' + list.length);
        row.update();
        return { status: 200, body: { done: false, copied: 0, total: list.length } };
    },

    // POST /v1/content/files/{id}/parts-continue: copies the next one or two pieces to Azure (Put Block, each checked with its
    // MD5) and records how far it got, so the page calls it again until done. After the last piece it joins them (Put Block
    // List), reads the blob's size back from Azure and publishes the row the way publish does. The page shows the progress;
    // when it is closed part way, opening the item again offers Continue, which picks up here. Nothing is deleted.
    contentFilePartsContinue: function () {
        var U = IntuneImagingUtil;
        U.requireRole('builder');
        var row = this.mediaRow(this.ctx.params.id), d = U.parseJson(row.getValue('u_details'), {}), p = U.isObject(d) ? d.upload : null;
        var total = p && p.parts ? p.parts.length : 0;
        if (row.getValue('u_path')) return { status: 200, body: { done: true, copied: total, total: total, item: this.mediaBody(row) } };
        if (!total) U.fail(409, 'conflict', 'Upload the file first');
        var az = U.azure(this.settings);
        if (!az) U.fail(409, 'not_configured', 'Set the storage account and the storage key in Imaging > Settings first');
        var container = U.get(this.settings, 'nimbus.azure.media_container');
        var sas = U.blobSas({ account: az.account, key: az.key, container: container, permissions: 'rcw', minutes: 30, resource: 'b', path: p.path });
        var blob = az.endpoint + '/' + container + '/' + U.encodePath(p.path) + '?' + sas.query;
        var copied = parseInt(p.copied, 10) || 0, start = new Date().getTime(), n = 0;
        while (copied < total && (n === 0 || (n < 2 && new Date().getTime() - start < 20000))) {
            var attId = String(p.parts[copied]), a = new GlideRecord('sys_attachment');
            if (!a.get(attId) || String(a.getValue('table_sys_id')) !== row.getUniqueValue()) U.fail(409, 'conflict', 'Part ' + (copied + 1) + ' is missing; upload the file again');
            var rm = new sn_ws.RESTMessageV2();
            rm.setEndpoint(blob + '&comp=block&blockid=' + encodeURIComponent(this.blockId(copied)));
            rm.setHttpMethod('put');
            rm.setHttpTimeout(60000);
            rm.setRequestHeader('x-ms-version', U.SAS_VERSION);
            var md5 = '';
            try { md5 = String(new GlideDigest().getMD5Base64FromInputStream(new GlideSysAttachment().getContentStream(attId)) || ''); } catch (e) { md5 = ''; }
            if (md5) rm.setRequestHeader('Content-MD5', md5);
            rm.setRequestBodyFromAttachment(attId);
            var resp = rm.execute();
            if (resp.getStatusCode() !== 201) U.fail(502, 'azure_failed', 'Azure did not take part ' + (copied + 1) + ' (' + (resp.getStatusCode() || resp.getErrorMessage()) + ')');
            copied++;
            n++;
            p.copied = copied;
            row.setValue('u_details', JSON.stringify(d));
            row.setValue('u_message', 'Copying to Azure: ' + copied + ' of ' + total);
            row.update();
        }
        if (copied < total || new Date().getTime() - start > 40000) return { status: 200, body: { done: false, copied: copied, total: total } };
        var xml = [];
        for (var i = 0; i < total; i++) xml.push('<Latest>' + this.blockId(i) + '</Latest>');
        var bl = new sn_ws.RESTMessageV2();
        bl.setEndpoint(blob + '&comp=blocklist');
        bl.setHttpMethod('put');
        bl.setHttpTimeout(60000);
        bl.setRequestHeader('x-ms-version', U.SAS_VERSION);
        bl.setRequestHeader('x-ms-blob-content-type', String(p.type || 'application/octet-stream'));
        bl.setRequestHeader('Content-Type', 'application/xml');
        bl.setRequestBody('<?xml version="1.0" encoding="utf-8"?><BlockList>' + xml.join('') + '</BlockList>');
        var br = bl.execute();
        if (br.getStatusCode() !== 201) U.fail(502, 'azure_failed', 'Azure did not join the parts (' + (br.getStatusCode() || br.getErrorMessage()) + ')');
        var have = this.blobSize(blob);
        if (have !== p.size) U.fail(502, 'azure_failed', 'Azure has ' + have + ' bytes, expected ' + p.size + '; press Continue to try again');
        p.published = true;
        row.setValue('u_details', JSON.stringify(d));
        row.setValue('u_path', p.path);
        row.setValue('u_sha256', p.sha256);
        row.setValue('u_size', String(p.size));
        row.setValue('u_message', 'Published ' + p.file);
        row.update();
        gs.info('Nimbus content ' + row.getValue('u_name') + ' v' + row.getValue('u_version') + ' published by ' + gs.getUserName() + ' (' + total + ' parts)');
        return { status: 200, body: { done: true, copied: total, total: total, azureBytes: have, item: this.mediaBody(row) } };
    },

    // POST /v1/content/steps { id?, name, description, script, phase, purpose, timeoutMinutes, successCodes, sentence, fields }
    // A custom step: a published script with a question for each setting it takes. The questions come from the script itself
    // (readScript): each field's key is one of its settings and its kind of answer follows the setting (yes or no for a switch,
    // a number, a choice from its ValidateSet; text, long text or a library file for text). A setting the script requires is
    // asked or has a usual answer. A hidden question is not asked and its usual answer is used. sentence is how the step reads
    // in a sequence, with {Question words} where the builder's answer goes. Fields keep their order. A change to a step that a
    // task sequence uses makes the next version, so a running sequence never changes under anyone.
    contentStepSave: function () {
        var U = IntuneImagingUtil, b = this.body(), self = this;
        U.requireRole('builder');
        var name = this.str(b.name, 120);
        if (!name) U.fail(400, 'bad_request', 'Give the step a name');
        var script = this.mediaRow(String(b.script || ''));
        if (script.getValue('u_type') !== 'script' || !script.getValue('u_path')) U.fail(400, 'bad_request', 'Pick a published script from the content library');
        if (String(script.getValue('u_state')) === 'retired') U.fail(400, 'bad_request', 'That script is retired. Pick another one, or bring it back in the Content Library');
        if (!U.isArray(b.fields) || b.fields.length > 30) U.fail(400, 'bad_request', 'A step asks up to 30 questions');
        var read = this.readScript(script), strict = !read.problems.length, known = {}, seen = {}, fields = [];
        for (var r = 0; r < read.params.length; r++) known[read.params[r].name.toLowerCase()] = read.params[r];
        for (var i = 0; i < b.fields.length; i++) {
            var f = b.fields[i] || {}, key = String(f.key || ''), p = known[key.toLowerCase()] || null;
            if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key) || seen[key.toLowerCase()]) U.fail(400, 'bad_request', 'Question ' + (i + 1) + ' needs a setting of the script, used once');
            seen[key.toLowerCase()] = true;
            if (strict && !p) U.fail(400, 'bad_request', 'The script takes no setting called ' + key + '. Pick the script again and save');
            if (p && p.kind === 'none') U.fail(400, 'bad_request', p.label + ' cannot be a question. ' + p.why);
            var type = String(f.type || '');
            if (p) type = p.kind === 'switch' ? 'boolean' : p.kind === 'number' ? 'number' : p.kind === 'choice' ? 'dropdown' : ['text', 'longtext', 'content'].indexOf(type) >= 0 ? type : 'text';
            if (this.FIELD_TYPES.indexOf(type) < 0) U.fail(400, 'bad_request', 'Question ' + (i + 1) + ' has an unknown kind of answer');
            var label = this.str(f.label, 80);
            if (!label) U.fail(400, 'bad_request', 'Question ' + (i + 1) + ' needs the words builders are asked');
            var opts = p && p.kind === 'choice' ? p.choices.slice(0, 30) : U.isArray(f.options) ? f.options.slice(0, 30).map(function (x) { return self.str(x, 120); }) : [];
            var dv = f['default'];
            if (type === 'boolean') dv = dv === true || dv === 'true';
            else if (type === 'number') {
                dv = dv === '' || dv === null || dv === undefined ? '' : Number(dv);
                if (dv !== '' && isNaN(dv)) U.fail(400, 'bad_request', label + ': the usual answer must be a number');
                if (dv !== '' && p && p.min !== undefined && (dv < p.min || dv > p.max)) U.fail(400, 'bad_request', label + ': the usual answer must be from ' + p.min + ' to ' + p.max);
            } else if (type === 'dropdown') {
                dv = dv === null || dv === undefined ? '' : String(dv);
                if (dv && opts.indexOf(dv) < 0) U.fail(400, 'bad_request', label + ': the usual answer must be one of its choices');
            } else if (type === 'content') dv = U.isSysId(String(dv || '')) ? String(dv) : '';
            else dv = this.str(dv, 2000);
            var must = !!(p && p.mandatory), hidden = !!f.hidden;
            if (must && hidden && dv === '') U.fail(400, 'bad_request', 'The script needs ' + label + ', so ask it or give it a usual answer');
            var fo = { key: p ? p.name : key, label: label, type: type, required: type !== 'boolean' && (must || !!f.required), hidden: hidden, help: this.str(f.help, 300), options: opts };
            fo['default'] = dv;
            if (p) { fo.psType = p.type; fo.mandatory = must; if (p.min !== undefined) { fo.min = p.min; fo.max = p.max; } }
            fields.push(fo);
        }
        for (var k in known) {
            if (!known.hasOwnProperty(k) || !known[k].mandatory || known[k].hasDefault || seen[k]) continue;
            U.fail(400, 'bad_request', known[k].kind === 'none' ? 'The script needs ' + known[k].label + ', which a step cannot give it. ' + known[k].why : 'The script needs ' + known[k].label + ', so keep its question');
        }
        var codes = (U.isArray(b.successCodes) ? b.successCodes : [0, 3010]).map(function (x) { return parseInt(x, 10); })
            .filter(function (x) { return !isNaN(x) && x >= -2147483648 && x <= 4294967295; }).slice(0, 10);
        // purpose: the Step library group (as Add a step in the task sequence), Company settings unless given.
        var def = { description: this.str(b.description, 1000), script: script.getUniqueValue(), phase: b.phase === 'winpe' ? 'winpe' : b.phase === 'any' ? 'any' : 'firstboot',
            purpose: ['disk', 'windows', 'drivers', 'join', 'company', 'apps', 'branding', 'finish'].indexOf(String(b.purpose)) >= 0 ? String(b.purpose) : 'company',
            timeoutMinutes: Math.max(1, Math.min(240, parseInt(b.timeoutMinutes, 10) || 30)), successCodes: codes.length ? codes : [0, 3010],
            sentence: this.str(b.sentence, 300), fields: fields };
        var existing = b.id ? this.mediaRow(b.id) : null;
        if (existing && (String(existing.getValue('u_type')) !== 'step' || String(existing.getValue('u_state')) === 'retired')) U.fail(400, 'bad_request', 'That step is retired; bring it back first');
        // A name belongs to one step: a new or renamed step cannot take another step's name.
        if (!existing || String(existing.getValue('u_name')).toLowerCase() !== name.toLowerCase()) {
            var other = new GlideRecord(U.TABLES.media);
            other.addQuery('u_type', 'step');
            other.addQuery('u_name', name);
            other.addQuery('u_state', '!=', 'retired');
            other.setLimit(1);
            other.query();
            if (other.next()) U.fail(409, 'conflict', 'There is already a step called ' + name + '. Pick another name, or edit that step');
        }
        var row = new GlideRecord(U.TABLES.media);
        var inUse = existing ? (this.usage().ids[existing.getUniqueValue()] || 0) : 0;
        if (existing && !inUse) row = existing;
        else {
            row.initialize();
            row.setValue('u_type', 'step');
            row.setValue('u_version', String(this.nextVersion('step', name)));
            row.setValue('u_state', 'available');
            row.setValue('u_requested_by', gs.getUserID());
        }
        row.setValue('u_name', name);
        row.setValue('u_details', JSON.stringify(def));
        row.setValue('u_notes', def.description);
        row.setValue('u_message', 'Runs ' + script.getValue('u_name') + ' v' + script.getValue('u_version'));
        var id = row.isNewRecord() ? row.insert() : (row.update(), row.getUniqueValue());
        return { status: 200, body: { id: id, version: parseInt(row.getValue('u_version'), 10) || 1, newVersion: !!existing && !!inUse } };
    },

    // ================= scripts: what they ask for, and retiring =================
    // GET /v1/content/files/{id}/script (Step library): what a script asks for, read from its text and never run: its synopsis
    // and description, and each setting with its kind of answer, whether the script requires it, its usual answer and its help
    // (readPowerShell). Read only.
    contentScriptRead: function () {
        var U = IntuneImagingUtil;
        U.requireRole('builder');
        var row = this.mediaRow(this.ctx.params.id);
        if (String(row.getValue('u_type')) !== 'script') U.fail(400, 'bad_request', 'Only scripts are read here');
        var m = this.mediaBody(row), r = this.readScript(row);
        return { status: 200, body: { id: m.id, name: m.name, version: m.version, updated: m.updated, published: m.published, retired: m.state === 'retired', notes: m.notes,
            found: r.found, synopsis: r.synopsis, description: r.description, params: r.params, problems: r.problems } };
    },
    // The text of a library script (its uploaded .ps1, at most 512 KB), read by readPowerShell. Problems are plain sentences.
    readScript: function (row) {
        function fail(why) { return { found: false, synopsis: '', description: '', params: [], problems: [why] }; }
        var att = this.latestFile(row.getUniqueValue()), text = null;
        if (!att) return fail('The script file is not in ServiceNow, so Nimbus cannot read what it asks for.');
        if (!/\.ps1$/i.test(String(att.getValue('file_name') || ''))) return fail('This file is not a PowerShell script (.ps1), so a step cannot run it.');
        if ((parseInt(att.getValue('size_bytes'), 10) || 0) > 524288) return fail('This script is too large for Nimbus to read (over 512 KB).');
        try { text = this.attachmentText(att.getUniqueValue(), 524288); } catch (e) { text = null; }
        if (text === null) return fail('Nimbus could not read this script.');
        if (text.indexOf('\u0000') >= 0) return fail('This script is saved as UTF-16. Save it as UTF-8 and upload it again, so Nimbus can read it.');
        return IntuneImagingContent.readPowerShell(text);
    },
    // The short form kept with a script and shown in the lists: its synopsis and the settings it asks for, in plain words.
    aboutOf: function (r) {
        var asks = [], skipped = [];
        for (var i = 0; i < r.params.length; i++) {
            var p = r.params[i];
            if (p.kind === 'none') skipped.push(p.label);
            else asks.push({ label: p.label, kind: p.kind, required: !!(p.mandatory && !p.hasDefault), choices: p.choices.length });
        }
        return { v: 1, synopsis: String(r.synopsis || '').slice(0, 600), asks: asks.slice(0, 30), skipped: skipped.slice(0, 30), problem: r.problems.length ? r.problems[0] : '' };
    },
    // A script's about: kept with it since it was published, else read now (scripts published before it was kept).
    scriptAbout: function (m, body) {
        if (!body.published) return null;
        var det = IntuneImagingUtil.parseJson(m.getValue('u_details'), {}) || {};
        if (det.read && det.read.v === 1) return det.read;
        if (!/\.ps1$/i.test(String(body.file || body.path || ''))) return { v: 1, synopsis: '', asks: [], skipped: [], problem: 'Not a PowerShell script (.ps1), so a step cannot run it.' };
        return this.aboutOf(this.readScript(m));
    },
    // POST /v1/content/items/{id}/retire and /v1/content/items/{id}/restore: a library file, or a custom step (every version of
    // it), leaves the lists and pickers, or comes back. Nothing is deleted. An item that a task sequence version (not retired)
    // uses, or a script that a step runs, stays until they move on; a step comes back only with its script.
    contentItemRetire: function () { return this.itemState('retired'); },
    contentItemRestore: function () { return this.itemState('available'); },
    itemState: function (state) {
        var U = IntuneImagingUtil;
        U.requireRole('builder');
        var row = this.mediaRow(this.ctx.params.id), kind = String(row.getValue('u_type')), rows = [];
        if (kind !== 'step' && this.FILE_KINDS.indexOf(kind) < 0) U.fail(400, 'bad_request', 'Only library files and steps are retired here');
        if (kind === 'step') {
            var all = new GlideRecord(U.TABLES.media);
            all.addQuery('u_type', 'step');
            all.addQuery('u_name', String(row.getValue('u_name')));
            all.query();
            while (all.next()) {
                if (String(all.getValue('u_state')) === state) continue;
                var one = new GlideRecord(U.TABLES.media);
                if (one.get(all.getUniqueValue())) rows.push(one);
            }
        } else if (String(row.getValue('u_state')) !== state) rows.push(row);
        var used = state === 'retired' ? this.usage().ids : {};
        for (var i = 0; i < rows.length; i++) {
            var x = rows[i], what = String(x.getValue('u_name')) + ' v' + x.getValue('u_version'), n = used[x.getUniqueValue()] || 0;
            if (n) U.fail(409, 'in_use', what + ' is in ' + n + ' task sequence version' + (n === 1 ? '' : 's') + ' that ' + (n === 1 ? 'is' : 'are') + ' not retired. Take it out first.');
            if (state === 'retired' && kind !== 'step') {
                var users = this.stepsUsing(x.getUniqueValue());
                if (users.length) U.fail(409, 'in_use', 'The step ' + users[0] + ' uses ' + what + '. Retire that step first.');
            }
            if (state !== 'retired' && kind === 'step') {
                var sid = String((U.parseJson(x.getValue('u_details'), {}) || {}).script || ''), sc = new GlideRecord(U.TABLES.media);
                if (U.isSysId(sid) && sc.get(sid) && String(sc.getValue('u_state')) === 'retired') U.fail(409, 'conflict', 'Its script ' + sc.getValue('u_name') + ' v' + sc.getValue('u_version') + ' is retired. Bring the script back first.');
            }
        }
        for (var j = 0; j < rows.length; j++) {
            rows[j].setValue('u_state', state);
            rows[j].update();
            gs.info('Nimbus content ' + rows[j].getValue('u_name') + ' v' + rows[j].getValue('u_version') + (state === 'retired' ? ' retired' : ' brought back') + ' by ' + gs.getUserName());
        }
        return { status: 200, body: { item: this.mediaBody(this.mediaRow(row.getUniqueValue())), changed: rows.length } };
    },
    // Custom steps (not retired) whose definition names this item, as their script or as a question's usual answer.
    stepsUsing: function (id) {
        var out = [], s = new GlideRecord(IntuneImagingUtil.TABLES.media);
        s.addQuery('u_type', 'step');
        s.addQuery('u_state', '!=', 'retired');
        s.addQuery('u_details', 'CONTAINS', id);
        s.setLimit(20);
        s.query();
        while (s.next()) out.push(String(s.getValue('u_name')) + ' v' + s.getValue('u_version'));
        return out;
    },

    // ================= Use in Sequences =================
    // A new version of a library file (a Secure Client installer or profile, the BitLocker script, a wallpaper, the ConfigMgr
    // client) goes into every task sequence whose current version uses an older version of it: each ticked one gets a new
    // version with the new id in place of the old one and notes that say what changed, submitted for approval. This never
    // approves; a Nimbus Admin approves each new version on its task sequence, as for any other.
    USE_INSPECT: ['msi', 'script', 'vpn_profile'],
    INSPECT_EXT: { msi: /\.msi$/i, script: /\.ps1$/i, vpn_profile: /\.xml$/i },

    // GET /v1/content/items/{id}/use: the task sequences that use an older version, what a new version of each would change,
    // and why one cannot get it yet. Also brings in Nimbus Server's reading of the file once it has answered.
    contentUseList: function () {
        var U = IntuneImagingUtil;
        U.requireRole('builder');
        var row = this.useItem(this.ctx.params.id);
        var inspect = this.inspectState(row);
        var item = this.mediaBody(row);
        item.inspect = inspect;
        var plans = this.usePlan(row, null);
        for (var i = 0; i < plans.length; i++) { delete plans[i].steps; delete plans[i].currentId; }
        return { status: 200, body: { item: item, sequences: plans, canApprove: U.isNimbusAdmin() } };
    },

    // POST /v1/content/items/{id}/use { sequences: [task sequence ids], submit: true }: one new version per ticked task
    // sequence, submitted for approval (submit false leaves them as Draft). A task sequence that cannot take it is skipped
    // with the reason; nothing else changes.
    contentUseApply: function () {
        var U = IntuneImagingUtil, T = U.TABLES, b = this.body();
        U.requireRole('builder');
        var row = this.useItem(this.ctx.params.id);
        var ids = U.isArray(b.sequences) ? b.sequences : [];
        if (!ids.length) U.fail(400, 'bad_request', 'Tick at least one task sequence');
        if (ids.length > 50) U.fail(400, 'bad_request', 'Tick 50 task sequences or fewer at a time');
        var only = {}, i;
        for (i = 0; i < ids.length; i++) if (U.isSysId(String(ids[i]))) only[String(ids[i])] = true;
        var submit = b.submit !== false, plans = this.usePlan(row, only), out = [], by = gs.getUserDisplayName();
        var what = String(row.getValue('u_name')) + ' v' + row.getValue('u_version');
        var builder = new IntuneImagingBuilder({ params: {}, query: {} });
        for (i = 0; i < plans.length; i++) {
            var p = plans[i];
            delete only[p.id];
            if (p.blocked) { out.push({ id: p.id, name: p.name, made: false, why: p.blocked }); continue; }
            var src = new GlideRecord(T.version);
            if (!src.get(p.currentId)) { out.push({ id: p.id, name: p.name, made: false, why: 'Its current version could not be read.' }); continue; }
            var latest = builder.latestVersion(p.id);
            var n = (latest ? parseInt(latest.getValue('u_version'), 10) : 0) + 1;
            var v = new GlideRecord(T.version);
            v.initialize();
            v.setValue('u_sequence', p.id);
            v.setValue('u_version', n);
            v.setValue('u_name', p.name + ' v' + n);
            v.setValue('u_state', 'draft');
            var fields = ['u_variables', 'u_gate', 'u_windows_release', 'u_windows_version', 'u_engine_version'];
            for (var f = 0; f < fields.length; f++) v.setValue(fields[f], src.getValue(fields[f]));
            v.setValue('u_steps', JSON.stringify(p.steps));
            v.setValue('u_notes', this.str('Use in Sequences: ' + what + ' in place of ' + p.usesText + '. ' + p.changes.join(' ') + ' Copied from v' + p.currentVersion + ' by ' + by + '.', 1000));
            var vid = v.insert();
            if (!vid) { out.push({ id: p.id, name: p.name, made: false, why: 'ServiceNow did not save the new version.' }); continue; }
            var state = 'draft';
            // Submitted the way the task sequence page submits (Draft first, then Awaiting approval), so the same rules run.
            if (submit) {
                var nv = new GlideRecord(T.version);
                if (nv.get(vid)) {
                    nv.setValue('u_state', 'awaiting_approval');
                    nv.update();
                    state = String(nv.getValue('u_state'));
                }
            }
            gs.info('Nimbus Use in Sequences: ' + p.name + ' v' + n + ' uses ' + what + ' (' + state + ') by ' + gs.getUserName());
            out.push({ id: p.id, name: p.name, made: true, versionId: vid, version: n, state: state });
        }
        for (var k in only) if (only.hasOwnProperty(k)) out.push({ id: k, name: '', made: false, why: 'It does not use an older version of ' + what + '.' });
        return { status: 200, body: { results: out, submitted: submit } };
    },

    // The file Use in Sequences works on: a published library file that is not retired.
    useItem: function (id) {
        var U = IntuneImagingUtil, row = this.mediaRow(id);
        if (this.FILE_KINDS.indexOf(String(row.getValue('u_type'))) < 0) U.fail(400, 'bad_request', 'Only library files go into task sequences here');
        if (!row.getValue('u_path')) U.fail(409, 'conflict', 'Publish this version first');
        if (String(row.getValue('u_state')) === 'retired') U.fail(409, 'conflict', 'This version is retired. Bring it back first.');
        return row;
    },
    // Older versions of the same file (same kind and name, a lower version number): id to version number.
    olderOf: function (row) {
        var out = {}, n = parseInt(row.getValue('u_version'), 10) || 0, o = new GlideRecord(IntuneImagingUtil.TABLES.media);
        o.addQuery('u_type', String(row.getValue('u_type')));
        o.addQuery('u_name', String(row.getValue('u_name')));
        o.query();
        while (o.next()) {
            var v = parseInt(o.getValue('u_version'), 10) || 0;
            if (v < n) out[o.getUniqueValue()] = v;
        }
        return out;
    },
    // One entry per task sequence whose current version uses an older version of the file: the steps of its new version
    // (checked as a save would check them), what changes, and why it is blocked ('' when it is not). only: ids to limit to.
    usePlan: function (row, only) {
        var U = IntuneImagingUtil, T = U.TABLES, older = this.olderOf(row), out = [], self = this, labels = {};
        var newId = row.getUniqueValue(), kind = String(row.getValue('u_type'));
        var pv = kind === 'msi' ? String((U.parseJson(row.getValue('u_details'), {}) || {}).productVersion || '') : '';
        var labelOf = function (id) {
            if (labels[id] === undefined) {
                var r = new GlideRecord(T.media);
                labels[id] = r.get(id) ? String(r.getValue('u_name')) + ' v' + r.getValue('u_version') : 'an item no longer in the library';
            }
            return labels[id];
        };
        var builder = new IntuneImagingBuilder({ params: {}, query: {} });
        var s = new GlideRecord(T.sequence);
        s.addNotNullQuery('u_current_version');
        s.orderBy('u_name');
        s.query();
        while (s.next()) {
            var sid = s.getUniqueValue();
            if (only && !only[sid]) continue;
            var cur = new GlideRecord(T.version);
            if (!cur.get(String(s.getValue('u_current_version')))) continue;
            var text = String(cur.getValue('u_steps') || ''), uses = [];
            for (var oid in older) if (older.hasOwnProperty(oid) && text.indexOf(oid) >= 0) uses.push(oid);
            if (!uses.length) continue;
            var sw = IntuneImagingContent.swapSteps(U.parseJson(text, []) || [], uses, newId, pv, function (otherId) { return self.partnerFor(otherId, pv); }, labelOf);
            var nums = uses.map(function (x) { return older[x]; }).sort(function (a, c) { return a - c; });
            var p = { id: sid, name: String(s.getValue('u_name')), lab: this.flag(s.getValue('u_lab')), active: this.flag(s.getValue('u_active')),
                currentId: cur.getUniqueValue(), currentVersion: parseInt(cur.getValue('u_version'), 10) || 0, uses: nums,
                usesText: 'v' + nums.join(' and v'), changes: sw.changes, blocked: '' };
            var open = new GlideRecord(T.version);
            open.addQuery('u_sequence', sid);
            open.addQuery('u_state', 'IN', 'draft,awaiting_approval');
            open.orderByDesc('u_version');
            open.setLimit(1);
            open.query();
            if (open.next()) p.blocked = 'Version ' + open.getValue('u_version') + ' is still ' + open.u_state.getDisplayValue() + '. Finish or discard it first, then come back here.';
            else {
                var problems = [];
                builder._lab = p.lab;
                p.steps = builder.checkSteps(sw.steps, problems);
                if (problems.length) p.blocked = 'The new version would not pass its checks. ' + problems.slice(0, 3).join(' ');
            }
            out.push(p);
        }
        return out;
    },
    // A Secure Client step pairs the VPN installer with the Start Before Login module, and both must be the same version. When
    // one moves to version pv, the other moves to the newest published version of its own item that is pv too. Its id, or ''.
    partnerFor: function (otherId, pv) {
        var U = IntuneImagingUtil, r = new GlideRecord(U.TABLES.media);
        if (!pv || !U.isSysId(otherId) || !r.get(otherId) || String(r.getValue('u_type')) !== 'msi') return '';
        if (String((U.parseJson(r.getValue('u_details'), {}) || {}).productVersion || '') === pv) return otherId;
        var m = new GlideRecord(U.TABLES.media);
        m.addQuery('u_type', 'msi');
        m.addQuery('u_name', String(r.getValue('u_name')));
        m.addQuery('u_state', '!=', 'retired');
        m.addNotNullQuery('u_path');
        m.query();
        var best = '', bestN = -1;
        while (m.next()) {
            var n = parseInt(m.getValue('u_version'), 10) || 0;
            if (n > bestN && String((U.parseJson(m.getValue('u_details'), {}) || {}).productVersion || '') === pv) { best = m.getUniqueValue(); bestN = n; }
        }
        return best;
    },

    // POST /v1/content/items/{id}/inspect: Nimbus Server reads the published file (request kind content-inspect): an
    // installer's ProductVersion and who signed it. The answer is kept on the item (u_details.inspect); for an installer, the
    // file's own version replaces the one typed in at upload when they differ (typedVersion keeps what was typed).
    contentInspect: function () {
        var U = IntuneImagingUtil;
        U.requireRole('builder');
        var row = this.useItem(this.ctx.params.id), kind = String(row.getValue('u_type'));
        if (this.USE_INSPECT.indexOf(kind) < 0) U.fail(400, 'bad_request', 'Nimbus Server reads installers, scripts and Secure Client profiles only');
        var path = String(row.getValue('u_path')), fileName = path.split('/').pop();
        if (!this.INSPECT_EXT[kind].test(fileName)) U.fail(400, 'bad_request', 'Nimbus Server cannot read a file named ' + fileName);
        var det = U.parseJson(row.getValue('u_details'), {}) || {}, was = U.isObject(det.inspect) ? det.inspect : null;
        if (was && was.state === 'waiting' && U.nowMs() - (was.requestedMs || 0) < 600000) return { status: 200, body: { inspect: this.inspectView(was), already: true } };
        var srv = new IntuneImagingServer(this.settings);
        var link = srv.blobUrl(U.get(this.settings, 'nimbus.azure.media_container'), path, 'r', 120, 'b');
        var id = srv.send('content-inspect', 'Read ' + row.getValue('u_name') + ' v' + row.getValue('u_version'), 'Inspect',
            { url: link.url, sha256: String(row.getValue('u_sha256') || ''), name: fileName });
        det.inspect = { requestId: id, requestedAt: U.iso(new GlideDateTime()), requestedMs: U.nowMs(), by: gs.getUserDisplayName(), state: 'waiting' };
        row.setValue('u_details', JSON.stringify(det));
        row.update();
        return { status: 200, body: { inspect: this.inspectView(det.inspect) } };
    },
    // Nimbus Server's answer to the last content-inspect request, read from Azure while it is still waiting.
    inspectState: function (row) {
        var U = IntuneImagingUtil, det = U.parseJson(row.getValue('u_details'), {}) || {}, t = U.isObject(det.inspect) ? det.inspect : null;
        if (!t) return null;
        if (t.state === 'waiting') {
            var res = null;
            try { res = new IntuneImagingServer(this.settings).getJson('results/' + t.requestId + '.json'); } catch (e) { res = null; }
            if (res && (res.state === 'done' || res.state === 'failed')) {
                var r = res.result && U.isObject(res.result.inspect) ? res.result.inspect : null, sig = r && U.isObject(r.signature) ? r.signature : {};
                var cut = function (x, n) { return x === null || x === undefined ? '' : String(x).slice(0, n); };
                t.state = res.state === 'done' && r ? 'done' : 'failed';
                t.message = cut(res.message, 300);
                t.server = cut(res.server, 80);
                t.finishedAt = U.iso(new GlideDateTime());
                t.result = r ? { productVersion: cut(r.productVersion, 40), productName: cut(r.productName, 200), manufacturer: cut(r.manufacturer, 200),
                    productCode: cut(r.productCode, 60), root: cut(r.root, 80),
                    signature: { status: cut(sig.status, 40), signer: cut(sig.signer, 200), issuer: cut(sig.issuer, 300), thumbprint: cut(sig.thumbprint, 64) } } : null;
                if (t.state === 'done' && String(row.getValue('u_type')) === 'msi' && /^\d{1,5}(\.\d{1,6}){1,3}$/.test(t.result.productVersion) &&
                    t.result.productVersion !== String(det.productVersion || '')) {
                    det.typedVersion = String(det.productVersion || '');
                    det.productVersion = t.result.productVersion;
                }
            } else if (U.nowMs() - (t.requestedMs || 0) > 600000) {
                t.state = 'no_answer';
                t.message = 'Nimbus Server did not answer in 10 minutes. Check that it is running on the Status page, then try again.';
            }
            if (t.state !== 'waiting') {
                det.inspect = t;
                row.setValue('u_details', JSON.stringify(det));
                row.update();
            }
        }
        return this.inspectView(t, det);
    },
    inspectView: function (t, det) {
        if (!t) return null;
        return { state: String(t.state || ''), requestedAt: t.requestedAt || '', finishedAt: t.finishedAt || '', by: t.by || '', message: t.message || '',
            result: t.result || null, typedVersion: det && det.typedVersion ? String(det.typedVersion) : '' };
    },
    // Use in Sequences on the newest published version of each file: how many task sequences' current versions use an older one.
    useCounts: function (rows) {
        var T = IntuneImagingUtil.TABLES, groups = {}, texts = [], cur = [], i, key;
        for (i = 0; i < rows.length; i++) {
            if (rows[i].kind === 'step') continue;
            key = rows[i].kind + '|' + rows[i].name;
            (groups[key] = groups[key] || []).push(rows[i]);
        }
        var s = new GlideRecord(T.sequence);
        s.addNotNullQuery('u_current_version');
        s.query();
        while (s.next()) cur.push(String(s.getValue('u_current_version')));
        if (!cur.length) return;
        var v = new GlideRecord(T.version);
        v.addQuery('sys_id', 'IN', cur.join(','));
        v.query();
        while (v.next()) texts.push(String(v.getValue('u_steps') || ''));
        for (key in groups) {
            if (!groups.hasOwnProperty(key)) continue;
            var g = groups[key], newest = null, n = 0;
            for (i = 0; i < g.length; i++) if (g[i].published && g[i].state !== 'retired' && (!newest || g[i].version > newest.version)) newest = g[i];
            if (!newest) continue;
            for (var t = 0; t < texts.length; t++) {
                for (i = 0; i < g.length; i++) if (g[i].version < newest.version && texts[t].indexOf(g[i].id) >= 0) { n++; break; }
            }
            newest.useOlder = n;
        }
    },

    // ================= plan time (called by IntuneImagingPlan.build) =================
    // Content references become read links for this job; custom steps become run-script steps.
    resolveSteps: function (steps, job) {
        var U = IntuneImagingUtil, self = this;
        var minutes = U.getInt(this.settings, 'nimbus.job_token.hours', 1, 24) * 60;
        var cache = {};
        function link(id) {
            if (cache[id]) return cache[id];
            var row = new GlideRecord(U.TABLES.media);
            if (!U.isSysId(id) || !row.get(id) || !row.getValue('u_path') || row.getValue('u_state') === 'retired') U.fail(409, 'content_missing', 'A file this task sequence uses is missing or retired; ask IT');
            var az = U.azure(self.settings);
            if (!az) U.fail(409, 'not_configured', 'Azure is not set up');
            var container = U.get(self.settings, 'nimbus.azure.media_container');
            var sas = U.blobSas({ account: az.account, key: az.key, container: container, permissions: 'r', minutes: minutes, resource: 'b', path: String(row.getValue('u_path')) });
            cache[id] = { url: az.endpoint + '/' + container + '/' + U.encodePath(String(row.getValue('u_path'))) + '?' + sas.query, sha256: String(row.getValue('u_sha256')) };
            return cache[id];
        }
        function walk(v) {
            if (U.isArray(v)) return v.map(walk);
            if (!U.isObject(v)) return v;
            if (typeof v.content === 'string' && U.isSysId(v.content)) return link(v.content);
            var o = {};
            for (var k in v) if (v.hasOwnProperty(k)) o[k] = walk(v[k]);
            return o;
        }
        var out = [];
        for (var i = 0; i < steps.length; i++) {
            var s = steps[i];
            if (!s || s.disabled === true) continue;
            var c = JSON.parse(JSON.stringify(s));
            if (c.type === 'custom') {
                var defRow = new GlideRecord(U.TABLES.media);
                var p = c.params || {};
                if (!U.isSysId(p.definition) || !defRow.get(p.definition) || defRow.getValue('u_type') !== 'step') U.fail(409, 'content_missing', 'A custom step this task sequence uses is missing; ask IT');
                var def = U.parseJson(defRow.getValue('u_details'), {});
                var args = {}, vals = U.isObject(p.values) ? p.values : {};
                for (var f = 0; f < (def.fields || []).length; f++) {
                    // A hidden question is never asked, so its usual answer is used.
                    var fd = def.fields[f], val = !fd.hidden && vals[fd.key] !== undefined ? vals[fd.key] : fd['default'];
                    if (fd.type === 'secret') continue;
                    // powershell.exe -File passes a switch only by its name (-Name:$false fails), so yes is -Name and no leaves it out.
                    if (fd.type === 'boolean') { if (val === true || val === 'true') args[fd.key] = true; continue; }
                    if (fd.type === 'content' && U.isSysId(val)) val = link(val).url;
                    if (val !== '' && val !== undefined && val !== null) args[fd.key] = val;
                }
                c.type = 'run-script';
                c.params = { script: link(def.script), arguments: args, timeoutMinutes: def.timeoutMinutes || 30, successCodes: def.successCodes || [0, 3010] };
            } else {
                if (c.type === 'secure-client') self.secureClientDefaults(c.params || (c.params = {}));
                c.params = walk(c.params || {});
                // The engine gets the time limit spelled out: 15 minutes for an Intune app unless the step says otherwise.
                if (c.type === 'intune-app' && c.params.timeoutMinutes === undefined) c.params.timeoutMinutes = 15;
            }
            out.push(c);
        }
        return out;
    },

    // ================= internals =================
    body: function () {
        var text = this.ctx.body === null || this.ctx.body === undefined ? '' : String(this.ctx.body);
        if (!text.replace(/\s/g, '')) return {};
        var o;
        try { o = JSON.parse(text); } catch (e) { IntuneImagingUtil.fail(400, 'bad_request', 'Body is not valid JSON'); }
        if (!IntuneImagingUtil.isObject(o)) IntuneImagingUtil.fail(400, 'bad_request', 'Body must be a JSON object');
        return o;
    },
    str: function (v, max) {
        if (v === null || v === undefined) return '';
        return String(v).replace(/^\s+|\s+$/g, '').slice(0, max);
    },
    flag: function (x) { return String(x) === '1' || String(x) === 'true'; },
    // An Office Deployment Tool configuration: <Configuration ...> to </Configuration>, an optional <?xml ...?> line first,
    // under 20,000 characters and well formed. Returns why it is not, or ''.
    officeXmlProblem: function (text) {
        var x = text === null || text === undefined ? null : String(text).replace(/^\uFEFF/, '');
        if (x === null || x.length > 20000) return 'The Office configuration must be under 20,000 characters';
        if (!/^\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*<Configuration[\s>]/i.test(x)) return 'The Office configuration must start with <Configuration> (an <?xml ...?> line or comments before it are fine)';
        if (!/<\/Configuration>\s*$/i.test(x)) return 'The Office configuration must end with </Configuration>';
        if (!this.xmlBalanced(x)) return 'The Office configuration is not well formed XML: check for a missing quote or closing tag';
        return '';
    },
    // A Cisco Secure Client profile: an <AnyConnectProfile> root element (an <?xml ...?> line and comments before it are fine),
    // under 200 KB and well formed. Returns why it is not, or ''. Never repeats the file's contents.
    vpnProfileProblem: function (text) {
        var x = text === null || text === undefined ? null : String(text).replace(/^\uFEFF/, '');
        if (x === null || x.length >= 204800) return 'A Secure Client profile must be under 200 KB';
        if (!/^\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*<AnyConnectProfile[\s>]/.test(x)) return 'This is not a Secure Client profile: its root element must be AnyConnectProfile';
        if (!/<\/AnyConnectProfile>\s*$/.test(x)) return 'A Secure Client profile must end with </AnyConnectProfile>';
        if (!this.xmlBalanced(x)) return 'The Secure Client profile is not well formed XML: check for a missing quote or closing tag';
        return '';
    },
    // What the engine gets spelled out for a Cisco Secure Client step, unless the step says otherwise: Start Before Logon only
    // until the first sign-in, 10 minutes, the profile's file name from its upload, and the version from the VPN installer.
    secureClientDefaults: function (p) {
        var U = IntuneImagingUtil, self = this;
        var info = function (v) { var r = new GlideRecord(U.TABLES.media); return U.isObject(v) && U.isSysId(v.content) && r.get(v.content) ? self.mediaBody(r) : null; };
        // firstSignIn: connect (default), start-before-logon or off; a step saved before it: startBeforeLogon off is off. Engines
        // before firstSignIn still get startBeforeLogon, and the Start Before Login module goes only with start-before-logon.
        if (p.firstSignIn !== 'connect' && p.firstSignIn !== 'start-before-logon' && p.firstSignIn !== 'off') p.firstSignIn = p.startBeforeLogon === 'off' ? 'off' : 'connect';
        p.startBeforeLogon = p.firstSignIn === 'off' ? 'off' : 'first-sign-in';
        if (p.firstSignIn !== 'start-before-logon') delete p.sbl;
        if (p.timeoutMinutes === undefined) p.timeoutMinutes = 10;
        var prof = p.profileName ? null : info(p.profile);
        if (prof && prof.file) p.profileName = String(prof.file).replace(/[^A-Za-z0-9._-]/g, '_');
        var core = p.version ? null : info(p.core);
        if (core && core.productVersion) p.version = core.productVersion;
    },
    // A small text attachment as a string, or null past max characters (global GlideSysAttachment has no getContent).
    attachmentText: function (attId, max) {
        var rd = new GlideTextReader(new GlideSysAttachment().getContentStream(attId)), out = [], len = 0, ln;
        while ((ln = rd.readLine()) !== null) {
            ln = String(ln);
            len += ln.length + 1;
            if (len > max + 1) return null;
            out.push(ln);
        }
        return out.join('\n');
    },
    // A light well-formed check (XMLDocument2 takes broken XML): every tag is proper, with quoted attributes, and tags close
    // in order. Comments, the <?xml ?> line and self-closing tags are fine.
    xmlBalanced: function (x) {
        var s = String(x).replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, ''), stack = [], last = 0, m;
        var re = /<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
        while ((m = re.exec(s)) !== null) {
            if (s.slice(last, m.index).indexOf('<') >= 0) return false;
            last = re.lastIndex;
            if (m[1]) { if (m[3] || m[4] || stack.pop() !== m[2]) return false; }
            else if (!m[4]) stack.push(m[2]);
        }
        return stack.length === 0 && s.slice(last).indexOf('<') < 0;
    },
    // The per-kind file rules every publish applies: an Intune app is a .intunewin up to 2 GB, an installer a .msi up to
    // 500 MB, every other file up to 200 MB.
    fileRules: function (kind, rawName, size) {
        var U = IntuneImagingUtil;
        if (kind === 'intunewin') {
            if (!/\.intunewin$/i.test(rawName)) U.fail(400, 'bad_request', 'An Intune app is a .intunewin file');
            if (size > 2048 * 1048576) U.fail(413, 'too_large', 'Intune app packages up to 2 GB');
        } else if (kind === 'msi') {
            if (!/\.msi$/i.test(rawName)) U.fail(400, 'bad_request', 'An installer is a .msi file');
            if (size > 500 * 1048576) U.fail(413, 'too_large', 'Installers up to 500 MB');
        } else if (size > 200 * 1048576) U.fail(413, 'too_large', 'Files up to 200 MB');
    },
    // Where a file version lives in the media container: content/<kind>/<slug>/v<version>/<file>.
    blobPath: function (row, fileName) {
        return 'content/' + String(row.getValue('u_type')) + '/' + String(row.getValue('u_name')).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') +
            '/v' + row.getValue('u_version') + '/' + fileName;
    },
    // The newest uploaded file on a row, leaving out the pieces of a large upload (<name>.part0001 and on); null when none.
    latestFile: function (rowId) {
        var a = new GlideRecord('sys_attachment');
        a.addQuery('table_name', IntuneImagingUtil.TABLES.media);
        a.addQuery('table_sys_id', rowId);
        a.orderByDesc('sys_created_on');
        a.setLimit(200);
        a.query();
        while (a.next()) if (!/\.part\d{4}$/i.test(String(a.getValue('file_name') || ''))) return a;
        return null;
    },
    pad4: function (n) { return ('000' + n).slice(-4); },
    // Azure block id for piece i (0 based): base64 of 'nimbus-part0001' and on. Every id has the same length, as Azure requires.
    blockId: function (i) {
        var s = 'nimbus-part' + this.pad4(i + 1), A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', out = '';
        for (var k = 0; k < s.length; k += 3) {
            var v = (s.charCodeAt(k) << 16) | (s.charCodeAt(k + 1) << 8) | s.charCodeAt(k + 2);
            out += A.charAt((v >> 18) & 63) + A.charAt((v >> 12) & 63) + A.charAt((v >> 6) & 63) + A.charAt(v & 63);
        }
        return out;
    },
    // The blob's size as Azure reports it (HEAD, Content-Length), or -1. Falls back to a one-byte ranged read (Content-Range).
    blobSize: function (url) {
        var U = IntuneImagingUtil, r, len;
        try {
            var h = new sn_ws.RESTMessageV2();
            h.setEndpoint(url);
            h.setHttpMethod('head');
            h.setHttpTimeout(30000);
            h.setRequestHeader('x-ms-version', U.SAS_VERSION);
            r = h.execute();
            len = parseInt(r.getHeader('Content-Length'), 10);
            if (r.getStatusCode() === 200 && len >= 0) return len;
        } catch (e) { len = -1; }
        var g = new sn_ws.RESTMessageV2();
        g.setEndpoint(url);
        g.setHttpMethod('get');
        g.setHttpTimeout(30000);
        g.setRequestHeader('x-ms-version', U.SAS_VERSION);
        g.setRequestHeader('x-ms-range', 'bytes=0-0');
        r = g.execute();
        var m = /\/(\d+)\s*$/.exec(String(r.getHeader('Content-Range') || ''));
        return r.getStatusCode() === 206 && m ? parseInt(m[1], 10) : -1;
    },
    mediaRow: function (id) {
        var r = new GlideRecord(IntuneImagingUtil.TABLES.media);
        if (!IntuneImagingUtil.isSysId(id) || !r.get(id)) IntuneImagingUtil.fail(404, 'not_found', 'No such library item');
        return r;
    },
    mediaBody: function (m) {
        var U = IntuneImagingUtil, kind = String(m.getValue('u_type'));
        var att = null, attId = '', det = kind === 'step' ? null : U.parseJson(m.getValue('u_details'), {}), up = U.isObject(det) && U.isObject(det.upload) ? det.upload : null;
        if (kind !== 'step') {
            // A large upload's pieces are not the file: the name comes from its plan, and there is no one attachment to preview.
            var a = this.latestFile(m.getUniqueValue());
            if (a) { att = String(a.getValue('file_name') || ''); attId = a.getUniqueValue(); }
            if (up && (up.published || !m.getValue('u_path'))) { att = String(up.file || att || ''); attId = ''; }
        }
        return { id: m.getUniqueValue(), kind: kind, name: String(m.getValue('u_name') || ''), version: parseInt(m.getValue('u_version'), 10) || 1,
            state: String(m.getValue('u_state') || 'available'), published: !!m.getValue('u_path'), path: String(m.getValue('u_path') || ''),
            sha256: String(m.getValue('u_sha256') || ''), size: parseInt(m.getValue('u_size'), 10) || 0, file: att, attachment: attId, notes: String(m.getValue('u_notes') || ''),
            message: String(m.getValue('u_message') || ''), by: String(m.u_requested_by.getDisplayValue() || ''), updated: U.iso(m.getValue('sys_updated_on')),
            definition: kind === 'step' ? U.parseJson(m.getValue('u_details'), {}) : null,
            productVersion: kind === 'msi' ? String((U.parseJson(m.getValue('u_details'), {}) || {}).productVersion || '') : '',
            inspect: U.isObject(det) && U.isObject(det.inspect) ? this.inspectView(det.inspect, det) : null,
            upload: up && up.parts && !m.getValue('u_path') ? { file: String(up.file || ''), size: parseInt(up.size, 10) || 0, total: up.parts.length, copied: parseInt(up.copied, 10) || 0 } : null };
    },
    nextVersion: function (kind, name) {
        var r = new GlideRecord(IntuneImagingUtil.TABLES.media);
        r.addQuery('u_type', kind);
        r.addQuery('u_name', name);
        r.query();
        var n = 0;
        while (r.next()) n = Math.max(n, parseInt(r.getValue('u_version'), 10) || 0);
        return n + 1;
    },
    // How many live (not retired) task sequence versions use each item and each Windows release.
    usage: function () {
        var U = IntuneImagingUtil, out = { ids: {}, release: {} };
        var v = new GlideRecord(U.TABLES.version);
        v.addQuery('u_state', '!=', 'retired');
        v.query();
        while (v.next()) {
            var rel = String(v.getValue('u_windows_release') || '').toUpperCase();
            if (rel) out.release[rel] = (out.release[rel] || 0) + 1;
            var text = String(v.getValue('u_steps') || ''), seen = {}, re = /"(?:content|definition|script)"\s*:\s*"([0-9a-f]{32})"/g, m;
            while ((m = re.exec(text)) !== null) if (!seen[m[1]]) { seen[m[1]] = true; out.ids[m[1]] = (out.ids[m[1]] || 0) + 1; }
        }
        return out;
    },
    // The built-in steps, as the Step library lists them (labels match the Builder).
    builtIn: function () {
        return [
            ['facts', 'Collect device facts', 'any'], ['partition', 'Partition the disk', 'winpe'], ['windows-apply', 'Apply Windows image', 'winpe'],
            ['drivers', 'Driver pack for this model', 'any'], ['bios-settings', 'BIOS settings', 'winpe'], ['provisioning-package', 'Join Entra and enroll in Intune', 'winpe'],
            ['offline-domain-join', 'Offline domain join (coming)', 'winpe'], ['oem-updates', 'Update drivers, BIOS and firmware (coming)', 'firstboot'], ['windows-update', 'Windows Update', 'firstboot'], ['user-capture', 'Copy the user\'s files off (coming)', 'winpe'], ['user-restore', 'Put the user\'s files back (coming)', 'firstboot'],
            ['secure-erase', 'Erase the drives, NIST 800-88', 'winpe'], ['power-off', 'Power off', 'any'], ['unattend', 'Name, language and time zone', 'winpe'], ['stage-firstboot', 'Stage first boot', 'winpe'],
            ['restart', 'Restart', 'any'], ['local-admin', 'Local administrator', 'firstboot'], ['branding', 'Lock screen and wallpaper', 'firstboot'],
            ['sign-in-screen', 'Sign-in screen', 'firstboot'], ['gate', 'Ready check', 'firstboot'], ['registry', 'Registry values', 'any'], ['run-script', 'Run a script', 'any'],
            ['appx-remove', 'Remove built-in apps', 'any'], ['wait', 'Wait', 'any'], ['secret-check', 'Check a secret', 'any'], ['log-upload', 'Upload logs', 'any'],
            ['intune-app', 'Install an Intune app', 'firstboot'], ['office-install', 'Install Microsoft 365 Apps', 'firstboot'], ['secure-client', 'Cisco Secure Client', 'firstboot']
        ].map(function (x) { return { type: x[0], label: x[1], phase: x[2] }; });
    },

    // GET /v1/content/steps/stats?days=30&lab=0 (Step library): per step type (Add drivers at first boot as drivers:fb) and per custom
    // step (custom:<name>, every version together), the live sequence versions that use it and how it ran on jobs started in the last
    // days (1 to 90). Real jobs only unless lab=1; lab jobs (Lab only, or a NIMTEST or NIMCONTRACT serial) are counted apart as labRuns.
    // A run is one step in one job: first try when it never failed. Read only and bounded: 1000 sequence versions, 2000 jobs, step
    // results counted with GlideAggregate, 400 failure events. Failure text has links and key=value secrets cut out.
    contentStepStats: function () {
        var U = IntuneImagingUtil, T = U.TABLES, q = this.ctx.query || {};
        U.requireRole('builder');
        var days = Math.max(1, Math.min(90, parseInt(q.days, 10) || 30)), withLab = String(q.lab) === '1';
        var out = { days: days, lab: withLab, jobs: 0, labJobs: 0, types: {}, planned: {}, generatedAt: U.iso(new GlideDateTime()) };
        try { out.planned = new IntuneImagingBuilder(this.ctx).planned(); } catch (pe) { out.planned = {}; }
        var names = {}, m = new GlideRecord(T.media);
        m.addQuery('u_type', 'step');
        m.setLimit(2000);
        m.query();
        while (m.next()) names[m.getUniqueValue()] = String(m.getValue('u_name') || '');
        function keyOf(s) {
            if (!s || !s.type) return '';
            if (s.type === 'custom') { var d = String((s.params || {}).definition || ''); return names[d] ? 'custom:' + names[d] : ''; }
            return s.type === 'drivers' && s.phase === 'firstboot' ? 'drivers:fb' : String(s.type);
        }
        function entry(k) {
            if (!out.types[k]) out.types[k] = { sequencesUsing: 0, approvedUsing: 0, labSequences: 0, runs: 0, firstTry: 0, labRuns: 0, typicalSeconds: null, slowestSeconds: null,
                hist: null, failures: [], used: [], x: { seq: {}, ok: {}, secs: [], fsecs: [] } };
            return out.types[k];
        }
        function small(p) { var t = JSON.stringify(p || {}); return t.length > 2000 ? { tooLong: true } : p || {}; }
        function isLab(v) { return String(v) === '1' || String(v) === 'true'; }
        // Where each step is used: every version that is not retired.
        var v = new GlideRecord(T.version);
        v.addQuery('u_state', '!=', 'retired');
        v.orderByDesc('u_version');
        v.setLimit(1000);
        v.query();
        while (v.next()) {
            var list = U.parseJson(v.getValue('u_steps'), []) || [], seqId = String(v.getValue('u_sequence') || ''), state = String(v.getValue('u_state') || '');
            var seqName = String(v.u_sequence.getDisplayValue() || ''), labSeq = isLab(v.u_sequence.u_lab), seen = {};
            for (var i = 0; U.isArray(list) && i < list.length; i++) {
                var s = list[i], k = keyOf(s);
                if (!k || seen[k]) continue;
                seen[k] = true;
                var e = entry(k);
                if (e.used.length < 80) e.used.push({ seq: seqName, seqId: seqId, version: parseInt(v.getValue('u_version'), 10) || 0, state: state, lab: labSeq, name: String(s.name || '').slice(0, 120),
                    off: s.disabled === true, coe: s.continueOnError === true, definition: s.type === 'custom' ? String((s.params || {}).definition || '') : '', params: s.type === 'custom' ? {} : small(s.params) });
                if (e.x.seq[seqId]) continue;
                e.x.seq[seqId] = true;
                if (labSeq) e.labSequences++; else e.sequencesUsing++;
                if (state === 'approved' && !labSeq && !e.x.ok[seqId]) { e.x.ok[seqId] = true; e.approvedUsing++; }
            }
        }
        // Jobs started in the period, and each one's step ids from its sequence version.
        var since = new GlideDateTime();
        since.addDaysUTC(-days);
        var jobs = {}, ids = [], verIds = [], verSeen = {};
        var j = new GlideRecord(T.job);
        j.addQuery('u_started', '>=', since.getValue());
        j.orderByDesc('u_started');
        j.setLimit(2000);
        j.query();
        while (j.next()) {
            var lab = isLab(j.getValue('u_lab')) || /^NIM(TEST|CONTRACT)/i.test(String(j.getValue('u_serial') || ''));
            if (lab) out.labJobs++; else out.jobs++;
            var vid = String(j.getValue('u_sequence_version') || '');
            if (!vid) continue;
            jobs[j.getUniqueValue()] = { v: vid, lab: lab, number: String(j.getValue('u_number') || ''), model: String(j.getValue('u_model') || '').slice(0, 80) };
            ids.push(j.getUniqueValue());
            if (!verSeen[vid]) { verSeen[vid] = true; verIds.push(vid); }
        }
        var stepKey = {};
        for (var c = 0; c < verIds.length; c += 100) {
            var vr = new GlideRecord(T.version);
            vr.addQuery('sys_id', 'IN', verIds.slice(c, c + 100).join(','));
            vr.query();
            while (vr.next()) {
                var map = {}, sl = U.parseJson(vr.getValue('u_steps'), []) || [];
                for (var n = 0; U.isArray(sl) && n < sl.length; n++) if (sl[n] && sl[n].id) map[String(sl[n].id)] = keyOf(sl[n]);
                stepKey[vr.getUniqueValue()] = map;
            }
        }
        // Durations are differences of two aggregate times, so any fixed time zone in what the aggregate returns cancels out.
        function ms(x) {
            var t = String(x || '');
            if (!t) return 0;
            var g = new GlideDateTime();
            g.setValue(t);
            var r = Number(g.getNumericValue());
            if (!r || isNaN(r)) { g = new GlideDateTime(); g.setDisplayValue(t); r = Number(g.getNumericValue()); }
            return r || 0;
        }
        var per = {};
        for (var b = 0; b < ids.length; b += 100) {
            var ga = new GlideAggregate(T.event);
            ga.addQuery('u_job', 'IN', ids.slice(b, b + 100).join(','));
            ga.addQuery('u_status', 'IN', 'started,succeeded,failed');
            ga.addNotNullQuery('u_step');
            ga.groupBy('u_job');
            ga.groupBy('u_step');
            ga.groupBy('u_status');
            ga.addAggregate('COUNT');
            ga.addAggregate('MAX', 'sys_created_on');
            ga.query();
            while (ga.next()) {
                var pk = String(ga.getValue('u_job')) + '|' + String(ga.getValue('u_step')), stt = String(ga.getValue('u_status'));
                var r = per[pk] || (per[pk] = { s: 0, ok: 0, f: 0, sMax: 0, okMax: 0, fMax: 0 });
                var cnt = parseInt(ga.getAggregate('COUNT'), 10) || 0, hi = ms(ga.getAggregate('MAX', 'sys_created_on'));
                if (stt === 'started') { r.s += cnt; r.sMax = hi; } else if (stt === 'succeeded') { r.ok += cnt; r.okMax = hi; } else { r.f += cnt; r.fMax = hi; }
            }
        }
        for (var key in per) {
            if (!per.hasOwnProperty(key)) continue;
            var parts = key.split('|'), job = jobs[parts[0]], pr = per[key];
            var sk = job && stepKey[job.v] ? stepKey[job.v][parts[1]] : '';
            if (!sk || pr.ok + pr.f === 0) continue;
            var en = entry(sk);
            if (job.lab) { en.labRuns++; if (!withLab) continue; }
            en.runs++;
            if (pr.f === 0) en.firstTry++;
            if (pr.ok && pr.sMax && pr.okMax >= pr.sMax) en.x.secs.push((pr.okMax - pr.sMax) / 1000);
            else if (!pr.ok && pr.sMax && pr.fMax >= pr.sMax) en.x.fsecs.push((pr.fMax - pr.sMax) / 1000);
        }
        // The latest failures, newest first, up to 3 per step.
        var fe = new GlideRecord(T.event);
        fe.addQuery('u_status', 'failed');
        fe.addQuery('sys_created_on', '>=', since.getValue());
        fe.addNotNullQuery('u_step');
        fe.orderByDesc('sys_created_on');
        fe.setLimit(400);
        fe.query();
        while (fe.next()) {
            var fj = jobs[String(fe.getValue('u_job'))];
            if (!fj || (fj.lab && !withLab)) continue;
            var fk = stepKey[fj.v] ? stepKey[fj.v][String(fe.getValue('u_step'))] : '';
            if (!fk || !out.types[fk] || out.types[fk].failures.length >= 3) continue;
            var msg = String(fe.getValue('u_message') || '').replace(/https?:\/\/[^\s?]+\?\S*/gi, function (u) { return u.split('?')[0]; })
                .replace(/\b(sig|se|sp|sv|token|password|pwd|secret|key)=\S+/gi, '$1=(hidden)').replace(/\s+/g, ' ').slice(0, 220);
            out.types[fk].failures.push({ job: fj.number, jobId: String(fe.getValue('u_job')), model: fj.model, at: U.iso(fe.getValue('sys_created_on')), message: msg });
        }
        function median(a) { if (!a.length) return null; var x = a.slice().sort(function (p, q2) { return p - q2; }), h = Math.floor(x.length / 2); return Math.round(x.length % 2 ? x[h] : (x[h - 1] + x[h]) / 2); }
        var NICE = [5, 10, 15, 30, 60, 120, 180, 300, 600, 900, 1800, 3600];
        for (var t in out.types) {
            if (!out.types.hasOwnProperty(t)) continue;
            var ty = out.types[t], all = ty.x.secs.concat(ty.x.fsecs);
            ty.typicalSeconds = median(ty.x.secs);
            if (all.length) {
                var sorted = all.slice().sort(function (p, q2) { return p - q2; }), top = sorted[Math.floor(0.95 * (sorted.length - 1))] / 9, w = 3600;
                ty.slowestSeconds = Math.round(sorted[sorted.length - 1]);
                for (var z = 0; z < NICE.length; z++) if (NICE[z] >= top) { w = NICE[z]; break; }
                var counts = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], failed = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
                ty.x.secs.forEach(function (d) { counts[Math.min(9, Math.floor(d / w))]++; });
                ty.x.fsecs.forEach(function (d) { var bi = Math.min(9, Math.floor(d / w)); counts[bi]++; failed[bi]++; });
                ty.hist = { width: w, counts: counts, failed: failed };
            }
            delete ty.x;
        }
        return { status: 200, body: out };
    },

    type: 'IntuneImagingContent'
};

// The links nimbus.windows.catalogs holds: one link per line (or a JSON list); the older { release: link } form still works,
// and its release is used only when a file name does not say it. Empty: Microsoft's Windows 11 catalog.
IntuneImagingContent.catalogLinks = function (raw) {
    var v = IntuneImagingUtil.parseJson(raw, null), list = [];
    if (v && typeof v === 'object' && !IntuneImagingUtil.isArray(v)) {
        for (var k in v) if (v.hasOwnProperty(k) && /^https:\/\//i.test(String(v[k]))) list.push({ url: String(v[k]), release: String(k).toUpperCase() });
    } else {
        var links = IntuneImagingUtil.isArray(v) ? v : String(raw || '').split(/[\s,;]+/);
        for (var i = 0; i < links.length; i++) if (/^https:\/\//i.test(String(links[i]))) list.push({ url: String(links[i]), release: '' });
    }
    return list.length ? list : [{ url: 'https://download.microsoft.com/download/eb1cc454-1c9a-4c94-adf8-b30c7f3d03d1/products.xml', release: '' }];
};
// A Windows release from Microsoft's ESD file name (26300.9711.261011-1601.26h2_ge_release_... gives 26H2), as Nimbus Server
// names them. 22621 and 26100 do not say it in the name, so they keep their known releases. Unknown: ''.
IntuneImagingContent.releaseOfFile = function (name) {
    var m = /[._](\d{2})h([12])[._]/i.exec(String(name || ''));
    if (m) return m[1] + 'H' + m[2];
    var b = /^(\d{5})\./.exec(String(name || ''));
    return b ? ({ '22621': '22H2', '26100': '24H2' })[b[1]] || '' : '';
};

// What a PowerShell script asks for, read from its text and never run: the comment-based help (.SYNOPSIS, .DESCRIPTION,
// .PARAMETER) and the script's own param() block. For each setting: its name, the kind of answer (text, number, switch for yes
// or no, choice from a ValidateSet), whether the script requires it (Mandatory), a plain default when it has one (computed when
// the script works it out itself), ValidateRange limits and its help (.PARAMETER, else a # comment above it, else HelpMessage).
// A setting a step cannot fill in (a [bool], which powershell.exe -File cannot pass, a password or credential, a table or block
// of code) carries why. Returns { found, synopsis, description, params: [], problems: [] }; problems are plain sentences.
IntuneImagingContent.readPowerShell = function (text) {
    var src = String(text === null || text === undefined ? '' : text).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    var out = { found: false, synopsis: '', description: '', params: [], problems: [] }, helpOf = {}, m;
    function squash(s) { return String(s || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, ''); }
    // Comment-based help: the first <# #> block with .SYNOPSIS, .DESCRIPTION or .PARAMETER.
    var hre = /<#([\s\S]*?)#>/g;
    while ((m = hre.exec(src)) !== null) {
        if (!/^\s*\.(SYNOPSIS|DESCRIPTION|PARAMETER)\b/im.test(m[1])) continue;
        var cur = null, buf = {}, order = [], lines = m[1].split('\n');
        for (var li = 0; li < lines.length; li++) {
            var hm = /^\s*\.(SYNOPSIS|DESCRIPTION|PARAMETER|EXAMPLE|INPUTS|OUTPUTS|NOTES|LINK|COMPONENT|ROLE|FUNCTIONALITY|EXTERNALHELP)(?:[ \t]+(\S.*))?\s*$/i.exec(lines[li]);
            if (hm) {
                var tag = hm[1].toUpperCase();
                cur = tag === 'PARAMETER' ? 'P:' + String(hm[2] || '').replace(/^\s+|\s+$/g, '').toLowerCase() : tag;
                if (!buf.hasOwnProperty(cur)) { buf[cur] = []; order.push(cur); }
                if (tag !== 'PARAMETER' && hm[2]) buf[cur].push(hm[2]);
            } else if (cur) buf[cur].push(lines[li]);
        }
        out.synopsis = squash((buf.SYNOPSIS || []).join(' '));
        out.description = squash((buf.DESCRIPTION || []).join(' '));
        for (var oi = 0; oi < order.length; oi++) if (order[oi].indexOf('P:') === 0) helpOf[order[oi].slice(2)] = squash(buf[order[oi]].join(' '));
        break;
    }
    // A scanner that knows comments and strings, so a brace, bracket or comma inside them never counts.
    function skip(s, i) {
        var c = s.charAt(i), n = s.charAt(i + 1), j;
        if (c === '<' && n === '#') { j = s.indexOf('#>', i + 2); return j < 0 ? s.length : j + 2; }
        if (c === '#') { j = s.indexOf('\n', i); return j < 0 ? s.length : j; }
        if (c === '@' && (n === '"' || n === '\'') && /^[ \t]*\n/.test(s.slice(i + 2, i + 40))) {
            var endRe = n === '"' ? /\n[ \t]*"@/g : /\n[ \t]*'@/g;
            endRe.lastIndex = i + 2;
            var em = endRe.exec(s);
            return em ? em.index + em[0].length : s.length;
        }
        if (c === '\'') {
            for (j = i + 1; j < s.length; j++) if (s.charAt(j) === '\'') { if (s.charAt(j + 1) === '\'') j++; else return j + 1; }
            return s.length;
        }
        if (c === '"') {
            for (j = i + 1; j < s.length; j++) {
                var d = s.charAt(j);
                if (d === '`') { j++; continue; }
                if (d === '"') { if (s.charAt(j + 1) === '"') j++; else return j + 1; }
            }
            return s.length;
        }
        return i;
    }
    // The script's own param( at the top level (a function's param block sits inside braces).
    var depth = 0, open = -1, i = 0;
    while (i < src.length) {
        var k = skip(src, i);
        if (k !== i) { i = k; continue; }
        var ch = src.charAt(i);
        if (ch === '{') depth++;
        else if (ch === '}') depth = Math.max(0, depth - 1);
        else if (depth === 0 && /[Pp]/.test(ch) && /^param\s*\(/i.test(src.slice(i, i + 40)) && !/[\w$-]/.test(src.charAt(i - 1) || ' ')) { open = src.indexOf('(', i); break; }
        i++;
    }
    if (open < 0) return out;
    // The matching close, then the settings split at the commas between them.
    var lvl = 0, close = -1, parts = [], from = open + 1;
    for (i = open; i < src.length;) {
        var k2 = skip(src, i);
        if (k2 !== i) { i = k2; continue; }
        var c2 = src.charAt(i);
        if (c2 === '(' || c2 === '[' || c2 === '{') lvl++;
        else if (c2 === ')' || c2 === ']' || c2 === '}') { lvl--; if (lvl === 0) { close = i; break; } }
        else if (c2 === ',' && lvl === 1) {
            // A comment after the comma on the same line describes the setting before it.
            var tail = /^[ \t]*#[^\n]*/.exec(src.slice(i + 1, i + 400)), cut = tail ? i + 1 + tail[0].length : i + 1;
            parts.push(src.slice(from, i) + (tail ? ' ' + tail[0].replace(/^[ \t]*/, '') + '\n' : ''));
            from = cut;
            i = cut;
            continue;
        }
        i++;
    }
    if (close < 0) { out.problems.push('Nimbus could not read the settings this script takes, because its param block is not closed.'); return out; }
    out.found = true;
    parts.push(src.slice(from, close));
    function strip(s) {
        var o = '', notes = [], p = 0;
        while (p < s.length) {
            var q = skip(s, p);
            if (q !== p) {
                var piece = s.slice(p, q);
                if (piece.charAt(0) === '#') notes.push(piece.slice(1));
                else if (piece.charAt(0) === '<' && piece.charAt(1) === '#') notes.push(piece.slice(2, -2));
                else o += piece;
                p = q;
                continue;
            }
            o += s.charAt(p);
            p++;
        }
        return { code: o, notes: squash(notes.join(' ')) };
    }
    function literal(x) {
        x = String(x || '').replace(/^\s+|\s+$/g, '');
        var lm;
        if ((lm = /^'((?:[^']|'')*)'$/.exec(x))) return { ok: true, v: lm[1].replace(/''/g, '\'') };
        if ((lm = /^"((?:[^"`$]|""|`.)*)"$/.exec(x))) return { ok: true, v: lm[1].replace(/""/g, '"').replace(/`(.)/g, '$1') };
        if (/^-?\d+(\.\d+)?$/.test(x)) return { ok: true, v: Number(x) };
        if (/^\$true$/i.test(x)) return { ok: true, v: true };
        if (/^\$false$/i.test(x)) return { ok: true, v: false };
        if (/^\$null$/i.test(x)) return { ok: true, none: true };
        return { ok: false };
    }
    function words(list) {
        var o = [], wm, wre = /'((?:[^']|'')*)'|"((?:[^"])*)"|([^\s,'"]+)/g;
        while ((wm = wre.exec(list)) !== null) o.push(wm[1] !== undefined ? wm[1].replace(/''/g, '\'') : wm[2] !== undefined ? wm[2] : wm[3]);
        return o;
    }
    var NUM = /^(int|int16|int32|int64|uint16|uint32|uint64|long|ulong|byte|sbyte|short|ushort|double|single|float|decimal)$/;
    var TEXT = /^(string|char|guid|uri|version|datetime|object|psobject|mailaddress|ipaddress)$/;
    for (var pi = 0; pi < parts.length; pi++) {
        var st = strip(parts[pi]), code = st.code.replace(/^\s+|\s+$/g, '');
        if (!code) continue;
        var attrs = [], at = 0;
        while (code.charAt(at) === '[') {
            var b = 0, e2 = at;
            for (; e2 < code.length;) {
                var k3 = skip(code, e2);
                if (k3 !== e2) { e2 = k3; continue; }
                if (code.charAt(e2) === '[') b++;
                else if (code.charAt(e2) === ']') { b--; if (b === 0) break; }
                e2++;
            }
            attrs.push(code.slice(at + 1, e2).replace(/^\s+|\s+$/g, ''));
            at = e2 + 1;
            while (/\s/.test(code.charAt(at))) at++;
        }
        var nm = /^\$(?:\{([^}]+)\}|([A-Za-z_][A-Za-z0-9_]*))\s*(=\s*([\s\S]*))?$/.exec(code.slice(at));
        if (!nm) { out.problems.push('Nimbus could not read setting ' + (pi + 1) + ' of this script.'); continue; }
        var p2 = { name: nm[1] || nm[2], kind: 'text', type: 'string', list: false, mandatory: false, hasDefault: false, computed: false, choices: [], help: '', why: '' };
        p2['default'] = '';
        for (var ai = 0; ai < attrs.length; ai++) {
            var a = attrs[ai], am = /^([A-Za-z_][\w.]*)\s*\(([\s\S]*)\)$/.exec(a);
            if (am) {
                var an = am[1].toLowerCase().replace(/^system\.management\.automation\./, '').replace(/attribute$/, '');
                if (an === 'parameter') {
                    if (/(^|[\s,(])Mandatory(\s*=\s*(\$true|1))?\s*($|,)/i.test(am[2]) && !/Mandatory\s*=\s*(\$false|0)/i.test(am[2])) p2.mandatory = true;
                    var hmsg = /HelpMessage\s*=\s*('(?:[^']|'')*'|"[^"]*")/i.exec(am[2]);
                    if (hmsg) { var hl = literal(hmsg[1]); if (hl.ok && !hl.none) p2.helpMessage = squash(hl.v); }
                } else if (an === 'validateset') p2.choices = words(am[2]).slice(0, 30);
                else if (an === 'validaterange') {
                    var rg = am[2].split(',');
                    if (rg.length === 2 && /^\s*-?\d+(\.\d+)?\s*$/.test(rg[0]) && /^\s*-?\d+(\.\d+)?\s*$/.test(rg[1])) { p2.min = Number(rg[0]); p2.max = Number(rg[1]); }
                }
                continue;
            }
            var tn = a.toLowerCase().replace(/\s+/g, '').replace(/^system\./, '').replace(/^management\.automation\./, '').replace(/^security\./, '').replace(/^net\.mail\./, '').replace(/^net\./, '');
            if (/\[\]$/.test(tn)) { p2.list = true; tn = tn.replace(/\[\]$/, ''); }
            tn = tn.replace(/^nullable\[(.*)\]$/, '$1');
            p2.type = tn;
        }
        var ty = p2.type;
        if (ty === 'switch' || ty === 'switchparameter') p2.kind = 'switch';
        else if (ty === 'bool' || ty === 'boolean') { p2.kind = 'none'; p2.why = 'The script takes this yes or no in a way Windows cannot pass to it, so the script\'s own default is used. Ask the script\'s author to make it a switch.'; }
        else if (ty === 'securestring' || ty === 'pscredential' || ty === 'credential') { p2.kind = 'none'; p2.why = 'It asks for a password or a sign-in. Passwords never go in a step; they belong in Device Secrets.'; }
        else if (NUM.test(ty)) p2.kind = 'number';
        else if (TEXT.test(ty)) p2.kind = 'text';
        else { p2.kind = 'none'; p2.why = 'It takes a kind of value a question cannot fill in, so the script\'s own default is used.'; }
        if (p2.choices.length && p2.kind !== 'none' && p2.kind !== 'switch') p2.kind = 'choice';
        if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(p2.name)) { p2.kind = 'none'; p2.why = 'Nimbus can only pass a setting whose name is letters, digits and underscores.'; }
        if (nm[3]) {
            var lit = literal(nm[4]);
            if (lit.ok && !lit.none) { p2.hasDefault = true; p2['default'] = lit.v; }
            else if (!lit.ok) p2.computed = true;
        }
        if (p2.kind === 'switch') {
            if (p2.hasDefault && p2['default'] === true) { p2.kind = 'none'; p2.why = 'It is always on, because the script turns it on by default and Nimbus cannot turn a switch off.'; }
            p2.hasDefault = true;
            p2['default'] = p2.kind === 'switch' ? false : true;
        }
        p2.help = helpOf[p2.name.toLowerCase()] || st.notes || p2.helpMessage || '';
        delete p2.helpMessage;
        p2.label = IntuneImagingContent.plainLabel(p2.name, p2.help);
        p2.helpLine = p2.help && p2.label !== IntuneImagingContent.plainLabel('', p2.help) ? p2.help : '';
        out.params.push(p2);
    }
    return out;
};
// Use in Sequences: puts newId in place of each old id in a version's steps. A pure function (no ServiceNow calls of its own), so
// it is tested off the instance. For an installer (pv, its ProductVersion), each Cisco Secure Client step that now uses it gets
// that version, and its other installer (the VPN installer or the Start Before Login module) moves to the version that matches
// when partnerFor finds one. Returns { steps, changes: [sentences] }.
IntuneImagingContent.swapSteps = function (steps, oldIds, newId, pv, partnerFor, labelOf) {
    var changes = [], olds = {}, i;
    for (i = 0; i < oldIds.length; i++) olds[oldIds[i]] = true;
    var walk = function (o, hit) {
        if (o === null || typeof o !== 'object') return;
        for (var k in o) {
            if (!o.hasOwnProperty(k)) continue;
            if (typeof o[k] === 'string' && olds[o[k]]) { hit.push(o[k]); o[k] = newId; }
            else if (o[k] !== null && typeof o[k] === 'object') walk(o[k], hit);
        }
    };
    var ref = function (v) { return typeof v === 'string' ? v : v && typeof v === 'object' && typeof v.content === 'string' ? v.content : ''; };
    for (i = 0; i < steps.length; i++) {
        var s = steps[i];
        if (!s || typeof s !== 'object') continue;
        var hit = [];
        walk(s.params, hit);
        if (!hit.length) continue;
        var where = 'Step ' + (i + 1) + ' (' + (s.name || s.type) + ')';
        changes.push(where + ': ' + labelOf(hit[0]) + ' became ' + labelOf(newId) + '.');
        var p = s.params;
        if (s.type !== 'secure-client' || !pv || !p || typeof p !== 'object') continue;
        var mine = ref(p.core) === newId ? 'core' : ref(p.sbl) === newId ? 'sbl' : '';
        if (!mine) continue;
        var other = mine === 'core' ? 'sbl' : 'core', otherId = ref(p[other]);
        if (otherId && otherId !== newId) {
            var partner = partnerFor(otherId);
            if (partner && partner !== otherId) {
                p[other] = { content: partner };
                changes.push(where + ': ' + labelOf(otherId) + ' became ' + labelOf(partner) + ', so both installers are ' + pv + '.');
            }
        }
        if (p.version !== pv) {
            changes.push(where + ': the Secure Client version ' + (p.version ? 'went from ' + p.version + ' to ' : 'is now ') + pv + '.');
            p.version = pv;
        }
    }
    return { steps: steps, changes: changes };
};
// The words a builder is asked for a setting: its help when that is a short phrase (one sentence, 48 characters at most),
// else its name in words (SupportPhone: Support phone, OSDName: OSD name).
IntuneImagingContent.plainLabel = function (name, help) {
    var h = String(help || '').replace(/^\s+|\s+$/g, '').replace(/\.$/, '');
    if (h && h.length <= 48 && !/[.;:!?]\s/.test(h)) return h.charAt(0).toUpperCase() + h.slice(1);
    if (!name) return '';
    var w = String(name).replace(/_+/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/^\s+|\s+$/g, '').split(/\s+/);
    for (var i = 0; i < w.length; i++) w[i] = /^[A-Z0-9]{2,}$/.test(w[i]) ? w[i] : i ? w[i].toLowerCase() : w[i].charAt(0).toUpperCase() + w[i].slice(1).toLowerCase();
    return w.join(' ');
};
