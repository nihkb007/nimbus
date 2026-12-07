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