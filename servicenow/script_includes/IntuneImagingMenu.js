/**
 * Nimbus boot menu and tech PINs (contract draft 4, docs/11-boot-menu.md). A boot image that says
 * hello with ui 2 gets, instead of a bare claim code:
 * - status menu: with Always Ask for a Tech Code off, the caller's address is an office address (nimbus.hello.assigned_sources)
 *   or the device shows the office domain (DNS suffix and a domain controller answering, IntuneImagingNaming.networkCheck), or it
 *   is a lab serial where the lab is on (dev). The technician picks a task sequence on the device;
 * - status code: anywhere else, when tech codes are on. A technician's tech code (six digits from My Tech Code,
 *   5 minutes, one device; no user ID) opens the same menu for this claim code only. The older user ID and PIN
 *   path still answers for boot images built before contract draft 5.
 * The claim code stays open on both screens, so a technician can still claim it in ServiceNow;
 * whichever starts first wins. ServiceNow builds the menu, computes the name and checks every
 * Start (sequence on the menu, site, site scope, name in use). PINs are stored as HMAC-SHA256 with
 * the claim pepper on a u_intune_img_access row of kind pin; never a PIN, never logged.
 * Personal tech codes (contract draft 6): 10 digits made by ServiceNow, one u_intune_img_access row of kind techcode per
 * technician (kind vendor for a vendor or contractor an admin adds), reusable on any device until it expires
 * (nimbus.techcode.expire_days after it was made). The row keeps a keyed hash (to find it at the device) and a copy
 * encrypted with a key derived from the claim pepper (Show My Code, owner only); the code itself is never logged.
 * Phone scan (contract draft 7): the phone app, signed in as a technician, scans the claim code (tech/claims/{code}/unlock); the claim
 * keeps u_menu_source scan and u_menu_user, and the claim poll answers status menu to boot images that said hello with ui 3 or later.
 * Device handlers (menuPin, menuGet, menuStart) run as guest and trust only the claim token.
 * Source of truth: servicenow/script_includes/IntuneImagingMenu.js.
 */
var IntuneImagingMenu = Class.create();
IntuneImagingMenu.prototype = {
    initialize: function (ctx, processor) {
        this.p = processor || new IntuneImagingProcessor(ctx);
        this.ctx = this.p.ctx;
        this.settings = this.p.settings;
    },

    on: function (name, dflt) {
        var v = IntuneImagingUtil.get(this.settings, name);
        return v === '' ? dflt : /^(true|yes|1)$/i.test(v);
    },
    maxTries: function () { return IntuneImagingUtil.getInt(this.settings, 'nimbus.pin.max_tries', 3, 10); },
    // Tech codes: valid this many minutes, and at most this many wrong codes on the whole instance per 15 minutes.
    CODE_MINUTES: 5,
    CODE_BUDGET: 20,
    CODE_FAILS: 'nimbus.state.code_failures',
    CODE_LOCKS: 'nimbus.state.code_locks',
    GLOBAL_CODE: 'nimbus.state.global_code',
    // Wrong codes from one device (by serial) before it is locked, and for how long.
    DEVICE_TRIES: 5,
    DEVICE_LOCK_MS: 900000,

    // ================= hello (called by IntuneImagingProcessor.hello for ui 2) =================
    helloAnswer: function (out, claimId, serial, source) {
        var U = IntuneImagingUtil;
        if (!out || !out.body || out.body.status !== 'claim' || !claimId) return out;
        var c = new GlideRecord(U.TABLES.claim);
        if (!c.get(claimId)) return out;
        // The network check (IntuneImagingNaming.networkCheck): office or not from the device's own network (domain DNS suffix and
        // domain controller, else a site's subnets), never from the public address. It names the network on the device screen
        // (out.body.network.label) and goes to the system log, so "Not an office network" can always be explained.
        var check = this.networkCheck(c, source);
        if (!this.on('nimbus.menu.enabled', true)) return this.withNetwork(out, check, serial, false);
        var lab = this.p.isLab(serial);
        // SECURITY: the code-free menu (only with Always Ask for a Tech Code off) opens for a listed office address (Settings, Office
        // Network Addresses: the address ServiceNow sees, which a device cannot choose). The device's own network evidence (a site's
        // subnet, the domain's DNS suffix, a domain controller answering) only labels, names and logs: a hand-made hello can claim it.
        // names and logs.
        var office = U.ipInList(source, U.get(this.settings, 'nimbus.hello.assigned_sources'));
        // Lab serials get the menu at once, unless the lab tests the tech code screen (nimbus.lab.code_test, dev only).
        var labMenu = lab && !this.on('nimbus.lab.code_test', false);
        // With "Always ask for a tech code" on, the office network no longer opens the menu by itself: a stick found in a drawer
        // cannot image anything without a technician's code or the global tech password.
        var always = this.on('nimbus.menu.always_code', true);
        if ((office && !always) || labMenu) {
            c.setValue('u_menu_source', office ? 'office' : 'lab');
            c.update();
            out.body.status = 'menu';
            out.body.menu = this.menu(c, null);
        } else if (always || this.on('nimbus.menu.pin_enabled', true)) {
            out.body.status = 'code';
            // length: the 5-minute code, as older boot images read it. personalLength: a technician's own code (draft 6).
            out.body.techCode = { length: 6, personalLength: this.TC_LENGTH, maxLength: 12, minutes: this.CODE_MINUTES };
        }
        return this.withNetwork(out, check, serial, labMenu && !office);
    },
    // The claim's network check: its device facts from the hello, and the public address (named in the sentence only).
    networkCheck: function (c, source) {
        var U = IntuneImagingUtil;
        return IntuneImagingNaming.networkCheck(String(source || c.getValue('u_source_ip') || ''), U.parseJson(c.getValue('u_facts'), {}) || {},
            { domain: U.get(this.settings, 'nimbus.domain.name') });
    },
    // out.body.network: { office, by, site, label }, label being what the device screen prints, e.g. "Office network (NYC), tech
    // code required" or "Not an office network". The decision goes to the system log in one sentence.
    withNetwork: function (out, check, serial, labDevice) {
        var status = out.body.status;
        var label = labDevice ? 'Lab device' : check.office ? 'Office network' + (check.site ? ' (' + check.site + ')' : '') + (status === 'code' ? ', tech code required' : '') :
            'Not an office network';
        out.body.network = { office: check.office, by: check.by, site: check.site || null, label: label };
        gs.info('Nimbus hello, serial ' + serial + ': ' + check.text + ' The device shows ' +
            (status === 'menu' ? 'the device menu' : status === 'code' ? 'the tech code screen' : 'its claim code') + ' (' + label + ').');
        return out;
    },

    // ================= device endpoints (guest, claim token) =================

    // POST /v1/boot/pin/{code} { techCode } (or, from older boot images, { user, pin })
    menuPin: function () {
        var U = IntuneImagingUtil;
        var c = this.authClaim();
        if (!this.on('nimbus.menu.enabled', true) || !(this.on('nimbus.menu.pin_enabled', true) || this.on('nimbus.menu.always_code', true))) U.fail(403, 'forbidden', 'Tech codes are turned off; claim this device in ServiceNow');
        var b = this.p.jsonBody();
        if (b.techCode !== undefined) return this.menuCode(c, b);
        var userName = this.p.str(b.user, 100, 'user'), pin = this.p.str(b.pin, 20, 'pin');
        var max = this.maxTries();
        var claimFails = parseInt(c.getValue('u_pin_failures'), 10) || 0;
        if (claimFails >= max) this.burn(c);
        var user = null;
        if (userName) {
            var u = new GlideRecord('sys_user');
            u.addQuery('user_name', userName);
            u.addQuery('active', true);
            u.setLimit(1);
            u.query();
            if (u.next()) user = u;
        }
        var row = user ? this.pinRow(user.getUniqueValue()) : null;
        if (row && !U.isPast(row.getValue('u_pin_locked_until'))) {
            var wait = Math.max(60, Math.round((U.msOf(row.getValue('u_pin_locked_until')) - U.nowMs()) / 1000));
            U.fail(429, 'locked', 'Too many wrong PINs for this user; try again in ' + Math.ceil(wait / 60) + ' minutes', { 'Retry-After': String(wait) });
        }
        var ok = !!(user && row && row.getValue('u_pin_hash') && /^\d{6,8}$/.test(pin) && U.isTechnician(user.getUniqueValue()) &&
            U.safeEqual(this.pinHash(user.getUniqueValue(), pin), row.getValue('u_pin_hash')));
        if (!ok) {
            c.setValue('u_pin_failures', claimFails + 1);
            c.update();
            if (row) {
                var rf = (parseInt(row.getValue('u_pin_failures'), 10) || 0) + 1;
                row.setValue('u_pin_failures', rf);
                if (rf >= max) {
                    row.setValue('u_pin_locked_until', U.later(U.getInt(this.settings, 'nimbus.pin.lock_minutes', 5, 1440) * 60).getValue());
                    row.setValue('u_pin_failures', 0);
                }
                row.update();
            }
            if (claimFails + 1 >= max) this.burn(c);
            U.fail(401, 'bad_pin', 'Wrong user ID or PIN', null, { triesLeft: max - claimFails - 1 });
        }
        row.setValue('u_pin_failures', 0);
        row.setValue('u_pin_used_on', new GlideDateTime().getValue());
        row.update();
        c.setValue('u_menu_user', user.getUniqueValue());
        // Its own source (not the 5-minute code's 'pin'), so the job records that a user ID and PIN opened the menu.
        c.setValue('u_menu_source', 'userpin');
        c.update();
        return { status: 200, body: { status: 'menu', menu: this.menu(c, user.getUniqueValue()) } };
    },

    // A tech code: six digits from My Tech Code, good for 5 minutes on one device. No user ID: the code says who it is.
    // Wrong codes count on the claim (burned after the tries) and on the whole instance (paused after CODE_BUDGET in 15 minutes).
    menuCode: function (c, b) {
        var U = IntuneImagingUtil, max = this.maxTries();
        var code = this.p.str(b.techCode, 12, 'techCode').replace(/\s+/g, '');
        var claimFails = parseInt(c.getValue('u_pin_failures'), 10) || 0;
        if (claimFails >= max) this.burn(c);
        var st = new IntuneImagingStatus(), budget = st.getState(this.CODE_FAILS) || {}, now = U.nowMs();
        if (!budget.since || now - budget.since > 900000) budget = { since: now, n: 0 };
        if (budget.n >= this.CODE_BUDGET) {
            U.fail(429, 'locked', 'Tech codes are paused for a few minutes after many wrong tries; claim this device in ServiceNow instead',
                { 'Retry-After': String(Math.max(60, Math.round((budget.since + 900000 - now) / 1000))) });
        }
        var serial = String(c.getValue('u_serial') || '').toUpperCase(), locks = st.getState(this.CODE_LOCKS) || {}, lk = locks[serial];
        if (lk && lk.until && now < lk.until) {
            var left = Math.round((lk.until - now) / 1000);
            U.fail(429, 'locked', 'Too many wrong tech codes on this device. Try again in ' + Math.ceil(left / 60) + ' minutes, or claim it in ServiceNow.', { 'Retry-After': String(Math.max(60, left)) });
        }
        // The global tech password (Settings, Access): one code every technician knows, changed in ServiceNow without new sticks.
        var glob = st.getState(this.GLOBAL_CODE) || {};
        if (glob.hash && /^\d{6,12}$/.test(code) && U.safeEqual(this.globalHash(code), glob.hash)) {
            if (lk) { delete locks[serial]; st.setState(this.CODE_LOCKS, locks); }
            c.setValue('u_menu_user', '');
            c.setValue('u_menu_source', 'global');
            c.update();
            return { status: 200, body: { status: 'menu', menu: this.menu(c, null) } };
        }
        var row = /^\d{6}$/.test(code) ? this.codeRow(code) : null;
        // A personal or vendor code (10 digits). Only a right code that has expired gets "expired"; a code that was replaced,
        // reset or turned off, or whose owner lost the Technician role, is a wrong code like any other.
        var tc = !row ? this.tcFind(code) : null, chk = tc ? this.tcCheck(tc) : null;
        if (chk && chk.expired) {
            gs.info('Nimbus tech code of ' + chk.who.name + ' refused at device ' + serial + ': it expired ' + chk.expiredOn + '.');
            U.fail(401, 'expired', chk.expiredText, null, { expiredOn: chk.expiredOn, expiredAt: chk.expiredAt, kind: chk.who.kind });
        }
        if (!row && !(chk && chk.ok)) {
            c.setValue('u_pin_failures', claimFails + 1);
            c.update();
            budget.n++;
            st.setState(this.CODE_FAILS, budget);
            this.deviceMiss(st, locks, serial, now, c);
            if (claimFails + 1 >= max) this.burn(c);
            U.fail(401, 'bad_code', 'That tech code is wrong or has expired', null, { triesLeft: max - claimFails - 1 });
        }
        if (lk) { delete locks[serial]; st.setState(this.CODE_LOCKS, locks); }
        if (chk) {
            // Reusable: the code stays as it is. The claim remembers the row and when its code was made, so New Code, Reset or
            // Turn Off in ServiceNow stops this device's menu too (menuAccess).
            c.setValue('u_menu_user', chk.who.uid || '');
            c.setValue('u_menu_source', chk.who.kind === 'vendor' ? 'vendor' : 'techcode');
            c.setValue('u_menu_code', tc.getUniqueValue());
            c.setValue('u_menu_code_made', tc.getValue('u_code_made'));
            c.setValue('u_pin_failures', 0);
            c.update();
            gs.info('Nimbus tech code of ' + chk.who.name + ' accepted at device ' + serial + '.');
            return { status: 200, body: { status: 'menu', menu: this.menu(c, chk.who.uid || null, false, chk.who), techCode: this.tcDeviceInfo(tc, chk) } };
        }
        var uid = String(row.getValue('u_user'));
        // One device: the code is gone once used.
        row.setValue('u_pin_hash', '');
        row.setValue('u_pin_used_on', new GlideDateTime().getValue());
        row.update();
        c.setValue('u_menu_user', uid);
        c.setValue('u_menu_source', 'pin');
        c.update();
        return { status: 200, body: { status: 'menu', menu: this.menu(c, uid) } };
    },

    // One more wrong code from this device: the fifth in 15 minutes locks it for 15 minutes, with an alert.
    deviceMiss: function (st, locks, serial, now, c) {
        var U = IntuneImagingUtil, lk = locks[serial];
        if (!lk || now - lk.since > this.DEVICE_LOCK_MS) lk = { since: now, n: 0 };
        lk.n++;
        if (lk.n >= this.DEVICE_TRIES) {
            lk.until = now + this.DEVICE_LOCK_MS;
            var ip = String(c.getValue('u_source_ip') || c.getValue('u_ip') || this.ctx.clientIp || '');
            var entry = { at: U.iso(new GlideDateTime()), state: 'warn', text: ('Device ' + serial + ' locked for 15 minutes after ' + lk.n + ' wrong tech codes' + (ip ? ' (from ' + ip + ')' : '') + '. If nobody on your team was trying, someone may have a Nimbus stick.').slice(0, 220) };
            var log = st.getState(st.ALERTS) || [];
            log.unshift(entry);
            st.setState(st.ALERTS, log.slice(0, 15));
            try { st.notify([entry]); } catch (e) { gs.warn('Nimbus lock alert not sent: ' + e); }
        }
        locks[serial] = lk;
        for (var k in locks) if (locks.hasOwnProperty(k) && now - locks[k].since > 2 * this.DEVICE_LOCK_MS && (!locks[k].until || now > locks[k].until)) delete locks[k];
        st.setState(this.CODE_LOCKS, locks);
    },
    // A tech code typed on a job's Needs Attention screen (deviceControl): the global tech password, a fresh 5-minute code
    // (used up) or a personal or vendor code (reusable, its use recorded), with the same device lock and overall budget as the
    // menu. command: retry, skip or cancel, for the code's list of uses. Returns { uid, label, kind, codeId }.
    jobCode: function (job, code, command) {
        var U = IntuneImagingUtil;
        code = String(code || '').replace(/\s+/g, '');
        var st = new IntuneImagingStatus(), budget = st.getState(this.CODE_FAILS) || {}, now = U.nowMs();
        if (!budget.since || now - budget.since > 900000) budget = { since: now, n: 0 };
        if (budget.n >= this.CODE_BUDGET) U.fail(429, 'locked', 'Tech codes are paused for a few minutes after many wrong tries. Use the job page in ServiceNow instead.');
        var serial = String(job.getValue('u_serial') || '').toUpperCase(), locks = st.getState(this.CODE_LOCKS) || {}, lk = locks[serial];
        if (lk && lk.until && now < lk.until) U.fail(429, 'locked', 'Too many wrong tech codes on this device. Try again in ' + Math.ceil((lk.until - now) / 60000) + ' minutes, or use the job page in ServiceNow.');
        var glob = st.getState(this.GLOBAL_CODE) || {};
        if (glob.hash && /^\d{6,12}$/.test(code) && U.safeEqual(this.globalHash(code), glob.hash)) {
            if (lk) { delete locks[serial]; st.setState(this.CODE_LOCKS, locks); }
            return { uid: '', label: 'a technician (global tech password)', kind: 'global' };
        }
        var row = /^\d{6}$/.test(code) ? this.codeRow(code) : null;
        var tc = !row ? this.tcFind(code) : null, chk = tc ? this.tcCheck(tc) : null;
        if (chk && chk.expired) U.fail(403, 'expired', chk.expiredText, null, { expiredOn: chk.expiredOn, expiredAt: chk.expiredAt, kind: chk.who.kind });
        if (!row && !(chk && chk.ok)) {
            budget.n++;
            st.setState(this.CODE_FAILS, budget);
            this.deviceMiss(st, locks, serial, now, job);
            U.fail(403, 'bad_code', 'That tech code is wrong or has expired');
        }
        if (lk) { delete locks[serial]; st.setState(this.CODE_LOCKS, locks); }
        if (chk) {
            // Site scope, as at Start: a technician limited to some sites only touches jobs at those sites. A vendor code covers
            // every site, like a technician with no site scope.
            var site = String(job.getValue('u_site_code') || '').toUpperCase();
            if (chk.who.kind === 'vendor') {
                // Only the task sequences an admin gave the code, when they picked any (as on the device menu).
                if (chk.who.sequences && chk.who.sequences.indexOf(String(job.getValue('u_sequence') || '')) < 0) U.fail(403, 'not_allowed', 'This tech code does not cover the task sequence of this job. Use the job page in ServiceNow instead.');
            } else this.p.checkSiteAccess(site, chk.who.uid);
            this.tcUse(tc.getUniqueValue(), job, command === 'skip' ? 'skip' : command === 'cancel' ? 'cancel' : 'retry');
            return { uid: chk.who.uid || '', label: chk.who.label, kind: chk.who.kind, codeId: tc.getUniqueValue() };
        }
        row.setValue('u_pin_hash', '');
        row.setValue('u_pin_used_on', new GlideDateTime().getValue());
        row.update();
        return { uid: String(row.getValue('u_user')), label: String(row.u_user.getDisplayValue() || 'a technician'), kind: 'five_minute' };
    },
    // Mass imaging at a bench: the last site and sequence this tech started (or, with the global password or on the office
    // network, the last ones started from this bench's address), kept 4 hours, so the next device is Enter, Enter.
    BENCH: 'nimbus.state.bench',
    benchKey: function (techUid) {
        // A vendor or contractor has no sys_user: their bench memory is keyed to their code row ('v:' + row id).
        if (techUid && /^v:[0-9a-f]{32}$/.test(String(techUid))) return String(techUid);
        if (techUid) return 'u:' + techUid;
        return this.ctx && this.ctx.clientIp ? 'ip:' + this.ctx.clientIp : '';
    },
    benchGet: function (techUid) {
        var key = this.benchKey(techUid), all = key ? new IntuneImagingStatus().getState(this.BENCH) || {} : {}, b = all[key];
        return b && IntuneImagingUtil.nowMs() - b.at < 4 * 3600000 ? b : null;
    },
    benchSet: function (techUid, site, sequenceId) {
        var key = this.benchKey(techUid);
        if (!key) return;
        var st = new IntuneImagingStatus(), all = st.getState(this.BENCH) || {}, now = IntuneImagingUtil.nowMs(), keep = {}, n = 0;
        all[key] = { site: site, sequenceId: sequenceId, at: now };
        var keys = Object.keys(all).sort(function (x, y) { return all[y].at - all[x].at; });
        for (var i = 0; i < keys.length && n < 30; i++) if (now - all[keys[i]].at < 4 * 3600000) { keep[keys[i]] = all[keys[i]]; n++; }
        st.setState(this.BENCH, keep);
    },
    globalHash: function (code) {
        var U = IntuneImagingUtil, pepper = U.pepper();
        if (!pepper) U.fail(409, 'not_configured', 'Tech codes need the server key');
        return U.sha256(String(new GlideCertificateEncryption().generateMac(pepper, 'HmacSHA256', 'global:' + code)));
    },

    // A typed site Sites does not have yet: the job says so, and the admins hear once per code (IntuneImagingNaming.noteNewSite).
    newSiteEvent: function (job, code, who) {
        var by = who.uid ? who.label : who.kind === 'office' ? 'a technician on the office network' : who.kind === 'lab' ? 'a technician on the lab device menu' :
            who.kind === 'global' ? 'a technician with the global tech password' : 'a technician';
        this.p.newSiteEvent(job, code, by);
    },

    // GET /v1/boot/menu/{code}
    menuGet: function () {
        var c = this.authClaim();
        var who = this.menuAccess(c);
        return { status: 200, body: { status: 'menu', menu: this.menu(c, who.uid, false, who.code ? who : null), techCode: who.kind === 'scan' ? { name: who.name, kind: 'scan' } : undefined } };
    },

    // POST /v1/boot/menu/{code}/start { sequenceId, site, owner, ticket, name }. name: a virtual machine only (naming.nameEditable);
    // a physical device's name always follows the rule, so a name it sends is ignored.
    menuStart: function () {
        var U = IntuneImagingUtil, N = IntuneImagingNaming, p = this.p;
        var c = this.authClaim();
        var who = this.menuAccess(c);
        var b = p.jsonBody();
        var serial = String(c.getValue('u_serial'));
        var facts = U.parseJson(c.getValue('u_facts'), {});
        var lab = p.isLab(serial);
        var menu = this.menu(c, who.uid, false, who.code ? who : null);
        // (70) { scheduledJob: "<its number>" } instead of sequenceId: start the job scheduled for this device, with its own sequence,
        // site, owner, ticket and software (a wipe still needs confirmSerial). It must still be the serial's waiting job.
        var schedNo = typeof b.scheduledJob === 'string' ? p.str(b.scheduledJob, 40, 'scheduledJob') : '', sj = menu.scheduledJob;
        if (schedNo) {
            if (!sj || sj.number !== schedNo) U.fail(409, 'scheduled_job_gone', 'That scheduled job is no longer waiting for this device. Pick a task sequence from the menu.');
            if (!sj.startable) U.fail(403, 'not_allowed', sj.why || 'This tech code cannot start that scheduled job.');
            b.sequenceId = sj.sequenceId;
            if (!b.site && sj.site) b.site = sj.site;
        }
        var seqId = p.str(b.sequenceId, 32, 'sequenceId');
        var allowed = !!schedNo;
        for (var i = 0; i < menu.sequences.length; i++) if (menu.sequences[i].id === seqId) allowed = true;
        if (!allowed) U.fail(403, 'not_allowed', 'That task sequence is not on this device\'s menu');
        var sequence = p.findSequence(seqId);
        var version = p.planner.versionFor(sequence, lab);
        var wipe = p.confirmWipe(version, serial, b);
        // (58g) An open job on this serial (start screens that know about it send replace: false first): answered with existingJob
        // instead of starting, so the device can ask Start over with your new choice?; replace: true cancels it and starts. A job that
        // is imaging somewhere else right now is never replaced (409). Without replace (older start screens) nothing changes.
        // (64g) replace: true ends every open job of the serial, each with its own line; existingJob names the newest (alsoOpen the rest).
        var openOld = b.replace === true || b.replace === false ? p.openJobsCheck(serial, null) : null;
        if (openOld && b.replace !== true) return { status: 200, body: { status: 'existingJob', existingJob: openOld.info } };
        // A job set up in advance for this serial (a serial assignment still waiting, for example refused at hello because the
        // device was not on an office address). The tech is at the device, so the same sequence starts that job, keeping its
        // software, owner, keep-files choice and ticket. Another sequence replaces it, but its software choice comes along
        // (never into a wipe).
        var waiting = p.findAssignment(serial);
        var wj = waiting && String(waiting.job.getValue('u_sequence')) === seqId ? waiting.job : null;
        // (70) Another sequence than the scheduled job's: a start screen that knows about open jobs (replace: false) gets the
        // existingJob card for the scheduled job first; Start Over (replace: true) starts the new pick and carries the scheduled
        // job's site, owner, ticket and software into it (so the name stays the same), and the scheduled job ends as replaced.
        var wsrc = wj || (waiting ? waiting.job : null);
        if (waiting && !wj && b.replace === false) {
            var info = p.existingJobOf(waiting.job);
            info.alsoOpen = [];
            info.scheduled = true;
            return { status: 200, body: { status: 'existingJob', existingJob: info } };
        }
        var variables = wj ? U.parseJson(wj.getValue('u_variables'), {}) || {} : {};
        var owner = p.findUser(b.owner) || (wsrc && wsrc.getValue('u_owner') ? String(wsrc.getValue('u_owner')) : null);
        var keep = b.keepUserData === true || variables.KeepUserData === true;
        // Keep the user's files: only when the device goes back to its last user, who becomes the owner.
        if (keep) {
            var lastUser = N.lastOwner(serial);
            if (!lastUser) U.fail(409, 'no_user_files', 'No earlier user is known for this device, so there are no files to keep');
            if (owner && owner !== lastUser.id) U.fail(409, 'owner_changed', 'Keeping the user\'s files only works when the device goes back to the same person');
            owner = lastUser.id;
            variables.KeepUserData = true;
        }
        // A technician may type a site Sites does not have yet (a new office); a vendor picks one of the sites in Sites (their
        // code covers all of them). A site-scoped technician stays inside their sites, typed or not.
        var wsite = wsrc ? String(wsrc.getValue('u_site_code') || '').toUpperCase() : '';
        var site = N.resolveSite({ code: p.str(b.site, 10, 'site') || (wsite && wsite !== 'UNK' ? wsite : ''), owner: owner, ip: facts.network && facts.network.ip, serial: serial, office: N.officeOf(c), lab: lab,
            allowNew: who.kind !== 'vendor' });
        if (!site) U.fail(409, 'site_required', 'Pick the site before Start');
        if (who.uid) p.checkSiteAccess(site.code, who.uid);
        var typed = N.isVirtualMachine(facts) && typeof b.name === 'string' ? N.typedVmName(b.name) : '';
        if (!typed) N.checkLength(site.code, serial);
        var name = typed || N.buildName(site.code, N.chassisLetter(facts.chassisTypes), serial);
        var inUse = N.nameInUse(name, serial);
        if (inUse) U.fail(409, 'name_in_use', name + ' is already used in ' + inUse);
        var ticket = p.str(b.ticket, 40, 'ticket');
        if (ticket && !/^[A-Za-z]{2,8}\d{4,12}$/.test(ticket)) U.fail(400, 'bad_request', 'The ticket should look like INC0012345');
        if (!ticket && wsrc) ticket = String(wsrc.getValue('u_ticket') || '');
        // A vendor's name, company and the admin who issued their code are saved with the job, so a later New Code by another
        // admin never changes who this job says started it (startedByText).
        // A phone scan keeps the technician's name too: a job set up in advance keeps the person who set it up as its requester.
        var startedBy = who.kind === 'vendor' ? { name: who.name, company: who.company || '', issuedBy: who.issuedBy || '' } : who.kind === 'scan' ? { name: who.name } : null, job, carried = null;
        if (wj) {
            // Hand over the waiting job itself, with the site the tech picked, and record who started it.
            job = wj;
            waiting.assignment.setValue('u_state', 'used');
            waiting.assignment.update();
            job.setValue('u_site_code', site.code);
            job.setValue('u_device_name', name);
            if (owner) job.setValue('u_owner', owner);
            job.setValue('u_ticket', ticket.toUpperCase());
            job.setValue('u_variables', JSON.stringify(variables));
            job.setValue('u_countdown_seconds', 0);
            job.setValue('u_claim', c.getUniqueValue());
            if (who.kind) job.setValue('u_started_with', who.kind);
            if (who.code) job.setValue('u_tech_code', who.code);
            if (startedBy) job.setValue('u_started_by', JSON.stringify(startedBy));
            job.update();
        } else {
            carried = p.carrySoftware(waiting ? waiting.job : null, wipe);
            job = p.newJob({ serial: serial, sequence: sequence, version: version, source: 'menu', site: site.code, owner: owner,
                ticket: ticket.toUpperCase(), variables: variables, countdown: 0, deviceName: name, lab: lab, claim: c.getUniqueValue(), requestedBy: who.uid || '',
                startedWith: who.kind || '', techCode: who.code || '', startedBy: startedBy, software: carried });
        }
        // (70) The scheduled job, when another sequence was picked: ended as replaced by this one, with a line on both timelines.
        if (waiting && !wj) { try { p.replaceOpenJob(waiting.job, job, who.label); } catch (re) { gs.warn('Nimbus: scheduled job not marked replaced: ' + re); } }
        c.setValue('u_state', 'claimed');
        if (who.uid) c.setValue('u_claimed_by', who.uid);
        c.setValue('u_claimed_on', new GlideDateTime().getValue());
        c.setValue('u_job', job.getUniqueValue());
        c.update();
        p.cancelAssignments(serial, 'Replaced by a start from the device menu');
        try { this.benchSet(who.bench || who.uid, site.code, seqId); } catch (eb) { gs.warn('Nimbus: bench memory not saved: ' + eb); }
        // Every job started with a personal or vendor code goes on that code's list of uses (My Tech Code, Settings, Access).
        if (who.code) { try { this.tcUse(who.code, job, 'menu'); } catch (eu) { gs.warn('Nimbus: tech code use not recorded: ' + eu); } }
        if (!wj) p.serverEvent(job, 'Started from the device menu by ' + who.label + (who.code ? ' with their tech code' + (who.issuedBy ? ', issued by ' + who.issuedBy : '') : '') + (who.kind === 'scan' ? ' with a phone scan' : '') + ' (site ' + site.code + ', from ' + site.from + ')' + (keep ? ', keeping the user\'s files' : ''));
        if (typed) p.serverEvent(job, 'The technician typed the name ' + typed + ' for this virtual machine.');
        if (site.isNew) this.newSiteEvent(job, site.code, who);
        if (wj) {
            var wsw = (U.parseJson(job.getValue('u_facts'), {}) || {}).software || null;
            // (70) The scheduled job itself: same job number, the assignment used.
            p.serverEvent(job, 'Started at the device ' + this.startedHow(who) + ' (site ' + site.code + ', from ' + site.from + ')' + (keep ? ', keeping the user\'s files' : '') +
                '. This is the job ' + String(waiting.assignment.u_assigned_by.getDisplayValue() || job.u_requested_by.getDisplayValue() || 'a technician') + ' scheduled, with ' +
                (IntuneImagingStart.softwareText(wsw) || 'no software') + '.');
        } else if (carried) {
            p.serverEvent(job, 'Software carried over from the job set up in advance (' + String(waiting.job.getValue('u_number')) + '): ' + IntuneImagingStart.softwareText(carried));
            IntuneImagingStart.handOverSoftware(job);
        }
        p.serverEvent(job, this.networkCheck(c, String(this.ctx.clientIp || '')).text);
        var issued = p.issueJobToken(job, facts, String(this.ctx.clientIp || ''), { by: 'menu', why: 'started from the device menu by ' + who.label });
        if (openOld) p.replaceOpenJobs(openOld, job, who.label);
        c.setValue('u_state', 'handed_over');
        c.update();
        return { status: 200, body: {
            status: 'claimed', jobId: issued.jobId, jobToken: issued.jobToken, expiresAt: issued.expiresAt, variables: U.globalVariables(),
            assignment: { sequence: String(sequence.getValue('u_name')), deviceName: name, jobNumber: String(job.getValue('u_number')),
                claimedBy: who.label, countdownSeconds: 0, siteCode: site.code, newSite: !!site.isNew,
                // (81) Bulk Imaging, additive: the batch when this start is a batch's scheduled job, else null.
                batch: wj ? IntuneImagingBatch.deviceInfo(job) : null } } };
    },

    // ================= technician and admin PIN endpoints =================

    // GET /v1/tech/pin
    pinMine: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        var row = this.pinRow(gs.getUserID());
        return { status: 200, body: this.pinInfo(row) };
    },
    // POST /v1/tech/pin { pin }
    pinSet: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        if (!U.pepper()) U.fail(409, 'not_configured', 'PINs need the server key (nimbus-claim-pepper)');
        var pin = this.p.str(this.p.jsonBody().pin, 20, 'pin');
        if (!/^\d{6,8}$/.test(pin)) U.fail(400, 'bad_request', 'A PIN is 6 to 8 digits');
        if (/^(\d)\1+$/.test(pin) || '0123456789'.indexOf(pin) > -1 || '9876543210'.indexOf(pin) > -1) U.fail(400, 'bad_request', 'Pick a PIN that is not one digit repeated or a run like 123456');
        var uid = gs.getUserID();
        var row = this.pinRow(uid);
        if (!row) {
            row = IntuneImagingMenu.accessGr();
            row.initialize();
            row.setValue('u_kind', 'pin');
            row.setValue('u_user', uid);
            row.setValue('u_active', true);
            row.setValue('u_notes', 'Tech PIN for the device menu. Grants nothing by itself.');
        }
        row.setValue('u_pin_hash', this.pinHash(uid, pin));
        row.setValue('u_pin_set_on', new GlideDateTime().getValue());
        row.setValue('u_pin_failures', 0);
        row.setValue('u_pin_locked_until', '');
        if (row.isNewRecord()) row.insert(); else row.update();
        gs.info('Nimbus tech PIN set by ' + gs.getUserName());
        return { status: 200, body: this.pinInfo(this.pinRow(uid)) };
    },
    // POST /v1/tech/code: a new tech code for the signed-in technician (six digits, 5 minutes, one device). Shown once;
    // only its keyed hash is kept. A new code replaces the last one.
    pinCode: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        if (!U.pepper()) U.fail(409, 'not_configured', 'Tech codes need the server key (nimbus-claim-pepper)');
        var uid = gs.getUserID(), code = '', hash = '';
        for (var i = 0; i < 20; i++) {
            code = ('000000' + (Math.abs(GlideSecureRandomUtil.getSecureRandomInt()) % 1000000)).slice(-6);
            hash = this.codeHash(code);
            var other = IntuneImagingMenu.accessGr();
            other.addQuery('u_kind', 'pin');
            other.addQuery('u_pin_hash', hash);
            other.setLimit(1);
            other.query();
            if (!other.hasNext()) break;
        }
        var row = this.pinRow(uid);
        if (!row) {
            row = IntuneImagingMenu.accessGr();
            row.initialize();
            row.setValue('u_kind', 'pin');
            row.setValue('u_user', uid);
            row.setValue('u_active', true);
            row.setValue('u_notes', 'Tech code for the device menu. Grants nothing by itself.');
        }
        row.setValue('u_pin_hash', hash);
        row.setValue('u_pin_set_on', new GlideDateTime().getValue());
        row.setValue('u_pin_failures', 0);
        row.setValue('u_pin_locked_until', '');
        if (row.isNewRecord()) row.insert(); else row.update();
        gs.info('Nimbus tech code made by ' + gs.getUserName());
        return { status: 200, body: { code: code, expiresAt: U.iso(U.later(this.CODE_MINUTES * 60)), minutes: this.CODE_MINUTES } };
    },
    // GET /v1/admin/pins
    pinList: function () {
        var U = IntuneImagingUtil;
        U.requireRole('admin');
        var out = [];
        var r = IntuneImagingMenu.accessGr();
        r.addQuery('u_kind', 'pin');
        r.orderByDesc('u_pin_set_on');
        r.setLimit(500);
        r.query();
        while (r.next()) {
            var info = this.pinInfo(r);
            info.userId = String(r.getValue('u_user') || '');
            info.user = String(r.u_user.getDisplayValue() || '');
            info.userName = String(r.u_user.user_name || '');
            info.technician = U.isTechnician(info.userId);
            out.push(info);
        }
        return { status: 200, body: out };
    },
    // POST /v1/admin/pins/{userId}/reset: clears the PIN and any lockout.
    pinReset: function () {
        var U = IntuneImagingUtil;
        U.requireRole('admin');
        var row = this.pinRow(String(this.ctx.params.userId || ''));
        if (!row) U.fail(404, 'not_found', 'That person has no tech code');
        row.setValue('u_pin_hash', '');
        row.setValue('u_pin_failures', 0);
        row.setValue('u_pin_locked_until', '');
        row.update();
        gs.info('Nimbus tech code of ' + row.u_user.getDisplayValue() + ' cancelled by ' + gs.getUserName());
        return { status: 200, body: { ok: true } };
    },

    // ================= personal and vendor tech codes (draft 6) =================
    // Never log, return or store a code value, except: the owner's Show My Code and New Code, and the admin's one-time view
    // of a vendor code right after it is made. Audit lines name the event and the person, never the value.

    // GET /v1/tech/techcode: the signed-in technician's own code, without its value.
    pinMyCode: function () {
        IntuneImagingUtil.requireRole('tech');
        var uid = gs.getUserID();
        return { status: 200, body: this.tcInfo(this.tcRowFor(uid), uid) };
    },
    // POST /v1/tech/techcode/show: the value, to its owner only, while it still works.
    pinShowCode: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        var uid = gs.getUserID(), row = this.tcRowFor(uid);
        var info = this.tcInfo(row, uid);
        if (info.state === 'off') U.fail(403, 'turned_off', 'An admin turned off your tech code. Ask a Nimbus admin to turn it back on.');
        if (info.state === 'none') U.fail(404, 'not_found', 'You do not have a tech code yet. Press New Code to get one.');
        if (info.state === 'expired') U.fail(409, 'expired', 'Your tech code has expired. Press New Code to get a new one.');
        var code = this.tcOpen(row);
        gs.info('Nimbus tech code shown to its owner, ' + gs.getUserName() + '.');
        return { status: 200, body: { code: code, state: info } };
    },
    // POST /v1/tech/techcode/new: a new code for the signed-in technician. The old one stops at once; a new period starts.
    pinNewCode: function () {
        var U = IntuneImagingUtil;
        U.requireRole('tech');
        if (!U.pepper()) U.fail(409, 'not_configured', 'Tech codes need the server key (nimbus-claim-pepper)');
        var uid = gs.getUserID(), row = this.tcRowFor(uid);
        if (row && !this.flag(row.getValue('u_active'))) U.fail(403, 'turned_off', 'An admin turned off your tech code. Ask a Nimbus admin to turn it back on.');
        if (!row) row = this.tcFirstRow(uid);
        var had = !!row.getValue('u_code_hash');
        var code = this.tcMake(row, uid);
        gs.info('Nimbus tech code ' + (had ? 'replaced' : 'made') + ' by its owner, ' + gs.getUserName() + '.');
        return { status: 200, body: { code: code, state: this.tcInfo(this.tcRowFor(uid), uid) } };
    },

    // GET /v1/admin/techcodes: every technician's code state and every vendor code (Settings, Access). Never a value.
    pinCodes: function () {
        var U = IntuneImagingUtil, T = U.TABLES, days = this.tcDays(), now = U.nowMs();
        U.requireRole('admin');
        var techs = {}, admins = {}, order = [];
        var hr = new GlideRecord('sys_user_has_role');
        hr.addQuery('role.name', 'IN', U.TECH_ROLE + ',' + U.ADMIN_ROLE);
        hr.addEncodedQuery('state=active^ORstateISEMPTY');
        hr.addQuery('user.active', true);
        hr.setLimit(5000);
        hr.query();
        while (hr.next()) {
            var id = String(hr.getValue('user')), rn = String(hr.role.name);
            if (rn === U.ADMIN_ROLE) admins[id] = true;
            if (rn !== U.TECH_ROLE || techs[id]) continue;
            techs[id] = { userId: id, name: String(hr.user.getDisplayValue() || ''), userName: String(hr.user.user_name || ''), technician: true };
            order.push(id);
        }
        // Site scope for everyone at once: grants (user or group) with their sites.
        var grants = [], groupIds = {}, members = {}, siteCode = {};
        var st = new GlideRecord(T.site);
        st.query();
        while (st.next()) siteCode[st.getUniqueValue()] = String(st.getValue('u_code') || '').toUpperCase();
        var g = IntuneImagingMenu.accessGr();
        g.addQuery('u_kind', 'grant');
        g.addQuery('u_active', true);
        g.query();
        while (g.next()) {
            grants.push({ user: String(g.getValue('u_user') || ''), group: String(g.getValue('u_group') || ''), sites: String(g.getValue('u_sites') || '') });
            if (g.getValue('u_group')) groupIds[String(g.getValue('u_group'))] = true;
        }
        var gl = Object.keys(groupIds);
        if (gl.length) {
            var gm = new GlideRecord('sys_user_grmember');
            gm.addQuery('group', 'IN', gl.join(','));
            gm.query();
            while (gm.next()) { var mu = String(gm.getValue('user')); (members[mu] = members[mu] || {})[String(gm.getValue('group'))] = true; }
        }
        function scope(uid) {
            if (admins[uid]) return null;
            var limited = false, codes = {};
            for (var i = 0; i < grants.length; i++) {
                var gr = grants[i];
                if (gr.user !== uid && !(gr.group && members[uid] && members[uid][gr.group])) continue;
                if (!gr.sites) return null;
                limited = true;
                gr.sites.split(',').forEach(function (x) { if (siteCode[x]) codes[siteCode[x]] = true; });
            }
            return limited ? Object.keys(codes).sort() : null;
        }
        var rows = {}, vendors = [];
        var r = IntuneImagingMenu.accessGr();
        r.addQuery('u_kind', 'IN', 'techcode,vendor');
        r.orderByDesc('sys_created_on');
        r.setLimit(2000);
        r.query();
        while (r.next()) {
            if (String(r.getValue('u_kind')) === 'vendor') { vendors.push(this.tcInfo(r, '', days, now)); continue; }
            var ru = String(r.getValue('u_user') || '');
            if (rows[ru]) continue;
            rows[ru] = this.tcInfo(r, '', days, now);
            // A code whose owner lost the Technician role stops working; it still shows here until it is reset or turned off.
            if (!techs[ru] && r.getValue('u_code_hash')) {
                techs[ru] = { userId: ru, name: String(r.u_user.getDisplayValue() || ''), userName: String(r.u_user.user_name || ''), technician: false };
                order.push(ru);
            }
        }
        var list = [], current = 0, total = 0;
        for (var k = 0; k < order.length; k++) {
            var t = techs[order[k]], info = rows[t.userId] || { state: 'none', id: null, uses: [], lastUsed: null };
            t.code = info;
            t.sites = scope(t.userId);
            if (t.technician) { total++; if (info.state === 'current' || info.state === 'warn') current++; }
            list.push(t);
        }
        var rank = { warn: 0, expired: 1, current: 2, none: 3, off: 4 };
        list.sort(function (a, b) { return (a.technician === b.technician ? 0 : a.technician ? -1 : 1) || (rank[a.code.state] - rank[b.code.state]) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
        vendors.sort(function (a, b) { return ((a.state === 'off' ? 1 : 0) - (b.state === 'off' ? 1 : 0)) || (String(a.endsAt || '') < String(b.endsAt || '') ? -1 : 1); });
        var gc = new IntuneImagingStatus().getState(this.GLOBAL_CODE) || {};
        // Task sequences a vendor code can be limited to: live ones only (active, not lab, with an approved current version).
        var seqs = [], sq = new GlideRecord(T.sequence);
        sq.addQuery('u_active', true);
        sq.orderBy('u_name');
        sq.query();
        while (sq.next()) if (this.liveSequence(sq)) seqs.push({ id: sq.getUniqueValue(), name: String(sq.getValue('u_name') || '') });
        return { status: 200, body: { expireDays: days.expire, warnDays: days.warn, technicians: list, vendors: vendors, current: current, total: total,
            sequences: seqs, globalCode: { set: !!gc.hash, by: gc.by || '', at: gc.at || '' } } };
    },
    // POST /v1/admin/techcodes/{id}/reset: the code stops at once; its owner gets a new one with New Code.
    pinCodeReset: function () {
        var row = this.tcAdminRow('techcode');
        this.tcClear(row);
        row.update();
        gs.info('Nimbus tech code of ' + this.tcName(row) + ' reset by ' + gs.getUserName() + '.');
        return { status: 200, body: { ok: true } };
    },
    // POST /v1/admin/techcodes/{id}/off: a technician's or a vendor's code stops at once, and a technician cannot make another
    // until an admin turns it back on. Nothing is deleted.
    pinCodeOff: function () {
        var row = this.tcAdminRow('');
        this.tcClear(row);
        row.setValue('u_active', false);
        row.update();
        gs.info('Nimbus tech code of ' + this.tcName(row) + ' turned off by ' + gs.getUserName() + '.');
        return { status: 200, body: { ok: true } };
    },
    // POST /v1/admin/techcodes/{id}/on: the technician may make a code again (it makes no code by itself).
    pinCodeOn: function () {
        var row = this.tcAdminRow('techcode');
        row.setValue('u_active', true);
        row.update();
        gs.info('Nimbus tech code of ' + this.tcName(row) + ' turned back on by ' + gs.getUserName() + '.');
        return { status: 200, body: { ok: true } };
    },
    // POST /v1/admin/vendors { name, company, email, phone, sequences: [sequence ids], endsOn: yyyy-MM-dd }: a vendor or
    // contractor code that works at every site. ServiceNow makes the code and returns it once, for the admin to hand over; it is never emailed.
    pinVendorAdd: function () {
        var U = IntuneImagingUtil, T = U.TABLES, p = this.p, b = p.jsonBody(), days = this.tcDays();
        U.requireRole('admin');
        if (!U.pepper()) U.fail(409, 'not_configured', 'Tech codes need the server key (nimbus-claim-pepper)');
        var name = this.clean(b.name, 100), company = this.clean(b.company, 100), email = this.clean(b.email, 100), phone = this.clean(b.phone, 40);
        if (!name) U.fail(400, 'bad_request', 'Enter their name.');
        if (!company) U.fail(400, 'bad_request', 'Enter their company.');
        if (email && !/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(email)) U.fail(400, 'bad_request', 'That email address does not look right.');
        if (phone && !/^[0-9+().\s-]{7,40}$/.test(phone)) U.fail(400, 'bad_request', 'Use digits for the phone number (spaces, dashes and brackets are fine).');
        var self = this, seqs = this.idList(b.sequences, T.sequence, true).filter(function (id) { var q = new GlideRecord(T.sequence); return q.get(id) && self.liveSequence(q); });
        if (seqs.length !== (U.isArray(b.sequences) ? b.sequences.length : 0)) U.fail(400, 'bad_request', 'One of those task sequences is not live. Refresh the page and pick again.');
        // endsOn: the picked day (yyyy-MM-dd). It is checked and kept in the system time zone, the one the device, the expiry text
        // and Settings count days in (IntuneImagingMenu.localDay): today at the earliest, today plus the lifetime at the latest,
        // and the code stops at the end of that day. An instant (endsAt, from a page loaded before this change) counts as its day.
        var now = U.nowMs(), endsOn = String(b.endsOn || '');
        if (!endsOn && b.endsAt && U.msOfIso(b.endsAt)) endsOn = IntuneImagingMenu.localDay(U.msOfIso(b.endsAt));
        var endMs = /^\d{4}-\d{2}-\d{2}$/.test(endsOn) ? IntuneImagingMenu.dayEndMs(endsOn) : 0;
        if (!endMs || IntuneImagingMenu.localDay(endMs) !== endsOn) U.fail(400, 'bad_request', 'Pick the day their code ends.');
        if (endsOn < IntuneImagingMenu.localDay(now)) U.fail(400, 'bad_request', 'The end date cannot be in the past.');
        if (endsOn > IntuneImagingMenu.dayPlus(now, days.expire)) U.fail(400, 'bad_request', 'The end date can be at most ' + days.expire + ' days away, the longest a tech code lasts.');
        var row = IntuneImagingMenu.accessGr();
        row.initialize();
        row.setValue('u_kind', 'vendor');
        row.setValue('u_active', true);
        row.setValue('u_vendor_name', name);
        row.setValue('u_vendor_company', company);
        row.setValue('u_vendor_email', email);
        row.setValue('u_vendor_phone', phone);
        row.setValue('u_sequences', seqs.join(','));
        var end = new GlideDateTime();
        end.setNumericValue(endMs);
        row.setValue('u_ends_on', end.getValue());
        row.setValue('u_notes', 'Vendor or contractor tech code for the device menu, added in Settings, Access.');
        row.insert();
        var code = this.tcMake(row, gs.getUserID());
        gs.info('Nimbus vendor tech code made for ' + name + ' (' + company + ') by ' + gs.getUserName() + '.');
        return { status: 200, body: { code: code, vendor: this.tcInfo(row, '') } };
    },
    // POST /v1/admin/vendors/{id}/code: a new code for a vendor (the old one stops at once), shown once. Also turns a vendor
    // code that was turned off back on, while its end date has not passed.
    pinVendorCode: function () {
        var U = IntuneImagingUtil, row = this.tcAdminRow('vendor');
        if (!U.pepper()) U.fail(409, 'not_configured', 'Tech codes need the server key (nimbus-claim-pepper)');
        if (U.isPast(row.getValue('u_ends_on'))) U.fail(409, 'ended', 'Their end date has passed. Add them again with a new end date.');
        row.setValue('u_active', true);
        var code = this.tcMake(row, gs.getUserID());
        gs.info('Nimbus vendor tech code of ' + this.tcName(row) + ' replaced by ' + gs.getUserName() + '.');
        return { status: 200, body: { code: code, vendor: this.tcInfo(row, '') } };
    },

    // ---------- tech code internals ----------
    TC_LENGTH: 10,
    tcDays: function () { return IntuneImagingMenu.tcDays(this.settings); },
    // A live task sequence: active, not lab only, and its current version approved.
    liveSequence: function (sq) {
        if (!this.flag(sq.getValue('u_active')) || this.flag(sq.getValue('u_lab')) || !sq.getValue('u_current_version')) return false;
        var v = new GlideRecord(IntuneImagingUtil.TABLES.version);
        return v.get(sq.getValue('u_current_version')) && String(v.getValue('u_state')) === 'approved';
    },
    flag: function (v) { return v === true || String(v) === '1' || String(v) === 'true'; },
    clean: function (v, max) { return String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f]/g, ' ').replace(/^\s+|\s+$/g, '').slice(0, max); },
    // sys_ids from a list that exist in table (and are active), in the order given, without repeats.
    idList: function (list, table, activeOnly) {
        var out = [];
        if (!IntuneImagingUtil.isArray(list)) return out;
        for (var i = 0; i < list.length && i < 200; i++) {
            var id = String(list[i] || '');
            if (!IntuneImagingUtil.isSysId(id) || out.indexOf(id) > -1) continue;
            var r = new GlideRecord(table);
            if (!r.get(id) || (activeOnly && !this.flag(r.getValue('u_active')))) continue;
            out.push(id);
        }
        return out;
    },
    tcHash: function (code) {
        var U = IntuneImagingUtil, pepper = U.pepper();
        if (!pepper) U.fail(409, 'not_configured', 'Tech codes need the server key');
        return U.sha256(String(new GlideCertificateEncryption().generateMac(pepper, 'HmacSHA256', 'techcode:' + code)));
    },
    // The copy for Show My Code: the code XOR a key stream from the claim pepper, this row and a fresh nonce, kept in an
    // encrypted (password2) field. Without the pepper, which never leaves ServiceNow, the copy reveals nothing.
    tcStream: function (rowId, nonce) {
        var U = IntuneImagingUtil, pepper = U.pepper();
        if (!pepper) U.fail(409, 'not_configured', 'Tech codes need the server key');
        return IntuneImagingCrypto.fromBase64(String(new GlideCertificateEncryption().generateMac(pepper, 'HmacSHA256', 'techcode-view:' + rowId + ':' + nonce)));
    },
    tcSeal: function (rowId, code) {
        var nonce = IntuneImagingUtil.newToken().slice(0, 24), ks = this.tcStream(rowId, nonce), out = '';
        for (var i = 0; i < code.length; i++) { var x = (code.charCodeAt(i) ^ ks[i]) & 255; out += (x < 16 ? '0' : '') + x.toString(16); }
        return 'v1:' + nonce + ':' + out;
    },
    tcOpen: function (row) {
        var U = IntuneImagingUtil, sealed = '';
        try { sealed = String(row.u_code_copy.getDecryptedValue() || ''); } catch (e) { sealed = ''; }
        var m = /^v1:([0-9a-f]{24}):([0-9a-f]{20})$/.exec(sealed), code = '';
        if (m) {
            var ks = this.tcStream(row.getUniqueValue(), m[1]);
            for (var i = 0; i < 10; i++) code += String.fromCharCode((parseInt(m[2].substr(i * 2, 2), 16) ^ ks[i]) & 255);
        }
        if (!/^\d{10}$/.test(code) || !U.safeEqual(this.tcHash(code), row.getValue('u_code_hash'))) U.fail(409, 'unreadable', 'Your code cannot be shown. Press New Code to get a new one.');
        return code;
    },
    // A new code on row (saved): random, unique among every personal and vendor code and not the global tech password.
    tcMake: function (row, byUid) {
        var U = IntuneImagingUtil, code = '', hash = '', glob = (new IntuneImagingStatus().getState(this.GLOBAL_CODE) || {}).hash || '';
        for (var t = 0; t < 30; t++) {
            code = '';
            for (var i = 0; i < this.TC_LENGTH; i++) code += String(GlideSecureRandomUtil.getSecureRandomIntBound(10));
            if (/^(\d)\1+$/.test(code)) continue;
            hash = this.tcHash(code);
            if (glob && U.safeEqual(this.globalHash(code), glob)) continue;
            var other = IntuneImagingMenu.accessGr();
            other.addQuery('u_code_hash', hash);
            other.setLimit(1);
            other.query();
            if (!other.hasNext()) break;
            hash = '';
        }
        if (!hash) U.fail(500, 'server_error', 'No new code could be made. Try again.');
        row.setValue('u_code_hash', hash);
        row.u_code_copy.setDisplayValue(this.tcSeal(row.getUniqueValue(), code));
        row.setValue('u_code_made', new GlideDateTime().getValue());
        row.setValue('u_code_by', byUid || '');
        row.update();
        return code;
    },
    tcClear: function (row) {
        row.setValue('u_code_hash', '');
        row.setValue('u_code_copy', '');
        row.setValue('u_code_made', '');
    },
    // The signed-in admin's target row from the path ({id}), of kind ('' = techcode or vendor).
    tcAdminRow: function (kind) {
        var U = IntuneImagingUtil;
        U.requireRole('admin');
        var row = IntuneImagingMenu.accessGr(), id = String(this.ctx.params.id || ''), k;
        if (!U.isSysId(id) || !row.get(id)) U.fail(404, 'not_found', 'No such tech code. Refresh the page.');
        k = String(row.getValue('u_kind'));
        if (kind ? k !== kind : (k !== 'techcode' && k !== 'vendor')) U.fail(404, 'not_found', 'No such tech code. Refresh the page.');
        return row;
    },
    tcName: function (row) {
        return String(row.getValue('u_kind')) === 'vendor' ? String(row.getValue('u_vendor_name') || 'a vendor') + ' (' + String(row.getValue('u_vendor_company') || '') + ')' :
            String(row.u_user.getDisplayValue() || 'a technician');
    },
    // A technician's own code row (the newest, if there were ever two).
    tcRowFor: function (uid) {
        if (!IntuneImagingUtil.isSysId(uid)) return null;
        var r = IntuneImagingMenu.accessGr();
        r.addQuery('u_kind', 'techcode');
        r.addQuery('u_user', uid);
        r.orderByDesc('sys_created_on');
        r.setLimit(1);
        r.query();
        return r.next() ? r : null;
    },
    // A technician's first code row, made by their first New Code. Its sys_id comes from theirs, so two New Code presses at the
    // same moment (a double click, two tabs) cannot make two rows, each with its own live code: the database refuses the second
    // insert, and that request carries on with the row the first one made.
    tcFirstRow: function (uid) {
        var U = IntuneImagingUtil, id = U.sha256('nimbus-techcode-row:' + uid).slice(0, 32), row = IntuneImagingMenu.accessGr();
        if (row.get(id)) return row;
        row.initialize();
        row.setNewGuidValue(id);
        row.setValue('u_kind', 'techcode');
        row.setValue('u_user', uid);
        row.setValue('u_active', true);
        row.setValue('u_notes', 'Personal tech code for the device menu. Grants nothing by itself; the Technician role and site scope are checked at every use.');
        var made = '';
        try { made = row.insert(); } catch (e) { made = ''; }
        if (made) return row;
        row = IntuneImagingMenu.accessGr();
        if (!row.get(id)) U.fail(500, 'server_error', 'No new code could be made. Try again.');
        return row;
    },
    // The row of a 10-digit code typed at a device, while it is on, or null.
    tcFind: function (code) {
        if (!/^\d{10}$/.test(String(code || ''))) return null;
        var r = IntuneImagingMenu.accessGr();
        r.addQuery('u_kind', 'IN', 'techcode,vendor');
        r.addQuery('u_code_hash', this.tcHash(code));
        r.addQuery('u_active', true);
        r.setLimit(1);
        r.query();
        return r.next() ? r : null;
    },
    // Checked live at every use. ok: the code works now. expired: it was right but its time is up. Otherwise (the owner is
    // inactive or no longer a technician, a vendor with no site left) the caller treats it as a wrong code.
    tcCheck: function (row) {
        var U = IntuneImagingUtil, days = this.tcDays(), who = this.tcWho(row);
        if (!who) return { ok: false, expired: false, who: null };
        var exp = IntuneImagingMenu.tcExpiresMs(row, days);
        if (exp && exp <= U.nowMs()) {
            var on = IntuneImagingMenu.dayText(exp, true);
            return { ok: false, expired: true, who: who, expiredAt: U.iso(IntuneImagingMenu.gdt(exp)), expiredOn: IntuneImagingMenu.localDay(exp),
                expiredText: who.kind === 'vendor' ? 'Your tech code ended on ' + on + '. Ask the admin who gave it to you for a new one.' :
                    'Your tech code expired on ' + on + '. Get a new one in ServiceNow, Imaging, My Tech Code, or type a 5-minute code instead.' };
        }
        return { ok: !!exp, expired: false, who: who, expiresMs: exp, days: days };
    },
    // Who a code row stands for: { uid, label, name, kind, code (row id), bench, sites, sequences, company, issuedBy }, or null.
    tcWho: function (row) {
        var U = IntuneImagingUtil, id = row.getUniqueValue();
        if (String(row.getValue('u_kind')) === 'vendor') {
            // A vendor code covers every site, like a technician with no site scope (sites on older rows are ignored).
            var seqs = String(row.getValue('u_sequences') || '').split(',').filter(function (x) { return U.isSysId(x); });
            var nm = String(row.getValue('u_vendor_name') || 'A vendor'), co = String(row.getValue('u_vendor_company') || '');
            return { uid: '', name: nm, company: co, label: nm + ' (' + (co ? co + ', ' : '') + 'contractor)', kind: 'vendor', code: id, bench: 'v:' + id,
                sites: null, sequences: seqs.length ? seqs : null, issuedBy: String(row.u_code_by.getDisplayValue() || 'an admin') };
        }
        var uid = String(row.getValue('u_user') || ''), u = new GlideRecord('sys_user');
        if (!U.isSysId(uid) || !u.get(uid) || !this.flag(u.getValue('active')) || !U.isTechnician(uid)) return null;
        var n = String(u.getDisplayValue() || 'A technician');
        return { uid: uid, name: n, label: n, kind: 'personal', code: id, bench: uid, sites: null, sequences: null, issuedBy: '' };
    },
    // What the device shows next to the menu after a personal or vendor code (draft 6).
    tcDeviceInfo: function (row, chk) {
        var U = IntuneImagingUtil, exp = chk.expiresMs, left = IntuneImagingMenu.daysLeft(exp, U.nowMs()), warn = left <= chk.days.warn;
        var uses = this.tcUses(row), last = uses.length ? uses[0] : null;
        var on = IntuneImagingMenu.dayText(exp, false), vendor = chk.who.kind === 'vendor', dd = left + (left === 1 ? ' day' : ' days');
        var text = !warn ? 'Tech code good until ' + IntuneImagingMenu.dayText(exp, true) + '.' :
            vendor ? 'Your tech code ends in ' + dd + ', on ' + on + '. Ask the admin who gave it to you for a new one.' :
                'Your tech code expires in ' + dd + ', on ' + on + '. Get a new one in ServiceNow, My Tech Code.';
        var out = { name: chk.who.name, kind: chk.who.kind, expiresOn: IntuneImagingMenu.localDay(exp), expiresAt: U.iso(IntuneImagingMenu.gdt(exp)), daysLeft: left, warn: warn,
            text: text, lastUsed: last ? { at: last.at || null, device: last.device || null } : null };
        if (vendor) out.company = chk.who.company;
        return out;
    },
    // One more use on the code's list (newest first, the last 10): a job started from the device menu, or Retry, Skip or
    // Cancel pressed on the device's Needs Attention screen.
    tcUse: function (rowId, job, where) {
        var U = IntuneImagingUtil, r = IntuneImagingMenu.accessGr();
        if (!r.get(rowId)) return;
        var uses = U.parseJson(r.getValue('u_code_uses'), []);
        if (!U.isArray(uses)) uses = [];
        uses.unshift({ at: U.iso(new GlideDateTime()), job: String(job.getValue('u_number') || ''), jobId: job.getUniqueValue(),
            device: String(job.getValue('u_device_name') || job.getValue('u_serial') || ''), sequence: String(job.u_sequence.getDisplayValue() || ''), where: where,
            made: String(r.getValue('u_code_made') || '') });
        r.setValue('u_code_uses', JSON.stringify(uses.slice(0, 10)));
        r.update();
    },
    // The uses of the row's current code only (newest first). Each use carries the made time of the code it was typed with, so
    // after New Code, an admin Reset or Turn Off, older uses (and uses saved before this stamp existed) never show as this code's.
    tcUses: function (row) {
        var U = IntuneImagingUtil, made = String(row.getValue('u_code_made') || ''), uses = U.parseJson(row.getValue('u_code_uses'), []);
        if (!made || !U.isArray(uses)) return [];
        return uses.filter(function (u) { return u && String(u.made || '') === made; });
    },
    // A code row's state without its value, for its owner (uid) or an admin: none, current, warn, expired or off.
    tcInfo: function (row, uid, days, now) {
        var U = IntuneImagingUtil;
        days = days || this.tcDays();
        now = now || U.nowMs();
        var out = { id: row ? row.getUniqueValue() : null, state: 'none', made: null, madeBy: '', expiresAt: null, expiresOn: null, daysLeft: null,
            expireDays: days.expire, warnDays: days.warn, uses: [], lastUsed: null };
        if (uid) out.sites = this.siteScope(uid);
        if (!row) return out;
        out.uses = this.tcUses(row);
        out.lastUsed = out.uses.length ? out.uses[0] : null;
        if (String(row.getValue('u_kind')) === 'vendor') {
            var seqs = [], q = new GlideRecord(U.TABLES.sequence);
            q.addQuery('sys_id', 'IN', String(row.getValue('u_sequences') || ''));
            q.query();
            while (q.next()) seqs.push({ id: q.getUniqueValue(), name: String(q.getValue('u_name') || '') });
            out.vendor = { name: String(row.getValue('u_vendor_name') || ''), company: String(row.getValue('u_vendor_company') || ''),
                email: String(row.getValue('u_vendor_email') || ''), phone: String(row.getValue('u_vendor_phone') || ''), sequences: seqs,
                endsAt: U.iso(row.getValue('u_ends_on')), issuedBy: String(row.u_code_by.getDisplayValue() || '') };
            // The end day as the admin picked it (system time zone), so the page shows that day in any browser's time zone.
            out.vendor.endsOn = row.getValue('u_ends_on') ? IntuneImagingMenu.localDay(U.msOf(row.getValue('u_ends_on'))) : null;
            out.endsAt = out.vendor.endsAt;
            if (U.isPast(row.getValue('u_ends_on'))) out.ended = true;
        }
        if (!this.flag(row.getValue('u_active'))) { out.state = 'off'; return out; }
        if (!row.getValue('u_code_hash') || !row.getValue('u_code_made')) return out;
        var exp = IntuneImagingMenu.tcExpiresMs(row, days);
        out.made = U.iso(row.getValue('u_code_made'));
        out.madeBy = String(row.u_code_by.getDisplayValue() || '');
        out.madeByOwner = !!uid && String(row.getValue('u_code_by') || '') === uid;
        out.expiresAt = U.iso(IntuneImagingMenu.gdt(exp));
        out.expiresOn = IntuneImagingMenu.localDay(exp);
        out.daysLeft = exp <= now ? Math.ceil((exp - now) / 86400000) : IntuneImagingMenu.daysLeft(exp, now);
        out.state = exp <= now ? 'expired' : out.daysLeft <= days.warn ? 'warn' : 'current';
        return out;
    },
    // The sites a technician may image: null for every site (a Nimbus Admin, no grant, or a grant with no sites), else the codes.
    siteScope: function (uid) {
        var U = IntuneImagingUtil;
        if (!U.isSysId(uid) || U.isNimbusAdmin(uid)) return null;
        var groups = [], gm = new GlideRecord('sys_user_grmember');
        gm.addQuery('user', uid);
        gm.query();
        while (gm.next()) groups.push(gm.getValue('group'));
        var acc = IntuneImagingMenu.accessGr();
        acc.addQuery('u_active', true);
        acc.addQuery('u_kind', 'grant');
        var q = acc.addQuery('u_user', uid);
        if (groups.length) q.addOrCondition('u_group', 'IN', groups.join(','));
        acc.query();
        var limited = false, codes = {};
        while (acc.next()) {
            var sites = String(acc.getValue('u_sites') || '');
            if (!sites) return null;
            limited = true;
            var s = new GlideRecord(U.TABLES.site);
            s.addQuery('sys_id', 'IN', sites);
            s.query();
            while (s.next()) codes[String(s.getValue('u_code')).toUpperCase()] = true;
        }
        return limited ? Object.keys(codes).sort() : null;
    },

    // ================= internals =================

    // The claim from the path and the Bearer claim token: open and not expired, else the same answers as boot/claim.
    authClaim: function () {
        var U = IntuneImagingUtil;
        var code = U.normalizeCode(this.ctx.params.code);
        if (!U.isClaimCode(code)) U.fail(401, 'unauthorized', 'Wrong claim code or claim token');
        var c = new GlideRecord(U.TABLES.claim);
        c.addQuery('u_code_hash', U.codeHash(code, U.pepper()));
        c.orderByDesc('sys_created_on');
        c.setLimit(1);
        c.query();
        if (!c.next() || !U.tokenMatches(this.ctx.token, c.getValue('u_token_hash'))) U.fail(401, 'unauthorized', 'Wrong claim code or claim token');
        var state = String(c.getValue('u_state'));
        if (state === 'claimed' || state === 'handed_over') U.fail(409, 'already_started', 'A job was already started for this code; poll boot/claim for it');
        if (state !== 'open' || U.isPast(c.getValue('u_expires'))) U.fail(410, 'expired', 'Claim code expired or used; say hello again');
        return c;
    },
    // Who may use the menu for this claim: an office address (checked again on every call), a lab
    // serial on dev, or the technician whose PIN opened it.
    menuAccess: function (c) {
        var U = IntuneImagingUtil;
        if (!this.on('nimbus.menu.enabled', true)) U.fail(403, 'forbidden', 'The device menu is turned off; claim this device in ServiceNow');
        var src = String(c.getValue('u_menu_source') || ''), uid = String(c.getValue('u_menu_user') || '');
        // pin: a 5-minute code. userpin: a user ID and PIN, from a boot image built before contract draft 5.
        if ((src === 'pin' || src === 'userpin') && uid && U.isTechnician(uid)) {
            var u = new GlideRecord('sys_user');
            return { uid: uid, label: u.get(uid) ? String(u.getDisplayValue()) : 'a technician', kind: src === 'userpin' ? 'userpin' : 'five_minute' };
        }
        // A personal or vendor code, checked again on every call: the same row, its code not replaced, reset or turned off since
        // it was typed, not expired, and its owner still an active technician (or the vendor still on).
        if (src === 'techcode' || src === 'vendor') {
            var row = IntuneImagingMenu.accessGr();
            if (row.get(String(c.getValue('u_menu_code') || '')) && String(row.getValue('u_code_made') || '') === String(c.getValue('u_menu_code_made') || '') && row.getValue('u_code_hash')) {
                var chk = this.tcCheck(row);
                if (chk.ok && (src === 'vendor' ? chk.who.kind === 'vendor' : chk.who.uid === uid)) return chk.who;
            }
            U.fail(403, 'pin_required', 'That tech code no longer works here. Enter a tech code again.');
        }
        // A phone scan (tech/claims/{code}/unlock): the technician the phone app was signed in as, checked again on every call (still
        // active and a Nimbus Technician). Their site scope is read live too: the menu's typed site and Start (checkSiteAccess).
        if (src === 'scan' && uid) {
            var su = new GlideRecord('sys_user');
            if (su.get(uid) && /^(1|true)$/.test(String(su.getValue('active'))) && U.isTechnician(uid)) {
                var nm = String(su.getDisplayValue() || 'A technician');
                return { uid: uid, name: nm, label: nm, kind: 'scan' };
            }
            U.fail(403, 'pin_required', 'The phone scan no longer works here. Scan the code again, or enter a tech code.');
        }
        // The office menu, checked again on every call: a listed office address only (see helloAnswer).
        if (src === 'office') {
            if (U.ipInList(String(this.ctx.clientIp || ''), U.get(this.settings, 'nimbus.hello.assigned_sources'))) {
                var check = this.networkCheck(c, String(this.ctx.clientIp || ''));
                return { uid: '', label: 'Office network' + (check.site ? ' (' + check.site + ')' : ''), kind: 'office' };
            }
        }
        if (src === 'lab' && this.p.isLab(c.getValue('u_serial'))) return { uid: '', label: 'Lab device menu', kind: 'lab' };
        if (src === 'global' && (new IntuneImagingStatus().getState(this.GLOBAL_CODE) || {}).hash) return { uid: '', label: 'Global tech password', kind: 'global' };
        U.fail(403, 'pin_required', 'Enter a tech code first');
    },
    // The claim poll's answer for a claim a phone scan unlocked (contract draft 7), or null when that technician may no longer use it
    // (inactive, the role gone, or the device menu turned off): the device then keeps waiting.
    scanAnswer: function (c) {
        var who = null;
        try { who = this.menuAccess(c); } catch (e) { if (!IntuneImagingUtil.isError(e)) throw e; }
        if (!who || who.kind !== 'scan') return null;
        return { status: 'menu', expiresAt: IntuneImagingUtil.iso(c.getValue('u_expires')), menu: this.menu(c, who.uid), techCode: { name: who.name, kind: 'scan' } };
    },
    burn: function (c) {
        c.setValue('u_state', 'replaced');
        c.update();
        IntuneImagingUtil.fail(429, 'locked', 'Too many wrong PINs on this device; say hello again for a new code', { 'Retry-After': '60' });
    },
    pinRow: function (uid) {
        if (!IntuneImagingUtil.isSysId(uid)) return null;
        var r = IntuneImagingMenu.accessGr();
        r.addQuery('u_kind', 'pin');
        r.addQuery('u_user', uid);
        r.setLimit(1);
        r.query();
        return r.next() ? r : null;
    },
    codeHash: function (code) {
        var U = IntuneImagingUtil, pepper = U.pepper();
        if (!pepper) U.fail(409, 'not_configured', 'Tech codes need the server key');
        return U.sha256(String(new GlideCertificateEncryption().generateMac(pepper, 'HmacSHA256', 'code:' + code)));
    },
    // The technician whose code this is, while it is fresh and they still hold the Technician role.
    codeRow: function (code) {
        var U = IntuneImagingUtil;
        var r = IntuneImagingMenu.accessGr();
        r.addQuery('u_kind', 'pin');
        r.addQuery('u_pin_hash', this.codeHash(code));
        r.addQuery('u_pin_set_on', '>=', U.later(-this.CODE_MINUTES * 60).getValue());
        r.setLimit(1);
        r.query();
        return r.next() && U.isTechnician(String(r.getValue('u_user'))) ? r : null;
    },
    pinHash: function (uid, pin) {
        var U = IntuneImagingUtil, pepper = U.pepper();
        if (!pepper) U.fail(409, 'not_configured', 'PINs need the server key');
        return U.sha256(String(new GlideCertificateEncryption().generateMac(pepper, 'HmacSHA256', 'pin:' + uid + ':' + pin)));
    },
    pinInfo: function (row) {
        var U = IntuneImagingUtil;
        if (!row) return { set: false, setOn: null, usedOn: null, lockedUntil: null, failures: 0, codeActive: false, codeExpiresAt: null };
        var locked = row.getValue('u_pin_locked_until');
        var made = row.getValue('u_pin_set_on'), until = made ? U.msOf(made) + this.CODE_MINUTES * 60000 : 0;
        var active = !!row.getValue('u_pin_hash') && until > U.nowMs();
        return { set: !!row.getValue('u_pin_hash'), setOn: U.iso(made), usedOn: U.iso(row.getValue('u_pin_used_on')),
            lockedUntil: locked && !U.isPast(locked) ? U.iso(locked) : null, failures: parseInt(row.getValue('u_pin_failures'), 10) || 0,
            codeActive: active, codeExpiresAt: active ? (function (g) { g.setNumericValue(until); return U.iso(g); })(new GlideDateTime()) : null };
    },
    // The menu for one claim: approved, menu-visible task sequences this device may run (lab rules),
    // the recommended one for its model first, the naming parts and the sites to pick from.
    // inServiceNow: Image a Device, which also lists wipe sequences kept off the device menu.
    // code: who a personal or vendor code says it is (tcCheck), for its bench memory; a vendor's menu lists every site
    // and only the task sequences an admin gave their code, when they picked any.
    menu: function (c, techUid, inServiceNow, code) {
        var U = IntuneImagingUtil, N = IntuneImagingNaming, T = U.TABLES;
        var serial = String(c.getValue('u_serial'));
        var facts = U.parseJson(c.getValue('u_facts'), {});
        var lab = this.p.isLab(serial);
        var ip = facts.network && facts.network.ip;
        var last = N.lastKnownName(serial);
        var vendor = code && code.kind === 'vendor' ? code : null;
        // At a bench, the site the tech used on the last device (4 hours) wins: a deliberate choice, even over the subnet.
        var bench = inServiceNow ? null : this.benchGet(code && code.bench ? code.bench : techUid);
        // (70) A job scheduled for this serial wins over the bench: its site and sequence are preselected, so a start screen that
        // does not know scheduledJob still starts that job with Enter (the same sequence hands it over in menuStart).
        var found = this.p.findAssignment(serial), scheduled = this.scheduledJobFor(found, vendor, techUid);
        if (scheduled && !inServiceNow) bench = { sequenceId: scheduled.sequenceId, site: scheduled.site || (bench ? bench.site : null), at: IntuneImagingUtil.msOfIso(scheduled.scheduledAt) || IntuneImagingUtil.nowMs() };
        var fromSched = !!scheduled && !inServiceNow && !!bench.site && bench.site === scheduled.site;
        var benchSite = bench && bench.site && (bench.site === 'LAB' ? lab : N.siteByCode(bench.site)) ? bench.site : '';
        var site = benchSite ? { code: benchSite, from: fromSched ? 'the job scheduled for this device' : 'the last device started here', source: fromSched ? 'scheduled' : 'bench' } :
            N.suggestSite({ ip: ip, serial: serial, office: N.officeOf(c), lab: lab, last: last });
        var letter = N.chassisLetter(facts.chassisTypes);
        var probe = N.buildName(site ? site.code : 'UNK', letter, serial);
        var suffix = probe.slice((site ? site.code : 'UNK').length);
        var sites = [];
        var s = new GlideRecord(T.site);
        s.addQuery('u_active', true);
        s.orderBy('u_code');
        s.query();
        while (s.next()) {
            var sc = String(s.getValue('u_code')).toUpperCase();
            sites.push({ code: sc, name: String(s.getValue('u_name') || '') });
        }
        if (lab) sites.unshift({ code: 'LAB', name: 'Lab' });
        var model = String(facts.model || '').toLowerCase(), maker = String(facts.manufacturer || '').toLowerCase();
        var vm = N.isVirtualMachine(facts);
        var list = [];
        var q = new GlideRecord(T.sequence);
        q.addQuery('u_active', true);
        q.query();
        while (q.next()) {
            var isLabSeq = String(q.getValue('u_lab')) === '1' || String(q.getValue('u_lab')) === 'true';
            if (isLabSeq && !lab) continue;
            if (vendor && vendor.sequences && vendor.sequences.indexOf(q.getUniqueValue()) < 0) continue;
            var v = new GlideRecord(T.version);
            if (!q.getValue('u_current_version') || !v.get(q.getValue('u_current_version')) || v.getValue('u_state') !== 'approved') continue;
            var wipe = IntuneImagingPlan.isWipe(U.parseJson(v.getValue('u_steps'), []) || []), repair = IntuneImagingPlan.isRepair(v);
            if ((String(q.getValue('u_menu')) === '0' || String(q.getValue('u_menu')) === 'false') && !(wipe && inServiceNow)) continue;
            var models = String(q.getValue('u_models') || '').toLowerCase().split(/\s*[,;\n]\s*/).filter(function (x) { return x !== ''; });
            var match = false;
            for (var i = 0; i < models.length; i++) if ((model && model.indexOf(models[i]) > -1) || (maker && maker.indexOf(models[i]) > -1)) match = true;
            var rel = String(v.getValue('u_windows_release') || '');
            // (27f) A version pinned to one exact build may leave the release empty: the build's own release names it.
            if (!rel && v.getValue('u_windows_version')) { var pw = new GlideRecord(T.windows); if (pw.get(v.getValue('u_windows_version'))) rel = String(pw.getValue('u_release') || ''); }
            list.push({ id: q.getUniqueValue(), name: String(q.getValue('u_name')), description: String(q.getValue('u_description') || ''),
                windows: repair ? '' : IntuneImagingPlan.releaseLabel(rel), finish: String(q.getValue('u_finish') || 'entra'),
                join: String(q.getValue('u_finish')) === 'hybrid' ? 'domain' : 'entra', wipe: wipe, repair: repair, rel: repair ? '' : rel.toUpperCase(),
                minutes: parseInt(q.getValue('u_minutes'), 10) || null, recommended: match, lab: isLabSeq,
                order: parseInt(q.getValue('u_order'), 10) || 100, version: parseInt(v.getValue('u_version'), 10) || null });
        }
        // Wipes last (a wipe is never the preselected choice), repairs before them, then sequences whose model rule matches this device,
        // then order and name. (42) The start screens group by groupOrder and sort each group by menuOrder (the sequence's order), then name.
        list.sort(function (a, b) {
            return ((a.wipe ? 2 : a.repair ? 1 : 0) - (b.wipe ? 2 : b.repair ? 1 : 0)) || ((b.recommended ? 1 : 0) - (a.recommended ? 1 : 0)) || (a.order - b.order) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
        });
        // Recommended: at most one, and only a sequence whose own model rule matches this device. No match: none is.
        for (var w = 0, rec = false; w < list.length; w++) { list[w].recommended = !rec && !list[w].wipe && !list[w].repair && list[w].recommended === true; if (list[w].recommended) rec = true; }
        // (29c) An "Are you sure?" (confirm) on unusual picks, from at most three grouped queries. Never breaks the menu.
        try { this.addConfirms(list, { serial: serial, maker: String(facts.manufacturer || ''), model: String(facts.model || ''), site: site ? site.code : '', lab: lab }); }
        catch (ce) { gs.warn('Nimbus menu confirm failed: ' + (ce && ce.message ? ce.message : ce)); }
        for (var j = 0; j < list.length; j++) { list[j].menuOrder = list[j].order; delete list[j].order; delete list[j].rel; }
        var defaultId = IntuneImagingMenu.markDefault(list, this.settings);
        var typable = !vendor && !(techUid && this.siteScope(techUid));
        var startedBy = 'Office network' + (site ? ' (' + site.code + ')' : '');
        if (vendor) startedBy = vendor.label;
        else if (techUid) { var u = new GlideRecord('sys_user'); startedBy = u.get(techUid) ? String(u.getDisplayValue()) : 'Technician'; }
        else if (String(c.getValue('u_menu_source')) === 'lab') startedBy = 'Lab device menu';
        else if (String(c.getValue('u_menu_source')) === 'global') startedBy = 'Global tech password';
        return {
            startedBy: startedBy,
            // siteTypable (typeSite, its older name): a technician may also type a code not in sites, 2 to 5 letters or digits
            // (sitePattern); Start names the device with it and the admins are told to add it to Sites. Never for a vendor, nor for a
            // technician limited to some sites (a new code is never one of them).
            naming: { site: site ? site.code : null, siteFrom: site ? site.source : 'none', siteText: site ? site.from : '', lastName: last ? last.name : null, suffix: suffix, sites: sites,
                siteTypable: typable, typeSite: typable, sitePattern: N.SITE_PATTERN,
                // A virtual machine only: the tech may type the whole name (Start's name); a physical device keeps the fixed rule.
                nameEditable: vm, namePattern: vm ? N.VM_NAME_PATTERN : null },
            // The last sequence and site started by this tech or at this bench in the last 4 hours: preselect them.
            bench: bench ? { sequenceId: bench.sequenceId || null, site: bench.site || null, at: IntuneImagingUtil.iso((function (g) { g.setNumericValue(bench.at); return g; })(new GlideDateTime())) } : null,
            sequences: list,
            device: { known: !!last, lastName: last ? last.name : null, lastImaged: IntuneImagingNaming.lastImaged(serial) },
            userFiles: this.userFilesOffer(serial),
            // The job set up in advance for this serial, still waiting: Start with the same sequence runs it (no secrets).
            waitingJob: this.waitingJobFor(serial, found),
            // (70) The same job in full, for the start screens to offer first ("Scheduled for this device"): one key sends
            // { scheduledJob: number } to boot/menu/{code}/start. Null when nothing is scheduled.
            scheduledJob: scheduled,
            confirmHoldSeconds: U.getInt(this.settings, 'nimbus.menu.confirm_hold_seconds', 0, 10),
            // (42) The order of the menu's groups (Settings, Boot menu): w11, w10, repair, other, wipe. Groups still come from what a
            // sequence is; an id left out keeps its usual place.
            groupOrder: IntuneImagingMenu.groupOrder(this.settings),
            // (73) The task sequence an admin made the default (Settings, Boot Menu), when this device is offered it; that sequence also
            // carries default: true. The start screens preselect it unless scheduledJob or bench names another. Null: today's behaviour.
            defaultSequenceId: defaultId,
            askOwner: true, askTicket: true
        };
    },
    // (29c) menu.sequences[].confirm, plain words the device shows on Start (Enter twice), for a pick unusual for this device:
    // Windows 10 on a model with no Windows 10 Ready job in the last 180 days; Hybrid at a site where most Ready jobs of the last
    // 90 days (3 or more) are cloud only, or the other way round; Wipe and Retire on a device with a Ready job in the last 30
    // days. Lab devices are compared with lab jobs, real ones with real jobs. One query per rule, only when a sequence needs it.
    addConfirms: function (list, o) {
        var U = IntuneImagingUtil, T = U.TABLES, ago = function (d) { return U.later(-d * 86400).getValue(); }, add = function (s, text) { s.confirm = s.confirm ? s.confirm + ' ' + text : text; };
        var ready = function (g, days) { g.addQuery('u_state', 'IN', 'ready,closed'); g.addQuery('u_finished', '>=', ago(days)); g.addQuery('u_lab', o.lab); };
        var w10 = list.filter(function (s) { return !s.wipe && !s.repair && /^W10/.test(s.rel || ''); });
        if (w10.length && o.maker && o.model) {
            var g = new GlideRecord(T.job);
            g.addQuery('u_manufacturer', o.maker);
            g.addQuery('u_model', o.model);
            g.addQuery('u_windows_version.u_release', 'STARTSWITH', 'W10');
            ready(g, 180);
            g.setLimit(1);
            g.query();
            if (!g.hasNext()) w10.forEach(function (s) { add(s, 'No ' + o.model + ' has been imaged with Windows 10 in the last 180 days. Are you sure you want Windows 10 on this device?'); });
        }
        var joins = list.filter(function (s) { return !s.wipe && !s.repair; });
        if (joins.length && o.site && o.site !== 'UNK') {
            var a = new GlideAggregate(T.job), n = { hybrid: 0, entra: 0 }, total = 0;
            a.addQuery('u_site_code', o.site);
            ready(a, 90);
            a.addAggregate('COUNT');
            a.groupBy('u_finish');
            a.query();
            while (a.next()) {
                var c = parseInt(a.getAggregate('COUNT'), 10) || 0, k = String(a.getValue('u_finish')) === 'hybrid' ? 'hybrid' : 'entra';
                n[k] += c;
                total += c;
            }
            if (total >= 3) joins.forEach(function (s) {
                if (s.finish === 'hybrid' && n.entra * 2 > total) add(s, 'Most devices imaged at ' + o.site + ' in the last 90 days were set up cloud only (Microsoft Entra), not hybrid. Are you sure you want a hybrid (domain) join?');
                else if (s.finish !== 'hybrid' && n.hybrid * 2 > total) add(s, 'Most devices imaged at ' + o.site + ' in the last 90 days were joined to the domain (hybrid). Are you sure you want this device cloud only (Microsoft Entra)?');
            });
        }
        var wipes = list.filter(function (s) { return s.wipe; });
        if (wipes.length && o.serial) {
            var r = new GlideRecord(T.job);
            r.addQuery('u_serial', o.serial);
            ready(r, 30);
            r.orderByDesc('u_finished');
            r.setLimit(1);
            r.query();
            if (r.next()) {
                var days = Math.floor((U.nowMs() - U.msOf(r.getValue('u_finished'))) / 86400000);
                var when = days < 1 ? 'today' : days === 1 ? 'yesterday' : days + ' days ago';
                wipes.forEach(function (s) { add(s, 'This device was imaged ' + when + ' (' + r.getValue('u_number') + '), so it may be in use. Wipe and Retire erases it for good. Are you sure?'); });
            }
        }
        return list;
    },
    // { sequenceId, sequence, setUpBy, software } of the serial's waiting assignment job, or null.
    waitingJobFor: function (serial, found) {
        if (found === undefined) found = this.p.findAssignment(serial);
        if (!found) return null;
        var j = found.job, sw = (IntuneImagingUtil.parseJson(j.getValue('u_facts'), {}) || {}).software || null;
        return { sequenceId: String(j.getValue('u_sequence') || ''), sequence: String(j.u_sequence.getDisplayValue() || ''),
            setUpBy: String(found.assignment.u_assigned_by.getDisplayValue() || j.u_requested_by.getDisplayValue() || 'A technician'),
            software: IntuneImagingStart.softwareText(sw) || 'No software' };
    },
    // (70) menu.scheduledJob: the serial's scheduled job, or null. { number, sequenceId, sequence, scheduledBy, scheduledAt, site,
    // deviceName, owner, ticket, software, wipe, startable, why }. startable is false (why says so) when the code that opened the
    // menu may not start it: a vendor code that does not cover its sequence, or a technician limited to other sites.
    scheduledJobFor: function (found, vendor, techUid) {
        if (!found) return null;
        var U = IntuneImagingUtil, j = found.job, a = found.assignment, sw = (U.parseJson(j.getValue('u_facts'), {}) || {}).software || null;
        var site = String(j.getValue('u_site_code') || '').toUpperCase(), seq = String(j.getValue('u_sequence') || ''), why = '', wipe = false;
        if (site === 'UNK') site = '';
        if (vendor && vendor.sequences && vendor.sequences.indexOf(seq) < 0) why = 'Your vendor code does not cover this task sequence. Ask IT to start it.';
        else if (techUid && site) { try { this.p.checkSiteAccess(site, techUid); } catch (se) { why = 'This job is for ' + site + ', and your tech code only covers your own sites. Ask IT to start it.'; } }
        try { var v = new GlideRecord(U.TABLES.version); if (v.get(j.getValue('u_sequence_version'))) wipe = IntuneImagingPlan.isWipe(U.parseJson(v.getValue('u_steps'), []) || []); } catch (we) { wipe = false; }
        var by = String(a.u_assigned_by.getDisplayValue() || j.u_requested_by.getDisplayValue() || 'A technician');
        return { number: String(j.getValue('u_number') || ''), sequenceId: seq, sequence: String(j.u_sequence.getDisplayValue() || ''),
            scheduledBy: by, scheduledAt: U.iso(a.getValue('sys_created_on')),
            // (75c) The age by ServiceNow's clock, since the boot image's clock is not trusted.
            minutesAgo: Math.max(0, Math.round((new GlideDateTime().getNumericValue() - new GlideDateTime(a.getValue('sys_created_on')).getNumericValue()) / 60000)),
            site: site || null, deviceName: String(j.getValue('u_device_name') || '') || null,
            owner: String(j.u_owner.getDisplayValue() || '') || null, ticket: String(j.getValue('u_ticket') || '') || null,
            software: IntuneImagingStart.softwareText(sw) || 'No software', wipe: wipe, startable: !why, why: why || null,
            // (81) Bulk Imaging, additive: { id, number, index, total, text, responsible } when the job is part of a batch, else null.
            batch: IntuneImagingBatch.deviceInfo(j) };
    },
    // (70) How a start at the device was opened, for the timeline: "with <name>'s tech code", "from the office network", ...
    startedHow: function (who) {
        var k = String(who && who.kind || ''), name = String(who && (who.name || who.label) || 'a technician');
        if (k === 'personal' || k === 'five_minute' || k === 'userpin') return 'with ' + name + '\'s tech code';
        if (k === 'vendor') return 'with ' + name + '\'s vendor code';
        if (k === 'scan') return 'with ' + name + '\'s phone scan';
        if (k === 'office') return 'from the office network';
        if (k === 'lab') return 'from the lab device menu';
        if (k === 'global') return 'with the global tech password';
        return 'by ' + name;
    },
    // Keep the user's files: offered only once the restore runs (IntuneImagingUtil.userFilesAvailable), and only when the
    // device's last user is known (the same-owner rule). reason says why it is not offered.
    userFilesOffer: function (serial) {
        if (!IntuneImagingUtil.userFilesAvailable()) return { offered: false, owner: null, reason: 'not_available', why: 'Keeping user files is not available yet.' };
        var o = IntuneImagingNaming.lastOwner(serial);
        return { offered: !!o, owner: o ? o.name : null, reason: o ? null : 'no_earlier_user', why: o ? 'Last used by ' + o.name + ' (' + o.where + ')' : 'No earlier user is known for this device' };
    },

    type: 'IntuneImagingMenu'
};

// ---------- tech code helpers shared with the pages (no processor needed) ----------
// The two settings: how many days a code lasts (7 to 365) and how many days before it ends its owner is warned (1 to 60,
// always less than the lifetime).
// Every read and write of u_intune_img_access in this file goes through here. setWorkflow(false) skips the
// "tech code rows stay hidden" query rule (business_rules/codeRowsHidden.js), which hides kind techcode and vendor rows
// from lists, exports and the Table API; no other business rule runs on this table.
// (42) The boot menu's group order from nimbus.menu.group_order: the known group ids (w11, w10, repair, other, wipe) in the order
// an admin set, each once; ids it leaves out follow in their usual order, so the device always gets all five.
IntuneImagingMenu.GROUPS = ['w11', 'w10', 'repair', 'other', 'wipe'];
IntuneImagingMenu.groupOrder = function (settings) {
    var G = IntuneImagingMenu.GROUPS, out = [];
    var set = String(IntuneImagingUtil.get(settings, 'nimbus.menu.group_order') || '').toLowerCase().split(/[\s,;]+/);
    for (var i = 0; i < set.length; i++) if (G.indexOf(set[i]) >= 0 && out.indexOf(set[i]) < 0) out.push(set[i]);
    for (var j = 0; j < G.length; j++) if (out.indexOf(G[j]) < 0) out.push(G[j]);
    return out;
};
// (73) nimbus.menu.default_sequence: marks that sequence default: true in list when it is there and is not a wipe or a repair, and
// returns its id, or null (not set, or not offered to this device or tech). Never changes the order and never fails.
IntuneImagingMenu.markDefault = function (list, settings) {
    var id = '', hit = null;
    try { id = String(IntuneImagingUtil.get(settings, 'nimbus.menu.default_sequence') || '').replace(/^\s+|\s+$/g, ''); } catch (e) { id = ''; }
    for (var i = 0; i < (list || []).length; i++) {
        if (list[i]['default']) delete list[i]['default'];
        if (id && !hit && list[i].id === id && !list[i].wipe && !list[i].repair) hit = list[i];
    }
    if (!hit) return null;
    hit['default'] = true;
    return hit.id;
};
IntuneImagingMenu.accessGr = function () {
    var r = new GlideRecord(IntuneImagingUtil.TABLES.access);
    r.setWorkflow(false);
    return r;
};
IntuneImagingMenu.tcDays = function (settings) {
    var U = IntuneImagingUtil, e = U.getInt(settings, 'nimbus.techcode.expire_days', 7, 365), w = U.getInt(settings, 'nimbus.techcode.warn_days', 1, 60);
    return { expire: e, warn: Math.min(w, e - 1) };
};
// When a code stops, in ms (0: no code). Personal: made plus the lifetime, so a changed lifetime applies to every code. Vendor:
// the end of their end date, or the lifetime counted to the end of its last day if that comes first.
IntuneImagingMenu.tcExpiresMs = function (row, days) {
    var U = IntuneImagingUtil, made = row.getValue('u_code_made');
    if (!made) return 0;
    var ms = U.msOf(made) + days.expire * 86400000;
    if (String(row.getValue('u_kind')) === 'vendor') {
        var end = U.msOf(row.getValue('u_ends_on'));
        ms = end ? Math.min(end, ms + 86400000) : ms;
    }
    return ms;
};
IntuneImagingMenu.gdt = function (ms) {
    var g = new GlideDateTime();
    g.setNumericValue(ms);
    return g;
};
// Tech code days (expiry, a vendor's end date) are counted in the system time zone (the instance's default), never the signed-in
// person's, so the device, the technician's page and the admin's page always name the same day.
IntuneImagingMenu.sysGdt = function (ms) {
    var g = IntuneImagingMenu.gdt(ms === undefined ? IntuneImagingUtil.nowMs() : ms), tz = String(gs.getProperty('glide.sys.default.tz') || '');
    if (tz) g.setTimeZone(tz);
    return g;
};
// The day (yyyy-MM-dd) of ms in the system time zone.
IntuneImagingMenu.localDay = function (ms) {
    return String(IntuneImagingMenu.sysGdt(ms).getLocalDate().getValue());
};
// The day n calendar days after the day of ms (system time zone).
IntuneImagingMenu.dayPlus = function (ms, n) {
    var g = IntuneImagingMenu.sysGdt(ms);
    g.addDaysLocalTime(n);
    return String(g.getLocalDate().getValue());
};
// Whole days from today to the day a code stops (system time zone), at least 1 while it still works: a code that stops at the
// end of Nov 16 has 10 days left on Nov 6, at any hour.
IntuneImagingMenu.daysLeft = function (exp, now) {
    var a = IntuneImagingMenu.localDay(now).split('-'), b = IntuneImagingMenu.localDay(exp).split('-');
    return Math.max(1, Math.round((Date.UTC(+b[0], +b[1] - 1, +b[2]) - Date.UTC(+a[0], +a[1] - 1, +a[2])) / 86400000));
};
// The last second of a day (yyyy-MM-dd) in the system time zone, in ms. A day that does not exist rolls over (Feb 30 becomes
// Mar 2), so callers compare localDay of the answer with the day they asked for.
IntuneImagingMenu.dayEndMs = function (day) {
    var g = IntuneImagingMenu.sysGdt();
    try { g.setDisplayValueInternal(String(day) + ' 23:59:59'); } catch (e) { return 0; }
    return g.getNumericValue();
};
// "Nov 15" or "Nov 15, 2026".
IntuneImagingMenu.dayText = function (ms, withYear) {
    var d = IntuneImagingMenu.localDay(ms).split('-'), M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return M[parseInt(d[1], 10) - 1] + ' ' + parseInt(d[2], 10) + (withYear ? ', ' + d[0] : '');
};
// The expiry banner on every Imaging page (chrome.html): '' unless the signed-in technician's own code is within the warning
// days or has expired. Two small queries; never the code. { s: 'warn' | 'expired', e: expiry ISO, d: days left }.
IntuneImagingMenu.tcBanner = function () {
    var U = IntuneImagingUtil, uid = gs.getUserID();
    if (!U.isSysId(uid)) return '';
    var r = IntuneImagingMenu.accessGr();
    r.addQuery('u_kind', 'techcode');
    r.addQuery('u_user', uid);
    r.addQuery('u_active', true);
    r.addNotNullQuery('u_code_made');
    r.orderByDesc('sys_created_on');
    r.setLimit(1);
    r.query();
    if (!r.next() || !r.getValue('u_code_hash')) return '';
    var settings = {}, s = new GlideRecord(U.TABLES.setting);
    s.addQuery('u_name', 'IN', 'nimbus.techcode.expire_days,nimbus.techcode.warn_days');
    s.query();
    while (s.next()) settings[String(s.getValue('u_name'))] = String(s.getValue('u_value') || '');
    var days = IntuneImagingMenu.tcDays(settings), exp = IntuneImagingMenu.tcExpiresMs(r, days), now = U.nowMs();
    if (!exp) return '';
    var left = exp <= now ? 0 : IntuneImagingMenu.daysLeft(exp, now);
    if (exp > now && left > days.warn) return '';
    return encodeURIComponent(JSON.stringify({ s: exp <= now ? 'expired' : 'warn', e: U.iso(IntuneImagingMenu.gdt(exp)), d: Math.max(0, left) }));
};
// The job page's Started By line for a job started from the device menu, or '' for other jobs (the source label stays).
// "Started from the device menu by Pat Example with their tech code, at site CHI."
IntuneImagingMenu.startedByText = function (job) {
    var U = IntuneImagingUtil, w = String(job.getValue('u_started_with') || '');
    var by = String(job.u_requested_by.getDisplayValue() || '') || 'a technician', site = String(job.getValue('u_site_code') || '').toUpperCase();
    var at = (site ? ', at site ' + site : '') + '.', head = 'Started from the device menu by ';
    if (w === 'personal') return head + by + ' with their tech code' + at;
    if (w === 'vendor') {
        // Saved with the job at Start (menuStart). Jobs started before that was saved read the vendor's row as it is now.
        var v = U.parseJson(job.getValue('u_started_by'), null);
        if (!v || !v.name) {
            var r = IntuneImagingMenu.accessGr();
            if (!r.get(String(job.getValue('u_tech_code') || ''))) return 'Started from the device menu with a vendor or contractor code' + at;
            v = { name: String(r.getValue('u_vendor_name') || 'a vendor'), company: String(r.getValue('u_vendor_company') || ''), issuedBy: String(r.u_code_by.getDisplayValue() || '') };
        }
        return head + v.name + ' (' + (v.company ? v.company + ', ' : '') + 'contractor) with their tech code, issued by ' + (v.issuedBy || 'an admin') + at;
    }
    if (w === 'scan') {
        // Saved at Start (menuStart), so a job set up in advance names the technician who scanned, not the one who set it up.
        var sv = U.parseJson(job.getValue('u_started_by'), null);
        return head + (sv && sv.name ? String(sv.name) : by) + ' with a phone scan' + at;
    }
    if (w === 'userpin') return head + by + ' with their user ID and PIN' + at;
    if (w === 'five_minute') return head + by + ' with a 5-minute code' + at;
    if (w === 'global') return 'Started from the device menu with the global tech password' + at;
    if (w === 'office') return 'Started from the device menu on the office network' + at;
    if (w === 'lab') return 'Started from the lab device menu' + at;
    return '';
};
