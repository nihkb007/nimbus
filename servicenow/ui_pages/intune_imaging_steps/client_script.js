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

/* Nimbus: step library (intune_imaging_steps). One catalog of every step, built in and yours, grouped by the purposes of Add a
   step in the task sequence (the words below are the editor's, from sequence.client.js TYPES, CATS and catEntry; keep them the
   same). Every step opens in the detail panel: what it does, the settings it takes, where it is used and how it ran in the last
   30 days (GET /content/steps/stats). Your steps wrap a script from the Content Library: + New Step and Edit Step open the step
   builder in three parts (the script, the questions, check and save) with a live preview of what other builders will see.
   Nimbus reads the script (GET /content/files/{id}/script), so each setting it takes becomes a question and nobody types a
   setting name. A change to a step that a task sequence already uses saves as its next version, so running sequences never
   change under anyone. Retire takes a step out of Add a Step (nothing is deleted); Bring Back puts it back. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var C = null, ST = null, sel = '', busy = false, purpose = 'all', query = '', withLab = false, showVersions = false, showLab = false, where = 'all';
  var CATS = [['disk', 'Prepare the disk', 'Read the device and get its drives ready.'], ['windows', 'Windows', 'Put Windows on the disk and set it up.'],
    ['drivers', 'Drivers and firmware', 'The maker\'s drivers and BIOS settings.'], ['join', 'Join and enroll', 'Every join must succeed before imaging carries on.'],
    ['company', 'Company settings', 'Settings, accounts and scripts for every device.'], ['apps', 'Apps', 'Most software comes from IntuneSync after the device joins.'],
    ['branding', 'Branding', 'The company look on the lock screen and desktop.'], ['finish', 'Finish', 'The ready check, the logs and the end of the job.']];
  var CAT = {};
  CATS.forEach(function (c) { CAT[c[0]] = c; });
  var WH = { boot: 'Boot image', first: 'First boot', both: 'Boot image or first boot' };
  var PHW = { winpe: 'boot', firstboot: 'first', any: 'both' };
  // Every built-in step in the editor's catalog order: tile, name, purpose, where it runs, what it does, what it needs.
  var B = [
    ['facts', 'DEV', 'Collect device facts', 'disk', 'both', 'Reads the model, serial number, drives, firmware and TPM, for the conditions and the device name.', 'Nothing'],
    ['partition', 'DSK', 'Erase the drives and partition', 'disk', 'boot', 'Erases every internal drive, then makes the EFI, MSR, Windows and Recovery partitions on the fastest drive.', 'Nothing. USB drives and SD cards are never touched.'],
    ['secure-erase', 'ERA', 'Erase the drives for good (NIST 800-88)', 'disk', 'boot', 'Purges every internal drive and records a wipe certificate, for devices that leave the company.', 'A wipe sequence, since nothing installs after it'],
    ['user-capture', 'USR', 'Copy the user\'s files off', 'disk', 'boot', 'Copies the user\'s files off before the erase, so the same user gets them back.', 'A domain join step that is on'],
    ['windows-apply', 'WIN', 'Apply Windows', 'windows', 'boot', 'Downloads Windows Enterprise from Microsoft\'s own servers and writes it to the disk.', 'An approved Windows build (Windows versions)'],
    ['unattend', 'NAM', 'Name, language and time zone', 'windows', 'boot', 'Sets the device name ServiceNow worked out, the display language, the keyboard and the time zone.', 'Nothing; it reads the sequence variables'],
    ['stage-firstboot', 'STG', 'Stage first boot', 'windows', 'boot', 'Copies what first boot needs into the new Windows. Every first boot step comes after it.', 'Nothing'],
    ['restart', 'RST', 'Restart', 'windows', 'first', 'Restarts the device and carries on by itself, for steps that need a restart to finish.', 'Nothing'],
    ['windows-update', 'WU', 'Update Windows', 'windows', 'first', 'Installs the updates Windows Update offers. Adds 10 to 40 minutes to every job.', 'Nothing'],
    ['drivers', 'DRV', 'Add drivers', 'drivers', 'boot', 'Adds the maker\'s driver pack for this model, or the boot image\'s network and storage drivers when there is none, so Windows never starts offline.', 'Nothing. Drivers come from the maker, never from Nimbus.'],
    ['drivers:fb', 'DRV', 'Install staged drivers', 'drivers', 'first', 'Installs the drivers the boot image staged. Put a restart after it so they finish.', 'An Add drivers step in the boot image'],
    ['bios-settings', 'BIO', 'BIOS settings', 'drivers', 'boot', 'Sets BIOS options on Lenovo and Dell. Tries without a password first, then the stored BIOS password.', 'The maker\'s BIOS password in Device Secrets'],
    ['oem-updates', 'FW', 'Update drivers, BIOS and firmware', 'drivers', 'first', 'Runs the maker\'s own update tool for the newest drivers, BIOS and firmware.', 'The maker\'s BIOS password in Device Secrets'],
    ['provisioning-package', 'PKG', 'Join Entra and enroll in Intune', 'join', 'boot', 'Joins Microsoft Entra and enrolls in Intune with the bulk enrollment package. Imaging waits here until the join works.', 'The Entra enrollment package in Device Secrets, renewed every 180 days'],
    ['offline-domain-join', 'DOM', 'Join the domain (offline)', 'join', 'boot', 'Joins the company domain with an offline join file from Nimbus Server, for Hybrid sequences.', 'Nimbus Server with the domain join connector'],
    ['repair-offline', 'FIX', 'Repair in the boot image', 'join', 'boot', 'Unlocks the drive with its BitLocker recovery key, saves a copy of what it removes, then removes the broken Intune enrollment while Windows is not running. Nothing is erased. Only in a repair sequence.', 'A repair sequence (Enrollment Repair)'],
    ['repair-online', 'FIX', 'Repair in Windows before sign-in', 'join', 'first', 'Leaves the old Entra join, applies the enrollment package, then confirms the Entra join and the first Intune check-in before anyone signs in. Only in a repair sequence.', 'A Repair in the boot image step and a restart before it'],
    ['registry', 'REG', 'Registry values', 'company', 'both', 'Writes registry values into the new Windows, for the device or for every new user.', 'Nothing'],
    ['local-admin', 'ADM', 'Local administrator', 'company', 'first', 'Sets the local admin account\'s password from Device Secrets, until Intune LAPS rotates it.', 'The local admin password in Device Secrets'],
    ['sign-in-screen', 'SIG', 'Sign-in screen', 'company', 'first', 'Opens Windows with nobody shown as signed in.', 'Nothing'],
    ['run-script', 'PS', 'Run a company script', 'company', 'both', 'Runs a published PowerShell script as SYSTEM, checked against its SHA-256 before it runs. Arguments are typed in the step.', 'A published script in the Content Library'],
    ['secret-check', 'KEY', 'Check a secret', 'company', 'both', 'Checks the device can fetch a Device Secret before a later step needs it.', 'A Device Secret'],
    ['appx-remove', 'APX', 'Remove built-in apps', 'apps', 'both', 'Takes consumer apps like Xbox, Solitaire and Bing News out of Windows before anyone signs in.', 'Nothing'],
    ['office-install', '365', 'Install Microsoft 365 Apps', 'apps', 'first', 'Installs Office from an Office Deployment Tool XML in the background at first boot. The ready check waits for it.', 'An Office Deployment Tool configuration (XML)'],
    ['intune-app', 'APP', 'Install an Intune app', 'apps', 'first', 'Installs a Win32 app package (.intunewin) at first boot, before the ready check. Other apps come from IntuneSync after the join.', 'A .intunewin package in the Content Library, and its install command'],
    ['secure-client', 'VPN', 'Cisco Secure Client', 'apps', 'first', 'Installs the company VPN at first boot, so a remote laptop can reach the company network for its first sign-in.', 'The VPN installer (MSI) and its profile (XML) in the Content Library'],
    ['branding', 'IMG', 'Lock screen and wallpaper', 'branding', 'first', 'Sets the company lock screen and wallpaper images.', 'Images in the Content Library'],
    ['gate', 'RDY', 'Ready check', 'finish', 'first', 'Waits until every ready check passes, then shows Ready. Sign-in opens after it.', 'Nothing'],
    ['log-upload', 'LOG', 'Upload logs', 'finish', 'first', 'Sends the job\'s logs to Azure for IT, with secrets removed.', 'Nothing'],
    ['user-restore', 'RES', 'Put the user\'s files back', 'finish', 'first', 'Puts the copied files back for the same user.', 'A Copy the user\'s files off step'],
    ['dashboard', 'DSH', 'Dashboard display', 'finish', 'first', 'Makes the device a dashboard display. After every other step, the technician picks a dashboard and types its account password; Windows then signs in by itself and opens the pages full screen. That wait does not count as imaging time.', 'The dashboards, each with a name and its page links, and a Microsoft 365 account for each display'],
    ['wait', 'WAI', 'Wait', 'finish', 'both', 'Pauses for a number of seconds, for a device that needs a moment.', 'Nothing'],
    ['power-off', 'OFF', 'Power off', 'finish', 'first', 'Turns the device off at the end, for wipe sequences.', 'Nothing']
  ];
  // Defaults the editor gives a new step (TYPES def and coe), to show when a sequence changed them.
  var DEF = {
    'partition': { targetDisk: 'fastest', allDisks: true, otherDisks: 'data' }, 'secure-erase': { method: 'purge', fallback: 'bios', verifySamples: 4096 },
    'user-capture': { maxGB: 50, skipOneDrive: true }, 'unattend': { language: '{{OSDUILanguage}}', inputLocale: '{{OSDInputLocale}}', timeZone: '{{OSDTimeZone}}' },
    'windows-update': { drivers: true, maxRounds: 5, maxMinutes: 90 },
    'bios-settings': { lenovo: { settings: { SecureBoot: 'Enable' }, passwordSecret: 'bios-lenovo' }, dell: { settings: { SecureBoot: 'Enabled' }, passwordSecret: 'bios-dell' } },
    'oem-updates': { bios: true, maxRounds: 3, dell: { passwordSecret: 'bios-dell' }, lenovo: { passwordSecret: 'bios-lenovo' }, hp: { passwordSecret: 'bios-hp' } },
    'provisioning-package': { secret: 'provisioning-package' }, 'offline-domain-join': { domain: '{{DomainName}}', ou: '{{DomainOU}}' }, 'registry': { values: [] },
    'local-admin': { account: '{{LocalAdminAccount}}', secret: 'localadmin' }, 'sign-in-screen': { hideLastUser: true }, 'run-script': { timeoutMinutes: 30 },
    'office-install': { background: true, timeoutMinutes: 45 }, 'intune-app': { timeoutMinutes: 15 }, 'wait': { seconds: 30 }, 'dashboard': { keepHello: false, domain: 'AzureAD' }, 'secure-client': { firstSignIn: 'connect', timeoutMinutes: 10 },
    'appx-remove': { packages: ['Microsoft.BingNews', 'Microsoft.BingWeather', 'Microsoft.GamingApp', 'Microsoft.Xbox*', 'Microsoft.MicrosoftSolitaireCollection', 'Microsoft.ZuneMusic',
      'Microsoft.ZuneVideo', 'Microsoft.GetHelp', 'Microsoft.People', 'Clipchamp.Clipchamp', 'Microsoft.549981C3F5F10'] }
  };
  var COE = { 'windows-update': 1, 'oem-updates': 1, 'branding': 1, 'log-upload': 1 };
  var WHEN = { 'user-capture': 'The technician keeps the user\'s files', 'user-restore': 'The technician keeps the user\'s files', 'provisioning-package': 'The join method is Entra',
    'offline-domain-join': 'The join method is Hybrid', 'bios-settings': 'Lenovo or Dell, never a virtual machine', 'oem-updates': 'Never on a virtual machine' };
  // The settings each step takes: parameter, what the editor calls it, the default, what it means, and 1 when every sequence picks
  // its own (a script, a package), so setting it is not a change from the default.
  var SET = {
    'partition': [['targetDisk', 'Install Windows on', 'The fastest drive', 'NVMe first, the largest when several are as fast. Or the largest, the smallest, or the drive that held Windows before.'],
      ['allDisks', 'Erase every other internal drive too', 'Yes', 'USB drives and SD cards are never touched.'], ['otherDisks', 'Other drives afterwards', 'One empty Data drive each', 'Or left without partitions.'],
      ['minSizeGB', 'Smallest drive Windows may use', '60 GB', '']],
    'secure-erase': [['method', 'Standard', 'Purge (NIST 800-88)', 'The drive erases itself. Clear is one overwrite pass.'], ['fallback', 'When a drive cannot purge', 'The maker\'s BIOS wipe', 'Or overwrite once and report Clear, or stop and ask.'],
      ['verifySamples', 'Sectors checked per drive', '4096', 'Read back after the erase.']],
    'user-capture': [['maxGB', 'Largest copy allowed', '50 GB', ''], ['skipOneDrive', 'Leave out folders already in OneDrive', 'Yes', '']],
    'windows-apply': [['', 'Windows release', 'Set on the task sequence', 'The release with its latest approved build, or one exact build, from Windows versions.']],
    'unattend': [['language', 'Display language', 'The OSDUILanguage variable', 'From the site, or the sequence.'], ['inputLocale', 'Keyboard', 'The OSDInputLocale variable', ''], ['timeZone', 'Time zone', 'The OSDTimeZone variable', '']],
    'windows-update': [['drivers', 'Include Microsoft\'s driver and firmware updates', 'Yes', 'All of a Surface\'s updates come this way.'], ['maxRounds', 'Rounds at most', '5', ''], ['maxMinutes', 'Minutes at most', '90', '']],
    'bios-settings': [['lenovo', 'Lenovo settings', 'Secure Boot on', 'Picked in the task sequence: Secure Boot, Wake on LAN, virtualization, the TPM and more.'],
      ['dell', 'Dell settings', 'Secure Boot on', 'Picked in the task sequence.']],
    'oem-updates': [['bios', 'Include BIOS and firmware updates', 'Yes', 'With the maker\'s BIOS password from Device Secrets.'], ['maxRounds', 'Rounds at most', '3', '']],
    'provisioning-package': [['secret', 'Package link', 'The provisioning-package secret', 'A Device Secret holding the link to the .ppkg.'], ['sha256', 'Package SHA-256', 'None', 'Recommended: the device checks the package against it.']],
    'offline-domain-join': [['domain', 'Domain', 'The DomainName variable', ''], ['ou', 'Organizational unit (OU)', 'The DomainOU variable', 'Where the computer account goes.']],
    'registry': [['values', 'Values', 'None', 'Each one: this device or every new user, the path, name, type and data.', 1]],
    'local-admin': [['account', 'Account name', 'The LocalAdminAccount variable', ''], ['secret', 'Its password', 'The local admin secret', 'From Device Secrets, until Intune LAPS rotates it.']],
    'sign-in-screen': [['hideLastUser', 'Open with nobody signed in', 'Yes', '']],
    'run-script': [['script', 'Script', 'Picked per sequence', 'A published script from the Content Library.', 1], ['arguments', 'Arguments', 'None', '', 1], ['timeoutMinutes', 'Time limit', '30 min', '']],
    'secret-check': [['name', 'Secret', 'Picked per sequence', 'The Device Secret to check.', 1]],
    'appx-remove': [['packages', 'Apps removed', '11 consumer apps', 'Xbox, Solitaire, Bing News and Weather, Clipchamp and more. Add or take out apps in the step.']],
    'office-install': [['config', 'Configuration', 'Picked per sequence', 'An Office Deployment Tool XML from the Content Library.', 1], ['timeoutMinutes', 'Time limit', '45 min', 'From 5 to 120.'],
      ['background', 'Run in the background', 'Yes', 'The next steps start while Office installs, and the ready check waits for it.']],
    'intune-app': [['package', 'Package (.intunewin)', 'Picked per sequence', 'Made with Microsoft\'s Win32 Content Prep Tool.', 1], ['command', 'Install command', 'Picked per sequence', 'Runs as SYSTEM from the unpacked package folder.', 1],
      ['check', 'Install check', 'Picked per sequence', '', 1], ['timeoutMinutes', 'Time limit', '15 min', 'From 1 to 120. A longer install stops the job as Needs attention, with Retry.']],
    'secure-client': [['core', 'VPN installer (MSI)', 'Picked per sequence', 'Cisco\'s core VPN pre-deploy installer.', 1], ['firstSignIn', 'First sign-in away from the office', 'Connect screen', 'Or Start Before Logon, or off.'],
      ['sbl', 'Start Before Login module (MSI)', 'None', 'Used only with Start Before Logon.', 1], ['profile', 'Secure Client profile (XML)', 'Picked per sequence', 'Its contents are never shown.', 1],
      ['version', 'Secure Client version', 'The VPN installer\'s version', ''], ['profileName', 'Profile file name on the device', 'The uploaded file name', ''],
      ['timeoutMinutes', 'Time limit', '10 min', 'From 1 to 60.']],
    'branding': [['lockScreen', 'Lock screen image', 'Picked per sequence', 'An image from the Content Library.', 1], ['wallpaper', 'Wallpaper', 'Picked per sequence', '', 1]],
    'dashboard': [['dashboards', 'Dashboards', 'Picked per sequence', 'Each one: the name the technician picks, its page links (https only, up to 50), seconds before the next page (60), full screen (on), Teams (off) and the account it usually signs in with.', 1],
      ['keepHello', 'Keep the Windows Hello PIN set-up', 'No', 'Off, so the PIN set-up never stops the automatic sign-in.'], ['domain', 'Sign-in domain', 'AzureAD', 'The domain part of the automatic sign-in.'],
      ['allowLocal', 'Allow a stand-in local account', 'No', 'Lab only sequences: a local Windows account may stand in for the display account in a test.'],
      ['createLocal', 'Create the stand-in local account', 'No', 'Lab only sequences: the device makes the local account when it is not there yet.']],
    'wait': [['seconds', 'Seconds', '30', '']],
    'repair-offline': [['timeoutMinutes', 'Time limit', 'The engine\'s own', 'From 5 to 120 minutes.']], 'repair-online': [['timeoutMinutes', 'Time limit', 'The engine\'s own', 'From 5 to 120 minutes.']]
  };
  var NOSET = { 'facts': 'It reads what it needs from the device.', 'drivers': 'It picks the maker\'s pack for the model by itself.', 'drivers:fb': 'It installs what the Add drivers step staged.',
    'stage-firstboot': 'It has a fixed place in every sequence.', 'restart': '', 'gate': 'It waits for the ready checks the other steps add.', 'log-upload': '', 'user-restore': '', 'power-off': '' };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function note(kind, text) { $('slNote').innerHTML = text ? '<div class="nim-msg ' + kind + '">' + esc(text) + '</div>' : ''; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }
  function dur(s) {
    if (s === null || s === undefined) return '-';
    s = Math.round(s);
    if (s < 60) return s + 's';
    if (s < 3600) { var sec = s % 60; return Math.floor(s / 60) + 'm ' + (sec < 10 ? '0' : '') + sec + 's'; }
    var min = Math.floor(s / 60) % 60;
    return Math.floor(s / 3600) + 'h ' + (min < 10 ? '0' : '') + min + 'm';
  }
  function day(iso) { var d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); }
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

  // ---------- the model ----------
  function scripts() { return C ? C.files.filter(function (f) { return f.kind === 'script' && f.published; }) : []; }
  function fileName(id) { var n = ''; (C ? C.files.concat(C.retired || []) : []).forEach(function (f) { if (f.id === id) n = f.name + ', v' + f.version; }); return n; }
  function versionsOf(name) { return C ? C.steps.filter(function (s) { return s.name === name; }) : []; }
  function latestSteps() {
    var seen = {}, out = [];
    (C ? C.steps : []).forEach(function (s) { if (!seen[s.name]) { seen[s.name] = true; out.push(s); } });
    return out;
  }
  function stat(key) { return ST && ST.types ? ST.types[key] || null : null; }
  function items() {
    var out = B.map(function (b) {
      return { key: b[0], tile: b[1], name: b[2], cat: b[3], where: b[4], desc: b[5], needs: b[6], mine: false, soon: !!(ST && ST.planned && ST.planned[b[0] === 'drivers:fb' ? 'drivers' : b[0]]) };
    });
    latestSteps().forEach(function (s) {
      var d = s.definition || {};
      out.push({ key: 'mine:' + s.name, tile: 'PS', name: s.name, cat: CAT[d.purpose] ? d.purpose : 'company', where: PHW[d.phase] || 'first',
        desc: d.description || ('Runs ' + (fileName(d.script) || 'a script') + ' from the Content Library.'), needs: '', mine: true, row: s, soon: false });
    });
    return out;
  }
  function statKey(it) { return it.mine ? 'custom:' + it.name : it.key; }
  function matches(it) {
    if (!query) return true;
    var hay = [it.name, it.desc, it.needs, CAT[it.cat][1]];
    (SET[it.key] || []).forEach(function (s) { hay.push(s[1]); });
    if (it.mine) { var d = it.row.definition || {}; hay.push(fileName(d.script), d.sentence || ''); (d.fields || []).forEach(function (f) { hay.push(f.label, f.help || ''); }); }
    var st = stat(statKey(it));
    if (st) st.used.forEach(function (u) { hay.push(u.seq); });
    return hay.join(' ').toLowerCase().indexOf(query) >= 0;
  }
  function pct(st) { return st && st.runs ? Math.round(100 * st.firstTry / st.runs) : null; }
  function tone(p) { return p === null ? '' : p >= 95 ? 'ok' : p >= 80 ? 'warn' : 'bad'; }

  // ---------- header chips and the catalog ----------
  function chips(list) {
    var n = { all: list.length, yours: 0 };
    list.forEach(function (it) { n[it.cat] = (n[it.cat] || 0) + 1; if (it.mine) n.yours++; });
    var all = [['all', 'All']].concat(CATS.map(function (c) { return [c[0], c[1]]; })).concat([['yours', 'Yours']]);
    $('slChips').innerHTML = all.map(function (c) {
      return '<button type="button" data-cat="' + c[0] + '" aria-pressed="' + (purpose === c[0]) + '">' + esc(c[1]) + '<span class="n">' + (n[c[0]] || 0) + '</span></button>';
    }).join('');
  }
  function row(it) {
    var st = stat(statKey(it)), p = pct(st), cs = ['<span class="sl-chip">' + WH[it.where] + '</span>'];
    cs.push(it.mine ? '<span class="sl-chip info">Yours, v' + esc(it.row.version) + '</span>' : '<span class="sl-chip">Built in</span>');
    if (it.soon) cs.push('<span class="sl-chip warn">Coming soon</span>');
    if (st) {
      var used = st.sequencesUsing, lab = st.labSequences;
      cs.push('<span class="sl-chip">' + (used ? 'In ' + plural(used, 'sequence') : lab ? 'In ' + plural(lab, 'lab sequence') : 'Not in a sequence') + '</span>');
      if (p !== null) cs.push('<span class="sl-chip ' + tone(p) + '" title="' + esc(plural(st.runs, 'run') + ' in the last ' + ST.days + ' days') + '">' + p + '% first try</span>');
    } else if (ST) cs.push('<span class="sl-chip">Not in a sequence</span>');
    return '<div class="sl-it' + (sel === it.key ? ' on' : '') + (it.soon ? ' soon' : '') + '" role="button" tabindex="0" data-key="' + esc(it.key) + '"><span class="sl-t" aria-hidden="true">' + esc(it.tile) + '</span>' +
      '<div style="min-width:0"><div class="n">' + esc(it.name) + '</div><div class="m">' + esc(it.desc) + '</div><div class="sl-cs">' + cs.join('') + '</div></div></div>';
  }
  function runsIn(it) { return where === 'all' || it.where === where || it.where === 'both'; }
  // Where steps run: the boot image and first boot filter the list (a step that runs in both shows in both); After Ready says
  // what happens once the sign-in screen opens. Beside them, the way to run a script of your own.
  function how() {
    var el = $('slHow');
    if (!el) return;
    var n = { boot: 0, first: 0 };
    items().forEach(function (it) { if (it.where !== 'first') n.boot++; if (it.where !== 'boot') n.first++; });
    var ph = function (k, num, t, d) {
      return '<button type="button" class="sl-ph" data-where="' + k + '" aria-pressed="' + (where === k) + '" title="' + (where === k ? 'Show every step again' : 'Show only the steps that run here') + '"><span class="k"><span>' + num + '</span><span>' + plural(n[k], 'step') + '</span></span><b>' + t + '</b><small>' + d + '</small></button>';
    };
    el.innerHTML = ph('boot', 'First', 'Boot image', 'Before Windows is on the disk: erase, partition, apply Windows, add drivers, set the BIOS and prepare the joins.') +
      ph('first', 'Then', 'First boot', 'In the new Windows, as SYSTEM, before anyone can sign in. The Nimbus screen stays up through every step.') +
      '<div class="sl-ph info"><span class="k"><span>Last</span><span>No steps</span></span><b>After Ready</b><small>The sign-in screen opens and the sequence is done. Apps and policies arrive from Intune and IntuneSync.</small></div>' +
      '<div class="sl-own"><b>Run your own script</b><ol><li>Upload a PowerShell script (.ps1), or pick one already published.</li><li>Say when it runs and its time limit; its settings become plain questions.</li>' +
      '<li>Save it, then add it to a <a class="nim-link" href="intune_imaging_sequences.do">task sequence</a> from Add a Step.</li></ol>' +
      '<small class="sb-help">Run Your Own Script, at the top of the page, walks you through it.</small></div>';
  }
  function list() {
    how();
    var all = items().filter(matches).filter(runsIn), shown = all.filter(function (it) { return purpose === 'all' || (purpose === 'yours' ? it.mine : it.cat === purpose); });
    chips(all);
    var mine = latestSteps().length, soon = items().filter(function (it) { return it.soon; }).length;
    $('slCount').textContent = B.length + ' built in, ' + mine + ' yours' + (soon ? ', ' + soon + ' coming soon' : '');
    var html = '';
    CATS.forEach(function (c) {
      var g = shown.filter(function (it) { return it.cat === c[0]; });
      if (!g.length) return;
      html += '<div class="sl-grp">' + esc(c[1]) + '<span class="d">' + esc(c[2]) + '</span></div>' + g.map(row).join('');
    });
    if (!html) html = '<div class="card-body"><div class="nim-empty">' + (purpose === 'yours' && !query ? 'None of your own yet. Run Your Own Script, at the top, uploads a script and makes it a step.' : 'No step matches. Try fewer words, another purpose' + (where === 'all' ? '' : ', or press ' + WH[where] + ' again to show steps that run anywhere') + '.') + '</div></div>';
    // Retired steps (yours only): out of Add a Step until someone brings one back.
    var gone = (purpose === 'yours' || purpose === 'all') && !query ? retiredSteps() : [];
    if (gone.length) {
      html += '<div class="sl-grp">Retired<span class="d">Out of Add a Step. Nothing was deleted.</span></div>' + gone.map(function (s) {
        return '<div class="sl-ret"><span class="sl-t" aria-hidden="true">PS</span><div style="min-width:0"><div class="n">' + esc(s.name) + '</div><div class="m">Version ' + esc(s.version) + ', retired</div></div>' +
          '<button class="btn btn-secondary btn-sm" type="button" data-restore="' + esc(s.id) + '" data-name="' + esc(s.name) + '">Bring Back</button></div>';
      }).join('');
    }
    $('slList').innerHTML = html;
    labToggle();
  }
  function labToggle() {
    if (!ST || (!ST.labJobs && !withLab)) { $('slLab').innerHTML = ''; return; }
    $('slLab').innerHTML = '<button class="sl-labt" type="button" id="slLabT" aria-pressed="' + withLab + '" title="Lab jobs are left out of the run figures unless this is on">Include ' + plural(ST.labJobs, 'lab job') + '</button>';
  }

  // ---------- the detail panel ----------
  function head(tile, eye, title, text, acts) {
    return '<div class="sl-dh"><span class="sl-t" aria-hidden="true">' + esc(tile) + '</span><div style="min-width:0"><div class="sl-eye">' + esc(eye) + '</div><h2>' + esc(title) + '</h2>' +
      (text ? '<p>' + esc(text) + '</p>' : '') + '</div><div class="sl-acts">' + (acts || '') + '</div></div>';
  }
  function runs(st, title) {
    var days = ST ? ST.days : 30, h = '<div class="sl-sec"><h3>' + esc(title || 'How it has run, last ' + days + ' days') + '</h3>';
    if (!ST) return h + '<p class="sl-note">Loading the run figures...</p></div>';
    if (!st || !st.runs) {
      return h + '<p class="sl-note">No runs on ' + (withLab ? 'any' : 'real') + ' jobs in the last ' + days + ' days.' +
        (st && st.labRuns && !withLab ? ' It ran ' + plural(st.labRuns, 'time') + ' on lab jobs; turn on Include lab jobs to count them.' : '') + '</p></div>';
    }
    var p = pct(st), hs = st.hist, max = 0;
    h += '<div class="sl-stats"><div class="sl-stat"><div class="k">Runs</div><div class="v">' + st.runs + '</div></div>' +
      '<div class="sl-stat"><div class="k">First try</div><div class="v ' + tone(p) + '">' + p + '%</div></div>' +
      '<div class="sl-stat"><div class="k">Typical time</div><div class="v">' + dur(st.typicalSeconds) + '</div></div>' +
      '<div class="sl-stat"><div class="k">Slowest</div><div class="v' + (st.slowestSeconds !== null && st.typicalSeconds && st.slowestSeconds > 3 * st.typicalSeconds ? ' warn' : '') + '">' + dur(st.slowestSeconds) + '</div></div></div>';
    if (hs) {
      hs.counts.forEach(function (c) { if (c > max) max = c; });
      h += '<div class="sl-hist" role="img" aria-label="How long each run took, in ' + hs.counts.length + ' steps of ' + esc(dur(hs.width)) + '">' + hs.counts.map(function (c, i) {
        var tip = (i === hs.counts.length - 1 ? dur(hs.width * i) + ' or more' : dur(hs.width * i) + ' to ' + dur(hs.width * (i + 1))) + ': ' + plural(c, 'run') + (hs.failed[i] ? ', ' + hs.failed[i] + ' failed' : '');
        return '<i title="' + esc(tip) + '" style="height:' + (c ? Math.max(6, Math.round(100 * c / max)) : 0) + '%"><b style="height:' + (c ? Math.round(100 * hs.failed[i] / c) : 0) + '%"></b></i>';
      }).join('') + '</div><div class="sl-hl"><span>Under ' + dur(hs.width) + '</span><span>' + dur(hs.width * 5) + '</span><span>Over ' + dur(hs.width * 9) + '</span></div>';
    }
    var again = st.runs - st.firstTry;
    h += '<p class="sl-note">' + (again ? plural(again, 'run') + ' needed a second try' + (st.failures.length ? '. The latest:' : '.') : 'Every run passed the first time.') +
      (st.labRuns && !withLab ? ' Lab jobs are left out (' + plural(st.labRuns, 'run') + ').' : '') + '</p>';
    if (st.failures.length) {
      h += '<ul class="sl-fails">' + st.failures.map(function (f) {
        return '<li><a class="nim-link" href="intune_imaging_job.do?job=' + encodeURIComponent(f.jobId) + '">' + esc(f.job) + '</a>' + (f.model ? ', ' + esc(f.model) : '') + ', ' + esc(day(f.at)) + ': ' + esc(f.message || 'Failed') + '</li>';
      }).join('') + '</ul>';
    }
    return h + '</div>';
  }
  function filled(v) { return !(v === undefined || v === null || v === '' || (v instanceof Array && !v.length) || (typeof v === 'object' && !(v instanceof Array) && !Object.keys(v).length)); }
  function changed(key, u) {
    var d = DEF[key] || {}, p = u.params || {}, lab = {}, out = [], k;
    if (p.tooLong) return ['Settings'];
    (SET[key] || []).forEach(function (s) { if (s[0]) lab[s[0]] = s; });
    var keys = {};
    for (k in d) if (d.hasOwnProperty(k)) keys[k] = 1;
    for (k in p) if (p.hasOwnProperty(k)) keys[k] = 1;
    for (k in keys) {
      if (!keys.hasOwnProperty(k) || (lab[k] && lab[k][4])) continue;
      var dv = d[k], pv = p[k];
      if (pv === undefined || (!filled(pv) && !filled(dv))) continue;
      if (dv !== undefined && canon(dv) === canon(pv)) continue;
      out.push(lab[k] ? lab[k][1] : k);
    }
    if (!!u.coe !== !!COE[key]) out.push(u.coe ? 'Carries on if it fails' : 'Stops if it fails');
    return out;
  }
  // JSON with the keys in order, so the same settings saved in another order are not a change.
  function canon(v) {
    if (v instanceof Array) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function stateWords(u) { return 'v' + u.version + ', ' + ({ draft: 'draft', awaiting_approval: 'awaiting approval', approved: 'approved' }[u.state] || u.state); }
  // Each sequence once, at its newest version, plus its approved version when the newest is not approved. Lab sequences only on request.
  function usedRows(st) {
    var all = st ? st.used.slice().sort(function (a, b) { return (a.lab ? 1 : 0) - (b.lab ? 1 : 0) || a.seq.localeCompare(b.seq) || b.version - a.version; }) : [];
    var top = {}, ok = {}, lab = {}, out = [];
    all.forEach(function (u) {
      if (u.lab) lab[u.seqId] = 1;
      if (u.lab && !showLab) return;
      if (!top[u.seqId]) { top[u.seqId] = u; if (u.state === 'approved') ok[u.seqId] = 1; out.push(u); }
      else if (!ok[u.seqId] && u.state === 'approved') { ok[u.seqId] = 1; out.push(u); }
    });
    out.labs = Object.keys(lab).length;
    return out;
  }
  function labMore(rows) { return rows.labs && !showLab ? ' <button class="sl-labt" type="button" id="slShowLab">Show ' + plural(rows.labs, 'lab sequence') + '</button>' : ''; }
  function usedBuilt(it, st) {
    var rows = usedRows(st);
    var h = '<div class="sl-sec"><h3>Where it is used</h3>';
    if (!ST) return h + '<p class="sl-note">Loading...</p></div>';
    if (!rows.length) return h + '<p class="sl-note">No task sequence uses it yet. Add it from Add a Step in a task sequence.' + labMore(rows) + '</p></div>';
    h += '<div class="sl-tw"><table class="sl-tbl"><thead><tr><th>Task sequence</th><th>Version</th><th>Settings</th></tr></thead><tbody>' + rows.map(function (u) {
      var ch = changed(it.key, u);
      return '<tr><td><a class="nim-link" href="intune_imaging_sequence.do?id=' + encodeURIComponent(u.seqId) + '">' + esc(u.seq) + '</a>' + (u.lab ? ' <span class="sl-chip">Lab</span>' : '') +
        (u.name && u.name !== it.name ? '<div class="nim-small">As ' + esc(u.name) + '</div>' : '') + '</td><td class="dv">' + esc(stateWords(u)) + '</td><td>' +
        (u.off ? '<span class="sl-chip">Off</span> ' : '') + (ch.length ? '<span class="sl-chip vio">Changed: ' + esc(ch.join(', ')) + '</span>' : '<span class="sl-chip">Default</span>') + '</td></tr>';
    }).join('') + '</tbody></table></div><p class="sl-note">Settings are changed inside each task sequence; this page shows them.' + labMore(rows) + '</p></div>';
    return h;
  }
  function builtDetail(it) {
    var st = stat(it.key), set = SET[it.key] || [], cat = CAT[it.cat];
    var h = head(it.tile, cat[1] + ', built in', it.name, it.desc + (it.needs && it.needs !== 'Nothing' ? ' Needs: ' + it.needs.charAt(0).toLowerCase() + it.needs.slice(1) + (/[.]$/.test(it.needs) ? '' : '.') : ''),
      '<a class="btn btn-secondary btn-sm" href="intune_imaging_sequences.do">Task Sequences</a>');
    if (it.soon) h += '<div class="sl-sec"><div class="nim-msg warn" style="margin:0">' + esc(ST.planned[it.key === 'drivers:fb' ? 'drivers' : it.key]) + '</div></div>';
    if (it.key === 'run-script') h += '<div class="sl-sec"><div class="nim-msg info" style="margin:0">For a script of your own, Run Your Own Script is easier: it uploads the script and turns its settings into plain questions, so nobody types arguments.</div></div>';
    h += runs(st);
    var rowsSet = set.map(function (s) { return '<tr><td>' + esc(s[1]) + '</td><td class="dv">' + esc(s[2]) + '</td><td>' + esc(s[3]) + '</td></tr>'; });
    if (WHEN[it.key]) rowsSet.push('<tr><td>Runs only when</td><td class="dv">' + esc(WHEN[it.key]) + '</td><td>A condition the sequence can change.</td></tr>');
    rowsSet.push('<tr><td>If it fails</td><td class="dv">' + (COE[it.key] ? 'Carry on' : 'Stop for IT') + '</td><td>' + (it.cat === 'join' ? 'A join always stops for IT; Retry runs it again.' : 'Retry runs it again.') + '</td></tr>');
    h += '<div class="sl-sec"><h3>Settings it takes</h3>' + (set.length ? '' : '<p class="sl-note" style="margin:0 0 8px">No settings of its own. ' + esc(NOSET[it.key] || '') + '</p>') +
      '<div class="sl-tw"><table class="sl-tbl"><thead><tr><th>Setting</th><th>Default</th><th>What it means</th></tr></thead><tbody>' + rowsSet.join('') + '</tbody></table></div></div>';
    return h + usedBuilt(it, st);
  }
  // ---------- your steps: what one does, read only ----------
  function blank(v) { return v === '' || v === null || v === undefined; }
  function scriptOf(id) { var f = null; (C ? C.files.concat(C.retired || []) : []).forEach(function (x) { if (x.id === id) f = x; }); return f; }
  function date(iso) { var d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); }
  function kindWords(q) {
    if (q.type === 'boolean') return 'Yes or no';
    if (q.type === 'number') return q.min !== undefined && q.max !== undefined ? 'A number from ' + q.min + ' to ' + q.max : 'A number';
    if (q.type === 'dropdown') return 'Pick from a list';
    if (q.type === 'longtext') return 'Long text';
    if (q.type === 'content') return 'A file from the Content Library';
    return 'Text';
  }
  function answerWords(q, v) {
    if (q.type === 'boolean') return v === true || v === 'true' ? 'Yes' : 'No';
    if (blank(v)) return '';
    if (q.type === 'content') return fileName(v) || 'A library file';
    return String(v);
  }
  // The live sentence: the step's sentence with each {Question} replaced by its answer (the usual answers here).
  function sayText(sentence, name, qs) {
    var t = String(sentence || '').trim() || String(name || '').trim() || 'Runs the script';
    t = t.replace(/\{([^{}]+)\}/g, function (m, l) {
      var q = null;
      qs.forEach(function (x) { if (!q && String(x.label || '').trim().toLowerCase() === l.trim().toLowerCase()) q = x; });
      if (!q) return m;
      var a = answerWords(q, q['default']);
      return q.type === 'boolean' ? a.toLowerCase() : a || '(no answer yet)';
    });
    return /[.!?]$/.test(t) ? t : t + '.';
  }
  function whenWords(p) { return { winpe: 'In the boot image', firstboot: 'At first boot', any: 'In the boot image or at first boot' }[p] || 'At first boot'; }
  function mineDetail(it) {
    var s = it.row, d = s.definition || {}, st = stat('custom:' + it.name), vers = versionsOf(it.name), sc = scriptOf(d.script), qs = d.fields || [], used = 0;
    vers.forEach(function (v) { used += v.usedBy || 0; });
    var h = head('PS', CAT[it.cat][1] + ', yours, version ' + s.version, s.name, d.description || ('Runs ' + (fileName(d.script) || 'a script') + ' ' + whenWords(d.phase).toLowerCase() + '.'),
      '<button class="btn btn-secondary btn-sm" type="button" id="sVers" aria-pressed="' + showVersions + '">Versions (' + vers.length + ')</button>' +
      (used ? '' : '<button class="btn btn-secondary btn-sm" type="button" id="sRetire">Retire</button>') +
      '<button class="btn btn-primary btn-sm" type="button" id="sEdit">Edit Step</button>');
    if (showVersions) {
      h += '<div class="sl-sec"><h3>Versions</h3><div class="sl-tw"><table class="sl-tbl"><thead><tr><th>Version</th><th>Script</th><th>Saved</th><th>Used by</th></tr></thead><tbody>' + vers.map(function (v) {
        return '<tr><td class="dv">v' + esc(v.version) + (v.id === s.id ? ' <span class="sl-chip info">Latest</span>' : '') + '</td><td>' + esc(String(v.message || '').replace(/^Runs /, '')) + '</td><td>' + esc(day(v.updated)) + (v.by ? ', ' + esc(v.by) : '') + '</td><td>' +
          (v.usedBy ? plural(v.usedBy, 'sequence version') : 'Not used') + '</td></tr>';
      }).join('') + '</tbody></table></div></div>';
    }
    if (!sc) h += '<div class="sl-sec"><div class="nim-msg warn" style="margin:0">Its script is not in the Content Library any more. Edit the step and pick another script.</div></div>';
    else if (sc.state === 'retired') h += '<div class="sl-sec"><div class="nim-msg warn" style="margin:0">Its script, ' + esc(sc.name + ' version ' + sc.version) + ', is retired, so jobs cannot run this step. Edit the step and pick another script, or bring the script back in the Content Library.</div></div>';
    var syn = sc && sc.about && sc.about.synopsis ? sc.about.synopsis : sc ? sc.notes : '';
    h += '<div class="sl-sec"><h3>What it runs</h3><dl class="sl-kv"><dt>Script</dt><dd>' + (sc ? '<b>' + esc(sc.name) + '</b>, version ' + esc(sc.version) + (syn ? '<div class="nim-small">' + esc(syn) + '</div>' : '') : 'Missing') + '</dd>' +
      '<dt>When it runs</dt><dd>' + esc(whenWords(d.phase)) + '</dd><dt>Runs as</dt><dd>SYSTEM, hidden, in Windows PowerShell</dd><dt>Gives up after</dt><dd>' + esc(plural(d.timeoutMinutes || 30, 'minute')) + '</dd>' +
      '<dt>It worked when</dt><dd>' + esc(codeWords(d.successCodes || [0, 3010])) + '</dd>' + (sc && sc.sha256 ? '<dt>SHA-256</dt><dd class="nim-mono nim-small" style="margin:0">' + esc(sc.sha256) + '</dd>' : '') + '</dl>' +
      '<p class="sl-note">A device runs the script only when the file it downloads matches this fingerprint.</p></div>';
    h += '<div class="sl-sec"><h3>Use it in a task sequence</h3><ol class="sl-next"><li>Open a <a class="nim-link" href="intune_imaging_sequences.do">task sequence</a> and press Add a Step.</li>' +
      '<li>Pick Run a company script, then <b>' + esc(s.name) + '</b>.</li><li>Answer its questions and save. Try it on a lab sequence before a real one.</li></ol></div>';
    h += '<div class="sl-sec"><h3>Questions builders answer</h3>' + (!qs.length ? '<p class="sl-note" style="margin:0">None. The script runs as it is.</p>' :
      '<div class="sl-tw"><table class="sl-tbl"><thead><tr><th>Question</th><th>Kind of answer</th><th>Usual answer</th></tr></thead><tbody>' + qs.map(function (q) {
        var a = answerWords(q, q['default']);
        return '<tr><td>' + esc(q.label) + (q.hidden ? ' <span class="sl-chip">Not asked</span>' : q.required ? ' <span class="sl-chip warn">Required</span>' : '') + (q.help ? '<div class="nim-small">' + esc(q.help) + '</div>' : '') + '</td>' +
          '<td>' + esc(kindWords(q)) + '</td><td class="dv">' + (a ? esc(a) : '<span class="nim-small" style="margin:0">None</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>') + '</div>';
    h += '<div class="sl-sec"><h3>How it reads in a sequence</h3><div class="sb-say"><div class="k">' + esc(whenWords(d.phase)) + '</div><p class="s">' + esc(sayText(d.sentence, s.name, qs)) + '</p></div>' +
      (d.sentence ? '' : '<p class="sl-note">No sentence of its own yet, so builders see its name. Edit Step adds one.</p>') + '</div>';
    var rows = usedRows(st), latest = s.version, verOf = {};
    vers.forEach(function (v) { verOf[v.id] = v.version; });
    h += '<div class="sl-sec"><h3>Where it is used</h3>' + (!ST ? '<p class="sl-note">Loading...</p>' : !rows.length ? '<p class="sl-note">No task sequence uses it yet. It is in Add a Step for every task sequence.' + labMore(rows) + '</p>' :
      '<div class="sl-tw"><table class="sl-tbl"><thead><tr><th>Task sequence</th><th>Version</th><th>Step version</th></tr></thead><tbody>' + rows.map(function (u) {
        var sv = verOf[u.definition];
        return '<tr><td><a class="nim-link" href="intune_imaging_sequence.do?id=' + encodeURIComponent(u.seqId) + '">' + esc(u.seq) + '</a>' + (u.lab ? ' <span class="sl-chip">Lab</span>' : '') + '</td><td class="dv">' + esc(stateWords(u)) + '</td><td>' +
          (u.off ? '<span class="sl-chip">Off</span> ' : '') + (sv ? '<span class="sl-chip' + (sv === latest ? ' info' : '') + '">v' + sv + '</span>' + (sv < latest ? ' <span class="sl-chip warn">Older version</span>' : '') : '<span class="sl-chip">Unknown</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>') +
      '<p class="sl-note">' + (s.usedBy ? 'Editing makes version ' + (latest + 1) + '. Sequences keep the version they have until their next version, so a running sequence never changes under anyone.' :
        'No sequence uses this version yet, so editing changes it in place.') + labMore(rows) + '</p></div>';
    return h + runs(st);
  }
  function codeWords(c) {
    var w = c.map(function (x) { return x === 0 ? '0 (it worked)' : x === 3010 ? '3010 (it worked; Windows wants a restart)' : String(x); });
    return 'The script ends with ' + (w.length > 1 ? w.slice(0, -1).join(', ') + ' or ' + w[w.length - 1] : w[0]) + '.';
  }
  function retiredSteps() {
    var seen = {}, out = [];
    ((C && C.retired) || []).forEach(function (s) { if (s.kind === 'step' && !seen[s.name]) { seen[s.name] = true; out.push(s); } });
    return out.filter(function (s) { return !versionsOf(s.name).length; });
  }
  function findItem(key) { var f = null; items().forEach(function (it) { if (it.key === key) f = it; }); return f; }
  function detail() {
    var el = $('slDetail');
    var it = sel ? findItem(sel) : null;
    if (!it) { el.innerHTML = '<div class="card-body"><div class="nim-empty">Pick a step to see what it does, its settings, where it is used and how it has run.</div></div>'; return; }
    el.innerHTML = it.mine ? mineDetail(it) : builtDetail(it);
  }
  function pick(key, scroll) {
    sel = key;
    showVersions = false;
    showLab = false;
    list(); detail();
    var el = $('slDetail');
    el.scrollTop = 0;
    if (scroll && window.innerWidth <= 1060 && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function retireStep(it) {
    var name = it.name;
    nimConfirm(function () {
      busy = true;
      api('POST', '/content/items/' + encodeURIComponent(it.row.id) + '/retire').then(function (r) {
        busy = false;
        if (r.status !== 200) { note('err', r.error || 'Not retired.'); return; }
        note('ok', name + ' is retired. It is out of Add a Step; Bring Back, under Yours, puts it back.');
        loadContent(function () { pick('', false); });
      });
    }, 'Retire ' + name + '? It leaves the Step Library and Add a Step. Nothing is deleted, and Bring Back puts it back.', { ok: 'Retire', danger: true, title: 'Retire ' + name });
  }
  function restoreStep(id, name) {
    busy = true;
    api('POST', '/content/items/' + encodeURIComponent(id) + '/restore').then(function (r) {
      busy = false;
      if (r.status !== 200) { note('err', r.error || 'Not brought back.'); return; }
      note('ok', name + ' is back in the Step Library and in Add a Step.');
      loadContent(function () { pick('mine:' + name); });
    });
  }

  // ---------- the step builder: 1 the script, 2 the questions, 3 check and save ----------
  // BW is the step being made or changed. Questions come from the script itself (GET /content/files/{id}/script): nobody types a
  // setting name. The page re-draws a part on clicks and only the preview while someone types, so typing never loses its place.
  var BW = null, READS = {};
  var ICO = { check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.2v.3"/>', info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.3"/>',
    bad: '<circle cx="12" cy="12" r="8.5"/><path d="M9 9l6 6M15 9l-6 6"/>', chev: '<path d="M9.5 6l6 6-6 6"/>', back: '<path d="M14.5 6l-6 6 6 6"/>', up: '<path d="M6 14.5l6-6 6 6"/>',
    down: '<path d="M6 9.5l6 6 6-6"/>', script: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M7 9.5l3 2.5-3 2.5M12.5 15h4.5"/>', text: '<path d="M5 7h14M5 12h14M5 17h9"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>' };
  var TEXTK = [['text', 'Text'], ['longtext', 'Long text'], ['content', 'A file from the library']];
  var PARTS = [['Your script', 'Upload or pick it'], ['How it runs', 'When, how long'], ['Its settings', 'What builders answer'], ['Check and save', 'Then it is live']];
  function I(n, z) { z = z || 16; return '<svg width="' + z + '" height="' + z + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICO[n] || '') + '</svg>'; }
  function ps1(f) { return /\.ps1$/i.test(f.file || f.path || ''); }
  // The newest published version of each PowerShell script, and the version this step uses now when it is older.
  function scriptChoices() {
    var best = {}, out = [];
    scripts().forEach(function (f) { if (!ps1(f)) return; var k = f.name.toLowerCase(); if (!best[k] || f.version > best[k].version) best[k] = f; });
    Object.keys(best).sort().forEach(function (k) { out.push(best[k]); });
    if (BW && BW.script && !out.some(function (x) { return x.id === BW.script; })) { var cur = scriptOf(BW.script); if (cur) out.unshift(cur); }
    return out;
  }
  function oneLine(s) { s = String(s || '').replace(/\s+/g, ' ').trim(); var m = /^(.{12,200}?[.!?])(\s|$)/.exec(s); return m ? m[1] : s.length <= 200 ? s : ''; }
  function openBuilder(row) {
    var d = row ? row.definition || {} : {};
    BW = { id: row ? row.id : '', version: row ? row.version : 0, usedBy: row ? row.usedBy || 0 : 0, part: 1, tried: {}, dirty: false, msg: '', q: '', src: row ? 'pick' : 'upload', upFile: null, upName: '', upNotes: '', upMsg: '', upErr: '', upBusy: false,
      name: row ? row.name : '', description: d.description || '', auto: '', purpose: CAT[d.purpose] ? d.purpose : CAT[purpose] ? purpose : 'company', phase: d.phase || 'firstboot',
      timeoutMinutes: String(d.timeoutMinutes || 30), codes: (d.successCodes || [0, 3010]).join(', '), sentence: d.sentence || '', script: d.script || '',
      qs: (d.fields || []).map(function (f) { var q = JSON.parse(JSON.stringify(f)); q.must = !!f.mandatory; return q; }), skipped: [], dropped: [] };
    note('', '');
    showMode();
    renderBuilder();
    if (BW.script) readScript(BW.script);
    var b = $('slBuild');
    if (b && b.scrollIntoView) b.scrollIntoView({ block: 'start' });
  }
  function closeBuilder(force) {
    if (BW && BW.dirty && !force) { nimConfirm(function () { closeBuilder(true); }, 'Leave without saving? What you changed in this step is lost.', { ok: 'Leave', title: 'Leave the step' }); return; }
    BW = null;
    showMode();
    list(); detail();
  }
  function showMode() {
    var b = !!BW;
    $('slMain').hidden = b; $('slBuild').hidden = !b; $('slTools').hidden = b; $('slNew').hidden = b; $('slHow').hidden = b;
    if (!b) $('slBuild').innerHTML = '';
  }
  function readScript(id) {
    var r = READS[id];
    if (r && r.data) { merge(r.data); renderBuilder(); return; }
    if (r && r.busy) return;
    READS[id] = { busy: true };
    renderBuilder();
    api('GET', '/content/files/' + encodeURIComponent(id) + '/script').then(function (res) {
      READS[id] = res.status === 200 && res.json ? { data: res.json } : { error: res.error || 'Nimbus could not read the script.' };
      if (!BW || BW.script !== id) return;
      if (READS[id].data) merge(READS[id].data);
      renderBuilder();
    });
  }
  // Questions follow the script: one per setting it takes, in its order. Questions the builder already shaped keep their words,
  // order and answers; a setting the script no longer takes leaves; a new setting is added at the end. Safe to run again.
  function merge(data) {
    var by = {}, have = {}, next = [], dropped = [];
    data.params.forEach(function (p) { by[p.name.toLowerCase()] = p; });
    BW.qs.forEach(function (q) {
      var p = by[String(q.key).toLowerCase()];
      have[String(q.key).toLowerCase()] = true;
      if (p && p.kind !== 'none') next.push(sync(q, p)); else dropped.push(q.label || q.key);
    });
    data.params.forEach(function (p) {
      if (p.kind === 'none' || have[p.name.toLowerCase()]) return;
      var q = { key: p.name, label: p.label, help: p.helpLine || '', hidden: false, required: !!p.mandatory, type: 'text' };
      q['default'] = p.kind === 'switch' ? !!p['default'] : p.hasDefault ? p['default'] : '';
      next.push(sync(q, p));
    });
    BW.qs = next;
    if (dropped.length) BW.dropped = BW.dropped.concat(dropped);
    BW.skipped = data.params.filter(function (p) { return p.kind === 'none'; });
    var syn = oneLine(data.synopsis || '');
    if (syn && (!BW.description || BW.description === BW.auto)) { BW.description = syn; BW.auto = syn; }
  }
  function sync(q, p) {
    q.key = p.name; q.must = !!p.mandatory; q.computed = !!p.computed; q.min = p.min; q.max = p.max; q.psType = p.type;
    q.options = p.kind === 'choice' ? p.choices.slice() : [];
    q.type = p.kind === 'switch' ? 'boolean' : p.kind === 'number' ? 'number' : p.kind === 'choice' ? 'dropdown' : ['text', 'longtext', 'content'].indexOf(q.type) >= 0 ? q.type : 'text';
    if (q.must) q.required = true;
    if (q.type === 'boolean') { q['default'] = q['default'] === true || q['default'] === 'true'; q.required = false; }
    if (q.type === 'dropdown' && !blank(q['default']) && q.options.indexOf(String(q['default'])) < 0) q['default'] = '';
    if (q.label === undefined) q.label = p.label;
    if (q.help === undefined) q.help = '';
    return q;
  }
  function reading() { var r = BW.script ? READS[BW.script] : null; return r ? r : {}; }
  function codesOk() { return /^\s*-?\d+(\s*,\s*-?\d+)*\s*$/.test(BW.codes); }
  function timeOk() { var t = String(BW.timeoutMinutes).trim(); return /^\d+$/.test(t) && +t >= 1 && +t <= 240; }
  function qProblem(q) {
    if (!String(q.label || '').trim()) return 'Write the question builders are asked. It cannot be empty.';
    if (q.must && q.hidden && blank(q['default'])) return 'The script needs an answer. Ask builders, or give it a usual answer.';
    if (q.type === 'number' && !blank(q['default'])) {
      var n = Number(q['default']);
      if (isNaN(n)) return 'The usual answer must be a number.';
      if (q.min !== undefined && (n < q.min || n > q.max)) return 'The usual answer must be from ' + q.min + ' to ' + q.max + '.';
    }
    return '';
  }
  // What stops Save (bad) and what is worth a look (warn), by part, in plain words.
  function checks() {
    var out = [], rd = reading(), asked = BW.qs.filter(function (q) { return !q.hidden; });
    if (!BW.script) out.push({ part: 1, k: 'bad', t: 'Upload the script, or pick one already published (part 1).' });
    else if (rd.busy) out.push({ part: 1, k: 'bad', t: 'Nimbus is still reading the script. It takes a moment.' });
    else if (rd.error) out.push({ part: 1, k: 'bad', t: 'Nimbus could not read the script: ' + rd.error + ' Try again, or pick another script.' });
    else out.push({ part: 1, k: 'ok', t: 'The script is published, and its SHA-256 fingerprint is recorded, so devices run exactly this version.' });
    if (!BW.name.trim()) out.push({ part: 1, k: 'bad', t: 'Give the step a name builders see (part 1).' });
    if (!timeOk()) out.push({ part: 2, k: 'bad', t: 'Time limit: a whole number of minutes from 1 to 240 (part 2).' });
    if (!codesOk()) out.push({ part: 2, k: 'bad', t: 'Codes that mean it worked: whole numbers with commas between them (Advanced, part 2).' });
    if (timeOk() && codesOk()) out.push({ part: 2, k: 'ok', t: 'It runs ' + whenWords(BW.phase).toLowerCase() + ' as SYSTEM, and gives up after ' + plural(parseInt(BW.timeoutMinutes, 10), 'minute') + '.' });
    var bad = 0;
    BW.qs.forEach(function (q, i) { var p = qProblem(q); if (p) { bad++; if (bad === 1) out.push({ part: 3, k: 'bad', t: 'Question ' + (i + 1) + (q.label ? ', ' + q.label : '') + ': ' + p }); } });
    if (BW.qs.length && !bad) out.push({ part: 3, k: 'ok', t: asked.length ? 'Every question has plain words, and every answer the script needs is asked or filled in.' : 'Every question is answered for builders, so they are asked nothing.' });
    var pw = BW.qs.filter(function (q) { return /pass(word)?|pwd|secret|token|api.?key|credential/i.test(q.key + ' ' + q.label); });
    out.push(pw.length ? { part: 3, k: 'warn', t: pw[0].label + ' looks like a password. Answers show on the job page and in the logs, so passwords belong in Device Secrets.' } : { part: 3, k: 'ok', t: 'No question asks for a password.' });
    var miss = [];
    String(BW.sentence || '').replace(/\{([^{}]+)\}/g, function (m, l) { if (!BW.qs.some(function (q) { return String(q.label).trim().toLowerCase() === l.trim().toLowerCase(); })) miss.push(l); return m; });
    if (miss.length) out.push({ part: 3, k: 'warn', t: 'The sentence names {' + miss[0] + '}, which is not one of the questions, so builders would see the braces.' });
    else if (BW.sentence.trim()) out.push({ part: 3, k: 'ok', t: 'The sentence names only real questions.' });
    else out.push({ part: 3, k: 'info', t: 'No sentence yet, so builders see the step\'s name on their step.' });
    var st = BW.id ? stat('custom:' + BW.name) : null;
    out.push(st && st.runs ? { part: 4, k: 'ok', t: 'It ran ' + plural(st.runs, 'time') + ' on jobs in the last ' + ST.days + ' days.' } :
      { part: 4, k: 'warn', t: 'Not tried on a device yet. Add it to a lab sequence and run one job before a real sequence uses it.' });
    return out;
  }
  function partBad(n) { return checks().some(function (c) { return c.part === n && c.k === 'bad'; }); }
  function field(lbl, id, ctl, help, err) {
    return '<div class="sb-fld"><label class="sb-lbl" for="' + id + '">' + lbl + '</label>' + ctl + (err ? '<p class="sb-err">' + I('warn', 15) + '<span>' + esc(err) + '</span></p>' : '') + (help ? '<p class="sb-help">' + help + '</p>' : '') + '</div>';
  }
  function toggle(on, attrs, text, dis) { return '<button type="button" class="sb-tgl" role="switch" aria-checked="' + !!on + '"' + attrs + (dis ? ' disabled="disabled"' : '') + '><i></i><span>' + text + '</span></button>'; }

  // Part 1, your script: upload a new .ps1 (it is published at once) or pick one already published. Nimbus then reads it.
  function part1() {
    var list = scriptChoices(), rd = reading(), t = BW.tried[1], up = BW.src === 'upload';
    var h = '<div class="sb-q"><div class="sb-qh"><span class="sb-qn">1</span><h3>Which script should run?</h3></div>' +
      '<div class="sb-tgs" role="radiogroup" aria-label="Where the script comes from">' +
      '<button type="button" class="sb-tg" role="radio" data-src="upload" aria-checked="' + up + '">Upload a New Script</button>' +
      '<button type="button" class="sb-tg" role="radio" data-src="pick" aria-checked="' + !up + '">Pick a Published Script (' + list.length + ')</button></div>';
    if (up) h += upPanel();
    else if (!list.length) h += '<div class="nim-msg info" style="margin:0">No PowerShell script is published yet. Upload a New Script puts your first one in the Content Library.</div>';
    else {
      if (list.length > 6) h += '<input class="nim-in" id="sbQ" type="search" placeholder="Find a script by name or what it does" aria-label="Find a script" autocomplete="off" value="' + esc(BW.q) + '"/>';
      h += '<div class="sb-scripts" id="sbScripts" role="radiogroup" aria-label="Scripts">' + scriptCards(list) + '</div>' +
        '<p class="sb-help">Published PowerShell scripts (.ps1) from the <a class="nim-link" href="intune_imaging_content.do#files">Content Library</a>, newest version of each.</p>';
    }
    if (t && !BW.script) h += '<p class="sb-err">' + I('warn', 15) + '<span>Upload the script, or pick one already published.</span></p>';
    if (BW.script) {
      if (rd.busy || (!rd.data && !rd.error)) h += '<div class="sb-found info">' + I('info', 18) + '<span>Nimbus is reading the script to see what it asks for...</span></div>';
      else if (rd.error) h += '<div class="sb-found warn">' + I('warn', 18) + '<span><b>Nimbus could not read the script.</b> ' + esc(rd.error) + '</span></div>';
      else {
        var p = rd.data, qn = p.params.filter(function (x) { return x.kind !== 'none'; }), sc = scriptOf(BW.script);
        var who = sc ? '<b>' + esc(sc.name) + ', version ' + esc(sc.version) + '.</b> ' : '';
        if (p.problems.length) h += '<div class="sb-found warn">' + I('warn', 18) + '<span>' + who + esc(p.problems[0]) + ' You can still make the step; builders are asked nothing and the script runs as it is.</span></div>';
        else h += '<div class="sb-found">' + I('check', 18) + '<span>' + who + (qn.length ? 'It takes ' + plural(qn.length, 'setting') + ': ' + esc(listWords(qn.map(function (x) { return x.label; }))) +
          '. Each one becomes a plain question in part 3, so nobody types arguments.' : 'It takes no settings, so builders are asked nothing and it runs as it is.') +
          (BW.skipped.length ? ' ' + esc(plural(BW.skipped.length, 'setting')) + ' cannot be a question: ' + esc(BW.skipped.map(function (x) { return x.label; }).join(', ')) + '; part 3 says why.' : '') + '</span></div>';
      }
    }
    h += '<ul class="sb-trust"><li>' + I('check', 16) + '<span><b>Checked before it runs.</b> Publishing records the script\'s SHA-256 fingerprint; a device runs it only when the file it downloads matches.</span></li>' +
      '<li>' + I('lock', 16) + '<span><b>Never put a password in a script.</b> IT can read every script and job log; passwords go in Device Secrets, which only the steps built for them fetch.</span></li></ul></div>';
    h += '<div class="sb-q"><div class="sb-qh"><span class="sb-qn">2</span><h3>What do builders call it?</h3></div><div class="sb-g2">' +
      field('Step name', 'sbName', '<input class="nim-in' + (t && !BW.name.trim() ? ' bad' : '') + '" id="sbName" data-b="name" maxlength="120" value="' + esc(BW.name) + '" placeholder="Set the support details" autocomplete="off"/>',
        'Start with a verb, the way it reads in a sequence. <span class="sb-eg">For example: Set the power plan.</span>', t && !BW.name.trim() ? 'Give the step a name builders see.' : '') +
      field('In one line, what does it do?', 'sbDesc', '<input class="nim-in" id="sbDesc" data-b="description" maxlength="300" value="' + esc(BW.description) + '" placeholder="Puts the IT support number on the About page" autocomplete="off"/>',
        'Builders read this when they choose a step.' + (BW.auto && BW.description === BW.auto ? ' Filled in from the script\'s own description.' : ''), '') + '</div></div>';
    return h;
  }
  function kb(n) { return n < 1048576 ? Math.max(1, Math.ceil(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }
  function upPanel() {
    var f = BW.upFile, on = !!BW.upBusy;
    return '<div class="sb-up"><label class="sb-drop" for="sbFile"><span class="sb-gi">' + I('script', 18) + '</span><span><b>' + (f ? esc(f.name) : 'Pick a PowerShell script (.ps1)') + '</b><small>' +
      (f ? esc(kb(f.size)) + '. Pick again to change it.' : 'Or drop the file here. Up to 200 MB; most scripts are a few KB.') + '</small></span></label>' +
      '<input class="sb-file" type="file" id="sbFile" accept=".ps1"' + (on ? ' disabled="disabled"' : '') + '/>' +
      '<div class="sb-g2">' + field('Name in the Content Library', 'sbUpName', '<input class="nim-in" id="sbUpName" data-u="upName" maxlength="120" value="' + esc(BW.upName) + '" placeholder="Set-PowerPlan" autocomplete="off"/>',
        'Uploading the same name again makes its next version.', '') +
      field('Notes for IT (optional)', 'sbUpNotes', '<input class="nim-in" id="sbUpNotes" data-u="upNotes" maxlength="300" value="' + esc(BW.upNotes) + '" placeholder="Who owns it, what it changes" autocomplete="off"/>',
        'Builders see the script\'s own description (its .SYNOPSIS) instead.', '') + '</div>' +
      '<div class="sb-upf"><button class="btn btn-primary btn-sm" type="button" id="sbUpGo"' + (on ? ' disabled="disabled"' : '') + '>' + (on ? 'Uploading...' : 'Upload and Publish') + '</button>' +
      (BW.upErr ? '<span class="sb-err" role="status">' + I('warn', 15) + '<span>' + esc(BW.upErr) + '</span></span>' : '<span class="sb-help" role="status">' + esc(BW.upMsg || 'Publishing hashes the file and copies it to Azure, where devices download it.') + '</span>') + '</div></div>';
  }
  // Upload and Publish: the same three calls as the Content Library (a new file row, the attachment, publish), then the new
  // version is picked for this step and read.
  function uploadScript() {
    var f = BW.upFile, name = String(BW.upName || '').trim();
    BW.upErr = '';
    if (!f) BW.upErr = 'Pick the .ps1 file first.';
    else if (!/\.ps1$/i.test(f.name)) BW.upErr = 'Pick a PowerShell script, a file that ends in .ps1.';
    else if (f.size > 200 * 1048576) BW.upErr = 'Scripts up to 200 MB.';
    else if (!name) BW.upErr = 'Give the script a name for the Content Library.';
    if (BW.upErr) { renderBuilder(); return; }
    var me = BW;
    me.upBusy = true; me.upMsg = 'Uploading ' + f.name + '...'; busy = true;
    renderBuilder();
    var stop = function (why) { busy = false; me.upBusy = false; me.upMsg = ''; me.upErr = why; if (BW === me) renderBuilder(); return null; };
    api('POST', '/content/files', { kind: 'script', name: name, notes: String(BW.upNotes || '').trim() || 'Uploaded in the Step Library.' }).then(function (r) {
      if (r.status !== 201 || !r.json || !r.json.id) return stop(r.error || 'The upload could not be started.');
      var id = r.json.id;
      return fetch('/api/now/attachment/file?table_name=u_intune_img_media&table_sys_id=' + encodeURIComponent(id) + '&file_name=' + encodeURIComponent(f.name), {
        method: 'POST', credentials: 'same-origin', headers: { 'Accept': 'application/json', 'Content-Type': 'application/octet-stream', 'X-UserToken': window.g_ck || '' }, body: f
      }).then(function (x) { return x.status < 300; }, function () { return false; }).then(function (ok) {
        if (!ok) return stop('The upload to ServiceNow failed. Try again.');
        me.upMsg = 'Hashing ' + f.name + ' and copying it to Azure...';
        if (BW === me) renderBuilder();
        return api('POST', '/content/files/' + encodeURIComponent(id) + '/publish').then(function (p) {
          if (p.status !== 200 || !p.json) return stop((p.error || 'The script could not be published.') + ' It waits in the Content Library; press Upload on it there to try again.');
          return api('GET', '/content').then(function (cl) {
            busy = false;
            if (cl.status === 200 && cl.json) C = cl.json;
            me.upBusy = false; me.upFile = null; me.upErr = ''; me.upMsg = '';
            if (BW !== me) return;
            BW.src = 'pick'; BW.script = id; BW.dirty = true; BW.dropped = []; BW.msg = '';
            note('ok', p.json.name + ' version ' + p.json.version + ' is published, with its SHA-256 recorded. It is picked for this step.');
            readScript(id);
            renderBuilder();
          });
        });
      });
    });
  }
  // Part 2, how it runs: when, as whom, how long, and where builders find it.
  function partHow() {
    var t = BW.tried[2];
    var whens = [['firstboot', 'At first boot', 'In the new Windows, before anyone can sign in. Most scripts run here.'], ['winpe', 'In the boot image', 'Before Windows starts, for scripts written for it. The new Windows is on the drive in NIMBUS_WINDOWS.']];
    if (BW.phase === 'any') whens.push(['any', 'Either one', 'Wherever the builder puts it in the sequence.']);
    var h = '<div class="sb-q"><div class="sb-qh"><span class="sb-qn">1</span><h3>When does it run?</h3></div><div class="sb-rcards" role="radiogroup" aria-label="When it runs">' + whens.map(function (w) {
      var on = BW.phase === w[0];
      return '<button type="button" class="sb-rc' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-when="' + w[0] + '"><span class="dot"></span><span><b>' + w[1] + '</b><small>' + w[2] + '</small></span></button>';
    }).join('') + '</div><p class="sb-help">Nothing from a task sequence runs after Ready: the sign-in screen opens, and apps and policies come from Intune and IntuneSync.</p></div>';
    h += '<div class="sb-q"><div class="sb-qh"><span class="sb-qn">2</span><h3>What it runs as</h3></div><dl class="sb-facts">' +
      '<dt>Account</dt><dd><b>SYSTEM</b>, the device itself. Nobody is signed in, so there is no user profile or mapped drive.</dd>' +
      '<dt>Program</dt><dd>Windows PowerShell, hidden, with nothing to click. The execution policy is bypassed for this script only.</dd>' +
      '<dt>Arguments</dt><dd>The settings in its param() block, answered as plain questions in part 3.</dd>' +
      '<dt>Variables</dt><dd>The sequence\'s variables, as NIMBUS_<i>Name</i> environment variables. A line NIMBUS-SET <i>Name</i>=<i>Value</i> in its output sets one for later steps.</dd>' +
      '<dt>Output</dt><dd>Everything it writes goes into the job\'s log.</dd></dl></div>';
    h += '<div class="sb-q"><div class="sb-qh"><span class="sb-qn">3</span><h3>How long may it take?</h3></div>' +
      field('Time limit', 'sbTime', '<div class="sb-unit"><input class="nim-in' + (t && !timeOk() ? ' bad' : '') + '" id="sbTime" data-b="timeoutMinutes" type="number" min="1" max="240" value="' + esc(BW.timeoutMinutes) + '"/><span>minutes</span></div>',
        'From 1 to 240. If the script is still running then, Nimbus stops it and the job asks a technician, who can retry it.', t && !timeOk() ? 'A whole number of minutes from 1 to 240.' : '') + '</div>';
    h += '<div class="sb-q"><div class="sb-qh"><span class="sb-qn">4</span><h3>Where do builders find it?</h3></div><div class="sb-tgs" role="radiogroup" aria-label="Purpose">' + CATS.map(function (c) {
      return '<button type="button" class="sb-tg" role="radio" aria-checked="' + (BW.purpose === c[0]) + '" data-purpose="' + c[0] + '">' + esc(c[1]) + '</button>';
    }).join('') + '</div><p class="sb-help">The Step Library lists it under ' + esc(CAT[BW.purpose][1]) + ', and Add a Step in every task sequence lists it under Run a company script.</p></div>';
    var advBad = t && !codesOk();
    h += '<details class="sb-adv" id="sbAdv"' + (BW.advOpen || advBad ? ' open="open"' : '') + '><summary><span class="chev">' + I('chev', 16) + '</span><span><b>Advanced</b><small>The exit codes that mean it worked. The usual answers are already in.</small></span></summary>' +
      '<div class="sb-ab">' + field('Codes that mean it worked', 'sbCodes', '<input class="nim-in nim-mono' + (t && !codesOk() ? ' bad' : '') + '" id="sbCodes" data-b="codes" value="' + esc(BW.codes) + '" autocomplete="off"/>',
        '0 means it worked, and 3010 means it worked and Windows wants a restart. Ask the script\'s author before changing them.', t && !codesOk() ? 'Whole numbers, with commas between them.' : '') + '</div></details>';
    return h;
  }
  function listWords(a) { return a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || ''; }
  function scriptCards(list) {
    var q = BW.q.trim().toLowerCase(), shown = list.filter(function (f) { return !q || (f.name + ' ' + ((f.about && f.about.synopsis) || '') + ' ' + f.notes).toLowerCase().indexOf(q) >= 0; });
    if (!shown.length) return '<div class="nim-empty">No script matches. Try fewer words.</div>';
    var newest = {};
    scripts().forEach(function (f) { var k = f.name.toLowerCase(); newest[k] = Math.max(newest[k] || 0, f.version); });
    return shown.map(function (f) {
      var on = BW.script === f.id, a = f.about || {}, d = a.synopsis || f.notes || '', n = (a.asks || []).length;
      var older = f.version < (newest[f.name.toLowerCase()] || 0);
      return '<button type="button" class="sb-sc' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-script="' + esc(f.id) + '"><span class="dot"></span><span class="sb-sct">' +
        '<span class="sb-scn"><b>' + esc(f.name) + '</b><span class="sl-chip">Version ' + esc(f.version) + '</span>' + (older ? '<span class="sl-chip warn">A newer version is published</span>' : '') + '</span>' +
        '<span class="sb-scm">' + (a.problem ? esc(a.problem) : (n ? 'Asks ' + plural(n, 'question') : 'Asks nothing')) + ', updated ' + esc(date(f.updated)) + '</span>' +
        '<span class="sb-scd"' + (d ? ' title="' + esc(d) + '"' : '') + '>' + esc(d || 'The script has no description of its own.') + '</span></span></button>';
    }).join('');
  }
  function defaultCtl(q, i) {
    var a = ' data-qf="default" data-i="' + i + '" aria-label="Filled in already"', v = q['default'];
    if (q.type === 'boolean') return toggle(v === true, ' data-qdef="' + i + '"', v === true ? 'Yes' : 'No');
    if (q.type === 'dropdown') return '<select class="nim-in"' + a + '><option value="">No usual answer</option>' + q.options.map(function (o) { return '<option' + (String(v) === o ? ' selected="selected"' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>';
    if (q.type === 'content') {
      var fs = ((C && C.files) || []).filter(function (x) { return x.published; });
      return '<select class="nim-in"' + a + '><option value="">None</option>' + fs.map(function (x) { return '<option value="' + esc(x.id) + '"' + (String(v) === x.id ? ' selected="selected"' : '') + '>' + esc(x.name + ', version ' + x.version) + '</option>'; }).join('') + '</select>';
    }
    if (q.type === 'longtext') return '<textarea class="nim-in" rows="3"' + a + '>' + esc(v) + '</textarea>';
    var bad = BW.tried[3] && qProblem(q) && q.type === 'number' && !blank(v);
    return '<input class="nim-in' + (bad ? ' bad' : '') + '"' + a + (q.type === 'number' ? ' type="number"' + (q.min !== undefined ? ' min="' + q.min + '" max="' + q.max + '"' : '') : '') + ' value="' + esc(v) + '"' +
      (q.computed && blank(v) ? ' placeholder="Empty: the script works it out"' : '') + ' autocomplete="off"/>';
  }
  function qCard(q, i) {
    var n = BW.qs.length, pr = BW.tried[3] ? qProblem(q) : '';
    var hd = '<div class="sb-qch"><span class="sl-eye">Question ' + (i + 1) + '</span><span class="sl-chip" title="The name the script uses for this setting">From the script: <span class="nim-mono">' + esc(q.key) + '</span></span><span class="sp"></span>' +
      '<button type="button" class="sb-ib" data-qup="' + i + '" aria-label="Move ' + esc(q.label || 'this question') + ' up"' + (i ? '' : ' disabled="disabled"') + '>' + I('up', 16) + '</button>' +
      '<button type="button" class="sb-ib" data-qdown="' + i + '" aria-label="Move ' + esc(q.label || 'this question') + ' down"' + (i < n - 1 ? '' : ' disabled="disabled"') + '>' + I('down', 16) + '</button>' +
      toggle(!q.hidden, ' data-qask="' + i + '"', 'Ask builders') + '</div>';
    if (q.hidden) {
      var a = answerWords(q, q['default']);
      return '<div class="sb-qc off" data-q="' + i + '">' + hd + '<div class="sb-g2"><div class="sb-fld"><span class="sb-lbl">' + esc(q.label || q.key) + '</span><p class="sb-help">Builders are not asked. ' +
        (a ? 'The usual answer is used every time.' : q.must ? '' : 'The script works out the answer by itself.') + '</p>' +
        (pr ? '<p class="sb-err">' + I('warn', 15) + '<span>' + esc(pr) + '</span></p>' : '') + '</div>' +
        '<div class="sb-fld"><span class="sb-lbl">Usual answer</span>' + defaultCtl(q, i) + '</div></div></div>';
    }
    var kind = q.type === 'text' || q.type === 'longtext' || q.type === 'content' ? '<div class="sb-tgs">' + TEXTK.map(function (k) {
      return '<button type="button" class="sb-tg" data-qtype="' + i + '" data-v="' + k[0] + '" aria-pressed="' + (q.type === k[0]) + '">' + k[1] + '</button>';
    }).join('') + '</div>' : '<div><span class="sl-chip info">' + esc(kindWords(q)) + '</span></div>' + (q.type === 'dropdown' ? '<p class="sb-help">The choices come from the script: ' + esc(q.options.join(', ')) + '.</p>' : '');
    var labelErr = BW.tried[3] && !String(q.label || '').trim();
    return '<div class="sb-qc" data-q="' + i + '">' + hd +
      field('What builders are asked', 'sbq' + i, '<input class="nim-in' + (labelErr ? ' bad' : '') + '" id="sbq' + i + '" data-qf="label" data-i="' + i + '" maxlength="80" value="' + esc(q.label) + '" autocomplete="off"/>',
        'Write it the way you would ask a technician. <span class="sb-eg">For example: Support phone number.</span>', labelErr ? 'Write the question builders are asked. It cannot be empty.' : '') +
      '<div class="sb-fld"><span class="sb-lbl">Kind of answer</span>' + kind + '</div>' +
      '<div class="sb-g2">' + field('A help line under it', 'sbqh' + i, '<input class="nim-in" id="sbqh' + i + '" data-qf="help" data-i="' + i + '" maxlength="300" value="' + esc(q.help) + '" autocomplete="off"/>', 'One short sentence. Optional.', '') +
      '<div class="sb-fld"><span class="sb-lbl">Filled in already</span>' + defaultCtl(q, i) + (pr && !labelErr ? '<p class="sb-err">' + I('warn', 15) + '<span>' + esc(pr) + '</span></p>' : '') +
      '<p class="sb-help">' + (q.type === 'boolean' ? 'The usual answer, so most builders change nothing.' : 'The usual answer, so most builders change nothing. Leave it empty if there is none.') + '</p></div></div>' +
      (q.type === 'boolean' ? '' : q.must ? '<p class="sb-lock">' + I('lock', 15) + '<span>The script needs an answer, so builders must answer it.</span></p>' : toggle(q.required, ' data-qreq="' + i + '"', 'Builders must answer it')) + '</div>';
  }
  function insertPills() {
    return BW.qs.filter(function (q) { return String(q.label || '').trim(); }).map(function (q) { return '<button type="button" class="sb-tg" data-ins="' + esc(q.label) + '">' + esc(q.label) + '</button>'; }).join('');
  }
  function partQs() {
    var rd = reading();
    if (!BW.script) return '<div class="nim-empty">Pick a script in part 1 first. Its settings become the questions here.</div>';
    if (rd.busy || (!rd.data && !rd.error)) return '<div class="nim-empty">Nimbus is reading the script...</div>';
    var h = '<p class="sb-help">These are the script\'s arguments. Each setting in its param() block is a question here, so builders answer it in plain words instead of typing arguments. Write it the way you would ask a technician; the usual answer goes in already, so most builders change nothing. Turn off Ask builders to use the usual answer every time.</p>';
    if (BW.dropped.length) h += '<div class="nim-msg info" style="margin:0">' + esc('Left out, because the script does not take them any more: ' + BW.dropped.join(', ') + '.') + '</div>';
    h += BW.qs.length ? '<div class="sb-qs">' + BW.qs.map(qCard).join('') + '</div>' : '<div class="nim-empty">This script takes no settings, so builders are asked nothing. It runs as it is.</div>';
    if (BW.skipped.length) {
      h += '<div class="sb-skip"><span class="sb-lbl">Not a question</span><ul>' + BW.skipped.map(function (p) { return '<li><b>' + esc(p.label) + '.</b> ' + esc(p.why) + '</li>'; }).join('') + '</ul></div>';
    }
    h += '<p class="sb-help"><b>Never ask for a password here.</b> Answers show on the job page and in the logs. Passwords belong in Device Secrets.</p>';
    h += '<div class="sb-q"><div class="sb-qh"><span class="sb-qn vio">' + I('text', 13) + '</span><h3>How the step reads in a sequence</h3></div>' +
      '<input class="nim-in" id="sbSay" data-b="sentence" maxlength="300" value="' + esc(BW.sentence) + '" placeholder="For example: Set the support number to {Support phone number}" aria-label="How the step reads in a sequence" autocomplete="off"/>' +
      (BW.qs.length ? '<div class="sb-ins"><span>Put an answer in:</span><span class="sb-tgs" id="sbIns">' + insertPills() + '</span></div>' : '') +
      '<p class="sb-help">Builders see this sentence on their step, with their answers in place of the words in braces. Leave it empty to show the step\'s name.</p></div>';
    return h;
  }
  function summary() {
    var asked = BW.qs.filter(function (q) { return !q.hidden; }).length, sc = scriptOf(BW.script), name = BW.name.trim() || 'this step';
    var runs = sc ? 'It runs ' + sc.name + ', version ' + sc.version + ', ' + whenWords(BW.phase).toLowerCase() + ', and asks ' + (asked ? plural(asked, 'question') : 'nothing') + '.' : '';
    if (!BW.id) return 'Saving puts ' + name + ' in the Step Library under ' + CAT[BW.purpose][1] + ', and in Add a Step of every task sequence, under Run a company script. ' + runs;
    if (BW.usedBy) return 'Saving makes version ' + (BW.version + 1) + ' of ' + name + '. Task sequences that use version ' + BW.version + ' keep it until their next version, so a running sequence never changes under anyone. ' + runs;
    return 'Saving changes version ' + BW.version + ' of ' + name + ' in place, because no task sequence uses it yet. ' + runs;
  }
  function partSave() {
    var cs = checks();
    return '<div class="sb-sum"><div class="sl-eye">' + (cs.some(function (c) { return c.k === 'bad'; }) ? 'Almost ready' : 'Ready to save') + '</div><p>' + esc(summary()) + '</p></div>' +
      '<ul class="sb-checks">' + cs.map(function (c) { return '<li class="' + c.k + '">' + I(c.k === 'ok' ? 'check' : c.k === 'bad' ? 'bad' : c.k === 'info' ? 'info' : 'warn', 18) + '<span>' + esc(c.t) + '</span></li>'; }).join('') + '</ul>' +
      '<p class="sb-help">' + (BW.id ? 'Changing it later works the same way.' : 'Changing it later makes version 2 once a task sequence uses it.') + ' Sequences keep the version they have until their next version, so a running sequence never changes under anyone.</p>';
  }
  function stepper() {
    var sc = scriptOf(BW.script), asked = BW.qs.filter(function (q) { return !q.hidden; }).length, rd = reading();
    var sub = [sc ? sc.name : PARTS[0][1], timeOk() ? (BW.phase === 'winpe' ? 'Boot image' : BW.phase === 'any' ? 'Either one' : 'First boot') + ', up to ' + parseInt(BW.timeoutMinutes, 10) + ' min' : PARTS[1][1], BW.script && rd.data ? (asked ? plural(asked, 'question') : 'No questions') : PARTS[2][1], PARTS[3][1]];
    return PARTS.map(function (p, i) {
      var n = i + 1, done = n < BW.part && !partBad(n);
      return '<li><button type="button" class="sb-stp' + (done ? ' done' : '') + '" data-part="' + n + '"' + (n === BW.part ? ' aria-current="step"' : '') + '><span class="c">' + (done ? I('check', 14) : n) + '</span>' +
        '<span class="t"><b>' + p[0] + '</b><small>' + esc(sub[i]) + '</small></span></button></li>';
    }).join('');
  }
  function renderBuilder() {
    var el = $('slBuild');
    if (!BW || !el) return;
    var adv = $('sbAdv');
    if (adv) BW.advOpen = adv.open;
    var p = BW.part, editing = !!BW.id;
    var next = p === 1 ? 'Next: How It Runs' : p === 2 ? 'Next: Its Settings' : p === 3 ? 'Next: Check and Save' : BW.usedBy ? 'Save as Version ' + (BW.version + 1) : 'Save Step';
    var quiet = p === 1 && !BW.script && BW.src === 'upload';
    el.innerHTML = '<section class="card sb-panel" aria-label="' + (editing ? 'Edit step' : 'New step') + '">' +
      '<header class="sb-ph"><button type="button" class="sb-back" id="sbLib">' + I('back', 15) + '<span>Step Library</span></button><div class="sl-eye">' + (editing ? 'Step Library, edit version ' + BW.version : 'Step Library, your own script') + '</div>' +
      '<h2>' + esc(editing ? BW.name || 'Edit the step' : 'Run your own script') + '</h2><p>Four short parts. When you save, it is a step every task sequence can add from Add a Step, and builders answer its settings as plain questions instead of typing arguments.</p></header>' +
      '<ol class="sb-stepper" id="sbStepper">' + stepper() + '</ol>' +
      '<div class="sb-pb">' + (p === 1 ? part1() : p === 2 ? partHow() : p === 3 ? partQs() : partSave()) + '</div>' +
      '<footer class="sb-pf"><button class="btn btn-secondary btn-sm" type="button" id="' + (p === 1 ? 'sbCancel' : 'sbBackPart') + '">' + (p === 1 ? 'Cancel' : 'Back') + '</button>' +
      '<span class="sp" id="sbMsg" role="status">' + (BW.msg ? '<span class="sb-err">' + I('warn', 15) + '<span>' + esc(BW.msg) + '</span></span>' : '') + '</span>' +
      '<button class="btn ' + (quiet ? 'btn-secondary' : 'btn-primary') + ' btn-sm" type="button" id="' + (p === 4 ? 'sbSave' : 'sbNext') + '">' + next + '</button></footer></section>' +
      '<aside class="card sb-prev" id="sbPrev" aria-label="Preview">' + previewHtml() + '</aside>';
  }
  function previewField(q, i) {
    var id = 'sbpv' + i, req = q.required ? '<span class="sb-req" title="Required">*</span>' : '', v = q['default'], ctl;
    var help = q.help ? '<p class="sb-help">' + esc(q.help) + '</p>' : '';
    if (q.type === 'boolean') return '<div class="sb-fld">' + toggle(v === true, ' tabindex="-1"', esc(q.label || 'Untitled question') + req) + help + '</div>';
    if (q.type === 'dropdown') ctl = '<select class="nim-in" id="' + id + '" tabindex="-1"><option>Pick one</option>' + q.options.map(function (o) { return '<option' + (String(v) === o ? ' selected="selected"' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>';
    else if (q.type === 'content') ctl = '<select class="nim-in" id="' + id + '" tabindex="-1"><option>' + esc(blank(v) ? 'Pick a file from the Content Library' : fileName(v) || 'A library file') + '</option></select>';
    else if (q.type === 'longtext') ctl = '<textarea class="nim-in" id="' + id + '" rows="3" tabindex="-1">' + esc(v) + '</textarea>';
    else ctl = '<input class="nim-in" id="' + id + '" tabindex="-1"' + (q.type === 'number' ? ' type="number"' : '') + ' value="' + esc(v) + '"/>';
    return '<div class="sb-fld"><label class="sb-lbl" for="' + id + '">' + esc(q.label || 'Untitled question') + req + '</label>' + ctl + help + '</div>';
  }
  function previewHtml() {
    var asked = BW.qs.filter(function (q) { return !q.hidden; }), off = BW.qs.filter(function (q) { return q.hidden; }), cat = CAT[BW.purpose];
    return '<div class="sb-pvh"><h2>What other builders will see</h2><span>Updates as you type</span></div>' +
      '<div class="sb-pv first"><div class="sb-pt">When they add a step</div><div class="sb-mini"><span class="sb-gi">' + I('script', 18) + '</span><span><b>' + esc(BW.name.trim() || 'Untitled step') + '</b>' +
      '<small>' + esc(BW.description.trim() || 'One line that says what it does.') + '</small><span class="sl-cs"><span class="sl-chip info">' + esc(cat[1]) + '</span><span class="sl-chip">' +
      (asked.length ? 'Asks ' + plural(asked.length, 'question') : 'Asks nothing') + '</span><span class="sl-chip">' + esc(whenWords(BW.phase)) + '</span></span></span></div></div>' +
      '<div class="sb-pv"><div class="sb-pt">The questions they answer</div><div class="sb-pvf" aria-hidden="true">' + (asked.length ? asked.map(previewField).join('') : '<p class="sb-help">No questions. The script runs as it is.</p>') + '</div>' +
      (off.length ? '<p class="sb-help">Not asked, so the usual answer (or the script\'s own) is used: ' + esc(off.map(function (q) { return q.label || q.key; }).join(', ')) + '.</p>' : '') + '</div>' +
      '<div class="sb-pv"><div class="sb-pt">The sentence on their step</div><div class="sb-say"><div class="k">' + esc(whenWords(BW.phase)) + '</div><p class="s">' + esc(sayText(BW.sentence, BW.name, BW.qs)) + '</p></div></div>';
  }
  // While someone types: the preview, the stepper and the sentence pills follow; the part itself is not re-drawn.
  function refresh() {
    var pv = $('sbPrev'), stp = $('sbStepper'), ins = $('sbIns');
    if (pv) pv.innerHTML = previewHtml();
    if (stp) stp.innerHTML = stepper();
    if (ins) ins.innerHTML = insertPills();
  }
  function go(n) {
    if (n > BW.part) {
      for (var k = BW.part; k < n; k++) if (partBad(k) && k < 4) { BW.tried[k] = true; BW.part = k; BW.msg = k === 1 ? 'Finish part 1 first: upload or pick the script, and name the step.' : k === 2 ? 'Finish part 2 first: the marked fields need a look.' : 'Finish part 3 first: the marked questions need a look.'; renderBuilder(); return; }
    }
    BW.part = n;
    BW.msg = '';
    renderBuilder();
    var b = $('slBuild');
    if (b && b.getBoundingClientRect().top < 0 && b.scrollIntoView) b.scrollIntoView({ block: 'start' });
  }
  function saveStep() {
    var bad = checks().filter(function (c) { return c.k === 'bad'; });
    if (bad.length) { BW.tried[1] = BW.tried[2] = BW.tried[3] = true; BW.msg = bad[0].t; renderBuilder(); return; }
    busy = true;
    var b = $('sbSave');
    if (b) { b.disabled = true; b.textContent = 'Saving...'; }
    var isNew = !BW.id, name = BW.name.trim();
    api('POST', '/content/steps', { id: BW.id || undefined, name: name, description: BW.description.trim(), script: BW.script, phase: BW.phase, purpose: BW.purpose,
      timeoutMinutes: parseInt(BW.timeoutMinutes, 10), successCodes: BW.codes.split(',').map(function (x) { return parseInt(x, 10); }), sentence: BW.sentence.trim(),
      fields: BW.qs.map(function (q) { var f = { key: q.key, label: String(q.label).trim(), type: q.type, required: !!q.required, hidden: !!q.hidden, help: String(q.help || '').trim(), options: q.options || [] }; f['default'] = q['default']; return f; }) }).then(function (r) {
      busy = false;
      if (r.status !== 200 || !r.json) { BW.msg = (r.error || 'Not saved.').replace(/([^.])$/, '$1.'); renderBuilder(); return; }
      BW = null;
      showMode();
      note('ok', r.json.newVersion ? name + ' is saved as version ' + r.json.version + '. Task sequences that use the older version keep it until their next version.' :
        isNew ? name + ' is saved. Next, add it to a task sequence: open the sequence, press Add a Step, pick Run a company script, then ' + name + '. Try it in a lab sequence first.' : name + ' is saved.');
      loadContent(function () { pick('mine:' + name); });
      loadStats();
    });
  }
  function qAt(t, attr) { var i = parseInt(t.getAttribute(attr), 10); return BW && BW.qs[i] ? i : -1; }
  function builderClick(t) {
    var i;
    if (t.id === 'sbLib' || t.id === 'sbCancel') { closeBuilder(false); return true; }
    if (t.id === 'sbBackPart') { go(BW.part - 1); return true; }
    if (t.id === 'sbNext') { go(BW.part + 1); return true; }
    if (t.id === 'sbSave') { saveStep(); return true; }
    if (t.getAttribute('data-part')) { go(parseInt(t.getAttribute('data-part'), 10)); return true; }
    if (t.getAttribute('data-script')) {
      var id = t.getAttribute('data-script');
      if (id !== BW.script) { BW.script = id; BW.dirty = true; BW.dropped = []; BW.msg = ''; readScript(id); renderBuilder(); }
      return true;
    }
    if (t.getAttribute('data-src')) { BW.src = t.getAttribute('data-src'); BW.upErr = ''; renderBuilder(); return true; }
    if (t.id === 'sbUpGo') { uploadScript(); return true; }
    if (t.getAttribute('data-when')) { BW.phase = t.getAttribute('data-when'); BW.dirty = true; renderBuilder(); return true; }
    if (t.getAttribute('data-purpose')) { BW.purpose = t.getAttribute('data-purpose'); BW.dirty = true; renderBuilder(); return true; }
    if ((i = qAt(t, 'data-qup')) > 0) { BW.qs.splice(i - 1, 0, BW.qs.splice(i, 1)[0]); BW.dirty = true; renderBuilder(); focusMove('data-qup', i - 1); return true; }
    if ((i = qAt(t, 'data-qdown')) >= 0 && i < BW.qs.length - 1) { BW.qs.splice(i + 1, 0, BW.qs.splice(i, 1)[0]); BW.dirty = true; renderBuilder(); focusMove('data-qdown', i + 1); return true; }
    if ((i = qAt(t, 'data-qask')) >= 0) { BW.qs[i].hidden = !BW.qs[i].hidden; BW.dirty = true; renderBuilder(); focusMove('data-qask', i); return true; }
    if ((i = qAt(t, 'data-qreq')) >= 0) { BW.qs[i].required = !BW.qs[i].required; BW.dirty = true; renderBuilder(); focusMove('data-qreq', i); return true; }
    if ((i = qAt(t, 'data-qdef')) >= 0) { BW.qs[i]['default'] = BW.qs[i]['default'] !== true; BW.dirty = true; renderBuilder(); focusMove('data-qdef', i); return true; }
    if ((i = qAt(t, 'data-qtype')) >= 0) {
      var q = BW.qs[i], v = t.getAttribute('data-v');
      if (q.type !== v) { if (v === 'content' || q.type === 'content') q['default'] = ''; q.type = v; BW.dirty = true; renderBuilder(); }
      return true;
    }
    if (t.getAttribute('data-ins')) {
      var el = $('sbSay');
      if (el) {
        var at = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length, end = typeof el.selectionEnd === 'number' ? el.selectionEnd : at, word = '{' + t.getAttribute('data-ins') + '}';
        el.value = el.value.slice(0, at) + word + el.value.slice(end);
        BW.sentence = el.value; BW.dirty = true;
        el.focus();
        try { el.setSelectionRange(at + word.length, at + word.length); } catch (e) { /* some inputs do not take a selection */ }
        refresh();
      }
      return true;
    }
    return false;
  }
  function focusMove(attr, i) { var b = document.querySelector('#slBuild [' + attr + '="' + i + '"]'); if (b && !b.disabled) b.focus(); }
  function builderInput(t) {
    if (!BW || !t.closest || !t.closest('#slBuild') || t.closest('#sbPrev')) return false;
    if (t.id === 'sbFile') { if (t.files && t.files[0]) setUpFile(t.files[0]); return true; }
    var u = t.getAttribute('data-u');
    if (u) { BW[u] = t.value; if (u === 'upName') BW.upAuto = false; return true; }
    if (t.id === 'sbQ') { BW.q = t.value; var box = $('sbScripts'); if (box) box.innerHTML = scriptCards(scriptChoices()); return true; }
    var b = t.getAttribute('data-b'), f = t.getAttribute('data-qf');
    if (b) {
      BW[b] = t.value; BW.dirty = true;
      if (b === 'description') BW.auto = BW.auto && t.value === BW.auto ? BW.auto : '';
      if (t.classList.contains('bad') && ((b === 'name' && t.value.trim()) || (b === 'timeoutMinutes' && timeOk()) || (b === 'codes' && codesOk()))) clearErr(t);
      refresh();
      return true;
    }
    if (f) {
      var q = BW.qs[parseInt(t.getAttribute('data-i'), 10)];
      if (!q) return true;
      if (f === 'label') {
        var old = String(q.label || '').trim(), now = t.value.trim();
        if (old && now && old !== now && BW.sentence.indexOf('{' + old + '}') >= 0) {
          BW.sentence = BW.sentence.split('{' + old + '}').join('{' + now + '}');
          var say = $('sbSay');
          if (say) say.value = BW.sentence;
        }
        if (now && t.classList.contains('bad')) clearErr(t);
      }
      q[f] = f === 'default' && q.type === 'number' && t.value !== '' ? Number(t.value) : t.value;
      BW.dirty = true;
      refresh();
      return true;
    }
    return false;
  }
  // The file to upload, picked or dropped; its name (without .ps1) is the library name until someone types one.
  function setUpFile(f) {
    if (!BW || BW.upBusy || (BW.upFile && BW.upFile === f)) return;
    BW.upFile = f; BW.upErr = ''; BW.src = 'upload';
    if (!String(BW.upName).trim() || BW.upAuto) { BW.upName = f.name.replace(/\.ps1$/i, '').slice(0, 120); BW.upAuto = true; }
    renderBuilder();
  }
  function onDrag(e) {
    var d = BW && e.target && e.target.closest ? e.target.closest('.sb-drop') : null;
    if (!d) return;
    e.preventDefault();
    d.classList.toggle('over', e.type === 'dragover');
    if (e.type === 'drop' && e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) setUpFile(e.dataTransfer.files[0]);
  }
  function clearErr(t) { t.classList.remove('bad'); var fl = t.closest('.sb-fld'), e = fl ? fl.querySelector('.sb-err') : null; if (e) e.parentNode.removeChild(e); }

  // ---------- events ----------
  function onClick(e) {
    var t = e.target, it = t.closest ? t.closest('.sl-it[data-key]') : null;
    if (it) { pick(it.getAttribute('data-key'), true); return; }
    var chip = t.closest ? t.closest('[data-cat]') : null;
    if (chip) { purpose = chip.getAttribute('data-cat'); list(); return; }
    var wh = t.closest ? t.closest('[data-where]') : null;
    if (wh && !BW) { where = where === wh.getAttribute('data-where') ? 'all' : wh.getAttribute('data-where'); list(); return; }
    t = t.closest ? t.closest('button') : null;
    if (!t || busy || t.disabled) return;
    if (BW && t.closest('#slBuild')) { builderClick(t); return; }
    if (t.id === 'slNew') { openBuilder(null); return; }
    if (t.id === 'slLabT') { withLab = !withLab; ST = null; list(); detail(); loadStats(); return; }
    if (t.id === 'slShowLab') { showLab = true; detail(); return; }
    if (t.id === 'sVers') { showVersions = !showVersions; detail(); return; }
    var cur = sel ? findItem(sel) : null;
    if (t.id === 'sEdit' && cur && cur.mine) { openBuilder(cur.row); return; }
    if (t.id === 'sRetire' && cur && cur.mine) { retireStep(cur); return; }
    if (t.getAttribute('data-restore')) restoreStep(t.getAttribute('data-restore'), t.getAttribute('data-name'));
  }
  function onKey(e) {
    var t = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && t && t.classList && t.classList.contains('sl-it')) { e.preventDefault(); pick(t.getAttribute('data-key'), true); }
  }
  function onInput(e) {
    var t = e.target;
    if (t && t.id === 'slQ') { query = t.value.trim().toLowerCase(); list(); return; }
    if (t && t.getAttribute) builderInput(t);
  }
  function loadStats() {
    var want = withLab;
    api('GET', '/content/steps/stats?days=30' + (want ? '&lab=1' : '')).then(function (r) {
      if (want !== withLab) return;
      if (r.status !== 200 || !r.json) { ST = { days: 30, types: {}, planned: {}, labJobs: 0, failed: true }; note('warn', 'The run figures could not be loaded: ' + (r.error || 'no answer') + '.'); }
      else ST = r.json;
      if (BW) return;
      list();
      detail();
    });
  }
  function loadContent(then) {
    api('GET', '/content').then(function (r) {
      if (r.status !== 200 || !r.json) { note('err', r.error || 'The step library could not be loaded.'); return; }
      C = r.json;
      if (BW) { renderBuilder(); return; }
      if (then) then(); else { list(); if (!sel && window.innerWidth > 1060) { var first = document.querySelector('.sl-it[data-key]'); if (first) pick(first.getAttribute('data-key')); } }
    });
  }
  function init() {
    if (!D.api) { note('err', 'The Nimbus API is not on this instance yet.'); return; }
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onInput);
    document.addEventListener('dragover', onDrag);
    document.addEventListener('dragleave', onDrag);
    document.addEventListener('drop', onDrag);
    loadContent();
    loadStats();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
