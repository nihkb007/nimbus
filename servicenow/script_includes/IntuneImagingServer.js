/**
 * Nimbus Server channel (docs/03-api-contract.md, "Nimbus Server requests"). ServiceNow and Nimbus
 * Server never call each other: they meet in the requests container. ServiceNow writes signed
 * requests/<id>.json and reads results/<id>.json and servers/<name>.json. Requests are signed with
 * the PKCS12 key store in nimbus.signing.certificate (tools/nim_signing.js); the password is the
 * credential nimbus-signing-key and is never logged. Blob access uses short SAS links signed with
 * the storage key. Boot images, engines and updated Windows images are tracked as u_intune_img_media rows (u_request_id).
 * Source of truth: servicenow/script_includes/IntuneImagingServer.js.
 */
var IntuneImagingServer = Class.create();
IntuneImagingServer.prototype = {
    OPEN: ['requested', 'building'],

    initialize: function (settings) {
        this.settings = settings || IntuneImagingUtil.loadSettings();
    },

    // ---------- readiness ----------
    signing: function () {
        var U = IntuneImagingUtil;
        var out = { ready: false, certificate: U.get(this.settings, 'nimbus.signing.certificate'), alias: U.get(this.settings, 'nimbus.signing.alias'),
            expires: null, thumbprint: '', problem: '' };
        if (!U.isSysId(out.certificate) || !out.alias) { out.problem = 'No signing key yet (tools/nim_signing.js).'; return out; }
        var c = new GlideRecord('sys_certificate');
        if (!c.get(out.certificate)) { out.problem = 'The signing key store record is missing.'; return out; }
        out.expires = U.iso(c.getValue('expires'));
        var m = /Thumbprint ([0-9A-F]{40})/.exec(String(c.getValue('short_description') || ''));
        out.thumbprint = m ? m[1] : '';
        if (!this.keyPassword(c)) { out.problem = 'The signing key store has no password.'; return out; }
        out.ready = true;
        return out;
    },
    // The key store's password: the Nimbus credential nimbus-signing-key, or else the password saved
    // on the key store record itself (both written by tools/nim_signing.js). Never logged.
    keyPassword: function (cert) {
        var pw = IntuneImagingUtil.credentialValue('nimbus-signing-key', {});
        if (pw) return pw;
        try { return String(cert.key_store_password.getDecryptedValue() || ''); } catch (e) { return ''; }
    },
    channelReady: function () {
        var az = IntuneImagingUtil.azure(this.settings);
        if (!az) return 'Set the storage account and the storage key in Imaging > Settings first.';
        var s = this.signing();
        if (!s.ready) return s.problem;
        return '';
    },

    // ---------- blobs ----------
    blobUrl: function (container, path, permissions, minutes, resource) {
        var U = IntuneImagingUtil, az = U.azure(this.settings);
        if (!az) U.fail(409, 'not_configured', 'Set the storage account and the storage key in Imaging > Settings first');
        var sas = U.blobSas({ account: az.account, key: az.key, container: container, permissions: permissions, minutes: minutes,
            resource: resource || 'b', path: resource === 'c' ? '' : path });
        return { url: az.endpoint + '/' + container + (path ? '/' + U.encodePath(path) : '') + (resource === 'c' ? '?restype=container&comp=list&' : '?') + sas.query,
            expiresAt: sas.expiresAt };
    },
    http: function (method, url, body, headers) {
        var out = { status: 0, body: '', error: '' };
        try {
            var rm = new sn_ws.RESTMessageV2();
            rm.setEndpoint(url);
            rm.setHttpMethod(method.toLowerCase());
            rm.setHttpTimeout(20000);
            rm.setRequestHeader('x-ms-version', IntuneImagingUtil.SAS_VERSION);
            if (headers) for (var h in headers) if (headers.hasOwnProperty(h)) rm.setRequestHeader(h, headers[h]);
            if (body !== undefined && body !== null) rm.setRequestBody(String(body));
            var resp = rm.execute();
            out.status = resp.getStatusCode();
            out.body = String(resp.getBody() || '');
            out.copyStatus = String(resp.getHeader('x-ms-copy-status') || '');
            // A connection that never got an answer (a TLS or network blip) comes back as -1 with the reason in the error message.
            if (!out.status || out.status < 0) { out.status = 0; out.error = String(resp.getErrorMessage() || '') || 'no answer'; }
        } catch (e) {
            out.error = String(e && e.message ? e.message : e);
        }
        return out;
    },
    // Why an Azure call failed, in a few words: the HTTP status and Azure's error code, or the connection error.
    httpProblem: function (r) {
        if (!r) return 'no answer';
        if (!r.status) return 'no answer: ' + String(r.error || 'the connection failed').slice(0, 120);
        var code = /<Code>([^<]+)<\/Code>/.exec(String(r.body || ''));
        return 'HTTP ' + r.status + (code ? ', ' + code[1] : '');
    },
    requestsContainer: function () {
        return IntuneImagingUtil.get(this.settings, 'nimbus.azure.requests_container');
    },
    putText: function (path, text) {
        var u = this.blobUrl(this.requestsContainer(), path, 'cw', 5, 'b');
        var r = this.http('PUT', u.url, text, { 'x-ms-blob-type': 'BlockBlob', 'Content-Type': 'application/json' });
        if (r.status !== 201) IntuneImagingUtil.fail(502, 'azure_failed', 'Could not write ' + path + ' to Azure (' + (r.status ? 'HTTP ' + r.status : r.error) + ')');
    },
    getJson: function (path) {
        var u = this.blobUrl(this.requestsContainer(), path, 'r', 5, 'b');
        var r = this.http('GET', u.url);
        if (r.status !== 200) return null;
        return IntuneImagingUtil.parseJson(r.body.replace(/^﻿/, ''), null);
    },
    list: function (prefix) {
        return this.listIn(this.requestsContainer(), prefix);
    },
    // A list that gets no answer or a server error is tried once more (Azure and the network drop the odd call). On failure
    // this.listError says why, for example "HTTP 403, AuthenticationFailed" or "no answer: Connection reset".
    listIn: function (container, prefix) {
        var r = null;
        this.listError = '';
        for (var t = 0; t < 2; t++) {
            var u = this.blobUrl(container, '', 'rl', 5, 'c');
            r = this.http('GET', u.url + '&prefix=' + encodeURIComponent(prefix) + '&maxresults=500');
            if (r.status === 200 || (r.status >= 400 && r.status < 500)) break;
        }
        if (r.status !== 200) { this.listError = this.httpProblem(r); return null; }
        var out = [], re = /<Name>([^<]+)<\/Name>/g, m;
        while ((m = re.exec(r.body)) !== null) out.push(m[1]);
        return out;
    },
    // Nimbus Server publishes an engine into the media container (the only one it can write). Devices
    // read engines from the engine container, which holds engine files only, so ServiceNow copies
    // engine/<version>/* across inside the storage account (Copy Blob, byte for byte) before the
    // engine is offered. Returns '' when the files are there, else what went wrong.
    copyEngine: function (version) {
        var U = IntuneImagingUtil;
        if (!/^\d+\.\d+\.\d+$/.test(String(version || ''))) return 'the engine has no version';
        var from = U.get(this.settings, 'nimbus.azure.media_container'), to = U.get(this.settings, 'nimbus.azure.engine_container');
        var prefix = 'engine/' + version + '/';
        // The manifest names every file (paths may hold a folder, like Splash/...). A listing would also return
        // folder entries (the account has a hierarchical namespace), which Copy Blob refuses.
        var man = this.blobJson(from, prefix + 'manifest.json');
        if (!man) {
            // Engines put straight into the engine container (the lab's) need no copy.
            return this.blobJson(to, prefix + 'manifest.json') ? '' : 'no manifest.json under ' + prefix + ' in ' + from;
        }
        if (!U.isArray(man.files) || !man.files.length) return 'the manifest of engine ' + version + ' lists no files';
        var names = [];
        for (var f = 0; f < man.files.length; f++) {
            var p = String((man.files[f] && man.files[f].path) || '').replace(/\\/g, '/').replace(/^\/+/, '');
            if (!p || /(^|\/)\.\.(\/|$)/.test(p)) return 'the manifest of engine ' + version + ' has a bad path';
            names.push(prefix + p);
        }
        names.push(prefix + 'manifest.json');   // last: devices find the manifest only once every file is there
        for (var i = 0; i < names.length; i++) {
            var src = this.blobUrl(from, names[i], 'r', 15, 'b');
            var dst = this.blobUrl(to, names[i], 'cw', 15, 'b');
            var r = this.http('PUT', dst.url, '', { 'x-ms-copy-source': src.url });
            if (r.status !== 202 && r.status !== 201) return 'copying ' + names[i] + ' failed (' + (r.status ? 'HTTP ' + r.status : r.error) + ')';
            if (r.copyStatus && r.copyStatus !== 'success') return names[i] + ' is still copying';
        }
        return '';
    },

    blobJson: function (container, blobPath) {
        var u = this.blobUrl(container, blobPath, 'r', 5, 'b');
        var r = this.http('GET', u.url);
        return r.status === 200 ? IntuneImagingUtil.parseJson(r.body.replace(/^\uFEFF/, ''), null) : null;
    },

    // ---------- requests ----------
    newId: function () {
        var stamp = String(new GlideDateTime().getValue()).replace(/[^0-9]/g, '');
        return stamp + '-' + IntuneImagingUtil.newToken().slice(0, 8);
    },
    sign: function (payload) {
        var U = IntuneImagingUtil, s = this.signing();
        if (!s.ready) U.fail(409, 'not_configured', s.problem);
        var cert = new GlideRecord('sys_certificate');
        var pw = cert.get(s.certificate) ? this.keyPassword(cert) : '';
        var ce = typeof CertificateEncryption !== 'undefined' ? new CertificateEncryption() : new GlideCertificateEncryption();
        var sig = String(ce.sign(s.certificate, s.alias, pw, 'SHA256withRSA', payload) || '');
        if (!sig) U.fail(500, 'server_error', 'ServiceNow could not sign the request with the Nimbus key');
        return sig;
    },
    // Writes one signed request and returns its id. kind: build-boot-media or publish-engine.
    // server: only that Nimbus Server takes the request (optional). opts.hours: how long it stays open, when not the setting
    // (a package renewal waits 2 hours at most).
    send: function (kind, title, number, params, server, opts) {
        var U = IntuneImagingUtil;
        var problem = this.channelReady();
        if (problem) U.fail(409, 'not_configured', problem);
        var id = this.newId();
        var hours = opts && opts.hours ? opts.hours : U.getInt(this.settings, 'nimbus.requests.hours', 1, 168);
        var req = { id: id, number: number, kind: kind, title: title, requestedBy: gs.getUserDisplayName(),
            requestedAt: U.iso(new GlideDateTime()), expiresAt: U.iso(U.later(hours * 3600)), params: params || {} };
        if (server) req.server = String(server);
        var payload = String(GlideStringUtil.base64Encode(JSON.stringify(req)));
        this.putText('requests/' + id + '.json', JSON.stringify({ payload: payload, signature: this.sign(payload) }));
        return id;
    },
    environment: function () {
        var e = IntuneImagingUtil.get(this.settings, 'nimbus.boot.environment');
        if (e) return e;
        var inst = String(gs.getProperty('instance_name') || '').toLowerCase();
        return /dev/.test(inst) ? 'dev' : /test|tst|uat/.test(inst) ? 'test' : 'prod';
    },
    apiBases: function () {
        var list = IntuneImagingUtil.get(this.settings, 'nimbus.boot.api_bases').split(/[\s,;]+/).filter(function (x) { return /^https:\/\//.test(x); });
        if (list.length) return list;
        var ws = new GlideRecord('sys_ws_definition');
        ws.addQuery('service_id', 'nimbus');
        ws.setLimit(1);
        ws.query();
        var base = String(gs.getProperty('glide.servlet.uri') || '').replace(/\/*$/, '');
        return ws.next() ? [base + String(ws.getValue('base_uri')) + '/v1'] : [];
    },
    nextBootVersion: function () {
        var best = [0, 0, 0], any = false;
        var m = new GlideRecord(IntuneImagingUtil.TABLES.media);
        m.addQuery('u_type', 'boot_image');
        m.query();
        while (m.next()) {
            var v = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(m.getValue('u_version') || ''));
            if (!v) continue;
            any = true;
            var n = [parseInt(v[1], 10), parseInt(v[2], 10), parseInt(v[3], 10)];
            if (n[0] > best[0] || (n[0] === best[0] && (n[1] > best[1] || (n[1] === best[1] && n[2] > best[2])))) best = n;
        }
        return any ? best[0] + '.' + (best[1] + 1) + '.0' : '1.0.0';
    },
    buildBootMedia: function (notes) {
        var U = IntuneImagingUtil;
        var problem = this.channelReady();
        if (problem) U.fail(409, 'not_configured', problem);
        var version = this.nextBootVersion(), env = this.environment();
        var boot = { environment: env, apiBases: this.apiBases(), failoverSeconds: U.getInt(this.settings, 'nimbus.boot.failover_seconds', 10, 3600) };
        if (!boot.apiBases.length) U.fail(409, 'not_configured', 'No device API address for boot media');
        var row = new GlideRecord(U.TABLES.media);
        row.initialize();
        row.setValue('u_name', 'Nimbus Boot ' + version + ' (' + env + ')');
        row.setValue('u_type', 'boot_image');
        row.setValue('u_version', version);
        row.setValue('u_environment', env);
        row.setValue('u_requested_by', gs.getUserID());
        row.setValue('u_notes', String(notes || '').slice(0, 1000));
        var rowId = this.insertRequested(row);
        var id = this.sendFor(rowId, 'build-boot-media', 'Build boot media ' + version + ' (' + env + ')', 'Boot ' + version, { version: version, boot: boot });
        return { id: rowId, version: version, requestId: id };
    },
    // An updated Windows image of one release (build-windows-image): Nimbus Server takes Microsoft's newest ESD of the release,
    // adds the newest monthly updates and puts the image in the media container. The answer becomes a New Windows build
    // (source Nimbus image); devices get it only after it is approved. One open request per release; asking again returns it.
    // by: 'monthly' (the daily job, after Patch Tuesday) or 'library' (Build Updated Image).
    buildWindowsImage: function (release, by) {
        var U = IntuneImagingUtil, T = U.TABLES;
        var problem = this.channelReady();
        if (problem) U.fail(409, 'not_configured', problem);
        var rel = String(release || '').toUpperCase();
        if (!IntuneImagingPlan.releaseRank(rel)) U.fail(400, 'bad_request', 'Pick one release, such as 25H2, or W10 22H2 for Windows 10');
        var label = IntuneImagingPlan.releaseLabel(rel);
        var open = new GlideRecord(T.media);
        open.addQuery('u_type', 'windows_image');
        open.addQuery('u_version', rel);
        open.addQuery('u_state', 'IN', this.OPEN.join(','));
        open.setLimit(1);
        open.query();
        if (open.next()) return { id: open.getUniqueValue(), release: rel, already: true };
        var base = this.imageBase(rel);
        if (!base) U.fail(409, 'not_configured', label + ' has no build from Microsoft to start from. Check Microsoft for new builds first.');
        var params = { family: /^W10 /.test(rel) ? 'W10' : 'W11', release: rel, baseBuild: String(base.getValue('u_build') || ''),
            sourceUrl: String(base.getValue('u_url') || ''), imageName: String(base.getValue('u_image_name') || ''),
            edition: String(base.getValue('u_edition') || 'Enterprise'), language: String(base.getValue('u_language') || 'en-us').toLowerCase(),
            currentBuild: this.newestImageBuild(rel) };
        if (base.getValue('u_sha256')) params.sourceSha256 = String(base.getValue('u_sha256')).toLowerCase();
        if (base.getValue('u_sha1')) params.sourceSha1 = String(base.getValue('u_sha1')).toLowerCase();
        var row = new GlideRecord(T.media);
        row.initialize();
        row.setValue('u_name', 'Updated ' + label + ' (requested ' + new GlideDateTime().getLocalDate().getValue() + ')');
        row.setValue('u_type', 'windows_image');
        row.setValue('u_version', rel);
        row.setValue('u_requested_by', gs.getUserID());
        row.setValue('u_notes', by === 'monthly' ? 'Asked for automatically after Patch Tuesday.' : 'Asked for with Build Updated Image in the Content Library.');
        row.setValue('u_details', JSON.stringify({ base: base.getUniqueValue(), baseBuild: params.baseBuild, by: by === 'monthly' ? 'monthly' : 'library' }));
        var rowId = this.insertRequested(row);
        var id = this.sendFor(rowId, 'build-windows-image', 'Build an updated ' + label + ' image', label, params);
        return { id: rowId, release: rel, requestId: id };
    },
    // Microsoft's ESD the image starts from: the release's newest Approved build, else its newest Testing, else New one.
    imageBase: function (rel) {
        var w = new GlideRecord(IntuneImagingUtil.TABLES.windows), best = null, bestKey = null, rank = { approved: 3, testing: 2, 'new': 1 };
        w.addQuery('u_release', rel);
        w.addQuery('u_status', 'IN', 'approved,testing,new');
        w.query();
        while (w.next()) {
            if (String(w.getValue('u_source')) === 'nimbus' || !w.getValue('u_url')) continue;
            var key = [rank[String(w.getValue('u_status'))] || 0, String(w.getValue('u_build') || '')];
            if (!best || key[0] > bestKey[0] || (key[0] === bestKey[0] && IntuneImagingPlan.compareBuilds(key[1], bestKey[1]) > 0)) { best = w.getUniqueValue(); bestKey = key; }
        }
        if (!best) return null;
        var out = new GlideRecord(IntuneImagingUtil.TABLES.windows);
        out.get(best);
        return out;
    },
    // The newest Nimbus image of a release (any state but Retired), so Nimbus Server can answer "no new updates" instead of
    // building the same image again.
    newestImageBuild: function (rel) {
        var w = new GlideRecord(IntuneImagingUtil.TABLES.windows), best = '';
        w.addQuery('u_release', rel);
        w.addQuery('u_source', 'nimbus');
        w.addQuery('u_status', '!=', 'retired');
        w.query();
        while (w.next()) if (!best || IntuneImagingPlan.compareBuilds(w.getValue('u_build'), best) > 0) best = String(w.getValue('u_build'));
        return best;
    },
    // Releases devices install today: each active task sequence's current version that applies Windows, by the build it would
    // get. Only releases with a Microsoft build to start from.
    releasesInUse: function () {
        var U = IntuneImagingUtil, T = U.TABLES, planner = new IntuneImagingPlan(this.settings), seen = {}, out = [];
        var sq = new GlideRecord(T.sequence);
        sq.addQuery('u_active', true);
        sq.query();
        while (sq.next()) {
            var v = new GlideRecord(T.version);
            if (!sq.getValue('u_current_version') || !v.get(sq.getValue('u_current_version'))) continue;
            if (!IntuneImagingPlan.hasType(U.parseJson(v.getValue('u_steps'), []) || [], 'windows-apply')) continue;
            var w = planner.resolveWindows(v, false), rel = w ? String(w.getValue('u_release') || '').toUpperCase() : '';
            if (rel && !seen[rel] && this.imageBase(rel)) { seen[rel] = true; out.push(rel); }
        }
        return out;
    },
    // The daily job: from the day after Patch Tuesday (the second Tuesday of the month), ask once for an updated image of
    // each release in use. A build that failed on Nimbus Server is asked for again the next day, at most 3 times a month.
    monthlyImages: function () {
        var U = IntuneImagingUtil, T = U.TABLES, st = new IntuneImagingStatus();
        var out = { due: '', asked: [], problems: [], skipped: '' };
        if (U.get(this.settings, 'nimbus.windows.monthly_images') === 'false') { out.skipped = 'Turned off in Settings'; return out; }
        var today = String(new GlideDateTime().getLocalDate().getValue());
        var y = parseInt(today.slice(0, 4), 10), mo = parseInt(today.slice(5, 7), 10), d = parseInt(today.slice(8, 10), 10);
        var due = IntuneImagingServer.dayAfterPatchTuesday(y, mo);
        out.due = today.slice(0, 8) + (due < 10 ? '0' : '') + due;
        if (d < due) { out.skipped = 'Not due yet'; return out; }
        var rels = this.releasesInUse();
        for (var i = 0; i < rels.length; i++) {
            var m = new GlideRecord(T.media), ok = 0, failed = 0;
            m.addQuery('u_type', 'windows_image');
            m.addQuery('u_version', rels[i]);
            m.addQuery('sys_created_on', '>=', out.due + ' 00:00:00');
            m.query();
            while (m.next()) { if (String(m.getValue('u_state')) === 'failed') failed++; else ok++; }
            if (ok || failed >= 3) continue;
            try { this.buildWindowsImage(rels[i], 'monthly'); out.asked.push(rels[i]); } catch (e) { out.problems.push(rels[i] + ': ' + (U.isError(e) ? e.message : 'the request could not be written')); }
        }
        st.setState('nimbus.state.monthly_images', { at: U.iso(new GlideDateTime()), due: out.due, releases: rels, asked: out.asked, problems: out.problems });
        return out;
    },
    // The answer to build-windows-image: a New Windows build with source Nimbus image (never approved here). The same blob
    // answered again (a rebuild) updates that build's hash and size, since the file was replaced.
    saveImage: function (img, row) {
        var U = IntuneImagingUtil, T = U.TABLES;
        var rel = String(img.release || row.getValue('u_version') || '').toUpperCase(), path = String(img.blobPath || '');
        var sha = String(img.sha256 || '').toLowerCase(), build = String(img.build || ''), size = String(img.size || ''), name = String(img.imageName || '');
        if (!IntuneImagingPlan.releaseRank(rel) || !/^\d+\.\d+$/.test(build) || !/^[0-9a-f]{64}$/.test(sha) || !/^\d{1,15}$/.test(size) || !name ||
            !/^windows\/[^?#\\]+\.(wim|swm|esd)$/i.test(path) || path.indexOf('..') >= 0) {
            return { problem: 'Nimbus Server answered with an image ServiceNow cannot use (it needs the release, build, blob path, SHA-256, size and image name)' };
        }
        var list = [], ups = U.isArray(img.updates) ? img.updates : [];
        for (var i = 0; i < ups.length && i < 40; i++) if (ups[i] && ups[i].kb) list.push({ kb: 'KB' + String(ups[i].kb).replace(/^KB/i, '').slice(0, 12), title: String(ups[i].title || '').slice(0, 160) });
        while (list.length && JSON.stringify(list).length > 3900) list.pop();
        var kbs = list.map(function (u) { return u.kb; }).join(', ');
        var ym = /^(\d{4})-(\d{2})/.exec(String(img.built || '')) || /^(\d{4})-(\d{2})/.exec(String(new GlideDateTime().getLocalDate().getValue()));
        var month = IntuneImagingServer.MONTHS[(parseInt(ym[2], 10) + 11) % 12] + ' ' + ym[1];
        var lang = String(img.language || 'en-us').toLowerCase();
        var notes = ('Built by Nimbus Server from Microsoft\'s ' + String(img.baseBuild || 'ESD') + (kbs ? ', with ' + kbs : '') + '. Updated ' + month + '.').slice(0, 1000);
        var w = new GlideRecord(T.windows);
        w.addQuery('u_blob_path', path);
        w.setLimit(1);
        w.query();
        if (w.next()) {
            w.setValue('u_sha256', sha);
            w.setValue('u_size', size);
            w.setValue('u_updates', JSON.stringify(list));
            w.setValue('u_notes', notes);
            w.update();
            return { id: w.getUniqueValue(), build: build, month: month, updates: list.length };
        }
        w.initialize();
        w.setValue('u_name', (IntuneImagingPlan.releaseLabel(rel).replace(/^Windows (\d+) /, 'Windows $1 Enterprise ') + ' ' + build + ' ' + lang + ', updated ' + month).slice(0, 160));
        w.setValue('u_release', rel);
        w.setValue('u_build', build);
        w.setValue('u_edition', String(img.edition || 'Enterprise').slice(0, 40));
        w.setValue('u_language', lang.slice(0, 20));
        w.setValue('u_image_name', name.slice(0, 160));
        w.setValue('u_sha256', sha);
        w.setValue('u_size', size);
        w.setValue('u_source', 'nimbus');
        w.setValue('u_blob_path', path);
        w.setValue('u_updates', JSON.stringify(list));
        w.setValue('u_status', 'new');
        w.setValue('u_notes', notes);
        var id = w.insert();
        return id ? { id: id, build: build, month: month, updates: list.length } : { problem: 'ServiceNow could not add the Windows build' };
    },
    // The row is reserved first (a version is never reused), then the request is written; a request
    // that cannot be written leaves the row Failed with the reason.
    insertRequested: function (row) {
        row.setValue('u_state', 'requested');
        row.setValue('u_message', 'Sending the request to Nimbus Server');
        row.setWorkflow(false);
        return row.insert();
    },
    sendFor: function (rowId, kind, title, number, params) {
        try {
            var id = this.send(kind, title, number, params);
            this.setRow(rowId, { u_request_id: id, u_message: 'Waiting for Nimbus Server to pick it up' });
            return id;
        } catch (e) {
            this.setRow(rowId, { u_state: 'failed', u_message: 'Not sent: ' + (IntuneImagingUtil.isError(e) ? e.message : 'the request could not be written') });
            throw e;
        }
    },
    publishEngine: function () {
        var U = IntuneImagingUtil;
        var problem = this.channelReady();
        if (problem) U.fail(409, 'not_configured', problem);
        var row = new GlideRecord(U.TABLES.media);
        row.initialize();
        row.setValue('u_name', 'Nimbus engine (requested)');
        row.setValue('u_type', 'engine');
        row.setValue('u_requested_by', gs.getUserID());
        var rowId = this.insertRequested(row);
        var id = this.sendFor(rowId, 'publish-engine', 'Publish the engine this Nimbus Server carries', 'Engine', {});
        return { id: rowId, requestId: id };
    },
    // Bookkeeping writes skip business rules: the state follows what Nimbus Server reported, and a
    // technician opening Boot media may be the one whose page load reads the result.
    setRow: function (id, values) {
        var r = new GlideRecord(IntuneImagingUtil.TABLES.media);
        if (!r.get(id)) return;
        for (var k in values) if (values.hasOwnProperty(k)) r.setValue(k, values[k]);
        r.setWorkflow(false);
        r.update();
    },

    // ---------- results and server status ----------
    // Reads results for open requests and every server's status. Never throws: Boot media and
    // Settings still load when Azure cannot be reached; the problem comes back as text.
    // force: read Azure now (the 5-minute status job). Pages that open or poll read it at most every 30 seconds, unless a
    // request is open and its answer is awaited, so USB and Boot Media and Status open fast.
    sync: function (force) {
        var U = IntuneImagingUtil, out = { updated: 0, problem: '' };
        if (!U.azure(this.settings)) { out.problem = 'Azure is not set up yet.'; return out; }
        if (!force) {
            var st = new IntuneImagingStatus(), last = st.getState('nimbus.state.last_sync') || {}, now = U.nowMs();
            var open = new GlideRecord(U.TABLES.media);
            open.addQuery('u_state', 'IN', this.OPEN.join(','));
            open.addNotNullQuery('u_request_id');
            open.setLimit(1);
            open.query();
            if (!open.hasNext() && last.at && now - last.at < 30000) { out.cached = true; return out; }
            st.setState('nimbus.state.last_sync', { at: now });
        }
        try {
            var m = new GlideRecord(U.TABLES.media);
            m.addQuery('u_state', 'IN', this.OPEN.join(','));
            m.addNotNullQuery('u_request_id');
            m.query();
            while (m.next()) {
                var res = this.getJson('results/' + m.getValue('u_request_id') + '.json');
                if (!res || !res.state) continue;
                if (this.applyResult(m, res)) out.updated++;
            }
            // Engines offered before ServiceNow copied engine files: copy them once (two per page load).
            var e = new GlideRecord(U.TABLES.media), tries = 0;
            e.addQuery('u_type', 'engine');
            e.addQuery('u_state', 'IN', 'available,current');
            e.query();
            while (e.next() && tries < 2) {
                var det = U.parseJson(e.getValue('u_details'), null) || {};
                if (det.copiedTo) continue;
                tries++;
                var copyProblem = this.copyEngine(String(e.getValue('u_version') || ''));
                if (copyProblem) { out.problem = 'Engine ' + e.getValue('u_version') + ': ' + copyProblem; continue; }
                det.copiedTo = U.get(this.settings, 'nimbus.azure.engine_container');
                det.copiedAt = U.iso(new GlideDateTime());
                this.setRow(e.getUniqueValue(), { u_details: JSON.stringify(det).slice(0, 16000) });
                out.updated++;
            }
            var names = this.list('servers/');
            if (names === null) { out.problem = 'Could not read the requests container (' + this.listError + ') on two tries.'; out.listFailed = true; return out; }
            var servers = {};
            for (var i = 0; i < names.length && i < 20; i++) {
                if (/-diagnostics\.json$/.test(names[i])) continue;
                var st = this.getJson(names[i]);
                if (st && st.name) servers[String(st.name)] = st;
            }
            this.saveServers(servers);
            this.syncLinks();
            // The 5-minute job moves an open package renewal on (its result, the lab test, the switch) when no page is open.
            if (force) {
                try { new IntuneImagingRenew(null, this.settings).tick(); } catch (eR) { out.problem = 'Package renewal: ' + (U.isError(eR) ? eR.message : String(eR && eR.message ? eR.message : eR)); }
            }
            new IntuneImagingPlan(this.settings).checkDriverAsks();
            new IntuneImagingContent().catalogAnswer(null);
        } catch (e) {
            out.problem = U.isError(e) ? e.message : 'Reading Nimbus Server results failed.';
        }
        return out;
    },
    applyResult: function (row, res) {
        var U = IntuneImagingUtil, v = {};
        var msg = String(res.message || '').slice(0, 1000);
        if (res.state === 'running') {
            // A long build reports each step; keep the newest message (unchanged: nothing to write).
            if (row.getValue('u_state') === 'building' && String(row.getValue('u_message') || '') === (msg || 'Building')) return false;
            v = { u_state: 'building', u_message: msg || 'Building', u_server: String(res.server || '') };
        } else if (res.state === 'failed') {
            v = { u_state: 'failed', u_message: msg || 'Failed', u_server: String(res.server || '') };
        } else if (res.state === 'done') {
            var r = res.result || {};
            if (row.getValue('u_type') === 'boot_image' && r.bootImage) {
                v = { u_state: 'waiting', u_message: msg, u_server: String(res.server || r.bootImage.server || ''), u_details: JSON.stringify(r.bootImage).slice(0, 16000) };
            } else if (row.getValue('u_type') === 'engine' && r.engine) {
                var problem = this.copyEngine(String(r.engine.version || ''));
                if (problem) {
                    var wait = 'Published by Nimbus Server, but copying its files to where devices read them did not finish: ' + problem + '. This page tries again each time it opens.';
                    if (String(row.getValue('u_message') || '') === wait) return false;
                    v = { u_state: 'building', u_message: wait, u_server: String(res.server || '') };
                } else {
                    var det = {};
                    for (var k in r.engine) if (r.engine.hasOwnProperty(k)) det[k] = r.engine[k];
                    det.copiedTo = U.get(this.settings, 'nimbus.azure.engine_container');
                    det.copiedAt = U.iso(new GlideDateTime());
                    v = { u_state: 'available', u_message: msg, u_server: String(res.server || ''), u_version: String(r.engine.version || ''),
                        u_name: 'Nimbus engine ' + String(r.engine.version || ''), u_path: String(r.engine.manifestBlob || ''),
                        u_sha256: String(r.engine.manifestSha256 || '').toLowerCase(), u_details: JSON.stringify(det).slice(0, 16000) };
                }
            } else if (row.getValue('u_type') === 'windows_image' && r.unchanged) {
                v = { u_state: 'available', u_server: String(res.server || ''), u_name: 'Updated ' + IntuneImagingPlan.releaseLabel(row.getValue('u_version')) + ': no new updates',
                    u_message: msg || ('No new updates since ' + String(r.unchanged.build || 'the newest Nimbus image') + '; nothing was built.') };
            } else if (row.getValue('u_type') === 'windows_image' && r.image) {
                var made = this.saveImage(r.image, row);
                if (made.problem) {
                    v = { u_state: 'failed', u_message: made.problem, u_server: String(res.server || '') };
                } else {
                    var info = {};
                    for (var ik in r.image) if (r.image.hasOwnProperty(ik) && ik !== 'updates') info[ik] = r.image[ik];
                    info.windows = made.id;
                    info.updateCount = made.updates;
                    v = { u_state: 'available', u_server: String(res.server || ''), u_name: 'Updated ' + IntuneImagingPlan.releaseLabel(row.getValue('u_version')) + ' ' + made.build,
                        u_message: ('Built ' + made.build + ' with ' + made.updates + ' update' + (made.updates === 1 ? '' : 's') + '. It is New in the Content Library: try it in the lab, then use it for new images.').slice(0, 1000),
                        u_path: String(r.image.blobPath || ''), u_sha256: String(r.image.sha256 || '').toLowerCase(), u_size: String(r.image.size || ''),
                        u_details: JSON.stringify(info).slice(0, 16000) };
                }
            } else {
                v = { u_state: 'failed', u_message: 'Nimbus Server answered done without a result ServiceNow understands' };
            }
        } else {
            return false;
        }
        this.setRow(row.getUniqueValue(), v);
        return true;
    },
    saveServers: function (servers) {
        var U = IntuneImagingUtil, s = new GlideRecord(U.TABLES.setting);
        var text = JSON.stringify(servers);
        if (s.get('u_name', 'nimbus.state.servers')) {
            if (String(s.getValue('u_value') || '') === text) return;
            s.setValue('u_value', text);
            s.setWorkflow(false);
            s.update();
        }
        this.settings['nimbus.state.servers'] = text;
    },
    servers: function () {
        var map = IntuneImagingUtil.parseJson(IntuneImagingUtil.get(this.settings, 'nimbus.state.servers'), {}) || {};
        var out = [];
        for (var k in map) if (map.hasOwnProperty(k)) out.push(map[k]);
        return out;
    },

    // ---------- diagnostics ----------
    // A read-only report a Nimbus Server writes when asked (and when its Setup stops). It runs nothing
    // it is sent; ServiceNow only reads servers/<name>-diagnostics.json back.
    requestDiagnostics: function (server) {
        var name = this.serverName(server);
        return { server: name, requestId: this.send('diagnostics', 'Diagnostics for ' + name, 'Diagnostics', {}, name), requestedAt: IntuneImagingUtil.iso(new GlideDateTime()) };
    },
    // ---------- links from ServiceNow (set-links, Nimbus Server 0.1.5) ----------
    LINK_KEYS: 'nimbus.state.link_keys',
    LINK_SENDS: 'nimbus.state.link_sends',
    serverStatus: function (name) {
        var list = this.servers();
        for (var i = 0; i < list.length; i++) if (String(list[i].name) === name) return list[i];
        return null;
    },
    // The server's link key as ServiceNow knows it. The first key seen is pinned, so a heartbeat posted
    // with somebody else's key never receives links; a changed key waits for an admin to trust it.
    linkKey: function (name) {
        var U = IntuneImagingUtil, st = this.serverStatus(name), lk = st && st.linkKey ? st.linkKey : null;
        var pins = U.parseJson(U.get(this.settings, this.LINK_KEYS), {}) || {};
        var out = { offered: lk ? String(lk.thumbprint || '').toUpperCase() : '', pinned: pins[name] ? String(pins[name].thumbprint || '') : '',
            cert: lk ? String(lk.cert || '') : '', paddings: lk && IntuneImagingUtil.isArray(lk.paddings) ? lk.paddings : [] };
        out.changed = !!(out.offered && out.pinned && out.offered !== out.pinned);
        return out;
    },
    pinKey: function (name, thumbprint, by) {
        var U = IntuneImagingUtil, pins = U.parseJson(U.get(this.settings, this.LINK_KEYS), {}) || {};
        pins[name] = { thumbprint: thumbprint, at: U.iso(new GlideDateTime()), by: by };
        this.saveState(this.LINK_KEYS, pins);
    },
    // Send New Links: fresh container links for one server, each encrypted to its pinned link key, in a
    // signed set-links request. The links leave ServiceNow only encrypted and are never stored or logged.
    sendLinks: function (server, days) {
        var U = IntuneImagingUtil, name = this.serverName(server), k = this.linkKey(name);
        if (!k.offered || !k.cert) U.fail(409, 'not_supported', name + ' cannot take links from ServiceNow yet. Update it to Nimbus Server 0.1.5 or later with Update Now.');
        if (k.changed) U.fail(409, 'key_changed', name + '\'s link key changed since ServiceNow first saw it. Trust the new key on its card only if the server was reinstalled.');
        var C = IntuneImagingCrypto, pk = C.publicKey(k.cert);
        if (pk.thumbprint !== k.offered) U.fail(409, 'key_mismatch', 'The link key ' + name + ' published does not match its thumbprint. Nothing was sent.');
        if (!k.pinned) this.pinKey(name, k.offered, 'first seen');
        var az = U.azure(this.settings);
        if (!az) U.fail(409, 'not_configured', 'Set the storage account and the storage key in Settings first');
        days = [30, 90, 180, 365, 730].indexOf(days) > -1 ? days : 730;
        var reqC = this.requestsContainer(), mediaC = U.get(this.settings, 'nimbus.azure.media_container');
        var req = U.blobSas({ account: az.account, key: az.key, container: reqC, permissions: 'rcwl', minutes: days * 1440, resource: 'c' });
        var med = U.blobSas({ account: az.account, key: az.key, container: mediaC, permissions: 'rcw', minutes: days * 1440, resource: 'c' });
        // Azure Boot: the static website container ($web, read by devices without a key), where the server keeps the Current boot files.
        var web = U.blobSas({ account: az.account, key: az.key, container: '$web', permissions: 'rcwl', minutes: days * 1440, resource: 'c' });
        var padding = k.paddings.length && k.paddings.indexOf('oaep-sha256') < 0 ? 'oaep-sha1' : 'oaep-sha256';
        var rnd = function (n) { return C.secureRandom(n); };
        var params = { keyThumbprint: k.offered, padding: padding,
            media: C.encrypt(k.cert, az.endpoint + '/' + mediaC + '?' + med.query, padding, rnd).cipher,
            requests: C.encrypt(k.cert, az.endpoint + '/' + reqC + '?' + req.query, padding, rnd).cipher,
            web: C.encrypt(k.cert, az.endpoint + '/$web?' + web.query, padding, rnd).cipher };
        var id = this.send('set-links', 'New links for ' + name, 'Links', params, name);
        var sends = U.parseJson(U.get(this.settings, this.LINK_SENDS), {}) || {};
        sends[name] = { requestId: id, at: U.iso(new GlideDateTime()), by: gs.getUserDisplayName(), expiresAt: req.expiresAt, days: days, state: 'sent',
            message: 'Sent. ' + name + ' tests the new links, then switches to them.' };
        this.saveState(this.LINK_SENDS, sends);
        gs.info('Nimbus: new links sent to ' + name + ' by ' + gs.getUserName() + ' for ' + days + ' days');
        return { server: name, requestId: id, expiresAt: req.expiresAt };
    },
    // Trust a server's new link key (after a reinstall), shown on its card.
    trustKey: function (server, thumbprint) {
        var name = this.serverName(server), k = this.linkKey(name);
        if (!k.offered || String(thumbprint || '').toUpperCase() !== k.offered) IntuneImagingUtil.fail(409, 'conflict', 'That is not the key ' + name + ' publishes now. Refresh the page.');
        this.pinKey(name, k.offered, gs.getUserDisplayName());
        gs.info('Nimbus: link key ' + k.offered + ' of ' + name + ' trusted by ' + gs.getUserName());
        return { server: name, thumbprint: k.offered };
    },
    // Per server, for the card: the key, and the last links sent from here.
    linkStates: function () {
        var U = IntuneImagingUtil, out = {}, list = this.servers(), sends = U.parseJson(U.get(this.settings, this.LINK_SENDS), {}) || {};
        for (var i = 0; i < list.length; i++) {
            var name = String(list[i].name), k = this.linkKey(name);
            out[name] = { offered: k.offered, pinned: k.pinned, changed: k.changed, canTake: !!k.cert, send: sends[name] || null };
        }
        return out;
    },
    // Results of links sent from here, and pins for keys seen the first time (called by sync).
    syncLinks: function () {
        var U = IntuneImagingUtil, list = this.servers(), pins = U.parseJson(U.get(this.settings, this.LINK_KEYS), {}) || {}, i;
        for (i = 0; i < list.length; i++) {
            var lk = list[i].linkKey;
            if (lk && lk.thumbprint && !pins[list[i].name]) this.pinKey(String(list[i].name), String(lk.thumbprint).toUpperCase(), 'first seen');
        }
        var sends = U.parseJson(U.get(this.settings, this.LINK_SENDS), {}) || {}, changed = false;
        for (var name in sends) {
            if (!sends.hasOwnProperty(name) || sends[name].state !== 'sent') continue;
            var r = this.getJson('results/' + sends[name].requestId + '.json');
            if (!r || !r.state || r.state === 'running') continue;
            sends[name].state = r.state === 'done' ? 'done' : 'failed';
            sends[name].message = String(r.message || '').slice(0, 400);
            sends[name].updated = String(r.updated || '');
            changed = true;
            if (r.state === 'done') this.saveState('nimbus.state.server_links', { issuedAt: sends[name].at, issuedBy: sends[name].by, expiresAt: sends[name].expiresAt,
                days: sends[name].days, requests: this.requestsContainer(), media: U.get(this.settings, 'nimbus.azure.media_container'), sentTo: name });
        }
        if (changed) this.saveState(this.LINK_SENDS, sends);
    },
    saveState: function (name, obj) {
        var U = IntuneImagingUtil, text = JSON.stringify(obj), s = new GlideRecord(U.TABLES.setting);
        if (!s.get('u_name', name)) {
            s.initialize();
            s.setValue('u_name', name);
            s.setValue('u_type', 'json');
            s.setValue('u_description', 'Kept by Imaging. Not a setting to change by hand.');
            s.setValue('u_value', text);
            s.setWorkflow(false);
            s.insert();
        } else if (String(s.getValue('u_value') || '') !== text) {
            s.setValue('u_value', text);
            s.setWorkflow(false);
            s.update();
        }
        this.settings[name] = text;
    },

    // Update Now: the server installs the newest signed Nimbus Server release straight away.
    requestUpdate: function (server) {
        var name = this.serverName(server);
        return { server: name, requestId: this.send('update-server', 'Update Nimbus Server on ' + name, 'Update', {}, name), requestedAt: IntuneImagingUtil.iso(new GlideDateTime()) };
    },
    diagnostics: function (server) {
        var name = this.serverName(server);
        return this.getJson('servers/' + name + '-diagnostics.json');
    },
    serverName: function (server) {
        var U = IntuneImagingUtil, name = String(server || '');
        if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,62}$/.test(name)) U.fail(400, 'bad_request', 'Pick a Nimbus Server');
        var list = this.servers();
        for (var i = 0; i < list.length; i++) if (String(list[i].name).toUpperCase() === name.toUpperCase()) return String(list[i].name);
        U.fail(404, 'not_found', 'No Nimbus Server by that name has checked in');
    },

    type: 'IntuneImagingServer'
};
// Patch Tuesday is the second Tuesday; its updates are in the catalog by the next day. month: 1 to 12. (Not always the second
// Wednesday: in a month that starts on a Wednesday that is the 8th, a week early.)
IntuneImagingServer.dayAfterPatchTuesday = function (year, month) {
    var first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    return 1 + ((2 - first + 7) % 7) + 7 + 1;
};
IntuneImagingServer.MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
