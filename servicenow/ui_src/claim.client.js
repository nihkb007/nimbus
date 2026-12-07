/* Nimbus: Claim a device (intune_imaging_claim). Data comes from the page's g:evaluate (read with
   GlideRecordSecure); the claim itself goes to the Nimbus technician API, POST tech/claims/{code}/claim. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  D.sequences = D.sequences || [];
  D.sites = D.sites || [];
  D.inUse = D.inUse || {};
  var dev = D.device;
  var state = { owner: '', ownerName: '', ownerLoc: '', siteTouched: false, siteFrom: '', busy: false, done: false };
  var timer = null, searchSeq = 0;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; });
  }
  function note(kind, html) { $('claimNote').innerHTML = html ? '<div class="nim-msg ' + kind + '">' + html + '</div>' : ''; }
  function utc(s) {
    if (!s) return null;
    var t = Date.parse(String(s).replace(' ', 'T') + 'Z');
    return isNaN(t) ? null : new Date(t);
  }
  function ago(d) {
    var m = Math.round((Date.now() - d.getTime()) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60);
    return h + (h === 1 ? ' hour ago' : ' hours ago');
  }
  function api(method, path, body) {
    return fetch(D.api + path, {
      method: method, credentials: 'same-origin',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        if (j && j.result && typeof j.result === 'object') j = j.result;
        return { status: r.status, json: j };
      });
    });
  }

  function findDevice() {
    var raw = ($('claimCode').value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (raw.length !== 6) { note('warn', 'The code has 6 letters and digits, like K7Q-4MZ.'); $('claimCode').focus(); return; }
    window.location.href = window.nimHref('intune_imaging_claim.do?code=' + encodeURIComponent(raw));
  }

  function siteName(code) {
    for (var i = 0; i < D.sites.length; i++) if (D.sites[i].code === code) return D.sites[i].name;
    return '';
  }
  function netText() {
    var m = /^(\d+\.\d+\.\d+)\.\d+$/.exec(dev.ip || '');
    var net = m ? m[1] + '.x' : dev.ip;
    var name = dev.netSite ? siteName(dev.netSite) : '';
    return name ? 'the ' + name + ' network (' + net + ')' : 'network ' + net;
  }

  function showDevice() {
    $('claimForm').style.display = '';
    $('claimFoot').style.display = '';
    var title = [dev.manufacturer, dev.model].filter(function (x) { return !!x; }).join(' ') || 'Unknown model';
    var since = utc(dev.created), until = utc(dev.expires);
    var bits = ['Serial ' + esc(dev.serial) + '.'];
    bits.push((dev.mode === 'remote' ? 'Started Nimbus from its reimage entry' : 'Booted Nimbus') + (since ? ' ' + ago(since) : '') +
      (dev.ip ? ' on ' + esc(netText()) : '') + '.');
    if (dev.ciName) bits.push('Known in IntuneSync as ' + esc(dev.ciName) + (dev.ciOwner ? ', last user ' + esc(dev.ciOwner) : '') + '.');
    else bits.push('Not in the CMDB yet; it shows up in IntuneSync once it is rebuilt.');
    var left = until ? Math.max(0, Math.round((until.getTime() - Date.now()) / 60000)) : null;
    $('claimDevice').innerHTML = '<div><b>' + esc(title) + '</b><div class="nim-small">' + bits.join(' ') + '</div></div>' +
      '<div style="text-align:right;flex:none"><span class="badge badge-info">Waiting</span>' +
      (left !== null ? '<div class="nim-small">Code good for ' + left + ' more min</div>' : '') + '</div>';

    var sel = $('claimSeq');
    if (!D.sequences.length) {
      sel.style.display = 'none';
      $('claimSeqNote').innerHTML = '<div class="nim-empty">There are no approved task sequences yet. A sequence builder builds one and a Nimbus admin approves it; then it shows here.</div>';
    } else {
      sel.innerHTML = D.sequences.map(function (s) {
        return '<option value="' + esc(s.id) + '">' + esc(s.name) + (s.version ? ' v' + esc(s.version) : '') +
          ' (' + (s.finish === 'hybrid' ? 'Hybrid' : 'Entra') + (s.lab ? ', lab' : '') + ')</option>';
      }).join('');
      if (dev.lab) $('claimSeqNote').innerHTML = '<p class="nim-hint">This is a lab serial, so the lab task sequences are listed too.</p>';
    }

    var opts = [];
    if (dev.ciOwnerId) opts.push(['same', 'Same owner: ' + dev.ciOwner]);
    opts.push(['new', 'New owner']);
    opts.push(['none', 'Shared device, no owner']);
    $('claimOwnerMode').innerHTML = opts.map(function (o) { return '<option value="' + o[0] + '">' + esc(o[1]) + '</option>'; }).join('');
    $('claimOwnerMode').addEventListener('change', ownerMode);
    $('claimOwnerSearch').addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(searchUsers, 250); });

    var codes = D.sites.map(function (s) { return [s.code, s.code + (s.name ? ', ' + s.name : '')]; });
    if (dev.lab) codes.push(['LAB', 'LAB, lab devices']);
    $('claimSite').innerHTML = '<option value="">UNK, pick a site</option>' +
      codes.map(function (c) { return '<option value="' + esc(c[0]) + '">' + esc(c[1]) + '</option>'; }).join('');
    $('claimSite').addEventListener('change', function () { state.siteTouched = true; nameHint(); });
    $('claimSuffix').textContent = '-' + dev.letter + dev.tail;

    $('claimCancel').addEventListener('click', cancel);
    $('claimStart').addEventListener('click', start);
    ownerMode();
  }

  function suggestedSite() {
    if (state.ownerLoc) {
      for (var i = 0; i < D.sites.length; i++) if (D.sites[i].loc && D.sites[i].loc === state.ownerLoc) return { code: D.sites[i].code, from: 'from the owner\'s location' };
    }
    if (dev.netSite) return { code: dev.netSite, from: 'from the network' };
    if (dev.lab) return { code: 'LAB', from: 'for a lab serial' };
    return null;
  }
  function suggestSite() {
    if (!state.siteTouched) {
      var s = suggestedSite();
      $('claimSite').value = s ? s.code : '';
      state.siteFrom = s ? s.from : '';
    }
    nameHint();
  }
  function nameHint() {
    var code = $('claimSite').value, h = $('claimNameHint');
    if (!code) {
      h.innerHTML = '<span class="nim-badline">Pick the site.</span> Nimbus could not tell it from the owner or the network. Only the site part of the name can change.';
      return;
    }
    var name = code + '-' + dev.letter + dev.tail;
    var kind = { L: 'laptop', D: 'desktop', T: 'tablet' }[dev.letter] || 'device';
    var used = D.inUse[code];
    h.innerHTML = esc(code) + ' ' + (state.siteTouched ? 'as you picked' : esc(state.siteFrom)) + ', ' + esc(dev.letter) + ' for ' + kind +
      ', then the serial. Only the site can change. ' +
      (used ? '<span class="nim-badline">' + esc(name) + ' is already used in ' + esc(used) + '.</span>' : '<span class="nim-okline">' + esc(name) + ' is free.</span>');
  }

  function ownerMode() {
    var m = $('claimOwnerMode').value;
    state.owner = ''; state.ownerName = ''; state.ownerLoc = '';
    $('claimOwnerChosen').innerHTML = '';
    $('claimOwnerPick').style.display = 'none';
    if (m === 'same') {
      state.owner = dev.ciOwnerId; state.ownerName = dev.ciOwner; state.ownerLoc = dev.ciOwnerLoc;
    } else if (m === 'none') {
      $('claimOwnerChosen').innerHTML = '<p class="nim-hint" style="margin-top:6px">Built without a primary user.</p>';
    } else {
      $('claimOwnerPick').style.display = '';
    }
    suggestSite();
  }
  function searchUsers() {
    var q = ($('claimOwnerSearch').value || '').replace(/[\^=]/g, '').trim();
    var list = $('claimOwnerList');
    if (q.length < 2) { list.innerHTML = ''; return; }
    var mine = ++searchSeq;
    var query = 'active=true^nameLIKE' + q + '^ORuser_nameLIKE' + q + '^ORemailLIKE' + q + '^ORDERBYname';
    fetch('/api/now/table/sys_user?sysparm_limit=8&sysparm_exclude_reference_link=true&sysparm_fields=sys_id,name,user_name,email,location&sysparm_query=' +
      encodeURIComponent(query), { credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-UserToken': window.g_ck || '' } })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (mine !== searchSeq) return;
        var rows = (j && j.result) || [];
        if (!rows.length) { list.innerHTML = '<p class="nim-hint" style="margin-top:6px">Nobody matches. Try part of the name or the user ID.</p>'; return; }
        list.innerHTML = '<div class="nim-pick">' + rows.map(function (u, i) {
          return '<button type="button" data-i="' + i + '"><b>' + esc(u.name) + '</b><div class="nim-small">' + esc(u.user_name) + (u.email ? ', ' + esc(u.email) : '') + '</div></button>';
        }).join('') + '</div>';
        var btns = list.querySelectorAll('button[data-i]');
        for (var b = 0; b < btns.length; b++) {
          btns[b].addEventListener('click', function () { pickOwner(rows[parseInt(this.getAttribute('data-i'), 10)]); });
        }
      })
      .catch(function () { if (mine === searchSeq) list.innerHTML = '<p class="nim-hint" style="margin-top:6px">The search did not answer. Try again.</p>'; });
  }
  function pickOwner(u) {
    state.owner = u.sys_id; state.ownerName = u.name; state.ownerLoc = typeof u.location === 'string' ? u.location : '';
    $('claimOwnerPick').style.display = 'none';
    $('claimOwnerList').innerHTML = '';
    $('claimOwnerChosen').innerHTML = '<div class="nim-chosen" style="margin-top:6px"><span>New owner: <b>' + esc(u.name) + '</b></span>' +
      '<button type="button" class="btn btn-secondary btn-sm" id="claimOwnerChange" style="margin-left:auto">Change</button></div>';
    $('claimOwnerChange').addEventListener('click', function () {
      state.owner = ''; state.ownerName = ''; state.ownerLoc = '';
      $('claimOwnerChosen').innerHTML = '';
      $('claimOwnerPick').style.display = '';
      $('claimOwnerSearch').focus();
      suggestSite();
    });
    suggestSite();
  }

  function cancel() {
    if (state.busy) return;
    var until = utc(dev.expires);
    var left = until ? Math.max(0, Math.round((until.getTime() - Date.now()) / 60000)) : null;
    $('claimForm').style.display = 'none';
    $('claimFoot').style.display = 'none';
    $('claimCode').value = '';
    note('info', 'Nothing was started. The device keeps waiting' + (left !== null ? '; its code runs out in ' + left + ' min and it then shows a new one' : '') + '.');
    try { window.history.replaceState(null, '', 'intune_imaging_claim.do'); } catch (e) { /* old browser */ }
  }

  function start() {
    if (state.busy || state.done) return;
    var mode = $('claimOwnerMode').value, site = $('claimSite').value;
    var seqId = D.sequences.length ? $('claimSeq').value : '';
    var problems = [];
    if (!seqId) problems.push('There is no approved task sequence to run.');
    if (!site) problems.push('Pick the site for the name.');
    if (mode === 'new' && !state.owner) problems.push('Pick the new owner, or choose Shared device.');
    if (site && D.inUse[site]) problems.push('The name is already used in ' + D.inUse[site] + '. Pick another site, or retire the old record first.');
    if (problems.length) { note('warn', problems.map(esc).join('<br/>')); return; }
    var btn = $('claimStart');
    state.busy = true;
    btn.disabled = true;
    $('claimCancel').disabled = true;
    btn.textContent = 'Starting...';
    note('', '');
    var body = { sequence: seqId, site: site, ticket: ($('claimTicket').value || '').trim() };
    if (state.owner) body.owner = state.owner;
    api('POST', '/tech/claims/' + encodeURIComponent(D.code) + '/claim', body).then(function (res) {
      var j = res.json || {};
      if (res.status === 201 && j.jobId) {
        state.done = true;
        $('nimClaimCard').innerHTML = '<div class="nim-done"><h2>Started ' + esc(j.jobNumber) + '</h2>' +
          '<p class="nim-small">' + esc(j.deviceName) + ' runs ' + esc(j.sequence) + '. The device shows it within a few seconds.</p>' +
          '<div class="nim-row" style="margin-top:14px"><a class="btn btn-primary" href="intune_imaging_job.do?job=' + encodeURIComponent(j.jobId) + '">Open the job</a>' +
          '<a class="btn btn-secondary" href="intune_imaging_claim.do">Claim another device</a></div></div>';
        return;
      }
      var e = (j && j.error) || {};
      var msg = e.message || ('The claim did not go through (HTTP ' + res.status + ').');
      if (res.status === 404) msg = 'That code was already used or has run out. Check the device screen for a new code.';
      if (res.status === 401) msg = 'Your ServiceNow session ended. Reload the page and sign in again.';
      note('err', esc(msg));
      state.busy = false;
      btn.disabled = false;
      $('claimCancel').disabled = false;
      btn.textContent = 'Start imaging';
    }).catch(function () {
      note('err', 'ServiceNow did not answer. Check your connection and try again.');
      state.busy = false;
      btn.disabled = false;
      $('claimCancel').disabled = false;
      btn.textContent = 'Start imaging';
    });
  }

  function init() {
    $('claimCode').value = D.codeShown || '';
    $('claimFind').addEventListener('click', findDevice);
    $('claimCode').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); findDevice(); } });
    if (!D.api) { note('err', 'The Nimbus API is not on this instance, so a device cannot be claimed here yet.'); return; }
    if (D.error) {
      var shown = '<b>' + esc(D.codeShown) + '</b>';
      var msgs = {
        format: shown + ' is not a Nimbus code. Codes have 6 letters and digits, like K7Q-4MZ.',
        unknown: 'No device is waiting with code ' + shown + '. A code works once and lasts 15 minutes; when it runs out the device shows a new one.',
        expired: 'Code ' + shown + ' has run out. The device shows a new code on its screen; type that one.',
        denied: 'You cannot see the device behind code ' + shown + '. Ask a Nimbus admin to check your access.',
        server: 'Something went wrong looking up that code. Try again, and if it keeps happening, tell a Nimbus admin.'
      };
      note('warn', msgs[D.error] || 'That code did not work.');
      $('claimCode').focus();
      return;
    }
    if (!dev) { $('claimCode').focus(); return; }
    showDevice();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();