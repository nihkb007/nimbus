/* Nimbus: in-page dialogs shared by every Nimbus page (tools/nim_pages.js puts this file in front of each page's
   client script). The browser's own confirm and alert boxes sit outside the page and its theme; these do not.
   nimConfirm(again, text, opts): shows the question and returns false; on OK it runs again (a function), or clicks
   again (an element) once more and lets that one click through, or for a select puts the picked value back and
   fires change. opts: { ok: 'Approve', danger: true, title: 'Approve v2' }. nimAlert(text, title): a message with OK. */
(function () {
  'use strict';
  if (window.nimConfirm) return;
  var pass = null;
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function show(text, opts, onOk) {
    opts = opts || {};
    var old = document.getElementById('nimDlg');
    if (old) old.parentNode.removeChild(old);
    var back = document.createElement('div');
    back.id = 'nimDlg';
    back.className = 'nim-dlg-back';
    back.innerHTML = '<div class="nim-dlg" role="dialog" aria-modal="true" aria-labelledby="nimDlgTitle"><div class="nim-dlg-title" id="nimDlgTitle">' + esc(opts.title || (onOk ? 'Please Confirm' : 'Nimbus')) + '</div>' +
      '<p class="nim-dlg-text">' + esc(text) + '</p><div class="nim-dlg-acts">' +
      (onOk ? '<button type="button" class="btn btn-secondary btn-sm" data-dlg="no">' + esc(opts.cancel || 'Cancel') + '</button>' : '') +
      '<button type="button" class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + ' btn-sm" data-dlg="yes">' + esc(opts.ok || 'OK') + '</button></div></div>';
    var before = document.activeElement;
    function close(ok) {
      document.removeEventListener('keydown', key, true);
      if (back.parentNode) back.parentNode.removeChild(back);
      try { if (before && before.focus) before.focus(); } catch (e) { /* the element may be gone */ }
      if (ok && onOk) onOk();
    }
    function key(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); close(true); }
      else if (e.key === 'Tab') {
        var b = back.querySelectorAll('button'), first = b[0], last = b[b.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
    back.addEventListener('click', function (e) {
      e.stopPropagation();
      var d = e.target && e.target.getAttribute ? e.target.getAttribute('data-dlg') : null;
      if (d) close(d === 'yes'); else if (e.target === back) close(false);
    });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(back);
    var yes = back.querySelector('[data-dlg="yes"]');
    if (yes) yes.focus();
  }
  window.nimConfirm = function (again, text, opts) {
    if (pass !== null && pass === text) { pass = null; return true; }
    var wanted = again && again.tagName === 'SELECT' ? again.value : null;
    show(text, opts, function () {
      if (typeof again === 'function') { again(); return; }
      if (!again || !again.nodeType) return;
      pass = text;
      if (wanted !== null) {
        again.value = wanted;
        var ev;
        try { ev = new Event('change', { bubbles: true }); } catch (e) { ev = document.createEvent('Event'); ev.initEvent('change', true, true); }
        again.dispatchEvent(ev);
      } else {
        again.click();
      }
      pass = null;
    });
    return false;
  };
  window.nimAlert = function (text, title) { show(text, { title: title || 'Nimbus' }, null); };
  // True on a Nimbus page in the phone app (inapp=1; chrome.html sets html.nim-inapp).
  window.nimInapp = function () { return (' ' + document.documentElement.className + ' ').indexOf(' nim-inapp ') > -1; };
  // A Nimbus page address to go to from script: in the phone app it carries inapp=1, so the page opens in app mode.
  window.nimHref = function (url) {
    var u = String(url || '');
    return window.nimInapp() && /^\/?intune_imaging_[a-z_]+\.do/.test(u) && !/[?&]inapp=/.test(u) ? u.replace(/(#|$)/, (u.indexOf('?') < 0 ? '?' : '&') + 'inapp=1$1') : u;
  };
  // A full-screen sheet with a title and a Close button, for what opens a new window on a computer (the phone app has no other
  // windows). Returns the sheet's body for the caller to fill. Close or Escape removes it.
  window.nimSheet = function (title) {
    var old = document.getElementById('nimSheet');
    if (old) old.parentNode.removeChild(old);
    var back = document.createElement('div');
    back.id = 'nimSheet';
    back.className = 'nim-sheet';
    back.setAttribute('role', 'dialog');
    back.setAttribute('aria-modal', 'true');
    back.setAttribute('aria-labelledby', 'nimSheetTitle');
    back.innerHTML = '<div class="nim-sheet-head"><span class="nim-sheet-title" id="nimSheetTitle">' + esc(title) + '</span>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-sheet="close">Close</button></div><div class="nim-sheet-body"></div>';
    var before = document.activeElement;
    function close() {
      document.removeEventListener('keydown', key, true);
      if (back.parentNode) back.parentNode.removeChild(back);
      document.documentElement.classList.remove('nim-sheet-on');
      try { if (before && before.focus) before.focus(); } catch (e) { /* the element may be gone */ }
    }
    function key(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }
    back.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('[data-sheet="close"]')) close(); });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(back);
    document.documentElement.classList.add('nim-sheet-on');
    var b = back.querySelector('[data-sheet="close"]');
    if (b) b.focus();
    return back.querySelector('.nim-sheet-body');
  };
  // A finished document (a report or a certificate) in a sheet, in a sandboxed frame so its own styles and links stay inside it.
  window.nimSheetDoc = function (title, html) {
    var f = document.createElement('iframe');
    f.className = 'nim-sheet-doc';
    f.title = title;
    f.setAttribute('sandbox', '');
    f.srcdoc = html;
    window.nimSheet(title).appendChild(f);
  };
  // The tech code expiry banner on every Imaging page: chrome.html fills data-tc (IntuneImagingMenu.tcBanner, no extra call)
  // only for a technician whose own code ends within the warning days or has ended. Get a New Code goes to My Tech Code.
  function techCodeBanner() {
    var el = document.getElementById('nimTcBanner'), d = null;
    if (!el || el.getAttribute('data-done')) return;
    el.setAttribute('data-done', '1');
    try { d = JSON.parse(decodeURIComponent(el.getAttribute('data-tc') || '')); } catch (e) { d = null; }
    if (!d || (d.s !== 'warn' && d.s !== 'expired')) return;
    var at = new Date(d.e), on = isNaN(at.getTime()) ? '' : at.toLocaleDateString([], { month: 'short', day: 'numeric' }), n = parseInt(d.d, 10) || 1;
    var text = d.s === 'expired' ? '<b>Your tech code expired' + (on ? ' on ' + esc(on) : '') + '.</b> The devices ask for a 5-minute code until you get a new one.' :
      '<b>Your tech code expires in ' + n + (n === 1 ? ' day' : ' days') + (on ? ', on ' + esc(on) : '') + '.</b> After that the devices ask for a 5-minute code until you get a new one.';
    el.innerHTML = '<div class="nim-tcb" role="status"><span class="nim-tcb-ic" aria-hidden="true">!</span><p>' + text + '</p>' +
      '<a class="btn btn-primary btn-sm" href="intune_imaging_overview.do#my-tech-code" data-tc-new="1">Get a New Code</a></div>';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', techCodeBanner); else techCodeBanner();
  // An Office Deployment Tool configuration, checked the way ServiceNow checks it: why it is not right, or ''.
  window.nimOfficeXmlProblem = function (text) {
    var x = String(text || '').replace(/^\uFEFF/, '');
    if (!x.replace(/\s+/g, '')) return 'Paste the Office configuration XML, or pick its file.';
    if (x.length > 20000) return 'The XML is ' + x.length.toLocaleString() + ' characters; it must be under 20,000.';
    if (!/^\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*<Configuration[\s>]/i.test(x)) return 'An Office configuration starts with <Configuration> (an <?xml ...?> line or comments before it are fine).';
    if (!/<\/Configuration>\s*$/i.test(x)) return 'An Office configuration ends with </Configuration>.';
    try { if (new DOMParser().parseFromString(x, 'application/xml').getElementsByTagName('parsererror').length) return 'The XML is not well formed. Check for a missing quote or closing tag.'; } catch (e) { /* ServiceNow checks it again */ }
    return '';
  };
  // A Cisco Secure Client profile, checked the way ServiceNow checks it. The messages never repeat the file's contents.
  window.nimVpnProfileProblem = function (text) {
    var x = String(text || '').replace(/^\uFEFF/, '');
    if (!x.replace(/\s+/g, '')) return 'The profile file is empty.';
    if (x.length >= 204800) return 'A Secure Client profile is under 200 KB.';
    if (!/^\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*<AnyConnectProfile[\s>]/.test(x)) return 'This is not a Secure Client profile: its root element must be AnyConnectProfile.';
    if (!/<\/AnyConnectProfile>\s*$/.test(x)) return 'A Secure Client profile ends with </AnyConnectProfile>.';
    try { if (new DOMParser().parseFromString(x, 'application/xml').getElementsByTagName('parsererror').length) return 'The profile is not well formed XML. Check for a missing quote or closing tag.'; } catch (e) { /* ServiceNow checks it again */ }
    return '';
  };
})();
/* The Entra enrollment package renewal how-to, shown beside the Status warning and in Settings, Device Secrets, where the
   package is uploaded. nimPpkgHowTo(open): the steps as a collapsible block; open shows them unfolded. */
(function () {
  'use strict';
  if (window.nimPpkgHowTo) return;
  var STEPS = [
    'On a Windows PC, open Windows Configuration Designer (free in the Microsoft Store) and pick Provision Desktop Devices. Name the project so you can find it again, for example with the month in the name.',
    'On Set Up Device, leave the device name empty, because Nimbus names each device. Turn off Set Up Network, because the device is already online when the package runs.',
    'On Account Management, pick Enroll in Azure AD. Set Bulk Token Expiry to the latest date it allows (180 days from today) and write that date down.',
    'Click Get Bulk Token and sign in with an account that is allowed to join devices to Entra. If Windows asks to stay signed in to all your apps, pick No, sign in to this app only, so your own PC is not enrolled.',
    'Leave Create Local Administrator off and skip Add Applications and Add Certificates. Nimbus does those.',
    'On Finish, leave the package without a password and click Create. The page then shows the folder that holds the new .ppkg file.',
    'In Nimbus, open Enrollment Package. Under Renew by Hand, pick the .ppkg file, enter the date from step 3 under Token Expires, and click Upload Package.'
  ];
  var CHECKS = [
    'The Enrollment Package page shows the new package in use, with the new date.',
    'Image one test device with a task sequence that joins Entra. It should reach Ready and show in Entra and in Intune.',
    'Entra now lists a user whose name starts with package_. Leave it there: the package stops working if that user is deleted.'
  ];
  function li(list) { var h = ''; for (var i = 0; i < list.length; i++) h += '<li>' + list[i] + '</li>'; return h; }
  /* (33a) The expiry line, the same on the Enrollment Package page and in Settings (Overview and Status get it from the server):
     nimPkgWarn('YYYY-MM-DD') is { tier: '30', '14', '7' or 'expired', cls, text } within 30 days of the date, else null. */
  window.nimPkgWarn = function (exp) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(exp || ''));
    if (!m) return null;
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10) - 1, d = parseInt(m[3], 10);
    var days = Math.floor((Date.UTC(y, mo, d, 23, 59, 59) - new Date().getTime()) / 86400000);
    var day = new Date(Date.UTC(y, mo, d, 12)).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    var inN = days === 1 ? '1 day' : days + ' days';
    if (days < 0) return { tier: 'expired', cls: 'err', days: days, text: 'The enrollment package expired on ' + day + '. Jobs that join Entra fail at the join step until it is renewed.' };
    if (days <= 7) return { tier: '7', cls: 'err', days: days, text: 'The enrollment package expires in ' + inN + ', on ' + day + '. Renew it now. Entra joins stop when it expires.' };
    if (days <= 14) return { tier: '14', cls: 'warn', days: days, text: 'The enrollment package expires in ' + inN + ', on ' + day + '. After that, devices cannot join Entra while imaging.' };
    if (days <= 30) return { tier: '30', cls: 'info', days: days, text: 'The enrollment package expires in ' + inN + ', on ' + day + '. Renew it before then.' };
    return null;
  };
  window.nimPpkgHowTo = function (open) {
    return '<details class="nim-how"' + (open ? ' open' : '') + '><summary>How to Renew the Package</summary>' +
      '<p class="nim-hint">A person makes the new package; Nimbus cannot make it for you. It takes about 10 minutes.</p>' +
      '<ol>' + li(STEPS) + '</ol><p class="nim-hint"><b>After you upload it, check that:</b></p><ul>' + li(CHECKS) + '</ul></details>';
  };
})();
/* Nimbus in the phone app (inapp=1, chrome.html): every link to another Nimbus page keeps inapp=1 and opens in the same window, so
   the sidebar never comes back inside the app. Nothing else leaves the app: a link to any other page or site, a mail or phone link,
   and window.open are stopped with a short note. Back to Deskside is the one way out, and leaves app mode for this tab. */
(function () {
  'use strict';
  if (window.__nimInapp) return;
  window.__nimInapp = true;
  if ((' ' + document.documentElement.className + ' ').indexOf(' nim-inapp ') < 0) return;
  function inside(u) { return u.origin === window.location.origin && /^\/intune_imaging_[a-z_]+\.do$/.test(u.pathname); }
  function keep(a) {
    var href = a.getAttribute('href');
    if (!href || href.charAt(0) === '#' || /^(javascript|mailto|tel|sms):/i.test(href)) return;
    var u;
    try { u = new URL(href, window.location.href); } catch (e) { return; }
    if (!inside(u)) return;
    if (a.getAttribute('target')) a.removeAttribute('target');
    if (u.searchParams.get('inapp') === '1') return;
    u.searchParams.set('inapp', '1');
    a.setAttribute('href', u.pathname + u.search + u.hash);
  }
  function outside(a) {
    var href = a.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#' || /^javascript:/i.test(href)) return false;
    if (/^(mailto|tel|sms):/i.test(href)) return true;
    var u;
    try { u = new URL(href, window.location.href); } catch (e) { return false; }
    return !inside(u);
  }
  function away() { if (window.nimAlert) window.nimAlert('This opens outside the app. Open it from a computer.', 'Not Available in the App'); }
  window.open = function (url) {
    var u = null;
    try { u = url ? new URL(String(url), window.location.href) : null; } catch (e) { u = null; }
    if (u && inside(u)) { u.searchParams.set('inapp', '1'); window.location.href = u.pathname + u.search + u.hash; return null; }
    away();
    return null;
  };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    if (a.id === 'nimAppBack') { try { sessionStorage.removeItem('nimInapp'); } catch (x) { /* nothing to clear */ } return; }
    if (outside(a)) { e.preventDefault(); e.stopPropagation(); away(); return; }
    keep(a);
  }, true);
  function all() {
    var l = document.querySelectorAll('a[href]'), i;
    for (i = 0; i < l.length; i++) keep(l[i]);
    // Rows and cards that open a page from script (data-href) carry inapp=1 too.
    l = document.querySelectorAll('[data-href]');
    for (i = 0; i < l.length; i++) {
      var h = l[i].getAttribute('data-href'), n = window.nimHref ? window.nimHref(h) : h;
      if (n !== h) l[i].setAttribute('data-href', n);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', all); else all();

  // List tables become stacked rows at phone width (nimbus.css, nim-rows): each cell gets its column's name as data-label, the first
  // cell is the row's title, and a cell that leads with a state chip shows the chip beside the title. Editor tables (the step list,
  // the sequence's tables) keep their sideways scroll. Tables drawn later are labelled as they appear.
  var CHIP = /(^|\s)(badge|nim-state|jb-pill|ts-fin)(\s|$)/;
  function heads(t) {
    var h = t.tHead && t.tHead.rows.length ? t.tHead.rows[t.tHead.rows.length - 1] : null, out = [];
    if (!h) return out;
    for (var i = 0; i < h.cells.length; i++) {
      var span = h.cells[i].colSpan || 1, txt = (h.cells[i].textContent || '').replace(/\s+/g, ' ').trim();
      for (var s = 0; s < span; s++) out.push(txt);
    }
    return out;
  }
  function chipCell(td) {
    var k = td.childNodes, first = null, i;
    for (i = 0; i < k.length; i++) {
      if (k[i].nodeType === 3 && k[i].nodeValue.trim()) return false;
      if (k[i].nodeType === 1 && !first) first = k[i];
    }
    if (!first || !CHIP.test(first.className || '')) return false;
    for (i = 0; i < td.children.length; i++) td.children[i].classList.add(i === 0 ? 'nim-chip' : 'nim-chiprest');
    td.classList.add('nim-chipcell');
    return true;
  }
  function stack(t) {
    if (t.classList.contains('sl-tbl') || t.classList.contains('tb-mt') || !t.tBodies.length) return;
    t.classList.add('nim-rows');
    var H = heads(t), rows = [], b, r, c;
    for (b = 0; b < t.tBodies.length; b++) for (r = 0; r < t.tBodies[b].rows.length; r++) rows.push(t.tBodies[b].rows[r]);
    for (r = 0; r < rows.length; r++) {
      var cells = rows[r].cells, col = 0;
      if (rows[r].getAttribute('data-nim-rows') === String(cells.length)) continue;
      rows[r].setAttribute('data-nim-rows', String(cells.length));
      for (c = 0; c < cells.length; c++) {
        var td = cells[c], span = td.colSpan || 1;
        if (c === 0 && cells.length > 1) td.classList.add('nim-rowtitle');
        else if (!(c > 0 && chipCell(td)) && span === 1 && H[col] && !td.hasAttribute('data-label')) td.setAttribute('data-label', H[col]);
        col += span;
      }
    }
  }
  var pend = false;
  function label() {
    pend = false;
    all();
    var root = document.querySelector('.page-body') || document.body, l = root.querySelectorAll('table');
    for (var i = 0; i < l.length; i++) stack(l[i]);
  }
  // A short timer, not an animation frame: frames stop in a hidden or throttled view, and the links must still be fixed there.
  function soon() { if (!pend) { pend = true; setTimeout(label, 30); } }
  function watch() {
    label();
    try { new MutationObserver(soon).observe(document.querySelector('.page-body') || document.body, { childList: true, subtree: true }); } catch (e) { /* no observer: the first pass stands */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
})();
// (10) The Certificate of Sanitization, shared by the job page and Imaging, Wipes. ServiceNow issues it once when a wipe finishes
// (IntuneImagingProcessor.certificate): { number, issued, hash, body }, where body is the exact JSON text the SHA-256 hash covers.
// nimCert.read(cert) gives the body as an object (null if it cannot be read); nimCert.words has the plain-word helpers;
// nimCert.doc(cert) is the printable page (black on white), used by Print, the in-page print view and the phone app's sheet.
(function () {
  'use strict';
  if (window.nimCert) return;
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function dot(s) { s = cap(String(s || '').trim()); return s && !/[.!?]$/.test(s) ? s + '.' : s; }
  function when(iso, withYear) {
    var t = Date.parse(String(iso || ''));
    if (isNaN(t)) return '';
    var d = new Date(t);
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: withYear === false ? undefined : 'numeric' }) + ', ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  function size(x) {
    var g = parseFloat(x.sizeGB);
    if (!isNaN(g) && g > 0) return g >= 1000 ? (Math.round(g / 100) / 10) + ' TB' : Math.round(g) + ' GB';
    return x.size ? String(x.size) : '';
  }
  var words = {
    cap: cap, dot: dot, when: when, size: size,
    method: function (x, all) { var m = String(x.method || all || '').toLowerCase(); return m === 'purge' ? 'Purge' : m === 'clear' ? 'Clear' : cap(m) || 'Not reported'; },
    // What the drive itself reported (ATA IDENTIFY, the secure-erase step's disks[].ata), or '' when it said nothing (NVMe).
    reported: function (a) {
      if (!a || typeof a !== 'object') return '';
      var rpm = parseInt(a.rotationRate, 10);
      var kind = a.solidState === true ? 'solid-state' : rpm > 1 ? 'hard disk at ' + rpm + ' rpm' : a.solidState === false ? 'hard disk' : '';
      var cmds = [a.cryptoScramble ? 'crypto scramble' : '', a.blockErase ? 'block erase' : '', a.overwrite ? 'overwrite' : ''].filter(Boolean);
      var san = a.sanitize === true ? (cmds.length ? 'sanitize commands: ' + cmds.join(', ') : 'sanitize command supported') : 'no sanitize command';
      return [a.model ? String(a.model) : '', kind, san].filter(Boolean).join(', ');
    },
    technique: function (x) { return cap(x.technique || '') + (x.tool ? (x.technique ? ' (' + x.tool + ')' : String(x.tool)) : ''); },
    // The check after the erase: markers written before it and read back after (samples, samplesChanged).
    checked: function (x) {
      var n = parseInt(x.samples, 10), c = parseInt(x.samplesChanged, 10);
      if (n > 0 && !isNaN(c)) return c >= n ? n + ' markers checked, none survived' : (n - c) + ' of ' + n + ' markers survived';
      if (n > 0) return n + ' markers checked';
      return x.verified ? 'Checked after the erase' : 'Not checked';
    },
    gone: function (x) {
      var n = parseInt(x.samples, 10), c = parseInt(x.samplesChanged, 10);
      if (n > 0 && !isNaN(c)) return c + ' of ' + n + ' markers gone';
      return x.verified ? 'Checked' : 'Not checked';
    },
    result: function (x) { var r = String(x.result || '').toLowerCase(); return r === 'erased' || r === 'succeeded' ? 'Succeeded' : cap(r) || 'Not reported'; },
    media: function (x) { return [x.model || 'Drive', x.serial ? 'serial ' + x.serial : '', x.bus, size(x)].filter(Boolean).join(', '); }
  };
  function read(cert) {
    if (!cert || !cert.body) return null;
    try { return JSON.parse(cert.body); } catch (e) { return null; }
  }
  var CSS = 'body{margin:0;background:#fff;color:#111;font:12.5px/1.45 "Segoe UI",Arial,sans-serif}.nc{max-width:816px;margin:0 auto;padding:40px 44px}' +
    'h1{font-size:20px;margin:0 0 2px}.nc-top{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:10px;margin-bottom:14px}' +
    '.nc-no{font:700 15px Consolas,monospace;text-align:right}.nc-no div{font:12px "Segoe UI",Arial,sans-serif}' +
    'table{width:100%;border-collapse:collapse;font-size:12px;margin:0 0 14px}th,td{border:1px solid #999;padding:5px 7px;text-align:left;vertical-align:top;overflow-wrap:anywhere}' +
    'th{background:#eee;font-weight:700}td.k{width:190px;color:#444}.nc-scroll{overflow-x:auto}.nc-scroll table{min-width:640px}' +
    '.nc-sig{display:flex;gap:28px;margin-top:34px;flex-wrap:wrap}.nc-sig div{flex:1 1 180px;border-top:1px solid #111;padding-top:4px}' +
    '.nc-foot{margin-top:22px;padding-top:8px;border-top:1px solid #bbb;font:11px Consolas,monospace;color:#333;overflow-wrap:anywhere;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}' +
    '@media (max-width:600px){.nc{padding:22px 16px}td.k{width:110px}}@media print{.nc{padding:0}}';
  function doc(cert) {
    var b = read(cert);
    if (!b) return '';
    var cell = function (x) { return '<td>' + esc(x) + '</td>'; };
    var drives = (b.drives || []).map(function (x) {
      return '<tr>' + [[x.model || 'Drive', x.serial, x.bus, size(x)].filter(Boolean).join(', '), words.method(x), words.technique(x) + (words.method(x) === 'Clear' && x.note ? '. ' + dot(x.note) : ''),
        cap(words.reported(x.ata)) || 'Not reported', words.gone(x), words.result(x)].map(cell).join('') + '</tr>';
    }).join('');
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Certificate of Sanitization ' + esc(b.number) + '</title><style>' + CSS + '</style></head><body><div class="nc">' +
      '<div class="nc-top"><div><h1>Certificate of Media Sanitization</h1><div>NIST Special Publication 800-88 Revision 1</div></div><div class="nc-no">' + esc(b.number) + '<div>Issued ' + esc(when(b.issued)) + '</div></div></div>' +
      '<table><tbody>' + [['Job', b.job], ['Device', b.device || b.serial], ['Make and model', [b.manufacturer, b.model].filter(Boolean).join(' ')], ['Device serial number', b.serial],
        ['Task sequence', b.sequence + (b.version ? ', version ' + b.version : '')], ['Started by', [b.startedBy, b.startedHow].filter(Boolean).join(', ')],
        ['Started and completed', when(b.started) + (b.completed ? ' to ' + when(b.completed) : '')], ['Result', b.result], ['Post-sanitization destination', b.destination]]
        .map(function (r) { return '<tr><td class="k">' + esc(r[0]) + '</td>' + cell(r[1]) + '</tr>'; }).join('') + '</tbody></table>' +
      '<div class="nc-scroll"><table><thead><tr><th>Media (model, serial, bus, size)</th><th>Method</th><th>Technique and tool</th><th>The drive reported</th><th>Verification</th><th>Result</th></tr></thead><tbody>' +
      (drives || '<tr><td colspan="6">The device reported no drives.</td></tr>') + '</tbody></table></div>' +
      '<div class="nc-sig"><div>Validated by (name and signature)</div><div>Date</div></div>' +
      '<div class="nc-foot"><span>SHA-256 ' + esc(cert.hash) + '</span><span>' + esc(b.number) + '</span></div></div></body></html>';
  }
  window.nimCert = { words: words, read: read, doc: doc };
})();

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