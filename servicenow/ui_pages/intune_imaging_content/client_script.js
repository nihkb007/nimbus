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

/* Nimbus: content library (intune_imaging_content). Windows images, driver packs and files
   (scripts, images, provisioning packages, answer files). Files upload to ServiceNow first, then
   Publish hashes them and copies them to Azure; a file over 50 MB goes in 50 MB pieces (bigUpload).
   A script shows its own words (its synopsis and the settings it asks for); hashes and paths wait behind Details.
   Retire takes a version out of every picker (nothing is deleted); Bring Back puts it back.
   Data from the content API (IntuneImagingContent). */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var C = null, tab = 'windows', form = null, busy = false;
  var KIND = { script: 'Script', image: 'Image', ppkg: 'Provisioning package', unattend: 'Answer file', intunewin: 'Intune app (.intunewin)', office_xml: 'Office configuration (XML)', msi: 'Installer (MSI)', vpn_profile: 'Secure Client profile (XML)' };
  var KIND_OPTS = [['script', 'Script (PowerShell)'], ['image', 'Image (wallpaper, lock screen)'], ['ppkg', 'Provisioning package'], ['unattend', 'Answer file (unattend.xml)'],
    ['intunewin', 'Intune app (.intunewin)'], ['office_xml', 'Office configuration (XML)'], ['msi', 'Installer (MSI)'], ['vpn_profile', 'Secure Client profile (XML)']];
  // What each kind of file takes: the files the picker offers, and a plain hint.
  function fileAccept(kind) { return kind === 'script' ? '.ps1' : kind === 'intunewin' ? '.intunewin' : kind === 'msi' ? '.msi' : kind === 'office_xml' || kind === 'vpn_profile' ? '.xml,text/xml,application/xml' : ''; }
  function fileHint(kind) {
    if (kind === 'intunewin') return 'A .intunewin package made with Microsoft\'s Win32 Content Prep Tool, up to 2 GB. It is hashed (SHA-256) and copied to Azure; devices check the hash before they install it.';
    if (kind === 'msi') return 'A Windows Installer package (.msi), up to 500 MB, with its version below. It is hashed (SHA-256) and copied to Azure; devices check the hash before they install it.';
    if (kind === 'vpn_profile') return 'A Cisco Secure Client profile (.xml) whose root element is AnyConnectProfile, under 200 KB. It is checked when you upload it, and its contents are never shown in Nimbus.';
    if (kind === 'office_xml') return 'An Office Deployment Tool configuration file (.xml), under 20,000 characters. Pick the file or paste the XML below; it is checked before it is published.';
    if (kind === 'script') return 'A PowerShell script (.ps1), up to 200 MB. It is hashed (SHA-256) and copied to Azure; a device runs it as SYSTEM only when the file matches. Never put a password in a script; passwords go in Device Secrets.';
    return 'Up to 200 MB. It is hashed (SHA-256) and copied to Azure; devices check the hash before using it.';
  }
  function checkFile(kind, file) {
    if (kind === 'intunewin') return !/\.intunewin$/i.test(file.name) ? 'Pick a file that ends in .intunewin.' : file.size > 2 * 1073741824 ? 'Intune app packages up to 2 GB.' : '';
    if (kind === 'msi') return !/\.msi$/i.test(file.name) ? 'Pick a file that ends in .msi.' : file.size > 500 * 1048576 ? 'Installers up to 500 MB.' : '';
    if (kind === 'vpn_profile') return !/\.xml$/i.test(file.name) ? 'Pick a file that ends in .xml.' : file.size >= 204800 ? 'A Secure Client profile is under 200 KB.' : '';
    if (kind === 'office_xml' && !/\.xml$/i.test(file.name)) return 'Pick a file that ends in .xml.';
    if (kind === 'script' && !/\.ps1$/i.test(file.name)) return 'Pick a PowerShell script, a file that ends in .ps1.';
    return file.size > 200 * 1048576 ? 'Files up to 200 MB.' : '';
  }
  function kindChanged() {
    var k = val('uKind'), f = $('uFile'), w = $('uPasteWrap');
    if (f) { if (fileAccept(k)) f.setAttribute('accept', fileAccept(k)); else f.removeAttribute('accept'); }
    if ($('uHint')) $('uHint').textContent = fileHint(k);
    if (w) w.style.display = k === 'office_xml' ? '' : 'none';
    if ($('uVerWrap')) $('uVerWrap').style.display = k === 'msi' ? '' : 'none';
  }
  function xmlCheck() {
    var x = $('uXml'), m = $('uXmlMsg');
    if (!x || !m) return;
    var has = !!x.value.replace(/\s+/g, ''), why = has ? window.nimOfficeXmlProblem(x.value) : '';
    m.textContent = why || (has ? 'Looks right: an Office Deployment Tool configuration, ' + x.value.length.toLocaleString() + ' characters.' : 'Checked as you type. Leave it empty when you pick a file.');
    m.style.color = why ? 'var(--fg-red)' : '';
  }
  var WSTATE = { 'new': ['badge-info', 'New'], testing: ['badge-warning', 'Testing'], approved: ['badge-success', 'Approved'], retired: ['badge-neutral', 'Retired'] };
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function day(iso) { var d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); }
  function mb(n) { return n ? (n < 1048576 ? Math.ceil(n / 1024) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(1) + ' GB') : ''; }
  function note(kind, text) { $('clNote').innerHTML = text ? '<div class="nim-msg ' + kind + '">' + esc(text) + '</div>' : ''; }
  function winLabel(r) { return r === 'W11' ? 'Every Windows 11 release' : r === 'W10' ? 'Every Windows 10 release' : /^W10 /i.test(r) ? 'Windows 10 ' + r.slice(4) : 'Windows 11 ' + r; }
  function clock(iso) { var d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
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
  function used(n) { return n ? n + ' task sequence version' + (n === 1 ? '' : 's') : '<span class="nim-small" style="margin:0">Not used</span>'; }
  function input(id, label, value, opts) {
    opts = opts || {};
    if (opts.select) return '<div class="nim-f' + (opts.wide ? ' wide' : '') + '"><label class="nim-lbl" for="' + id + '">' + esc(label) + '</label><select class="nim-in" id="' + id + '">' +
      opts.select.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(value) === String(o[0]) ? ' selected="selected"' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>' + (opts.hint ? '<p class="nim-hint">' + esc(opts.hint) + '</p>' : '') + '</div>';
    return '<div class="nim-f' + (opts.wide ? ' wide' : '') + '"><label class="nim-lbl" for="' + id + '">' + esc(label) + '</label><input class="nim-in' + (opts.mono ? ' nim-mono' : '') + '" id="' + id + '" type="' + (opts.type || 'text') + '" value="' + esc(value || '') + '"' +
      (opts.ph ? ' placeholder="' + esc(opts.ph) + '"' : '') + '/>' + (opts.hint ? '<p class="nim-hint">' + esc(opts.hint) + '</p>' : '') + '</div>';
  }
  function val(id) { var el = $(id); return el ? String(el.value || '').trim() : ''; }

  // ---------- tabs ----------
  function tabs() {
    var n = { windows: C.windows.length, drivers: C.drivers.length, files: C.files.length };
    $('clTabs').innerHTML = [['windows', 'Windows Images'], ['drivers', 'Driver Packs'], ['files', 'Scripts and Files']].map(function (t) {
      return '<button type="button" class="btn ' + (tab === t[0] ? 'btn-primary' : 'btn-secondary') + ' btn-sm" data-tab="' + t[0] + '">' + t[1] + ' (' + n[t[0]] + ')</button>';
    }).join('') + '<span style="margin-left:auto" class="cl-acts">' + (tab === 'windows' ? '<button type="button" class="btn btn-primary btn-sm" data-sync="1">Check Microsoft for New Builds</button><button type="button" class="btn btn-secondary btn-sm" data-add="1">Add One by Hand</button>' :
      '<button type="button" class="btn btn-primary btn-sm" data-add="1">' + (tab === 'drivers' ? 'Add One by Hand' : '+ Upload a File') + '</button>') + '</span>';
  }
  function windowsTable() {
    if (!C.windows.length) return '<div class="card-body"><div class="nim-empty">No Windows images yet. Press Check Microsoft for new builds: Nimbus reads Microsoft\'s own catalog and adds each Enterprise build with its download link and hash. A build starts as New; devices get it only after a Nimbus admin approves it.</div></div>';
    return pinnedBanner() + winBanner() + imagesPanel() + '<div style="overflow-x:auto"><table class="data-table"><thead><tr><th>Windows Image</th><th>Build</th><th>State</th><th>Source</th><th>Used By</th><th></th></tr></thead><tbody>' +
      C.windows.map(function (w) {
        var st = WSTATE[w.status] || ['badge-info', w.status];
        return '<tr><td><b>' + esc(winLabel(w.release) + ' ' + (w.edition || 'Enterprise')) + '</b><div class="nim-small">' + esc([w.language, w.imageName, w.supportEnd ? 'support ends ' + w.supportEnd : ''].filter(Boolean).join(', ')) + '</div></td>' +
          '<td class="nim-mono">' + esc(w.build) + '</td><td><span class="badge ' + st[0] + '">' + esc(st[1]) + '</span></td><td>' + source(w) + '</td><td>' + used(w.usedBy) + '</td>' +
          '<td><div class="cl-acts">' + (C.canApprove && (w.status === 'new' || w.status === 'testing') ? '<button class="btn btn-primary btn-sm" type="button" data-use-win="' + esc(w.id) + '">Use for New Images</button>' : '') +
          (w.status === 'new' ? '<button class="btn btn-secondary btn-sm" type="button" data-try-win="' + esc(w.id) + '">Try in the Lab</button>' : '') +
          '<button class="btn btn-secondary btn-sm" type="button" data-edit-win="' + esc(w.id) + '">Edit</button></div></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  // Where a build comes from: OSDCloud's catalog (first), Microsoft's Media Creation Tool catalog (the backup), a build added
  // by hand, or an image Nimbus Server brought up to date. Every catalog build is Microsoft's own download, checked with its hash.
  function source(w) {
    if (w.source !== 'nimbus') {
      var c = String(w.catalog || ''), osd = /^OSDCloud/i.test(c), ms = /^Microsoft/i.test(c), hand = /^Added by hand/i.test(c), m = /\(([^)]*)\)/.exec(c);
      var lbl = osd ? 'OSDCloud' : ms ? 'Microsoft (backup)' : hand ? 'Added by Hand' : 'Microsoft';
      var sub = [osd && m ? m[1] : ms ? 'Media Creation Tool catalog' : '', 'checked with ' + (w.sha256 ? 'SHA-256' : 'SHA-1')].filter(Boolean).join(', ');
      return '<span title="' + esc(c || 'Not recorded') + '">' + esc(lbl) + '</span><div class="nim-small">' + esc(sub.charAt(0).toUpperCase() + sub.slice(1)) + '</div>';
    }
    var n = (w.updates || []).length;
    return '<span class="badge badge-success">Up to Date</span><div class="nim-small">Nimbus image' + (n ? ', ' + n + ' update' + (n === 1 ? '' : 's') : '') + (w.size ? ', ' + mb(w.size) : '') + '</div>';
  }
  // Updated images: Nimbus Server adds the newest monthly updates to Microsoft's build of each release, once a month by itself
  // or now with Build Updated Image. The result arrives as a New build in the table below.
  var ISTATE = { requested: ['badge-info', 'Asked'], building: ['badge-info', 'Building'], available: ['badge-success', 'Built'], failed: ['badge-warning', 'Failed'] };
  function imagesPanel() {
    var I = C.images;
    if (!I || !I.releases.length) return '';
    var head = I.monthly ? 'Each month, the day after Patch Tuesday, Nimbus Server builds an up to date image of every release in use, so devices install Windows with the month\'s updates already in it. Next: ' + day(I.next + 'T12:00:00') + '.' :
      'Monthly updated images are off: devices install Microsoft\'s download, and Intune brings Windows up to date after the device joins.';
    return '<div class="card-body" style="padding-bottom:0"><div class="nim-lbl" style="margin-bottom:6px">Updated Images</div><p class="nim-hint" style="margin:0 0 10px">' + esc(head) +
      ' A build takes an hour or more and arrives below as New; Microsoft\'s download stays the fallback.</p>' +
      (I.serverProblem ? '<div class="nim-msg warn" style="margin-bottom:10px">' + esc('Nimbus Server cannot be asked yet: ' + I.serverProblem) + '</div>' : '') +
      I.releases.map(function (r) {
        var l = r.last, s = l ? ISTATE[l.state] || ['badge-neutral', l.state] : null, open = l && (l.state === 'requested' || l.state === 'building');
        return '<div class="cl-img"><b>' + esc(winLabel(r.release)) + '</b>' + (r.inUse ? '' : '<span class="badge badge-neutral">Not Used</span>') +
          (l ? '<span class="badge ' + s[0] + '">' + esc(s[1]) + '</span><span class="nim-small" style="margin:0">' + esc((l.message || '') + ' (' + day(l.at) + ' ' + clock(l.at) + ')') + '</span>' :
            '<span class="nim-small" style="margin:0">No updated image yet.</span>') +
          '<button class="btn btn-secondary btn-sm" type="button" data-build-img="' + esc(r.release) + '"' + (open || I.serverProblem ? ' disabled="disabled"' : '') + '>' + (open ? 'Building...' : 'Build Updated Image') + '</button></div>';
      }).join('') + '</div>';
  }
  // Task sequence versions pinned to an exact build that is now retired: they cannot start, and nothing changes them by itself.
  function pinnedBanner() {
    if (!C.pinnedRetiredText) return '';
    return '<div class="card-body" style="padding-bottom:0"><div class="nim-msg err" role="alert">' + esc(C.pinnedRetiredText + ' They cannot start until each one uses its release\'s latest approved build or a newer build.') + '</div></div>';
  }
  // Builds map themselves when automatic approval is on; a new build that waits for a person is one click from use, or the lab.
  function winBanner() {
    var fresh = C.windows.filter(function (w) { return w.status === 'new'; }).length, s = C.windowsSync || {};
    var when = s.at ? 'Nimbus checks OSDCloud\'s catalog every morning, with Microsoft\'s as the backup; the last check was ' + day(s.at) + ' at ' + clock(s.at) + '.' : 'Nimbus checks OSDCloud\'s catalog every morning, with Microsoft\'s as the backup.';
    var fam = [];
    if (s.sources) for (var k in s.sources) if (s.sources.hasOwnProperty(k)) fam.push((k === 'W10' ? 'Windows 10' : k === 'W11' ? 'Windows 11' : k) + ' from ' + (/^OSDCloud/i.test(s.sources[k]) ? s.sources[k] : 'Microsoft (backup)'));
    var auto = C.autoApprove ? 'A newer build of a release in use is approved when it arrives, and older builds of that release are retired, so no device installs an old image.' :
      'Automatic approval is off in Settings, so an admin approves each new build.';
    var last = (s.mapped || []).filter(function (x) { return x.at === s.mapped[0].at; }).map(function (x) { return x.text; });
    return '<div class="card-body" style="padding-bottom:0"><p class="nim-hint" style="margin:0">' + (fresh ? '<b>' + fresh + ' new build' + (fresh === 1 ? '' : 's') + ' waiting.</b> Use ' + (fresh === 1 ? 'it' : 'one') + ' for new images, or try it in the lab first. ' : '') +
      esc(when + (fam.length ? ' Last answer: ' + fam.join(', ') + '.' : '') + ' ' + auto) + '</p>' +
      (last.length ? '<p class="nim-hint" style="margin:6px 0 0">' + esc('Last automatic change, ' + day(s.mapped[0].at) + ': ' + last.join('; ') + '.') + '</p>' : '') + '</div>';
  }
  // Models with no driver pack yet that Nimbus Server was asked about (Dell: it finds the pack in Dell's catalog).
  function asksList() {
    var ST = { waiting: ['badge-info', 'Finding It'], none: ['badge-neutral', 'None Published'], failed: ['badge-warning', 'Failed'] };
    var a = (C.driverAsks || []).filter(function (x) { return ST[x.state]; });
    if (!a.length) return '';
    return '<div class="card-body"><div class="nim-lbl" style="margin-bottom:8px">Asked of Nimbus Server</div>' + a.map(function (x) {
      var s = ST[x.state];
      return '<div class="nim-row" style="gap:10px;margin-bottom:6px;align-items:baseline"><span class="badge ' + s[0] + '">' + s[1] + '</span><b>' + esc((String(x.model || '').toLowerCase().indexOf(String(x.maker || '').toLowerCase() + ' ') === 0 ? '' : x.maker + ' ') + x.model + (x.sku ? ' (' + x.sku + ')' : '') + ', ' + x.os) + '</b>' +
        '<span class="nim-small" style="margin:0">' + esc(x.message + (x.at ? ' (' + day(x.at) + ' ' + clock(x.at) + ')' : '')) + '</span></div>';
    }).join('') + '</div>';
  }
  function driversTable() {
    if (!C.drivers.length) return '<div class="card-body"><div class="nim-empty">No driver packs yet, and none need adding. Lenovo packs come from Lenovo\'s own catalog the first time a model images, matched to its Windows release. Dell packs come from Nimbus Server the first time a model images: it finds the pack in Dell\'s catalog, checks Dell\'s hash and adds it here. Add one by hand only for a special case.</div></div>' + asksList();
    return asksList() + '<div style="overflow-x:auto"><table class="data-table"><thead><tr><th>Driver Pack</th><th>Models</th><th>Windows</th><th>Format</th><th>State</th><th></th></tr></thead><tbody>' +
      C.drivers.map(function (d) {
        return '<tr><td><b>' + esc(d.name) + '</b><div class="nim-small">' + esc(d.manufacturer) + '</div></td><td>' + esc(d.products) + '</td><td>' + esc(d.release ? winLabel(d.release) : 'Any') + '</td>' +
          '<td>' + esc(d.format.toUpperCase()) + (d.extractIn === 'windows' ? '<div class="nim-small">Unpacked in Windows</div>' : '') + '</td><td><span class="badge ' + (d.active ? 'badge-success' : 'badge-neutral') + '">' + (d.active ? 'Active' : 'Off') + '</span></td>' +
          '<td><button class="btn btn-secondary btn-sm" type="button" data-edit-drv="' + esc(d.id) + '">Edit</button></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  // Scripts and files: each version on one calm row (its name, version, what it does, what a script asks for, when it was
  // published and where it is used); the technical details (file, size, SHA-256, where it is stored) wait behind Details.
  // Retired versions sit under Retired, out of every picker, with Bring Back.
  var open = {}, showRetired = false;
  function askWords(a) {
    var k = a.kind === 'switch' ? 'yes or no' : a.kind === 'number' ? 'a number' : a.kind === 'choice' ? 'pick one of ' + a.choices : '';
    return a.label + (k || a.required ? ' (' + [k, a.required ? 'required' : ''].filter(Boolean).join(', ') + ')' : '');
  }
  function fileRow(f, gone) {
    var a = f.about || null, what = a && a.synopsis ? a.synopsis : f.notes, asks = '';
    if (a && a.problem) asks = '<p class="cl-asks">' + esc(a.problem) + '</p>';
    else if (a) asks = '<p class="cl-asks">' + (a.asks.length ? '<b>Asks for</b> ' + esc(a.asks.map(askWords).join(', ')) + '.' : 'Asks for nothing; it runs as it is.') +
      (a.skipped && a.skipped.length ? ' ' + esc('Not asked: ' + a.skipped.join(', ') + '.') : '') + '</p>';
    var when = f.published ? 'Published ' + day(f.updated) : f.upload ? 'Copy stopped at ' + f.upload.copied + ' of ' + f.upload.total : f.file ? 'Not published yet' : 'Waiting for the upload';
    var acts = gone ? '<button class="btn btn-secondary btn-sm" type="button" data-restore="' + esc(f.id) + '">Bring Back</button>' :
      (f.useOlder ? '<button class="btn btn-primary btn-sm" type="button" data-usein="' + esc(f.id) + '">Use in Sequences</button>' : '') +
      (f.published ? '<button class="btn btn-secondary btn-sm" type="button" data-newver="' + esc(f.id) + '">New Version</button>' :
        '<button class="btn btn-primary btn-sm" type="button" data-upload="' + esc(f.id) + '">' + (f.upload ? 'Continue' : 'Upload') + '</button>') +
      (f.usedBy ? '' : '<button class="btn btn-secondary btn-sm" type="button" data-retire="' + esc(f.id) + '">Retire</button>');
    var det = open[f.id] ? '<dl class="cl-det">' + [['File', f.file || 'Not uploaded'], ['Size', mb(f.size) || '-'], ['SHA-256', f.sha256 || 'Made when it is published'], ['Stored at', f.path || 'Not in Azure yet'],
      ['Read by Nimbus Server', inspectWords(f.inspect)], ['Uploaded by', f.by || '-'], ['Notes', a && a.synopsis && f.notes ? f.notes : '']].filter(function (x) { return x[1]; }).map(function (x) {
      return '<dt>' + esc(x[0]) + '</dt><dd' + (x[0] === 'SHA-256' || x[0] === 'Stored at' ? ' class="cl-hash"' : '') + '>' + esc(x[1]) + '</dd>';
    }).join('') + '</dl>' : '';
    return '<div class="cl-it' + (gone ? ' gone' : '') + '"><div class="cl-main"><div class="cl-name"><b>' + esc(f.name) + '</b><span class="badge badge-neutral">Version ' + esc(f.version) + '</span>' +
      (f.productVersion ? '<span class="badge badge-info">' + esc(f.productVersion) + '</span>' : '') + '</div>' +
      '<p class="cl-what">' + esc(what || (f.kind === 'script' && f.published ? 'The script has no description of its own.' : 'No description.')) + '</p>' + asks +
      '<p class="cl-meta">' + esc(KIND[f.kind] || f.kind) + ' <span aria-hidden="true">&#183;</span> ' + (f.published || gone ? esc(when) : '<span class="badge badge-warning">' + esc(when) + '</span>') +
      ' <span aria-hidden="true">&#183;</span> ' + (gone ? 'Retired' : f.usedBy ? 'In ' + used(f.usedBy) : 'Not in a task sequence') + '</p>' +
      (f.useOlder && !gone ? '<p class="cl-use-hint">' + esc(f.useOlder === 1 ? '1 task sequence uses an older version. Use in Sequences moves it to this one.' : f.useOlder + ' task sequences use an older version. Use in Sequences moves them to this one.') + '</p>' : '') + '</div>' +
      '<div class="cl-acts cl-rowacts">' + acts + '<button class="btn btn-secondary btn-sm" type="button" data-det="' + esc(f.id) + '" aria-expanded="' + !!open[f.id] + '">Details</button></div>' + det + '</div>';
  }
  // What Nimbus Server found when it read the file (Details).
  function inspectWords(ins) {
    if (!ins) return '';
    if (ins.state === 'waiting') return 'Asked ' + day(ins.requestedAt) + '; waiting for the answer';
    if (ins.state !== 'done' || !ins.result) return ins.message || 'It could not read the file';
    var x = ins.result, sig = x.signature || {};
    return [x.productVersion ? 'Version ' + x.productVersion : '', sig.signer ? 'signed by ' + sig.signer + (sig.status ? ' (' + sig.status + ')' : '') : 'not signed', day(ins.finishedAt)].filter(Boolean).join(', ');
  }
  function filesTable() {
    var gone = (C.retired || []).filter(function (f) { return f.kind !== 'step'; });
    var h = howTo() + (C.files.length ? '<div class="cl-list">' + C.files.map(function (f) { return fileRow(f, false); }).join('') + '</div>' :
      '<div class="card-body"><div class="nim-empty">No files yet. Upload a script, the wallpaper and lock screen images, the Entra enrollment package, an answer file, an Intune app or an Office configuration. Each upload is a new version; steps pick the version they use.</div></div>');
    if (gone.length) {
      h += '<div class="cl-retired"><button class="btn btn-secondary btn-sm" type="button" data-showret="1" aria-expanded="' + showRetired + '">' + (showRetired ? 'Hide' : 'Show') + ' Retired (' + gone.length + ')</button>' +
        '<span class="nim-small" style="margin:0">Retired files are out of every picker. Nothing was deleted.</span></div>' + (showRetired ? '<div class="cl-list">' + gone.map(function (f) { return fileRow(f, true); }).join('') + '</div>' : '');
    }
    return h;
  }
  function setState(id, how) {
    busy = true;
    api('POST', '/content/items/' + encodeURIComponent(id) + '/' + how).then(function (r) {
      if (r.status !== 200) return fail(r);
      var it = r.json && r.json.item;
      done(it ? it.name + ' version ' + it.version + (how === 'retire' ? ' is retired. It is out of every picker; Bring Back, under Retired, puts it back.' : ' is back in the library.') : 'Done.');
    });
  }

  // ---------- forms ----------
  function winForm(w) {
    w = w || { status: 'new', edition: 'Enterprise', language: 'en-US' };
    var st = [['new', 'New'], ['testing', 'Testing (lab VMs only)']];
    if (C.canApprove) st.push(['approved', 'Approved (devices get it)'], ['retired', 'Retired']);
    // A Nimbus image's file, build and hash come from Nimbus Server; only its state and support date change here.
    if (w.source === 'nimbus') {
      var ups = (w.updates || []).map(function (u) { return u.kb + (u.title ? ': ' + u.title : ''); });
      return '<div class="cl-form" data-form="win" data-id="' + esc(w.id) + '">' +
        '<div class="nim-f wide"><label class="nim-lbl">Updated Image</label><b>' + esc(w.name) + '</b><p class="nim-hint">' + esc(w.notes || '') + '</p></div>' +
        '<div class="nim-f"><label class="nim-lbl">Build</label><span class="nim-mono">' + esc(w.build) + '</span></div><div class="nim-f"><label class="nim-lbl">Size</label>' + esc(mb(w.size)) + '</div>' +
        '<div class="nim-f"><label class="nim-lbl">SHA-256</label><span class="cl-hash">' + esc(w.sha256) + '</span></div>' +
        input('fStatus', 'State', w.status, { select: st }) + input('fEnd', 'Support ends', w.supportEnd, { type: 'date' }) +
        (ups.length ? '<div class="nim-f wide"><label class="nim-lbl">Updates Included</label><p class="nim-hint" style="margin:0">' + esc(ups.join('. ')) + '</p></div>' : '') +
        '<div class="cl-acts wide"><button class="btn btn-primary btn-sm" type="button" data-save="win">Save</button><button class="btn btn-secondary btn-sm" type="button" data-cancel="1">Cancel</button></div></div>';
    }
    return '<div class="cl-form" data-form="win" data-id="' + esc(w.id || '') + '">' +
      input('fRel', 'Release', w.release, { ph: '25H2, or W10 22H2', hint: 'Windows 10 releases start with W10.' }) + input('fBuild', 'Build', w.build, { ph: '26200.6584', mono: true }) +
      input('fEd', 'Edition', w.edition) + input('fLang', 'Language', w.language) + input('fImg', 'Image name inside the ESD', w.imageName, { ph: 'Windows 11 Enterprise' }) +
      input('fStatus', 'State', w.status, { select: st }) + input('fUrl', 'Download link (ESD)', w.url, { wide: true, mono: true, hint: 'From Microsoft\'s products.xml. http is allowed only on Microsoft\'s ESD hosts; the hash below is what makes it safe.' }) +
      input('fSha1', 'SHA-1', w.sha1, { mono: true }) + input('fSha256', 'SHA-256', w.sha256, { mono: true, hint: '25H2 and later publish SHA-256; earlier releases SHA-1.' }) + input('fEnd', 'Support ends', w.supportEnd, { type: 'date' }) +
      '<div class="cl-acts wide"><button class="btn btn-primary btn-sm" type="button" data-save="win">Save</button><button class="btn btn-secondary btn-sm" type="button" data-cancel="1">Cancel</button></div></div>';
  }
  function drvForm(d) {
    d = d || { format: 'cab', extractIn: 'winpe', active: true };
    return '<div class="cl-form" data-form="drv" data-id="' + esc(d.id || '') + '">' +
      input('dName', 'Name', d.name, { ph: 'ThinkPad T14 Gen 5' }) + input('dMaker', 'Manufacturer', d.manufacturer, { select: [['Lenovo', 'Lenovo'], ['Dell', 'Dell'], ['HP', 'HP'], ['Microsoft', 'Microsoft']] }) +
      input('dModels', 'Model codes (comma separated)', d.products, { ph: '21ML, 21MM', hint: 'Lenovo machine types or Dell system SKUs, as the device reports them.' }) +
      input('dRel', 'Windows Release', d.release, { ph: 'W11', hint: 'W11 or W10 for every release of Windows 11 or 10, one release such as 25H2, or empty for any.' }) + input('dFmt', 'Format', d.format, { select: [['cab', 'CAB'], ['zip', 'ZIP'], ['exe', 'OEM Installer (exe)'], ['msi', 'Windows Installer (msi, Surface)']] }) +
      input('dIn', 'Unpack', d.extractIn, { select: [['winpe', 'In the boot image'], ['windows', 'In Windows at First Boot']] }) +
      input('dUrl', 'Download link (https)', d.url, { wide: true, mono: true }) + input('dSha', 'SHA-256', d.sha256, { mono: true }) + input('dArgs', 'Extract arguments (exe only)', d.extractArgs, { mono: true, ph: '/s /e={dir}' }) +
      input('dAct', 'Active', d.active ? 'yes' : 'no', { select: [['yes', 'Active'], ['no', 'Off']] }) +
      '<div class="cl-acts wide"><button class="btn btn-primary btn-sm" type="button" data-save="drv">Save</button><button class="btn btn-secondary btn-sm" type="button" data-cancel="1">Cancel</button></div></div>';
  }
  function fileForm(f) {
    f = f || {};
    var kind = f.kind || 'script', acc = fileAccept(kind);
    return '<div class="cl-form" data-form="file" data-id="' + esc(f.id || '') + '" data-kind="' + esc(kind) + '">' +
      (f.id ? '<div class="nim-f"><label class="nim-lbl">File</label><b>' + esc(f.name) + ' v' + esc(f.version) + '</b></div>' :
        input('uKind', 'Kind', kind, { select: KIND_OPTS }) +
        input('uName', 'Name', f.name, { ph: 'Company wallpaper' }) + input('uNotes', 'Notes', f.notes)) +
      (f.id ? '' : '<div class="nim-f" id="uVerWrap"' + (kind === 'msi' ? '' : ' style="display:none"') + '><label class="nim-lbl" for="uVer">Version</label><input class="nim-in nim-mono" id="uVer" maxlength="40" placeholder="5.1.18.314"/>' +
        '<p class="nim-hint">The installer\'s own version (its ProductVersion). Steps check that the installers they pair are the same version.</p></div>') +
      '<div class="nim-f wide"><label class="nim-lbl" for="uFile">File</label><input class="nim-in" id="uFile" type="file"' + (acc ? ' accept="' + esc(acc) + '"' : '') + '/><p class="nim-hint" id="uHint">' + esc(fileHint(kind)) + '</p></div>' +
      '<div class="nim-f wide" id="uPasteWrap"' + (kind === 'office_xml' ? '' : ' style="display:none"') + '><label class="nim-lbl" for="uXml">Or paste the XML</label>' +
      '<textarea class="nim-in nim-mono" id="uXml" rows="8" spellcheck="false" placeholder="' + esc('<Configuration>\n  <Add OfficeClientEdition="64" Channel="MonthlyEnterprise">\n    <Product ID="O365ProPlusRetail">') + '"></textarea>' +
      '<p class="nim-hint" id="uXmlMsg">Checked as you type. Leave it empty when you pick a file.</p></div>' +
      (f.upload ? '<div class="nim-f wide"><div class="nim-msg info">' + esc('The upload of ' + f.upload.file + ' (' + mb(f.upload.size) + ') stopped while it was being copied to Azure, at ' + f.upload.copied + ' of ' + f.upload.total +
        '. Continue finishes it. Picking the file again starts over.') + '</div></div>' : '') +
      '<div class="wide" id="uProg" style="display:none"></div>' +
      '<div class="cl-acts wide">' + (f.upload ? '<button class="btn btn-primary btn-sm" type="button" data-resume="' + esc(f.id) + '">Continue</button>' : '') +
      '<button class="btn ' + (f.upload ? 'btn-secondary' : 'btn-primary') + ' btn-sm" type="button" data-save="file">Upload and Publish</button><button class="btn btn-secondary btn-sm" type="button" data-cancel="1">Cancel</button></div></div>';
  }

  // ---------- Use in Sequences ----------
  // A new version of a file goes into every task sequence whose current version uses an older one: each ticked task sequence
  // gets a new version with it, submitted for approval (never approved here). An installer is read by Nimbus Server first
  // (its version and signer); a Secure Client step takes the installer's version.
  var use = null;
  function howTo() {
    return '<div class="cl-howto"><div class="cl-howto-t">Run your own script</div><ol class="cl-howto-l">' +
      '<li><b>Start in the Step Library.</b> <a class="nim-link" href="intune_imaging_steps.do">Run Your Own Script</a> uploads the .ps1, publishes it and turns its settings into plain questions. Uploading it here works too (Kind: Script).</li>' +
      '<li><b>Add it to a task sequence.</b> In the sequence, press Add a Step and pick Run a company script. It runs as SYSTEM, checked against its SHA-256 first, so a changed file never runs.</li>' +
      '<li><b>Keep passwords out.</b> Never put a password in a script; passwords go in Device Secrets.</li></ol></div>' +
      '<div class="cl-howto"><div class="cl-howto-t">Update Cisco Secure Client</div><ol class="cl-howto-l">' +
      '<li><b>Upload the new version.</b> Press New Version on the VPN installer (and on the Start Before Login module, if your task sequences use it) or on the profile, and upload the new file.</li>' +
      '<li><b>Press Use in Sequences.</b> Nimbus Server reads the installer\'s version and signer. Each task sequence you tick gets a new version that uses the new file, submitted for approval.</li>' +
      '<li><b>Approve.</b> A Nimbus admin approves each new version on its task sequence. The next image uses it.</li></ol>' +
      '<p class="cl-howto-n">The BitLocker script, the wallpapers and the ConfigMgr client update the same way.</p></div>';
  }
  function useOpen(id) {
    var f = find(C.files, id);
    if (!f) return;
    clearTimeout(useLoad.t);
    use = { id: id, name: f.name, version: f.version, kind: f.kind, item: null, list: null, pick: {}, submit: true, error: '', asking: false, askError: '', polls: 0 };
    form = null;
    note('', '');
    render();
    var fe = $('clForm');
    if (fe && fe.scrollIntoView && fe.getBoundingClientRect().top < 0) fe.scrollIntoView({ block: 'start', behavior: 'smooth' });
    useLoad(true);
  }
  function useClose() { clearTimeout(useLoad.t); use = null; render(); }
  function useLoad(first) {
    var u = use;
    api('GET', '/content/items/' + encodeURIComponent(u.id) + '/use').then(function (r) {
      if (use !== u) return;
      if (r.status !== 200 || !r.json) { u.error = r.error || 'The task sequences could not be read.'; render(); return; }
      var fresh = !u.list;
      u.item = r.json.item || {};
      u.list = r.json.sequences || [];
      u.list.forEach(function (s) { if (fresh || u.pick[s.id] === undefined) u.pick[s.id] = !s.blocked; });
      var ins = u.item.inspect;
      // The first time an installer is opened here, Nimbus Server is asked to read it; the page then waits for the answer.
      if (first && u.kind === 'msi' && !ins) { render(); useInspect(); return; }
      clearTimeout(useLoad.t);
      if (ins && ins.state === 'waiting' && u.polls < 120) { u.polls++; useLoad.t = setTimeout(function () { if (use === u && !busy) useLoad(false); }, 5000); }
      render();
    });
  }
  function useInspect() {
    var u = use;
    u.asking = true;
    u.askError = '';
    render();
    api('POST', '/content/items/' + encodeURIComponent(u.id) + '/inspect').then(function (r) {
      if (use !== u) return;
      u.asking = false;
      if (r.status !== 200) { u.askError = r.error || 'Nimbus Server could not be asked.'; render(); return; }
      u.polls = 0;
      useLoad(false);
    });
  }
  function inspectBox(u) {
    var ins = u.item && u.item.inspect, typed = u.item && u.item.productVersion ? u.item.productVersion : '';
    if (u.askError) return '<div class="nim-msg warn">' + esc(u.askError + ' The version typed in at upload (' + (typed || 'none') + ') is used until Nimbus Server reads the file.') +
      ' <button class="btn btn-secondary btn-sm" type="button" data-useinspect="1">Ask Again</button></div>';
    if (u.asking || (ins && ins.state === 'waiting')) return '<div class="nim-msg info" role="status">' + esc('Nimbus Server is reading the installer. Its version and signer show here in a minute or two. ' +
      'You do not have to wait: until then the version typed in at upload (' + (typed || 'none') + ') is used.') + '</div>';
    if (!ins) return '<div class="nim-msg info">' + esc('Nimbus Server has not read this installer yet.') + ' <button class="btn btn-secondary btn-sm" type="button" data-useinspect="1">Read the Installer</button></div>';
    if (ins.state !== 'done' || !ins.result) return '<div class="nim-msg warn">' + esc((ins.message || 'Nimbus Server could not read the installer.') + ' The version typed in at upload (' + (typed || 'none') + ') is used.') +
      ' <button class="btn btn-secondary btn-sm" type="button" data-useinspect="1">Ask Again</button></div>';
    var x = ins.result, sig = x.signature || {}, good = /^valid$/i.test(sig.status || '');
    var rows = [['Version', x.productVersion || 'Not in the file'], ['Product', [x.productName, x.manufacturer].filter(Boolean).join(', ')],
      ['Signed by', sig.signer ? sig.signer + (sig.status ? ' (' + sig.status + ')' : '') : 'Not signed'], ['Read', ins.finishedAt ? day(ins.finishedAt) + ', ' + clock(ins.finishedAt) : '']];
    return '<div class="cl-insp' + (good ? '' : ' bad') + '"><div class="cl-insp-t">' + (good ? 'Checked by Nimbus Server' : 'Check this installer before you use it') + '</div><dl class="cl-insp-d">' +
      rows.filter(function (r) { return r[1]; }).map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd' + (r[0] === 'Version' ? ' class="nim-mono"' : '') + '>' + esc(r[1]) + '</dd>'; }).join('') + '</dl>' +
      (good ? '' : '<p class="cl-insp-n">' + esc('Its signature is ' + (sig.status ? sig.status.toLowerCase() : 'missing') + '. Make sure the file came from the maker before you put it in a task sequence.') + '</p>') +
      (ins.typedVersion ? '<p class="cl-insp-n">' + esc('The version typed in at upload was ' + ins.typedVersion + '. Nimbus uses the file\'s own version, ' + x.productVersion + '.') + '</p>' : '') + '</div>';
  }
  function useRow(u, s) {
    var off = !!s.blocked, on = !off && u.pick[s.id];
    return '<label class="cl-use-row' + (off ? ' off' : '') + '"><input type="checkbox" data-usepick="' + esc(s.id) + '"' + (on ? ' checked="checked"' : '') + (off ? ' disabled="disabled"' : '') + '/>' +
      '<span class="cl-use-main"><span class="cl-use-name"><b>' + esc(s.name) + '</b>' + (s.lab ? '<span class="badge badge-info">Lab</span>' : '') +
      (s.active ? '' : '<span class="badge badge-neutral">Turned off</span>') + '</span>' +
      '<span class="cl-use-cur">' + esc('Current version v' + s.currentVersion + ' uses ' + s.usesText + ' of this file.') + '</span>' +
      (off ? '<span class="cl-use-why">' + esc(s.blocked) + '</span>' : '<span class="cl-use-ch">' + (s.changes || []).map(esc).join('<br/>') + '</span>') + '</span></label>';
  }
  function usePicked() { return use && use.list ? use.list.filter(function (s) { return !s.blocked && use.pick[s.id]; }) : []; }
  function useHtml() {
    var u = use, n = usePicked().length;
    var h = '<div class="cl-use" data-form="use"><div class="cl-use-head"><h2 class="cl-use-title">' + esc('Use ' + u.name + ' v' + u.version + ' in Task Sequences') + '</h2>' +
      '<p class="nim-hint">Each task sequence you tick gets a new version with this file in place of the older one. A Nimbus admin approves each new version before any device uses it.</p></div>';
    var close = '<button class="btn btn-secondary btn-sm" type="button" data-useclose="1">Close</button>';
    if (u.error) return h + '<div class="nim-msg err">' + esc(u.error) + '</div><div class="cl-acts">' + close + '</div></div>';
    if (!u.list) return h + '<div class="nim-empty">Reading the task sequences...</div></div>';
    if (u.kind === 'msi') h += inspectBox(u);
    if (!u.list.length) return h + '<div class="nim-empty">No task sequence\'s current version uses an older version of this file, so there is nothing to change.</div><div class="cl-acts">' + close + '</div></div>';
    h += '<div class="cl-use-list">' + u.list.map(function (s) { return useRow(u, s); }).join('') + '</div>' +
      '<label class="cl-use-sub"><input type="checkbox" id="useSubmit"' + (u.submit ? ' checked="checked"' : '') + '/><span>Submit each new version for approval<span class="nim-hint">Untick to keep them as Draft, check them on the task sequence page, and submit them there.</span></span></label>';
    return h + '<div class="cl-acts"><button class="btn btn-primary btn-sm" type="button" data-usego="1"' + (n && !busy ? '' : ' disabled="disabled"') + '>' +
      (busy ? 'Making New Versions...' : n === 1 ? 'Make 1 New Version' : 'Make ' + n + ' New Versions') + '</button>' + close + '</div></div>';
  }
  function useGo() {
    var u = use, picked = usePicked();
    if (!picked.length) return;
    busy = true;
    render();
    api('POST', '/content/items/' + encodeURIComponent(u.id) + '/use', { sequences: picked.map(function (s) { return s.id; }), submit: u.submit }).then(function (r) {
      busy = false;
      if (use !== u) return;
      if (r.status !== 200 || !r.json) { fail(r); render(); return; }
      var res = r.json.results || [], made = res.filter(function (x) { return x.made; }), skip = res.filter(function (x) { return !x.made; });
      var link = function (x) { return '<a href="intune_imaging_sequence.do?id=' + encodeURIComponent(x.id) + '">' + esc(x.name + ' v' + x.version) + '</a>'; };
      var sent = made.filter(function (x) { return x.state === 'awaiting_approval'; }).length === made.length;
      var h = made.length ? (made.length === 1 ? 'Made 1 new version' : 'Made ' + made.length + ' new versions') + (sent ? ' and submitted ' + (made.length === 1 ? 'it' : 'them') + ' for approval: ' : ' as Draft: ') +
        made.map(link).join(', ') + '. ' + esc(made.length === 1 ? (sent ? 'A Nimbus admin approves it on its task sequence; the next image uses it.' : 'Open it to check it, then submit it for approval.') :
          (sent ? 'A Nimbus admin approves each one on its task sequence; the next image uses it.' : 'Open each one to check it, then submit it for approval.')) : 'No new versions were made.';
      if (skip.length) h += ' ' + esc('Skipped: ' + skip.map(function (x) { return (x.name || 'a task sequence') + ' (' + x.why.replace(/\.$/, '') + ')'; }).join('; ') + '.');
      clearTimeout(useLoad.t);
      use = null;
      $('clNote').innerHTML = '<div class="nim-msg ' + (made.length ? 'ok' : 'warn') + '" role="status">' + h + '</div>';
      load();
    });
  }
  function useChange(t) {
    if (!use) return;
    if (t.id === 'useSubmit') { use.submit = !!t.checked; return; }
    var id = t.getAttribute('data-usepick');
    if (!id) return;
    use.pick[id] = !!t.checked;
    var b = $('clForm').querySelector('[data-usego]'), n = usePicked().length;
    if (b) { b.disabled = !n; b.textContent = n === 1 ? 'Make 1 New Version' : 'Make ' + n + ' New Versions'; }
  }

  function render() {
    tabs();
    $('clForm').innerHTML = use ? useHtml() : form || '';
    $('clBody').innerHTML = tab === 'windows' ? windowsTable() : tab === 'drivers' ? driversTable() : filesTable();
  }
  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function done(msg) { busy = false; form = null; note('ok', msg); load(); }
  function fail(r) { busy = false; note('err', (r && r.error) || 'That did not work.'); }

  function saveWin(id) {
    var was = id ? find(C.windows, id) : null;
    var body = was && was.source === 'nimbus' ? { id: id, status: val('fStatus'), supportEnd: val('fEnd') } :
      { id: id || undefined, name: was ? was.name : undefined, notes: was ? was.notes : undefined, release: val('fRel'), build: val('fBuild'), edition: val('fEd'), language: val('fLang'), imageName: val('fImg'), status: val('fStatus'),
      url: val('fUrl'), sha1: val('fSha1'), sha256: val('fSha256'), supportEnd: val('fEnd') };
    busy = true;
    api('POST', '/content/windows', body).then(function (r) { if (r.status !== 200) return fail(r); done('Windows image saved.'); });
  }
  // Use for New Images (Approved) or Try in the Lab (Testing), without opening the form.
  function setWin(id, status) {
    var w = find(C.windows, id);
    if (!w) return;
    busy = true;
    api('POST', '/content/windows', { id: w.id, name: w.name, release: w.release, build: w.build, edition: w.edition, language: w.language, imageName: w.imageName,
      url: w.url, sha1: w.sha1, sha256: w.sha256, status: status, supportEnd: w.supportEnd, notes: w.notes }).then(function (r) {
      if (r.status !== 200) return fail(r);
      done(winLabel(w.release) + ' ' + w.build + (status === 'approved' ? ' is approved: new images on this release use it from now on.' : ' is in testing: lab devices use it, other devices do not yet.'));
    });
  }
  function saveDrv(id) {
    var body = { id: id || undefined, name: val('dName'), manufacturer: val('dMaker'), products: val('dModels'), release: val('dRel'), format: val('dFmt'), extractIn: val('dIn'),
      url: val('dUrl'), sha256: val('dSha'), extractArgs: val('dArgs'), active: val('dAct') === 'yes' };
    busy = true;
    api('POST', '/content/drivers', body).then(function (r) { if (r.status !== 200) return fail(r); done('Driver pack saved.'); });
  }
  // ---------- large files, in 50 MB pieces ----------
  // A file over 50 MB (any kind but an Office configuration or a Secure Client profile, which are small) goes to ServiceNow in
  // 50 MB pieces, <name>.part0001 and on, each its own attachment on the item and its own request, so no request runs into a
  // ServiceNow time limit. The page works out the whole file's SHA-256 as it reads the pieces. ServiceNow then copies the pieces
  // to Azure one or two at a time (parts-continue, called until it is done) and joins them into the one file devices download.
  // The browser only ever talks to ServiceNow.
  var PIECE = 50 * 1048576, up = null;
  function pieced(kind, file) { return file.size > PIECE && kind !== 'office_xml' && kind !== 'vpn_profile'; }
  function mbs(n) { return (n / 1048576).toFixed(1) + ' MB'; }
  function wait(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  // SHA-256 (FIPS 180-4) that takes the bytes a piece at a time, since WebCrypto only hashes a whole buffer at once. It is self
  // contained, so the same source also runs in a Web Worker made from a Blob URL, off the page's thread.
  function sha256Maker() {
    var K = new Int32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
    var H = new Int32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    var W = new Int32Array(64), tail = new Uint8Array(64), used = 0, total = 0;
    function block(p, o) {
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7], i, x, y, t1, t2;
      for (i = 0; i < 16; i++, o += 4) W[i] = (p[o] << 24) | (p[o + 1] << 16) | (p[o + 2] << 8) | p[o + 3];
      for (i = 16; i < 64; i++) {
        x = W[i - 15]; y = W[i - 2];
        W[i] = (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + W[i - 7] + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10)) + W[i - 16];
      }
      for (i = 0; i < 64; i++) {
        t1 = h + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + W[i] | 0;
        t2 = (((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c)) | 0;
        h = g; g = f; f = e; e = d + t1 | 0; d = c; c = b; b = a; a = t1 + t2 | 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    function update(p) {
      var i = 0, n = p.length;
      total += n;
      if (used) {
        while (used < 64 && i < n) tail[used++] = p[i++];
        if (used < 64) return;
        block(tail, 0);
        used = 0;
      }
      for (; i + 64 <= n; i += 64) block(p, i);
      while (i < n) tail[used++] = p[i++];
    }
    function hex() {
      var hi = Math.floor(total / 0x20000000), lo = (total % 0x20000000) * 8, pad = new Uint8Array((used < 56 ? 64 : 128) - used), k = pad.length, s = '', j;
      pad[0] = 0x80;
      pad[k - 8] = hi >>> 24; pad[k - 7] = hi >>> 16; pad[k - 6] = hi >>> 8; pad[k - 5] = hi;
      pad[k - 4] = lo >>> 24; pad[k - 3] = lo >>> 16; pad[k - 2] = lo >>> 8; pad[k - 1] = lo;
      update(pad);
      for (j = 0; j < 8; j++) s += ('0000000' + (H[j] >>> 0).toString(16)).slice(-8);
      return s;
    }
    return { update: update, hex: hex };
  }
  // The hash runs in a worker when the browser allows one, otherwise on the page (a short pause per piece).
  function hasher() {
    var src = 'var S = (' + sha256Maker.toString() + ')(); onmessage = function (e) { if (e.data === 1) postMessage(S.hex()); else S.update(new Uint8Array(e.data)); };';
    var url = '', w = null, bad = false, fin = null;
    try { url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); w = new Worker(url); } catch (e) { w = null; }
    if (w) {
      w.onmessage = function (e) { if (fin) fin(String(e.data)); };
      w.onerror = function () { bad = true; if (fin) fin(''); };
      return {
        add: function (buf) { w.postMessage(buf, [buf]); },
        end: function () {
          return new Promise(function (res, rej) {
            fin = function (hex) { w.terminate(); URL.revokeObjectURL(url); if (/^[0-9a-f]{64}$/.test(hex)) res(hex); else rej(new Error('The file could not be hashed. Try again.')); };
            if (bad) fin(''); else w.postMessage(1);
          });
        },
        stop: function () { w.terminate(); URL.revokeObjectURL(url); }
      };
    }
    var s = sha256Maker();
    return { add: function (buf) { s.update(new Uint8Array(buf)); }, end: function () { return Promise.resolve(s.hex()); }, stop: function () {} };
  }
  // The progress panel in the upload form: a bar, a line of text and Cancel. Built once, then only updated, so Cancel stays put.
  function prog(pct, text) {
    var el = $('uProg');
    if (!el) return;
    if (!$('uProgBar')) {
      el.style.display = '';
      el.innerHTML = '<div class="cl-prog"><div class="cl-prog-bar"><i id="uProgBar"></i></div><div class="cl-prog-row"><span id="uProgText" role="status"></span>' +
        '<button class="btn btn-secondary btn-sm" type="button" id="uProgStop" data-upstop="1">Cancel</button></div></div>';
    }
    $('uProgBar').style.width = Math.max(0, Math.min(100, pct)).toFixed(1) + '%';
    $('uProgText').textContent = text;
  }
  function progEnd() { var b = $('uProgStop'); if (b) b.parentNode.removeChild(b); }
  // One piece as an attachment on the item. Resolves { ok, id, why }; never rejects.
  function sendPart(id, blob, name, onProgress) {
    return new Promise(function (res) {
      var x = new XMLHttpRequest();
      up.xhr = x;
      x.open('POST', '/api/now/attachment/file?table_name=u_intune_img_media&table_sys_id=' + encodeURIComponent(id) + '&file_name=' + encodeURIComponent(name));
      x.setRequestHeader('Accept', 'application/json');
      x.setRequestHeader('Content-Type', blob.type || 'application/octet-stream');
      x.setRequestHeader('X-UserToken', window.g_ck || '');
      x.upload.onprogress = function (e) { onProgress(e.loaded || 0); };
      x.onload = function () {
        var j = null;
        try { j = JSON.parse(x.responseText).result; } catch (e) { j = null; }
        var ok = x.status < 300 && j && j.sys_id && parseInt(j.size_bytes, 10) === blob.size;
        res({ ok: !!ok, id: ok ? j.sys_id : '', why: ok ? '' : x.status < 300 ? 'ServiceNow kept a different size' : 'HTTP ' + x.status });
      };
      x.onerror = x.ontimeout = function () { res({ ok: false, why: 'no answer from ServiceNow' }); };
      x.onabort = function () { res({ ok: false, why: 'cancelled' }); };
      x.send(blob);
    });
  }
  // Uploads the pieces in order (3 retries each), then asks ServiceNow to check them and copy them to Azure.
  // Resolves like api(): { status: 200, json: the published item } or { status, error }.
  function bigUpload(id, file) {
    var n = Math.ceil(file.size / PIECE), parts = [], sent = 0, t0 = Date.now(), h = hasher(), type = file.type || 'application/octet-stream';
    up = { stop: false, xhr: null };
    function show(i, now) {
      var at = Math.min(file.size, sent + now), secs = (Date.now() - t0) / 1000;
      prog(at / file.size * 100, 'Uploading to ServiceNow: ' + Math.floor(at / file.size * 100) + '%, ' + mbs(at) + ' of ' + mbs(file.size) +
        (secs >= 2 ? ' at ' + (at / 1048576 / secs).toFixed(1) + ' MB/s' : '') + '. Part ' + (i + 1) + ' of ' + n + '.');
    }
    function send(i, blob, tries) {
      if (up.stop) return Promise.resolve('');
      return sendPart(id, blob, file.name + '.part' + ('000' + (i + 1)).slice(-4), function (now) { show(i, now); }).then(function (r) {
        if (r.ok || up.stop) return r.ok ? r.id : '';
        if (tries >= 3) throw new Error('Part ' + (i + 1) + ' of ' + n + ' did not upload after 4 tries (' + r.why + '). Nothing was published; try again.');
        show(i, 0);
        return wait(3000 * (tries + 1)).then(function () { return send(i, blob, tries + 1); });
      });
    }
    function piece(i) {
      if (up.stop) return Promise.resolve(false);
      if (i >= n) return Promise.resolve(true);
      var blob = file.slice(i * PIECE, Math.min(file.size, (i + 1) * PIECE), type);
      show(i, 0);
      return blob.arrayBuffer().then(function (buf) { h.add(buf); return send(i, blob, 0); }).then(function (attId) {
        if (!attId) return false;
        parts.push(attId);
        sent += blob.size;
        return piece(i + 1);
      });
    }
    return piece(0).then(function (all) {
      if (!all) { h.stop(); return { status: 0, error: 'Upload cancelled. Nothing was published.' }; }
      prog(100, 'Checking the ' + n + ' parts...');
      return h.end().then(function (sha) {
        return api('POST', '/content/files/' + encodeURIComponent(id) + '/parts-publish', { parts: parts, size: file.size, sha256: sha, fileName: file.name });
      }).then(function (r) { return r.status === 200 && r.json ? copyLoop(id, r.json) : r; });
    }).catch(function (e) { h.stop(); return { status: 0, error: (e && e.message) || 'The upload failed.' }; });
  }
  // Calls parts-continue until ServiceNow has copied every piece to Azure and published the item (3 retries when a call fails).
  function copyLoop(id, first) {
    var tries = 0;
    function step(s) {
      prog(s.total ? s.copied / s.total * 100 : 0, 'Copying to Azure: ' + s.copied + ' of ' + s.total + '.');
      if (s.done) return Promise.resolve({ status: 200, json: s.item });
      if (up && up.stop) return Promise.resolve({ status: 0, error: 'Stopped while copying to Azure, at ' + s.copied + ' of ' + s.total + '. Open the item and press Continue to finish.' });
      return api('POST', '/content/files/' + encodeURIComponent(id) + '/parts-continue').then(function (r) {
        if (r.status === 200 && r.json) { tries = 0; return step(r.json); }
        if (r.status >= 400 && r.status < 500) return r;
        if (++tries > 3) return { status: r.status, error: (r.error || 'Copying to Azure failed') + '. Open the item and press Continue to try again.' };
        return wait(3000 * tries).then(function () { return step(s); });
      });
    }
    return step(first);
  }
  function resume(id) {
    var f = find(C.files, id);
    if (!f || !f.upload) return;
    busy = true;
    up = { stop: false, xhr: null };
    copyLoop(id, { done: false, copied: f.upload.copied, total: f.upload.total }).then(function (p) {
      up = null;
      if (p && p.status === 200) return done(f.upload.file + ' published as ' + p.json.name + ' v' + p.json.version + '.');
      progEnd();
      fail(p);
    });
  }
  function upload(id, file) {
    note('info', 'Uploading ' + file.name + '...');
    return fetch('/api/now/attachment/file?table_name=u_intune_img_media&table_sys_id=' + encodeURIComponent(id) + '&file_name=' + encodeURIComponent(file.name), {
      method: 'POST', credentials: 'same-origin', headers: { 'Accept': 'application/json', 'Content-Type': file.type || 'application/octet-stream', 'X-UserToken': window.g_ck || '' }, body: file
    }).then(function (r) { return r.status < 300; }, function () { return false; }).then(function (ok) {
      if (!ok) return { status: 0, error: 'The upload to ServiceNow failed. Check the file size and try again.' };
      note('info', 'Hashing and copying ' + file.name + ' to Azure...');
      return api('POST', '/content/files/' + encodeURIComponent(id) + '/publish');
    });
  }
  function saveFile(id) {
    var el = $('uFile'), file = el && el.files && el.files[0], fm = $('clForm').querySelector('[data-form="file"]');
    var kind = $('uKind') ? val('uKind') : fm ? fm.getAttribute('data-kind') : '', pasted = $('uXml') ? String($('uXml').value || '') : '';
    // Office configuration pasted instead of picked: it becomes an .xml file and is uploaded the same way.
    if (!file && kind === 'office_xml' && pasted.replace(/\s+/g, '')) {
      var pw = window.nimOfficeXmlProblem(pasted);
      if (pw) { note('err', pw); return; }
      file = new File([pasted.replace(/^\s+|\s+$/g, '')], ((val('uName') || 'office-configuration').replace(/[^A-Za-z0-9._-]+/g, '-') + '.xml'), { type: 'text/xml' });
    }
    if (!file) { note('err', kind === 'office_xml' ? 'Pick the XML file, or paste the XML.' : 'Pick the file to upload.'); return; }
    var bad = checkFile(kind, file);
    if (bad) { note('err', bad); return; }
    var ver = kind === 'msi' && $('uVer') ? String($('uVer').value || '').trim() : '';
    if (kind === 'msi' && !id && !/^\d{1,5}(\.\d{1,6}){1,3}$/.test(ver)) { note('err', 'Give the installer\'s version, numbers and dots like 5.1.18.314.'); return; }
    busy = true;
    var first = kind === 'office_xml' ? file.text().then(function (x) { return window.nimOfficeXmlProblem(x); }) : kind === 'vpn_profile' ? file.text().then(function (x) { return window.nimVpnProfileProblem(x); }) : Promise.resolve('');
    first.then(function (why) {
      if (why) { busy = false; note('err', why); return; }
      var start = id ? Promise.resolve({ status: 201, json: { id: id } }) : api('POST', '/content/files', { kind: kind, name: val('uName'), notes: val('uNotes'), productVersion: ver || undefined });
      return start.then(function (r) {
        if (r.status !== 201) return fail(r);
        var big = pieced(kind, file);
        return (big ? bigUpload(r.json.id, file) : upload(r.json.id, file)).then(function (p) {
          up = null;
          var prev = p && p.status === 200 && p.json ? C.files.filter(function (x) { return x.kind === kind && x.name === p.json.name && x.version < p.json.version && x.usedBy; }).length : 0;
          if (p && p.status === 200) return done(file.name + ' published as ' + p.json.name + ' v' + p.json.version + '.' + (prev ? ' Next, press Use in Sequences on it to put it in the task sequences that use an older version.' : ''));
          if (!big) return fail(p);
          progEnd();
          if (id) return fail(p);
          busy = false;
          form = null;
          var why = (p && p.error) || 'The upload failed.';
          note('err', why + (/Continue/.test(why) ? '' : ' The new item is in the list, waiting for its file; press Upload on it to try again.'));
          load();
        });
      });
    });
  }
  function onClick(e) {
    var t = e.target;
    if (t && t.tagName === 'BUTTON' && t.getAttribute('data-upstop')) {
      if (up) { up.stop = true; if (up.xhr) up.xhr.abort(); }
      t.disabled = true;
      t.textContent = 'Stopping...';
      return;
    }
    if (!t || t.tagName !== 'BUTTON' || busy) return;
    if (t.getAttribute('data-usein')) { useOpen(t.getAttribute('data-usein')); return; }
    if (t.getAttribute('data-useclose')) { useClose(); return; }
    if (t.getAttribute('data-usego')) { useGo(); return; }
    if (t.getAttribute('data-useinspect')) { useInspect(); return; }
    if (use && (t.getAttribute('data-tab') || t.getAttribute('data-add') || t.getAttribute('data-newver') || t.getAttribute('data-upload') || t.getAttribute('data-cancel'))) { clearTimeout(useLoad.t); use = null; }
    if (t.id === 'clReload') { load(); return; }
    if (t.getAttribute('data-tab')) { tab = t.getAttribute('data-tab'); form = null; render(); return; }
    if (t.getAttribute('data-sync')) {
      busy = true; t.disabled = true; t.textContent = 'Checking Microsoft...';
      api('POST', '/content/windows/sync').then(function (r) {
        busy = false;
        if (r.status !== 200) { fail(r); render(); return; }
        var j = r.json || {};
        note(j.added && j.added.length ? 'ok' : 'info', (j.added && j.added.length ? 'Added ' + j.added.join(', ') + ' as New.' : 'No new builds' + (j.checked && j.checked.length ? ' in ' + j.checked.join(', ') : '') + '.') + (j.waiting && j.waiting.length ? ' ' + j.waiting.join('. ') + '.' : ''));
        load();
      });
      return;
    }
    if (t.getAttribute('data-build-img')) {
      var rel = t.getAttribute('data-build-img');
      busy = true; t.disabled = true; t.textContent = 'Asking Nimbus Server...';
      api('POST', '/content/windows/build', { release: rel }).then(function (r) {
        busy = false;
        if (r.status !== 200) { fail(r); render(); return; }
        note('ok', (r.json && r.json.already ? 'An updated ' : 'Asked Nimbus Server for an updated ') + winLabel(rel) + ' image' + (r.json && r.json.already ? ' is already being built.' : '. It takes an hour or more; it arrives here as New, and this page shows how it is going.'));
        load();
      });
      return;
    }
    if (t.getAttribute('data-add')) { form = tab === 'windows' ? winForm() : tab === 'drivers' ? drvForm() : fileForm(); render(); return; }
    if (t.getAttribute('data-cancel')) { form = null; render(); return; }
    if (t.getAttribute('data-use-win')) { setWin(t.getAttribute('data-use-win'), 'approved'); return; }
    if (t.getAttribute('data-try-win')) { setWin(t.getAttribute('data-try-win'), 'testing'); return; }
    if (t.getAttribute('data-edit-win')) { form = winForm(find(C.windows, t.getAttribute('data-edit-win'))); render(); return; }
    if (t.getAttribute('data-edit-drv')) { form = drvForm(find(C.drivers, t.getAttribute('data-edit-drv'))); render(); return; }
    if (t.getAttribute('data-resume')) { resume(t.getAttribute('data-resume')); return; }
    if (t.getAttribute('data-det')) { var di = t.getAttribute('data-det'); open[di] = !open[di]; render(); return; }
    if (t.getAttribute('data-showret')) { showRetired = !showRetired; render(); return; }
    if (t.getAttribute('data-restore')) { setState(t.getAttribute('data-restore'), 'restore'); return; }
    if (t.getAttribute('data-retire')) {
      var rf = find(C.files, t.getAttribute('data-retire'));
      if (rf) nimConfirm(function () { setState(rf.id, 'retire'); }, 'Retire ' + rf.name + ' version ' + rf.version + '? It leaves every picker, so no new step or sequence can use it. Nothing is deleted, and Bring Back puts it back.', { ok: 'Retire', danger: true, title: 'Retire ' + rf.name });
      return;
    }
    if (t.getAttribute('data-upload')) { form = fileForm(find(C.files, t.getAttribute('data-upload'))); render(); return; }
    if (t.getAttribute('data-newver')) { var f = find(C.files, t.getAttribute('data-newver')); form = fileForm({ kind: f.kind, name: f.name, notes: f.notes }); render(); return; }
    var s = t.getAttribute('data-save');
    if (s) {
      var id = t.closest('[data-form]').getAttribute('data-id');
      if (s === 'win') saveWin(id); else if (s === 'drv') saveDrv(id); else saveFile(id);
    }
  }
  function load() {
    api('GET', '/content').then(function (r) {
      if (r.status !== 200 || !r.json) { note('err', r.error || 'The library could not be loaded.'); return; }
      C = r.json;
      clearTimeout(load.t);
      if (C.images && C.images.releases.some(function (x) { return x.last && (x.last.state === 'requested' || x.last.state === 'building'); })) load.t = setTimeout(function () { if (!busy && !form) load(); }, 60000);
      if (!C.azure) note('warn', 'Azure is not set up yet, so files cannot be published. Set the storage key in Imaging > Settings.');
      render();
    });
  }
  function init() {
    if (!D.api) { note('err', 'The Nimbus API is not on this instance yet.'); return; }
    if (/(^|#)(drivers|files)$/.test(location.hash.replace('#', ''))) tab = location.hash.replace('#', '');
    document.addEventListener('click', onClick);
    document.addEventListener('change', function (e) { if (e.target && e.target.id === 'uKind') kindChanged(); else if (e.target) useChange(e.target); });
    document.addEventListener('input', function (e) { if (e.target && e.target.id === 'uXml') xmlCheck(); });
    load();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
