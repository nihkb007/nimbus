/* Nimbus: Imaging > Status (intune_imaging_status). Nimbus Admin only. One verdict, the services, uptime over
   30 days, server check-ins over 24 hours, what is up to date, what waits for an admin, and recent alerts. Data
   from GET /v1/status (IntuneImagingStatus), which reads Nimbus Server first; refreshed every minute. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var S = null, busy = false, timer = null;
  var BADGE = { ok: 'badge-success', warn: 'badge-warning', bad: 'badge-error', info: 'badge-info' };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function when(iso) {
    var d = new Date(iso || '');
    if (isNaN(d.getTime())) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? 'Today ' + t : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + t;
  }
  // Server text carries the platform's raw date and time (2026-11-20 09:09:58); show it like every other time on the page,
  // and end a sentence that the server left open.
  function tidy(s, end) {
    var t = String(s === null || s === undefined ? '' : s).replace(/([0-9]{4})-([0-9]{2})-([0-9]{2}) ([0-9]{2}):([0-9]{2})(:[0-9]{2})?/g, function (m, y, mo, d, h, mi) {
      var x = new Date(+y, +mo - 1, +d, +h, +mi);
      return isNaN(x.getTime()) ? m : when(x.toISOString());
    });
    var last = t.charAt(t.length - 1);
    return end && t && '.!?)'.indexOf(last) === -1 ? t + '.' : t;
  }
  function note(kind, text) { $('stNote').innerHTML = text ? '<div class="nim-msg ' + kind + '">' + esc(text) + '</div>' : ''; }
  function api(path) {
    return fetch(D.api + path, { credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-UserToken': window.g_ck || '' } }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        var err = j && j.error ? (j.error.message || j.error.code) : '';
        if (j && j.result && typeof j.result === 'object') j = j.result;
        return { status: r.status, json: j, error: err || (r.status === 200 ? '' : 'HTTP ' + r.status) };
      });
    }, function () { return { status: 0, json: null, error: 'ServiceNow did not answer. Check your connection and try again.' }; });
  }

  function verdict() {
    var v = S.verdict, bad = S.services.filter(function (s) { return s.state === 'bad'; }), warn = S.services.filter(function (s) { return s.state === 'warn'; });
    var cls = v.problems ? 'bad' : v.warnings ? 'warn' : 'ok';
    // Problems and warnings are counted and named apart, in sentences (each check's alert line).
    var title = v.problems ? v.problems + (v.problems === 1 ? ' Problem Needs' : ' Problems Need') + ' Attention' + (v.warnings ? ', ' + v.warnings + (v.warnings === 1 ? ' Warning' : ' Warnings') : '')
      : v.warnings ? v.warnings + (v.warnings === 1 ? ' Warning' : ' Warnings') + ' to Check' : 'All Systems Working';
    var line = function (s) { return (s.alert || s.name + ': ' + s.label) + '.'; };
    var text = v.problems || v.warnings ? bad.slice(0, 3).map(line).join(' ') + (bad.length && warn.length ? ' ' : '') + (warn.length ? 'To check: ' + warn.slice(0, 3).map(line).join(' ') : '')
      : 'Nimbus Server is online and up to date, its links are valid, and requests flow both ways.';
    return '<div class="st-verdict ' + cls + '" role="status"><div class="st-orb">' + (v.problems ? esc(v.problems) : v.warnings ? '!' : '&#10003;') + '</div>' +
      '<div class="st-vtxt"><b>' + esc(title) + '</b><p>' + esc(text) + '</p></div>' +
      '<div class="st-stamp">Checked ' + esc(when(S.checkedAt)) + '<br>' + (S.scheduled ? 'Also checked every 5 minutes' : 'Checked only when this page opens') + '</div></div>';
  }
  // Uptime (recorded by the 5-minute check): percent up, never rounded up, so 100% means nothing was down.
  function upPct(p) {
    if (p >= 100) return '100%';
    var f = Math.floor(p * 100) / 100;
    return f.toFixed(f >= 99 ? 2 : 1).replace(/\.?0+$/, '') + '%';
  }
  function upText(u) {
    var A = S.availability;
    if (!u || u.pct === null || u.pct === undefined) return '';
    return 'Up ' + upPct(u.pct) + ' (' + (A.young ? 'since ' + new Date(A.since).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '30 days') + ')';
  }
  // The uptime row a service card belongs to: Nimbus Server, Azure Storage, the imaging engine.
  function upOf(key) {
    var A = S.availability, k = key === 'azure' ? 'az' : key === 'engine' ? 'eng' : key === 'server' || String(key).indexOf('server:') === 0 ? 'srv' : '';
    if (!k || !A || !A.tracking) return null;
    for (var i = 0; i < A.services.length; i++) if (A.services[i].key === k) return A.services[i];
    return null;
  }
  function availability() {
    var A = S.availability;
    if (!A || !A.tracking) return '';
    return '<div class="st-avail"><div class="st-uptop"><b>' + esc(A.young ? 'Uptime Since ' + new Date(A.since).toLocaleDateString([], { month: 'short', day: 'numeric' }) : 'Uptime, Last 30 Days') + '</b><span class="st-as">Goal: 100%. <a class="nim-link" href="intune_imaging_insights.do?tab=uptime">Every outage in Insights</a></span></div>' +
      A.services.map(function (u) {
        var st = u.up === false ? ['badge-error', 'Down', 'bad'] : u.up === null ? ['badge-neutral', 'Unknown', 'warn'] : ['badge-success', 'Up', 'ok'];
        return '<div class="st-al' + (u.key === 'all' ? ' all' : '') + '"><i class="st-dot ' + st[2] + '"></i><b>' + esc(u.key === 'all' ? 'Imaging, all four services' : u.name) + '</b><span class="badge ' + st[0] + '">' + st[1] + '</span>' +
          '<span class="st-ap">' + esc(u.pct === null ? 'Tracking since ' + when(A.since) : upText(u).replace('Up ', '')) + '</span><span class="st-as">' + esc((u.up === false ? 'Down since ' : 'Since ') + when(u.at)) + '</span></div>';
      }).join('') + '</div>';
  }
  // The How to fix line, unless the card's own line already says it (the package card did, then linked twice).
  function fixLine(s) {
    if (!s.fix) return false;
    var f = String(s.fix), d = String(s.detail || '');
    if (f.charAt(f.length - 1) === '.') f = f.slice(0, -1);
    return d.indexOf(f) === -1;
  }
  function services() {
    return '<div class="st-h">Services</div><div class="st-grid">' + S.services.map(function (s) {
      var u = upOf(s.key), ut = upText(u);
      return '<div class="st-svc ' + (s.state === 'bad' || s.state === 'warn' ? s.state : '') + '"><div class="st-top"><b>' + esc(s.name) + '</b><span class="badge ' + (BADGE[s.state] || 'badge-neutral') + '">' + esc(s.label) + '</span></div>' +
        (ut ? '<div class="st-upl' + (u.pct >= 100 ? '' : u.pct >= 99 ? ' w' : ' r') + '">' + esc(ut) + '</div>' : '') +
        '<div class="st-val">' + esc(tidy(s.value)) + '</div><div class="st-det">' + esc(tidy(s.detail, true)) + '</div>' +
        (fixLine(s) ? '<div class="st-det" style="margin-top:6px"><b>How to fix:</b> ' + esc(tidy(s.fix, true)) + '</div>' : '') +
        (s.link ? '<p class="nim-hint" style="margin-top:6px"><a href="' + esc(s.link) + '">' + esc(s.go || 'Open the page') + '</a></p>'
          : s.key === 'ppkg' || s.key === 'sccm' ? '<p class="nim-hint" style="margin-top:6px"><a href="intune_imaging_package.do">Open Enrollment Package</a></p>' : '') + '</div>';
    }).join('') + '</div>';
  }
  function uptime() {
    var list = S.uptime || [];
    if (!list.length) return '';
    return list.map(function (u) {
      var bars = u.slots.split('').map(function (c) { return '<i class="' + (c === 'g' ? '' : c === 'w' ? 'w' : c === 'r' ? 'r' : 'n') + '"></i>'; }).join('');
      return '<div class="st-up"><div class="st-uptop"><b>' + esc(u.server) + ' check-ins, last 24 hours</b>' +
        (u.percent === null ? '<span class="badge badge-neutral">No data yet</span>' : '<span class="badge ' + (u.percent >= 99 ? 'badge-success' : u.percent >= 95 ? 'badge-warning' : 'badge-error') + '">' + esc(u.percent) + '%</span>') + '</div>' +
        '<div class="st-bars" aria-label="One bar per 15 minutes. Green: checked in. Amber: late or building. Red: missed. Grey: not checked.">' + bars + '</div>' +
        '<div class="st-axis"><span>24 hours ago</span><span>18 hours</span><span>12 hours</span><span>6 hours</span><span>Now</span></div></div>';
    }).join('');
  }
  function versions() {
    return '<div class="card"><div class="card-header"><span class="card-title">Up to Date?<span class="nim-sub">What runs now, and the newest there is.</span></span></div>' +
      '<div style="overflow-x:auto"><table class="data-table st-ver"><thead><tr><th>Part</th><th>In Use</th><th>Newest</th><th>State</th></tr></thead><tbody>' +
      S.versions.map(function (v) {
        return '<tr><td>' + esc(v.part) + (v.sub ? '<span class="s">' + esc(v.sub) + '</span>' : '') + '</td><td class="mono" data-l="In Use">' + esc(v.inUse) + '</td><td class="mono" data-l="Newest">' + esc(v.newest) + '</td>' +
          '<td><span class="badge ' + (BADGE[v.state] || 'badge-neutral') + '">' + esc(v.label) + '</span></td></tr>';
      }).join('') + '</tbody></table></div></div>';
  }
  function waiting() {
    var w = S.waiting || [];
    return '<div class="card"><div class="card-header"><span class="card-title">Waiting for You<span class="nim-sub">' + (w.length ? w.length + (w.length === 1 ? ' item' : ' items') : 'Nothing waiting') + '</span></span></div>' +
      (w.length ? w.map(function (x) {
        return '<div class="st-item"><i class="st-dot ' + esc(x.state) + '"></i><div class="st-itxt"><b>' + esc(x.title) + '</b><span>' + esc(x.detail) + '</span></div>' +
          (x.href ? '<a class="btn btn-secondary btn-sm" href="' + esc(x.href) + '">Open</a>' : '') + '</div>';
      }).join('') : '<div class="card-body"><div class="nim-empty">Nothing needs you right now.</div></div>') + '</div>';
  }
  function alerts() {
    var a = S.alerts || [];
    return '<div class="card"><div class="card-header"><span class="card-title">Recent Alerts<span class="nim-sub">Every change of state and every settings change, also while nobody had this page open.</span></span></div>' +
      (a.length ? a.map(function (x) { return '<div class="st-log"><time>' + esc(when(x.at)) + '</time><span class="' + esc(x.state) + '">' + esc(tidy(x.text, true)) + '</span></div>'; }).join('')
        : '<div class="card-body"><div class="nim-empty">No alerts yet. Changes show here as they happen.</div></div>') +
      '<div class="card-body" style="border-top:1px solid var(--border)"><p class="nim-hint" style="margin:0">Problems show here and as a banner on Imaging Overview. Email or incidents can be added later.</p></div></div>';
  }
  function render() {
    $('stBody').innerHTML = verdict() + services() + availability() + uptime() + '<div class="st-cols"><div class="nim-stack">' + versions() + waiting() + '</div><div class="nim-stack">' + alerts() + '</div></div>';
  }
  function load(btn) {
    if (busy) return;
    busy = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Checking...'; }
    if (!D.api) { note('err', 'The Nimbus API is not on this instance yet.'); return; }
    api('/status').then(function (r) {
      busy = false;
      if (btn) { btn.disabled = false; btn.innerHTML = '&#8635; Check Now'; }
      if (r.status !== 200 || !r.json) { note('err', r.error || 'Status could not be loaded.'); return; }
      S = r.json;
      note('', '');
      render();
      clearTimeout(timer);
      timer = setTimeout(function () { if (!document.hidden) load(); else timer = setTimeout(load, 60000); }, 60000);
    });
  }
  function init() {
    $('stCheck').addEventListener('click', function () { load(this); });
    load();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
