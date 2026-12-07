/* Nimbus: Imaging overview (intune_imaging_overview), redesigned to the approved mockup (nimbus-redesign-overview.html).
   First drawn from the page's g:evaluate (GlideRecordSecure), then kept live by start/live?summary=1 every 3 seconds. The status
   ribbon holds the counts; Needs You comes first; Imaging Now, Finished Today and the right rail follow. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  ['running', 'attention', 'scheduled', 'approval', 'finished', 'intuneMissing'].forEach(function (k) { D[k] = D[k] || []; });
  D.counts = D.counts || {};
  D.days30 = D.days30 || { ok: 0, bad: 0 };
  // (26) Imaged and waiting for a person (the user's VPN sign-in, the tech's dashboard setup): its own group, never Running or
  // Needs Attention before the 3-day cap (j.wait from IntuneImagingUtil.personWaitOf; atCap is Needs Attention).
  function isWait(j) { return !!(j.wait && !j.wait.atCap); }
  D.waiting = D.running.filter(isWait);
  D.running = D.running.filter(function (j) { return !isWait(j); });
  D.counts.running = Math.max(0, (D.counts.running || 0) - D.waiting.length);
  D.counts.waiting = D.waiting.length;
  var FILTER = 'all', SENT = {}, STLIST = false, FINALL = false, BOARD_ERR = 0, LAST_OK = Date.now(), POLL_T = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function utc(s) { if (!s) return null; var t = Date.parse(String(s).replace(' ', 'T').replace(/Z?$/, 'Z')); return isNaN(t) ? null : new Date(t); }
  function when(s) {
    var d = utc(s);
    if (!d) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + t;
  }
  function n(k) { return D.counts[k] || 0; }
  // "4:05 PM" today, "yesterday, 4:05 PM", else "Nov 9, 4:05 PM".
  function sinceText(d) {
    if (!d) return 'not known';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (d.toDateString() === new Date().toDateString()) return t;
    if (d.toDateString() === new Date(Date.now() - 86400000).toDateString()) return 'yesterday, ' + t;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + t;
  }
  function minsOf(m) { m = Math.max(0, Math.round(m || 0)); return m < 1 ? 'under a minute' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60 < 10 ? '0' : '') + (m % 60) + ' min'; }
  function link(j) { return setHref('intune_imaging_job.do?job=' + encodeURIComponent(j.id)); }
  function plural(x, one, many) { return x + ' ' + (x === 1 ? one : many); }
  function apiBase() { var p = $('ovRoot'); return p ? (p.getAttribute('data-api') || '') : ''; }
  // At the cap the server's message carries a UTC stamp; the board says it in plain words with the local time.
  function msgOf(j) {
    var w = j.wait, seen = w && w.atCap ? utc(w.seen) : null;
    if (!w || !w.atCap) return j.message;
    return (w.kind === 'dashboardSetup' ? 'The dashboard setup has not been finished for 3 days.' : 'The user has not signed in for 3 days.') + (seen ? ' Last word from the device: ' + sinceText(seen) + '.' : '');
  }
  var STEPS = { scheduled: 'Waiting for the device to boot', prestaging: 'Downloading before the restart', starting: 'Starting', imaging: 'Imaging', first_boot: 'Setting up Windows', needs_attention: 'Needs help' };
  // A step's message in plain words for the card, two lines at most: command-line arguments and long paths cut, the first
  // sentence kept, plus the retry line when there is one. The card's title and the job page keep the full text.
  function plain(msg, engine) {
    var s = String(msg || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').replace(/^Needs attention:\s*/i, '');
    if (!s) return '';
    // Dell Command | Configure 5.2 answers a setting the model lacks with a usage error (exit 150) and its whole option list.
    // Engine 0.14.21 leaves those settings out; an older engine fails the step. (55) From engine 0.14.22 BIOS settings never stop a
    // job: the step carries on and the job page lists what was left for IT, so only old engines need Skip Step.
    if (/cctk|Dell Command/i.test(s) && /failed \(150\)|exit(?: code)? 150\b/i.test(s)) {
      return 'Dell BIOS settings: this model does not have some of the settings asked for (Dell Command | Configure exit 150).' +
        (engine && !older(engine, '0.14.22') ? ' On this engine BIOS settings never stop a job; it carries on and IT can set them in the BIOS later.' :
          ' Engine 0.14.22 and later never stop a job for BIOS settings. This device runs an older engine, so press Skip Step.');
    }
    var opt = /option\s+['"]?([A-Za-z][\w.]*)['"]?\s+is not available/i.exec(s);
    var again = /\b(?:trying again|retrying|try \d+ of \d+)\b[^.]*\.?/i.exec(s), head;
    if (opt) head = (/cctk|dell/i.test(s) ? 'Dell BIOS' : 'The BIOS') + ' refused a setting this model does not have (' + opt[1] + ').';
    else {
      var t = s.replace(/"[A-Za-z]:\\[^"]*\\([^"\\]+)"/g, '$1').replace(/[A-Za-z]:\\(?:[^\\\s"]+\\)+([^\\\s"]+)/g, '$1')
        .replace(/(^|\s)(?:--?|\/)[A-Za-z][\w.-]*(?:[=:](?:"[^"]*"|'[^']*'|\S+))?(?=\s|$)/g, ' ')
        .replace(/\(\s*\)|\[\s*\]/g, '').replace(/\s+([.,:;])/g, '$1').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
      var m = /^.*?[.!?](?=\s|$)/.exec(t);
      head = m ? m[0] : t;
      if (head.length < 70 && m && t.length > head.length) { var m2 = /^.*?[.!?](?=\s|$)/.exec(t.slice(head.length + 1)); if (m2) head += ' ' + m2[0]; }
      if (head.length > 170) head = head.slice(0, 167).replace(/\s+\S*$/, '') + '...';
    }
    if (again && head.indexOf(again[0].replace(/^\s+/, '')) < 0) head += ' ' + again[0].replace(/^\s+/, '').replace(/([^.])$/, '$1.');
    return head;
  }
  function older(a, b) {
    var x = String(a || '').split('.'), y = String(b || '').split('.');
    for (var i = 0; i < 3; i++) { var p = parseInt(x[i], 10) || 0, q = parseInt(y[i], 10) || 0; if (p !== q) return p < q; }
    return false;
  }
  function mins(iso) { var t = Date.parse(iso || ''); if (isNaN(t)) t = utc(iso) ? utc(iso).getTime() : NaN; if (isNaN(t)) return ''; var m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; }
  // Time left by the device's own count (engine 0.13.97), less the time since the board was fetched.
  function etaText(j) {
    if (typeof j.etaLeft !== 'number' || j.state === 'needs_attention' || j.state === 'scheduled') return '';
    var s = j.etaLeft - (Date.now() - (D.boardAt || Date.now())) / 1000;
    return s < 45 ? 'Almost done' : 'About ' + Math.max(1, Math.round(s / 60)) + ' min left';
  }
  // (56d) The freeze watch: "Stuck in <step> for N minutes", counted from the newest freeze watch event.
  function stuckText(j) {
    var z = j.stuck, at = Date.parse(z.at || ''), q = typeof z.quietMinutes === 'number' ? z.quietMinutes : 0;
    var m = Math.max(1, Math.round(q + (isNaN(at) ? 0 : Math.max(0, (Date.now() - at) / 60000))));
    return 'Stuck in ' + (z.name || z.step || 'a step') + ' for ' + m + ' minutes.';
  }
  function isStuckCard(j) { return !!j.stuck && (j.state !== 'needs_attention' || /^Lost contact/i.test(j.message || '')); }

  // ---------- header, status line, ribbon ----------
  function header() {
    $('ovSub').innerHTML = (D.boot ? 'Boot media <b>' + esc(D.boot) + '</b>' : 'Boot media is not published yet') +
      (D.windows ? (String(D.windows).indexOf('Windows') === 0 ? ' and ' : ' and Windows ') + '<b>' + esc(D.windows) + '</b>.' : '. No Windows build is approved yet.');
    var lab = $('ovLab');
    lab.setAttribute('aria-checked', D.lab ? 'true' : 'false');
    lab.setAttribute('href', setHref(D.lab ? 'intune_imaging_overview.do' : 'intune_imaging_overview.do?lab=1'));
    lab.title = D.lab ? 'Lab and test jobs are counted. Press to leave them out.' : 'Lab jobs show on the board but stay out of the counts. Press to count them.';
  }
  function note() {
    var el = $('ovNote');
    el.hidden = !D.error;
    if (D.error) el.innerHTML = '<div class="ov-slim warn" role="alert"><span class="dot"></span><span class="tx">Some numbers could not be loaded. Reload the page, and if it keeps happening, tell a Nimbus admin.</span></div>';
  }
  // The Status verdict for admins: one slim line; Show List gives each item with its short fix and the link that names where it goes.
  function statusLine() {
    var el = $('ovStatus'), st = D.status;
    el.hidden = !(D.admin && st);
    if (el.hidden) return;
    var at = utc(st.at), chk = at ? ' Checked ' + sinceText(at) + '.' : '';
    if (!st.problems && !st.warnings) {
      el.innerHTML = '<div class="ov-slim ok"><span class="dot"></span><span class="tx">Status is all clear.' + esc(chk) + '</span><span class="end"><a href="' + setHref('intune_imaging_status.do') + '">Open Status</a></span></div>';
      return;
    }
    var items = st.items || [];
    el.innerHTML = '<div class="ov-slim ' + (st.problems ? 'bad' : 'warn') + '"><span class="dot"></span><span class="tx cnt">Status: ' +
      (st.problems ? '<b>' + plural(st.problems, 'problem', 'problems') + '</b>' : '') + (st.problems && st.warnings ? ' and ' : '') + (st.warnings ? '<em>' + plural(st.warnings, 'warning', 'warnings') + '</em>' : '') + '.' + esc(chk) + '</span>' +
      '<span class="end">' + (items.length ? '<button class="lnk" type="button" data-ov="stlist" aria-expanded="' + STLIST + '">' + (STLIST ? 'Hide List' : 'Show List') + '</button>' : '') + '<a href="' + setHref('intune_imaging_status.do') + '">Open Status</a></span>' +
      (STLIST ? '<ul>' + items.filter(function (x) { return x.state === 'bad' || x.state === 'warn'; }).map(function (x) {
        return '<li><i class="' + (x.state === 'bad' ? 'b' : 'w') + '"></i><span><b>' + esc(x.text) + '</b>' + esc(x.fix || '') + (x.link ? ' <a href="' + esc(x.link) + '">' + esc(x.go || 'Open the page') + '</a>' : '') + '</span></li>';
      }).join('') + '</ul>' : '') + '</div>';
  }
  function laneJobs() { return (D.board || D.attention).filter(function (j) { return j.state === 'needs_attention' || !!j.stuck; }); }
  function ribbon() {
    var src = {}, att = laneJobs(), stuck = 0, cap = 0, help = 0;
    D.running.forEach(function (j) { var k = j.sourceLabel || j.source || 'Imaging'; src[k] = (src[k] || 0) + 1; });
    var srcText = Object.keys(src).map(function (k) { return src[k] + ' ' + k.toLowerCase(); }).join(', ');
    D.attention.forEach(function (j) { if (isStuckCard(j)) stuck++; else if (j.wait && j.wait.atCap) cap++; else help++; });
    var wu = D.waiting.filter(function (j) { return j.wait.who === 'user'; }).length, wt = D.waiting.length - wu, oldest = null;
    D.waiting.forEach(function (j) { var a = utc(j.wait.since); if (a && (!oldest || a < oldest)) oldest = a; });
    var nm = n('intuneMissing'), fw = n('finishedWaiting'), nAtt = n('attention') + nm, labAtt = D.lab ? 0 : att.filter(function (j) { return !!j.lab; }).length;
    var attBits = [help ? help + ' need help' : '', stuck ? stuck + ' stuck' : '', cap ? cap + ' past the 3-day wait' : '', nm ? nm + ' not in Intune' : ''].filter(Boolean);
    var segs = [
      ['att', 'Needs You', nAtt, nAtt ? attBits.join(', ').replace(/^./, function (c) { return c.toUpperCase(); }) : (labAtt ? plural(labAtt, 'lab job needs', 'lab jobs need').replace(/^./, function (c) { return c.toUpperCase(); }) + ' help, not counted' : 'Nothing is stuck'), 'lane'],
      ['run', 'Running', n('running'), srcText ? srcText.charAt(0).toUpperCase() + srcText.slice(1) : 'Nothing imaging right now', 'running'],
      ['wt', 'Waiting on a Person', n('waiting'), n('waiting') ? [wu ? plural(wu, 'user', 'users') : '', wt ? plural(wt, 'tech', 'techs') : ''].filter(Boolean).join(', ').replace(/^./, function (c) { return c.toUpperCase(); }) + '. Oldest since ' + sinceText(oldest) + '.' : 'Nobody to wait for', 'waiting'],
      ['sch', 'Scheduled', n('scheduled'), n('scheduled') ? 'Waiting for the device to boot' : 'Nothing scheduled', 'sched'],
      ['fin', 'Finished Today', n('finished'), n('finished') ? (fw ? 'Includes ' + fw + ' imaged and waiting on a person' : 'Ready or closed today') : 'None yet today', 'finished']
    ];
    $('ovRibbon').innerHTML = segs.map(function (s) {
      var pressed = (s[4] === 'running' || s[4] === 'waiting') && FILTER === s[4];
      return '<div class="ov-seg ' + s[0] + (s[2] ? '' : ' zero') + '" role="button" tabindex="0" data-seg="' + s[4] + '" aria-pressed="' + pressed + '"><span class="k"><i></i>' + esc(s[1]) + '</span><span class="v">' + s[2] + '</span><span class="d" title="' + esc(s[3]) + '">' + esc(s[3]) + '</span></div>';
    }).join('');

  }

  // ---------- job cards: one anatomy (name and state, sequence and owner, bar, Now line, footer, actions) ----------
  function ctlBtn(j, cmd, label, cls) {
    var st = SENT[j.id + cmd], dis = st || (cmd === 'skip' && j.control === 'skip');
    return '<button class="btn ' + (cls || 'btn-secondary') + ' btn-sm" type="button" data-ctl="' + cmd + '" data-job="' + esc(j.id) + '"' + (dis ? ' disabled' : '') + '>' +
      (st && st.s === 'sending' ? 'Sending...' : st && st.s === 'sent' ? 'Sent' : st && st.s === 'failed' ? 'Did Not Go Through' : label) + '</button>';
  }
  function details(j) { return '<a class="lnk" href="' + esc(link(j)) + '">Details</a>'; }
  function card(j) {
    var cls = '', pill = '', r4 = '', ft = '', acts = '', bar = Math.max(0, Math.min(100, j.percent || 0)), pc = bar + '%', title = j.message || '';
    var w = j.wait, imaged = w && typeof w.imagingMinutes === 'number' ? 'Imaged in <b>' + esc(minsOf(w.imagingMinutes)) + '</b>' : 'Imaged';
    var run = j.started ? 'Running <b>' + esc(mins(j.started)) + '</b>' : '';
    if (isStuckCard(j)) {
      cls = 'att'; pill = '<span class="ov-pill att"><i></i>Stuck</span>';
      r4 = '<span class="ld">Needs help:</span> ' + esc(stuckText(j) + ' Its last log lines are on the job page.'); title = stuckText(j); ft = run;
      acts = details(j);
    } else if (j.state === 'needs_attention' && w && w.atCap) {
      // (26) At the cap the device is imaged and still waiting: no percent or running time, the imaging time and the wait instead.
      cls = 'capw'; bar = 100; pc = 'Done'; pill = '<span class="ov-pill att"><i></i>Over 3 Days</span>';
      r4 = esc(plain(msgOf(j), j.engine)); title = msgOf(j); ft = imaged;
      acts = ctlBtn(j, 'keep-waiting', 'Keep Waiting 3 More Days', 'btn-primary') + ctlBtn(j, 'skip', w.kind === 'dashboardSetup' ? 'Skip the Dashboard Setup' : 'Skip the Sign-In') + details(j);
    } else if (j.state === 'needs_attention') {
      cls = 'att'; pill = '<span class="ov-pill att"><i></i>Needs Help</span>';
      r4 = '<span class="ld">' + esc(STEPS.needs_attention) + ':</span> ' + esc(plain(j.message, j.engine) || 'Waiting for you.'); ft = run;
      acts = ctlBtn(j, 'retry', 'Retry Step', 'btn-primary') + ctlBtn(j, 'skip', 'Skip Step') + details(j);
    } else if (isWait(j)) {
      var tech = w.kind === 'dashboardSetup', seen = utc(w.seen);
      cls = 'wait'; bar = 100; pc = 'Done'; pill = '<span class="ov-pill wait"><i></i>Imaged</span>';
      r4 = esc((tech ? 'Waiting for the tech to set up the dashboard, ' : 'Waiting for the user to connect the VPN and sign in, ') + minsOf(w.waitMinutes + (Date.now() - (D.boardAt || Date.now())) / 60000) + '.') +
        (w.quiet && seen ? ' <span class="q">' + esc('Quiet since ' + sinceText(seen) + '; it may be off or asleep.') + '</span>' : '');
      title = ''; ft = imaged;
      acts = ctlBtn(j, 'skip', tech ? 'Skip the Dashboard Setup' : 'Skip the Sign-In') + details(j);
    } else {
      pill = '<span class="ov-pill run"><i></i>' + esc(STEPS[j.state] || j.stateLabel || 'Imaging') + '</span>';
      r4 = j.message ? '<span class="ld">Now:</span> ' + esc(plain(j.message, j.engine)) : esc((STEPS[j.state] || j.stateLabel || 'Working') + '.');
      var eta = etaText(j);
      ft = run + (run && eta ? ', ' : '') + esc(eta);
    }
    var r2 = [j.sequence || 'No task sequence', j.owner || 'Shared device'].join(', ');
    // (58b) A card that needs help and has a picture from the device shows the newest one small beside the message.
    var shot = (cls === 'att' || cls === 'capw') && j.screen && j.screen.id ? j.screen : null, sat = shot ? when(shot.received) : '';
    var body = shot ? '<div class="r4 has"><a class="ov-mth" role="button" tabindex="0" data-shot="' + esc(shot.id) + '" data-at="' + esc(sat) +
      '" data-name="' + esc((j.name || j.serial) + ', job ' + j.number) + '" aria-label="' + esc('Open the device\'s screen' + (sat ? ' at ' + sat : '') + ' full size') + '"><img data-shotimg="' + esc(shot.id) + '" src="sys_attachment.do?sys_id=' + encodeURIComponent(shot.id) +
      '" alt="" loading="lazy"><em>' + esc(sat) + '</em></a><span class="msg" title="' + esc(title) + '">' + r4 + '</span></div>' : '<p class="r4" title="' + esc(title) + '">' + r4 + '</p>';
    return '<article class="ov-jc ' + cls + '" tabindex="0" data-href="' + esc(link(j)) + '" aria-label="' + esc((j.name || j.serial) + ', job ' + j.number) + '"><div class="in">' +
      '<div class="r1"><b title="' + esc(j.name || j.serial) + '">' + esc(j.name || j.serial) + '</b>' + (j.lab ? '<span class="ov-pill lab">Lab</span>' : '') + pill + '</div>' +
      '<div class="r2" title="' + esc(r2) + '">' + esc(r2) + '</div>' +
      '<div class="r3"><div class="bar"><i style="width:' + Math.max(2, bar) + '%"></i></div><span class="pc">' + pc + '</span></div>' +
      body + '</div>' +
      '<div class="ft"><span class="mono">' + esc(j.number) + '</span><span class="r">' + ft + '</span></div>' + (acts ? '<div class="acts">' + acts + '</div>' : '') + '</article>';
  }
  // Ready devices Intune has not listed yet (the device said so after Ready): the jobs stay Ready, but their apps may not install.
  function intuneCard(j) {
    var after = typeof j.minutes === 'number' ? Math.max(1, Math.round(j.minutes)) + ' min after Ready' : '';
    return '<article class="ov-jc intune" tabindex="0" data-href="' + esc(link(j)) + '" aria-label="' + esc((j.name || j.number) + ', job ' + j.number) + '"><div class="in">' +
      '<div class="r1"><b title="' + esc(j.name || j.number) + '">' + esc(j.name || j.number) + '</b><span class="ov-pill warn"><i></i>Not in Intune</span></div>' +
      '<div class="r2">' + esc(j.finished ? 'Ready at ' + when(j.finished) : 'Ready') + '</div>' +
      '<div class="r3"><div class="bar"><i style="width:100%"></i></div><span class="pc">Done</span></div>' +
      '<p class="r4">Intune has not listed this device yet, so its apps may not install. Check it in Intune; this clears when Intune lists it.</p></div>' +
      '<div class="ft"><span class="mono">' + esc(j.number) + '</span><span class="r">' + esc(after) + '</span></div><div class="acts">' + details(j) + '</div></article>';
  }
  function lane() {
    var att = laneJobs(), nm = D.intuneMissing || [], extra = n('intuneMissing') - nm.length;
    if (!att.length && !nm.length) {
      $('ovLane').innerHTML = '<div class="ov-slim ok" id="lane"><span class="dot"></span><span class="tx">Nothing needs you. No job is stuck, and every Ready device is in Intune.</span></div>';
      return;
    }
    // Pictures already loaded keep their img element, so the redraw every few seconds never loads them again or flickers.
    var keepImg = {}, olds = $('ovLane').querySelectorAll('img[data-shotimg]'), ki;
    for (ki = 0; ki < olds.length; ki++) if (olds[ki].complete) keepImg[olds[ki].getAttribute('data-shotimg')] = olds[ki];
    $('ovLane').innerHTML = '<section class="ov-lane" id="lane" aria-label="Needs You"><div class="ov-hd"><h2>Needs You</h2><span class="n tn">' + (att.length + n('intuneMissing')) + '</span>' +
      '<span class="s">Fix these first. Retry or skip right here; Details has the logs.</span></div><div class="grid">' + att.slice(0, 24).map(card).join('') + nm.map(intuneCard).join('') +
      (extra > 0 ? '<p class="ov-empty"><a href="' + setHref('intune_imaging_jobs.do') + '">' + plural(extra, 'more Ready device is', 'more Ready devices are') + ' not in Intune yet. Open Jobs.</a></p>' : '') + '</div></section>';
    var news = $('ovLane').querySelectorAll('img[data-shotimg]');
    for (ki = 0; ki < news.length; ki++) { var ko = keepImg[news[ki].getAttribute('data-shotimg')]; if (ko) news[ki].parentNode.replaceChild(ko, news[ki]); }
  }
  // (58b) The full-size viewer for a card's picture: Actual Size or Fit to Window, Open Original (the attachment) and Close.
  var SHOT_FROM = null;
  function shotClose() {
    var v = $('ovVw');
    if (!v) return;
    v.parentNode.removeChild(v);
    document.documentElement.style.overflow = '';
    // The lane may have been drawn again while the viewer was open: focus the same picture's link.
    var back = SHOT_FROM ? document.querySelector('#ovLane [data-shot="' + SHOT_FROM + '"]') : null;
    if (back) back.focus();
    SHOT_FROM = null;
  }
  function shotOpen(a) {
    shotClose();
    var id = a.getAttribute('data-shot'), at = a.getAttribute('data-at'), url = 'sys_attachment.do?sys_id=' + encodeURIComponent(id);
    SHOT_FROM = id;
    var v = document.createElement('div');
    v.className = 'ov-vw'; v.id = 'ovVw';
    v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', 'The device\'s screen, full size');
    v.innerHTML = '<div class="top"><div class="tt"><b>' + esc(a.getAttribute('data-name')) + '</b><span>' + esc('The newest picture from the device' + (at ? ', received at ' + at : '') + '.') + '</span></div>' +
      '<div class="end"><button type="button" class="ov-vb" data-vw="size">Actual Size</button><a class="ov-vb" href="' + url + '" target="_blank" rel="noopener">Open Original</a>' +
      '<button type="button" class="ov-vb" data-vw="close" aria-label="Close">&#215;</button></div></div><div class="pic"><img src="' + url + '" alt="' + esc('The device\'s screen' + (at ? ' at ' + at : '') + '.') + '"></div>';
    document.body.appendChild(v);
    document.documentElement.style.overflow = 'hidden';
    v.addEventListener('click', function (e) {
      var b = e.target.closest('[data-vw]');
      if (b && b.getAttribute('data-vw') === 'close') { shotClose(); return; }
      if (b) {
        var p = v.querySelector('.pic'), on = p.className.indexOf('actual') < 0;
        p.className = on ? 'pic actual' : 'pic';
        b.textContent = on ? 'Fit to Window' : 'Actual Size';
        return;
      }
      if (e.target.closest('.pic') && e.target.tagName !== 'IMG') shotClose();
    });
    v.querySelector('[data-vw="close"]').focus();
  }
  function board() {
    var all = D.board || D.attention.concat(D.running).concat(D.waiting);
    var run = all.filter(function (j) { return !isWait(j) && j.state !== 'needs_attention' && j.state !== 'scheduled' && !j.stuck; }), waits = all.filter(isWait), h = '';
    $('ovFilt').innerHTML = FILTER === 'all' ? '' : '<span class="ov-filt">' + (FILTER === 'running' ? 'Running Only' : 'Waiting on a Person Only') + '<button type="button" data-ov="clearf" aria-label="Show all jobs">&#215;</button></span>';
    if (BOARD_ERR) h += '<div class="ov-err" role="alert"><span><b>The live board could not be refreshed.</b> ' + esc('Showing what it held at ' + new Date(LAST_OK).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '. Trying again in 15 seconds.') + '</span><button class="btn btn-secondary btn-sm" type="button" data-ov="trynow">Try Now</button></div>';
    if (FILTER !== 'waiting') h += run.slice(0, 24).map(card).join('');
    if (FILTER !== 'running' && waits.length) h += '<div class="ov-bgrp"><b>Waiting on a Person</b><span>Imaged. Each one finishes by itself once someone signs in or sets it up.</span></div>' + waits.slice(0, 24).map(card).join('');
    if ((FILTER !== 'waiting' && !run.length && (FILTER === 'running' || !waits.length)) || (FILTER === 'waiting' && !waits.length)) {
      h += FILTER === 'waiting' ? '<div class="ov-empty good"><div class="ic">&#10003;</div><h3>Nobody to Wait For</h3><p>No imaged device is waiting on a person.</p></div>' :
        '<div class="ov-empty"><div class="ic">&#128187;</div><h3>Nothing Is Imaging</h3><p>Nothing is imaging right now. Press Image a Device to start one.</p></div>';
    }
    $('ovLive').innerHTML = h;
  }
  // Until setup is complete, the overview opens with what is left, each item a link to where it is done.
  function readyCard() {
    var list = D.ready || [], left = list.filter(function (r) { return !r.ok; }).length, el = $('ovReady'), done = list.length - left;
    el.hidden = !list.length || !left;
    if (el.hidden) { el.innerHTML = ''; return; }
    el.innerHTML = '<div class="ov-hd"><h2>Get Ready to Image</h2><span class="s">' + done + ' of ' + list.length + ' done. This goes away when all are.</span><span class="end"><span class="ov-prog" role="img" aria-label="' + done + ' of ' + list.length + ' done"><i style="width:' + Math.round(100 * done / list.length) + '%"></i></span></span></div>' +
      '<div class="ov-ready">' + list.map(function (r, i) {
        return '<a class="ov-ri' + (r.ok ? ' ok' : '') + '" href="' + esc(r.href) + '"><span class="d">' + (r.ok ? '&#10003;' : (i + 1)) + '</span><span><b>' + esc(r.t) + '</b>' + (r.ok ? 'Done' : esc(r.d)) + '</span></a>';
      }).join('') + '</div>';
  }

  // ---------- Finished Today, Waiting for Approval, Scheduled ----------
  function done() {
    var total30 = D.days30.ok + D.days30.bad, rate = total30 ? ' 30-day ready rate <b class="tn">' + Math.round(100 * D.days30.ok / total30) + '%</b> of ' + total30 + ' jobs.' : ' No finished jobs in 30 days.';
    $('ovDoneCount').innerHTML = (n('finished') ? '<span class="tn">' + plural(n('finished'), 'job', 'jobs') + '</span>.' : '') + rate;
    if (!D.finished.length) { $('ovDone').innerHTML = '<div class="ov-empty"><h3>No Jobs Finished Today Yet</h3><p>Finished jobs show here with how long each one took.</p></div>'; return; }
    var rows = FINALL ? D.finished : D.finished.slice(0, 6);
    $('ovDone').innerHTML = '<div class="ov-tbl"><table class="ov-dt"><thead><tr><th>Device</th><th>Task Sequence</th><th class="num">Time to Sign-In</th><th class="num">Finished</th><th>Result</th></tr></thead><tbody>' +
      rows.map(function (j) {
        var s = utc(j.started), f = utc(j.finished);
        var took = j.wait && typeof j.wait.imagingMinutes === 'number' ? minsOf(j.wait.imagingMinutes) : s && f && j.state !== 'rolled_back' ? minsOf((f - s) / 60000) : 'n/a';
        var pill = j.wait ? 'wait' : j.state === 'rolled_back' ? 'warn' : 'ok';
        return '<tr><td class="dev"><a href="' + esc(link(j)) + '" title="' + esc(j.name || j.serial) + '">' + esc(j.name || j.serial) + '</a>' + (j.model ? '<span class="sm" title="' + esc(j.model) + '">' + esc(j.model) + '</span>' : '') + '</td>' +
          '<td class="ts" data-l="Task Sequence">' + esc(j.sequence) + '</td><td class="num" data-l="Time to Sign-In">' + esc(took) + '</td><td class="num" data-l="Finished">' + esc(when(j.finished)) + '</td>' +
          '<td data-l="Result"><span class="ov-pill ' + pill + '">' + esc(j.stateLabel) + '</span></td></tr>';
      }).join('') + '</tbody></table></div>' +
      (D.finished.length > 6 ? '<div class="ov-more"><button class="lnk" type="button" data-ov="finall">' + (FINALL ? 'Show Fewer' : 'Show All ' + D.finished.length) + '</button>' + (n('finished') > D.finished.length ? ' <a href="' + setHref('intune_imaging_jobs.do') + '">All ' + n('finished') + ' in Jobs</a>' : '') + '</div>' : '');
  }
  // Waiting for Approval shows only to Nimbus admins (they approve), and only while a job waits.
  function approvals() {
    var card = $('ovApprCard');
    card.hidden = !(D.admin && D.approval.length);
    if (card.hidden) { $('ovAppr').innerHTML = ''; return; }
    $('ovApprCount').textContent = plural(n('approval') || D.approval.length, 'job', 'jobs');
    $('ovAppr').innerHTML = D.approval.map(function (j) {
      return '<li><span><b>' + esc(j.name || j.serial) + '</b>' + (j.model ? ' <span class="faint">' + esc(j.model) + '</span>' : '') + '</span><span class="t">' + esc(when(j.created)) + '</span>' +
        '<span class="m">' + esc((j.sequence ? j.sequence + '. ' : '') + 'Requested by ' + (j.requestedBy || 'someone') + (j.ticket ? ' for ' + j.ticket : '') + '.') + '</span><a class="btn btn-secondary btn-sm" href="' + esc(link(j)) + '">Details</a></li>';
    }).join('');
  }
  // Scheduled shows only while a job waits for its device.
  function scheduled() {
    var card = $('ovSchedCard');
    card.hidden = !D.scheduled.length;
    if (card.hidden) { $('ovSched').innerHTML = ''; return; }
    $('ovSchedCount').textContent = 'Waiting for the device to boot';
    $('ovSched').innerHTML = '<ul class="ov-rows">' + D.scheduled.slice(0, 8).map(function (j) {
      return '<li><span><a href="' + esc(link(j)) + '">' + esc(j.name || j.serial) + '</a> <span class="faint mono">' + esc(j.number) + '</span>' + (j.lab ? ' <span class="ov-pill lab">Lab</span>' : '') + '</span><span class="t">' + esc(when(j.created)) + '</span><span class="m">' + esc(j.sourceLabel || '') + '</span></li>';
    }).join('') + '</ul>' + (n('scheduled') > 8 ? '<div class="ov-more">And ' + (n('scheduled') - 8) + ' more in <a href="' + setHref('intune_imaging_jobs.do') + '">Jobs</a>.</div>' : '');
  }

  // ---------- New Network Seen (admins): Add to a Site, Choose Site and Ignore, with an in-card confirm and Undo. Uses the same
  // routes as Settings, Suggested Subnets (admin/subnets/add, dismiss, restore), so both pages agree. ----------
  var NET = null, NET_ACT = {}, NET_DONE = [], NET_SITES = null, NET_BUSY = false;
  function dayOf(s) { var t = Date.parse(s || ''); var d = isNaN(t) ? utc(s) : new Date(t); return d ? d.toLocaleDateString([], { month: 'short', day: 'numeric' }) : ''; }
  function net24(x) { return String(x || '').replace(/\.0$/, '.x'); }
  function netList(sg) { return (sg.subnets || []).map(function (x) { return x.subnet; }); }
  function netById(id) { return ((NET && NET.suggestions) || []).filter(function (x) { return x.id === id; })[0] || null; }
  function setHref(u) { return window.nimHref ? window.nimHref(u) : u; }
  function loadNets(quiet) {
    if (!D.admin || !apiBase()) return;
    $('ovNetCard').hidden = false;
    if (!quiet) $('ovNet').innerHTML = '<div class="ov-skwrap"><div class="ov-sk w80"></div><div class="ov-sk w55"></div><div class="ov-sk w40"></div></div>';
    call('GET', '/admin/subnets/suggestions').then(function (r) {
      NET = r.status === 200 && r.json ? r.json : { error: r.error || 'New networks could not be checked. Reload the page to try again.' };
      nets();
    });
  }
  function loadNetSites() {
    return call('GET', '/admin/sites').then(function (r) {
      NET_SITES = r.status === 200 && r.json ? (r.json.sites || []).filter(function (s) { return s.active; }) : null;
      return r;
    });
  }
  function netDone() {
    return NET_DONE.map(function (d, i) {
      return '<div class="ov-sug"><div class="ov-netok"><span class="ic">&#10003;</span><span>' + d.html + '</span>' +
        (d.undo ? '<button class="btn btn-secondary btn-sm" type="button" data-net="undo" data-id="' + i + '">Undo</button>' : '') + '</div>' +
        (d.err ? '<div class="nim-msg err">' + esc(d.err) + '</div>' : '') + '</div>';
    }).join('');
  }
  function netActs(sg) {
    var a = NET_ACT[sg.id], site = sg.site, nets = '<b class="mono">' + esc(netList(sg).map(net24).join(', ')) + '</b>', id = esc(sg.id);
    var cancel = '<button class="btn btn-secondary btn-sm" type="button" data-net="cancel" data-id="' + id + '">Cancel</button>';
    var err = a && a.err ? '<div class="nim-msg err">' + esc(a.err) + '</div>' : '';
    if (!a) {
      var b = [];
      if (site && site.exists && site.active) b.push('<button class="btn btn-primary btn-sm" type="button" data-net="confirm" data-id="' + id + '">Add to ' + esc(site.code) + '</button>');
      b.push('<button class="btn ' + (b.length ? 'btn-secondary' : 'btn-primary') + ' btn-sm" type="button" data-net="choose" data-id="' + id + '">Choose Site</button>');
      if (site && !site.exists) b.push('<a class="btn btn-secondary btn-sm" href="' + esc(setHref('intune_imaging_settings.do#naming')) + '">Create Site in Settings</a>');
      b.push('<button class="btn btn-secondary btn-sm" type="button" data-net="ignore" data-id="' + id + '">Ignore</button>');
      return '<div class="acts">' + b.join('') + '</div>';
    }
    if (a.home) return '<div class="ov-cf" role="group" aria-label="Confirm">' + err + '<span>' + esc(a.home) + ' Add it anyway only if this really is an office network.</span><div class="acts">' + cancel +
      '<button class="btn btn-primary btn-sm" type="button" data-net="add" data-home="1" data-id="' + id + '">Add Anyway</button></div></div>';
    if (a.mode === 'confirm') return '<div class="ov-cf" role="group" aria-label="Confirm">' + err + '<span>Add ' + nets + ' to <b>' + esc(a.site) + '</b>? New jobs from this network will be named with ' + esc(a.site) + '. The change is logged in Recent Alerts.</span><div class="acts">' + cancel +
      '<button class="btn btn-primary btn-sm" type="button" data-net="add" data-id="' + id + '">Add to ' + esc(a.site) + '</button></div></div>';
    if (a.mode === 'choose') {
      if (!NET_SITES) return '<div class="ov-cf">' + err + '<span>' + (a.loading ? 'Loading the sites...' : 'The sites could not be loaded.') + '</span><div class="acts">' + cancel + '</div></div>';
      var codes = (sg.alternatives || []).slice();
      NET_SITES.forEach(function (s) { if (codes.indexOf(s.code) < 0) codes.push(s.code); });
      if (!codes.length) return '<div class="ov-cf"><span>No site is turned on yet. Add one in Settings, Sites and Naming.</span><div class="acts">' + cancel + '</div></div>';
      return '<div class="ov-cf">' + err + '<label class="nim-lbl" for="ovNetPick_' + id + '">Add ' + nets + ' to which site?</label><div class="acts"><select class="nim-in ov-netsel" id="ovNetPick_' + id + '">' +
        codes.map(function (c) { return '<option value="' + esc(c) + '"' + (site && site.code === c ? ' selected="selected"' : '') + '>' + esc(c) + ((sg.alternatives || []).indexOf(c) > -1 ? ', also likely' : '') + '</option>'; }).join('') + '</select>' +
        cancel + '<button class="btn btn-primary btn-sm" type="button" data-net="pick" data-id="' + id + '">Continue</button></div></div>';
    }
    if (a.mode === 'ignore') return '<div class="ov-cf" role="group" aria-label="Confirm">' + err + '<span>Ignore ' + nets + '? It will not be suggested again. You can bring it back in Settings, under Suggested Subnets.</span><div class="acts">' + cancel +
      '<button class="btn btn-danger btn-sm" type="button" data-net="ignored" data-id="' + id + '">Ignore Network</button></div></div>';
    return '';
  }
  function nets() {
    if (!NET) return;
    $('ovNetSub').textContent = NET.days ? 'Last ' + NET.days + ' days' : '';
    if (NET.error) { $('ovNet').innerHTML = netDone() + '<div class="ov-bd"><div class="nim-msg err">' + esc(NET.error) + '</div></div>'; return; }
    var list = (NET.suggestions || []).filter(function (x) { return x.level === 'recommended'; }), more = Math.max(0, list.length - 3);
    if (!list.length) {
      $('ovNet').innerHTML = netDone() + (NET_DONE.length ? '<div class="ov-empty good"><div class="ic">&#10003;</div><h3>Nothing Left to Review</h3><p>A new network shows here when enough devices start jobs from it.</p></div>' :
        '<div class="ov-empty good"><div class="ic">&#10003;</div><h3>Every Network Is Known</h3><p>No new office network to review. One shows here when enough devices start jobs from it.</p></div>');
      return;
    }
    $('ovNet').innerHTML = netDone() + list.slice(0, 3).map(function (sg) {
      var nets = netList(sg), first = '', site = sg.site;
      (sg.subnets || []).forEach(function (x) { if (x.firstSeen && (!first || x.firstSeen < first)) first = x.firstSeen; });
      var ev = '<span>' + esc(plural(sg.devices || 0, 'device', 'devices')) + '</span><span>' + esc((sg.companyDevices || 0) + ' with the company DNS suffix') + '</span>' +
        (sg.warnings || []).map(function (w) { return '<span class="q">' + esc(w) + '</span>'; }).join('');
      var jobs = sg.jobs && sg.jobs.length ? '<details><summary>See the ' + plural(sg.jobCount || sg.jobs.length, 'Job', 'Jobs') + '</summary><div class="ov-tbl"><table class="ov-mini"><tbody>' + sg.jobs.map(function (j) {
        return '<tr><td class="mono">' + esc(j.number) + '</td><td>' + esc(j.serial || '') + '</td><td>' + esc(j.siteCode ? 'Named ' + j.siteCode : '') + '</td><td>' + esc(j.day || '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' + (sg.jobCount > sg.jobs.length ? '<p class="ov-mini">And ' + (sg.jobCount - sg.jobs.length) + ' more.</p>' : '') + '</details>' : '';
      return '<div class="ov-sug"><div class="top"><span class="cidr">' + esc(nets.map(net24).join(', ')) + '</span><span class="faint tn">' + esc(plural(sg.jobCount || 0, 'job', 'jobs') + (first ? ' since ' + dayOf(first) : '')) + '</span></div>' +
        '<p>' + (site ? 'This looks like an office network. Suggested site: <b>' + esc(site.code) + '</b>' + (site.exists ? (site.active ? '.' : ' (turned off).') : ' (a new site).') + ' <span>' + esc(site.why || '') + '</span>' : 'This looks like an office network, but the site is not clear.') + '</p>' +
        '<div class="ov-ev">' + ev + '</div>' + netActs(sg) + jobs + '</div>';
    }).join('') + (more ? '<div class="ov-more">' + plural(more, 'more network', 'more networks') + ' in <a href="' + esc(setHref('intune_imaging_settings.do#naming')) + '">Settings, Sites and Naming</a>.</div>' : '');
  }
  // One button press on the card. Every change goes through Settings' routes and reloads the suggestions after.
  function netClick(b) {
    var c = b.getAttribute('data-net'), id = b.getAttribute('data-id'), sg, a, p;
    if (NET_BUSY) return;
    if (c === 'undo') {
      var d = NET_DONE[+id];
      if (!d || !d.undo) return;
      NET_BUSY = true; b.disabled = true; b.textContent = 'Undoing...';
      d.undo().then(function (r) {
        NET_BUSY = false;
        if (r.status === 200) NET_DONE.splice(+id, 1); else d.err = r.error || 'That did not go through. Try again.';
        loadNets(true);
      });
      return;
    }
    sg = netById(id);
    if (!sg) return;
    if (c === 'cancel') { delete NET_ACT[id]; nets(); return; }
    if (c === 'confirm') { NET_ACT[id] = { mode: 'confirm', site: sg.site.code }; nets(); return; }
    if (c === 'ignore') { NET_ACT[id] = { mode: 'ignore' }; nets(); return; }
    if (c === 'choose') {
      NET_ACT[id] = { mode: 'choose', loading: !NET_SITES };
      nets();
      if (!NET_SITES) loadNetSites().then(function (r) { if (NET_ACT[id]) { NET_ACT[id].loading = false; if (r.status !== 200) NET_ACT[id].err = r.error || 'The sites could not be loaded.'; } nets(); });
      return;
    }
    if (c === 'pick') { var sel = $('ovNetPick_' + id); if (!sel || !sel.value) return; NET_ACT[id] = { mode: 'confirm', site: sel.value }; nets(); return; }
    a = NET_ACT[id];
    if (!a) return;
    var list = netList(sg), shown = list.map(net24).join(', ');
    if (c === 'add') {
      var home = b.getAttribute('data-home') === '1', body = { subnets: list, site: a.site };
      if (home) body.confirmHome = true;
      NET_BUSY = true; b.disabled = true; b.textContent = 'Saving...';
      call('POST', '/admin/subnets/add', body).then(function (r) {
        NET_BUSY = false;
        if (r.status !== 200) {
          if (r.code === 'home_range') { a.home = r.error; a.err = ''; } else { a.err = r.error || 'That did not go through. Try again.'; a.home = ''; }
          nets();
          return;
        }
        delete NET_ACT[id];
        var site = r.json && r.json.site, added = (r.json && r.json.added) || [];
        NET_DONE.unshift({ html: '<b class="mono">' + esc(shown) + '</b> was added to ' + esc(a.site) + '. The change is logged in Recent Alerts.',
          // Undo saves the site again without the networks this add put on it, like Edit on the Sites table in Settings.
          undo: site && site.id && added.length ? function () {
            return call('GET', '/admin/sites').then(function (g) {
              var cur = g.status === 200 && g.json ? (g.json.sites || []).filter(function (s) { return s.id === site.id; })[0] : null;
              if (!cur) return { status: g.status === 200 ? 404 : g.status, error: g.status === 200 ? 'Site ' + a.site + ' was not found. Check it in Settings, Sites and Naming.' : g.error };
              return call('POST', '/admin/sites', { id: cur.id, code: cur.code, name: cur.name, subnets: cur.subnets.filter(function (x) { return added.indexOf(x) < 0; }), location: cur.location, active: cur.active, timeZone: cur.timeZone });
            });
          } : null });
        NET_SITES = null;
        loadNets(true);
      });
      return;
    }
    if (c === 'ignored') {
      NET_BUSY = true; b.disabled = true; b.textContent = 'Saving...';
      p = Promise.resolve({ status: 200 });
      list.forEach(function (x) { p = p.then(function (r) { return r.status !== 200 ? r : call('POST', '/admin/subnets/dismiss', { subnet: x, reason: 'not_office' }); }); });
      p.then(function (r) {
        NET_BUSY = false;
        if (r.status !== 200) { a.err = r.error || 'That did not go through. Try again.'; nets(); return; }
        delete NET_ACT[id];
        NET_DONE.unshift({ html: '<b class="mono">' + esc(shown) + '</b> will not be suggested again.', undo: function () {
          var q = Promise.resolve({ status: 200 });
          list.forEach(function (x) { q = q.then(function (r2) { return r2.status !== 200 ? r2 : call('POST', '/admin/subnets/restore', { subnet: x }); }); });
          return q;
        } });
        loadNets(true);
      });
    }
  }

  // ---------- live board ----------
  var lastSummary = '';
  function call(method, path, body) {
    return fetch(apiBase() + path, { method: method, credentials: 'same-origin', cache: 'no-store', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' }, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) { j = null; } return { status: r.status, json: j && j.result ? j.result : j, error: j && j.error ? j.error.message || '' : '', code: j && j.error ? j.error.code || '' : '' }; });
    }, function () { return { status: 0, json: null, error: 'ServiceNow did not answer. Check your connection and try again.' }; });
  }
  function liveTag() {
    var tag = $('ovLiveTag');
    tag.className = 'ov-live' + (BOARD_ERR ? ' stale' : '');
    $('ovLiveTx').textContent = BOARD_ERR ? 'Not updating, retrying' : D.boardAt ? 'Live, updated ' + new Date(D.boardAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : 'Live';
  }
  function poll() {
    if (POLL_T) { clearTimeout(POLL_T); POLL_T = null; }
    if (!apiBase()) return;
    call('GET', '/start/live?lab=1&summary=1' + (D.lab ? '&summaryLab=1' : '')).then(function (r) {
      var b = r.status === 200 && r.json ? r.json : null;
      if (!b || !b.jobs) { BOARD_ERR = BOARD_ERR || Date.now(); board(); liveTag(); return; }
      BOARD_ERR = 0; LAST_OK = Date.now();
      D.boardAt = Date.now();
      // The board shows every job imaging now, lab ones marked; the counts and Scheduled leave lab jobs out unless lab=1.
      var real = D.lab ? b.jobs : b.jobs.filter(function (x) { return !x.lab; });
      var running = function (x) { return !isWait(x) && ['starting', 'imaging', 'first_boot', 'prestaging'].indexOf(x.state) > -1; };
      var attn = function (x) { return x.state === 'needs_attention' || !!x.stuck; };
      D.waiting = real.filter(isWait);
      // (56d) A job whose step is stuck (the freeze watch) counts as attention, not as running.
      D.attention = real.filter(attn);
      D.running = real.filter(function (x) { return running(x) && !x.stuck; });
      D.scheduled = real.filter(function (x) { return x.state === 'scheduled'; });
      D.board = b.jobs.filter(function (x) { return attn(x) && !x.lab; }).concat(b.jobs.filter(function (x) { return attn(x) && x.lab; })).concat(b.jobs.filter(function (x) { return running(x) && !x.stuck; })).concat(b.jobs.filter(isWait));
      D.counts.attention = D.attention.length; D.counts.running = D.running.length; D.counts.scheduled = D.scheduled.length; D.counts.waiting = D.waiting.length;
      // Approvals, finished today and 30 days come with the board, so nothing on the page stays as first drawn.
      var sm = b.summary;
      if (sm) {
        D.counts.approval = sm.counts.approval; D.counts.finished = sm.counts.finished; D.counts.finishedWaiting = sm.counts.finishedWaiting || 0; D.days30 = sm.days30;
        D.approval = sm.approval; D.finished = sm.finished; D.intuneMissing = sm.intuneMissing || []; D.counts.intuneMissing = sm.counts.intuneMissing || 0;
        var key = JSON.stringify(sm);
        if (key !== lastSummary) { lastSummary = key; done(); approvals(); }
      }
      liveDraw();
    }).then(function () { POLL_T = setTimeout(poll, BOARD_ERR ? 15000 : document.hidden ? 15000 : 3000); });
  }
  // A focused card button keeps its place: the board is only redrawn when nothing inside it has focus.
  function liveDraw() {
    var a = document.activeElement, keep = a && a.closest && a.closest('#lane, #ovLive') && a.tagName === 'BUTTON';
    ribbon(); scheduled(); liveTag();
    if (!keep) { lane(); board(); }
  }
  function jump(id) {
    var el = $(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (id === 'lane') { el.className = el.className.replace(/\s*flash/g, ''); void el.offsetWidth; el.className += ' flash'; }
  }
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t || !t.closest('#ovRoot')) return;
    var sh = t.closest('[data-shot]');
    if (sh) { e.preventDefault(); e.stopPropagation(); shotOpen(sh); return; }
    var b = t.closest('[data-ctl]');
    if (b) {
      e.stopPropagation();
      var id = b.getAttribute('data-job'), cmd = b.getAttribute('data-ctl');
      SENT[id + cmd] = { s: 'sending' }; b.disabled = true; b.textContent = 'Sending...';
      call('POST', '/tech/jobs/' + encodeURIComponent(id) + '/control', { command: cmd }).then(function (r) {
        SENT[id + cmd] = { s: r.status === 200 ? 'sent' : 'failed' };
        b.textContent = r.status === 200 ? 'Sent' : 'Did Not Go Through';
        setTimeout(function () { delete SENT[id + cmd]; }, 60000);
        b.blur();
      });
      return;
    }
    var nb = t.closest('[data-net]');
    if (nb) { netClick(nb); return; }
    var o = t.closest('[data-ov]');
    if (o) {
      var k = o.getAttribute('data-ov');
      if (k === 'stlist') { STLIST = !STLIST; statusLine(); }
      else if (k === 'clearf') { FILTER = 'all'; ribbon(); board(); }
      else if (k === 'trynow') { o.disabled = true; o.textContent = 'Trying...'; poll(); }
      else if (k === 'finall') { FINALL = !FINALL; done(); }
      return;
    }
    var s = t.closest('[data-seg]');
    if (s) {
      var g = s.getAttribute('data-seg');
      if (g === 'running' || g === 'waiting') { FILTER = FILTER === g ? 'all' : g; ribbon(); board(); if (FILTER !== 'all') jump('ovBoardCard'); }
      else jump(g === 'lane' ? 'lane' : g === 'sched' ? (D.scheduled.length ? 'ovSchedCard' : 'ovBoardCard') : 'ovDoneCard');
      return;
    }
    if (t.closest('a, button, summary, details')) return;
    var card = t.closest('.ov-jc[data-href]');
    if (card) window.location.href = window.nimHref ? window.nimHref(card.getAttribute('data-href')) : card.getAttribute('data-href');
  }, true);
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if ($('ovVw')) { if (e.key === 'Escape') shotClose(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && t && t.getAttribute && t.getAttribute('data-shot')) { e.preventDefault(); shotOpen(t); return; }
    // The ribbon segments are div role=button (not button: the page build restates button rules outside their width queries).
    if ((e.key === 'Enter' || e.key === ' ') && t && t.classList && t.classList.contains('ov-seg')) { e.preventDefault(); t.click(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && t && t.classList && t.classList.contains('ov-jc')) { e.preventDefault(); window.location.href = window.nimHref ? window.nimHref(t.getAttribute('data-href')) : t.getAttribute('data-href'); }
  });
  function init() {
    // Technicians see My Tech Code first in the right rail, since the code is what they need at the bench.
    if (!D.admin) { var tc = $('my-tech-code'), rail = $('ovRail'); rail.insertBefore(tc, rail.firstChild); tc.className = tc.className.replace('ov-o5', 'ov-o2'); }
    header(); note(); statusLine(); readyCard(); ribbon(); lane(); board(); done(); approvals(); scheduled(); liveTag(); loadNets();
    POLL_T = setTimeout(poll, 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

/* Nimbus: My Tech Code on the Imaging overview (contract draft 6).
   The signed-in technician's own 10-digit code (GET tech/techcode gives its state, never the value). Show asks for the value
   (POST tech/techcode/show) and hides it again after a minute; New Code (POST tech/techcode/new, confirmed in the card first
   while the old code still works) stops the old code at once. More opens the details and Where My Code Was Used (the last 10
   uses). The 5-Minute Code line is always in view: six digits (POST tech/code), good for 5 minutes on one device. */
(function () {
  'use strict';
  var root = document.getElementById('ovRoot'), pinBox = document.getElementById('ovPin'), tcBox = document.getElementById('ovTc'), expBox = document.getElementById('ovTcExp');
  if (!root || !pinBox) return;
  var API = root.getAttribute('data-api') || '';
  var shown = null, expiredPin = false, tick = null, TC = null, tcValue = '', tcHideT = null, tcFresh = false, busy = false, OPEN = false, CONFIRM = false, MSG = '';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function call(method, path) {
    return fetch(API + path, { method: method, credentials: 'same-origin', cache: 'no-store', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' } }).then(function (r) {
      return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) { j = null; } return { status: r.status, json: j && j.result ? j.result : j, error: j && j.error ? j.error.message || '' : '' }; });
    }, function () { return { status: 0, json: null, error: 'ServiceNow did not answer. Check your connection and try again.' }; });
  }
  function day(iso, year) {
    var d = new Date(iso || '');
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], year ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' });
  }
  function when(iso) {
    var d = new Date(iso || '');
    if (isNaN(d.getTime())) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? 'Today, ' + t : day(iso, d.getFullYear() !== new Date().getFullYear()) + ', ' + t;
  }
  function groups(code) { return String(code).slice(0, 5) + ' ' + String(code).slice(5); }
  var WHERE = { menu: 'Device menu', retry: 'Retry at the device', skip: 'Skip at the device', cancel: 'Cancel at the device' };
  function chip(s) {
    if (s.state === 'current') return '<span class="ov-pill ok"><i></i>' + (tcFresh ? 'New. ' : '') + 'Good Until ' + esc(day(s.expiresAt, true)) + '</span>';
    if (s.state === 'warn') return '<span class="ov-pill warn"><i></i>Expires in ' + s.daysLeft + (s.daysLeft === 1 ? ' Day' : ' Days') + ', on ' + esc(day(s.expiresAt)) + '</span>';
    if (s.state === 'expired') return '<span class="ov-pill bad"><i></i>Expired ' + esc(day(s.expiresAt)) + '</span>';
    if (s.state === 'off') return '<span class="ov-pill bad"><i></i>Turned Off</span>';
    return '<span class="ov-pill"><i></i>None Yet</span>';
  }
  function whereText(s) {
    var sites = s.sites;
    return 'Every approved task sequence ' + (sites && sites.length ? 'at your ' + (sites.length === 1 ? 'site' : 'sites') + ' (' + esc(sites.join(', ')) + ')' : 'at every site');
  }
  function confirmBox() {
    return '<div class="ov-cf"><span>Make a new tech code? Your current code stops working at once, on every device.</span><div class="acts"><button class="btn btn-secondary btn-sm" type="button" data-tc="cancel">Cancel</button>' +
      '<button class="btn btn-primary btn-sm" type="button" data-tc="make">Make a New Code</button></div></div>';
  }
  function drawTc() {
    var s = TC, h = MSG ? '<div class="nim-msg ' + MSG.split('|')[0] + '">' + MSG.split('|').slice(1).join('|') + '</div>' : '', x = '';
    if (!s) { $('ovTcState').innerHTML = ''; tcBox.innerHTML = h + '<p class="say">Your tech code could not be loaded. Reload the page to try again.</p>'; expBox.innerHTML = ''; return; }
    $('ovTcState').innerHTML = chip(s);
    var live = s.state === 'current' || s.state === 'warn', urgent = s.state === 'warn' || s.state === 'expired';
    if (s.state === 'off') {
      h += '<p class="say">An admin turned off your tech code. Ask a Nimbus admin to turn it back on. Until then, use a 5-minute code.</p>';
    } else if (s.state === 'none') {
      h += '<p class="say">Get your own 10-digit code for the device\'s code screen. It works on any number of devices for ' + s.expireDays + ' days, with no user ID to type, and every job you start with it says so.</p>' +
        '<div class="line"><button class="btn btn-primary btn-sm" type="button" data-tc="make">Get My Code</button></div>';
    } else {
      h += '<div class="line"><span class="code' + (tcValue ? '' : ' mask') + '" aria-live="polite">' + (tcValue ? esc(groups(tcValue)) : '&#8226;&#8226;&#8226;&#8226;&#8226; &#8226;&#8226;&#8226;&#8226;&#8226;') + '</span><span class="end">' +
        (live ? '<button class="btn btn-secondary btn-sm" type="button" data-tc="show">' + (tcValue ? 'Hide' : 'Show') + '</button>' : '') +
        (urgent ? '<button class="btn btn-primary btn-sm" type="button" data-tc="' + (s.state === 'expired' ? 'make' : 'new') + '">New Code</button>' : '') +
        '<button class="btn btn-secondary btn-sm" type="button" data-tc="open" aria-expanded="' + OPEN + '">' + (OPEN ? 'Less' : 'More') + '</button></span></div>';
      if (s.state === 'expired') h += '<div class="msgw"><b>Your code expired on ' + esc(day(s.expiresAt, true)) + '.</b> The devices ask for a 5-minute code until you get a new one.</div>';
      if (s.state === 'warn' && !CONFIRM) h += '<p class="say warn">Your code stops working on ' + esc(day(s.expiresAt)) + '. Get a new one before then so the devices keep taking it.</p>';
      if (urgent && CONFIRM) h += '<div class="exp">' + confirmBox() + '</div>';
      if (OPEN) {
        x = '<dl class="ov-kv"><dt>Made</dt><dd>' + esc(day(s.made, true)) + (s.madeByOwner ? ' by you' : '') + '. It lasts ' + s.expireDays + ' days.</dd>' +
          '<dt>Last used</dt><dd>' + (s.lastUsed ? esc(when(s.lastUsed.at)) + (s.lastUsed.device ? ' on ' + esc(s.lastUsed.device) : '') + (s.lastUsed.job ? ' (' + esc(s.lastUsed.job) + ')' : '') : 'Not yet') + '</dd>' +
          '<dt>Works for</dt><dd>' + whereText(s) + '</dd></dl>' +
          (urgent ? '' : CONFIRM ? confirmBox() : '<div><button class="btn btn-secondary btn-sm" type="button" data-tc="new">New Code</button> <span class="note">Stops the old code at once.</span></div>') +
          (live ? '<p class="note">Every job you start with it says so, and you are warned here ' + s.warnDays + ' days before it expires.</p>' : '') +
          '<p class="ov-sub3">Where My Code Was Used</p>' + uses(s);
      }
    }
    tcBox.innerHTML = h;
    expBox.innerHTML = x;
  }
  function uses(s) {
    var list = s.uses || [];
    if (!list.length) return '<p class="note">Your code has not been used yet. Each job you start with it shows here.</p>';
    return '<ul class="ov-uses" aria-label="Where My Code Was Used">' + list.map(function (u) {
      return '<li><span class="u1">' + (u.jobId ? '<a class="mono" href="' + esc(window.nimHref ? window.nimHref('intune_imaging_job.do?job=' + encodeURIComponent(u.jobId)) : 'intune_imaging_job.do?job=' + encodeURIComponent(u.jobId)) + '">' + esc(u.job || 'Job') + '</a>' : '<span class="mono">' + esc(u.job || '') + '</span>') + ' ' + esc(u.device || '') + '</span>' +
        '<span class="t tn">' + esc(when(u.at)) + '</span><span class="u2">' + esc((u.sequence ? u.sequence + '. ' : '') + (WHERE[u.where] || 'Device menu') + '.') + '</span></li>';
    }).join('') + '</ul><p class="note">The last 10 jobs. Not you? Press New Code and tell IT.</p>';
  }
  function hideSoon() {
    if (tcHideT) clearTimeout(tcHideT);
    tcHideT = setTimeout(function () { tcValue = ''; tcFresh = false; MSG = ''; drawTc(); }, 60000);
  }
  function loadTc(then) {
    call('GET', '/tech/techcode').then(function (r) {
      TC = r.status === 200 && r.json ? r.json : null;
      MSG = r.status === 200 ? '' : 'err|' + esc(r.error || 'Your tech code could not be loaded.');
      drawTc();
      if (then) then();
    });
  }
  // A code that still works is only replaced after the in-card confirm; an expired one (or none yet) has nothing to lose.
  function newCode() {
    if (busy) return;
    var live = TC && (TC.state === 'current' || TC.state === 'warn');
    if (live) { CONFIRM = true; if (TC.state !== 'warn') OPEN = true; drawTc(); return; }
    make();
  }
  function make(btn) {
    if (busy) return;
    var had = TC && TC.state !== 'none';
    busy = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Making...'; }
    call('POST', '/tech/techcode/new').then(function (r) {
      busy = false; CONFIRM = false;
      if (r.status === 200 && r.json && r.json.code) {
        TC = r.json.state; tcValue = r.json.code; tcFresh = true;
        MSG = 'ok|' + (had ? 'Your new code works now, and the old one has stopped.' : 'Your code works now.') + ' It hides again in a minute; Show brings it back whenever you need it.';
        drawTc(); hideSoon();
        var b = document.getElementById('nimTcBanner');
        if (b) b.innerHTML = '';
        return;
      }
      MSG = 'err|' + esc(r.error || 'No code was made. Try again.');
      drawTc();
    });
  }
  function showCode(btn) {
    if (tcValue) { tcValue = ''; tcFresh = false; MSG = ''; if (tcHideT) clearTimeout(tcHideT); drawTc(); return; }
    if (busy) return;
    busy = true;
    btn.disabled = true;
    call('POST', '/tech/techcode/show').then(function (r) {
      busy = false;
      if (r.status === 200 && r.json && r.json.code) { tcValue = r.json.code; TC = r.json.state || TC; MSG = ''; drawTc(); hideSoon(); return; }
      MSG = 'err|' + esc(r.error || 'Your code could not be shown. Try again.');
      drawTc();
    });
  }
  // The banner's Get a New Code lands here (#my-tech-code): bring the card into view and, for a code that ends soon or has
  // ended, open the New Code confirm straight away.
  function fromBanner() {
    if (String(window.location.hash || '') !== '#my-tech-code') return;
    var card = $('my-tech-code');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (TC && (TC.state === 'warn' || TC.state === 'expired')) { CONFIRM = true; drawTc(); }
    try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) { /* the hash stays */ }
  }
  window.addEventListener('hashchange', fromBanner);
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-tc]') : null;
    if (!t || !t.closest('#my-tech-code')) return;
    var k = t.getAttribute('data-tc');
    if (k === 'new') newCode();
    else if (k === 'make') make(t);
    else if (k === 'cancel') { CONFIRM = false; drawTc(); }
    else if (k === 'show') showCode(t);
    else if (k === 'open') { OPEN = !OPEN; drawTc(); }
  });

  // ---------- 5-Minute Code ----------
  function left() { return shown ? Math.max(0, Math.round((new Date(shown.expiresAt).getTime() - Date.now()) / 1000)) : 0; }
  function draw(msg) {
    var s = left();
    if (shown && s > 0) {
      pinBox.innerHTML = '<span class="code tn" aria-live="polite">' + esc(shown.code.slice(0, 3) + ' ' + shown.code.slice(3)) + '</span><span>Type it on the device. It works on one device for <b class="tn" id="ovCodeLeft">' +
        Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2) + '</b>.</span><span class="end"><button class="btn btn-secondary btn-sm" type="button" id="ovCodeNew">Get Another 5-Minute Code</button></span>';
    } else {
      if (shown) expiredPin = true;
      shown = null;
      pinBox.innerHTML = (msg || '') + '<span>' + (expiredPin ? 'That code expired. ' : '') + 'No code with you? A 5-minute code has six digits and works on one device.</span>' +
        '<span class="end"><button class="btn btn-secondary btn-sm" type="button" id="ovCodeNew">' + (expiredPin ? 'Get a New 5-Minute Code' : 'Get a 5-Minute Code') + '</button></span>';
    }
    document.getElementById('ovCodeNew').addEventListener('click', makePin);
  }
  function makePin() {
    this.disabled = true;
    this.textContent = 'Making...';
    call('POST', '/tech/code').then(function (r) {
      if (r.status === 200 && r.json && r.json.code) { shown = r.json; expiredPin = false; draw(); start(); return; }
      shown = null;
      draw('<span class="nim-msg err">' + esc(r.error || 'No code was made. Try again.') + '</span>');
    });
  }
  function start() {
    if (tick) clearInterval(tick);
    tick = setInterval(function () {
      var s = left(), el = document.getElementById('ovCodeLeft');
      if (s <= 0) { clearInterval(tick); tick = null; draw(); return; }
      if (el) el.textContent = Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
    }, 1000);
  }
  if (API) { draw(); loadTc(fromBanner); }
  else { pinBox.innerHTML = '<span>The Nimbus API is not on this instance yet.</span>'; tcBox.innerHTML = '<p class="say">The Nimbus API is not on this instance yet.</p>'; }
})();
