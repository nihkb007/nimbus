/* Nimbus: task sequence list (intune_imaging_sequences). Sequence Builders and Nimbus Admins. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var BADGE = { approved: 'badge-success', draft: 'badge-neutral', awaiting_approval: 'badge-warning', retired: 'badge-neutral' };
  var LABEL = { approved: 'Approved', draft: 'Draft', awaiting_approval: 'Awaiting approval', retired: 'Retired' };
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function day(iso) { var d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); }
  function note(kind, text) { $('tsNote').innerHTML = text ? '<div class="nim-msg ' + kind + '">' + esc(text) + '</div>' : ''; }
  function api(method, path, body) {
    return fetch(D.api + path, { method: method, credentials: 'same-origin', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' },
      body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        var err = j && j.error ? j.error.message : '';
        if (j && j.result && typeof j.result === 'object') j = j.result;
        return { status: r.status, json: j, error: err || (r.status < 300 ? '' : 'HTTP ' + r.status) };
      });
    }, function () { return { status: 0, json: null, error: 'ServiceNow did not answer.' }; });
  }
  function open(id) { window.location.href = window.nimHref('intune_imaging_sequence.do?id=' + encodeURIComponent(id)); }
  var ALL = [], OFF_KEY = 'nimSeqShowOff', showOff = false;
  try { showOff = window.localStorage.getItem(OFF_KEY) === '1'; } catch (e) { showOff = false; }
  function setShowOff(on) {
    showOff = !!on;
    try { window.localStorage.setItem(OFF_KEY, showOff ? '1' : '0'); } catch (e) { /* not kept */ }
    render(ALL);
  }
  function isTest(s) { return s.lab || /^Dev test only/i.test(s.description || ''); }
  function render(all) {
    ALL = all;
    var showTest = $('tsShowTest') && $('tsShowTest').checked, hidden = all.filter(isTest).length;
    var list = showTest ? all : all.filter(function (s) { return !isTest(s); });
    var offHidden = showOff ? 0 : list.filter(function (s) { return !s.active; }).length;
    if (offHidden) list = list.filter(function (s) { return s.active; });
    $('tsShowOff').checked = showOff;
    $('tsTest').innerHTML = hidden ? '<label class="nim-hint nim-check" for="tsShowTest"><input type="checkbox" id="tsShowTest"' + (showTest ? ' checked="checked"' : '') + '/><span>Show ' + hidden + ' lab and test sequence' + (hidden === 1 ? '' : 's') + '</span></label>' : '';
    $('tsCount').textContent = list.length ? list.length + ' task sequence' + (list.length === 1 ? '' : 's') : '';
    var foot = offHidden ? '<div class="ts-hid"><span>' + offHidden + ' turned-off sequence' + (offHidden === 1 ? '' : 's') + ' hidden.</span><label class="nim-hint nim-check"><input type="checkbox" class="ts-off-sw"/><span>Show turned-off sequences</span></label></div>' : '';
    if (!list.length) { $('tsBody').innerHTML = '<div class="card-body"><div class="nim-empty">' + (all.length ? 'No task sequences to show. Use the switches above to see hidden ones.' : 'No task sequences yet. Create the first one.') + '</div></div>' + foot; return; }
    $('tsBody').innerHTML = '<div style="overflow-x:auto"><table class="data-table"><thead><tr><th>Task Sequence</th><th class="ts-v">Current Version</th><th class="ts-v">Being Changed</th><th class="ts-n">Jobs, 30 Days</th><th class="ts-v">Menu</th></tr></thead><tbody>' +
      list.map(function (s) {
        var latest = s.latest && (!s.current || s.latest.id !== s.current.id) ? s.latest : null;
        var rate = s.jobs30 ? Math.round(100 * s.ready30 / s.jobs30) + '% ready' : '';
        return '<tr data-id="' + esc(s.id) + '"' + (s.active ? '' : ' class="ts-dim"') + '><td><span class="ts-name">' + esc(s.name) + '</span> <span class="ts-fin ' + (s.finish === 'hybrid' ? 'hy' : 'en') + '">' + (s.finish === 'hybrid' ? '&#127970; Hybrid, domain joined' : '&#9729; Entra only') + '</span>' + (s.lab ? ' <span class="badge badge-info">Lab</span>' : '') +
          (s.active ? '' : ' <span class="badge badge-neutral">Off</span>') + '<div class="nim-small">' + esc(s.description || 'No description') + '</div></td>' +
          '<td class="ts-v">' + (s.current ? 'v' + esc(s.current.version) + ' <span class="badge ' + BADGE[s.current.state] + '">' + esc(LABEL[s.current.state] || s.current.state) + '</span>' +
            (s.current.windows ? '<div class="nim-small">' + esc(s.current.windows === 'W11' || s.current.windows === 'W10' ? 'Newest Windows ' + s.current.windows.slice(1) : /^W10 /i.test(s.current.windows) ? 'Windows 10 ' + s.current.windows.slice(4) : 'Windows 11 ' + s.current.windows) + '</div>' : '') : '<span class="nim-small">None approved yet</span>') + '</td>' +
          '<td class="ts-v">' + (latest ? 'v' + esc(latest.version) + ' <span class="badge ' + BADGE[latest.state] + '">' + esc(LABEL[latest.state] || latest.state) + '</span>' : '<span class="nim-small" style="margin:0">None</span>') + '</td>' +
          '<td class="ts-n">' + esc(s.jobs30) + (rate ? '<div class="nim-small">' + esc(rate) + (s.failed30 ? ', ' + esc(s.failed30) + ' need help' : '') + '</div>' : '') + (s.lastUsed ? '<div class="nim-small">Last ' + esc(day(s.lastUsed)) + '</div>' : '') + '</td>' +
          '<td class="ts-v">' + (s.menu ? 'Shown' : 'Hidden') + '</td></tr>';
      }).join('') + '</tbody></table></div>' + foot;
    var rows = document.querySelectorAll('#tsBody tr[data-id]');
    for (var i = 0; i < rows.length; i++) rows[i].addEventListener('click', function () { open(this.getAttribute('data-id')); });
  }
  function load() {
    api('GET', '/sequences').then(function (r) {
      if (r.status !== 200 || !r.json) { note('err', r.error || 'Task sequences could not be loaded.'); return; }
      render(r.json.sequences || []);
    });
  }
  function init() {
    if (!D.api) { note('err', 'The Nimbus API is not on this instance yet.'); return; }
    $('tsNewOpen').addEventListener('click', function () { $('tsNewCard').style.display = ''; $('tsName').focus(); });
    $('tsNewCancel').addEventListener('click', function () { $('tsNewCard').style.display = 'none'; });
    document.addEventListener('change', function (e) { if (!e.target) return; if (e.target.id === 'tsShowTest') render(ALL); else if (e.target.id === 'tsShowOff' || String(e.target.className || '').indexOf('ts-off-sw') !== -1) setShowOff(e.target.checked); });
    $('tsCreate').addEventListener('click', function () {
      var btn = this, name = $('tsName').value.trim();
      if (!name) { note('err', 'Give the task sequence a name.'); return; }
      var fin = $('tsFinish').value;
      if (!fin) { note('err', 'Pick how the device finishes: Hybrid (domain joined), Entra only, or Enrollment Repair.'); $('tsFinish').focus(); return; }
      btn.disabled = true;
      api('POST', '/sequences', { name: name, finish: fin === 'repair' ? 'entra' : fin, template: fin === 'repair' ? 'repair' : undefined, description: $('tsDesc').value.trim() }).then(function (r) {
        btn.disabled = false;
        if (r.status !== 201 || !r.json) { note('err', r.error || 'It was not created.'); return; }
        open(r.json.id);
      });
    });
    load();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
