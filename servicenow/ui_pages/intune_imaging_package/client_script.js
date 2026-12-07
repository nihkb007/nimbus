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
