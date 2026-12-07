/**
 * Nimbus plan builder: GET job/{jobId}/plan (docs/03-api-contract.md), resolved for one device.
 * Windows build (pinned, or the release's latest approved, a Nimbus image before Microsoft's ESD; lab jobs may use Testing builds), driver
 * pack by maker and model, engine manifest on Blob, variables at three levels, ready check items.
 * Source of truth: servicenow/script_includes/IntuneImagingPlan.js.
 */
var IntuneImagingPlan = Class.create();
IntuneImagingPlan.prototype = {
    initialize: function (settings) {
        this.settings = settings || IntuneImagingUtil.loadSettings();
    },

    // The current, approved version of a sequence for a new job; fails when it cannot run.
    versionFor: function (sequence, lab) {
        var U = IntuneImagingUtil;
        if (String(sequence.getValue('u_active')) !== '1' && String(sequence.getValue('u_active')) !== 'true') {
            U.fail(400, 'bad_request', 'That task sequence is not active');
        }
        var labOnly = String(sequence.getValue('u_lab')) === '1' || String(sequence.getValue('u_lab')) === 'true';
        if (labOnly && !lab) U.fail(400, 'bad_request', 'Lab task sequences run only on lab serials (NIMTEST, NIMCONTRACT), and only while lab serials are turned on in Settings');
        var v = new GlideRecord(U.TABLES.version);
        if (!sequence.getValue('u_current_version') || !v.get(sequence.getValue('u_current_version')) || v.getValue('u_state') !== 'approved') {
            U.fail(409, 'not_approved', 'The task sequence has no approved current version');
        }
        var steps = U.parseJson(v.getValue('u_steps'), null);
        if (!U.isArray(steps) || !steps.length) U.fail(409, 'bad_sequence', 'The task sequence version has no steps');
        if (IntuneImagingPlan.hasType(steps, 'windows-apply')) {
            var w = this.resolveWindows(v, lab);
            if (!w) U.fail(409, 'not_configured', 'No approved Windows build for ' + (v.getValue('u_windows_release') || 'this task sequence'));
            var json = this.windowsJson(w, v);
            if (!IntuneImagingPlan.windowsUrlAllowed(json.url) || (!json.sha1 && !json.sha256) || !json.imageName) {
                U.fail(409, 'bad_windows', 'The Windows build needs an HTTPS URL (or HTTP on Microsoft ESD hosts), a SHA-1 or SHA-256 and the image name');
            }
        }
        return v;
    },

    // job (optional): its engine decides whether it may get a Nimbus image.
    resolveWindows: function (version, lab, job) {
        var U = IntuneImagingUtil, self = this;
        var states = lab ? ['approved', 'testing'] : ['approved'];
        var pinned = String(version.getValue('u_windows_version') || '');
        var w = new GlideRecord(U.TABLES.windows);
        if (pinned) return (w.get(pinned) && states.indexOf(String(w.getValue('u_status'))) >= 0) ? w : null;
        var release = String(version.getValue('u_windows_release') || '');
        if (!release) return null;
        // W11 and W10 mean the newest approved build of any Windows 11 (or 10) release, so a newly approved
        // release reaches the sequence without a new version.
        if (release === 'W11') w.addQuery('u_release', 'NOT LIKE', 'W10');
        else if (release === 'W10') w.addQuery('u_release', 'STARTSWITH', 'W10');
        else w.addQuery('u_release', release);
        w.addQuery('u_status', 'IN', states.join(','));
        w.query();
        // Newest release first; within it a Nimbus image (already up to date) before Microsoft's ESD; then the newest build.
        // A Nimbus image counts only when the device can use it, so Microsoft's ESD is always the fallback.
        var nimbusOk = null, canUse = function () { if (nimbusOk === null) nimbusOk = self.nimbusImagesOk(version, job); return nimbusOk; };
        var best = null, bestKey = null;
        while (w.next()) {
            var nim = String(w.getValue('u_source')) === 'nimbus';
            if (nim && !canUse()) continue;
            var key = [IntuneImagingPlan.releaseRank(w.getValue('u_release')), nim ? 1 : 0, String(w.getValue('u_build') || '')];
            if (!best || key[0] > bestKey[0] || (key[0] === bestKey[0] && (key[1] > bestKey[1] ||
                (key[1] === bestKey[1] && IntuneImagingPlan.compareBuilds(key[2], bestKey[2]) > 0)))) { best = w.getUniqueValue(); bestKey = key; }
        }
        if (!best) return null;
        var out = new GlideRecord(U.TABLES.windows);
        out.get(best);
        return out;
    },

    windowsJson: function (w, version) {
        var v = function (f, d) { var x = w ? w.getValue(f) : null; return x ? String(x) : (d === undefined ? null : d); };
        var nim = !!w && String(w.getValue('u_source')) === 'nimbus';
        return {
            build: v('u_build'), release: v('u_release', version ? (String(version.getValue('u_windows_release') || '') || null) : null),
            edition: v('u_edition', 'Enterprise'), language: v('u_language', 'en-us'), activation: v('u_activation', 'Volume'),
            imageName: v('u_image_name'), url: nim ? this.imageLink(w) : v('u_url'),
            sha256: w && w.getValue('u_sha256') ? String(w.getValue('u_sha256')).toLowerCase() : null,
            sha1: !nim && w && w.getValue('u_sha1') ? String(w.getValue('u_sha1')).toLowerCase() : null,
            size: parseInt(v('u_size', ''), 10) || null,
            source: w ? (nim ? 'nimbus' : 'microsoft') : null
        };
    },
    // A Nimbus image is read from the media container through a link to that one file, long enough for a slow site to
    // finish the download in pieces (the job token's lifetime).
    imageLink: function (w) {
        var U = IntuneImagingUtil, az = U.azure(this.settings), path = String(w.getValue('u_blob_path') || '');
        if (!az || !path) return null;
        var container = U.get(this.settings, 'nimbus.azure.media_container');
        var sas = U.blobSas({ account: az.account, key: az.key, container: container, permissions: 'r', resource: 'b', path: path,
            minutes: U.getInt(this.settings, 'nimbus.job_token.hours', 1, 12) * 60 });
        return az.endpoint + '/' + container + '/' + U.encodePath(path) + '?' + sas.query;
    },
    // Nimbus images go only to engines that say they take one (engine.json "windows-image"), and only with Azure set up.
    nimbusImagesOk: function (version, job) {
        if (!IntuneImagingUtil.azure(this.settings)) return false;
        return this.engineFeatures(this.engineVersion(version, job || null)).indexOf('windows-image') >= 0;
    },

    // The engine version for a job: the job's pin, the sequence version's, the setting, else Current.
    engineVersion: function (version, job) {
        var pinned = String((job && job.getValue('u_engine_version')) || '') || String(version.getValue('u_engine_version') || '') ||
            IntuneImagingUtil.get(this.settings, 'nimbus.engine.version');
        var media = this.engineMedia(pinned);
        return media ? String(media.getValue('u_version')) : (pinned || '');
    },
    // For hello (any status): the Current engine (or the setting's pin), with a read link to its folder, so a stick from
    // Boot 1.5.0 can bring its own bootstrap and screens up to date before anything else happens.
    helloEngine: function () {
        return this.engineFor({ getValue: function () { return ''; } }, null);
    },
    // What an engine release says it can do: engine.json "features", kept with the published engine.
    engineFeatures: function (wanted) {
        var m = wanted ? this.engineMedia(wanted) : null;
        var det = m ? IntuneImagingUtil.parseJson(m.getValue('u_details'), null) : null;
        if (det && IntuneImagingUtil.isArray(det.features)) return det.features;
        // Engines published before the list: 0.9.0 and later wait for a pending pack and run offline domain join.
        return wanted && IntuneImagingPlan.compareBuilds(wanted, '0.9.0') >= 0 ? ['driverpack-pending', 'offline-domain-join'] : [];
    },
    engineMedia: function (wanted) {
        var m = new GlideRecord(IntuneImagingUtil.TABLES.media);
        m.addQuery('u_type', 'engine');
        m.addQuery('u_state', '!=', 'retired');
        if (wanted) m.addQuery('u_version', wanted); else m.addQuery('u_state', 'current');
        m.orderByDesc('sys_created_on');
        m.setLimit(1);
        m.query();
        return m.next() ? m : null;
    },
    // manifestUrl is a read-only SAS on the engine container, which holds engine files only (one
    // SAS covers every engine file and nothing else: never put boot media, provisioning packages or
    // join files there). Until Azure is configured it is null and the device cannot fetch the engine.
    engineFor: function (version, job) {
        var U = IntuneImagingUtil;
        var wanted = this.engineVersion(version, job);
        var out = { version: wanted || null, manifestUrl: null, manifestSha256: null };
        var media = this.engineMedia(wanted);
        if (!media) return out;
        out.version = String(media.getValue('u_version'));
        out.manifestSha256 = media.getValue('u_sha256') ? String(media.getValue('u_sha256')).toLowerCase() : null;
        var az = U.azure(this.settings);
        if (!az) return out;
        var container = U.get(this.settings, 'nimbus.azure.engine_container');
        var blobPath = String(media.getValue('u_path') || ('engine/' + out.version + '/manifest.json'));
        var sas = U.blobSas({ account: az.account, key: az.key, container: container, permissions: 'r',
            minutes: U.getInt(this.settings, 'nimbus.media_sas.minutes', 5, 240), resource: 'c' });
        out.manifestUrl = az.endpoint + '/' + container + '/' + U.encodePath(blobPath) + '?' + sas.query;
        return out;
    },

    // The driver pack for the device's maker and model (from its hello): a row, else Lenovo's catalog, else
    // (Dell) Nimbus Server is asked and the plan says pending; the engine then asks job/{id}/driverpack.
    driverPackFor: function (facts, release) {
        var row = this.driverRow(facts, release);
        if (row) return row;
        var maker = String((facts && facts.manufacturer) || '').toLowerCase(), model = String((facts && facts.model) || '');
        // Lenovo models are matched by machine type (the first 4 characters, as in Lenovo's catalog).
        if (maker.indexOf('lenovo') === 0 && model.length >= 4) return this.lenovoPack(model.slice(0, 4).toUpperCase(), release);
        var ask = this.driverAsk(facts, release, true);
        return ask && ask.state === 'waiting' ? { pending: true, message: ask.message } : null;
    },
    // For GET job/{id}/driverpack: the row once Nimbus Server answered, pending while it works, else why not.
    driverPackNow: function (facts, release) {
        var row = this.driverRow(facts, release);
        if (row) return row;
        var ask = this.driverAsk(facts, release, true);
        if (ask && ask.state === 'waiting') return { pending: true, message: ask.message };
        row = this.driverRow(facts, release);
        if (row) return row;
        return { none: true, message: ask ? ask.message : 'No driver pack for this model' };
    },
    // An active row for the maker and the model (or its SKU, or for Lenovo its machine type) that fits the
    // Windows release; an exact release beats a family (W11, W10), which beats a row for any release.
    driverRow: function (facts, release) {
        var maker = String((facts && facts.manufacturer) || '').toLowerCase();
        var model = String((facts && facts.model) || '').replace(/^\s+|\s+$/g, '');
        if (!maker || !model) return null;
        var lenovo = maker.indexOf('lenovo') === 0;
        var key = lenovo ? model.slice(0, 4).toUpperCase() : model;
        var sku = lenovo ? '' : String((facts && facts.sku) || '').replace(/^\s+|\s+$/g, '').toUpperCase();
        var gr = new GlideRecord(IntuneImagingUtil.TABLES.driver);
        gr.addQuery('u_active', true);
        var q = gr.addQuery('u_products', 'CONTAINS', key);
        if (sku) q.addOrCondition('u_products', 'CONTAINS', sku);
        gr.query();
        var best = null, bestScore = 0;
        while (gr.next()) {
            var m = String(gr.getValue('u_manufacturer') || '').toLowerCase();
            if (!m || maker.indexOf(m) !== 0) continue;
            var products = String(gr.getValue('u_products') || '').split(/\s*,\s*/);
            if (products.indexOf(model) < 0 && products.indexOf(key) < 0 && !(sku && products.indexOf(sku) >= 0)) continue;
            var rel = String(gr.getValue('u_windows_release') || '');
            if (!IntuneImagingPlan.releaseFits(rel, release)) continue;
            var score = !rel ? 1 : (rel === 'W11' || rel === 'W10') ? 2 : 3;
            if (score <= bestScore) continue;
            bestScore = score;
            best = {
                name: String(gr.getValue('u_name') || ''), url: String(gr.getValue('u_url') || ''),
                sha256: String(gr.getValue('u_sha256') || '').toLowerCase(), format: String(gr.getValue('u_format') || 'cab'),
                extractArgs: gr.getValue('u_extract_args') ? String(gr.getValue('u_extract_args')) : null,
                extractIn: String(gr.getValue('u_extract_in') || 'winpe')
            };
        }
        return best;
    },

    // ---------- driver packs from Nimbus Server (driver-pack) ----------
    // Dell's catalog has http links and MD5 only, so Nimbus Server fetches the pack once over HTTPS, checks
    // Dell's MD5 and answers the SHA-256; ServiceNow saves that as a row for every later device of the model.
    // One question per model and Windows family, kept in a settings row: waiting (asked again after 2 hours
    // without an answer), none (kept 7 days), failed (asked again after an hour), done (the row exists).
    DRIVER_ASKS: 'nimbus.state.driver_requests',
    driverAsk: function (facts, release, send) {
        var maker = IntuneImagingPlan.serverMaker(facts && facts.manufacturer);
        var model = String((facts && facts.model) || '').replace(/^\s+|\s+$/g, '');
        if (!maker || !model) return null;
        var sku = String((facts && facts.sku) || '').replace(/^\s+|\s+$/g, '').toUpperCase();
        var os = /^W10( |$)/.test(String(release || '').toUpperCase()) ? 'Windows 10' : 'Windows 11';
        var key = (maker + '|' + (sku || model) + '|' + os).toLowerCase();
        var st = new IntuneImagingStatus(), all = st.getState(this.DRIVER_ASKS) || {};
        var e = all[key] || null, now = Number(new GlideDateTime().getNumericValue()), changed = false;
        if (e && e.state === 'waiting' && this.readDriverAnswer(e)) changed = true;
        var stale = !e || (e.state === 'waiting' && now - e.ms > 7200000) || (e.state === 'failed' && now - e.ms > 3600000) ||
            ((e.state === 'none' || e.state === 'done') && now - e.ms > 604800000);
        if (stale && send) {
            var label = maker + ' ' + model + (sku ? ' (' + sku + ')' : '');
            try {
                var id = new IntuneImagingServer(this.settings).send('driver-pack', 'Driver pack for ' + label + ', ' + os, 'Drivers',
                    { manufacturer: maker, model: model, sku: sku, os: os });
                e = { id: id, maker: maker, model: model, sku: sku, os: os, ms: now, state: 'waiting',
                    message: 'Nimbus Server is finding the ' + os + ' driver pack for ' + label };
            } catch (x) {
                return { state: 'failed', message: 'Nimbus Server could not be asked for the driver pack: ' + (IntuneImagingUtil.isError(x) ? x.message : 'the request was not written') };
            }
            changed = true;
        }
        if (changed) {
            all[key] = e;
            st.setState(this.DRIVER_ASKS, this.pruneAsks(all));
        }
        return e;
    },
    // Reads Nimbus Server's answer for a waiting question; true when the question changed.
    readDriverAnswer: function (e) {
        var res = null;
        try { res = new IntuneImagingServer(this.settings).getJson('results/' + e.id + '.json'); } catch (x) { return false; }
        if (!res || (res.state !== 'done' && res.state !== 'failed')) return false;
        var label = e.maker + ' ' + e.model, msg = String(res.message || '').slice(0, 300);
        e.ms = Number(new GlideDateTime().getNumericValue());
        if (res.state === 'failed') {
            e.state = 'failed';
            e.message = 'Nimbus Server could not get the driver pack for ' + label + (msg ? ': ' + msg : '');
            return true;
        }
        var p = (res.result && res.result.driverPack) || {};
        if (p.found !== true) {
            e.state = 'none';
            e.message = 'There is no ' + e.os + ' driver pack for ' + label + ' in the makers\' catalogs';
            return true;
        }
        var problem = this.saveServerPack(p, e);
        e.state = problem ? 'failed' : 'done';
        e.message = problem || ('Driver pack ' + String(p.name || '') + ' added from Nimbus Server');
        return true;
    },
    // A row from Nimbus Server's answer: an HTTPS link, the SHA-256 it checked, the models and SKUs it covers.
    saveServerPack: function (p, e) {
        var U = IntuneImagingUtil;
        var url = String(p.url || ''), sha = String(p.sha256 || '').toLowerCase(), fmt = String(p.format || '').toLowerCase();
        if (!/^https:\/\//i.test(url)) return 'Nimbus Server answered a driver pack without an HTTPS link';
        if (!/^[0-9a-f]{64}$/.test(sha)) return 'Nimbus Server answered a driver pack without a SHA-256';
        if (['exe', 'cab', 'zip', 'msi'].indexOf(fmt) < 0) return 'Nimbus Server answered a driver pack in a format devices cannot open (' + fmt + ')';
        var family = e.os === 'Windows 10' ? 'W10' : 'W11';
        if (this.driverRow({ manufacturer: e.maker, model: e.model, sku: e.sku }, family === 'W10' ? 'W10 22H2' : '25H2')) return '';
        var products = [], add = function (x) { x = String(x || '').replace(/^\s+|\s+$/g, ''); if (x && products.indexOf(x) < 0) products.push(x); };
        add(e.model);
        if (e.sku) add(e.sku);
        String(p.model || '').split(/\s*,\s*/).forEach(add);
        (U.isArray(p.products) ? p.products : []).forEach(function (x) { add(String(x).toUpperCase()); });
        var row = new GlideRecord(U.TABLES.driver);
        row.initialize();
        row.setValue('u_name', String(p.name || (e.maker + ' ' + e.model + ' ' + e.os)).slice(0, 200));
        row.setValue('u_manufacturer', e.maker);
        row.setValue('u_products', products.join(', ').slice(0, 2000));
        row.setValue('u_url', url);
        row.setValue('u_sha256', sha);
        row.setValue('u_format', fmt);
        // Dell's packs unpack with /s /e, HP's softpaqs with /s /e /f; Surface's msi is unpacked by the engine.
        row.setValue('u_extract_args', fmt !== 'exe' ? '' : e.maker === 'HP' ? '/s /e /f "{dir}"' : '/s /e="{dir}"');
        row.setValue('u_extract_in', fmt === 'exe' || fmt === 'msi' ? 'windows' : 'winpe');
        row.setValue('u_windows_release', family);
        row.setValue('u_active', true);
        return row.insert() ? '' : 'ServiceNow could not save the driver pack';
    },
    // Keeps the question list small (one settings value): the newest 10.
    pruneAsks: function (all) {
        var keys = [];
        for (var k in all) if (all.hasOwnProperty(k) && all[k]) keys.push(k);
        keys.sort(function (a, b) { return (all[b].ms || 0) - (all[a].ms || 0); });
        var out = {};
        for (var i = 0; i < keys.length && i < 10; i++) out[keys[i]] = all[keys[i]];
        return out;
    },
    // Called by Nimbus Server's sync: reads answers for questions still waiting, so rows appear without a device asking.
    checkDriverAsks: function () {
        var st = new IntuneImagingStatus(), all = st.getState(this.DRIVER_ASKS) || {}, changed = false;
        for (var k in all) if (all.hasOwnProperty(k) && all[k] && all[k].state === 'waiting' && this.readDriverAnswer(all[k])) changed = true;
        if (changed) st.setState(this.DRIVER_ASKS, this.pruneAsks(all));
        return all;
    },
    // The Windows release a job installs: its pinned build's, else its version's latest approved (or, in the lab, testing) build's.
    releaseOf: function (job) {
        var U = IntuneImagingUtil, w = null;
        if (job.getValue('u_windows_version')) {
            w = new GlideRecord(U.TABLES.windows);
            if (!w.get(job.getValue('u_windows_version'))) w = null;
        }
        var version = new GlideRecord(U.TABLES.version);
        version.get(job.getValue('u_sequence_version'));
        var lab = String(job.getValue('u_lab')) === '1' || String(job.getValue('u_lab')) === 'true';
        if (!w) w = this.resolveWindows(version, lab, job);
        return w ? String(w.getValue('u_release') || '') : String(version.getValue('u_windows_release') || '');
    },

    // Lenovo publishes every SCCM driver pack in one catalog with its SHA-256. The pack for this
    // machine type and Windows release (or the newest one before it) is saved as a driver pack row,
    // so the next device of the model finds it without asking Lenovo again. Null when Lenovo has none.
    lenovoPack: function (mtm, release) {
        var U = IntuneImagingUtil;
        var url = U.get(this.settings, 'nimbus.drivers.lenovo_catalog') || 'https://download.lenovo.com/cdrt/td/catalogv2.xml';
        var body = '';
        try {
            var rm = new sn_ws.RESTMessageV2();
            rm.setEndpoint(url);
            rm.setHttpMethod('get');
            rm.setHttpTimeout(30000);
            var resp = rm.execute();
            if (resp.getStatusCode() !== 200) return null;
            body = String(resp.getBody() || '');
        } catch (e) { return null; }
        var at = body.indexOf('<Type>' + mtm + '</Type>');
        if (at < 0) return null;
        var start = body.lastIndexOf('<Model ', at), end = body.indexOf('</Model>', at);
        if (start < 0 || end < 0) return null;
        var block = body.slice(start, end);
        var mname = (/<Model name="([^"]*)"/.exec(block) || [])[1] || ('Lenovo ' + mtm);
        var types = [], tm, tre = /<Type>([^<]+)<\/Type>/g;
        while ((tm = tre.exec(block)) !== null) types.push(tm[1]);
        var rel = String(release || '').toUpperCase(), os = /^W10 /.test(rel) ? 'win10' : 'win11', ver = /^W10 /.test(rel) ? rel.slice(4) : rel;
        var best = null, sre = /<SCCM os="([^"]+)" version="([^"]+)"[^>]*crc="([0-9a-fA-F]{64})"[^>]*>([^<]+)<\/SCCM>/g, sm;
        while ((sm = sre.exec(block)) !== null) {
            if (sm[1] !== os) continue;
            var v = sm[2].toUpperCase();
            if (ver && v > ver) continue;
            if (!best || v > best.version) best = { version: v, sha256: sm[3].toLowerCase(), url: sm[4] };
        }
        if (!best || !/^https:\/\//.test(best.url)) return null;
        var pack = { name: mname.replace(/\s+Type\s.*$/, '') + ' (Windows ' + (os === 'win10' ? '10' : '11') + ' ' + best.version + ')', url: best.url, sha256: best.sha256, format: 'exe',
            extractArgs: '/VERYSILENT /SUPPRESSMSGBOXES /DIR="{dir}" /EXTRACT="YES"', extractIn: 'windows' };
        var row = new GlideRecord(U.TABLES.driver);
        row.initialize();
        row.setValue('u_name', pack.name);
        row.setValue('u_manufacturer', 'Lenovo');
        row.setValue('u_products', types.join(', '));
        row.setValue('u_url', pack.url);
        row.setValue('u_sha256', pack.sha256);
        row.setValue('u_format', 'exe');
        row.setValue('u_extract_args', pack.extractArgs);
        row.setValue('u_extract_in', 'windows');
        row.setValue('u_windows_release', rel);
        row.setValue('u_active', true);
        row.insert();
        return pack;
    },

    // The job's user-state store: <jobId>/USMT.MIG in the userstate container, written once (resumable blocks) and read once.
    userStateLinks: function (job) {
        var U = IntuneImagingUtil, az = U.azure(this.settings);
        if (!az) return null;
        var container = U.get(this.settings, 'nimbus.azure.userstate_container') || 'nimbus-userstate';
        var path = job.getUniqueValue() + '/USMT.MIG', minutes = U.getInt(this.settings, 'nimbus.job_token.hours', 1, 12) * 60;
        var sas = function (perm) { return U.blobSas({ account: az.account, key: az.key, container: container, permissions: perm, minutes: minutes, resource: 'b', path: path }); };
        var w = sas('cw'), r = sas('r');
        var url = az.endpoint + '/' + container + '/' + U.encodePath(path) + '?';
        return { container: container, path: path, write: url + w.query, read: url + r.query, expiresAt: w.expiresAt };
    },
    // The uploaded Entra enrollment package's SHA-256 on each step that fetches it (the device checks every download).
    withPackageHash: function (steps, job) {
        // (82) A renewal's lab test job checks the new package it is pinned to.
        var sha = IntuneImagingPlan.packageHash(job ? IntuneImagingRenew.pinnedFor(job.getUniqueValue()) : '');
        if (!sha) return steps;
        return steps.map(function (s) {
            if (!s || s.type !== 'provisioning-package' || !s.params || s.params.secret !== 'provisioning-package' || s.params.sha256) return s;
            var c = {}, pr = {};
            for (var k in s) if (s.hasOwnProperty(k)) c[k] = s[k];
            for (var q in s.params) if (s.params.hasOwnProperty(q)) pr[q] = s.params[q];
            pr.sha256 = sha;
            c.params = pr;
            return c;
        });
    },
    // Intune enrollment slots for test devices (nimbus.test.intune_limit; empty means no limit, as in production). A job keeps
    // the answer it got first: the first N jobs that join hold a slot (a slot comes back when its job ends before the package
    // was sent); later jobs are refused and image without the joins. Returns { ok, used, limit, why }.
    INTUNE_SLOTS: 'nimbus.state.intune_slots',
    intuneSlot: function (job, sent) {
        var U = IntuneImagingUtil, raw = String(U.get(this.settings, 'nimbus.test.intune_limit') || '');
        // No limit (real devices): every real job joins; a lab job still joins only when it asks (NimbusJoinTest), so test runs
        // never fill Intune.
        if (!/^\d+$/.test(raw)) {
            if (!(String(job.getValue('u_lab')) === '1' || String(job.getValue('u_lab')) === 'true')) return { ok: true, used: 0, limit: null };
            var lv = this.snapshotOf(job).variables;
            if (String(U.mergeVariables([U.isObject(lv) ? lv : {}, U.parseJson(job.getValue('u_variables'), {}) || {}]).NimbusJoinTest) === 'true') return { ok: true, used: 0, limit: null };
            return { ok: false, used: 0, limit: null, why: 'Not joined to Entra, Intune or the domain: lab jobs join only when they set NimbusJoinTest to true, so test runs do not fill Intune.' };
        }
        var limit = parseInt(raw, 10), st = new IntuneImagingStatus(), s = st.getState(this.INTUNE_SLOTS) || {};
        s.jobs = s.jobs || {};
        s.denied = s.denied || {};
        var id = job.getUniqueValue(), used = 0, names = [], changed = false;
        // A lab job (test serial) joins only when it asks: NimbusJoinTest = true on the job or its task sequence.
        if ((String(job.getValue('u_lab')) === '1' || String(job.getValue('u_lab')) === 'true') && !s.jobs[id]) {
            var snapVars = this.snapshotOf(job).variables;
            var asked = U.mergeVariables([U.isObject(snapVars) ? snapVars : {}, U.parseJson(job.getValue('u_variables'), {}) || {}]).NimbusJoinTest;
            if (String(asked) !== 'true') {
                var labWhy = 'Not joined to Entra, Intune or the domain: lab jobs join only when they set NimbusJoinTest to true, so test runs do not fill Intune.';
                if (!s.denied[id]) { s.denied[id] = 1; st.setState(this.INTUNE_SLOTS, s); new IntuneImagingProcessor().serverEvent(job, labWhy); }
                return { ok: false, used: 0, limit: limit, why: labWhy };
            }
        }
        for (var k in s.jobs) {
            if (!s.jobs.hasOwnProperty(k)) continue;
            if (!s.jobs[k].sent && k !== id) {
                var j = new GlideRecord(U.TABLES.job);
                if (!j.get(k) || ['ready', 'closed', 'cancelled', 'rolled_back', 'deferred'].indexOf(String(j.getValue('u_state'))) >= 0) { delete s.jobs[k]; changed = true; continue; }
            }
            used++;
            names.push(s.jobs[k].number);
        }
        var out = { ok: true, used: used, limit: limit };
        if (s.jobs[id]) {
            if (sent && !s.jobs[id].sent) { s.jobs[id].sent = U.iso(new GlideDateTime()); changed = true; }
        } else if (!s.denied[id] && used < limit) {
            s.jobs[id] = { number: String(job.getValue('u_number') || ''), at: U.iso(new GlideDateTime()), sent: sent ? U.iso(new GlideDateTime()) : '' };
            out.used = used + 1;
            changed = true;
        } else {
            out.ok = false;
            out.why = 'Not joined to Entra, Intune or the domain: this instance lets ' + limit + ' test device' + (limit === 1 ? '' : 's') +
                ' into Intune and ' + (limit === 1 ? 'it is' : 'all ' + limit + ' are') + ' used (' + names.join(', ') + '). An admin can raise Test Devices in Intune in Settings.';
            if (!s.denied[id]) { s.denied[id] = 1; changed = true; new IntuneImagingProcessor().serverEvent(job, out.why); }
        }
        if (changed) st.setState(this.INTUNE_SLOTS, s);
        return out;
    },
    gateFor: function (steps, windows, override) {
        if (IntuneImagingUtil.isArray(override)) return override;
        var seen = {}, out = [];
        for (var i = 0; i < steps.length; i++) {
            if (steps[i] && steps[i].disabled === true) continue;
            var g = IntuneImagingPlan.GATE_ITEMS[steps[i] && steps[i].type];
            if (!g || seen[g.key]) continue;
            seen[g.key] = true;
            var item = { key: g.key, text: g.text };
            if (g.key === 'windows' && windows && windows.imageName) item.detail = windows.imageName;
            out.push(item);
        }
        return out;
    },

    // The steps, variables and ready check a job runs: copied from the approved version when the job
    // is made (u_plan_snapshot), so a later edit of the version never changes a running job.
    snapshot: function (version) {
        var U = IntuneImagingUtil;
        // Steps turned off in the Builder (disabled: true) never reach a device.
        var steps = (U.parseJson(version.getValue('u_steps'), []) || []).filter(function (s) { return !(s && s.disabled === true); });
        var snap = { versionId: version.getUniqueValue(), version: parseInt(version.getValue('u_version'), 10) || 0, steps: steps,
            variables: U.parseJson(version.getValue('u_variables'), {}),
            gate: U.parseJson(version.getValue('u_gate'), null), repair: IntuneImagingPlan.isRepair(version) };
        // (79) The dashboards a Dashboard display step picks, as they are when the job starts (plan.dashboards).
        if (IntuneImagingDashboards.idsOf(steps).length) snap.dashboards = IntuneImagingDashboards.snapshotFor(steps);
        return snap;
    },
    snapshotOf: function (job) {
        var U = IntuneImagingUtil;
        var snap = U.parseJson(job.getValue('u_plan_snapshot'), null);
        if (U.isObject(snap) && U.isArray(snap.steps)) return snap;
        var version = new GlideRecord(U.TABLES.version);
        version.get(job.getValue('u_sequence_version'));
        return this.snapshot(version);
    },

    // The plan's device: serial and name, plus the site the job is imaged for (the same site the name uses) and that site's Windows
    // time zone, which the engine sets on the device. A site without a time zone sends none, so the sequence's own value stands.
    planDevice: function (job) {
        var d = { serial: String(job.getValue('u_serial') || ''), name: String(job.getValue('u_device_name') || '') };
        var code = String(job.getValue('u_site_code') || '').toUpperCase();
        if (!code || code === 'UNK') return d;
        d.site = code;
        var site = code === 'LAB' ? null : IntuneImagingNaming.siteByCode(code);
        if (site && site.timeZone) d.timeZone = site.timeZone;
        return d;
    },
    build: function (job, base) {
        var U = IntuneImagingUtil;
        var version = new GlideRecord(U.TABLES.version);
        version.get(job.getValue('u_sequence_version'));
        var sequence = new GlideRecord(U.TABLES.sequence);
        sequence.get(job.getValue('u_sequence'));
        var lab = String(job.getValue('u_lab')) === '1' || String(job.getValue('u_lab')) === 'true';
        var snap = this.snapshotOf(job);
        var steps = U.isArray(snap.steps) ? snap.steps : [];
        var facts = U.parseJson(job.getValue('u_facts'), {});
        var w = null;
        if (job.getValue('u_windows_version')) {
            w = new GlideRecord(U.TABLES.windows);
            if (!w.get(job.getValue('u_windows_version'))) w = null;
        }
        if (!w) w = this.resolveWindows(version, lab, job);
        var windows = this.windowsJson(w, version);
        var engine = this.engineFor(version, job);
        var pack = IntuneImagingPlan.hasType(steps, 'drivers') ? this.driverPackFor(facts, windows.release) : null;
        // An engine gets a pack still being found, or a Surface msi, only when its release says it handles them
        // (engine.json features); otherwise it images without one, as before.
        var feats = this.engineFeatures(engine.version);
        if (pack && pack.pending && feats.indexOf('driverpack-pending') < 0) pack = null;
        if (pack && pack.format === 'msi' && feats.indexOf('driverpack-msi') < 0) pack = null;
        var variables = U.mergeVariables([U.globalVariables(), U.isObject(snap.variables) ? snap.variables : {}, U.parseJson(job.getValue('u_variables'), {})]);
        // Hybrid join: the domain and OU from Settings (Domain Join) unless the sequence or the job names its own.
        if (!variables.DomainName) variables.DomainName = U.get(this.settings, 'nimbus.domain.name');
        if (!variables.DomainOU) variables.DomainOU = U.get(this.settings, 'nimbus.domain.ou');
        IntuneImagingPlan.addOfficeVariable(variables, String(job.getValue('u_source_ip') || ''), facts, U.get(this.settings, 'nimbus.domain.name'));
        // Keep the user's files: a write link (capture) and a read link (restore) for this job's store only.
        var userState = (IntuneImagingPlan.hasType(steps, 'user-capture') || IntuneImagingPlan.hasType(steps, 'user-restore')) &&
            String(variables.KeepUserData) === 'true' ? this.userStateLinks(job) : null;
        // Test devices in Intune are limited on this instance: past the limit the joins are skipped (they stay workgroup).
        if (IntuneImagingPlan.joins(steps)) {
            var slot = this.intuneSlot(job);
            if (!slot.ok) steps = IntuneImagingPlan.withoutJoins(steps, slot.why);
        }
        var link = U.get(this.settings, 'nimbus.links.job_url').replace('{base}', base)
            .replace('{id}', job.getUniqueValue()).replace('{number}', String(job.getValue('u_number') || ''));
        var device = this.planDevice(job);
        // (79) The dashboards the sequence picks, from the job's plan copy (as they were at its start), for this device's site.
        var dashIds = IntuneImagingDashboards.idsOf(steps), dashboards = !dashIds.length ? null :
            IntuneImagingDashboards.forPlan(U.isArray(snap.dashboards) ? snap.dashboards : IntuneImagingDashboards.snapshotFor(steps), device.site);
        var plan = {
            jobId: job.getUniqueValue(),
            jobNumber: String(job.getValue('u_number') || ''),
            state: String(job.getDisplayValue('u_state') || ''),
            device: device,
            sequence: { id: sequence.getUniqueValue(), name: String(sequence.getValue('u_name') || ''), version: snap.version || parseInt(version.getValue('u_version'), 10) || 0 },
            finish: String(job.getValue('u_finish') || sequence.getValue('u_finish') || 'entra'),
            // (42) An Enrollment Repair from the boot menu: nothing is erased (docs/17). The engine also refuses a repair plan that erases.
            repair: snap.repair === true,
            windows: windows,
            driverPack: pack,
            variables: variables,
            userState: userState,
            links: { job: link },
            startedAt: U.iso(job.getValue('u_started')),
            serverTime: U.iso(new GlideDateTime()),
            engine: engine,
            // Library content becomes read links for this job; custom steps become run-script steps.
            steps: this.withPackageHash(new IntuneImagingContent().resolveSteps(steps, job), job),
            gate: this.gateFor(steps, windows, snap.gate)
        };
        if (dashboards) plan.dashboards = dashboards;
        return plan;
    },

    // (58c, 60g) plan.freeze = { reportMinutes, restart, restartMinutes, restartedSteps }: the freeze watch reports a step that has
    // not moved for reportMinutes; with restart on, a step stuck for restartMinutes (at least 15) restarts the device once. The
    // steps this job already restarted for come from its own restart events (facts.restartedSteps), never twice for one step.
    freezeFor: function (job) {
        var U = IntuneImagingUtil, facts = U.parseJson(job.getValue('u_facts'), {}) || {};
        return { reportMinutes: 10, restart: String(U.get(this.settings, 'nimbus.freeze.restart')).toLowerCase() === 'true',
            restartMinutes: U.getInt(this.settings, 'nimbus.freeze.restart_minutes', 15, 240),
            restartedSteps: U.isArray(facts.restartedSteps) ? facts.restartedSteps.slice(0, 20).map(function (x) { return String(x); }) : [] };
    },

    TIMING_JOBS: 20,
    TIMING_MIN: 3,
    // (58f, 60f) plan.timing = { stepSeconds: { "s3": 410 }, source, jobs } or null: the median seconds of each step (started to
    // succeeded, the last try) over the last 20 Ready jobs of this task sequence, of the same model at the same site
    // (source model-site), else of the same model anywhere (model), else of any model (sequence). A level needs 3 jobs, and a step
    // 3 runs; seconds 0 to 21600. Real jobs learn from real Ready jobs, lab jobs from closed lab jobs. Two queries, capped.
    timingFor: function (job) {
        var U = IntuneImagingUtil, seq = String(job.getValue('u_sequence') || '');
        if (!seq) return null;
        var lab = String(job.getValue('u_lab')) === '1' || String(job.getValue('u_lab')) === 'true';
        var maker = String(job.getValue('u_manufacturer') || '').toLowerCase(), model = String(job.getValue('u_model') || '').toLowerCase(), site = String(job.getValue('u_site_code') || '').toUpperCase();
        var j = new GlideRecord(U.TABLES.job);
        j.addQuery('u_sequence', seq);
        j.addQuery('u_state', lab ? 'closed' : 'ready');
        if (lab) j.addQuery('u_lab', true);
        else j.addQuery('u_lab', '!=', true);
        j.addNullQuery('u_job_kind');
        j.addQuery('sys_id', '!=', job.getUniqueValue());
        j.orderByDesc('u_finished');
        j.setLimit(200);
        j.query();
        var both = [], same = [], any = [], max = this.TIMING_JOBS;
        while (j.next()) {
            var id = j.getUniqueValue(), m = !!model && String(j.getValue('u_model') || '').toLowerCase() === model && String(j.getValue('u_manufacturer') || '').toLowerCase() === maker;
            if (any.length < max) any.push(id);
            if (m && same.length < max) same.push(id);
            if (m && site && String(j.getValue('u_site_code') || '').toUpperCase() === site && both.length < max) both.push(id);
        }
        var min = this.TIMING_MIN, pick = both.length >= min ? ['model-site', both] : same.length >= min ? ['model', same] : any.length >= min ? ['sequence', any] : null;
        if (!pick) return null;
        var e = new GlideRecord(U.TABLES.event);
        e.addQuery('u_job', 'IN', pick[1].join(','));
        e.addQuery('u_status', 'IN', 'started,succeeded');
        e.addNotNullQuery('u_step');
        e.orderBy('sys_created_on');
        e.setLimit(8000);
        e.query();
        var open = {}, done = {}, per = {};
        while (e.next()) {
            var st = String(e.getValue('u_step') || ''), k = String(e.getValue('u_job')) + ':' + st, at = U.msOf(e.getValue('sys_created_on'));
            if (!/^s[0-9a-z]+$/i.test(st)) continue;
            if (String(e.getValue('u_status')) === 'started') { open[k] = at; continue; }
            if (open[k] === undefined || done[k]) continue;
            done[k] = true;
            if (!per[st]) per[st] = [];
            per[st].push(Math.max(0, (at - open[k]) / 1000));
        }
        var out = {}, n = 0;
        for (var s in per) {
            if (!per.hasOwnProperty(s) || per[s].length < min) continue;
            var x = per[s].sort(function (p, q) { return p - q; }), h = Math.floor(x.length / 2), med = x.length % 2 ? x[h] : (x[h - 1] + x[h]) / 2;
            out[s] = Math.max(0, Math.min(21600, Math.round(med)));
            n++;
        }
        return n ? { stepSeconds: out, source: pick[0], jobs: pick[1].length } : null;
    },

    type: 'IntuneImagingPlan'
};

// The ready check rows, in ServiceNow's words. Keys are the engine's gate keys.
IntuneImagingPlan.GATE_ITEMS = {
    'windows-apply': { key: 'windows', text: 'Windows installed' },
    'drivers': { key: 'drivers', text: 'Drivers' },
    'bios-settings': { key: 'bios', text: 'BIOS settings' },
    'provisioning-package': { key: 'joined', text: 'Joined to Microsoft Entra' },
    'offline-domain-join': { key: 'domain', text: 'Joined to the domain' },
    'local-admin': { key: 'admin', text: 'Local administrator' },
    'branding': { key: 'branding', text: 'Lock screen and wallpaper' },
    'oem-updates': { key: 'oem', text: 'Drivers, BIOS and firmware up to date' },
    'windows-update': { key: 'updates', text: 'Windows up to date' },
    'office-install': { key: 'office', text: 'Microsoft 365 Apps' },
    'intune-app': { key: 'apps', text: 'Company apps installed' },
    'secure-client': { key: 'vpn', text: 'Company VPN ready for the first sign-in' }
};
// A wipe sequence: one that erases the drives for good (a secure-erase step that runs).
// NimbusOffice: "true" when ServiceNow's network check says the device started on an office network (a site's subnet, or
// the company domain and a domain controller), "false" otherwise or when it cannot tell. Like DomainName and the engine's
// built-ins, it is filled only when the sequence or job has not set a variable of the same name. Returns variables.
IntuneImagingPlan.addOfficeVariable = function (variables, publicIp, facts, domain) {
    var cur = variables.NimbusOffice;
    if (cur !== undefined && cur !== null && String(cur) !== '') return variables;
    var inOffice = false;
    try {
        var r = IntuneImagingNaming.networkCheck(String(publicIp || ''), IntuneImagingUtil.isObject(facts) ? facts : {}, { domain: domain || '' });
        inOffice = !!(r && r.office === true);
    } catch (e) { inOffice = false; }
    variables.NimbusOffice = inOffice ? 'true' : 'false';
    return variables;
};

// (42) An Enrollment Repair version (docs/17): its u_repair flag, which the Builder only saves with the four repair steps.
IntuneImagingPlan.isRepair = function (version) {
    return !!version && /^(1|true)$/.test(String(version.getValue('u_repair')));
};
IntuneImagingPlan.isWipe = function (steps) {
    for (var i = 0; i < (steps || []).length; i++) if (steps[i] && steps[i].type === 'secure-erase' && steps[i].disabled !== true) return true;
    return false;
};
// SHA-256 of the enrollment package uploaded in Device Secrets (credential value media:<id>), '' for a pasted link.
// pinned: a package row id that replaces the secret for one job (a renewal's lab test, IntuneImagingRenew.pinnedFor).
IntuneImagingPlan.packageHash = function (pinned) {
    var c = pinned ? null : IntuneImagingUtil.credentialRow('provisioning-package', {}), v = pinned ? 'media:' + pinned : '';
    if (!c && !pinned) return '';
    if (c) { try { v = String(c.u_value.getDecryptedValue() || ''); } catch (e) { v = ''; } }
    var m = /^media:([0-9a-f]{32})$/.exec(v), r = new GlideRecord(IntuneImagingUtil.TABLES.media);
    return m && r.get(m[1]) ? String(r.getValue('u_sha256') || '').toLowerCase() : '';
};
// The steps that put a device in Entra, Intune or the domain (a Hybrid join enrolls in Intune by policy).
IntuneImagingPlan.JOIN_TYPES = ['provisioning-package', 'offline-domain-join'];
IntuneImagingPlan.joins = function (steps) {
    for (var i = 0; i < (steps || []).length; i++) if (steps[i] && steps[i].disabled !== true && IntuneImagingPlan.JOIN_TYPES.indexOf(steps[i].type) >= 0) return true;
    return false;
};
IntuneImagingPlan.withoutJoins = function (steps, why) {
    return steps.map(function (s) {
        if (!s || IntuneImagingPlan.JOIN_TYPES.indexOf(s.type) < 0) return s;
        var c = {};
        for (var k in s) if (s.hasOwnProperty(k)) c[k] = s[k];
        c.disabled = true;
        c.skipReason = why;
        return c;
    });
};
IntuneImagingPlan.hasType = function (steps, type) {
    for (var i = 0; i < steps.length; i++) if (steps[i] && steps[i].type === type) return true;
    return false;
};
// HTTPS, or HTTP only on Microsoft's ESD hosts (CLAUDE.md, 2026-10-01).
IntuneImagingPlan.windowsUrlAllowed = function (url) {
    var m = /^(https?):\/\/([^\/:?#]+)/i.exec(String(url || ''));
    if (!m) return false;
    if (m[1].toLowerCase() === 'https') return true;
    return /(^|\.)dl\.delivery\.mp\.microsoft\.com$/i.test(m[2]);
};
IntuneImagingPlan.compareBuilds = function (a, b) {
    var x = String(a || '').split('.'), y = String(b || '').split('.');
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
        var d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0);
        if (d) return d;
    }
    return 0;
};
// Release order: 25H2 is 252, W10 22H2 is 222 (a family alias or an unknown name is 0).
IntuneImagingPlan.releaseRank = function (rel) {
    var m = /^(W10 )?(\d{2})H(\d)$/.exec(String(rel || '').toUpperCase());
    return m ? parseInt(m[2], 10) * 10 + parseInt(m[3], 10) : 0;
};
// Task sequence versions (not retired) pinned to an exact Windows build that is now retired: they cannot start until they are
// changed, and nothing changes them by itself. [{ id, sequenceId, sequence, version, state, build, release, windows }]
IntuneImagingPlan.pinnedToRetired = function () {
    var U = IntuneImagingUtil, out = [], w = new GlideRecord(U.TABLES.windows), gone = {};
    w.addQuery('u_status', 'retired');
    w.query();
    while (w.next()) gone[w.getUniqueValue()] = { build: String(w.getValue('u_build') || ''), release: String(w.getValue('u_release') || ''), name: String(w.getValue('u_name') || '') };
    var ids = [];
    for (var k in gone) if (gone.hasOwnProperty(k)) ids.push(k);
    if (!ids.length) return out;
    var v = new GlideRecord(U.TABLES.version);
    v.addQuery('u_state', '!=', 'retired');
    v.addQuery('u_windows_version', 'IN', ids.join(','));
    v.orderBy('u_sequence.u_name');
    v.orderBy('u_version');
    v.query();
    while (v.next()) {
        var g = gone[String(v.getValue('u_windows_version'))];
        out.push({ id: v.getUniqueValue(), sequenceId: String(v.getValue('u_sequence') || ''), sequence: String(v.u_sequence.getDisplayValue() || ''),
            version: String(v.getValue('u_version') || ''), state: String(v.getValue('u_state') || ''), build: g.build, release: g.release, windows: g.name });
    }
    return out;
};
// "1 task sequence version is pinned to a retired build: Name v2 (25H2 26200.6584)." or '' when none is.
IntuneImagingPlan.pinnedToRetiredText = function (list) {
    if (!list || !list.length) return '';
    var names = [];
    for (var i = 0; i < list.length && i < 8; i++) names.push(list[i].sequence + ' v' + list[i].version + ' (' + list[i].release + ' ' + list[i].build + ')');
    return list.length + (list.length === 1 ? ' task sequence version is' : ' task sequence versions are') + ' pinned to a retired build: ' + names.join(', ') +
        (list.length > 8 ? ' and ' + (list.length - 8) + ' more' : '') + '.';
};
// A driver pack row's release: exact (25H2, W10 22H2), a Windows family (W11, W10), or empty for any release.
IntuneImagingPlan.releaseFits = function (rel, release) {
    rel = String(rel || '').toUpperCase();
    release = String(release || '').toUpperCase();
    if (!rel || !release) return true;
    var w10 = /^W10( |$)/.test(release);
    if (rel === 'W11') return !w10;
    if (rel === 'W10') return w10;
    return rel === release;
};
// How a release reads to people: Windows 11 25H2, Windows 10 22H2, Newest Windows 11.
IntuneImagingPlan.releaseLabel = function (rel) {
    rel = String(rel || '').toUpperCase();
    if (!rel) return '';
    if (rel === 'W11' || rel === 'W10') return 'Newest Windows ' + rel.slice(1);
    return /^W10 /.test(rel) ? 'Windows 10 ' + rel.slice(4) : 'Windows 11 ' + rel;
};
// Makers Nimbus Server finds driver packs for (driver-pack, from the OSD catalog): Dell, HP and Microsoft (Surface).
// Lenovo is read from Lenovo's own catalog by ServiceNow.
IntuneImagingPlan.serverMaker = function (manufacturer) {
    var m = String(manufacturer || '').toLowerCase();
    if (m.indexOf('dell') === 0) return 'Dell';
    if (m.indexOf('hp') === 0 || m.indexOf('hewlett') === 0) return 'HP';
    if (m.indexOf('microsoft') === 0) return 'Microsoft';
    return null;
};
// lenovo, dell, hp or other, from the maker the device reported.
IntuneImagingPlan.vendorOf = function (manufacturer) {
    var m = String(manufacturer || '').toLowerCase();
    if (m.indexOf('lenovo') >= 0) return 'lenovo';
    if (m.indexOf('dell') >= 0) return 'dell';
    if (m.indexOf('hp') === 0 || m.indexOf('hewlett') >= 0) return 'hp';
    return 'other';
};
// A step condition, as the engine tests it (Test-NimbusCondition): one test, a list (all hold), { any } or { all }; a test names
// "var" and one of equals, notEquals, match, in or exists. Comparisons ignore case.
IntuneImagingPlan.conditionHolds = function (when, vars) {
    if (when === null || when === undefined) return true;
    if (Object.prototype.toString.call(when) === '[object Array]') {
        for (var i = 0; i < when.length; i++) if (!IntuneImagingPlan.conditionHolds(when[i], vars)) return false;
        return true;
    }
    if (typeof when !== 'object') return true;
    if (when.any !== undefined && when.any !== null) {
        var any = [].concat(when.any);
        for (var a = 0; a < any.length; a++) if (IntuneImagingPlan.conditionHolds(any[a], vars)) return true;
        return false;
    }
    if (when.all !== undefined && when.all !== null) return IntuneImagingPlan.conditionHolds([].concat(when.all), vars);
    var name = String(when['var'] || '');
    if (!name) return true;
    var raw = (vars || {})[name], has = raw !== undefined && raw !== null && String(raw) !== '', value = has ? String(raw).toLowerCase() : '';
    if (when.exists !== undefined && when.exists !== null) return has === (when.exists === true || String(when.exists).toLowerCase() === 'true');
    if (when.equals !== undefined && when.equals !== null) return value === String(when.equals).toLowerCase();
    if (when.notEquals !== undefined && when.notEquals !== null) return value !== String(when.notEquals).toLowerCase();
    if (when.match !== undefined && when.match !== null) { try { return new RegExp(String(when.match), 'i').test(has ? String(raw) : ''); } catch (e) { return true; } }
    if (when['in'] !== undefined && when['in'] !== null) return [].concat(when['in']).map(function (x) { return String(x).toLowerCase(); }).indexOf(value) >= 0;
    return true;
};
// Hybrid join: the first offline-domain-join step a job runs (turned on and, unless anyCondition, its condition holding), with
// its secret name and the domain and OU it joins ({{Variables}} filled in, DomainName and DomainOU when the step names none).
IntuneImagingPlan.domainJoinOf = function (steps, vars, anyCondition) {
    var v = vars || {};
    var fill = function (x) {
        return String(x === undefined || x === null ? '' : x).replace(/\{\{([A-Za-z0-9_]+)\}\}/g, function (m, k) { return v[k] === undefined || v[k] === null ? '' : String(v[k]); }).replace(/^\s+|\s+$/g, '');
    };
    for (var i = 0; i < (steps || []).length; i++) {
        var s = steps[i] || {};
        if (s.type !== 'offline-domain-join' || s.disabled === true) continue;
        if (!anyCondition && !IntuneImagingPlan.conditionHolds(s.when, v)) continue;
        var p = s.params || {};
        return { step: String(s.id || ''), secret: typeof p.secret === 'string' && p.secret ? p.secret : 'odj',
            domain: fill(p.domain) || fill('{{DomainName}}'), ou: fill(p.ou) || fill('{{DomainOU}}') };
    }
    return null;
};
// Secret names a job may fetch: every params key ending in "secret" (secret, passwordSecret,
// currentPasswordSecret) and a secret-check step's name. A bios-settings or oem-updates step names only
// the block of the device's own maker. Names are literal (a {{Variable}} is never resolved), so a
// name with other characters is never allowed. Check the result with hasOwnProperty.
IntuneImagingPlan.secretNames = function (steps, vendor) {
    var names = {};
    var add = function (v) { if (typeof v === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(v)) names[v] = true; };
    var scan = function (obj, depth) {
        if (!obj || typeof obj !== 'object' || depth > 6) return;
        for (var k in obj) {
            if (!obj.hasOwnProperty(k)) continue;
            var v = obj[k];
            if (typeof v === 'string' && /secret$/i.test(k)) add(v);
            else if (v && typeof v === 'object') scan(v, depth + 1);
        }
    };
    for (var i = 0; i < steps.length; i++) {
        var s = steps[i] || {};
        // BIOS settings and BIOS updates name one block per maker: only the device's own maker's password is released.
        if (s.type === 'bios-settings' || s.type === 'oem-updates') {
            if (s.params && s.params.hasOwnProperty(vendor)) scan(s.params[vendor], 0);
            continue;
        }
        scan(s.params, 0);
        if (s.type === 'secret-check' && s.params) add(s.params.name);
        // The user's files: the job's own store key, and the BitLocker recovery key to read the old drive.
        if (s.type === 'user-capture') { add('usmt-key'); add('bitlocker-recovery'); }
        if (s.type === 'user-restore') add('usmt-key');
        // Hybrid join: the join file Nimbus Server makes for this job (param secret, default odj), for a step turned on.
        if (s.type === 'offline-domain-join' && s.disabled !== true) add(s.params && typeof s.params.secret === 'string' && s.params.secret ? s.params.secret : 'odj');
    }
    return names;
};
