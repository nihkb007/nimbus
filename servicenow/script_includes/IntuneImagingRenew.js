/**
 * Nimbus: renewing the Entra enrollment package from ServiceNow (docs/16-package-renewal.md, HANDOFF (54) and (82)).
 * - The template: the Windows Configuration Designer project's customizations.xml, loaded once by a Nimbus Admin. The original
 *   is kept only in the Nimbus credential table (ppkg-template, an encrypted field like every other secret), never in a plain
 *   field or a log. The page sees a settings summary with every secret masked.
 * - Renew Package: a signed renew-package request to the Nimbus Server whose heartbeat says packageBuild.ready, carrying the
 *   template with its secrets taken out ({{nimbus-token}} for the bulk token, {{nimbus-secret:N}} for the rest, which travel
 *   RSA-OAEP encrypted to the server's pinned link key). The page reads results/<id>.json every 5 seconds; the sign-in hand-off
 *   (a device code, a Microsoft sign-in link, or "sign in on the server") is passed to the page as read and never stored.
 * - Taking in: the new .ppkg is downloaded from the media container, its size and SHA-256 checked, and kept on a package row
 *   marked Testing. Then a lab job on the lab serial gets that package (pinned to that one job), and when it reaches Ready
 *   with the package released and no skipped step, the provisioning-package secret points at the new row (the switch).
 * Everything the page shows lives in the package state row (with the History IntuneImagingAdmin keeps), never a token or code.
 * A dev-only test switch (nimbus.state.renew_test, never on a page, refused off dev) lets a stub server count as ready, and a
 * renewal through it never changes the package in use.
 * Source of truth: servicenow/script_includes/IntuneImagingRenew.js.
 */
var IntuneImagingRenew = Class.create();
IntuneImagingRenew.prototype = {
    TEMPLATE: 'ppkg-template',
    TEST: 'nimbus.state.renew_test',
    PKG_NAME: 'Entra Enrollment Package',
    TEST_NAME: 'Renewal Test Package',
    MAX_XML: 120000,
    TOKEN_MARK: '{{nimbus-token}}',
    SERVER_STAGES: ['requested', 'sign-in-waiting', 'signed-in', 'building', 'uploaded'],
    LAB_STAGES: ['checking', 'lab-test-waiting', 'lab-test-running', 'lab-test-passed'],

    initialize: function (ctx, settings, admin) {
        this.ctx = ctx || { params: {}, query: {}, body: '' };
        this.admin = admin || new IntuneImagingAdmin(this.ctx);
        if (settings) this.admin.settings = settings;
        this.settings = this.admin.settings;
    },

    // ---------- the template (customizations.xml) ----------
    // Names that hold a secret: the bulk token (BPRT), anything with a password, passphrase, secret, token, credential or
    // pre-shared key in its name, and names ending in Key (SecurityKey, ProductKey). Never Keyboard settings.
    secretName: function (name) {
        var n = String(name || '').replace(/^.*:/, '');
        if (/^bprt$/i.test(n)) return true;
        if (/password|passphrase|secret|token|credential|presharedkey|psk/i.test(n)) return true;
        return /key$/i.test(n) && !/^keyboard/i.test(n);
    },
    // A value that looks like a key: 32 or more characters of letters, digits and + / = . _ - with letters and digits both.
    keyLike: function (v) {
        var s = String(v || '');
        if (s.length < 32 || !/^[A-Za-z0-9+\/=._-]+$/.test(s)) return false;
        return /[0-9]/.test(s) && /[A-Za-z]/.test(s);
    },
    unescapeXml: function (s) {
        return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'')
            .replace(/&#(\d+);/g, function (m, d) { return String.fromCharCode(parseInt(d, 10)); }).replace(/&amp;/g, '&');
    },
    // Reads a customizations.xml without an XML library: every element's path and value, the copy with the secrets taken out,
    // and the secrets themselves (only used to send them encrypted; never returned to a page). out.problem says why a file
    // is refused.
    read: function (text) {
        var self = this, out = { problem: '', entries: [], secrets: [], tokens: 0, token: '', stripped: '', project: {} };
        var src = String(text || '').replace(/^﻿/, '');
        if (/<!DOCTYPE|<!ENTITY/i.test(src)) { out.problem = 'The file declares a DOCTYPE, which a Windows Configuration Designer project never has.'; return out; }
        var re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|[^<]+|</g;
        var stack = [], parts = [], m, root = '';
        var pathOf = function () { var p = []; for (var i = 1; i < stack.length; i++) p.push(stack[i].label); return p.join(' > '); };
        var leaf = function (raw, value, cdata) {
            var name = stack[stack.length - 1].name, local = name.replace(/^.*:/, ''), path = pathOf();
            var isToken = /^bprt$/i.test(local), secret = isToken || self.secretName(name) || self.keyLike(value), mark = '';
            if (isToken) { out.tokens++; out.token = value; mark = self.TOKEN_MARK; }
            else if (secret) { mark = '{{nimbus-secret:' + (out.secrets.length + 1) + '}}'; out.secrets.push({ marker: mark, path: path, value: value }); }
            out.entries.push({ path: path, value: secret ? '' : value.slice(0, 300), secret: isToken ? 'token' : secret ? 'secret' : '' });
            if (!mark) return raw;
            return cdata ? '<![CDATA[' + mark + ']]>' : raw.replace(/^(\s*)[\s\S]*?(\s*)$/, '$1' + mark + '$2');
        };
        while ((m = re.exec(src)) !== null) {
            var t = m[0];
            if (t === '<') { out.problem = 'The file is not well-formed XML.'; return out; }
            if (m[3]) {
                var name = m[3], attrs = m[4] || '', close = m[2] === '/', selfClose = m[5] === '/';
                if (close) {
                    var top = stack.pop();
                    if (!top || top.name !== name) { out.problem = 'The file is not well-formed XML (</' + name + '> closes ' + (top ? '<' + top.name + '>' : 'nothing') + ').'; return out; }
                    parts.push(t);
                    continue;
                }
                if (!stack.length && root) { out.problem = 'The file has more than one root element.'; return out; }
                if (!stack.length) root = name;
                var label = name.replace(/^.*:/, ''), ar = /([A-Za-z_][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g, a, newAttrs = attrs, first = '';
                stack.push({ name: name, label: label });
                while ((a = ar.exec(attrs)) !== null) {
                    var an = a[1], av = self.unescapeXml(a[3] !== undefined && a[3] !== '' ? a[3] : (a[4] || ''));
                    if (/^xmlns(:|$)/.test(an)) continue;
                    if (self.secretName(an) || self.keyLike(av)) {
                        var am = '{{nimbus-secret:' + (out.secrets.length + 1) + '}}', q = a[2].charAt(0);
                        out.secrets.push({ marker: am, path: pathOf() + ' @' + an, value: av });
                        out.entries.push({ path: pathOf() + ' @' + an, value: '', secret: 'secret' });
                        newAttrs = newAttrs.split(a[0]).join(an + '=' + q + am + q);
                    } else if (!first && av) {
                        first = av;
                    }
                }
                if (first) stack[stack.length - 1].label = label + ' (' + first.slice(0, 60) + ')';
                parts.push(newAttrs === attrs ? t : '<' + name + newAttrs + (selfClose ? '/>' : '>'));
                if (selfClose) stack.pop();
                continue;
            }
            if (m[1] !== undefined && /^<!\[CDATA\[/.test(t)) {
                if (!stack.length) { out.problem = 'The file is not well-formed XML.'; return out; }
                parts.push(m[1].replace(/^\s+|\s+$/g, '') ? leaf(t, m[1].replace(/^\s+|\s+$/g, ''), true) : t);
                continue;
            }
            if (t.charAt(0) === '<') { parts.push(t); continue; }
            var v = t.replace(/^\s+|\s+$/g, '');
            if (!v) { parts.push(t); continue; }
            if (!stack.length) { out.problem = 'The file has text outside its root element.'; return out; }
            parts.push(leaf(t, self.unescapeXml(v), false));
        }
        if (stack.length) { out.problem = 'The file ends before <' + stack[stack.length - 1].name + '> is closed.'; return out; }
        if (!/^WindowsCustomizat(i)?ons$/.test(root.replace(/^.*:/, ''))) { out.problem = 'This is not a Windows Configuration Designer project file. Pick customizations.xml from the project folder.'; return out; }
        if (!out.tokens) { out.problem = 'This project does not enroll devices in Entra (it has no bulk token). Pick the project that made the enrollment package.'; return out; }
        if (out.tokens > 1) { out.problem = 'This project has more than one bulk token. Pick the project that made the enrollment package.'; return out; }
        out.stripped = parts.join('');
        for (var e = 0; e < out.entries.length; e++) {
            var pm = /^PackageConfig > (\w+)$/.exec(out.entries[e].path);
            if (pm) out.project[pm[1]] = out.entries[e].value;
        }
        return out;
    },
    // The bulk token's own expiry, when the token is a JWT (its exp), as YYYY-MM-DD; '' otherwise. Nothing else is read from it.
    tokenExpiry: function (t) {
        var p = String(t || '').split('.');
        if (p.length !== 3 || p[1].length < 8) return '';
        var b = p[1].replace(/-/g, '+').replace(/_/g, '/'), j = null;
        while (b.length % 4) b += '=';
        try { j = JSON.parse(String(GlideStringUtil.base64Decode(b))); } catch (e) { j = null; }
        if (!j || typeof j.exp !== 'number' || j.exp < 1000000000) return '';
        var d = new GlideDateTime();
        d.setNumericValue(j.exp * 1000);
        return String(d.getDate().getValue());
    },
    // What the page shows of a read template: the project, every setting (secrets as empty values), counts.
    summaryOf: function (r, fileName, size) {
        var settings = [];
        for (var i = 0; i < r.entries.length && settings.length < 400; i++) {
            var e = r.entries[i];
            if (/^PackageConfig( |$)/.test(e.path)) continue;
            settings.push({ path: e.path.replace(/^Settings > Customizations > /, ''), value: e.value, secret: e.secret });
        }
        return { fileName: String(fileName || 'customizations.xml').replace(/[^A-Za-z0-9 ._()-]/g, '_').slice(0, 120), size: size, project: r.project,
            settings: settings, secretCount: r.secrets.length + r.tokens, keptSecrets: r.secrets.length, tokenExpires: this.tokenExpiry(r.token),
            strippedSha256: IntuneImagingUtil.sha256(r.stripped) };
    },
    // The settings that differ from the template loaded now (secret values are never compared: they are not kept on the page).
    changesFrom: function (old, now) {
        var out = [], a = {}, b = {}, k;
        var key = function (s) { return s.path + (s.secret ? ' (hidden)' : ''); };
        for (k = 0; old && old.settings && k < old.settings.length; k++) a[key(old.settings[k])] = old.settings[k];
        for (k = 0; k < now.settings.length; k++) b[key(now.settings[k])] = now.settings[k];
        for (k in b) if (b.hasOwnProperty(k) && (!a[k] || a[k].value !== b[k].value)) out.push({ path: b[k].path, old: a[k] ? (a[k].secret ? 'Hidden' : a[k].value) : null, now: b[k].secret ? 'Hidden' : b[k].value });
        for (k in a) if (a.hasOwnProperty(k) && !b[k]) out.push({ path: a[k].path, old: a[k].secret ? 'Hidden' : a[k].value, now: null });
        return out.slice(0, 200);
    },
    templateRow: function () {
        var gr = new GlideRecord(IntuneImagingUtil.TABLES.credential);
        gr.addQuery('u_name', this.TEMPLATE);
        gr.addQuery('u_test_value', '!=', true);
        gr.orderByDesc('sys_updated_on');
        gr.setLimit(1);
        gr.query();
        return gr.next() ? gr : null;
    },
    templateText: function () {
        var gr = this.templateRow(), v = '';
        if (!gr || !/^(1|true)$/.test(String(gr.getValue('u_active')))) return '';
        try { v = String(gr.u_value.getDecryptedValue() || ''); } catch (e) { v = ''; }
        return v;
    },
    // POST /v1/admin/package/template { fileName, xml, save }: without save, a preview (the settings and what changes); with
    // save, the original goes to the credential table and the summary to the page's state. The file is never logged.
    renewTemplate: function () {
        var U = IntuneImagingUtil;
        U.requireRole('admin');
        var b = this.admin.jsonBody(), xml = typeof b.xml === 'string' ? b.xml : '';
        if (!xml.replace(/\s/g, '')) U.fail(400, 'bad_request', 'Pick the customizations.xml file from the project folder');
        if (xml.length > this.MAX_XML) U.fail(400, 'bad_request', 'The file is larger than a Windows Configuration Designer enrollment project (' + this.MAX_XML + ' characters at most)');
        var r = this.read(xml);
        if (r.problem) U.fail(400, 'bad_request', r.problem);
        var st = this.admin.packageState(), sum = this.summaryOf(r, b.fileName, xml.length), changes = this.changesFrom(st.template, sum);
        if (b.save !== true) return { status: 200, body: { preview: sum, changes: changes, replacing: !!st.template } };
        var gr = this.templateRow(), isNew = !gr;
        if (isNew) {
            gr = new GlideRecord(U.TABLES.credential);
            gr.initialize();
            gr.setValue('u_name', this.TEMPLATE);
            gr.setValue('u_release_to_device', false);
            gr.setValue('u_test_value', false);
        }
        gr.setValue('u_description', 'The Windows Configuration Designer project (customizations.xml) every Nimbus package renewal is built from. It holds the bulk token: never shown, never sent to devices. Load it on the Enrollment Package page.');
        gr.setValue('u_active', true);
        gr.u_value.setDisplayValue(xml);
        if (isNew) gr.insert(); else gr.update();
        if (this.templateText() !== xml) U.fail(500, 'server_error', 'The secret store did not keep the template whole. Try again; if it fails again, tell the laptop team.');
        var at = U.iso(new GlideDateTime()), by = gs.getUserDisplayName();
        sum.loadedAt = at;
        sum.loadedBy = by;
        st.template = sum;
        st.changes.unshift({ kind: 'template', by: by, at: at, version: this.versionOf(this.admin.packageInUse()), file: sum.fileName });
        st.changes = st.changes.slice(0, 100);
        this.admin.setState(this.admin.PKG_STATE, st);
        gs.info('Nimbus: enrollment package template ' + (isNew ? 'loaded' : 'replaced') + ' by ' + gs.getUserName());
        return { status: 200, body: this.admin.packageView() };
    },

    // ---------- can a renewal start ----------
    testSwitch: function () {
        var s = IntuneImagingUtil.parseJson(IntuneImagingUtil.get(this.settings, this.TEST), null);
        if (!s || s.on !== true || !/^NIMTEST-[A-Z0-9-]{1,40}$/.test(String(s.server || ''))) return null;
        return new IntuneImagingServer(this.settings).environment() === 'dev' ? s : null;
    },
    // The Nimbus Server that can build packages now: its heartbeat's packageBuild.ready, seen within 15 minutes.
    buildServer: function () {
        var t = this.testSwitch();
        if (t) return { name: String(t.server), packageBuild: { ready: true, icd: 'stub', methods: ['device-code', 'redirect', 'on-server'] }, test: true };
        var list = new IntuneImagingServer(this.settings).servers(), now = IntuneImagingUtil.nowMs(), best = null, problem = '';
        for (var i = 0; i < list.length; i++) {
            var s = list[i], pb = s && s.packageBuild, seen = s && s.lastSeen ? this.ms(s.lastSeen) : 0;
            if (!pb) continue;
            if (pb.ready !== true) { problem = problem || String(s.name) + ': ' + String(pb.problem || 'cannot build packages yet'); continue; }
            if (!seen || now - seen > 900000) { problem = problem || String(s.name) + ' can build packages but has not checked in for over 15 minutes'; continue; }
            if (!best) best = s;
        }
        return best || (problem ? { problem: problem } : null);
    },
    get: function (name) { return String(IntuneImagingUtil.get(this.settings, name) || '').replace(/^\s+|\s+$/g, ''); },
    labSerial: function () { return this.get('nimbus.ppkg.lab_serial') || 'NIMTEST-PPKG'; },
    // Returns { ready, why, server, methods, icd, test }; why is the first thing missing, in plain words.
    readiness: function (st) {
        var out = { ready: false, why: '', server: '', methods: [], icd: '', test: false };
        var s = this.buildServer();
        if (!s) { out.why = 'Waiting for Nimbus Server to support renewals.'; return out; }
        if (s.problem) { out.why = 'Nimbus Server cannot build packages now: ' + s.problem + '.'; return out; }
        out.server = String(s.name);
        out.methods = IntuneImagingUtil.isArray(s.packageBuild.methods) ? s.packageBuild.methods.filter(function (x) { return ['device-code', 'redirect', 'on-server'].indexOf(String(x)) >= 0; }) : [];
        out.icd = String(s.packageBuild.icd || '');
        out.test = !!s.test;
        if (!out.methods.length) out.methods = ['on-server'];
        if (!st.template || !this.templateText()) { out.why = 'Load the template first, on the Template tab.'; return out; }
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(this.get('nimbus.ppkg.account'))) { out.why = 'Enter the package service account under Renewal Settings on the Template tab.'; return out; }
        if (!IntuneImagingUtil.isSysId(this.get('nimbus.ppkg.lab_sequence'))) { out.why = 'Pick the lab sequence for the test under Renewal Settings on the Template tab.'; return out; }
        if (!new IntuneImagingProcessor({ params: {}, query: {} }).isLab(this.labSerial())) { out.why = 'The lab serial ' + this.labSerial() + ' is not a lab device on this instance, so the new package cannot be tested.'; return out; }
        var ch = new IntuneImagingServer(this.settings).channelReady();
        if (ch) { out.why = ch; return out; }
        // The template's other secrets travel encrypted to the server's link key: without a usable key nothing could be sent.
        if (st.template.keptSecrets) {
            try { this.serverKey(out.server, 'the template\'s other secrets'); } catch (e) { if (!IntuneImagingUtil.isError(e)) throw e; out.why = e.message; return out; }
        }
        out.ready = true;
        return out;
    },
    versionOf: function (rowId) {
        var m = new GlideRecord(IntuneImagingUtil.TABLES.media);
        return rowId && m.get(rowId) ? parseInt(m.getValue('u_version'), 10) || 0 : 0;
    },
    rowState: function (id) {
        var m = new GlideRecord(IntuneImagingUtil.TABLES.media);
        return id && m.get(id) ? String(m.getValue('u_state')) : '';
    },
    ms: function (iso) {
        if (!iso) return 0;
        var t = Date.parse(String(iso));
        return isNaN(t) ? IntuneImagingUtil.msOf(String(iso).slice(0, 19).replace('T', ' ')) : t;
    },
    isOpen: function (r) { return !!(r && r.state === 'running'); },
    // The server's pinned link key, for the secrets and the sign-in code: { thumbprint, cert, padding }.
    serverKey: function (server, why) {
        var U = IntuneImagingUtil, S = new IntuneImagingServer(this.settings), t = this.testSwitch();
        // The dev stub has no key of its own: it borrows the first real server's public key, so the encryption is tested too
        // (that server never takes the stub's requests).
        if (t && server === String(t.server)) { var all = S.servers(); for (var i = 0; i < all.length; i++) if (all[i].linkKey) { server = String(all[i].name); break; } }
        var k = S.linkKey(server);
        if (!k.offered || !k.cert) U.fail(409, 'not_supported', server + ' has no link key yet, so ' + why + ' cannot be sent to it.');
        if (k.changed) U.fail(409, 'key_changed', server + '\'s link key changed since ServiceNow first saw it. Trust the new key on its card in Boot Media first.');
        var pk = IntuneImagingCrypto.publicKey(k.cert);
        if (pk.thumbprint !== k.offered) U.fail(409, 'key_mismatch', 'The link key ' + server + ' published does not match its thumbprint. Nothing was sent.');
        return { thumbprint: k.offered, cert: k.cert, padding: k.paddings.length && k.paddings.indexOf('oaep-sha256') < 0 ? 'oaep-sha1' : 'oaep-sha256' };
    },
    // Text in pieces, each RSA-OAEP encrypted to the key on its own, in order (a key block holds about 190 bytes).
    encryptPieces: function (key, text) {
        var C = IntuneImagingCrypto, s = String(text), out = [], size = 120;
        var rnd = function (n) { return C.secureRandom(n); };
        for (var i = 0; i < s.length; i += size) out.push(C.encrypt(key.cert, s.slice(i, i + size), key.padding, rnd).cipher);
        return out;
    },

    // ---------- start ----------
    // POST /v1/admin/package/renewal { method }: reserves the next package version (a row in Requested state, so an upload by
    // hand never takes the number) and writes the signed renew-package request for the server that can build.
    renewStart: function () {
        var U = IntuneImagingUtil;
        U.requireRole('admin');
        var b = this.admin.jsonBody(), st = this.admin.packageState();
        if (this.isOpen(st.renewal)) U.fail(409, 'conflict', 'A renewal is already running. Its progress is on this page.');
        var rd = this.readiness(st);
        if (!rd.ready) U.fail(409, 'not_ready', rd.why);
        var method = String(b.method || '');
        if (rd.methods.indexOf(method) < 0) method = rd.methods.indexOf('redirect') >= 0 && this.get('nimbus.ppkg.client_id') ? 'redirect' : rd.methods.indexOf('device-code') >= 0 ? 'device-code' : rd.methods[0];
        if (method === 'redirect' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(this.get('nimbus.ppkg.client_id'))) {
            U.fail(400, 'bad_request', 'Signing in with Microsoft here needs the app registration\'s client ID under Renewal Settings. Pick another way to sign in, or enter it.');
        }
        var r = this.read(this.templateText());
        if (r.problem) U.fail(409, 'conflict', 'The template cannot be used: ' + r.problem + ' Load it again on the Template tab.');
        var key = r.secrets.length || method === 'redirect' ? this.serverKey(rd.server, r.secrets.length ? 'the template\'s other secrets' : 'the sign-in') : null;
        var secrets = [];
        for (var i = 0; i < r.secrets.length; i++) secrets.push({ marker: r.secrets[i].marker, path: r.secrets[i].path, cipher: this.encryptPieces(key, r.secrets[i].value) });
        var C = new IntuneImagingContent(), name = rd.test ? this.TEST_NAME : this.PKG_NAME, version = C.nextVersion('ppkg', name);
        var fileName = 'NimbusEntraEnrollment-v' + version + '.ppkg';
        var row = new GlideRecord(U.TABLES.media);
        row.initialize();
        row.setValue('u_name', name);
        row.setValue('u_type', 'ppkg');
        row.setValue('u_version', String(version));
        row.setValue('u_state', 'requested');
        row.setValue('u_message', 'Renewal: waiting for Nimbus Server');
        row.setValue('u_requested_by', gs.getUserID());
        row.setValue('u_notes', rd.test ? 'A renewal test on dev through a stub server. Not a real package; never put in use.' : 'Made by Renew Package from the template.');
        row.setWorkflow(false);
        var rowId = row.insert();
        var path = C.blobPath(row, fileName), sum = this.summaryOf(r, '', 0);
        var signIn = { method: method, account: this.get('nimbus.ppkg.account'), minutes: 15 };
        if (method === 'redirect') {
            signIn.clientId = this.get('nimbus.ppkg.client_id');
            signIn.redirectUri = String(gs.getProperty('glide.servlet.uri') || '').replace(/\/*$/, '/') + 'intune_imaging_package.do';
        }
        var params = { version: version, packageName: 'NimbusEntraEnrollment-v' + version, signIn: signIn,
            template: String(GlideStringUtil.base64Encode(r.stripped)), templateSha256: sum.strippedSha256, markers: { token: this.TOKEN_MARK },
            secrets: secrets, days: 180, upload: { container: U.get(this.settings, 'nimbus.azure.media_container'), path: path },
            keyThumbprint: key ? key.thumbprint : '', padding: key ? key.padding : '' };
        var S = new IntuneImagingServer(this.settings), id;
        try {
            id = S.send('renew-package', 'Renew the enrollment package to version ' + version, 'Package ' + version, params, rd.server, { hours: 2 });
        } catch (e) {
            S.setRow(rowId, { u_state: 'failed', u_message: 'Renewal not sent: ' + (U.isError(e) ? e.message : 'the request could not be written') });
            throw e;
        }
        var now = U.iso(new GlideDateTime()), inUse = this.admin.packageInUse();
        // A package an earlier renewal left in Testing is not used now.
        if (st.renewal && st.renewal.row && this.rowState(st.renewal.row) === 'testing') S.setRow(st.renewal.row, { u_state: 'failed', u_message: 'Published ' + st.renewal.fileName });
        S.setRow(rowId, { u_server: rd.server, u_details: JSON.stringify({ renewal: id }) });
        st.renewal = { id: id, version: version, row: rowId, fileName: fileName, path: path, server: rd.server, method: method, account: signIn.account,
            test: rd.test, state: 'running', stage: 'requested', stages: { requested: now }, message: '', startedAt: now, startedBy: gs.getUserDisplayName(),
            startedByUser: gs.getUserName(), templateSha256: sum.strippedSha256, oldRow: inUse, oldVersion: this.versionOf(inUse), expiresAt: U.iso(U.later(7200)) };
        this.admin.setState(this.admin.PKG_STATE, st);
        gs.info('Nimbus: enrollment package renewal to version ' + version + ' started by ' + gs.getUserName() + ' (request ' + id + ', ' + method + (rd.test ? ', test' : '') + ')');
        return { status: 201, body: this.view() };
    },

    // ---------- progress ----------
    // GET /v1/admin/package/renewal: the renewal as it is now (read from Nimbus Server and the lab job on each call).
    renewGet: function () {
        IntuneImagingUtil.requireRole('admin');
        return { status: 200, body: this.view() };
    },
    view: function () {
        var st = this.admin.packageState(), signIn = null;
        if (this.isOpen(st.renewal)) signIn = this.advance(st);
        return { renewal: this.publicRenewal(st.renewal), signIn: signIn, readiness: this.readiness(st) };
    },
    // The 5-minute job (IntuneImagingServer.sync): moves an open renewal on without the page.
    tick: function () {
        var st = this.admin.packageState();
        if (this.isOpen(st.renewal)) this.advance(st);
    },
    publicRenewal: function (r) {
        if (!r) return null;
        var out = {}, keep = ['id', 'version', 'fileName', 'server', 'method', 'account', 'test', 'state', 'stage', 'stages', 'message', 'why', 'failedStage',
            'startedAt', 'startedBy', 'finishedAt', 'signedInAs', 'oldVersion', 'labJob', 'labSerial', 'percent', 'step', 'expiresAt', 'signInSent', 'cancelledBy'];
        for (var i = 0; i < keep.length; i++) if (r[keep[i]] !== undefined) out[keep[i]] = r[keep[i]];
        out.built = r.built || null;
        return out;
    },
    at: function (r, stage, when) {
        r.stages = r.stages || {};
        if (!r.stages[stage]) r.stages[stage] = when || IntuneImagingUtil.iso(new GlideDateTime());
        r.stage = stage;
    },
    // Moves the open renewal on and saves it. Returns the sign-in hand-off for the page (never stored), or null.
    advance: function (st) {
        var U = IntuneImagingUtil, r = st.renewal, before = JSON.stringify(r), signIn = null;
        try {
            if (this.SERVER_STAGES.indexOf(r.stage) >= 0) signIn = this.fromServer(st);
            if (r.state === 'running' && r.stage === 'checking') this.takeIn(st);
            if (r.state === 'running' && this.LAB_STAGES.indexOf(r.stage) >= 0 && r.stage !== 'checking') this.fromLab(st);
        } catch (e) {
            if (!U.isError(e)) throw e;
            // A package already kept for testing stays Testing, so Try Again can test it once more.
            this.stop(st, e.message, this.rowState(r.row) === 'testing');
        }
        if (JSON.stringify(r) !== before) this.admin.setState(this.admin.PKG_STATE, st);
        return signIn;
    },
    stop: function (st, why, keepRow) {
        var r = st.renewal, U = IntuneImagingUtil;
        r.failedStage = r.stage;
        r.state = 'failed';
        r.stage = 'failed';
        r.why = String(why || 'The renewal stopped.').replace(/([^.!?])$/, '$1.');
        r.finishedAt = U.iso(new GlideDateTime());
        if (!keepRow) new IntuneImagingServer(this.settings).setRow(r.row, { u_state: 'failed', u_message: ('Not used: ' + r.why).slice(0, 1000) });
        this.remember(st);
        gs.info('Nimbus: enrollment package renewal to version ' + r.version + ' stopped at ' + r.failedStage + ': ' + r.why);
    },
    remember: function (st) {
        var r = st.renewal;
        if (!IntuneImagingUtil.isArray(st.renewals)) st.renewals = [];
        st.renewals.unshift({ id: r.id, version: r.version, row: r.row, state: r.state, why: r.why || '', startedAt: r.startedAt, startedBy: r.startedBy,
            finishedAt: r.finishedAt, labJob: r.labJob || null, test: !!r.test, failedStage: r.failedStage || '' });
        st.renewals = st.renewals.slice(0, 50);
    },
    // From Nimbus Server's results/<id>.json: the stages it reports while running, failed, or done (then ServiceNow checks the file).
    fromServer: function (st) {
        var U = IntuneImagingUtil, r = st.renewal, S = new IntuneImagingServer(this.settings), res = S.getJson('results/' + r.id + '.json');
        if (!res || !res.state) {
            if (U.nowMs() > this.ms(r.expiresAt)) this.stop(st, 'Nimbus Server did not pick up the renewal within 2 hours. Nothing was built. The package in use has not changed');
            else if (U.nowMs() - this.ms(r.startedAt) > 300000) r.message = 'Nimbus Server ' + r.server + ' has not picked up the request yet.';
            return null;
        }
        var out = res.result && U.isObject(res.result) ? res.result : {};
        if (res.state === 'failed') {
            var fm = String(res.message || 'Nimbus Server stopped the renewal').slice(0, 600).replace(/[.\s]+$/, '');
            this.stop(st, fm + (/not changed/.test(fm) ? '' : '. The package in use has not changed'));
            return null;
        }
        if (res.state === 'running') {
            var stage = String(out.stage || ''), stages = U.isObject(out.stages) ? out.stages : {};
            if (this.SERVER_STAGES.indexOf(stage) < 1) return null;
            for (var i = 1; i <= this.SERVER_STAGES.indexOf(stage); i++) {
                var s = this.SERVER_STAGES[i];
                if (!r.stages[s] && (stages[s] || s === stage)) r.stages[s] = typeof stages[s] === 'string' ? stages[s].slice(0, 40) : U.iso(new GlideDateTime());
            }
            r.stage = stage;
            r.message = String(res.message || '').slice(0, 400);
            if (out.signedInAs) r.signedInAs = String(out.signedInAs).slice(0, 200);
            if (stage === 'sign-in-waiting' && U.isObject(out.signIn)) return this.cleanSignIn(out.signIn);
            return null;
        }
        if (res.state !== 'done') return null;
        var p = U.isObject(out['package']) ? out['package'] : null;
        if (!p) { this.stop(st, 'Nimbus Server answered done without the package. Nothing was put in use'); return null; }
        r.built = { version: parseInt(p.version, 10) || 0, blob: String(p.blob || ''), sha256: String(p.sha256 || '').toLowerCase(), size: parseInt(p.size, 10) || 0,
            expires: /^\d{4}-\d{2}-\d{2}/.test(String(p.expires || '')) ? String(p.expires).slice(0, 10) : '', account: String(p.account || '').slice(0, 200),
            signedInAs: String(p.signedInAs || r.signedInAs || '').slice(0, 200), at: String(p.built || '').slice(0, 40), icd: String(p.icd || '').slice(0, 60),
            sameSettings: String(p.templateSha256 || '') === r.templateSha256 };
        if (r.built.signedInAs) r.signedInAs = r.built.signedInAs;
        for (var j = 1; j < this.SERVER_STAGES.length; j++) if (!r.stages[this.SERVER_STAGES[j]]) r.stages[this.SERVER_STAGES[j]] = U.iso(new GlideDateTime());
        this.at(r, 'checking');
        r.message = 'Built and uploaded. Checking the file.';
        return null;
    },
    // Only what the page needs, and only addresses at Microsoft: the device code page, or the sign-in link.
    cleanSignIn: function (s) {
        var U = IntuneImagingUtil, m = String(s.method || ''), out = { method: m, expiresAt: /^\d{4}-/.test(String(s.expiresAt || '')) ? String(s.expiresAt).slice(0, 40) : '' };
        var ms = function (u) { return /^https:\/\/([a-z0-9-]+\.)*(microsoft\.com|microsoftonline\.com)(\/|$)/i.test(String(u || '')) ? String(u).slice(0, 4000) : ''; };
        if (m === 'device-code') { out.url = ms(s.url) || 'https://microsoft.com/devicelogin'; out.code = /^[A-Za-z0-9-]{4,20}$/.test(String(s.code || '')) ? String(s.code) : ''; }
        else if (m === 'redirect') out.authorizeUrl = ms(s.authorizeUrl);
        else if (m === 'on-server') out.server = String(s.server || '').slice(0, 63);
        else return null;
        return out;
    },
    // The new .ppkg: downloaded from the media container onto its package row, its size and SHA-256 checked against the result.
    takeIn: function (st) {
        var U = IntuneImagingUtil, r = st.renewal, p = r.built || {}, S = new IntuneImagingServer(this.settings);
        if (p.version !== r.version || p.blob !== r.path) { this.stop(st, 'Nimbus Server put the package somewhere else than asked (' + (p.blob || 'no path') + '). Nothing was put in use'); return; }
        if (!/^[0-9a-f]{64}$/.test(p.sha256) || !(p.size > 0 && p.size <= 209715200)) { this.stop(st, 'Nimbus Server reported no valid size or SHA-256 for the package. Nothing was put in use'); return; }
        var az = U.azure(this.settings);
        if (!az) { this.stop(st, 'Azure is not set up, so the new package cannot be fetched'); return; }
        var container = U.get(this.settings, 'nimbus.azure.media_container');
        var sas = U.blobSas({ account: az.account, key: az.key, container: container, permissions: 'r', resource: 'b', path: r.path, minutes: 15 });
        var rm = new sn_ws.RESTMessageV2(), code = 0;
        rm.setEndpoint(az.endpoint + '/' + container + '/' + U.encodePath(r.path) + '?' + sas.query);
        rm.setHttpMethod('get');
        rm.setHttpTimeout(Math.min(600000, Math.max(60000, Math.ceil(p.size / 1048576) * 2000)));
        rm.setRequestHeader('x-ms-version', U.SAS_VERSION);
        rm.saveResponseBodyAsAttachment(U.TABLES.media, r.row, r.fileName);
        try { code = rm.execute().getStatusCode(); } catch (e) { code = 0; }
        if (code !== 200) { this.stop(st, 'The new package could not be fetched from Azure (' + (code ? 'HTTP ' + code : 'no answer') + '). Nothing was put in use'); return; }
        var att = new GlideRecord('sys_attachment');
        att.addQuery('table_name', U.TABLES.media);
        att.addQuery('table_sys_id', r.row);
        att.addQuery('file_name', r.fileName);
        att.orderByDesc('sys_created_on');
        att.setLimit(1);
        att.query();
        if (!att.next()) { this.stop(st, 'The new package was fetched but not kept. Nothing was put in use'); return; }
        var size = parseInt(att.getValue('size_bytes'), 10) || 0, sha = '';
        try { sha = String(new GlideDigest().getSHA256HexFromInputStream(new GlideSysAttachment().getContentStream(att.getUniqueValue()))).toLowerCase(); } catch (e2) { sha = ''; }
        if (size !== p.size || sha !== p.sha256) { this.stop(st, 'The uploaded file does not match what Nimbus Server built. Nothing was put in use'); return; }
        S.setRow(r.row, { u_state: 'testing', u_path: r.path, u_sha256: sha, u_size: String(size), u_message: 'Published ' + r.fileName,
            u_details: JSON.stringify({ renewal: r.id, account: p.account, signedInAs: p.signedInAs, built: p.at, icd: p.icd, expires: p.expires, sameSettings: p.sameSettings }) });
        st.packages[r.row] = st.packages[r.row] || {};
        if (p.expires) st.packages[r.row].expires = p.expires;
        st.packages[r.row].renewal = { id: r.id, by: r.startedBy, account: p.account };
        this.startLab(st);
    },
    // The lab test: one serial assignment of the lab serial with the lab sequence (NimbusJoinTest on); the new package is pinned
    // to that job only (IntuneImagingRenew.pinnedFor).
    startLab: function (st) {
        var r = st.renewal, serial = this.labSerial(), p = new IntuneImagingProcessor({ params: {}, query: {}, body: '' });
        if (!p.isLab(serial)) { this.stop(st, 'The lab serial ' + serial + ' is not a lab device on this instance. The package in use has not changed', true); return; }
        var prep = p.prepareAssign({ serial: serial, sequence: this.get('nimbus.ppkg.lab_sequence'), site: 'LAB', variables: { NimbusJoinTest: 'true' },
            ticket: 'Package ' + r.version + ' test' });
        var a = p.commitAssign(prep, null);
        r.labJob = { id: a.jobId, number: a.jobNumber, serial: serial };
        r.labSerial = serial;
        p.serverEvent(this.job(a.jobId), 'Lab test of enrollment package ' + r.version + ': this job gets the new package (pinned to this job only)');
        this.at(r, 'lab-test-waiting');
        r.message = 'Waiting for a lab device with serial ' + serial + ' to start.';
        r.percent = 0;
        r.step = '';
    },
    job: function (id) {
        var j = new GlideRecord(IntuneImagingUtil.TABLES.job);
        return id && j.get(id) ? j : null;
    },
    fromLab: function (st) {
        var U = IntuneImagingUtil, r = st.renewal, job = this.job(r.labJob && r.labJob.id);
        if (!job) { this.stop(st, 'The lab job is missing. The package in use has not changed', true); return; }
        var state = String(job.getValue('u_state'));
        if (state === 'scheduled') { r.message = 'Waiting for a lab device with serial ' + r.labJob.serial + ' to start.'; return; }
        if (state === 'ready') {
            var released = String(job.getValue('u_released_secrets') || ''), skipped = new GlideAggregate(U.TABLES.event);
            skipped.addQuery('u_job', job.getUniqueValue());
            skipped.addQuery('u_status', 'skipped');
            skipped.addAggregate('COUNT');
            skipped.query();
            var nSkip = skipped.next() ? parseInt(skipped.getAggregate('COUNT'), 10) || 0 : 0;
            if (!/(^|,)provisioning-package/.test(released)) { this.stop(st, 'The lab job reached Ready without fetching the new package, so the package was not proven. The package in use has not changed', true); return; }
            if (nSkip) { this.stop(st, 'The lab job reached Ready, but a step was skipped, so the join was not proven. The package in use has not changed', true); return; }
            this.at(r, 'lab-test-passed');
            r.message = 'The lab device joined Entra ID and enrolled in Intune.';
            r.percent = 100;
            this.switchTo(st);
            return;
        }
        if (U.DONE_STATES.indexOf(state) >= 0 || state === 'failed') {
            this.stop(st, 'The lab device did not enroll with the new package: the lab job ended as ' + state.replace(/_/g, ' ') + (job.getValue('u_last_message') ? ' (' + String(job.getValue('u_last_message')).slice(0, 200) + ')' : '') + '. The package in use has not changed', true);
            return;
        }
        this.at(r, 'lab-test-running');
        r.percent = parseInt(job.getValue('u_percent'), 10) || 0;
        r.step = String(job.getValue('u_last_message') || '').slice(0, 200);
        r.message = state === 'needs_attention' ? 'The lab job needs attention: ' + (r.step || 'see its job page') + '.' : 'A lab device is enrolling with the new package.';
    },
    // The switch: the provisioning-package secret points at the new row, the expiry is the package's own, the SCCM reminder
    // comes back (a new package has no SCCM mark), the old package is retired (kept 30 days). A test renewal changes nothing.
    switchTo: function (st) {
        var U = IntuneImagingUtil, r = st.renewal, S = new IntuneImagingServer(this.settings), now = U.iso(new GlideDateTime()), today = now.slice(0, 10);
        var exp = r.built && r.built.expires ? r.built.expires : '';
        if (!r.test) {
            var gr = new GlideRecord(U.TABLES.credential);
            gr.addQuery('u_name', 'provisioning-package');
            gr.addQuery('u_test_value', '!=', true);
            gr.orderByDesc('u_active');
            gr.orderByDesc('u_release_to_device');
            gr.orderByDesc('sys_updated_on');
            gr.setLimit(1);
            gr.query();
            if (!gr.next()) { this.stop(st, 'There is no enrollment package secret to point at the new package. Upload one by hand first', true); return; }
            gr.u_value.setDisplayValue('media:' + r.row);
            gr.setValue('u_active', true);
            gr.update();
            if (exp) {
                var s = new GlideRecord(U.TABLES.setting);
                if (s.get('u_name', 'nimbus.ppkg.expires')) { s.setValue('u_value', exp); s.update(); this.settings['nimbus.ppkg.expires'] = exp; }
            }
            st.packages[r.row] = st.packages[r.row] || {};
            st.packages[r.row].wasInUse = true;
            if (exp) st.packages[r.row].expires = exp;
            if (r.oldRow && st.packages[r.oldRow]) st.packages[r.oldRow].retired = st.packages[r.oldRow].retired || today;
            S.setRow(r.row, { u_state: 'available' });
            gs.info('Nimbus: enrollment package version ' + r.version + ' put in use by the renewal started by ' + r.startedByUser);
        } else {
            S.setRow(r.row, { u_state: 'retired' });
        }
        st.changes.unshift({ kind: 'renewed', id: r.row, version: r.version, old: r.oldVersion, by: r.startedBy, at: now, job: r.labJob ? r.labJob.number : '', test: !!r.test });
        st.changes = st.changes.slice(0, 100);
        this.at(r, 'switched');
        r.state = 'done';
        r.finishedAt = now;
        r.message = r.test ? 'Everything up to the switch worked. The package in use was not changed (a test run).' : 'Version ' + r.version + ' is now the package in use. Version ' + r.oldVersion + ' is kept for 30 days.';
        this.remember(st);
    },

    // ---------- the sign-in reply, cancel and try again ----------
    // POST /v1/admin/package/renewal/sign-in { state, code }: Microsoft sent the admin back here (the redirect method). The state
    // must be the one in the server's sign-in link; the code goes to the server encrypted to its link key and is never kept.
    renewSignIn: function () {
        var U = IntuneImagingUtil;
        U.requireRole('admin');
        var b = this.admin.jsonBody(), st = this.admin.packageState(), r = st.renewal;
        if (!this.isOpen(r) || r.method !== 'redirect') U.fail(409, 'conflict', 'No renewal is waiting for a Microsoft sign-in. Open the Enrollment Package page to see where it is.');
        var code = String(b.code || ''), state = String(b.state || '');
        if (!/^[A-Za-z0-9._~\/+=-]{10,4000}$/.test(code) || !/^[A-Za-z0-9._~-]{8,200}$/.test(state)) U.fail(400, 'bad_request', 'Microsoft did not send a sign-in back. Start the sign-in again.');
        var S = new IntuneImagingServer(this.settings), res = S.getJson('results/' + r.id + '.json'), si = res && res.result && res.result.signIn ? res.result.signIn : null;
        var m = si && /[?&]state=([^&#]+)/.exec(String(si.authorizeUrl || ''));
        if (!m || decodeURIComponent(m[1]) !== state) U.fail(409, 'conflict', 'This sign-in does not belong to the renewal that is running, or it ran out of time. Nothing was sent.');
        var key = this.serverKey(r.server, 'the sign-in');
        S.send('renew-package-reply', 'Sign-in for the package renewal to version ' + r.version, 'Package ' + r.version,
            { renewal: r.id, state: state, code: this.encryptPieces(key, code), padding: key.padding, keyThumbprint: key.thumbprint }, r.server, { hours: 1 });
        r.signInSent = U.iso(new GlideDateTime());
        r.message = 'Signed in. Nimbus Server is taking it from here.';
        this.admin.setState(this.admin.PKG_STATE, st);
        gs.info('Nimbus: sign-in for enrollment package renewal ' + r.id + ' passed to ' + r.server + ' by ' + gs.getUserName());
        return { status: 200, body: this.view() };
    },
    // POST /v1/admin/package/renewal/cancel: tells the server (while it works on it), cancels a lab job that has not started, and
    // keeps the package in use. A package_ account already made stays in Entra until its token expires (Nimbus deletes nothing).
    renewCancel: function () {
        var U = IntuneImagingUtil;
        U.requireRole('admin');
        var st = this.admin.packageState(), r = st.renewal, by = gs.getUserDisplayName(), note = '';
        if (!this.isOpen(r)) U.fail(409, 'conflict', 'No renewal is running.');
        if (this.SERVER_STAGES.indexOf(r.stage) >= 0) {
            try { new IntuneImagingServer(this.settings).send('renew-package-reply', 'Cancel the package renewal to version ' + r.version, 'Package ' + r.version, { renewal: r.id, cancel: true }, r.server, { hours: 1 }); }
            catch (e) { note = ' Nimbus Server could not be told (' + (U.isError(e) ? e.message : 'the request could not be written') + '); it stops when the request runs out.'; }
        }
        var job = this.job(r.labJob && r.labJob.id);
        if (job && String(job.getValue('u_state')) === 'scheduled') new IntuneImagingProcessor({ params: {}, query: {} }).cancelAssignments(String(job.getValue('u_serial')), 'The package renewal was cancelled by ' + by);
        else if (job && U.DONE_STATES.indexOf(String(job.getValue('u_state'))) < 0) note += ' Lab job ' + job.getValue('u_number') + ' is still running; it now gets the lab package like any lab job.';
        r.cancelledBy = by;
        this.stop(st, 'Cancelled by ' + by + '. ' + (r.built ? 'Version ' + r.version + ' was built but is not used' : 'Nothing was put in use') + '. The package in use has not changed.' + note);
        this.admin.setState(this.admin.PKG_STATE, st);
        return { status: 200, body: this.view() };
    },
    // POST /v1/admin/package/renewal/retest: Try Again after the lab test failed, with the same new package (still Testing).
    renewRetest: function () {
        var U = IntuneImagingUtil;
        U.requireRole('admin');
        var st = this.admin.packageState(), r = st.renewal, m = new GlideRecord(U.TABLES.media);
        if (!r || r.state !== 'failed' || !/^lab-|^checking$/.test(String(r.failedStage || '')) || !r.built || r.cancelledBy) U.fail(409, 'conflict', 'Only a renewal whose lab test failed can be tested again. Start a new renewal instead.');
        if (!m.get(r.row) || String(m.getValue('u_state')) !== 'testing' || !m.getValue('u_path')) U.fail(409, 'conflict', 'The new package is no longer kept for testing. Start a new renewal instead.');
        if (this.isOpen(r)) U.fail(409, 'conflict', 'The renewal is already running.');
        r.state = 'running';
        r.why = '';
        r.failedStage = '';
        r.finishedAt = '';
        r.stages['lab-test-waiting'] = '';
        r.stages['lab-test-running'] = '';
        r.retries = (r.retries || 0) + 1;
        this.startLab(st);
        this.admin.setState(this.admin.PKG_STATE, st);
        gs.info('Nimbus: lab test of enrollment package ' + r.version + ' started again by ' + gs.getUserName());
        return { status: 200, body: this.view() };
    },

    // ---------- what GET admin/package adds ----------
    summary: function (st) {
        var seqs = [], q = new GlideRecord(IntuneImagingUtil.TABLES.sequence);
        q.addQuery('u_active', true);
        q.addQuery('u_lab', true);
        q.orderBy('u_name');
        q.setLimit(100);
        q.query();
        while (q.next()) seqs.push({ id: q.getUniqueValue(), name: String(q.getValue('u_name')), finish: String(q.getValue('u_finish') || '') });
        return { template: st.template || null, renewal: this.publicRenewal(st.renewal), renewals: st.renewals || [], readiness: this.readiness(st),
            settings: { account: this.get('nimbus.ppkg.account'), clientId: this.get('nimbus.ppkg.client_id'), labSerial: this.labSerial(), labSequence: this.get('nimbus.ppkg.lab_sequence') },
            labSequences: seqs };
    },

    type: 'IntuneImagingRenew'
};
// The package pinned to one job: the lab test job of the renewal that is running gets the new package (its media row id).
// '' for every other job. Read straight from the state row, so every secret request stays one query.
IntuneImagingRenew.pinnedFor = function (jobId) {
    var s = new GlideRecord(IntuneImagingUtil.TABLES.setting);
    if (!jobId || !s.get('u_name', 'nimbus.state.package')) return '';
    var st = IntuneImagingUtil.parseJson(s.getValue('u_value'), null), r = st && st.renewal;
    if (!r || r.state !== 'running' || !r.labJob || r.labJob.id !== String(jobId) || !/^[0-9a-f]{32}$/.test(String(r.row || ''))) return '';
    return String(r.row);
};
