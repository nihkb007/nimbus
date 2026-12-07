/* Nimbus: Boot media (intune_imaging_media). Technicians download approved boot images; Nimbus
   Admins also build new ones, publish the engine, approve and retire. Data from the media API
   (IntuneImagingAdmin.media*), which reads Nimbus Server's results first. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var M = null, busy = false, timer = null, DG = null, diagTimer = null;
  var BADGE = { current: 'badge-success', available: 'badge-info', waiting: 'badge-warning', requested: 'badge-neutral', building: 'badge-info', failed: 'badge-error', retired: 'badge-neutral' };
  var SIGN = { '2023': 'Main stick (Windows UEFI CA 2023)', '2011': 'For devices that refuse the main stick (2011 signing)' };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function when(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? 'today ' + t : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) + ', ' + t;
  }
  function day(iso) { var d = new Date(iso || ''); return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); }
  // The USB sticks a server can make: canSign from newer servers, else read from its WinPE add-on
  // (the 10.1.26100 add-on and later ship the boot manager the 2023 stick needs).
  function sticks(x) {
    var wants = x.signings && x.signings.length ? x.signings : ['2023', '2011'], can = x.canSign;
    if (!can) {
      var build = parseInt(String(x.winpeAddon || x.adk || '').split('.')[2], 10);
      if (!build) return null;
      can = build >= 26100 ? ['2023', '2011'] : ['2011'];
    }
    var missing = wants.filter(function (w) { return can.indexOf(w) < 0; });
    if (!missing.length) return { ok: true, wants: wants, can: can };
    if (missing.indexOf('2023') > -1) return { ok: false, wants: wants, can: can, text: 'Cannot make the main (2023) USB stick: the Windows ADK on this server is too old. Remove the Windows ADK and its WinPE add-on there, then run Nimbus Server Setup again. It installs the right version.' };
    return { ok: false, wants: wants, can: can, text: 'Cannot make the ' + missing.join(' and ') + ' USB stick. Open Diagnostics for the reason.' };
  }

  // ---------- Nimbus Server tab: one card per server (header, status tiles, release notes, health), then the build settings ----------
  var SI = {
    server: '<rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/><path d="M7 7.5h.01M7 16.5h.01"/>',
    soft: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
    link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
    usb: '<rect x="6" y="9" width="12" height="12" rx="2"/><path d="M9 9V3h6v6"/><path d="M11 5.5h.01M13 5.5h.01"/>',
    cloud: '<path d="M7 18a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.6 1.5A3.8 3.8 0 0 1 17.5 18z"/>',
    notes: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h5"/>',
    pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
    ok: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8 5.2-5.8"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.1"/>',
    warn: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.1"/>',
    bad: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>'
  };
  function svg(p, w) { return '<svg width="' + w + '" height="' + w + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function rank(level) { return level === 'bad' ? 2 : level === 'warn' ? 1 : 0; }
  // Days left until an expiry (a fraction; below 0 once it has passed), or null.
  function daysTo(iso) { var n = iso ? (new Date(iso).getTime() - Date.now()) / 86400000 : NaN; return isNaN(n) ? null : n; }
  // A plain date (2026-11-05) is that day wherever the reader is, not UTC midnight.
  function dayOnly(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? day(s + 'T12:00:00Z') : day(s); }
  // Server health lines read as sentences: local dates, and one certificate or token "is".
  function plain(t) {
    return String(t || '').replace(/\b(\d{4}-\d{2}-\d{2})\b/g, function (m) { return dayOnly(m) || m; })
      .replace(/(certificate|token for updates) are /, '$1 is ').replace(/(certificate|token for updates) expire /, '$1 expires ');
  }
  // The server's links (heartbeat links, 0.1.5) and the links sent from ServiceNow.
  function linkState(x) { return (M.server && M.server.linkState && M.server.linkState[x.name]) || {}; }
  function linkButtons(x) {
    var ls = linkState(x), bad = x.links && x.links.problem;
    if (ls.changed) return '<button class="btn btn-primary" type="button" data-trust="' + esc(x.name) + '" data-tp="' + esc(ls.offered) + '">Trust New Key</button>';
    return ls.canTake ? '<button class="btn ' + (bad ? 'btn-primary' : 'btn-secondary') + '" type="button" data-links="' + esc(x.name) + '">Send New Links</button>' : '';
  }
  // Software: its version, engine and ADK, and its own updates (heartbeat update).
  function softwareTile(x) {
    var u = x.update || {}, l = u.last, notes = [], rows = [];
    var mode = { automatic: 'At night, ' + (u.window || 'in its update window'), notify: 'When you press Update Now', off: 'Turned off on the server' }[u.mode] || '';
    if (x.engineVersion) rows.push(['Engine', x.engineVersion]);
    if (x.adk) rows.push(['Windows ADK', x.adk]);
    if (mode) rows.push(['Updates', mode]);
    if (u.checked) rows.push(['Last check', cap(when(u.checked))]);
    if (l && l.state === 'done' && l.to && l.updated && Date.now() - new Date(l.updated).getTime() < 7 * 86400000) rows.push(['Updated', cap(when(l.updated)) + (l.from ? ', from ' + l.from : '')]);
    if (l && l.state === 'rolled-back') notes.push({ level: 'bad', text: 'The update to ' + (l.to || 'a new version') + ' was rolled back' + (l.message ? ': ' + l.message : '.') });
    if (u.error) notes.push({ level: 'bad', text: 'The update check failed: ' + u.error });
    else if (u.available) notes.push({ level: u.mode === 'automatic' ? 'info' : 'warn', text: 'Version ' + u.available + ' is ready to install. ' + (u.mode === 'automatic' ? 'It installs itself tonight, or press Update Now.' : 'Press Update Now to install it.') });
    var td = daysTo(u.tokenExpires);
    if (td !== null) {
      if (td < 0) notes.push({ level: 'bad', text: 'Its GitHub token expired on ' + day(u.tokenExpires) + '. Make a new one and paste it into Setup on the server.' });
      else if (td <= 14) notes.push({ level: 'warn', text: 'Its GitHub token expires on ' + day(u.tokenExpires) + '. Make a new one and paste it into Setup on the server.' });
      else rows.push(['GitHub token', 'Valid until ' + day(u.tokenExpires)]);
    }
    var chip = !x.update ? ['none', 'Not Reported'] : u.error ? ['bad', 'Check Failed'] : u.available ? [u.mode === 'automatic' ? 'info' : 'warn', 'Update Ready']
      : l && l.state === 'rolled-back' ? ['bad', 'Rolled Back'] : ['ok', 'Up to Date'];
    return { icon: 'soft', label: 'Software', chip: chip, value: x.version || 'Unknown', caption: 'The Nimbus Server version it runs.', rows: rows, notes: notes };
  }
  // Links to Azure: until when they work, since when ServiceNow's links are in use, and anything to fix.
  function linksTile(x) {
    var ls = linkState(x), l = x.links, s = ls.send, notes = [], rows = [], days = daysTo(x.sasExpires);
    var fix = ls.canTake ? ' Press Send New Links to renew them from here.' : ' Make new server links in Settings, then run Setup again on the server.';
    if (days !== null && days < 0) notes.push({ level: 'bad', text: 'They expired on ' + day(x.sasExpires) + '.' + fix });
    else if (days !== null && days <= 30) notes.push({ level: 'warn', text: (days < 1 ? 'They expire today.' : 'They expire in ' + Math.ceil(days) + (Math.ceil(days) === 1 ? ' day.' : ' days.')) + fix });
    if (l && l.problem) notes.push({ level: 'bad', text: l.problem + ' Press Send New Links to fix it from here.' });
    if (ls.changed) notes.push({ level: 'bad', text: 'Its link key changed (' + ls.offered.slice(0, 8) + '...). Trust it only if the server was reinstalled; until then no links are sent.' });
    if (s && s.state === 'done') rows.push(['In use since', cap(when(s.updated || s.at))]);
    else if (s && s.state === 'failed') notes.push({ level: 'bad', text: 'New links sent ' + when(s.at) + ' were not used: ' + s.message });
    else if (s) notes.push({ level: 'info', text: 'New links sent ' + when(s.at) + '. Waiting for the server to test them.' });
    if (l && l.media) rows.push(['Boot media', l.media]);
    if (l && l.requests) rows.push(['Requests', l.requests]);
    var chip = days !== null && days < 0 ? ['bad', 'Expired'] : (l && l.problem) || ls.changed || (s && s.state === 'failed') ? ['bad', 'Needs a Fix']
      : days !== null && days <= 30 ? ['warn', 'Expiring Soon'] : s && s.state !== 'done' ? ['info', 'Testing'] : x.sasExpires ? ['ok', 'Valid'] : ['none', 'Not Reported'];
    return { icon: 'link', label: 'Links to Azure', chip: chip, value: x.sasExpires ? day(x.sasExpires) : 'No end date', caption: 'The day its Azure links stop working.', rows: rows, notes: notes };
  }
  // Builds: which USB sticks it can make, its free space and what it is working on.
  function buildsTile(x, disk) {
    var sk = sticks(x), notes = [], rows = [];
    if (disk) rows.push(['Free space', (/[0-9.,]+ ?[GMT]B/.exec(disk.text) || [plain(disk.text)])[0]]);
    rows.push(['Working on', x.current ? (x.current.title || x.current.kind || 'A request') : 'Nothing right now']);
    if (x.osdModule) rows.push(['OSD module', x.osdModule]);
    if (sk && !sk.ok) notes.push({ level: 'bad', text: sk.text });
    if (disk && rank(disk.level)) notes.push({ level: disk.level, text: rank(disk.level) === 2 ? cap(plain(disk.text)) + '.' : 'Free space is getting low. A build needs about 10 GB.' });
    if (x.adkChanged) notes.push({ level: 'info', text: 'The Windows ADK changed since the last build, so a new build is worth it.' });
    var value = !sk ? 'Not reported' : sk.ok ? (sk.wants.length > 1 ? 'Both USB sticks' : 'The ' + signLabel(sk.wants[0]) + ' stick') : sk.can.indexOf('2011') > -1 ? 'Older devices only' : 'No USB sticks';
    var chip = sk && !sk.ok ? ['bad', 'Needs a Fix'] : disk && rank(disk.level) ? [disk.level, 'Low Space'] : x.current ? ['info', 'Busy'] : sk ? ['ok', 'Ready'] : ['none', 'Not Reported'];
    var caption = sk && sk.ok && sk.wants.length > 1 ? 'For most devices (2023) and older devices (2011).' : 'The USB sticks it can build.';
    return { icon: 'usb', label: 'Builds', chip: chip, value: value, caption: caption, rows: rows, notes: notes };
  }
  // Azure Boot site: the static website ServiceNow has the server copy each USB stick into when it is given to technicians.
  function bootSiteTile(x, cur) {
    var l = x.links, has = !!(l && l.web), notes = [];
    if (l && !has) notes.push({ level: 'warn', text: 'It has no link to the Azure Boot site yet, so it cannot copy USB sticks there. Press Send New Links to give it one.' });
    var chip = !l ? ['none', 'Not Reported'] : has ? ['ok', 'Link Ready'] : ['warn', 'No Link Yet'];
    return { icon: 'cloud', label: 'Azure Boot Site', chip: chip, value: cur ? 'Version ' + cur.version : 'Nothing yet',
      caption: 'The USB stick technicians use, copied here when you give it to them.', rows: [['Used for', 'Nimbus Azure Boot, on a network cable or dock']], notes: notes };
  }
  function tile(t) {
    var worst = t.notes.reduce(function (a, n) { return Math.max(a, rank(n.level)); }, rank(t.chip[0]));
    return '<section class="sv-tile' + (worst === 2 ? ' t-bad' : worst === 1 ? ' t-warn' : '') + '"><div class="sv-th"><span class="sv-ti">' + svg(SI[t.icon], 15) + '</span>' +
      '<h3 class="sv-tl">' + esc(t.label) + '</h3><span class="sv-chip ' + t.chip[0] + '">' + esc(t.chip[1]) + '</span></div>' +
      '<div class="sv-tv">' + esc(t.value) + '</div><div class="sv-tc">' + esc(t.caption) + '</div>' +
      (t.rows.length ? '<dl class="sv-tk">' + t.rows.map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>'; }).join('') + '</dl>' : '') +
      t.notes.map(function (n) { return '<p class="sv-tn ' + esc(n.level) + '">' + esc(n.text) + '</p>'; }).join('') + '</section>';
  }
  // Release notes text (a title, then "- " lines) as a heading and a list.
  function notesHtml(text) {
    var out = '', list = [], first = true;
    function flush() { if (list.length) { out += '<ul>' + list.join('') + '</ul>'; list = []; } }
    String(text || '').slice(0, 4000).split(/\r?\n/).forEach(function (line) {
      var t = line.trim(), b = /^[-*]\s+(.*)$/.exec(t);
      if (b) { list.push('<li>' + esc(b[1]) + '</li>'); return; }
      flush();
      if (!t) return;
      out += '<p class="' + (first ? 'sv-rt' : 'sv-rp') + '">' + esc(t.replace(/^#+\s*/, '')) + '</p>';
      first = false;
    });
    flush();
    return out;
  }
  // What's New: the update waiting (if any), then what this version (or every version since the last update) changed.
  function whatsNewPanel(x) {
    var u = x.update || {}, l = u.last, list = Array.isArray(u.whatsNew) ? u.whatsNew : [], body = '';
    if (u.available && u.availableNotes) body += '<article class="sv-rel"><div class="sv-rv">Version ' + esc(u.available) + '<span class="sv-chip warn">Ready to Install</span></div>' + notesHtml(u.availableNotes) + '</article>';
    body += list.map(function (r) {
      return '<article class="sv-rel"><div class="sv-rv">' + esc(r.version ? 'Version ' + r.version : 'This version') + (r.date ? '<span class="sv-rd">' + esc(dayOnly(r.date)) + '</span>' : '') + '</div>' +
        (r.title ? '<p class="sv-rt">' + esc(r.title) + '</p>' : '') +
        (Array.isArray(r.changes) && r.changes.length ? '<ul>' + r.changes.slice(0, 30).map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>' : '') + '</article>';
    }).join('');
    var since = l && l.state === 'done' && l.from && l.to === x.version && list.length > 1 ? 'Every change since version ' + l.from + '.' : 'What this version changed.';
    return '<div class="sv-sh"><span class="sv-shi">' + svg(SI.notes, 15) + '</span><h3>What\'s New</h3><span class="sv-shs">' + esc(u.available && u.availableNotes ? 'The update waiting, then ' + since.charAt(0).toLowerCase() + since.slice(1) : since) + '</span></div>' +
      (body ? '<div class="sv-notes" tabindex="0" aria-label="Release notes">' + body + '</div>' : '<p class="nim-hint">This server sends no release notes yet. Update it to see them here.</p>');
  }
  function healthPanel(health) {
    return '<div class="sv-sh"><span class="sv-shi">' + svg(SI.pulse, 15) + '</span><h3>Health Checks</h3><span class="sv-shs">From its last check-in.</span></div>' +
      (health.length ? '<ul class="sv-hc">' + health.map(function (h) {
        var lv = rank(h.level) === 2 ? 'bad' : rank(h.level) === 1 ? 'warn' : 'ok';
        return '<li class="' + lv + '">' + svg(SI[lv], 16) + '<span>' + esc(cap(plain(h.text))) + '</span></li>';
      }).join('') + '</ul>' : '<p class="nim-hint">This server sends no health checks yet. Update it to see them here.</p>');
  }
  function serverCard(x, cur) {
    var mins = x.lastSeen ? Math.floor((Date.now() - new Date(x.lastSeen).getTime()) / 60000) : null, up = mins !== null && mins <= 10;
    var seen = mins === null ? 'No check-in yet' : 'Checked in ' + (mins < 2 ? 'just now' : mins < 60 ? mins + ' min ago' : when(x.lastSeen));
    var health = Array.isArray(x.health) ? x.health : [];
    var disk = health.filter(function (h) { return h.key === 'disk'; })[0] || null;
    var tiles = [softwareTile(x), linksTile(x), buildsTile(x, disk), bootSiteTile(x, cur)], probs = [];
    if (!up) probs.push({ level: 'bad', text: mins === null ? 'It has never checked in. Check that Nimbus Server Setup finished on it.' : 'It has not checked in since ' + when(x.lastSeen) + '. Check that the server is on and its Nimbus Server service is running.' });
    tiles.forEach(function (t) { t.notes.forEach(function (n) { if (rank(n.level)) probs.push(n); }); });
    // The tiles already cover the links, the token, updates and disk space.
    health.forEach(function (h) { if (rank(h.level) && ['sas', 'links', 'token', 'updates', 'disk'].indexOf(h.key) < 0) probs.push({ level: h.level, text: cap(plain(h.text)) + '.' }); });
    probs.sort(function (a, b) { return rank(b.level) - rank(a.level); });
    var sum = probs.length ? { level: probs[0].level, text: (probs.length > 1 ? probs.length + ' things need a look. First: ' : 'Needs a look: ') + probs[0].text }
      : { level: 'ok', text: 'Healthy' + (health.length ? ': all ' + health.length + ' checks pass.' : '.') + (x.current ? ' Working on ' + (x.current.title || 'a request') + '.' : '') };
    return '<div class="card sv-card"><div class="sv-hero"><div class="sv-ico">' + svg(SI.server, 22) + '</div><div class="sv-id"><div class="sv-eyebrow">Nimbus Server</div>' +
      '<h2 class="sv-name"><span>' + esc(x.name || 'Server') + '</span><span class="sv-pill ' + (up ? 'ok' : 'bad') + '">' + (up ? 'Running' : 'Not Checking In') + '</span></h2>' +
      '<div class="sv-meta"><span>Version ' + esc(x.version || 'unknown') + '</span><span>' + esc(seen) + '</span></div>' +
      '<div class="sv-sum ' + sum.level + '">' + svg(SI[sum.level], 16) + '<span>' + esc(sum.text) + '</span></div></div>' +
      '<div class="sv-acts"><button class="btn ' + (x.update && x.update.available ? 'btn-primary' : 'btn-secondary') + '" type="button" data-update="' + esc(x.name) + '">Update Now</button>' +
      linkButtons(x) + '<button class="btn btn-secondary" type="button" data-diag="' + esc(x.name) + '">Diagnostics</button></div></div>' +
      '<div class="sv-tiles">' + tiles.map(tile).join('') + '</div>' +
      '<div class="sv-low"><section class="sv-sec">' + whatsNewPanel(x) + '</section><section class="sv-sec sv-side">' + healthPanel(health) + '</section></div></div>';
  }
  // The settings every server builds with, from ServiceNow.
  function factsCard(s) {
    var sg = s.signing || {}, env = { dev: 'Development', test: 'Test', prod: 'Production' }[s.environment] || s.environment || 'Not set';
    var f = [['Next Version', s.nextVersion || 'Not set', 'The version number the next USB stick gets.', ''],
      ['Environment', env, 'Which ServiceNow the USB sticks are built for.', ''],
      ['Device API', (s.apiBases || []).join(', ') || 'Not set', 'Where devices send their progress while they image.', 'nim-mono'],
      ['Signing', sg.ready ? 'Ready' + (sg.expires ? ', valid until ' + day(sg.expires) : '') : (sg.problem || 'Not ready'), 'Proves each request to a server came from ServiceNow.', sg.ready ? 'sv-good' : 'sv-badv']];
    return '<div class="card sv-card"><div class="card-header"><span class="card-title">Build Settings<span class="nim-sub">From ServiceNow, the same for every server.</span></span></div><dl class="sv-facts">' +
      f.map(function (r) { return '<div class="sv-f"><dt>' + esc(r[0]) + '</dt><dd><b' + (r[3] ? ' class="' + r[3] + '"' : '') + '>' + esc(r[1]) + '</b><span>' + esc(r[2]) + '</span></dd></div>'; }).join('') + '</dl></div>';
  }
  function serverPanel() {
    var s = M.server;
    if (!s) return '<div class="sv-wrap nim-stack"><div id="bmDiag"></div></div>';
    var list = s.servers || [], boots = M.rows.filter(function (r) { return r.type === 'boot_image' && r.state === 'current'; });
    var cur = boots.filter(function (r) { return r.environment === s.environment; })[0] || boots[0] || null;
    return '<div class="sv-wrap nim-stack">' + (s.ready ? '<div class="nim-msg warn" style="margin:0">' + esc(s.ready) + ' Until then, Build and Publish cannot send a request.</div>' : '') +
      (list.length ? list.map(function (x) { return serverCard(x, cur); }).join('') : '<div class="card"><div class="card-body"><div class="nim-empty">No Nimbus Server has checked in yet. Once one is installed, its name, version and last check-in show here.</div></div></div>') +
      '<div id="bmDiag"></div>' + factsCard(s) + '</div>';
  }
  function mb(n) { return n ? (n / 1048576).toFixed(0) + ' MB' : ''; }
  function note(kind, text) { $('bmNote').innerHTML = text ? '<div class="nim-msg ' + kind + '">' + esc(text) + '</div>' : ''; }
  function api(method, path, body) {
    return fetch(D.api + path, {
      method: method, credentials: 'same-origin',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        var err = j && j.error ? (j.error.message || j.error.code) : '';
        if (j && j.result && typeof j.result === 'object') j = j.result;
        return { status: r.status, json: j, error: err || (r.status === 200 ? '' : 'HTTP ' + r.status) };
      });
    }, function () { return { status: 0, json: null, error: 'ServiceNow did not answer. Check your connection and try again.' }; });
  }

  // Plain words for each state.
  var WORD = { requested: 'Sent to Nimbus Server', building: 'Building', waiting: 'Waiting for Your OK', available: 'Ready, Not Given Out',
    current: 'Given to Technicians', failed: 'Failed', retired: 'Retired' };
  var EWORD = { requested: 'Sent to Nimbus Server', building: 'Publishing', available: 'Ready', current: 'In Use', failed: 'Failed', retired: 'Retired' };
  var TAB = 'builds';
  try { var savedTab = window.localStorage.getItem('nimMediaTab'); if (/^(builds|engines|server)$/.test(savedTab || '')) TAB = savedTab; } catch (e) { TAB = 'builds'; }
  function signLabel(s) { return s === '2023' ? 'Most Devices' : s === '2011' ? 'Older Devices' : 'Secure Boot ' + s; }
  function signSub(s) { return s === '2023' ? 'Secure Boot 2023. Start with this one.' : s === '2011' ? 'Secure Boot 2011, for firmware that refuses the main stick.' : ''; }
  function download(id, x, primary) {
    // The phone app cannot save an ISO, and its download link would leave the app.
    if (x.iso && window.nimInapp && window.nimInapp()) return '<span class="nim-small" style="margin:0">Download boot media from a computer.</span>';
    return x.iso ? '<button class="btn ' + (primary ? 'btn-primary' : 'btn-secondary') + ' btn-sm" type="button" data-download="' + esc(id) + '" data-signing="' + esc(x.signing) + '">Download ISO</button>'
      : '<span class="nim-small">No ISO</span>';
  }
  // The card everyone sees first: the stick to download, or why there is none yet.
  function stickCard(cur, boots) {
    if (!cur) {
      var latest = boots.filter(function (r) { return r.state !== 'retired'; })[0];
      var why = !M.admin ? 'No USB stick is ready for technicians yet. A Nimbus admin builds one and gives it out here.'
        : !latest ? 'There is no USB stick yet. Build one: Nimbus Server makes it in about 20 to 40 minutes.'
        : latest.state === 'failed' ? 'The last build failed. Builds below says why; fix that, then try again.'
        : latest.state === 'waiting' || latest.state === 'available' ? 'Version ' + latest.version + ' is built and waiting for your OK. Try it on a device, then give it to technicians under Builds.'
        : 'Version ' + latest.version + ': ' + (WORD[latest.state] || latest.state).toLowerCase() + '. This page checks every 20 seconds.';
      return '<div class="card bm-hero"><div class="card-body"><div class="bm-hero-top"><span class="bm-hero-ic">&#128190;</span><div class="bm-hero-txt"><div class="bm-hero-t">Nimbus USB Stick</div>' +
        '<p class="nim-hint">' + esc(why) + '</p></div>' + (M.admin && (!latest || latest.state === 'failed') ? '<button class="btn btn-primary" type="button" data-build="1">Build a USB Stick</button>' : '') + '</div></div></div>';
    }
    var dl = cur.media.map(function (x) {
      return '<div class="bm-dl"><div><b>' + esc(signLabel(x.signing)) + '</b><span>' + esc(signSub(x.signing) + (x.size ? ' ' + mb(x.size) + '.' : '')) + '</span></div>' + download(cur.id, x, x.signing === '2023') + '</div>';
    }).join('');
    return '<div class="card bm-hero"><div class="card-body"><div class="bm-hero-top"><span class="bm-hero-ic">&#128190;</span><div class="bm-hero-txt"><div class="bm-hero-t">Nimbus USB Stick ' + esc(cur.version) + '</div>' +
      '<p class="nim-hint">' + esc('Built ' + when(cur.built || cur.created) + (cur.environment ? ' for ' + cur.environment : '') + '. It holds no passwords, so anyone may carry it.') + '</p></div></div>' +
      '<div class="bm-dls">' + dl + '</div><ol class="bm-steps"><li><b>Download</b> the ISO for most devices.</li>' +
      '<li><b>Write it</b> to a USB stick of 2 GB or more with your usual USB tool (GPT partition, UEFI).</li>' +
      '<li><b>Boot</b> the device from it: F12 at the logo on Lenovo and Dell. At an office it lists the task sequences, away from one it asks for your tech PIN, or it shows a code to type in Image a Device.</li></ol></div></div>';
  }
  function bootRow(r) {
    var acts = '';
    if (M.admin) {
      if (r.state === 'waiting' || r.state === 'available') acts += '<button class="btn btn-primary btn-sm" type="button" data-state="current" data-id="' + esc(r.id) + '">Give to Technicians</button>';
      if (r.state === 'current') acts += '<button class="btn btn-secondary btn-sm" type="button" data-state="available" data-id="' + esc(r.id) + '">Take Back</button>';
      if (r.state === 'failed') acts += '<button class="btn btn-primary btn-sm" type="button" data-build="1">Try Again</button>';
      if (['waiting', 'available', 'current', 'failed'].indexOf(r.state) > -1) acts += '<button class="btn btn-secondary btn-sm" type="button" data-state="retired" data-id="' + esc(r.id) + '">Retire</button>';
    }
    var signs = ['waiting', 'available', 'current'].indexOf(r.state) > -1 ? r.media.map(function (x) {
      return '<div class="bm-sign"><div style="flex:1;min-width:220px"><b>' + esc(signLabel(x.signing)) + '</b><div class="nim-small">' + esc(signSub(x.signing) + (x.size ? ' ' + mb(x.size) + '.' : '')) +
        (x.sha256 ? ' <span class="bm-hash">SHA-256 ' + esc(x.sha256) + '</span>' : '') + '</div></div>' + download(r.id, x, false) + '</div>';
    }).join('') : '';
    var meta = [r.built ? 'Built ' + when(r.built) : 'Asked for ' + when(r.created), r.requestedBy ? 'by ' + r.requestedBy : '', r.server ? 'on ' + r.server : '', r.winpeBuild ? 'WinPE ' + r.winpeBuild : ''].filter(Boolean).join(' ');
    return '<div class="bm-row"><div class="bm-head"><div><span class="bm-title">Version ' + esc(r.version || '?') + (r.environment ? ' (' + esc(r.environment) + ')' : '') + '</span> <span class="badge ' + (BADGE[r.state] || 'badge-info') + '">' + esc(WORD[r.state] || r.stateLabel) + '</span>' +
      '<div class="nim-small">' + esc(meta) + '</div>' + (r.notes ? '<div class="nim-small">' + esc(r.notes) + '</div>' : '') + '</div><div class="bm-acts">' + acts + '</div></div>' +
      (r.message && M.admin && (r.state === 'failed' || String(r.message).indexOf('built and uploaded') < 0) ? (r.state === 'failed' ? '<div class="bm-fail"><b>Why it failed:</b> ' + esc(r.message) + '</div>' : '<div class="nim-small" style="margin-top:4px">' + esc(r.message) + '</div>') : '') +
      (signs ? '<div style="margin-top:8px">' + signs + '</div>' : '') + '</div>';
  }
  function engineRow(r) {
    var acts = '';
    if (r.state === 'available') acts = '<button class="btn btn-primary btn-sm" type="button" data-state="current" data-id="' + esc(r.id) + '">Use for New Jobs</button>';
    if (r.state === 'current') acts = '<span class="nim-small" style="margin:0">New jobs use this engine</span>';
    return '<div class="bm-row"><div class="bm-head"><div><span class="bm-title">' + esc(r.name) + '</span> <span class="badge ' + (BADGE[r.state] || 'badge-info') + '">' + esc(EWORD[r.state] || r.stateLabel) + '</span>' +
      '<div class="nim-small">' + esc([when(r.updated), r.server ? 'from ' + r.server : '', r.files ? r.files + ' files' : ''].filter(Boolean).join(', ')) + '</div>' +
      (r.message ? '<div class="nim-small">' + esc(r.message) + '</div>' : '') + '</div><div class="bm-acts">' + acts + '</div></div></div>';
  }
  function panel(id, html) { return '<div class="bm-panel" data-panel="' + id + '"' + (TAB === id ? '' : ' hidden') + '>' + html + '</div>'; }
  function showTab(id) {
    TAB = id;
    try { window.localStorage.setItem('nimMediaTab', id); } catch (e) { /* this visit only */ }
    var ps = document.querySelectorAll('.bm-panel');
    for (var i = 0; i < ps.length; i++) ps[i].hidden = ps[i].getAttribute('data-panel') !== id;
    var ts = document.querySelectorAll('.bm-tab');
    for (var j = 0; j < ts.length; j++) {
      var on = ts[j].getAttribute('data-tab') === id;
      ts[j].className = 'bm-tab' + (on ? ' on' : '');
      ts[j].setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }

  function render() {
    var boots = M.rows.filter(function (r) { return r.type === 'boot_image'; });
    var engines = M.rows.filter(function (r) { return r.type === 'engine'; });
    var cur = boots.filter(function (r) { return r.state === 'current'; })[0] || null;
    $('bmAdminCtl').innerHTML = M.admin ? '<button class="ph-btn" type="button" data-build="1">&#128295; Build a USB Stick</button>' : '';
    var html = stickCard(cur, boots);
    if (M.admin) {
      var srv = (M.server && M.server.servers) || [];
      var tabs = [['builds', 'Builds', boots.length], ['engines', 'Engines', engines.length], ['server', 'Nimbus Server', srv.length]];
      html += '<div class="bm-tabs" role="tablist" aria-label="Boot media sections">' + tabs.map(function (t) {
        return '<button type="button" role="tab" class="bm-tab' + (TAB === t[0] ? ' on' : '') + '" aria-selected="' + (TAB === t[0] ? 'true' : 'false') + '" data-tab="' + t[0] + '">' + esc(t[1]) + (t[2] ? ' <span class="bm-n">' + t[2] + '</span>' : '') + '</button>';
      }).join('') + '</div>' +
        panel('builds', '<div class="card"><div class="card-header"><span class="card-title">Builds<span class="nim-sub">Every USB stick Nimbus Server built. Try a new one on a device, then give it to technicians.</span></span></div>' +
          (boots.length ? boots.map(bootRow).join('') : '<div class="card-body"><div class="nim-empty">Nothing built yet. Build a USB stick once Nimbus Server checks in under Nimbus Server.</div></div>') + '</div>') +
        panel('engines', '<div class="card"><div class="card-header"><span class="card-title">Engines<span class="nim-sub">The program that runs a task sequence on the device. New jobs use the one in use.</span></span>' +
          '<span class="nim-act"><button class="btn btn-secondary btn-sm" type="button" id="bmEngine">Publish the Server\'s Engine</button></span></div>' +
          (engines.length ? engines.map(engineRow).join('') : '<div class="card-body"><div class="nim-empty">No engine published yet. Publish the one Nimbus Server carries.</div></div>') + '</div>') +
        panel('server', serverPanel());
    } else {
      html += '<div class="bm-one nim-stack"><div id="bmDiag"></div></div>';
    }
    $('bmBody').innerHTML = html;
    drawDiag();
    var open = M.rows.some(function (r) { return r.state === 'requested' || r.state === 'building'; });
    clearTimeout(timer);
    if (open) timer = setTimeout(load, 20000);
  }

  // Diagnostics: the server's own read-only report, shown under its card.
  var CHECK = { ok: ['badge-success', 'Ready'], will: ['badge-info', 'Setup Does It'], install: ['badge-info', 'Setup Does It'], warn: ['badge-warning', 'Check'], fail: ['badge-error', 'Blocks Setup'] };
  function kv(k, v) { return v ? '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>' : ''; }
  function drawDiag() {
    var el = $('bmDiag');
    if (!el) return;
    if (!DG) { el.innerHTML = ''; return; }
    var r = DG.report, h = '<div class="card"><div class="card-header bm-head"><span class="card-title">Diagnostics<span class="nim-sub">' + esc(DG.server) + '. A read-only report; the server runs nothing it is sent.</span></span>' +
      '<button class="btn btn-secondary btn-sm" type="button" id="bmDiagClose">Close</button></div><div class="card-body">';
    if (DG.status) h += '<div class="nim-msg ' + (DG.bad ? 'warn' : 'info') + '">' + esc(DG.status) + '</div>';
    if (r) {
      var bmg = r.bootManagers || {}, osd = r.osd || {}, listed = (osd.listed || []).map(function (o) { return o.version; });
      h += '<dl class="nim-kv">' + kv('Report From', when(r.generated) + (r.reason ? ' (' + r.reason + ')' : '')) + kv('Nimbus Server', r.version) + kv('Windows', r.windows) +
        kv('Service', r.service ? [r.service.state, r.service.account].filter(Boolean).join(', ') : 'Not installed') +
        kv('Windows ADK', r.adk ? 'ADK ' + (r.adk.adk || 'none') + ', WinPE add-on ' + (r.adk.winpeAddon || 'none') : '') +
        kv('USB Sticks', bmg['2023'] && bmg['2011'] ? 'Can make both' : bmg['2011'] ? 'The 2011 stick only (no boot manager for the 2023 stick)' : bmg['2023'] ? 'The 2023 stick only' : 'Neither') +
        kv('OSD Module', listed.length ? listed.join(', ') + (osd.pinned && listed.indexOf(osd.pinned) < 0 ? ' (tested with ' + osd.pinned + ')' : '') : 'Not found') +
        kv('Boot Template', r.template ? (r.template.bootWim ? 'Built' : 'Not built yet') : '') +
        kv('Free Space', r.workspaceFreeGB !== null && r.workspaceFreeGB !== undefined ? r.workspaceFreeGB + ' GB in the workspace' : '') + '</dl>';
      if (r.checks && r.checks.length) h += '<table class="nim-table bm-checks"><thead><tr><th>Check</th><th>State</th><th>Detail</th></tr></thead><tbody>' + r.checks.map(function (c) {
        var b = CHECK[c.state] || ['badge-neutral', c.state];
        return '<tr><td>' + esc(c.name) + '</td><td><span class="badge ' + b[0] + '">' + esc(b[1]) + '</span></td><td>' + esc(c.detail) + '</td></tr>';
      }).join('') + '</tbody></table>';
      (r.logs || []).forEach(function (l) {
        h += '<details class="bm-logd"><summary>' + esc(l.file) + ', written ' + esc(when(l.written)) + ', last ' + (l.lines || []).length + ' lines</summary><pre class="bm-log">' + esc((l.lines || []).join('\n')) + '</pre></details>';
      });
    } else if (!DG.status) h += '<div class="nim-empty">No report from this server yet.</div>';
    el.innerHTML = h + '</div></div>';
  }
  function diagnostics(btn, name) {
    clearTimeout(diagTimer);
    DG = { server: name, report: null, status: 'Loading the last report...' };
    drawDiag();
    // The report opens under the server cards: bring it into view.
    var de = $('bmDiag');
    if (de && de.scrollIntoView) de.scrollIntoView({ behavior: 'smooth', block: 'start' });
    api('GET', '/media/diagnostics?server=' + encodeURIComponent(name)).then(function (g) {
      if (!DG || DG.server !== name) return;
      DG.report = g.status === 200 && g.json ? g.json.report : null;
      var before = DG.report ? DG.report.generated : '';
      DG.status = 'Asking ' + name + ' for a fresh report...';
      drawDiag();
      act(btn, 'Asking...', function () { return api('POST', '/media/diagnostics', { server: name }); }, function () {
        DG.status = 'Asked ' + name + ' for a fresh report. It usually answers within a minute, and this panel updates by itself.';
        drawDiag();
        var tries = 0;
        (function poll() {
          diagTimer = setTimeout(function () {
            if (!DG || DG.server !== name) return;
            api('GET', '/media/diagnostics?server=' + encodeURIComponent(name)).then(function (p) {
              var rep = p.status === 200 && p.json ? p.json.report : null;
              if (rep && rep.generated !== before) { DG.report = rep; DG.status = ''; DG.bad = false; drawDiag(); return; }
              if (++tries < 18) { poll(); return; }
              DG.bad = true;
              DG.status = 'No fresh report after 3 minutes. Check that the server is checking in. A server installed before diagnostics existed needs the latest Setup first.' + (DG.report ? ' The report below is the last one it wrote.' : '');
              drawDiag();
            });
          }, 10000);
        })();
      });
    });
  }
  function act(btn, text, promise, done) {
    if (busy) return;
    busy = true;
    var old = btn.textContent;
    btn.disabled = true;
    btn.textContent = text;
    promise().then(function (r) {
      busy = false;
      btn.disabled = false;
      btn.textContent = old;
      if (r.status !== 200) { note('err', r.error || 'That did not work.'); return; }
      done(r.json || {});
    });
  }
  function onClick(e) {
    var t = e.target;
    if (!t || t.tagName !== 'BUTTON') return;
    if (t.id === 'bmReload') { load(); return; }
    if (t.id === 'bmDiagClose') { clearTimeout(diagTimer); DG = null; drawDiag(); return; }
    if (t.getAttribute('data-diag')) { diagnostics(t, t.getAttribute('data-diag')); return; }
    if (t.getAttribute('data-links')) {
      var ln = t.getAttribute('data-links');
      if (!nimConfirm(t, 'Send ' + ln + ' new links? ServiceNow makes new boot media and requests links, valid for 2 years, and encrypts them so only ' + ln + ' can read them. The server switches only after it tests them; until then the old links stay.')) return;
      act(t, 'Sending...', function () { return api('POST', '/media/server-links', { server: ln, days: 730 }); }, function () {
        note('ok', 'New links sent to ' + ln + '. It tests them and switches within a minute or two; this card shows the result.');
        load();
      });
      return;
    }
    if (t.getAttribute('data-trust')) {
      var tn = t.getAttribute('data-trust');
      if (!nimConfirm(t, 'Trust ' + tn + '\'s new link key? Do this only if Nimbus Server was reinstalled on ' + tn + '. Anyone who can write the requests container could post a key of their own.')) return;
      act(t, 'Saving...', function () { return api('POST', '/media/server-key', { server: tn, thumbprint: t.getAttribute('data-tp') }); }, function () { note('ok', 'New key trusted. You can send links again.'); load(); });
      return;
    }
    if (t.getAttribute('data-update')) {
      var sv = t.getAttribute('data-update');
      if (!nimConfirm(t, 'Update Nimbus Server on ' + sv + ' now? It installs the newest signed release, restarts its service and puts the old version back if anything fails. A build in progress finishes first.')) return;
      act(t, 'Asking...', function () { return api('POST', '/media/server-update', { server: sv }); }, function () {
        note('ok', 'Asked ' + sv + ' to update. It answers within a minute or two, restarts, and shows the new version here.');
      });
      return;
    }
    if (t.getAttribute('data-tab')) { showTab(t.getAttribute('data-tab')); return; }
    if (t.getAttribute('data-build')) {
      var v = M.server ? M.server.nextVersion : '';
      if (!nimConfirm(t, 'Ask Nimbus Server to build USB stick version ' + v + '? It takes about 20 to 40 minutes. Technicians get it only after you give it to them.')) return;
      act(t, 'Sending...', function () { return api('POST', '/media/build', {}); }, function (j) { note('ok', 'Asked Nimbus Server for USB stick version ' + (j.version || '') + '. This page checks on it every 20 seconds.'); showTab('builds'); load(); });
      return;
    }
    if (t.id === 'bmEngine') {
      act(t, 'Sending...', function () { return api('POST', '/media/engine', {}); }, function () { note('ok', 'Asked Nimbus Server to publish its engine.'); load(); });
      return;
    }
    if (t.getAttribute('data-state')) {
      var to = t.getAttribute('data-state'), id = t.getAttribute('data-id');
      if (to === 'retired' && !nimConfirm(t, 'Retire this? Technicians can no longer download it.')) return;
      if (to === 'available' && !nimConfirm(t, 'Take this USB stick back? Technicians can no longer download it until you give them one again.')) return;
      act(t, 'Saving...', function () { return api('POST', '/media/' + encodeURIComponent(id) + '/state', { state: to }); }, function () {
        var row = M.rows.filter(function (x) { return x.id === id; })[0];
        note('ok', to === 'current' ? (row && row.type === 'engine' ? 'New jobs now use this engine.' : 'Given to technicians.') : to === 'available' ? 'Taken back from technicians.' : to === 'retired' ? 'Retired.' : 'Saved.');
        load();
      });
      return;
    }
    if (t.getAttribute('data-download')) {
      var mid = t.getAttribute('data-download'), signing = t.getAttribute('data-signing');
      act(t, 'Preparing...', function () { return api('POST', '/media/' + encodeURIComponent(mid) + '/download', { signing: signing }); }, function (j) {
        note('info', 'Downloading ' + (j.fileName || 'the ISO') + '. The link works for an hour.' + (j.sha256 ? ' SHA-256 ' + j.sha256 : ''));
        window.location.href = j.url;
      });
    }
  }
  function load() {
    if (!D.api) { note('err', 'The Nimbus API is not on this instance yet.'); $('bmBody').innerHTML = ''; return; }
    api('GET', '/media').then(function (r) {
      if (r.status !== 200 || !r.json) { note('err', r.error || 'Boot media could not be loaded.'); return; }
      M = r.json;
      if (M.problem) note('warn', M.problem);
      render();
    });
  }
  function init() {
    document.addEventListener('click', onClick);
    load();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
