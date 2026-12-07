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

/* Nimbus: Imaging, Wipes (intune_imaging_wipes, HANDOFF 10). Every wipe job, newest first, with each drive's erase result and the
   job's Certificate of Sanitization. Data from the page's g:evaluate (IntuneImagingProcessor.wipes); certificates are issued once
   by ServiceNow and shown here as stored (shared.client.js nimCert). Views by address: #wipe=<job id> opens a wipe, &view=cert its
   certificate, &view=print the print view (black on white). The phone app (inapp=1) shows the printable certificate in a sheet. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var W = D.wipes || [], C = window.nimCert || { words: {}, read: function () { return null; }, doc: function () { return ''; } }, X = C.words;
  var PAGE = 25, page = 0, filter = 'all';
  var LIVE = { draft: 1, awaiting_approval: 1, scheduled: 1, prestaging: 1, starting: 1, imaging: 1, first_boot: 1, needs_attention: 1, deferred: 1 };
  var HOW = { menu: 'Device menu', assignment: 'Assignment', claim: 'Claim code', remote: 'Remote reimage' };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function inapp() { return !!(window.nimInapp && window.nimInapp()); }
  function dt(iso) { var t = Date.parse(String(iso || '')); return isNaN(t) ? null : new Date(t); }
  function time(d) { return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  // Today, 10:42 AM; Nov 11, 4:18 PM; Nov 11, 2025, 4:18 PM for another year.
  function when(iso) {
    var d = dt(iso), now = new Date();
    if (!d) return '';
    if (d.toDateString() === now.toDateString()) return 'Today, ' + time(d);
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }) + ', ' + time(d);
  }
  function minutes(a, b) {
    var x = dt(a), y = dt(b);
    if (!x || !y || y < x) return '';
    var m = Math.round((y - x) / 60000);
    return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function local(iso) { var d = dt(iso); return d ? d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) : ''; }
  function sentence(s) { s = String(s || '').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  // completed: finished with the erase step succeeded (it has a certificate); running: still live; fail: did not finish.
  function kind(w) {
    if (LIVE[w.state]) return 'running';
    return (w.state === 'ready' || w.state === 'closed') && w.san && w.san.status === 'succeeded' ? 'done' : 'fail';
  }
  // The drives as issued on the certificate when there is one (it never changes), else as the erase step reported them.
  function drives(w) {
    var b = C.read(w.cert);
    if (b && b.drives) return b.drives;
    return w.san && w.san.disks ? w.san.disks.map(function (x) { var y = {}; for (var k in x) if (x.hasOwnProperty(k)) y[k] = x[k]; if (!y.method && w.san.method) y.method = w.san.method; return y; }) : [];
  }
  function survived(x) { var n = parseInt(x.samples, 10), c = parseInt(x.samplesChanged, 10); return n > 0 && !isNaN(c) && c < n; }
  function markers(list) { return list.reduce(function (n, x) { return n + (parseInt(x.samples, 10) || 0); }, 0); }
  function device(w) { return w.name || w.serial || 'Not named yet'; }
  function makeModel(w) { return [w.manufacturer, w.model].filter(Boolean).join(' '); }
  function who(w) { return w.by || 'A technician'; }
  function how(w) { return HOW[w.source] || 'Started'; }
  function state(w) {
    var k = kind(w);
    if (k === 'done') return '<span class="nim-state ok"><i></i>Completed</span>';
    if (k === 'fail') return '<span class="nim-state bad"><i></i>Did not finish</span>';
    return '<span class="nim-state ' + (w.state === 'needs_attention' ? 'warn' : 'info') + '"><i></i>' + esc(w.state === 'imaging' || w.state === 'starting' ? 'Running' : sentence(w.stateLabel || w.state)) + '</span>';
  }
  function methodSpan(x) { var m = X.method(x); return '<span class="wp-meth ' + (m === 'Purge' ? 'p' : m === 'Clear' ? 'c' : '') + '">' + esc(m) + '</span>'; }
  function shortDrive(x) {
    var a = x.ata, t = a && a.solidState === true ? ' SSD' : a && a.solidState === false ? ' HDD' : '';
    return [String(x.bus || '') + t, X.size(x)].filter(Boolean).join(' ') || x.model || 'Drive';
  }
  function haystack(w) {
    if (w.hay) return w.hay;
    var parts = [w.number, w.name, w.serial, w.manufacturer, w.model, w.cert ? w.cert.number : '', w.by];
    drives(w).forEach(function (x) { parts.push(x.model, x.serial); });
    [w.started, w.finished, w.created].forEach(function (iso) {
      var d = dt(iso);
      if (!d) return;
      parts.push(d.toLocaleDateString([], { month: 'short', day: 'numeric' }), d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }),
        d.toLocaleDateString([], { month: 'long', day: 'numeric' }), local(iso).slice(0, 10), (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear());
    });
    w.hay = parts.filter(Boolean).join(' | ').toLowerCase();
    return w.hay;
  }
  function shown() {
    var q = ($('wpSearch').value || '').trim().toLowerCase();
    return W.filter(function (w) { return (filter === 'all' || kind(w) === filter) && (!q || haystack(w).indexOf(q) > -1); });
  }

  // ---------- the list ----------
  function tiles() {
    var since = Date.now() - 90 * 86400000, done = 0, certs = 0, purged = 0, cleared = 0, fail = 0;
    W.forEach(function (w) {
      var k = kind(w), at = dt(w.finished || w.started || w.created);
      if (!at || at.getTime() < since) return;
      if (k === 'fail') { fail++; return; }
      if (k !== 'done') return;
      done++;
      if (w.cert) certs++;
      drives(w).forEach(function (x) { var m = X.method(x); if (m === 'Purge') purged++; else if (m === 'Clear') cleared++; });
    });
    var t = function (tone, k, v, d) { return '<div class="wp-tile ' + tone + '"><div class="wp-k">' + esc(k) + '</div><div class="wp-v">' + v + '</div><div class="wp-d">' + esc(d) + '</div></div>'; };
    $('wpTiles').innerHTML = t('g', 'Wiped, 90 Days', done, plural(certs, 'certificate', 'certificates') + ' issued') +
      t('', 'Drives Purged', purged, 'The drive erased itself (NIST 800-88 Purge).') +
      t('w', 'Drives Cleared', cleared, 'One overwrite pass, when the drive could not erase itself.') +
      t('r', 'Did Not Finish', fail, 'No certificate until it is wiped again.');
  }
  function seg() {
    var n = { all: W.length, done: 0, fail: 0, running: 0 };
    W.forEach(function (w) { n[kind(w)]++; });
    $('wpSeg').innerHTML = [['all', 'All'], ['done', 'Completed'], ['fail', 'Did Not Finish'], ['running', 'Running']].map(function (f) {
      return '<button type="button" class="wp-chip' + (filter === f[0] ? ' on' : '') + '" data-f="' + f[0] + '" aria-pressed="' + (filter === f[0]) + '">' + esc(f[1]) + '<b>' + n[f[0]] + '</b></button>';
    }).join('');
  }
  function row(w) {
    var k = kind(w), list = drives(w), href = '#wipe=' + encodeURIComponent(w.id), lost = list.filter(survived).length;
    var drv = list.length ? list.map(function (x, i) { return (i ? '<span class="wp-sub">' : '<span>') + methodSpan(x) + ' ' + esc(shortDrive(x)) + '</span>'; }).join('')
      : '<span class="wp-faint">' + (k === 'running' ? 'Not erased yet' : 'No drive results') + '</span>';
    var ver = k === 'running' ? 'Running' : !list.length || k === 'fail' ? 'Not checked' : lost ? 'Markers survived' : 'None survived';
    var fin = w.finished ? (k === 'fail' ? 'Stopped ' : '') + esc(when(w.finished)) + (w.started ? '<span class="wp-sub">Started ' + esc(when(w.started)) + '</span>' : '')
      : w.started ? 'Started ' + esc(when(w.started)) : '<span class="wp-faint">Not started</span>';
    var cert = w.cert ? '<a class="nim-link wp-mono" href="' + esc(href + '&view=cert') + '">' + esc(w.cert.number) + '</a>'
      : '<span class="wp-faint">' + (k === 'running' ? 'Issued when it finishes' : k === 'done' ? 'Not issued yet' : 'None: the erase did not finish') + '</span>';
    var cells = [['Device', '<a class="nim-link wp-mono" href="' + esc(href) + '">' + esc(device(w)) + '</a><span class="wp-sub">Serial ' + esc(w.serial || 'not known') + ', ' + esc(w.number) + (w.lab ? ', lab' : '') + '</span>', 't'],
      ['Model', esc(makeModel(w) || 'Not reported')], ['Drives and method', drv],
      ['Verification', esc(ver) + (list.length && k !== 'running' && k !== 'fail' ? '<span class="wp-sub">' + esc(plural(markers(list), 'marker', 'markers')) + ' checked</span>' : '')],
      ['Result', state(w)], ['Started by', esc(who(w)) + '<span class="wp-sub">' + esc(how(w)) + '</span>'], ['Finished', fin], ['Certificate', cert]];
    return '<tr data-id="' + esc(w.id) + '">' + cells.map(function (c) { return '<td' + (c[2] ? ' class="' + c[2] + '"' : '') + ' data-label="' + esc(c[0]) + '"><div>' + c[1] + '</div></td>'; }).join('') + '</tr>';
  }
  function renderList() {
    var rows = shown(), pages = Math.max(1, Math.ceil(rows.length / PAGE));
    if (page >= pages) page = pages - 1;
    var part = rows.slice(page * PAGE, page * PAGE + PAGE), q = ($('wpSearch').value || '').trim();
    seg();
    $('wpRows').innerHTML = part.length ? '<table class="wp-tbl stack"><thead><tr><th>Device</th><th>Model</th><th>Drives and Method</th><th>Verification</th><th>Result</th><th>Started By</th><th>Finished</th><th>Certificate</th></tr></thead><tbody>' +
      part.map(row).join('') + '</tbody></table>'
      : '<div class="card-body"><div class="nim-empty">' + (W.length ? (q ? 'No wipe matches the search.' : 'No wipe has this result.') : 'No wipes yet. A wipe job started with a Wipe and Retire task sequence shows here.') + '</div></div>';
    $('wpFoot').innerHTML = rows.length > PAGE ? '<span>' + (page * PAGE + 1) + ' to ' + (page * PAGE + part.length) + ' of ' + rows.length + '</span>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-pg="-1"' + (page ? '' : ' disabled') + '>Previous</button><button type="button" class="btn btn-secondary btn-sm" data-pg="1"' + (page < pages - 1 ? '' : ' disabled') + '>Next</button>'
      : rows.length ? '<span>' + plural(rows.length, 'wipe', 'wipes') + '</span>' : '';
    $('wpFoot').style.display = rows.length ? '' : 'none';
  }

  // ---------- one wipe ----------
  function byId(id) { for (var i = 0; i < W.length; i++) if (W[i].id === id) return W[i]; return null; }
  function hashGroups(h) { return String(h || '').replace(/(.{4})/g, '$1 ').trim(); }
  function kv(rows, cls) { return '<dl class="nim-kv wp-kv' + (cls ? ' ' + cls : '') + '">' + rows.filter(function (r) { return r[1]; }).map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd' + (r[2] ? ' class="' + r[2] + '"' : '') + '>' + (r[3] ? r[1] : esc(r[1])) + '</dd>'; }).join('') + '</dl>'; }
  function head(eyebrow, title, sub, ctl, tile) {
    return '<div class="ph"><div class="ph-top"><div class="ph-id"><div class="ph-tile">' + (tile || '&#129529;') + '</div><div class="ph-idtext"><div class="ph-eyebrow">' + esc(eyebrow) + '</div><h1 class="ph-title">' + esc(title) + '</h1>' +
      (sub ? '<div class="ph-sub">' + sub + '</div>' : '') + '</div></div><div class="ph-ctl">' + ctl + '</div></div></div>';
  }
  function driveBlock(x) {
    var m = X.method(x), ok = X.result(x) === 'Succeeded' && !survived(x), rep = X.reported(x.ata), note = X.dot(x.note);
    var chip = !ok ? '<span class="nim-state bad"><i></i>Not erased</span>' : m === 'Purge' ? '<span class="nim-state ok"><i></i>Purged</span>' : '<span class="nim-state warn"><i></i>Cleared</span>';
    return '<div class="wp-drive"><div class="wp-dtop"><span class="wp-dname">' + esc([x.model || 'Drive', X.size(x), x.bus].filter(Boolean).join(', ')) + '</span>' + chip + '</div>' +
      kv([['Serial', x.serial, 'wp-mono'], ['Method', methodSpan(x), '', true], ['Technique', X.technique(x)], ['Verification', X.checked(x)],
        [m === 'Clear' ? 'Why Clear' : 'Note', note]]) +
      (rep ? '<div class="wp-rep">The drive reported: <b>' + esc(X.dot(rep)) + '</b></div>' : '') + '</div>';
  }
  function openView(w) {
    var k = kind(w), list = drives(w), s = w.san || {}, msg = String(s.message || w.message || '').replace(/[.!?]\s*$/, '');
    var top = k === 'done' ? '<div class="nim-msg ok">' + (list.length === 1 ? 'The drive was erased and checked: no marker survived.' : 'All ' + list.length + ' drives erased and checked: no marker survived.') +
        (w.cert ? ' Certificate <b class="wp-mono">' + esc(w.cert.number) + '</b> issued ' + esc(when(w.cert.issued)) + '.' : '') + '</div>'
      : k === 'fail' ? '<div class="nim-msg err">The wipe did not finish' + (msg ? ': ' + esc(msg) : '') + '. There is no certificate until the device is wiped again.</div>'
      : w.state === 'needs_attention' ? '<div class="nim-msg warn">The wipe needs attention' + (msg ? ': ' + esc(msg) : '') + '. Open the job to retry or skip the step.</div>'
      : '<div class="nim-msg info">The wipe is running. The certificate is issued when it finishes.</div>';
    var jobHref = window.nimHref('intune_imaging_job.do?job=' + encodeURIComponent(w.id)), certHref = '#wipe=' + encodeURIComponent(w.id) + '&view=cert';
    var ctl = (w.cert ? '<a class="ph-btn wp-pri" href="' + esc(certHref) + '">View Certificate</a><button type="button" class="ph-btn" data-print="1">Print</button>' : '') + '<a class="ph-btn" href="' + esc(jobHref) + '">Open Job</a>';
    var sub = '<span style="display:inline-flex;gap:8px 10px;flex-wrap:wrap;align-items:center">' + state(w) + '<span>' + esc([makeModel(w), w.serial ? 'serial ' + w.serial : ''].filter(Boolean).join(', ')) + (w.lab ? ', lab job' : '') + '</span></span>';
    var dur = minutes(w.started, w.finished);
    var facts = kv([['Task sequence', w.sequence + (w.version ? ', version ' + w.version : '')], ['Started by', w.howText ? w.howText.replace(/\.$/, '') : who(w) + ', ' + how(w).toLowerCase()],
      ['Started', when(w.started) || 'Not started'], ['Finished', w.finished ? when(w.finished) + (dur ? ' (' + dur + ')' : '') : ''], ['Result', k === 'done' ? 'Completed' : k === 'fail' ? 'Did not finish' : sentence(w.stateLabel || w.state)],
      ['Destination', k === 'done' ? 'Retired' : '']]);
    var certCard = w.cert ? kv([['Number', w.cert.number, 'wp-mono'], ['Issued', when(w.cert.issued)], ['Content hash', 'SHA-256 ' + hashGroups(w.cert.hash), 'wp-hash']]) +
        '<div class="wp-acts"><a class="btn btn-secondary btn-sm" href="' + esc(certHref) + '">View Certificate</a><button type="button" class="btn btn-secondary btn-sm" data-print="1">Print</button></div>'
      : '<p class="nim-hint" style="margin:0">' + (k === 'running' ? 'The certificate is issued when the wipe finishes.' : k === 'done' ? 'The certificate has not been issued yet. Reload the page to issue it.' : 'No certificate: the erase did not finish. Wipe the device again to get one.') + '</p>';
    var asset = w.asset ? '<div class="card"><div class="card-header"><span class="card-title">Hardware Asset</span></div><div class="card-body"><p style="margin:0 0 8px">Linked to the asset with serial <span class="wp-mono">' + esc(w.asset.serial || w.serial) + '</span>' +
      (w.asset.state ? ' and marked ' + esc(w.asset.state) : '') + '.</p><p class="nim-hint" style="margin:0">Only after a successful wipe, and only the asset with the same serial.</p></div></div>' : '';
    return '<div class="wp-crumb"><a class="nim-link" href="#">&#8592; All wipes</a></div>' + head('Imaging, Wipe ' + w.number, device(w), sub, ctl) + top +
      '<div class="wp-grid"><div class="card" style="margin-bottom:0"><div class="card-header"><span class="card-title">Drives<span class="nim-sub">NIST SP 800-88 Rev. 1, per drive</span></span></div><div class="card-body wp-drives">' +
      (list.length ? list.map(driveBlock).join('') : '<p class="nim-hint" style="margin:0">' + (k === 'running' ? 'No drive results yet. They show here when the erase step finishes.' : 'The device reported no drive results.') + '</p>') + '</div></div>' +
      '<div class="wp-stack"><div class="card"><div class="card-header"><span class="card-title">Wipe</span></div><div class="card-body">' + facts + '</div></div>' +
      '<div class="card"><div class="card-header"><span class="card-title">Certificate</span></div><div class="card-body">' + certCard + '</div></div>' + asset + '</div></div>';
  }
  function certView(w) {
    var b = C.read(w.cert) || {}, back = '#wipe=' + encodeURIComponent(w.id);
    var ctl = '<button type="button" class="ph-btn wp-pri" data-print="1">Print</button><button type="button" class="ph-btn" id="wpCopy">Copy Hash</button>';
    var left = kv([['Job', b.job], ['Device', b.device, 'wp-mono'], ['Make and model', [b.manufacturer, b.model].filter(Boolean).join(' ')], ['Device serial', b.serial, 'wp-mono']]);
    var right = kv([['Task sequence', (b.sequence || '') + (b.version ? ', version ' + b.version : '')], ['Started by', [b.startedBy, b.startedHow ? String(b.startedHow).replace(/\.$/, '') : ''].filter(Boolean).join('. ')],
      ['Completed', X.when(b.completed)], ['Result', b.result], ['Destination', b.destination]]);
    var rows = (b.drives || []).map(function (x) {
      var cells = [['Media', esc(X.media(x)), 't'], ['Method', methodSpan(x)], ['Technique and Tool', esc(X.technique(x) + (X.method(x) === 'Clear' && x.note ? '. ' + X.dot(x.note) : ''))],
        ['The Drive Reported', esc(X.cap(X.reported(x.ata)) || 'Not reported')], ['Verification', esc(X.gone(x))], ['Result', esc(X.result(x))]];
      return '<tr>' + cells.map(function (c) { return '<td' + (c[2] ? ' class="t"' : '') + ' data-label="' + esc(c[0]) + '"><div>' + c[1] + '</div></td>'; }).join('') + '</tr>';
    }).join('');
    return '<div class="wp-crumb"><a class="nim-link" href="' + esc(back) + '">&#8592; Wipe ' + esc(w.number) + '</a></div>' +
      head('Imaging, Wipes', 'Certificate of Sanitization', 'Issued when the wipe finished. It never changes; the hash below is of its content, so any copy can be checked against it.', ctl, '&#128220;') +
      '<div class="wp-card"><div class="wp-seal"><div><div class="wp-faint">Certificate number</div><div class="wp-certno">' + esc(w.cert.number) + '</div></div>' +
      '<div style="min-width:0;flex:1 1 320px"><div class="wp-faint">Content hash (SHA-256)</div><div class="wp-hash">' + esc(w.cert.hash) + '</div><div class="wp-faint" id="wpHashCheck" style="margin-top:4px"></div></div>' +
      '<span class="nim-state ok"><i></i>Issued ' + esc(when(w.cert.issued)) + '</span></div>' +
      '<div class="card-body"><div class="wp-two">' + left + right + '</div></div>' +
      '<div style="border-top:1px solid var(--border)"><table class="wp-tbl stack"><thead><tr><th>Media</th><th>Method</th><th>Technique and Tool</th><th>The Drive Reported</th><th>Verification</th><th>Result</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="6">The device reported no drives.</td></tr>') + '</tbody></table></div></div>';
  }
  function printView(w) {
    return '<div class="wp-crumb"><a class="nim-link" href="#wipe=' + esc(encodeURIComponent(w.id)) + '&amp;view=cert">&#8592; Certificate ' + esc(w.cert.number) + '</a></div>' +
      '<div class="wp-paperwrap"><div class="wp-ptools"><button type="button" class="btn btn-primary" id="wpPrintNow">Print</button><span class="wp-faint">To keep a PDF, choose Save as PDF in the print window.</span></div>' +
      '<iframe class="wp-paper" id="wpPaper" title="Certificate of Sanitization ' + esc(w.cert.number) + '"></iframe></div>';
  }
  // The hash is of the stored text itself: the browser hashes it again, so the page shows whether the content still matches.
  function checkHash(w) {
    var el = $('wpHashCheck');
    if (!el || !window.crypto || !window.crypto.subtle || !window.TextEncoder) return;
    window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(w.cert.body)).then(function (buf) {
      var hex = Array.prototype.map.call(new Uint8Array(buf), function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
      el.textContent = hex === String(w.cert.hash).toLowerCase() ? 'Checked: the hash matches the content of the certificate.' : 'The hash does not match the content of the certificate. Tell a Nimbus admin.';
      if (hex !== String(w.cert.hash).toLowerCase()) el.style.color = 'var(--fg-red)';
    }, function () { /* no check shown */ });
  }
  function fitPaper() {
    var f = $('wpPaper');
    try { if (f && f.contentDocument) f.style.height = (f.contentDocument.documentElement.scrollHeight + 4) + 'px'; } catch (e) { /* keeps its height */ }
  }
  function printCert(w) {
    if (!w || !w.cert) return;
    if (inapp()) { window.nimSheetDoc('Certificate of Sanitization', C.doc(w.cert)); return; }
    location.hash = 'wipe=' + encodeURIComponent(w.id) + '&view=print';
  }

  // ---------- routing ----------
  var current = null;
  function route() {
    var h = String(location.hash || '').replace(/^#/, ''), m = /(?:^|&)wipe=([^&]+)/.exec(h), v = /(?:^|&)view=([a-z]+)/.exec(h);
    var w = m ? byId(decodeURIComponent(m[1])) : null, view = v ? v[1] : 'open';
    if (w && !w.cert && view !== 'open') view = 'open';
    if (w && view === 'print' && inapp()) view = 'cert';
    current = w;
    $('wpList').hidden = !!w;
    $('wpView').hidden = !w;
    if (!w) {
      if (m) $('wpNote').innerHTML = '<div class="nim-msg warn">That wipe is not in the list. It may be older than the newest 300 wipes.</div>';
      renderList();
      return;
    }
    $('wpView').innerHTML = view === 'cert' ? certView(w) : view === 'print' ? printView(w) : openView(w);
    if (view === 'cert') checkHash(w);
    if (view === 'print') {
      var f = $('wpPaper');
      f.addEventListener('load', fitPaper);
      f.srcdoc = C.doc(w.cert);
    }
    window.scrollTo(0, 0);
  }
  function csvCell(v) {
    var s = String(v === null || v === undefined ? '' : v);
    if (/^[=+\-@]/.test(s)) s = '\'' + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  // One line per drive, for audits: the rows the search and the result filter show, every page.
  function exportCsv() {
    var out = [['Job', 'Certificate', 'Certificate hash', 'Device', 'Serial', 'Model', 'Drive model', 'Drive serial', 'Size', 'Bus', 'Method', 'Technique', 'Verification', 'Result', 'Started by', 'How', 'Started', 'Finished']];
    shown().forEach(function (w) {
      var k = kind(w), res = k === 'done' ? 'Completed' : k === 'fail' ? 'Did not finish' : sentence(w.stateLabel || w.state), list = drives(w);
      var base = [w.number, w.cert ? w.cert.number : '', w.cert ? w.cert.hash : '', w.name, w.serial, makeModel(w)];
      var tail = [res, who(w), w.howText ? w.howText.replace(/\.$/, '') : how(w), local(w.started), local(w.finished)];
      if (!list.length) { out.push(base.concat(['', '', '', '', '', '', 'Not checked']).concat(tail)); return; }
      list.forEach(function (x) { out.push(base.concat([x.model, x.serial, X.size(x), x.bus, X.method(x), X.technique(x), X.checked(x)]).concat(tail)); });
    });
    var text = '﻿' + out.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n', d = new Date();
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = 'nimbus-wipes-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 1000);
  }
  function init() {
    if (D.error) $('wpNote').innerHTML = '<div class="nim-msg warn">The wipes could not be loaded. Reload the page, and if it keeps happening, tell a Nimbus admin.</div>';
    tiles();
    $('wpSearch').addEventListener('input', function () { page = 0; renderList(); });
    $('wpRefresh').addEventListener('click', function () { this.disabled = true; window.location.reload(); });
    $('wpCsv').addEventListener('click', exportCsv);
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      var b = t.closest('[data-f]');
      if (b) { filter = b.getAttribute('data-f'); page = 0; renderList(); return; }
      b = t.closest('[data-pg]');
      if (b) { page += parseInt(b.getAttribute('data-pg'), 10); renderList(); window.scrollTo(0, 0); return; }
      if (t.closest('[data-print]')) { printCert(current); return; }
      if (t.closest('#wpPrintNow')) { var f = $('wpPaper'); try { f.contentWindow.focus(); f.contentWindow.print(); } catch (x) { window.print(); } return; }
      if (t.closest('#wpCopy') && current && current.cert) {
        var done = function () { var c = $('wpCopy'); if (c) { c.textContent = 'Copied'; setTimeout(function () { if ($('wpCopy')) $('wpCopy').textContent = 'Copy Hash'; }, 1600); } };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(current.cert.hash).then(done, function () { window.nimAlert('The hash could not be copied. Select it and copy it by hand.', 'Copy Hash'); });
        else window.nimAlert('The hash could not be copied. Select it and copy it by hand.', 'Copy Hash');
        return;
      }
      var tr = t.closest('#wpRows tr[data-id]');
      if (tr && !t.closest('a')) location.hash = 'wipe=' + encodeURIComponent(tr.getAttribute('data-id'));
    });
    window.addEventListener('hashchange', route);
    route();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
