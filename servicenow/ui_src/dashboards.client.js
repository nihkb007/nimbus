/* Nimbus: Imaging, Dashboards (intune_imaging_dashboards, HANDOFF 74e and 79). The pages kiosk displays show, as a live list: a task
   sequence's Dashboard display step picks them by reference, and each job takes them as they are when it starts. Nimbus Admins add,
   change and turn dashboards off or on (never delete); everyone else with the Technician role reads. Data: GET /dashboards; saves:
   POST /dashboards. The account is a service account's sign-in name only: its password is typed on the device, never kept here. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var L = [], SITES = [], canEdit = false, show = 'active', sel = null, form = null, busy = false, loaded = false;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function andList(a) { return a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function api(method, path, body) {
    return fetch(D.api + path, {
      method: method, credentials: 'same-origin',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        var eo = j && (j.error || (j.result && j.result.error)) || null;
        if (j && j.result && typeof j.result === 'object') j = j.result;
        return { status: r.status, json: j, error: eo ? (eo.message || eo.code || '') : (r.status === 200 ? '' : 'HTTP ' + r.status) };
      });
    }, function () { return { status: 0, json: null, error: 'ServiceNow did not answer. Check your connection and try again.' }; });
  }
  function note(kind, text) { $('dbNote').innerHTML = text ? '<div class="nim-msg ' + kind + '" role="status">' + esc(text) + '</div>' : ''; }
  function byId(id) { for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
  function secs(n) { return n % 60 === 0 && n >= 60 ? plural(n / 60, 'minute', 'minutes') : plural(n, 'second', 'seconds'); }
  function clock(s) { var m = Math.floor(s / 60), x = s % 60; return m + ':' + (x < 10 ? '0' : '') + x; }
  function summary(d) {
    var n = d.pages.length, b = [plural(n, 'page', 'pages')];
    if (n > 1) b.push('each for ' + secs(d.everySeconds));
    b.push(d.kiosk ? 'full screen' : 'in a window');
    if (d.teams) b.push('with Teams');
    return b.join(', ');
  }
  function used(d) {
    var u = d.usedBy || [], names = [];
    u.forEach(function (x) { var t = x.sequence + ' v' + x.version; if (names.indexOf(t) < 0) names.push(t); });
    return names;
  }

  // ---------- the list ----------
  function rows() {
    var a = L.filter(function (d) { return d.active; }).length, o = L.length - a;
    $('dbSeg').innerHTML = [['active', 'Active', a], ['off', 'Turned off', o], ['all', 'All', L.length]].map(function (c) {
      return '<button type="button" class="db-chip' + (show === c[0] ? ' on' : '') + '" data-show="' + c[0] + '" aria-pressed="' + (show === c[0]) + '">' + c[1] + '<b>' + c[2] + '</b></button>';
    }).join('');
    var list = L.filter(function (d) { return show === 'all' || (show === 'active' ? d.active : !d.active); });
    if (!list.length) {
      $('dbRows').innerHTML = '<div class="db-body"><div class="nim-empty">' + (L.length ? 'No dashboards here.' : 'No dashboards yet.' + (canEdit ? ' Add the first one with Add a Dashboard: its pages, how long each shows and the service account it signs in with.' : ' A Nimbus Admin adds them.')) + '</div></div>';
      return;
    }
    $('dbRows').innerHTML = '<table class="db-tbl"><thead><tr><th>Dashboard</th><th>Service account</th><th>Sites</th><th>Task sequences</th><th>State</th></tr></thead><tbody>' +
      list.map(function (d) {
        var u = used(d);
        return '<tr data-id="' + esc(d.id) + '"' + (sel === d.id ? ' class="sel"' : '') + '><td class="t"><a href="#" data-open="' + esc(d.id) + '">' + esc(d.name) + '</a><span class="db-sub">' + esc(summary(d)) + '</span></td>' +
          '<td data-label="Service account"><span class="db-mono">' + esc(d.account) + '</span></td>' +
          '<td data-label="Sites">' + esc(d.sites.length ? d.sites.join(', ') : 'Every site') + '</td>' +
          '<td data-label="Task sequences">' + (u.length ? esc(u.length > 2 ? u.slice(0, 2).join(', ') + ' and ' + (u.length - 2) + ' more' : u.join(', ')) : '<span class="db-sub" style="margin:0">Not picked yet</span>') + '</td>' +
          '<td data-label="State">' + (d.active ? '<span class="nim-state ok"><i></i>Active</span>' : '<span class="nim-state"><i></i>Turned off</span>') + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  // ---------- the editor ----------
  function blank() { return { id: '', name: '', pages: [], everySeconds: 60, kiosk: true, teams: false, account: '', sites: [], active: true, usedBy: [] }; }
  function open(d) {
    sel = d ? d.id : null;
    form = d ? JSON.parse(JSON.stringify(d)) : blank();
    form.pagesText = form.pages.join('\n');
    editor(); rows(); rotation();
    if (!d && canEdit) { var n = $('dbName'); if (n) n.focus(); }
    // One column (phone, narrow window): the editor sits below the list, so bring it into view.
    var ed = $('dbEdit'), top = ed.getBoundingClientRect().top;
    if (top > window.innerHeight - 80 || top < 0) ed.scrollIntoView({ block: 'start' });
  }
  function sw(id, on, label, help, ro) {
    return '<label class="nm-swl" for="' + id + '"><input type="checkbox" role="switch" id="' + id + '"' + (on ? ' checked="checked"' : '') + (ro ? ' disabled="disabled"' : '') + '/><span class="nm-swt" aria-hidden="true"></span>' +
      '<span><b>' + esc(label) + '</b><small>' + esc(help) + '</small></span></label>';
  }
  function editor() {
    var el = $('dbEdit');
    if (!form) {
      el.innerHTML = '<div class="db-head"><span class="db-title">Dashboard Details</span></div><div class="db-body"><p class="nim-hint">Pick a dashboard to see its pages' + (canEdit ? ' and change them, or add a new one.' : '.') + '</p></div>';
      return;
    }
    var ro = !canEdit, dis = ro ? ' disabled="disabled"' : '', u = used(form), isNew = !form.id;
    var sites = SITES.map(function (s) {
      var on = form.sites.indexOf(s.code) > -1;
      return '<button type="button" class="db-chip' + (on ? ' on' : '') + '" data-site="' + esc(s.code) + '" aria-pressed="' + on + '" title="' + esc(s.name || s.code) + '"' + dis + '>' + esc(s.code) + '</button>';
    }).join('');
    el.innerHTML = '<div class="db-head"><span class="db-title">' + (isNew ? 'New Dashboard' : esc(form.name)) + '</span>' + (isNew ? '' : form.active ? '<span class="nim-state ok"><i></i>Active</span>' : '<span class="nim-state"><i></i>Turned off</span>') + '</div>' +
      '<div class="db-body">' +
      '<div class="nim-f"><label class="nim-lbl" for="dbName">Name</label><input class="nim-in" id="dbName" maxlength="100" value="' + esc(form.name) + '" placeholder="Like Shop Floor Board"' + dis + '/><p class="nim-hint">The technician picks the dashboard by this name on the device.</p></div>' +
      '<div class="nim-f"><label class="nim-lbl" for="dbPages">Pages, one link per line</label><textarea class="nim-in db-mono" id="dbPages" rows="5" spellcheck="false" placeholder="https://"' + dis + '>' + esc(form.pagesText) + '</textarea><p class="nim-hint">Each link starts with https://, up to 50 pages. With more than one, Edge turns to the next page by itself.</p></div>' +
      '<div class="nim-f" style="max-width:220px"><label class="nim-lbl" for="dbEvery">Seconds per page</label><input class="nim-in" id="dbEvery" type="number" min="10" max="3600" value="' + esc(form.everySeconds) + '"' + dis + '/><p class="nim-hint">From 10 to 3600.</p></div>' +
      '<div class="nim-f"><label class="nim-lbl" for="dbAcct">Service account</label><input class="nim-in db-mono" id="dbAcct" maxlength="256" spellcheck="false" autocomplete="off" value="' + esc(form.account) + '" placeholder="svc-board@company.com"' + dis + '/><p class="nim-hint">Its Microsoft 365 sign-in. A service account for displays, never a shared kiosk account. Its password is typed on the device and never kept here.</p></div>' +
      sw('dbKiosk', form.kiosk, 'Full screen', 'Edge opens the pages with no address bar or tabs.', ro) +
      sw('dbTeams', form.teams, 'Open Teams too', 'For a display that also joins Teams calls.', ro) +
      '<div class="nim-f" style="margin-top:6px"><span class="nim-lbl">Sites</span><div class="db-sites" role="group" aria-label="Sites">' + (sites || '<span class="nim-hint">No sites yet.</span>') + '</div><p class="nim-hint">' + (form.sites.length ? 'Offered on devices imaged for ' + esc(andList(form.sites)) + '.' : 'None picked: offered at every site.') + ' A device whose site no dashboard names is offered them all.</p></div>' +
      (isNew ? '' : '<p class="nim-hint">' + (u.length ? 'Picked by ' + esc(andList(u)) + '.' : 'No task sequence picks it yet.') + ' Changes reach the next job that starts; jobs already running keep what they started with.</p>') +
      '</div>' +
      (canEdit ? '<div class="db-acts">' + (isNew ? '<span class="grow"></span>' : '<button class="btn btn-secondary btn-sm" type="button" id="dbToggle">' + (form.active ? 'Turn Off' : 'Turn On') + '</button><span class="grow"></span>') +
        '<button class="btn btn-secondary btn-sm" type="button" id="dbCancel">Cancel</button><button class="btn btn-primary btn-sm" type="button" id="dbSave">' + (isNew ? 'Add Dashboard' : 'Save Changes') + '</button></div>' : '');
  }
  function readForm() {
    if (!form || !canEdit) return;
    form.name = $('dbName').value;
    form.pagesText = $('dbPages').value;
    form.pages = form.pagesText.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    form.everySeconds = $('dbEvery').value === '' ? '' : Number($('dbEvery').value);
    form.account = $('dbAcct').value.trim();
    form.kiosk = $('dbKiosk').checked;
    form.teams = $('dbTeams').checked;
  }

  // ---------- the live preview: what the display does, in order ----------
  function rotation() {
    var d = form || (sel ? byId(sel) : null);
    $('dbRotFor').textContent = d && d.name ? d.name : '';
    if (!d) { $('dbRot').innerHTML = '<p class="nim-hint">Pick or add a dashboard to see what its display shows, page by page.</p>'; return; }
    var pages = d.pages || [], every = Number(d.everySeconds), ok = every % 1 === 0 && every >= 10 && every <= 3600, bad = pages.filter(function (p) { return !/^https:\/\/[^\s\/?#]+\S*$/i.test(p); });
    if (!pages.length) { $('dbRot').innerHTML = '<p class="nim-hint">Add page links to see the rotation.</p>'; return; }
    var s = ok ? every : 60, h = '<ol class="db-rot">';
    pages.forEach(function (p, i) {
      var good = bad.indexOf(p) < 0;
      h += '<li><span class="t">' + clock(i * s) + '</span><span class="u">' + esc(p) + '<small' + (good ? '>' : ' class="bad">') + (good ? 'Page ' + (i + 1) + (pages.length > 1 ? ', shows for ' + secs(s) : ', stays on screen') : 'Not an https link: the device refuses it') + '</small></span></li>';
    });
    if (pages.length > 1) h += '<li><span class="t">' + clock(pages.length * s) + '</span><span class="u">Back to page 1<small>A full turn takes ' + secs(pages.length * s) + ', then it starts again</small></span></li>';
    h += '</ol><div class="db-facts">' +
      '<div><b>Window:</b> ' + (d.kiosk ? 'Edge full screen, with no address bar or tabs.' : 'An Edge window, with the address bar.') + '</div>' +
      '<div><b>Teams:</b> ' + (d.teams ? 'Opens too, signed in as the same account.' : 'Not opened.') + '</div>' +
      '<div><b>Signs in as:</b> ' + (d.account ? '<span class="db-mono">' + esc(d.account) + '</span>, automatically at every start once the technician types its password at set-up.' : 'No service account yet.') + '</div>' +
      (ok ? '' : '<div><b>Seconds per page:</b> use 10 to 3600; the preview uses 60.</div>') + '</div>';
    $('dbRot').innerHTML = h;
  }

  // ---------- actions ----------
  function load(keep) {
    return api('GET', '/dashboards').then(function (r) {
      if (r.status !== 200 || !r.json) { note('err', r.error || 'The dashboards could not be loaded.'); $('dbRows').innerHTML = ''; return; }
      L = r.json.dashboards || []; SITES = r.json.sites || []; canEdit = r.json.canEdit === true; loaded = true;
      $('dbAdd').hidden = !canEdit;
      if (!keep) {
        form = null;
        if (sel && !byId(sel)) sel = null;
        // On a wide screen the first dashboard opens by itself, so the two side panels never start empty.
        if (!sel && L.length && window.innerWidth > 1060) sel = (L.filter(function (d) { return d.active; })[0] || L[0]).id;
        if (sel) open(byId(sel));
      }
      rows(); editor(); rotation();
    });
  }
  function save(body, done) {
    if (busy) return;
    busy = true;
    api('POST', '/dashboards', body).then(function (r) {
      busy = false;
      if (r.status !== 200 || !r.json || !r.json.dashboard) { note('err', r.error || 'The dashboard could not be saved.'); return; }
      var d = r.json.dashboard, at = -1;
      for (var i = 0; i < L.length; i++) if (L[i].id === d.id) at = i;
      if (at > -1) L[at] = d; else L.push(d);
      L.sort(function (a, b) { return a.active !== b.active ? (a.active ? -1 : 1) : a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; });
      if (!d.active && show === 'active') show = 'all';
      note('ok', done(d));
      open(d);
    });
  }
  function onClick(e) {
    var t = e.target.closest ? e.target.closest('button,a,tr[data-id]') : null;
    if (!t) return;
    if (t.id === 'dbRefresh') { note('', ''); load(false); return; }
    if (t.id === 'dbAdd') { note('', ''); open(null); return; }
    if (t.getAttribute('data-show')) { show = t.getAttribute('data-show'); rows(); return; }
    if (t.getAttribute('data-open') || t.tagName === 'TR') { e.preventDefault(); note('', ''); open(byId(t.getAttribute('data-open') || t.getAttribute('data-id'))); return; }
    if (t.getAttribute('data-site') && canEdit && form) {
      readForm();
      var c = t.getAttribute('data-site'), at = form.sites.indexOf(c);
      if (at > -1) form.sites.splice(at, 1); else form.sites.push(c);
      editor(); return;
    }
    if (t.id === 'dbCancel') { form = null; if (sel) open(byId(sel)); else { editor(); rows(); rotation(); } return; }
    if (t.id === 'dbSave') {
      readForm();
      var b = { name: form.name, pages: form.pages, everySeconds: form.everySeconds, kiosk: form.kiosk, teams: form.teams, account: form.account, sites: form.sites };
      if (form.id) b.id = form.id;
      save(b, function (d) { return (form && form.id ? 'Saved ' : 'Added ') + d.name + '. The next job that picks it shows these pages.'; });
      return;
    }
    if (t.id === 'dbToggle' && form && form.id) {
      var u = used(form), off = form.active;
      if (off && u.length && !nimConfirm(t, 'Turn off ' + form.name + '? ' + andList(u) + (u.length === 1 ? ' picks' : ' pick') + ' it. New jobs leave it out; a step with no other dashboard then stops at the dashboard step.', { title: 'Turn Off Dashboard', ok: 'Turn Off' })) return;
      save({ id: form.id, active: !off }, function (d) { return d.name + (d.active ? ' is on again.' : ' is turned off. It stays in the list and can be turned on again.'); });
    }
  }
  function onInput(e) {
    if (!form || !e.target || !e.target.closest || !e.target.closest('#dbEdit')) return;
    readForm(); rotation();
  }
  document.addEventListener('click', onClick);
  document.addEventListener('input', onInput);
  document.addEventListener('change', onInput);
  if (!D.api) { note('err', 'The Nimbus API is not set up on this instance.'); return; }
  load(false);
})();
