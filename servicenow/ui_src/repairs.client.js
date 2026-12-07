/* Nimbus: Imaging, Enrollment Repairs (intune_imaging_repairs, HANDOFF 42). Every repair, newest first: from the boot menu (a job of
   kind repair) and from the script (kind enroll, mode repair). Data from the page's g:evaluate (IntuneImagingEnroll.repairs). A repair
   opens on the job page, whose Enrollment Repair view shows its steps, what it found, its logs and Copy Problem Report. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var R = D.repairs || [], PAGE = 25, page = 0, filter = 'all', DAY = 86400000;
  // Short names for the causes, for "Why Repairs Failed".
  var ERR = { '0x8018002b': 'MDM user scope or UPN', '0x80180014': 'Intune enrollment restriction', '0x80180026': 'ConfigMgr enrollment flag',
    '0x80180018': 'No Intune license', '0x80180003': 'Enrollment not allowed', '0x80180002': 'Device could not authenticate',
    '0x80180013': 'Device limit reached', '0x8018000a': 'Already enrolled' };
  var STOP = { network: 'Only on a network Intune set up', endpoints: 'Cannot reach Entra or Intune', needsHybridJoin: 'Not hybrid joined',
    windowsEdition: 'Windows edition cannot enroll', windowsVersion: 'Windows version too old', tpm: 'TPM not ready', pendingRestart: 'Restart pending',
    diskFree: 'Disk almost full', domainJoined: 'Older script' };
  var KIND = { done: ['ok', 'Repaired'], fail: ['bad', 'Failed'], attention: ['warn', 'Needs attention'], running: ['info', 'Running'], cancelled: ['', 'Cancelled'] };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function dt(iso) { var t = Date.parse(String(iso || '')); return isNaN(t) ? null : new Date(t); }
  function when(iso) {
    var d = dt(iso), now = new Date();
    if (!d) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (d.toDateString() === now.toDateString()) return 'Today, ' + t;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }) + ', ' + t;
  }
  function mins(r) { var a = dt(r.started), b = r.done ? dt(r.finished) : new Date(); return a && b && b >= a ? Math.round((b - a) / 60000) : null; }
  function dur(m) { return m === null ? '' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function local(iso) { var d = dt(iso); return d ? d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) : ''; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function href(r) { return window.nimHref ? window.nimHref('intune_imaging_job.do?job=' + encodeURIComponent(r.id)) : 'intune_imaging_job.do?job=' + encodeURIComponent(r.id); }

  // done: repaired (or nothing needed); fail: it ended without a repair; attention: stopped mid-step, waiting on a tech; cancelled: never ran.
  function kind(r) {
    if (r.outcome === 'repaired' || r.outcome === 'not_needed') return 'done';
    if (r.state === 'cancelled' || r.stateText === 'Code ran out') return 'cancelled';
    if (r.outcome) return 'fail';
    if (r.state === 'needs_attention') return 'attention';
    return r.done ? 'fail' : 'running';
  }
  function cause(r) {
    if (r.errorCode) return ERR[r.errorCode] || 'Windows error ' + r.errorCode;
    if (r.stopId) return STOP[r.stopId] || 'Stopped by the check';
    if (r.failedPart) return 'Stopped at: ' + r.failedPart;
    if (r.failedStep) return 'Stopped at: ' + r.failedStep;
    return 'Other';
  }
  // What the read part found (boot menu, as the device sent it) or the check's findings to fix (script), as short tags.
  function words(k) { var s = String(k).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); }
  function tags(r) {
    var out = [], f = r.found, k, v;
    if (f) for (k in f) {
      if (!f.hasOwnProperty(k) || out.length >= 5) continue;
      v = f[k];
      if (v === false || v === null || v === '' || v === 0 || typeof v === 'object') continue;
      out.push(v === true ? words(k) : words(k) + ': ' + String(v).slice(0, 40));
    }
    return out.concat(r.fix || []).slice(0, 6);
  }
  function device(r) { return r.name || r.serial || 'Name not known'; }
  function model(r) { return [r.manufacturer, r.model].filter(Boolean).join(' '); }
  function how(r) { return r.path === 'boot' ? (r.howText ? r.howText.replace(/\.$/, '') : 'Boot menu') : 'Repair script'; }
  function hay(r) {
    if (!r.hay) r.hay = [r.number, r.name, r.serial, r.manufacturer, r.model, r.by, r.howText, r.errorCode, local(r.started)].concat(tags(r)).filter(Boolean).join(' | ').toLowerCase();
    return r.hay;
  }
  function shown() {
    var q = ($('rpSearch').value || '').trim().toLowerCase(), p = $('rpPath').value;
    return R.filter(function (r) { return (filter === 'all' || kind(r) === filter) && (!p || r.path === p) && (!q || hay(r).indexOf(q) > -1); });
  }
  function recent(r) { var d = dt(r.finished || r.started || r.created); return d && d.getTime() > Date.now() - 30 * DAY; }

  function tiles() {
    var ok = 0, bad = 0, ended = 0, att = 0, t = [];
    R.forEach(function (r) {
      var k = kind(r);
      if (r.state === 'needs_attention') att++;
      if (!recent(r)) return;
      if (k === 'done') { ok++; ended++; var m = mins(r); if (m !== null) t.push(m); }
      if (k === 'fail') { bad++; ended++; }
    });
    t.sort(function (a, b) { return a - b; });
    var mid = t.length ? t[Math.floor(t.length / 2)] : null;
    var tile = function (tone, k, v, d) { return '<div class="rp-tile ' + tone + '"><div class="rp-k">' + esc(k) + '</div><div class="rp-v">' + v + '</div><div class="rp-d">' + esc(d) + '</div></div>'; };
    $('rpTiles').innerHTML = tile('g', 'Repaired, 30 Days', ok + (ended ? '<small>of ' + ended + '</small>' : ''), 'Joined Entra and enrolled in Intune again.') +
      tile('r', 'Failed, 30 Days', bad, 'Each keeps its logs and the step it stopped at.') +
      tile('w', 'Needs Attention Now', att, 'Open the repair to retry it or read why.') +
      tile('', 'Typical Repair', mid === null ? '&#8211;' : esc(dur(mid)), 'From start to the first Intune check-in.');
  }
  function why() {
    var g = {}, list = [], total = 0;
    R.forEach(function (r) {
      if (kind(r) !== 'fail' || !recent(r)) return;
      var c = cause(r);
      if (!g[c]) { g[c] = { name: c, n: 0, why: r.why }; list.push(g[c]); }
      g[c].n++;
      total++;
    });
    list.sort(function (a, b) { return b.n - a.n; });
    $('rpWhy').innerHTML = (list.length ? list.slice(0, 8).map(function (c) {
      return '<div class="rp-cause"><b>' + esc(c.name) + '</b><span class="c">' + c.n + '</span><div class="rp-bar"><i style="width:' + Math.round(c.n * 100 / total) + '%"></i></div>' +
        (c.why ? '<span class="w">' + esc(c.why) + '</span>' : '') + '</div>';
    }).join('') : '<p class="nim-hint" style="margin:0">No repair failed in the last 30 days.</p>') +
      '<span class="rp-faint">Each failed repair keeps its logs, the step it stopped at and Windows\' own words, so the cause can be fixed in the next Nimbus update.</span>';
  }
  function seg() {
    var n = { all: 0, done: 0, fail: 0, attention: 0, running: 0, cancelled: 0 }, p = $('rpPath').value;
    R.forEach(function (r) { if (!p || r.path === p) { n.all++; n[kind(r)]++; } });
    $('rpSeg').innerHTML = [['all', 'All'], ['done', 'Repaired'], ['fail', 'Failed'], ['attention', 'Needs Attention'], ['running', 'Running'], ['cancelled', 'Cancelled']].filter(function (f) {
      return f[0] !== 'cancelled' || n.cancelled || filter === 'cancelled';
    }).map(function (f) {
      return '<button type="button" class="rp-chip' + (filter === f[0] ? ' on' : '') + '" data-f="' + f[0] + '" aria-pressed="' + (filter === f[0]) + '">' + esc(f[1]) + '<b>' + n[f[0]] + '</b></button>';
    }).join('');
  }
  function row(r) {
    var k = kind(r), K = KIND[k], tg = tags(r), m = mins(r);
    var sub = k === 'running' ? r.now || r.stateText : k === 'cancelled' ? r.stateText : k === 'done' ? '' : r.errorCode ? cause(r) + ' (' + r.errorCode + ')' : k === 'fail' ? cause(r) : r.why || r.stateText;
    var cells = [['Repair', '<a class="nim-link rp-mono" href="' + esc(href(r)) + '">' + esc(r.number) + '</a><span class="rp-sub">' + esc([r.by, how(r)].filter(Boolean).join(', ')) + (r.lab ? ', lab' : '') + '</span>', 't'],
      ['Device', esc(device(r)) + '<span class="rp-sub">' + esc([model(r), r.serial && r.name ? 'serial ' + r.serial : ''].filter(Boolean).join(', ')) + '</span>'],
      ['What It Found', tg.length ? '<div class="rp-tags">' + tg.map(function (x) { return '<span class="rp-tg">' + esc(x) + '</span>'; }).join('') + '</div>' : '<span class="rp-faint">' + (k === 'running' ? 'Checking' : r.verdict || 'Nothing reported') + '</span>'],
      ['Outcome', '<span class="nim-state ' + K[0] + '"><i></i>' + esc(k === 'fail' && r.outcomeText && r.outcome !== 'failed' ? r.outcomeText : K[1]) + '</span>' + (sub ? '<span class="rp-sub">' + esc(sub) + '</span>' : '')],
      ['Started', esc(when(r.started || r.created))], ['Time', k === 'cancelled' || m === null ? '<span class="rp-faint">&#8211;</span>' : esc(dur(m)), 'n']];
    return '<tr data-id="' + esc(r.id) + '">' + cells.map(function (c) { return '<td' + (c[2] ? ' class="' + c[2] + '"' : '') + ' data-label="' + esc(c[0]) + '">' + c[1] + '</td>'; }).join('') + '</tr>';
  }
  function renderList() {
    var rows = shown(), pages = Math.max(1, Math.ceil(rows.length / PAGE));
    if (page >= pages) page = pages - 1;
    var part = rows.slice(page * PAGE, page * PAGE + PAGE), q = ($('rpSearch').value || '').trim();
    seg();
    $('rpRows').innerHTML = part.length ? '<table class="rp-tbl"><thead><tr><th>Repair</th><th>Device</th><th>What It Found</th><th>Outcome</th><th>Started</th><th style="text-align:right">Time</th></tr></thead><tbody>' +
      part.map(row).join('') + '</tbody></table>'
      : '<div class="card-body"><div class="nim-empty">' + (R.length ? (q ? 'No repair matches the search.' : 'No repair has this outcome.') : 'No repairs yet. A repair started from the Nimbus boot menu or with the repair script shows here.') + '</div></div>';
    $('rpFoot').innerHTML = rows.length > PAGE ? '<span>' + (page * PAGE + 1) + ' to ' + (page * PAGE + part.length) + ' of ' + rows.length + '</span>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-pg="-1"' + (page ? '' : ' disabled') + '>Previous</button><button type="button" class="btn btn-secondary btn-sm" data-pg="1"' + (page < pages - 1 ? '' : ' disabled') + '>Next</button>'
      : rows.length ? '<span>' + plural(rows.length, 'repair', 'repairs') + '</span>' : '';
    $('rpFoot').style.display = rows.length ? '' : 'none';
  }
  function csvCell(v) {
    var s = String(v === null || v === undefined ? '' : v);
    if (/^[=+\-@]/.test(s)) s = '\'' + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function exportCsv() {
    var out = [['Repair', 'How it started', 'Device', 'Serial', 'Model', 'Outcome', 'Cause', 'Windows error', 'What it found', 'Why', 'Started by', 'Started', 'Finished', 'Minutes']];
    shown().forEach(function (r) {
      var k = kind(r);
      out.push([r.number, how(r), r.name, r.serial, model(r), KIND[k][1], k === 'fail' ? cause(r) : '', r.errorCode || '', tags(r).join('; '), r.why, r.by, local(r.started), local(r.finished), r.done ? mins(r) : '']);
    });
    var text = '﻿' + out.map(function (x) { return x.map(csvCell).join(','); }).join('\r\n') + '\r\n', d = new Date(), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = 'nimbus-repairs-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 1000);
  }
  function init() {
    // Turned off in Settings: the page shows only its turned-off notice, drawn by the server.
    if (D.off || !$('rpRows')) return;
    if (D.error) $('rpNote').innerHTML = '<div class="nim-msg warn">The repairs could not be loaded. Reload the page, and if it keeps happening, tell a Nimbus admin.</div>';
    tiles();
    why();
    renderList();
    $('rpSearch').addEventListener('input', function () { page = 0; renderList(); });
    $('rpPath').addEventListener('change', function () { page = 0; renderList(); });
    $('rpRefresh').addEventListener('click', function () { this.disabled = true; window.location.reload(); });
    $('rpCsv').addEventListener('click', exportCsv);
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      var b = t.closest('[data-f]');
      if (b) { filter = b.getAttribute('data-f'); page = 0; renderList(); return; }
      b = t.closest('[data-pg]');
      if (b) { page += parseInt(b.getAttribute('data-pg'), 10); renderList(); window.scrollTo(0, 0); return; }
      var tr = t.closest('#rpRows tr[data-id]');
      if (tr && !t.closest('a')) { var a = tr.querySelector('a'); if (a) window.location.href = a.getAttribute('href'); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
