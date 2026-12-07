/* Nimbus: jobs list (intune_imaging_jobs). Read only; data from the page's g:evaluate (GlideRecordSecure). */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  D.live = D.live || [];
  D.done = D.done || [];
  var BADGE = { needs_attention: 'badge-error', ready: 'badge-success', closed: 'badge-success', cancelled: 'badge-neutral', rolled_back: 'badge-warning',
    awaiting_approval: 'badge-warning', deferred: 'badge-warning', scheduled: 'badge-info', draft: 'badge-neutral' };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function utc(s) { if (!s) return null; var t = Date.parse(String(s).replace(' ', 'T').replace(/Z?$/, 'Z')); return isNaN(t) ? null : new Date(t); }
  function when(s) {
    var d = utc(s);
    if (!d) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + t;
  }
  // (26) At the cap of a person wait the server's message carries a UTC stamp; say it in plain words with the local time.
  function msgOf(j) {
    var w = j.wait;
    if (!w || !w.atCap) return j.message;
    return (w.kind === 'dashboardSetup' ? 'The dashboard setup has not been finished for 3 days.' : 'The user has not signed in for 3 days.') + (utc(w.seen) ? ' Last word from the device: ' + when(w.seen) + '.' : '');
  }
  function match(j, q) {
    if (!$('jobsLab').checked && j.lab) return false;
    if (!q) return true;
    return [j.number, j.name, j.serial, j.owner, j.ticket, j.sequence].join(' ').toLowerCase().indexOf(q) > -1;
  }
  function table(rows, live, empty) {
    if (!rows.length) return '<div class="card-body"><div class="nim-empty">' + empty + '</div></div>';
    return '<div style="overflow-x:auto"><table class="data-table"><thead><tr><th>Job</th><th>Device</th><th>Task Sequence</th><th>Owner</th><th>State</th>' +
      (live ? '<th>Progress</th><th>Updated</th>' : '<th>Finished</th>') + '</tr></thead><tbody>' + rows.map(function (j) {
        return '<tr data-id="' + esc(j.id) + '"><td><a class="nim-link" href="intune_imaging_job.do?job=' + encodeURIComponent(j.id) + '">' + esc(j.number) + '</a></td>' +
          '<td><b>' + esc(j.name || 'Not named yet') + '</b><div class="nim-small">' + esc(j.serial) + (j.lab ? ', lab' : '') + '</div></td>' +
          '<td>' + esc(j.sequence) + '<div class="nim-small">' + esc(j.source) + '</div></td>' +
          '<td>' + esc(j.owner || 'Shared device') + (j.ticket ? '<div class="nim-small">' + esc(j.ticket) + '</div>' : '') + '</td>' +
          '<td><span class="badge ' + (j.wait && !j.wait.atCap ? 'jb-wait' : BADGE[j.state] || 'badge-info') + '">' + esc(j.wait && !j.wait.atCap ? j.wait.label : j.stateLabel || j.state) + '</span>' +
          (live && msgOf(j) ? '<div class="nim-small">' + esc(msgOf(j).length > 90 ? msgOf(j).slice(0, 88) + '...' : msgOf(j)) + '</div>' : '') + '</td>' +
          (live ? '<td><div class="nim-bar" title="' + esc(j.percent) + '%"><i style="width:' + Math.max(0, Math.min(100, j.percent)) + '%"></i></div><div class="nim-small">' + esc(j.percent) + '%</div></td><td>' + esc(when(j.updated)) + '</td>'
            : '<td>' + esc(when(j.finished || j.updated)) + '</td>') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  function render() {
    var q = ($('jobsFilter').value || '').trim().toLowerCase();
    var live = D.live.filter(function (j) { return match(j, q); });
    var done = D.done.filter(function (j) { return match(j, q); });
    var att = live.filter(function (j) { return j.state === 'needs_attention'; }).length;
    $('liveCount').textContent = live.length + (live.length === 1 ? ' job' : ' jobs') + (att ? ', ' + att + ' need' + (att === 1 ? 's' : '') + ' attention' : '');
    $('doneCount').textContent = done.length ? 'latest ' + done.length : '';
    $('liveBody').innerHTML = table(live, true, q ? 'No live job matches the filter.' : 'Nothing is imaging right now. Claim a device or reimage one to start a job.');
    $('doneBody').innerHTML = table(done, false, q ? 'No finished job matches the filter.' : 'No finished jobs yet.');
    var trs = document.querySelectorAll('.data-table tbody tr[data-id]');
    for (var i = 0; i < trs.length; i++) {
      trs[i].addEventListener('click', function (e) {
        if (e.target && e.target.tagName === 'A') return;
        window.location.href = window.nimHref('intune_imaging_job.do?job=' + encodeURIComponent(this.getAttribute('data-id')));
      });
    }
  }
  function init() {
    try { var v = JSON.parse(window.sessionStorage.getItem('nimJobsView') || 'null'); if (v) { $('jobsFilter').value = v.q || ''; $('jobsLab').checked = !!v.lab; window.sessionStorage.removeItem('nimJobsView'); } } catch (e) { /* defaults */ }
    if (D.error) $('jobsNote').innerHTML = '<div class="nim-msg warn">Some jobs could not be loaded. Reload the page, and if it keeps happening, tell a Nimbus admin.</div>';
    $('jobsFilter').addEventListener('input', render);
    $('jobsLab').addEventListener('change', render);
    $('jobsRefresh').addEventListener('click', function () { this.disabled = true; window.location.reload(); });
    render();
    if (D.api) setTimeout(poll, 250);
  }
  var LABEL = { starting: 'Starting', imaging: 'Imaging', first_boot: 'First Boot', needs_attention: 'Needs Attention', prestaging: 'Pre-staging', scheduled: 'Scheduled',
    ready: 'Ready', closed: 'Closed', cancelled: 'Cancelled', rolled_back: 'Rolled Back', deferred: 'Deferred' };
  // A job that left the live list finished: read its end state and move it to Finished (only if that fails, load the page again).
  function finish(row) {
    fetch(D.api + '/tech/jobs/' + encodeURIComponent(row.id), { credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-UserToken': window.g_ck || '' } })
      .then(function (r) { return r.json(); }).then(function (j) {
        var b = j && j.result;
        if (!b || !b.state) { reload(); return; }
        D.live = D.live.filter(function (x) { return x.id !== row.id; });
        row.state = b.state; row.stateLabel = LABEL[b.state] || b.state; row.finished = b.finished || row.updated;
        D.done.unshift(row);
        if (!reloading) render();
      }, function () { reload(); });
  }
  // Live: the states the live board reads. Draft, awaiting approval and deferred jobs are left as loaded.
  var POLLED = ['needs_attention', 'starting', 'imaging', 'first_boot', 'prestaging', 'scheduled'], reloading = false;
  function poll() {
    fetch(D.api + '/start/live?lab=1', { credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-UserToken': window.g_ck || '' } }).then(function (r) { return r.json(); }).then(function (j) {
      var b = j && j.result;
      if (!b || !b.jobs) return;
      var byId = {}, changed = false, stamp = String(b.serverTime || '').replace('T', ' ').replace('Z', '');
      b.jobs.forEach(function (x) { byId[x.id] = x; });
      D.live.slice().forEach(function (row) {
        var x = byId[row.id];
        // Draft, awaiting approval and deferred jobs change here only once they show up live (approved and started).
        if (!x) { if (POLLED.indexOf(row.state) > -1) finish(row); return; }
        delete byId[row.id];
        if (x.state !== row.state || x.percent !== row.percent || (x.message || '') !== row.message || !!x.wait !== !!row.wait) {
          row.wait = x.wait || null; row.state = x.state; row.stateLabel = x.stateLabel; row.percent = x.percent; row.message = x.message || ''; row.updated = stamp || row.updated; changed = true;
        }
      });
      // New jobs go straight onto the live list (newest first).
      for (var id in byId) {
        if (!byId.hasOwnProperty(id) || D.done.some(function (d) { return d.id === id; })) continue;
        var n = byId[id];
        D.live.unshift({ id: n.id, number: n.number, name: n.name, serial: n.serial, sequence: n.sequence, owner: n.owner, state: n.state, stateLabel: n.stateLabel,
          percent: n.percent, message: n.message || '', updated: stamp, lab: n.lab, source: n.sourceLabel || '', wait: n.wait || null });
        changed = true;
      }
      if (changed && !reloading) render();
      $('liveCount').setAttribute('title', 'Updated ' + new Date().toLocaleTimeString());
    }, function () { /* next round */ }).then(function () { if (!reloading) setTimeout(poll, document.hidden ? 15000 : 3000); });
  }
  // A job started or finished: load the page again so both lists are right (keeps the filter and the lab box).
  function reload() {
    if (reloading) return;
    reloading = true;
    try { window.sessionStorage.setItem('nimJobsView', JSON.stringify({ q: $('jobsFilter').value || '', lab: !!$('jobsLab').checked })); } catch (e) { /* not kept */ }
    window.location.reload();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();