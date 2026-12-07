/**
 * Nimbus naming rule (architecture 4a): SCCM's OSDNameComputer rule, {SITE}-{L|D|T}{last 10 of serial}.
 * Site from the chosen site, else the new owner's location, else (suggestSite) the device's network
 * and its last known name: at an office the network first (as SCCM did), away from the office or
 * before it has booted the last known name first (a home network can sit on an office's range).
 * Else none (UNK: the tech must pick the site before Start). Lab serials (NIMTEST*, NIMCONTRACT*)
 * use the site LAB and may take a lab name. Every site has a source: chosen, typed (a technician's new code, not in Sites
 * yet), owner, subnet, last_name or lab, and a from text for people.
 * Source of truth: servicenow/script_includes/IntuneImagingNaming.js.
 */
var IntuneImagingNaming = Class.create();
IntuneImagingNaming.prototype = {
    initialize: function () {},
    type: 'IntuneImagingNaming'
};

// SMBIOS chassis types: laptops (SCCM's list plus 14, Sub Notebook, 2026-10-01) and tablets.
IntuneImagingNaming.LAPTOP = [8, 9, 10, 14, 31, 32];
IntuneImagingNaming.TABLET = [11, 30];

IntuneImagingNaming.isLabSerial = function (serial) {
    return /^NIM(TEST|CONTRACT)/i.test(String(serial || ''));
};
IntuneImagingNaming.chassisLetter = function (types) {
    var list = IntuneImagingUtil.isArray(types) ? types : [];
    var i;
    for (i = 0; i < list.length; i++) if (IntuneImagingNaming.LAPTOP.indexOf(Number(list[i])) >= 0) return 'L';
    for (i = 0; i < list.length; i++) if (IntuneImagingNaming.TABLET.indexOf(Number(list[i])) >= 0) return 'T';
    return 'D';
};
IntuneImagingNaming.cleanSerial = function (serial) {
    return String(serial || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
};
IntuneImagingNaming.buildName = function (siteCode, letter, serial) {
    return String(siteCode).toUpperCase() + '-' + letter + IntuneImagingNaming.cleanSerial(serial).slice(-10);
};
IntuneImagingNaming.isValidName = function (name) {
    return /^[A-Za-z0-9][A-Za-z0-9-]{0,14}$/.test(String(name || ''));
};
// A virtual machine, by the make and model the device reported at hello: the engine's own rule (Test-NimbusVirtualMachine), so
// ServiceNow and the device agree. A Surface is "Microsoft Corporation" too, but never "Virtual Machine".
IntuneImagingNaming.isVirtualMachine = function (facts) {
    var maker = String(facts && facts.manufacturer || ''), model = String(facts && facts.model || ''), m = maker + ' ' + model;
    if (/microsoft/i.test(maker) && /virtual machine/i.test(model)) return true;
    return /vmware|virtualbox|innotek|qemu|\bkvm\b|\bxen\b|parallels|bochs|bhyve|openstack|amazon ec2|google compute engine|cloud hypervisor/i.test(m);
};
// A virtual machine's name may be typed whole on the device (the menu's naming.nameEditable): up to 15 letters, digits and
// hyphens, starting with a letter or digit, not all digits. Physical devices keep the fixed rule (site, letter, serial).
IntuneImagingNaming.VM_NAME_PATTERN = '^[A-Za-z0-9][A-Za-z0-9-]{0,14}$';
IntuneImagingNaming.typedVmName = function (name) {
    var n = String(name || '').replace(/^\s+|\s+$/g, '');
    if (!n) return '';
    if (n.length > 15) IntuneImagingUtil.fail(400, 'bad_name', 'A device name can be 15 characters at most.');
    if (!new RegExp(IntuneImagingNaming.VM_NAME_PATTERN).test(n)) IntuneImagingUtil.fail(400, 'bad_name', 'A device name uses only letters, digits and hyphens, and starts with a letter or digit.');
    if (/^\d+$/.test(n)) IntuneImagingUtil.fail(400, 'bad_name', 'A device name cannot be all digits.');
    return n.toUpperCase();
};

IntuneImagingNaming.siteByCode = function (code) {
    var gr = new GlideRecord(IntuneImagingUtil.TABLES.site);
    gr.addQuery('u_code', String(code).toUpperCase());
    gr.addQuery('u_active', true);
    gr.setLimit(1);
    gr.query();
    return gr.next() ? { code: String(gr.getValue('u_code')).toUpperCase(), sysId: gr.getUniqueValue(), timeZone: IntuneImagingNaming.timeZone(gr.getValue('u_time_zone')) } : null;
};
// The Windows time zone IDs a site can have: the engine's own list ($script:NimbusTimeZoneIds in engine/NimbusSteps.psm1), so a
// site never sends a name the device would pass over. Keep the two lists the same.
IntuneImagingNaming.TIME_ZONES = [
    'Afghanistan Standard Time', 'Alaskan Standard Time', 'Aleutian Standard Time', 'Altai Standard Time',
    'Arab Standard Time', 'Arabian Standard Time', 'Arabic Standard Time', 'Argentina Standard Time',
    'Astrakhan Standard Time', 'Atlantic Standard Time', 'AUS Central Standard Time', 'Aus Central W. Standard Time',
    'AUS Eastern Standard Time', 'Azerbaijan Standard Time', 'Azores Standard Time', 'Bahia Standard Time',
    'Bangladesh Standard Time', 'Belarus Standard Time', 'Bougainville Standard Time', 'Canada Central Standard Time',
    'Cape Verde Standard Time', 'Caucasus Standard Time', 'Cen. Australia Standard Time', 'Central America Standard Time',
    'Central Asia Standard Time', 'Central Brazilian Standard Time', 'Central Europe Standard Time',
    'Central European Standard Time', 'Central Pacific Standard Time', 'Central Standard Time',
    'Central Standard Time (Mexico)', 'Chatham Islands Standard Time', 'China Standard Time', 'Cuba Standard Time',
    'Dateline Standard Time', 'E. Africa Standard Time', 'E. Australia Standard Time', 'E. Europe Standard Time',
    'E. South America Standard Time', 'Easter Island Standard Time', 'Eastern Standard Time', 'Eastern Standard Time (Mexico)',
    'Egypt Standard Time', 'Ekaterinburg Standard Time', 'Fiji Standard Time', 'FLE Standard Time', 'Georgian Standard Time',
    'GMT Standard Time', 'Greenland Standard Time', 'Greenwich Standard Time', 'GTB Standard Time', 'Haiti Standard Time',
    'Hawaiian Standard Time', 'India Standard Time', 'Iran Standard Time', 'Israel Standard Time', 'Jordan Standard Time',
    'Kaliningrad Standard Time', 'Kamchatka Standard Time', 'Korea Standard Time', 'Libya Standard Time',
    'Line Islands Standard Time', 'Lord Howe Standard Time', 'Magadan Standard Time', 'Magallanes Standard Time',
    'Marquesas Standard Time', 'Mauritius Standard Time', 'Mid-Atlantic Standard Time', 'Middle East Standard Time',
    'Montevideo Standard Time', 'Morocco Standard Time', 'Mountain Standard Time', 'Mountain Standard Time (Mexico)',
    'Myanmar Standard Time', 'N. Central Asia Standard Time', 'Namibia Standard Time', 'Nepal Standard Time',
    'New Zealand Standard Time', 'Newfoundland Standard Time', 'Norfolk Standard Time', 'North Asia East Standard Time',
    'North Asia Standard Time', 'North Korea Standard Time', 'Omsk Standard Time', 'Pacific SA Standard Time',
    'Pacific Standard Time', 'Pacific Standard Time (Mexico)', 'Pakistan Standard Time', 'Paraguay Standard Time',
    'Qyzylorda Standard Time', 'Romance Standard Time', 'Russia Time Zone 10', 'Russia Time Zone 11', 'Russia Time Zone 3',
    'Russian Standard Time', 'SA Eastern Standard Time', 'SA Pacific Standard Time', 'SA Western Standard Time',
    'Saint Pierre Standard Time', 'Sakhalin Standard Time', 'Samoa Standard Time', 'Sao Tome Standard Time',
    'Saratov Standard Time', 'SE Asia Standard Time', 'Singapore Standard Time', 'South Africa Standard Time',
    'South Sudan Standard Time', 'Sri Lanka Standard Time', 'Sudan Standard Time', 'Syria Standard Time',
    'Taipei Standard Time', 'Tasmania Standard Time', 'Tocantins Standard Time', 'Tokyo Standard Time', 'Tomsk Standard Time',
    'Tonga Standard Time', 'Transbaikal Standard Time', 'Turkey Standard Time', 'Turks And Caicos Standard Time',
    'Ulaanbaatar Standard Time', 'US Eastern Standard Time', 'US Mountain Standard Time', 'UTC', 'UTC-02', 'UTC-08', 'UTC-09',
    'UTC-11', 'UTC+12', 'UTC+13', 'Venezuela Standard Time', 'Vladivostok Standard Time', 'Volgograd Standard Time',
    'W. Australia Standard Time', 'W. Central Africa Standard Time', 'W. Europe Standard Time', 'W. Mongolia Standard Time',
    'West Asia Standard Time', 'West Bank Standard Time', 'West Pacific Standard Time', 'Yakutsk Standard Time',
    'Yukon Standard Time'
];
// A Windows time zone ID as the list spells it ('' when it is not one).
IntuneImagingNaming.timeZone = function (v) {
    var x = String(v || '').replace(/^\s+|\s+$/g, '').toLowerCase(), L = IntuneImagingNaming.TIME_ZONES;
    if (!x) return '';
    for (var i = 0; i < L.length; i++) if (L[i].toLowerCase() === x) return L[i];
    return '';
};
IntuneImagingNaming.siteForUser = function (userId) {
    if (!userId) return null;
    var u = new GlideRecord('sys_user');
    if (!u.get(userId) || !u.getValue('location')) return null;
    var gr = new GlideRecord(IntuneImagingUtil.TABLES.site);
    gr.addQuery('u_location', u.getValue('location'));
    gr.addQuery('u_active', true);
    gr.setLimit(1);
    gr.query();
    return gr.next() ? { code: String(gr.getValue('u_code')).toUpperCase(), from: 'the new owner\'s location', source: 'owner' } : null;
};
IntuneImagingNaming.siteForIp = function (ip) {
    var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip || ''));
    if (!m) return null;
    var net = m[1] + '.' + m[2] + '.' + m[3] + '.0';
    var gr = new GlideRecord(IntuneImagingUtil.TABLES.site);
    gr.addQuery('u_active', true);
    gr.addQuery('u_subnets', 'CONTAINS', net);
    gr.query();
    while (gr.next()) {
        var lines = String(gr.getValue('u_subnets') || '').split(/[\s,;]+/);
        if (lines.indexOf(net) >= 0) {
            return { code: String(gr.getValue('u_code')).toUpperCase(), from: 'the network, ' + m[1] + '.' + m[2] + '.' + m[3] + '.x', source: 'subnet' };
        }
    }
    return null;
};
// The device's last known name, or null: IntuneSync keeps the CMDB in step with Intune, so the CMDB
// computer with this serial carries the name Intune last had; else the name an earlier Nimbus job gave it.
IntuneImagingNaming.lastKnownName = function (serial) {
    serial = String(serial || '');
    if (!serial || IntuneImagingNaming.isLabSerial(serial)) return null;
    var ci = new GlideRecord('cmdb_ci_computer');
    ci.addQuery('serial_number', serial);
    ci.addNotNullQuery('name');
    ci.orderByDesc('sys_updated_on');
    ci.setLimit(1);
    ci.query();
    if (ci.next()) return { name: String(ci.getValue('name')), where: 'IntuneSync' };
    var job = new GlideRecord(IntuneImagingUtil.TABLES.job);
    job.addQuery('u_serial', serial);
    job.addNotNullQuery('u_device_name');
    job.addQuery('u_state', 'IN', 'ready,closed');
    job.orderByDesc('sys_created_on');
    job.setLimit(1);
    job.query();
    return job.next() ? { name: String(job.getValue('u_device_name')), where: 'an earlier Nimbus job' } : null;
};
// The device's last user, or null: the CMDB computer's Assigned To (IntuneSync keeps it in step with Intune's primary
// user), else the owner of its last finished Nimbus job. Lab serials use Nimbus jobs only.
IntuneImagingNaming.lastOwner = function (serial) {
    serial = String(serial || '');
    if (!serial) return null;
    if (!IntuneImagingNaming.isLabSerial(serial)) {
        var ci = new GlideRecord('cmdb_ci_computer');
        ci.addQuery('serial_number', serial);
        ci.addNotNullQuery('assigned_to');
        ci.orderByDesc('sys_updated_on');
        ci.setLimit(1);
        ci.query();
        if (ci.next()) return { id: String(ci.getValue('assigned_to')), name: String(ci.assigned_to.getDisplayValue() || ''), where: 'IntuneSync' };
    }
    var job = new GlideRecord(IntuneImagingUtil.TABLES.job);
    job.addQuery('u_serial', serial);
    job.addNotNullQuery('u_owner');
    job.addQuery('u_state', 'IN', 'ready,closed');
    job.orderByDesc('sys_created_on');
    job.setLimit(1);
    job.query();
    return job.next() ? { id: String(job.getValue('u_owner')), name: String(job.u_owner.getDisplayValue() || ''), where: 'an earlier Nimbus job' } : null;
};
// When Nimbus last finished imaging this device (ISO), or null.
IntuneImagingNaming.lastImaged = function (serial) {
    var job = new GlideRecord(IntuneImagingUtil.TABLES.job);
    job.addQuery('u_serial', String(serial || ''));
    job.addQuery('u_state', 'IN', 'ready,closed');
    job.addNotNullQuery('u_finished');
    job.orderByDesc('u_finished');
    job.setLimit(1);
    job.query();
    return job.next() ? IntuneImagingUtil.iso(job.getValue('u_finished')) : null;
};
// The site in the last known name: the part before the first dash, when it is an active site code
// (so older names like NYC-JSMITH count too). last: a lastKnownName result, to skip a second lookup.
IntuneImagingNaming.siteFromLastName = function (serial, last) {
    last = last === undefined ? IntuneImagingNaming.lastKnownName(serial) : last;
    if (!last) return null;
    var dash = last.name.indexOf('-'), prefix = dash > 0 ? last.name.slice(0, dash) : '';
    var site = /^[A-Za-z0-9]{2,6}$/.test(prefix) ? IntuneImagingNaming.siteByCode(prefix) : null;
    return site ? { code: site.code, from: 'its last known name, ' + last.name, source: 'last_name', lastName: last.name } : null;
};
// Where the device sits: true at an office (the boot menu without a PIN), false away from one (it
// asked for a PIN), undefined when unknown (an older boot image, or a claim).
IntuneImagingNaming.officeOf = function (claim) {
    var s = claim ? String(claim.getValue('u_menu_source') || '') : '';
    return s === 'office' ? true : s === 'pin' || s === 'userpin' ? false : undefined;
};
// Without a chosen site or a new owner: o.ip, o.serial, o.office, o.lab, o.last (optional). The office subnet comes first (a
// device on an office's network is at that office); only on the commonest home ranges away from an office does the last known
// name come first, since a home router can use the same range as an office.
IntuneImagingNaming.HOME_RANGES = ['192.168.0.0', '192.168.1.0', '192.168.2.0', '192.168.50.0', '192.168.68.0', '192.168.86.0', '192.168.100.0', '10.0.0.0', '10.0.1.0', '10.1.10.0'];
IntuneImagingNaming.suggestSite = function (o) {
    var net = IntuneImagingNaming.siteForIp(o.ip);
    var last = o.serial ? IntuneImagingNaming.siteFromLastName(o.serial, o.last) : null;
    var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/.exec(String(o.ip || ''));
    var home = m ? IntuneImagingNaming.HOME_RANGES.indexOf(m[1] + '.' + m[2] + '.' + m[3] + '.0') >= 0 : false;
    var s = !o.ip || (home && o.office !== true) ? (last || net) : (net || last);
    if (s) return s;
    return o.lab ? { code: 'LAB', from: 'lab', source: 'lab' } : null;
};
// Active sites' subnets as { '192.168.15.0': 'NYC' }, for many networkCheck calls at once (Insights).
IntuneImagingNaming.siteNets = function () {
    var out = {}, gr = new GlideRecord(IntuneImagingUtil.TABLES.site);
    gr.addQuery('u_active', true);
    gr.orderBy('u_code');
    gr.query();
    while (gr.next()) {
        var code = String(gr.getValue('u_code')).toUpperCase(), lines = String(gr.getValue('u_subnets') || '').split(/[\s,;]+/);
        for (var i = 0; i < lines.length; i++) if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.0$/.test(lines[i]) && !out[lines[i]]) out[lines[i]] = code;
    }
    return out;
};
// Whether a device is on an office network, from what the device reports about its own internal network. Never from the
// public address: guest Wi-Fi, phone hotspots and VPN exits share public addresses, and they change with the provider. The
// public address is only named in the sentence. Evidence, strongest first:
// - by 'domain': DHCP gave the device the domain's DNS suffix (Settings, Domain, or a subdomain of it) and a domain controller
//   answered it (facts.network.dnsSuffix and facts.network.dc.answered, from newer engines);
// - by 'subnet': the device's own address is in an active site's subnets and is not one of the commonest home ranges.
// Engines that do not report the domain facts yet fall back to the subnet.
// publicIp: the address ServiceNow saw (named in the sentence only). facts: the device facts (facts.network: ip, prefixLength,
// dnsSuffix, dhcpServer, dc { name, address, answered }). o (optional): { domain, nets } so many calls share one settings read
// and one Sites read (siteNets). Returns { office, by: 'domain'|'subnet'|'', site, text }, text being one plain sentence for
// timelines and logs. These are the device's own words: a hand-made hello can claim them, so each caller decides what each kind
// of evidence may unlock (never a bare subnet match on its own).
IntuneImagingNaming.networkCheck = function (publicIp, facts, o) {
    var U = IntuneImagingUtil, N = IntuneImagingNaming;
    o = o || {};
    var net = facts && U.isObject(facts.network) ? facts.network : {};
    var domain = String(o.domain !== undefined ? o.domain : U.get(U.loadSettings(), 'nimbus.domain.name')).toLowerCase().replace(/\s+/g, '').replace(/\.$/, '');
    var ip = String(net.ip || ''), m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/.exec(ip);
    var net24 = m ? m[1] + '.' + m[2] + '.' + m[3] + '.0' : '';
    var site = !net24 ? '' : o.nets ? (o.nets[net24] || '') : ((N.siteForIp(ip) || {}).code || '');
    var home = !!net24 && N.HOME_RANGES.indexOf(net24) >= 0;
    var suffix = String(net.dnsSuffix || '').toLowerCase().replace(/\s+/g, '').replace(/\.$/, '');
    var dc = U.isObject(net.dc) ? net.dc : null, dcName = dc ? String(dc.name || dc.address || '') : '';
    var reported = net.dnsSuffix !== undefined || net.dc !== undefined;
    var suffixOk = N.suffixOk(suffix, domain);
    var dcOk = !!dc && dc.answered === true;
    var by = suffixOk && dcOk ? 'domain' : (site && !home ? 'subnet' : '');
    var dcText = dcOk ? 'domain controller ' + (dcName ? dcName + ' ' : '') + 'answered' : 'no domain controller answered';
    var domainText = !domain ? 'no domain is set in Settings, so its DNS suffix is not checked' :
        !reported ? 'its engine does not report the DNS suffix or a domain controller check yet' :
        suffixOk ? 'DHCP gave the device the ' + suffix + ' DNS suffix' + (dcOk ? ' and ' : ', but ') + dcText :
        suffix ? 'DHCP gave the device the DNS suffix ' + suffix + ', not ' + domain + (dcOk ? ', though ' + dcText : '') :
        'DHCP gave the device no DNS suffix' + (dcOk ? ', though ' + dcText : '');
    var subnetText = !ip ? 'the device reported no address of its own' :
        site && (!home || by === 'domain') ? 'its address ' + ip + ' is in ' + site + '\'s subnets' :
        site ? 'its address ' + ip + ' is on a common home range, so it does not count as ' + site + '\'s subnet' :
        'its address ' + ip + ' is in no site\'s subnets';
    var office = !!by, parts = by === 'domain' ? [domainText, subnetText] : [subnetText, domainText];
    if (parts[0].indexOf('its ') === 0) parts[0] = 'the device\'s ' + parts[0].slice(4);
    var placed = office && (by === 'domain' || !home) ? site : '';
    var text = (office ? 'Office network' + (placed ? ' ' + placed : '') : 'Not an office network') + ': ' + parts.join('; ') +
        (publicIp ? ' (public address ' + publicIp + ', not used)' : '') + '.';
    return { office: office, by: by, site: placed, text: text };
};
// o: code (chosen by the tech), owner (sys_user sys_id), ip, serial, office, lab, allowNew (a technician, never a vendor: a
// typed code Sites does not have yet is used as a new site). Returns { code, from, source, isNew } or null (UNK).
IntuneImagingNaming.resolveSite = function (o) {
    var chosen = String(o.code || '').replace(/\s+/g, '').toUpperCase();
    if (chosen) {
        if (chosen === 'LAB' && o.lab) return { code: 'LAB', from: 'lab', source: 'lab' };
        if (IntuneImagingNaming.siteByCode(chosen)) return { code: chosen, from: 'chosen', source: 'chosen' };
        if (!o.allowNew) IntuneImagingUtil.fail(400, 'bad_request', 'Site ' + chosen + ' is not in Sites. Pick one of the sites.');
        return IntuneImagingNaming.typedSite(chosen);
    }
    var s = IntuneImagingNaming.siteForUser(o.owner);
    if (s) return s;
    return IntuneImagingNaming.suggestSite(o);
};
// A site code a technician typed that Sites does not have yet (a newly acquired office): 2 to 5 letters or digits, upper case.
// The device is named with it and the job records it (u_site_code); Sites itself does not change: the admins are told once per
// code to add it (noteNewSite, after the job exists). A code turned off in Sites stays off. Vendors never get here.
IntuneImagingNaming.SITE_PATTERN = '^[A-Z0-9]{2,5}$';
IntuneImagingNaming.typedSite = function (code) {
    var U = IntuneImagingUtil;
    if (!new RegExp(IntuneImagingNaming.SITE_PATTERN).test(code) || code === 'UNK' || code === 'LAB') U.fail(400, 'bad_request', 'A site code is 2 to 5 letters or digits, like NYC.');
    var any = new GlideRecord(U.TABLES.site);
    any.addQuery('u_code', code);
    any.setLimit(1);
    any.query();
    if (any.next()) U.fail(409, 'site_off', 'Site ' + code + ' is turned off in Sites. Ask an admin to turn it on, or pick another site.');
    return { code: code, from: 'a code the technician typed', source: 'typed', isNew: true };
};
// Windows allows 15 characters in a device name: a 4 or 5 letter site with a long serial goes past that.
IntuneImagingNaming.checkLength = function (siteCode, serial) {
    var n = String(siteCode).length + 2 + Math.min(10, IntuneImagingNaming.cleanSerial(serial).length);
    if (n > 15) IntuneImagingUtil.fail(400, 'name_too_long', 'With site ' + siteCode + ', the device name would be ' + n + ' characters long, and Windows allows 15. Use a shorter site code.');
};
// The admins hear once per code that a technician used a site Sites does not have: one IT alert (Imaging Status, the alert
// email, and the new_site notification in the phone app). Codes the admins have added to Sites since are dropped from the list,
// so a code added and later removed alerts again. Never fails the start that called it.
IntuneImagingNaming.NEW_SITES = 'nimbus.state.new_sites';
IntuneImagingNaming.noteNewSite = function (code, job, by) {
    var U = IntuneImagingUtil;
    try {
        var st = new IntuneImagingStatus(), seen = st.getState(IntuneImagingNaming.NEW_SITES), keep = {}, k;
        if (!U.isObject(seen)) seen = {};
        if (seen[code]) return false;
        for (k in seen) if (seen.hasOwnProperty(k) && !IntuneImagingNaming.siteByCode(k)) keep[k] = seen[k];
        keep[code] = { at: U.iso(new GlideDateTime()), job: String(job.getValue('u_number')) };
        st.setState(IntuneImagingNaming.NEW_SITES, keep);
        st.addAlert('warn', 'New site ' + code + ' was used on ' + job.getValue('u_number') + ' by ' + String(by || 'a technician') + '.' + IntuneImagingNaming.newSiteNetText(job) + ' Add it under Settings, Sites and Naming.');
        return true;
    } catch (e) { gs.warn('Nimbus: the new site alert was not recorded: ' + (e && e.message ? e.message : e)); return false; }
};
// The network clause of the new site alert: ' Its device was on 10.183.1.0, which is in no site yet.' (or '..., which belongs to
// CHI.'), from the job's address or, before the device picked up its job, its claim's. '' when the device reported none.
IntuneImagingNaming.newSiteNetText = function (job) {
    try {
        var N = IntuneImagingNaming, ip = String(job.getValue('u_ip') || '');
        if (!ip) {
            var c = new GlideRecord(IntuneImagingUtil.TABLES.claim);
            c.addQuery('u_job', job.getUniqueValue());
            c.setLimit(1);
            c.query();
            if (c.next()) ip = String(c.getValue('u_ip') || '');
        }
        var n = N.net24(ip);
        if (!n || !N.isPrivate24(n)) return '';
        var s = N.siteNetsAll().nets[n];
        return ' Its device was on ' + n + ', which ' + (s ? 'belongs to ' + s.code : 'is in no site yet') + '.';
    } catch (e) { return ''; }
};
// Where the name is already taken by another device, or null. Intune, Entra and AD checks come
// through the IntuneSync bridge later (architecture 4a and 8).
IntuneImagingNaming.nameInUse = function (name, serial) {
    var ci = new GlideRecord('cmdb_ci_computer');
    ci.addQuery('name', name);
    ci.addQuery('serial_number', '!=', serial);
    ci.addNotNullQuery('serial_number');
    ci.setLimit(1);
    ci.query();
    if (ci.next()) return 'the CMDB';
    var job = new GlideRecord(IntuneImagingUtil.TABLES.job);
    job.addQuery('u_device_name', name);
    job.addQuery('u_serial', '!=', serial);
    job.addQuery('u_state', 'NOT IN', 'closed,cancelled,rolled_back,ready');
    job.setLimit(1);
    job.query();
    if (job.next()) return 'another Nimbus job (' + job.getValue('u_number') + ')';
    return null;
};

// ---------- Suggested subnets (Settings, Sites and Naming) ----------
// Office networks devices reported during imaging that are not in any site yet. Evidence comes from real imaging jobs only (never
// lab jobs, lab serials, virtual machines, Enrollment Repairs or jobs the device never started): the device's own /24, the DNS
// suffix DHCP gave it (the company domain is the strong signal; a domain controller answer is a bonus, never required), the network
// it reported (a /23 or /22 that includes a site's subnet, or a gateway on a site's subnet), the site the job used and the owner's
// location. Claims only add devices seen. Computed live on each read from one job query and one claim query (subnetRows); the pure
// scorer (subnetSuggestions) does no lookups. Dismissals and the once-per-subnet alerts are kept in two state rows.
IntuneImagingNaming.SUBNET_DISMISSALS = 'nimbus.state.subnet_dismissals';
IntuneImagingNaming.SUBNET_ALERTED = 'nimbus.state.subnet_alerted';
IntuneImagingNaming.DISMISS_REASONS = { not_office: 'Not an office', home: 'Home network', vpn: 'VPN pool', lab: 'Lab network', later: 'Remind me in 30 days' };
// The /24 of an IPv4 address, written x.x.x.0 as Sites keeps them, or ''.
IntuneImagingNaming.net24 = function (ip) {
    var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/.exec(String(ip || '').replace(/^\s+|\s+$/g, ''));
    if (!m || parseInt(m[1], 10) > 255 || parseInt(m[2], 10) > 255 || parseInt(m[3], 10) > 255) return '';
    return parseInt(m[1], 10) + '.' + parseInt(m[2], 10) + '.' + parseInt(m[3], 10) + '.0';
};
// RFC 1918 only: 10/8, 172.16/12 and 192.168/16. Link-local, carrier NAT, loopback and public ranges are never office networks.
IntuneImagingNaming.isPrivate24 = function (net) {
    var p = String(net || '').split('.'), a = parseInt(p[0], 10), b = parseInt(p[1], 10);
    return p.length === 4 && (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168));
};
IntuneImagingNaming.netKey = function (net) {
    var p = String(net || '').split('.');
    return ((parseInt(p[0], 10) || 0) * 65536) + ((parseInt(p[1], 10) || 0) * 256) + (parseInt(p[2], 10) || 0);
};
// The ignore list (nimbus.subnets.ignore): one x.x.x.0 or x.x.0.0/16 per line. Returns the valid lines, in order, once each.
IntuneImagingNaming.parseIgnore = function (text) {
    var parts = String(text || '').split(/[\s,;]+/), out = [];
    for (var i = 0; i < parts.length; i++) {
        var x = parts[i];
        if (!x) continue;
        var wide = /\/16$/.test(x), net = IntuneImagingNaming.net24(x.replace(/\/(16|24)$/, ''));
        if (!net || (wide && !/^\d+\.\d+\.0\.0$/.test(net))) continue;
        var line = wide ? net + '/16' : net;
        if (out.indexOf(line) < 0) out.push(line);
    }
    return out;
};
IntuneImagingNaming.inIgnore = function (net, ignore) {
    var p = String(net || '').split('.'), two = p[0] + '.' + p[1] + '.';
    for (var i = 0; i < (ignore || []).length; i++) {
        var x = String(ignore[i]);
        if (x === net) return true;
        if (/\/16$/.test(x) && x.indexOf(two) === 0) return true;
    }
    return false;
};
// The company domain (Settings, Domain), lower case without a trailing dot, or ''.
IntuneImagingNaming.domainOf = function (settings) {
    return String(IntuneImagingUtil.get(settings, 'nimbus.domain.name') || '').toLowerCase().replace(/\s+/g, '').replace(/\.$/, '');
};
// The DNS suffix is the domain or a subdomain of it (networkCheck's rule).
IntuneImagingNaming.suffixOk = function (suffix, domain) {
    var s = String(suffix || '').toLowerCase().replace(/\s+/g, '').replace(/\.$/, ''), d = String(domain || '').toLowerCase();
    return !!d && !!s && (s === d || s.slice(-d.length - 1) === '.' + d);
};
// Every site's subnets, turned off ones too (subnetClash checks them all): { nets: { '10.1.2.0': { code, active } }, sites: { NYC:
// { active, location, subnets } } }. An active site wins a subnet listed twice.
IntuneImagingNaming.siteNetsAll = function () {
    var out = { nets: {}, sites: {} }, gr = new GlideRecord(IntuneImagingUtil.TABLES.site);
    gr.orderBy('u_code');
    gr.query();
    while (gr.next()) {
        var code = String(gr.getValue('u_code') || '').toUpperCase(), active = String(gr.getValue('u_active')), on = active === '1' || active === 'true';
        var lines = String(gr.getValue('u_subnets') || '').split(/[\s,;]+/), subs = [];
        for (var i = 0; i < lines.length; i++) {
            if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}\.0$/.test(lines[i])) continue;
            subs.push(lines[i]);
            var had = out.nets[lines[i]];
            if (!had || (on && !had.active)) out.nets[lines[i]] = { code: code, active: on };
        }
        out.sites[code] = { active: on, location: String(gr.getValue('u_location') || ''), subnets: subs };
    }
    return out;
};
// The scorer's context from settings and one Sites read.
IntuneImagingNaming.subnetContext = function (settings) {
    var U = IntuneImagingUtil, N = IntuneImagingNaming, all = N.siteNetsAll(), now = new GlideDateTime();
    var st = U.parseJson(U.get(settings, N.SUBNET_DISMISSALS), {}), ns = U.parseJson(U.get(settings, N.NEW_SITES), {});
    return { domain: N.domainOf(settings), all: all.nets, sites: all.sites, ignore: N.parseIgnore(U.get(settings, 'nimbus.subnets.ignore')),
        dismissals: U.isObject(st) ? st : {}, newSites: U.isObject(ns) ? ns : {}, minDevices: U.getInt(settings, 'nimbus.subnets.min_devices', 1, 10),
        days: U.getInt(settings, 'nimbus.subnets.lookback_days', 7, 365), now: Number(now.getNumericValue()), today: String(now.getValue()).slice(0, 10) };
};
// One observation from a job or claim record, or null for lab serials and virtual machines.
IntuneImagingNaming.subnetRow = function (gr, kind) {
    var U = IntuneImagingUtil, N = IntuneImagingNaming, serial = String(gr.getValue('u_serial') || '').toUpperCase();
    if (!serial || N.isLabSerial(serial)) return null;
    var f = U.parseJson(gr.getValue('u_facts'), {}) || {}, net = U.isObject(f.network) ? f.network : {};
    if (N.isVirtualMachine({ manufacturer: f.manufacturer || gr.getValue('u_manufacturer') || '', model: f.model || gr.getValue('u_model') || '' })) return null;
    var job = kind === 'job', created = String(gr.getValue('sys_created_on') || ''), pl = parseInt(net.prefixLength, 10);
    return { kind: kind, number: job ? String(gr.getValue('u_number') || '') : '', serial: serial, site: job ? String(gr.getValue('u_site_code') || '').toUpperCase() : '',
        ip: String(net.ip || gr.getValue('u_ip') || ''), prefix: isNaN(pl) ? null : pl, gateway: String(net.gateway || ''),
        suffix: net.dnsSuffix === undefined || net.dnsSuffix === null ? null : String(net.dnsSuffix), dc: U.isObject(net.dc) && net.dc.answered === true,
        ownerLoc: job ? String(gr.getValue('u_owner.location') || '') : '', egress: N.net24(gr.getValue('u_source_ip')),
        ms: U.msOf(created), day: created.slice(0, 10) };
};
// The observations of the last days: one job query and one claim query, newest first, at most 5000 each. prefix (optional, like
// '10.183.1.') keeps only addresses on that /24, for one network at a time.
IntuneImagingNaming.subnetRows = function (days, prefix) {
    var U = IntuneImagingUtil, N = IntuneImagingNaming, rows = [], since = U.later(-Math.max(1, days) * 86400).getValue(), r;
    var j = new GlideRecord(U.TABLES.job);
    j.addQuery('sys_created_on', '>=', since);
    j.addQuery('u_lab', false);
    j.addNotNullQuery('u_started');
    if (prefix) j.addQuery('u_ip', 'STARTSWITH', prefix);
    j.orderByDesc('sys_created_on');
    j.setLimit(5000);
    j.query();
    while (j.next()) {
        var kind = String(j.getValue('u_job_kind') || '');
        if (kind === 'enroll' || kind === 'repair') continue;
        r = N.subnetRow(j, 'job');
        if (r) rows.push(r);
    }
    var c = new GlideRecord(U.TABLES.claim);
    c.addQuery('sys_created_on', '>=', since);
    if (prefix) c.addQuery('u_ip', 'STARTSWITH', prefix);
    c.orderByDesc('sys_created_on');
    c.setLimit(5000);
    c.query();
    while (c.next()) {
        r = N.subnetRow(c, 'claim');
        if (r) rows.push(r);
    }
    return rows;
};
// The pure scorer. rows: subnetRows' observations. ctx: subnetContext's { domain, all, sites, ignore, dismissals, newSites,
// minDevices, now, today } plus only (one /24, optional). Returns { suggestions (Recommended), watching, ignored (networks hidden as
// home, foreign or on the ignore list), dismissed (hidden by a dismissal), reviews (warnings on the sites' own subnets) }.
IntuneImagingNaming.subnetSuggestions = function (rows, ctx) {
    var N = IntuneImagingNaming, all = ctx.all || {}, sites = ctx.sites || {}, ignore = ctx.ignore || [], dis = ctx.dismissals || {};
    var min = ctx.minDevices || 2, now = ctx.now || 0, only = ctx.only || '', domain = ctx.domain || '';
    var cands = {}, gwSite = {}, egressSite = {}, benchOf = {}, locSite = {}, out = { suggestions: [], watching: [], ignored: 0, dismissed: 0, reviews: [] };
    var netSeen = {}, siteSeen = {}, seenAdd = function (m, key, row) { var e = m[key] || (m[key] = { s: {}, ms: 0, day: '' }); e.s[row.serial] = 1; if (row.ms > e.ms) { e.ms = row.ms; e.day = row.day; } };
    var i, k, net, c, r;
    var count = function (o) { var n = 0; for (var x in o) if (o.hasOwnProperty(x)) n++; return n; };
    var keys = function (o) { var a = []; for (var x in o) if (o.hasOwnProperty(x)) a.push(x); return a; };
    var activeOf = function (n) { var s = all[n]; return s && s.active ? s.code : ''; };
    var plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : many); };
    var realCode = function (x) { return !!x && x !== 'UNK' && x !== 'LAB'; };
    for (k in sites) if (sites.hasOwnProperty(k) && sites[k].active && sites[k].location) locSite[sites[k].location] = k;
    for (i = 0; i < rows.length; i++) {
        r = rows[i];
        net = N.net24(r.ip);
        if (!net || !N.isPrivate24(net)) continue;
        var owner = activeOf(net);
        if (owner) {
            if (r.serial) { seenAdd(netSeen, net, r); seenAdd(siteSeen, owner, r); }
            if (r.gateway) gwSite[r.gateway] = owner;
            if (r.kind === 'job' && r.egress) { egressSite[r.egress] = egressSite[r.egress] || {}; egressSite[r.egress][owner] = 1; }
            if (r.kind === 'job' && realCode(r.site)) { benchOf[net] = benchOf[net] || {}; benchOf[net][r.site] = 1; }
            continue;
        }
        if (only && net !== only) continue;
        if (N.inIgnore(net, ignore)) { if (!cands[net]) { cands[net] = { ignoredNet: true }; } continue; }
        c = cands[net];
        if (!c) c = cands[net] = { subnet: net, seen: {}, devices: {}, company: {}, dc: {}, foreign: {}, quiet: {}, jobs: 0, first: 0, last: 0, jobLast: 0,
            firstDay: '', lastDay: '', gateways: [], gwAll: {}, prefixes: [], codes: {}, locs: {}, egress: {}, list: [], lan: null, peers: {}, wide: 0 };
        var company = !!domain && r.suffix !== null && N.suffixOk(r.suffix, domain);
        var foreign = !!domain && !!r.suffix && !company;
        c.seen[r.serial] = 1;
        if (!c.first || r.ms < c.first) { c.first = r.ms; c.firstDay = r.day; }
        if (!c.last || r.ms > c.last) { c.last = r.ms; c.lastDay = r.day; }
        if (r.kind !== 'job') continue;
        c.devices[r.serial] = 1;
        c.jobs++;
        if (r.ms > c.jobLast) c.jobLast = r.ms;
        if (company) c.company[r.serial] = 1;
        if (foreign) c.foreign[r.serial] = 1;
        if (!r.suffix) c.quiet[r.serial] = 1;
        if (r.dc) c.dc[r.serial] = 1;
        if (realCode(r.site)) { c.codes[r.site] = c.codes[r.site] || {}; c.codes[r.site][r.serial] = 1; }
        if (r.ownerLoc) { c.locs[r.ownerLoc] = c.locs[r.ownerLoc] || {}; c.locs[r.ownerLoc][r.serial] = 1; }
        if (r.egress) c.egress[r.egress] = 1;
        if (c.list.length < 5) c.list.push({ number: r.number, serial: r.serial, day: r.day, siteCode: r.site });
        if (r.gateway) { c.gwAll[r.gateway] = 1; if (c.gateways.length < 3 && c.gateways.indexOf(r.gateway) < 0) c.gateways.push(r.gateway); }
        if (r.prefix !== null && c.prefixes.indexOf(r.prefix) < 0) c.prefixes.push(r.prefix);
        // A /23 or /22: the device's LAN spans more /24s. Wider than /22: noted, only the device's own /24 is used.
        if (r.prefix !== null && r.prefix < 24) {
            if (r.prefix < 22) { c.wide = c.wide ? Math.min(c.wide, r.prefix) : r.prefix; }
            else {
                var p = net.split('.'), size = 1 << (24 - r.prefix), t = parseInt(p[2], 10), base = t - (t % size);
                for (var q = base; q < base + size; q++) {
                    var n2 = p[0] + '.' + p[1] + '.' + q + '.0';
                    if (n2 === net) continue;
                    c.peers[n2] = 1;
                    if (!c.lan && activeOf(n2)) c.lan = { code: activeOf(n2), why: 'Devices here reported a /' + r.prefix + ' that includes ' + activeOf(n2) + '\'s ' + n2 + '.' };
                }
            }
        }
        if (!c.lan && r.gateway) {
            var gn = N.net24(r.gateway);
            if (gn && gn !== net && activeOf(gn)) c.lan = { code: activeOf(gn), why: 'Devices here use gateway ' + r.gateway + ', which is on ' + activeOf(gn) + '\'s ' + gn + '.' };
        }
    }
    // Reviews of the sites' own subnets (the full scan only).
    if (!only) {
        var codes = keys(sites).sort();
        for (i = 0; i < codes.length; i++) {
            var s0 = sites[codes[i]];
            if (!s0.active) continue;
            for (var si = 0; si < s0.subnets.length; si++) {
                var sn = s0.subnets[si];
                if (!N.isPrivate24(sn)) out.reviews.push({ site: codes[i], subnet: sn, kind: 'public', text: codes[i] + ' lists ' + sn + ', which is a public range, not an office network. It may be a typo.' });
                else if (N.HOME_RANGES.indexOf(sn) >= 0) out.reviews.push({ site: codes[i], subnet: sn, kind: 'home', text: codes[i] + ' lists ' + sn + ', a common home router range. Devices there count as ' + codes[i] + ' only when they get the company DNS suffix.' });
                else if (activeOf(sn) === codes[i] && benchOf[sn] && count(benchOf[sn]) >= 3) out.reviews.push({ site: codes[i], subnet: sn, kind: 'bench', text: codes[i] + '\'s ' + sn + ' saw devices named for ' + count(benchOf[sn]) + ' different sites, so it may be an imaging bench.' });
            }
        }
    }
    // Which site to propose, strongest evidence first: the same LAN, the codes the jobs used, an adjacent subnet, the owners'
    // location, then a typed code Sites does not have. The shared internet address is a hint only.
    var propose = function (cc) {
        var picks = [], notes = [], hint = '', alt = [];
        var add = function (code, why, create) { for (var x = 0; x < picks.length; x++) if (picks[x].code === code) return; picks.push({ code: code, why: why, create: !!create }); };
        if (cc.lan) add(cc.lan.code, cc.lan.why);
        var nCodes = count(cc.codes), best = '', bestN = 0, named = {};
        for (var y in cc.codes) {
            if (!cc.codes.hasOwnProperty(y)) continue;
            var ny = count(cc.codes[y]);
            if (ny > bestN) { best = y; bestN = ny; }
            for (var z in cc.codes[y]) if (cc.codes[y].hasOwnProperty(z)) named[z] = 1;
        }
        var nNamed = count(named), bench = nCodes >= 3, codeOk = !bench && !!best && bestN / nNamed >= 0.6;
        if (bench) notes.push('Devices here were named for ' + nCodes + ' different sites, so this may be an imaging bench.');
        var codeWhy = bestN + ' of ' + plural(nNamed, 'device here was', 'devices here were') + ' named for ' + best + '.';
        if (codeOk && sites[best] && sites[best].active) add(best, codeWhy);
        if (!bench) {
            var pp = cc.subnet.split('.'), t3 = parseInt(pp[2], 10), adj = {};
            for (var d = -2; d <= 2; d++) {
                if (!d || t3 + d < 0 || t3 + d > 255) continue;
                var na = pp[0] + '.' + pp[1] + '.' + (t3 + d) + '.0', ca = activeOf(na);
                if (ca && !adj[ca]) adj[ca] = na;
            }
            if (count(adj) === 1) { var ac = keys(adj)[0]; add(ac, 'It sits next to ' + ac + '\'s ' + adj[ac] + '.'); }
            var bestLoc = '', bestLocN = 0, withLoc = 0;
            for (var l in cc.locs) if (cc.locs.hasOwnProperty(l)) { var nl = count(cc.locs[l]); withLoc += nl; if (nl > bestLocN) { bestLoc = l; bestLocN = nl; } }
            if (bestLoc && locSite[bestLoc] && bestLocN * 2 > withLoc) add(locSite[bestLoc], 'Most owners here are at a location linked to ' + locSite[bestLoc] + '.');
            if (codeOk && !sites[best]) add(best, 'A technician typed site ' + best + ', which Sites does not have yet.', true);
        }
        for (var e in cc.egress) {
            if (!cc.egress.hasOwnProperty(e) || !egressSite[e] || count(egressSite[e]) !== 1) continue;
            var ec = keys(egressSite[e])[0];
            hint = 'Devices here reach the internet through the same address as ' + ec + '\'s devices.';
            if (alt.indexOf(ec) < 0) alt.push(ec);
            break;
        }
        for (var m = 1; m < picks.length; m++) if (alt.indexOf(picks[m].code) < 0) alt.unshift(picks[m].code);
        var top = picks[0];
        if (top) for (var a2 = alt.length - 1; a2 >= 0; a2--) if (alt[a2] === top.code) alt.splice(a2, 1);
        return { site: top ? { code: top.code, exists: !!sites[top.code], active: !!(sites[top.code] && sites[top.code].active), create: top.create, why: top.why } : null,
            alternatives: alt, notes: notes, hint: hint };
    };
    var items = [], ms30 = 30 * 86400000;
    var nets = keys(cands).sort(function (x, y) { return N.netKey(x) - N.netKey(y); });
    for (i = 0; i < nets.length; i++) {
        net = nets[i];
        c = cands[net];
        if (c.ignoredNet) { out.ignored++; continue; }
        var nSeen = count(c.seen), nCo = count(c.company), nFo = count(c.foreign), home = N.HOME_RANGES.indexOf(net) >= 0, off = all[net], again = false;
        if (off && !off.active) {
            items.push({ level: 'watching', cands: [c], site: { code: off.code, exists: true, active: false, create: false, why: '' }, alternatives: [], hint: '',
                notes: ['This network belongs to ' + off.code + ', which is turned off.'], home: home });
            continue;
        }
        var dd = dis[net];
        if (dd) {
            if (dd.r === 'later') { if (!dd.u || String(dd.u) > String(ctx.today || '')) { out.dismissed++; continue; } }
            else if (nCo >= (parseInt(dd.n, 10) || 0) + 3) again = true;
            else { out.dismissed++; continue; }
        }
        var fresh = !!c.jobLast && now - c.jobLast <= ms30, level = '';
        if (nFo > 0 && nCo === 0) level = '';
        else if (home && nCo === 0) level = '';
        else if (fresh && nFo <= nCo && (nCo >= min || (nCo >= 1 && c.lan))) level = 'recommended';
        else if (nCo >= 1) level = 'watching';
        else if (nSeen >= 2 && !home) level = 'watching';
        if (again && level) level = 'watching';
        if (!level) { out.ignored++; continue; }
        var pr = propose(c), notes = pr.notes.slice(0);
        if (c.wide) notes.push('A device here reported a /' + c.wide + ' network, wider than Nimbus checks, so only its own /24 is listed.');
        if (again) notes.push('Seen again since it was dismissed.');
        if (!fresh && nCo >= 1 && c.jobLast) notes.push('Nimbus last saw a device here on ' + c.lastDay + ', more than 30 days ago.');
        items.push({ level: level, cands: [c], site: pr.site, alternatives: pr.alternatives, hint: pr.hint, notes: notes, home: home });
    }
    // One suggestion for /24s with the same proposed site that are the same LAN or adjacent; the id is the lowest subnet.
    var groups = [];
    for (i = 0; i < items.length; i++) {
        var it = items[i], joined = false;
        if (it.site && (it.site.active || it.site.create)) {
            for (var g = 0; g < groups.length && !joined; g++) {
                var gi = groups[g];
                if (gi.level !== it.level || !gi.site || gi.site.code !== it.site.code || !!gi.site.create !== !!it.site.create) continue;
                for (var h = 0; h < gi.cands.length && !joined; h++) {
                    var a1 = gi.cands[h], b1 = it.cands[0], ap = a1.subnet.split('.'), bp = b1.subnet.split('.');
                    var near = ap[0] === bp[0] && ap[1] === bp[1] && Math.abs(parseInt(ap[2], 10) - parseInt(bp[2], 10)) <= 2;
                    if (near || a1.peers[b1.subnet] || b1.peers[a1.subnet] || N.sharesKey(a1.gwAll, b1.gwAll)) {
                        gi.cands.push(b1);
                        for (var nn = 0; nn < it.notes.length; nn++) if (gi.notes.indexOf(it.notes[nn]) < 0) gi.notes.push(it.notes[nn]);
                        for (var aa = 0; aa < it.alternatives.length; aa++) if (gi.alternatives.indexOf(it.alternatives[aa]) < 0) gi.alternatives.push(it.alternatives[aa]);
                        if (!gi.hint) gi.hint = it.hint;
                        gi.home = gi.home || it.home;
                        joined = true;
                    }
                }
            }
        }
        if (!joined) groups.push(it);
    }
    for (i = 0; i < groups.length; i++) {
        var gr = groups[i], u = { seen: {}, devices: {}, company: {}, dc: {}, foreign: {}, quiet: {} }, subs = [], jobsList = [], nJobs = 0, last = '';
        for (var ci = 0; ci < gr.cands.length; ci++) {
            var cc2 = gr.cands[ci];
            for (var f in u) if (u.hasOwnProperty(f)) for (var sx in cc2[f]) if (cc2[f].hasOwnProperty(sx)) u[f][sx] = 1;
            nJobs += cc2.jobs;
            if (cc2.lastDay > last) last = cc2.lastDay;
            jobsList = jobsList.concat(cc2.list);
            subs.push({ subnet: cc2.subnet, devices: count(cc2.seen), companyDevices: count(cc2.company), dcDevices: count(cc2.dc), jobs: cc2.jobs,
                gateways: cc2.gateways, prefixes: cc2.prefixes, home: N.HOME_RANGES.indexOf(cc2.subnet) >= 0, firstSeen: cc2.firstDay, lastSeen: cc2.lastDay });
        }
        jobsList.sort(function (x, y) { return x.day < y.day ? 1 : x.day > y.day ? -1 : 0; });
        var nDev = count(u.devices), nC = count(u.company), nD = count(u.dc), nF = count(u.foreign), nQ = count(u.quiet), more = count(u.seen) - nDev, reasons = [], warnings = [];
        if (nC) reasons.push(nC === nDev ? (nDev === 1 ? 'The device got the company DNS suffix.' : nDev === 2 ? 'Both devices got the company DNS suffix.' : 'All ' + nDev + ' devices got the company DNS suffix.') : nC + ' of ' + plural(nDev, 'device', 'devices') + ' got the company DNS suffix.');
        if (nD) reasons.push('A domain controller answered ' + plural(nD, 'device', 'devices') + ' here.');
        if (!nC && nQ) reasons.push(nQ === 1 ? 'The device here did not report a DNS suffix, so Nimbus cannot confirm this is an office yet.' : 'The devices here did not report a DNS suffix, so Nimbus cannot confirm this is an office yet.');
        if (nF) reasons.push(plural(nF, 'device', 'devices') + ' here got a different DNS suffix, as on a home or guest network.');
        if (more > 0) reasons.push(plural(more, 'more device was', 'more devices were') + ' seen here at the claim screen only.');
        if (gr.home) warnings.push('This range is common on home routers. Devices here only count as this office when DHCP also gives them the company DNS suffix.');
        if (!domain) warnings.push('Set the company domain under Settings, Domain so Nimbus can tell office networks from home networks.');
        subs.sort(function (x, y) { return N.netKey(x.subnet) - N.netKey(y.subnet); });
        var sug = { id: subs[0].subnet, level: gr.level, subnets: subs, site: gr.site, alternatives: gr.alternatives, reasons: reasons, warnings: warnings,
            notes: gr.notes, jobs: jobsList.slice(0, 5), egressHint: gr.hint || '', companyDevices: nC, devices: count(u.seen), jobCount: nJobs, lastSeen: last };
        (gr.level === 'recommended' ? out.suggestions : out.watching).push(sug);
    }
    var order = function (x, y) { return y.companyDevices - x.companyDevices || (x.lastSeen < y.lastSeen ? 1 : x.lastSeen > y.lastSeen ? -1 : 0); };
    out.suggestions.sort(order);
    out.watching.sort(order);
    // Devices seen on each site subnet and each site in the window (the full scan only), for the Sites table.
    if (!only) {
        out.netStats = {}; out.siteStats = {};
        for (k in netSeen) if (netSeen.hasOwnProperty(k)) out.netStats[k] = { devices: count(netSeen[k].s), lastSeen: netSeen[k].day };
        for (k in siteSeen) if (siteSeen.hasOwnProperty(k)) out.siteStats[k] = { devices: count(siteSeen[k].s), lastSeen: siteSeen[k].day };
    }
    return out;
};
IntuneImagingNaming.sharesKey = function (a, b) {
    for (var k in a) if (a.hasOwnProperty(k) && b.hasOwnProperty(k)) return true;
    return false;
};
// One network (the device's /24), for the job page and the hello alert: { level: 'recommended'|'watching'|'', item } or null when
// the network is in a site, ignored or not private.
IntuneImagingNaming.subnetOne = function (net, settings, ctx) {
    var N = IntuneImagingNaming;
    ctx = ctx || N.subnetContext(settings);
    if (!net || !N.isPrivate24(net) || ctx.all[net] || N.inIgnore(net, ctx.ignore)) return null;
    ctx.only = net;
    var res = N.subnetSuggestions(N.subnetRows(ctx.days, net.slice(0, -1)), ctx), item = res.suggestions[0] || res.watching[0] || null;
    return { level: item ? item.level : '', item: item };
};
// The job page's network line (techJob's network): { subnet, site, inSite, siteActive, home, suggestion, text, canReview } or null
// for lab jobs, virtual machines, Enrollment Repairs and devices that reported no address.
IntuneImagingNaming.jobNetwork = function (job, facts, settings) {
    var U = IntuneImagingUtil, N = IntuneImagingNaming, lab = String(job.getValue('u_lab')), kind = String(job.getValue('u_job_kind') || '');
    if (lab === '1' || lab === 'true' || kind === 'enroll' || kind === 'repair' || N.isLabSerial(job.getValue('u_serial'))) return null;
    if (N.isVirtualMachine({ manufacturer: facts.manufacturer || job.getValue('u_manufacturer') || '', model: facts.model || job.getValue('u_model') || '' })) return null;
    var net = U.isObject(facts.network) ? facts.network : {}, n = N.net24(net.ip || job.getValue('u_ip'));
    if (!n) return null;
    var ctx = N.subnetContext(settings), s = ctx.all[n], home = N.HOME_RANGES.indexOf(n) >= 0, admin = U.isNimbusAdmin();
    var out = { subnet: n, site: s ? s.code : '', inSite: !!(s && s.active), siteActive: s ? s.active : null, home: home, suggestion: '', text: '', canReview: false };
    if (s && s.active) { out.text = home ? 'This is a common home network range, also listed for ' + s.code + '.' : 'Office network ' + s.code + '.'; return out; }
    if (s) { out.text = 'This network belongs to ' + s.code + ', which is turned off.'; out.canReview = admin; return out; }
    if (!N.isPrivate24(n) || N.inIgnore(n, ctx.ignore)) return out;
    var company = N.suffixOk(net.dnsSuffix, ctx.domain);
    if (home && !company) { out.text = 'This is a common home network range.'; return out; }
    var one = N.subnetOne(n, settings, ctx);
    out.suggestion = one ? one.level : '';
    out.text = 'This network is not in any site yet.';
    out.canReview = admin;
    return out;
};
// The hello-time alert (issueJobToken): when a real device with the company DNS suffix is on a /24 in no site and the scorer
// recommends it, Imaging Status gets one warning per network (nimbus.state.subnet_alerted). Never fails the job that called it.
IntuneImagingNaming.subnetHello = function (job, facts, settings) {
    var U = IntuneImagingUtil, N = IntuneImagingNaming;
    try {
        var lab = String(job.getValue('u_lab')), kind = String(job.getValue('u_job_kind') || '');
        if (lab === '1' || lab === 'true' || kind === 'enroll' || kind === 'repair' || N.isLabSerial(job.getValue('u_serial')) || N.isVirtualMachine(facts)) return false;
        var net = facts && U.isObject(facts.network) ? facts.network : {}, n = N.net24(net.ip);
        if (!n || !N.isPrivate24(n) || !N.suffixOk(net.dnsSuffix, N.domainOf(settings || U.loadSettings()))) return false;
        var st = new IntuneImagingStatus();
        var alerted = st.getState(N.SUBNET_ALERTED);
        if (!U.isObject(alerted)) alerted = {};
        if (alerted[n]) return false;
        var one = N.subnetOne(n, st.settings);
        if (!one || one.level !== 'recommended') return false;
        alerted[n] = String(new GlideDateTime().getValue()).slice(0, 10);
        N.writeAlerted(st, alerted);
        var nc = one.item.companyDevices;
        st.addAlert('warn', 'Network ' + n + ' looks like an office that is not in any site yet (' + nc + ' device' + (nc === 1 ? '' : 's') + ' got the company DNS suffix). Add it under Settings, Sites and Naming.');
        return true;
    } catch (e) { gs.warn('Nimbus: the new network check failed: ' + (e && e.message ? e.message : e)); return false; }
};
// subnet_alerted: { '10.183.1.0': 'yyyy-MM-dd' }. Networks now in a site are dropped; past 3800 characters the oldest go first.
IntuneImagingNaming.writeAlerted = function (st, map) {
    var N = IntuneImagingNaming, all = N.siteNetsAll().nets, keep = {}, list = [], k;
    for (k in map) if (map.hasOwnProperty(k) && !all[k]) { keep[k] = map[k]; list.push(k); }
    list.sort(function (a, b) { return keep[a] < keep[b] ? -1 : keep[a] > keep[b] ? 1 : 0; });
    while (list.length && JSON.stringify(keep).length > 3800) delete keep[list.shift()];
    st.setState(N.SUBNET_ALERTED, keep);
};
// Removes networks from subnet_alerted (added to a site or dismissed), so they can alert again if they come back.
IntuneImagingNaming.forgetAlerted = function (st, nets) {
    var N = IntuneImagingNaming, map = st.getState(N.SUBNET_ALERTED), changed = false;
    if (!IntuneImagingUtil.isObject(map)) return;
    for (var i = 0; i < nets.length; i++) if (map.hasOwnProperty(nets[i])) { delete map[nets[i]]; changed = true; }
    if (changed) st.setState(N.SUBNET_ALERTED, map);
};
