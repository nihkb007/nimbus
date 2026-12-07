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

/* Nimbus: Boot media (intune_imaging_media). Technicians download approved boot images; Nimbus
   Admins also build new ones, publish the engine, approve and retire. Data from the media API
   (IntuneImagingAdmin.media*), which reads Nimbus Server's results first. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var M = null, busy = false, timer = null, DG = null, diagTimer = null;
  var BADGE = { current: 'badge-success', available: 'badge-info', waiting: 'badge-warning', requested: 'badge-neutral', building: 'badge-info', failed: 'badge-error', retired: 'badge-neutral' };
  var SIGN = { '2023': 'Main stick (Windows UEFI CA 2023)', '2011': 'For devices that refuse the main stick (2011 signing)' };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function when(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? 'today ' + t : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) + ', ' + t;
  }
  function day(iso) { var d = new Date(iso || ''); return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); }
  // The USB sticks a server can make: canSign from newer servers, else read from its WinPE add-on
  // (the 10.1.26100 add-on and later ship the boot manager the 2023 stick needs).
  function sticks(x) {
    var wants = x.signings && x.signings.length ? x.signings : ['2023', '2011'], can = x.canSign;
    if (!can) {
      var build = parseInt(String(x.winpeAddon || x.adk || '').split('.')[2], 10);
      if (!build) return null;
      can = build >= 26100 ? ['2023', '2011'] : ['2011'];
    }
    var missing = wants.filter(function (w) { return can.indexOf(w) < 0; });
    if (!missing.length) return { ok: true, wants: wants, can: can };
    if (missing.indexOf('2023') > -1) return { ok: false, wants: wants, can: can, text: 'Cannot make the main (2023) USB stick: the Windows ADK on this server is too old. Remove the Windows ADK and its WinPE add-on there, then run Nimbus Server Setup again. It installs the right version.' };
    return { ok: false, wants: wants, can: can, text: 'Cannot make the ' + missing.join(' and ') + ' USB stick. Open Diagnostics for the reason.' };
  }

  // ---------- Nimbus Server tab: one card per server (header, status tiles, release notes, health), then the build settings ----------
  var SI = {
    server: '<rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/><path d="M7 7.5h.01M7 16.5h.01"/>',
    soft: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
    link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
    usb: '<rect x="6" y="9" width="12" height="12" rx="2"/><path d="M9 9V3h6v6"/><path d="M11 5.5h.01M13 5.5h.01"/>',
    cloud: '<path d="M7 18a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.6 1.5A3.8 3.8 0 0 1 17.5 18z"/>',
    notes: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h5"/>',
    pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
    ok: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8 5.2-5.8"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.1"/>',
    warn: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.1"/>',
    bad: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>'
  };
  function svg(p, w) { return '<svg width="' + w + '" height="' + w + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function rank(level) { return level === 'bad' ? 2 : level === 'warn' ? 1 : 0; }
  // Days left until an expiry (a fraction; below 0 once it has passed), or null.
  function daysTo(iso) { var n = iso ? (new Date(iso).getTime() - Date.now()) / 86400000 : NaN; return isNaN(n) ? null : n; }
  // A plain date (2026-11-05) is that day wherever the reader is, not UTC midnight.
  function dayOnly(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? day(s + 'T12:00:00Z') : day(s); }
  // Server health lines read as sentences: local dates, and one certificate or token "is".
  function plain(t) {
    return String(t || '').replace(/\b(\d{4}-\d{2}-\d{2})\b/g, function (m) { return dayOnly(m) || m; })
      .replace(/(certificate|token for updates) are /, '$1 is ').replace(/(certificate|token for updates) expire /, '$1 expires ');
  }
  // The server's links (heartbeat links, 0.1.5) and the links sent from ServiceNow.
  function linkState(x) { return (M.server && M.server.linkState && M.server.linkState[x.name]) || {}; }
  function linkButtons(x) {
    var ls = linkState(x), bad = x.links && x.links.problem;
    if (ls.changed) return '<button class="btn btn-primary" type="button" data-trust="' + esc(x.name) + '" data-tp="' + esc(ls.offered) + '">Trust New Key</button>';
    return ls.canTake ? '<button class="btn ' + (bad ? 'btn-primary' : 'btn-secondary') + '" type="button" data-links="' + esc(x.name) + '">Send New Links</button>' : '';
  }
  // Software: its version, engine and ADK, and its own updates (heartbeat update).
  function softwareTile(x) {
    var u = x.update || {}, l = u.last, notes = [], rows = [];
    var mode = { automatic: 'At night, ' + (u.window || 'in its update window'), notify: 'When you press Update Now', off: 'Turned off on the server' }[u.mode] || '';
    if (x.engineVersion) rows.push(['Engine', x.engineVersion]);
    if (x.adk) rows.push(['Windows ADK', x.adk]);
    if (mode) rows.push(['Updates', mode]);
    if (u.checked) rows.push(['Last check', cap(when(u.checked))]);
    if (l && l.state === 'done' && l.to && l.updated && Date.now() - new Date(l.updated).getTime() < 7 * 86400000) rows.push(['Updated', cap(when(l.updated)) + (l.from ? ', from ' + l.from : '')]);
    if (l && l.state === 'rolled-back') notes.push({ level: 'bad', text: 'The update to ' + (l.to || 'a new version') + ' was rolled back' + (l.message ? ': ' + l.message : '.') });
    if (u.error) notes.push({ level: 'bad', text: 'The update check failed: ' + u.error });
    else if (u.available) notes.push({ level: u.mode === 'automatic' ? 'info' : 'warn', text: 'Version ' + u.available + ' is ready to install. ' + (u.mode === 'automatic' ? 'It installs itself tonight, or press Update Now.' : 'Press Update Now to install it.') });
    var td = daysTo(u.tokenExpires);
    if (td !== null) {
      if (td < 0) notes.push({ level: 'bad', text: 'Its GitHub token expired on ' + day(u.tokenExpires) + '. Make a new one and paste it into Setup on the server.' });
      else if (td <= 14) notes.push({ level: 'warn', text: 'Its GitHub token expires on ' + day(u.tokenExpires) + '. Make a new one and paste it into Setup on the server.' });
      else rows.push(['GitHub token', 'Valid until ' + day(u.tokenExpires)]);
    }
    var chip = !x.update ? ['none', 'Not Reported'] : u.error ? ['bad', 'Check Failed'] : u.available ? [u.mode === 'automatic' ? 'info' : 'warn', 'Update Ready']
      : l && l.state === 'rolled-back' ? ['bad', 'Rolled Back'] : ['ok', 'Up to Date'];
    return { icon: 'soft', label: 'Software', chip: chip, value: x.version || 'Unknown', caption: 'The Nimbus Server version it runs.', rows: rows, notes: notes };
  }
  // Links to Azure: until when they work, since when ServiceNow's links are in use, and anything to fix.
  function linksTile(x) {
    var ls = linkState(x), l = x.links, s = ls.send, notes = [], rows = [], days = daysTo(x.sasExpires);
    var fix = ls.canTake ? ' Press Send New Links to renew them from here.' : ' Make new server links in Settings, then run Setup again on the server.';
    if (days !== null && days < 0) notes.push({ level: 'bad', text: 'They expired on ' + day(x.sasExpires) + '.' + fix });
    else if (days !== null && days <= 30) notes.push({ level: 'warn', text: (days < 1 ? 'They expire today.' : 'They expire in ' + Math.ceil(days) + (Math.ceil(days) === 1 ? ' day.' : ' days.')) + fix });
    if (l && l.problem) notes.push({ level: 'bad', text: l.problem + ' Press Send New Links to fix it from here.' });
    if (ls.changed) notes.push({ level: 'bad', text: 'Its link key changed (' + ls.offered.slice(0, 8) + '...). Trust it only if the server was reinstalled; until then no links are sent.' });
    if (s && s.state === 'done') rows.push(['In use since', cap(when(s.updated || s.at))]);
    else if (s && s.state === 'failed') notes.push({ level: 'bad', text: 'New links sent ' + when(s.at) + ' were not used: ' + s.message });
    else if (s) notes.push({ level: 'info', text: 'New links sent ' + when(s.at) + '. Waiting for the server to test them.' });
    if (l && l.media) rows.push(['Boot media', l.media]);
    if (l && l.requests) rows.push(['Requests', l.requests]);
    var chip = days !== null && days < 0 ? ['bad', 'Expired'] : (l && l.problem) || ls.changed || (s && s.state === 'failed') ? ['bad', 'Needs a Fix']
      : days !== null && days <= 30 ? ['warn', 'Expiring Soon'] : s && s.state !== 'done' ? ['info', 'Testing'] : x.sasExpires ? ['ok', 'Valid'] : ['none', 'Not Reported'];
    return { icon: 'link', label: 'Links to Azure', chip: chip, value: x.sasExpires ? day(x.sasExpires) : 'No end date', caption: 'The day its Azure links stop working.', rows: rows, notes: notes };
  }
  // Builds: which USB sticks it can make, its free space and what it is working on.
  function buildsTile(x, disk) {
    var sk = sticks(x), notes = [], rows = [];
    if (disk) rows.push(['Free space', (/[0-9.,]+ ?[GMT]B/.exec(disk.text) || [plain(disk.text)])[0]]);
    rows.push(['Working on', x.current ? (x.current.title || x.current.kind || 'A request') : 'Nothing right now']);
    if (x.osdModule) rows.push(['OSD module', x.osdModule]);
    if (sk && !sk.ok) notes.push({ level: 'bad', text: sk.text });
    if (disk && rank(disk.level)) notes.push({ level: disk.level, text: rank(disk.level) === 2 ? cap(plain(disk.text)) + '.' : 'Free space is getting low. A build needs about 10 GB.' });
    if (x.adkChanged) notes.push({ level: 'info', text: 'The Windows ADK changed since the last build, so a new build is worth it.' });
    var value = !sk ? 'Not reported' : sk.ok ? (sk.wants.length > 1 ? 'Both USB sticks' : 'The ' + signLabel(sk.wants[0]) + ' stick') : sk.can.indexOf('2011') > -1 ? 'Older devices only' : 'No USB sticks';
    var chip = sk && !sk.ok ? ['bad', 'Needs a Fix'] : disk && rank(disk.level) ? [disk.level, 'Low Space'] : x.current ? ['info', 'Busy'] : sk ? ['ok', 'Ready'] : ['none', 'Not Reported'];
    var caption = sk && sk.ok && sk.wants.length > 1 ? 'For most devices (2023) and older devices (2011).' : 'The USB sticks it can build.';
    return { icon: 'usb', label: 'Builds', chip: chip, value: value, caption: caption, rows: rows, notes: notes };
  }
  // Azure Boot site: the static website ServiceNow has the server copy each USB stick into when it is given to technicians.
  function bootSiteTile(x, cur) {
    var l = x.links, has = !!(l && l.web), notes = [];
    if (l && !has) notes.push({ level: 'warn', text: 'It has no link to the Azure Boot site yet, so it cannot copy USB sticks there. Press Send New Links to give it one.' });
    var chip = !l ? ['none', 'Not Reported'] : has ? ['ok', 'Link Ready'] : ['warn', 'No Link Yet'];
    return { icon: 'cloud', label: 'Azure Boot Site', chip: chip, value: cur ? 'Version ' + cur.version : 'Nothing yet',
      caption: 'The USB stick technicians use, copied here when you give it to them.', rows: [['Used for', 'Nimbus Azure Boot, on a network cable or dock']], notes: notes };
  }
  function tile(t) {
    var worst = t.notes.reduce(function (a, n) { return Math.max(a, rank(n.level)); }, rank(t.chip[0]));
    return '<section class="sv-tile' + (worst === 2 ? ' t-bad' : worst === 1 ? ' t-warn' : '') + '"><div class="sv-th"><span class="sv-ti">' + svg(SI[t.icon], 15) + '</span>' +
      '<h3 class="sv-tl">' + esc(t.label) + '</h3><span class="sv-chip ' + t.chip[0] + '">' + esc(t.chip[1]) + '</span></div>' +
      '<div class="sv-tv">' + esc(t.value) + '</div><div class="sv-tc">' + esc(t.caption) + '</div>' +
      (t.rows.length ? '<dl class="sv-tk">' + t.rows.map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>'; }).join('') + '</dl>' : '') +
      t.notes.map(function (n) { return '<p class="sv-tn ' + esc(n.level) + '">' + esc(n.text) + '</p>'; }).join('') + '</section>';
  }
  // Release notes text (a title, then "- " lines) as a heading and a list.
  function notesHtml(text) {
    var out = '', list = [], first = true;
    function flush() { if (list.length) { out += '<ul>' + list.join('') + '</ul>'; list = []; } }
    String(text || '').slice(0, 4000).split(/\r?\n/).forEach(function (line) {
      var t = line.trim(), b = /^[-*]\s+(.*)$/.exec(t);
      if (b) { list.push('<li>' + esc(b[1]) + '</li>'); return; }
      flush();
      if (!t) return;
      out += '<p class="' + (first ? 'sv-rt' : 'sv-rp') + '">' + esc(t.replace(/^#+\s*/, '')) + '</p>';
      first = false;
    });
    flush();
    return out;
  }
  // What's New: the update waiting (if any), then what this version (or every version since the last update) changed.
  function whatsNewPanel(x) {
    var u = x.update || {}, l = u.last, list = Array.isArray(u.whatsNew) ? u.whatsNew : [], body = '';
    if (u.available && u.availableNotes) body += '<article class="sv-rel"><div class="sv-rv">Version ' + esc(u.available) + '<span class="sv-chip warn">Ready to Install</span></div>' + notesHtml(u.availableNotes) + '</article>';
    body += list.map(function (r) {
      return '<article class="sv-rel"><div class="sv-rv">' + esc(r.version ? 'Version ' + r.version : 'This version') + (r.date ? '<span class="sv-rd">' + esc(dayOnly(r.date)) + '</span>' : '') + '</div>' +
        (r.title ? '<p class="sv-rt">' + esc(r.title) + '</p>' : '') +
        (Array.isArray(r.changes) && r.changes.length ? '<ul>' + r.changes.slice(0, 30).map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>' : '') + '</article>';
    }).join('');
    var since = l && l.state === 'done' && l.from && l.to === x.version && list.length > 1 ? 'Every change since version ' + l.from + '.' : 'What this version changed.';
    return '<div class="sv-sh"><span class="sv-shi">' + svg(SI.notes, 15) + '</span><h3>What\'s New</h3><span class="sv-shs">' + esc(u.available && u.availableNotes ? 'The update waiting, then ' + since.charAt(0).toLowerCase() + since.slice(1) : since) + '</span></div>' +
      (body ? '<div class="sv-notes" tabindex="0" aria-label="Release notes">' + body + '</div>' : '<p class="nim-hint">This server sends no release notes yet. Update it to see them here.</p>');
  }
  function healthPanel(health) {
    return '<div class="sv-sh"><span class="sv-shi">' + svg(SI.pulse, 15) + '</span><h3>Health Checks</h3><span class="sv-shs">From its last check-in.</span></div>' +
      (health.length ? '<ul class="sv-hc">' + health.map(function (h) {
        var lv = rank(h.level) === 2 ? 'bad' : rank(h.level) === 1 ? 'warn' : 'ok';
        return '<li class="' + lv + '">' + svg(SI[lv], 16) + '<span>' + esc(cap(plain(h.text))) + '</span></li>';
      }).join('') + '</ul>' : '<p class="nim-hint">This server sends no health checks yet. Update it to see them here.</p>');
  }
  function serverCard(x, cur) {
    var mins = x.lastSeen ? Math.floor((Date.now() - new Date(x.lastSeen).getTime()) / 60000) : null, up = mins !== null && mins <= 10;
    var seen = mins === null ? 'No check-in yet' : 'Checked in ' + (mins < 2 ? 'just now' : mins < 60 ? mins + ' min ago' : when(x.lastSeen));
    var health = Array.isArray(x.health) ? x.health : [];
    var disk = health.filter(function (h) { return h.key === 'disk'; })[0] || null;
    var tiles = [softwareTile(x), linksTile(x), buildsTile(x, disk), bootSiteTile(x, cur)], probs = [];
    if (!up) probs.push({ level: 'bad', text: mins === null ? 'It has never checked in. Check that Nimbus Server Setup finished on it.' : 'It has not checked in since ' + when(x.lastSeen) + '. Check that the server is on and its Nimbus Server service is running.' });
    tiles.forEach(function (t) { t.notes.forEach(function (n) { if (rank(n.level)) probs.push(n); }); });
    // The tiles already cover the links, the token, updates and disk space.
    health.forEach(function (h) { if (rank(h.level) && ['sas', 'links', 'token', 'updates', 'disk'].indexOf(h.key) < 0) probs.push({ level: h.level, text: cap(plain(h.text)) + '.' }); });
    probs.sort(function (a, b) { return rank(b.level) - rank(a.level); });
    var sum = probs.length ? { level: probs[0].level, text: (probs.length > 1 ? probs.length + ' things need a look. First: ' : 'Needs a look: ') + probs[0].text }
      : { level: 'ok', text: 'Healthy' + (health.length ? ': all ' + health.length + ' checks pass.' : '.') + (x.current ? ' Working on ' + (x.current.title || 'a request') + '.' : '') };
    return '<div class="card sv-card"><div class="sv-hero"><div class="sv-ico">' + svg(SI.server, 22) + '</div><div class="sv-id"><div class="sv-eyebrow">Nimbus Server</div>' +
      '<h2 class="sv-name"><span>' + esc(x.name || 'Server') + '</span><span class="sv-pill ' + (up ? 'ok' : 'bad') + '">' + (up ? 'Running' : 'Not Checking In') + '</span></h2>' +
      '<div class="sv-meta"><span>Version ' + esc(x.version || 'unknown') + '</span><span>' + esc(seen) + '</span></div>' +
      '<div class="sv-sum ' + sum.level + '">' + svg(SI[sum.level], 16) + '<span>' + esc(sum.text) + '</span></div></div>' +
      '<div class="sv-acts"><button class="btn ' + (x.update && x.update.available ? 'btn-primary' : 'btn-secondary') + '" type="button" data-update="' + esc(x.name) + '">Update Now</button>' +
      linkButtons(x) + '<button class="btn btn-secondary" type="button" data-diag="' + esc(x.name) + '">Diagnostics</button></div></div>' +
      '<div class="sv-tiles">' + tiles.map(tile).join('') + '</div>' +
      '<div class="sv-low"><section class="sv-sec">' + whatsNewPanel(x) + '</section><section class="sv-sec sv-side">' + healthPanel(health) + '</section></div></div>';
  }
  // The settings every server builds with, from ServiceNow.
  function factsCard(s) {
    var sg = s.signing || {}, env = { dev: 'Development', test: 'Test', prod: 'Production' }[s.environment] || s.environment || 'Not set';
    var f = [['Next Version', s.nextVersion || 'Not set', 'The version number the next USB stick gets.', ''],
      ['Environment', env, 'Which ServiceNow the USB sticks are built for.', ''],
      ['Device API', (s.apiBases || []).join(', ') || 'Not set', 'Where devices send their progress while they image.', 'nim-mono'],
      ['Signing', sg.ready ? 'Ready' + (sg.expires ? ', valid until ' + day(sg.expires) : '') : (sg.problem || 'Not ready'), 'Proves each request to a server came from ServiceNow.', sg.ready ? 'sv-good' : 'sv-badv']];
    return '<div class="card sv-card"><div class="card-header"><span class="card-title">Build Settings<span class="nim-sub">From ServiceNow, the same for every server.</span></span></div><dl class="sv-facts">' +
      f.map(function (r) { return '<div class="sv-f"><dt>' + esc(r[0]) + '</dt><dd><b' + (r[3] ? ' class="' + r[3] + '"' : '') + '>' + esc(r[1]) + '</b><span>' + esc(r[2]) + '</span></dd></div>'; }).join('') + '</dl></div>';
  }
  function serverPanel() {
    var s = M.server;
    if (!s) return '<div class="sv-wrap nim-stack"><div id="bmDiag"></div></div>';
    var list = s.servers || [], boots = M.rows.filter(function (r) { return r.type === 'boot_image' && r.state === 'current'; });
    var cur = boots.filter(function (r) { return r.environment === s.environment; })[0] || boots[0] || null;
    return '<div class="sv-wrap nim-stack">' + (s.ready ? '<div class="nim-msg warn" style="margin:0">' + esc(s.ready) + ' Until then, Build and Publish cannot send a request.</div>' : '') +
      (list.length ? list.map(function (x) { return serverCard(x, cur); }).join('') : '<div class="card"><div class="card-body"><div class="nim-empty">No Nimbus Server has checked in yet. Once one is installed, its name, version and last check-in show here.</div></div></div>') +
      '<div id="bmDiag"></div>' + factsCard(s) + '</div>';
  }
  function mb(n) { return n ? (n / 1048576).toFixed(0) + ' MB' : ''; }
  function note(kind, text) { $('bmNote').innerHTML = text ? '<div class="nim-msg ' + kind + '">' + esc(text) + '</div>' : ''; }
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

  // Plain words for each state.
  var WORD = { requested: 'Sent to Nimbus Server', building: 'Building', waiting: 'Waiting for Your OK', available: 'Ready, Not Given Out',
    current: 'Given to Technicians', failed: 'Failed', retired: 'Retired' };
  var EWORD = { requested: 'Sent to Nimbus Server', building: 'Publishing', available: 'Ready', current: 'In Use', failed: 'Failed', retired: 'Retired' };
  var TAB = 'builds';
  try { var savedTab = window.localStorage.getItem('nimMediaTab'); if (/^(builds|engines|server)$/.test(savedTab || '')) TAB = savedTab; } catch (e) { TAB = 'builds'; }
  function signLabel(s) { return s === '2023' ? 'Most Devices' : s === '2011' ? 'Older Devices' : 'Secure Boot ' + s; }
  function signSub(s) { return s === '2023' ? 'Secure Boot 2023. Start with this one.' : s === '2011' ? 'Secure Boot 2011, for firmware that refuses the main stick.' : ''; }
  function download(id, x, primary) {
    // The phone app cannot save an ISO, and its download link would leave the app.
    if (x.iso && window.nimInapp && window.nimInapp()) return '<span class="nim-small" style="margin:0">Download boot media from a computer.</span>';
    return x.iso ? '<button class="btn ' + (primary ? 'btn-primary' : 'btn-secondary') + ' btn-sm" type="button" data-download="' + esc(id) + '" data-signing="' + esc(x.signing) + '">Download ISO</button>'
      : '<span class="nim-small">No ISO</span>';
  }
  // The card everyone sees first: the stick to download, or why there is none yet.
  function stickCard(cur, boots) {
    if (!cur) {
      var latest = boots.filter(function (r) { return r.state !== 'retired'; })[0];
      var why = !M.admin ? 'No USB stick is ready for technicians yet. A Nimbus admin builds one and gives it out here.'
        : !latest ? 'There is no USB stick yet. Build one: Nimbus Server makes it in about 20 to 40 minutes.'
        : latest.state === 'failed' ? 'The last build failed. Builds below says why; fix that, then try again.'
        : latest.state === 'waiting' || latest.state === 'available' ? 'Version ' + latest.version + ' is built and waiting for your OK. Try it on a device, then give it to technicians under Builds.'
        : 'Version ' + latest.version + ': ' + (WORD[latest.state] || latest.state).toLowerCase() + '. This page checks every 20 seconds.';
      return '<div class="card bm-hero"><div class="card-body"><div class="bm-hero-top"><span class="bm-hero-ic">&#128190;</span><div class="bm-hero-txt"><div class="bm-hero-t">Nimbus USB Stick</div>' +
        '<p class="nim-hint">' + esc(why) + '</p></div>' + (M.admin && (!latest || latest.state === 'failed') ? '<button class="btn btn-primary" type="button" data-build="1">Build a USB Stick</button>' : '') + '</div></div></div>';
    }
    var dl = cur.media.map(function (x) {
      return '<div class="bm-dl"><div><b>' + esc(signLabel(x.signing)) + '</b><span>' + esc(signSub(x.signing) + (x.size ? ' ' + mb(x.size) + '.' : '')) + '</span></div>' + download(cur.id, x, x.signing === '2023') + '</div>';
    }).join('');
    return '<div class="card bm-hero"><div class="card-body"><div class="bm-hero-top"><span class="bm-hero-ic">&#128190;</span><div class="bm-hero-txt"><div class="bm-hero-t">Nimbus USB Stick ' + esc(cur.version) + '</div>' +
      '<p class="nim-hint">' + esc('Built ' + when(cur.built || cur.created) + (cur.environment ? ' for ' + cur.environment : '') + '. It holds no passwords, so anyone may carry it.') + '</p></div></div>' +
      '<div class="bm-dls">' + dl + '</div><ol class="bm-steps"><li><b>Download</b> the ISO for most devices.</li>' +
      '<li><b>Write it</b> to a USB stick of 2 GB or more with your usual USB tool (GPT partition, UEFI).</li>' +
      '<li><b>Boot</b> the device from it: F12 at the logo on Lenovo and Dell. At an office it lists the task sequences, away from one it asks for your tech PIN, or it shows a code to type in Image a Device.</li></ol></div></div>';
  }
  function bootRow(r) {
    var acts = '';
    if (M.admin) {
      if (r.state === 'waiting' || r.state === 'available') acts += '<button class="btn btn-primary btn-sm" type="button" data-state="current" data-id="' + esc(r.id) + '">Give to Technicians</button>';
      if (r.state === 'current') acts += '<button class="btn btn-secondary btn-sm" type="button" data-state="available" data-id="' + esc(r.id) + '">Take Back</button>';
      if (r.state === 'failed') acts += '<button class="btn btn-primary btn-sm" type="button" data-build="1">Try Again</button>';
      if (['waiting', 'available', 'current', 'failed'].indexOf(r.state) > -1) acts += '<button class="btn btn-secondary btn-sm" type="button" data-state="retired" data-id="' + esc(r.id) + '">Retire</button>';
    }
    var signs = ['waiting', 'available', 'current'].indexOf(r.state) > -1 ? r.media.map(function (x) {
      return '<div class="bm-sign"><div style="flex:1;min-width:220px"><b>' + esc(signLabel(x.signing)) + '</b><div class="nim-small">' + esc(signSub(x.signing) + (x.size ? ' ' + mb(x.size) + '.' : '')) +
        (x.sha256 ? ' <span class="bm-hash">SHA-256 ' + esc(x.sha256) + '</span>' : '') + '</div></div>' + download(r.id, x, false) + '</div>';
    }).join('') : '';
    var meta = [r.built ? 'Built ' + when(r.built) : 'Asked for ' + when(r.created), r.requestedBy ? 'by ' + r.requestedBy : '', r.server ? 'on ' + r.server : '', r.winpeBuild ? 'WinPE ' + r.winpeBuild : ''].filter(Boolean).join(' ');
    return '<div class="bm-row"><div class="bm-head"><div><span class="bm-title">Version ' + esc(r.version || '?') + (r.environment ? ' (' + esc(r.environment) + ')' : '') + '</span> <span class="badge ' + (BADGE[r.state] || 'badge-info') + '">' + esc(WORD[r.state] || r.stateLabel) + '</span>' +
      '<div class="nim-small">' + esc(meta) + '</div>' + (r.notes ? '<div class="nim-small">' + esc(r.notes) + '</div>' : '') + '</div><div class="bm-acts">' + acts + '</div></div>' +
      (r.message && M.admin && (r.state === 'failed' || String(r.message).indexOf('built and uploaded') < 0) ? (r.state === 'failed' ? '<div class="bm-fail"><b>Why it failed:</b> ' + esc(r.message) + '</div>' : '<div class="nim-small" style="margin-top:4px">' + esc(r.message) + '</div>') : '') +
      (signs ? '<div style="margin-top:8px">' + signs + '</div>' : '') + '</div>';
  }
  function engineRow(r) {
    var acts = '';
    if (r.state === 'available') acts = '<button class="btn btn-primary btn-sm" type="button" data-state="current" data-id="' + esc(r.id) + '">Use for New Jobs</button>';
    if (r.state === 'current') acts = '<span class="nim-small" style="margin:0">New jobs use this engine</span>';
    return '<div class="bm-row"><div class="bm-head"><div><span class="bm-title">' + esc(r.name) + '</span> <span class="badge ' + (BADGE[r.state] || 'badge-info') + '">' + esc(EWORD[r.state] || r.stateLabel) + '</span>' +
      '<div class="nim-small">' + esc([when(r.updated), r.server ? 'from ' + r.server : '', r.files ? r.files + ' files' : ''].filter(Boolean).join(', ')) + '</div>' +
      (r.message ? '<div class="nim-small">' + esc(r.message) + '</div>' : '') + '</div><div class="bm-acts">' + acts + '</div></div></div>';
  }
  function panel(id, html) { return '<div class="bm-panel" data-panel="' + id + '"' + (TAB === id ? '' : ' hidden') + '>' + html + '</div>'; }
  function showTab(id) {
    TAB = id;
    try { window.localStorage.setItem('nimMediaTab', id); } catch (e) { /* this visit only */ }
    var ps = document.querySelectorAll('.bm-panel');
    for (var i = 0; i < ps.length; i++) ps[i].hidden = ps[i].getAttribute('data-panel') !== id;
    var ts = document.querySelectorAll('.bm-tab');
    for (var j = 0; j < ts.length; j++) {
      var on = ts[j].getAttribute('data-tab') === id;
      ts[j].className = 'bm-tab' + (on ? ' on' : '');
      ts[j].setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }

  function render() {
    var boots = M.rows.filter(function (r) { return r.type === 'boot_image'; });
    var engines = M.rows.filter(function (r) { return r.type === 'engine'; });
    var cur = boots.filter(function (r) { return r.state === 'current'; })[0] || null;
    $('bmAdminCtl').innerHTML = M.admin ? '<button class="ph-btn" type="button" data-build="1">&#128295; Build a USB Stick</button>' : '';
    var html = stickCard(cur, boots);
    if (M.admin) {
      var srv = (M.server && M.server.servers) || [];
      var tabs = [['builds', 'Builds', boots.length], ['engines', 'Engines', engines.length], ['server', 'Nimbus Server', srv.length]];
      html += '<div class="bm-tabs" role="tablist" aria-label="Boot media sections">' + tabs.map(function (t) {
        return '<button type="button" role="tab" class="bm-tab' + (TAB === t[0] ? ' on' : '') + '" aria-selected="' + (TAB === t[0] ? 'true' : 'false') + '" data-tab="' + t[0] + '">' + esc(t[1]) + (t[2] ? ' <span class="bm-n">' + t[2] + '</span>' : '') + '</button>';
      }).join('') + '</div>' +
        panel('builds', '<div class="card"><div class="card-header"><span class="card-title">Builds<span class="nim-sub">Every USB stick Nimbus Server built. Try a new one on a device, then give it to technicians.</span></span></div>' +
          (boots.length ? boots.map(bootRow).join('') : '<div class="card-body"><div class="nim-empty">Nothing built yet. Build a USB stick once Nimbus Server checks in under Nimbus Server.</div></div>') + '</div>') +
        panel('engines', '<div class="card"><div class="card-header"><span class="card-title">Engines<span class="nim-sub">The program that runs a task sequence on the device. New jobs use the one in use.</span></span>' +
          '<span class="nim-act"><button class="btn btn-secondary btn-sm" type="button" id="bmEngine">Publish the Server\'s Engine</button></span></div>' +
          (engines.length ? engines.map(engineRow).join('') : '<div class="card-body"><div class="nim-empty">No engine published yet. Publish the one Nimbus Server carries.</div></div>') + '</div>') +
        panel('server', serverPanel());
    } else {
      html += '<div class="bm-one nim-stack"><div id="bmDiag"></div></div>';
    }
    $('bmBody').innerHTML = html;
    drawDiag();
    var open = M.rows.some(function (r) { return r.state === 'requested' || r.state === 'building'; });
    clearTimeout(timer);
    if (open) timer = setTimeout(load, 20000);
  }

  // Diagnostics: the server's own read-only report, shown under its card.
  var CHECK = { ok: ['badge-success', 'Ready'], will: ['badge-info', 'Setup Does It'], install: ['badge-info', 'Setup Does It'], warn: ['badge-warning', 'Check'], fail: ['badge-error', 'Blocks Setup'] };
  function kv(k, v) { return v ? '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>' : ''; }
  function drawDiag() {
    var el = $('bmDiag');
    if (!el) return;
    if (!DG) { el.innerHTML = ''; return; }
    var r = DG.report, h = '<div class="card"><div class="card-header bm-head"><span class="card-title">Diagnostics<span class="nim-sub">' + esc(DG.server) + '. A read-only report; the server runs nothing it is sent.</span></span>' +
      '<button class="btn btn-secondary btn-sm" type="button" id="bmDiagClose">Close</button></div><div class="card-body">';
    if (DG.status) h += '<div class="nim-msg ' + (DG.bad ? 'warn' : 'info') + '">' + esc(DG.status) + '</div>';
    if (r) {
      var bmg = r.bootManagers || {}, osd = r.osd || {}, listed = (osd.listed || []).map(function (o) { return o.version; });
      h += '<dl class="nim-kv">' + kv('Report From', when(r.generated) + (r.reason ? ' (' + r.reason + ')' : '')) + kv('Nimbus Server', r.version) + kv('Windows', r.windows) +
        kv('Service', r.service ? [r.service.state, r.service.account].filter(Boolean).join(', ') : 'Not installed') +
        kv('Windows ADK', r.adk ? 'ADK ' + (r.adk.adk || 'none') + ', WinPE add-on ' + (r.adk.winpeAddon || 'none') : '') +
        kv('USB Sticks', bmg['2023'] && bmg['2011'] ? 'Can make both' : bmg['2011'] ? 'The 2011 stick only (no boot manager for the 2023 stick)' : bmg['2023'] ? 'The 2023 stick only' : 'Neither') +
        kv('OSD Module', listed.length ? listed.join(', ') + (osd.pinned && listed.indexOf(osd.pinned) < 0 ? ' (tested with ' + osd.pinned + ')' : '') : 'Not found') +
        kv('Boot Template', r.template ? (r.template.bootWim ? 'Built' : 'Not built yet') : '') +
        kv('Free Space', r.workspaceFreeGB !== null && r.workspaceFreeGB !== undefined ? r.workspaceFreeGB + ' GB in the workspace' : '') + '</dl>';
      if (r.checks && r.checks.length) h += '<table class="nim-table bm-checks"><thead><tr><th>Check</th><th>State</th><th>Detail</th></tr></thead><tbody>' + r.checks.map(function (c) {
        var b = CHECK[c.state] || ['badge-neutral', c.state];
        return '<tr><td>' + esc(c.name) + '</td><td><span class="badge ' + b[0] + '">' + esc(b[1]) + '</span></td><td>' + esc(c.detail) + '</td></tr>';
      }).join('') + '</tbody></table>';
      (r.logs || []).forEach(function (l) {
        h += '<details class="bm-logd"><summary>' + esc(l.file) + ', written ' + esc(when(l.written)) + ', last ' + (l.lines || []).length + ' lines</summary><pre class="bm-log">' + esc((l.lines || []).join('\n')) + '</pre></details>';
      });
    } else if (!DG.status) h += '<div class="nim-empty">No report from this server yet.</div>';
    el.innerHTML = h + '</div></div>';
  }
  function diagnostics(btn, name) {
    clearTimeout(diagTimer);
    DG = { server: name, report: null, status: 'Loading the last report...' };
    drawDiag();
    // The report opens under the server cards: bring it into view.
    var de = $('bmDiag');
    if (de && de.scrollIntoView) de.scrollIntoView({ behavior: 'smooth', block: 'start' });
    api('GET', '/media/diagnostics?server=' + encodeURIComponent(name)).then(function (g) {
      if (!DG || DG.server !== name) return;
      DG.report = g.status === 200 && g.json ? g.json.report : null;
      var before = DG.report ? DG.report.generated : '';
      DG.status = 'Asking ' + name + ' for a fresh report...';
      drawDiag();
      act(btn, 'Asking...', function () { return api('POST', '/media/diagnostics', { server: name }); }, function () {
        DG.status = 'Asked ' + name + ' for a fresh report. It usually answers within a minute, and this panel updates by itself.';
        drawDiag();
        var tries = 0;
        (function poll() {
          diagTimer = setTimeout(function () {
            if (!DG || DG.server !== name) return;
            api('GET', '/media/diagnostics?server=' + encodeURIComponent(name)).then(function (p) {
              var rep = p.status === 200 && p.json ? p.json.report : null;
              if (rep && rep.generated !== before) { DG.report = rep; DG.status = ''; DG.bad = false; drawDiag(); return; }
              if (++tries < 18) { poll(); return; }
              DG.bad = true;
              DG.status = 'No fresh report after 3 minutes. Check that the server is checking in. A server installed before diagnostics existed needs the latest Setup first.' + (DG.report ? ' The report below is the last one it wrote.' : '');
              drawDiag();
            });
          }, 10000);
        })();
      });
    });
  }
  function act(btn, text, promise, done) {
    if (busy) return;
    busy = true;
    var old = btn.textContent;
    btn.disabled = true;
    btn.textContent = text;
    promise().then(function (r) {
      busy = false;
      btn.disabled = false;
      btn.textContent = old;
      if (r.status !== 200) { note('err', r.error || 'That did not work.'); return; }
      done(r.json || {});
    });
  }
  function onClick(e) {
    var t = e.target;
    if (!t || t.tagName !== 'BUTTON') return;
    if (t.id === 'bmReload') { load(); return; }
    if (t.id === 'bmDiagClose') { clearTimeout(diagTimer); DG = null; drawDiag(); return; }
    if (t.getAttribute('data-diag')) { diagnostics(t, t.getAttribute('data-diag')); return; }
    if (t.getAttribute('data-links')) {
      var ln = t.getAttribute('data-links');
      if (!nimConfirm(t, 'Send ' + ln + ' new links? ServiceNow makes new boot media and requests links, valid for 2 years, and encrypts them so only ' + ln + ' can read them. The server switches only after it tests them; until then the old links stay.')) return;
      act(t, 'Sending...', function () { return api('POST', '/media/server-links', { server: ln, days: 730 }); }, function () {
        note('ok', 'New links sent to ' + ln + '. It tests them and switches within a minute or two; this card shows the result.');
        load();
      });
      return;
    }
    if (t.getAttribute('data-trust')) {
      var tn = t.getAttribute('data-trust');
      if (!nimConfirm(t, 'Trust ' + tn + '\'s new link key? Do this only if Nimbus Server was reinstalled on ' + tn + '. Anyone who can write the requests container could post a key of their own.')) return;
      act(t, 'Saving...', function () { return api('POST', '/media/server-key', { server: tn, thumbprint: t.getAttribute('data-tp') }); }, function () { note('ok', 'New key trusted. You can send links again.'); load(); });
      return;
    }
    if (t.getAttribute('data-update')) {
      var sv = t.getAttribute('data-update');
      if (!nimConfirm(t, 'Update Nimbus Server on ' + sv + ' now? It installs the newest signed release, restarts its service and puts the old version back if anything fails. A build in progress finishes first.')) return;
      act(t, 'Asking...', function () { return api('POST', '/media/server-update', { server: sv }); }, function () {
        note('ok', 'Asked ' + sv + ' to update. It answers within a minute or two, restarts, and shows the new version here.');
      });
      return;
    }
    if (t.getAttribute('data-tab')) { showTab(t.getAttribute('data-tab')); return; }
    if (t.getAttribute('data-build')) {
      var v = M.server ? M.server.nextVersion : '';
      if (!nimConfirm(t, 'Ask Nimbus Server to build USB stick version ' + v + '? It takes about 20 to 40 minutes. Technicians get it only after you give it to them.')) return;
      act(t, 'Sending...', function () { return api('POST', '/media/build', {}); }, function (j) { note('ok', 'Asked Nimbus Server for USB stick version ' + (j.version || '') + '. This page checks on it every 20 seconds.'); showTab('builds'); load(); });
      return;
    }
    if (t.id === 'bmEngine') {
      act(t, 'Sending...', function () { return api('POST', '/media/engine', {}); }, function () { note('ok', 'Asked Nimbus Server to publish its engine.'); load(); });
      return;
    }
    if (t.getAttribute('data-state')) {
      var to = t.getAttribute('data-state'), id = t.getAttribute('data-id');
      if (to === 'retired' && !nimConfirm(t, 'Retire this? Technicians can no longer download it.')) return;
      if (to === 'available' && !nimConfirm(t, 'Take this USB stick back? Technicians can no longer download it until you give them one again.')) return;
      act(t, 'Saving...', function () { return api('POST', '/media/' + encodeURIComponent(id) + '/state', { state: to }); }, function () {
        var row = M.rows.filter(function (x) { return x.id === id; })[0];
        note('ok', to === 'current' ? (row && row.type === 'engine' ? 'New jobs now use this engine.' : 'Given to technicians.') : to === 'available' ? 'Taken back from technicians.' : to === 'retired' ? 'Retired.' : 'Saved.');
        load();
      });
      return;
    }
    if (t.getAttribute('data-download')) {
      var mid = t.getAttribute('data-download'), signing = t.getAttribute('data-signing');
      act(t, 'Preparing...', function () { return api('POST', '/media/' + encodeURIComponent(mid) + '/download', { signing: signing }); }, function (j) {
        note('info', 'Downloading ' + (j.fileName || 'the ISO') + '. The link works for an hour.' + (j.sha256 ? ' SHA-256 ' + j.sha256 : ''));
        window.location.href = j.url;
      });
    }
  }
  function load() {
    if (!D.api) { note('err', 'The Nimbus API is not on this instance yet.'); $('bmBody').innerHTML = ''; return; }
    api('GET', '/media').then(function (r) {
      if (r.status !== 200 || !r.json) { note('err', r.error || 'Boot media could not be loaded.'); return; }
      M = r.json;
      if (M.problem) note('warn', M.problem);
      render();
    });
  }
  function init() {
    document.addEventListener('click', onClick);
    load();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
