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

/* Nimbus: Image a Device (intune_imaging_start). One calm flow of six steps, only the current one open; a finished step
   folds into a one-line summary with Change: How, Device, Task Sequence, Software, Owner and Ticket, Review and Assign.
   Then the confirmation, with what to tell the user when it is with them (Azure Boot, coming soon).
   Data: start/* (IntuneImagingStart). In front of me starts with tech/claims/{code}/claim; get it ready and with a user
   assign the serial with tech/assignments (used once, lasts nimbus.assignment.hours). The Software step reads IntuneSync's
   deployment profiles and mapped apps (start/software) and the choice is kept on the job for IntuneSync.
   ?job=<sys_id> (the job page's Change) opens only the Software step for that job and saves it with start/jobs/{id}/software. */
(function () {
  'use strict';
  // Not used in the phone app (inapp=1): the page shows its note instead (nimbus.css, nim-appnote), so nothing here runs.
  if ((' ' + document.documentElement.className + ' ').indexOf(' nim-inapp ') > -1) return;
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var ORDER = ['how', 'dev', 'seq', 'sw', 'who', 'review'];
  var TITLES = { how: 'How', dev: 'Device', seq: 'Task Sequence', sw: 'Software', who: 'Owner and Ticket', review: 'Review and Assign' };
  var HINTS = { how: 'Where the device is and how it will start.', dev: 'Search by name, serial or the person who uses it.', seq: 'The Windows build it gets.',
    sw: 'Apps IntuneSync installs after it joins Intune.', who: 'Who it is for, its name and the ticket.', review: 'Read it back once, then assign.' };
  var WAYS = {
    here: { t: 'It\'s in Front of Me', d: 'Boot it from the Nimbus USB stick or its Nimbus boot entry, then claim it with the code on its screen.', sum: 'You claim it with the code on its screen.', btn: 'Start Imaging' },
    ready: { t: 'Get It Ready, Then Boot It', d: 'Starts on its own on the office network or on a device Nimbus has imaged before. Anywhere else it shows a code: scan it with the app.',
      sum: 'It starts on its own on the office network or on a device Nimbus has imaged before. Anywhere else it shows a code: scan it with the app.', btn: 'Get It Ready' },
    user: { t: 'It\'s With a User', d: 'Assign it here. The user restarts on a cable, presses F12 and picks Nimbus Azure Boot.', sum: 'They start it with Nimbus Azure Boot (coming soon).', btn: 'Assign the Job' }
  };
  var IC = {
    laptop: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    home: '<path d="M4 11 12 4l8 7"/><path d="M6 10v9h12v-9"/><path d="M10 19v-5h4v5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.1"/>',
    warn: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.1"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8" r="1.2"/>',
    hourglass: '<path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9"/>'
  };
  var S, LIB = null, libBusy = false, libErr = '', timer = null, JOB = null;
  function fresh() {
    return { way: '', open: 'how', ok: {}, err: '', code: '', q: '', results: [], searched: null, info: null, bare: false,
      seq: '', showLab: null, sw: 'none', prof: '', apps: [], aq: '', owner: 'cmdb', ownerId: '', ownerName: '', pq: '', people: '',
      site: '', siteNew: false, siteQ: '', siteList: false, siteAct: 0, siteOpen: false, ticket: '', keep: true, confirm: '', busy: false, done: null, copied: false, aAct: '', cxl: '', cxlErr: '', exist: null };
  }

  // ---------- helpers ----------
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function svg(p, w) { return '<svg width="' + (w || 18) + '" height="' + (w || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function note(kind, text) { $('sxNote').innerHTML = text ? '<div class="nim-msg ' + kind + '">' + esc(text) + '</div>' : ''; }
  function api(method, path, body) {
    return fetch(D.api + path, { method: method, credentials: 'same-origin', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' },
      body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        var err = j && j.error ? j.error.message : '';
        if (j && j.result !== undefined) j = j.result;
        return { status: r.status, json: j, error: err || (r.status < 300 ? '' : 'Something went wrong (HTTP ' + r.status + ').') };
      });
    }, function () { return { status: 0, json: null, error: 'ServiceNow did not answer. Check your connection and try again.' }; });
  }
  function dev() { return S.info ? S.info.device : null; }
  function isCode() { return !!(S.info && S.info.kind === 'code'); }
  function curSeq() { return ((S.info && S.info.sequences) || []).filter(function (s) { return s.id === S.seq; })[0] || null; }
  function isWipe() { if (JOB) return !!JOB.sanitization; var s = curSeq(); return !!(s && s.wipe); }
  function joinWord(s) { return s.wipe ? 'erases every drive' : s.finish === 'hybrid' ? 'joins the domain' : 'joins Entra'; }
  function modelText(d) { return [d.maker, d.modelName || d.model].filter(Boolean).join(' '); }
  function ownerName() { var d = dev(); if (S.owner === 'cmdb') return d && d.ownerId ? d.owner : ''; if (S.owner === 'someone') return S.ownerId ? S.ownerName : ''; return ''; }
  function ownerFirst() { return ownerName().split(/[\s,]+/)[0] || ''; }
  function ownerValue() { var d = dev(); if (S.owner === 'cmdb') return d && d.ownerId || null; if (S.owner === 'someone') return S.ownerId || null; return null; }
  function filesAvailable() { return !!(S.info && S.info.userFilesAvailable === true); }
  function keepValue() { var d = dev(); return filesAvailable() && !isWipe() && !S.bare && S.owner === 'cmdb' && !!(d && d.ownerId) && S.keep; }
  function hours() { return (S.info && S.info.hours) || 24; }

  // The name: the site part may change; the L, D or T letter comes from the device when it boots (or from its last name
  // when that ends in this serial), then the last ten characters of the serial. A claimed device's server gives the rest.
  function tail() { return String((dev() || {}).serial || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-10); }
  function letter() {
    var n = (S.info && S.info.naming) || {}, last = String(n.lastName || (dev() || {}).name || '').toUpperCase();
    var m = /^[A-Z0-9]+-([LDT])([A-Z0-9]+)$/.exec(last);
    return m && m[2] === tail() ? m[1] : '';
  }
  function siteNow() {
    if (S.site) return S.site;
    var n = (S.info && S.info.naming) || {};
    if (!isCode() && S.owner === 'someone') return '';
    return n.site || '';
  }
  // The name box shows the letter still to come as an "L or D" slot; text never shows a made-up name (no "?").
  function nameHTML() {
    if (!S.info) return '';
    var site = siteNow(), part = site ? esc(site) : '<i>Site</i>';
    if (isCode()) return part + esc(S.info.naming.suffix || '');
    var l = letter();
    return part + '-' + (l ? esc(l) : '<span class="sx-slot" title="L for a laptop or D for a desktop, set when it boots">L or D</span>') + esc(tail());
  }
  // Whether the whole name is known now (a claimed device, or a last name that ends in this serial).
  function nameKnown() { return isCode() || !!letter(); }
  // The name written as its parts, for a device whose letter is set when it boots.
  function nameParts(site, long) {
    return (site ? 'site <b class="nim-mono">' + esc(site) + '</b>' : 'the site') + ', then ' + (long ? 'L for a laptop or D for a desktop' : 'L or D') +
      ', then <b class="nim-mono">' + esc(tail()) + '</b>';
  }
  // ---------- the site combo box: pick a site, or (naming.siteTypable) type a code Sites does not have yet ----------
  function siteChoices() { return isCode() ? (S.info.naming.sites || []) : (S.info.sites || []); }
  function typable() { return !!(S.info && S.info.naming && S.info.naming.siteTypable === true); }
  function siteRe() {
    var p = S.info && S.info.naming && S.info.naming.sitePattern;
    try { return new RegExp(p || '^[A-Z0-9]{2,5}$'); } catch (e) { return /^[A-Z0-9]{2,5}$/; }
  }
  function siteKey(v) { return String(v || '').replace(/\s+/g, '').toUpperCase(); }
  // What the typed text becomes: a known site, a new code (when the tech may type one), or nothing.
  function typedSite(v) {
    var q = siteKey(v), all = siteChoices();
    if (!q) return null;
    for (var i = 0; i < all.length; i++) if (all[i].code === q) return { code: q, isNew: false };
    return typable() && siteRe().test(q) && q !== 'UNK' && q !== 'LAB' ? { code: q, isNew: true } : null;
  }
  function siteOpts() {
    var raw = String(S.siteQ || '').replace(/^\s+|\s+$/g, ''), q = siteKey(raw), lq = raw.toLowerCase(), all = siteChoices(), out = [], exact = false;
    var n = (S.info && S.info.naming) || {};
    if (!isCode() && !q) out.push({ code: '', label: 'Automatic' + (n.site && S.owner !== 'someone' ? ' (' + n.site + ')' : ''), hint: 'From the owner\'s location or the last known name' });
    for (var i = 0; i < all.length; i++) {
      var x = all[i];
      if (x.code === q) exact = true;
      if (!q || x.code.indexOf(q) === 0 || String(x.name || '').toLowerCase().indexOf(lq) >= 0) out.push({ code: x.code, label: x.code, hint: x.name || '' });
    }
    if (q && !exact && typedSite(q)) out.push({ code: q, label: 'Use ' + q + ' as a new site', hint: 'Not in Sites yet. The admins are told to add it.', isNew: true });
    return out;
  }
  function siteListHTML() {
    if (!S.siteList) return '';
    var o = siteOpts();
    if (!o.length) return '<div class="sx-sitelist" id="sxSiteList" role="listbox" aria-label="Sites"><p class="sx-sitenone">' +
      (typable() ? 'No site matches. A new site code is 2 to 5 letters or digits, like NYC.' : 'No site matches. Pick one of the sites.') + '</p></div>';
    if (S.siteAct >= o.length) S.siteAct = o.length - 1;
    return '<div class="sx-sitelist" id="sxSiteList" role="listbox" aria-label="Sites">' + o.map(function (x, i) {
      return '<button type="button" tabindex="-1" role="option" id="sxOpt' + i + '" class="sx-siteopt' + (i === S.siteAct ? ' on' : '') + (x.isNew ? ' new' : '') + '" aria-selected="' + (i === S.siteAct ? 'true' : 'false') + '"' +
        ' data-site-pick="' + esc(x.code) + '"' + (x.isNew ? ' data-site-new="1"' : '') + '>' + (x.isNew ? svg(IC.plus, 14) : '') + '<b>' + esc(x.label) + '</b>' + (x.hint ? '<span>' + esc(x.hint) + '</span>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function siteCombo() {
    var o = S.siteList ? siteOpts() : [];
    return '<div class="sx-combo"><input class="nim-in" id="sxSite" role="combobox" aria-autocomplete="list" aria-controls="sxSiteList" aria-label="Site"' +
      ' aria-expanded="' + (S.siteList ? 'true' : 'false') + '"' + (S.siteList && o[S.siteAct] ? ' aria-activedescendant="sxOpt' + S.siteAct + '"' : '') +
      ' autocomplete="off" spellcheck="false" placeholder="' + (typable() ? 'Type or pick a site, like NYC' : 'Pick a site, or type to find one') + '" value="' + esc(S.siteQ) + '"/>' + siteListHTML() + '</div>';
  }
  // Repaints only the list (typing keeps the focus and the caret where they are).
  function paintSites() {
    var box = document.querySelector('.sx-combo'), inp = $('sxSite');
    if (!box || !inp) return;
    var old = $('sxSiteList');
    if (old) old.parentNode.removeChild(old);
    box.insertAdjacentHTML('beforeend', siteListHTML());
    var o = S.siteList ? siteOpts() : [];
    inp.setAttribute('aria-expanded', S.siteList ? 'true' : 'false');
    if (S.siteList && o[S.siteAct]) inp.setAttribute('aria-activedescendant', 'sxOpt' + S.siteAct); else inp.removeAttribute('aria-activedescendant');
    var on = $('sxOpt' + S.siteAct);
    if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
  }
  function pickSite(code, isNew) {
    readTicket();
    S.site = code; S.siteNew = !!(code && isNew); S.siteQ = code; S.siteList = false; S.siteAct = 0; S.siteOpen = false; S.err = '';
    render(code ? '#sxSiteOpen' : '#sxSite');
  }
  // Continue with text typed but not picked: a known code or a valid new one is used as if picked.
  function applyTypedSite() {
    if (!$('sxSite') || !siteKey(S.siteQ) || siteKey(S.siteQ) === S.site) return true;
    var t = typedSite(S.siteQ);
    if (!t) {
      S.err = typable() ? 'A site code is 2 to 5 letters or digits, like NYC. Pick a site from the list or type a new code.' : 'Pick one of the sites from the list.';
      S.siteList = true; render('#sxSite');
      return false;
    }
    S.site = t.code; S.siteNew = t.isNew; S.siteQ = t.code; S.siteList = false;
    return true;
  }
  function siteKeys(e) {
    var o = siteOpts();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!S.siteList) { S.siteList = true; S.siteAct = 0; paintSites(); return; }
      if (!o.length) return;
      S.siteAct = (S.siteAct + (e.key === 'ArrowDown' ? 1 : o.length - 1)) % o.length;
      paintSites();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (S.siteList && o[S.siteAct]) { pickSite(o[S.siteAct].code, o[S.siteAct].isNew); return; }
      var t = typedSite(S.siteQ);
      if (t) pickSite(t.code, t.isNew);
      return;
    }
    if (e.key === 'Escape' && S.siteList) { e.preventDefault(); S.siteList = false; paintSites(); }
  }
  function siteWhy() {
    var n = (S.info && S.info.naming) || {};
    if (S.site && S.siteNew) return esc(S.site) + ' is not in Sites yet. The device is named with it, and the admins are told to add it.';
    if (S.site) return 'You picked ' + esc(S.site) + '.';
    if (!isCode() && S.owner === 'someone') return 'The site comes from the new owner\'s location when you assign. Pick one if they have none.';
    if (n.siteFrom === 'lab') return 'A lab device.';
    if (n.site && n.siteText) return esc(n.site) + ' comes from ' + esc(n.siteText) + '.';
    if (n.lastName) return 'Its last known name, ' + esc(n.lastName) + ', does not start with a site code, so pick where the device will live.';
    return 'Pick where the device will live.';
  }

  // ---------- software (IntuneSync, read only) ----------
  var TINTS = 6;
  function tint(n) { var h = 0; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) % 997; return 'c' + (h % TINTS); }
  function mono(n) { var c = String(n).replace(/[^A-Za-z0-9]/g, ''); return esc((c.charAt(0) || '?').toUpperCase()); }
  function appById(id) { return LIB ? LIB.apps.filter(function (a) { return a.id === id; })[0] || null : null; }
  function profById(id) { return LIB ? LIB.profiles.filter(function (p) { return p.id === id; })[0] || null : null; }
  function loadLib() {
    if (LIB || libBusy) return;
    libBusy = true; libErr = '';
    api('GET', '/start/software').then(function (r) {
      libBusy = false;
      if (r.status !== 200 || !r.json) { libErr = r.error || 'IntuneSync\'s software could not be read.'; render(); return; }
      LIB = r.json;
      // Names of a job's stored apps that IntuneSync no longer maps stay as they were saved.
      render(S.open === 'sw' && S.sw === 'apps' ? '#sxAq' : null);
    });
  }
  // What the device gets, for the summaries: { mode, name, apps: [{ id, name, forOwner }] }; null for a wipe.
  function chosen() {
    if (isWipe()) return null;
    if (S.sw === 'profile') { var p = profById(S.prof); return { mode: 'profile', name: p ? p.name : (S.profName || ''), apps: p ? p.apps : [] }; }
    if (S.sw === 'apps') return { mode: 'apps', name: '', apps: S.apps.map(function (id) { return appById(id) || { id: id, name: (S.appNames && S.appNames[id]) || 'An app' }; }) };
    return { mode: 'none', name: '', apps: [] };
  }
  function softwareBody() {
    if (isWipe()) return undefined;
    if (S.sw === 'profile') return { mode: 'profile', profile: { id: S.prof } };
    if (S.sw === 'apps') return { mode: 'apps', apps: S.apps.slice() };
    return { mode: 'none' };
  }
  function softwareLine(c) {
    if (!c) return 'Nothing after a wipe';
    if (c.mode === 'profile') return 'The ' + c.name + ' profile, ' + plural(c.apps.length, 'app');
    if (c.mode === 'apps' && c.apps.length) return plural(c.apps.length, 'app') + ' you picked';
    return 'Nothing extra';
  }
  function appChip(a, removable) {
    return '<span class="sx-app' + (a.forOwner ? ' u' : '') + (removable ? ' rm' : '') + '" title="' + esc(a.name + (a.forOwner ? ', installs for the owner' : '')) + '"><span class="sx-mg ' + tint(a.name) + '">' + mono(a.name) + '</span><span class="nm">' + esc(a.name) + '</span>' +
      (removable ? '<button type="button" class="x" data-rm="' + esc(a.id) + '" aria-label="Remove ' + esc(a.name) + '">' + svg('<path d="M7 7l10 10M17 7 7 17"/>', 14) + '</button>' : '') + '</span>';
  }

  // ---------- task sequences (compact rows; lab sequences behind a switch, on by default only for lab serials) ----------
  function seqSplit(list) { return { real: list.filter(function (s) { return !s.lab; }), lab: list.filter(function (s) { return !!s.lab; }) }; }
  function firstOf(list) { return list.filter(function (s) { return s.recommended; })[0] || list[0] || null; }
  function seqRow(s) {
    var on = S.seq === s.id;
    return '<label class="sx-sq' + (on ? ' on' : '') + '"><input type="radio" name="sxSeq" value="' + esc(s.id) + '"' + (on ? ' checked="checked"' : '') + '/>' +
      '<span class="m"><span class="h"><b>' + esc(s.name) + '</b>' + (s['default'] ? '<span class="sx-chip rec">Default</span>' : '') + (s.recommended ? '<span class="sx-chip rec">Recommended</span>' : '') +
      (s.wipe ? '<span class="sx-chip warn">Erases every drive</span>' : '') + '</span>' +
      (s.description ? '<span class="d" title="' + esc(s.description) + '">' + esc(s.description) + '</span>' : '') + '</span>' +
      '<span class="x"><span>' + esc(s.windows || '') + '</span><span>' + (s.finish === 'hybrid' ? 'Domain joined' : 'Entra joined') + '</span>' +
      '<span>' + (s.minutes ? 'About ' + esc(s.minutes) + ' min' : '') + '</span></span></label>';
  }
  function seqPicker(list) {
    var g = seqSplit(list);
    // (73) The admin's default sequence (default: true) is preselected when this device is offered it; otherwise the recommended or first one.
    var def = list.filter(function (s) { return s['default']; })[0];
    if (!S.seq) S.seq = (def && (!def.lab || !g.real.length || (dev() && dev().lab)) ? def : (firstOf(g.real) || firstOf(g.lab))).id;
    if (S.showLab === null) S.showLab = !!(dev() && dev().lab);
    var showLab = g.lab.length && (S.showLab || !g.real.length);
    var head = '<div class="sx-seqhead"><span class="sx-lbl" id="sxSeqLbl">Approved for This Device</span>' + (g.lab.length && g.real.length ?
      '<button type="button" class="sx-sw" role="switch" id="sxLabSw" aria-checked="' + (showLab ? 'true' : 'false') + '"><span class="tr"></span>Show Lab Sequences (' + g.lab.length + ')</button>' : '') + '</div>';
    var cols = '<div class="sx-sqh" aria-hidden="true"><span></span><span>Sequence</span><span>Windows</span><span>Joins</span><span>Typical Time</span></div>';
    var body = g.real.map(seqRow).join('');
    if (showLab) body += '<div class="sx-sqsub"><b>Lab Sequences (' + g.lab.length + ')</b>, offered only to lab serials (NIMTEST and NIMCONTRACT)</div>' + g.lab.map(seqRow).join('');
    return head + '<div class="sx-sqs" role="radiogroup" aria-labelledby="sxSeqLbl">' + cols + body + '</div>';
  }
  function pickSeq(id) {
    S.seq = id;
    var rows = document.querySelectorAll('.sx-sq');
    for (var i = 0; i < rows.length; i++) { var r = rows[i].querySelector('input'); rows[i].classList.toggle('on', !!r && r.value === id); }
  }
  function toggleLab() {
    var g = seqSplit((S.info && S.info.sequences) || []);
    S.showLab = !($('sxLabSw') && $('sxLabSw').getAttribute('aria-checked') === 'true');
    // Hiding the lab list moves a lab choice back to the first real sequence, so the choice is always on screen.
    var cur = curSeq();
    if (!S.showLab && cur && cur.lab && g.real.length) S.seq = firstOf(g.real).id;
    render('#sxLabSw');
  }

  // ---------- the steps ----------
  function summary(id) {
    var s = curSeq(), d = dev();
    if (id === 'how') return S.way ? '<b>' + esc(WAYS[S.way].t) + '.</b> ' + esc(WAYS[S.way].sum) : '';
    if (id === 'dev') {
      if (!d) return '';
      return '<b class="nim-mono">' + esc(S.bare ? 'Serial ' + d.serial : (d.name || d.serial)) + '</b>, ' + esc(S.bare ? 'not in the CMDB yet' : (modelText(d) || 'serial ' + d.serial)) +
        (d.ownerId && d.owner ? ', used by ' + esc(d.owner) : '') + (isCode() ? ', code ' + esc(S.info.code) : '');
    }
    if (id === 'seq') return s ? '<b>' + esc(s.name) + '</b>, ' + joinWord(s) + (s.minutes ? ', about ' + esc(s.minutes) + ' minutes' : '') : '';
    if (id === 'sw') {
      var c = chosen();
      if (!c) return 'Nothing to install after a wipe.';
      if (c.mode === 'profile') return '<b>' + esc(c.name) + '</b> profile, ' + plural(c.apps.length, 'app');
      if (c.mode === 'apps' && c.apps.length) return '<b>' + plural(c.apps.length, 'app') + '</b> you picked: ' + esc(c.apps.slice(0, 3).map(function (a) { return a.name; }).join(', ')) + (c.apps.length > 3 ? ' and ' + (c.apps.length - 3) + ' more' : '');
      return '<b>Nothing extra.</b> Your standard apps already go to every device.';
    }
    if (id === 'who') {
      var o = ownerName();
      return (o ? '<b>' + esc(o) + '</b>' : '<b>No owner</b>, a shared device') +
        (nameKnown() ? ', named <b class="nim-mono">' + nameHTML() + '</b>' : ', named when it boots (' + nameParts(siteNow(), false) + ')') + (S.ticket ? ', ticket ' + esc(S.ticket) : ', no ticket');
    }
    return '';
  }
  function stepHTML(id, i) {
    var st = S.open === id ? 'cur' : (S.ok[id] ? 'done' : 'todo');
    var head = '<div class="sx-sh"' + (st === 'done' ? ' data-open="' + id + '" role="button" tabindex="0" aria-label="Change ' + esc(TITLES[id]) + '"' : '') + '><div class="tt"><h2>' + esc(TITLES[id]) + '</h2>' +
      '<p class="sx-sum">' + (st === 'done' ? summary(id) : esc(id === 'dev' && S.way === 'here' ? 'Type the code on its screen.' : HINTS[id])) + '</p></div>' + (st === 'done' ? '<span class="sx-lnk">Change</span>' : '') + '</div>';
    var inner = st === 'cur' ? '<div class="sx-box">' + head + '<div class="sx-body">' + (S.err ? '<div class="nim-msg err" role="alert">' + esc(S.err) + '</div>' : '') + BODY[id]() + '</div></div>' : head;
    return '<li class="sx-st ' + st + '" data-step="' + id + '"><span class="sx-dot" aria-hidden="true">' + (st === 'done' ? svg(IC.check, 18) : String(i + 1)) + '</span>' + inner + '</li>';
  }
  function foot(label, hint, id) {
    return '<div class="sx-foot">' + (hint ? '<p class="nim-hint">' + hint + '</p>' : '') + '<button type="button" class="btn btn-primary" data-next="' + id + '">' + esc(label) + '</button></div>';
  }

  var BODY = {
    how: function () {
      return '<div class="sx-ways" role="radiogroup" aria-label="How">' + ['here', 'ready', 'user'].map(function (k) {
        var ic = k === 'here' ? IC.laptop : k === 'ready' ? IC.clock : IC.home;
        return '<button type="button" class="sx-way" role="radio" aria-checked="' + (S.way === k) + '" data-way="' + k + '"><span class="wi">' + svg(ic, 20) + '</span><b>' + esc(WAYS[k].t) + '</b><span class="t">' + esc(WAYS[k].d) + '</span>' +
          (k === 'user' ? '<span class="sx-chip">Coming Soon</span>' : '') + '</button>';
      }).join('') + '</div>';
    },
    dev: function () {
      if (S.way === 'here') {
        return '<div><label class="sx-lbl" for="sxCode">Code on the Device\'s Screen</label><div class="sx-code"><input class="nim-in" id="sxCode" maxlength="7" autocomplete="off" spellcheck="false" placeholder="K7Q-4MZ" value="' + esc(S.code) + '"/>' +
          '<button type="button" class="btn btn-primary" id="sxFind"' + (S.busy ? ' disabled="disabled"' : '') + '>' + (S.busy ? 'Looking...' : 'Find the Device') + '</button></div>' +
          '<p class="nim-hint" style="margin-top:6px">Or scan the QR code on its screen with your phone. Codes change every 15 minutes.</p></div>' +
          '<details class="sx-more"><summary>How to boot it into Nimbus</summary><div class="in-d"><ol>' +
          '<li>Plug in the Nimbus USB stick, press <span class="sx-key">F12</span> at the Lenovo or Dell logo, and pick the stick. A device Nimbus imaged before also lists Nimbus there.</li>' +
          '<li>At an office it lists the task sequences on its own screen: pick one, check the name, Start. Nothing is needed here. Away from an office it asks for your tech code first (My Tech Code on Overview).</li>' +
          '<li>When it shows a code and a QR code instead, type the code above.</li></ol>The USB stick and the boot entry hold no passwords; anyone may carry them.</div></details>';
      }
      return '<div class="sx-find">' + svg(IC.search, 18) + '<input class="nim-in" id="sxQ" type="search" autocomplete="off" placeholder="Device name, serial or user" aria-label="Find the device" value="' + esc(S.q) + '"/></div>' +
        '<div class="sx-res" id="sxRes">' + results() + '</div>';
    },
    seq: function () {
      var list = (S.info && S.info.sequences) || [];
      if (!list.length) return '<div class="nim-empty">No task sequence is approved for this device yet. A sequence builder approves one under Task Sequences.</div>';
      return seqPicker(list) + foot('Continue', 'Only sequences an admin approved are listed.', 'seq');
    },
    sw: function () { return swBody() + foot('Continue', isWipe() ? '' : 'Imaging never waits for these. You can change them on the job page until IntuneSync applies them.', 'sw'); },
    who: function () {
      var d = dev(), opts = [];
      if (d.ownerId) opts.push(['cmdb', d.owner + ' (from the CMDB)']);
      opts.push(['someone', 'Someone else']);
      opts.push(['none', 'No owner, a shared device']);
      var who = '<div><span class="sx-lbl" id="sxWhoLbl">Who Gets It</span><div class="sx-pills" role="radiogroup" aria-labelledby="sxWhoLbl">' + opts.map(function (o) {
        return '<button type="button" class="sx-pill" role="radio" aria-checked="' + (S.owner === o[0]) + '" data-owner="' + o[0] + '">' + esc(o[1]) + '</button>';
      }).join('') + '</div>';
      if (S.owner === 'someone') {
        who += S.ownerId ? '<p class="nim-hint" style="margin-top:8px">' + esc(S.ownerName) + ' gets the device. <button type="button" class="sx-lnk" id="sxPClear">Pick someone else</button></p>'
          : '<input class="nim-in" id="sxPq" style="margin-top:10px" autocomplete="off" placeholder="Type a name, user ID or email" aria-label="Find the new owner" value="' + esc(S.pq) + '"/><div class="sx-people" id="sxPeople">' + S.people + '</div>';
      }
      if (!isWipe() && !S.bare) {
        if (!filesAvailable()) who += '<p class="nim-hint" style="margin-top:12px">User files are erased with the disk. Keeping user files is not available yet.</p>';
        else if (S.owner === 'cmdb' && d.ownerId) who += '<label class="sx-keep"><input type="checkbox" id="sxKeep"' + (S.keep ? ' checked="checked"' : '') + '/><span><b>Keep ' + esc(d.owner) + '\'s files.</b> Copied off before the drives are erased and put back after. OneDrive folders are already safe. Adds a few minutes.</span></label>';
      }
      who += '</div>';
      var site = siteNow(), open = S.siteOpen || !site;
      var nm = '<div><span class="sx-lbl">Device Name</span><div class="sx-namebox"><span class="sx-nv">' + nameHTML() + '</span>' +
        (open ? siteCombo() : '<button type="button" class="sx-lnk" id="sxSiteOpen">Change the site</button>') + '</div>' +
        '<p class="nim-hint" style="margin-top:6px">' + siteWhy() + ' Only the site part can change.' + (nameKnown() ? '' : ' The letter after the dash is set when it boots: L for a laptop or D for a desktop.') + '</p></div>';
      var tk = '<div><label class="sx-lbl" for="sxTicket">Ticket (Optional)</label><input class="nim-in" id="sxTicket" autocomplete="off" placeholder="INC or RITM number" value="' + esc(S.ticket) + '"/><p class="nim-hint" style="margin-top:6px">Links the job to the ticket.</p></div>';
      return who + '<div class="sx-grid2">' + nm + tk + '</div>' + foot('Continue to Review', '', 'who');
    },
    review: function () {
      var s = curSeq(), d = dev(), c = chosen(), o = ownerName(), w = S.way;
      var start = w === 'user' ? 'When ' + (o ? '<b>' + esc(o) + '</b>' : 'the user') + ' restarts on a cable and picks Nimbus Azure Boot, ' : w === 'ready' ? 'When it next boots into Nimbus, ' : 'Right away, ';
      // Until its name is known the device goes by its serial; the name is written as its parts below.
      var devTxt = nameKnown() ? '<b class="nim-mono">' + nameHTML() + '</b> (' + esc(S.bare ? 'serial ' + d.serial : (modelText(d) || 'serial ' + d.serial)) + ')'
        : '<b class="nim-mono">' + esc(d.serial) + '</b> (' + esc(S.bare ? 'not in the CMDB yet' : (modelText(d) || 'its serial')) + ')';
      var sw = !c ? ' Nothing is installed after the wipe.' : c.mode === 'profile' ? ' After it joins Intune, IntuneSync installs the <b>' + esc(c.name) + '</b> profile (' + plural(c.apps.length, 'app') + ').'
        : c.mode === 'apps' && c.apps.length ? ' After it joins Intune, IntuneSync installs <b>' + plural(c.apps.length, 'app') + '</b> you picked.' : ' Nothing extra is added; your standard apps already go to every device.';
      var say = start + devTxt + (s.wipe ? ' is erased with <b>' + esc(s.name) + '</b>.' : ' gets <b>' + esc(s.name) + '</b> and ' + joinWord(s) + '.') + sw +
        (o && w !== 'user' ? ' It goes to <b>' + esc(o) + '</b>.' : !o ? ' It has no owner.' : '');
      var forOwner = c ? c.apps.filter(function (a) { return a.forOwner; }) : [];
      var facts = '<li><span class="sx-fi w">' + svg(IC.warn, 16) + '</span><span>' + (s.wipe ? 'Erases every drive for good. Nothing can be recovered.' : keepValue() ? 'Erases the disk. ' + esc(o) + '\'s files are copied off first and put back after.' : 'Erases the disk. Files in OneDrive are safe; anything else on the device is not.') + '</span></li>' +
        (s.minutes ? '<li><span class="sx-fi">' + svg(IC.clock, 16) + '</span><span>About ' + esc(s.minutes) + ' minutes once it starts, then it shows Ready on its screen.</span></li>' : '') +
        (nameKnown() ? '' : '<li><span class="sx-fi">' + svg(IC.laptop, 16) + '</span><span>The device name is set when it boots: ' + nameParts(siteNow(), true) + '.</span></li>') +
        (forOwner.length && !o ? '<li><span class="sx-fi v">' + svg(IC.user, 16) + '</span><span>' + esc(forOwner.map(function (a) { return a.name; }).join(', ')) + (forOwner.length === 1 ? ' installs' : ' install') + ' for a person, so ' + (forOwner.length === 1 ? 'it goes' : 'they go') + ' to the owner once the device has one.</span></li>' : '') +
        '<li><span class="sx-fi">' + svg(IC.tag, 16) + '</span><span>' + (S.ticket ? 'Linked to ' + esc(S.ticket) + '.' : 'No ticket linked.') + '</span></li>' +
        (w === 'user' ? '<li><span class="sx-fi i">' + svg(IC.info, 16) + '</span><span>Nimbus Azure Boot is coming soon: it is still being proven on real Dell and Lenovo laptops. Until then the device can start this job from the Nimbus USB stick.</span></li>' : '');
      var wipe = s.wipe ? '<div><label class="sx-lbl" for="sxConfirm">Confirm the Wipe</label><input class="nim-in nim-mono" id="sxConfirm" maxlength="4" autocomplete="off" spellcheck="false" placeholder="Last 4 of the serial" value="' + esc(S.confirm) + '" style="max-width:200px"/>' +
        '<p class="nim-hint" style="color:var(--fg-red);margin-top:6px">This erases every drive on the device for good (NIST 800-88). Nothing can be kept or recovered. Type the last four characters of its serial number to confirm.</p></div>' : '';
      var exp = w === 'here' ? 'The device starts within a few seconds.' : 'Expires in ' + plural(hours(), 'hour') + ' if the device has not started. Used once.';
      if (S.exist) return '<p class="sx-say">' + say + '</p>' + existHTML();
      return '<p class="sx-say">' + say + '</p><ul class="sx-facts">' + facts + '</ul>' + wipe +
        '<div class="sx-assign"><span class="sx-expire">' + svg(IC.hourglass, 16) + esc(exp) + '</span><button type="button" class="btn btn-primary sx-big" id="sxGo"' + (S.busy ? ' disabled="disabled"' : '') + '>' + (S.busy ? 'Saving...' : esc(WAYS[w].btn)) + '</button></div>';
    }
  };

  // The Software step's choices (also the job page's Change, without the steps around it).
  function swBody() {
    if (isWipe()) return '<div class="sx-note warn">' + svg(IC.warn, 18) + '<span>This sequence wipes the device, so nothing is installed after it.</span></div>';
    if (!LIB) {
      if (!libErr) loadLib();
      return libErr ? '<div class="nim-msg warn" style="margin:0">' + esc(libErr) + ' The device still gets your standard apps; you can continue with Nothing Extra.</div>' : '<p class="nim-hint">Reading IntuneSync\'s software...</p>';
    }
    var on = LIB.available, np = LIB.profiles.length;
    var opts = [
      ['none', 'Nothing Extra', 'Your standard apps already go to every device.', true],
      ['profile', 'Deployment Profile', on ? (np ? plural(np, 'profile') + ' from the Deployment Catalog' : 'None in the Deployment Catalog yet') : 'IntuneSync is not on this instance', on],
      ['apps', 'Pick Apps', on ? appsSub() : 'IntuneSync is not on this instance', on]
    ];
    var html = '<div class="sx-opts" role="radiogroup" aria-label="Software">' + opts.map(function (o) {
        return '<button type="button" class="sx-opt" role="radio" aria-checked="' + (S.sw === o[0]) + '" data-sw="' + o[0] + '"' + (o[3] ? '' : ' disabled="disabled"') + '><b>' + esc(o[1]) + '</b><span' + (o[0] === 'apps' ? ' id="sxAppsSub"' : '') + '>' + esc(o[2]) + '</span></button>';
      }).join('') + '</div>';
    if (S.sw === 'profile') {
      html += np ? '<div class="sx-profs" role="radiogroup" aria-label="Deployment profiles">' + LIB.profiles.map(function (p) {
        var sel = S.prof === p.id;
        return '<label class="sx-pf' + (sel ? ' on' : '') + '"><input type="radio" name="sxProf" value="' + esc(p.id) + '"' + (sel ? ' checked="checked"' : '') + '/>' +
          '<span style="min-width:0"><b>' + esc(p.name) + '</b>' + (p.description ? '<span class="d"> ' + esc(p.description) + '</span>' : '') + '</span>' +
          '<span class="sx-chip' + (sel ? ' info' : '') + '">' + plural(p.apps.length, 'app') + '</span>' +
          (sel ? '<span class="sx-apps">' + p.apps.map(function (a) { return appChip(a); }).join('') + '</span>' : '') + '</label>';
      }).join('') + '</div>' + (profById(S.prof) ? '<div class="sx-rowh" style="justify-content:flex-end"><button type="button" class="sx-lnk" data-tweak="' + esc(S.prof) + '">Add or remove apps for this device</button></div>' : '')
        : '<div class="nim-empty">IntuneSync has no deployment profiles yet. An admin makes them in IntuneSync\'s Deployment Catalog. Pick apps instead, or choose Nothing Extra.</div>';
    } else if (S.sw === 'apps') {
      // The whole list in a scrolling box; the chosen apps stay pinned above it as chips.
      html += '<div class="sx-pick"><div class="sx-pickhd"><span class="sx-count" id="sxPickCount" aria-live="polite">' + pickCount() + '</span>' +
        '<button type="button" class="sx-lnk" id="sxClearApps"' + (S.apps.length ? '' : ' hidden="hidden"') + '>Clear All</button></div>' +
        '<div class="sx-tray" id="sxPicked">' + pickedHTML() + '</div>' +
        '<div class="sx-pbox"><div class="sx-find">' + svg(IC.search, 18) + '<input class="nim-in" id="sxAq" type="search" autocomplete="off" placeholder="Search ' + plural(LIB.apps.length, 'mapped app') + '" aria-label="Search mapped apps" aria-controls="sxPlist" value="' + esc(S.aq) + '"/></div>' +
        '<div class="sx-plist" id="sxPlist" role="group" aria-label="Mapped apps">' + plistHTML() + '</div><div class="sx-pfoot" id="sxPfoot">' + pfootHTML() + '</div></div></div>';
    }
    return html;
  }
  function appsSub() { return S.sw === 'apps' && S.apps.length ? plural(S.apps.length, 'app') + ' chosen of ' + LIB.apps.length : 'Choose from ' + plural(LIB.apps.length, 'mapped app'); }
  function pickCount() { return '<b>' + (S.apps.length ? plural(S.apps.length, 'app') + ' chosen' : 'No apps chosen yet') + '</b>'; }
  // The tray keeps one row of height when empty, so the list below never jumps on the first pick.
  function pickedHTML() { return S.apps.length ? '<div class="sx-apps">' + chosen().apps.map(function (a) { return appChip(a, true); }).join('') + '</div>' : '<span class="sx-tray0">Tick the apps this device needs and they show here.</span>'; }
  function appMatches() {
    var q = S.aq.trim().toLowerCase();
    return LIB.apps.filter(function (a) { return !q || (a.name + ' ' + (a.publisher || '')).toLowerCase().indexOf(q) >= 0; });
  }
  // One row in the list takes Tab (the last one focused); the arrow keys move between rows.
  function plistHTML() {
    var list = appMatches();
    if (!list.length) return '<div class="sx-pnone">No mapped app matches "' + esc(S.aq.trim()) + '".<br/>An admin maps new apps in IntuneSync.</div>';
    var act = list.filter(function (a) { return a.id === S.aAct; }).length ? S.aAct : list[0].id;
    return list.map(function (a) {
      var sel = S.apps.indexOf(a.id) >= 0;
      return '<label class="sx-pr' + (sel ? ' on' : '') + '"><input type="checkbox" data-app="' + esc(a.id) + '" tabindex="' + (a.id === act ? '0' : '-1') + '"' + (sel ? ' checked="checked"' : '') + '/><span class="sx-mg ' + tint(a.name) + '">' + mono(a.name) + '</span>' +
        '<span class="nm">' + esc(a.name) + (a.publisher ? '<span class="pub">' + esc(a.publisher) + '</span>' : '') + '</span>' +
        (a.seats ? '<span class="cs"><span class="sx-chip">' + plural(a.seats, 'seat') + '</span></span>' : '') + '</label>';
    }).join('');
  }
  function pfootHTML() {
    var n = appMatches().length, q = S.aq.trim();
    return '<span>' + (q ? n + ' of ' + plural(LIB.apps.length, 'app') + ' match' : plural(n, 'mapped app')) + '</span><span>Arrow keys move, Space ticks</span>';
  }
  // Keeps the list where it is (scroll and focus) and repaints only what the choice changes.
  function paintChosen() {
    if ($('sxPicked')) $('sxPicked').innerHTML = pickedHTML();
    if ($('sxPickCount')) $('sxPickCount').innerHTML = pickCount();
    if ($('sxClearApps')) $('sxClearApps').hidden = !S.apps.length;
    if ($('sxAppsSub')) $('sxAppsSub').textContent = appsSub();
    var rows = document.querySelectorAll('#sxPlist input[data-app]');
    for (var i = 0; i < rows.length; i++) {
      var sel = S.apps.indexOf(rows[i].getAttribute('data-app')) >= 0;
      rows[i].checked = sel; rows[i].parentNode.classList.toggle('on', sel);
    }
  }
  function paintList() {
    if (!$('sxPlist')) return;
    $('sxPlist').innerHTML = plistHTML(); $('sxPlist').scrollTop = 0;
    if ($('sxPfoot')) $('sxPfoot').innerHTML = pfootHTML();
  }
  function setApp(id, on) {
    S.apps = S.apps.filter(function (x) { return x !== id; });
    if (on) S.apps.push(id);
    paintChosen();
  }
  function rowTo(el) {
    if (!el) return;
    var old = document.querySelectorAll('#sxPlist input[tabindex="0"]');
    for (var i = 0; i < old.length; i++) old[i].tabIndex = -1;
    el.tabIndex = 0; S.aAct = el.getAttribute('data-app');
    el.focus();
    if (el.parentNode.scrollIntoView) el.parentNode.scrollIntoView({ block: 'nearest' });
  }
  function pickKey(e, t) {
    var rows = Array.prototype.slice.call(document.querySelectorAll('#sxPlist input[data-app]'));
    if (t.id === 'sxAq') {
      if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); rowTo(rows.filter(function (r) { return r.tabIndex === 0; })[0] || rows[0]); return true; }
      // Enter ticks (or unticks) the top match, so typing a name and Enter is enough.
      if (e.key === 'Enter') { e.preventDefault(); if (S.aq.trim() && rows.length) setApp(rows[0].getAttribute('data-app'), !rows[0].checked); return true; }
      if (e.key === 'Escape' && S.aq) { e.preventDefault(); S.aq = ''; t.value = ''; paintList(); return true; }
      return false;
    }
    var i = rows.indexOf(t), page = 7;
    if (i < 0) return false;
    var to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: rows.length - 1, PageDown: Math.min(i + page, rows.length - 1), PageUp: Math.max(i - page, 0) }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      if (to < 0) { if ($('sxAq')) $('sxAq').focus(); return true; }
      rowTo(rows[Math.min(to, rows.length - 1)]);
      return true;
    }
    // stopPropagation: the platform's own Enter handler would click the box a second time.
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); t.click(); return true; }
    if (e.key === 'Escape') { e.preventDefault(); if ($('sxAq')) $('sxAq').focus(); return true; }
    return false;
  }

  // ---------- device search ----------
  function typedSerial() { var t = String(S.q || '').trim().toUpperCase(); return /^[A-Z0-9]{5,20}$/.test(t) ? t : ''; }
  function useButton(serial, main) {
    return '<button type="button" class="sx-r use' + (main ? ' main' : '') + '" data-use="' + esc(serial) + '"><span class="ri">' + svg(IC.plus, 20) + '</span><span style="min-width:0"><span class="rn">' + (main ? '' : 'Not listed? ') +
      'Use this serial: <span class="nim-mono">' + esc(serial) + '</span></span><br/><span class="rm">For a device that is not in the CMDB, like a new laptop straight from Dell or Lenovo. Its model and name are filled in when it boots.</span></span><span class="go">' + svg(IC.chev, 18) + '</span></button>';
  }
  function results() {
    var q = S.q.trim();
    if (!q) return '<div class="nim-empty">Type at least three characters. A new laptop from Dell or Lenovo is not in the CMDB yet, so type its full serial.</div>';
    if (q.length < 3) return '<p class="nim-hint">Type at least 3 characters.</p>';
    var html = S.results.map(function (d) {
      return '<button type="button" class="sx-r" data-serial="' + esc(d.serial) + '"><span class="ri">' + svg(IC.laptop, 20) + '</span><span style="min-width:0"><span class="rn nim-mono">' + esc(d.name || d.serial) + '</span>' +
        (/^(NIMTEST|NIMCONTRACT)/i.test(d.serial) ? ' <span class="sx-chip">Lab device</span>' : '') + '<br/><span class="rm">' + esc([d.model, 'serial ' + d.serial, d.owner ? 'used by ' + d.owner : 'no owner in the CMDB'].filter(Boolean).join(', ')) + '</span></span><span class="go">' + svg(IC.chev, 18) + '</span></button>';
    }).join('');
    // Only once the search for what is in the box has answered.
    if (S.searched !== q) return html || '<p class="nim-hint">Searching the CMDB...</p>';
    var serial = typedSerial();
    var exact = S.results.filter(function (d) { return String(d.serial).toUpperCase() === serial; }).length > 0;
    if (!S.results.length) return '<div class="nim-empty">Nothing in the CMDB matches "' + esc(q) + '".' + (serial ? '' : ' Check the spelling. For a new device, type its full serial number: 5 to 20 letters and digits.') + '</div>' + (serial ? useButton(serial, true) : '');
    return html + (serial && !exact ? useButton(serial, false) : '');
  }
  function searchDevices() {
    var q = S.q.trim();
    if (q.length < 3) { S.results = []; S.searched = null; if ($('sxRes')) $('sxRes').innerHTML = results(); return; }
    api('GET', '/start/devices?q=' + encodeURIComponent(q)).then(function (r) {
      if (S.q.trim() !== q) return;
      S.results = r.status === 200 && r.json ? r.json : [];
      S.searched = q;
      if ($('sxRes')) $('sxRes').innerHTML = results();
    });
  }
  function devicePicked() {
    S.seq = ''; S.showLab = null; S.site = ''; S.siteNew = false; S.siteQ = ''; S.siteList = false; S.siteAct = 0; S.siteOpen = false; S.ownerId = ''; S.ownerName = ''; S.pq = ''; S.people = ''; S.confirm = ''; S.keep = true; S.err = '';
    S.owner = S.info.device.ownerId ? 'cmdb' : 'none';
    // A new device changes what can be picked after it: the sequence, the name and the owner are chosen again.
    S.ok = { how: 1, sw: S.ok.sw };
    advance('dev');
  }
  // typed: the technician picked "Use this serial", a device the CMDB does not have.
  function pickDevice(serial, typed) {
    S.busy = true;
    api('GET', '/start/options?serial=' + encodeURIComponent(serial)).then(function (r) {
      S.busy = false;
      if (r.status !== 200) { S.err = r.error; render(); return; }
      var hit = S.results.filter(function (x) { return x.serial === serial; })[0];
      S.info = r.json; S.info.kind = 'ready';
      if (hit && !S.info.device.owner) { S.info.device.owner = hit.owner; S.info.device.ownerId = hit.ownerId; S.info.device.name = hit.name; }
      if (hit && !S.info.device.model) S.info.device.model = hit.model;
      S.bare = !!typed && !S.info.device.name && !S.info.device.ownerId;
      devicePicked();
    });
  }
  function findCode() {
    var code = String(S.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 6) { S.err = 'A code is 6 letters and digits, as shown on the device, like K7Q-4MZ.'; render('#sxCode'); return; }
    S.busy = true; S.err = ''; render();
    api('GET', '/start/code/' + code).then(function (r) {
      S.busy = false;
      if (r.status !== 200) { S.err = r.error; render('#sxCode'); return; }
      S.info = r.json; S.info.kind = 'code'; S.bare = false;
      devicePicked();
    });
  }
  function searchUsers() {
    var q = S.pq.replace(/[\^=]/g, '').trim();
    if (q.length < 2) { S.people = ''; if ($('sxPeople')) $('sxPeople').innerHTML = ''; return; }
    fetch('/api/now/table/sys_user?sysparm_limit=6&sysparm_exclude_reference_link=true&sysparm_fields=sys_id,name,user_name,email&sysparm_query=' +
      encodeURIComponent('active=true^nameLIKE' + q + '^ORuser_nameLIKE' + q + '^ORemailLIKE' + q + '^ORDERBYname'), { credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-UserToken': window.g_ck || '' } })
      .then(function (r) { return r.json(); }).then(function (j) {
        var rows = (j && j.result) || [];
        S.people = rows.length ? rows.map(function (u) {
          return '<button type="button" data-user="' + esc(u.sys_id) + '" data-uname="' + esc(u.name) + '"><b>' + esc(u.name) + '</b><span>' + esc(u.email || u.user_name) + '</span></button>';
        }).join('') : '<p class="nim-hint">Nobody matches. Try a user ID or email.</p>';
        if ($('sxPeople') && S.pq.replace(/[\^=]/g, '').trim() === q) $('sxPeople').innerHTML = S.people;
      }, function () { if ($('sxPeople')) $('sxPeople').innerHTML = '<p class="nim-hint">The search did not answer. Try again.</p>'; });
  }

  // ---------- moving between steps ----------
  function nextOpen(after) {
    for (var j = ORDER.indexOf(after) + 1; j < ORDER.length; j++) if (!S.ok[ORDER[j]]) return ORDER[j];
    return 'review';
  }
  var FOCUS = { dev: function () { return S.way === 'here' ? '#sxCode' : '#sxQ'; } };
  function advance(id) {
    S.ok[id] = 1; S.err = ''; S.open = nextOpen(id);
    render(FOCUS[S.open] ? FOCUS[S.open]() : null);
    var cur = document.querySelector('.sx-st.cur');
    if (cur && cur.getBoundingClientRect().top < 0) cur.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function readTicket() { if ($('sxTicket')) S.ticket = $('sxTicket').value.trim().toUpperCase(); }
  function next(id) {
    if (id === 'sw') {
      if (!isWipe() && S.sw === 'profile' && !profById(S.prof)) { S.err = 'Pick a deployment profile, or choose another option.'; render(); return; }
    }
    if (id === 'who') {
      readTicket();
      if (S.owner === 'someone' && !S.ownerId) { S.err = 'Pick who gets the device, or choose No owner.'; render('#sxPq'); return; }
      if (!applyTypedSite()) return;
      if (isCode() && !siteNow()) { S.err = 'Pick the site for the device name first.'; S.siteOpen = true; render('#sxSite'); return; }
      // A new device has no owner or last name to take the site from: pick it, or pick who gets it.
      if (!isCode() && S.bare && !S.site && !(S.info.naming && S.info.naming.site) && S.owner !== 'someone') { S.err = 'Pick the site for the device name, or pick who gets the device so the site comes from their location.'; S.siteOpen = true; render('#sxSite'); return; }
    }
    advance(id);
  }
  // (65c) The claim asks first (replace: false): when the serial already has an open job, the claim page shows it here with Start
  // Over (replace: true ends every open job of the serial and starts this one) and Cancel. The device's own claim poll is unchanged.
  var EX_STATE = { starting: 'Starting', imaging: 'Imaging', first_boot: 'First boot in Windows', needs_attention: 'Needs attention' };
  function agoText(n) {
    n = Math.max(0, Math.round(Number(n) || 0));
    if (n < 1) return 'less than a minute ago';
    if (n < 60) return plural(n, 'minute') + ' ago';
    var h = Math.floor(n / 60), m = n % 60;
    return plural(h, 'hour') + (m && h < 6 ? ' ' + plural(m, 'minute') : '') + ' ago';
  }
  function existHTML() {
    var x = S.exist || {}, also = x.alsoOpen && x.alsoOpen.length ? x.alsoOpen : [], busy = S.busy;
    var step = x.step ? x.step + (x.stepName ? ', ' + x.stepName : '') : 'Not started yet';
    var who = x.startedBy || 'A technician';
    var rows = [['Job', '<span class="nim-mono">' + esc(x.number || '') + '</span>'], ['Task Sequence', esc(x.sequence || 'Unknown')], ['State', esc(EX_STATE[x.state] || x.state || 'Open')],
      ['Step', esc(step)], ['Started By', esc(who)], ['Started', esc(agoText(x.minutesAgo))], ['Last Heard', esc(agoText(x.lastHeardMinutes))]];
    return '<div class="sx-cxl sx-exist" role="group" aria-labelledby="sxExQ"><div class="sx-cxl-q"><span class="sx-fi">' + svg(IC.warn, 16) + '</span><div><b id="sxExQ">This Device Already Has a Job</b>' +
      '<p>Serial <span class="nim-mono">' + esc((dev() || {}).serial || '') + '</span> has an open job. Start Over ends it as replaced and starts the new one; Cancel leaves everything as it is.</p></div></div>' +
      '<dl class="sx-exdl">' + rows.map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('') + '</dl>' +
      (also.length ? '<p class="sx-exalso">It also has ' + (also.length === 1 ? 'another open job, ' : also.length + ' other open jobs, ') + esc(also.join(', ')) + '. Start Over ends ' + (also.length === 1 ? 'both' : 'all of them') + '.</p>' : '') +
      '<div class="sx-cxl-a"><button type="button" class="btn btn-secondary" id="sxExNo"' + (busy ? ' disabled="disabled"' : '') + '>Cancel</button>' +
      '<button type="button" class="btn btn-primary" id="sxExYes"' + (busy ? ' disabled="disabled"' : '') + '>' + (busy ? 'Starting Over...' : 'Start Over') + '</button></div></div>';
  }
  function go(replace) {
    var s = curSeq();
    if (s.wipe && String(S.confirm || '').replace(/\s+/g, '').length !== 4) { S.err = 'Type the last four characters of the serial number to confirm the wipe.'; render('#sxConfirm'); return; }
    S.busy = true; S.err = ''; render();
    var body = { sequence: S.seq, owner: ownerValue(), ticket: S.ticket || null, keepUserData: keepValue(), confirmSerial: s.wipe ? S.confirm : undefined, software: softwareBody() };
    var call;
    if (isCode()) { body.site = siteNow(); body.replace = replace === true; call = api('POST', '/tech/claims/' + S.info.code.replace('-', '') + '/claim', body); }
    else { body.serial = S.info.device.serial; body.site = S.site || null; call = api('POST', '/tech/assignments', body); }
    call.then(function (r) {
      S.busy = false;
      if (r.status === 200 && r.json && r.json.status === 'existingJob' && r.json.existingJob) {
        S.exist = r.json.existingJob;
        render('#sxExNo');
        var card = document.querySelector('.sx-exist');
        if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      S.exist = null;
      if (r.status !== 201 && r.status !== 200) {
        S.err = /^Pick the site: the new owner has no location/.test(r.error) ? 'Pick the site: the owner\'s location is not mapped to a site yet.' : r.error;
        render();
        return;
      }
      S.done = r.json || {};
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // ---------- the confirmation ----------
  function whenText(iso) {
    var d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return '';
    var now = new Date(), t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    var day = d.toDateString() === now.toDateString() ? 'today' : new Date(now.getTime() + 864e5).toDateString() === d.toDateString() ? 'tomorrow' : 'on ' + d.toLocaleDateString([], { weekday: 'long' });
    return t + ' ' + day;
  }
  function doneHTML() {
    var j = S.done, s = curSeq(), d = dev(), c = chosen(), w = S.way, first = ownerFirst();
    // The headline is the final name when ServiceNow already set it, otherwise the serial; the name follows as its parts.
    var site = j.siteCode || siteNow(), serial = j.serial || d.serial;
    var name = esc(j.deviceName || serial);
    var nameLine = j.deviceName ? '' : '<p class="sx-nameline">' + svg(IC.laptop, 16) + '<span>' + (letter() ? 'It is named <b class="nim-mono">' + esc((site || 'Site') + '-' + letter() + tail()) + '</b> when it boots.'
      : 'The device name is set when it boots: ' + nameParts(site, true) + '.') + '</span></p>';
    if (j.newSite) nameLine += '<p class="sx-nameline">' + svg(IC.info, 16) + '<span>' + esc(site) + ' is not in Sites yet, so the admins were told to add it under Settings, Sites and Naming.</span></p>';
    var model = (d.maker || '') + ' ' + (d.model || ''), maker = /dell/i.test(model) ? 'Dell' : /lenovo|thinkpad|thinkcentre/i.test(model) ? 'Lenovo' : 'Lenovo or Dell';
    var until = whenText(j.expiresAt), top, body = '';
    var eyebrow = '<div class="sx-okic">' + svg(IC.check, 30) + '</div><div class="sx-eyebrow">Job ' + esc(j.jobNumber || '') + '</div>';
    var bareLine = S.bare ? ' It is not in the CMDB yet, so its model is filled in when it boots.' : '';
    if (w === 'user') {
      top = eyebrow + '<h2>Assigned: <span class="nim-mono">' + name + '</span></h2><p>The job waits for the device' + (until ? ' until ' + esc(until) : '') + ' and is used once. Send ' + (first ? esc(first) : 'the user') +
        ' the steps below; the job starts by itself when the laptop boots Nimbus Azure Boot.' + bareLine + '</p>' + nameLine;
      body = '<div class="sx-msg"><div class="mh"><span class="sx-lbl">What to Tell ' + (first ? esc(first) : 'the User') + '</span><button type="button" class="btn btn-secondary" id="sxCopy">' + (S.copied ? 'Copied' : 'Copy the Steps') + '</button></div><div class="mb" id="sxMsgText">' +
        '<p>Hi ' + (first ? esc(first) : 'there') + ', your laptop is ready to be rebuilt. It takes about ' + esc((s && s.minutes) || 30) + ' minutes and ' + (keepValue() ? 'your files are kept, but save your work to OneDrive first to be safe.' : 'erases everything that is not in OneDrive, so save your work there first.') + '</p><ol>' +
        '<li><span><b>Plug in a network cable or your dock.</b> Wi-Fi does not work for this step. Keep the charger in too.</span></li>' +
        '<li><span><b>Restart the laptop.</b> When the ' + esc(maker) + ' logo shows, tap <span class="sx-key">F12</span> until a menu opens.</span></li>' +
        '<li><span><b>Pick Nimbus Azure Boot.</b> It starts by itself and shows its progress. Leave it plugged in.</span></li>' +
        '<li><span><b>Sign in when the screen says Ready.</b> ' + (c && c.apps.length ? 'Your apps install on their own shortly after.' : 'That is all.') + '</span></li></ol></div></div>' +
        '<details class="sx-more"><summary>Nimbus Azure Boot is not in the menu</summary><div class="in-d">Azure Boot is coming soon, and a laptop Nimbus has not imaged yet does not have the entry. It needs the Nimbus USB stick once (send it, or bring the laptop in); the assignment works from the stick too.</div></details>';
    } else if (w === 'ready') {
      top = eyebrow + '<h2>Ready: <span class="nim-mono">' + name + '</span></h2><p>Boot it into Nimbus' + (until ? ' before ' + esc(until) : ' within ' + plural(hours(), 'hour')) + ': the Nimbus USB stick, or its Nimbus boot entry (<span class="sx-key">F12</span> at the logo). On the office network or on a device Nimbus has imaged before, it shows a 30-second countdown and starts on its own. Anywhere else it shows a code: scan it with the app.' + bareLine + '</p>' + nameLine;
    } else {
      top = eyebrow + '<h2>Started: <span class="nim-mono">' + name + '</span></h2><p>The device picks this up within a few seconds and begins imaging. You can leave it; it shows Ready on its screen when it is done.</p>' + nameLine;
    }
    var next = '<div class="sx-next"><div><b>' + (w === 'here' ? 'Starting' : 'Waiting') + '</b>' + (w === 'user' ? 'Until the user starts Azure Boot' : w === 'ready' ? 'Until it boots into Nimbus' : 'Within seconds') + '</div>' +
      '<div><b>Imaging</b>Windows, drivers, BIOS' + (s && s.minutes ? ', about ' + esc(s.minutes) + ' min' : '') + '</div><div><b>' + (s && s.wipe ? 'Erased' : 'Joined') + '</b>' + (s && s.wipe ? 'Every drive, with a certificate' : (s && s.finish === 'hybrid' ? 'Domain joined' : 'Entra joined') + ', then Ready') + '</div>' +
      '<div><b>Software</b>' + esc(softwareLine(c)) + (c && c.mode !== 'none' ? ', from IntuneSync after it joins Intune' : '') + '</div></div>';
    // An assignment can be taken back here (the job page's Cancel Job route); the question is asked in the page itself.
    var canCancel = w !== 'here' && !!j.jobId;
    var acts = S.cxl ? '<div class="sx-cxl" role="group" aria-labelledby="sxCxlQ"><div class="sx-cxl-q"><span class="sx-fi">' + svg(IC.warn, 16) + '</span><div><b id="sxCxlQ">Cancel This Assignment?</b>' +
        '<p>This cancels job ' + esc(j.jobNumber || '') + ' and ends the assignment for serial <span class="nim-mono">' + esc(serial) + '</span>, so the device will not start it. The job stays under Jobs as Cancelled.</p></div></div>' +
        (S.cxlErr ? '<div class="nim-msg err" role="alert">' + esc(S.cxlErr) + '</div>' : '') +
        '<div class="sx-cxl-a"><button type="button" class="btn btn-secondary" id="sxCxlNo"' + (S.cxl === 'busy' ? ' disabled="disabled"' : '') + '>Keep It</button>' +
        '<button type="button" class="btn btn-danger" id="sxCxlYes"' + (S.cxl === 'busy' ? ' disabled="disabled"' : '') + '>' + (S.cxl === 'busy' ? 'Cancelling...' : 'Yes, Cancel It') + '</button></div></div>'
      : '<div class="sx-acts">' + (j.jobId ? '<a class="btn btn-primary sx-big" href="intune_imaging_job.do?job=' + encodeURIComponent(j.jobId) + '">Follow It Live</a>' : '') +
        '<button type="button" class="btn btn-secondary sx-big" id="sxAgain">Image Another Device</button>' +
        (canCancel ? '<button type="button" class="btn btn-secondary sx-big sx-cxlbtn" id="sxCxl">Cancel This Assignment</button>' : '') + '</div>';
    return '<section class="card sx-done"><div class="sx-done-top">' + top + '</div>' + body + next + acts + '</section>';
  }
  function cancelAssignment() {
    var j = S.done || {}, serial = j.serial || (dev() || {}).serial || '';
    S.cxl = 'busy'; S.cxlErr = ''; render();
    api('POST', '/tech/jobs/' + encodeURIComponent(j.jobId) + '/cancel', {}).then(function (r) {
      if (r.status !== 200) { S.cxl = 'ask'; S.cxlErr = r.error || 'The assignment could not be cancelled.'; render('#sxCxlYes'); return; }
      S = fresh();
      note('ok', 'Job ' + (j.jobNumber || '') + ' is cancelled and serial ' + serial + ' is no longer assigned.');
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // ---------- a job's software (the job page's Change) ----------
  function jobHTML() {
    var back = '<a class="btn btn-secondary" href="intune_imaging_job.do?job=' + encodeURIComponent(D.job) + '">Back to the Job</a>';
    if (!JOB) return '<div class="card sx-box" style="padding:22px">' + (S.err ? '<div class="nim-msg err" style="margin:0 0 14px">' + esc(S.err) + '</div>' + back : '<p class="nim-hint">Loading the job...</p>') + '</div>';
    var sw = JOB.software || {}, over = { closed: 1, cancelled: 1, rolled_back: 1 }[JOB.state], locked = over || sw.handedOver || JOB.sanitization;
    var why = JOB.sanitization ? 'This job wipes the device, so nothing is installed after it.' : sw.handedOver ? 'IntuneSync has already applied the software for this job. Change it in IntuneSync.' : over ? 'This job is over, so its software cannot change.' : '';
    return '<div class="card sx-box" style="padding:20px 22px 22px"><div class="sx-body">' + (S.err ? '<div class="nim-msg err" role="alert">' + esc(S.err) + '</div>' : '') +
      (locked ? '<div class="sx-note warn">' + svg(IC.warn, 18) + '<span>' + esc(why) + '</span></div><div class="sx-foot">' + back + '</div>'
        : swBody() + '<div class="sx-foot"><p class="nim-hint">IntuneSync installs these after the device joins Intune. Imaging never waits for them.</p>' + back + '<button type="button" class="btn btn-primary" id="sxSaveSw"' + (S.busy ? ' disabled="disabled"' : '') + '>' + (S.busy ? 'Saving...' : 'Save the Software') + '</button></div>') + '</div></div>';
  }
  function loadJob() {
    api('GET', '/tech/jobs/' + encodeURIComponent(D.job) + '?from=1000000').then(function (r) {
      if (r.status !== 200 || !r.json || !r.json.jobId) { S.err = r.error || 'That job was not found.'; render(); return; }
      JOB = r.json;
      var sw = JOB.software || {};
      S.sw = sw.mode === 'profile' || sw.mode === 'apps' ? sw.mode : 'none';
      S.prof = sw.profile ? sw.profile.id : ''; S.profName = sw.profile ? sw.profile.name : '';
      S.apps = (sw.apps || []).map(function (a) { return a.id; });
      S.appNames = {}; (sw.apps || []).forEach(function (a) { S.appNames[a.id] = a.name; });
      $('sxSub').textContent = 'Job ' + JOB.jobNumber + ' for ' + (JOB.deviceName || 'serial ' + JOB.serial) + ', ' + JOB.sequence + '. IntuneSync installs it after the device joins Intune.';
      render();
    });
  }
  function saveJob() {
    if (S.sw === 'profile' && !profById(S.prof)) { S.err = 'Pick a deployment profile, or choose another option.'; render(); return; }
    S.busy = true; S.err = ''; render();
    api('POST', '/start/jobs/' + encodeURIComponent(D.job) + '/software', { software: softwareBody() }).then(function (r) {
      S.busy = false;
      if (r.status !== 200) { S.err = r.error; render(); return; }
      window.location.href = window.nimHref('intune_imaging_job.do?job=' + encodeURIComponent(D.job));
    });
  }

  // ---------- render and events ----------
  function render(focusSel) {
    var app = $('sxApp');
    if (D.job) app.innerHTML = jobHTML();
    else if (S.done) app.innerHTML = doneHTML();
    else app.innerHTML = '<ol class="sx-flow">' + ORDER.map(stepHTML).join('') + '</ol>';
    if (focusSel) { var f = app.querySelector(focusSel); if (f) { f.focus(); if (f.setSelectionRange && f.value && f.type !== 'checkbox') { try { f.setSelectionRange(f.value.length, f.value.length); } catch (e) { /* not a text field */ } } } }
  }
  function onClick(e) {
    // A click outside the site box closes its list; a click in the field opens it.
    if (S.siteList && !(e.target.closest && e.target.closest('.sx-combo'))) { S.siteList = false; paintSites(); }
    if (e.target.id === 'sxSite' && !S.siteList) { S.siteList = true; paintSites(); }
    var t = e.target.closest ? e.target.closest('button,[data-open]') : null;
    if (!t || S.busy) return;
    var a = function (n) { return t.getAttribute(n); };
    if (a('data-open')) { S.open = a('data-open'); S.err = ''; S.exist = null; render(); return; }
    if (a('data-way')) {
      var was = S.way; S.way = a('data-way'); note('', '');
      // In front of me finds the device by its code; the other two by search, so switching between them finds it again.
      if (was && was !== S.way && (was === 'here' || S.way === 'here')) { S.info = null; S.bare = false; S.ok = { sw: S.ok.sw }; }
      advance('how');
      return;
    }
    if (t.id === 'sxFind') { findCode(); return; }
    if (a('data-serial')) { pickDevice(a('data-serial'), false); return; }
    if (a('data-use')) { pickDevice(a('data-use'), true); return; }
    if (t.id === 'sxLabSw') { toggleLab(); return; }
    if (a('data-sw')) { S.sw = a('data-sw'); S.err = ''; render(S.sw === 'apps' ? '#sxAq' : null); return; }
    if (a('data-tweak')) { var p = profById(a('data-tweak')); S.apps = p ? p.apps.filter(function (x) { return !!appById(x.id); }).map(function (x) { return x.id; }) : []; S.sw = 'apps'; S.aq = ''; render('#sxAq'); return; }
    if (a('data-rm')) {
      // From the keyboard (detail 0), focus moves to the next chip or the search, never left on a removed button.
      var id = a('data-rm'), xs = Array.prototype.slice.call(document.querySelectorAll('#sxPicked [data-rm]')), at = xs.indexOf(t), kb = e.detail === 0;
      setApp(id, false);
      var nx = document.querySelectorAll('#sxPicked [data-rm]');
      if (kb && nx.length) nx[Math.min(at, nx.length - 1)].focus(); else if (kb && $('sxAq')) $('sxAq').focus();
      return;
    }
    if (t.id === 'sxClearApps') { S.apps = []; paintChosen(); if ($('sxAq')) $('sxAq').focus(); return; }
    if (a('data-owner')) { readTicket(); S.owner = a('data-owner'); S.err = ''; render(S.owner === 'someone' && !S.ownerId ? '#sxPq' : null); return; }
    if (a('data-user')) { readTicket(); S.ownerId = a('data-user'); S.ownerName = a('data-uname'); render(); return; }
    if (t.id === 'sxPClear') { readTicket(); S.ownerId = ''; S.ownerName = ''; S.pq = ''; S.people = ''; render('#sxPq'); return; }
    if (t.id === 'sxSiteOpen') { readTicket(); S.siteOpen = true; S.siteQ = ''; S.siteList = true; S.siteAct = 0; render('#sxSite'); return; }
    if (t.hasAttribute('data-site-pick')) { pickSite(a('data-site-pick'), a('data-site-new') === '1'); return; }
    if (a('data-next')) { next(a('data-next')); return; }
    if (t.id === 'sxGo') { go(false); return; }
    if (t.id === 'sxExYes') { go(true); return; }
    if (t.id === 'sxExNo') { S.exist = null; S.err = ''; render('#sxGo'); return; }
    if (t.id === 'sxSaveSw') { saveJob(); return; }
    if (t.id === 'sxCopy') {
      var txt = ($('sxMsgText') || {}).innerText || '';
      try { navigator.clipboard.writeText(txt); } catch (err) { /* the text stays on screen to copy by hand */ }
      S.copied = true; t.textContent = 'Copied';
      setTimeout(function () { S.copied = false; if ($('sxCopy')) $('sxCopy').textContent = 'Copy the Steps'; }, 1600);
      return;
    }
    if (t.id === 'sxCxl') { S.cxl = 'ask'; S.cxlErr = ''; render('#sxCxlNo'); return; }
    if (t.id === 'sxCxlNo') { S.cxl = ''; S.cxlErr = ''; render('#sxCxl'); return; }
    if (t.id === 'sxCxlYes') { cancelAssignment(); return; }
    if (t.id === 'sxAgain') { S = fresh(); note('', ''); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  }
  function onChange(e) {
    var t = e.target;
    if (t.name === 'sxSeq') { pickSeq(t.value); return; }
    if (t.name === 'sxProf') { S.prof = t.value; S.err = ''; render(); return; }
    if (t.getAttribute('data-app')) { setApp(t.getAttribute('data-app'), t.checked); return; }
    if (t.id === 'sxKeep') { S.keep = t.checked; return; }

  }
  function onInput(e) {
    var t = e.target;
    if (t.id === 'sxQ') { S.q = t.value; clearTimeout(timer); timer = setTimeout(searchDevices, 300); if (S.q.trim().length < 3 && $('sxRes')) { S.results = []; S.searched = null; $('sxRes').innerHTML = results(); } return; }
    if (t.id === 'sxAq') { S.aq = t.value; paintList(); return; }
    if (t.id === 'sxPq') { S.pq = t.value; clearTimeout(timer); timer = setTimeout(searchUsers, 250); return; }
    if (t.id === 'sxTicket') { S.ticket = t.value.trim().toUpperCase(); return; }
    if (t.id === 'sxSite') {
      S.siteQ = t.value; S.siteList = true;
      // The first site that starts with the text is the one Enter picks; else the first row.
      var o = siteOpts(), q = siteKey(t.value);
      S.siteAct = 0;
      for (var k = 0; k < o.length; k++) if (q && o[k].code === q) { S.siteAct = k; break; }
      paintSites();
      return;
    }
    if (t.id === 'sxConfirm') { S.confirm = t.value.trim(); return; }
    if (t.id === 'sxCode') { var v = t.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); t.value = v.length > 3 ? v.slice(0, 3) + '-' + v.slice(3) : v; S.code = t.value; }
  }
  function onKey(e) {
    var t = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && t.getAttribute && t.getAttribute('data-open')) { e.preventDefault(); S.open = t.getAttribute('data-open'); S.err = ''; S.exist = null; render(); return; }
    if (e.key === 'Enter' && t.id === 'sxCode') { findCode(); return; }
    if (t.id === 'sxSite') { siteKeys(e); return; }
    if (t.id === 'sxAq' || (t.getAttribute && t.getAttribute('data-app'))) { pickKey(e, t); return; }
    if (e.key === 'Escape' && S.cxl === 'ask') { e.preventDefault(); S.cxl = ''; S.cxlErr = ''; render('#sxCxl'); }
  }
  function onFocus(e) {
    var t = e.target;
    // A row clicked with the mouse becomes the one Tab returns to.
    if (t.getAttribute && t.getAttribute('data-app') && t.tabIndex !== 0) rowTo(t);
  }
  function init() {
    S = fresh();
    if (!D.api) { note('err', 'The Nimbus API is not on this instance yet.'); return; }
    var app = $('sxApp');
    app.addEventListener('click', onClick);
    app.addEventListener('change', onChange);
    app.addEventListener('input', onInput);
    app.addEventListener('keydown', onKey);
    app.addEventListener('focusin', onFocus);
    app.addEventListener('mousedown', function (e) { if (e.target.closest && e.target.closest('[data-site-pick]')) e.preventDefault(); });
    if (D.job) {
      $('sxTitle').textContent = 'Change the Software';
      $('sxSub').textContent = 'IntuneSync installs it after the device joins Intune.';
      render(); loadLib(); loadJob();
      return;
    }
    if (D.code) {
      S.way = 'here'; S.ok.how = 1; S.open = 'dev';
      S.code = D.code.length === 6 ? D.code.slice(0, 3) + '-' + D.code.slice(3) : D.code;
      render(); findCode();
      return;
    }
    render();
    loadLib();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
