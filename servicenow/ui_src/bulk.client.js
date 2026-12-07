/* Nimbus: Image a Device, Bulk Imaging (intune_imaging_bulk; HANDOFF 81). Up to 100 devices per batch, under the technician's
   name and their responsibility, no approval. Add Devices (a CSV read here, an Excel .xlsx read by ServiceNow, or serials typed),
   Check the List (fix in place or remove, with Undo), Choices (for all, and for selected devices), Confirm, then the live batch.
   Data: tech/batches/* (IntuneImagingBatch), start/options and start/software (the same lists as One Device).
   No backslashes in this file: the page build can strip them. */
(function () {
  'use strict';
  if ((' ' + document.documentElement.className + ' ').indexOf(' nim-inapp ') > -1) return;
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var LIMIT = 100, LIMIT_TEXT = 'Up to 100 devices per batch.';
  var NL = String.fromCharCode(10), CR = String.fromCharCode(13), TAB = String.fromCharCode(9);
  var STEPS = [['add', 'Add Devices', 'A file or typed serials'], ['check', 'Check the List', 'Fix or take out rows'], ['choose', 'Choices', 'Sequence, apps, owner'], ['confirm', 'Confirm', 'Read back and start']];
  var S = { step: 'add', way: 'file', paste: '', file: null, draftId: '', source: null, rows: [], busy: false, err: '', undo: null,
    filter: 'all', opts: null, lib: null, seq: '', sw: 'none', prof: '', apps: [], aq: '', site: '', owner: '', ownerName: '', pq: '', people: [], ticket: '',
    days: 3, name: '', ownerMode: 'shared', edit2: null, edit: null, sel: {}, edit: null, problems: null, live: null, lf: 'all', lq: '', cxl: false, stopRun: false, one: '', timer: null, recent: null, liveErr: '' };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function trim(s) { return String(s === null || s === undefined ? '' : s).replace(/^[ ]+|[ ]+$/g, '').split(TAB).join(' ').split(CR).join(''); }
  function note(kind, text) { $('bkNote').innerHTML = text ? '<div class="nim-msg ' + kind + '" role="' + (kind === 'err' ? 'alert' : 'status') + '">' + esc(text) + '</div>' : ''; }
  function api(method, path, body) {
    return fetch(D.api + path, { method: method, credentials: 'same-origin', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' },
      body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        var err = j && j.error ? j.error : null;
        return { status: r.status, json: j && j.result !== undefined ? j.result : null, error: err ? err.message : (r.status < 300 ? '' : 'Something went wrong (HTTP ' + r.status + ').'), detail: err };
      });
    }, function () { return { status: 0, json: null, error: 'ServiceNow did not answer. Check the connection and try again.' }; });
  }
  function when(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function closesAt(days) { return new Date(Date.now() + days * 86400000).toISOString(); }
  function inBatch() { return S.rows.filter(function (r) { return !r.gone && (r.status === 'ok' || r.fixed); }); }
  function problems() { return S.rows.filter(function (r) { return !r.gone && r.status !== 'ok' && !r.fixed; }); }

  // ---------- steps bar ----------
  function stepsBar() {
    var at = 0;
    STEPS.forEach(function (s, i) { if (s[0] === S.step) at = i; });
    return '<ol class="bk-steps" aria-label="Steps">' + STEPS.map(function (s, i) {
      return '<li class="' + (i === at ? 'cur' : i < at ? 'done' : '') + '"' + (i === at ? ' aria-current="step"' : '') + (i < at ? ' data-goto="' + s[0] + '" title="Back to ' + s[1] + '"' : '') + '><i>' + (i < at ? '&#10003;' : i + 1) + '</i><span class="t"><b>' + s[1] + '</b><small>' + (i === at ? 'Step ' + (i + 1) + ' of 4: ' : '') + s[2] + '</small></span></li>';
    }).join('') + '</ol>';
  }
  function card(title, sub, body, foot, end) {
    return '<section class="bk-card"><div class="bk-hd"><h2>' + title + '</h2>' + (sub ? '<span class="s">' + sub + '</span>' : '') + (end ? '<div class="end">' + end + '</div>' : '') + '</div>' +
      '<div class="bk-bd">' + body + '</div>' + (foot ? '<div class="bk-ft">' + foot + '</div>' : '') + '</section>';
  }
  function btn(cls, act, label, dis) { return '<button type="button" class="btn ' + cls + '" data-act="' + act + '"' + (dis ? ' disabled="disabled"' : '') + '>' + label + '</button>'; }

  // ---------- step 1: add devices ----------
  var SAMPLE = 'serial' + NL + 'PF5A0K1X' + NL + 'PF5A0K2B' + NL + 'BSR2CP7';
  function addStep() {
    var ways = '<div class="bk-ways" role="radiogroup" aria-label="How to add devices">' +
      '<button type="button" class="bk-opt" role="radio" data-way="file" aria-checked="' + (S.way === 'file') + '"><span class="wi" aria-hidden="true">&#128196;</span><b>Upload a File</b><span class="t">A CSV or an Excel file with one column of serial numbers. Use the template.</span></button>' +
      '<button type="button" class="bk-opt" role="radio" data-way="paste" aria-checked="' + (S.way === 'paste') + '"><span class="wi" aria-hidden="true">&#9000;</span><b>Paste or Type Serials</b><span class="t">One per line or separated by commas. A barcode scanner works too.</span></button></div>';
    var left = S.way === 'file' ?
      '<div class="bk-drop" id="bkDrop" role="button" tabindex="0" data-act="pick"><span class="ic" aria-hidden="true">&#128228;</span><b>' + (S.file ? esc(S.file) : 'Drop the File Here') + '</b><p>' + (S.busy ? 'Reading the file...' : 'or <u>Choose a File</u>. A CSV or an Excel file (.xlsx), up to 1 MB.') + '</p></div>' +
        '<input type="file" id="bkFile" accept=".csv,.xlsx,text/csv" hidden="hidden">' :
      '<div><label class="bk-lbl" for="bkPaste">Serial Numbers</label><textarea class="nim-in bk-ta" id="bkPaste" spellcheck="false" placeholder="One per line, or separated by commas. A barcode scanner types one line per scan.">' + esc(S.paste) + '</textarea>' +
        '<p class="nim-hint">Scanned label codes become the serial: a Dell support link reads as its service tag, a Lenovo 1S code as its serial.</p></div>';
    var tpl = '<div class="bk-tpl"><div class="th"><b>The Template</b><button type="button" class="btn btn-secondary" data-act="tpl">Download the Template</button></div>' +
      '<p>One column of serial numbers. A first row named <b>serial</b> is optional. Nothing else is needed: the rest is decided in the next steps.</p>' +
      '<pre>' + esc(SAMPLE) + '</pre><p>Most devices have never been imaged and are not in the CMDB yet. That is normal.</p></div>';
    var foot = '<p class="nim-hint"><b>' + LIMIT_TEXT + '</b> Nothing is saved until you start the batch.</p>' + (S.way === 'paste' ? btn('btn-primary', 'checkPaste', S.busy ? 'Checking...' : 'Check the List', S.busy) : btn('btn-primary', 'pick', S.busy ? 'Reading the File...' : 'Choose a File', S.busy));
    return card('Add Devices', '', ways + '<div class="bk-two"><div>' + left + '</div>' + tpl + '</div>', foot, '<span class="bk-limit">' + LIMIT_TEXT + '</span>') + recentCard();
  }
  function recentCard() {
    if (!S.recent || !S.recent.length) return '';
    return card('Recent Batches', 'Open one to see it live', '<div class="bk-recent">' + S.recent.slice(0, 8).map(function (b) {
      return '<a href="intune_imaging_bulk.do?batch=' + esc(b.id) + '"><span><b>' + esc(b.number) + '</b> ' + esc(b.name) + '<span class="bk-sub">' + esc(b.mine ? 'Yours' : 'Under ' + b.responsible + "'s name") + ', ' + plural(b.count, 'device') + '</span></span>' +
        '<span class="nim-state' + (b.state === 'open' ? ' ok' : '') + '">' + esc(b.state === 'open' ? 'Open' : b.state === 'closed' ? 'Closed' : 'Cancelled') + '</span></a>';
    }).join('') + '</div>');
  }
  // A CSV: the first column of each line; a first line named serial is left out.
  function csvLines(text) {
    var out = [], lines = String(text || '').split(CR).join('').split(NL);
    for (var i = 0; i < lines.length; i++) {
      var cell = lines[i], cut = -1;
      [',', ';', TAB].forEach(function (c) { var k = cell.indexOf(c); if (k > -1 && (cut < 0 || k < cut)) cut = k; });
      if (cut > -1) cell = cell.slice(0, cut);
      cell = trim(cell.split('"').join(''));
      if (i === 0 && /^(serial|serial number|serial no|service tag|sn)$/i.test(cell)) continue;
      out.push(cell);
    }
    while (out.length && !out[out.length - 1]) out.pop();
    return out;
  }
  function pasteLines(text) {
    var out = [];
    String(text || '').split(CR).join('').split(NL).forEach(function (l) { l.split(',').forEach(function (x) { x = trim(x); if (x) out.push(x); }); });
    return out;
  }
  function readFile(f) {
    if (!f) return;
    var name = String(f.name || ''), low = name.toLowerCase();
    if (f.size > 1048576) { note('err', 'The file is larger than 1 MB. A list of serials is far smaller: keep only the serial column.'); return; }
    S.file = name; S.busy = true; note('', ''); render();
    var rd = new FileReader();
    if (low.slice(-5) === '.xlsx') {
      rd.onload = function () {
        var url = String(rd.result || ''), b64 = url.slice(url.indexOf(',') + 1);
        api('POST', '/tech/batches/excel', { fileName: name, content: b64 }).then(function (r) {
          S.busy = false;
          if (r.status !== 200) { note('err', r.error); render(); return; }
          S.draftId = r.json.draftId; S.source = { kind: 'xlsx', fileName: name };
          gotRows(r.json.rows);
        });
      };
      rd.readAsDataURL(f);
    } else if (low.slice(-4) === '.csv' || low.slice(-4) === '.txt') {
      rd.onload = function () { S.draftId = ''; S.source = { kind: 'csv', fileName: name }; check(csvLines(rd.result)); };
      rd.readAsText(f);
    } else if (low.slice(-4) === '.xls') {
      S.busy = false; note('err', 'That is an old Excel file (.xls). Save it as .xlsx or as a CSV, then add it again.'); render();
    } else {
      S.busy = false; note('err', 'Add a CSV file or an Excel file (.xlsx).'); render();
    }
  }
  function check(lines) {
    if (!lines.length) { S.busy = false; note('err', 'No serial numbers were found. Put one serial on each line.'); render(); return; }
    S.busy = true; render();
    api('POST', '/tech/batches/check', { serials: lines }).then(function (r) {
      S.busy = false;
      if (r.status !== 200) { note('err', r.error); render(); return; }
      gotRows(r.json.rows);
    });
  }
  function gotRows(rows) {
    S.rows = rows.map(function (r) { r.gone = false; r.fixed = ''; r.own = null; return r; });
    S.filter = problems().length ? 'prob' : 'all'; S.step = 'check'; S.undo = null; S.sel = {};
    note('', ''); render();
  }
  function template() {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([SAMPLE.split(NL).join(CR + NL) + CR + NL], { type: 'text/csv' }));
    a.download = 'nimbus-bulk-imaging-template.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }
  // ---------- step 2: check the list ----------
  var PILL = { ok: ['In the Batch', 'ok'], bad: ['Not a Serial', 'bad'], repeat: ['Repeat', 'warn'], open_job: ['Open Job', 'warn'], imaging: ['Imaging Elsewhere', 'bad'],
    scheduled: ['Already Scheduled', 'warn'], other_maker: ['Another Maker', 'bad'], server: ['Needs a Look', 'warn'] };
  function rowPill(r) {
    if (r.gone) return '<span class="nim-state">Taken Out</span>';
    if (r.fixed === 'replace') return '<span class="nim-state ok">Start Over</span>';
    if (r.fixed === 'move') return '<span class="nim-state ok">Moved Here</span>';
    var p = PILL[r.status] || ['Needs a Look', 'warn'];
    return '<span class="nim-state ' + p[1] + '">' + p[0] + '</span>';
  }
  function checkStep() {
    var n = inBatch().length, pb = problems().length, gone = S.rows.filter(function (r) { return r.gone; }).length;
    var t = function (k, cls, v, l) { return '<button type="button" class="bk-tile ' + cls + (v ? '' : ' zero') + '" data-filter="' + k + '" aria-pressed="' + (S.filter === k) + '"><span class="k"><i></i>' + l + '</span><span class="v">' + v + '</span></button>'; };
    var tiles = '<div class="bk-tiles f4">' + t('all', '', S.rows.length, 'All Rows') + t('ok', 'ok', n, 'In the Batch') + t('prob', 'att', pb, 'Needs a Look') + t('gone', '', gone, 'Taken Out') + '</div>';
    var list = S.rows.filter(function (r) {
      return S.filter === 'all' || (S.filter === 'ok' && !r.gone && (r.status === 'ok' || r.fixed)) || (S.filter === 'prob' && !r.gone && r.status !== 'ok' && !r.fixed) || (S.filter === 'gone' && r.gone);
    });
    var rows = list.map(function (r) {
      var acts = [];
      if (r.gone) acts.push('<button type="button" class="bk-lnk" data-row="' + r.line + '" data-do="back">Put Back</button>');
      else {
        if (r.status === 'open_job' && !r.fixed) acts.push('<button type="button" class="btn btn-secondary" data-row="' + r.line + '" data-do="replace">Start Over</button>');
        if (r.status === 'scheduled' && !r.fixed) acts.push('<button type="button" class="btn btn-secondary" data-row="' + r.line + '" data-do="move">Move It Here</button>');
        if (r.fixed) acts.push('<button type="button" class="bk-lnk" data-row="' + r.line + '" data-do="unfix">Undo</button>');
        if (r.status === 'bad') acts.push('<button type="button" class="bk-lnk" data-row="' + r.line + '" data-do="edit">Fix the Serial</button>');
        acts.push('<button type="button" class="bk-lnk dng" data-row="' + r.line + '" data-do="out">Take Out</button>');
      }
      var text = r.fixed === 'replace' ? 'Start Over ends ' + (r.job ? r.job.number : 'the open job') + ' as replaced when the batch starts.' :
        r.fixed === 'move' ? 'Moves here from ' + (r.job ? r.job.number : 'the other job') + '; that one is cancelled when the batch starts.' : r.text;
      var fix = S.edit === r.line ? '<div class="bk-tools" style="margin-top:6px"><input class="nim-in" id="bkFix" style="max-width:220px" value="' + esc(r.raw) + '" aria-label="Correct serial"><button type="button" class="btn btn-primary" data-row="' + r.line + '" data-do="recheck">Check Again</button></div>' : '';
      return '<tr class="' + (r.gone ? 'gone' : r.fixed ? 'fixed' : r.status !== 'ok' ? 'prob' : '') + '"><td class="ln">' + r.line + '</td><td><span class="bk-sn">' + esc(r.serial || r.raw) + '</span>' +
        (r.fromScan ? '<span class="bk-sub">Read from a label code</span>' : '') + '</td><td>' + rowPill(r) + '</td><td class="why">' + esc(text) + fix + '</td><td class="act"><div class="bk-tools" style="justify-content:flex-end">' + acts.join('') + '</div></td></tr>';
    }).join('');
    if (!list.length) rows = '<tr><td colspan="5"><p class="nim-hint" style="margin:8px 0">' + (S.filter === 'prob' ? 'Nothing needs a look. Every row is in the batch or taken out.' : 'No rows here.') + '</p></td></tr>';
    var over = n > LIMIT ? '<div class="nim-msg err" role="alert">' + LIMIT_TEXT + ' This list has ' + n + '. Take out ' + (n - LIMIT) + ' to continue, and start the rest as another batch.</div>' : '';
    var undo = S.undo ? '<button type="button" class="btn btn-secondary" data-act="undo">Undo: Put Back ' + esc(S.undo.serial) + '</button>' : '';
    var hint = pb ? plural(pb, 'row') + ' still ' + (pb === 1 ? 'needs' : 'need') + ' a look: fix ' + (pb === 1 ? 'it' : 'them') + ' or take ' + (pb === 1 ? 'it' : 'them') + ' out.' : n ? plural(n, 'device') + ' in the batch. ' + LIMIT_TEXT : 'No devices are left in the batch.';
    var foot = btn('btn-secondary', 'toAdd', 'Back') + '<p class="nim-hint">' + hint + '</p>' + (pb && n && n <= LIMIT ? btn('btn-primary', 'outCont', 'Take Out ' + pb + ' and Continue') : btn('btn-primary', 'toChoose', n ? 'Continue With ' + plural(n, 'Device') : 'Continue', pb > 0 || !n || n > LIMIT));
    return tiles + card('Check the List', (S.source ? esc(S.source.fileName || '') + ', ' : '') + plural(S.rows.length, 'row') + (pb ? ', needs a look first' : ''), over +
      '<div class="bk-bleed' + (over ? '' : ' top') + '"><table class="bk-tbl bk-stk"><thead><tr><th>Line</th><th>Serial</th><th>State</th><th>What It Means</th><th style="text-align:right">Action</th></tr></thead><tbody>' + rows + '</tbody></table></div>', foot, undo + '<span class="bk-limit">' + LIMIT_TEXT + '</span>');
  }
  function rowBy(line) { for (var i = 0; i < S.rows.length; i++) if (String(S.rows[i].line) === String(line)) return S.rows[i]; return null; }
  function rowAction(line, what) {
    var r = rowBy(line);
    if (!r) return;
    if (what === 'out') { r.gone = true; S.undo = { line: r.line, serial: r.serial || r.raw }; S.sel[r.line] = false; if (S.filter === 'prob' && !problems().length) S.filter = 'ok'; }
    if (what === 'back') { r.gone = false; S.undo = null; }
    if (what === 'replace' || what === 'move') r.fixed = what;
    if (what === 'unfix') r.fixed = '';
    if (what === 'edit') { S.edit = r.line; render('#bkFix'); return; }
    if (what === 'recheck') {
      var v = trim($('bkFix') ? $('bkFix').value : '');
      if (!v) return;
      api('POST', '/tech/batches/check', { serials: [v] }).then(function (res) {
        if (res.status !== 200 || !res.json.rows.length) { note('err', res.error || 'That serial could not be checked.'); return; }
        var nr = res.json.rows[0], dup = S.rows.filter(function (x) { return x !== r && !x.gone && x.serial === nr.serial; })[0];
        r.raw = nr.raw; r.serial = nr.serial; r.fromScan = nr.fromScan; r.status = nr.status; r.text = nr.text; r.job = nr.job; r.cmdb = nr.cmdb; r.fixed = '';
        if (dup && r.status !== 'bad') { r.status = 'repeat'; r.text = 'A repeat of line ' + dup.line + '.'; }
        S.edit = null; note('', ''); render();
      });
      return;
    }
    render();
  }
  // ---------- step 3: choices ----------
  function seqs() { return S.opts ? S.opts.sequences.filter(function (s) { return !s.wipe && !s.repair; }) : []; }
  function seqName(id) { var s = seqs().filter(function (x) { return x.id === id; })[0]; return s ? s.name : ''; }
  function appName(id) { var a = S.lib ? S.lib.apps.filter(function (x) { return x.id === id; })[0] : null; return a ? a.name : 'An app'; }
  function profName(id) { var p = S.lib ? S.lib.profiles.filter(function (x) { return x.id === id; })[0] : null; return p ? p.name : 'A profile'; }
  function swOf(mode, prof, apps) { return mode === 'profile' ? { mode: 'profile', profile: prof } : mode === 'apps' ? { mode: 'apps', apps: apps.slice() } : { mode: 'none' }; }
  function swText(sw) {
    if (!sw || sw.mode === 'none') return 'nothing extra';
    if (sw.mode === 'profile') return 'the ' + profName(sw.profile) + ' profile';
    return plural(sw.apps.length, 'app') + (sw.apps.length ? ' (' + sw.apps.slice(0, 3).map(appName).join(', ') + (sw.apps.length > 3 ? ', and more' : '') + ')' : '');
  }
  function loadChoices() {
    var first = inBatch()[0];
    S.opts = null; S.busy = true; render();
    Promise.all([api('GET', '/start/options?serial=' + encodeURIComponent(first.serial)), S.lib ? Promise.resolve({ status: 200, json: S.lib }) : api('GET', '/start/software')]).then(function (rs) {
      S.busy = false;
      if (rs[0].status !== 200) { note('err', rs[0].error); render(); return; }
      S.opts = rs[0].json; S.lib = rs[1].status === 200 ? rs[1].json : { available: false, profiles: [], apps: [] };
      var list = seqs();
      var def = list.filter(function (s) { return s['default'] || s.id === S.opts.defaultSequenceId; })[0];
      if (!S.seq || !seqName(S.seq)) S.seq = def ? def.id : (list[0] ? list[0].id : '');
      if (!S.site) S.site = S.opts.naming && S.opts.naming.site ? S.opts.naming.site : '';
      render();
    });
  }
  function seqSelect(id, val, same) {
    return '<select class="nim-in" id="' + id + '">' + (same ? '<option value="">Same as all devices</option>' : '') + seqs().map(function (s) {
      return '<option value="' + esc(s.id) + '"' + (s.id === val ? ' selected="selected"' : '') + '>' + esc(s.name) + (s.windows && s.name.indexOf(s.windows) < 0 ? ', ' + esc(s.windows) : '') + (s['default'] ? ' (the default)' : '') + '</option>';
    }).join('') + '</select>';
  }
  function seqList(val) {
    var list = seqs().slice().sort(function (a, b) { return (b['default'] ? 1 : 0) - (a['default'] ? 1 : 0); });
    return '<div class="bk-sqs" role="radiogroup" aria-label="Task sequence">' + list.map(function (s) {
      return '<button type="button" class="bk-sq" role="radio" data-seq="' + esc(s.id) + '" aria-checked="' + (s.id === val) + '"><span class="r" aria-hidden="true"></span><span class="m"><b>' + esc(s.name) + '</b>' +
        (s.windows && s.name.indexOf(s.windows) < 0 ? '<span class="bk-sub">' + esc(s.windows) + '</span>' : '') + '</span><span class="x">' + (s['default'] ? '<span class="bk-chip">Default</span> ' : '') + (s.minutes ? 'About ' + s.minutes + ' min' : '') + '</span></button>';
    }).join('') + '</div>';
  }
  function siteSelect(id, val, same) {
    var sites = S.opts ? S.opts.sites : [];
    return '<select class="nim-in" id="' + id + '">' + (same ? '<option value="">Same as all devices</option>' : '<option value="">Pick the site</option>') + sites.map(function (s) {
      return '<option value="' + esc(s.code) + '"' + (s.code === val ? ' selected="selected"' : '') + '>' + esc(s.code) + (s.name ? ', ' + esc(s.name) : '') + '</option>';
    }).join('') + '</select>';
  }
  function swPicker(pre, mode, prof, apps, q, same) {
    var m = [['none', 'Nothing Extra'], ['profile', 'A Deployment Profile'], ['apps', 'Pick Apps']];
    if (same) m.unshift(['same', 'Same as all devices']);
    var h = '<div class="bk-pills" role="radiogroup" aria-label="Software">' + m.map(function (x) {
      return '<button type="button" class="bk-pill" role="radio" data-sw="' + pre + ':' + x[0] + '" aria-checked="' + (mode === x[0]) + '">' + x[1] + '</button>';
    }).join('') + '</div>';
    if (S.lib && !S.lib.available && mode !== 'none' && mode !== 'same') h += '<p class="nim-hint">IntuneSync software is not available here, so only Nothing Extra can be picked.</p>';
    if (mode === 'profile') h += '<select class="nim-in" id="' + pre + 'Prof" style="margin-top:8px"><option value="">Pick a profile</option>' + (S.lib ? S.lib.profiles : []).map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (p.id === prof ? ' selected="selected"' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select>';
    if (mode === 'apps') {
      var ql = String(q || '').toLowerCase(), list = (S.lib ? S.lib.apps : []).filter(function (a) { return !ql || a.name.toLowerCase().indexOf(ql) > -1; });
      h += '<div style="margin-top:8px;display:grid;gap:8px"><input class="nim-in" id="' + pre + 'Aq" type="search" autocomplete="off" placeholder="Search ' + (S.lib ? S.lib.apps.length : 0) + ' mapped apps" value="' + esc(q) + '" aria-label="Search apps">' +
        (apps.length ? '<div class="bk-own">' + apps.map(function (id) { return '<span class="bk-chip">' + esc(appName(id)) + '<button type="button" data-unapp="' + pre + ':' + esc(id) + '" aria-label="Remove ' + esc(appName(id)) + '">&#215;</button></span>'; }).join('') + '</div>' : '<p class="nim-hint" style="margin:0">No apps picked yet. Tick them in the list.</p>') +
        '<div class="bk-apps" id="' + pre + 'Apps">' + (list.length ? list.map(function (a) {
          return '<label><input type="checkbox" data-app="' + pre + ':' + esc(a.id) + '"' + (apps.indexOf(a.id) > -1 ? ' checked="checked"' : '') + '><span>' + esc(a.name) + '</span></label>'; }).join('') :
          '<p class="nim-hint" style="padding:6px 12px">No app matches. Only apps mapped in IntuneSync are listed.</p>') + '</div></div>';
    }
    return h;
  }
  function ownerField(pre, mode, id, name, q, people, same) {
    var m = same ? [['same', 'Same as all devices'], ['shared', 'Shared, No Owner'], ['person', 'One Person']] : [['shared', 'Shared, No Owner'], ['person', 'One Person']];
    var h = '<div class="bk-pills" role="radiogroup" aria-label="Owner">' + m.map(function (x) {
      return '<button type="button" class="bk-pill" role="radio" data-own="' + pre + ':' + x[0] + '" aria-checked="' + (mode === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
    if (mode === 'person') {
      h += id ? '<p style="margin:8px 0 0"><b>' + esc(name) + '</b> <button type="button" class="bk-lnk" data-own="' + pre + ':clear">Change</button></p>' :
        '<input class="nim-in" id="' + pre + 'Pq" style="margin-top:8px" autocomplete="off" placeholder="Type a name, user ID or email" value="' + esc(q) + '" aria-label="Find the owner"><div class="bk-people" id="' + pre + 'People">' +
        people.map(function (u) { return '<button type="button" data-user="' + pre + ':' + esc(u.sys_id) + '" data-uname="' + esc(u.name) + '"><b>' + esc(u.name) + '</b> <span class="bk-sub" style="display:inline">' + esc(u.email || u.user_name) + '</span></button>'; }).join('') + '</div>';
    }
    return h;
  }
  function chooseStep() {
    if (!S.opts) return card('Choices', '', '<p class="nim-hint">' + (S.busy ? 'Loading the task sequences, sites and software.' : 'Loading.') + '</p>');
    var n = inBatch().length;
    var all = '<div><span class="bk-lbl">Task Sequence</span>' + seqList(S.seq) + '<p class="nim-hint">The admin default is picked first. Wipe and Retire stays on One Device.</p></div>' +
      '<div class="bk-fields"><div><span class="bk-lbl">Site for the Names</span>' + siteSelect('bkSite', S.site, false) + '<p class="nim-hint">Each name is the site, L or D, then the serial, with the usual uniqueness check.</p></div>' +
      '<div><span class="bk-lbl">Owner</span>' + ownerField('pa', S.ownerMode, S.owner, S.ownerName, S.pq, S.people, false) + '</div>' +
      '<div><label class="bk-lbl" for="bkTicket">Ticket (Optional)</label><input class="nim-in" id="bkTicket" autocomplete="off" placeholder="INC or RITM number" value="' + esc(S.ticket) + '"></div></div>' +
      '<div><span class="bk-lbl">Software</span>' + swPicker('pa', S.sw, S.prof, S.apps, S.aq, false) + '</div>';
    var selN = inBatch().filter(function (r) { return S.sel[r.line]; }).length;
    var rows = inBatch().map(function (r) {
      var o = r.own, chips = [];
      if (o) {
        if (o.sequence) chips.push(seqName(o.sequence));
        if (o.software) chips.push('Software: ' + swText(o.software));
        if (o.site) chips.push('Site ' + o.site);
        if (o.owner !== undefined) chips.push(o.owner ? 'Owner ' + o.ownerName : 'Shared');
        if (o.ticket) chips.push(o.ticket);
      }
      return '<tr class="' + (S.sel[r.line] ? 'sel' : '') + '"><td class="ck"><input type="checkbox" data-sel="' + r.line + '"' + (S.sel[r.line] ? ' checked="checked"' : '') + ' aria-label="Select ' + esc(r.serial) + '"></td>' +
        '<td><span class="bk-sn">' + esc(r.serial) + '</span><span class="bk-sub">' + esc(r.cmdb ? (r.cmdb.name || r.cmdb.model || 'In the CMDB') : 'Not in the CMDB yet') + '</span></td>' +
        '<td data-l="Choices">' + (chips.length ? '<div class="bk-own">' + chips.map(function (c) { return '<span class="bk-chip">' + esc(c) + '</span>'; }).join('') + '</div>' : '<span class="nim-hint">The choices for all devices</span>') + '</td></tr>';
    }).join('');
    var editor = S.edit2 ? editPanel(selN) : '';
    var per = '<div class="bk-tools"><label class="bk-cb"><input type="checkbox" id="bkSelAll"' + (selN === n ? ' checked="checked"' : '') + '><span>Select all</span></label>' +
      '<span class="nim-hint">' + (selN ? plural(selN, 'device') + ' selected' : 'Select devices to give them their own apps or other choices.') + '</span>' +
      btn('btn-secondary', 'editSel', 'Change for Selected', !selN) + btn('btn-secondary', 'clearSel', 'Use the Choices for All', !selN) + '</div>' + editor +
      '<div class="bk-bleed"><table class="bk-tbl bk-stk"><thead><tr><th></th><th>Device</th><th>Its Own Choices</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    var win = '<div style="display:grid;gap:18px"><div><span class="bk-lbl">Closes by Itself</span><div class="bk-pills" role="radiogroup" aria-label="Window">' + [1, 3, 7].map(function (d) {
      return '<button type="button" class="bk-pill" role="radio" data-days="' + d + '" aria-checked="' + (S.days === d) + '">In ' + plural(d, 'Day') + (d === 3 ? ' (Default)' : '') + '</button>'; }).join('') + '</div>' +
      '<p class="nim-hint">Opens now and closes on ' + esc(when(closesAt(S.days))) + '. 7 days at most. Devices already imaging then finish.</p></div>' +
      '<div><label class="bk-lbl" for="bkName">Batch Name (Optional)</label><input class="nim-in" id="bkName" maxlength="100" autocomplete="off" placeholder="For example: Headquarters laptop refresh" value="' + esc(S.name) + '"></div></div>';
    var ok = S.seq && S.site && (S.sw !== 'profile' || S.prof) && (S.sw !== 'apps' || S.apps.length);
    var foot = btn('btn-secondary', 'toCheck', 'Back') + '<p class="nim-hint">' + (ok ? plural(n, 'device') + '. ' + LIMIT_TEXT : 'Pick the task sequence and the site' + (S.sw === 'apps' ? ', and at least one app' : S.sw === 'profile' ? ', and the profile' : '') + '.') + '</p>' + btn('btn-primary', 'toConfirm', 'Continue', !ok);
    return '<div class="bk-cols"><div class="bk-col">' + card('Choices for All ' + plural(n, 'Device'), 'The same choices as one device', all) + '</div><div class="bk-col">' +
      card('The Window', 'When devices can start', win, '', '<span class="bk-limit">' + LIMIT_TEXT + '</span>') + '</div></div>' + card('Each Device', 'Give any device its own choices', per, foot);
  }
  function editPanel(selN) {
    var e = S.edit2;
    return '<div class="bk-edit" role="group" aria-label="Change for selected devices"><b>Change for ' + plural(selN, 'Selected Device') + '</b>' +
      '<div class="bk-fields"><div><span class="bk-lbl">Task Sequence</span>' + seqSelect('peSeq', e.sequence, true) + '</div><div><span class="bk-lbl">Site</span>' + siteSelect('peSite', e.site, true) + '</div>' +
      '<div><span class="bk-lbl">Owner</span>' + ownerField('pe', e.ownerMode, e.owner, e.ownerName, e.pq, e.people, true) + '</div>' +
      '<div><label class="bk-lbl" for="peTicket">Ticket</label><input class="nim-in" id="peTicket" autocomplete="off" placeholder="Same as all devices" value="' + esc(e.ticket) + '"></div></div>' +
      '<div><span class="bk-lbl">Software</span>' + swPicker('pe', e.sw, e.prof, e.apps, e.aq, true) + '</div>' +
      '<div class="bk-tools" style="justify-content:flex-end">' + btn('btn-secondary', 'editNo', 'Cancel') + btn('btn-primary', 'editApply', 'Apply to ' + plural(selN, 'Device')) + '</div></div>';
  }
  function searchPeople(pre, q) {
    q = trim(String(q || '').split('^').join('').split('=').join(''));
    var set = function (list) { if (pre === 'pe') S.edit2.people = list; else S.people = list; render('#' + pre + 'Pq'); };
    if (q.length < 2) { set([]); return; }
    fetch('/api/now/table/sys_user?sysparm_limit=6&sysparm_exclude_reference_link=true&sysparm_fields=sys_id,name,user_name,email&sysparm_query=' +
      encodeURIComponent('active=true^nameLIKE' + q + '^ORuser_nameLIKE' + q + '^ORemailLIKE' + q + '^ORDERBYname'), { credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-UserToken': window.g_ck || '' } })
      .then(function (r) { return r.json(); }).then(function (j) { set((j && j.result) || []); }, function () { set([]); });
  }
  // ---------- step 4: confirm ----------
  function request() {
    var devices = inBatch().map(function (r) {
      var d = { serial: r.serial }, o = r.own;
      if (r.fixed) d.resolve = r.fixed;
      if (o) {
        if (o.sequence) d.sequence = o.sequence;
        if (o.software) d.software = o.software;
        if (o.site) d.site = o.site;
        if (o.owner !== undefined) d.owner = o.owner || null;
        if (o.ticket) d.ticket = o.ticket;
      }
      return d;
    });
    return { devices: devices, days: S.days, name: S.name, draftId: S.draftId || undefined, source: S.source ? { kind: S.source.kind, fileName: S.source.fileName, leftOut: S.rows.length - devices.length } : { kind: 'paste', leftOut: S.rows.length - devices.length },
      choices: { sequence: S.seq, site: S.site, software: swOf(S.sw, S.prof, S.apps), owner: S.ownerMode === 'person' ? S.owner : null, ticket: S.ticket } };
  }
  function confirmStep() {
    var n = inBatch().length, own = inBatch().filter(function (r) { return r.own; }).length, left = S.rows.length - n;
    var s = seqs().filter(function (x) { return x.id === S.seq; })[0] || { name: '', minutes: null };
    var say = 'Image <b>' + plural(n, 'device') + '</b> with <b>' + esc(s.name) + '</b> and ' + esc(swText(swOf(S.sw, S.prof, S.apps))) + ', as <b>' + (S.ownerMode === 'person' ? 'devices for ' + esc(S.ownerName) : 'shared devices') +
      '</b> named for <b>' + esc(S.site) + '</b>' + (S.ticket ? ', for ticket <b>' + esc(S.ticket) + '</b>' : '') + '. Each one can start from now until <b>' + esc(when(closesAt(S.days))) + '</b>, when it boots into Nimbus.';
    var f = function (ic, cls, text) { return '<li><i class="' + cls + '" aria-hidden="true">' + ic + '</i><span>' + text + '</span></li>'; };
    var facts = '<ul class="bk-facts">' + f('&#9888;', 'w', '<b>Erases the disk of every device in the list.</b> Files in OneDrive are safe; anything else on them is not.') +
      (s.minutes ? f('&#9201;', '', 'About ' + s.minutes + ' minutes per device once it starts. Devices image side by side.') : '') +
      f('&#128230;', '', LIMIT_TEXT + ' This one has ' + n + '.') +
      (own ? f('&#9998;', '', plural(own, 'device') + ' ' + (own === 1 ? 'has' : 'have') + ' its own choices (apps, sequence, site, owner or ticket).') : '') +
      (left ? f('&#8722;', '', plural(left, 'row') + ' of the list ' + (left === 1 ? 'is' : 'are') + ' left out.') : '') +
      f('&#10003;', '', 'Every normal check still runs on every device: the name check, the joins must succeed, Ready only when every check passes. Each device shows it is in a batch, device N of ' + n + '.') +
      f('&#9889;', '', 'On the office network, or on a device Nimbus imaged before, it starts by itself. Anywhere else it shows a code: a tech code or a claim starts it.') +
      f('&#128337;', '', 'The window closes by itself. Cancel one device or the whole batch at any time from the live page.') + '</ul>';
    var kv = '<dl class="bk-kv"><dt>Devices</dt><dd><b>' + n + '</b>' + (left ? ', ' + plural(left, 'row') + ' left out' : '') + '</dd><dt>Task Sequence</dt><dd><b>' + esc(s.name) + '</b></dd><dt>Software</dt><dd>' + esc(swText(swOf(S.sw, S.prof, S.apps)).replace(/^./, function (c) { return c.toUpperCase(); })) + '</dd>' +
      '<dt>Names</dt><dd>Site ' + esc(S.site) + '</dd><dt>Owner</dt><dd>' + (S.ownerMode === 'person' ? esc(S.ownerName) : 'Shared, no owner') + '</dd>' + (S.ticket ? '<dt>Ticket</dt><dd>' + esc(S.ticket) + '</dd>' : '') +
      '<dt>Window</dt><dd>Now until ' + esc(when(closesAt(S.days))) + '</dd>' + (S.name ? '<dt>Batch Name</dt><dd>' + esc(S.name) + '</dd>' : '') + '</dl>';
    var resp = '<div class="bk-own-box" role="note"><i aria-hidden="true">&#128100;</i><b>This batch is under your name. You are responsible for it.</b><span>Every job in it records you as the technician who started it. No approval is needed.</span></div>';
    var err = S.problems ? '<div class="nim-msg err" role="alert">The batch was not started; nothing was saved. ' + S.problems.map(function (p) { return esc(p.message); }).join(' ') + '</div>' : '';
    var foot = btn('btn-secondary', 'toChoose', 'Back') + '<p class="nim-hint">Closes by itself on ' + esc(when(closesAt(S.days))) + '.</p>' +
      (S.problems ? btn('btn-secondary', 'probBack', 'Check the List') : '') + btn('btn-primary', 'start', S.busy ? 'Starting ' + plural(n, 'Job') + '...' : 'Start the Batch', S.busy);
    return '<div class="bk-cols"><div class="bk-col">' + card('Confirm', 'Read it back once', err + '<p class="bk-say">' + say + '</p>' + facts + resp, foot) + '</div><div class="bk-col">' +
      card('The Batch', '', kv, '', '<span class="bk-limit">' + LIMIT_TEXT + '</span>') + '</div></div>';
  }
  function start() {
    S.busy = true; S.problems = null; render();
    api('POST', '/tech/batches', request()).then(function (r) {
      S.busy = false;
      if (r.status === 201) { openLive(r.json); return; }
      var probs = r.detail && r.detail.problems ? r.detail.problems : [{ serial: '', message: r.error }];
      S.problems = probs;
      probs.forEach(function (p) { S.rows.forEach(function (x) { if (p.serial && x.serial === p.serial && !x.gone) { x.status = 'server'; x.fixed = ''; x.text = p.message; } }); });
      render();
    });
  }
  // ---------- the live batch ----------
  var GROUP = { wait: ['Waiting to Boot', 'warn'], img: ['Imaging', 'info'], ready: ['Ready', 'ok'], att: ['Needs Attention', 'bad'], cx: ['Cancelled', ''] };
  function openLive(b) {
    S.live = b; S.step = 'live'; S.cxl = false; S.one = ''; S.liveErr = '';
    try { history.replaceState(null, '', 'intune_imaging_bulk.do?batch=' + encodeURIComponent(b.id)); } catch (e) { /* stays */ }
    note('', ''); render(); poll();
  }
  function poll() {
    clearTimeout(S.timer);
    if (S.step !== 'live' || !S.live) return;
    S.timer = setTimeout(function () {
      if (document.hidden || S.cxl || S.one) { poll(); return; }
      api('GET', '/tech/batches/' + encodeURIComponent(S.live.id)).then(function (r) {
        if (r.status === 200) { S.live = r.json; S.liveErr = ''; } else S.liveErr = r.error;
        render(); poll();
      });
    }, 15000);
  }
  function liveView() {
    var b = S.live, c = b.counts, n = b.devices.length || 1, open = b.state === 'open';
    var stateP = open ? '<span class="nim-state ok">Open</span>' : b.state === 'closed' ? '<span class="nim-state">Closed</span>' : '<span class="nim-state bad">Cancelled</span>';
    var sub = (b.mine ? 'Started by you' : 'Started by ' + esc(b.responsible)) + ', under ' + (b.mine ? 'your' : 'their') + ' name and ' + (b.mine ? 'your' : 'their') + ' responsibility. ' + esc(b.source) + '. ' +
      (open ? 'Closes by itself on ' + esc(when(b.closes)) + '.' : b.state === 'closed' ? 'The window closed on ' + esc(when(b.closes)) + '.' : 'Cancelled by ' + esc(b.cancelledBy) + ' on ' + esc(when(b.cancelledOn)) + '.');
    var acts = '<a class="btn btn-secondary" href="intune_imaging_jobs.do">All Jobs</a>' + (open && b.canCancel ? btn('btn-danger', 'cxl', 'Cancel Batch', S.cxl) : '');
    var t = function (k, cls, v, l) { return '<button type="button" class="bk-tile ' + cls + (v ? '' : ' zero') + '" data-lf="' + k + '" aria-pressed="' + (S.lf === k) + '"><span class="k"><i></i>' + l + '</span><span class="v">' + v + '</span></button>'; };
    var tiles = '<div class="bk-tiles">' + t('wait', 'wt', c.wait, 'Waiting to Boot') + t('img', 'run', c.img, 'Imaging') + t('ready', 'ok', c.ready, 'Ready') + t('att', 'att', c.att, 'Needs Attention') + t('cx', '', c.cx, 'Cancelled') + '</div>';
    var bar = '<div class="bk-big"><div class="bk-bar" role="img" aria-label="' + c.ready + ' of ' + n + ' ready"><i class="f" style="width:' + Math.round(c.ready / n * 100) + '%"></i><i class="r" style="width:' + Math.round(c.img / n * 100) + '%"></i><i class="a" style="width:' + Math.round(c.att / n * 100) + '%"></i></div>' +
      '<div class="bk-lg"><span><b>' + c.ready + ' of ' + b.devices.length + ' ready</b></span><span><i class="f"></i>Ready</span><span><i class="r"></i>Imaging</span><span><i class="a"></i>Needs Attention</span><span>' + (S.liveErr ? 'Not updating: ' + esc(S.liveErr) + ' The page keeps trying.' : 'Updates every 15 seconds.') + '</span></div></div>';
    var hero = '<section class="bk-card" style="overflow:hidden"><div class="bk-hero"><div class="tx"><div class="bk-ey">Imaging batch ' + esc(b.number) + '</div><h1>' + esc(b.name || b.number) + ' ' + stateP + '</h1><div class="sub">' + sub + '</div></div><div class="acts">' + acts + '</div></div>' +
      tiles + bar + '</section>';
    var ask = '';
    if (S.cxl) {
      ask = '<div class="bk-ask" role="group" aria-labelledby="bkCxq"><h3 id="bkCxq">Cancel the Whole Batch?</h3><p>' + plural(c.wait, 'device') + ' that ' + (c.wait === 1 ? 'has' : 'have') + ' not started will not start, and their jobs end as Cancelled. Nothing on them is erased.</p>' +
        (c.img + c.att ? '<label class="bk-cb"><input type="checkbox" id="bkStopRun"' + (S.stopRun ? ' checked="checked"' : '') + '><span><b>Also stop the ' + plural(c.img + c.att, 'device') + ' imaging now.</b> They stop at their current step and stay unusable until they are imaged again. Left unticked, they finish.</span></label>' : '') +
        '<div class="a">' + btn('btn-secondary', 'cxlNo', 'Keep the Batch') + btn('btn-danger', 'cxlYes', S.busy ? 'Cancelling...' : 'Cancel the Batch', S.busy) + '</div></div>';
    }
    var ord = { att: 0, img: 1, wait: 2, ready: 3, cx: 4 }, q = S.lq.toUpperCase();
    var list = b.devices.filter(function (d) { return (S.lf === 'all' || d.group === S.lf) && (!q || d.serial.toUpperCase().indexOf(q) > -1 || d.deviceName.toUpperCase().indexOf(q) > -1); });
    list.sort(function (x, y) { return ord[x.group] - ord[y.group] || x.index - y.index; });
    var rows = list.map(liveRow).join('') || '<tr><td colspan="5"><p class="nim-hint" style="margin:8px 0">' + (q ? 'No serial matches. Clear the search to see every device.' : 'None here right now. The counts above update live.') + '</p></td></tr>';
    var filt = S.lf === 'all' ? 'Needs attention first' : 'Showing ' + GROUP[S.lf][0] + ' <button type="button" class="bk-lnk" data-lf="all">Show All</button>';
    var listCard = card('Devices', filt, '<div class="bk-bleed top"><table class="bk-tbl bk-stk"><thead><tr><th>#</th><th>Device</th><th>State</th><th>Progress</th><th style="text-align:right">Action</th></tr></thead><tbody>' + rows + '</tbody></table></div>', '',
      '<input class="nim-in" id="bkLq" type="search" style="width:200px" placeholder="Find a serial or name" autocomplete="off" aria-label="Find a serial or name" value="' + esc(S.lq) + '">');
    var scr = '<div class="bk-scr" aria-label="What each device shows"><span class="e">Batch for a technician</span><span class="g">Device 1 of ' + b.devices.length + '</span><span>' + esc(b.devices[0] ? b.devices[0].sequence : '') + '</span><span>It starts with no typing on the office network.</span></div>';
    var side = '<div style="display:grid;gap:16px;min-width:0">' + card('What Each Device Shows', '', scr + '<p class="nim-hint" style="margin:0">The device screen shows its place in the batch.</p>') +
      card('Batch Details', '', '<dl class="bk-kv"><dt>Batch</dt><dd>' + esc(b.number) + '</dd><dt>Responsible</dt><dd>' + esc(b.responsible) + (b.mine ? ' (you)' : '') + '</dd><dt>Window</dt><dd>' + esc(when(b.opens)) + ' to ' + esc(when(b.closes)) + '</dd>' +
        '<dt>Devices</dt><dd>' + b.devices.length + ' (' + LIMIT_TEXT.toLowerCase().replace('.', '') + ')</dd><dt>From</dt><dd>' + esc(b.source) + (b.leftOut ? ', ' + plural(b.leftOut, 'row') + ' left out at the check' : '') + '</dd>' +
        (b.ownValues ? '<dt>Own choices</dt><dd>' + plural(b.ownValues, 'device') + '</dd>' : '') + '</dl>') +
      card('What Happened', '', '<ul class="bk-log">' + b.log.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>') + '</div>';
    return hero + ask + '<div class="bk-live"><div style="min-width:0">' + listCard + '</div>' + side + '</div>';
  }
  function liveRow(d) {
    var g = GROUP[d.group], one = S.one === d.jobId, live = S.live.state !== 'cancelled' && S.live.canCancel;
    var pg = d.group === 'img' || d.group === 'att' || d.group === 'ready' ? '<div class="bk-pg ' + (d.group === 'att' ? 'att' : d.group === 'ready' ? 'fin' : '') + '"><span class="b"><i style="width:' + (d.group === 'ready' ? 100 : d.percent) + '%"></i></span><span class="p">' + (d.group === 'ready' ? 100 : d.percent) + '%</span></div>' : '';
    var step = d.group === 'wait' ? 'Assigned, waiting for it to boot into Nimbus' + (d.model ? '.' : '. The model is read when it boots.') : d.group === 'cx' ? (d.cancelled && d.cancelled.message ? d.cancelled.message : d.message || 'Cancelled') : (d.step ? d.step + (d.message ? ': ' : '') : '') + d.message;
    var acts = '<a class="bk-lnk" href="intune_imaging_job.do?job=' + esc(d.jobId) + '">Open Job</a>';
    if (d.group === 'att') acts = '<button type="button" class="btn btn-secondary" data-retry="' + esc(d.jobId) + '">Retry Step</button>' + acts;
    if (live && (d.group === 'wait' || d.group === 'img' || d.group === 'att')) acts += one ? '<span class="nim-hint">Asked below</span>' : '<button type="button" class="bk-lnk dng" data-one="' + esc(d.jobId) + '">Cancel One</button>';
    var h = '<tr class="' + (d.group === 'att' ? 'prob' : d.group === 'cx' ? 'gone' : '') + '"><td class="ln">' + d.index + '</td><td><b>' + esc(d.deviceName || d.serial) + '</b><span class="bk-sub">' + esc(d.serial) + (d.model ? ', ' + esc(d.model) : '') + ', ' + esc(d.jobNumber) + '</span>' +
      '<span class="bk-sub">' + esc(d.sequence) + ', ' + esc(d.software) + '</span></td><td><span class="nim-state ' + g[1] + '">' + g[0] + '</span></td><td style="min-width:200px">' + pg + '<span class="bk-sub">' + esc(step) + '</span></td>' +
      '<td class="act"><div class="bk-tools" style="justify-content:flex-end">' + acts + '</div></td></tr>';
    if (one) {
      h += '<tr><td colspan="5"><div class="bk-ask" role="group" aria-label="Cancel one device"><p><b>Cancel ' + (d.deviceName ? esc(d.deviceName) + ' (' + esc(d.serial) + ')' : esc(d.serial)) + '?</b> ' +
        (d.group === 'wait' ? 'It will not start; nothing on it is erased.' : 'It stops at its current step and stays unusable until it is imaged again.') + ' Its job stays under Jobs as Cancelled. The rest of the batch carries on.</p>' +
        '<div class="a">' + btn('btn-secondary', 'oneNo', 'Keep It') + btn('btn-danger', 'oneYes', S.busy ? 'Cancelling...' : 'Cancel This Device', S.busy) + '</div></div></td></tr>';
    }
    return h;
  }
  function liveAct(path, body) {
    S.busy = true; render();
    api('POST', path, body || {}).then(function (r) {
      S.busy = false; S.cxl = false; S.one = '';
      if (r.status === 200 && r.json && r.json.devices) S.live = r.json;
      if (r.status !== 200) note('err', r.error); else note('ok', 'Done. The list below shows it.');
      render(); poll();
    });
  }
  // ---------- render and events ----------
  function render(focus) {
    var body = S.step === 'live' ? liveView() : stepsBar() + ({ add: addStep, check: checkStep, choose: chooseStep, confirm: confirmStep })[S.step]();
    $('bkApp').innerHTML = body;
    if (focus && document.querySelector(focus)) { var el = document.querySelector(focus); el.focus(); if (el.setSelectionRange && el.value) el.setSelectionRange(el.value.length, el.value.length); }
  }
  function go(step) {
    S.step = step; S.edit = null; note('', '');
    if (step === 'choose' && !S.opts) { loadChoices(); return; }
    render();
    try { window.scrollTo(0, 0); } catch (e) { /* fine */ }
  }
  function readEdit() {
    var e = S.edit2;
    if (!e) return;
    if ($('peSeq')) e.sequence = $('peSeq').value;
    if ($('peSite')) e.site = $('peSite').value;
    if ($('peTicket')) e.ticket = trim($('peTicket').value);
    if ($('peProf')) e.prof = $('peProf').value;
  }
  function readAll() {
    if ($('bkSeq')) S.seq = $('bkSeq').value;
    if ($('bkSite')) S.site = $('bkSite').value;
    if ($('bkTicket')) S.ticket = trim($('bkTicket').value);
    if ($('bkName')) S.name = trim($('bkName').value);
    if ($('paProf')) S.prof = $('paProf').value;
    readEdit();
  }
  function applyEdit() {
    var e = S.edit2, sw = null;
    if (e.sw === 'apps' && !e.apps.length) { note('warn', 'Pick at least one app, or pick another software choice.'); return; }
    if (e.sw === 'profile' && !e.prof) { note('warn', 'Pick the profile.'); return; }
    if (e.ownerMode === 'person' && !e.owner) { note('warn', 'Pick the owner, or pick Same as all devices.'); return; }
    if (e.sw !== 'same') sw = swOf(e.sw, e.prof, e.apps);
    var n = 0;
    inBatch().forEach(function (r) {
      if (!S.sel[r.line]) return;
      var o = r.own || {};
      if (e.sequence) o.sequence = e.sequence;
      if (e.site) o.site = e.site;
      if (e.ticket) o.ticket = e.ticket;
      if (sw) o.software = sw;
      if (e.ownerMode === 'shared') { o.owner = ''; o.ownerName = ''; } else if (e.ownerMode === 'person') { o.owner = e.owner; o.ownerName = e.ownerName; }
      r.own = o; n++;
    });
    S.edit2 = null; S.sel = {};
    note('ok', plural(n, 'device') + ' now ' + (n === 1 ? 'has its' : 'have their') + ' own choices.');
    render();
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('button,[data-act],[data-goto],a') : null;
    if (!t || !$('bkApp').contains(t)) return;
    var a = t.getAttribute('data-act');
    if (t.tagName === 'A' && !a) return;
    readAll();
    if (t.getAttribute('data-goto')) { var gs = t.getAttribute('data-goto'); if (gs === 'choose' || gs === 'confirm') S.problems = null; go(gs); return; }
    if (t.getAttribute('data-seq')) { S.seq = t.getAttribute('data-seq'); render(); return; }
    if (t.getAttribute('data-unapp')) {
      var uq = t.getAttribute('data-unapp').split(':'), ul = uq[0] === 'pa' ? S.apps : S.edit2.apps, ui = ul.indexOf(uq[1]);
      if (ui > -1) ul.splice(ui, 1);
      render(); return;
    }
    if (t.getAttribute('data-way')) { S.way = t.getAttribute('data-way'); render(); return; }
    if (t.getAttribute('data-filter')) { S.filter = t.getAttribute('data-filter'); render(); return; }
    if (t.getAttribute('data-do')) { rowAction(t.getAttribute('data-row'), t.getAttribute('data-do')); return; }
    if (t.getAttribute('data-days')) { S.days = parseInt(t.getAttribute('data-days'), 10); render(); return; }
    if (t.getAttribute('data-lf')) { S.lf = S.lf === t.getAttribute('data-lf') ? 'all' : t.getAttribute('data-lf'); render(); return; }
    if (t.getAttribute('data-sw')) {
      var sv = t.getAttribute('data-sw').split(':');
      if (sv[0] === 'pa') S.sw = sv[1]; else S.edit2.sw = sv[1];
      render(); return;
    }
    if (t.getAttribute('data-own')) {
      var ov = t.getAttribute('data-own').split(':'), tgt = ov[0] === 'pa' ? S : S.edit2;
      if (ov[1] === 'clear') { tgt.owner = ''; tgt.ownerName = ''; render('#' + ov[0] + 'Pq'); return; }
      tgt.ownerMode = ov[1]; tgt.owner = ''; tgt.ownerName = ''; render(ov[1] === 'person' ? '#' + ov[0] + 'Pq' : null); return;
    }
    if (t.getAttribute('data-user')) {
      var uv = t.getAttribute('data-user').split(':'), tu = uv[0] === 'pa' ? S : S.edit2;
      tu.owner = uv[1]; tu.ownerName = t.getAttribute('data-uname'); tu.pq = ''; if (uv[0] === 'pa') S.people = []; else S.edit2.people = [];
      render(); return;
    }
    if (t.getAttribute('data-one')) { S.one = t.getAttribute('data-one'); S.cxl = false; render(); return; }
    if (t.getAttribute('data-retry')) {
      var jid = t.getAttribute('data-retry');
      api('POST', '/tech/jobs/' + encodeURIComponent(jid) + '/control', { command: 'retry' }).then(function (r) {
        note(r.status === 200 ? 'ok' : 'err', r.status === 200 ? 'Retry sent. The device runs the step again at its next check.' : r.error);
        api('GET', '/tech/batches/' + encodeURIComponent(S.live.id)).then(function (g) { if (g.status === 200) { S.live = g.json; render(); } });
      });
      return;
    }
    if (a === 'pick') { if ($('bkFile')) $('bkFile').click(); return; }
    if (a === 'tpl') { template(); return; }
    if (a === 'checkPaste') { S.paste = $('bkPaste') ? $('bkPaste').value : S.paste; S.draftId = ''; S.source = null; check(pasteLines(S.paste)); return; }
    if (a === 'undo' && S.undo) { var ur = rowBy(S.undo.line); if (ur) ur.gone = false; S.undo = null; render(); return; }
    if (a === 'toAdd') { go('add'); return; }
    if (a === 'toCheck' || a === 'probBack') { if (a === 'probBack') S.filter = 'prob'; go('check'); return; }
    if (a === 'toChoose') { go('choose'); return; }
    if (a === 'outCont') { problems().forEach(function (r) { r.gone = true; S.sel[r.line] = false; }); S.undo = null; S.filter = 'all'; go('choose'); return; }
    if (a === 'toConfirm') { S.problems = null; go('confirm'); return; }
    if (a === 'editSel') { S.edit2 = { sequence: '', site: '', ticket: '', sw: 'same', prof: '', apps: [], aq: '', ownerMode: 'same', owner: '', ownerName: '', pq: '', people: [] }; render(); return; }
    if (a === 'editNo') { S.edit2 = null; render(); return; }
    if (a === 'editApply') { applyEdit(); return; }
    if (a === 'clearSel') { inBatch().forEach(function (r) { if (S.sel[r.line]) r.own = null; }); S.sel = {}; render(); return; }
    if (a === 'start') { start(); return; }
    if (a === 'cxl') { S.cxl = true; S.one = ''; S.stopRun = false; render(); return; }
    if (a === 'cxlNo') { S.cxl = false; render(); return; }
    if (a === 'cxlYes') { liveAct('/tech/batches/' + encodeURIComponent(S.live.id) + '/cancel', { stopRunning: !!($('bkStopRun') && $('bkStopRun').checked) }); return; }
    if (a === 'oneNo') { S.one = ''; render(); return; }
    if (a === 'oneYes') { liveAct('/tech/batches/' + encodeURIComponent(S.live.id) + '/jobs/' + encodeURIComponent(S.one) + '/cancel'); return; }
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t || !$('bkApp').contains(t)) return;
    if (t.id === 'bkFile') { readFile(t.files && t.files[0]); return; }
    if (t.getAttribute('data-app')) {
      var v = t.getAttribute('data-app').split(':'), list = v[0] === 'pa' ? S.apps : S.edit2.apps, i = list.indexOf(v[1]);
      if (t.checked && i < 0) list.push(v[1]); else if (!t.checked && i > -1) list.splice(i, 1);
      readAll(); render(); return;
    }
    if (t.getAttribute('data-sel')) { S.sel[t.getAttribute('data-sel')] = t.checked; readAll(); render(); return; }
    if (t.id === 'bkSelAll') { inBatch().forEach(function (r) { S.sel[r.line] = t.checked; }); readAll(); render(); return; }
    if (t.id === 'bkSeq' || t.id === 'bkSite' || t.id === 'paProf') { readAll(); render(); return; }
  });
  var tq = null;
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t || !$('bkApp').contains(t)) return;
    if (t.id === 'bkPaste') { S.paste = t.value; return; }
    if (t.id === 'paAq' || t.id === 'peAq') {
      if (t.id === 'paAq') S.aq = t.value; else S.edit2.aq = t.value;
      readAll(); render('#' + t.id); return;
    }
    if (t.id === 'paPq' || t.id === 'pePq') {
      var pre = t.id.slice(0, 2), val = t.value;
      if (pre === 'pa') S.pq = val; else S.edit2.pq = val;
      clearTimeout(tq); tq = setTimeout(function () { readAll(); searchPeople(pre, val); }, 300); return;
    }
    if (t.id === 'bkLq') { S.lq = t.value; render('#bkLq'); }
  });
  // Drop a file on the drop area.
  document.addEventListener('dragover', function (ev) { var d = ev.target && ev.target.closest ? ev.target.closest('#bkDrop') : null; if (d) { ev.preventDefault(); d.className = 'bk-drop over'; } });
  document.addEventListener('dragleave', function (ev) { var d = ev.target && ev.target.closest ? ev.target.closest('#bkDrop') : null; if (d) d.className = 'bk-drop'; });
  document.addEventListener('drop', function (ev) {
    var d = ev.target && ev.target.closest ? ev.target.closest('#bkDrop') : null;
    if (!d) return;
    ev.preventDefault();
    readFile(ev.dataTransfer && ev.dataTransfer.files ? ev.dataTransfer.files[0] : null);
  });
  document.addEventListener('keydown', function (ev) { if (ev.target && ev.target.id === 'bkDrop' && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); $('bkFile').click(); } });

  // ---------- start ----------
  if (!D.api) { note('err', 'The Nimbus API was not found on this instance.'); return; }
  if (D.batch) {
    api('GET', '/tech/batches/' + encodeURIComponent(D.batch)).then(function (r) {
      if (r.status === 200) openLive(r.json); else { note('err', r.error); render(); }
    });
  } else {
    render();
    api('GET', '/tech/batches').then(function (r) { if (r.status === 200) { S.recent = r.json.batches; if (S.step === 'add') render(); } });
  }
})();
