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

/* Nimbus: Imaging, Enrollment Repairs (intune_imaging_repairs, HANDOFF 42). Every repair, newest first: from the boot menu (a job of
   kind repair) and from the script (kind enroll, mode repair). Data from the page's g:evaluate (IntuneImagingEnroll.repairs). A repair
   opens on the job page, whose Enrollment Repair view shows its steps, what it found, its logs and Copy Problem Report. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var R = D.repairs || [], PAGE = 25, page = 0, filter = 'all', DAY = 86400000;
  // Short names for the causes, for "Why Repairs Failed".
  var ERR = { '0x8018002b': 'MDM user scope or UPN', '0x80180014': 'Intune enrollment restriction', '0x80180026': 'ConfigMgr enrollment flag',
    '0x80180018': 'No Intune license', '0x80180003': 'Enrollment not allowed', '0x80180002': 'Device could not authenticate',
    '0x80180013': 'Device limit reached', '0x8018000a': 'Already enrolled' };
  var STOP = { network: 'Only on a network Intune set up', endpoints: 'Cannot reach Entra or Intune', needsHybridJoin: 'Not hybrid joined',
    windowsEdition: 'Windows edition cannot enroll', windowsVersion: 'Windows version too old', tpm: 'TPM not ready', pendingRestart: 'Restart pending',
    diskFree: 'Disk almost full', domainJoined: 'Older script' };
  var KIND = { done: ['ok', 'Repaired'], fail: ['bad', 'Failed'], attention: ['warn', 'Needs attention'], running: ['info', 'Running'], cancelled: ['', 'Cancelled'] };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function dt(iso) { var t = Date.parse(String(iso || '')); return isNaN(t) ? null : new Date(t); }
  function when(iso) {
    var d = dt(iso), now = new Date();
    if (!d) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (d.toDateString() === now.toDateString()) return 'Today, ' + t;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }) + ', ' + t;
  }
  function mins(r) { var a = dt(r.started), b = r.done ? dt(r.finished) : new Date(); return a && b && b >= a ? Math.round((b - a) / 60000) : null; }
  function dur(m) { return m === null ? '' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function local(iso) { var d = dt(iso); return d ? d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) : ''; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function href(r) { return window.nimHref ? window.nimHref('intune_imaging_job.do?job=' + encodeURIComponent(r.id)) : 'intune_imaging_job.do?job=' + encodeURIComponent(r.id); }

  // done: repaired (or nothing needed); fail: it ended without a repair; attention: stopped mid-step, waiting on a tech; cancelled: never ran.
  function kind(r) {
    if (r.outcome === 'repaired' || r.outcome === 'not_needed') return 'done';
    if (r.state === 'cancelled' || r.stateText === 'Code ran out') return 'cancelled';
    if (r.outcome) return 'fail';
    if (r.state === 'needs_attention') return 'attention';
    return r.done ? 'fail' : 'running';
  }
  function cause(r) {
    if (r.errorCode) return ERR[r.errorCode] || 'Windows error ' + r.errorCode;
    if (r.stopId) return STOP[r.stopId] || 'Stopped by the check';
    if (r.failedPart) return 'Stopped at: ' + r.failedPart;
    if (r.failedStep) return 'Stopped at: ' + r.failedStep;
    return 'Other';
  }
  // What the read part found (boot menu, as the device sent it) or the check's findings to fix (script), as short tags.
  function words(k) { var s = String(k).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); }
  function tags(r) {
    var out = [], f = r.found, k, v;
    if (f) for (k in f) {
      if (!f.hasOwnProperty(k) || out.length >= 5) continue;
      v = f[k];
      if (v === false || v === null || v === '' || v === 0 || typeof v === 'object') continue;
      out.push(v === true ? words(k) : words(k) + ': ' + String(v).slice(0, 40));
    }
    return out.concat(r.fix || []).slice(0, 6);
  }
  function device(r) { return r.name || r.serial || 'Name not known'; }
  function model(r) { return [r.manufacturer, r.model].filter(Boolean).join(' '); }
  function how(r) { return r.path === 'boot' ? (r.howText ? r.howText.replace(/\.$/, '') : 'Boot menu') : 'Repair script'; }
  function hay(r) {
    if (!r.hay) r.hay = [r.number, r.name, r.serial, r.manufacturer, r.model, r.by, r.howText, r.errorCode, local(r.started)].concat(tags(r)).filter(Boolean).join(' | ').toLowerCase();
    return r.hay;
  }
  function shown() {
    var q = ($('rpSearch').value || '').trim().toLowerCase(), p = $('rpPath').value;
    return R.filter(function (r) { return (filter === 'all' || kind(r) === filter) && (!p || r.path === p) && (!q || hay(r).indexOf(q) > -1); });
  }
  function recent(r) { var d = dt(r.finished || r.started || r.created); return d && d.getTime() > Date.now() - 30 * DAY; }

  function tiles() {
    var ok = 0, bad = 0, ended = 0, att = 0, t = [];
    R.forEach(function (r) {
      var k = kind(r);
      if (r.state === 'needs_attention') att++;
      if (!recent(r)) return;
      if (k === 'done') { ok++; ended++; var m = mins(r); if (m !== null) t.push(m); }
      if (k === 'fail') { bad++; ended++; }
    });
    t.sort(function (a, b) { return a - b; });
    var mid = t.length ? t[Math.floor(t.length / 2)] : null;
    var tile = function (tone, k, v, d) { return '<div class="rp-tile ' + tone + '"><div class="rp-k">' + esc(k) + '</div><div class="rp-v">' + v + '</div><div class="rp-d">' + esc(d) + '</div></div>'; };
    $('rpTiles').innerHTML = tile('g', 'Repaired, 30 Days', ok + (ended ? '<small>of ' + ended + '</small>' : ''), 'Joined Entra and enrolled in Intune again.') +
      tile('r', 'Failed, 30 Days', bad, 'Each keeps its logs and the step it stopped at.') +
      tile('w', 'Needs Attention Now', att, 'Open the repair to retry it or read why.') +
      tile('', 'Typical Repair', mid === null ? '&#8211;' : esc(dur(mid)), 'From start to the first Intune check-in.');
  }
  function why() {
    var g = {}, list = [], total = 0;
    R.forEach(function (r) {
      if (kind(r) !== 'fail' || !recent(r)) return;
      var c = cause(r);
      if (!g[c]) { g[c] = { name: c, n: 0, why: r.why }; list.push(g[c]); }
      g[c].n++;
      total++;
    });
    list.sort(function (a, b) { return b.n - a.n; });
    $('rpWhy').innerHTML = (list.length ? list.slice(0, 8).map(function (c) {
      return '<div class="rp-cause"><b>' + esc(c.name) + '</b><span class="c">' + c.n + '</span><div class="rp-bar"><i style="width:' + Math.round(c.n * 100 / total) + '%"></i></div>' +
        (c.why ? '<span class="w">' + esc(c.why) + '</span>' : '') + '</div>';
    }).join('') : '<p class="nim-hint" style="margin:0">No repair failed in the last 30 days.</p>') +
      '<span class="rp-faint">Each failed repair keeps its logs, the step it stopped at and Windows\' own words, so the cause can be fixed in the next Nimbus update.</span>';
  }
  function seg() {
    var n = { all: 0, done: 0, fail: 0, attention: 0, running: 0, cancelled: 0 }, p = $('rpPath').value;
    R.forEach(function (r) { if (!p || r.path === p) { n.all++; n[kind(r)]++; } });
    $('rpSeg').innerHTML = [['all', 'All'], ['done', 'Repaired'], ['fail', 'Failed'], ['attention', 'Needs Attention'], ['running', 'Running'], ['cancelled', 'Cancelled']].filter(function (f) {
      return f[0] !== 'cancelled' || n.cancelled || filter === 'cancelled';
    }).map(function (f) {
      return '<button type="button" class="rp-chip' + (filter === f[0] ? ' on' : '') + '" data-f="' + f[0] + '" aria-pressed="' + (filter === f[0]) + '">' + esc(f[1]) + '<b>' + n[f[0]] + '</b></button>';
    }).join('');
  }
  function row(r) {
    var k = kind(r), K = KIND[k], tg = tags(r), m = mins(r);
    var sub = k === 'running' ? r.now || r.stateText : k === 'cancelled' ? r.stateText : k === 'done' ? '' : r.errorCode ? cause(r) + ' (' + r.errorCode + ')' : k === 'fail' ? cause(r) : r.why || r.stateText;
    var cells = [['Repair', '<a class="nim-link rp-mono" href="' + esc(href(r)) + '">' + esc(r.number) + '</a><span class="rp-sub">' + esc([r.by, how(r)].filter(Boolean).join(', ')) + (r.lab ? ', lab' : '') + '</span>', 't'],
      ['Device', esc(device(r)) + '<span class="rp-sub">' + esc([model(r), r.serial && r.name ? 'serial ' + r.serial : ''].filter(Boolean).join(', ')) + '</span>'],
      ['What It Found', tg.length ? '<div class="rp-tags">' + tg.map(function (x) { return '<span class="rp-tg">' + esc(x) + '</span>'; }).join('') + '</div>' : '<span class="rp-faint">' + (k === 'running' ? 'Checking' : r.verdict || 'Nothing reported') + '</span>'],
      ['Outcome', '<span class="nim-state ' + K[0] + '"><i></i>' + esc(k === 'fail' && r.outcomeText && r.outcome !== 'failed' ? r.outcomeText : K[1]) + '</span>' + (sub ? '<span class="rp-sub">' + esc(sub) + '</span>' : '')],
      ['Started', esc(when(r.started || r.created))], ['Time', k === 'cancelled' || m === null ? '<span class="rp-faint">&#8211;</span>' : esc(dur(m)), 'n']];
    return '<tr data-id="' + esc(r.id) + '">' + cells.map(function (c) { return '<td' + (c[2] ? ' class="' + c[2] + '"' : '') + ' data-label="' + esc(c[0]) + '">' + c[1] + '</td>'; }).join('') + '</tr>';
  }
  function renderList() {
    var rows = shown(), pages = Math.max(1, Math.ceil(rows.length / PAGE));
    if (page >= pages) page = pages - 1;
    var part = rows.slice(page * PAGE, page * PAGE + PAGE), q = ($('rpSearch').value || '').trim();
    seg();
    $('rpRows').innerHTML = part.length ? '<table class="rp-tbl"><thead><tr><th>Repair</th><th>Device</th><th>What It Found</th><th>Outcome</th><th>Started</th><th style="text-align:right">Time</th></tr></thead><tbody>' +
      part.map(row).join('') + '</tbody></table>'
      : '<div class="card-body"><div class="nim-empty">' + (R.length ? (q ? 'No repair matches the search.' : 'No repair has this outcome.') : 'No repairs yet. A repair started from the Nimbus boot menu or with the repair script shows here.') + '</div></div>';
    $('rpFoot').innerHTML = rows.length > PAGE ? '<span>' + (page * PAGE + 1) + ' to ' + (page * PAGE + part.length) + ' of ' + rows.length + '</span>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-pg="-1"' + (page ? '' : ' disabled') + '>Previous</button><button type="button" class="btn btn-secondary btn-sm" data-pg="1"' + (page < pages - 1 ? '' : ' disabled') + '>Next</button>'
      : rows.length ? '<span>' + plural(rows.length, 'repair', 'repairs') + '</span>' : '';
    $('rpFoot').style.display = rows.length ? '' : 'none';
  }
  function csvCell(v) {
    var s = String(v === null || v === undefined ? '' : v);
    if (/^[=+\-@]/.test(s)) s = '\'' + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function exportCsv() {
    var out = [['Repair', 'How it started', 'Device', 'Serial', 'Model', 'Outcome', 'Cause', 'Windows error', 'What it found', 'Why', 'Started by', 'Started', 'Finished', 'Minutes']];
    shown().forEach(function (r) {
      var k = kind(r);
      out.push([r.number, how(r), r.name, r.serial, model(r), KIND[k][1], k === 'fail' ? cause(r) : '', r.errorCode || '', tags(r).join('; '), r.why, r.by, local(r.started), local(r.finished), r.done ? mins(r) : '']);
    });
    var text = '﻿' + out.map(function (x) { return x.map(csvCell).join(','); }).join('\r\n') + '\r\n', d = new Date(), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = 'nimbus-repairs-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 1000);
  }
  function init() {
    // Turned off in Settings: the page shows only its turned-off notice, drawn by the server.
    if (D.off || !$('rpRows')) return;
    if (D.error) $('rpNote').innerHTML = '<div class="nim-msg warn">The repairs could not be loaded. Reload the page, and if it keeps happening, tell a Nimbus admin.</div>';
    tiles();
    why();
    renderList();
    $('rpSearch').addEventListener('input', function () { page = 0; renderList(); });
    $('rpPath').addEventListener('change', function () { page = 0; renderList(); });
    $('rpRefresh').addEventListener('click', function () { this.disabled = true; window.location.reload(); });
    $('rpCsv').addEventListener('click', exportCsv);
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      var b = t.closest('[data-f]');
      if (b) { filter = b.getAttribute('data-f'); page = 0; renderList(); return; }
      b = t.closest('[data-pg]');
      if (b) { page += parseInt(b.getAttribute('data-pg'), 10); renderList(); window.scrollTo(0, 0); return; }
      var tr = t.closest('#rpRows tr[data-id]');
      if (tr && !t.closest('a')) { var a = tr.querySelector('a'); if (a) window.location.href = a.getAttribute('href'); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
