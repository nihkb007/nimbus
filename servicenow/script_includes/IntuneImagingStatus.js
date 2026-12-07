/**
 * Nimbus Imaging Status: everything imaging depends on, in one answer. Services (Nimbus Server, its links,
 * Azure, device calls, signing, server updates, the Windows catalog, the test machine, the request queue),
 * what is up to date, what waits for an admin, the server's check-ins over 24 hours and recent alerts.
 * GET /v1/status for the Status page (Nimbus Admin). check() runs every 5 minutes as a scheduled job: it
 * reads Nimbus Server's results and status, records a check-in sample and logs every change of state, so a
 * server that goes quiet shows on the page even when nobody had it open. It also records uptime (whether a device can image
 * right now) for Insights, Uptime and the Status page.
 * Source of truth: servicenow/script_includes/IntuneImagingStatus.js.
 */
var IntuneImagingStatus = Class.create();
IntuneImagingStatus.prototype = {
    STATE: 'nimbus.state.status',
    CHECKINS: 'nimbus.state.checkins',
    ALERTS: 'nimbus.state.alerts',
    SYNC_FAILS: 'nimbus.state.sync_fails',
    // (75b) Failing Step alerts waiting for proof: { key: { step, sequence, ids, jobs, numbers, last } } until 2 real jobs pass the step.
    STEP_OPEN: 'nimbus.state.stepfail_open',
    WINDOWS: 'nimbus.state.windows_sync',
    SLOT_MS: 900000,
    SLOTS: 96,
    // Uptime (the availability section): the head row, and its outage and day rows (.o0, .o1, .d0, ...).
    UPTIME: 'nimbus.state.uptime',
    UP_KEYS: ['sn', 'srv', 'az', 'eng'],
    UP_NAMES: { all: 'Imaging', sn: 'ServiceNow', srv: 'Nimbus Server', az: 'Azure Storage', eng: 'Imaging Engine' },
    UP_GAP_MS: 900000,
    UP_MAX_OUT: 500,
    UP_MAX_DAYS: 400,
    UP_CHUNK: 3800,
    DAY_MS: 86400000,

    initialize: function (ctx) {
        this.ctx = ctx || { params: {}, query: {} };
        this.settings = IntuneImagingUtil.loadSettings();
    },

    // GET /v1/status
    statusGet: function () {
        IntuneImagingUtil.requireRole('admin');
        return { status: 200, body: this.run(false) };
    },

    // The scheduled job (every 5 minutes, as the system).
    check: function () {
        var b = this.run(true);
        gs.info('Nimbus status: ' + b.verdict.problems + ' problem(s), ' + b.verdict.warnings + ' warning(s)');
        return b;
    },

    run: function (scheduled) {
        var srv = new IntuneImagingServer(this.settings);
        var sync = srv.sync(scheduled);
        this.settings = srv.settings;
        this.countSyncFails(sync);
        if (scheduled) { this.closeStale(); this.heal(); }
        // (70) Office addresses learned from imaging. It never breaks the check.
        if (scheduled) { try { this.learnSources(); } catch (le) { gs.warn('Nimbus learned office addresses not updated: ' + (le && le.message ? le.message : le)); } }
        // Jobs Ready in the last 24 hours: has IntuneSync got the device yet (and has Intune listed it). It never breaks the check.
        // Errors proven fixed by later real jobs resolve themselves (Insights, Errors). It never breaks the check.
        if (scheduled) { try { new IntuneImagingInsights().autoResolve(false); } catch (ar) { gs.warn('Nimbus automatic resolve failed: ' + (ar && ar.message ? ar.message : ar)); } }
        if (scheduled) { try { new IntuneImagingProcessor({ params: {}, query: {} }).handoffSweep(); } catch (he) { gs.warn('Nimbus handoff checks failed: ' + (he && he.message ? he.message : he)); } }
        var b = this.build(srv, sync);
        this.record(b, scheduled);
        // Uptime is recorded by the 5-minute check only, so a gap between records means ServiceNow itself was down. It never breaks the check.
        if (scheduled) { try { this.recordUptime(b, sync, srv); } catch (ue) { gs.warn('Nimbus uptime not recorded: ' + (ue && ue.message ? ue.message : ue)); } }
        b.uptime = this.uptime();
        try { b.availability = this.uptimeReport(30, true); } catch (ae) { b.availability = { tracking: false, error: String(ae && ae.message ? ae.message : ae) }; }
        b.alerts = (this.getState(this.ALERTS) || []).slice(0, 15);
        return b;
    },

    // ================= the answer =================
    build: function (srv, sync) {
        var U = IntuneImagingUtil, T = U.TABLES, now = U.nowMs(), self = this;
        var services = [], versions = [], waiting = [];
        var servers = srv.servers(), media = this.mediaRows();
        var building = function (name) {
            for (var i = 0; i < media.length; i++) if (media[i].state === 'building' && (!name || media[i].server.toUpperCase() === String(name).toUpperCase())) return media[i];
            return null;
        };

        // Nimbus Server(s)
        if (!servers.length) services.push({ key: 'server', name: 'Nimbus Server', state: 'bad', label: 'Not Installed', value: 'None', detail: 'No Nimbus Server has checked in. Boot media and engines cannot be built.' });
        for (var i = 0; i < servers.length; i++) {
            var s = servers[i], age = s.lastSeen ? Math.round((now - this.isoMs(s.lastSeen)) / 60000) : null, busy = building(s.name);
            // A build keeps the server from checking in: up to 2 hours for boot media and engines, 4 for an updated Windows image.
            var st = age === null ? 'bad' : age <= 10 ? 'ok' : busy && age <= (busy.type === 'windows_image' ? 240 : 120) ? 'ok' : age <= 30 ? 'warn' : 'bad';
            var seen = age === null ? 'Never checked in' : 'Checked in ' + this.ago(age);
            services.push({ key: 'server:' + s.name, name: 'Nimbus Server', state: st, label: st === 'ok' ? (busy && age > 10 ? 'Building' : 'Online') : st === 'warn' ? 'Late' : 'Offline',
                value: s.name, detail: seen + (busy && age > 10 ? '. It is busy building ' + this.mediaTitle(busy) + (busy.message ? ' (' + busy.message.slice(0, 120) + ')' : '') + ' and checks in again when that finishes.' : '.') +
                    (st === 'bad' && age !== null ? ' Check that the Nimbus Server service is running on ' + s.name + '.' : '') +
                    (s.canSign ? ' Makes the ' + s.canSign.join(' and ') + ' USB stick' + (s.canSign.length > 1 ? 's.' : '.') : '') });

            // Its links: expiry, and whether boot media lands in the requests container.
            var days = s.sasExpires ? Math.floor((this.isoMs(s.sasExpires) - now) / 86400000) : null;
            var wrong = s.links ? !!s.links.problem : this.mediaLandsInRequests(srv);
            var lst = wrong ? 'bad' : days === null ? 'ok' : days < 0 ? 'bad' : days <= 14 ? 'warn' : 'ok';
            services.push({ key: 'links:' + s.name, name: 'Server Links', state: lst, label: wrong ? 'Wrong Container' : days !== null && days < 0 ? 'Expired' : days !== null && days <= 14 ? 'Expiring' : 'Valid',
                value: wrong ? 'Boot media link' : days === null ? 'Signed in with Azure' : 'Until ' + this.day(s.sasExpires),
                detail: wrong ? (s.links && s.links.problem ? s.links.problem + ' ' : 'The boot media link points at the requests container, so boot images and engines land in the wrong place. ') + 'Press Send New Links on the Nimbus Server card in USB and Boot Media.'
                    : days !== null && days <= 14 ? 'Make new server links in Settings before ' + this.day(s.sasExpires) + ' and paste them into Setup on ' + s.name + '.'
                    : 'Boot media and requests links work.', action: wrong ? 'links' : '' });

            // Its updates.
            var u = s.update || null;
            if (u) {
                var last = u.last || null, ust = 'ok', ulabel = 'Up to Date', uval = s.version, udet = '';
                var mode = { automatic: 'Installs updates at night.', notify: 'Waits for Update Now.', off: 'Updates are turned off on the server.' }[u.mode] || '';
                if (last && last.state === 'rolled-back') { ust = 'bad'; ulabel = 'Rolled Back'; udet = 'The update to ' + (last.to || 'a new version') + ' was rolled back' + (last.message ? ': ' + last.message : '.'); }
                else if (u.error) { ust = 'warn'; ulabel = 'Check Failed'; udet = 'The update check failed: ' + u.error; }
                else if (u.available) { ust = 'info'; ulabel = 'Update Waiting'; uval = s.version + ' to ' + u.available; udet = mode + ' Or press Update Now on USB and Boot Media.'; }
                else udet = (u.checked ? 'Checked ' + this.ago(Math.round((now - this.isoMs(u.checked)) / 60000)) + '. ' : '') + mode;
                if (u.mode === 'off' && ust === 'ok') { ust = 'warn'; ulabel = 'Turned Off'; }
                var tdays = u.tokenExpires ? Math.floor((this.isoMs(u.tokenExpires) - now) / 86400000) : null;
                if (tdays !== null && tdays <= 14 && ust !== 'bad') { ust = tdays < 0 ? 'bad' : 'warn'; ulabel = tdays < 0 ? 'Token Expired' : 'Token Expiring'; udet = 'The GitHub token ' + (tdays < 0 ? 'expired on ' : 'expires on ') + this.day(u.tokenExpires) + '. Make a new one and paste it into Setup on ' + s.name + '.'; }
                services.push({ key: 'updates:' + s.name, name: 'Server Updates', state: ust, label: ulabel, value: uval, detail: udet });
                versions.push({ part: 'Nimbus Server', sub: s.name, inUse: s.version, newest: u.available || s.version, state: u.available ? 'info' : 'ok', label: u.available ? 'Update Waiting' : 'Current' });
            } else {
                versions.push({ part: 'Nimbus Server', sub: s.name, inUse: s.version, newest: s.version, state: 'warn', label: 'No Update Info' });
            }
            versions.push({ part: 'Windows ADK', sub: 'On ' + s.name, inUse: s.adk || '?', newest: s.adk || '?', state: s.adkChanged ? 'info' : 'ok', label: s.adkChanged ? 'Rebuild Suggested' : 'Current' });
        }

        // Azure storage (ServiceNow's own key) and request signing.
        var az = U.azure(this.settings), at = this.getState(U.TABLES.STATE_AZURE || 'nimbus.state.azure_test');
        services.push({ key: 'azure', name: 'Azure Storage', state: !az ? 'bad' : at && at.ok === false ? 'bad' : at ? 'ok' : 'warn',
            label: !az ? 'Not Set Up' : at && at.ok === false ? 'Test Failed' : at ? 'Working' : 'Not Tested', value: U.get(this.settings, 'nimbus.azure.account') || 'None',
            detail: !az ? 'Set the storage account and key in Settings.' : at ? 'Last tested ' + this.when(at.at) + (at.by ? ' by ' + at.by : '') + '.' + (at.ok === false ? ' Run Test Azure in Settings to see what failed.' : '') : 'Run Test Azure in Settings once.' });
        var sg = srv.signing(), sdays = sg.expires ? Math.floor((this.isoMs(sg.expires) - now) / 86400000) : null;
        services.push({ key: 'signing', name: 'Request Signing', state: !sg.ready ? 'bad' : sdays !== null && sdays <= 30 ? 'warn' : 'ok', label: !sg.ready ? 'Not Ready' : sdays !== null && sdays <= 30 ? 'Expiring' : 'Ready',
            value: sg.expires ? 'Until ' + this.day(sg.expires) : 'Ready', detail: sg.ready ? 'Nimbus Server checks every request against this key.' : sg.problem });

        // Devices reaching ServiceNow (information: quiet days are normal).
        // A device call: a new code on a screen, or any event a device sent about its job.
        var c1 = this.latest(T.claim, 'sys_created_on', ''), c2 = this.latest(T.event, 'sys_created_on', 'u_phase!=server');
        var lastCall = !c1 ? c2 : !c2 ? c1 : (U.msOf(c1) > U.msOf(c2) ? c1 : c2);
        services.push({ key: 'devices', name: 'Device Connection', state: 'info', label: lastCall ? 'Seen' : 'No Calls Yet',
            value: lastCall ? 'Last call ' + this.ago(Math.round((now - U.msOf(lastCall)) / 60000)) : 'None', detail: 'Devices reach the imaging API from the boot stick. Quiet days are normal.' });

        // Windows catalog.
        var ws = this.getState(this.WINDOWS), wage = ws && ws.at ? Math.round((now - this.isoMs(ws.at)) / 3600000) : null;
        services.push({ key: 'catalog', name: 'Windows Catalog', state: wage === null ? 'warn' : wage <= 36 ? 'ok' : 'warn', label: wage === null ? 'Never Checked' : wage <= 36 ? 'Daily' : 'Late',
            value: ws && ws.at ? 'Checked ' + this.when(ws.at) : 'Not yet', detail: ws && ws.added && ws.added.length ? 'Added ' + ws.added.join(', ') + '.' : 'New monthly builds are added as New, ready for the lab run.' });

        // The test machine's last lab run.
        var lab = new GlideRecord(T.job);
        lab.addQuery('u_lab', true);
        lab.orderByDesc('sys_updated_on');
        lab.setLimit(1);
        lab.query();
        if (lab.next()) {
            var lst2 = String(lab.getValue('u_state'));
            services.push({ key: 'lab', name: 'Test Machine', state: lst2 === 'needs_attention' ? 'warn' : 'info', label: String(lab.u_state.getDisplayValue() || lst2),
                value: 'Last lab job ' + String(lab.getValue('u_number') || ''), detail: 'Updated ' + this.when(U.iso(lab.getValue('sys_updated_on'))) + ': ' + String(lab.getValue('u_last_message') || lab.u_sequence.getDisplayValue() || '') });
        }

        // The request queue between ServiceNow and Nimbus Server.
        var stuck = [], late = [];
        for (var m = 0; m < media.length; m++) {
            var r = media[m], mins = Math.round((now - U.msOf(r.updatedRaw)) / 60000);
            if (r.state === 'requested' && mins > 15) stuck.push(r);
            if (r.state === 'building' && /copying its files/.test(r.message)) late.push(r);
            else if (r.state === 'building' && mins > 120) late.push(r);
        }
        services.push({ key: 'queue', name: 'Server Requests', state: stuck.length || late.length ? 'warn' : 'ok', label: stuck.length ? 'Not Picked Up' : late.length ? 'Taking Long' : 'Flowing',
            value: stuck.length + late.length ? (stuck.length + late.length) + ' waiting' : 'Nothing waiting',
            detail: stuck.length ? 'Nimbus Server has not picked up ' + stuck.length + ' request(s) for over 15 minutes.' : late.length ? late.map(function (x) { return self.mediaTitle(x) + ': ' + x.message; }).join(' ').slice(0, 300) : 'ServiceNow and Nimbus Server pass requests and results.' });
        // One failed read is often a network blip: it shows as information, and goes red (and alerts) when the next check fails too.
        if (sync.problem) services.push({ key: 'sync', name: 'Reading the Server', state: (sync.failCount || 0) >= 2 ? 'bad' : 'info', label: (sync.failCount || 0) >= 2 ? 'Failed' : 'Retrying',
            value: 'Azure', detail: sync.problem + ((sync.failCount || 0) >= 2 ? ' This is ' + sync.failCount + ' checks in a row.' : ' The next check tries again.') });
        else if ((sync.failCount || 0) >= 2) services.push({ key: 'sync', name: 'Reading the Server', state: 'warn', label: 'Recovering', value: (sync.goodCount || 0) + ' of 2 good reads',
            alert: 'Reading the Nimbus Server answers from Azure works again, waiting for proof', fix: 'Nothing to do. It clears by itself after 2 good reads in a row.', link: 'intune_imaging_status.do',
            detail: 'The last read worked. This clears by itself after 2 good reads in a row (' + (sync.goodCount || 0) + ' so far).' });

        // Engine and USB stick versions.
        var curEngine = this.pick(media, 'engine', ['current']), carried = '';
        for (var c = 0; c < servers.length; c++) if (servers[c].engineVersion && this.newer(servers[c].engineVersion, carried)) carried = servers[c].engineVersion;
        var copying = this.pick(media, 'engine', ['building']);
        versions.push({ part: 'Engine', sub: 'Runs the task sequence on the device', inUse: curEngine ? curEngine.version : 'None', newest: carried || (curEngine ? curEngine.version : '?'),
            state: copying && /copying/.test(copying.message) ? 'bad' : carried && (!curEngine || this.newer(carried, curEngine.version)) ? 'info' : 'ok',
            label: copying && /copying/.test(copying.message) ? 'Not Copied' : carried && (!curEngine || this.newer(carried, curEngine.version)) ? 'Publish Waiting' : 'Current' });
        var curBoot = this.pick(media, 'boot_image', ['current']), lastBoot = this.pick(media, 'boot_image', ['waiting', 'available', 'building', 'requested', 'failed', 'current']);
        versions.push({ part: 'USB Stick', sub: 'What technicians download', inUse: curBoot ? curBoot.version : 'None yet', newest: lastBoot ? lastBoot.version : '?',
            state: !curBoot ? 'bad' : lastBoot && lastBoot !== curBoot && lastBoot.state === 'waiting' ? 'info' : 'ok',
            label: lastBoot && lastBoot !== curBoot ? ({ waiting: 'Waiting for Your OK', building: 'Building', requested: 'Requested', failed: 'Last Build Failed', available: 'Ready, Not Given Out' }[lastBoot.state] || 'Current') : curBoot ? 'Given Out' : 'None Given Out' });
        if (!curBoot) services.push({ key: 'stick', name: 'USB Stick', state: 'bad', label: 'None Given Out', value: lastBoot ? 'Version ' + lastBoot.version + ': ' + ({ waiting: 'waiting for your OK', building: 'building', requested: 'requested', failed: 'failed' }[lastBoot.state] || lastBoot.state) : 'Never built',
            detail: 'Technicians have no Nimbus USB stick to download yet.' });

        // ---- More checks (Nick, 2026-10-09: "alerts for anything that goes down ... self reliant and self healing").
        // The Entra enrollment package: its bulk token lasts at most 180 days; the date is set beside the package in Settings.
        var ppkgSet = false, pc = new GlideRecord(T.credential);
        if (pc.get('u_name', 'provisioning-package')) ppkgSet = !pc.u_value.nil();
        var pexp = U.get(this.settings, 'nimbus.ppkg.expires'), pdays = pexp ? Math.floor((this.isoMs(pexp + 'T23:59:59Z') - now) / 86400000) : null;
        // (33a) The warning grows at 30, 14 and 7 days (the Enrollment Package page, Overview and Settings show the same line).
        if (ppkgSet || pexp) {
            var pday = pexp ? this.day(pexp) : '', pin = pdays === 1 ? '1 day' : pdays + ' days';
            services.push({ key: 'ppkg', name: 'Entra Enrollment Package', state: !pexp ? 'warn' : pdays <= 7 ? 'bad' : pdays <= 30 ? 'warn' : 'ok',
                label: !pexp ? 'Expiry Not Recorded' : pdays < 0 ? 'Expired' : pdays <= 30 ? 'Expiring' : 'Valid', value: pexp ? 'Until ' + pday : 'Set',
                alert: !pexp ? '' : pdays < 0 ? 'The enrollment package expired on ' + pday + '. Jobs that join Entra fail at the join step until it is renewed' :
                    pdays <= 7 ? 'The enrollment package expires in ' + pin + ', on ' + pday + '. Renew it now. Entra joins stop when it expires' :
                    pdays <= 14 ? 'The enrollment package expires in ' + pin + ', on ' + pday + '. After that, devices cannot join Entra while imaging' :
                    pdays <= 30 ? 'The enrollment package expires in ' + pin + ', on ' + pday + '. Renew it before then' : '',
                detail: !pexp ? 'Record the package\'s expiry date on the Enrollment Package page, so Nimbus can warn you before Entra joins start failing.' :
                    pdays < 0 ? 'Entra joins fail until a new package is made and uploaded on the Enrollment Package page.' : pdays <= 30 ? 'Renew the package on the Enrollment Package page before ' + pday + '.' :
                    pdays + ' days left.' });
        }
        // (33a) The SCCM reminder: after a new package is put in use, until a Nimbus Admin marks it as done on the Enrollment Package page.
        if (ppkgSet && String(U.get(this.settings, 'nimbus.ppkg.sccm_reminder') || 'true') !== 'false') {
            var pv = '', pst = U.parseJson(U.get(this.settings, 'nimbus.state.package'), null) || {};
            try { pv = String(pc.u_value.getDecryptedValue() || ''); } catch (pe) { pv = ''; }
            var pm = /^media:([0-9a-f]{32})$/.exec(pv), pk = pm && pst.packages ? pst.packages[pm[1]] : null;
            if (pm && !(pk && pk.sccmDone)) {
                services.push({ key: 'sccm', name: 'Package in SCCM', state: 'warn', label: 'Update in SCCM', value: 'Reminder',
                    alert: 'Update the package in SCCM. SCCM keeps the old one until someone replaces it',
                    detail: 'A new enrollment package is in use. Replace it in SCCM, then press Mark as Done on the Enrollment Package page.' });
            }
        }
        // What each Nimbus Server reports about itself (server 0.1.13 and later), and its update sign-in's expiry.
        for (var hs = 0; hs < servers.length; hs++) {
            var hsv = servers[hs], items = U.isArray(hsv.health) ? hsv.health : [];
            for (var hi = 0; hi < items.length; hi++) {
                var it = items[hi] || {};
                if (it.level !== 'warn' && it.level !== 'bad') continue;
                services.push({ key: 'health:' + hsv.name + ':' + String(it.key || hi), name: hsv.name + ': ' + String(it.key || 'health'), state: it.level,
                    label: it.level === 'bad' ? 'Problem' : 'Attention', value: '', detail: String(it.text || '').slice(0, 200) });
            }
            var tex = hsv.update && hsv.update.tokenExpires, tdays = tex ? Math.floor((this.isoMs(tex) - now) / 86400000) : null;
            if (tdays !== null && tdays <= 30) services.push({ key: 'ghtoken:' + hsv.name, name: 'Update Sign-In', state: tdays <= 7 ? 'bad' : 'warn',
                label: tdays < 0 ? 'Expired' : 'Expiring', value: this.day(tex), detail: 'The GitHub token ' + hsv.name + ' uses to find updates ' + (tdays < 0 ? 'has expired' : 'expires in ' + tdays + ' days') + '. Make a new one and enter it in the server\'s Setup.' });
        }
        // Jobs that went quiet: imaging with nothing from the device for 30 minutes (the 5-minute check marks them Lost Contact).
        var quiet = this.quietJobs(now).filter(function (q) { return !q.lab; }), staleH = this.staleHours();
        if (quiet.length) services.push({ key: 'quiet', name: 'Jobs in Contact', state: 'warn', label: quiet.length + ' Quiet', value: quiet.slice(0, 3).map(function (q) { return q.number; }).join(', '),
            detail: 'No word from ' + (quiet.length === 1 ? 'this device' : 'these devices') + ' for 30 minutes. They are marked Needs Attention, Lost Contact, and come back by themselves if they report again.' +
                (staleH ? ' After ' + this.hoursText(staleH) + ' with no word, a job closes by itself.' : '') });
        // The same step failing on three or more devices within an hour: something shared is down (a download, a driver host).
        var failing = this.failingSteps(3);
        for (var fs = 0; fs < failing.length; fs++) {
            var fg = failing[fs];
            services.push({ key: 'stepfail:' + fg.key, name: 'Failing Step', state: 'bad', label: fg.jobs + ' Devices', value: fg.step + (fg.sequence ? ' in ' + fg.sequence : ''),
                alert: fg.jobs + ' devices failed at ' + fg.step + (fg.sequence ? ' in ' + fg.sequence : '') + ' in the last hour',
                detail: fg.step + ' failed on ' + fg.jobs + ' devices in the last hour (' + fg.numbers.slice(0, 5).join(', ') + (fg.numbers.length > 5 ? ' and more' : '') +
                    '). Something they share is likely down, such as a download or a driver host.' });
        }
        // (75b) A failing step stays until real jobs prove it fixed (2 real jobs pass it after its last failure), never the hour
        // passing by itself. Until then it is a warning that counts the proof.
        var waitingProof = [];
        try { waitingProof = this.stepProof(failing); } catch (spe) { gs.warn('Nimbus failing step proof not read: ' + (spe && spe.message ? spe.message : spe)); }
        for (var wp = 0; wp < waitingProof.length; wp++) {
            var wo = waitingProof[wp], wn = wo.step + (wo.sequence ? ' in ' + wo.sequence : '');
            services.push({ key: 'stepfail:' + wo.key, name: 'Failing Step', state: 'warn', label: 'Waiting for Proof', value: wn,
                alert: wn + ' has stopped failing. Waiting for proof: ' + wo.passed.length + ' of 2 jobs passed it since', fix: 'Nothing to do if the cause is fixed. It clears by itself once 2 real jobs pass the step.',
                link: 'intune_imaging_jobs.do', detail: 'It failed on ' + wo.jobs + ' devices (' + (wo.numbers || []).join(', ') + '). Waiting for proof: ' + wo.passed.length + ' of 2 real jobs passed the step after its last failure' +
                    (wo.passed.length ? ' (' + wo.passed.join(', ') + ')' : '') + '.' });
        }
        // Task sequences real devices can pick whose Windows release has no approved build (lab sequences are left out).
        var sq = new GlideRecord(T.sequence);
        sq.addQuery('u_active', true);
        sq.query();
        while (sq.next()) {
            var cv = new GlideRecord(T.version);
            if (!sq.getValue('u_current_version') || !cv.get(sq.getValue('u_current_version')) || cv.getValue('u_state') !== 'approved') continue;
            if (!IntuneImagingPlan.hasType(U.parseJson(cv.getValue('u_steps'), []) || [], 'windows-apply')) continue;
            var lab = String(sq.getValue('u_lab')) === '1' || String(sq.getValue('u_lab')) === 'true';
            // Lab sequences (NIMTEST devices only) are the test machine's: never a problem for the people who image real devices.
            if (lab) continue;
            if (!new IntuneImagingPlan(this.settings).resolveWindows(cv, lab)) services.push({ key: 'nowin:' + sq.getUniqueValue(), name: 'Windows for ' + sq.getValue('u_name'), state: 'bad',
                alert: sq.getValue('u_name') + ' cannot start: its Windows release has no approved build',
                label: 'No Approved Build', value: this.relName(String(cv.getValue('u_windows_release') || '')), detail: 'Devices cannot start "' + sq.getValue('u_name') + '" until a build of its Windows release is approved in the Content Library.' });
        }
        // Task sequence versions pinned to an exact Windows build that is now retired (nothing changes them by itself).
        var pinned = IntuneImagingPlan.pinnedToRetired();
        if (pinned.length) services.push({ key: 'pinretired', name: 'Pinned to a Retired Windows Build', state: 'bad', label: pinned.length + (pinned.length === 1 ? ' Version' : ' Versions'),
            value: '', detail: IntuneImagingPlan.pinnedToRetiredText(pinned) + ' They cannot start until each one uses its release\'s latest approved build or a newer build.' });
        if (!this.pick(media, 'engine', ['current'])) services.push({ key: 'engine', name: 'Imaging Engine', state: 'bad', label: 'None Current', value: '', detail: 'No engine is marked Current, so no job can start. Make one Current on USB and Boot Media, Engines.' });

        // Windows builds per release.
        var w = new GlideRecord(T.windows), rel = {};
        w.addQuery('u_status', '!=', 'retired');
        w.orderByDesc('u_build');
        w.query();
        while (w.next()) {
            var k = String(w.getValue('u_release') || '');
            if (!rel[k]) rel[k] = { build: String(w.getValue('u_build') || ''), status: String(w.getValue('u_status')), approved: '' };
            if (!rel[k].approved && String(w.getValue('u_status')) === 'approved') rel[k].approved = String(w.getValue('u_build'));
            var wst = String(w.getValue('u_status'));
            if (wst === 'new' || wst === 'testing') waiting.push({ state: wst === 'new' ? 'info' : 'warn', title: 'Windows ' + this.relName(k) + ' ' + w.getValue('u_build') + ' is ' + (wst === 'new' ? 'New' : 'in Testing'),
                detail: wst === 'new' ? 'Move it to Testing so the test machine images a lab VM with it.' : 'Approve it once a lab run passes.', href: 'intune_imaging_content.do' });
        }
        for (var rk in rel) if (rel.hasOwnProperty(rk)) versions.push({ part: 'Windows ' + this.relName(rk), sub: 'Enterprise', inUse: rel[rk].approved || 'None approved', newest: rel[rk].build,
            state: rel[rk].approved === rel[rk].build ? 'ok' : rel[rk].status === 'testing' ? 'warn' : 'info', label: rel[rk].approved === rel[rk].build ? 'Approved' : { 'new': 'New', testing: 'Testing' }[rel[rk].status] || rel[rk].status });

        // Waiting for an admin.
        for (var b = 0; b < media.length; b++) {
            var x = media[b];
            if (x.type === 'boot_image' && x.state === 'waiting') waiting.unshift({ state: 'warn', title: 'USB stick ' + x.version + ' is built', detail: 'Try it on a device, then give it to technicians.', href: 'intune_imaging_media.do' });
            if (x.state === 'building' || x.state === 'requested') waiting.push({ state: 'info', title: this.mediaTitle(x) + ' is ' + (x.state === 'building' ? 'building' : 'requested'), detail: 'Started ' + this.when(x.created) + '.', href: 'intune_imaging_media.do' });
        }
        var sv = new GlideRecord(T.version);
        sv.addQuery('u_state', 'awaiting_approval');
        sv.setLimit(20);
        sv.query();
        while (sv.next()) waiting.unshift({ state: 'warn', title: 'Task sequence ' + String(sv.getDisplayValue() || 'version') + ' waits for approval', detail: 'Review the changes, then approve it.', href: 'intune_imaging_sequences.do' });
        var na = new GlideAggregate(T.job);
        na.addQuery('u_state', 'needs_attention');
        na.addAggregate('COUNT');
        na.query();
        var nac = na.next() ? parseInt(na.getAggregate('COUNT'), 10) || 0 : 0;
        // Ready devices Intune has not listed yet (the device said so after Ready): the job stays Ready, but its apps may not install.
        var nin = IntuneImagingProcessor.intuneMissing(false);
        if (nin.length) waiting.unshift({ state: 'warn', title: nin.length + ' Ready device' + (nin.length > 1 ? 's' : '') + ' not in Intune yet',
            detail: 'Intune had not listed ' + nin.slice(0, 3).map(function (x) { return x.name + ' (' + x.number + ')'; }).join(', ') + (nin.length > 3 ? ' and ' + (nin.length - 3) + ' more' : '') +
                ' when the device stopped waiting after Ready, so apps may not install. Check ' + (nin.length > 1 ? 'them' : 'it') + ' in Intune; this clears when Intune lists ' + (nin.length > 1 ? 'them' : 'it') + '.',
            href: nin.length === 1 ? 'intune_imaging_job.do?job=' + nin[0].id : 'intune_imaging_overview.do' });
        if (nac) waiting.unshift({ state: 'bad', title: nac + ' device' + (nac > 1 ? 's need' : ' needs') + ' help', detail: 'A job is stopped on a step. Retry or skip it on Home.', href: 'intune_imaging_overview.do' });
        for (var q = 0; q < services.length; q++) if (services[q].state === 'bad' && services[q].action === 'links') waiting.unshift({ state: 'bad', title: 'Fix the boot media link', detail: services[q].detail, href: 'intune_imaging_settings.do' });

        var problems = 0, warnings = 0;
        for (var z = 0; z < services.length; z++) { if (services[z].state === 'bad') problems++; else if (services[z].state === 'warn') warnings++; }
        for (var fx = 0; fx < services.length; fx++) if (services[fx].state === 'bad' || services[fx].state === 'warn') this.howToFix(services[fx]);
        return { checkedAt: U.iso(new GlideDateTime()), scheduled: this.jobActive(), verdict: { problems: problems, warnings: warnings }, services: services, versions: versions, waiting: waiting };
    },

    // ================= history =================
    // One sample per 15-minute slot per server: g checked in, w late or building, r missed.
    // Failed reads of Nimbus Server's answers in a row (sync.failCount). A cached read (no call to Azure) leaves the count alone.
    // (75b) A red read (2 failed in a row) clears only after 2 good reads in a row, the proof that reading works again; until then it
    // shows as Recovering. A cached read (no call to Azure) changes nothing and shows the count as it is.
    countSyncFails: function (sync) {
        if (!sync) return;
        var st = this.getState(this.SYNC_FAILS) || {}, was = parseInt(st.n, 10) || 0, good = parseInt(st.good, 10) || 0, n;
        if (sync.cached) { sync.failCount = was; sync.goodCount = good; return; }
        var bad = !!(sync.problem && !/^Engine /.test(String(sync.problem)));
        if (bad) { n = was + 1; good = 0; }
        else if (was >= 2) { good++; n = good >= 2 ? 0 : was; if (!n) good = 0; }
        else { n = 0; good = 0; }
        if (n !== was || good !== (parseInt(st.good, 10) || 0)) this.setState(this.SYNC_FAILS, { n: n, good: good, at: IntuneImagingUtil.iso(new GlideDateTime()) });
        sync.failCount = n;
        sync.goodCount = good;
    },
    record: function (b, scheduled) {
        var U = IntuneImagingUtil, now = U.nowMs(), slot = Math.floor(now / this.SLOT_MS);
        var hist = this.getState(this.CHECKINS) || {};
        for (var i = 0; i < b.services.length; i++) {
            var s = b.services[i];
            if (s.key.indexOf('server:') !== 0) continue;
            var name = s.key.slice(7), h = hist[name] || { slot: slot, s: '' }, shift = slot - h.slot;
            var str = h.s;
            if (shift > 0) { for (var k = 0; k < Math.min(shift, this.SLOTS); k++) str += '-'; }
            str = str.slice(-this.SLOTS);
            var code = s.state === 'ok' ? (s.label === 'Building' ? 'w' : 'g') : s.state === 'warn' ? 'w' : 'r';
            var cur = str.slice(-1);
            if (!str.length) str = code;
            else if (cur === '-' || this.worse(code, cur)) str = str.slice(0, -1) + code;
            hist[name] = { slot: slot, s: str };
        }
        this.setState(this.CHECKINS, hist);
        // Log every change of state, so the page shows what happened while nobody watched.
        var prev = this.getState(this.STATE) || {}, before = prev.states || {}, states = {}, log = this.getState(this.ALERTS) || [], at = U.iso(new GlideDateTime()), added = [];
        var names = prev.names || {}, nm = {};
        for (var j = 0; j < b.services.length; j++) {
            var sv = b.services[j], was = before[sv.key];
            states[sv.key] = sv.state;
            if (sv.state === 'bad' || sv.state === 'warn') nm[sv.key] = (sv.name + (sv.value ? ' (' + sv.value + ')' : '')).slice(0, 120);
            if (sv.state === 'info' || was === sv.state || (was === undefined && sv.state === 'ok')) continue;
            if (sv.state === 'ok') log.unshift({ at: at, state: 'ok', text: sv.name + (sv.value ? ' (' + sv.value + ')' : '') + ' recovered.' });
            else log.unshift({ at: at, state: sv.state, text: (sv.alert ? sv.alert + '. ' + sv.detail : sv.name + ': ' + sv.label + '. ' + sv.detail).slice(0, 220) });
            added.push(log[0]);
        }
        // (75b) A red or yellow check that is no longer listed has cleared: the alert log says so, with what proves it.
        for (var bk in before) {
            if (!before.hasOwnProperty(bk) || states.hasOwnProperty(bk) || (before[bk] !== 'bad' && before[bk] !== 'warn')) continue;
            log.unshift({ at: at, state: 'ok', text: ((names[bk] || 'The ' + bk.split(':')[0] + ' check') + ' cleared: ' + this.clearedProof(bk) + '.').replace(/^./, function (c) { return c.toUpperCase(); }).slice(0, 220) });
            added.push(log[0]);
        }
        this.setState(this.ALERTS, log.slice(0, 15));
        if (added.length) { try { this.notify(added); } catch (ne) { gs.warn('Nimbus alert email not sent: ' + ne); } }
        // The Overview banner names what is wrong: problems first, then warnings, each counted apart (at most 5 of each).
        function item(x) { return { state: x.state, text: String(x.alert || x.name).slice(0, 160), fix: String(x.fix || '').slice(0, 300), link: x.link || '', go: x.go || '' }; }
        var items = b.services.filter(function (x) { return x.state === 'bad'; }).slice(0, 5).map(item)
            .concat(b.services.filter(function (x) { return x.state === 'warn'; }).slice(0, 5).map(item));
        this.setState(this.STATE, { at: at, problems: b.verdict.problems, warnings: b.verdict.warnings, states: states, names: nm, items: items, by: scheduled ? 'schedule' : 'page' });
    },
    uptime: function () {
        var hist = this.getState(this.CHECKINS) || {}, out = [], slot = Math.floor(IntuneImagingUtil.nowMs() / this.SLOT_MS);
        for (var name in hist) {
            if (!hist.hasOwnProperty(name)) continue;
            var h = hist[name], str = h.s;
            for (var k = 0; k < Math.min(slot - h.slot, this.SLOTS); k++) str += '-';
            str = str.slice(-this.SLOTS);
            while (str.length < this.SLOTS) str = '-' + str;
            var seen = str.replace(/-/g, ''), good = seen.replace(/[^gw]/g, '').length;
            out.push({ server: name, slots: str, percent: seen.length ? Math.round(1000 * good / seen.length) / 10 : null });
        }
        return out;
    },
    worse: function (a, b) { var r = { g: 0, w: 1, r: 2 }; return (r[a] || 0) > (r[b] || 0); },

    // ================= availability (uptime) =================
    // Whether a device can image right now, recorded on every 5-minute check, so every outage shows in Insights, Uptime. Services:
    // ServiceNow (no check for over 15 minutes is ServiceNow down for that gap), Nimbus Server (Online or Building is up: builds
    // never delay imaging), Azure Storage (ServiceNow's read of the requests container, and a read of the engine container devices
    // download from) and the imaging engine (one marked Current). Imaging is available while all four are up.
    // Kept as state values, not records: the head (nimbus.state.uptime: tracking start, last check, each service's state and since
    // when, each server's last check-in), outages in nimbus.state.uptime.o<n> as [service, start minute, end minute or null, cause,
    // planned], and days in nimbus.state.uptime.d<n> as [yyyymmdd, seconds] (every service observed and up that long) or
    // [yyyymmdd, { service: [seconds observed, seconds up] }], local days of the instance's time zone. Every row stays under 4,000
    // characters. At most 500 outages and 400 days, oldest out first; rows no longer needed are emptied, never deleted.
    // An outage starts when a check first finds the service down (Nimbus Server: at its last check-in) and ends when a check finds
    // it up again. Planned: the server announced the stop in its heartbeat (planned), or its own update explains the outage.
    recordUptime: function (b, sync, srv) {
        var U = IntuneImagingUtil, M = this.upLoad(), now = U.nowMs(), gap = M.H && M.H.last ? now - M.H.last : 0, off = this.upOffset(now);
        this.upStep(M, this.upObserve(b, sync, srv, M), now, off);
        M.H.off = off;
        this.upSave(M);
        if (gap > this.UP_GAP_MS) {
            var log = this.getState(this.ALERTS) || [];
            log.unshift({ at: U.iso(new GlideDateTime()), state: 'warn', text: 'ServiceNow was down or paused: no status check ran for ' + this.upLen(gap) + '. Insights, Uptime lists every outage.' });
            this.setState(this.ALERTS, log.slice(0, 15));
        }
        return M;
    },
    // What this check found per service: { up, cause, from (Nimbus Server: its last check-in), planned }, or { carry: true } when
    // it cannot be told (Nimbus Server while ServiceNow cannot read Azure, so its check-ins are not seen).
    upObserve: function (b, sync, srv, M) {
        var U = IntuneImagingUtil, o = { sn: { up: true } }, prev = (M.H && M.H.seen) || {}, seen = {}, i;
        var read = !(sync && sync.problem && !/^Engine /.test(String(sync.problem)));
        var blip = !read && (sync.failCount || 0) < 2;
        var up = false, down = [], servers = srv.servers(), best = null, newest = 0;
        for (i = 0; i < b.services.length; i++) {
            var s = b.services[i];
            if (s.key !== 'server' && s.key.indexOf('server:') !== 0) continue;
            if (s.state === 'ok') up = true;
            else if (s.value && s.value !== 'None') down.push(s.value);
        }
        for (i = 0; i < servers.length; i++) {
            var h = servers[i], ls = this.isoMs(h.lastSeen);
            seen[String(h.name)] = { ls: ls, sa: this.isoMs(h.startedAt), pl: this.upAnnounced(h) };
            if (ls > newest) { newest = ls; best = h; }
        }
        if (!read) o.srv = { carry: true };
        else if (up) o.srv = { up: true, update: this.upUpdateOf(best), restart: this.upRestart(best, prev) };
        else {
            var ann = best ? this.upAnnounced(best) : '';
            o.srv = { up: false, from: newest, planned: !!ann,
                cause: !servers.length ? 'No Nimbus Server has checked in.' : ann || ((down.length ? down.join(' and ') : 'Nimbus Server') + ' stopped checking in.') };
        }
        var az = U.azure(this.settings), why = '';
        if (!az) why = 'Azure Storage is not set up in Settings.';
        else if (!read) why = 'ServiceNow could not read Nimbus Server answers from Azure: ' + sync.problem;
        else {
            var cont = U.get(this.settings, 'nimbus.azure.engine_container'), r = { status: 0, error: '' };
            for (var t = 0; t < 2 && r.status !== 200; t++) {
                try { r = srv.http('GET', srv.blobUrl(cont, '', 'rl', 5, 'c').url + '&maxresults=1'); } catch (e) { r = { status: 0, error: String(e && e.message ? e.message : e) }; }
            }
            if (r.status !== 200) why = 'The engine container (' + cont + ') did not answer: ' + (r.status ? 'HTTP ' + r.status : r.error || 'no answer') + '.';
        }
        o.az = blip ? { carry: true } : why ? { up: false, cause: why } : { up: true };
        var noEngine = false;
        for (i = 0; i < b.services.length; i++) if (b.services[i].key === 'engine') noEngine = true;
        o.eng = noEngine ? { up: false, cause: 'No engine is marked Current, so no job can start.' } : { up: true };
        o.seen = read ? seen : prev;
        return o;
    },
    // A planned stop the server announced in its heartbeat, as the outage's cause, or ''. The heartbeat field is
    // planned = { kind: 'update' | 'restart' | 'stop', at, text }, sent just before it stops on purpose.
    upAnnounced: function (h) {
        var p = h && h.planned;
        if (!p || typeof p !== 'object') return '';
        var at = this.isoMs(p.at), seen = this.isoMs(h.lastSeen);
        if (at && seen && Math.abs(seen - at) > 7200000) return '';
        var kind = { update: 'is updating', restart: 'is restarting', stop: 'was stopped on purpose' }[String(p.kind || '')] || 'announced a planned stop';
        return (String(h.name || 'Nimbus Server') + ' ' + kind + (p.text ? ': ' + String(p.text).slice(0, 100) : '') + '.').replace(/\.\.$/, '.');
    },
    upUpdateOf: function (h) {
        var u = h && h.update && h.update.last;
        return u && u.state ? { name: String(h.name || 'Nimbus Server'), state: String(u.state), from: String(u.from || ''), to: String(u.to || ''), at: this.isoMs(u.updated) } : null;
    },
    // The cause of an outage the server's own update explains (its update status time falls inside the outage), or ''.
    upPlannedBy: function (u, start, end) {
        if (!u || !u.at || u.at < start - 300000 || u.at > end + 60000) return '';
        if (u.state === 'done') return u.name + ' installed update ' + u.to + (u.from ? ' (from ' + u.from + ')' : '') + '.';
        if (u.state === 'rolled-back') return u.name + ' tried update ' + u.to + ', which did not work, and went back to ' + u.from + '.';
        if (u.state === 'failed') return u.name + ' tried update ' + u.to + ', which did not start.';
        if (u.state === 'applying') return u.name + ' is installing update ' + u.to + '.';
        return '';
    },
    // A restart between two checks, too short for Status to mark the server late: the heartbeat's startedAt is newer than the
    // check-in seen at the last check. Needs startedAt (and stoppedAt after a clean stop) in the heartbeat; without them, nothing.
    upRestart: function (h, prev) {
        if (!h || !h.startedAt) return null;
        var sa = this.isoMs(h.startedAt), p = prev[String(h.name)];
        if (!sa || !p || !p.ls || sa <= p.ls || (p.sa && p.sa === sa)) return null;
        var stop = this.isoMs(h.stoppedAt), from = stop && stop >= p.ls && stop < sa ? stop : p.ls;
        var why = this.upPlannedBy(this.upUpdateOf(h), from, sa) || p.pl || '';
        return { from: from, to: sa, planned: !!why, cause: why || String(h.name) + ' restarted.' };
    },
    // One check: the time since the last check goes to each service as that check found it, then each change of state opens or
    // closes an outage. Works on M in memory only; recordUptime saves it.
    upStep: function (M, obs, now, off) {
        var K = this.UP_KEYS, H = M.H, i, k;
        if (!H) H = M.H = { v: 1, since: now, last: 0, obsFrom: now, cur: {}, seen: {}, oc: 0, dc: 0 };
        var t0 = H.last || 0;
        if (t0 && now > t0 && now - t0 > this.UP_GAP_MS) {
            // No check for over 15 minutes: ServiceNow was down for the whole gap. The other services were not observed then.
            this.upOpen(M, 'sn', t0, 'No status check ran for ' + this.upLen(now - t0) + ', so ServiceNow was down, restarting or not running its scheduled jobs.', false);
            this.upClose(M, 'sn', now);
            this.upAdd(M.D, t0, now, { all: [1, 0], sn: [1, 0] }, off);
            H.obsFrom = now;
            H.cur.sn = { up: true, at: now };
        } else if (t0 && now > t0) {
            var d = {}, all = true;
            for (i = 0; i < K.length; i++) {
                var c = H.cur[K[i]];
                if (!c || c.unk) { d[K[i]] = [0, 0]; continue; }
                d[K[i]] = [1, c.up ? 1 : 0];
                if (!c.up) all = false;
            }
            d.all = [1, all ? 1 : 0];
            this.upAdd(M.D, t0, now, d, off);
        }
        for (i = 0; i < K.length; i++) {
            k = K[i];
            var o = obs[k], was = H.cur[k];
            if (!o) continue;
            if (o.carry) { if (was) was.unk = 1; continue; }
            if (was && was.unk) delete was.unk;
            if (o.restart && was && was.up && o.up) {
                var rs = Math.max(o.restart.from, H.obsFrom || 0, this.upLastEnd(M, k), H.since), re = Math.min(o.restart.to, now);
                if (re - rs >= 120000) {
                    this.upOpen(M, k, rs, o.restart.cause, o.restart.planned);
                    this.upClose(M, k, re);
                    this.upBack(M, k, rs, re, now, off);
                    H.cur[k] = { up: true, at: re };
                }
            }
            if (!was) {
                H.cur[k] = { up: !!o.up, at: now };
                if (!o.up) this.upOpen(M, k, now, o.cause, o.planned);
            } else if (was.up && !o.up) {
                var start = now;
                if (o.from && o.from < now) start = Math.max(o.from, H.obsFrom || 0, this.upLastEnd(M, k), H.since);
                this.upOpen(M, k, start, o.cause, o.planned);
                if (start < now) this.upBack(M, k, start, now, now, off);
                H.cur[k] = { up: false, at: start };
            } else if (!was.up && o.up) {
                var open = this.upOpenOf(M, k), why = open && k === 'srv' ? this.upPlannedBy(o.update, open[1] * 60000, now) : '';
                if (why) { open[3] = why; open[4] = 1; }
                this.upClose(M, k, now);
                H.cur[k] = { up: true, at: now };
            } else if (!o.up && !this.upOpenOf(M, k)) {
                this.upOpen(M, k, now, o.cause, o.planned);
            }
        }
        // Imaging as a whole: up since the last service came back, or down since the first one still down went down.
        var allUp = true, upAt = 0, downAt = now;
        for (i = 0; i < K.length; i++) {
            var cs = H.cur[K[i]];
            if (!cs) continue;
            if (!cs.up) { allUp = false; downAt = Math.min(downAt, cs.at); } else if (cs.at > upAt) upAt = cs.at;
        }
        H.cur.all = { up: allUp, at: allUp ? upAt || now : downAt };
        H.last = now;
        H.seen = obs.seen || H.seen || {};
        return M;
    },
    // A back-dated outage: [a, b) was counted as up for k. Take it off k, and off imaging as a whole where nothing else was down.
    upBack: function (M, k, a, b, now, off) {
        var d = {}, free = [[a, b]], i, j;
        d[k] = [0, -1];
        this.upAdd(M.D, a, b, d, off);
        for (i = 0; i < M.outs.length; i++) {
            var x = M.outs[i], next = [];
            if (x[0] === k) continue;
            var xs = x[1] * 60000, xe = x[2] === null ? now : x[2] * 60000;
            for (j = 0; j < free.length; j++) {
                var f = free[j];
                if (xe <= f[0] || xs >= f[1]) { next.push(f); continue; }
                if (xs > f[0]) next.push([f[0], xs]);
                if (xe < f[1]) next.push([xe, f[1]]);
            }
            free = next;
        }
        for (j = 0; j < free.length; j++) this.upAdd(M.D, free[j][0], free[j][1], { all: [0, -1] }, off);
    },
    upOpen: function (M, k, start, cause, planned) {
        var x = [k, Math.round(start / 60000), null, String(cause || '').slice(0, 160), planned ? 1 : 0], i = M.outs.length;
        while (i > 0 && M.outs[i - 1][1] > x[1]) i--;
        M.outs.splice(i, 0, x);
        return x;
    },
    upClose: function (M, k, end) {
        var x = this.upOpenOf(M, k);
        if (x) x[2] = Math.max(x[1], Math.round(end / 60000));
        return x;
    },
    upOpenOf: function (M, k) {
        for (var i = M.outs.length - 1; i >= 0; i--) if (M.outs[i][0] === k && M.outs[i][2] === null) return M.outs[i];
        return null;
    },
    upLastEnd: function (M, k) {
        var best = 0;
        for (var i = 0; i < M.outs.length; i++) if (M.outs[i][0] === k && M.outs[i][2] !== null && M.outs[i][2] * 60000 > best) best = M.outs[i][2] * 60000;
        return best;
    },
    // Adds delta[k] = [observed, up] per second of [a, b) to each local day it covers.
    upAdd: function (D, a, b, delta, off) {
        var t = a, DAY = this.DAY_MS;
        while (t < b) {
            var next = Math.min(b, Math.floor((t + off) / DAY) * DAY - off + DAY), secs = (next - t) / 1000, key = this.upKey(t, off);
            var o = D[key] || (D[key] = this.upExpand(null));
            for (var k in delta) if (delta.hasOwnProperty(k) && o[k]) { o[k][0] += delta[k][0] * secs; o[k][1] += delta[k][1] * secs; }
            t = next;
        }
    },
    upKey: function (ms, off) {
        var d = new Date(ms + off);
        return String(d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate());
    },
    upOffset: function (ms) {
        var g = new GlideDateTime();
        g.setNumericValue(ms);
        return Number(g.getTZOffset()) || 0;
    },
    upIso: function (ms) {
        var g = new GlideDateTime();
        g.setNumericValue(ms);
        return IntuneImagingUtil.iso(g);
    },
    upLen: function (ms) {
        var m = Math.max(1, Math.round(ms / 60000));
        if (m < 120) return m + (m === 1 ? ' minute' : ' minutes');
        var h = Math.round(m / 6) / 10;
        return h < 48 ? h + ' hours' : Math.round(h / 2.4) / 10 + ' days';
    },
    // ---- storage
    upLoad: function () {
        var U = IntuneImagingUtil, H = this.getState(this.UPTIME), M = { H: null, outs: [], D: {} };
        if (!H || !H.since) return M;
        M.H = H;
        H.cur = H.cur || {};
        M.outs = this.upChunks('o', H.oc);
        var dl = this.upChunks('d', H.dc);
        for (var i = 0; i < dl.length; i++) if (U.isArray(dl[i]) && dl[i].length === 2) M.D[String(dl[i][0])] = this.upExpand(dl[i][1]);
        return M;
    },
    upChunks: function (kind, n) {
        var out = [];
        for (var i = 0; i < (n || 0); i++) { var c = this.getState(this.UPTIME + '.' + kind + i); if (IntuneImagingUtil.isArray(c)) out = out.concat(c); }
        return out;
    },
    upExpand: function (v) {
        var o = {}, keys = ['all'].concat(this.UP_KEYS);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (typeof v === 'number') o[k] = [v, v];
            else o[k] = v && IntuneImagingUtil.isArray(v[k]) ? [Number(v[k][0]) || 0, Number(v[k][1]) || 0] : [0, 0];
        }
        return o;
    },
    upPack: function (o) {
        var keys = ['all'].concat(this.UP_KEYS), first = null, same = true, out = {};
        for (var i = 0; i < keys.length; i++) {
            var p = o[keys[i]] || [0, 0], ob = Math.max(0, Math.round(p[0])), up = Math.max(0, Math.min(ob, Math.round(p[1])));
            out[keys[i]] = [ob, up];
            if (first === null) first = ob;
            if (ob !== first || up !== ob) same = false;
        }
        return same ? first : out;
    },
    upSave: function (M) {
        var keys = [], days = [], k, i;
        for (k in M.D) if (M.D.hasOwnProperty(k)) keys.push(k);
        keys.sort();
        keys = keys.slice(-this.UP_MAX_DAYS);
        for (i = 0; i < keys.length; i++) days.push([keys[i], this.upPack(M.D[keys[i]])]);
        // At most 500 outages: the oldest closed ones go first.
        while (M.outs.length > this.UP_MAX_OUT) {
            var idx = -1;
            for (i = 0; i < M.outs.length && idx < 0; i++) if (M.outs[i][2] !== null) idx = i;
            if (idx < 0) break;
            M.outs.splice(idx, 1);
        }
        M.H.oc = this.upWrite('o', M.outs, M.H.oc || 0);
        M.H.dc = this.upWrite('d', days, M.H.dc || 0);
        this.upPut(this.UPTIME, M.H);
    },
    upWrite: function (kind, items, had) {
        var chunks = [], cur = [], len = 2, c;
        for (var i = 0; i < items.length; i++) {
            var t = JSON.stringify(items[i]).length + 1;
            if (cur.length && len + t > this.UP_CHUNK) { chunks.push(cur); cur = []; len = 2; }
            cur.push(items[i]);
            len += t;
        }
        if (cur.length) chunks.push(cur);
        for (c = 0; c < chunks.length; c++) this.upPut(this.UPTIME + '.' + kind + c, chunks[c]);
        // Rows no longer needed are emptied, never deleted.
        for (c = chunks.length; c < had; c++) this.upPut(this.UPTIME + '.' + kind + c, []);
        return chunks.length;
    },
    upPut: function (name, obj) {
        if (this.settings[name] === JSON.stringify(obj)) return;
        this.setState(name, obj);
    },
    // ---- the report
    // Uptime for a period: the last `days` local days including today (0: since tracking began), per service and for imaging as
    // a whole (key all): percent up, downtime, outages, the longest, one cell per day [date, percent, seconds down, planned only],
    // and the outages, newest first. brief: no cells and no outage list (the Status page).
    uptimeReport: function (days, brief) {
        return this.upReport(this.upLoad(), days, brief, IntuneImagingUtil.nowMs());
    },
    upReport: function (M, days, brief, now) {
        var H = M.H, self = this, DAY = this.DAY_MS, i;
        if (!H) return { tracking: false };
        var off = typeof H.off === 'number' ? H.off : this.upOffset(now), today = Math.floor((now + off) / DAY) * DAY - off, first = Math.floor((H.since + off) / DAY) * DAY - off;
        var n = days || Math.max(1, Math.min(this.UP_MAX_DAYS, Math.round((today - first) / DAY) + 1)), keys = [];
        for (i = n - 1; i >= 0; i--) keys.push(this.upKey(today - i * DAY + DAY / 2, off));
        var from = Math.max(today - (n - 1) * DAY, H.since), outs = [], flags = {};
        for (i = 0; i < M.outs.length; i++) {
            var x = M.outs[i], s = x[1] * 60000, e = x[2] === null ? now : x[2] * 60000;
            if (e <= from) continue;
            outs.push({ key: x[0], start: s, end: x[2] === null ? null : e, cause: x[3], planned: !!x[4] });
            for (var t = Math.max(s, from); t < e;) {
                var dk = this.upKey(t, off), f1 = flags[x[0] + dk] || (flags[x[0] + dk] = { p: 0, u: 0 }), f2 = flags['all' + dk] || (flags['all' + dk] = { p: 0, u: 0 });
                if (x[4]) { f1.p = 1; f2.p = 1; } else { f1.u = 1; f2.u = 1; }
                t = Math.min(e, Math.floor((t + off) / DAY) * DAY - off + DAY);
            }
        }
        var union = this.upUnion(outs, now);
        var services = ['all'].concat(this.UP_KEYS).map(function (k) {
            var obs = 0, up = 0, cells = [], j;
            for (j = 0; j < keys.length; j++) {
                var v = M.D[keys[j]], p = v ? v[k] : null, ob = p ? p[0] : 0, u = p ? Math.min(p[0], p[1]) : 0, fl = flags[k + keys[j]];
                obs += ob;
                up += u;
                cells.push([keys[j].slice(0, 4) + '-' + keys[j].slice(4, 6) + '-' + keys[j].slice(6), ob ? Math.floor(1e6 * u / ob) / 1e4 : null, Math.round(ob - u), fl && fl.p && !fl.u ? 1 : 0]);
            }
            var mine = k === 'all' ? union : outs.filter(function (z) { return z.key === k; }), longest = 0, planned = 0, plannedMs = 0;
            mine.forEach(function (z) { var len = (z.end === null ? now : z.end) - Math.max(z.start, from); if (len > longest) longest = len; if (z.planned) { planned++; plannedMs += len; } });
            var c = H.cur[k] || null;
            var row = { key: k, name: self.UP_NAMES[k], up: c ? (c.unk ? null : !!c.up) : null, at: c && c.at ? self.upIso(c.at) : null, pct: obs ? Math.floor(1e6 * up / obs) / 1e4 : null,
                observedSec: Math.round(obs), downSec: Math.round(obs - up), outages: mine.length, planned: planned, plannedSec: Math.round(plannedMs / 1000), longestSec: Math.round(longest / 1000) };
            if (!brief) row.cells = cells;
            return row;
        });
        var out = { tracking: true, since: this.upIso(H.since), lastCheck: H.last ? this.upIso(H.last) : null, days: days, from: this.upIso(from), young: from <= H.since, goal: 100, services: services };
        if (!brief) out.outages = outs.slice().reverse().slice(0, this.UP_MAX_OUT).map(function (z) {
            return { key: z.key, name: self.UP_NAMES[z.key] || z.key, start: self.upIso(z.start), end: z.end === null ? null : self.upIso(z.end), lengthSec: Math.round(((z.end === null ? now : z.end) - z.start) / 1000), cause: z.cause, planned: z.planned };
        });
        return out;
    },
    // Imaging as a whole is down while any service is: the outages merged where they overlap (planned only when all of them were).
    upUnion: function (outs, now) {
        var list = outs.map(function (z) { return { start: z.start, stop: z.end === null ? now : z.end, open: z.end === null, planned: z.planned }; }).sort(function (a, b) { return a.start - b.start; }), out = [];
        for (var i = 0; i < list.length; i++) {
            var z = list[i], last = out.length ? out[out.length - 1] : null;
            if (last && z.start <= last.stop) { if (z.stop > last.stop) last.stop = z.stop; last.planned = last.planned && z.planned; last.open = last.open || z.open; }
            else out.push({ start: z.start, stop: z.stop, open: z.open, planned: z.planned });
        }
        return out.map(function (z) { return { key: 'all', start: z.start, end: z.open ? null : z.stop, planned: z.planned }; });
    },

    // ================= helpers =================
    // Boot media or engines landing in the requests container newer than anything in the media container
    // means the server's boot media link points at the requests container.
    mediaLandsInRequests: function (srv) {
        if (this._wrong !== undefined) return this._wrong;
        var U = IntuneImagingUtil, req = srv.requestsContainer(), med = U.get(this.settings, 'nimbus.azure.media_container');
        this._wrong = false;
        if (!req || !med || req === med) return false;
        try {
            var inReq = Math.max(this.newestBlob(srv, req, 'engine/'), this.newestBlob(srv, req, 'boot/'));
            if (!inReq) return false;
            var inMed = Math.max(this.newestBlob(srv, med, 'engine/'), this.newestBlob(srv, med, 'boot/'));
            this._wrong = inReq > inMed;
        } catch (e) { this._wrong = false; }
        return this._wrong;
    },
    newestBlob: function (srv, container, prefix) {
        var u = srv.blobUrl(container, '', 'rl', 5, 'c');
        var r = srv.http('GET', u.url + '&prefix=' + encodeURIComponent(prefix) + '&maxresults=200');
        if (r.status !== 200) return 0;
        var best = 0, re = /<Creation-Time>([^<]+)<\/Creation-Time>/g, m;
        while ((m = re.exec(r.body)) !== null) { var t = this.httpDateMs(m[1]); if (t > best) best = t; }
        return best;
    },
    // Azure's Creation-Time, like Thu, 08 Oct 2026 21:01:51 GMT.
    httpDateMs: function (s) {
        var t = Date.parse(s);
        if (!isNaN(t)) return t;
        var m = /(\d{1,2}) ([A-Za-z]{3}) (\d{4}) (\d{2}):(\d{2}):(\d{2})/.exec(String(s));
        if (!m) return 0;
        var mon = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[2]) / 3;
        return mon < 0 ? 0 : Date.UTC(parseInt(m[3], 10), mon, parseInt(m[1], 10), parseInt(m[4], 10), parseInt(m[5], 10), parseInt(m[6], 10));
    },
    mediaRows: function () {
        // The newest rows of each kind on their own: many engine releases must never push the USB sticks out of the list.
        var U = IntuneImagingUtil, out = [], kinds = ['boot_image', 'engine', 'windows_image'];
        for (var k = 0; k < kinds.length; k++) {
        var m = new GlideRecord(U.TABLES.media);
        m.addQuery('u_type', kinds[k]);
        m.orderByDesc('sys_created_on');
        m.setLimit(25);
        m.query();
        while (m.next()) out.push({ type: String(m.getValue('u_type')), name: String(m.getValue('u_name') || ''), version: String(m.getValue('u_version') || ''), state: String(m.getValue('u_state') || ''),
            server: String(m.getValue('u_server') || ''), message: String(m.getValue('u_message') || ''), created: U.iso(m.getValue('sys_created_on')), updatedRaw: m.getValue('sys_updated_on') });
        }
        return out;
    },
    pick: function (rows, type, states) {
        for (var i = 0; i < rows.length; i++) if (rows[i].type === type && states.indexOf(rows[i].state) > -1) return rows[i];
        return null;
    },
    mediaTitle: function (x) { return x.type === 'windows_image' ? (x.name || 'An updated Windows image') : x.type === 'engine' ? 'Engine' + (x.version ? ' ' + x.version : '') : 'USB stick ' + x.version; },
    latest: function (table, field, query) {
        var g = new GlideRecord(table);
        if (query) g.addEncodedQuery(query);
        g.orderByDesc(field);
        g.setLimit(1);
        g.query();
        return g.next() ? g.getValue(field) : null;
    },
    // Jobs a device is running that have sent nothing for 30 minutes. Judged by arrival: a keep-alive (progress) updates the
    // job, not the timeline, so the job's last update counts too (heal's own update holds it off for another 30 minutes). An
    // event may carry data.quietMinutes (a long Windows update): no lost contact until that long after it arrived.
    quietJobs: function (now) {
        var U = IntuneImagingUtil, T = U.TABLES, out = [];
        var j = new GlideRecord(T.job);
        j.addQuery('u_state', 'IN', 'starting,imaging,first_boot');
        j.addNullQuery('u_job_kind');
        j.setLimit(200);
        j.query();
        while (j.next()) {
            var last = U.msOf(j.getValue('sys_updated_on')), quietUntil = 0;
            var ev = new GlideRecord(T.event);
            ev.addQuery('u_job', j.getUniqueValue());
            ev.addQuery('u_phase', '!=', 'server');
            ev.orderByDesc('sys_created_on');
            ev.setLimit(10);
            ev.query();
            while (ev.next()) {
                var at = U.msOf(ev.getValue('sys_created_on')), d = U.parseJson(ev.getValue('u_data'), null);
                // (56d) A freeze watch event says the step is stuck: it is never the device's word that all is well.
                if (d && d.frozen) continue;
                if (at > last) last = at;
                var q = d && typeof d.quietMinutes === 'number' ? d.quietMinutes : 0;
                if (q > 0) quietUntil = Math.max(quietUntil, at + Math.min(q, 600) * 60000);
            }
            if (now - last > 1800000 && now > quietUntil) out.push({ id: j.getUniqueValue(), number: String(j.getValue('u_number')), lastMs: last, lab: this.isLabJobRow(j) });
        }
        return out;
    },
    // A lab job: marked lab, or a lab serial (NIMTEST, NIMCONTRACT, NIMPATH).
    isLabJobRow: function (j) {
        var v = String(j.getValue('u_lab'));
        return v === '1' || v === 'true' || /^(NIMTEST|NIMCONTRACT|NIMPATH)/i.test(String(j.getValue('u_serial') || ''));
    },
    // (26a) A job waiting for a person (the VPN connect screen, the dashboard setup) is never lost contact: off or asleep is
    // normal there. It stays live until the wait's cap (72 hours), then goes to Needs Attention.
    waitText: function (w) {
        return w.kind === 'dashboardSetup' ? 'The dashboard setup has not been finished for 3 days' : 'The user has not signed in for 3 days';
    },
    // The day of the device's last word in plain words (" The device last reported on Nov 10."), in the instance's time zone, so
    // list views outside the Nimbus pages never show a raw stamp. Empty when the time is unknown.
    seenDayText: function (iso) {
        var ms = IntuneImagingUtil.msOfIso(iso);
        if (!ms) return '';
        var g = new GlideDateTime();
        g.setNumericValue(ms);
        var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(g.getDisplayValueInternal()));
        if (!m) return '';
        var mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][parseInt(m[2], 10) - 1];
        return mon ? ' The device last reported on ' + mon + ' ' + parseInt(m[3], 10) + '.' : '';
    },
    // Self-healing on the 5-minute check: a job that went quiet becomes Needs Attention, Lost Contact (Cancel works on it, and
    // the job goes back to imaging by itself when the device reports again).
    heal: function () {
        var U = IntuneImagingUtil, quiet = this.quietJobs(U.nowMs()), p = new IntuneImagingProcessor({ params: {}, query: {} });
        for (var i = 0; i < quiet.length; i++) {
            var j = new GlideRecord(U.TABLES.job);
            if (!j.get(quiet[i].id)) continue;
            var w = p.personWait(j);
            if (w && !w.over) continue;
            if (w) {
                j.setValue('u_state', 'needs_attention');
                j.setValue('u_last_message', this.waitText(w) + '.' + this.seenDayText(w.seen));
                j.update();
                p.serverEvent(j, this.waitText(w) + ' (the wait\'s limit), so the job needs attention. Keep waiting 3 more days, skip the ' + (w.kind === 'dashboardSetup' ? 'dashboard setup' : 'sign-in') + ', or cancel the job.');
                continue;
            }
            // (27a) The clock stops at the device's last word; the gap is kept apart until it reports again.
            var lastAt = new GlideDateTime();
            lastAt.setNumericValue(quiet[i].lastMs);
            // (48e) The device's last word, and for a device lost after the restart into Windows what to do, in the job's message.
            var words = { said: '', hint: '', text: '' };
            try { words = p.lostWords(j); } catch (lw) { gs.warn('Nimbus lost contact words failed: ' + (lw && lw.message ? lw.message : lw)); }
            // (56d) A device that only sends the freeze watch is stuck, not fine: it is marked lost too, and the message says where.
            var fzf = (U.parseJson(j.getValue('u_facts'), {}) || {}).frozen, stuck = fzf ? ' The device only says it is stuck in ' + String(fzf.name || fzf.step || 'a step') + '.' : '';
            p.noteLostContact(j, U.iso(String(lastAt.getValue())), words);
            j.setValue('u_state', 'needs_attention');
            j.setValue('u_last_message', ('Lost contact: nothing from the device for 30 minutes.' + stuck + words.text + ' It carries on here by itself if the device reports again.').slice(0, 1000));
            j.update();
            p.serverEvent(j, 'Lost contact: nothing from the device for 30 minutes (marked Needs Attention by the 5-minute check).' + stuck + words.text);
        }
        this.healWaits(p);
    },
    // (26a) A job marked lost contact while its device waited for a person (before this rule) goes back to that wait until its cap.
    healWaits: function (p) {
        var U = IntuneImagingUtil, j = new GlideRecord(U.TABLES.job);
        j.addQuery('u_state', 'needs_attention');
        j.addQuery('u_last_message', 'STARTSWITH', 'Lost contact');
        j.setLimit(100);
        j.query();
        while (j.next()) {
            var w = p.personWait(j);
            if (!w || w.over) continue;
            var f = U.parseJson(j.getValue('u_facts'), {}) || {};
            if (f.imaging) { delete f.imaging.lostSince; j.setValue('u_facts', JSON.stringify(f)); }
            j.setValue('u_state', 'first_boot');
            j.setValue('u_last_message', w.kind === 'dashboardSetup' ? 'Waiting for the dashboard setup. The device may be off or asleep.' : 'Waiting for the user to connect and sign in. The device may be off or asleep.');
            // (26b) Its token lasts to the cap as well, so the device is heard when it wakes up.
            if (j.getValue('u_token_hash') && U.msOf(j.getValue('u_token_expires')) < w.capMs) { var cap = new GlideDateTime(); cap.setNumericValue(w.capMs); j.setValue('u_token_expires', cap.getValue()); }
            j.update();
            p.serverEvent(j, 'Back to waiting for the user: a device waiting for a person to sign in is not lost contact, so the job stays live until the wait\'s 72-hour limit.');
        }
    },
    // Stalled jobs close by themselves on the 5-minute check: a job a device is running, or one in Needs Attention, with no word
    // from the device for nimbus.jobs.stale_hours (0: never) ends Cancelled (there is no failed state). Its time stops at the
    // device's last word, so imaging times and Insights are not stretched by a job nobody closed. As Cancel does: assignments are
    // released and the token lives one more hour, so a device that wakes up hears 'cancelled'. Nothing is deleted.
    closeStale: function () {
        var U = IntuneImagingUtil, stale = this.staleJobs(U.nowMs()), p = null, out = [];
        for (var i = 0; i < stale.length; i++) {
            var x = stale[i], j = new GlideRecord(U.TABLES.job);
            if (!j.get(x.id) || IntuneImagingProcessor.prototype.LIVE_STATES.indexOf(String(j.getValue('u_state'))) < 0) continue;
            var a = new GlideRecord(U.TABLES.assignment);
            a.addQuery('u_job', j.getUniqueValue());
            a.addQuery('u_state', 'active');
            a.query();
            while (a.next()) { a.setValue('u_state', 'cancelled'); a.update(); }
            p = p || new IntuneImagingProcessor({ params: {}, query: {} });
            // (67d) Worded by the real quiet time (the setting is only the least of it). A job its device never reported on says so,
            // with how long ago it opened. Its finish is still the last word (the start), so its imaging time stays 0.
            var fin = new GlideDateTime(), span = this.spanText(U.nowMs() - x.lastMs);
            fin.setNumericValue(x.lastMs);
            var at = String(fin.getValue()).slice(0, 16) + ' UTC';
            var said = x.from === 'device' ? 'Closed by itself: no word from the device for ' + span : 'Closed by itself: the device never reported after the job opened ' + span + ' ago';
            j.setValue('u_state', 'cancelled');
            j.setValue('u_finished', fin.getValue());
            j.setValue('u_last_message', said);
            p.shortenToken(j, 3600);
            j.update();
            p.serverEvent(j, said + '. ' + (x.from === 'device' ? 'The device last reported at ' + at : 'The job opened at ' + at) + ', and the job\'s time stops there.');
            out.push({ number: x.number, was: x.state, lastContact: U.iso(fin), from: x.from });
        }
        if (out.length) gs.info('Nimbus status: closed ' + out.length + ' stalled job(s): ' + out.map(function (o) { return o.number; }).join(', '));
        return out;
    },
    // Jobs closeStale would close now (read only). Last word: the newest event the device posted (any phase but ServiceNow's own
    // server rows), else the job's start. An event's data.quietMinutes holds it off, as it holds off Lost Contact.
    staleJobs: function (now) {
        var U = IntuneImagingUtil, T = U.TABLES, out = [], hours = this.staleHours();
        if (!hours) return out;
        var j = new GlideRecord(T.job);
        j.addQuery('u_state', 'IN', IntuneImagingProcessor.prototype.LIVE_STATES.join(','));
        j.setLimit(500);
        j.query();
        while (j.next()) {
            var last = 0, quietUntil = 0;
            var ev = new GlideRecord(T.event);
            ev.addQuery('u_job', j.getUniqueValue());
            ev.addQuery('u_phase', 'IN', IntuneImagingProcessor.prototype.PHASES.join(','));
            ev.orderByDesc('sys_created_on');
            ev.setLimit(10);
            ev.query();
            while (ev.next()) {
                var at = U.msOf(ev.getValue('sys_created_on')), d = U.parseJson(ev.getValue('u_data'), null);
                // (56d) A freeze watch event says the step is stuck: it is never the device's word that all is well.
                if (d && d.frozen) continue;
                if (at > last) last = at;
                var q = d && typeof d.quietMinutes === 'number' ? d.quietMinutes : 0;
                if (q > 0) quietUntil = Math.max(quietUntil, at + Math.min(q, 600) * 60000);
            }
            // A device waiting at its connect screen for the first VPN sign-in posts a keep-alive every 10 minutes (a progress
            // event, kept on the job, not the timeline): while it waits, the newest one's arrival is its last word.
            var im = (U.parseJson(j.getValue('u_facts'), {}) || {}).imaging, seen = im && im.waiting ? U.msOfIso(im.seen) : 0;
            if (seen > last) last = seen;
            var started = U.msOf(j.getValue('u_started') || j.getValue('sys_created_on')), from = last && last >= started ? 'device' : 'start';
            if (last < started) last = started;
            // (26a) A device waiting for a person is never stale before the wait's cap (off or asleep is normal there). (26) At the
            // cap it is Needs Attention with Keep Waiting 3 More Days, so it closes only stale_hours after the cap.
            var pw = last && now - last > hours * 3600000 && now > quietUntil ? IntuneImagingProcessor.prototype.personWait.call(IntuneImagingProcessor.prototype, j) : null;
            if (pw && (!pw.over || now - pw.capMs < hours * 3600000)) continue;
            if (last && now - last > hours * 3600000 && now > quietUntil)
                out.push({ id: j.getUniqueValue(), number: String(j.getValue('u_number')), state: String(j.getValue('u_state')), lastMs: last, from: from, hours: hours });
        }
        return out;
    },
    staleHours: function () { return IntuneImagingUtil.getInt(this.settings, 'nimbus.jobs.stale_hours', 0, 168); },
    hoursText: function (h) { return h === 1 ? '1 hour' : h + ' hours'; },
    // "45 minutes", "4 hours", "4 hours 20 minutes", "2 days 3 hours": a quiet time in plain words (whole minutes).
    spanText: function (ms) {
        var m = Math.max(0, Math.round(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), r = m % 60;
        var w = function (n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); };
        if (d) return w(d, 'day') + (h ? ' ' + w(h, 'hour') : '');
        if (h) return w(h, 'hour') + (r ? ' ' + w(r, 'minute') : '');
        return w(r, 'minute');
    },
    // (70) Office addresses learned from imaging, recomputed by the 5-minute check. A public source address is learned when it is
    // proven: LEARN_JOBS or more real jobs (not lab, not a virtual machine) that reached Ready from it in the last LEARN_DAYS days,
    // from LEARN_DEVICES or more devices, each started in person by a technician (a claim from ServiceNow or the app, or the device
    // menu opened with a personal tech code, a 5-minute code, a user ID and PIN, or a phone scan). Never a job handed over by
    // itself (an assignment, the office or lab menu, the global tech password, a vendor code), so the list cannot teach itself.
    // An address any job flagged as a second device on one serial is never learned, and one an admin removed stays removed.
    // One job query (a few hundred rows) per run. Every change goes to the Status log as an audit line.
    LEARN_JOBS: 5,
    LEARN_DEVICES: 2,
    LEARN_DAYS: 90,
    learnSources: function () {
        var U = IntuneImagingUtil, T = U.TABLES, N = IntuneImagingNaming, now = U.iso(new GlideDateTime());
        var prev = this.getState(U.LEARNED_SOURCES) || {}, removed = U.isArray(prev.removed) ? prev.removed : [], gone = {}, i;
        for (i = 0; i < removed.length; i++) if (removed[i] && removed[i].ip) gone[removed[i].ip] = true;
        var flagged = U.isArray(prev.flagged) ? prev.flagged : [], bad = {};
        // Once: the duplicate flags already on the timelines ("A second device said hello ..."), both addresses each names.
        if (!prev.scanned) {
            var e = new GlideRecord(T.event);
            e.addQuery('u_phase', 'server');
            e.addQuery('u_message', 'STARTSWITH', 'A second device said hello');
            e.setLimit(500);
            e.query();
            while (e.next()) {
                var ips = String(e.getValue('u_message') || '').match(/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/g) || [];
                for (var k = 0; k < ips.length; k++) if (flagged.indexOf(ips[k]) < 0) flagged.push(ips[k]);
            }
        }
        for (i = 0; i < flagged.length; i++) bad[flagged[i]] = true;
        var typed = U.get(this.settings, 'nimbus.hello.assigned_sources'), by = {}, order = [];
        var WITH = ['personal', 'five_minute', 'userpin', 'scan'], MENU = ['pin', 'userpin', 'techcode'];
        if (U.learnOn(this.settings)) {
            var j = new GlideRecord(T.job);
            j.addQuery('u_state', 'IN', 'ready,closed');
            j.addQuery('u_finished', '>=', U.later(-this.LEARN_DAYS * 86400).getValue());
            j.addNotNullQuery('u_source_ip');
            j.orderBy('u_finished');
            j.setLimit(3000);
            j.query();
            while (j.next()) {
                var ip = String(j.getValue('u_source_ip') || '').replace(/^\s+|\s+$/g, '');
                if (!U.publicIpv4(ip) || gone[ip] || bad[ip] || U.ipInList(ip, typed)) continue;
                if (/^(1|true)$/.test(String(j.getValue('u_lab')))) continue;
                if (N.isVirtualMachine({ manufacturer: j.getValue('u_manufacturer'), model: j.getValue('u_model') })) continue;
                var w = String(j.getValue('u_started_with') || ''), src = String(j.getValue('u_source') || '');
                var inPerson = WITH.indexOf(w) >= 0 || src === 'claim' ||
                    (src === 'menu' && !w && !!j.getValue('u_claim') && MENU.indexOf(String(j.u_claim.u_menu_source || '')) >= 0);
                if (!inPerson) continue;
                var r = by[ip];
                if (!r) { r = by[ip] = { ip: ip, n: 0, serials: {}, d: 0, jobs: [], first: '', last: '' }; order.push(ip); }
                r.n++;
                var sn = String(j.getValue('u_serial') || '');
                if (sn && !r.serials[sn]) { r.serials[sn] = true; r.d++; }
                r.jobs.unshift(String(j.getValue('u_number') || ''));
                var day = String(j.getValue('u_finished') || '').slice(0, 10);
                if (!r.first) r.first = day;
                r.last = day;
            }
        }
        var before = {}, list = [], learned = [], lapsed = [];
        var old = U.isArray(prev.list) ? prev.list : [];
        for (i = 0; i < old.length; i++) if (old[i] && old[i].ip) before[old[i].ip] = old[i];
        for (i = 0; i < order.length; i++) {
            var x = by[order[i]];
            if (x.n < this.LEARN_JOBS || x.d < this.LEARN_DEVICES) continue;
            var was = before[x.ip];
            list.push({ ip: x.ip, n: x.n, d: x.d, jobs: x.jobs.slice(0, 3), first: x.first, last: x.last, at: was && was.at ? was.at : now });
            if (!was) learned.push(x);
        }
        list.sort(function (a, b) { return b.n - a.n; });
        var still = {};
        for (i = 0; i < list.length; i++) still[list[i].ip] = true;
        for (var ipb in before) if (before.hasOwnProperty(ipb) && !still[ipb] && !gone[ipb]) lapsed.push(ipb);
        var st = { at: now, on: U.learnOn(this.settings), scanned: true, list: list.slice(0, 20), removed: removed.slice(0, 15), flagged: flagged.slice(-20) };
        this.saveLearned(st);
        for (i = 0; i < learned.length; i++) {
            var l = learned[i];
            this.auditLine('Learned the office address ' + l.ip + ' from imaging: ' + l.n + ' jobs started by technicians reached Ready from it on ' + l.d +
                ' devices (' + l.jobs.slice(0, 2).join(', ') + '). Assigned jobs now start by themselves from it.');
        }
        for (i = 0; i < lapsed.length; i++) {
            this.auditLine((st.on ? 'The learned office address ' + lapsed[i] + ' is no longer trusted: it has not been proven by enough jobs in the last ' + this.LEARN_DAYS + ' days.' :
                'The learned office address ' + lapsed[i] + ' is no longer trusted: learning office addresses is turned off in Settings.'));
        }
        return st;
    },
    // The learned state row, kept under the 4,000-character limit by dropping the oldest proof first.
    saveLearned: function (st) {
        while (JSON.stringify(st).length > 3900) {
            if (st.flagged.length > 5) st.flagged.shift();
            else if (st.removed.length > 5) st.removed.pop();
            else if (st.list.length) st.list.pop();
            else break;
        }
        this.setState(IntuneImagingUtil.LEARNED_SOURCES, st);
    },
    // A second device said hello with one serial (IntuneImagingProcessor.revokeDuplicates): its addresses are never learned, and
    // one already learned stops being trusted at once.
    flagSources: function (ips) {
        var U = IntuneImagingUtil, st = this.getState(U.LEARNED_SOURCES) || {}, changed = false;
        st.flagged = U.isArray(st.flagged) ? st.flagged : [];
        st.list = U.isArray(st.list) ? st.list : [];
        st.removed = U.isArray(st.removed) ? st.removed : [];
        for (var i = 0; i < ips.length; i++) {
            var ip = String(ips[i] || '');
            if (!U.publicIpv4(ip)) continue;
            if (st.flagged.indexOf(ip) < 0) { st.flagged.push(ip); changed = true; }
            for (var k = st.list.length - 1; k >= 0; k--) {
                if (st.list[k].ip !== ip) continue;
                st.list.splice(k, 1);
                changed = true;
                this.auditLine('The learned office address ' + ip + ' is no longer trusted: a second device said hello with one serial from it.');
            }
        }
        if (changed) this.saveLearned(st);
    },
    auditLine: function (text) {
        var log = this.getState(this.ALERTS) || [];
        log.unshift({ at: IntuneImagingUtil.iso(new GlideDateTime()), state: 'info', text: String(text).slice(0, 220) });
        this.setState(this.ALERTS, log.slice(0, 15));
        gs.info('Nimbus: ' + text);
    },
    // One alert from outside the 5-minute check (a Ready device Intune has not listed): the same log and email as a change of state.
    addAlert: function (state, text) {
        var log = this.getState(this.ALERTS) || [];
        log.unshift({ at: IntuneImagingUtil.iso(new GlideDateTime()), state: state, text: String(text).slice(0, 220) });
        this.setState(this.ALERTS, log.slice(0, 15));
        try { this.notify([log[0]]); } catch (ne) { gs.warn('Nimbus alert email not sent: ' + ne); }
        return log[0];
    },
    // One email per check that changed something: what broke and what recovered, to nimbus.alerts.email (addresses or group names).
    notify: function (entries) {
        var U = IntuneImagingUtil, to = String(U.get(this.settings, 'nimbus.alerts.email') || '').split(/[,;\n]+/), addrs = [];
        for (var i = 0; i < to.length; i++) {
            var t = to[i].replace(/^\s+|\s+$/g, '');
            if (!t) continue;
            if (t.indexOf('@') > 0) { if (addrs.indexOf(t) < 0) addrs.push(t); continue; }
            var g = new GlideRecord('sys_user_grmember');
            g.addQuery('group.name', t);
            g.addQuery('user.active', true);
            g.query();
            while (g.next()) { var e = String(g.user.email || ''); if (e && addrs.indexOf(e) < 0) addrs.push(e); }
        }
        if (!addrs.length || !entries.length) return 0;
        var bad = entries.filter(function (x) { return x.state !== 'ok'; }).length;
        var base = String(gs.getProperty('glide.servlet.uri') || '');
        var mail = new GlideEmailOutbound();
        mail.setSubject('Nimbus imaging: ' + (bad ? bad + ' problem' + (bad === 1 ? '' : 's') : 'recovered') + (bad && bad < entries.length ? ', ' + (entries.length - bad) + ' recovered' : ''));
        mail.setBody(entries.map(function (x) { return (x.state === 'ok' ? 'Recovered: ' : x.state === 'bad' ? 'Problem: ' : 'Warning: ') + x.text; }).join('\n\n') +
            '\n\nImaging Status: ' + base + 'intune_imaging_status.do');
        for (var a = 0; a < addrs.length; a++) mail.addAddress(addrs[a]);
        mail.save();
        return addrs.length;
    },
    jobActive: function () {
        var j = new GlideRecord('sysauto_script');
        j.addQuery('name', 'Nimbus: status check');
        j.addQuery('active', true);
        j.setLimit(1);
        j.query();
        return j.hasNext();
    },
    newer: function (a, b) {
        var x = String(a || '').split('.'), y = String(b || '').split('.');
        for (var i = 0; i < 3; i++) { var p = parseInt(x[i], 10) || 0, q = parseInt(y[i], 10) || 0; if (p !== q) return p > q; }
        return false;
    },
    // What to do about a red or yellow check: a sentence-case line saying what is wrong (alert), a short fix, and the page that
    // does it with a link that names it (go). A check may set its own alert or fix.
    howToFix: function (s) {
        var k = String(s.key || ''), kind = k.split(':')[0], who = k.split(':')[1] || '', lab = String(s.label || '');
        var media = 'intune_imaging_media.do', settings = 'intune_imaging_settings.do', jobs = 'intune_imaging_jobs.do', content = 'intune_imaging_content.do';
        var until = String(s.value || '').replace(/^Until /, '');
        var A = {
            server: lab === 'Not Installed' ? 'No Nimbus Server has checked in' : 'Nimbus Server ' + s.value + (lab === 'Late' ? ' is late checking in' : ' is offline'),
            links: lab === 'Wrong Container' ? 'The boot media link on ' + who + ' points at the wrong container' : 'The server links on ' + who + (lab === 'Expired' ? ' have expired' : ' expire ' + until),
            updates: { 'Rolled Back': 'An update on ' + who + ' was rolled back', 'Check Failed': 'The update check on ' + who + ' failed', 'Turned Off': 'Updates are turned off on ' + who,
                'Token Expired': 'The update sign-in on ' + who + ' has expired', 'Token Expiring': 'The update sign-in on ' + who + ' expires soon' }[lab],
            azure: { 'Not Set Up': 'Azure Storage is not set up', 'Test Failed': 'The Azure Storage test failed', 'Not Tested': 'Azure Storage has not been tested yet' }[lab],
            signing: lab === 'Expiring' ? 'The request signing certificate expires ' + until : 'Request signing is not ready',
            catalog: lab === 'Late' ? 'The daily Windows catalog check is late' : 'The Windows catalog has never been checked',
            lab: 'The test machine\'s last job needs attention',
            queue: lab === 'Not Picked Up' ? 'Nimbus Server has not picked up a request for over 15 minutes' : 'A Nimbus Server request is taking longer than usual',
            sync: 'ServiceNow could not read the Nimbus Server answers from Azure',
            stick: 'No USB stick is given to technicians yet',
            ppkg: lab === 'Expiry Not Recorded' ? 'The Entra enrollment package has no expiry date recorded' : 'Entra enrollment package ' + (lab === 'Expired' ? 'expired ' : 'expires ') + until,
            health: 'Nimbus Server ' + who + ' reports: ' + String(s.detail || '').replace(/\.\s*$/, ''),
            ghtoken: 'The update sign-in on ' + who + (lab === 'Expired' ? ' has expired' : ' expires ' + s.value),
            quiet: (parseInt(lab, 10) || 0) === 1 ? '1 job has sent nothing for 30 minutes' : (parseInt(lab, 10) || 0) + ' jobs have sent nothing for 30 minutes',
            pinretired: (parseInt(lab, 10) || 0) === 1 ? '1 task sequence version is pinned to a retired Windows build' : (parseInt(lab, 10) || 0) + ' task sequence versions are pinned to a retired Windows build',
            engine: 'No imaging engine is current, so no job can start'
        };
        if (!s.alert) s.alert = A[kind] || (s.name + ': ' + lab.toLowerCase());
        if (s.fix) { if (s.link && !s.go) s.go = this.goLabel(s.link); return; }
        var F = {
            server: [lab === 'Not Installed' ? 'Install Nimbus Server on the imaging server and run its Setup.' : 'Start the Nimbus Server service on the imaging server. This clears once it checks in.', media],
            links: ['Press Send New Links on the Nimbus Server card.', media],
            updates: ['Press Update Now on the Nimbus Server card. A failed update keeps the old version running.', media],
            azure: ['Check the storage account and key in Connections, then press Test Azure.', settings],
            signing: ['Load a new signing certificate, then press Test Azure in Connections.', settings],
            catalog: ['Press Check Microsoft for New Builds. It also tries again every morning.', content],
            queue: ['Check that Nimbus Server is online. If it is, this clears by itself.', media],
            sync: ['Press Test Azure in Connections and fix what it marks red.', settings],
            stick: ['Give the newest USB stick to technicians, or build one first.', media],
            ppkg: [lab === 'Expiry Not Recorded' ? 'Enter the package\'s expiry date on the Enrollment Package page.' : 'Renew the package on the Enrollment Package page.', 'intune_imaging_package.do'],
            sccm: ['Download the package, replace it in SCCM, then press Mark as Done.', 'intune_imaging_package.do'],
            health: ['The Nimbus Server card shows the details.', media],
            ghtoken: ['Renew the update sign-in in Nimbus Server Setup on the imaging server.', media],
            quiet: ['Cancel a job whose device is off or gone. A running device reconnects by itself.', jobs],
            stepfail: ['Read the step\'s log in one of the jobs, fix the step in the task sequence, then press Retry Step on each job.', jobs],
            nowin: ['Pick a Windows release with an approved build in the task sequence, or approve a build of this release.', 'intune_imaging_sequence.do?id=' + who],
            pinretired: ['Set each version to its release\'s latest approved build and approve it.', content],
            engine: ['Under Engines, press Use for New Jobs on the newest engine.', media],
            lab: ['Open the job and press Retry Step, Skip Step or Cancel Job.', jobs]
        };
        var f = F[kind];
        if (f) { s.fix = f[0]; s.link = f[1]; }
        else { s.fix = 'Open Status for the details.'; s.link = 'intune_imaging_status.do'; }
        s.go = this.goLabel(s.link);
    },
    // The words on a fix link: the page it opens.
    goLabel: function (link) {
        var p = String(link || '').split('?')[0];
        return { 'intune_imaging_media.do': 'Open USB and Boot Media', 'intune_imaging_settings.do': 'Open Settings', 'intune_imaging_jobs.do': 'Open the jobs',
            'intune_imaging_content.do': 'Open the Content Library', 'intune_imaging_sequence.do': 'Open the task sequence', 'intune_imaging_sequences.do': 'Open Task Sequences',
            'intune_imaging_status.do': 'Open Status', 'intune_imaging_package.do': 'Open Enrollment Package' }[p] || 'Open the page';
    },
    // Steps that failed on at least min devices in the last hour, grouped by the step's name in each job's plan and the job's
    // task sequence: [{ key, step, sequence, jobs, numbers }], most devices first. A failure with no step, or with a step id
    // the job's plan does not name, is left out. Lab and test runs (lab jobs, lab task sequences, NIMTEST, NIMCONTRACT and
    // NIMPATH serials) never count. secs: the window (default an hour). Reads through failedSteps, so each job is read once.
    failingSteps: function (min, secs) {
        var since = new GlideDateTime();
        since.addSeconds(-(secs || 3600));
        var d = this.failedSteps(since, 1000), byJob = {}, order = [];
        for (var f = 0; f < d.fails.length; f++) {
            var jid = d.fails[f].job;
            if (!byJob[jid]) { byJob[jid] = []; order.push(jid); }
            byJob[jid].push(d.fails[f]);
        }
        var groups = {}, out = [];
        for (var i = 0; i < order.length && i < 300; i++) {
            var job = d.jobs[order[i]];
            if (!job || job.lab) continue;
            var seen = {};
            for (var e = 0; e < byJob[order[i]].length; e++) {
                var fe = byJob[order[i]][e], name = job.names[fe.step];
                if (!name || seen[name]) continue;
                seen[name] = true;
                var seq = job.sequence, gk = name + '|' + seq;
                if (!groups[gk]) groups[gk] = { key: (seq + ':' + name).replace(/[^A-Za-z0-9]+/g, '-').slice(0, 80), step: name, sequence: seq, jobs: 0, numbers: [], serials: {}, ids: [], lastMs: 0 };
                // (75b) The step's ids and its newest failure, for the proof that it is fixed (stepProof).
                if (groups[gk].ids.indexOf(fe.step) < 0) groups[gk].ids.push(fe.step);
                if (fe.at > groups[gk].lastMs) groups[gk].lastMs = fe.at;
                // Devices, not jobs: a device that failed twice at the same step counts once.
                var ser = String(job.serial || order[i]).toUpperCase(), num = job.number;
                if (groups[gk].serials[ser]) continue;
                groups[gk].serials[ser] = true;
                groups[gk].jobs++;
                if (groups[gk].numbers.indexOf(num) < 0) groups[gk].numbers.push(num);
            }
        }
        for (var g in groups) if (groups.hasOwnProperty(g) && groups[g].jobs >= min) { delete groups[g].serials; out.push(groups[g]); }
        out.sort(function (a, b) { return b.jobs - a.jobs; });
        return out;
    },
    // (75b) Failing steps waiting for proof. Every failing group is remembered (STEP_OPEN, with its newest failure); one that is not
    // failing now is proven fixed when 2 real jobs (not lab) of the same task sequence pass the step after its newest failure, and is
    // then forgotten with the proof kept for the alert log (this.proofs, read by record). A later failure of the step, even a single
    // one, restarts the count from it. Capped reads: 200 passes and 50 failures per group, only for groups waiting. Returns the groups
    // still waiting: [{ key, step, sequence, jobs, numbers, passed (job numbers) }].
    stepProof: function (failing) {
        var U = IntuneImagingUtil, open = this.getState(this.STEP_OPEN) || {}, cur = {}, out = [], changed = false;
        this.proofs = this.proofs || {};
        for (var i = 0; i < failing.length; i++) {
            var f = failing[i];
            cur[f.key] = true;
            open[f.key] = { step: f.step, sequence: f.sequence, ids: f.ids, jobs: f.jobs, numbers: f.numbers.slice(0, 5), last: U.iso(this.gdtOf(f.lastMs)) };
            changed = true;
        }
        var self = this, mine = function (x, o) { var jb = x.d.jobs[x.p.job]; return jb && !jb.lab && jb.names[x.p.step] === o.step && jb.sequence === o.sequence ? jb : null; };
        for (var k in open) {
            if (!open.hasOwnProperty(k) || cur[k]) continue;
            var o = open[k], lastMs = U.msOfIso(o.last);
            if (!o.ids || !o.ids.length || !lastMs) { delete open[k]; changed = true; continue; }
            var df = this.failedSteps(this.gdtOf(lastMs + 1000), 50, 'failed', o.ids);
            for (var a = 0; a < df.fails.length; a++) if (mine({ d: df, p: df.fails[a] }, o) && df.fails[a].at > lastMs) lastMs = df.fails[a].at;
            if (lastMs !== U.msOfIso(o.last)) { o.last = U.iso(this.gdtOf(lastMs)); changed = true; }
            var dp = this.failedSteps(this.gdtOf(lastMs + 1000), 200, 'succeeded', o.ids), seen = {}, passed = [];
            for (var b = dp.fails.length - 1; b >= 0; b--) {
                var jb = mine({ d: dp, p: dp.fails[b] }, o);
                if (!jb || seen[jb.number] || dp.fails[b].at <= lastMs) continue;
                seen[jb.number] = true;
                passed.push(jb.number);
            }
            if (passed.length >= 2) {
                self.proofs['stepfail:' + k] = 'proven fixed by ' + passed[0] + ' and ' + passed[1] + ', which passed the step after its last failure';
                delete open[k];
                changed = true;
                continue;
            }
            out.push({ key: k, step: o.step, sequence: o.sequence, jobs: o.jobs, numbers: o.numbers, passed: passed });
        }
        if (changed) this.setState(this.STEP_OPEN, open);
        return out;
    },
    gdtOf: function (ms) { var g = new GlideDateTime(); g.setNumericValue(ms); return g; },
    // (75b) Why a red or yellow check that is no longer listed has cleared, for the alert log (a proof from the check itself first).
    clearedProof: function (key) {
        if (this.proofs && this.proofs[key]) return this.proofs[key];
        var kind = String(key).split(':')[0];
        return { sync: '2 good reads in a row from Azure', quiet: 'every quiet job reported again or was closed', engine: 'an engine is Current again',
            stick: 'a USB stick is given to technicians', pinretired: 'no version is pinned to a retired build now' }[kind] || 'the 5-minute check no longer finds the problem';
    },
    // Failed step events since a time (a GlideDateTime or its value; null for all time), newest first, with each job, task sequence
    // and version read in batches of 150, never one query per job. Shared by the Failing Step alert and Insights, Errors.
    // { fails: [{ job, step (the step id, lower case), message, at (ms) }], jobs: { jobId: { id, number, serial, device, state, lab,
    //   sequence, version, maker, model, sku, names (step id to the name in the job's plan), order (step id to its place, from 1) } } }.
    // lab: a lab job, a lab task sequence, or a NIMTEST, NIMCONTRACT or NIMPATH serial. Server events and events with no step are
    // left out. limit: the most events read (default 1000).
    // status 'succeeded' reads passes instead (autoResolve), each with carried: true when the step carried on past a refusal.
    // steps: only these step ids (autoResolve reads passes of the open groups' steps only).
    failedSteps: function (since, limit, status, steps) {
        var U = IntuneImagingUtil, T = U.TABLES, fails = [], ids = [], jobs = {}, seqs = {}, vers = {}, seqIds = [], verIds = [];
        var ev = new GlideRecord(T.event);
        ev.addQuery('u_status', status || 'failed');
        if (steps && steps.length) ev.addQuery('u_step', 'IN', steps.join(','));
        if (since) ev.addQuery('sys_created_on', '>=', since);
        ev.addQuery('u_phase', '!=', 'server');
        ev.addNotNullQuery('u_step');
        ev.addNotNullQuery('u_job');
        ev.orderByDesc('sys_created_on');
        ev.setLimit(limit || 1000);
        ev.query();
        while (ev.next()) {
            var jid = String(ev.getValue('u_job'));
            if (!jobs.hasOwnProperty(jid)) { jobs[jid] = null; ids.push(jid); }
            fails.push({ job: jid, step: String(ev.getValue('u_step')).toLowerCase(), message: String(ev.getValue('u_message') || ''), at: U.msOf(ev.getValue('sys_created_on')),
                carried: status === 'succeeded' && String(ev.getValue('u_data') || '').replace(/ /g, '').indexOf('"carriedOn":true') >= 0 });
        }
        for (var c = 0; c < ids.length; c += 150) {
            var j = new GlideRecord(T.job);
            j.addQuery('sys_id', 'IN', ids.slice(c, c + 150).join(','));
            j.query();
            while (j.next()) {
                var names = {}, order = {}, snap = U.parseJson(j.getValue('u_plan_snapshot'), null), list = snap && U.isArray(snap.steps) ? snap.steps : [];
                for (var s = 0; s < list.length; s++) if (list[s] && list[s].id) { var sid = String(list[s].id).toLowerCase(); names[sid] = String(list[s].name || ''); order[sid] = s + 1; }
                var facts = U.parseJson(j.getValue('u_facts'), {}) || {}, sq = String(j.getValue('u_sequence') || ''), vr = String(j.getValue('u_sequence_version') || '');
                if (sq && !seqs.hasOwnProperty(sq)) { seqs[sq] = null; seqIds.push(sq); }
                if (vr && !vers.hasOwnProperty(vr)) { vers[vr] = null; verIds.push(vr); }
                jobs[j.getUniqueValue()] = { id: j.getUniqueValue(), number: String(j.getValue('u_number') || ''), serial: String(j.getValue('u_serial') || '').toUpperCase(),
                    device: String(j.getValue('u_device_name') || ''), state: String(j.getValue('u_state') || ''), seqId: sq, verId: vr,
                    lab: this.flag(j.getValue('u_lab')) || /^NIM(TEST|CONTRACT|PATH)/i.test(String(j.getValue('u_serial') || '')),
                    maker: String(j.getValue('u_manufacturer') || facts.manufacturer || ''), model: String(j.getValue('u_model') || facts.model || ''),
                    sku: String(facts.sku || ''), engine: String(j.getValue('u_engine_version') || ''), names: names, order: order, sequence: '', version: null };
            }
        }
        for (var q = 0; q < seqIds.length; q += 150) {
            var sr = new GlideRecord(T.sequence);
            sr.addQuery('sys_id', 'IN', seqIds.slice(q, q + 150).join(','));
            sr.query();
            while (sr.next()) seqs[sr.getUniqueValue()] = { name: String(sr.getValue('u_name') || ''), lab: this.flag(sr.getValue('u_lab')) };
        }
        for (var v = 0; v < verIds.length; v += 150) {
            var vg = new GlideRecord(T.version);
            vg.addQuery('sys_id', 'IN', verIds.slice(v, v + 150).join(','));
            vg.query();
            while (vg.next()) vers[vg.getUniqueValue()] = parseInt(vg.getValue('u_version'), 10) || null;
        }
        for (var k in jobs) {
            if (!jobs.hasOwnProperty(k) || !jobs[k]) continue;
            var jb = jobs[k], sqr = seqs[jb.seqId];
            if (sqr) { jb.sequence = sqr.name; if (sqr.lab) jb.lab = true; }
            jb.version = vers[jb.verId] || null;
            delete jb.seqId;
            delete jb.verId;
        }
        return { fails: fails, jobs: jobs };
    },
    flag: function (v) { return v === true || String(v) === '1' || String(v) === 'true'; },
    relName: function (rel) { return /^W10 /i.test(rel) ? '10 ' + rel.slice(4) : '11 ' + rel; },
    isoMs: function (s) {
        if (!s) return 0;
        var t = Date.parse(String(s));
        return isNaN(t) ? IntuneImagingUtil.msOf(String(s).slice(0, 19).replace('T', ' ')) : t;
    },
    ago: function (mins) {
        if (mins === null || isNaN(mins)) return 'never';
        if (mins < 2) return 'just now';
        if (mins < 60) return mins + ' min ago';
        if (mins < 2880) return Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min ago';
        return Math.floor(mins / 1440) + ' days ago';
    },
    day: function (iso) {
        var t = this.isoMs(iso);
        if (!t) return '';
        var g = new GlideDateTime();
        g.setNumericValue(t);
        return String(g.getDate().getByFormat('MMM d, yyyy'));
    },
    when: function (iso) {
        var t = this.isoMs(iso);
        if (!t) return 'never';
        var g = new GlideDateTime();
        g.setNumericValue(t);
        return String(g.getDisplayValue());
    },
    getState: function (name) {
        return IntuneImagingUtil.parseJson(IntuneImagingUtil.get(this.settings, name), null);
    },
    setState: function (name, obj) {
        var U = IntuneImagingUtil, text = JSON.stringify(obj);
        if (text.length > 4000) text = JSON.stringify(U.isArray(obj) ? obj.slice(0, Math.max(1, Math.floor(obj.length / 2))) : {});
        var s = new GlideRecord(U.TABLES.setting);
        if (!s.get('u_name', name)) {
            s.initialize();
            s.setValue('u_name', name);
            s.setValue('u_type', 'json');
            s.setValue('u_description', 'Kept by Imaging > Status. Not a setting to change by hand.');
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

    type: 'IntuneImagingStatus'
};
