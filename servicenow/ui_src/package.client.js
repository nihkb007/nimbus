/* Nimbus: Imaging, Enrollment Package (intune_imaging_package, HANDOFF 33a, docs/16-package-renewal.md). Nimbus Admins only.
   The package in use and when it expires, every package and every download (History), the Template (the Windows Configuration
   Designer project's customizations.xml, kept in the secret store; shown here with every secret masked), Download Package with a
   warning and a tick box (each download is recorded by the server), the SCCM reminder, Renew by Hand, and Renew Package (HANDOFF 54
   and 82): start, live progress read every 5 seconds, the sign-in hand-off (a device code, a Microsoft sign-in, or on the server),
   the lab test and the switch. Renew Package stays disabled with its reason until a Nimbus Server reports it can build packages.
   The page never sees the package's contents or the template's secrets. A Microsoft sign-in code that comes back in the address
   is posted to the server once and cleared from the address at once. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var V = null, TAB = 'use', busy = false, editDate = false, RV = null, pollT = null, tickT = null, TPL = null, back = null;
  try { var h = String(window.location.hash || '').replace('#', ''); if (h === 'history' || h === 'template' || h === 'renewal') TAB = h; } catch (e0) { TAB = 'use'; }
  // Microsoft's answer to the redirect sign-in (code and state after # or ?): taken out of the address before anything else.
  (function () {
    var raw = String(window.location.hash || '').replace(/^#/, '') + '&' + String(window.location.search || '').replace(/^\?/, ''), got = {};
    raw.split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) { try { got[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')); } catch (e) { /* bad part */ } } });
    if (!got.state || !(got.code || got.error)) return;
    try { window.history.replaceState(null, '', window.location.pathname + '#renewal'); } catch (e1) { /* old browser */ }
    back = got;
    TAB = 'renewal';
  })();

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function dt(iso) { var t = Date.parse(String(iso || '')); return isNaN(t) ? null : new Date(t); }
  function when(iso) {
    var d = dt(iso), now = new Date();
    if (!d) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (d.toDateString() === now.toDateString()) return 'Today, ' + t;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) + ', ' + t;
  }
  function dayOf(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
    if (!m) return '';
    return new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), 12)).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  }
  function kb(n) { return n ? Math.max(1, Math.ceil(n / 1024)) + ' KB' : ''; }
  function note(kind, text) { $('pkNote').innerHTML = text ? '<div class="nim-msg ' + kind + '" role="status">' + esc(text) + '</div>' : ''; }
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
  function load(msg) {
    if (!D.api) { $('pkBody').innerHTML = '<div class="nim-msg err">The Nimbus API is not installed on this instance.</div>'; return; }
    return api('GET', '/admin/package').then(function (r) {
      if (r.status !== 200 || !r.json) { $('pkBody').innerHTML = '<div class="nim-msg err">The enrollment package could not be loaded. ' + esc(r.error) + '</div>'; return; }
      V = r.json;
      render();
      if (msg) note(msg[0], msg[1]);
    });
  }
  function saveSetting(name, value, label) {
    var body = { settings: {}, variables: {}, labels: {} };
    body.settings[name] = value;
    body.labels[name] = label;
    return api('POST', '/admin/settings', body);
  }

  // ---------- the lines at the top: expiry and SCCM ----------
  function topLines() {
    var p = V.inUse, h = '', w = p && window.nimPkgWarn ? window.nimPkgWarn(p.expires) : null;
    if (V.inUseMissing) h += '<div class="nim-msg err">The package set for imaging is missing. Upload it again under Renew by Hand, or Entra joins fail.</div>';
    if (w) h += '<div class="nim-msg ' + w.cls + '"><div class="pk-line"><span>' + esc(w.text) + '</span><a class="btn btn-secondary btn-sm" href="#renew" data-go="renew">Renew by Hand</a></div></div>';
    if (p && !p.expires) h += '<div class="nim-msg warn">No expiry date is recorded for this package, so Nimbus cannot warn you before it expires. Select Change Date below and enter it.</div>';
    if (V.sccm && V.sccm.pending) {
      h += '<div class="nim-msg info"><div class="pk-line"><span><b>Update the package in SCCM.</b> Package ' + esc(p.version) + ' is in use since ' + esc(when(p.made)) +
        '. SCCM keeps the old one until someone replaces it.</span><span class="pk-acts" style="flex:0 0 auto"><button class="btn btn-secondary btn-sm" type="button" data-dl="' + esc(p.id) + '">Download Package</button>' +
        '<button class="btn btn-primary btn-sm" type="button" id="pkSccmDone">Mark as Done</button></span></div></div>';
    }
    return h;
  }

  // ---------- Package in Use ----------
  function useTab() {
    var p = V.inUse, left = '', right = '';
    if (!p) {
      left += '<div class="card"><div class="card-header"><span class="card-title">Package in Use</span></div><div class="pk-pad"><div class="nim-empty">No enrollment package is in use yet. Upload one under Renew by Hand.</div></div></div>';
    } else {
      var w = window.nimPkgWarn ? window.nimPkgWarn(p.expires) : null, days = V.days, pct = days === null ? 0 : Math.max(0, Math.min(100, Math.round(days / 180 * 100)));
      var head = days === null ? 'No expiry date' : days < 0 ? 'Expired' : (days === 1 ? '1 day' : days + ' days') + '<small>left</small>';
      left += '<div class="card"><div class="card-header"><span class="card-title">Package ' + esc(p.version) + '<span class="nim-sub">In use for every Entra join.</span></span>' +
        '<span class="badge ' + (!w ? 'badge-success' : w.cls === 'info' ? 'badge-info' : w.cls === 'warn' ? 'badge-warning' : 'badge-error') + '">' + (!w ? (days === null ? 'Date Not Recorded' : 'Valid') : w.tier === 'expired' ? 'Expired' : 'Expiring') + '</span></div>' +
        '<div class="pk-pad"><div class="pk-count">' + head + '</div>' +
        (days !== null ? '<div class="pk-bar" aria-hidden="true"><i class="' + (days <= 7 ? 'r' : days <= 30 ? 'w' : '') + '" style="width:' + pct + '%"></i></div><p class="nim-hint" style="margin:0">Warnings at 30, 14 and 7 days.</p>' : '') +
        '<dl class="nim-kv pk-kv"><dt>Expires</dt><dd>' + (editDate
          ? '<span class="pk-acts"><input class="nim-in" type="date" id="pkDate" aria-label="Token expires" value="' + esc(p.expires) + '"/><button class="btn btn-primary btn-sm" type="button" id="pkDateSave">Save</button><button class="btn btn-secondary btn-sm" type="button" id="pkDateCancel">Cancel</button></span>'
          : (p.expires ? esc(dayOf(p.expires)) : 'Not recorded') + ' <button class="nim-linkbtn" type="button" id="pkDateEdit">Change Date</button>') + '</dd>' +
        '<dt>Uploaded</dt><dd>' + esc(when(p.made)) + (p.by ? ', by ' + esc(p.by) : '') + '</dd>' +
        '<dt>File</dt><dd>' + esc(p.file || 'Enrollment package') + (p.size ? ', ' + esc(kb(p.size)) : '') + '</dd>' +
        '<dt>Made</dt><dd>By hand in Windows Configuration Designer.</dd>' +
        '<dt>Downloads</dt><dd>' + (p.downloads ? esc(p.downloads) + ' (see History)' : 'None yet') + '</dd></dl></div></div>';
    }
    left += '<div class="card" id="renew"><div class="card-header"><span class="card-title">Renew by Hand<span class="nim-sub">Make the package in Windows Configuration Designer and upload it here.</span></span></div><div class="pk-pad">' +
      (window.nimPpkgHowTo ? window.nimPpkgHowTo(false) : '') +
      '<div class="pk-upload"><label class="nim-lbl" for="pkFile" style="margin:0">Package File (.ppkg)</label><input class="nim-in" type="file" id="pkFile" accept=".ppkg"/>' +
      '<label class="nim-lbl" for="pkExp" style="margin:0">Token Expires</label><input class="nim-in" type="date" id="pkExp" style="max-width:190px"/>' +
      '<p class="nim-hint" style="margin:0">The date you wrote down in Windows Configuration Designer, at most 180 days after you made the package. The new package is used by the next Entra join.</p>' +
      '<div class="pk-acts"><button class="btn btn-primary btn-sm" type="button" id="pkUpload">Upload Package</button></div></div></div></div>';
    right += renewCard();
    right += '<div class="card"><div class="card-header"><span class="card-title">When It Expires</span></div><div class="pk-pad">' +
      '<p class="pk-p">Nimbus warns 30, 14 and 7 days ahead, here, on the Overview, in Settings and on Status, and emails the alert list.</p>' +
      '<p class="pk-p" style="margin:0">An expired package stops every Entra join, so imaging fails at the join step. The package in use keeps working until a new one is uploaded.</p></div></div>';
    right += '<div class="card"><div class="card-header"><span class="card-title">SCCM Reminder</span></div><div class="pk-pad">' +
      '<label class="pk-sw"><input type="checkbox" id="pkSccm"' + (V.sccm && V.sccm.on ? ' checked="checked"' : '') + '/><span>After each new package, show "Update the package in SCCM" here and on the Overview until an admin marks it done. Turn it off when SCCM is gone.</span></label>' +
      (p && p.sccmDone ? '<p class="nim-hint" style="margin:10px 0 0">Package ' + esc(p.version) + ' was marked as updated in SCCM by ' + esc(p.sccmDone.by) + ', ' + esc(when(p.sccmDone.at)) + '.</p>' : '') + '</div></div>';
    return '<div class="pk-grid"><div class="pk-col">' + left + '</div><div class="pk-col">' + right + '</div></div>';
  }

  // ---------- History ----------
  function historyTab() {
    var P = V.packages || [], L = V.downloads || [], C = V.changes || [], h = '';
    h += '<div class="card" style="margin-bottom:16px"><div class="card-header"><span class="card-title">Packages<span class="nim-sub">Every package uploaded, newest first.</span></span></div>';
    if (!P.length) h += '<div class="pk-pad"><div class="nim-empty">No package has been uploaded yet.</div></div>';
    else {
      h += '<div class="pk-scroll"><table class="pk-tbl pk-cards"><thead><tr><th scope="col">Package</th><th scope="col">State</th><th scope="col">Made</th><th scope="col">Expires</th><th scope="col">Replaced</th><th scope="col">Downloads</th><th scope="col">File</th></tr></thead><tbody>' +
        P.map(function (p) {
          var state = p.inUse ? '<span class="badge badge-success">In Use</span>' : p.state === 'testing' ? '<span class="badge badge-info">Testing</span>' :
            p.state === 'requested' || p.state === 'building' ? '<span class="badge badge-info">Renewing</span>' : p.state === 'failed' && p.renewal ? '<span class="badge badge-neutral">Not Used</span>' :
            !p.published ? '<span class="badge badge-neutral">Not Finished</span>' : '<span class="badge badge-neutral">Not in Use</span>';
          return '<tr><td data-l="Package"><b>Package ' + esc(p.version) + '</b>' + (p.file ? '<div class="nim-hint" style="margin:2px 0 0">' + esc(p.file) + '</div>' : '') + '</td><td data-l="State">' + state + '</td>' +
            '<td data-l="Made">' + esc(when(p.made)) + '<div class="nim-hint" style="margin:2px 0 0">' + (p.renewal ? 'Renewed from ServiceNow by ' + esc(p.renewal.by) : p.by ? 'By hand, uploaded by ' + esc(p.by) : 'By hand') + '</div></td>' +
            '<td data-l="Expires">' + (p.expires ? esc(dayOf(p.expires)) : 'Not recorded') + '</td><td data-l="Replaced">' + (p.retired ? esc(dayOf(p.retired)) + (p.keepUntil ? '<div class="nim-hint" style="margin:2px 0 0">File kept until ' + esc(dayOf(p.keepUntil)) + '</div>' : '') : '-') + '</td>' +
            '<td data-l="Downloads">' + esc(p.downloads) + '</td><td data-l="File">' + (p.hasFile ? '<button class="btn btn-secondary btn-sm nim-noapp" type="button" data-dl="' + esc(p.id) + '">Download</button>' : '<span class="nim-hint">File not kept</span>') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    h += '</div><div class="card" style="margin-bottom:16px"><div class="card-header"><span class="card-title">Downloads<span class="nim-sub">Every download of a package file, newest first.</span></span></div>';
    if (!L.length) h += '<div class="pk-pad"><div class="nim-empty">Nobody has downloaded a package here yet.</div></div>';
    else {
      h += '<div class="pk-scroll"><table class="pk-tbl pk-cards"><thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">Package</th></tr></thead><tbody>' +
        L.map(function (x) { return '<tr><td data-l="When">' + esc(when(x.at)) + '</td><td data-l="Who">' + esc(x.by) + '</td><td data-l="Package">Package ' + esc(x.version) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    }
    var R = (V.renew && V.renew.renewals) || [];
    h += '</div><div class="card" style="margin-bottom:16px"><div class="card-header"><span class="card-title">Renewals<span class="nim-sub">Every Renew Package, newest first.</span></span></div>';
    if (!R.length) h += '<div class="pk-pad"><div class="nim-empty">No package has been renewed from ServiceNow yet.</div></div>';
    else {
      h += '<div class="pk-scroll"><table class="pk-tbl pk-cards"><thead><tr><th scope="col">Package</th><th scope="col">Result</th><th scope="col">Started</th><th scope="col">Test Job</th></tr></thead><tbody>' +
        R.map(function (x) {
          return '<tr><td data-l="Package"><b>Package ' + esc(x.version) + '</b>' + (x.test ? '<div class="nim-hint" style="margin:2px 0 0">Test run on dev</div>' : '') + '</td>' +
            '<td data-l="Result">' + (x.state === 'done' ? '<span class="badge badge-success">Renewed</span>' : '<span class="badge badge-error">Stopped</span><div class="nim-hint" style="margin:4px 0 0">' + esc(x.why) + '</div>') + '</td>' +
            '<td data-l="Started">' + esc(when(x.startedAt)) + '<div class="nim-hint" style="margin:2px 0 0">By ' + esc(x.startedBy) + '</div></td>' +
            '<td data-l="Test Job">' + (x.labJob ? jobLink(x.labJob) : 'None') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    h += '</div><div class="card"><div class="card-header"><span class="card-title">Changes<span class="nim-sub">Renewals, template loads and SCCM updates marked as done.</span></span></div>';
    if (!C.length) h += '<div class="pk-pad"><div class="nim-empty">No changes recorded yet.</div></div>';
    else {
      h += '<div class="pk-scroll"><table class="pk-tbl pk-cards"><thead><tr><th scope="col">When</th><th scope="col">What</th><th scope="col">Who</th></tr></thead><tbody>' +
        C.map(function (x) {
          var what = x.kind === 'template' ? 'Template loaded from ' + esc(x.file || 'customizations.xml') : x.kind === 'renewed' ? (x.test ? 'Test renewal (nothing changed) to Package ' : 'Renewed to Package ') + esc(x.version) + (x.job ? ', lab job ' + esc(x.job) : '') : 'SCCM updated with Package ' + esc(x.version);
          return '<tr><td data-l="When">' + esc(when(x.at)) + '</td><td data-l="What">' + what + '</td><td data-l="Who">' + esc(x.by) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    return h + '</div>';
  }

  // ---------- Template ----------
  function settingsList(list, cmp) {
    if (!list.length) return '<div class="nim-empty">No settings in this project.</div>';
    return '<div class="pk-scroll"><table class="pk-tbl pk-cards pk-set"><thead><tr><th scope="col">Setting</th>' + (cmp ? '<th scope="col">Loaded Now</th><th scope="col">In This File</th>' : '<th scope="col">Value</th>') + '</tr></thead><tbody>' +
      list.map(function (s) {
        var val = function (v, secret) {
          if (secret === 'token') return '<span class="badge badge-neutral">Hidden</span><div class="nim-hint" style="margin:2px 0 0">The bulk token, replaced at each renewal</div>';
          if (secret) return '<span class="badge badge-neutral">Hidden</span><div class="nim-hint" style="margin:2px 0 0">Kept, sent encrypted to Nimbus Server</div>';
          return v === null ? '<span class="nim-hint">Not set</span>' : v === '' ? '<span class="nim-hint">Empty</span>' : '<span class="pk-val">' + esc(v) + '</span>';
        };
        return '<tr><td data-l="Setting"><span class="pk-path">' + esc(s.path) + '</span></td>' + (cmp
          ? '<td data-l="Loaded Now">' + (s.old === 'Hidden' ? val('', 'secret') : val(s.old, '')) + '</td><td data-l="In This File">' + (s.now === 'Hidden' ? val('', 'secret') : val(s.now, '')) + '</td>'
          : '<td data-l="Value">' + val(s.value, s.secret) + '</td>') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  function templateTab() {
    var R = V.renew || {}, T = R.template, S = R.settings || {}, h = '', left = '', right = '', p = V.inUse;
    if (TPL) {
      var pv = TPL.preview;
      left += '<div class="card"><div class="card-header"><span class="card-title">Check the New Template<span class="nim-sub">' + esc(pv.fileName) + ', ' + esc(pv.settings.length) + ' settings, ' + esc(pv.secretCount) + ' hidden</span></span><span class="badge badge-info">Not Saved</span></div><div class="pk-pad">' +
        (TPL.replacing ? (TPL.changes.length ? '<p class="pk-p">These settings differ from the template loaded now. Hidden values are never compared.</p>' + settingsList(TPL.changes, true) : '<div class="nim-msg ok" style="margin:0 0 12px">Same settings as the template loaded now. Only hidden values can differ.</div>') : '<p class="pk-p">Every renewal is built from these settings. Hidden values never show on this page.</p>' + settingsList(pv.settings, false)) +
        (pv.tokenExpires ? '<p class="nim-hint" style="margin:12px 0 0">The bulk token in this file expires on ' + esc(dayOf(pv.tokenExpires)) + '.</p>' : '') +
        '<div class="pk-acts" style="margin-top:14px"><button class="btn btn-primary btn-sm" type="button" id="pkTplSave">Save Template</button><button class="btn btn-secondary btn-sm" type="button" id="pkTplCancel">Cancel</button></div></div></div>';
    } else if (!T) {
      left += '<div class="card"><div class="card-header"><span class="card-title">Template<span class="nim-sub">The settings every renewal from ServiceNow is built from.</span></span><span class="badge badge-neutral">Not Loaded</span></div><div class="pk-pad">' +
        '<p class="pk-p">Load the customizations.xml file from the Windows Configuration Designer project that made the package in use. Do it right after the next renewal by hand, from the project folder on your PC.</p>' + tplPicker('Load Template') + '</div></div>';
    } else {
      var same = T.tokenExpires && p && p.expires && T.tokenExpires !== p.expires;
      left += '<div class="card"><div class="card-header"><span class="card-title">Template<span class="nim-sub">Every renewal is built from these settings.</span></span><span class="badge badge-success">Loaded</span></div><div class="pk-pad">' +
        '<dl class="nim-kv pk-kv" style="margin:0 0 14px"><dt>Project</dt><dd>' + esc((T.project && T.project.Name) || 'Windows Configuration Designer project') + (T.project && T.project.Version ? ', version ' + esc(T.project.Version) : '') + '</dd>' +
        '<dt>Loaded</dt><dd>' + esc(when(T.loadedAt)) + ', by ' + esc(T.loadedBy) + ', from ' + esc(T.fileName) + '</dd>' +
        '<dt>Hidden</dt><dd>' + esc(T.secretCount) + ' value' + (T.secretCount === 1 ? '' : 's') + ': the bulk token' + (T.keptSecrets ? ' and ' + esc(T.keptSecrets) + ' other secret' + (T.keptSecrets === 1 ? '' : 's') : '') + '</dd>' +
        (T.tokenExpires ? '<dt>Its token</dt><dd>Expires ' + esc(dayOf(T.tokenExpires)) + (same ? ' <button class="nim-linkbtn" type="button" id="pkTplDate" data-d="' + esc(T.tokenExpires) + '">Use This Date for Package ' + esc(p.version) + '</button>' : '') + '</dd>' : '') + '</dl>' +
        settingsList(T.settings || [], false) + '</div></div>';
      left += '<div class="card"><div class="card-header"><span class="card-title">Replace Template</span></div><div class="pk-pad"><p class="pk-p">After a renewal by hand, load the project file again. You see what changes before it is saved.</p>' + tplPicker('Check File') + '</div></div>';
    }
    var seqs = (R.labSequences || []).filter(function (q) { return q.finish === 'entra' || q.id === S.labSequence; });
    right += '<div class="card"><div class="card-header"><span class="card-title">Renewal Settings</span></div><div class="pk-pad pk-form">' +
      '<label class="nim-lbl" for="pkAcct">Package Service Account</label><input class="nim-in" id="pkAcct" type="email" autocomplete="off" spellcheck="false" placeholder="name@company.com" value="' + esc(S.account) + '"/>' +
      '<p class="nim-hint">Signs in once at each renewal, on Microsoft\'s page only. It must not need MFA. Its password is never stored.</p>' +
      '<label class="nim-lbl" for="pkLabSeq">Lab Sequence for the Test</label><select class="nim-in" id="pkLabSeq"><option value="">Pick a lab Entra sequence</option>' +
      seqs.map(function (q) { return '<option value="' + esc(q.id) + '"' + (q.id === S.labSequence ? ' selected="selected"' : '') + '>' + esc(q.name) + '</option>'; }).join('') + '</select>' +
      '<label class="nim-lbl" for="pkLabSer">Lab Serial for the Test</label><input class="nim-in nim-mono" id="pkLabSer" type="text" spellcheck="false" value="' + esc(S.labSerial) + '"/>' +
      '<p class="nim-hint">A lab device with this serial enrolls with the new package before it is put in use.</p>' +
      '<label class="nim-lbl" for="pkClient">App Registration Client ID <span class="nim-hint">(optional)</span></label><input class="nim-in nim-mono" id="pkClient" type="text" spellcheck="false" placeholder="Only for Sign In with Microsoft" value="' + esc(S.clientId) + '"/>' +
      '<div class="pk-acts" style="margin-top:12px"><button class="btn btn-primary btn-sm" type="button" id="pkSetSave">Save Settings</button></div></div></div>';
    right += '<div class="card"><div class="card-header"><span class="card-title">What Changes at Each Renewal</span></div><div class="pk-pad"><p class="pk-p">The bulk token, its expiry and the package version.</p><p class="pk-p" style="margin:0">Everything else comes from the template as it is.</p></div></div>';
    right += '<div class="card"><div class="card-header"><span class="card-title">Where It Is Kept</span></div><div class="pk-pad"><p class="pk-p">In the Nimbus secret store, because the project file holds the current token. This page shows the settings only, never a hidden value.</p><p class="pk-p" style="margin:0">Load it from the project folder on your PC. Never email it or put it on a share.</p></div></div>';
    return h + '<div class="pk-grid"><div class="pk-col">' + left + '</div><div class="pk-col">' + right + '</div></div>';
  }
  function tplPicker(label) {
    return '<div class="pk-upload"><label class="nim-lbl" for="pkTplFile" style="margin:0">Project File (customizations.xml)</label><input class="nim-in" type="file" id="pkTplFile" accept=".xml"/>' +
      '<div class="pk-acts"><button class="btn btn-primary btn-sm" type="button" id="pkTplCheck">' + esc(label) + '</button></div></div>';
  }

  // ---------- Renew Package ----------
  var STEPS = [['Sign In', 'Package account'], ['Build', 'On Nimbus Server'], ['Lab Test', 'A lab job'], ['Switch', 'Put it in use']];
  function stepOf(stage) {
    if (stage === 'requested' || stage === 'sign-in-waiting') return 0;
    if (stage === 'signed-in' || stage === 'building' || stage === 'uploaded' || stage === 'checking') return 1;
    if (/^lab-/.test(String(stage))) return 2;
    return stage === 'switched' ? 4 : 0;
  }
  function jobLink(j) { return '<a href="intune_imaging_job.do?job=' + encodeURIComponent(j.id) + '">' + esc(j.number) + '</a>'; }
  function live() { return (RV && RV.renewal) || (V && V.renew && V.renew.renewal) || null; }
  function ready() { return (RV && RV.readiness) || (V && V.renew && V.renew.readiness) || { ready: false, why: '' }; }
  function renewCard() {
    var r = live(), rd = ready(), h = '<div class="card"><div class="card-header"><span class="card-title">Renew Package</span>' + (r && r.state === 'running' ? '<span class="badge badge-info">Running</span>' : '') + '</div><div class="pk-pad">';
    if (r && r.state === 'running') {
      h += '<p class="pk-p"><b>Renewing to Package ' + esc(r.version) + '.</b> ' + esc(r.message || 'Started ' + when(r.startedAt) + ' by ' + r.startedBy + '.') + '</p><button class="btn btn-primary btn-sm" type="button" data-tab="renewal">Open Progress</button></div></div>';
      return h;
    }
    h += '<p class="pk-p">Makes a new package with the same settings, tests it on a lab device and then puts it in use.</p>' +
      '<button class="btn btn-primary btn-sm" type="button" data-renew="1"' + (rd.ready ? '' : ' disabled="disabled"') + '>Renew Package</button>' +
      (rd.ready ? '' : '<p class="pk-soon">' + esc(rd.why) + ' Until then, use Renew by Hand.</p>');
    if (r && r.finishedAt) h += '<p class="nim-hint" style="margin:10px 0 0">Last renewal: ' + (r.state === 'done' ? 'Package ' + esc(r.version) + (r.test ? ', a test run,' : '') + ' finished ' : 'stopped ') + esc(when(r.finishedAt)) + '. <button class="nim-linkbtn" type="button" data-tab="renewal">Details</button></p>';
    return h + '</div></div>';
  }
  function flowBar(cur, failedAt) {
    return '<ol class="pk-flow">' + STEPS.map(function (s, i) {
      var cls = failedAt !== null && i === failedAt ? 'x' : i < cur ? 'done' : i === cur ? 'on' : '';
      var sub = cls === 'done' ? 'Done' : cls === 'x' ? 'Stopped' : cls === 'on' ? 'Now' : s[1];
      return '<li class="' + cls + '"><b>' + (i + 1) + ' ' + esc(s[0]) + '</b>' + esc(sub) + '</li>';
    }).join('') + '</ol>';
  }
  function at(r, names) { for (var i = names.length - 1; i >= 0; i--) if (r.stages && r.stages[names[i]]) return r.stages[names[i]]; return ''; }
  function clock(iso) { var d = dt(iso); return d ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''; }
  function signInBox(r, s) {
    var acct = '<b>' + esc(r.account) + '</b>';
    if (r.method === 'redirect' && r.signInSent) return '<div class="nim-msg ok" style="margin:10px 0 0">Signed in. Nimbus Server is taking it from here.</div>';
    if (!s) return '<div class="nim-msg info" style="margin:10px 0 0">Nimbus Server is getting the sign-in ready. This box shows it in a few seconds.</div>';
    var cd = s.expiresAt ? ' <span class="pk-cd" data-until="' + esc(s.expiresAt) + '"></span>' : '';
    if (s.method === 'device-code') {
      return '<div class="pk-hand"><p class="pk-p">Open the link, enter the code, and sign in as ' + acct + '.' + cd + '</p>' +
        '<div class="pk-codeln"><a class="btn btn-secondary btn-sm" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">Open ' + esc(s.url.replace(/^https:[/][/]/, '')) + '</a>' +
        '<span class="pk-code" id="pkCode">' + esc(s.code) + '</span><button class="btn btn-secondary btn-sm" type="button" id="pkCopy">Copy Code</button></div>' +
        '<p class="nim-hint" style="margin:10px 0 0">The code works once and only for this renewal. It is never saved in ServiceNow.</p></div>';
    }
    if (s.method === 'redirect') {
      return '<div class="pk-hand"><div class="pk-codeln"><button class="pk-ms" type="button" id="pkMs" data-u="' + esc(s.authorizeUrl) + '"><i aria-hidden="true"><b></b><b></b><b></b><b></b></i>Sign In with Microsoft</button></div>' +
        '<p class="pk-p" style="margin:10px 0 0">Opens Microsoft\'s own sign-in page in a new tab. Sign in as ' + acct + '. When Microsoft sends you back, that tab hands the sign-in to Nimbus Server by itself.' + cd + '</p></div>';
    }
    return '<div class="pk-hand"><p class="pk-p" style="margin:0">Sign in on <b>' + esc(s.server || r.server) + '</b>: open Nimbus Server Setup there and choose Renew Package. Sign in as ' + acct + '.' + cd + '</p></div>';
  }
  function renewalTab() {
    var r = live(), rd = ready(), S = (V.renew && V.renew.settings) || {}, inUse = V.inUse, h = '';
    if (!r || (r.state !== 'running' && START)) {
      // Before a renewal: the sign-in step from the mockup, with what happens next.
      var M = rd.methods || [], names = { 'device-code': 'A code on this page (device code)', redirect: 'Sign In with Microsoft here', 'on-server': 'On Nimbus Server' };
      h += flowBar(0, null) + '<div class="pk-grid"><div class="pk-col"><div class="card"><div class="card-header"><span class="card-title">Sign In with the Package Service Account</span></div><div class="pk-pad">' +
        '<p class="pk-p">Microsoft gives the new package its enrollment token after one sign-in. Use the package service account' + (S.account ? ', <b>' + esc(S.account) + '</b>,' : '') + ' not your own account. It must not need MFA.</p>' +
        (M.length > 1 ? '<label class="nim-lbl" for="pkMethod">How to Sign In</label><select class="nim-in" id="pkMethod" style="max-width:340px">' + M.map(function (m) { return '<option value="' + esc(m) + '"' + (m === (S.clientId ? 'redirect' : 'device-code') ? ' selected="selected"' : '') + '>' + esc(names[m] || m) + '</option>'; }).join('') + '</select>' : '') +
        (rd.ready ? '' : '<div class="nim-msg warn" style="margin:12px 0 0">' + esc(rd.why) + '</div>') +
        '<div class="pk-acts" style="margin-top:14px"><button class="btn btn-primary btn-sm" type="button" id="pkStart"' + (rd.ready ? '' : ' disabled="disabled"') + '>Start Renewal</button><button class="btn btn-secondary btn-sm" type="button" data-tab="use">Back to the Package</button></div>' +
        (rd.test ? '<p class="nim-hint" style="margin:10px 0 0">Test mode on dev: a stub server answers and the package in use never changes.</p>' : '') + '</div></div></div>' +
        '<div class="pk-col"><div class="card"><div class="card-header"><span class="card-title">What Happens Next</span></div><div class="pk-pad"><ol class="pk-ol">' +
        '<li>Nimbus Server builds Package ' + esc(nextVersion()) + ' from the template. Only the token, its expiry and the version change.</li>' +
        '<li>A lab job on <span class="nim-mono">' + esc(S.labSerial || 'NIMTEST-PPKG') + '</span> joins Entra with the new package.</li>' +
        '<li>When the lab job passes, the new package is in use' + (inUse ? ' and Package ' + esc(inUse.version) + ' is kept for 30 days' : '') + '.</li></ol>' +
        '<p class="nim-hint" style="margin:10px 0 0">Renewing takes about 15 minutes, most of it the lab test. The package in use keeps working until the new one passes.</p></div></div></div></div>';
      return h;
    }
    var running = r.state === 'running', failed = r.state === 'failed', cur = running ? stepOf(r.stage) : r.state === 'done' ? 4 : stepOf(r.failedStage), fx = failed ? stepOf(r.failedStage) : null;
    var b = r.built || {}, lj = r.labJob;
    if (r.state === 'done') h += '<div class="nim-msg ok">' + (r.test ? '<b>Test run finished.</b> ' + esc(r.message) : '<b>Package ' + esc(r.version) + ' is in use' + (b.expires ? ' and good until ' + esc(dayOf(b.expires)) : '') + '.</b> ' + (lj ? 'Lab job ' + esc(lj.number) + ' joined Entra and enrolled in Intune. ' : '') + 'Every Entra join from now on uses Package ' + esc(r.version) + '.') + '</div>';
    if (failed) h += '<div class="nim-msg err"><b>Renewal stopped.</b> ' + esc(r.why) + '</div><div class="nim-msg ok">Nothing changed for imaging.' + (inUse ? ' Package ' + esc(inUse.version) + ' is still in use' + (inUse.expires ? ' and good until ' + esc(dayOf(inUse.expires)) : '') + '.' : '') + '</div>';
    h += '<div class="pk-line" style="margin:0 0 14px"><span><b class="pk-big">' + (r.state === 'done' ? 'Package ' + esc(r.version) + (r.test ? ', Test Run' : ' Is in Use') : failed ? 'Renewal to Package ' + esc(r.version) + ' Stopped' : 'Renewing to Package ' + esc(r.version)) + '</b>' +
      '<span class="nim-hint" style="display:block;margin:2px 0 0">Started ' + esc(when(r.startedAt)) + ' by ' + esc(r.startedBy) + (running && r.oldVersion ? '. Package ' + esc(r.oldVersion) + ' stays in use until this finishes.' : '.') + '</span></span><span class="pk-acts" style="flex:0 0 auto">' +
      (running ? '<button class="btn btn-danger btn-sm" type="button" id="pkCancel">Cancel Renewal</button>' : '') +
      (failed && lj ? '<a class="btn btn-secondary btn-sm" href="intune_imaging_job.do?job=' + encodeURIComponent(lj.id) + '">Open the Test Job</a>' : '') +
      (failed ? '<button class="btn btn-primary btn-sm" type="button" id="pkAgain" data-lab="' + (/^lab-|^checking$/.test(String(r.failedStage)) && b.sha256 && !r.cancelledBy ? '1' : '') + '">Try Again</button>' : '') +
      (!running ? '<button class="btn btn-secondary btn-sm" type="button" data-tab="use">Back to the Package</button>' : '') + '</span></div>';
    h += flowBar(cur, fx);
    var rows = [
      { t: 'Sign In', at: at(r, ['sign-in-waiting', 'signed-in']), m: cur > 0 || (failed && fx > 0) ? (r.signedInAs ? 'Signed in as ' + esc(r.signedInAs) + '.' : 'Signed in.') + (b.expires ? ' Microsoft gave a new enrollment token, good until ' + esc(dayOf(b.expires)) + '.' : '') :
        r.stage === 'requested' ? esc(r.message || 'Waiting for Nimbus Server ' + r.server + ' to pick up the request.') : 'Waiting for the package account to sign in. Sign in within 15 minutes.' + signInBox(r, RV && RV.signIn) },
      { t: 'Build', at: at(r, ['building', 'uploaded', 'checking']), m: cur > 1 || (failed && fx > 1) ? 'Nimbus Server built <span class="nim-mono">' + esc(r.fileName) + '</span> from the template.' + (b.sameSettings === false ? ' Its template is not the one loaded now.' : ' Its settings match the template.') + (b.account ? ' New account <span class="nim-mono">' + esc(b.account) + '</span>.' : '') :
        r.stage === 'signed-in' ? 'Signed in as ' + esc(r.signedInAs || r.account) + '. Getting a new token from Microsoft.' : r.stage === 'building' ? 'Building version ' + esc(r.version) + ' with the same settings as the package in use.' : r.stage === 'uploaded' || r.stage === 'checking' ? 'Built and uploaded. Checking the file.' : 'Starts after the sign-in.' },
      { t: 'Lab Test', at: at(r, ['lab-test-waiting', 'lab-test-running', 'lab-test-passed']), m: cur > 2 ? 'The lab device joined Entra ID and enrolled in Intune' + (lj ? ' (lab job ' + jobLink(lj) + ')' : '') + '.' :
        cur === 2 || (failed && fx === 2) ? (lj ? 'Lab job ' + jobLink(lj) + ' on <span class="nim-mono">' + esc(lj.serial) + '</span>: ' : '') + esc(r.stage === 'lab-test-running' ? (/needs attention/.test(String(r.message)) ? 'needs attention, ' + (r.step || 'see its job page') : r.step || 'imaging') + '.' : r.stage === 'lab-test-waiting' ? 'waiting for a lab device with this serial to start.' : 'stopped.') +
          (r.stage === 'lab-test-running' ? '<span class="pk-bar" style="display:block"><i style="width:' + Math.max(2, Math.min(100, r.percent || 0)) + '%"></i></span>' : '') : 'A lab job enrolls with the new package before it is used.' },
      { t: 'Switch', at: at(r, ['switched']), m: cur > 3 ? esc(r.message) : 'Package ' + esc(r.version) + ' goes in use when the lab job shows the device joined to Entra and enrolled in Intune.' }
    ];
    h += '<div class="pk-grid"><div class="pk-col"><div class="card"><div class="card-header"><span class="card-title">Progress' + (running ? '<span class="nim-sub">Updates by itself every 5 seconds.</span>' : '') + '</span></div><div class="pk-pad"><ol class="pk-steps">' +
      rows.map(function (x, i) {
        var st = fx === i ? 'x' : i < cur ? 'done' : i === cur && running ? 'run' : '';
        return '<li class="' + st + '"><span class="pk-dot" aria-hidden="true">' + (st === 'done' ? '&#10003;' : st === 'x' ? '&#10005;' : st === 'run' ? '&#9654;' : i + 1) + '</span><span><b>' + esc(x.t) + '</b>' +
          '<span class="pk-m">' + (st === 'x' ? esc(r.why) : x.m) + '</span></span><span class="pk-t">' + (x.at ? esc(clock(x.at)) : st === 'run' ? 'Now' : st === 'x' || failed ? '' : 'Next') + '</span></li>';
      }).join('') + '</ol></div></div></div>';
    h += '<div class="pk-col"><div class="card"><div class="card-header"><span class="card-title">Right Now</span></div><div class="pk-pad"><dl class="nim-kv pk-kv" style="margin:0">' +
      '<dt>In use</dt><dd>' + (inUse ? 'Package ' + esc(inUse.version) + (running ? ', until the switch' : '') : 'None') + '</dd>' +
      '<dt>New</dt><dd>Package ' + esc(r.version) + (r.state === 'done' ? (r.test ? ', a test run, never used' : ', in use') : failed ? ', not used' : b.sha256 ? ', made ' + esc(clock(at(r, ['checking', 'uploaded']))) + ', not in use yet' : ', not built yet') + '</dd>' +
      '<dt>Server</dt><dd>' + esc(r.server) + '</dd><dt>Sign-in</dt><dd>' + esc({ 'device-code': 'Device code', redirect: 'Microsoft sign-in here', 'on-server': 'On the server' }[r.method] || r.method) + '</dd>' +
      (r.finishedAt ? '<dt>Finished</dt><dd>' + esc(when(r.finishedAt)) + '</dd>' : '') + '</dl></div></div>' +
      (running ? '<div class="card"><div class="card-header"><span class="card-title">You Can Leave This Page</span></div><div class="pk-pad"><p class="pk-p" style="margin:0">The renewal goes on without it. ServiceNow checks every 5 minutes, and this page shows where it is when you come back.</p></div></div>' : '') +
      (r.state === 'done' && !r.test && V.sccm && V.sccm.on ? '<div class="card"><div class="card-header"><span class="card-title">Next</span></div><div class="pk-pad"><p class="pk-p" style="margin:0">Download Package ' + esc(r.version) + ' and replace the old one in SCCM, then select Mark as Done on Package in Use.</p></div></div>' : '') +
      '</div></div>';
    return h;
  }
  var START = false;
  function nextVersion() { var n = 0; ((V && V.packages) || []).forEach(function (p) { n = Math.max(n, p.version || 0); }); return n + 1; }

  function render() {
    if (!V) return;
    var dl = $('pkDownload'), rb = $('pkRenew'), r = live(), rd = ready();
    if (dl) dl.disabled = !(V.inUse && V.inUse.hasFile);
    if (rb) {
      var open = !!(r && r.state === 'running');
      rb.disabled = !(open || rd.ready);
      rb.textContent = open ? 'Open Renewal' : 'Renew Package';
      rb.title = open || rd.ready ? '' : rd.why;
    }
    var tabs = [['use', 'Package in Use'], ['history', 'History'], ['template', 'Template']];
    if (TAB === 'renewal' || (r && r.state === 'running')) tabs.push(['renewal', r && r.state === 'running' ? 'Renewal in Progress' : 'Renew Package']);
    $('pkBody').innerHTML = topLines() + '<div class="pk-tabs" role="tablist" aria-label="Enrollment package sections">' + tabs.map(function (t) {
      return '<button type="button" role="tab" class="pk-tab' + (TAB === t[0] ? ' on' : '') + '" aria-selected="' + (TAB === t[0] ? 'true' : 'false') + '" data-tab="' + t[0] + '">' + esc(t[1]) + '</button>';
    }).join('') + '</div>' + (TAB === 'history' ? historyTab() : TAB === 'template' ? templateTab() : TAB === 'renewal' ? renewalTab() : useTab());
    countdown();
    schedule();
  }
  // The renewal is read every 5 seconds while it runs and the page is open; the sign-in countdown ticks every second.
  function schedule() {
    var r = live();
    if (pollT) { clearTimeout(pollT); pollT = null; }
    // The first read is at once (the sign-in hand-off is never in the page data), then every 5 seconds.
    if (r && r.state === 'running') pollT = setTimeout(poll, RV ? 5000 : 300);
  }
  function poll() {
    pollT = null;
    if (busy || TPL || document.hidden) { pollT = setTimeout(poll, 5000); return; }
    var was = live();
    api('GET', '/admin/package/renewal').then(function (x) {
      if (x.status !== 200 || !x.json) { schedule(); return; }
      RV = x.json;
      var now = RV.renewal;
      if (was && now && (was.state !== now.state || (now.stage === 'switched' && was.stage !== 'switched'))) { load(); return; }
      if (TAB === 'renewal') render(); else schedule();
    });
  }
  function countdown() {
    if (tickT) { clearInterval(tickT); tickT = null; }
    var els = document.querySelectorAll('.pk-cd');
    if (!els.length) return;
    var paint = function () {
      for (var i = 0; i < els.length; i++) {
        var left = Math.max(0, Math.floor((Date.parse(els[i].getAttribute('data-until')) - Date.now()) / 1000));
        els[i].textContent = left ? 'Time left: ' + Math.floor(left / 60) + ':' + ('0' + (left % 60)).slice(-2) + '.' : 'The sign-in time is up.';
      }
    };
    paint();
    tickT = setInterval(paint, 1000);
  }
  function startRenewal(t) {
    var m = $('pkMethod');
    t.disabled = true;
    t.textContent = 'Starting...';
    api('POST', '/admin/package/renewal', { method: m ? m.value : '' }).then(function (x) {
      if (x.status !== 201 || !x.json) { t.disabled = false; t.textContent = 'Start Renewal'; note('err', x.error || 'The renewal did not start. Try again.'); return; }
      RV = x.json;
      START = false;
      note('ok', 'Renewal started. Nimbus Server picks it up within a minute.');
      load();
    });
  }
  function signInBack() {
    var b = back;
    back = null;
    if (b.error) { note('err', 'Microsoft did not sign in: ' + String(b.error_description || b.error).slice(0, 300) + ' Start the renewal again if it stopped.'); return; }
    note('info', 'Passing the sign-in to Nimbus Server...');
    api('POST', '/admin/package/renewal/sign-in', { code: b.code, state: b.state }).then(function (x) {
      if (x.status !== 200 || !x.json) { note('err', (x.error || 'The sign-in could not be passed on.') + ' Start the renewal again if it stopped.'); return; }
      RV = x.json;
      note('ok', 'Signed in. Nimbus Server is taking it from here. You can close this tab.');
      render();
    });
  }
  function checkTemplate(t) {
    var el = $('pkTplFile'), file = el && el.files && el.files[0];
    if (!file) { note('err', 'Pick customizations.xml from the project folder first.'); return; }
    if (!/\.xml$/i.test(file.name)) { note('err', 'Pick the project\'s customizations.xml file.'); return; }
    if (file.size > 400000) { note('err', 'That file is too large for a Windows Configuration Designer enrollment project.'); return; }
    t.disabled = true;
    var rd = new FileReader();
    rd.onload = function () {
      var xml = String(rd.result || '');
      api('POST', '/admin/package/template', { fileName: file.name, xml: xml }).then(function (x) {
        t.disabled = false;
        if (x.status !== 200 || !x.json) { note('err', x.error || 'The file could not be read. Try again.'); return; }
        TPL = { preview: x.json.preview, changes: x.json.changes || [], replacing: x.json.replacing, xml: xml, fileName: file.name };
        note('', '');
        render();
      });
    };
    rd.onerror = function () { t.disabled = false; note('err', 'The file could not be read from your PC.'); };
    rd.readAsText(file);
  }
  function saveTemplate(t) {
    t.disabled = true;
    api('POST', '/admin/package/template', { fileName: TPL.fileName, xml: TPL.xml, save: true }).then(function (x) {
      t.disabled = false;
      if (x.status !== 200 || !x.json) { note('err', x.error || 'The template was not saved. Try again.'); return; }
      TPL = null;
      V = x.json;
      render();
      note('ok', 'Template saved in the secret store. Delete any copy you made of the project file.');
    });
  }
  function saveRenewSettings(t) {
    var acct = $('pkAcct').value.replace(/^\s+|\s+$/g, ''), ser = $('pkLabSer').value.replace(/^\s+|\s+$/g, '').toUpperCase(), cid = $('pkClient').value.replace(/^\s+|\s+$/g, '');
    if (acct && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(acct)) { note('err', 'Enter the package service account as its sign-in name, like name@company.com.'); return; }
    if (!/^NIMTEST/.test(ser)) { note('err', 'The lab serial must be a lab serial (it starts with NIMTEST).'); return; }
    if (cid && !/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(cid)) { note('err', 'The client ID is a GUID, like 00000000-0000-0000-0000-000000000000.'); return; }
    var body = { settings: { 'nimbus.ppkg.account': acct, 'nimbus.ppkg.lab_serial': ser, 'nimbus.ppkg.lab_sequence': $('pkLabSeq').value, 'nimbus.ppkg.client_id': cid }, variables: {},
      labels: { 'nimbus.ppkg.account': 'Package Service Account', 'nimbus.ppkg.lab_serial': 'Lab Serial for the Test', 'nimbus.ppkg.lab_sequence': 'Lab Sequence for the Test', 'nimbus.ppkg.client_id': 'App Registration Client ID' } };
    t.disabled = true;
    api('POST', '/admin/settings', body).then(function (x) {
      t.disabled = false;
      if (x.status !== 200) { note('err', x.error || 'The settings were not saved. Try again.'); return; }
      load(['ok', 'Renewal settings saved.']);
    });
  }

  // ---------- Download Package: a warning, a tick box, and the file streamed from the server (which records the download) ----------
  function find(id) { var P = (V && V.packages) || []; for (var i = 0; i < P.length; i++) if (P[i].id === id) return P[i]; return null; }
  function downloadDialog(id) {
    var p = find(id);
    if (!p) return;
    var back = document.createElement('div');
    back.className = 'nim-dlg-back';
    back.innerHTML = '<div class="nim-dlg" role="dialog" aria-modal="true" aria-labelledby="pkDlgT"><div class="nim-dlg-title" id="pkDlgT">Download Package ' + esc(p.version) + '?</div>' +
      '<div class="nim-msg warn" style="margin:10px 0 0">This file can join any device to your Entra tenant' + (p.expires ? ' until it expires on ' + esc(dayOf(p.expires)) : ' until it expires') +
      '. Keep it off email, chat and open shares. Put it only where it is needed, such as SCCM, and delete other copies.</div>' +
      '<p class="nim-dlg-text" style="margin-top:10px">The download is recorded in History with your name, the time and the package.</p>' +
      '<label class="pk-tick"><input type="checkbox" id="pkUnderstood"/><span>I understand that this file joins devices to the tenant.</span></label>' +
      '<p class="nim-hint" id="pkDlgHint" style="margin:8px 0 0"></p>' +
      '<div class="nim-dlg-acts" style="margin-top:16px"><button type="button" class="btn btn-secondary btn-sm" data-pkdlg="no">Cancel</button><button type="button" class="btn btn-primary btn-sm" data-pkdlg="yes" disabled="disabled">Download .ppkg</button></div></div>';
    var before = document.activeElement, yes = null;
    function close() { document.removeEventListener('keydown', key, true); if (back.parentNode) back.parentNode.removeChild(back); try { if (before && before.focus) before.focus(); } catch (e) { /* gone */ } }
    function key(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }
    back.addEventListener('change', function (e) { if (e.target && e.target.id === 'pkUnderstood') yes.disabled = !e.target.checked; });
    back.addEventListener('click', function (e) {
      e.stopPropagation();
      if (e.target === back) { close(); return; }
      var b = e.target && e.target.closest ? e.target.closest('[data-pkdlg]') : null;
      if (!b) return;
      if (b.getAttribute('data-pkdlg') === 'no') { close(); return; }
      if (!$('pkUnderstood').checked) return;
      b.disabled = true;
      b.textContent = 'Downloading...';
      fetchFile(p).then(function (err) {
        if (err) { b.disabled = false; b.textContent = 'Download .ppkg'; $('pkDlgHint').textContent = err; return; }
        close();
        load(['ok', 'Package ' + p.version + ' downloaded. The download is recorded in History. Delete the copy once it is where it is needed.']);
      });
    });
    document.body.appendChild(back);
    document.addEventListener('keydown', key, true);
    yes = back.querySelector('[data-pkdlg="yes"]');
    $('pkUnderstood').focus();
  }
  function fetchFile(p) {
    return fetch(D.api + '/admin/package/' + encodeURIComponent(p.id) + '/file?understood=1', {
      method: 'GET', credentials: 'same-origin', headers: { 'Accept': '*/*', 'X-UserToken': window.g_ck || '' }
    }).then(function (r) {
      if (r.status !== 200) {
        return r.text().then(function (t) {
          var j = null;
          try { j = JSON.parse(t); } catch (e) { j = null; }
          return (j && j.error && j.error.message ? j.error.message + '.' : 'The download failed (HTTP ' + r.status + ').') + ' Try again.';
        });
      }
      return r.blob().then(function (b) {
        var url = URL.createObjectURL(b), a = document.createElement('a');
        a.href = url;
        a.download = 'NimbusEntraEnrollment-v' + p.version + '.ppkg';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 1000);
        return '';
      });
    }, function () { return 'ServiceNow did not answer. Check your connection and try again.'; });
  }

  // ---------- Renew by Hand: the upload (as Settings did it): the file, Azure, then the secret and the expiry date ----------
  function upload(t) {
    var el = $('pkFile'), file = el && el.files && el.files[0], exp = $('pkExp') ? $('pkExp').value : '', id = '';
    if (!file) { note('err', 'Pick the .ppkg file first.'); return; }
    if (!/\.ppkg$/i.test(file.name)) { note('err', 'That is not a provisioning package. Pick the file that ends in .ppkg.'); return; }
    if (file.size > 200 * 1048576) { note('err', 'Packages can be up to 200 MB.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) { note('err', 'Enter the date the token expires, so Nimbus can warn you before it runs out.'); return; }
    var fail = function (msg) { busy = false; t.disabled = false; t.textContent = 'Upload Package'; note('err', msg); return null; };
    busy = true; t.disabled = true; t.textContent = 'Uploading...';
    note('info', 'Uploading ' + file.name + '...');
    api('POST', '/content/files', { kind: 'ppkg', name: 'Entra Enrollment Package', notes: 'Uploaded on the Enrollment Package page.' }).then(function (r) {
      if (r.status !== 201 || !r.json || !r.json.id) return fail(r.error || 'The package could not be started.');
      id = r.json.id;
      return fetch('/api/now/attachment/file?table_name=u_intune_img_media&table_sys_id=' + encodeURIComponent(id) + '&file_name=' + encodeURIComponent(file.name), {
        method: 'POST', credentials: 'same-origin', headers: { 'Accept': 'application/json', 'Content-Type': 'application/octet-stream', 'X-UserToken': window.g_ck || '' }, body: file
      }).then(function (x) { return x.status < 300; }, function () { return false; }).then(function (ok) {
        if (!ok) return fail('The upload to ServiceNow failed. Check the file and try again.');
        note('info', 'Checking and storing ' + file.name + ' in Azure...');
        return api('POST', '/content/files/' + encodeURIComponent(id) + '/publish').then(function (p) {
          if (p.status !== 200) return fail(p.error || 'The package could not be stored in Azure.');
          return api('POST', '/admin/credentials/provisioning-package', { value: 'media:' + id }).then(function (c) {
            if (c.status !== 200) return fail(c.error || 'The package was stored but could not be put in use.');
            return saveSetting('nimbus.ppkg.expires', exp, 'Entra Enrollment Package Expires').then(function (s) {
              if (s.status !== 200) return fail('The package is in use, but its expiry date was not saved. Select Change Date and enter it.');
              return c;
            });
          });
        });
      });
    }).then(function (done) {
      if (!done) return;
      busy = false;
      load(['ok', file.name + ' is the enrollment package now. Each device gets it only when its Join Entra step runs. Nimbus warns you 30 days before ' + dayOf(exp) + '.']);
    });
  }

  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('button, a') : null;
    if (!t || busy) return;
    if (t.id === 'pkRefresh') { note('', ''); load(); return; }
    if (t.id === 'pkDownload') { if (V && V.inUse) downloadDialog(V.inUse.id); return; }
    if (t.getAttribute('data-dl')) { downloadDialog(t.getAttribute('data-dl')); return; }
    if (t.id === 'pkRenew' || t.getAttribute('data-renew')) { var lr = live(); START = !(lr && lr.state === 'running'); TAB = 'renewal'; try { window.history.replaceState(null, '', '#renewal'); } catch (e2) { /* old browser */ } render(); window.scrollTo(0, 0); return; }
    if (t.id === 'pkStart') { startRenewal(t); return; }
    if (t.id === 'pkCancel') {
      if (!window.confirm('Cancel the renewal? The package in use stays in use.')) return;
      t.disabled = true;
      api('POST', '/admin/package/renewal/cancel').then(function (x) {
        if (x.status !== 200 || !x.json) { t.disabled = false; note('err', x.error || 'The renewal was not cancelled. Try again.'); return; }
        RV = x.json;
        load(['ok', 'Renewal cancelled. The package in use has not changed.']);
      });
      return;
    }
    if (t.id === 'pkAgain') {
      if (t.getAttribute('data-lab') !== '1') { START = true; render(); return; }
      t.disabled = true;
      api('POST', '/admin/package/renewal/retest').then(function (x) {
        if (x.status !== 200 || !x.json) { t.disabled = false; note('err', x.error || 'The lab test did not start again.'); return; }
        RV = x.json;
        load(['ok', 'A new lab job tests the same new package.']);
      });
      return;
    }
    if (t.id === 'pkCopy') {
      var cv = $('pkCode') ? $('pkCode').textContent : '';
      try { navigator.clipboard.writeText(cv).then(function () { t.textContent = 'Copied'; }, function () { t.textContent = 'Select and Copy'; }); } catch (e3) { t.textContent = 'Select and Copy'; }
      return;
    }
    if (t.id === 'pkMs') { window.open(t.getAttribute('data-u'), '_blank', 'noopener'); return; }
    if (t.id === 'pkTplCheck') { checkTemplate(t); return; }
    if (t.id === 'pkTplSave') { saveTemplate(t); return; }
    if (t.id === 'pkTplCancel') { TPL = null; render(); return; }
    if (t.id === 'pkSetSave') { saveRenewSettings(t); return; }
    if (t.id === 'pkTplDate') {
      var dv = t.getAttribute('data-d');
      t.disabled = true;
      saveSetting('nimbus.ppkg.expires', dv, 'Entra Enrollment Package Expires').then(function (s) {
        t.disabled = false;
        if (s.status !== 200) { note('err', s.error || 'The date was not saved. Try again.'); return; }
        load(['ok', 'The package now expires on ' + dayOf(dv) + ', as its token says.']);
      });
      return;
    }
    if (t.getAttribute('data-tab')) { TAB = t.getAttribute('data-tab'); if (TAB === 'renewal') START = false; try { window.history.replaceState(null, '', TAB === 'use' ? window.location.pathname + window.location.search : '#' + TAB); } catch (e1) { /* old browser */ } render(); return; }
    if (t.getAttribute('data-go') === 'renew') {
      e.preventDefault();
      if (TAB !== 'use') { TAB = 'use'; render(); }
      var r = $('renew');
      if (r) { r.scrollIntoView({ behavior: 'smooth', block: 'start' }); var d = r.querySelector('details'); if (d) d.open = true; }
      return;
    }
    if (t.id === 'pkDateEdit') { editDate = true; render(); if ($('pkDate')) $('pkDate').focus(); return; }
    if (t.id === 'pkDateCancel') { editDate = false; render(); return; }
    if (t.id === 'pkDateSave') {
      var v = $('pkDate').value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { note('err', 'Enter the date the token expires.'); return; }
      t.disabled = true;
      saveSetting('nimbus.ppkg.expires', v, 'Entra Enrollment Package Expires').then(function (s) {
        t.disabled = false;
        if (s.status !== 200) { note('err', s.error || 'The date was not saved. Try again.'); return; }
        editDate = false;
        load(['ok', 'The package now expires on ' + dayOf(v) + '. Nimbus warns 30, 14 and 7 days ahead.']);
      });
      return;
    }
    if (t.id === 'pkUpload') { upload(t); return; }
    if (t.id === 'pkSccmDone') {
      t.disabled = true;
      api('POST', '/admin/package/sccm-done').then(function (r) {
        if (r.status !== 200 || !r.json) { t.disabled = false; note('err', r.error || 'It was not saved. Try again.'); return; }
        V = r.json;
        render();
        note('ok', 'Marked as done. The SCCM reminder comes back after the next new package.');
      });
    }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || t.id !== 'pkSccm') return;
    t.disabled = true;
    saveSetting('nimbus.ppkg.sccm_reminder', t.checked ? 'true' : 'false', 'SCCM Reminder').then(function (s) {
      t.disabled = false;
      if (s.status !== 200) { t.checked = !t.checked; note('err', s.error || 'The SCCM reminder was not saved. Try again.'); return; }
      load(['ok', t.checked ? 'The SCCM reminder is on.' : 'The SCCM reminder is off. Nimbus no longer asks you to update the package in SCCM.']);
    });
  });
  var first = load();
  if (back && first) first.then(signInBack);
})();
