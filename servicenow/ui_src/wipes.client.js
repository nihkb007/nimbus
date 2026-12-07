/* Nimbus: Imaging, Wipes (intune_imaging_wipes, HANDOFF 10). Every wipe job, newest first, with each drive's erase result and the
   job's Certificate of Sanitization. Data from the page's g:evaluate (IntuneImagingProcessor.wipes); certificates are issued once
   by ServiceNow and shown here as stored (shared.client.js nimCert). Views by address: #wipe=<job id> opens a wipe, &view=cert its
   certificate, &view=print the print view (black on white). The phone app (inapp=1) shows the printable certificate in a sheet. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var W = D.wipes || [], C = window.nimCert || { words: {}, read: function () { return null; }, doc: function () { return ''; } }, X = C.words;
  var PAGE = 25, page = 0, filter = 'all';
  var LIVE = { draft: 1, awaiting_approval: 1, scheduled: 1, prestaging: 1, starting: 1, imaging: 1, first_boot: 1, needs_attention: 1, deferred: 1 };
  var HOW = { menu: 'Device menu', assignment: 'Assignment', claim: 'Claim code', remote: 'Remote reimage' };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function inapp() { return !!(window.nimInapp && window.nimInapp()); }
  function dt(iso) { var t = Date.parse(String(iso || '')); return isNaN(t) ? null : new Date(t); }
  function time(d) { return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  // Today, 10:42 AM; Nov 11, 4:18 PM; Nov 11, 2025, 4:18 PM for another year.
  function when(iso) {
    var d = dt(iso), now = new Date();
    if (!d) return '';
    if (d.toDateString() === now.toDateString()) return 'Today, ' + time(d);
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }) + ', ' + time(d);
  }
  function minutes(a, b) {
    var x = dt(a), y = dt(b);
    if (!x || !y || y < x) return '';
    var m = Math.round((y - x) / 60000);
    return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function local(iso) { var d = dt(iso); return d ? d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) : ''; }
  function sentence(s) { s = String(s || '').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  // completed: finished with the erase step succeeded (it has a certificate); running: still live; fail: did not finish.
  function kind(w) {
    if (LIVE[w.state]) return 'running';
    return (w.state === 'ready' || w.state === 'closed') && w.san && w.san.status === 'succeeded' ? 'done' : 'fail';
  }
  // The drives as issued on the certificate when there is one (it never changes), else as the erase step reported them.
  function drives(w) {
    var b = C.read(w.cert);
    if (b && b.drives) return b.drives;
    return w.san && w.san.disks ? w.san.disks.map(function (x) { var y = {}; for (var k in x) if (x.hasOwnProperty(k)) y[k] = x[k]; if (!y.method && w.san.method) y.method = w.san.method; return y; }) : [];
  }
  function survived(x) { var n = parseInt(x.samples, 10), c = parseInt(x.samplesChanged, 10); return n > 0 && !isNaN(c) && c < n; }
  function markers(list) { return list.reduce(function (n, x) { return n + (parseInt(x.samples, 10) || 0); }, 0); }
  function device(w) { return w.name || w.serial || 'Not named yet'; }
  function makeModel(w) { return [w.manufacturer, w.model].filter(Boolean).join(' '); }
  function who(w) { return w.by || 'A technician'; }
  function how(w) { return HOW[w.source] || 'Started'; }
  function state(w) {
    var k = kind(w);
    if (k === 'done') return '<span class="nim-state ok"><i></i>Completed</span>';
    if (k === 'fail') return '<span class="nim-state bad"><i></i>Did not finish</span>';
    return '<span class="nim-state ' + (w.state === 'needs_attention' ? 'warn' : 'info') + '"><i></i>' + esc(w.state === 'imaging' || w.state === 'starting' ? 'Running' : sentence(w.stateLabel || w.state)) + '</span>';
  }
  function methodSpan(x) { var m = X.method(x); return '<span class="wp-meth ' + (m === 'Purge' ? 'p' : m === 'Clear' ? 'c' : '') + '">' + esc(m) + '</span>'; }
  function shortDrive(x) {
    var a = x.ata, t = a && a.solidState === true ? ' SSD' : a && a.solidState === false ? ' HDD' : '';
    return [String(x.bus || '') + t, X.size(x)].filter(Boolean).join(' ') || x.model || 'Drive';
  }
  function haystack(w) {
    if (w.hay) return w.hay;
    var parts = [w.number, w.name, w.serial, w.manufacturer, w.model, w.cert ? w.cert.number : '', w.by];
    drives(w).forEach(function (x) { parts.push(x.model, x.serial); });
    [w.started, w.finished, w.created].forEach(function (iso) {
      var d = dt(iso);
      if (!d) return;
      parts.push(d.toLocaleDateString([], { month: 'short', day: 'numeric' }), d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }),
        d.toLocaleDateString([], { month: 'long', day: 'numeric' }), local(iso).slice(0, 10), (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear());
    });
    w.hay = parts.filter(Boolean).join(' | ').toLowerCase();
    return w.hay;
  }
  function shown() {
    var q = ($('wpSearch').value || '').trim().toLowerCase();
    return W.filter(function (w) { return (filter === 'all' || kind(w) === filter) && (!q || haystack(w).indexOf(q) > -1); });
  }

  // ---------- the list ----------
  function tiles() {
    var since = Date.now() - 90 * 86400000, done = 0, certs = 0, purged = 0, cleared = 0, fail = 0;
    W.forEach(function (w) {
      var k = kind(w), at = dt(w.finished || w.started || w.created);
      if (!at || at.getTime() < since) return;
      if (k === 'fail') { fail++; return; }
      if (k !== 'done') return;
      done++;
      if (w.cert) certs++;
      drives(w).forEach(function (x) { var m = X.method(x); if (m === 'Purge') purged++; else if (m === 'Clear') cleared++; });
    });
    var t = function (tone, k, v, d) { return '<div class="wp-tile ' + tone + '"><div class="wp-k">' + esc(k) + '</div><div class="wp-v">' + v + '</div><div class="wp-d">' + esc(d) + '</div></div>'; };
    $('wpTiles').innerHTML = t('g', 'Wiped, 90 Days', done, plural(certs, 'certificate', 'certificates') + ' issued') +
      t('', 'Drives Purged', purged, 'The drive erased itself (NIST 800-88 Purge).') +
      t('w', 'Drives Cleared', cleared, 'One overwrite pass, when the drive could not erase itself.') +
      t('r', 'Did Not Finish', fail, 'No certificate until it is wiped again.');
  }
  function seg() {
    var n = { all: W.length, done: 0, fail: 0, running: 0 };
    W.forEach(function (w) { n[kind(w)]++; });
    $('wpSeg').innerHTML = [['all', 'All'], ['done', 'Completed'], ['fail', 'Did Not Finish'], ['running', 'Running']].map(function (f) {
      return '<button type="button" class="wp-chip' + (filter === f[0] ? ' on' : '') + '" data-f="' + f[0] + '" aria-pressed="' + (filter === f[0]) + '">' + esc(f[1]) + '<b>' + n[f[0]] + '</b></button>';
    }).join('');
  }
  function row(w) {
    var k = kind(w), list = drives(w), href = '#wipe=' + encodeURIComponent(w.id), lost = list.filter(survived).length;
    var drv = list.length ? list.map(function (x, i) { return (i ? '<span class="wp-sub">' : '<span>') + methodSpan(x) + ' ' + esc(shortDrive(x)) + '</span>'; }).join('')
      : '<span class="wp-faint">' + (k === 'running' ? 'Not erased yet' : 'No drive results') + '</span>';
    var ver = k === 'running' ? 'Running' : !list.length || k === 'fail' ? 'Not checked' : lost ? 'Markers survived' : 'None survived';
    var fin = w.finished ? (k === 'fail' ? 'Stopped ' : '') + esc(when(w.finished)) + (w.started ? '<span class="wp-sub">Started ' + esc(when(w.started)) + '</span>' : '')
      : w.started ? 'Started ' + esc(when(w.started)) : '<span class="wp-faint">Not started</span>';
    var cert = w.cert ? '<a class="nim-link wp-mono" href="' + esc(href + '&view=cert') + '">' + esc(w.cert.number) + '</a>'
      : '<span class="wp-faint">' + (k === 'running' ? 'Issued when it finishes' : k === 'done' ? 'Not issued yet' : 'None: the erase did not finish') + '</span>';
    var cells = [['Device', '<a class="nim-link wp-mono" href="' + esc(href) + '">' + esc(device(w)) + '</a><span class="wp-sub">Serial ' + esc(w.serial || 'not known') + ', ' + esc(w.number) + (w.lab ? ', lab' : '') + '</span>', 't'],
      ['Model', esc(makeModel(w) || 'Not reported')], ['Drives and method', drv],
      ['Verification', esc(ver) + (list.length && k !== 'running' && k !== 'fail' ? '<span class="wp-sub">' + esc(plural(markers(list), 'marker', 'markers')) + ' checked</span>' : '')],
      ['Result', state(w)], ['Started by', esc(who(w)) + '<span class="wp-sub">' + esc(how(w)) + '</span>'], ['Finished', fin], ['Certificate', cert]];
    return '<tr data-id="' + esc(w.id) + '">' + cells.map(function (c) { return '<td' + (c[2] ? ' class="' + c[2] + '"' : '') + ' data-label="' + esc(c[0]) + '"><div>' + c[1] + '</div></td>'; }).join('') + '</tr>';
  }
  function renderList() {
    var rows = shown(), pages = Math.max(1, Math.ceil(rows.length / PAGE));
    if (page >= pages) page = pages - 1;
    var part = rows.slice(page * PAGE, page * PAGE + PAGE), q = ($('wpSearch').value || '').trim();
    seg();
    $('wpRows').innerHTML = part.length ? '<table class="wp-tbl stack"><thead><tr><th>Device</th><th>Model</th><th>Drives and Method</th><th>Verification</th><th>Result</th><th>Started By</th><th>Finished</th><th>Certificate</th></tr></thead><tbody>' +
      part.map(row).join('') + '</tbody></table>'
      : '<div class="card-body"><div class="nim-empty">' + (W.length ? (q ? 'No wipe matches the search.' : 'No wipe has this result.') : 'No wipes yet. A wipe job started with a Wipe and Retire task sequence shows here.') + '</div></div>';
    $('wpFoot').innerHTML = rows.length > PAGE ? '<span>' + (page * PAGE + 1) + ' to ' + (page * PAGE + part.length) + ' of ' + rows.length + '</span>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-pg="-1"' + (page ? '' : ' disabled') + '>Previous</button><button type="button" class="btn btn-secondary btn-sm" data-pg="1"' + (page < pages - 1 ? '' : ' disabled') + '>Next</button>'
      : rows.length ? '<span>' + plural(rows.length, 'wipe', 'wipes') + '</span>' : '';
    $('wpFoot').style.display = rows.length ? '' : 'none';
  }

  // ---------- one wipe ----------
  function byId(id) { for (var i = 0; i < W.length; i++) if (W[i].id === id) return W[i]; return null; }
  function hashGroups(h) { return String(h || '').replace(/(.{4})/g, '$1 ').trim(); }
  function kv(rows, cls) { return '<dl class="nim-kv wp-kv' + (cls ? ' ' + cls : '') + '">' + rows.filter(function (r) { return r[1]; }).map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd' + (r[2] ? ' class="' + r[2] + '"' : '') + '>' + (r[3] ? r[1] : esc(r[1])) + '</dd>'; }).join('') + '</dl>'; }
  function head(eyebrow, title, sub, ctl, tile) {
    return '<div class="ph"><div class="ph-top"><div class="ph-id"><div class="ph-tile">' + (tile || '&#129529;') + '</div><div class="ph-idtext"><div class="ph-eyebrow">' + esc(eyebrow) + '</div><h1 class="ph-title">' + esc(title) + '</h1>' +
      (sub ? '<div class="ph-sub">' + sub + '</div>' : '') + '</div></div><div class="ph-ctl">' + ctl + '</div></div></div>';
  }
  function driveBlock(x) {
    var m = X.method(x), ok = X.result(x) === 'Succeeded' && !survived(x), rep = X.reported(x.ata), note = X.dot(x.note);
    var chip = !ok ? '<span class="nim-state bad"><i></i>Not erased</span>' : m === 'Purge' ? '<span class="nim-state ok"><i></i>Purged</span>' : '<span class="nim-state warn"><i></i>Cleared</span>';
    return '<div class="wp-drive"><div class="wp-dtop"><span class="wp-dname">' + esc([x.model || 'Drive', X.size(x), x.bus].filter(Boolean).join(', ')) + '</span>' + chip + '</div>' +
      kv([['Serial', x.serial, 'wp-mono'], ['Method', methodSpan(x), '', true], ['Technique', X.technique(x)], ['Verification', X.checked(x)],
        [m === 'Clear' ? 'Why Clear' : 'Note', note]]) +
      (rep ? '<div class="wp-rep">The drive reported: <b>' + esc(X.dot(rep)) + '</b></div>' : '') + '</div>';
  }
  function openView(w) {
    var k = kind(w), list = drives(w), s = w.san || {}, msg = String(s.message || w.message || '').replace(/[.!?]\s*$/, '');
    var top = k === 'done' ? '<div class="nim-msg ok">' + (list.length === 1 ? 'The drive was erased and checked: no marker survived.' : 'All ' + list.length + ' drives erased and checked: no marker survived.') +
        (w.cert ? ' Certificate <b class="wp-mono">' + esc(w.cert.number) + '</b> issued ' + esc(when(w.cert.issued)) + '.' : '') + '</div>'
      : k === 'fail' ? '<div class="nim-msg err">The wipe did not finish' + (msg ? ': ' + esc(msg) : '') + '. There is no certificate until the device is wiped again.</div>'
      : w.state === 'needs_attention' ? '<div class="nim-msg warn">The wipe needs attention' + (msg ? ': ' + esc(msg) : '') + '. Open the job to retry or skip the step.</div>'
      : '<div class="nim-msg info">The wipe is running. The certificate is issued when it finishes.</div>';
    var jobHref = window.nimHref('intune_imaging_job.do?job=' + encodeURIComponent(w.id)), certHref = '#wipe=' + encodeURIComponent(w.id) + '&view=cert';
    var ctl = (w.cert ? '<a class="ph-btn wp-pri" href="' + esc(certHref) + '">View Certificate</a><button type="button" class="ph-btn" data-print="1">Print</button>' : '') + '<a class="ph-btn" href="' + esc(jobHref) + '">Open Job</a>';
    var sub = '<span style="display:inline-flex;gap:8px 10px;flex-wrap:wrap;align-items:center">' + state(w) + '<span>' + esc([makeModel(w), w.serial ? 'serial ' + w.serial : ''].filter(Boolean).join(', ')) + (w.lab ? ', lab job' : '') + '</span></span>';
    var dur = minutes(w.started, w.finished);
    var facts = kv([['Task sequence', w.sequence + (w.version ? ', version ' + w.version : '')], ['Started by', w.howText ? w.howText.replace(/\.$/, '') : who(w) + ', ' + how(w).toLowerCase()],
      ['Started', when(w.started) || 'Not started'], ['Finished', w.finished ? when(w.finished) + (dur ? ' (' + dur + ')' : '') : ''], ['Result', k === 'done' ? 'Completed' : k === 'fail' ? 'Did not finish' : sentence(w.stateLabel || w.state)],
      ['Destination', k === 'done' ? 'Retired' : '']]);
    var certCard = w.cert ? kv([['Number', w.cert.number, 'wp-mono'], ['Issued', when(w.cert.issued)], ['Content hash', 'SHA-256 ' + hashGroups(w.cert.hash), 'wp-hash']]) +
        '<div class="wp-acts"><a class="btn btn-secondary btn-sm" href="' + esc(certHref) + '">View Certificate</a><button type="button" class="btn btn-secondary btn-sm" data-print="1">Print</button></div>'
      : '<p class="nim-hint" style="margin:0">' + (k === 'running' ? 'The certificate is issued when the wipe finishes.' : k === 'done' ? 'The certificate has not been issued yet. Reload the page to issue it.' : 'No certificate: the erase did not finish. Wipe the device again to get one.') + '</p>';
    var asset = w.asset ? '<div class="card"><div class="card-header"><span class="card-title">Hardware Asset</span></div><div class="card-body"><p style="margin:0 0 8px">Linked to the asset with serial <span class="wp-mono">' + esc(w.asset.serial || w.serial) + '</span>' +
      (w.asset.state ? ' and marked ' + esc(w.asset.state) : '') + '.</p><p class="nim-hint" style="margin:0">Only after a successful wipe, and only the asset with the same serial.</p></div></div>' : '';
    return '<div class="wp-crumb"><a class="nim-link" href="#">&#8592; All wipes</a></div>' + head('Imaging, Wipe ' + w.number, device(w), sub, ctl) + top +
      '<div class="wp-grid"><div class="card" style="margin-bottom:0"><div class="card-header"><span class="card-title">Drives<span class="nim-sub">NIST SP 800-88 Rev. 1, per drive</span></span></div><div class="card-body wp-drives">' +
      (list.length ? list.map(driveBlock).join('') : '<p class="nim-hint" style="margin:0">' + (k === 'running' ? 'No drive results yet. They show here when the erase step finishes.' : 'The device reported no drive results.') + '</p>') + '</div></div>' +
      '<div class="wp-stack"><div class="card"><div class="card-header"><span class="card-title">Wipe</span></div><div class="card-body">' + facts + '</div></div>' +
      '<div class="card"><div class="card-header"><span class="card-title">Certificate</span></div><div class="card-body">' + certCard + '</div></div>' + asset + '</div></div>';
  }
  function certView(w) {
    var b = C.read(w.cert) || {}, back = '#wipe=' + encodeURIComponent(w.id);
    var ctl = '<button type="button" class="ph-btn wp-pri" data-print="1">Print</button><button type="button" class="ph-btn" id="wpCopy">Copy Hash</button>';
    var left = kv([['Job', b.job], ['Device', b.device, 'wp-mono'], ['Make and model', [b.manufacturer, b.model].filter(Boolean).join(' ')], ['Device serial', b.serial, 'wp-mono']]);
    var right = kv([['Task sequence', (b.sequence || '') + (b.version ? ', version ' + b.version : '')], ['Started by', [b.startedBy, b.startedHow ? String(b.startedHow).replace(/\.$/, '') : ''].filter(Boolean).join('. ')],
      ['Completed', X.when(b.completed)], ['Result', b.result], ['Destination', b.destination]]);
    var rows = (b.drives || []).map(function (x) {
      var cells = [['Media', esc(X.media(x)), 't'], ['Method', methodSpan(x)], ['Technique and Tool', esc(X.technique(x) + (X.method(x) === 'Clear' && x.note ? '. ' + X.dot(x.note) : ''))],
        ['The Drive Reported', esc(X.cap(X.reported(x.ata)) || 'Not reported')], ['Verification', esc(X.gone(x))], ['Result', esc(X.result(x))]];
      return '<tr>' + cells.map(function (c) { return '<td' + (c[2] ? ' class="t"' : '') + ' data-label="' + esc(c[0]) + '"><div>' + c[1] + '</div></td>'; }).join('') + '</tr>';
    }).join('');
    return '<div class="wp-crumb"><a class="nim-link" href="' + esc(back) + '">&#8592; Wipe ' + esc(w.number) + '</a></div>' +
      head('Imaging, Wipes', 'Certificate of Sanitization', 'Issued when the wipe finished. It never changes; the hash below is of its content, so any copy can be checked against it.', ctl, '&#128220;') +
      '<div class="wp-card"><div class="wp-seal"><div><div class="wp-faint">Certificate number</div><div class="wp-certno">' + esc(w.cert.number) + '</div></div>' +
      '<div style="min-width:0;flex:1 1 320px"><div class="wp-faint">Content hash (SHA-256)</div><div class="wp-hash">' + esc(w.cert.hash) + '</div><div class="wp-faint" id="wpHashCheck" style="margin-top:4px"></div></div>' +
      '<span class="nim-state ok"><i></i>Issued ' + esc(when(w.cert.issued)) + '</span></div>' +
      '<div class="card-body"><div class="wp-two">' + left + right + '</div></div>' +
      '<div style="border-top:1px solid var(--border)"><table class="wp-tbl stack"><thead><tr><th>Media</th><th>Method</th><th>Technique and Tool</th><th>The Drive Reported</th><th>Verification</th><th>Result</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="6">The device reported no drives.</td></tr>') + '</tbody></table></div></div>';
  }
  function printView(w) {
    return '<div class="wp-crumb"><a class="nim-link" href="#wipe=' + esc(encodeURIComponent(w.id)) + '&amp;view=cert">&#8592; Certificate ' + esc(w.cert.number) + '</a></div>' +
      '<div class="wp-paperwrap"><div class="wp-ptools"><button type="button" class="btn btn-primary" id="wpPrintNow">Print</button><span class="wp-faint">To keep a PDF, choose Save as PDF in the print window.</span></div>' +
      '<iframe class="wp-paper" id="wpPaper" title="Certificate of Sanitization ' + esc(w.cert.number) + '"></iframe></div>';
  }
  // The hash is of the stored text itself: the browser hashes it again, so the page shows whether the content still matches.
  function checkHash(w) {
    var el = $('wpHashCheck');
    if (!el || !window.crypto || !window.crypto.subtle || !window.TextEncoder) return;
    window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(w.cert.body)).then(function (buf) {
      var hex = Array.prototype.map.call(new Uint8Array(buf), function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
      el.textContent = hex === String(w.cert.hash).toLowerCase() ? 'Checked: the hash matches the content of the certificate.' : 'The hash does not match the content of the certificate. Tell a Nimbus admin.';
      if (hex !== String(w.cert.hash).toLowerCase()) el.style.color = 'var(--fg-red)';
    }, function () { /* no check shown */ });
  }
  function fitPaper() {
    var f = $('wpPaper');
    try { if (f && f.contentDocument) f.style.height = (f.contentDocument.documentElement.scrollHeight + 4) + 'px'; } catch (e) { /* keeps its height */ }
  }
  function printCert(w) {
    if (!w || !w.cert) return;
    if (inapp()) { window.nimSheetDoc('Certificate of Sanitization', C.doc(w.cert)); return; }
    location.hash = 'wipe=' + encodeURIComponent(w.id) + '&view=print';
  }

  // ---------- routing ----------
  var current = null;
  function route() {
    var h = String(location.hash || '').replace(/^#/, ''), m = /(?:^|&)wipe=([^&]+)/.exec(h), v = /(?:^|&)view=([a-z]+)/.exec(h);
    var w = m ? byId(decodeURIComponent(m[1])) : null, view = v ? v[1] : 'open';
    if (w && !w.cert && view !== 'open') view = 'open';
    if (w && view === 'print' && inapp()) view = 'cert';
    current = w;
    $('wpList').hidden = !!w;
    $('wpView').hidden = !w;
    if (!w) {
      if (m) $('wpNote').innerHTML = '<div class="nim-msg warn">That wipe is not in the list. It may be older than the newest 300 wipes.</div>';
      renderList();
      return;
    }
    $('wpView').innerHTML = view === 'cert' ? certView(w) : view === 'print' ? printView(w) : openView(w);
    if (view === 'cert') checkHash(w);
    if (view === 'print') {
      var f = $('wpPaper');
      f.addEventListener('load', fitPaper);
      f.srcdoc = C.doc(w.cert);
    }
    window.scrollTo(0, 0);
  }
  function csvCell(v) {
    var s = String(v === null || v === undefined ? '' : v);
    if (/^[=+\-@]/.test(s)) s = '\'' + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  // One line per drive, for audits: the rows the search and the result filter show, every page.
  function exportCsv() {
    var out = [['Job', 'Certificate', 'Certificate hash', 'Device', 'Serial', 'Model', 'Drive model', 'Drive serial', 'Size', 'Bus', 'Method', 'Technique', 'Verification', 'Result', 'Started by', 'How', 'Started', 'Finished']];
    shown().forEach(function (w) {
      var k = kind(w), res = k === 'done' ? 'Completed' : k === 'fail' ? 'Did not finish' : sentence(w.stateLabel || w.state), list = drives(w);
      var base = [w.number, w.cert ? w.cert.number : '', w.cert ? w.cert.hash : '', w.name, w.serial, makeModel(w)];
      var tail = [res, who(w), w.howText ? w.howText.replace(/\.$/, '') : how(w), local(w.started), local(w.finished)];
      if (!list.length) { out.push(base.concat(['', '', '', '', '', '', 'Not checked']).concat(tail)); return; }
      list.forEach(function (x) { out.push(base.concat([x.model, x.serial, X.size(x), x.bus, X.method(x), X.technique(x), X.checked(x)]).concat(tail)); });
    });
    var text = '﻿' + out.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n', d = new Date();
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = 'nimbus-wipes-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 1000);
  }
  function init() {
    if (D.error) $('wpNote').innerHTML = '<div class="nim-msg warn">The wipes could not be loaded. Reload the page, and if it keeps happening, tell a Nimbus admin.</div>';
    tiles();
    $('wpSearch').addEventListener('input', function () { page = 0; renderList(); });
    $('wpRefresh').addEventListener('click', function () { this.disabled = true; window.location.reload(); });
    $('wpCsv').addEventListener('click', exportCsv);
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      var b = t.closest('[data-f]');
      if (b) { filter = b.getAttribute('data-f'); page = 0; renderList(); return; }
      b = t.closest('[data-pg]');
      if (b) { page += parseInt(b.getAttribute('data-pg'), 10); renderList(); window.scrollTo(0, 0); return; }
      if (t.closest('[data-print]')) { printCert(current); return; }
      if (t.closest('#wpPrintNow')) { var f = $('wpPaper'); try { f.contentWindow.focus(); f.contentWindow.print(); } catch (x) { window.print(); } return; }
      if (t.closest('#wpCopy') && current && current.cert) {
        var done = function () { var c = $('wpCopy'); if (c) { c.textContent = 'Copied'; setTimeout(function () { if ($('wpCopy')) $('wpCopy').textContent = 'Copy Hash'; }, 1600); } };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(current.cert.hash).then(done, function () { window.nimAlert('The hash could not be copied. Select it and copy it by hand.', 'Copy Hash'); });
        else window.nimAlert('The hash could not be copied. Select it and copy it by hand.', 'Copy Hash');
        return;
      }
      var tr = t.closest('#wpRows tr[data-id]');
      if (tr && !t.closest('a')) location.hash = 'wipe=' + encodeURIComponent(tr.getAttribute('data-id'));
    });
    window.addEventListener('hashchange', route);
    route();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
