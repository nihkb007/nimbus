/* Nimbus: Imaging > Insights (intune_imaging_insights). Nimbus Admin only. Rebuilt to the approved redesign
   (docs/mockups/nimbus-redesign-insights.html). Seven tabs: Summary, Speed, Devices, Places, How Jobs Run, Errors, Platform.
   One range control (24 hours to all time) and one Include Lab Devices switch drive every tab, Errors included.
   Data: GET /v1/insights (IntuneImagingInsights, jobs and their step timeline; uptime from the 5-minute status check; the
   Azure Storage estimate, measured again with part=costs&measure=1 when over 6 hours old), GET /v1/admin/errors (one row per
   problem, notes and Mark Fixed through /admin/errors/<key>/notes), GET /v1/admin/subnets/suggestions (New Networks on
   Places; Add to Site and Not an Office use the same add, dismiss and restore routes as Settings, Suggested Subnets).
   Links: ?tab=<tab> opens a tab (old names: uptime and costs open Platform, reliability opens Errors), ?tab=errors&error=<key>
   opens one error from every job on record. In the phone app (inapp=1) Export PDF shows the report in a sheet. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var X = null, LOADERR = '', days = 30, lab = false, busy = false, again = false, tab = 'summary', plat = 'uptime', PAGE = {}, PER = 8, PRINT = false;
  var TABS = [['summary', 'Summary'], ['speed', 'Speed'], ['devices', 'Devices'], ['places', 'Places'], ['process', 'How Jobs Run'], ['errors', 'Errors'], ['platform', 'Platform']];
  var OLD = { uptime: ['platform', 'uptime'], costs: ['platform', 'cost'], reliability: ['errors', ''] };
  var RANGES = [1, 7, 30, 90, 0];
  var COST_BUSY = false, COST_ERR = '', COST_AUTO = false;
  var DAYN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function trim(s) { return String(s || '').trim(); }
  function href(u) { return window.nimHref ? window.nimHref(u) : u; }
  function ic(n, c) { return '<svg class="i' + (c ? ' ' + c : '') + '"><use href="#i-' + n + '"/></svg>'; }
  function n1(v) { return v === null || v === undefined ? '' : (Math.round(v * 10) / 10).toFixed(1); }
  function mins(v) { if (v === null || v === undefined) return '-'; return v < 1 ? Math.round(v * 60) + ' s' : n1(v) + ' min'; }
  function secs(v) { if (v === null || v === undefined) return '-'; return v < 90 ? Math.round(v) + ' s' : n1(v / 60) + ' min'; }
  function pct(a, b) { return b ? Math.round(100 * a / b) + '%' : '-'; }
  function num(n) { return Math.round(n || 0).toLocaleString('en-US'); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function day(iso) { var d = new Date(iso + 'T12:00:00'); return isNaN(d.getTime()) ? iso : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }); }
  function shortDay(iso) { var d = new Date(String(iso || '').slice(0, 10) + 'T12:00:00'); return isNaN(d.getTime()) ? String(iso || '') : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); }
  function hour(h) { return h === 0 ? '12 AM' : h === 12 ? '12 PM' : h > 12 ? (h - 12) + ' PM' : h + ' AM'; }
  function rangeText() { return days === 1 ? 'the last 24 hours' : days ? 'the last ' + days + ' days' : 'all jobs on record'; }
  function qp(name) {
    var parts = String(window.location.search || '').replace(/^[?]/, '').split('&');
    for (var i = 0; i < parts.length; i++) { var kv = parts[i].split('='); if (kv[0] === name) { try { return decodeURIComponent(kv.slice(1).join('=')); } catch (e) { return ''; } } }
    return '';
  }
  function call(method, path, body) {
    return fetch(D.api + path, { method: method, credentials: 'same-origin', cache: 'no-store', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' }, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        return { status: r.status, json: j && j.result ? j.result : j, error: j && j.error ? j.error.message || '' : (r.status === 200 ? '' : 'HTTP ' + r.status), code: j && j.error ? j.error.code || '' : '' };
      });
    }, function () { return { status: 0, json: null, error: 'ServiceNow did not answer. Check your connection and try again.', code: '' }; });
  }
  function api(path) { return call('GET', path); }

  // ---------- building blocks ----------
  function card(title, sub, body, o) {
    o = o || {};
    return '<section class="i-card"' + (o.id ? ' id="' + o.id + '"' : '') + '><div class="i-hd"><div><h2>' + esc(title) + '</h2>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' + (o.act || '') + '</div><div class="i-bd' + (o.flush ? ' flush' : '') + '">' + body + '</div>' + (o.foot || '') + '</section>';
  }
  function emptyMini(t) { return '<div class="i-empty mini"><p>' + esc(t || 'Nothing in this range yet.') + '</p></div>'; }
  // Rows of one list, a page at a time; the pager shows only when there is more than one page.
  function paged(key, rows) {
    var pages = Math.max(1, Math.ceil(rows.length / PER)), p = Math.min(PAGE[key] || 0, pages - 1);
    return { rows: rows.slice(p * PER, p * PER + PER), pager: pages < 2 ? '' : '<div class="i-pager"><span>' + (p * PER + 1) + ' to ' + Math.min(rows.length, p * PER + PER) + ' of ' + rows.length + '</span>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-pg="' + esc(key) + '" data-to="' + (p - 1) + '"' + (p ? '' : ' disabled="disabled"') + '>Previous</button><button type="button" class="btn btn-secondary btn-sm" data-pg="' + esc(key) + '" data-to="' + (p + 1) + '"' + (p < pages - 1 ? '' : ' disabled="disabled"') + '>Next</button></div>' };
  }
  // cols: [label, right aligned]. The first column is the row's title on a phone; the others show their label.
  function table(key, cols, rows, empty) {
    if (!rows.length) return emptyMini(empty);
    var pg = paged(key, rows);
    return '<div class="i-tw"><table class="i-tbl"><thead><tr>' + cols.map(function (c) { return '<th' + (c[1] ? ' class="r"' : '') + '>' + esc(c[0]) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      pg.rows.map(function (r) {
        return '<tr' + (r.sum ? ' class="sum"' : '') + '>' + r.map(function (v, i) { var c = cols[i]; return '<td' + (i === 0 ? ' class="t"' : ' data-label="' + esc(c[0]) + '"' + (c[1] ? ' class="r' + (v === '' ? ' e' : '') + '"' : (v === '' ? ' class="e"' : ''))) + '>' + v + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>' + pg.pager;
  }
  function itCell(n) { return n ? '<span class="cnt">' + n + '</span>' : '<span class="zero">0</span>'; }
  function ftCell(v) { return v === null || v === undefined ? '<span class="zero">-</span>' : '<span class="' + (v < 85 ? 'wn' : '') + '">' + v + '%</span>'; }
  // A breakdown: name, share bar, devices, typical time to Ready, first-try rate, jobs that needed IT.
  function groups(key, list, head) {
    list = list || [];
    var tot = list.reduce(function (a, g) { return a + g.jobs; }, 0), max = Math.max.apply(null, list.map(function (g) { return g.jobs; }).concat([1]));
    return table(key, [[head], ['Share'], ['Devices', 1], ['To Ready', 1], ['First Try', 1], ['Needed IT', 1]], list.map(function (g) {
      // A site with no country set reads as its name over a quiet note, not a label wrapped over four lines.
      var lb = String(g.label || g.key), nl = ' (no location set)', bare = lb.length > nl.length && lb.slice(-nl.length) === nl;
      return ['<b>' + esc(bare ? lb.slice(0, -nl.length) : lb) + '</b>' + (bare ? '<small class="i-nl">No location set</small>' : ''),'<span class="share"><span class="track"><i style="width:' + (100 * g.jobs / max) + '%"></i></span><em>' + pct(g.jobs, tot) + '</em></span>', g.jobs,
        g.medianMin === null || g.medianMin === undefined ? '<span class="zero">-</span>' : mins(g.medianMin), ftCell(g.firstTryPct), itCell(g.it)];
    }));
  }
  // A tile with somewhere to go is a button to that tab; one without is plain, so nothing looks clickable that is not.
  function tile(k, v, u, d, tone, go) {
    var inner = '<span class="k">' + esc(k) + '</span><span class="v">' + v + (u ? '<small>' + esc(u) + '</small>' : '') + '</span><span class="d">' + d + '</span>';
    if (!go || PRINT) return '<div class="i-tile ' + (tone || '') + '">' + inner + '</div>';
    var name = (TABS.filter(function (t) { return t[0] === go; })[0] || [go, go])[1];
    return '<button type="button" class="i-tile ' + (tone || '') + '" data-tab="' + go + '" title="Open ' + esc(name) + '">' + inner + '</button>';
  }
  // tail finishes the sentence after the change, for example ' vs the 30 days before.' (a period when left out).
  function delta(cur, prev, lowerBetter, unit, tail) {
    if (prev === null || prev === undefined || cur === null || cur === undefined || !prev) return '';
    var d = cur - prev;
    if (Math.abs(d) < 0.05) return '<span class="dl flat">Same as before.</span> ';
    var good = lowerBetter ? d < 0 : d > 0, txt = unit === '%' ? Math.abs(Math.round(100 * d / prev)) + '%' : n1(Math.abs(d)) + ' min';
    return '<span class="dl ' + (good ? 'up' : 'dn') + '">' + (d > 0 ? 'Up ' : 'Down ') + txt + '</span>' + esc(tail || '.') + ' ';
  }
  function setLink(hash, text) { return '<a href="' + esc(href('intune_imaging_settings.do' + hash)) + '">' + esc(text) + '</a>'; }
  function jobLink(n) { return n ? '<a href="' + esc(href('intune_imaging_job.do?job=' + encodeURIComponent(n))) + '">' + esc(n) + '</a>' : '<span class="zero">-</span>'; }
  function stamp(iso) {
    var d = new Date(iso || '');
    if (isNaN(d.getTime())) return '-';
    var o = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
    if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    return d.toLocaleString([], o);
  }
  function more(title, inner, open) { return '<details class="i-more"' + (open || PRINT ? ' open="open"' : '') + '><summary>' + ic('chev') + esc(title) + '</summary><div class="mi">' + inner + '</div></details>'; }

  // ---------- Summary ----------
  function finding() {
    if (!NET || NET.error) return '';
    var n = netRecs().length, w = netWatch().length;
    if (!n) return '<div class="i-find ok" role="status"><span class="ic">' + ic('check') + '</span><div class="tx"><b>No new office network to review.</b><span>' +
      esc(w ? 'Nimbus is watching ' + plural(w, 'network', 'networks') + ' that may be offices, and says so here when one is ready.' : 'Nimbus keeps watching and says so here when a new office network shows up.') + '</span></div></div>';
    return '<div class="i-find" role="status"><span class="ic">' + ic('net') + '</span><div class="tx"><b>' + (n === 1 ? '1 new office network found.' : n + ' new office networks found.') + '</b><span>Devices on ' + (n === 1 ? 'it' : 'them') +
      ' count as Remote and get UNK names until ' + (n === 1 ? 'it is' : 'they are') + ' added to a site.</span></div>' + (PRINT ? '' : '<button type="button" class="btn btn-primary" data-review="1">Review Networks</button>') + '</div>';
  }
  // The Needed IT tile line: what is still open and what came good, in whole sentences.
  function needIt(open, after) {
    if (!open) return after === 1 ? 'It was ready after a retry or IT.' : 'All ' + after + ' were ready after a retry or IT.';
    return (open === 1 ? '1 job still needs attention' : open + ' jobs still need attention') + (after ? ', ' + after + ' ready after a retry or IT.' : '.');
  }
  function summary() {
    var t = X.totals, p = X.previous, f = X.facts, fin = t.ready + t.attention, ft = t.firstTry === undefined ? null : t.firstTry;
    var before = days === 1 ? 'day' : days + ' days';
    var it = t.readyAfterIt === undefined ? t.attention : t.attention + t.readyAfterIt, ftPct = ft === null ? t.firstTryPct : fin ? Math.round(100 * ft / fin) : null;
    var tiles = '<div class="i-tiles">' +
      tile('Devices Imaged', num(t.jobs), '', !days ? 'Since the first Nimbus job.' : p && p.jobs ? delta(t.jobs, p.jobs, false, '%', ' vs the ' + before + ' before.') : esc(p ? 'None in the ' + before + ' before.' : 'Nothing earlier to compare with.'), 'b', 'devices') +
      tile('Typical Time to Ready', t.medianMin === null ? '-' : n1(t.medianMin), t.medianMin === null ? '' : 'min', (p ? delta(t.medianMin, p.medianMin, true) : '') + (t.p90Min !== null ? esc('9 in 10 within ' + mins(t.p90Min) + '.') : 'No finished jobs yet.'), 'b', 'speed') +
      tile('Ready on the First Try', ftPct === null ? '-' : ftPct, ftPct === null ? '' : '%', ft === null ? esc(t.ready + ' ready, ' + t.attention + ' need attention.') : esc(ft + ' of ' + plural(fin, 'finished job', 'finished jobs') + '.') + (t.cancelled ? ' ' + esc(plural(t.cancelled, 'cancelled job', 'cancelled jobs') + ' not counted.') : ''), ftPct !== null && ftPct < 85 ? 'w' : 'g', 'errors') +
      tile('Needed IT', String(it), '', it ? esc(needIt(t.attention, t.readyAfterIt || 0)) : 'No job needed IT.', t.attention ? 'w' : 'g', 'errors') + '</div>';
    var still = Math.max(0, t.jobs - t.ready - t.attention - t.cancelled);
    var parts = [['Ready on the first try', ft === null ? t.ready : ft, 'var(--i-ok)'], ['Ready after a retry or IT', t.readyAfterIt || 0, 'var(--i-wait)'], ['Needs attention', t.attention, 'var(--i-warn)'], ['Cancelled', t.cancelled, 'var(--i-faint)'], ['Still running', still, 'var(--i-bar2)']].filter(function (x) { return x[1]; });
    var ended = t.jobs ? '<div class="i-split" role="img" aria-label="How jobs ended">' + parts.map(function (x) { return '<span style="width:' + (100 * x[1] / t.jobs) + '%;background:' + x[2] + '"></span>'; }).join('') + '</div><ul class="i-ended">' +
      parts.map(function (x) { return '<li><i style="background:' + x[2] + '"></i><span>' + x[0] + '</span><b>' + num(x[1]) + '</b><em>' + pct(x[1], t.jobs) + '</em></li>'; }).join('') + '</ul>' : emptyMini('No jobs in this range.');
    var w = [];
    if (f.fastest) w.push(['Fastest Image', mins(f.fastest.min), f.fastest.number + ', ' + f.fastest.model + ' at ' + f.fastest.site]);
    if (f.busiestDay) w.push(['Busiest Day', day(f.busiestDay.day), plural(f.busiestDay.ready + f.busiestDay.it, 'device', 'devices') + ', ' + f.busiestDay.ready + ' ready on the first try']);
    if (f.topModel) w.push(['Most Imaged Model', f.topModel.model, plural(f.topModel.jobs, 'device', 'devices') + ', typical ' + mins(f.topModel.medianMin)]);
    if (f.slowestStep && f.slowestStep.medianSec) w.push(['Slowest Step', f.slowestStep.name, 'Typical ' + secs(f.slowestStep.medianSec) + ' over ' + plural(f.slowestStep.runs, 'run', 'runs')]);
    if (t.jobs) w.push(['Peak Hour', hour(f.peakHour), 'When most jobs start']);
    if (t.healed) w.push(['Healed Without IT', plural(t.healed, 'step', 'steps'), 'Failed, tried again by itself, and passed']);
    if (t.keptFiles || t.wipes) w.push(['Files Kept / Wiped', t.keptFiles + ' / ' + t.wipes, 'Kept the user\'s files / wiped for good']);
    if (t.userWaitJobs) w.push(['Waited for VPN Sign-In', plural(t.userWaitJobs, 'job', 'jobs'), 'Typical ' + mins(t.userWaitMin) + ' for the user, not counted in time to Ready']);
    w.push(['All Time', plural(X.allTime, 'device', 'devices'), 'Since the first Nimbus job' + (lab ? ', lab included' : '')]);
    return finding() + tiles + '<div class="i-grid21">' + card('Devices Imaged per Day', 'Finished jobs only. Cancelled jobs are left out.', perDay()) + card('How Jobs Ended', esc('Every job that started in ' + rangeText() + '.'), ended) + '</div>' +
      card('Worth Knowing', 'Anything with nothing to show in this range is hidden.', '<div class="i-facts">' + w.map(function (x) { return '<div class="i-fact"><span>' + esc(x[0]) + '</span><b title="' + esc(x[1]) + '">' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div>'; }).join('') + '</div>');
  }
  function perDay() {
    var list = X.perDay || [], W = 600, H = 140, L = 26, T = 8, n = list.length || 1, svg = '';
    var max = Math.max.apply(null, list.map(function (d) { return d.ready + d.it; }).concat([3])), step = Math.max(1, Math.ceil(max / 3)), top = step * 3, bw = (W - L) / n;
    var y = function (v) { return T + H - H * v / top; };
    for (var g = 0; g <= top; g += step) svg += '<line x1="' + L + '" x2="' + W + '" y1="' + y(g) + '" y2="' + y(g) + '" stroke="var(--i-line2)"></line><text x="' + (L - 6) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + '</text>';
    list.forEach(function (d, i) {
      var x = L + i * bw + bw * 0.15, w = Math.max(1, bw * 0.7), lab0 = day(d.day);
      if (d.ready) svg += '<rect x="' + x + '" y="' + y(d.ready) + '" width="' + w + '" height="' + (H * d.ready / top) + '" rx="2" fill="var(--i-ok)"><title>' + esc(lab0 + ': ' + d.ready + ' ready on the first try') + '</title></rect>';
      if (d.it) svg += '<rect x="' + x + '" y="' + y(d.ready + d.it) + '" width="' + w + '" height="' + Math.max(1, H * d.it / top - 1) + '" rx="2" fill="var(--i-warn)"><title>' + esc(lab0 + ': ' + d.it + ' needed a retry or IT') + '</title></rect>';
    });
    // First date starts at the left edge, last ends at the right edge, the middle one is centred: none spills out.
    var marks = list.length > 2 ? [[0, 'start', L], [Math.floor(list.length / 2), 'middle', null], [list.length - 1, 'end', W]] : list.map(function (d, i) { return [i, 'middle', null]; });
    marks.forEach(function (m) { svg += '<text x="' + (m[2] === null ? L + m[0] * bw + bw / 2 : m[2]) + '" y="' + (T + H + 20) + '" text-anchor="' + m[1] + '">' + esc(shortDay(list[m[0]].day)) + '</text>'; });
    return '<svg class="i-chart" viewBox="0 0 ' + W + ' ' + (H + 32) + '" role="img" aria-label="Devices imaged per day">' + svg + '</svg><div class="i-legend"><span><i style="background:var(--i-ok)"></i>Ready on the first try</span><span><i style="background:var(--i-warn)"></i>Needed a retry or IT</span>' +
      (days === 0 ? '<span class="faint">Last ' + list.length + ' days shown.</span>' : '') + '</div>';
  }

  // ---------- Speed ----------
  function speed() {
    var list = X.steps.filter(function (s) { return s.medianSec !== null; }).sort(function (a, b) { return b.medianSec - a.medianSec; });
    var max = Math.max.apply(null, list.map(function (s) { return s.p90Sec || s.medianSec; }).concat([1])), pg = paged('steps', list);
    var rows = list.length ? '<div class="i-step hd"><span>Step</span><span class="rn">Typical, with 9 in 10 mark</span><span class="r">Typical</span><span class="r">9 in 10</span><span class="r rn">Runs</span><span class="r">Failed</span></div>' +
      pg.rows.map(function (s, i) {
        return '<div class="i-step' + (i === pg.rows.length - 1 ? ' last' : '') + '"><b class="sname" title="' + esc(s.name) + '">' + esc(s.name) + '</b><span class="sbar" title="' + esc('Typical ' + secs(s.medianSec) + ', 9 in 10 within ' + secs(s.p90Sec)) + '"><i style="width:' + (100 * s.medianSec / max) + '%"></i>' +
          (s.p90Sec ? '<u style="left:' + Math.min(99.5, 100 * s.p90Sec / max) + '%"></u>' : '') + '</span><span class="r">' + esc(secs(s.medianSec)) + '</span><span class="r faint">' + esc(secs(s.p90Sec)) + '</span><span class="r rn faint">' + s.runs + '</span>' +
          '<span class="r">' + (s.failed ? (PRINT ? '<span class="cnt">' + s.failed + '</span>' : '<button type="button" class="cnt" data-tab="errors" title="' + esc(plural(s.failed, 'failure', 'failures') + '. Open Errors.') + '">' + s.failed + '</button>') : '<span class="zero">0</span>') + '</span></div>';
      }).join('') + pg.pager : emptyMini('No step times in this range yet.');
    var hm = Math.max.apply(null, X.perHour.concat([1])), wm = Math.max.apply(null, X.perWeekday.concat([1])), peak = Math.max.apply(null, X.perHour.concat([0]));
    var hours = '<div class="i-hours" role="img" aria-label="' + esc('Jobs started by hour' + (peak ? ', busiest at ' + hour(X.perHour.indexOf(peak)) : '')) + '">' + X.perHour.map(function (v, h) {
      return '<div title="' + esc(hour(h) + ': ' + plural(v, 'job', 'jobs')) + '"><span class="' + (v && v === peak ? 'pk' : '') + '" style="height:' + (100 * v / hm) + '%"></span></div>';
    }).join('') + '</div><div class="i-hlab"><span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>11 PM</span></div>';
    var week = '<div class="i-week">' + X.perWeekday.map(function (v, i) { return '<div><span class="muted">' + DAYN[i] + '</span><span class="track"><i style="width:' + (100 * v / wm) + '%"></i></span><em>' + v + '</em></div>'; }).join('') + '</div>';
    return card('Where the Time Goes', 'Each step\'s typical time, slowest first. The tick marks where 9 in 10 runs finish.', rows, { flush: true }) +
      '<div class="i-grid2">' + card('By Hour of Day', 'Jobs started, in site time. The busiest hour is gold.', hours) + card('By Day of Week', 'Jobs started on each weekday.', week) + '</div>';
  }

  // ---------- Devices ----------
  var AB_WORDS = { proven: ['Passed', 'ok'], failed: ['Failed', 'bad'], testing: ['Testing Now', 'info'], untested: ['Not Tested Yet', 'wait'] };
  function cap1(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function azureBoot() {
    var A = X.azureBoot || { models: [] }, M = A.models || [];
    if (A.error) return card('Azure Boot by Model', '', emptyMini('Azure Boot results could not be read: ' + A.error));
    if (!A.loader) return card('Azure Boot by Model', 'Azure Boot tests are turned off (setting nimbus.azureboot.loader).', emptyMini('Nothing is tested while the loader is not set.'));
    var body = table('azureboot', [['Model'], ['Maker'], ['Result'], ['Details'], ['Job'], ['When', 1], ['', 1]], M.map(function (m) {
      var w = AB_WORDS[m.state] || [cap1(m.state), ''];
      var det = m.state === 'failed' ? cap1(m.stageText || 'No stage reported.') : m.state === 'untested' ? plural(m.images || 1, 'image', 'images') + ' in this range. Tests on its next device.' : m.state === 'proven' && m.minutes ? 'Came back in ' + mins(m.minutes) + '. Not counted as imaging time.' : m.state === 'testing' ? 'Restarting through Azure Boot on this job.' : '';
      return ['<b>' + esc(m.model) + '</b>', esc(m.maker), '<span class="i-st ' + w[1] + '"><i></i>' + esc(w[0]) + '</span>', '<span class="muted wrap">' + esc(det) + '</span>',
        m.state === 'untested' || !m.job ? '<span class="zero">-</span>' : jobLink(m.job), m.at ? esc(new Date(m.at).toLocaleDateString([], { month: 'short', day: 'numeric' })) : '<span class="zero">-</span>',
        m.state === 'failed' && !PRINT ? '<button type="button" class="btn btn-secondary btn-sm" data-abmaker="' + esc(m.maker) + '" data-abmodel="' + esc(m.model) + '">Retry</button>' : ''];
    }), 'Shows once a model has been imaged.');
    return card('Azure Boot by Model', esc('Each model\'s first image restarts once through Azure Boot to prove it (loader ' + A.loader + '). The test is not counted as imaging time. Retry tests a failed model again on its next device.'), body, { flush: true });
  }
  function abRetry(btn) {
    btn.disabled = true;
    btn.textContent = 'Queuing...';
    call('POST', '/insights/azure-boot/retry', { maker: btn.getAttribute('data-abmaker'), model: btn.getAttribute('data-abmodel'), lab: lab }).then(function (r) {
      if (r.status === 200 && r.json) { toast(r.json.message || 'Queued.'); load(); return; }
      btn.disabled = false;
      btn.textContent = 'Retry';
      toast('Retry did not go through: ' + (r.error || 'no answer') + '.');
    });
  }
  function devices() {
    var hw = X.hardware || {}, seen = hw.seen || 0, disks = hw.disks || 0;
    var facts = [['TPM 2.0', pct(hw.tpm2, seen), hw.tpm2 + ' of ' + plural(seen, 'device', 'devices')], ['Secure Boot On', pct(hw.secureBoot, seen), hw.secureBoot + ' of ' + plural(seen, 'device', 'devices')],
      ['UEFI', pct(hw.uefi, seen), hw.uefi + ' of ' + plural(seen, 'device', 'devices')], ['NVMe Drives', disks ? pct(hw.nvme, disks) : '-', disks ? hw.nvme + ' of ' + plural(disks, 'disk', 'disks') + (hw.sata ? ', ' + hw.sata + ' SATA' : '') : 'No disks reported'],
      ['Typical Memory', hw.memoryMedianGB ? Math.round(hw.memoryMedianGB) + ' GB' : '-', 'The middle device in this range'], ['Devices With Facts', String(seen), 'Reported at the start of the job']];
    var hwBody = seen ? '<div class="i-hw"><div class="i-facts">' + facts.map(function (x) { return '<div class="i-fact"><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div>'; }).join('') + '</div>' +
      '<div>' + table('bios', [['BIOS Version'], ['Devices', 1]], (hw.bios || []).map(function (b) { return ['<span class="mono">' + esc(String(b.key).split(' )').join(')').split('( ').join('(')) + '</span>', b.count]; }), 'No BIOS versions reported.') + '</div></div>' : emptyMini('Shows once devices report their facts in this range.');
    return '<div class="i-grid2">' + card('By Type', 'From each device\'s own chassis type.', groups('type', X.byType, 'Type'), { flush: true }) + card('By Maker', 'Each maker, side by side.', groups('maker', X.byMaker, 'Maker'), { flush: true }) + '</div>' +
      card('By Model', 'A slow driver time points at the model\'s driver pack.', table('models', [['Model'], ['Maker'], ['Devices', 1], ['To Ready', 1], ['Driver Steps', 1], ['First Try', 1], ['Needed IT', 1]],
        X.byModel.map(function (g) { return ['<b>' + esc(g.model) + '</b>', esc(g.maker), g.jobs, esc(mins(g.medianMin)), g.driversMin === null || g.driversMin === undefined ? '<span class="zero">-</span>' : '<span class="' + (g.driversMin > 8 ? 'wn' : '') + '">' + esc(mins(g.driversMin)) + '</span>', ftCell(g.firstTryPct), itCell(g.it)]; })), { flush: true }) +
      azureBoot() + card('Hardware', 'From each device\'s facts at the start of the job.', hwBody);
  }

  // ---------- Places and New Networks ----------
  // Suggestions come from Settings' detection (IntuneImagingNaming.subnetSuggestions); every change uses Settings' routes.
  var NET = null, NET_ACT = {}, NET_DONE = [], NET_SITES = null, NET_BUSY = false, SHEET = null;
  function net24(x) { var s = String(x || ''); return s.slice(-2) === '.0' ? s.slice(0, -2) + '.x' : s; }
  function netList(sg) { return (sg.subnets || []).map(function (x) { return x.subnet; }); }
  function netById(id) { return ((NET && NET.suggestions) || []).filter(function (x) { return x.id === id; })[0] || null; }
  function netRecs() { return ((NET && NET.suggestions) || []).filter(function (x) { return x.level === 'recommended'; }); }
  function netWatch() { return ((NET && NET.suggestions) || []).filter(function (x) { return x.level !== 'recommended'; }); }
  function netFirst(sg) { var f = ''; (sg.subnets || []).forEach(function (x) { if (x.firstSeen && (!f || x.firstSeen < f)) f = x.firstSeen; }); return f; }
  function loadNets() {
    if (!D.api) return;
    api('/admin/subnets/suggestions').then(function (r) {
      NET = r.status === 200 && r.json ? r.json : { error: r.error || 'New networks could not be checked.' };
      if (X) render();
    });
  }
  function loadSites() {
    return api('/admin/sites').then(function (r) {
      NET_SITES = r.status === 200 && r.json ? (r.json.sites || []).filter(function (s) { return s.active; }) : null;
      return r;
    });
  }
  function candCard(sg) {
    var id = esc(sg.id), site = sg.site, a = NET_ACT[sg.id], nets = netList(sg).map(net24).join(', '), first = netFirst(sg);
    var ev = [];
    (sg.reasons || []).forEach(function (x) { ev.push([1, x]); });
    if (site && site.why) ev.push([1, site.why]);
    if (sg.egressHint) ev.push([1, sg.egressHint]);
    (sg.warnings || []).forEach(function (x) { ev.push([2, x]); });
    (sg.notes || []).forEach(function (x) { ev.push([0, x]); });
    var chips = '<span class="i-st ok"><i></i>Recommended</span>' + (site ? '<span class="i-st acc">' + (site.exists ? 'Suggested: ' : 'New site: ') + esc(site.code) + '</span>' : '');
    var acts;
    if (PRINT) acts = '';
    else if (a && a.mode === 'ignore') {
      acts = '<div class="i-inl"><b class="hd-c">' + esc('Hide ' + nets + ' for good?') + '</b><span class="muted">Nimbus stops suggesting it. You can bring it back from Dismissed at the bottom of this card, or in Settings, Sites and Naming.</span>' +
        '<label class="i-lbl" for="why_' + id + '" style="margin:2px 0 0">Why, Optional</label><input class="nim-in" id="why_' + id + '" maxlength="60" placeholder="For example: vendor lab, guest Wi-Fi"/>' + (a.err ? '<p class="i-bad">' + esc(a.err) + '</p>' : '') +
        '<div class="i-acts"><button type="button" class="btn btn-primary btn-sm" data-net="hide" data-id="' + id + '">Hide Network</button><button type="button" class="btn btn-secondary btn-sm" data-net="keep" data-id="' + id + '">Keep It</button></div></div>';
    } else {
      var b = [];
      if (site && site.exists && site.active) b.push('<button type="button" class="btn btn-primary btn-sm" data-net="add" data-id="' + id + '">Add to ' + esc(site.code) + '</button>');
      else b.push('<button type="button" class="btn btn-primary btn-sm" data-net="add" data-id="' + id + '">Add to a Site</button>');
      if (site && !site.exists) b.push('<a class="btn btn-secondary btn-sm" href="' + esc(href('intune_imaging_settings.do#naming')) + '">Create ' + esc(site.code) + ' in Settings</a>');
      b.push('<button type="button" class="btn btn-secondary btn-sm" data-net="ignore" data-id="' + id + '">Not an Office</button>');
      acts = '<div class="i-acts">' + b.join('') + '</div>';
    }
    var jobs = sg.jobs && sg.jobs.length ? '<details class="i-jobs"' + (PRINT ? ' open="open"' : '') + '><summary>' + esc('See the ' + plural(sg.jobCount || sg.jobs.length, 'Job', 'Jobs')) + '</summary>' +
      table('nj_' + sg.id, [['Job'], ['Device'], ['Named For'], ['Day']], sg.jobs.map(function (j) { return [jobLink(j.number), '<span class="mono">' + esc(j.serial || '') + '</span>', esc(j.siteCode || '-'), esc(shortDay(j.day))]; })) +
      (sg.jobCount > sg.jobs.length ? '<p class="faint">' + esc('And ' + (sg.jobCount - sg.jobs.length) + ' more.') + '</p>' : '') + '</details>' : '';
    return '<article class="i-cand"><div class="top"><span class="net">' + esc(nets) + '</span>' + chips + '</div>' +
      '<p>' + esc('Seen on ' + plural(sg.jobCount || 0, 'job', 'jobs') + ' from ' + plural(sg.devices || 0, 'device', 'devices') + (first ? ', since ' + shortDay(first) : '') + '.' + (sg.lastSeen ? ' Last seen ' + shortDay(sg.lastSeen) + '.' : '')) + '</p>' +
      (ev.length ? '<ul class="i-ev">' + ev.map(function (e) { return '<li>' + (e[0] === 1 ? ic('check', 'y') : e[0] === 2 ? ic('warn', 'w') : ic('dash', 'n')) + '<span' + (e[0] ? '' : ' class="faint"') + '>' + esc(e[1]) + '</span></li>'; }).join('') + '</ul>' : '') + acts + jobs + '</article>';
  }
  function doneCard(d, i) {
    return '<article class="i-cand done"><div class="top"><span class="net">' + esc(d.nets) + '</span><span class="i-st ok"><i></i>' + esc(d.label) + '</span></div><p>' + esc(d.text) + '</p>' +
      (d.err ? '<p class="i-bad">' + esc(d.err) + '</p>' : '') + (d.undo && !PRINT ? '<div class="i-acts"><button type="button" class="btn btn-secondary btn-sm" data-net="undo" data-id="' + i + '">Undo</button></div>' : '') + '</article>';
  }
  function networksCard() {
    if (!NET) return card('New Networks', 'Networks devices imaged from that no site claims yet.', '<div class="sk" style="height:14px;width:60%"></div><div class="sk" style="height:14px;width:40%;margin-top:10px"></div>');
    if (NET.error) return card('New Networks', '', '<div class="nim-msg err" style="margin:0">' + esc(NET.error) + '</div>');
    var recs = netRecs(), watch = netWatch(), dis = NET.dismissed || [];
    var head = NET_DONE.map(doneCard).join('');
    head = recs.length || NET_DONE.length ? '<div class="i-cands">' + head + recs.map(candCard).join('') + '</div>' :
      '<div class="i-empty"><div class="big ok">' + ic('check') + '</div><h3>No new office networks.</h3><p>Every network with enough devices on it belongs to a site or was dismissed.</p></div>';
    var homes = watch.length ? '<div class="i-sech" style="margin:18px 0 6px"><h3>Seen, Not Suggested</h3></div><div class="i-homes">' + watch.map(function (sg) {
      var why = (sg.notes || []).concat(sg.reasons || []).concat(sg.warnings || []).join(' ') || 'Not enough devices with the company DNS suffix yet.';
      return '<div class="i-home"><span class="mono hd-c">' + esc(netList(sg).map(net24).join(', ')) + '</span><span class="why faint">' + esc(plural(sg.jobCount || 0, 'job', 'jobs') + ' from ' + plural(sg.devices || 0, 'device', 'devices') + '. ' + why) + '</span>' +
        '<span class="i-st ' + (sg.home ? '' : 'wait') + '"><i></i>' + (sg.home ? 'Likely Home Network' : 'Watching') + '</span></div>';
    }).join('') + '</div>' : '';
    var rule = '<ol class="i-rule"><li>Every job reports the device\'s address, so Nimbus groups jobs by /24 network. Networks that already belong to a site, lab networks and virtual machines are left out.</li>' +
      '<li>' + esc('A network is recommended when ' + plural(NET.minDevices || 2, 'device', 'devices') + ' or more got the company DNS suffix there in the last 30 days, or one did on the same network as a site\'s subnet. It looks back ' + (NET.days || 90) + ' days.') + '</li>' +
      '<li>The suggested site comes from the same network as a site, the site the devices were named for, a subnet next to a site, or where most owners are located. A shared internet address is a hint only.</li>' +
      '<li>A network where devices got another DNS suffix, or a common home router range without the company suffix, is never suggested.</li>' +
      '<li>A dismissed network stays hidden unless 3 more company devices show up there. Remind Me in 30 Days hides it for 30 days.</li></ol>' +
      (NET.domainSet ? '' : '<p class="i-note">' + esc('The company domain is not set, so Nimbus cannot tell office networks from home networks. Set it in ') + setLink('#server', 'Settings, Domain Join') + '.</p>') +
      '<p class="i-note">The numbers behind this live in ' + setLink('#naming', 'Settings, Sites and Naming') + '.</p>';
    var disBody = dis.length ? '<div class="i-homes">' + dis.map(function (d) {
      return '<div class="i-home"><span class="mono hd-c">' + esc(net24(d.subnet)) + '</span><span class="why faint">' + esc((d.reasonText || 'Dismissed') + '.' + (d.note ? ' ' + d.note + '.' : '') + (d.by ? ' ' + d.by : '') + (d.at ? ', ' + shortDay(d.at) : '') + '.' + (d.until ? ' Back on ' + shortDay(d.until) + '.' : '')) + '</span>' +
        (PRINT ? '' : '<button type="button" class="btn btn-secondary btn-sm" data-net="restore" data-sub="' + esc(d.subnet) + '">Bring Back</button>') + '</div>';
    }).join('') + '</div>' : '<p class="faint" style="margin:0">Nothing dismissed.</p>';
    var foot = more('How Nimbus Finds New Networks', rule) + more('Dismissed (' + dis.length + ')', disBody);
    return card('New Networks', recs.length ? esc(plural(recs.length, 'network', 'networks') + ' waiting for a decision. Adding one changes where new jobs on it are named.') : 'Networks devices imaged from that no site claims yet.', head + homes, { id: 'netCard', foot: foot });
  }
  var HOME_NETS = ['192.168.0.0', '192.168.1.0', '192.168.2.0', '192.168.50.0', '192.168.68.0', '192.168.86.0', '192.168.100.0', '10.0.0.0', '10.0.1.0', '10.1.10.0'];
  function netState(n) {
    if (n.site) return '<span class="i-st ok"><i></i>' + esc(n.site) + '</span>';
    var key = String(n.net || '').replace(/[.]x$/, '.0'), sugs = (NET && NET.suggestions) || [], i, k;
    for (i = 0; i < sugs.length; i++) for (k = 0; k < (sugs[i].subnets || []).length; k++) if (sugs[i].subnets[k].subnet === key) {
      var s = sugs[i];
      if (s.level === 'recommended') return '<span class="i-st acc"><i></i>' + esc(s.site ? 'Suggested: ' + s.site.code : 'Suggested') + '</span>';
      return '<span class="i-st ' + (s.home ? '' : 'wait') + '"><i></i>' + (s.home ? 'Likely Home' : 'Watching') + '</span>';
    }
    for (i = 0; NET && NET.dismissed && i < NET.dismissed.length; i++) if (NET.dismissed[i].subnet === key) return '<span class="i-st"><i></i>Dismissed</span>';
    for (i = 0; NET && NET.ignore && i < NET.ignore.length; i++) if (NET.ignore[i] === key) return '<span class="i-st"><i></i>Ignored</span>';
    // A common home router range (a copy of IntuneImagingNaming.HOME_RANGES) that no site claims.
    if (HOME_NETS.indexOf(key) >= 0) return '<span class="i-st"><i></i>Likely Home</span>';
    return '<span class="i-st warn"><i></i>Not in a Site</span>';
  }
  function places() {
    var noLoc = (X.byCountry || []).some(function (g) { return g.key.indexOf('(no location set)') > 0; }), N = X.networks || [];
    var all = table('networks', [['Network'], ['Internet Addresses'], ['Jobs', 1], ['Last Seen'], ['State']], N.map(function (n) {
      return ['<span class="mono hd-c">' + esc(n.net) + '</span>', '<span class="mono faint">' + esc((n.pubs || []).join(', ') || '-') + '</span>', n.jobs, esc(shortDay(n.last)), netState(n)];
    }), 'Shows once devices report their network in this range.');
    return networksCard() + (X.totals.jobs ? '<div class="i-grid2">' + card('By Country', 'From the site whose subnets the device was on. Remote: on no site\'s network.' + (noLoc ? ' Set each site\'s location in ' + setLink('#naming', 'Settings, Sites and Naming') + '.' : ''), groups('country', X.byCountry, 'Country'), { flush: true }) +
      card('By Site', 'Where devices image fastest, and where the first try lets them down.', groups('site', (X.bySite || []).map(function (g) { g.label = g.key + (g.country ? ', ' + g.country : ''); return g; }), 'Site'), { flush: true }) + '</div>' +
      card('All Networks', esc('Every /24 that started an image in ' + rangeText() + ', busiest first.'), all, { flush: true }) : none());
  }
  // One button press on New Networks. Every change goes through Settings' routes and reloads the suggestions after.
  function netClick(b) {
    var c = b.getAttribute('data-net'), id = b.getAttribute('data-id'), sg;
    if (NET_BUSY) return;
    if (c === 'undo') {
      var d = NET_DONE[+id];
      if (!d || !d.undo) return;
      NET_BUSY = true; b.disabled = true; b.textContent = 'Undoing...';
      d.undo().then(function (r) {
        NET_BUSY = false;
        if (r.status === 200) { NET_DONE.splice(+id, 1); toast(d.nets + (d.added ? ' was taken off ' + d.site + '.' : ' is back in the suggestions.')); } else d.err = r.error || 'That did not go through. Try again.';
        NET_SITES = null;
        loadNets();
        render();
      });
      return;
    }
    if (c === 'restore') {
      var sub = b.getAttribute('data-sub');
      NET_BUSY = true; b.disabled = true; b.textContent = 'Bringing Back...';
      call('POST', '/admin/subnets/restore', { subnet: sub }).then(function (r) {
        NET_BUSY = false;
        if (r.status === 200) toast(net24(sub) + ' is back. Nimbus suggests it again when the evidence is there.'); else { b.disabled = false; b.textContent = 'Bring Back'; toast(r.error || 'That did not go through. Try again.'); return; }
        loadNets();
      });
      return;
    }
    sg = netById(id);
    if (!sg) return;
    if (c === 'add') { addSheet(sg); return; }
    if (c === 'ignore') { NET_ACT[id] = { mode: 'ignore' }; render(); var w = $('why_' + id); if (w) w.focus(); return; }
    if (c === 'keep') { delete NET_ACT[id]; render(); return; }
    if (c === 'hide') {
      var a = NET_ACT[id], why = $('why_' + id), note = why ? trim(why.value).slice(0, 60) : '', list = netList(sg), shown = list.map(net24).join(', '), p = Promise.resolve({ status: 200 });
      NET_BUSY = true; b.disabled = true; b.textContent = 'Hiding...';
      list.forEach(function (x) { p = p.then(function (r) { return r.status !== 200 ? r : call('POST', '/admin/subnets/dismiss', { subnet: x, reason: 'not_office', note: note }); }); });
      p.then(function (r) {
        NET_BUSY = false;
        if (r.status !== 200) { a.err = r.error || 'That did not go through. Try again.'; render(); return; }
        delete NET_ACT[id];
        var undo = function () { var q = Promise.resolve({ status: 200 }); list.forEach(function (x) { q = q.then(function (r2) { return r2.status !== 200 ? r2 : call('POST', '/admin/subnets/restore', { subnet: x }); }); }); return q; };
        toast(shown + ' is hidden for good.', function () { undo().then(function (r3) { toast(r3.status === 200 ? shown + ' is back in the suggestions.' : r3.error || 'That did not go through.'); loadNets(); }); });
        loadNets();
      });
    }
  }
  // Add to Site: a confirm sheet with the site picker. Active sites, the suggested one and the likely ones first.
  function addSheet(sg) {
    SHEET = { sg: sg, home: false, err: '', busy: false, opener: document.activeElement };
    sheetDraw();
    if (!NET_SITES) loadSites().then(function (r) { if (!SHEET) return; if (r.status !== 200) SHEET.err = r.error || 'The sites could not be loaded.'; sheetDraw(); });
  }
  function sheetSite() { var s = $('shSite'); return s ? s.value : SHEET && SHEET.sg.site && SHEET.sg.site.exists && SHEET.sg.site.active ? SHEET.sg.site.code : ''; }
  function sheetDraw() {
    var sg = SHEET.sg, nets = netList(sg).map(net24).join(', '), site = sg.site, alts = sg.alternatives || [], pick = $('shSite') ? $('shSite').value : site && site.exists && site.active ? site.code : '';
    var codes = [];
    if (site && site.exists && site.active) codes.push(site.code);
    alts.forEach(function (c) { if (codes.indexOf(c) < 0 && (NET_SITES || []).some(function (s) { return s.code === c; })) codes.push(c); });
    (NET_SITES || []).forEach(function (s) { if (codes.indexOf(s.code) < 0) codes.push(s.code); });
    if (!pick && codes.length) pick = codes[0];
    var opts = NET_SITES ? codes.map(function (c) { return '<option value="' + esc(c) + '"' + (c === pick ? ' selected="selected"' : '') + '>' + esc(c + (site && c === site.code ? ', suggested' : alts.indexOf(c) >= 0 ? ', also likely' : '')) + '</option>'; }).join('') : '';
    var hint = '';
    if (pick && site && pick === site.code) hint = '<p class="i-hint ok">' + ic('check') + ' ' + esc(site.why || 'This is the site Nimbus suggests.') + '</p>';
    else if (pick && alts.indexOf(pick) >= 0) hint = '<p class="i-hint">' + esc(sg.egressHint || pick + ' is also likely for this network.') + '</p>';
    else if (pick) hint = '<div class="nim-msg warn" style="margin:8px 0 0">' + esc('Nimbus has nothing that ties this network to ' + pick + '. Check that the network really is at ' + pick + '.') + '</div>';
    var first = netFirst(sg);
    $('inLayer').innerHTML = '<div class="i-ov" data-scrim="1"><div class="i-dlg" role="dialog" aria-modal="true" aria-labelledby="shT"><h3 id="shT">' + esc('Add ' + nets + ' to a Site') + '</h3><p>New jobs on this network will count as on-site and get that site\'s names. Devices already named keep their names.</p>' +
      (NET_SITES ? (codes.length ? '<label class="i-lbl" for="shSite">Site</label><select class="nim-in" id="shSite">' + opts + '</select>' + hint : '<div class="nim-msg info" style="margin:0">' + esc('No site is turned on yet. Add one in ') + setLink('#naming', 'Settings, Sites and Naming') + '.</div>') : '<p class="faint">' + esc(SHEET.err || 'Loading the sites...') + '</p>') +
      '<dl class="i-kv" style="margin-top:14px"><dt>Network</dt><dd class="mono">' + esc(nets) + '</dd><dt>Seen</dt><dd>' + esc(plural(sg.jobCount || 0, 'job', 'jobs') + ' from ' + plural(sg.devices || 0, 'device', 'devices') + (first ? ' since ' + shortDay(first) : '')) + '</dd>' +
      '<dt>Recorded as</dt><dd>Added by you, with the time, in Recent Alerts</dd></dl>' +
      (SHEET.home ? '<div class="nim-msg warn" style="margin:12px 0 0">' + esc(SHEET.home + ' Add it anyway only if this really is an office network.') + '</div>' : '') +
      (SHEET.err && NET_SITES ? '<p class="i-bad">' + esc(SHEET.err) + '</p>' : '') +
      '<div class="i-acts"><button type="button" class="btn btn-secondary" data-sheet="close">Cancel</button>' + (codes.length && NET_SITES ? '<button type="button" class="btn btn-primary" data-sheet="go" id="shGo">' + esc((SHEET.home ? 'Add Anyway to ' : 'Add to ') + pick) + '</button>' : '') + '</div></div></div>';
    var f = $('shSite') || $('shGo') || $('inLayer').querySelector('button');
    if (f) f.focus();
  }
  function sheetGo(btn) {
    var sg = SHEET.sg, site = sheetSite(), list = netList(sg), shown = list.map(net24).join(', '), body = { subnets: list, site: site };
    if (!site || SHEET.busy) return;
    if (SHEET.home) body.confirmHome = true;
    SHEET.busy = true; btn.disabled = true; btn.textContent = 'Adding...';
    call('POST', '/admin/subnets/add', body).then(function (r) {
      if (!SHEET) return;
      SHEET.busy = false;
      if (r.status !== 200) {
        if (r.code === 'home_range') { SHEET.home = r.error; SHEET.err = ''; } else SHEET.err = r.error || 'That did not go through. Try again.';
        sheetDraw();
        return;
      }
      closeLayer();
      var s = r.json && r.json.site, added = (r.json && r.json.added) || [];
      // Undo saves the site again without the networks this add put on it, like Edit on the Sites table in Settings.
      var undo = s && s.id && added.length ? function () {
        return api('/admin/sites').then(function (g) {
          var cur = g.status === 200 && g.json ? (g.json.sites || []).filter(function (x) { return x.id === s.id; })[0] : null;
          if (!cur) return { status: g.status === 200 ? 404 : g.status, error: g.status === 200 ? 'Site ' + site + ' was not found. Check it in Settings, Sites and Naming.' : g.error };
          return call('POST', '/admin/sites', { id: cur.id, code: cur.code, name: cur.name, subnets: cur.subnets.filter(function (x) { return added.indexOf(x) < 0; }), location: cur.location, active: cur.active, timeZone: cur.timeZone });
        });
      } : null;
      NET_DONE.unshift({ nets: shown, site: site, added: true, label: 'Added to ' + site, text: 'Added just now by you. New jobs on this network count as on-site at ' + site + ' and get ' + site + ' names. Devices already named keep their names. The change is logged in Recent Alerts.', undo: undo });
      toast(shown + ' was added to ' + site + '.');
      NET_SITES = null;
      loadNets();
      render();
    });
  }

  // ---------- How Jobs Run ----------
  function process() {
    return '<div class="i-grid2">' + card('How Jobs Start', 'Device menu, tech code, claim code or assigned ahead.', groups('source', X.bySource, 'Started By'), { flush: true }) + card('How They Finish', 'Entra and Intune, Hybrid, or wiped for good.', groups('finish', X.byFinish, 'Finish'), { flush: true }) + '</div>' +
      '<div class="i-grid2">' + card('Task Sequences', 'Which plan each job ran.', groups('seq', X.bySequence, 'Task Sequence'), { flush: true }) + card('Windows Installed', 'The release and build each device got.', groups('win', X.byWindows, 'Windows'), { flush: true }) + '</div>' +
      '<div class="i-grid2">' + card('Engine Versions', 'The Nimbus engine each job ran on.', groups('engine', X.byEngine, 'Engine'), { flush: true }) + card('USB Stick Versions', 'The boot stick each bench used.', groups('boot', (X.byBoot || []).map(function (g) { g.label = 'Stick ' + g.key; return g; }), 'Stick'), { flush: true }) + '</div>' +
      card('Technicians', 'Who started the jobs.', groups('tech', X.byTech, 'Technician'), { flush: true });
  }

  // ---------- Errors: Where Failures Happen, then one row per problem with its jobs, notes and fix ----------
  var E = null, EERR = '', EBUSY = false, EAGAIN = false, EF = { show: 'open', q: '' }, EDAYS = null, EOPEN = '';
  function eDays() { return EDAYS === null ? days : EDAYS; }
  function errLoad() {
    if (!D.api) return;
    if (EBUSY) { EAGAIN = true; return; }
    EBUSY = true;
    api('/admin/errors?days=' + eDays() + '&lab=' + (lab ? 1 : 0)).then(function (r) {
      EBUSY = false;
      if (EAGAIN) { EAGAIN = false; errLoad(); return; }
      if (r.status === 200 && r.json && r.json.errors) { E = r.json; EERR = ''; } else { E = null; EERR = 'The errors could not be loaded: ' + (r.error || 'no answer') + '.'; }
      if (X) render();
      if (EOPEN) { if (errFind(EOPEN)) drawer(EOPEN); else if (E) { EOPEN = ''; toast('That error is not in the jobs on record any more.'); } }
    });
  }
  function errOpen(g) { return g.state !== 'fixed'; }
  function errFind(key) { if (!E) return null; for (var i = 0; i < E.errors.length; i++) if (E.errors[i].key === key) return E.errors[i]; return null; }
  function sameDay(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  // "Nov 10" or "today" (Today at the start of a sentence); the year only when it is not this year.
  function eDay(ms, cap) {
    if (!ms) return '-';
    var d = new Date(ms), now = new Date();
    if (sameDay(d, now)) return cap ? 'Today' : 'today';
    return d.toLocaleDateString('en-US', d.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function eWhen(ms, cap) { return ms ? eDay(ms, cap) + ', ' + new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '-'; }
  function eRange() { var n = eDays(); return n === 1 ? 'in the last 24 hours' : n ? 'in the last ' + n + ' days' : 'in all the jobs on record'; }
  var CHIPS = { 'new': ['info', 'New'], before: ['wait', 'Seen Before'], back: ['warn', 'Came Back'], fixed: ['ok', 'Fixed'] };
  function chip(g) { var c = CHIPS[g.state] || ['', cap1(g.state)]; return '<span class="i-st ' + c[0] + '"><i></i>' + c[1] + '</span>'; }
  function chipNote(g) {
    if (g.state === 'back' && g.fix) return (g.fix.auto ? 'Resolved automatically ' : 'Fixed ') + eDay(g.fix.at) + ', came back on ' + (g.lastJob || eDay(g.last));
    if (g.state === 'before' && g.older) return 'Also seen in ' + new Date(g.older).toLocaleDateString('en-US', { month: 'long' });
    if (g.state === 'fixed' && g.fix) return (g.fix.auto ? 'Resolved automatically ' : 'Fixed ') + eDay(g.fix.at);
    if (g.proof && g.proof.have) return 'Proof: ' + g.proof.have + ' of ' + g.proof.need + ' jobs';
    return '';
  }
  function ends(g) {
    var e = g.ends || {}, out = [['r', e.retry, 'worked on a retry'], ['s', e.skipped, 'skipped by IT'], ['x', e.stopped, 'stopped the job']].filter(function (x) { return x[1]; });
    out.sort(function (a, b) { return b[1] - a[1]; });
    return out.length ? '<span class="i-ends">' + out.map(function (x) { return '<span class="i-end ' + x[0] + '">' + x[1] + ' ' + x[2] + '</span>'; }).join('') + '</span>' : '<span class="sm">None in this range</span>';
  }
  function endChip(end) { return end === 'retry' ? '<span class="i-end r">Worked on a retry</span>' : end === 'skipped' ? '<span class="i-end s">Skipped by IT</span>' : '<span class="i-end x">Stopped the job</span>'; }
  function errMatch(g) {
    var q = trim(EF.q).toLowerCase();
    if (!q) return true;
    return [g.title, g.step, g.model, g.modelName, g.sequence, g.message, g.reason, g.fix ? g.fix.text : ''].concat((g.list || []).map(function (j) { return j.number + ' ' + j.device; })).join(' ').toLowerCase().indexOf(q) >= 0;
  }
  function errCounts() { var all = E ? E.errors : [], open = all.filter(errOpen).length; return { open: open, fixed: all.length - open, all: all.length }; }
  function errSummary(list) {
    var labTx = lab ? ' Lab runs are shown.' : ' Lab runs are hidden.';
    if (!list.length) return EF.show === 'fixed' ? 'No errors were marked fixed ' + eRange() + '.' : 'No open errors ' + eRange() + '.' + labTx;
    if (EF.show === 'fixed') return plural(list.length, 'fixed error', 'fixed errors') + ' ' + eRange() + '.';
    var devs = {}, back = 0, nd = 0;
    list.forEach(function (g) { if (g.state === 'back') back++; (g.list || []).forEach(function (j) { devs[j.device || j.number] = true; }); });
    for (var k in devs) if (devs.hasOwnProperty(k)) nd++;
    var lead = EF.show === 'all' ? plural(list.length, 'error', 'errors') + ' ' + eRange() + ': ' + list.filter(errOpen).length + ' open and ' + list.filter(function (g) { return !errOpen(g); }).length + ' fixed.' :
      plural(list.length, 'open error', 'open errors') + ' on ' + plural(nd, 'device', 'devices') + ' ' + eRange() + '.';
    return lead + (back ? ' ' + plural(back, 'error', 'errors') + ' came back after a fix.' : '') + labTx;
  }
  function errRows(list) {
    if (EF.show === 'fixed') return table('fixed', [['Error'], ['Jobs'], ['Fixed'], ['What Fixed It']], list.map(function (g) {
      var f = g.fix || {};
      return [chip(g) + '<div style="margin-top:6px"><button type="button" class="nim-linkbtn" data-err="' + esc(g.key) + '" style="color:var(--heading);text-align:left">' + esc(g.title) + '</button></div>', esc((f.jobs || g.jobs) + ' on ' + plural(f.devices || g.devices, 'device', 'devices')),
        esc(eWhen(f.at, true)) + '<span class="sub">' + esc('By ' + (f.by || 'a Nimbus Admin')) + '</span>', '<span class="wrap">' + esc(f.text || '') + '</span>'];
    }));
    return '<div class="i-erh" aria-hidden="true"><span>Error</span><span>Seen On</span><span>First and Last</span><span>How the Jobs Ended</span><span>Newest Job</span></div>' + list.map(function (g) {
      var note = chipNote(g);
      return '<button type="button" class="i-err' + (g.state === 'back' ? ' back' : '') + '" data-err="' + esc(g.key) + '"><div><div class="i-chips">' + chip(g) + (note ? '<span class="faint">' + esc(note) + '</span>' : '') + '</div><div class="ttl">' + esc(g.title) + '</div><span class="sm">' + esc('Step: ' + g.step) + '</span></div>' +
        '<div class="c" data-label="Seen on"><b>' + g.devices + '</b> ' + (g.devices === 1 ? 'device' : 'devices') + '<span class="sm">' + esc(plural(g.jobs, 'job', 'jobs')) + '</span></div>' +
        '<div class="c" data-label="First and last">' + esc(eDay(g.first || (g.fix && g.fix.at), true)) + '<span class="sm">' + esc(g.last ? 'Last ' + eWhen(g.last) : '') + '</span></div>' +
        '<div class="c" data-label="How the jobs ended">' + ends(g) + '</div><div class="c" data-label="Newest job"><span style="color:var(--blue)">' + esc(g.lastJob || '-') + '</span></div></button>';
    }).join('');
  }
  function errEmpty(anyFixed) {
    if (EF.q) return '<div class="i-empty"><div class="big">' + ic('search') + '</div><h3>No errors match your search.</h3><p>Try a step, a model, a task sequence or a job number.</p></div>';
    if (EF.show === 'fixed') return '<div class="i-empty"><div class="big">' + ic('check') + '</div><h3>' + esc('No errors were marked fixed ' + eRange() + '.') + '</h3><p>Open an error and press Mark Fixed when it is corrected.</p></div>';
    return '<div class="i-empty"><div class="big ok">' + ic('check') + '</div><h3>' + esc('No open errors ' + eRange() + '.') + '</h3><p>' + esc(lab ? 'Every job finished without an error, lab runs included.' : 'Every job finished without an error. Lab runs are hidden; turn on Include Lab Devices to see them.') + '</p>' +
      (anyFixed && !PRINT ? '<p class="faint">Fixed errors stay in the <button type="button" class="nim-linkbtn" data-ershow="fixed" style="color:var(--blue)">Fixed list</button>.</p>' : '') + '</div>';
  }
  function errListHtml() {
    var list = E.errors.filter(function (g) { return (EF.show === 'all' || (EF.show === 'open') === errOpen(g)) && errMatch(g); });
    return { sum: errSummary(list), body: list.length ? errRows(list) : errEmpty(errCounts().fixed > 0) };
  }
  // Search changes only the list, so the box keeps its focus.
  function errRefreshList() { if (!E || !$('erList')) return; var h = errListHtml(); $('erSum').textContent = h.sum; $('erList').innerHTML = h.body; }
  function failures() {
    var failing = (X ? X.steps : []).filter(function (s) { return s.failed; }).sort(function (a, b) { return b.failed - a.failed; });
    return '<div class="i-sech"><h3>Where Failures Happen</h3></div><div class="i-grid2">' +
      card('Steps That Fail Most', 'Failures in this range, and how many healed by themselves.', table('fails', [['Step'], ['Runs', 1], ['Failed', 1], ['Healed', 1], ['Skipped', 1]], failing.map(function (s) {
        return ['<b>' + esc(s.name) + '</b>', s.runs, '<span class="cnt">' + s.failed + '</span>', s.healed || '<span class="zero">0</span>', s.skipped || '<span class="zero">0</span>'];
      }), 'No step failed in this range.'), { flush: true }) +
      card('Most Common Reasons', 'What the device said when a step failed.', table('reasons', [['Reason'], ['Times', 1]], (X ? X.failures : []).map(function (m) { return ['<span class="wrap">' + esc(m.text) + '</span>', m.count]; }), 'No failures in this range.'), { flush: true }) + '</div>';
  }
  function errors() {
    var top = X ? failures() : '';
    if (!E) return top + '<div class="i-sech"><h3>Errors to Work</h3></div>' + card('Errors', '', EERR ? '<div class="nim-msg err" style="margin:0">' + esc(EERR) + '</div>' : '<div class="sk" style="height:14px;width:55%"></div><div class="sk" style="height:14px;width:35%;margin-top:10px"></div>');
    var n = errCounts(), h = errListHtml();
    var seg = '<div class="i-seg" role="group" aria-label="Which errors">' + [['open', 'Open', n.open], ['fixed', 'Fixed', n.fixed], ['all', 'All', n.all]].map(function (s) {
      return '<button type="button" data-ershow="' + s[0] + '" aria-pressed="' + (EF.show === s[0]) + '">' + s[1] + '<b>' + s[2] + '</b></button>';
    }).join('') + '</div>';
    var filt = '<div class="i-erf">' + seg + '<label class="i-search">' + ic('search') + '<input id="erQ" type="search" placeholder="Search steps, models, job numbers" aria-label="Search errors" value="' + esc(EF.q) + '"/></label>' +
      '<span class="faint" style="margin-left:auto">' + (EDAYS !== null && EDAYS !== days ? esc('Showing every job on record for the linked error. ') + '<button type="button" class="nim-linkbtn" data-erall="1" style="color:var(--blue)">Use the Page Range</button>' : lab ? 'Lab runs shown.' : 'Lab runs hidden.') + '</span></div>';
    return top + '<div class="i-sech"><h3>Errors to Work</h3></div><section class="i-card"><div class="i-hd"><div><h2>Errors</h2><p id="erSum">' + esc(h.sum) + '</p></div></div>' + filt + '<div id="erList">' + h.body + '</div></section>';
  }
  // Error detail in a drawer: the full message, affected jobs, details, notes, and Mark Fixed for a Nimbus Admin.
  function drawer(key) {
    var g = errFind(key);
    if (!g) return;
    var opener = LAYER_FROM || document.activeElement;
    EOPEN = key;
    var canWrite = !!(E && E.canWrite), fixed = g.state === 'fixed', cut = g.title.indexOf(g.sequence ? ', ' + g.sequence + ': ' : ': '), h1 = cut > 0 ? g.title.slice(0, cut) : g.title;
    var line = 'Step: ' + g.step + '. ' + (g.sequence ? g.sequence + '. ' : '') + (g.model ? g.model + (g.modelName ? ' (' + g.modelName + ')' : '') + '.' : '');
    var msg = g.message ? card('Full Message', esc('From the newest job, ' + (g.messageJob || g.lastJob || '') + '.'), '<pre class="i-log">' + esc(g.message) + '</pre><p class="i-hint">The reason on the row is this message with each job\'s own details taken out, so every job with the same problem lands on one row.</p>') :
      card('Full Message', '', '<p class="faint" style="margin:0">No job with this error is in the last 90 days. The words below were kept when it was marked fixed.</p>');
    var keepPer = PER;
    PER = 1000;
    var jobs = card('Affected Jobs', g.list && g.list.length ? esc(plural(g.jobs, 'job', 'jobs') + ' on ' + plural(g.devices, 'device', 'devices') + (g.jobs > g.list.length ? ', the newest ' + g.list.length + ' shown.' : '.')) : '',
      g.list && g.list.length ? table('aj', [['Job'], ['Device'], ['When'], ['How It Ended']], g.list.map(function (j) { return [jobLink(j.number), '<span class="mono">' + esc(j.device || '-') + '</span>', esc(eWhen(j.at, true)), endChip(j.end)]; })) : '<p class="faint" style="margin:0">' + esc('No jobs ' + eRange() + '.') + '</p>', { flush: !!(g.list && g.list.length) });
    PER = keepPer;
    var kv = [['Step', g.step + (g.stepNo ? ' (step ' + g.stepNo + ')' : '')], ['Task sequence', (g.sequence || '-') + (g.version ? ', version ' + g.version : '')], ['Model', (g.model || '-') + (g.modelName ? ' (' + g.modelName + ')' : '')], ['Reason', g.reason || '-']];
    if (g.first) kv.push(['First seen', eWhen(g.first, true) + (g.firstJob ? ', on ' + g.firstJob : '')]);
    if (g.last) kv.push(['Last seen', eWhen(g.last, true) + (g.lastJob ? ', on ' + g.lastJob : '')]);
    if (g.fix && g.fix.auto) kv.push([g.state === 'back' ? 'Resolved before' : 'Resolved', 'Resolved automatically: ' + (g.fix.proof || g.fix.text) + ', ' + eWhen(g.fix.at, false) + '.']);
    else if (g.fix) kv.push([g.state === 'back' ? 'Fixed before' : 'Fixed', eWhen(g.fix.at, true) + (g.fix.by ? ', by ' + g.fix.by : '') + (fixed && g.fix.text ? ': ' + g.fix.text : '')]);
    if (g.state === 'back' && g.lastJob) kv.push(['Came back', 'Came back on ' + g.lastJob + ', ' + eWhen(g.last, false) + '.']);
    if (g.proof) kv.push(['Automatic resolve', 'Waiting for proof: ' + g.proof.have + ' of ' + g.proof.need + ' jobs ' + (g.proof.since ? 'on engine ' + g.proof.since + ' or later' : 'of this model') + ' have passed this step since it last happened' +
      (g.proof.jobs && g.proof.jobs.length ? ' (' + g.proof.jobs.join(', ') + ').' : '.') + ' Lab jobs and virtual machines do not count.']);
    var details = card('Details', '', '<dl class="i-kv">' + kv.map(function (x) { return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>'; }).join('') + '</dl>');
    var notes = (g.notes || []).length ? '<ol class="i-tl">' + g.notes.map(function (n) { return '<li class="' + (n.fixed ? 'fx' : '') + '"><i></i><div>' + esc(n.text) + '<small>' + esc((n.by || 'A Nimbus Admin') + ', ' + eWhen(n.at, false) + (n.auto ? '. Resolved automatically.' : n.fixed ? '. Marked fixed.' : '')) + '</small></div></li>'; }).join('') + '</ol>' : '<p class="faint" style="margin:0">No notes yet.</p>';
    var did = card('What We Did', 'Notes stay with the error, so the next person knows what was tried.', notes + (canWrite ? '<label class="i-lbl" for="drNote">Add a Note</label><textarea class="nim-in" id="drNote" maxlength="2000" placeholder="What you checked or changed"></textarea><div id="drNoteMsg"></div>' +
      '<div style="margin-top:8px"><button type="button" class="btn btn-secondary btn-sm" data-er="note">Add Note</button></div><p class="i-hint">Up to 2,000 characters.</p>' : '<p class="i-hint">Only a Nimbus Admin can add notes and mark errors fixed. Others see the notes without these boxes.</p>'));
    var fix = canWrite && !fixed ? card('Mark Fixed', 'It moves to the Fixed list. If it happens again, it comes back as Came Back, with your note.', '<label class="i-lbl" for="drFix" style="margin-top:0">What Fixed It</label><textarea class="nim-in" id="drFix" maxlength="2000" placeholder="For example: raised the driver download timeout to 600 s"></textarea><div id="drFixMsg"></div>' +
      '<div style="margin-top:8px"><button type="button" class="btn btn-primary btn-sm" data-er="fix">Mark Fixed</button></div>') : '';
    $('inLayer').innerHTML = '<div class="i-ov dr" data-scrim="1"><aside class="i-drawer" role="dialog" aria-modal="true" aria-labelledby="drT"><div class="dh"><div style="min-width:0">' + chip(g) + '<h3 id="drT">' + esc(h1) + '</h3><span class="faint">' + esc(line) + '</span>' +
      '<div class="i-chips" style="margin-top:10px">' + (g.lastJob ? '<a class="btn btn-secondary btn-sm" href="' + esc(href('intune_imaging_job.do?job=' + encodeURIComponent(g.lastJob))) + '">Open Newest Job</a>' : '') + (fix ? '<button type="button" class="btn btn-primary btn-sm" data-er="jump">Mark Fixed</button>' : '') + '</div></div>' +
      '<button type="button" class="i-x" data-close="1" aria-label="Close">' + ic('x') + '</button></div><div class="db">' + msg + jobs + details + did + fix + '</div></aside></div>';
    LAYER_FROM = opener;
    var x = $('inLayer').querySelector('.i-x');
    if (x) x.focus();
  }
  // The words kept with a note, so the Fixed list can name the error later.
  function errSnap(g) { return { title: g.title, step: g.step, sequence: g.sequence, model: g.model, reason: g.reason, jobs: g.jobs, devices: g.devices }; }
  function errPost(g, text, fixed) { return call('POST', '/admin/errors/' + encodeURIComponent(g.key) + '/notes', { text: text, fixed: fixed, error: errSnap(g) }); }
  function errNote(btn) {
    var g = errFind(EOPEN), box = $('drNote'), text = box ? trim(box.value) : '';
    if (!g) return;
    if (!text) { $('drNoteMsg').innerHTML = '<p class="i-bad">Write the note first.</p>'; box.focus(); return; }
    btn.disabled = true; btn.textContent = 'Adding...';
    errPost(g, text, false).then(function (r) {
      if (r.status !== 200 || !r.json || !r.json.note) { btn.disabled = false; btn.textContent = 'Add Note'; $('drNoteMsg').innerHTML = '<p class="i-bad">' + esc(r.error || 'The note was not saved. Try again.') + '</p>'; return; }
      g.notes = (g.notes || []).concat([r.json.note]);
      drawer(g.key);
      toast('Note added.');
    });
  }
  function errFix(btn) {
    var g = errFind(EOPEN), box = $('drFix'), text = box ? trim(box.value) : '';
    if (!g) return;
    if (!text) { $('drFixMsg').innerHTML = '<p class="i-bad">Say what fixed it before you mark it fixed.</p>'; box.focus(); return; }
    btn.disabled = true; btn.textContent = 'Saving...';
    errPost(g, text, true).then(function (r) {
      if (r.status !== 200 || !r.json) { btn.disabled = false; btn.textContent = 'Mark Fixed'; $('drFixMsg').innerHTML = '<p class="i-bad">' + esc(r.error || 'It was not saved. Try again.') + '</p>'; return; }
      closeLayer();
      EF.show = 'fixed';
      toast(r.json.message || 'Marked fixed. It moved to the Fixed list.');
      errLoad();
    });
  }
  // Export PDF: the open errors as a plain table.
  function errPrint() {
    if (!E) return '<p class="faint">The errors were not loaded.</p>';
    var list = E.errors.filter(errOpen);
    return card('Open Errors', esc(plural(list.length, 'open error', 'open errors') + ' ' + eRange() + (lab ? ', lab runs included.' : ', lab runs hidden.')), table('perr', [['Error'], ['State'], ['Jobs'], ['Last Seen'], ['Newest Job']], list.map(function (g) {
      return ['<span class="wrap">' + esc(g.title) + '</span>', chip(g), esc(g.jobs + ' on ' + plural(g.devices, 'device', 'devices')), esc(eWhen(g.last, true)), esc(g.lastJob || '-')];
    }), 'No open errors.'), { flush: true });
  }

  // ---------- Platform: Uptime and Azure Storage Cost ----------
  // Percent up, never rounded up: 99.996 shows as 99.99%, and 100% only when nothing was down.
  function upPct(p) {
    if (p === null || p === undefined) return '-';
    if (p >= 100) return '100%';
    var f = Math.floor(p * 100) / 100, s = f.toFixed(f >= 99 ? 2 : 1);
    while (s.indexOf('.') > 0 && (s.slice(-1) === '0' || s.slice(-1) === '.')) s = s.slice(0, -1);
    return s + '%';
  }
  function dur(sec) {
    if (sec === null || sec === undefined) return '-';
    var m = Math.round(sec / 60);
    if (sec > 0 && m < 1) m = 1;
    if (m < 60) return m + ' min';
    var h = Math.floor(m / 60);
    if (h < 48) return h + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
    return Math.floor(h / 24) + ' d' + (h % 24 ? ' ' + (h % 24) + ' h' : '');
  }
  function upTone(p) { return p === null || p === undefined ? 'n' : p >= 100 ? 'g' : p >= 99 ? 'w' : 'r'; }
  function platform() {
    var sw = PRINT ? '' : '<div><div class="i-seg" role="group" aria-label="Platform view"><button type="button" data-plat="uptime" aria-pressed="' + (plat === 'uptime') + '">Uptime</button><button type="button" data-plat="cost" aria-pressed="' + (plat === 'cost') + '">Azure Storage Cost</button></div></div>';
    return sw + (plat === 'uptime' ? uptime() : cost());
  }
  function uptime() {
    var A = X.uptime;
    if (!A || !A.tracking) return card('Uptime', '', emptyMini(A && A.error ? 'Uptime could not be read: ' + A.error : 'Uptime tracking starts with the next status check, within 5 minutes.'));
    var S = A.services, all = S[0], tone = upTone(all.pct), downNow = S.filter(function (s) { return s.key !== 'all' && s.up === false; });
    var span = A.young ? 'the time since tracking began' : days === 1 ? 'today' : days ? 'the last ' + days + ' days' : 'the time since tracking began';
    var st = '<div class="i-status ' + tone + '" role="status"><span class="big">' + esc(upPct(all.pct)) + '</span><div class="tx"><b>' + esc(all.pct === null ? 'Uptime tracking has started.' : 'Imaging was available ' + upPct(all.pct) + ' of ' + span + '.') + '</b><span>' +
      esc((downNow.length ? 'Down now: ' + downNow.map(function (s) { return s.name + ' since ' + stamp(s.at); }).join(', ') + '.' : 'All four services are up now' + (all.at ? ', since ' + stamp(all.at) : '') + '.') + ' Goal: 100%. Tracking since ' + stamp(A.since) + '.') + '</span></div>' +
      (downNow.length ? '<span class="i-st bad"><i></i>Down Now</span>' : '<span class="i-st ok"><i></i>All Up Now</span>') + '</div>';
    var longest = (A.outages || []).slice().sort(function (a, b) { return b.lengthSec - a.lengthSec; })[0], ago = A.lastCheck ? Math.max(0, Math.round((Date.now() - new Date(A.lastCheck).getTime()) / 60000)) : null;
    var tiles = '<div class="i-tiles">' +
      tile('Downtime', esc(dur(all.downSec)), '', all.downSec ? esc(all.plannedSec ? dur(all.plannedSec) + ' of it planned, ' + dur(all.downSec - all.plannedSec) + ' not.' : 'None of it planned.') : 'No downtime in this range.', all.downSec ? 'w' : 'g') +
      tile('Outages', String(all.outages), '', esc(all.outages ? all.planned + ' planned, ' + (all.outages - all.planned) + ' unplanned. Overlapping outages count once.' : 'None in this range.'), all.outages ? 'w' : 'g') +
      tile('Longest Outage', longest ? esc(dur(longest.lengthSec)) : '-', '', longest ? esc(longest.name + ', ' + stamp(longest.start) + (longest.planned ? ', planned.' : '.')) : 'None in this range.', 'b') +
      tile('Last Check', ago === null ? '-' : String(ago), ago === null ? '' : 'min ago', esc(A.lastCheck ? 'Checked every 5 minutes. Last at ' + stamp(A.lastCheck) + '.' : 'No check yet.'), ago !== null && ago > 15 ? 'w' : 'g') + '</div>';
    var n = all.cells.length, gap = n > 120 ? '0' : n > 45 ? '1px' : '2px';
    var rows = table('svc', [['Service'], ['Last ' + plural(n, 'Day', 'Days')], ['Uptime', 1], ['Downtime', 1], ['Outages', 1], ['Longest', 1]], S.map(function (s) {
      var now = s.up === false ? 'Down since ' + stamp(s.at) : s.up === null ? 'Not known right now' : s.at ? 'Up since ' + stamp(s.at) : 'Up since tracking began';
      var cells = s.cells.map(function (c) {
        var cls = c[1] === null ? '' : c[1] >= 100 ? 'g' : c[3] ? 'p' : c[1] >= 99 ? 'w' : 'r';
        return '<i class="' + cls + '" title="' + esc(day(c[0]) + ': ' + (c[1] === null ? 'not tracked' : upPct(c[1]) + ' up' + (c[2] ? ', ' + dur(c[2]) + ' down' + (c[3] ? ', planned' : '') : ''))) + '"></i>';
      }).join('');
      return ['<b>' + esc(s.key === 'all' ? 'Imaging, all four services' : s.name) + '</b><span class="sub">' + esc(now) + '</span>', '<span class="i-days" style="grid-template-columns:repeat(' + n + ',minmax(0,1fr));gap:' + gap + '" role="img" aria-label="' + esc(s.name + ': one cell per day') + '">' + cells + '</span>',
        '<span class="' + (s.pct !== null && s.pct < 100 ? 'wn' : '') + '">' + esc(upPct(s.pct)) + '</span>', s.downSec ? esc(dur(s.downSec)) : '<span class="zero">' + (s.pct === null ? '-' : '0') + '</span>', s.outages ? '<span class="cnt">' + s.outages + '</span>' : '<span class="zero">0</span>', esc(s.outages ? dur(s.longestSec) : '-')];
    }));
    var legend = '<div class="i-legend" style="padding:0 10px 6px"><span><i style="background:var(--i-ok)"></i>Up all day</span><span><i style="background:var(--i-info)"></i>Planned downtime only</span><span><i style="background:var(--i-warn)"></i>99% or more</span><span><i style="background:var(--i-bad)"></i>Below 99%</span><span><i style="background:var(--surface2)"></i>Not tracked</span></div>';
    var how = more('How Uptime Is Measured', '<ol class="i-rule"><li>A status check runs every 5 minutes. ServiceNow counts as down when no check ran for over 15 minutes.</li><li>Nimbus Server counts as up while it builds, because builds never delay imaging.</li>' +
      '<li>Azure Storage is up when ServiceNow can read the server\'s answers and the engine container devices download from.</li><li>Planned means the server announced the stop, or its own update explains it. Percentages are never rounded up: 100% only when nothing was down.</li></ol>');
    var outs = table('outages', [['Service'], ['Started'], ['Ended'], ['Length', 1], ['Kind'], ['Cause']], (A.outages || []).map(function (o) {
      return ['<b>' + esc(o.name) + '</b>', esc(stamp(o.start)), o.end ? esc(stamp(o.end)) : '<span class="i-st bad"><i></i>Ongoing</span>', esc(dur(o.lengthSec)), o.planned ? '<span class="i-st info"><i></i>Planned</span>' : '<span class="i-st warn"><i></i>Unplanned</span>', '<span class="wrap">' + esc(o.cause) + '</span>'];
    }), 'No outages in this range. Every check found imaging available.');
    return st + tiles + card('Each Service, Day by Day', 'One cell per day. Point at a cell for its day.', rows + legend, { flush: true, foot: how }) + card('Outages', 'Newest first, in your local time. An outage still going shows Ongoing in Ended.', outs, { flush: true });
  }
  // A month of Azure Storage, worked out on the page from the measured figures, so every number in the formula is the one added up.
  function bytes(b) {
    if (!b) return '0 B';
    var u = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0, v = b;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (i === 0 ? String(v) : v >= 100 ? String(Math.round(v)) : v >= 10 ? String(Math.round(v * 10) / 10) : String(Math.round(v * 100) / 100)) + ' ' + u[i];
  }
  function gRound(g) { return g >= 100 ? Math.round(g) : g >= 0.1 ? Math.round(g * 100) / 100 : Math.round(g * 10000) / 10000; }
  function gbs(b) { return gRound(b / 1073741824); }
  function cents(v) { return Math.round((v || 0) * 100) / 100; }
  function usd(v) { return '$' + cents(v).toFixed(2); }
  function usdLine(v) { return v > 0 && v < 0.005 ? 'Under $0.01' : usd(v); }
  function cost() {
    var C = X.costs || {}, when = C.measured ? stamp(C.measured) : '';
    var btn = PRINT ? '' : '<button type="button" class="btn btn-secondary" id="inCostRefresh"' + (COST_BUSY || !C.azure ? ' disabled="disabled"' : '') + '>' + ic('refresh') + (COST_BUSY ? ' Measuring...' : ' Measure Again') + '</button>';
    var err = COST_ERR ? '<div class="nim-msg err" style="margin:0">' + esc(COST_ERR) + '</div>' : '';
    if (C.error) return err + card('Azure Storage Cost', '', emptyMini('The estimate could not be worked out: ' + C.error));
    if (!C.azure) return card('Azure Storage Cost', '', '<p class="faint" style="margin:0">Azure Storage is not set up yet, so there is nothing to measure. Set it up in ' + setLink('#server', 'Settings, Connections') + '.</p>');
    if (!C.containers) return err + '<div class="i-status c" role="status"><div class="tx"><b>' + (COST_BUSY ? 'Measuring the containers.' : 'Not measured yet.') + '</b><span>Nimbus lists every blob in its five containers, then works out a month from what they hold and what the last 30 days of jobs downloaded. It takes about half a minute.</span></div>' + btn + '</div>';
    var P = C.prices, S = C.storage, DL = C.downloads;
    // Each part to the cent, and the totals from those parts, so the sums can be checked by hand (in GB as shown, rounded).
    var gToday = gbs(S.bytes), gGrow = gbs(S.growthBytes), gAvg = gRound(gToday + gGrow / 2), gDl = gbs(DL.bytes), charged = Math.max(0, gRound(gDl - P.free));
    var part = { storage: cents(gAvg * P.storage), storageLow: cents(gToday * P.storage), storageHigh: cents(gRound(gToday + gGrow) * P.storage), dl: cents(charged * P.egress), dlAll: cents(gDl * P.egress), w: cents(C.writes.count / 10000 * P.writes), r: cents(C.reads.count / 10000 * P.reads) };
    var mid = cents(part.storage + part.dl + part.w + part.r), low = cents(part.storageLow + part.dl + part.w + part.r), high = cents(part.storageHigh + part.dlAll + 2 * (part.w + part.r));
    var st = err + '<div class="i-status c" role="status"><span class="big">' + esc(mid < 0.005 ? 'Under $0.01' : usd(mid)) + '</span><div class="tx"><b>' + esc(mid < 0.005 ? 'Under $0.01 a month, estimated.' : 'About ' + usd(mid) + ' a month, estimated.') + '</b><span>' +
      esc((COST_BUSY ? 'Measuring again, about half a minute. ' : when ? 'Measured ' + when + (C.stale ? ', over ' + (C.keepHours || 6) + ' hours ago. ' : '. ') : '') + 'Likely between ' + usd(low) + ' and ' + usd(high) + '. The Azure invoice is the real figure.') + '</span></div>' + btn + '</div>';
    var tiles = '<div class="i-tiles">' +
      tile('Stored', esc(String(gToday)), 'GB', esc(usdLine(part.storageLow) + ' a month at today\'s size. ' + bytes(S.growthBytes) + ' added in the last 30 days.'), 'b') +
      tile('Downloaded a Month', esc(String(gDl)), 'GB', esc(charged ? usd(part.dl) + ' after the first ' + P.free + ' GB, which are free.' : 'Within the first ' + P.free + ' GB a month, which are free.'), charged ? 'w' : 'g') +
      tile('Operations a Month', esc(num(C.writes.count + C.reads.count)), '', esc(usd(part.w + part.r) + '. Mostly Nimbus Server checking in every minute.'), 'b') +
      tile('Jobs, Last 30 Days', String(C.jobs), '', esc(lab ? 'Lab devices included, as they use the same storage.' : 'Real devices only. Include lab devices to count them too.'), 'b') + '</div>';
    var fr = function (name, eq, val, cls) { return '<div class="i-fr' + (cls ? ' ' + cls : '') + '"><span><b class="hd-c">' + esc(name) + '</b></span><span class="eq">' + esc(eq) + '</span><span class="r">' + esc(val) + '</span></div>'; };
    var formula = fr('Storage', gAvg + ' GB on average over the month (' + gToday + ' GB today, plus half of the ' + gGrow + ' GB added in the last 30 days) × $' + P.storage + ' per GB', usd(part.storage)) +
      fr('Downloads', gDl + ' GB; the first ' + P.free + ' GB a month are free, so ' + charged + ' GB × $' + P.egress + ' per GB', usd(part.dl)) +
      fr('Writes', num(C.writes.count) + ' ÷ 10,000 × $' + P.writes, usd(part.w)) + fr('Reads', num(C.reads.count) + ' ÷ 10,000 × $' + P.reads, usd(part.r)) +
      fr('Total a month', usd(part.storage) + ' + ' + usd(part.dl) + ' + ' + usd(part.w) + ' + ' + usd(part.r), usd(mid), 'tot') +
      fr('Low', 'Storage stays at today\'s ' + gToday + ' GB: ' + usd(part.storageLow) + ' + ' + usd(part.dl) + ' + ' + usd(part.w) + ' + ' + usd(part.r), usd(low)) +
      fr('High', 'Another ' + gGrow + ' GB stored (' + usd(part.storageHigh) + '), no free downloads (' + usd(part.dlAll) + ') and twice the operations (' + usd(2 * (part.w + part.r)) + ')', usd(high)) +
      '<p class="i-note">' + esc((P.changed && P.changed.length ? 'Prices from Settings, Azure Prices.' : 'Default prices: Azure Blob Hot LRS in a US region, in US dollars.') + ' Copy your own from the Azure invoice into ') + setLink('#costs', 'Settings, Costs') + '.</p>';
    var blobs = 0;
    C.containers.forEach(function (c) { blobs += c.blobs; });
    var stRows = C.containers.map(function (c) {
      var state = c.none ? 'No container set' : c.missing ? 'Not created yet' : c.error ? c.error : '';
      return ['<b class="mono">' + esc(c.name || '-') + '</b><span class="sub">' + esc(c.label + (state ? '. ' + state : '') + (c.partial ? '. Over 300,000 blobs: only the first ones were counted' : '')) + '</span>', num(c.blobs), esc(bytes(c.bytes)), esc(c.addedBytes ? bytes(c.addedBytes) : '-'), esc(usdLine(c.cost))];
    });
    var sumRow = ['All five', num(blobs), esc(bytes(S.bytes)), esc(bytes(S.growthBytes)), esc(usd(part.storageLow))];
    sumRow.sum = true;
    stRows.push(sumRow);
    var keepPer = PER;
    PER = 100;
    var stored = table('cont', [['Container'], ['Blobs', 1], ['Size', 1], ['Added, 30 Days', 1], ['A Month', 1]], stRows) + '<p class="i-note" style="padding:0 10px">' + esc('A month at today\'s size: GB stored × $' + P.storage + ' per GB. Folder entries are not blobs and are not counted.') + '</p>';
    var each = function (b, k) { return k ? bytes(b / k) : '-'; };
    var dlText = {
      engine: function (d) { return ['Engine files', d.count ? d.count + ' jobs × ' + each(d.bytes, d.count) + ': the start screens, then the job\'s engine' + (DL.engineVersion ? ' (Current: ' + DL.engineVersion + ')' : '') : 'No jobs in the last 30 days']; },
      library: function (d) { return ['Library files', d.files ? d.files + ' files the plans name: branding images, scripts and packages' : 'None: the plans name no library files']; },
      ppkg: function (d) { return ['Enrollment package', d.count ? d.count + ' Entra joins × ' + bytes(d.each) : 'No Entra joins in the last 30 days']; },
      boot: function (d) { return ['Boot media', d.known === false ? 'The system log could not be read, so not counted' : d.count ? d.count + ' ISO downloads × ' + each(d.bytes, d.count) + ', from the system log' : 'No ISO downloads in the system log']; },
      userstate: function (d) { return ['User files', d.count ? d.count + ' saved, each read back once after the wipe' : 'None saved in the last 30 days']; },
      windows: function (d) { return ['Nimbus Windows images', d.count + ' jobs installed a Windows image kept in Azure']; }
    };
    var dlRows = DL.items.map(function (d) { var t = dlText[d.key] ? dlText[d.key](d) : [d.key, '']; return ['<b>' + esc(t[0]) + '</b><span class="sub">' + esc(t[1]) + '</span>', esc(bytes(d.bytes))]; });
    var dlSum = ['All downloads, ' + esc(usd(part.dl)) + '<span class="sub">' + esc(charged ? charged + ' GB over the free ' + P.free + ' GB × $' + P.egress + ' per GB.' : 'The first ' + P.free + ' GB a month are free, so nothing is charged. Without that allowance: ' + usd(part.dlAll) + '.') + '</span>', esc(bytes(DL.bytes))];
    dlSum.sum = true;
    dlRows.push(dlSum);
    var downloads = table('dl', [['What'], ['Size', 1]], dlRows) + '<p class="i-note" style="padding:0 10px">Windows and drivers are not counted: devices download them from Microsoft and the makers, not from Azure. Uploads into Azure are free.</p>';
    var top = table('top', [['Blob'], ['Size', 1]], (C.top || []).map(function (t) { return ['<span class="mono wrap">' + esc(t.name) + '</span><span class="sub">' + esc(t.label) + '</span>', esc(bytes(t.bytes))]; }), 'The containers are empty.');
    var opText = function (kind, o) {
      if (o.key === 'logs') return ['Log uploads', o.uploads + ' uploads × up to ' + o.perJob + ' log files each'];
      if (o.key === 'requests') return ['Nimbus Server requests', o.requests + ' requests in 30 days × ' + (kind === 'w' ? '2 (the request and its answer)' : '3 (Nimbus Server reads it, ServiceNow reads the answer)')];
      if (o.key === 'server') return ['Nimbus Server checking in', o.servers ? plural(o.servers, 'server', 'servers') + ' × 43,200 turns a month × ' + (kind === 'w' ? (1 + o.lists) + ' (its status, and ' + o.lists + ' lists of requests and answers)' : '1 (the boot image states)') : 'No server checked in this week'];
      if (o.key === 'status') return ['The 5-minute status check', '8,640 checks × ' + (kind === 'w' ? '2 lists' : plural(o.servers || 0, 'server status', 'server statuses'))];
      return ['Downloads above', C.hns ? 'One per file, or per 4 MiB of a large file on this Data Lake account' : 'One per file'];
    };
    var opRows = function (kind, list, label, total, money) {
      var rows = list.map(function (o) { var t = opText(kind, o); return ['<b>' + esc(t[0]) + '</b><span class="sub">' + esc(t[1]) + '</span>', num(o.count)]; }), s = [esc(label + ', ' + usd(money)), num(total)];
      s.sum = true;
      rows.push(s);
      return rows;
    };
    var ops = '<div class="i-grid2">' + table('opw', [['Writes and Lists'], ['A Month', 1]], opRows('w', C.writes.items, 'All writes', C.writes.count, part.w)) + table('opr', [['Reads'], ['A Month', 1]], opRows('r', C.reads.items, 'All reads', C.reads.count, part.r)) + '</div>';
    PER = keepPer;
    return st + tiles + card('How It Is Worked Out', 'Each part to the cent, then added up.', formula) + card('What Nimbus Stores', 'Every blob in the five Nimbus containers, counted and summed.', stored, { flush: true }) +
      '<div class="i-grid2">' + card('Downloads From Azure, Last 30 Days', 'What devices and technicians fetched.', downloads, { flush: true }) + card('Largest Blobs', 'The five biggest. Nimbus never deletes anything in Azure.', top, { flush: true }) + '</div>' +
      card('Operations, a Month', 'Every call to Azure is billed per 10,000.', ops, { flush: true }) +
      '<p class="i-foot">This is an estimate, not a bill. Cost Management in the Azure portal shows what the storage account costs each month. Nimbus Server is taken to check in every 60 seconds, its default. Small reads, such as technicians opening logs, are left out.</p>';
  }
  function measureCosts() {
    if (COST_BUSY || !X) return;
    COST_BUSY = true;
    COST_ERR = '';
    if (tab === 'platform') render();
    api('/insights?part=costs&lab=' + (lab ? 1 : 0) + '&measure=1').then(function (r) {
      COST_BUSY = false;
      if (r.status === 200 && r.json && r.json.costs) { if (X) X.costs = r.json.costs; } else COST_ERR = 'The containers could not be measured: ' + (r.error || 'no answer') + '.';
      if (tab === 'platform') render();
    });
  }

  // ---------- States ----------
  function skeleton() {
    var b = function (h, w) { return '<div class="sk" style="height:' + h + 'px;' + (w ? 'width:' + w : '') + '"></div>'; };
    return '<div class="i-tiles" aria-busy="true" aria-label="Loading">' + [1, 2, 3, 4].map(function () { return '<div class="i-card" style="padding:14px 16px;display:grid;gap:10px">' + b(10, '50%') + b(28, '40%') + b(10, '80%') + '</div>'; }).join('') + '</div>' +
      '<div class="i-grid21"><div class="i-card" style="padding:16px;display:grid;gap:12px">' + b(14, '30%') + b(150) + '</div><div class="i-card" style="padding:16px;display:grid;gap:12px">' + b(14, '40%') + b(12) + b(12) + b(12) + b(12) + '</div></div>' +
      '<p class="i-foot">' + esc('Reading the jobs in ' + rangeText() + '.') + '</p>';
  }
  function failedState() {
    return '<div class="i-card"><div class="i-empty"><div class="big bad">' + ic('warn') + '</div><h3>Insights could not be loaded.</h3><p>' + esc('ServiceNow did not answer the insights request (' + (LOADERR || 'no answer') + '). Nothing is lost; the jobs are still recorded.') + '</p>' +
      '<div class="i-acts" style="justify-content:center;margin-top:6px"><button type="button" class="btn btn-primary" data-retry="1">' + ic('refresh') + ' Try Again</button><a class="btn btn-secondary" href="' + esc(href('intune_imaging_status.do')) + '">Open Status</a></div></div></div>';
  }
  function none() {
    return '<div class="i-card"><div class="i-empty"><div class="big">' + ic('chart') + '</div><h3>' + esc('No jobs in ' + rangeText() + '.') + '</h3><p>' + esc('Insights fill in as soon as a device is imaged. Pick a longer range' + (lab ? '' : ' or include lab devices') + ' to see older jobs.') + '</p>' +
      (PRINT ? '' : '<div class="i-acts" style="justify-content:center;margin-top:6px">' + (days && days < 90 ? '<button type="button" class="btn btn-primary" data-days="90">Show 90 Days</button>' : '') + (lab ? '' : '<button type="button" class="btn btn-secondary" data-lab="1">Include Lab Devices</button>') + '</div>') + '</div></div>';
  }

  // ---------- Page ----------
  function body(t) {
    var empty = X.totals.jobs === 0;
    if (t === 'errors') return errors();
    if (t === 'platform') return platform();
    if (t === 'places') return places();
    if (empty) return t === 'summary' ? finding() + none() : none();
    return t === 'speed' ? speed() : t === 'devices' ? devices() : t === 'process' ? process() : summary();
  }
  function showTab(x) {
    var row = document.querySelector('#inBody .i-tabs'), sel = row ? row.querySelector('[aria-selected="true"]') : null;
    if (!row || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = x || 0;
    if (!sel) return;
    var a = sel.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft, z = a + sel.offsetWidth;
    if (a < row.scrollLeft) row.scrollLeft = Math.max(0, a - 16); else if (z > row.scrollLeft + row.clientWidth) row.scrollLeft = z - row.clientWidth + 16;
  }
  function render() {
    var nOpen = E ? errCounts().open : 0, nNet = NET && !NET.error ? netRecs().length : 0, b;
    var chips = document.querySelectorAll('[data-days]');
    for (var i = 0; i < chips.length; i++) if (chips[i].parentNode && chips[i].parentNode.id === 'inRange') chips[i].setAttribute('aria-pressed', String(String(days) === chips[i].getAttribute('data-days')));
    if ($('inLab')) $('inLab').setAttribute('aria-pressed', String(lab));
    var tabs = '<div class="i-tabs" role="tablist" aria-label="Insights sections">' + TABS.map(function (t) {
      var p = t[0] === 'places' && nNet ? '<span class="i-pill warn">' + nNet + '</span>' : t[0] === 'errors' && nOpen ? '<span class="i-pill bad">' + nOpen + '</span>' : '';
      return '<button type="button" class="i-tab" role="tab" data-tab="' + t[0] + '" aria-selected="' + (tab === t[0]) + '" tabindex="' + (tab === t[0] ? '0' : '-1') + '">' + t[1] + p + '</button>';
    }).join('') + '</div>';
    var oldRow = document.querySelector('#inBody .i-tabs'), rowX = oldRow ? oldRow.scrollLeft : 0;
    if (!X) b = LOADERR ? failedState() : skeleton();
    else b = body(tab);
    var foot = !X || tab === 'errors' ? '' : tab === 'platform' ? (plat === 'uptime' ? 'Recorded by the 5-minute status check. Worked out ' + new Date(X.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.' : '') :
      (lab ? 'Real and lab devices' : 'Real devices only') + '. Worked out ' + new Date(X.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' from every job and its timeline.';
    $('inBody').innerHTML = tabs + '<div class="i-stack" role="tabpanel">' + b + (foot ? '<p class="i-foot">' + esc(foot) + '</p>' : '') + '</div>';
    showTab(rowX);
  }
  // Export PDF: every tab in one light, print-ready report in its own window; the print dialog saves it as a PDF. The page's own
  // styles are copied from the live stylesheet, so the report looks like the page, in light colours.
  var PRINT_CSS = ':root{--bg:#fff;--card:#fff;--surface2:#eef2f7;--border:#d9e0e8;--heading:#0f1b27;--text:#263544;--text2:#5d6d7c;--blue:#2563a8;--fg-green:#16865a;--fg-amber:#b7791f;--fg-red:#c0392b;--fg-violet:#6b4fbb;--btn-pri-bg:#b7791f}' +
    '*{box-sizing:border-box}html,body{margin:0;background:#fff;color:var(--text);font:12.5px/1.5 "Segoe UI",system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}@page{size:A4 portrait;margin:14mm 12mm}' +
    '.cover{background:linear-gradient(120deg,#0f2a44,#2563a8);color:#fff;border-radius:10px;padding:18px 22px;margin-bottom:16px}.cover h1{margin:0;font-size:22px}.cover p{margin:4px 0 0;opacity:.85;font-size:12px}' +
    '.sec{font-size:13px;font-weight:800;color:var(--blue);letter-spacing:.1em;text-transform:uppercase;margin:20px 0 10px;border-bottom:2px solid var(--border);padding-bottom:4px;break-after:avoid}' +
    '.ins .i-card,.ins .i-tile,.ins .i-status,.ins .i-cand{break-inside:avoid}.ins .i-pager,.ins .i-tabs,.ins button,.ins .btn{display:none}@media print{.ins-print{container-type:normal}.ins .i-tiles{grid-template-columns:repeat(4,minmax(0,1fr))}}' +
    '.ins .i-tile .v{font-size:22px}.ins details.i-more summary svg{display:none}.nim-msg{padding:8px 12px;border:1px solid var(--border);border-radius:8px}.foot{font-size:10px;color:var(--text2);margin-top:12px;border-top:1px solid var(--border);padding-top:6px}';
  function pageRules() {
    var out = [], ss = document.styleSheets, i, k, rs;
    for (i = 0; i < ss.length; i++) {
      try { rs = ss[i].cssRules; } catch (e) { continue; }
      for (k = 0; rs && k < rs.length; k++) { var t = rs[k].cssText || ''; if (t.indexOf('.ins') >= 0 || t.indexOf('insk') >= 0) out.push(t); }
    }
    return out.join('');
  }
  function printReport() {
    if (!X) return;
    var keep = [PER, tab, plat], period = days === 1 ? 'Last 24 hours' : days ? 'Last ' + days + ' days' : 'All time', html = '';
    PER = 100000;
    PRINT = true;
    try {
      TABS.forEach(function (t) {
        tab = t[0];
        if (t[0] === 'errors') html += '<div class="sec">Errors</div><div class="i-stack">' + (X ? failures() : '') + errPrint() + '</div>';
        else if (t[0] === 'platform') { plat = 'uptime'; html += '<div class="sec">Uptime</div><div class="i-stack">' + uptime() + '</div>'; plat = 'cost'; html += '<div class="sec">Azure Storage Cost</div><div class="i-stack">' + cost() + '</div>'; }
        else html += '<div class="sec">' + esc(t[1]) + '</div><div class="i-stack">' + body(t[0]) + '</div>';
      });
    } finally { PRINT = false; PER = keep[0]; tab = keep[1]; plat = keep[2]; }
    var sprite = $('inSprite') ? $('inSprite').outerHTML : '';
    var doc = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc('Nimbus Imaging Insights, ' + period) + '</title><style>' + PRINT_CSS + pageRules() + '</style></head><body>' + sprite +
      '<div class="ins ins-print"><div class="cover"><h1>Nimbus Imaging Insights</h1><p>' + esc(period + ', ' + (lab ? 'real and lab devices' : 'real devices only') + '. Made ' + new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + ' from every job and its timeline.') + '</p></div>' +
      html + '<div class="foot">Nimbus, Imaging Insights. Figures come from each job and its step timeline in ServiceNow.</div></div></body></html>';
    // The phone app cannot print or open a window: the same report shows in a sheet.
    if (window.nimInapp && window.nimInapp() && window.nimSheetDoc) { window.nimSheetDoc('Imaging Insights, ' + period, doc); return; }
    var w = window.open('', '_blank');
    if (!w) { $('inNote').innerHTML = '<div class="nim-msg warn">Your browser blocked the report window. Allow pop-ups for this site and press Export PDF again.</div>'; return; }
    w.document.open();
    w.document.write(doc);
    w.document.close();
    setTimeout(function () { try { w.focus(); w.print(); } catch (e) { /* the window stays open to print by hand */ } }, 400);
  }
  var TOAST_T = null, LAYER_FROM = null;
  function toast(msg, undo) {
    var old = $('inToast');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (TOAST_T) clearTimeout(TOAST_T);
    var t = document.createElement('div');
    t.className = 'i-toast';
    t.id = 'inToast';
    t.setAttribute('role', 'status');
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button type="button">Undo</button>' : '');
    $('insRoot').appendChild(t);
    if (undo) t.querySelector('button').onclick = function () { if (t.parentNode) t.parentNode.removeChild(t); undo(); };
    TOAST_T = setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, undo ? 7000 : 4200);
  }
  function closeLayer() {
    $('inLayer').innerHTML = '';
    SHEET = null;
    EOPEN = '';
    var f = LAYER_FROM;
    LAYER_FROM = null;
    try { if (f && f.focus && document.body.contains(f)) f.focus(); } catch (e) { /* gone */ }
  }
  function load() {
    if (busy) { again = true; return; }
    busy = true;
    LOADERR = '';
    if (!X) render();
    api('/insights?days=' + days + '&lab=' + (lab ? 1 : 0)).then(function (r) {
      busy = false;
      if (again) { again = false; load(); return; }
      if (r.status !== 200 || !r.json) { LOADERR = r.error || 'no answer'; X = null; render(); return; }
      X = r.json;
      PAGE = {};
      render();
      // A measurement over 6 hours old (or none yet) is taken again in the background, once per visit.
      if (!COST_AUTO && X.costs && X.costs.azure && X.costs.stale) { COST_AUTO = true; measureCosts(); }
    });
  }
  function save() { try { localStorage.setItem('nimbus_insights', JSON.stringify({ days: days, lab: lab, tab: tab, plat: plat })); } catch (e) { /* not kept */ } }
  function setTab(t) {
    if (OLD[t]) { if (OLD[t][1]) plat = OLD[t][1]; t = OLD[t][0]; }
    if (!TABS.some(function (x) { return x[0] === t; })) t = 'summary';
    tab = t;
  }
  function go(t) { setTab(t); save(); render(); var p = $('inBody'); if (p && p.getBoundingClientRect().top < 0) p.scrollIntoView({ block: 'start' }); }
  function init() {
    if (!D.api) { $('inNote').innerHTML = '<div class="nim-msg err">The Nimbus API is not on this instance yet.</div>'; return; }
    try { var sv = JSON.parse(localStorage.getItem('nimbus_insights') || 'null'); if (sv) { days = RANGES.indexOf(sv.days) >= 0 ? sv.days : 30; lab = !!sv.lab; if (sv.plat === 'cost') plat = 'cost'; if (sv.tab) setTab(sv.tab); } } catch (e) { /* defaults */ }
    var qt = qp('tab');
    if (qt) setTab(qt);
    // A link to one error (?tab=errors&error=<key>) opens it, from every job on record.
    var qe = qp('error');
    if (/^[0-9a-f]{64}$/.test(qe)) { tab = 'errors'; EOPEN = qe; EDAYS = 0; }
    if (window.nimInapp && window.nimInapp() && $('inPdfTx')) $('inPdfTx').textContent = 'View Report';
    document.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target : null;
      if (!el || !el.closest('#insRoot')) return;
      var scrim = el.closest('[data-scrim]');
      if (scrim && el === scrim) { closeLayer(); return; }
      if (el.closest('[data-close]')) { closeLayer(); return; }
      var t = el.closest('button,[data-err]');
      if (!t || t.disabled) return;
      var a;
      if ((a = t.getAttribute('data-sheet'))) { if (a === 'close') closeLayer(); else sheetGo(t); return; }
      if ((a = t.getAttribute('data-er'))) {
        if (a === 'note') errNote(t);
        else if (a === 'fix') errFix(t);
        else if (a === 'jump') { var fx = $('drFix'); if (fx) { fx.scrollIntoView({ block: 'center' }); fx.focus(); } }
        return;
      }
      if (t.getAttribute('data-err')) { LAYER_FROM = t; drawer(t.getAttribute('data-err')); return; }
      if (t.getAttribute('data-net')) { netClick(t); return; }
      if ((a = t.getAttribute('data-ershow'))) { EF.show = a; render(); return; }
      if (t.getAttribute('data-erall')) { EDAYS = null; errLoad(); render(); return; }
      if ((a = t.getAttribute('data-plat'))) { plat = a; save(); render(); return; }
      if (t.getAttribute('data-days') !== null) { days = parseInt(t.getAttribute('data-days'), 10) || 0; EDAYS = null; save(); render(); load(); errLoad(); return; }
      if (t.id === 'inLab' || t.getAttribute('data-lab')) { lab = !lab; save(); render(); load(); errLoad(); return; }
      if (t.getAttribute('data-tab')) { go(t.getAttribute('data-tab')); return; }
      if (t.getAttribute('data-pg')) { PAGE[t.getAttribute('data-pg')] = parseInt(t.getAttribute('data-to'), 10) || 0; render(); return; }
      if (t.getAttribute('data-review')) { go('places'); var c = $('netCard'); if (c) c.scrollIntoView({ block: 'start' }); return; }
      if (t.getAttribute('data-retry') || t.id === 'inReload') { load(); errLoad(); loadNets(); return; }
      if (t.id === 'inCostRefresh') { measureCosts(); return; }
      if (t.id === 'inPdf') { printReport(); return; }
      if (t.getAttribute('data-abmodel')) abRetry(t);
    });
    document.addEventListener('change', function (e) { if (e.target && e.target.id === 'shSite' && SHEET) { SHEET.home = false; SHEET.err = ''; sheetDraw(); } });
    document.addEventListener('input', function (e) { if (e.target && e.target.id === 'erQ') { EF.q = e.target.value; errRefreshList(); } });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && $('inLayer') && $('inLayer').innerHTML) { e.preventDefault(); closeLayer(); return; }
      var el = e.target;
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && el && el.getAttribute && el.getAttribute('role') === 'tab') {
        var ix = 0, k;
        for (k = 0; k < TABS.length; k++) if (TABS[k][0] === tab) ix = k;
        var nx = TABS[(ix + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0];
        go(nx);
        var bt = document.querySelector('.i-tab[data-tab="' + nx + '"]');
        if (bt) bt.focus();
      }
    });
    render();
    load();
    errLoad();
    loadNets();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
