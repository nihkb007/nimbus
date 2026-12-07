/* Nimbus: Reimage a device (intune_imaging_new), four steps. Device lookup reads the CMDB and Nimbus agents
   through the Table API (ACLs apply); the assignment goes to POST tech/assignments. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  D.sequences = D.sequences || [];
  D.sites = D.sites || [];
  var S = { step: 1, dev: null, seq: '', owner: '', ownerName: '', ownerLoc: '', siteTouched: false, siteFrom: '', busy: false, done: false };
  var timers = {}, seqNo = { dev: 0, user: 0 };
  var NAMES = ['Device', 'What it gets', 'When', 'Review'];

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function note(kind, html) { $('newNote').innerHTML = html ? '<div class="nim-msg ' + kind + '">' + html + '</div>' : ''; }
  function isLab(serial) { return /^NIM(TEST|CONTRACT)/i.test(serial || ''); }
  function tail(serial) { return String(serial || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-10); }
  function table(path) {
    return fetch('/api/now/table/' + path, { credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-UserToken': window.g_ck || '' } })
      .then(function (r) { return r.json(); }).then(function (j) { return (j && j.result) || []; });
  }
  function clean(q) { return String(q || '').replace(/[\^=]/g, '').trim(); }
  function ago(s) {
    var t = Date.parse(String(s || '').replace(' ', 'T') + 'Z');
    if (isNaN(t)) return '';
    var m = Math.round((Date.now() - t) / 60000);
    return m < 60 ? m + ' min ago' : (m < 2880 ? Math.round(m / 60) + ' hours ago' : Math.round(m / 1440) + ' days ago');
  }

  function steps() {
    $('newSteps').innerHTML = NAMES.map(function (n, i) { return '<span class="' + (i + 1 < S.step ? 'd' : (i + 1 === S.step ? 'a' : '')) + '">' + (i + 1) + ' ' + esc(n) + '</span>'; }).join('');
    var panes = document.querySelectorAll('[data-step]');
    for (var i = 0; i < panes.length; i++) panes[i].style.display = String(S.step) === panes[i].getAttribute('data-step') ? '' : 'none';
    $('newBack').style.visibility = S.step === 1 ? 'hidden' : 'visible';
    $('newNext').textContent = S.step === 4 ? 'Assign and schedule' : 'Next';
  }

  function searchDevices() {
    var q = clean($('newSearch').value), box = $('newResults');
    if (q.length < 3) { box.innerHTML = ''; return; }
    var mine = ++seqNo.dev;
    table('cmdb_ci_computer?sysparm_limit=8&sysparm_display_value=all&sysparm_exclude_reference_link=true&sysparm_fields=sys_id,name,serial_number,model_id,assigned_to&sysparm_query=' +
      encodeURIComponent('nameLIKE' + q + '^ORserial_numberLIKE' + q + '^ORassigned_to.nameLIKE' + q + '^ORDERBYname')).then(function (rows) {
      if (mine !== seqNo.dev) return;
      var typed = q.toUpperCase();
      var html = rows.map(function (r, i) {
        return '<button type="button" data-i="' + i + '"><b>' + esc(r.name.display_value) + '</b><div class="nim-small">Serial ' + esc(r.serial_number.display_value || 'unknown') +
          (r.model_id.display_value ? ', ' + esc(r.model_id.display_value) : '') + (r.assigned_to.display_value ? ', ' + esc(r.assigned_to.display_value) : '') + '</div></button>';
      }).join('');
      if (/^[A-Z0-9 ._\/-]{4,}$/.test(typed)) html += '<button type="button" data-raw="1"><b>Use serial ' + esc(typed) + '</b><div class="nim-small">For a device that is not in the CMDB</div></button>';
      box.innerHTML = html ? '<div class="nim-pick">' + html + '</div>' : '';
      var bs = box.querySelectorAll('button');
      for (var b = 0; b < bs.length; b++) bs[b].addEventListener('click', function () {
        if (this.getAttribute('data-raw')) pickDevice({ name: '', serial: typed, model: '', owner: '', ownerId: '', ownerLoc: '' });
        else {
          var r = rows[parseInt(this.getAttribute('data-i'), 10)];
          pickDevice({ name: r.name.display_value, serial: r.serial_number.value, model: r.model_id.display_value, owner: r.assigned_to.display_value, ownerId: r.assigned_to.value, ownerLoc: '' });
        }
      });
    }).catch(function () { if (mine === seqNo.dev) box.innerHTML = '<p class="nim-hint">The search did not answer. Try again.</p>'; });
  }
  function pickDevice(dev) {
    if (!dev.serial) { note('warn', esc(dev.name) + ' has no serial in the CMDB, so it cannot be assigned. Boot it into Nimbus and claim it with the code on its screen.'); return; }
    S.dev = dev; S.siteTouched = false;
    $('newResults').innerHTML = '';
    $('newSearch').value = dev.name || dev.serial;
    note('', '');
    $('newDevice').innerHTML = '<div class="nim-dev"><div><b>' + esc(dev.name || dev.serial) + '</b><div class="nim-small" id="newDevText">' + esc(dev.model || 'Model unknown') + ', serial ' + esc(dev.serial) +
      (dev.owner ? '. Assigned to ' + esc(dev.owner) : '') + '. Checking for the Nimbus agent...</div></div><span class="badge badge-neutral" id="newAgent">Agent</span></div>';
    table('u_intune_img_agent?sysparm_limit=1&sysparm_fields=u_state,u_last_checkin,u_partition_present&sysparm_query=' + encodeURIComponent('u_serial=' + dev.serial + '^u_state=active')).then(function (rows) {
      if (S.dev !== dev) return;
      var a = rows[0], t = $('newDevText'), b = $('newAgent');
      t.innerHTML = t.innerHTML.replace('Checking for the Nimbus agent...', a ? 'Nimbus agent last checked in ' + esc(ago(a.u_last_checkin) || 'never') + (String(a.u_partition_present) === 'true' ? ', boot entry present.' : ', no boot entry yet.') : 'No Nimbus agent on this device.');
      b.textContent = a ? 'Agent installed' : 'No agent';
      b.className = 'badge ' + (a ? 'badge-success' : 'badge-neutral');
    }).catch(function () { /* the card still works without it */ });
    if (dev.ownerId) table('sys_user/' + dev.ownerId + '?sysparm_fields=location&sysparm_exclude_reference_link=true').then(function (u) { if (S.dev === dev) { dev.ownerLoc = (u && u.location) || ''; if (!S.siteTouched) suggestSite(); } }).catch(function () {});
    setupWhat();
  }

  function setupWhat() {
    var dev = S.dev, lab = isLab(dev.serial);
    var list = D.sequences.filter(function (s) { return lab || !s.lab; });
    if (!list.length) $('newSeqs').innerHTML = '<div class="nim-empty">There are no approved task sequences yet. A sequence builder builds one and a Nimbus admin approves it; then it shows here.</div>';
    // (73) The admin's default sequence (Settings, Boot Menu) is preselected when it is in this list; otherwise the first one.
    var pick = list.filter(function (s) { return s.id === D.defaultSeq; }).length ? D.defaultSeq : (list[0] ? list[0].id : '');
    if (list.length) $('newSeqs').innerHTML = list.map(function (s) {
      return '<label class="nim-opt"><input type="radio" name="newSeq" value="' + esc(s.id) + '"' + (s.id === pick ? ' checked' : '') + '/><span><b>' + esc(s.name) + (s.version ? ' v' + esc(s.version) : '') + '</b> (' +
        (s.finish === 'hybrid' ? 'Hybrid' : 'Entra') + (s.lab ? ', lab' : '') + ')' + (s.id === D.defaultSeq ? ' <span class="nx-def">Default</span>' : '') + '<div class="nim-small">' + esc(s.description) + '</div></span></label>';
    }).join('');
    var opts = [];
    if (dev.ownerId) opts.push(['same', 'Same owner: ' + dev.owner]);
    opts.push(['new', 'New owner']);
    opts.push(['none', 'Shared device, no owner']);
    $('newOwnerMode').innerHTML = opts.map(function (o) { return '<option value="' + o[0] + '">' + esc(o[1]) + '</option>'; }).join('');
    var codes = D.sites.map(function (s) { return [s.code, s.code + (s.name ? ', ' + s.name : '')]; });
    if (lab) codes.push(['LAB', 'LAB, lab devices']);
    $('newSite').innerHTML = '<option value="">Automatic, from the owner or the network</option>' + codes.map(function (c) { return '<option value="' + esc(c[0]) + '">' + esc(c[1]) + '</option>'; }).join('');
    $('newSuffix').textContent = '-?' + tail(dev.serial);
    ownerMode();
  }
  function suggestSite() {
    if (S.siteTouched) return nameHint();
    var s = '';
    if (S.ownerLoc) D.sites.forEach(function (x) { if (!s && x.loc && x.loc === S.ownerLoc) s = x.code; });
    $('newSite').value = s;
    S.siteFrom = s ? 'from the owner\'s location' : '';
    nameHint();
  }
  function nameHint() {
    var code = $('newSite').value;
    $('newNameHint').innerHTML = (code ? esc(code) + ' ' + (S.siteTouched ? 'as you picked' : esc(S.siteFrom)) + '. ' :
      'Nimbus takes the site from the owner\'s location, then from the network the device boots on. If neither works, the device asks for a claim. ') +
      'L, D or T comes from the device when it boots, then the serial. Only the site can change.';
  }
  function ownerMode() {
    var m = $('newOwnerMode').value;
    S.owner = ''; S.ownerName = ''; S.ownerLoc = '';
    $('newOwnerChosen').innerHTML = '';
    $('newOwnerPick').style.display = m === 'new' ? '' : 'none';
    if (m === 'same') { S.owner = S.dev.ownerId; S.ownerName = S.dev.owner; S.ownerLoc = S.dev.ownerLoc; }
    if (m === 'none') $('newOwnerChosen').innerHTML = '<p class="nim-hint" style="margin-top:6px">Built without a primary user.</p>';
    suggestSite();
  }
  function searchUsers() {
    var q = clean($('newOwnerSearch').value), list = $('newOwnerList');
    if (q.length < 2) { list.innerHTML = ''; return; }
    var mine = ++seqNo.user;
    table('sys_user?sysparm_limit=8&sysparm_exclude_reference_link=true&sysparm_fields=sys_id,name,user_name,email,location&sysparm_query=' +
      encodeURIComponent('active=true^nameLIKE' + q + '^ORuser_nameLIKE' + q + '^ORemailLIKE' + q + '^ORDERBYname')).then(function (rows) {
      if (mine !== seqNo.user) return;
      if (!rows.length) { list.innerHTML = '<p class="nim-hint" style="margin-top:6px">Nobody matches. Try part of the name or the user ID.</p>'; return; }
      list.innerHTML = '<div class="nim-pick">' + rows.map(function (u, i) {
        return '<button type="button" data-i="' + i + '"><b>' + esc(u.name) + '</b><div class="nim-small">' + esc(u.user_name) + (u.email ? ', ' + esc(u.email) : '') + '</div></button>';
      }).join('') + '</div>';
      var bs = list.querySelectorAll('button');
      for (var b = 0; b < bs.length; b++) bs[b].addEventListener('click', function () {
        var u = rows[parseInt(this.getAttribute('data-i'), 10)];
        S.owner = u.sys_id; S.ownerName = u.name; S.ownerLoc = typeof u.location === 'string' ? u.location : '';
        $('newOwnerPick').style.display = 'none';
        list.innerHTML = '';
        $('newOwnerChosen').innerHTML = '<div class="nim-chosen" style="margin-top:6px"><span>New owner: <b>' + esc(u.name) + '</b></span><button type="button" class="btn btn-secondary btn-sm" id="newOwnerChange" style="margin-left:auto">Change</button></div>';
        $('newOwnerChange').addEventListener('click', function () { $('newOwnerMode').dispatchEvent(new Event('change')); });
        suggestSite();
      });
    }).catch(function () { if (mine === seqNo.user) list.innerHTML = '<p class="nim-hint" style="margin-top:6px">The search did not answer. Try again.</p>'; });
  }

  function seqPicked() { var r = document.querySelector('input[name="newSeq"]:checked'); return r ? r.value : ''; }
  function seqName(id) { for (var i = 0; i < D.sequences.length; i++) if (D.sequences[i].id === id) return D.sequences[i].name; return ''; }
  function check(step) {
    if (step === 1 && !S.dev) return 'Pick the device first.';
    if (step === 2) {
      if (!seqPicked()) return 'There is no approved task sequence to run.';
      if ($('newOwnerMode').value === 'new' && !S.owner) return 'Pick the new owner, or choose Shared device.';
    }
    return '';
  }
  function review() {
    var site = $('newSite').value, cd = parseInt($('newCountdown').value, 10);
    var items = [
      'Nimbus assigns serial ' + esc(S.dev.serial) + ' to ' + esc(seqName(seqPicked())) + (($('newTicket').value || '').trim() ? ' for ' + esc($('newTicket').value.trim()) : '') + '. No approval is needed for a serial assignment.',
      'The assignment waits up to ' + esc(D.hours) + ' hours for the device to boot into Nimbus from the boot menu, ISO or USB. Then it runs out.',
      'When it boots, the device shows the job' + (cd ? ' and a ' + cd + ' second countdown' : ' and starts right away') + '.',
      'Its name is ' + (site ? esc(site) : 'the site from the owner or the network') + ', then L, D or T, then ' + esc(tail(S.dev.serial)) + '. It is built ' + (S.ownerName ? 'for <b>' + esc(S.ownerName) + '</b>' : 'as a shared device') + '.',
      'When it shows up in IntuneSync, IntuneSync deploys its apps. You can follow every step on the job page.'
    ];
    $('newReview').innerHTML = items.map(function (t) { return '<li>' + t + '</li>'; }).join('');
  }
  function submit() {
    if (S.busy || S.done) return;
    var btn = $('newNext');
    S.busy = true; btn.disabled = true; $('newBack').disabled = true; btn.textContent = 'Assigning...';
    var body = { serial: S.dev.serial, sequence: seqPicked(), ticket: ($('newTicket').value || '').trim(), countdownSeconds: parseInt($('newCountdown').value, 10) };
    if (S.owner) body.owner = S.owner;
    if ($('newSite').value) body.site = $('newSite').value;
    fetch(D.api + '/tech/assignments', { method: 'POST', credentials: 'same-origin',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' }, body: JSON.stringify(body) })
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; } if (j && j.result && typeof j.result === 'object') j = j.result; return { status: r.status, json: j }; }); })
      .then(function (res) {
        var j = res.json || {};
        if (res.status === 201 && j.jobId) {
          S.done = true;
          $('newCard').innerHTML = '<div class="nim-done" style="padding:22px 20px"><h2 style="margin:0 0 6px;font-size:18px;color:var(--heading)">Scheduled ' + esc(j.jobNumber) + '</h2>' +
            '<p class="nim-small">Serial ' + esc(j.serial) + ' runs ' + esc(j.sequence) + ' (site ' + esc(j.siteCode) + '). Boot it into Nimbus before the assignment runs out.</p>' +
            '<div class="nim-row" style="margin-top:14px"><a class="btn btn-primary" href="intune_imaging_job.do?job=' + encodeURIComponent(j.jobId) + '">Open the job</a><a class="btn btn-secondary" href="intune_imaging_new.do">Reimage another</a></div></div>';
          return;
        }
        var e = (j && j.error) || {};
        note('err', esc(res.status === 401 ? 'Your ServiceNow session ended. Reload the page and sign in again.' : (e.message || 'That did not go through (HTTP ' + res.status + ').')));
        S.busy = false; btn.disabled = false; $('newBack').disabled = false; btn.textContent = 'Assign and schedule';
      }).catch(function () {
        note('err', 'ServiceNow did not answer. Check your connection and try again.');
        S.busy = false; btn.disabled = false; $('newBack').disabled = false; btn.textContent = 'Assign and schedule';
      });
  }
  function next() {
    if (S.step === 4) { submit(); return; }
    var p = check(S.step);
    if (p) { note('warn', esc(p)); return; }
    note('', '');
    S.step++;
    if (S.step === 4) review();
    steps();
  }
  function back() { if (S.busy || S.step === 1) return; note('', ''); S.step--; steps(); }

  function init() {
    if (!D.api) note('err', 'The Nimbus API is not on this instance, so nothing can be assigned here yet.');
    var cds = [[D.countdown, D.countdown + ' seconds (the default)'], [0, 'No countdown, start right away'], [120, '2 minutes']];
    if (D.countdown === 0) cds.shift();
    $('newCountdown').innerHTML = cds.map(function (c) { return '<option value="' + c[0] + '">' + esc(c[1]) + '</option>'; }).join('');
    $('newWindow').textContent = 'When the device next boots into Nimbus, within ' + D.hours + ' hours of now. After that the assignment runs out and you assign it again.';
    $('newSearch').addEventListener('input', function () { clearTimeout(timers.d); timers.d = setTimeout(searchDevices, 300); });
    $('newOwnerSearch').addEventListener('input', function () { clearTimeout(timers.u); timers.u = setTimeout(searchUsers, 250); });
    $('newOwnerMode').addEventListener('change', ownerMode);
    $('newSite').addEventListener('change', function () { S.siteTouched = true; nameHint(); });
    $('newNext').addEventListener('click', next);
    $('newBack').addEventListener('click', back);
    steps();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();