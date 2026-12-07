// The page styles kept out of the page markup (size limit), added where the page's own styles end; see nim_pages.js.
(function () {
  var R = [".jb-scr{container:jbscr/inline-size}",".jb-scr .card-body{display:grid;gap:14px}",".jb-scr .jb-scrnote{margin:0;font-size:13px;color:var(--text2);padding:8px 12px;border-radius:8px;background:var(--surface2);border:1px solid var(--border)}",".jb-scr .jb-scrmain{display:grid;gap:12px;min-width:0}",".jb-scr .jb-shot{display:block;position:relative;width:100%;aspect-ratio:16/10;border-radius:10px;overflow:hidden;border:1px solid var(--border);background:#05070F;cursor:zoom-in;text-decoration:none}",".jb-scr .jb-shot img{display:block;width:100%;height:100%;object-fit:contain}",".jb-scr .jb-shot:hover{border-color:var(--blue)}",".jb-scr .jb-shot:focus-visible,.jb-scr .jb-th:focus-visible{outline:2px solid var(--btn-pri-bg,var(--blue));outline-offset:2px}",".jb-scr .jb-shot .zoom{position:absolute;right:10px;bottom:10px;display:inline-flex;align-items:center;gap:6px;font:600 12.5px 'Segoe UI',sans-serif;padding:5px 10px;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;border:1px solid var(--glass-edge)}",".jb-scr .jb-shot .zoom svg{width:14px;height:14px}",".jb-scr .ld{background:linear-gradient(90deg,var(--surface2) 0%,color-mix(in srgb,var(--surface2) 70%,var(--text2)) 50%,var(--surface2) 100%);background-size:200% 100%;animation:jbsk 1.4s linear infinite}",".jb-scr .ld img{opacity:0}",".jb-scr .ld .zoom{display:none}","@keyframes jbsk{from{background-position:200% 0}to{background-position:0 0}}","@keyframes jbflash{0%{box-shadow:inset 0 0 0 0 transparent}30%{box-shadow:inset 0 0 0 3px var(--btn-pri-bg,var(--blue))}100%{box-shadow:inset 0 0 0 0 transparent}}","@media (prefers-reduced-motion:reduce){.jb-scr .ld,.jb-st.jb-flash{animation:none}}",".jb-st.jb-flash{animation:jbflash 1.4s ease}",".jb-scr .jb-shot.bad,.jb-scr .jb-th .tim.bad{cursor:default;background:var(--surface2)}",".jb-scr .jb-broke{position:absolute;inset:0;display:grid;place-items:center;align-content:center;gap:6px;padding:16px;text-align:center;color:var(--text2);font-size:13px}",".jb-scr .jb-broke b{color:var(--heading);font:700 15px Bahnschrift,'Segoe UI',sans-serif}",".jb-scr .jb-cap{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 16px;align-items:start}",".jb-scr .jb-cap .t1{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;font:700 16px Bahnschrift,'Segoe UI',sans-serif;color:var(--heading)}",".jb-scr .jb-cap .t2{grid-column:1;font-size:13px;color:var(--text2)}",".jb-scr .jb-cap .t3{grid-column:1;font-size:12px;color:color-mix(in srgb,var(--text2) 80%,var(--card));font-variant-numeric:tabular-nums}",".jb-scr .jb-cap .ca{grid-column:2;grid-row:1/span 3;display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;align-items:center}",".jb-scr .jb-cap .ca .nim-link{font-size:12.5px;white-space:nowrap}",".jb-rp{display:inline-flex;align-items:center;gap:6px;font:700 11.5px/18px 'Segoe UI',sans-serif;padding:1px 9px;border-radius:999px;border:1px solid;white-space:nowrap;letter-spacing:0;text-transform:none}",".jb-rp i,.jb-scr .jb-th .l1 i{width:7px;height:7px;border-radius:50%;flex:none;background:currentColor}",".jb-rp.r-attention{color:var(--fg-red);border-color:color-mix(in srgb,var(--fg-red) 48%,transparent);background:color-mix(in srgb,var(--fg-red) 10%,transparent)}",".jb-rp.r-stuck{color:var(--fg-amber);border-color:color-mix(in srgb,var(--fg-amber) 48%,transparent);background:color-mix(in srgb,var(--fg-amber) 12%,transparent)}",".jb-rp.r-restart{color:var(--fg-violet);border-color:color-mix(in srgb,var(--fg-violet) 48%,transparent);background:color-mix(in srgb,var(--fg-violet) 11%,transparent)}",".jb-scr .jb-older{display:grid;gap:8px;min-width:0;align-content:start}",".jb-scr .jb-older .lb{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:baseline;font-size:12px;color:var(--text2)}",".jb-scr .jb-older .lb b{font:700 12px Bahnschrift,'Segoe UI',sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--text2)}",".jb-scr .jb-thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;list-style:none;margin:0;padding:0}",".jb-scr .jb-th{display:grid;gap:5px;min-width:0;cursor:zoom-in;border-radius:10px;padding:4px;margin:-4px;color:var(--text);text-decoration:none}",".jb-scr .jb-th:hover .tim{border-color:var(--blue)}",".jb-scr .jb-th .tim{display:block;position:relative;width:100%;aspect-ratio:16/10;border-radius:8px;overflow:hidden;border:1px solid var(--border);background:#05070F}",".jb-scr .jb-th .tim img{display:block;width:100%;height:100%;object-fit:cover}",".jb-scr .jb-th .tim .jb-broke{font-size:12px;padding:6px}",".jb-scr .jb-th .l1{font-size:12.5px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:6px}",".jb-scr .jb-th .l1 span{overflow:hidden;text-overflow:ellipsis}",".jb-scr .jb-th .l2{font-size:12px;color:var(--text2);font-variant-numeric:tabular-nums}",".jb-scr .jb-th .l1 i.r-attention{color:var(--fg-red)}",".jb-scr .jb-th .l1 i.r-stuck{color:var(--fg-amber)}",".jb-scr .jb-th .l1 i.r-restart{color:var(--fg-violet)}",".jb-scr .jb-gone{margin:0;font-size:12px;color:var(--text2)}",".jb-cam{display:inline-flex;align-items:center;gap:3px;margin-left:8px;font-size:11.5px;font-weight:600;color:var(--text2);vertical-align:1px}",".jb-cam svg{width:13px;height:13px}","@container jbscr (min-width:980px){.jb-scr .jb-scrgrid.two{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(280px,1fr);gap:18px;align-items:start}\r\n  .jb-scr .jb-scrgrid:not(.two) .jb-scrmain{max-width:760px}}","@container jbscr (max-width:720px){\r\n  .jb-scr .jb-cap{grid-template-columns:minmax(0,1fr)}\r\n  .jb-scr .jb-cap .ca{grid-column:1;grid-row:auto;justify-content:flex-start;margin-top:6px}}","@container jbscr (max-width:560px){\r\n  .jb-scr .jb-thumbs{grid-template-columns:repeat(2,minmax(0,1fr))}\r\n  .jb-scr .jb-shot .zoom{display:none}}",".jb-vw{position:fixed;inset:0;z-index:2147483000;background:#030712;display:grid;grid-template-rows:auto minmax(0,1fr) auto;color:#E8F0FF}",".jb-vw .top{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid var(--glass-edge)}",".jb-vw .tt{min-width:0;flex:1 1 280px}",".jb-vw .tt b{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font:700 16px Bahnschrift,'Segoe UI',sans-serif;color:#fff}",".jb-vw .tt span.s{display:block;font-size:12.5px;color:rgba(255,255,255,.72)}",".jb-vw .end{display:flex;gap:8px;align-items:center;flex-wrap:wrap}",".jb-vw .pos{font-size:12.5px;color:rgba(255,255,255,.72);font-variant-numeric:tabular-nums;padding:0 4px}",".jb-vw .vb{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;padding:5px 12px;border-radius:8px;border:1px solid var(--glass-edge);background:var(--glass);color:#fff;font:600 13px 'Segoe UI',sans-serif;cursor:pointer;text-decoration:none;box-shadow:none;white-space:nowrap}",".jb-vw .vb:hover{border-color:var(--glass-edge);background:var(--glass);text-decoration:none}",".jb-vw .vb:focus-visible{outline:2px solid var(--btn-pri-bg,var(--blue));outline-offset:2px}",".jb-vw .vb:disabled{opacity:.4;cursor:default}",".jb-vw .vb svg{width:14px;height:14px}",".jb-vw .vb.x{width:34px;padding:0;font-size:18px}",".jb-vw .pic{min-height:0;overflow:auto;display:grid;place-items:center;padding:16px}",".jb-vw .pic img{max-width:100%;max-height:100%;object-fit:contain;border-radius:6px;box-shadow:0 20px 60px rgba(0,0,0,.45)}",".jb-vw .pic.actual{place-items:start center}",".jb-vw .pic.actual img{max-width:none;max-height:none}",".jb-vw .bot{display:none}","@media (max-width:600px){\r\n  .jb-vw .end .ph-hide{display:none}\r\n  .jb-vw .bot{display:flex;gap:8px;padding:10px 16px 14px;border-top:1px solid var(--glass-edge)}\r\n  .jb-vw .bot .vb{flex:1;padding:11px;font-size:14px}\r\n  .jb-vw .pic{padding:10px}}"], G = ["html .jb-scr button.jb-scrnote{font-size:13px !important;padding:8px 12px !important;border-radius:8px !important;border:1px solid var(--border) !important}","html:not([data-themed]) .jb-scr button.jb-scrnote{color:var(--text2) !important;background:var(--surface2) !important}","html[data-themed] .jb-scr button.jb-scrnote{color:var(--text2) !important;background:var(--surface2) !important}","html .jb-scr button.jb-scrmain{min-width:0 !important}","html .jb-scr button.jb-shot{border-radius:10px !important;border:1px solid var(--border) !important}","html:not([data-themed]) .jb-scr button.jb-shot{background:#05070F !important}","html[data-themed] .jb-scr button.jb-shot{background:#05070F !important}","html .jb-scr button.jb-shot:hover{border-color:var(--blue) !important}","html .jb-scr .jb-shot button.zoom{padding:5px 10px !important;border-radius:8px !important;border:1px solid var(--glass-edge) !important}","html:not([data-themed]) .jb-scr .jb-shot button.zoom{background:rgba(0,0,0,.55) !important;color:#fff !important}","html[data-themed] .jb-scr .jb-shot button.zoom{background:rgba(0,0,0,.55) !important;color:#fff !important}","html:not([data-themed]) .jb-scr button.ld{background:linear-gradient(90deg,var(--surface2) 0%,color-mix(in srgb,var(--surface2) 70%,var(--text2)) 50%,var(--surface2) 100%) !important}","html[data-themed] .jb-scr button.ld{background:linear-gradient(90deg,var(--surface2) 0%,color-mix(in srgb,var(--surface2) 70%,var(--text2)) 50%,var(--surface2) 100%) !important}","html:not([data-themed]) .jb-scr button.jb-shot.bad{background:var(--surface2) !important}","html[data-themed] .jb-scr button.jb-shot.bad{background:var(--surface2) !important}","html:not([data-themed]) .jb-scr .jb-th button.tim.bad{background:var(--surface2) !important}","html[data-themed] .jb-scr .jb-th button.tim.bad{background:var(--surface2) !important}","html .jb-scr button.jb-broke{padding:16px !important;font-size:13px !important}","html:not([data-themed]) .jb-scr button.jb-broke{color:var(--text2) !important}","html[data-themed] .jb-scr button.jb-broke{color:var(--text2) !important}","html:not([data-themed]) .jb-scr .jb-cap button.t1{color:var(--heading) !important}","html[data-themed] .jb-scr .jb-cap button.t1{color:var(--heading) !important}","html .jb-scr .jb-cap button.t2{font-size:13px !important}","html:not([data-themed]) .jb-scr .jb-cap button.t2{color:var(--text2) !important}","html[data-themed] .jb-scr .jb-cap button.t2{color:var(--text2) !important}","html .jb-scr .jb-cap button.t3{font-size:12px !important}","html:not([data-themed]) .jb-scr .jb-cap button.t3{color:color-mix(in srgb,var(--text2) 80%,var(--card)) !important}","html[data-themed] .jb-scr .jb-cap button.t3{color:color-mix(in srgb,var(--text2) 80%,var(--card)) !important}","html .jb-scr .jb-cap .ca button.nim-link{font-size:12.5px !important}","html button.jb-rp{padding:1px 9px !important;border-radius:999px !important;border:1px solid !important}","html button.jb-rp.r-attention{border-color:color-mix(in srgb,var(--fg-red) 48%,transparent) !important}","html:not([data-themed]) button.jb-rp.r-attention{color:var(--fg-red) !important;background:color-mix(in srgb,var(--fg-red) 10%,transparent) !important}","html[data-themed] button.jb-rp.r-attention{color:var(--fg-red) !important;background:color-mix(in srgb,var(--fg-red) 10%,transparent) !important}","html button.jb-rp.r-stuck{border-color:color-mix(in srgb,var(--fg-amber) 48%,transparent) !important}","html:not([data-themed]) button.jb-rp.r-stuck{color:var(--fg-amber) !important;background:color-mix(in srgb,var(--fg-amber) 12%,transparent) !important}","html[data-themed] button.jb-rp.r-stuck{color:var(--fg-amber) !important;background:color-mix(in srgb,var(--fg-amber) 12%,transparent) !important}","html button.jb-rp.r-restart{border-color:color-mix(in srgb,var(--fg-violet) 48%,transparent) !important}","html:not([data-themed]) button.jb-rp.r-restart{color:var(--fg-violet) !important;background:color-mix(in srgb,var(--fg-violet) 11%,transparent) !important}","html[data-themed] button.jb-rp.r-restart{color:var(--fg-violet) !important;background:color-mix(in srgb,var(--fg-violet) 11%,transparent) !important}","html .jb-scr button.jb-older{min-width:0 !important}","html .jb-scr .jb-older button.lb{font-size:12px !important}","html:not([data-themed]) .jb-scr .jb-older button.lb{color:var(--text2) !important}","html[data-themed] .jb-scr .jb-older button.lb{color:var(--text2) !important}","html .jb-scr button.jb-thumbs{padding:0 !important}","html .jb-scr button.jb-th{min-width:0 !important;border-radius:10px !important;padding:4px !important}","html:not([data-themed]) .jb-scr button.jb-th{color:var(--text) !important}","html[data-themed] .jb-scr button.jb-th{color:var(--text) !important}","html .jb-scr .jb-th:hover button.tim{border-color:var(--blue) !important}","html .jb-scr .jb-th button.tim{border-radius:8px !important;border:1px solid var(--border) !important}","html:not([data-themed]) .jb-scr .jb-th button.tim{background:#05070F !important}","html[data-themed] .jb-scr .jb-th button.tim{background:#05070F !important}","html .jb-scr .jb-th .tim button.jb-broke{font-size:12px !important;padding:6px !important}","html .jb-scr .jb-th button.l1{font-size:12.5px !important;font-weight:600 !important}","html:not([data-themed]) .jb-scr .jb-th button.l1{color:var(--text) !important}","html[data-themed] .jb-scr .jb-th button.l1{color:var(--text) !important}","html .jb-scr .jb-th button.l2{font-size:12px !important}","html:not([data-themed]) .jb-scr .jb-th button.l2{color:var(--text2) !important}","html[data-themed] .jb-scr .jb-th button.l2{color:var(--text2) !important}","html .jb-scr button.jb-gone{font-size:12px !important}","html:not([data-themed]) .jb-scr button.jb-gone{color:var(--text2) !important}","html[data-themed] .jb-scr button.jb-gone{color:var(--text2) !important}","html button.jb-cam{font-size:11.5px !important;font-weight:600 !important}","html:not([data-themed]) button.jb-cam{color:var(--text2) !important}","html[data-themed] button.jb-cam{color:var(--text2) !important}","html:not([data-themed]) button.jb-vw{background:#030712 !important;color:#E8F0FF !important}","html[data-themed] button.jb-vw{background:#030712 !important;color:#E8F0FF !important}","html .jb-vw button.top{padding:12px 16px !important;border-bottom:1px solid var(--glass-edge) !important}","html .jb-vw button.tt{min-width:0 !important}","html .jb-vw button.pos{font-size:12.5px !important;padding:0 4px !important}","html:not([data-themed]) .jb-vw button.pos{color:rgba(255,255,255,.72) !important}","html[data-themed] .jb-vw button.pos{color:rgba(255,255,255,.72) !important}","html .jb-vw button.vb{min-height:32px !important;padding:5px 12px !important;border-radius:8px !important;border:1px solid var(--glass-edge) !important}","html:not([data-themed]) .jb-vw button.vb{background:var(--glass) !important;color:#fff !important}","html[data-themed] .jb-vw button.vb{background:var(--glass) !important;color:#fff !important}","html .jb-vw button.vb:hover{border-color:var(--glass-edge) !important}","html:not([data-themed]) .jb-vw button.vb:hover{background:var(--glass) !important}","html[data-themed] .jb-vw button.vb:hover{background:var(--glass) !important}","html .jb-vw button.vb.x{padding:0 !important;font-size:18px !important}","html .jb-vw button.pic{min-height:0 !important;padding:16px !important}","@media (max-width:600px){\nhtml .jb-vw button.bot{padding:10px 16px 14px !important;border-top:1px solid var(--glass-edge) !important}\nhtml .jb-vw .bot button.vb{padding:11px !important;font-size:14px !important}\nhtml .jb-vw button.pic{padding:10px !important}}"], ss = document.styleSheets, sh = null, at = -1, i, k, rs;
  for (i = 0; i < ss.length && !sh; i++) {
    try { rs = ss[i].cssRules; } catch (e) { continue; }
    for (k = 0; k < rs.length; k++) if (rs[k].selectorText === '#nim-pagecss-at') { sh = ss[i]; at = k + 1; break; }
  }
  if (!sh) { var el = document.createElement('style'); el.textContent = R.concat(G).join('\n'); document.head.appendChild(el); return; }
  for (i = 0; i < R.length; i++) { try { sh.insertRule(R[i], at); at++; } catch (e2) { /* dropped, as the parser would */ } }
  for (i = 0; i < G.length; i++) { try { sh.insertRule(G[i], sh.cssRules.length); } catch (e3) { /* dropped, as the parser would */ } }
})();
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

/* Nimbus: one imaging job (intune_imaging_job). First paint from the page's g:evaluate (GlideRecordSecure);
   live updates from GET tech/jobs/{id}; Retry and Skip through POST tech/jobs/{id}/control.
   Top to bottom: the header with its key numbers, the failure box, where the time went (one to-scale strip), every step by
   phase with the facts beside it, then Diagnostics for Nimbus Admins. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var job = D.job;
  var busy = false, pollTimer = null, synced = false;
  var DONE = { ready: 1, closed: 1, cancelled: 1, rolled_back: 1 };
  var END = { succeeded: 1, failed: 1, skipped: 1, cancelled: 1 };
  var KEY_OF = { 'windows-apply': 'windows', drivers: 'drivers', 'bios-settings': 'bios', 'provisioning-package': 'joined', 'local-admin': 'admin', branding: 'branding' };
  var STATE_PILL = { needs_attention: 'bad', ready: 'ok', closed: 'ok', cancelled: 'none', rolled_back: 'warn', awaiting_approval: 'warn', deferred: 'warn', draft: 'none' };
  var STATE_LABEL = { draft: 'Draft', awaiting_approval: 'Awaiting Approval', scheduled: 'Scheduled', prestaging: 'Pre-staging', starting: 'Starting',
    imaging: 'Imaging', first_boot: 'First Boot', ready: 'Ready', closed: 'Closed', deferred: 'Deferred', needs_attention: 'Needs Attention',
    cancelled: 'Cancelled', rolled_back: 'Rolled Back' };
  // The phases of the strip and of the step list. The time before the boot image starts is Prepare (with the agent's steps in Windows).
  var KIND = { prepare: ['Prepare', 'k1'], boot: ['Boot image', 'k2'], engine: ['Install Windows', 'k3'], firstboot: ['First boot', 'k4'], ready: ['Ready check', 'k5'],
    stop: ['Stopped', 'kx'], wait: ['Waiting for IT', 'kw'], vpn: ['VPN sign-in', 'kw'], lost: ['No word from the device', 'kw'], notrun: ['Not run', 'kn'] };
  var PHASE_KIND = { agent: 'prepare', server: 'prepare', boot: 'boot', engine: 'engine', firstboot: 'firstboot' };
  var ORDER = { prepare: 0, boot: 1, engine: 2, firstboot: 3, ready: 4 };
  var GROUPS = ['prepare', 'boot', 'engine', 'firstboot'];
  var GROUP_NAME = { prepare: 'Prepare', boot: 'Boot Image', engine: 'Install Windows', firstboot: 'First Boot' };
  var GLYPH = { ok: '&#10003;', bad: '!', skip: '&#8211;', run: '&#8226;', gone: '?', info: 'i', warn: '!', no: '', wait: '' };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  // Sets a block's HTML only when it changed, so polling every few seconds keeps focus, open rows and dialogs in place.
  function put(id, html) {
    var el = $(id);
    if (!el || el.__h === html) return false;
    el.innerHTML = html;
    el.__h = html;
    return true;
  }
  function utc(s) {
    if (!s) return null;
    var t = /T/.test(s) ? Date.parse(s) : Date.parse(String(s).replace(' ', 'T') + 'Z');
    return isNaN(t) ? null : new Date(t);
  }
  function hm(d) {
    if (!d) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + t;
  }
  function hms(d) {
    if (!d) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + t;
  }
  function clock(d) { return d ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''; }
  function mins(a, b) {
    var m = Math.max(0, Math.round((b.getTime() - a.getTime()) / 60000));
    if (m < 1) return 'under a minute';
    return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  }
  function minText(m) { return mins(new Date(0), new Date(Math.max(0, m) * 60000)); }
  // "under a minute", "1 minute", "13 minutes" (the device's minutes after Ready).
  function minWords(m) {
    var n = Math.round(Number(m) || 0);
    return Number(m) < 1 ? 'under a minute' : n === 1 ? '1 minute' : n < 120 ? n + ' minutes' : minText(n);
  }
  // Compact durations for the strip and the step rows: "12 s", "6m 40s", "1h 5m".
  function short(s) {
    s = Math.max(0, s || 0);
    if (s < 1) return '<1 s';
    s = Math.round(s);
    if (s < 60) return s + ' s';
    if (s < 3600) { var r = s % 60; return Math.floor(s / 60) + 'm' + (r ? ' ' + (r < 10 ? '0' : '') + r + 's' : ''); }
    var m = Math.round(s / 60);
    return m >= 2880 ? Math.round(m / 1440) + ' days' : Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
  }
  function ordinal(n) { return n + (n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }
  function modelText() { return [job.manufacturer, job.model].filter(function (x) { return !!x; }).join(' '); }
  // Time stopped in Needs Attention waiting for IT (facts.imaging: itMinutes so far, itSince while a wait goes on).
  function itWait() {
    var im = job.imaging || {}, m = typeof im.itMinutes === 'number' && im.itMinutes > 0 ? im.itMinutes : 0, since = im.itSince && job.state === 'needs_attention' ? utc(im.itSince) : null;
    if (since) m += Math.max(0, (Date.now() - since.getTime()) / 60000);
    return { m: m, open: !!since };
  }
  // (27a) Lost contact: closed gaps (facts.imaging.lost) and an open one from the device's last word (lostSince) to now, or to
  // the end of a finished job. Never imaging time.
  function lostSpans() {
    var im = job.imaging || {}, out = [], end = DONE[job.state] && utc(job.finished) ? utc(job.finished).getTime() : Date.now();
    (im.lost || []).forEach(function (g) { var a = utc(g.from), b = utc(g.to); if (a && b && b > a) out.push([a.getTime(), b.getTime()]); });
    var o = im.lostSince ? utc(im.lostSince) : null;
    if (o && end > o.getTime()) out.push([o.getTime(), end]);
    return out;
  }
  function lostWait() {
    var m = 0, open = !!(job.imaging && job.imaging.lostSince) && !DONE[job.state];
    lostSpans().forEach(function (s) { m += (s[1] - s[0]) / 60000; });
    return { m: m, open: open };
  }
  // (27b, 28a) Cancelled at or from the device (facts.cancelled): a wrong pick, so no imaging time is counted.
  function atDevice() { return job.state === 'cancelled' && !!job.cancelled && job.cancelled.where === 'device'; }
  // (26) Imaged and waiting for a person: the user's first VPN sign-in (firstSignIn) or the tech's dashboard setup
  // (dashboardSetup). Its own state on this page, never a failure: only Skip and Cancel. job.personWait comes from the device's
  // newest wait event; at the wait's cap (over) the job is Needs Attention with Keep Waiting 3 More Days. Quiet: no word for
  // 15 minutes (off or asleep is normal here). null when the job is not waiting.
  function waitView() {
    var w = job.personWait;
    if (!w || DONE[job.state] || (job.state === 'needs_attention' && !w.over)) return null;
    var tech = w.kind === 'dashboardSetup', im = job.imaging || {}, seen = utc(w.seen), at = utc(im.imagedAt) || utc(w.since), t = timing();
    var took = t.imaging !== null ? t.imaging : typeof im.imagingMinutes === 'number' ? im.imagingMinutes : null;
    for (var i = job.events.length - 1; i >= 0 && took === null; i--) { var d = job.events[i].data; if (d && typeof d === 'object' && d[w.kind] !== undefined && typeof d.imagingMinutes === 'number') took = d.imagingMinutes; }
    return { w: w, tech: tech, cap: job.state === 'needs_attention', seen: seen, at: at, took: took, capAt: utc(w.capAt),
      quiet: !!seen && Date.now() - seen.getTime() >= 900000, waitMin: at ? (Date.now() - at.getTime()) / 60000 : 0,
      who: tech ? 'tech' : 'user', skip: tech ? 'Skip the Dashboard Setup' : 'Skip the Sign-In', label: tech ? 'Imaged, waiting for the tech' : 'Imaged, waiting for the user' };
  }
  // "Fri, Nov 14, 9:12 AM"; today is the time alone and yesterday "yesterday, 4:05 PM" (when sooner is true).
  function dayStamp(d, sooner) {
    if (!d) return '';
    var y = new Date(Date.now() - 86400000);
    if (sooner && d.toDateString() === new Date().toDateString()) return clock(d);
    if (sooner && d.toDateString() === y.toDateString()) return 'yesterday, ' + clock(d);
    return d.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  // Imaging time runs Start to imagedAt when the device sent one (the wait at its connect screen for the first VPN sign-in
  // is left out and shown on its own), else Start to Ready. Time stopped in Needs Attention waiting for IT is left out too.
  function timing() {
    var st = utc(job.started), fin = utc(job.finished), im = job.imaging && job.imaging.imagedAt ? job.imaging : null, imAt = im ? utc(im.imagedAt) : null;
    var it = itWait(), lw = lostWait(), o = { st: st, fin: fin, itMin: it.m + lw.m >= 1 ? it.m + lw.m : 0, itOpen: it.open, lostMin: lw.m, lostOpen: lw.open, vpnMin: 0, vpnLive: false, imaging: null, took: null, abMin: abMinutes() };
    if (atDevice()) return o;
    if (st && imAt && imAt > st) {
      o.vpnLive = !!(im.waiting && !DONE[job.state]);
      o.vpnMin = o.vpnLive ? (Date.now() - imAt) / 60000 : typeof im.waitedMinutes === 'number' ? im.waitedMinutes : 0;
      o.imaging = (imAt - st) / 60000 - o.itMin - o.abMin;
    } else if (st && fin && (job.state === 'ready' || job.state === 'closed')) o.imaging = (fin - st) / 60000 - o.itMin - o.abMin;
    if (st) o.took = ((fin || new Date()) - st) / 60000;
    return o;
  }
  function note(kind, html) { $('jobNote').innerHTML = html ? '<div class="nim-msg ' + kind + '">' + html + '</div>' : ''; }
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

  function stepOf(id) {
    for (var i = 0; i < (job.steps || []).length; i++) if (job.steps[i].id === id) return job.steps[i];
    return null;
  }
  // (30c) BitLocker (s17b, after Ready too): the device's warning (data.warning) and the newest percent, or null.
  function bitlocker() {
    var out = null;
    (job.events || []).forEach(function (e) {
      if (!e.step) return;
      var s = stepOf(e.step), d = e.data && typeof e.data === 'object' ? e.data : {};
      if (!/bitlocker/i.test((s && s.name) || '') && !/bitlocker/i.test(e.message || '') && !(d.warning && /bitlocker/i.test(String(d.warning)))) return;
      out = out || { step: e.step };
      if (d.warning) out.warning = String(d.warning);
      var m = /(\d{1,3})\s*%\s*encrypted/i.exec(e.message || ''), p = typeof d.percent === 'number' ? d.percent : m ? parseInt(m[1], 10) : null;
      if (p !== null) { out.percent = p; out.at = e.received; }
    });
    return out;
  }
  // (29b) The Azure Boot test on this job (a model's first image): words for its stage.
  var AB_STAGE = { '': 'The device never reached Azure Boot.', planned: 'The device never reached Azure Boot.', dhcp: 'It got a network address, then stopped before the files downloaded.',
    files: 'The files downloaded, then it stopped before WinPE started.', booting: 'WinPE began to start, then never reported.' };
  function abMinutes() { var t = job.azureBootTest; return t && typeof t.minutes === 'number' && t.minutes > 0 ? t.minutes : 0; }
  function lastFailure() {
    // The newest failed step with its own reason; the engine's summary line (Engine stopped on a failed step) only as a fallback.
    var generic = null;
    for (var i = job.events.length - 1; i >= 0; i--) {
      var ev = job.events[i];
      if (ev.status !== 'failed') continue;
      if (ev.step && !/^Engine stopped on a failed step/.test(String(ev.message || ''))) return ev;
      if (!generic) generic = ev;
    }
    return generic;
  }
  function cleanMsg(m) { return String(m || '').replace(/^Step \S+ failed: /, ''); }
  // ready (Ready or Closed), stopped (Needs Attention, or cancelled while it waited after a failure), run (everything else).
  function mode() {
    if (job.state === 'ready' || job.state === 'closed') return 'ready';
    // (26) At the cap of a person wait nothing failed: the job is still waiting, and the steps after it are still to come.
    if (job.state === 'needs_attention') return job.personWait && job.personWait.over ? 'run' : 'stopped';
    if (job.state === 'cancelled' || job.state === 'rolled_back') {
      for (var i = job.events.length - 1; i >= 0; i--) {
        var e = job.events[i];
        if (e.phase === 'server') continue;
        return e.status === 'failed' || e.status === 'cancelled' ? 'stopped' : 'run';
      }
    }
    return 'run';
  }
  // The device waits at its connect screen for the user's first VPN sign-in (engine 0.13.51): the newest device event with
  // firstSignIn in its data says waiting. Returns the newest wait line ("Still waiting ...") or null.
  function vpnWait() {
    if (DONE[job.state] || job.state === 'needs_attention') return null;
    for (var i = job.events.length - 1; i >= 0; i--) {
      var e = job.events[i], d = e.data;
      if (e.phase === 'server' || !d || typeof d !== 'object' || d.firstSignIn === undefined) continue;
      if (d.firstSignIn !== 'waiting') return null;
      var line = e.message;
      for (var k = i + 1; k < job.events.length; k++) if (job.events[k].phase !== 'server' && !job.events[k].step && job.events[k].status === 'progress' && job.events[k].message) line = job.events[k].message;
      return line || 'Waiting for the user to connect to the company VPN and sign in once.';
    }
    return null;
  }
  // After Ready, one line each: Intune's first check-in, as the device reported it (engine 0.13.66), and the hand-over to
  // IntuneSync (a CMDB computer with this serial updated after Ready, and the Intune record), checked when this page loads and by
  // the 5-minute check for a day.
  function intuneEvent() {
    for (var i = job.events.length - 1; i >= 0; i--) {
      var d = job.events[i].data;
      if (d && typeof d === 'object' && (d.intuneCheckIn === 'ok' || d.intuneCheckIn === 'missing')) return { checkIn: d.intuneCheckIn, minutes: d.minutesAfterReady, deviceId: d.intuneDeviceId || '', entraJoined: d.entraJoined };
    }
    return null;
  }
  // Background app steps (engine 0.13.85): the device confirms each one after Ready (ok with the minutes after Ready, or missing
  // when its wait ended). From the job's facts, else from the events; one entry per step, in step order.
  function bgApps() {
    var by = {}, out = [];
    if (job.background && typeof job.background === 'object') for (var k in job.background) if (Object.prototype.hasOwnProperty.call(job.background, k)) by[k] = job.background[k];
    job.events.forEach(function (e) {
      var d = e.data;
      if (!e.step || by[e.step] || !d || typeof d !== 'object' || (d.backgroundApp !== 'ok' && d.backgroundApp !== 'missing')) return;
      var s = stepOf(e.step);
      var cm = d.configMgr && typeof d.configMgr === 'object' ? d.configMgr : null;
      var su = d.configMgrSetup && typeof d.configMgrSetup === 'object' ? d.configMgrSetup : cm && cm.setup && typeof cm.setup === 'object' ? cm.setup : null;
      by[e.step] = { name: s && s.name ? s.name : e.step, result: d.backgroundApp, minutes: d.minutesAfterReady, setupCode: su && typeof su.exitCode === 'number' ? su.exitCode : undefined, setupError: su ? su.error : '',
        checkIn: cm && cm.text ? String(cm.text) : '', stillRunning: d.stillRunning === true, setupRunning: !!su && su.exitCode === null, said: d.stillRunning === true ? String(e.message || '') : '' };
    });
    (job.steps || []).forEach(function (s) { if (by[s.id]) { out.push(by[s.id]); delete by[s.id]; } });
    for (var r in by) if (Object.prototype.hasOwnProperty.call(by, r)) out.push(by[r]);
    return out;
  }
  // A step name as the thing installed: "ConfigMgr client (until SCCM is retired)" is "ConfigMgr client" (as the alert to IT says it).
  function appWords(name) {
    var s = String(name || '').replace(/^\s*install(s|ing)?\s+(the\s+)?/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim() || String(name || 'The background app');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // A skipped step's condition in a tech's words: from the event's data (engine 0.8.1) or its message.
  var VENDOR = { lenovo: 'Lenovo', dell: 'Dell', hp: 'HP', microsoft: 'Microsoft' };
  function condWords(c) {
    if (!c || !c['var']) return '';
    var v = c['var'], list = c['in'] ? [].concat(c['in']) : null;
    if (v === 'Vendor' && list) return 'only on ' + list.map(function (x) { return VENDOR[String(x).toLowerCase()] || x; }).join(' and ') + ' devices';
    if (v === 'LabVirtual' && c.exists !== undefined) return c.exists ? 'only on virtual machines' : 'not on virtual machines';
    if (v === 'JoinMethod' && c.equals !== undefined) return c.equals === 'entra' ? 'only when the task sequence joins Microsoft Entra' : c.equals === 'hybrid' ? 'only for a domain join' : 'only when the join method is ' + c.equals;
    if (list) return 'only when ' + v + ' is ' + list.join(' or ');
    if (c.equals !== undefined) return 'only when ' + v + ' is ' + c.equals;
    if (c.notEquals !== undefined) return 'only when ' + v + ' is not ' + c.notEquals;
    if (c.exists !== undefined) return c.exists ? 'only when ' + v + ' is set' : 'only when ' + v + ' is not set';
    return '';
  }
  function skipWords(text, when) {
    var cond = when;
    if (!cond) {
      var m = /^Skipped: condition not met \(([\s\S]*)\)$/.exec(String(text || ''));
      if (!m) return text;
      try { cond = JSON.parse(m[1]); } catch (e) { return text; }
    }
    var words = [].concat(cond).map(condWords).filter(function (w) { return w; });
    return words.length ? 'Skipped: runs ' + words.join(' and ') + '.' : text;
  }

  // ---------- The models: one row per step (phase and step id), and the job's time cut into phases and waits ----------
  // (27e) The Active Directory check and the tidy of a reused computer account, from ServiceNow's timeline notes.
  function adEvents() {
    var out = { check: null, tidy: [] };
    job.events.forEach(function (e) {
      var m = String(e.message || '');
      if (m.indexOf('Active Directory check: ') === 0) out.check = m.slice(24);
      else if (m.indexOf('Active Directory: ') === 0) out.tidy.push(m.slice(18));
    });
    return out;
  }
  // (7) The ready check's Azure Boot answer (azureBoot ready, blocked or unknown) as [dot, title, detail], or null.
  function azureBootRow(gd) {
    var s = gd && gd.azureBoot, why = gd && gd.azureBootWhy ? String(gd.azureBootWhy).replace(/^./, function (c) { return c.toUpperCase(); }).replace(/([^.!?])$/, '$1.') : '';
    var where = gd && gd.azureBootEntry ? gd.azureBootEntry + (gd.azureBootPosition ? ' is number ' + gd.azureBootPosition + ' in the boot order.' : ' is in the boot menu.') : '';
    if (s === 'ready') return ['ok', 'Azure Boot ready', (where ? where + ' ' : '') + 'A remote reimage can start from Azure.'];
    if (s === 'blocked') return ['warn', 'Azure Boot blocked', 'A remote reimage needs a USB stick until this is fixed.' + (why ? ' ' + why : '')];
    if (s === 'unknown') return ['info', 'Azure Boot not fully checked', why || 'The device could not read everything Azure Boot needs.'];
    return null;
  }
  // (12) What a SATA drive itself reported (secure-erase disks[].ata), or ''.
  function ataWords(a) {
    if (!a || typeof a !== 'object') return '';
    var kind = a.solidState === true ? 'solid-state drive' : a.solidState === false ? 'hard drive' : '';
    var cmds = [a.cryptoScramble ? 'crypto scramble' : '', a.blockErase ? 'block erase' : '', a.overwrite ? 'overwrite' : ''].filter(Boolean);
    var san = a.sanitize === true ? (cmds.length ? 'sanitize commands: ' + cmds.join(', ') : 'sanitize command supported') : 'no sanitize command';
    return 'The drive reported: ' + [a.model ? String(a.model) : '', kind, san].filter(Boolean).join(', ') + '.';
  }
  function rowsOf() {
    var map = {}, list = [], notes = [], live = !DONE[job.state] && job.state !== 'needs_attention';
    job.events.forEach(function (e, i) {
      var t = utc(e.received);
      if (!e.step) { notes.push({ e: e, i: i, t: t }); return; }
      var key = e.phase + '|' + e.step, r = map[key];
      if (!r) { r = map[key] = { key: key, id: e.step, phase: e.phase, plan: stepOf(e.step), i: i, tries: 0, t0: null, t1: null, end: null, fails: [], infos: [], prog: null, start: '', data: {}, last: e }; list.push(r); }
      r.last = e;
      if (e.data && typeof e.data === 'object') for (var k in e.data) if (Object.prototype.hasOwnProperty.call(e.data, k)) r.data[k] = e.data[k];
      if (e.status === 'started') { r.tries++; r.t0 = t; r.t1 = null; r.end = null; r.prog = null; if (!r.start) r.start = e.message; }
      else if (END[e.status]) { r.end = e; r.t1 = t; if (e.status === 'failed' || e.status === 'cancelled') r.fails.push(e); }
      else if (e.status === 'progress') r.prog = e;
      else r.infos.push(e);
    });
    list.forEach(function (r) {
      var s = r.end ? r.end.status : '';
      r.st = s === 'succeeded' ? 'ok' : s === 'failed' || s === 'cancelled' ? 'bad' : s === 'skipped' ? 'skip' : r.tries ? (live ? 'run' : 'gone') : 'info';
      r.title = r.plan && r.plan.name ? r.plan.name : String(r.start || r.last.message || r.id).replace(/ \(try \d+\)$/, '');
      var m = r.end ? r.end.message : r.prog ? r.prog.message : r.last.message;
      if (r.end && r.end.status === 'skipped') m = skipWords(m, r.end.when || (r.end.data && r.end.data.when));
      m = cleanMsg(m);
      r.msg = m.replace(/ \(try \d+\)$/, '') === r.title || m === r.start ? '' : m;
      r.secs = r.t0 && (r.t1 || r.st === 'run') ? ((r.t1 || new Date()) - r.t0) / 1000 : null;
      r.group = PHASE_KIND[r.phase] || 'engine';
    });
    // Steps of the plan the device never reported: before the first restart they run in the boot image, after it in Windows.
    var seen = {}, plan = job.steps || [], restartAt = -1, notrun = { engine: [], firstboot: [] };
    list.forEach(function (r) { seen[r.id] = 1; });
    for (var p = 0; p < plan.length; p++) if (plan[p].type === 'restart') { restartAt = p; break; }
    plan.forEach(function (s, i) { if (!seen[s.id]) notrun[restartAt > -1 && i > restartAt ? 'firstboot' : 'engine'].push(s); });
    return { list: list, map: map, notes: notes, notrun: notrun };
  }
  function gateRow(R) {
    var g = null;
    R.list.forEach(function (r) { if (r.plan && r.plan.type === 'gate' && r.phase === 'firstboot') g = r; });
    return g;
  }
  function erasedRow(R) {
    var x = null;
    R.list.forEach(function (r) { if (!x && r.tries && r.plan && /partition|erase|sanit|wipe/.test(r.plan.type)) x = r; });
    return x;
  }
  // The hardware that slows a job: the disk Windows went on (the partition step's disks[], role windows) and the first wired
  // link's speed (the facts step's adapters[]). hdd: a spinning disk; slow: linked below gigabit.
  function hwOf(R) {
    var disk = null, link = null;
    R.list.forEach(function (r) {
      var d = r.data || {};
      if (Array.isArray(d.disks)) d.disks.forEach(function (x) { if (x && x.role === 'windows') disk = x; });
      if (link === null && Array.isArray(d.adapters)) d.adapters.forEach(function (a) { if (link === null && a && typeof a.linkMbps === 'number' && a.linkMbps > 0) link = a.linkMbps; });
    });
    var hdd = !!disk && String(disk.media || '').toUpperCase() === 'HDD';
    return { disk: disk, hdd: hdd, link: link, slow: link !== null && link < 1000 };
  }
  function hwWords(H) {
    var w = [];
    if (H.hdd) w.push('Windows installed on a spinning hard disk (HDD)' + (H.disk.model ? ', ' + H.disk.model : '') + ': expect a slower install and first boot.');
    if (H.slow) w.push('The network linked at ' + H.link + ' Mbit/s, slower than gigabit: downloads take longer.');
    return w;
  }
  // (48c, 48e) The boot image started again after Windows had the disk (start screens 0.9.20): what Windows did, read from the
  // disk. The newest such event: returns, windowsRan, windowsSetup, setupErrors, blueScreen, crashDumps, startupRepair, windowsLogs.
  var WSET = { SetupPhase: 'setup phase', SetupType: 'setup type', SystemSetupInProgress: 'setup in progress', OOBEInProgress: 'OOBE in progress',
    ChildSetup: 'setup.exe state', RestartSetup: 'restart setup', SetupShutdownRequired: 'shutdown required' };
  function winReturn() {
    for (var i = job.events.length - 1; i >= 0; i--) {
      var e = job.events[i], d = e.data;
      if (e.phase === 'boot' && d && typeof d === 'object' && d.redirected === true && !d.azureBootTestWinPE &&
        (d.returns !== undefined || d.windowsLogs || d.windowsSetup || d.setupErrors)) return e;
    }
    return null;
  }
  function listOf(v) { return (Array.isArray(v) ? v : v ? [v] : []).filter(function (x) { return x !== null && x !== undefined && String(x) !== ''; }); }
  // A log by its file name: a link when the device uploaded it (an admin reads it in Diagnostics, Logs), else the name only.
  function logLink(name) {
    var f = LOGS && LOGS.files ? LOGS.files.filter(function (x) { return x.name === name; })[0] : null;
    if (!f) return '<span class="nim-mono" title="Not in the uploaded logs yet">' + esc(name) + '</span>';
    var app = window.nimInapp && window.nimInapp();
    return (app ? '<a class="nim-link nim-mono" href="#" ' + (D.admin ? 'data-log' : 'data-applog') + '="' + esc(f.name) + '">'
      : '<a class="nim-link nim-mono" href="' + esc(f.url) + '" target="_blank" rel="noopener"' + (D.admin ? ' data-log="' + esc(f.name) + '"' : '') + '>') + esc(f.name) + '</a>';
  }
  function winCard() {
    var e = winReturn();
    if (!e) { put('jobWin', ''); return; }
    var d = e.data, n = typeof d.returns === 'number' ? d.returns : 1, chips = [], p = [], w = [];
    var set = d.windowsSetup && typeof d.windowsSetup === 'object' ? Object.keys(d.windowsSetup).map(function (k) { return (WSET[k] || k) + ' ' + d.windowsSetup[k]; }) : [];
    var errs = listOf(d.setupErrors), dumps = listOf(d.crashDumps), logs = listOf(d.windowsLogs);
    if (d.setupBroken) chips.push('<span class="jb-chip c-bad">Setup cut off</span>');
    if (d.blueScreen) chips.push('<span class="jb-chip c-bad">Blue screen</span>');
    if (d.startupRepair) chips.push('<span class="jb-chip c-warn">Startup Repair ran</span>');
    if (n > 1) chips.push('<span class="jb-chip c-warn">' + n + ' returns</span>');
    p.push(['Windows ran', d.windowsRan === true ? 'Yes, after first boot was staged' : d.windowsRan === false ? 'No, not since first boot was staged' : 'Not known']);
    p.push(['Returns to the boot image', String(n)]);
    p.push(['Startup Repair', d.startupRepair ? 'Ran (its log is listed below)' : 'Did not run']);
    if (set.length) w.push(['Windows\' own setup', esc(set.join(', '))]);
    if (d.blueScreen) w.push(['Blue screen', esc(d.blueScreen)]);
    if (dumps.length) w.push(['Crash dumps (listed only; they stay on the device)', esc(dumps.join('; '))]);
    if (errs.length) w.push(['Last setup errors', '<pre class="jb-pre">' + esc(errs.join('\n')) + '</pre>']);
    var links = logs.map(logLink), linked = links.some(function (x) { return x.indexOf('<a ') === 0; });
    if (logs.length) w.push(['Windows\' logs, sent with the job\'s logs', '<span class="jb-logs">' + links.join('') + '</span>' +
      '<span class="nim-small">' + (!linked ? 'They show here as links once the job\'s logs are listed.' : D.admin ? 'Click a log to read it in Diagnostics, Logs.' : 'Click a log to open it.') + '</span>']);
    put('jobWin', '<section class="card jb-win"><div class="card-header"><span class="card-title">Back in the Boot Image<span class="nim-sub">' +
      esc('At ' + hms(utc(e.received)) + (n > 1 ? ', ' + n + ' times for this job' : '')) + '</span></span><span class="nim-act">' + chips.join('') + '</span></div>' +
      '<div class="card-body"><p class="jb-winmsg">' + esc(cleanMsg(e.message)) + '</p><dl class="jb-more jb-wdl">' +
      p.map(function (x) { return '<div><dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('') +
      w.map(function (x) { return '<div class="w"><dt>' + esc(x[0]) + '</dt><dd class="jb-txt">' + x[1] + '</dd></div>'; }).join('') + '</dl></div></section>');
  }
  // (48e) The device's last word before it went quiet, and what to do for one lost after the restart into Windows (the job's facts
  // hold both from the 5-minute check; these work them out for a job marked lost before that).
  function lastWord() {
    for (var i = job.events.length - 1; i >= 0; i--) if (job.events[i].phase !== 'server') return job.events[i];
    return null;
  }
  function lostHintOf() {
    var lw = lastWord(), rs = (job.steps || []).filter(function (s) { return s.type === 'restart'; })[0];
    if (!lw) return '';
    if (lw.step === 'windows-start') return 'Windows started its setup but never finished it (probably "Windows installation cannot proceed"): boot it once from the Nimbus USB and it images itself again.';
    var win = job.events.some(function (x) { return x.phase === 'firstboot' || (x.phase === 'boot' && x.data && x.data.redirected === true) || (rs && x.phase === 'engine' && x.step === rs.id); });
    return win ? 'Boot it once from the Nimbus USB: it sends Windows\' logs and restarts into Windows.' : '';
  }
  function hwNote(R) {
    var w = hwWords(hwOf(R));
    put('jobHw', w.length ? '<div class="nim-msg warn jb-hw"><b>Slower hardware.</b> ' + esc(w.join(' ')) + '</div>' : '');
  }
  // The job's clock time in pieces, on ServiceNow's clock (when each device report arrived). The time up to a report belongs to
  // that report's phase; the first piece is Prepare; a failed attempt is Stopped; after a failure, until the device goes on,
  // is Waiting for IT; the first VPN sign-in wait (facts.imaging) is cut out as a wait. Waits are not imaging time.
  function timeOf() {
    var st = utc(job.started), fin = utc(job.finished), evs = [];
    job.events.forEach(function (e) {
      var t = e.phase === 'server' ? null : utc(e.received);
      if (t) evs.push({ e: e, t: t.getTime(), key: e.step ? e.phase + '|' + e.step : '' });
    });
    var end = DONE[job.state] && fin ? fin.getTime() : Date.now();
    if (DONE[job.state]) evs = evs.filter(function (x) { return x.t <= end + 2000; });
    var t0 = st ? st.getTime() : evs.length ? evs[0].t : null;
    if (t0 === null) return null;
    var segs = [], prev = t0, fail = null, failKey = '', failUntil = -1, stopKey = '', gateOn = false, first = true;
    var add = function (a, b, kind, phase, key) { if (b > a) segs.push({ a: a, b: b, kind: kind, phase: phase, key: key || '' }); };
    evs.forEach(function (x, k) {
      var e = x.e, ph = PHASE_KIND[e.phase] || 'engine';
      if (fail) add(prev, x.t, 'wait', fail, failKey);
      else if (k <= failUntil) add(prev, x.t, 'stop', ph, stopKey);
      else if (first) add(prev, x.t, 'prepare', 'prepare', '');
      else add(prev, x.t, gateOn && ph === 'firstboot' ? 'ready' : ph, ph, '');
      first = false;
      if (e.status === 'started' && x.key) {
        var s = stepOf(e.step);
        if (s && s.type === 'gate' && e.phase === 'firstboot') gateOn = true;
        for (var j = k + 1; j < evs.length; j++) {
          if (evs[j].key !== x.key || !END[evs[j].e.status]) continue;
          if (evs[j].e.status === 'failed' || evs[j].e.status === 'cancelled') { failUntil = Math.max(failUntil, j); stopKey = x.key; }
          break;
        }
      }
      if (e.status === 'failed' || e.status === 'cancelled') { fail = ph; if (x.key) failKey = x.key; } else fail = null;
      prev = Math.max(prev, x.t);
    });
    if (end > prev) {
      var lp = evs.length ? PHASE_KIND[evs[evs.length - 1].e.phase] || 'engine' : 'prepare';
      if (fail) add(prev, end, 'wait', fail, failKey);
      else add(prev, end, !evs.length ? 'prepare' : gateOn && lp === 'firstboot' ? 'ready' : lp, lp, '');
    }
    var im = job.imaging || {}, wa = im.imagedAt ? utc(im.imagedAt) : null;
    if (wa) {
      var a = wa.getTime(), b = im.waiting && !DONE[job.state] ? Date.now() : a + (typeof im.waitedMinutes === 'number' ? im.waitedMinutes : 0) * 60000, vk = '';
      job.events.forEach(function (e) { if (e.step && e.data && typeof e.data === 'object' && e.data.firstSignIn !== undefined) vk = e.phase + '|' + e.step; });
      if (b > a) {
        var cut = [];
        segs.forEach(function (s) {
          if (s.b <= a || s.a >= b || s.kind === 'wait') { cut.push(s); return; }
          if (s.a < a) cut.push({ a: s.a, b: a, kind: s.kind, phase: s.phase, key: s.key });
          cut.push({ a: Math.max(s.a, a), b: Math.min(s.b, b), kind: 'vpn', phase: s.phase, key: vk });
          if (s.b > b) cut.push({ a: b, b: s.b, kind: s.kind, phase: s.phase, key: s.key });
        });
        segs = cut;
      }
    }
    lostSpans().forEach(function (g) {
      var cut = [];
      segs.forEach(function (s) {
        if (s.b <= g[0] || s.a >= g[1] || s.kind === 'wait' || s.kind === 'vpn' || s.kind === 'lost') { cut.push(s); return; }
        if (s.a < g[0]) cut.push({ a: s.a, b: g[0], kind: s.kind, phase: s.phase, key: s.key });
        cut.push({ a: Math.max(s.a, g[0]), b: Math.min(s.b, g[1]), kind: 'lost', phase: s.phase, key: '' });
        if (s.b > g[1]) cut.push({ a: g[1], b: s.b, kind: s.kind, phase: s.phase, key: s.key });
      });
      segs = cut;
    });
    var T = { t0: t0, end: end, segs: segs, imaging: 0, waits: 0, byGroup: {}, waitByGroup: {}, waitByKey: {}, kinds: {}, reach: 0 };
    segs.forEach(function (s) {
      var d = (s.b - s.a) / 1000, g = s.phase;
      T.kinds[s.kind] = 1;
      T.reach = Math.max(T.reach, s.kind === 'ready' ? 4 : ORDER[g] || 0);
      if (s.kind === 'wait' || s.kind === 'vpn' || s.kind === 'lost') { T.waits += d; T.waitByGroup[g] = (T.waitByGroup[g] || 0) + d; if (s.key) T.waitByKey[s.key] = (T.waitByKey[s.key] || 0) + d; }
      else { T.imaging += d; T.byGroup[g] = (T.byGroup[g] || 0) + d; }
    });
    return T;
  }
  function phaseAt(T, t) {
    if (!T || !t) return 'prepare';
    var x = t.getTime(), last = 'prepare';
    for (var i = 0; i < T.segs.length; i++) {
      var s = T.segs[i];
      if (x < s.a) return i ? T.segs[i - 1].phase : 'prepare';
      last = s.phase;
      if (x < s.b) return s.phase;
    }
    return last;
  }

  // ---------- Header: name and state, one plain line, the actions, then the key numbers ----------
  var cancelBound = null;
  // Time left by the device's own count (engine 0.13.97), less the time since this page fetched it. Empty when it sent none.
  function etaText() {
    if (typeof job.etaLeft !== 'number' || DONE[job.state] || job.state === 'needs_attention') return '';
    var s = job.etaLeft - (Date.now() - (job.etaGot || Date.now())) / 1000;
    return s < 45 ? 'Almost done.' : 'About ' + Math.max(1, Math.round(s / 60)) + ' min left.';
  }
  // The header icon from the device's own chassis (job.kind, IntuneImagingInsights.deviceType from the hello facts). Before the
  // device has said hello, or for a chassis type it does not name, the L, D or T in a Nimbus name decides; else a laptop.
  var DEVKIND = { laptop: ['\uD83D\uDCBB', 'Laptop'], desktop: ['\uD83D\uDDA5\uFE0F', 'Desktop'], tablet: ['\uD83D\uDCF1', 'Tablet'], vm: ['\uD83D\uDDA5\uFE0F', 'Virtual machine'] };
  function kindIcon() {
    var el = $('jobKind'), k = String(job.kind || ''), m = /^[A-Z0-9]{2,6}-([LDT])[A-Z0-9]/.exec(String(job.deviceName || '').toUpperCase()), w;
    if (!el) return;
    if (k === 'Laptop' || k === '2-in-1') w = DEVKIND.laptop;
    else if (k === 'Tablet') w = DEVKIND.tablet;
    else if (k === 'Virtual machine') w = DEVKIND.vm;
    else if (k === 'Desktop' || k === 'Mini PC' || k === 'All-in-one' || k === 'Server') w = DEVKIND.desktop;
    else w = m ? (m[1] === 'D' ? DEVKIND.desktop : m[1] === 'T' ? DEVKIND.tablet : DEVKIND.laptop) : DEVKIND.laptop;
    if (el.textContent !== w[0]) el.textContent = w[0];
    el.setAttribute('aria-label', k && k !== 'Other' ? k : w[1]);
    el.title = k && k !== 'Other' ? k : w[1];
  }
  function header(R, md) {
    var name = job.deviceName || job.serial;
    kindIcon();
    document.title = (name || 'Imaging job') + ' - Intune CMDB Sync';
    $('jobEyebrow').textContent = 'Imaging job ' + job.jobNumber;
    var wv = waitView();
    put('jobTitle', esc(name) + (wv && !wv.cap ? '<span class="jb-pill p-wait">' + esc(wv.label) + '</span>' + (wv.quiet ? '<span class="jb-pill p-quiet">Device quiet</span>' : '') :
      '<span class="jb-pill p-' + (STATE_PILL[job.state] || 'run') + '">' + esc(STATE_LABEL[job.state] || job.stateLabel || job.state) + '</span>') +
      (job.lab ? '<span class="jb-pill p-lab" title="Lab serial, test values only">Lab</span>' : ''));
    var model = modelText(), st = utc(job.started);
    var how = [job.sourceLabel || job.source, job.site ? 'site ' + job.site : '', st ? 'started ' + hm(st) : 'not started yet'].filter(function (x) { return !!x; }).join(', ');
    put('jobSub', '<b>' + esc(job.sequence || 'No task sequence') + '</b>' + (job.version ? ', version ' + esc(job.version) : '') + (model ? ', on a ' + esc(model) : '') + '. ' +
      esc(how.charAt(0).toUpperCase() + how.slice(1)) + '.' + (md === 'stopped' && !wv && !erasedRow(R) && !R.list.some(function (r) { return r.phase === 'firstboot'; }) ? ' Stopped before anything was erased.' : '') +
      (etaText() ? ' <b class="jb-eta">' + esc(etaText()) + '</b>' : ''));
    var acts = [], pending = job.control && job.control !== 'none';
    // (26) Waiting for a person: only Skip and Cancel (at the cap, Keep Waiting 3 More Days first). No Retry or Skip This Step.
    if (wv) {
      if (wv.cap) acts.push('<button class="ph-btn jb-pri" type="button" data-cmd="keep-waiting"' + (pending ? ' disabled' : '') + '>Keep Waiting 3 More Days</button>');
      acts.push('<button class="ph-btn' + (wv.cap ? ' jb-ghost' : '') + '" type="button" data-cmd="skip" data-wait="' + esc(wv.w.kind) + '"' + (pending ? ' disabled' : '') + '>' + esc(wv.skip) + '</button>');
      if (D.api) acts.push('<button class="ph-btn jb-dng" type="button" id="jobCancel">Cancel Job</button>');
    } else if (vpnWait()) acts.push('<button class="ph-btn" type="button" data-cmd="skip" data-vpn="1"' + (job.control === 'skip' ? ' disabled' : '') + '>Skip the VPN Sign-In</button>');
    if (!wv && job.state === 'needs_attention') acts.push('<button class="ph-btn jb-pri" type="button" data-cmd="retry"' + (pending ? ' disabled' : '') + '>Retry</button>',
      '<button class="ph-btn jb-ghost" type="button" data-cmd="skip"' + (pending ? ' disabled' : '') + '>Skip This Step</button>');
    if (!wv && ['scheduled', 'awaiting_approval', 'deferred', 'draft', 'needs_attention'].indexOf(job.state) > -1 && D.api) acts.push('<button class="ph-btn jb-dng" type="button" id="jobCancel">Cancel Job</button>');
    acts.push('<a class="ph-btn jb-ghost" href="intune_imaging_jobs.do">&#128203; All Jobs</a>');
    put('jobCtl', acts.join(''));
    var cb = $('jobCancel');
    if (cb && cb !== cancelBound) {
      cancelBound = cb;
      cb.addEventListener('click', function () {
        var cw = waitView();
        if (!nimConfirm(cb, cw ? 'Cancel ' + job.jobNumber + '? Imaging is done, but the job ends here and does not count as a finished image. The device hears it the next time it reports.' : job.state === 'needs_attention' ? 'Cancel ' + job.jobNumber + '? The job ends here. If the device is still on the Nimbus screen, turn it off, or start it again from the USB stick for a new job.' : 'Cancel ' + job.jobNumber + '? The device will not start it, and its serial assignment ends.')) return;
        cb.disabled = true; cb.textContent = 'Cancelling...';
        fetch(D.api + '/tech/jobs/' + encodeURIComponent(job.jobId) + '/cancel', { method: 'POST', credentials: 'same-origin', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' }, body: '{}' })
          .then(function (r) { return r.json().then(function (j) { return { ok: r.status === 200, j: j }; }); })
          .then(function (x) { if (x.ok) window.location.reload(); else { cb.disabled = false; cb.textContent = 'Cancel Job'; nimAlert((x.j && x.j.error && x.j.error.message) || 'The job could not be cancelled.'); } });
      });
    }
  }
  function winKpi(R, md) {
    var w = job.windows || '', rel = /\b(\d\d[Hh]\d)\b/.exec(w), build = /\b(\d{5}\.\d+)\b/.exec(w), ed = /\b(Enterprise|Education|Pro)\b/i.exec(w),
      lang = /\b([a-z]{2})-([a-z]{2})\b/i.exec(w), ver = /Windows (1\d)\b/.exec(w);
    var applied = R.list.some(function (r) { return r.plan && r.plan.type === 'windows-apply' && r.st === 'ok'; });
    var d = [ver ? 'Windows ' + ver[1] : '', build ? build[1] : '', ed ? ed[1] : '', lang ? lang[1].toLowerCase() + '-' + lang[2].toUpperCase() : ''].filter(function (x) { return !!x; });
    if (!applied && md !== 'ready') d.push(md === 'run' && !DONE[job.state] ? 'not applied yet' : 'not applied');
    return { v: rel ? rel[1].toUpperCase() : ver ? 'Windows ' + ver[1] : w || 'Not known yet', d: rel || ver ? d.join(', ') : d.slice(4).join(', ') };
  }
  // Joins from what the device reported: the ready check's dsreg answer, then Intune's first check-in.
  function joins(R, md) {
    var want = job.finish === 'hybrid' ? ['domain', 'entra', 'intune'] : ['entra', 'intune'], NAMES = { domain: 'Domain', entra: 'Microsoft Entra', intune: 'Intune' };
    var g = gateRow(R), gd = g ? g.data : {}, ds = gd.dsreg || {}, got = {}, skipped = {}, ic = job.intune || intuneEvent();
    got.domain = typeof gd.domain === 'boolean' ? gd.domain : ds.domainJoined;
    got.entra = ds.azureAdJoined;
    got.intune = typeof gd.intune === 'boolean' ? gd.intune : ds.mdmEnrolled;
    if (ic && ic.entraJoined === true) got.entra = true;
    if (job.handoff && job.handoff.entraJoined === true) got.entra = true;
    if (ic && ic.checkIn === 'ok' && got.intune === undefined) got.intune = true;
    if (got.domain === undefined && job.events.some(function (e) { return e.data && e.data.domainJoin === 'applied'; })) got.domain = true;
    R.list.forEach(function (r) {
      if (r.st !== 'skip' || !r.plan) return;
      if (r.plan.type === 'provisioning-package') skipped.entra = skipped.intune = 1;
      if (/domain-join/.test(r.plan.type)) skipped.domain = 1;
    });
    var n = 0, known = 0, miss = [];
    want.forEach(function (k) { if (got[k] === true) n++; if (got[k] !== undefined) known++; if (got[k] === false) miss.push(NAMES[k]); });
    var names = want.map(function (k) { return NAMES[k] + (skipped[k] ? ' (skipped)' : ''); }).join(', ');
    // The page's own copy of the events has no details; the first answer from ServiceNow, a moment later, brings them.
    if (!synced && D.api && n !== want.length) return { v: 'Checking', c: '', d: names };
    if (n === want.length) return { v: want.length === 2 ? 'Both joined' : 'All ' + want.length + ' joined', c: 'ok', d: names };
    if (known) return { v: n + ' of ' + want.length + ' joined', c: 'warn', d: miss.length ? miss.join(' and ') + ' not yet' : names };
    if (want.every(function (k) { return skipped[k]; })) return { v: 'Skipped', c: '', d: 'Turned off for this job' };
    return { v: md === 'ready' ? 'Not reported' : md === 'stopped' ? 'Not reached' : 'Not yet', c: '', d: names };
  }
  function handKpi() {
    var h = job.handoff || null, fin = utc(job.finished), cmdb = h && h.cmdbAt ? utc(h.cmdbAt) : null, age = fin ? Date.now() - fin : 0;
    if (cmdb) return { v: 'In IntuneSync', c: 'ok', d: fin ? mins(fin, cmdb) + ' after Ready' : 'At ' + hm(cmdb) };
    if (fin && age > 7200000 && h) return { v: 'Not yet', c: 'bad', d: 'Not in IntuneSync ' + mins(fin, new Date()) + ' after Ready' };
    if (fin && age > 7200000) return { v: 'Not known', c: '', d: 'No hand-over check on record' };
    return { v: 'Waiting', c: '', d: 'Checked every 5 minutes for a day' };
  }
  function kpis(R, T, md) {
    var t = timing(), k = [], w = winKpi(R, md), j = joins(R, md);
    var K = function (key, v, d, c) {
      v = String(v || '');
      k.push('<div class="jb-kpi"><div class="k">' + esc(key) + '</div><div class="v' + (c ? ' v-' + c : '') + (v.length > 16 ? ' v-long' : '') + '" title="' + esc(v) + '">' + esc(v) + '</div>' +
        (d ? '<div class="d" title="' + esc(d) + '">' + esc(d) + '</div>' : '') + '</div>');
    };
    if (md === 'ready') {
      var waited = t.vpnMin + t.itMin + t.abMin, parts = [];
      K('Imaging time', t.imaging !== null ? minText(t.imaging) : t.took !== null ? minText(t.took) : 'Not known', waited >= 1 ? 'Start to Ready, waits left out' : 'Start to Ready');
      if (t.vpnMin >= 1) parts.push('VPN sign-in ' + minText(t.vpnMin));
      if (t.itMin - t.lostMin >= 1) parts.push('IT ' + minText(t.itMin - t.lostMin));
      if (t.lostMin >= 1) parts.push('no word from the device ' + minText(t.lostMin));
      if (t.abMin > 0) parts.push('Azure Boot test ' + minText(t.abMin));
      K('Waited', waited >= 1 ? minText(waited) : 'None', parts.length > 1 ? cap(parts.join(', ')) + ', not counted' : t.vpnMin >= 1 ? 'For the VPN sign-in, not counted' : t.lostMin >= 1 ? 'No word from the device, not counted' : t.itMin >= 1 ? 'For IT, not counted' : t.abMin > 0 ? 'Azure Boot test, not counted' : 'No waits');
      K('Windows', w.v, w.d);
      K('Joins', j.v, j.d, j.c);
      var h = handKpi();
      K('Hand-over', h.v, h.d, h.c);
    } else if (waitView()) {
      // (26) Imaged and waiting for a person: the imaging time counts as a finished image, the wait is shown apart.
      var wk = waitView();
      K('Imaging time', wk.took !== null ? minText(wk.took) : 'Not known', 'Done, counted as a finished image', 'ok');
      K(wk.cap ? 'Waited' : 'Waiting', minText(wk.waitMin), 'For the ' + wk.who + ', shown apart');
      K('Last word', wk.seen ? (wk.quiet ? dayStamp(wk.seen, true) : mins(wk.seen, new Date()) === 'under a minute' ? 'Just now' : mins(wk.seen, new Date()) + ' ago') : 'Not known',
        wk.quiet ? 'It may be off or asleep' : wk.tech ? 'On the dashboard setup screen' : 'On the connect screen');
      K(wk.cap ? 'Waited up to' : 'Waits until', wk.capAt ? dayStamp(wk.capAt) : '3 days', wk.cap ? 'Keep waiting, skip, or cancel' : 'Then it needs attention');
    } else if (atDevice() && job.cancelled.kind === 'before-wipe') {
      // (58h) The B key before s2: the tech changed the name or sequence. Not a failure, out of every figure.
      var cw = job.cancelled, cwa = utc(cw.at) || t.fin;
      K('Changed', 'At the device', 'Before the wipe' + (cwa ? ', at ' + hm(cwa) : ''));
      K('Device', 'Untouched', 'Nothing was erased');
      K('Imaging time', 'Not counted', 'Not a failure, and not counted against the model');
      K('Started', job.sourceLabel || 'Not known', t.st ? 'At ' + hm(t.st) : '');
    } else if (atDevice()) {
      var cx = job.cancelled, ca = utc(cx.at) || t.fin, erased = /erased/i.test(cx.message || '') && !/before the wipe/i.test(cx.message || '');
      K('Cancelled', 'At the device', ca ? 'At ' + hm(ca) : '', 'bad');
      K('Device', cx.screen === 'it' ? 'Stopped' : erased ? 'Erased' : 'Untouched', cx.screen === 'it' ? 'It had stopped for IT' : erased ? 'Windows was already erased' : 'Nothing was erased');
      K('Imaging time', 'Not counted', 'A job cancelled at the device counts no imaging time');
      K('Started', job.sourceLabel || 'Not known', t.st ? 'At ' + hm(t.st) : '');
    } else if (md === 'stopped') {
      var f = lastFailure(), r = f && f.step ? R.map[f.phase + '|' + f.step] : null, ft = f ? utc(f.received) : null, er = erasedRow(R);
      var inWin = R.list.some(function (x) { return x.phase === 'firstboot'; });
      K('Stopped at', r ? r.title : f ? 'A step' : 'Not known', [!er && !inWin ? 'Before the wipe' : '', t.st && ft ? minText((ft - t.st) / 60000) + ' in' : ''].filter(function (x) { return !!x; }).join(', '), 'bad');
      K('Device', inWin ? 'Windows installed' : er ? 'Erased' : 'Untouched', inWin ? 'It stopped in first boot' : er ? 'Drives erased at ' + clock(er.t0) : 'Nothing was erased');
      K('Windows', w.v, w.d);
      K('Joins', j.v, j.d, j.c);
      if (job.state === 'needs_attention') {
        var pending = job.control && job.control !== 'none', since = job.imaging && job.imaging.itSince ? utc(job.imaging.itSince) : ft;
        K('Waiting on', pending ? 'The device' : 'IT', pending ? 'You chose ' + job.control + '; it picks it up within seconds' : since ? 'Since ' + hm(since) + ', out of imaging time' : 'Out of imaging time');
      } else K('Ended', STATE_LABEL[job.state] || job.state, [t.fin ? 'At ' + hm(t.fin) : '', t.itMin >= 1 ? 'after ' + minText(t.itMin) + ' waiting for IT' : ''].filter(function (x) { return !!x; }).join(', '));
    } else {
      var cur = null, lastRow = null, done = DONE[job.state], started = !!t.st;
      R.list.forEach(function (x) { if (x.st === 'run') cur = x; if (x.tries) lastRow = x; });
      var ph = T && T.segs.length ? GROUP_NAME[T.segs[T.segs.length - 1].phase] : '';
      K('Progress', started || job.percent ? (job.percent || 0) + '%' : 'Not started', done ? STATE_LABEL[job.state] || job.state : ph || STATE_LABEL[job.state] || job.stateLabel);
      K(done ? 'Last step' : 'Now', cur ? cur.title : done ? (lastRow ? lastRow.title : 'None') : started ? 'Working' : 'Waiting for the device', job.lastMessage);
      var vt = t.imaging !== null ? t.imaging : t.took !== null ? t.took - t.itMin : null;
      K(t.imaging !== null ? 'Imaging time' : done ? 'Took' : 'Elapsed', vt !== null ? minText(vt) : 'Not started',
        started ? ['Started ' + hm(t.st), t.itMin >= 1 ? (t.itOpen ? 'waiting for IT ' + minText(t.itMin) + ' so far, left out' : 'IT waits left out') : '',
          t.vpnMin >= 1 ? (t.vpnLive ? 'waiting ' + minText(t.vpnMin) + ' so far for the VPN sign-in' : 'waited ' + minText(t.vpnMin) + ' for the VPN sign-in') : ''].filter(function (x) { return !!x; }).join(', ') : '');
      K('Windows', w.v, w.d);
    }
    put('jobKpis', k.join(''));
  }

  // ---------- The failure box (and the VPN wait) ----------
  function banner(R, md) {
    if (atDevice() && (job.cancelled.kind === 'before-wipe' || job.cancelled.kind === 'replaced')) {
      // (58h, 58g) A change of choice at the device: a plain note, never the failure box.
      var cw = job.cancelled, bw = cw.kind === 'before-wipe';
      put('jobBanner', '<section class="jb-fail jb-chg"><div class="x" aria-hidden="true">i</div><div class="jb-fx"><h3>' + (bw ? 'Changed at the device before the wipe' : 'Replaced at the device') + '</h3>' +
        '<p>' + esc(bw ? 'The technician went back to the menu before anything was erased, to pick a different name or task sequence.' : cap(cw.message || 'A new job was started on this device.').replace(/([^.])$/, '$1.')) + '</p>' +
        '<p class="jb-fix">' + esc((cw.at ? 'Changed ' + stamp(cw.at) + '. ' : '') + 'This is not a failure: it counts no imaging time and is left out of failure counts and model rates.') + '</p></div></section>');
      return;
    }
    if (atDevice()) {
      var cx = job.cancelled, ca = utc(cx.at) || utc(job.finished);
      put('jobBanner', '<section class="jb-fail"><div class="x" aria-hidden="true">!</div><div class="jb-fx"><h3>Cancelled at the device</h3>' +
        '<p>' + esc(cap(cx.message || 'The job was cancelled at the device.').replace(/([^.])$/, '$1.')) + '</p>' +
        '<p class="jb-fix">' + esc((ca ? 'Cancelled ' + stamp(cx.at || job.finished) + '. ' : '') + (job.startedBy ? job.startedBy.replace(/.$/, '') + '. ' : job.sourceLabel ? 'How it started: ' + job.sourceLabel + '. ' : '') +
        'Its serial and name are free for a new job, and no imaging time is counted.') + '</p></div></section>');
      return;
    }
    // (26) Imaged and waiting for a person: one headline, never the failure box. At the cap it needs attention.
    var wv = waitView();
    if (wv) {
      var h2, p1, p2 = '', sentW = job.control === 'skip';
      if (wv.cap) {
        h2 = wv.tech ? 'The dashboard setup has not been finished for 3 days.' : 'The user has not signed in for 3 days.';
        p1 = (wv.at ? 'Imaging finished on ' + dayStamp(wv.at) + '. ' : '') + (wv.tech ? 'Nobody has finished the dashboard setup on the device since' : 'Nobody has connected the VPN and signed in since') +
          (wv.seen ? ', and the device last answered on ' + dayStamp(wv.seen) + '.' : '.') +
          (wv.tech ? ' Pick the dashboard on the device and type its password, or skip the setup.' : ' Ask the user to turn it on and sign in, or have the office sign in for them.');
        p2 = 'Keep Waiting 3 More Days gives them 3 more days. It still counts as a finished image.';
      } else {
        h2 = (wv.took !== null ? 'Imaging done in ' + minText(wv.took) + '. ' : 'Imaging done. ') +
          (wv.tech ? 'Waiting for the tech to pick a dashboard and type its password on the device' : 'Waiting for the user to connect the VPN and sign in once') + (wv.at ? ' (since ' + dayStamp(wv.at, true) + ').' : '.');
        if (wv.quiet) p1 = 'No word from the device since ' + dayStamp(wv.seen, true) + '. It may be off or asleep, which is normal while it waits for the ' + wv.who + '.' + (wv.capAt ? ' The job stays open until ' + dayStamp(wv.capAt) + '.' : '');
        else if (wv.tech) p1 = 'The device shows the dashboard setup screen. Pick the ServiceNow dashboard there and type its password; the device then signs in by itself and opens the dashboard full screen.';
        else p1 = 'Nothing is wrong. The device is imaged, joined and on the connect screen. It finishes by itself when the user signs in. If the office signs in for them instead, use Skip the Sign-In.';
        if (!wv.quiet && wv.capAt) p2 = 'Off or asleep is normal while it waits. The job only asks for help if ' + (wv.tech ? 'the setup is not finished' : 'nobody signs in') + ' by ' + dayStamp(wv.capAt) + '.';
      }
      if (sentW) p2 = 'Skip sent. The device skips the ' + (wv.tech ? 'dashboard setup' : 'sign-in') + ' the next time it reports.';
      put('jobBanner', '<section class="jb-fail jb-wait' + (wv.cap ? ' jb-cap' : '') + '"><div class="x" aria-hidden="true">' + (wv.cap ? '!' : '&#8987;') + '</div><div class="jb-fx"><h3>' + esc(h2) + '</h3>' +
        '<p>' + esc(p1) + '</p>' + (p2 ? '<p class="nim-small">' + esc(p2) + '</p>' : '') + '</div></section>');
      return;
    }
    var w = vpnWait();
    if (w) {
      var sent = job.control === 'skip';
      put('jobBanner', '<div class="nim-banner"><div style="flex:1 1 360px"><h3>Waiting for the first VPN sign-in</h3><p>' + esc(w) + '</p>' +
        '<p class="nim-small" style="margin-top:6px">' + (sent ? 'Skip sent. The device goes to the sign-in screen at its next check, within a few seconds.' :
        'Skip the VPN sign-in: the device goes to the sign-in screen without a remembered company sign-in.') + '</p></div>' +
        '<div class="nim-row"><button class="btn btn-secondary" type="button" data-cmd="skip" data-vpn="1"' + (sent ? ' disabled' : '') + '>Skip the VPN Sign-In</button></div></div>');
      return;
    }
    if (job.state === 'scheduled' && job.showedCode) {
      var sc = utc(job.showedCode);
      put('jobBanner', '<div class="nim-msg warn"><b>' + esc(job.showedCodeText || 'The device booted, but this network is not a known office address yet, so it is waiting for a technician: enter your tech code on the device and pick the scheduled job.') + '</b> ' +
        esc('It last said hello' + (sc ? ' at ' + hm(sc) : '') + '; the timeline says why it could not start on its own. Scanning the code on its screen with the app also starts it. The choices made for this job carry over.') + '</div>');
      return;
    }
    var sk = stuckOf();
    if (sk) {
      put('jobBanner', '<section class="jb-fail"><div class="x" aria-hidden="true">!</div><div class="jb-fx"><h3>' + esc('Stuck in ' + sk.name + ' for ' + sk.minutes + ' minutes') + '</h3>' +
        '<p>' + esc('The device still reports, but this step has not moved. If it stays stuck, cancel the job and start it again; the log lines below show where it stopped.') + '</p>' +
        (sk.lines.length ? '<details class="jb-tail"><summary>' + esc('Last ' + sk.lines.length + ' log lines from the device') + '</summary><pre>' + esc(sk.lines.join(String.fromCharCode(10))) + '</pre></details>' : '<p class="nim-small">The device sent no log lines with it.</p>') +
        '</div></section>');
      return;
    }
    // (27a) Lost contact (the 5-minute check): no failure, the device went quiet. The gap is not imaging time.
    var lostAt = job.state === 'needs_attention' && job.imaging && job.imaging.lostSince ? utc(job.imaging.lostSince) : null;
    if (lostAt) {
      var lw = lastWord(), said = job.imaging.lostSaid || (lw ? String(lw.message || '').replace(/[\s.;:,]+$/, '') : ''), hint = job.imaging.lostHint || lostHintOf();
      put('jobBanner', '<div class="nim-banner"><div style="flex:1 1 360px"><h3>Lost Contact With the Device</h3><p>' +
        esc('No word from the device since ' + stamp(job.imaging.lostSince) + '. It may be off, restarting or off the network.' + (said ? ' Its last word: "' + said + '".' : '')) + '</p>' +
        (hint ? '<p style="margin-top:6px"><b>' + esc(hint) + '</b></p>' : '') +
        '<p class="nim-small" style="margin-top:6px">' + esc('The job carries on by itself when the device reports again, and this gap is not counted as imaging time. If the device was switched off on purpose, cancel the job.') + '</p></div></div>');
      return;
    }
    if (md !== 'stopped') { put('jobBanner', ''); return; }
    var nw = null;
    for (var ni = job.events.length - 1; ni >= 0 && !nw; ni--) if (job.events[ni].phase !== 'server' && job.events[ni].status === 'failed') nw = job.events[ni];
    var nd = nw && nw.phase === 'boot' && !nw.step && nw.data ? nw.data : null;
    if (nd && (nd.bootLoop === true || nd.setupBroken === true)) {
      var bLive = job.state === 'needs_attention', bPend = bLive && job.control && job.control !== 'none', dis = bPend ? ' disabled' : '';
      var bText = nd.bootLoop ? (nd.windowsRan === true ? 'Windows ran between the returns and came back each time. Its logs went up with the job\'s logs; read them before you choose.'
        : '') :
        'Windows\' own setup was cut off again after the boot image imaged this device again. Its logs went up with the job\'s logs.';
      var bFix = !bLive ? '' : nd.bootLoop ? 'Remove the USB drive or ISO from the device first. Retry and Skip both restart it into Windows, and the job carries on from there.'
        : 'Retry images the device again from the start. If it breaks a third time, check the disk and the power.';
      put('jobBanner', '<section class="jb-fail"><div class="x" aria-hidden="true">!</div><div class="jb-fx"><h3>' +
        (nd.bootLoop ? 'Boot Loop: The Device Keeps Starting the Boot Image' : 'Windows\' Own Setup Broke Again') + '</h3><p>' + esc(cleanMsg(nw.message).replace(/([^.!?])$/, '$1.')) + '</p>' + (bText ? '<p>' + esc(bText) + '</p>' : '') +
        (bFix ? '<p class="jb-fix">' + esc(bFix) + '</p>' : '') +
        (bPend ? '<p class="nim-small">You chose ' + esc(job.control) + '. The device picks it up at its next check, within a few seconds.</p>' : '') + '</div>' +
        (bLive ? '<div class="acts"><button class="btn btn-primary" type="button" data-cmd="retry"' + dis + '>Retry</button>' +
          (nd.bootLoop ? '<button class="btn btn-secondary" type="button" data-cmd="skip"' + dis + '>Skip</button>' : '') + '</div>' : '') + '</section>');
      return;
    }
    var live = job.state === 'needs_attention', f = lastFailure(), r = f && f.step ? R.map[f.phase + '|' + f.step] : null, fin = utc(job.finished);
    var what = r ? r.title : f ? 'A step' : 'The job';
    var pending = live && job.control && job.control !== 'none';
    var msg = cleanMsg(f && f.message ? f.message : job.lastMessage || 'The device stopped and is waiting for you.');
    // A computer name already in Active Directory (the check before the wipe): its own title, the OU path laid out as chips.
    var ad = /already exists in Active Directory \((CN=[^;)]*)(?:; ([^)]*))?\)/.exec(msg), title = what + ' failed', body = '<p>' + esc(msg) + '</p>', fix = '', dn = '';
    if (ad) {
      var parts = ad[1].split(','), cn = '', ous = [], dcs = [];
      parts.forEach(function (p) { var kv = p.split('='); if (kv[0] === 'CN') cn = kv[1]; else if (kv[0] === 'OU') ous.unshift(kv[1]); else if (kv[0] === 'DC') dcs.push(kv[1]); });
      title = cn + ' is already in Active Directory';
      var path = [dcs.join('.')].concat(ous).concat(['CN=' + cn]).filter(function (x) { return !!x; });
      body = '<p>The domain join would fail, so the job stopped. Nothing was erased.' + (ad[2] ? ' ' + esc(ad[2].charAt(0).toUpperCase() + ad[2].slice(1)) + '.' : '') + '</p>' +
        '<div class="jb-ad" aria-label="Where it is in Active Directory"><span class="jb-adl">Domain and OU:</span>' + path.map(function (x) { return '<span class="jb-chip">' + esc(x) + '</span>'; }).join('<span aria-hidden="true">&#8250;</span>') + '</div>';
      fix = live ? 'Remove this computer from Active Directory, then press Retry.' : '';
      // (28d) A domain controller, a server or an object that is not a computer is never reused.
      var refused = /Nimbus never reuses those/.test(msg) ? (/domain controller or a server/.test(msg) ? 'a domain controller or a server' : 'not a computer account') : '';
      if (refused) {
        body = body.replace('</p>', ' This name belongs to ' + refused + ' in Active Directory, and Nimbus never reuses those.</p>');
        fix = live ? 'Rename or remove that object in Active Directory, then press Retry.' : '';
      }
      dn = ad[1];
    } else if (live) fix = 'The device waits on the Nimbus screen, and sign-in stays locked until you choose. Retry runs the step again; Skip This Step moves past it.';
    if (!live) fix = (job.state === 'rolled_back' ? 'The job was rolled back' : 'The job was cancelled') + (fin ? ' at ' + hm(fin) : '') + '.';
    put('jobBanner', '<section class="jb-fail"><div class="x" aria-hidden="true">!</div><div class="jb-fx"><h3>' + esc(title) + '</h3>' + body + (fix ? '<p class="jb-fix">' + esc(fix) + '</p>' : '') +
      (pending ? '<p class="nim-small">You chose ' + esc(job.control) + '. The device picks it up at its next check, within a few seconds.</p>' : '') + '</div>' +
      (live || dn ? '<div class="acts">' + (live ? '<button class="btn btn-primary" type="button" data-cmd="retry"' + (pending ? ' disabled' : '') + '>Retry</button>' : '') +
        (dn ? '<button class="btn btn-secondary" type="button" data-dn="' + esc(dn) + '">Copy the AD Path</button>' : '') + '</div>' : '') + '</section>');
  }

  // ---------- Where the time went: one strip to scale (no text inside), the clock ticks, then one line of the phases ----------
  var SEG_TIP = '';
  function strip(R, T, md) {
    if (!T) {
      put('jobTimeSub', '');
      put('jobStrip', '<div class="nim-empty">Nothing to show yet: the device has not started this job.</div>');
      return;
    }
    var parts = [];
    T.segs.forEach(function (s) {
      var p = parts[parts.length - 1];
      if (p && p.kind === s.kind && p.key === s.key || p && p.kind === s.kind && s.kind !== 'stop' && s.kind !== 'wait') p.b = s.b;
      else parts.push({ a: s.a, b: s.b, kind: s.kind, key: s.key });
    });
    // A wait longer than the imaging itself is drawn as long as the imaging, so the phases stay readable.
    var cap = Math.max(T.imaging, 60), capped = false, total = 0, sums = [], sumAt = {};
    var cells = parts.map(function (p) {
      var secs = (p.b - p.a) / 1000, w = secs, wait = p.kind === 'wait' || p.kind === 'vpn' || p.kind === 'lost';
      if (wait && secs > cap) { w = cap; capped = true; }
      total += w;
      var row = R.map[p.key], name = p.kind === 'stop' && row ? row.title + ' stopped' : KIND[p.kind][0];
      // The line under the strip: one entry per phase, its time added up, in the order it first ran.
      var sk = p.kind === 'stop' ? 'stop|' + name : p.kind;
      if (sumAt[sk] === undefined) { sumAt[sk] = sums.length; sums.push({ name: name, cls: KIND[p.kind][1], secs: 0, wait: wait }); }
      sums[sumAt[sk]].secs += secs;
      var title = name + ', ' + short(secs) + ', ' + clock(new Date(p.a)) + ' to ' + clock(new Date(p.b)) + (wait ? ', not imaging time' : '') + (wait && w < secs ? ' (drawn shorter)' : '');
      return '<div class="jb-seg ' + KIND[p.kind][1] + '" style="flex-grow:' + Math.max(w, 1).toFixed(1) + '" title="' + esc(title) + '" data-tip="' + esc(title) + '"></div>';
    });
    var left = [];
    if (md !== 'ready') [['boot', 'boot image'], ['engine', 'Windows'], ['firstboot', 'first boot'], ['ready', 'ready check']].forEach(function (x) { if (T.reach < ORDER[x[0]]) left.push(x[1]); });
    if (left.length) {
      var lt = (md === 'run' && !DONE[job.state] ? 'Still to come: ' : 'Not run: ') + left.join(', ');
      cells.push('<div class="jb-seg kn" style="flex-grow:' + Math.max(total * 0.35, 1).toFixed(1) + '" title="' + esc(lt) + '" data-tip="' + esc(lt) + '"></div>');
    }
    var firstOf = function (kind) { for (var i = 0; i < parts.length; i++) if (parts[i].kind === kind) return parts[i]; return null; };
    var lastOf = function (kind) { for (var i = parts.length - 1; i >= 0; i--) if (parts[i].kind === kind) return parts[i]; return null; };
    var ticks = [[T.t0, 'Start']], e1 = firstOf('engine'), f1 = firstOf('firstboot'), v1 = firstOf('vpn'), x1 = lastOf('stop');
    if (e1 && firstOf('boot')) ticks.push([e1.a, 'Boot image done']);
    if (f1) ticks.push([f1.a, 'Windows on disk']);
    if (v1 && (v1.b < T.end - 1000 || DONE[job.state])) ticks.push([v1.b, 'VPN sign-in done']);
    var l1 = firstOf('lost');
    if (l1) ticks.push([l1.a, 'Last word from the device']);
    if (x1 && md === 'stopped') ticks.push([x1.b, (R.map[x1.key] ? R.map[x1.key].title : 'Step') + ' stopped']);
    ticks.push([T.end, md === 'ready' ? 'Ready' : job.state === 'cancelled' ? 'Cancelled' : job.state === 'rolled_back' ? 'Rolled back' : 'Now']);
    ticks.sort(function (a, b) { return a[0] - b[0]; });
    var leg = sums.map(function (x) {
      return '<span><i class="' + x.cls + '"></i>' + esc(x.name) + ' <b>' + esc(short(x.secs)) + '</b>' + (x.wait ? ' <em>(not imaging time)</em>' : '') + '</span>';
    });
    if (left.length) leg.push('<span><i class="kn"></i>' + esc(md === 'run' && !DONE[job.state] ? 'Still to come: ' : 'Not run: ') + esc(left.join(', ')) + '</span>');
    var imgMin = T.imaging / 60, sub;
    var tm = timing();
    var sw = waitView();
    if (atDevice()) sub = 'Cancelled at the device, so no imaging time is counted for this job';
    else if (sw) sub = 'Imaging ' + minText(sw.took !== null ? sw.took : imgMin) + ', then ' + minText(sw.waitMin) + ' waiting for the ' + sw.who + (sw.cap ? '' : ' so far') + '. Only the imaging time counts toward speed';
    else if (md === 'ready' && tm.vpnMin >= 1) sub = 'Imaging ' + minText(tm.imaging !== null ? tm.imaging : imgMin) + ', then ' + minText(tm.vpnMin) + ' waiting for the user\'s VPN sign-in';
    else if (md === 'ready') sub = minText((T.end - T.t0) / 60000) + ' on the clock, ' + minText(tm.imaging !== null ? tm.imaging : imgMin) + ' of imaging';
    else if (md === 'stopped') sub = minText(imgMin) + ' of imaging, then waiting for IT' + (job.state === 'needs_attention' ? '' : ' until the job ended');
    else sub = minText(imgMin) + ' of imaging' + (DONE[job.state] ? '' : ' so far') + (T.waits >= 60 ? ', plus ' + minText(T.waits / 60) + ' waiting' : '');
    if (!atDevice() && tm.lostMin >= 1) sub += (tm.lostOpen ? '. No word from the device for ' + minText(tm.lostMin) + ', not counted' : '. ' + minText(tm.lostMin) + ' with no word from the device, not counted');
    put('jobTimeSub', sub + (capped ? '. Long waits are drawn shorter' : ''));
    put('jobStrip', '<div class="jb-strip" role="img" aria-label="' + esc('Phases to scale: ' + parts.map(function (p) { return KIND[p.kind][0] + ' ' + short((p.b - p.a) / 1000); }).join(', ')) + '">' + cells.join('') + '</div>' +
      '<div class="jb-ticks">' + ticks.map(function (x) { return '<span>' + esc(clock(new Date(x[0])) + ' ' + x[1]) + '</span>'; }).join('') + '</div>' +
      '<div class="jb-segtip" id="jobSegTip" aria-live="polite">' + esc(SEG_TIP) + '</div>' +
      '<div class="jb-legend">' + leg.join('') + '</div>');
  }

  // ---------- Steps: every step by phase, its result in one line, its time to scale; a row opens to its details ----------
  var OPEN = {}, NOTES = false;
  try { NOTES = window.localStorage.getItem('nimJobNotes') === '1'; } catch (e) { NOTES = false; }
  // The details a step reported (its data), in a tech's words. Keys not listed show as plain words; noise and secrets stay out.
  var FACT = {
    downloadMBps: ['Speed', function (v) { return v + ' MB/s'; }], downloadSeconds: ['Download time', function (v) { return dur(v); }], streams: ['Streams at once'],
    route: ['Route', function (v) { return v === 'direct' ? 'Direct (no proxy)' : v === 'system' ? 'The system proxy' : v; }],
    resumedFrom: ['Resumed', function (v) { return v ? 'Yes, from ' + (v / 1073741824).toFixed(1) + ' GB' : 'No, a fresh download'; }],
    imageName: ['Image'], index: ['Image index'], pieces: ['Pieces'], checkSeconds: ['Hash check', function (v) { return dur(v); }],
    manufacturer: ['Maker'], model: ['Model'], biosVersion: ['BIOS'], memoryGB: ['Memory', function (v) { return v + ' GB'; }], firmware: ['Firmware'],
    secureBoot: ['Secure Boot', function (v) { return v ? 'On' : 'Off'; }],
    tpm: ['TPM', function (v) { return v && v.present ? (v.spec || 'Present') + (v.enabled ? ', on' : ', off') : 'None'; }],
    disks: ['Drives', function (v) { return [].concat(v).map(function (d) { return [d.model, d.sizeGB ? d.sizeGB + ' GB' : '', d.bus, d.media && d.media !== 'Unspecified' ? d.media : ''].filter(function (x) { return !!x; }).join(', '); }).join('; '); }],
    fetchedAhead: ['Fetched ahead', function (v) { return v ? 'Yes, in the boot image' : 'No'; }],
    adapters: ['Network', function (v) { return [].concat(v).map(function (a) { return a.name + (a.linkMbps ? ' (' + a.linkMbps + ' Mbit/s)' : ''); }).join('; '); }],
    nicDriver: ['Network driver', function (v) { return [v.before, v.result].filter(function (x) { return !!x; }).join(', '); }],
    tuning: ['Tuning', function (v) { return [v.autoTuning ? 'TCP auto-tuning ' + v.autoTuning : '', v.powerPlan ? 'power plan ' + v.powerPlan : ''].filter(function (x) { return !!x; }).join(', '); }],
    unpackSeconds: ['Unpacked in', function (v) { return dur(v); }], unpackedWith: ['Unpacked with'], addSeconds: ['Added in', function (v) { return dur(v); }],
    bootDrivers: ['Boot image drivers'], late: ['Found later in Windows'], removed: ['Removed', function (v) { return [].concat(v).join(', '); }], count: ['Settings'],
    domain: ['Domain'], domainName: ['Domain'], joinAt: ['Joins', function (v) { return v === 'first-boot' ? 'At first boot' : v; }], proof: ['Proof'], exitCode: ['Exit code'],
    account: ['Account'], administrator: ['In Administrators', function (v) { return v ? 'Yes' : 'No'; }], fingerprint: ['Fingerprint'], tenant: ['Tenant'], computerName: ['Computer name'],
    dsreg: ['Joined', function (v) { return [v.domainJoined ? 'Domain' : '', v.azureAdJoined ? 'Microsoft Entra' : '', v.mdmEnrolled ? 'Intune' : ''].filter(function (x) { return !!x; }).join(', ') || 'None'; }],
    azureBoot: ['Azure Boot', function (v) { return v === 'ready' ? 'Ready' : v === 'blocked' ? 'Blocked' : 'Not fully checked'; }], azureBootEntry: ['Azure Boot entry'],
    azureBootPosition: ['Place in the boot order'], azureBootWhy: ['Azure Boot details'],
    entraDeviceId: ['Microsoft Entra device'], intuneDeviceId: ['Intune device'], engineVersion: ['Engine'], attempt: ['Try']
  };
  var NOFACT = { when: 1, atMs: 1, rowId: 1, row: 1, release: 1, testRow: 1, passwordChecked: 1, mdmServer: 1, enrolledBy: 1, domainCheck: 1, error: 1,
    retryInSeconds: 1, matched: 1, total: 1, serial: 1, transferSeconds: 1, firstSignIn: 1, text: 1, intuneSynced: 1, minutesAfterReady: 1 };
  var GATE_KEYS = { windows: 1, name: 1, intune: 1, domain: 1 };
  function factsOf(r) {
    var d = r.data, out = [];
    var sz = r.plan && r.plan.type === 'windows-apply' && r.end ? /([\d.]+ GB) download/.exec(r.end.message || '') : null;
    if (sz) out.push(['Downloaded', sz[1]]);
    if (typeof d.matched === 'number' && typeof d.total === 'number') out.push(['Files matched', d.matched + ' of ' + d.total]);
    Object.keys(d).forEach(function (k) {
      var v = d[k];
      if (NOFACT[k] || v === null || v === undefined || v === '' || v === '***' || (GATE_KEYS[k] && typeof v === 'boolean')) return;
      var f = FACT[k], txt = '';
      try {
        if (f) txt = f[1] ? f[1](v) : String(v);
        else if (typeof v === 'boolean') txt = v ? 'Yes' : 'No';
        else if (typeof v === 'number' && /Seconds$/.test(k)) { txt = dur(v); k = k.replace(/Seconds$/, '') + ' time'; }
        else if (typeof v === 'string' || typeof v === 'number') txt = String(v);
        else if (Array.isArray(v) && v.length && v.every(function (x) { return typeof x !== 'object'; })) txt = v.slice(0, 20).join(', ') + (v.length > 20 ? ' and ' + (v.length - 20) + ' more' : '');
      } catch (e) { txt = ''; }
      if (!txt) return;
      var label = f ? f[0] : k.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
      out.push([label.charAt(0).toUpperCase() + label.slice(1), txt]);
    });
    return out;
  }
  function more(r) {
    var p = [], lines = [];
    if (r.t0) p.push(['Started', hms(r.t0)]);
    if (r.t1) p.push([r.st === 'bad' ? 'Stopped' : r.st === 'skip' ? 'Skipped' : 'Finished', hms(r.t1)]);
    else if (!r.t0 && r.last) p.push(['Reported', hms(utc(r.last.received))]);
    if (r.secs !== null && r.t1) p.push(['Took', dur(r.secs)]);
    if (r.tries > 1) p.push(['Tries', String(r.tries)]);
    p = p.concat(factsOf(r));
    if (r.msg) lines.push(['Result', r.msg]);
    if (r.plan && /domain-join/.test(r.plan.type)) {
      var A = adEvents();
      if (A.check) lines.push(['Active Directory check', A.check]);
      A.tidy.forEach(function (t) { lines.push(['Reused computer account', t]); });
    }
    (r.st === 'bad' ? r.fails.slice(0, -1) : r.fails).forEach(function (f) { lines.push(['An earlier try failed at ' + clock(utc(f.received)), cleanMsg(f.message)]); });
    r.infos.forEach(function (n) { lines.push([hms(utc(n.received)), n.message]); });
    return '<dl class="jb-more">' + p.map(function (x) { return '<div><dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('') +
      lines.map(function (x) { return '<div class="w"><dt>' + esc(x[0]) + '</dt><dd class="jb-txt">' + esc(x[1]) + '</dd></div>'; }).join('') + '</dl>';
  }
  function stepRow(r, max, failKey, T) {
    var open = OPEN[r.key] !== undefined ? OPEN[r.key] : r.st === 'bad' && r.key === failKey, chips = [];
    if (r.tries > 1) chips.push('<span class="jb-chip c-warn">' + ordinal(r.tries) + ' try</span>');
    if (r.st === 'skip') chips.push('<span class="jb-chip">' + (r.data && r.data.skippedBy === 'it' ? 'Skipped by IT' : 'Skipped') + '</span>');
    if (r.st === 'bad') chips.push('<span class="jb-chip c-bad">' + (job.state === 'needs_attention' && r.key === failKey ? 'Stopped' : 'Failed') + '</span>');
    if (r.st === 'run') chips.push('<span class="jb-chip c-info">' + (r.prog && typeof r.prog.percent === 'number' ? r.prog.percent + '%' : 'Running') + '</span>');
    if (r.st === 'gone') chips.push('<span class="jb-chip">No finish reported</span>');
    if (r.plan && /domain-join/.test(r.plan.type) && adEvents().tidy.some(function (t) { return /lacks the right/.test(t); })) chips.push('<span class="jb-chip c-warn">Join account lacks rights</span>');
    var w = T && T.waitByKey[r.key] >= 60 ? T.waitByKey[r.key] : 0;
    if (w) chips.push('<span class="jb-chip">Waited ' + esc(short(w)) + '</span>');
    var blr = r.plan ? bitlocker() : null;
    if (blr && blr.step === r.plan.id) {
      if (blr.warning) chips.push('<span class="jb-chip c-warn" title="' + esc(blr.warning) + '">BitLocker warning</span>');
      if (typeof blr.percent === 'number') chips.push('<span class="jb-chip' + (blr.percent >= 100 ? '' : ' c-info') + '">' + blr.percent + '% encrypted</span>');
    }
    var bar = r.secs !== null && r.st !== 'skip' ? '<span class="b" title="Time this step took, against the longest step"><i class="' + (r.st === 'bad' ? 'kx' : KIND[r.group][1]) + '" style="width:' + (max ? Math.max(1, r.secs * 100 / max) : 0).toFixed(1) + '%"></i></span><span>' + esc(short(r.secs)) + '</span>' : '';
    // (58b) A step with pictures from the device shows a small camera mark and how many are in the Screen panel.
    var sc = shotCount(r.id), cam = sc ? '<span class="jb-cam" title="' + sc + (sc === 1 ? ' picture' : ' pictures') + ' in Screen">' + SVG_CAM + sc + '</span>' : '';
    return '<div class="jb-st st-' + r.st + (open ? ' open' : '') + '"><button type="button" class="jb-sth" data-key="' + esc(r.key) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
      '<span class="jb-dot d-' + r.st + '" aria-hidden="true">' + GLYPH[r.st] + '</span><span class="jb-stx"><span class="jb-stn">' + esc(r.title) + cam + chips.join('') + '</span>' +
      (r.msg ? '<span class="jb-stm" title="' + esc(r.msg) + '">' + esc(r.msg) + '</span>' : '') + '</span><span class="jb-dur">' + bar + '</span></button>' + (open ? more(r) : '') + '</div>';
  }
  function noteRow(n) {
    var e = n.e, bad = e.status === 'failed' || e.status === 'cancelled';
    return '<div class="jb-nt"><span class="jb-dot d-' + (bad ? 'bad' : 'info') + '" aria-hidden="true">' + (bad ? '!' : 'i') + '</span><span class="jb-ntx">' + esc(e.message) + '</span><span class="tm">' + esc(hms(n.t)) + '</span></div>';
  }
  function notRunRow(list, md) {
    var names = list.map(function (s) { return s.name || s.id; });
    var text = names.length > 4 ? names.slice(0, 3).join(', ') + ' and ' + (names.length - 3) + ' more' : names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
    return '<div class="jb-st st-not"><div class="jb-sth jb-static" title="' + esc(names.join(', ')) + '"><span class="jb-dot d-no" aria-hidden="true"></span><span class="jb-stx"><span class="jb-stn">' + esc(text) + '</span>' +
      '<span class="jb-stm">' + (md === 'run' && !DONE[job.state] ? 'Still to come.' : md === 'ready' ? 'Not reported by the device.' : 'Not run.') + '</span></span><span class="jb-dur"></span></div></div>';
  }
  function steps(R, T, md) {
    var live = !DONE[job.state] && job.state !== 'needs_attention', max = 0, lf = lastFailure(), failKey = lf && lf.step ? lf.phase + '|' + lf.step : '';
    var by = {}, out = [], cur = 'prepare', n = { ok: 0, bad: 0, skip: 0, retried: 0, notrun: R.notrun.engine.length + R.notrun.firstboot.length };
    GROUPS.forEach(function (g) { by[g] = []; });
    R.list.forEach(function (r) {
      if (r.secs > max) max = r.secs;
      if (r.st === 'ok') n.ok++; else if (r.st === 'bad') n.bad++; else if (r.st === 'skip') n.skip++;
      if (r.tries > 1) n.retried++;
    });
    R.list.forEach(function (r) { by[r.group].push({ i: r.i, html: stepRow(r, max, failKey, T) }); cur = r.group; });
    if (NOTES) R.notes.forEach(function (x) { by[phaseAt(T, x.t)].push({ i: x.i, html: noteRow(x) }); });
    if (!job.events.length) out.push('<div class="jb-nt"><span class="jb-dot d-no" aria-hidden="true"></span><span class="jb-ntx">Nothing reported yet.</span></div>');
    GROUPS.forEach(function (g) {
      var items = by[g].sort(function (a, b) { return a.i - b.i; }), nr = R.notrun[g] || [], rows = R.list.filter(function (r) { return r.group === g; });
      var showLive = live && g === cur && job.events.length;
      if (!items.length && !nr.length && !showLive) return;
      var secs = T ? T.byGroup[g] || 0 : 0, wait = T ? T.waitByGroup[g] || 0 : 0, bits = [];
      if (rows.length) bits.push(rows.length + (rows.length === 1 ? ' step' : ' steps'));
      var sk = rows.filter(function (r) { return r.st === 'skip'; }).length, fl = rows.filter(function (r) { return r.st === 'bad'; }).length;
      if (sk) bits.push(sk + ' skipped');
      if (fl) bits.push(fl + ' failed');
      if (secs >= 1) bits.push(short(secs));
      if (wait >= 60) bits.push('plus ' + short(wait) + ' waiting');
      if (!rows.length && nr.length) bits.push(md === 'run' && !DONE[job.state] ? 'still to come' : md === 'ready' ? 'not reported' : 'not run');
      out.push('<div class="jb-ph"><i class="' + KIND[g][1] + '" aria-hidden="true"></i>' + esc(GROUP_NAME[g]) + '<span class="t">' + esc(bits.join(', ')) + '</span></div>');
      out.push(items.map(function (x) { return x.html; }).join(''));
      if (showLive) out.push('<div class="jb-nt"><span class="jb-dot d-no" aria-hidden="true"></span><span class="jb-ntx">Working on the next step</span></div>');
      if (nr.length) out.push(notRunRow(nr, md));
    });
    if (live && !job.events.length) out.push('<div class="jb-nt"><span class="jb-dot d-no" aria-hidden="true"></span><span class="jb-ntx">' + (job.state === 'scheduled' ? 'Waiting for the device to start' : 'Working on the next step') + '</span></div>');
    put('jobStepsSub', md === 'stopped' ? n.ok + ' ran, ' + n.bad + ' stopped, ' + n.notrun + ' not run' :
      [n.ok + ' ran', n.skip ? n.skip + ' skipped' : '', n.retried ? n.retried + ' retried' : '', n.bad ? n.bad + ' failed' : '', n.notrun && md === 'run' && !DONE[job.state] ? n.notrun + ' to come' : ''].filter(function (x) { return !!x; }).join(', '));
    put('jobSteps', out.join(''));
    var nb = $('jobNotesBtn');
    if (nb) { nb.textContent = NOTES ? 'Hide Notes' : 'Show Notes Too'; nb.setAttribute('aria-pressed', NOTES ? 'true' : 'false'); }
  }

  // ---------- Side column: Ready Check, After Ready, Device, Owner and Request ----------
  // The plan's own ready check list when it has one; else the checks the ready check step reports (Windows, name, joins).
  function gateCard(R, md) {
    var list = job.gate || [], st = {}, tm = {}, items = [], g = gateRow(R), gd = g ? g.data : {}, hasGate = (job.steps || []).some(function (s) { return s.type === 'gate'; });
    var typeTime = function (type, phase) { var t = null; R.list.forEach(function (r) { if (r.plan && r.plan.type === type && r.st === 'ok' && (!phase || r.phase === phase)) t = r.t1; }); return t; };
    if (list.length) {
      items = list;
      job.events.forEach(function (e) {
        var s = e.step ? stepOf(e.step) : null, key = s ? (typeof s.gate === 'string' ? s.gate : KEY_OF[s.type]) : null, t = utc(e.received);
        if (!key) return;
        if (e.status === 'failed') { st[key] = 'bad'; tm[key] = t; }
        else if (e.status === 'succeeded' || e.status === 'skipped') { if (st[key] !== 'bad') { st[key] = 'ok'; tm[key] = t; } }
        else if (e.status === 'started' || e.status === 'progress') { if (st[key] !== 'ok') st[key] = 'run'; }
      });
      if (md === 'ready') list.forEach(function (x) { if (!st[x.key]) st[x.key] = 'ok'; });
    } else if (hasGate || gd.windows !== undefined) {
      var ds = gd.dsreg || {}, dj = null;
      job.events.forEach(function (e) { if (e.data && e.data.domainJoin === 'applied') dj = utc(e.received); });
      items = [{ key: 'windows', text: 'Windows installed' }, { key: 'name', text: 'Device name' }];
      if (job.finish === 'hybrid' || typeof gd.domain === 'boolean') items.push({ key: 'domain', text: 'Joined to the domain' });
      items.push({ key: 'entra', text: 'Microsoft Entra join' }, { key: 'intune', text: 'Intune enrollment' });
      var val = { windows: gd.windows, name: gd.name, domain: typeof gd.domain === 'boolean' ? gd.domain : ds.domainJoined, entra: ds.azureAdJoined, intune: typeof gd.intune === 'boolean' ? gd.intune : ds.mdmEnrolled };
      var hj = job.handoff && job.handoff.entraJoined === true ? job.handoff : null;
      if (hj) { val.entra = true; items.forEach(function (x) { if (x.key === 'entra') x.detail = 'Joined after Ready' + (hj.joinType ? ' (' + hj.joinType.toLowerCase() + ')' : '') + ', checked by ServiceNow'; }); }
      var when = { windows: typeTime('windows-apply'), name: typeTime('unattend'), domain: dj, entra: hj && hj.entraAt ? utc(hj.entraAt) : typeTime('provisioning-package', 'firstboot'), intune: typeTime('provisioning-package', 'firstboot') };
      items.forEach(function (x) {
        var v = val[x.key];
        if (v === true || (v === undefined && g && g.st === 'ok') || (v === undefined && md === 'ready')) { st[x.key] = 'ok'; tm[x.key] = when[x.key] || (g && g.t1); }
        else if (v === false) st[x.key] = g && g.st === 'bad' ? 'bad' : 'warn';
        else if (g && g.st === 'run') st[x.key] = 'run';
        else if (g && g.st === 'bad') st[x.key] = 'bad';
      });
    } else {
      put('jobGateSub', '');
      put('jobGate', '<div class="jb-chk"><span class="jb-dot d-info" aria-hidden="true">i</span><span>This task sequence has no ready check.</span><span class="w"></span></div>');
      return;
    }
    var tidy = adEvents().tidy;
    if (tidy.length) items.forEach(function (x) { if (x.key === 'domain' && !x.detail) x.detail = tidy[tidy.length - 1]; });
    var passed = 0, any = 0;
    var html = items.map(function (x) {
      var s = st[x.key] || 'no';
      if (s === 'ok') passed++;
      if (st[x.key]) any++;
      var d = s === 'bad' ? (job.state === 'needs_attention' ? 'Waiting for you: retry or skip' : 'Failed') : s === 'warn' ? 'Not yet at Ready; see After Ready' : x.detail;
      return '<div class="jb-chk"><span class="jb-dot d-' + s + '" aria-hidden="true">' + GLYPH[s] + '</span><span>' + esc(x.text) + (d ? '<span class="d">' + esc(d) + '</span>' : '') + '</span><span class="w">' + esc(tm[x.key] ? clock(tm[x.key]) : '') + '</span></div>';
    }).join('');
    put('jobGateSub', passed === items.length ? 'All ' + items.length + ' passed' : md === 'stopped' && !any ? 'Not reached' : passed + ' of ' + items.length + ' passed' + (md === 'run' && !DONE[job.state] ? ' so far' : ''));
    // (7) Azure Boot is reported by the ready check but never holds Ready, so it is not counted above.
    var ab = azureBootRow(gd);
    if (ab) html += '<div class="jb-chk"><span class="jb-dot d-' + ab[0] + '" aria-hidden="true">' + GLYPH[ab[0]] + '</span><span>' + esc(ab[1]) + '<span class="d">' + esc(ab[2]) + '</span></span><span class="w"></span></div>';
    put('jobGate', html);
  }
  // (29b, 31a) The Azure Boot test's result as an After Ready row, or null. The test runs at the end of the boot image phase, so
  // its result can show before Ready too (after() then shows it alone, as Azure Boot Test).
  function abRow() {
    var abt = job.azureBootTest;
    if (abt && abt.state === 'proven') return ['ok', 'Azure Boot proven for this model', 'This device started Nimbus from Azure Boot' + (abt.proof && typeof abt.proof.seconds === 'number' ? ' in ' + abt.proof.seconds + ' seconds' : '') + ' (loader ' + abt.loader + '). The test' + (abt.minutes ? ' took ' + minText(abt.minutes) + ', not counted as imaging time' : ' is not counted as imaging time') + '. Other devices of this model are not tested again.'];
    if (abt && (abt.state === 'failed' || abt.state === 'testing' || abt.state === 'planned') && abt.endedAt) return ['warn', '<b>Azure Boot test failed for this model.</b> A remote reimage of it needs a USB stick until it passes.',
      (AB_STAGE[abt.stage || ''] || 'Last stage seen: ' + abt.stage + '.') + (abt.errno ? ' The loader reported error ' + abt.errno + '.' : '') + ' An admin can press Retry on Insights, Azure Boot by Model.'];
    if (abt && abt.state === 'skipped') return ['info', 'Azure Boot test skipped on this device', (abt.why || 'The device could not run the test.') + ' This counts as neither a pass nor a fail, so the next device of this model is tested instead.'];
    return null;
  }
  // (55b) BIOS settings the BIOS refused, or a BIOS step that could not apply them (engine 0.14.22): the step succeeded and imaging
  // carried on, so this is a plain follow-up for IT, never Needs Attention. From the job's facts, else from the step's event.
  function biosRow() {
    var fb = job.bios && job.bios.text ? job.bios : null;
    if (!fb) {
      for (var i = job.events.length - 1; i >= 0 && !fb; i--) {
        var d = job.events[i].data;
        if (!d || typeof d !== 'object' || d.carriedOn !== true || !(d.notApplied === true || (d.refused && d.refused.length))) continue;
        var names = (d.refused || []).map(function (x) { var t = String(x || ''), p = t.indexOf(' ('); return (p > 0 ? t.slice(0, p) : t).trim(); }).filter(function (x) { return !!x; });
        var err = String(d.error || '').trim().replace(/[ .]+$/, '');
        fb = { text: names.length ? 'BIOS: left as ' + (names.length === 1 ? 'it was' : 'they were') + ': ' + names.join(', ') + '. IT can set ' + (names.length === 1 ? 'it' : 'them') + ' in the BIOS.' :
          'BIOS settings were not applied' + (err ? ': ' + err : '') + '. IT can set them in the BIOS.' };
      }
    }
    if (fb && fb.resolved) return ['ok', fb.text, resolvedText(fb.resolved, 'applied every BIOS setting on this device')];
    return fb ? ['info', fb.text, 'The BIOS step finished and imaging carried on. BIOS settings never stop a job.'] : null;
  }
  // (75b) A follow-up a later job on the same device proved gone: "Resolved automatically: IMG0001440 applied ... on Dec 2 (engine 0.14.35)."
  function resolvedText(r, what) {
    var at = utc(r.at), months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return 'Resolved automatically: ' + r.by + ' ' + what + (at ? ' on ' + months[at.getMonth()] + ' ' + at.getDate() : '') + (r.engine ? ' (engine ' + r.engine + ')' : '') + '.';
  }
  // (58i) Worn parts from the device health check after Ready: a follow-up for IT, never attention.
  function healthRow() {
    var hw = job.health && job.health.warnings && job.health.warnings.length ? job.health.warnings : null;
    if (hw && job.health.resolved) return ['ok', 'Device health: ' + hw.join(' '), resolvedText(job.health.resolved, 'checked this device again and no longer reports it')];
    return hw ? ['info', 'Device health: ' + hw.join(' '), 'The device checked its disks and battery after Ready. Worn parts never stop a job.'] : null;
  }
  // (58b) The Screen panel (approved mockup nimbus-screen-panel.html): the device's screenshots, newest first. The newest shows
  // large with its caption, the older ones as thumbnails, and any of them opens the full-size viewer. Pictures load from the job's
  // attachments with the signed-in user's rights. SCR.dim and SCR.bad remember each picture's size and failed loads; SCR.retry
  // loads one again; SCR.vw is the attachment open in the viewer.
  var SCREEN_WHY = { attention: 'Stopped for IT', stuck: 'Stuck', restart: 'Before restarting itself' };
  var SCR = { dim: {}, bad: {}, retry: {}, vw: null, actual: false, from: '' };
  var SVG_CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  var SVG_ZOOM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
  var SVG_PREV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
  var SVG_NEXT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  function shots() { return job.screens && job.screens.length ? job.screens : []; }
  function shotOrig(x) { return 'sys_attachment.do?sys_id=' + encodeURIComponent(x.id); }
  function shotUrl(x) { return shotOrig(x) + (SCR.retry[x.id] ? '&nimtry=' + SCR.retry[x.id] : ''); }
  function shotNum(step) { var m = /^s([0-9]+[a-z]?)$/.exec(step || ''); return m ? m[1] : ''; }
  // "Step 9, BIOS settings" from the plan's step name.
  function shotStep(x) {
    if (!x.step) return 'No step';
    var st = stepOf(x.step), num = shotNum(x.step);
    return (num ? 'Step ' + num : 'Step ' + x.step) + (st && st.name ? ', ' + st.name : '');
  }
  function shotWhy(x) { return SCREEN_WHY[x.reason] || cap(x.reason); }
  // "Received today at 2:17 PM, 3 minutes ago."
  function shotWhen(x) {
    var d = utc(x.received);
    if (!d) return '';
    var m = Math.round((Date.now() - d.getTime()) / 60000), y = new Date(Date.now() - 86400000);
    var day = d.toDateString() === new Date().toDateString() ? 'today at ' + clock(d) : d.toDateString() === y.toDateString() ? 'yesterday at ' + clock(d) : 'on ' + dayStamp(d);
    return 'Received ' + day + (m < 1 ? ', just now' : m < 60 ? ', ' + m + (m === 1 ? ' minute ago' : ' minutes ago') : '') + '.';
  }
  function shotSize(x) { return (SCR.dim[x.id] ? SCR.dim[x.id] + ', ' : '') + Math.max(1, Math.round((x.bytes || 0) / 1024)) + ' KB.'; }
  function shotCount(step) { var n = 0; shots().forEach(function (x) { if (x.step && x.step === step) n++; }); return n; }
  // Sets the panel's HTML like put(), but a picture that already loaded keeps its img element, so a redraw never loads it again.
  function putKeep(id, html) {
    var el = $(id), keep = {}, i, olds, news, o;
    if (!el || el.__h === html) return;
    olds = el.querySelectorAll('img[data-scrimg]');
    for (i = 0; i < olds.length; i++) if (olds[i].complete && olds[i].naturalWidth) keep[olds[i].getAttribute('src')] = olds[i];
    el.innerHTML = html;
    el.__h = html;
    news = el.querySelectorAll('img[data-scrimg]');
    for (i = 0; i < news.length; i++) { o = keep[news[i].getAttribute('src')]; if (o) news[i].parentNode.replaceChild(o, news[i]); }
  }
  // Right under the problem box while the job waits for IT or is stuck; under Steps once the job has moved on.
  function shotTop() { return (job.state === 'needs_attention' && mode() === 'stopped') || !!stuckOf(); }
  function screenPanel() {
    var list = shots(), card = $('jobScrCard');
    if (!card) return;
    if (!list.length) { card.style.display = 'none'; return; }
    var top = shotTop(), slot = $(top ? 'jobScrTop' : 'jobScrEnd');
    if (slot && card.parentNode !== slot) slot.appendChild(card);
    card.style.display = '';
    put('jobScrCnt', list.length + (list.length === 1 ? ' picture' : ' pictures'));
    var x = list[0], more = list.slice(1), bad = SCR.bad[x.id], num = shotNum(x.step), h = '', main, older = '', gone = (x.n || 0) - list.length;
    if (!top) h += '<p class="jb-scrnote">' + esc(job.state === 'ready' || job.state === 'closed' ? 'These pictures are from earlier in this job. The device is Ready now.' :
      DONE[job.state] ? 'These pictures are from earlier in this job.' : 'These pictures are from earlier in this job. The device has moved on since.') + '</p>';
    main = bad ? '<span class="jb-shot bad"><span class="jb-broke"><b>This picture could not be loaded.</b><span>Try again, or open the original.</span></span></span>' :
      '<a class="jb-shot' + (SCR.dim[x.id] ? '' : ' ld') + '" role="button" tabindex="0" data-scr="0" aria-label="' + esc('Open the newest picture full size: ' + shotStep(x) + ', ' + shotWhy(x)) + '">' +
      '<img data-scrimg="' + esc(x.id) + '" src="' + esc(shotUrl(x)) + '" alt="' + esc('The device\'s screen at ' + clock(utc(x.received)) + ': ' + shotStep(x) + ', ' + shotWhy(x).toLowerCase() + '.') + '" loading="lazy">' +
      '<span class="zoom">' + SVG_ZOOM + 'Full Size</span></a>';
    main += '<div class="jb-cap"><div class="t1">' + esc(shotStep(x)) + '<span class="jb-rp r-' + esc(x.reason) + '"><i></i>' + esc(shotWhy(x)) + '</span></div>' +
      '<div class="t2">' + esc(shotWhen(x)) + '</div><div class="t3">' + esc(shotSize(x)) + '</div><div class="ca">' +
      (bad ? '<button class="btn btn-primary btn-sm" type="button" data-scrretry="' + esc(x.id) + '">Try Again</button>' : '<button class="btn btn-primary btn-sm" type="button" data-scr="0">Full Size</button>') +
      '<a class="btn btn-secondary btn-sm" href="' + esc(shotOrig(x)) + '" target="_blank" rel="noopener">Open Original</a>' +
      (x.step ? '<a class="nim-link" href="#jobStepsCard" data-scrgo="' + esc(x.step) + '">' + esc(num ? 'Go to Step ' + num : 'Go to the Step') + '</a>' : '') + '</div></div>';
    if (more.length) {
      older = '<div class="jb-older"><div class="lb"><b>Earlier</b><span>Open any picture full size.</span></div><ul class="jb-thumbs">' + more.map(function (y, i) {
        var yb = SCR.bad[y.id];
        return '<li><a class="jb-th" role="button" tabindex="0" data-scr="' + (i + 1) + '" aria-label="' + esc(shotStep(y) + ', ' + shotWhy(y) + ', ' + hm(utc(y.received))) + '">' +
          '<span class="tim' + (yb ? ' bad' : SCR.dim[y.id] ? '' : ' ld') + '">' + (yb ? '<span class="jb-broke">Could not load</span>' : '<img data-scrimg="' + esc(y.id) + '" src="' + esc(shotUrl(y)) + '" alt="" loading="lazy">') + '</span>' +
          '<span class="l1"><i class="r-' + esc(y.reason) + '"></i><span title="' + esc(shotStep(y)) + '">' + esc(shotStep(y)) + '</span></span><span class="l2">' + esc(shotWhy(y) + ', ' + hm(utc(y.received))) + '</span></a></li>';
      }).join('') + '</ul>' + (gone > 0 ? '<p class="jb-gone">' + gone + (gone === 1 ? ' older picture was' : ' older pictures were') + ' replaced by newer ones. A job keeps its newest 12.</p>' : '') + '</div>';
    }
    putKeep('jobScr', h + '<div class="jb-scrgrid' + (more.length ? ' two' : '') + '"><div class="jb-scrmain">' + main + '</div>' + older + '</div>');
  }
  // The full-size viewer: Previous and Next, Actual Size or Fit to Window, Open Original and Close; the arrow keys and Esc work too.
  function vwDraw(focusKey) {
    var el = $('jobVw'), list = shots(), i = -1, k, x, n, prev, next;
    if (SCR.vw !== null) for (k = 0; k < list.length; k++) if (list[k].id === SCR.vw) i = k;
    if (i < 0) {
      SCR.vw = null;
      if (el) {
        el.parentNode.removeChild(el);
        document.documentElement.style.overflow = '';
        var back = $('jobScr') ? $('jobScr').querySelector('[data-scr="' + SCR.from + '"]') : null;
        if (back) back.focus();
      }
      return;
    }
    x = list[i]; n = list.length;
    if (!el) {
      el = document.createElement('div');
      el.id = 'jobVw'; el.className = 'jb-vw';
      el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Picture full size');
      document.body.appendChild(el);
      document.documentElement.style.overflow = 'hidden';
    }
    prev = i === 0 ? ' disabled="disabled"' : ''; next = i === n - 1 ? ' disabled="disabled"' : '';
    el.innerHTML = '<div class="top"><div class="tt"><b>' + esc(shotStep(x)) + ' <span class="jb-rp r-' + esc(x.reason) + '"><i></i>' + esc(shotWhy(x)) + '</span></b><span class="s">' + esc(shotWhen(x) + ' ' + shotSize(x)) + '</span></div>' +
      '<div class="end"><span class="pos">' + (i + 1) + ' of ' + n + '</span><button type="button" class="vb ph-hide" data-vw="prev"' + prev + '>' + SVG_PREV + 'Previous</button><button type="button" class="vb ph-hide" data-vw="next"' + next + '>Next' + SVG_NEXT + '</button>' +
      '<button type="button" class="vb ph-hide" data-vw="size">' + (SCR.actual ? 'Fit to Window' : 'Actual Size') + '</button><a class="vb" href="' + esc(shotOrig(x)) + '" target="_blank" rel="noopener">Open Original</a>' +
      '<button type="button" class="vb x" data-vw="close" aria-label="Close">&#215;</button></div></div>' +
      '<div class="pic' + (SCR.actual ? ' actual' : '') + '"><img data-scrimg="' + esc(x.id) + '" src="' + esc(shotUrl(x)) + '" alt="' + esc('The device\'s screen at ' + clock(utc(x.received)) + '.') + '"></div>' +
      '<div class="bot"><button type="button" class="vb" data-vw="prev"' + prev + '>' + SVG_PREV + 'Previous</button><button type="button" class="vb" data-vw="next"' + next + '>Next' + SVG_NEXT + '</button></div>';
    var f = focusKey ? el.querySelector('.end [data-vw="' + focusKey + '"]:not([disabled])') : null;
    if (f && f.offsetParent === null) f = el.querySelector('.bot [data-vw="' + focusKey + '"]:not([disabled])');
    (f || el.querySelector('[data-vw="close"]')).focus();
  }
  function vwMove(d) {
    var list = shots(), k;
    for (k = 0; k < list.length; k++) if (list[k].id === SCR.vw && list[k + d]) { SCR.vw = list[k + d].id; SCR.actual = false; return true; }
    return false;
  }
  // Go to Step: scrolls to the step's row and flashes it.
  function goStep(step) {
    var rows = $('jobSteps') ? $('jobSteps').querySelectorAll('.jb-sth[data-key]') : [], row = null, k, key;
    for (k = 0; k < rows.length && !row; k++) { key = rows[k].getAttribute('data-key'); if (key.slice(key.lastIndexOf('|') + 1) === step) row = rows[k]; }
    var el = row ? row.parentNode : $('jobStepsCard');
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (!row) return;
    el.className = el.className.replace(/ ?jb-flash/g, '');
    void el.offsetWidth;
    el.className += ' jb-flash';
    setTimeout(function () { el.className = el.className.replace(/ ?jb-flash/g, ''); }, 1500);
    try { row.focus({ preventScroll: true }); } catch (x) { /* focus is a convenience only */ }
  }
  // (58d, 58e) The rules learned from earlier devices of this model that this job's plan carried, each with its why.
  function rulesHtml() {
    return job.learnedRules.map(function (r) {
      var what = r.kind === 'driver' ? 'Missing driver ' + r.key : 'BIOS setting ' + r.key + ' left out';
      // (65f) A driver rule: what this device's first boot found, and solved once it was fixed on 3 real jobs in a row.
      var here = r.kind !== 'driver' ? '' : r.here === 'fixed' ? ' On this device it works now.' : r.here === 'missing' ? ' This device still has the problem.' :
        r.here === 'absent' ? ' This device does not have that hardware.' : '';
      var solved = r.solved ? ' Solved: fixed on ' + r.fixedRun + ' real jobs in a row with no missing since.' : '';
      return esc(what + '. ' + r.why + here + solved + (r.state === 'off' ? ' An admin has switched this rule off since' + (r.offWhy ? ': ' + (r.offWhy.slice(-1) === '.' ? r.offWhy.slice(0, -1) : r.offWhy) : '') + '.' : ''));
    }).join('<br>');
  }
  // (56d) The freeze watch (engine 0.14.23): the step has not moved. job.frozen is cleared by the device's next normal event; the
  // log lines come from the newest freeze watch event. Returns { name, minutes, lines } or null.
  function stuckOf() {
    var fz = job.frozen;
    if (!fz || DONE[job.state]) return null;
    var lines = [], at = utc(fz.at), ev = null;
    for (var i = job.events.length - 1; i >= 0 && !ev; i--) if (job.events[i].data && job.events[i].data.frozen) ev = job.events[i];
    if (ev && ev.data.logTail && ev.data.logTail.length) lines = ev.data.logTail.map(function (x) { return String(x === null || x === undefined ? '' : x); });
    var q = typeof fz.quietMinutes === 'number' ? fz.quietMinutes : 0, extra = at ? Math.max(0, (Date.now() - at) / 60000) : 0;
    var st = stepOf(fz.step);
    return { name: fz.name || (st && st.name) || fz.step || 'this step', minutes: Math.max(1, Math.round(q + extra)), lines: lines };
  }
  function afterRows(rows, title, sub) {
    $('jobAfterCard').style.display = rows.length ? '' : 'none';
    put('jobAfterTitle', title);
    put('jobAfterSub', sub);
    put('jobAfter', rows.map(function (r) {
      return '<div class="jb-aft a-' + r[0] + '"><span class="jb-dot d-' + r[0] + '" aria-hidden="true">' + GLYPH[r[0]] + '</span><span>' + (r[0] === 'bad' || r[0] === 'warn' ? r[1] : esc(r[1])) +
        (r[2] ? '<span class="d">' + esc(r[2]) + '</span>' : '') + '</span></div>';
    }).join(''));
  }
  function after() {
    var card = $('jobAfterCard');
    if (!card) return;
    var bf = biosRow();
    var hf = healthRow();
    if (job.state !== 'ready' && job.state !== 'closed') {
      var ab0 = abRow(), r0 = [bf, hf, ab0].filter(function (x) { return !!x; });
      afterRows(r0, bf || hf ? 'Follow-Ups' : 'Azure Boot Test', bf || hf ? 'For IT after this job; they never stop it' : '');
      return;
    }
    var rows = [bf, hf].filter(function (x) { return !!x; }), ic = job.intune || intuneEvent(), h = job.handoff || null, fin = utc(job.finished), now = new Date();
    var num = function (x) { return typeof x === 'number' && isFinite(x); };
    var checked = h && h.checkedAt ? 'Checked at ' + hm(utc(h.checkedAt)) + '.' : '';
    var inIntune = h && h.intuneAt ? 'Intune lists it' + (h.intuneName ? ' as ' + h.intuneName : '') + ', last check-in ' + hm(utc(h.intuneAt)) + '.' : '';
    if (ic && ic.checkIn === 'missing' && !ic.resolvedAt) {
      rows.push(['bad', '<b>Intune has not listed this device yet' + (num(ic.minutes) ? ', ' + minWords(ic.minutes) + ' after Ready' : '') + ', so its apps may not install.</b> Check it in Intune.',
        'This clears by itself when Intune lists the device.' + (checked ? ' ' + checked : '')]);
    } else if (ic && ic.checkIn === 'missing') {
      var seen = utc(ic.resolvedAt);
      rows.push(['ok', 'Intune lists this device now' + (seen && fin ? ': it checked in ' + minWords((seen - fin) / 60000) + ' after Ready.' : '.'),
        'The device had stopped waiting for its first check-in ' + (num(ic.minutes) ? minWords(ic.minutes) + ' after Ready.' : 'after Ready.')]);
    } else if (ic && ic.checkIn === 'ok') {
      rows.push(['ok', 'First Intune check-in ' + (num(ic.minutes) ? minWords(ic.minutes) + ' after Ready' : 'after Ready'), ic.deviceId && ic.deviceId !== '0' ? 'Intune device ' + ic.deviceId + '.' : '']);
    }
    var hj2 = h && h.entraJoined === true ? h : null;
    if (hj2 && job.finish === 'hybrid' && (!ic || ic.entraJoined !== true)) {
      var ja = utc(hj2.entraAt);
      rows.push(['ok', 'Joined to Microsoft Entra' + (ja && fin ? ' ' + minWords((ja - fin) / 60000) + ' after Ready' : ' after Ready'), 'ServiceNow saw it in Microsoft Entra' + (hj2.joinType ? ' as ' + hj2.joinType.toLowerCase() : '') + '. Conditional Access and Entra device features work now.']);
    } else if (ic && job.finish === 'hybrid' && ic.entraJoined === false) {
      rows.push(['info', 'Not joined to Microsoft Entra yet at the first Intune check-in',
        'The device works. The enrollment package also joins it to Microsoft Entra; Conditional Access and Entra device features wait for that.']);
    }
    bgApps().forEach(function (b) {
      var app = appWords(b.name), at = num(b.minutes) ? minWords(b.minutes) + ' after Ready' : 'after Ready';
      var why = typeof b.setupCode === 'number' ? ' ccmsetup ended with code ' + b.setupCode + (b.setupCode === 7 ? ' (a restart is needed)' : b.setupCode === 0 ? '' : ' (failed)') + '.' +
        (b.setupError ? ' Its last error: ' + String(b.setupError).replace(/([^.!?])$/, '$1.') : '') : '';
      var ci = b.checkIn ? ' Check-in: ' + String(b.checkIn).replace(/([^.!?])$/, '$1.') : '';
      if (b.result === 'missing' && b.stillRunning) {
        rows.push(['bad', '<b>' + esc(app) + ' is not installed yet: its setup was still running ' + esc(at) + '.</b> Check the device.',
          'It installs in the background, so Ready did not wait for it. ccmsetup had not finished (no return code yet), and the device sent this as its final answer.' +
          (b.said ? ' The device said: "' + String(b.said).replace(/[ .]+$/, '') + '."' : '')]);
      } else if (b.result === 'missing' && b.pending) {
        rows.push(['info', esc(app) + ' was still installing ' + at,
          'It installs in the background, so Ready did not wait for it. ServiceNow waits for the final answer from the device before it alerts IT.' + esc(why)]);
      } else if (b.result === 'missing') {
        rows.push(['bad', '<b>' + esc(app) + ' did not install.</b> Check the device.',
          'It installs in the background, so Ready did not wait for it. The device checked for it until ' + at + ' and tried the install again if it had stopped.' +
          (b.noFinal ? ' The device sent no final answer after that.' : '') + esc(why)]);
      } else if (b.result === 'ok') {
        rows.push(['ok', app + ' installed ' + at, 'It installed in the background, so Ready did not wait for it.' + esc(why + ci)]);
      }
    });
    entraRows().forEach(function (r) { rows.push(r); });
    var bl = bitlocker();
    if (bl && bl.warning) rows.push(['warn', '<b>BitLocker: ' + esc(bl.warning.replace(/([^.!?])$/, '$1.')) + '</b>', 'The device reported this after Ready. Check BitLocker on the device.']);
    if (bl && typeof bl.percent === 'number') rows.push([bl.percent >= 100 ? 'ok' : 'info', bl.percent >= 100 ? 'BitLocker 100% encrypted' : 'BitLocker ' + bl.percent + '% encrypted' + (bl.at ? ' at ' + hm(utc(bl.at)) : ''),
      bl.percent >= 100 ? 'The drive is fully encrypted.' : 'Ready came once the drive was on and encrypting. The device reports the rest.']);
    var abr = abRow();
    if (abr) rows.push(abr);
    var cmdb = h && h.cmdbAt ? utc(h.cmdbAt) : null, age = fin ? now - fin : 0;
    if (cmdb) {
      rows.push(['ok', 'Handed to IntuneSync at ' + hm(cmdb) + (fin ? ', ' + mins(fin, cmdb) + ' after Ready' : ''),
        'Its CMDB computer' + (h.cmdbName ? ' ' + h.cmdbName : '') + ' was updated then.' + (inIntune ? ' ' + inIntune : '')]);
    } else if (fin && age > 7200000 && h) {
      rows.push(['warn', '<b>Not in IntuneSync yet</b>, ' + mins(fin, now) + ' after Ready',
        'No CMDB computer with serial ' + (job.serial || 'of this device') + ' has been updated since Ready. ' + (inIntune || (h.problem ? 'The Intune lookup said: ' + h.problem + '.' : 'Intune does not list it either.')) + (checked ? ' ' + checked : '')]);
    } else if (fin && age <= 7200000) {
      rows.push(['info', 'Waiting for IntuneSync to list this device', (inIntune ? inIntune + ' ' : '') + (checked || 'Checked when this page loads and every 5 minutes.')]);
    }
    afterRows(rows, 'After Ready', h && h.checkedAt ? 'Checked ' + hm(utc(h.checkedAt)) + ', then every 5 minutes for a day' : 'Checked when this page loads and every 5 minutes for a day');
  }

  function kv(rows) {
    return rows.filter(function (r) { return r[1]; }).map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>'; }).join('');
  }
  function cards(R) {
    var eng = '', boot = '', H = hwOf(R), dk = H.disk;
    var diskTxt = dk ? [dk.model, dk.sizeGB ? dk.sizeGB + ' GB' : '', H.hdd ? 'spinning hard disk (HDD)' : dk.media && dk.media !== 'Unspecified' ? dk.media : dk.bus].filter(function (x) { return !!x; }).join(', ') : '';
    job.events.forEach(function (e) {
      if (e.data && e.data.engineVersion) eng = String(e.data.engineVersion);
      var m = /^Boot image (\S+) started/.exec(e.message || '');
      if (m) boot = m[1];
    });
    put('jobDevice', kv([['Serial', job.serial], ['Model', modelText() || 'Not reported yet'],
      ['Windows', job.windows], ['Windows disk', diskTxt], ['Network link', H.link !== null ? H.link + ' Mbit/s' + (H.slow ? ', slower than gigabit' : '') : ''], ['Address', job.ip], ['Site', job.site], ['Finish', job.finish === 'hybrid' ? 'Hybrid: domain, Microsoft Entra, Intune' : 'Entra only: Microsoft Entra, Intune'],
      ['Started by', job.startedBy || (job.sourceLabel + (job.handover ? ', ' + job.handover.toLowerCase() : ''))], ['Boot image', boot], ['Engine', eng], ['Lab', job.lab ? 'Lab serial, test values only' : ''],
      ['Device health', job.health && job.health.text ? job.health.text : '']]) +
      (job.learnedRules && job.learnedRules.length ? '<dt>Learned rules used</dt><dd>' + rulesHtml() + '</dd>' : ''));
    put('jobOwner', kv([['Owner', job.owner || 'Shared device, no owner'], ['Requested by', job.requestedBy], ['Ticket', job.ticket || 'None given'],
      ['Created', hm(utc(job.created))]]));
    softwareCard();
  }
  function trustWords(t) { return { AzureAd: 'Microsoft Entra joined', ServerAd: 'hybrid joined', Workplace: 'registered' }[t] || t || 'unknown join type'; }
  function dayOf(s) { var d = s ? new Date(s) : null; return d && !isNaN(d.getTime()) ? d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : 'an unknown date'; }
  // (24) The device's old Intune_ groups, cleaned at the job's start (facts.entraGroups), as one row under Software.
  function groupsRow() {
    var g = job.entraGroups || null, lab = g && g.stub ? 'Lab test: nothing changed in Microsoft Entra. ' : '';
    if (!g || !g.state) return null;
    var names = function (l) { return (l || []).map(function (x) { return x.name; }).join(', '); };
    var dyn = g.dynamic && g.dynamic.length ? ' Dynamic groups are left alone because they update by themselves: ' + names(g.dynamic) + '.' : '';
    var rec = (g.devices || []).map(function (x) { return x.name + ', ' + trustWords(x.trust); }).join('; ');
    if (g.state === 'off') return ['info', 'Old Intune_ groups kept', 'Removing them is turned off in this task sequence.'];
    if (g.state === 'none') return ['info', 'No old Intune_ groups to remove', lab + 'This device had no previous Microsoft Entra record.'];
    if (g.state === 'retry') return ['info', 'Removing the old Intune_ groups', 'Microsoft Entra did not answer yet. Nimbus tries again within 5 minutes; imaging carries on.'];
    if (g.state === 'failed') return ['bad', '<b>Old Intune_ groups not all removed.</b> Check the device\'s groups in Microsoft Entra before its apps install.',
      lab + (g.removed && g.removed.length ? 'Removed: ' + names(g.removed) + '. ' : '') + (g.failed && g.failed.length ? 'Not removed: ' + g.failed.map(function (x) { return x.name + ' (' + x.problem + ')'; }).join(', ') + '. ' : '') +
      (g.problem ? 'Microsoft Entra said: ' + g.problem + '. ' : '') + 'Imaging carried on.' + dyn];
    if (g.removed && g.removed.length) return ['ok', 'Removed from ' + g.removed.length + (g.removed.length === 1 ? ' old Intune_ group' : ' old Intune_ groups') + ' at the start',
      lab + 'The previous Microsoft Entra record (' + rec + ') left ' + names(g.removed) + ', so their old apps do not come back. The timeline lists each group with its ID, so IT can put one back.' + dyn];
    return ['ok', 'No old Intune_ groups to remove', lab + 'The previous Microsoft Entra record (' + rec + ') was in no assigned Intune_ groups.' + dyn];
  }
  // (27c) The Microsoft Entra devices with this job's name after Ready (facts.entraCleanup): the live one, the ones kept, the old ones.
  function entraRows() {
    var c = job.entraCleanup || null, out = [];
    if (!c || !c.devices) return out;
    var live = c.devices.filter(function (d) { return d.role === 'live'; })[0];
    if (live) out.push(['ok', 'Live Microsoft Entra device: ' + live.name + ', ' + trustWords(live.trust), 'Device ID ' + live.deviceId + (live.registered ? ', registered ' + dayOf(live.registered) : '') + '. Intune\'s record of this device points to it.']);
    else if (c.devices.length) out.push(['info', 'The live Microsoft Entra device is not known yet', 'Intune has not listed this device since Ready. Checked again every 30 minutes for a day.']);
    c.devices.forEach(function (d) {
      if (d.role === 'new' || d.role === 'active') out.push(['ok', 'Also kept: ' + d.name + ', ' + trustWords(d.trust), d.why + ' Device ID ' + d.deviceId + '.']);
      else if (d.role === 'old') out.push(['warn', '<b>Old record' + (c.mode === 'report' ? ', would be removed' : '') + ':</b> ' + esc(d.name) + ', ' + esc(trustWords(d.trust)),
        (d.registered ? 'Registered ' + dayOf(d.registered) : 'No registration date') + ', last sign-in ' + (d.lastSignIn ? dayOf(d.lastSignIn) : 'never') + ', device ID ' + d.deviceId + '. ' + d.why + (c.mode === 'report' ? ' Report only: nothing was removed.' : '')]);
    });
    if (c.problem) out.push(['warn', '<b>Microsoft Entra check incomplete.</b>', c.problem + '.']);
    return out;
  }
  // The technician's software choice (Image a Device), kept on the job for IntuneSync. A wipe installs nothing, so no card.
  // Change reuses the Software step of Image a Device until IntuneSync has applied the choice.
  function softwareCard() {
    var sw = job.software || null, card = $('jobSwCard');
    if (!card) return;
    card.style.display = job.sanitization ? 'none' : '';
    if (job.sanitization) return;
    var html, apps = sw && sw.apps ? sw.apps : [];
    if (sw && sw.mode === 'profile' && sw.profile) html = '<p class="nim-hint" style="margin:0"><b>' + esc(sw.profile.name) + '</b>, a deployment profile from IntuneSync.</p>';
    else if (sw && sw.mode === 'apps' && apps.length) html = '<p class="nim-hint" style="margin:0"><b>' + apps.length + (apps.length === 1 ? ' app' : ' apps') + ' picked:</b> ' + esc(apps.map(function (a) { return a.name; }).join(', ')) + '.</p>';
    else html = '<p class="nim-hint" style="margin:0"><b>Nothing extra.</b> Your standard apps already go to every device.</p>';
    if (sw && sw.handedOver) html += '<p class="nim-okline" style="margin:8px 0 0">IntuneSync has applied it.</p>';
    var gr = groupsRow();
    if (gr) html += '<div class="jb-aft a-' + gr[0] + '" style="margin-top:8px;border-top:1px solid var(--line)"><span class="jb-dot d-' + gr[0] + '" aria-hidden="true">' + GLYPH[gr[0]] + '</span><span>' +
      (gr[0] === 'bad' ? gr[1] : esc(gr[1])) + (gr[2] ? '<span class="d">' + esc(gr[2]) + '</span>' : '') + '</span></div>';
    put('jobSw', html);
    var open = !(sw && sw.handedOver) && !{ closed: 1, cancelled: 1, rolled_back: 1 }[job.state];
    put('jobSwAct', open ? '<a class="btn btn-secondary btn-sm" href="intune_imaging_start.do?job=' + encodeURIComponent(job.jobId) + '">Change</a>' : '');
  }

  // Logs the device uploaded. Loaded when the page opens, when the job's state changes and on Refresh.
  var LOGS = null, logsFor = '';
  function kb(n) { return n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }
  function stamp(s) { var d = new Date(s); return isNaN(d.getTime()) ? '' : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function loadLogs() {
    if (!D.api || !job) return;
    logsFor = job.state;
    api('GET', '/tech/jobs/' + encodeURIComponent(job.jobId) + '/logs').then(function (res) {
      LOGS = res.status === 200 && res.json && res.json.files ? res.json : { files: [], problem: (res.json && res.json.error && res.json.error.message) || 'The logs could not be loaded. Press Refresh to try again.' };
      drawLogs();
    }).catch(function () { /* Refresh tries again */ });
  }
  function drawLogs() {
    var el = $('jobEnLogs') || $('jobLogs');
    if (!el || !LOGS) return;
    if (!$('jobEnLogs')) winCard();
    var f = LOGS.files.slice().sort(function (a, b) { return new Date(b.modified).getTime() - new Date(a.modified).getTime(); });
    // In the phone app a log never opens its Azure link (that leaves the app): an admin reads it in Diagnostics, a technician in a sheet.
    var app = window.nimInapp && window.nimInapp();
    var link = function (x) {
      return app ? '<a class="nim-link" href="#" ' + (D.admin ? 'data-log' : 'data-applog') + '="' + esc(x.name) + '">'
        : '<a class="nim-link" href="' + esc(x.url) + '" target="_blank" rel="noopener"' + (D.admin ? ' data-log="' + esc(x.name) + '"' : '') + '>';
    };
    el.innerHTML = (LOGS.problem ? '<div class="nim-msg warn">' + esc(LOGS.problem) + '</div>' : '') + (f.length
      ? '<ul class="job-logs">' + f.map(function (x) { return '<li>' + link(x) + esc(x.name) + '</a><span class="nim-small" style="margin:0">' + esc(kb(x.size) + ', ' + stamp(x.modified)) + '</span></li>'; }).join('') + '</ul>' +
        '<p class="nim-hint" style="margin:10px 0 0">' + (app ? (D.admin ? 'Tap a log to read it in Diagnostics below.' : 'Tap a log to read it here.')
          : (D.admin ? 'Click a log to read it in Diagnostics below. ' : '') + 'Links work for ' + (LOGS.linksMinutes || 15) + ' minutes; Refresh makes new ones.') + '</p>'
      : LOGS.problem ? '' : '<p class="nim-hint" style="margin:0">' + (DONE[job.state] || job.state === 'needs_attention' ? 'No logs arrived from this device.' : 'None yet. The device uploads its logs at each stage and whenever something fails.') + '</p>');
  }
  // The phone app: one log's text in a sheet, read through ServiceNow (scrubbed, at most the last 2 MB), never from its Azure link.
  function appLog(name) {
    var body = window.nimSheet(name), seq = (appLog.seq = (appLog.seq || 0) + 1);
    body.innerHTML = '<p class="nim-hint" style="margin:0">Loading the log...</p>';
    api('GET', '/tech/jobs/' + encodeURIComponent(job.jobId) + '/logs/' + encodeURIComponent(name)).then(function (res) {
      if (seq !== appLog.seq) return;
      var j = res.json;
      body.innerHTML = res.status === 200 && j && typeof j.text === 'string'
        ? '<p class="nim-hint" style="margin:0">' + esc(kb(j.size || 0) + ', ' + stamp(j.modified) + (j.truncated ? '. Only the last ' + kb(j.shownBytes || 0) + ' is shown.' : '.')) + '</p>' +
          (j.text ? '<pre class="nim-sheet-log">' + esc(j.text) + '</pre>' : '<p class="nim-hint">This log is empty.</p>')
        : '<div class="nim-msg warn">' + esc((j && j.error && j.error.message) || 'The log could not be read. Close this and try again.') + '</div>';
    }).catch(function () { if (seq === appLog.seq) body.innerHTML = '<div class="nim-msg warn">ServiceNow did not answer. Close this and try again.</div>'; });
  }
  // Certificate of Sanitization: what the secure-erase step reported for each drive.
  function certRows() {
    return (job.sanitization.disks || []).map(function (x) {
      return [[x.model, x.serial ? 'serial ' + x.serial : '', x.bus, x.sizeGB ? x.sizeGB + ' GB' : x.size ? x.size : ''].filter(Boolean).join(', '),
        String(x.method || job.sanitization.method || '').replace(/^./, function (c) { return c.toUpperCase(); }), [x.technique, x.tool].filter(Boolean).join(', '),
        x.samples ? (x.samplesChanged !== undefined ? x.samplesChanged + ' of ' + x.samples + ' sampled sectors changed' : x.samples + ' sectors sampled') : (x.verified ? 'Verified' : 'Not verified'),
        String(x.result || '').replace(/^./, function (c) { return c.toUpperCase(); })];
    });
  }
  function cert() {
    var card = $('jobCertCard'), s = job.sanitization;
    if (!card) return;
    card.style.display = s ? '' : 'none';
    if (!s) return;
    $('jobCertPrint').disabled = !!s.pending;
    if (s.pending) { $('jobCert').innerHTML = '<p class="nim-hint" style="margin:0">The drives have not been erased yet. The certificate appears here when the erase step finishes.</p>'; return; }
    var rows = certRows();
    $('jobCert').innerHTML = (s.status === 'failed' ? '<div class="nim-msg err">The erase did not finish: ' + esc(s.message) + '</div>' : '') +
      // One block per drive: the side column is narrow, so no wide table here (the printed certificate has the table).
      (rows.length ? rows.map(function (r, i) {
        var dk = (s.disks || [])[i] || {}, rep = ataWords(dk.ata), nt = dk.note ? String(dk.note).replace(/^./, function (c) { return c.toUpperCase(); }).replace(/([^.!?])$/, '$1.') : '';
        return '<div style="padding:8px 0;border-bottom:1px solid var(--border)"><b style="color:var(--heading)">' + esc(r[0]) + '</b><dl class="nim-kv" style="margin-top:6px">' +
        [['Method', r[1]], ['Technique', r[2]], ['Verification', r[3]], ['Result', r[4]], ['Drive report', rep], ['Note', nt]].filter(function (x) { return x[1]; }).map(function (x) { return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>'; }).join('') + '</dl></div>'; }).join('')
        : '<p class="nim-hint">The device reported no drives.</p>') +
      '<p class="nim-hint" style="margin:10px 0 0">Erased ' + esc(stamp(s.at)) + '. Purge means the drive erased itself (NIST 800-88); Clear means one overwrite pass.</p>' +
      // (10) The issued certificate: its number and the hash of its content, as on Imaging, Wipes.
      (job.certificate && job.certificate.number ? '<dl class="nim-kv" style="margin-top:10px"><dt>Certificate</dt><dd><a class="nim-link" href="' + esc(window.nimHref('intune_imaging_wipes.do#wipe=' + encodeURIComponent(job.jobId) + '&view=cert')) + '">' + esc(job.certificate.number) + '</a></dd>' +
        '<dt>Content hash</dt><dd class="nim-mono" style="overflow-wrap:anywhere">SHA-256 ' + esc(job.certificate.hash) + '</dd></dl>' : '');
  }
  function printCert() {
    var s = job.sanitization;
    if (!s || s.pending) return;
    // (10) An issued certificate prints exactly as issued (shared.client.js nimCert.doc); the rest prints from the step's results.
    var issued = job.certificate && window.nimCert ? window.nimCert.doc(job.certificate) : '';
    var cell = function (x) { return '<td>' + esc(x) + '</td>'; };
    var html = '<!doctype html><html><head><meta charset="utf-8"><title>Certificate of Sanitization ' + esc(job.jobNumber) + '</title><style>body{font:13px Segoe UI,Arial,sans-serif;color:#111;margin:32px}' +
      'h1{font-size:20px;margin:0 0 4px}p{margin:4px 0}table{border-collapse:collapse;width:100%;margin:16px 0}td,th{border:1px solid #999;padding:6px 8px;text-align:left;vertical-align:top}' +
      '.k{width:200px;color:#444}.sig{margin-top:40px;display:flex;gap:40px}.sig div{flex:1;border-top:1px solid #111;padding-top:4px}</style></head><body>' +
      '<h1>Certificate of Media Sanitization</h1><p>NIST Special Publication 800-88 Revision 1</p>' +
      '<table>' + [['Job', job.jobNumber], ['Device', job.deviceName || job.serial], ['Make and model', [job.manufacturer, job.model].filter(Boolean).join(' ')], ['Device serial number', job.serial],
        ['Task sequence', job.sequence + (job.version ? ' v' + job.version : '')], ['Started by', job.requestedBy || job.startedBy || job.sourceLabel], ['Completed', stamp(s.at)], ['Result', s.status === 'failed' ? 'Did not finish: ' + s.message : 'Completed'],
        ['Post-sanitization destination', 'Retired']].map(function (r) { return '<tr><td class="k">' + esc(r[0]) + '</td>' + cell(r[1]) + '</tr>'; }).join('') + '</table>' +
      '<table><thead><tr><th>Media (model, serial, bus, size)</th><th>Method</th><th>Technique and tool</th><th>Verification</th><th>Result</th></tr></thead><tbody>' +
      certRows().map(function (r) { return '<tr>' + r.map(cell).join('') + '</tr>'; }).join('') + '</tbody></table>' +
      '<div class="sig"><div>Validated by (name and signature)</div><div>Date</div></div></body></html>';
    if (issued) html = issued;
    // The phone app cannot print or open a window: the certificate shows in a sheet.
    if (window.nimInapp && window.nimInapp()) { window.nimSheetDoc('Certificate of Sanitization', html); return; }
    var w = window.open('', '_blank');
    if (!w) { note('warn', 'The browser blocked the print window. Allow pop-ups for ServiceNow and try again.'); return; }
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
  }
  // ================= Diagnostics (Nimbus Admins only) =================
  // Drivers, network and download, where the time went, and a viewer for the logs the device uploaded. Everything comes from
  // GET admin/jobs/{id}/diagnostics and admin/jobs/{id}/logs..., which check the Nimbus Admin role again on the server.
  var DX = null, dxTab = 'drivers', dxAt = 0, dxSeen = -1, dxBusy = false, dxProblem = '';
  var PH = { boot: 'Boot Image', engine: 'Install Windows', firstboot: 'First Boot', agent: 'Prepare in Windows' };
  // Device Manager problem codes (ConfigManagerErrorCode), in a tech's words.
  var CM = { 1: 'Not configured correctly', 3: 'Driver damaged, or the device is low on memory', 10: 'Cannot start', 12: 'Not enough free resources', 14: 'Needs a restart',
    18: 'Drivers need reinstalling', 19: 'Registry problem', 21: 'Being removed', 22: 'Turned off', 24: 'Not present or not working', 28: 'No driver installed',
    29: 'Turned off in the firmware', 31: 'Not working properly', 32: 'Driver service turned off', 37: 'Driver failed to start', 39: 'Driver missing or damaged',
    41: 'Driver loaded, device not found', 43: 'Stopped after it reported problems', 45: 'Not connected', 47: 'Prepared for safe removal', 48: 'Blocked for known problems',
    52: 'Driver signature cannot be verified' };
  function dxApi(path) { return api('GET', '/admin/jobs/' + encodeURIComponent(job.jobId) + path); }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function dur(s) {
    if (s === null || s === undefined || isNaN(s)) return '';
    s = Math.round(s);
    if (s < 1) return 'under 1 s';
    if (s < 90) return s + ' s';
    var m = Math.floor(s / 60), r = s % 60;
    if (m < 60) return m + ' min' + (r ? ' ' + r + ' s' : '');
    return Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  }
  function verCmp(a, b) {
    var x = String(a || '').split('.'), y = String(b || '').split('.');
    for (var i = 0; i < 3; i++) { var d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0); if (d) return d; }
    return 0;
  }
  // The one muted line for a part the engine did not send: which engine sends it.
  function sentLine(part) {
    var v = DX.sentFrom ? DX.sentFrom[part] : '', eng = DX.engine;
    if (v && eng && verCmp(eng, v) < 0) return 'Engine ' + v + ' and later send this. This job ran engine ' + eng + '.';
    if (v) return 'Not reported for this job.';
    return 'No engine sends this yet' + (eng ? ' (this job ran engine ' + eng + ')' : '') + '. A later engine adds it.';
  }
  function mutedP(t) { return '<p class="dx-muted">' + esc(t) + '</p>'; }
  // rows: [label, html] or [label, null, muted text]; rows with neither are left out.
  function kvx(rows) {
    return '<dl class="nim-kv dx-kv">' + rows.filter(function (r) { return r && (r[1] || r[2]); }).map(function (r) {
      return '<dt>' + esc(r[0]) + '</dt><dd>' + (r[1] ? r[1] : '<span class="dx-muted">' + esc(r[2]) + '</span>') + '</dd>';
    }).join('') + '</dl>';
  }
  var STT = { succeeded: ['ok', 'Done'], failed: ['bad', 'Failed'], cancelled: ['bad', 'Cancelled'], skipped: ['', 'Skipped'], started: ['run', 'Running'], progress: ['run', 'Running'] };
  function stTag(status) { var s = STT[status] || ['', cap(status || 'Unknown')]; return '<span class="dx-tag ' + s[0] + '">' + esc(s[1]) + '</span>'; }
  function meter(a, b) { var p = b ? Math.max(0, Math.min(100, Math.round(a * 100 / b))) : 0; return '<span class="dx-meter" aria-hidden="true"><i style="width:' + p + '%"></i></span>'; }
  function mono(s) { return s ? '<span class="nim-mono">' + esc(s) + '</span>' : ''; }
  function table(heads, rows, widths) {
    return '<div class="dx-scroll"><table class="data-table dx-table"><colgroup>' + widths.map(function (w) { return '<col style="width:' + w + '%">'; }).join('') +
      '</colgroup><thead><tr>' + heads.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + (c || '') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function localTime(iso) { var d = iso ? new Date(iso) : null; return d && !isNaN(d.getTime()) ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''; }

  function dxLoad(quiet) {
    if (!D.api || !D.admin || !job || dxBusy) return;
    dxBusy = true;
    dxSeen = job.events.length;
    if (!quiet && !DX) dxDraw();
    dxApi('/diagnostics').then(function (res) {
      dxBusy = false;
      dxAt = Date.now();
      if (res.status === 200 && res.json && res.json.jobId) { DX = res.json; dxProblem = ''; }
      else dxProblem = (res.json && res.json.error && res.json.error.message) || 'The diagnostics could not be loaded (HTTP ' + res.status + '). Press Refresh to try again.';
      dxDraw();
    }).catch(function () { dxBusy = false; dxProblem = 'ServiceNow did not answer. Press Refresh to try again.'; dxDraw(); });
  }
  // Called on every render: first load, then again while the job runs (at most every 10 s) and once when it finishes.
  function dxTick() {
    if (!D.admin || !D.api) return;
    $('dxCard').style.display = '';
    if (!DX && !dxBusy && !dxProblem) { dxLoad(); return; }
    if (DX && job.events.length !== dxSeen && Date.now() - dxAt > (DONE[job.state] ? 0 : 10000)) dxLoad(true);
    // While the job runs, the open tab follows the live timeline (the running step, its message, the time so far).
    else if (DX && !DONE[job.state] && dxTab !== 'logs') dxDraw();
  }
  function dxDraw() {
    var body = $('dxBody');
    if (!body) return;
    var tabs = $('dxTabs').querySelectorAll('button[data-tab]');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-tab') === dxTab;
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
      tabs[i].tabIndex = on ? 0 : -1;
    }
    if (dxTab === 'logs') { lvShow(); return; }
    LV.built = false;
    if (!DX) { body.innerHTML = dxProblem ? '<div class="nim-msg warn" style="margin:0">' + esc(dxProblem) + '</div>' : '<p class="nim-hint">Loading the diagnostics...</p>'; return; }
    body.innerHTML = (dxProblem ? '<div class="nim-msg warn">' + esc(dxProblem) + '</div>' : '') + (dxTab === 'network' ? dxNetwork() : dxTab === 'time' ? dxTime() : dxDrivers());
  }

  // ---------- Drivers ----------
  // The drivers step running now, straight from the live timeline.
  function liveDrivers() {
    if (DONE[job.state]) return null;
    var cur = null;
    job.events.forEach(function (e) {
      var s = e.step ? stepOf(e.step) : null;
      if (!s || s.type !== 'drivers') return;
      cur = e.status === 'started' || e.status === 'progress' ? { name: s.name || 'Drivers', e: e } : null;
    });
    return cur;
  }
  function releaseWords(r) { return !r ? 'Any Windows release' : r === 'W11' ? 'Windows 11, any release' : r === 'W10' ? 'Windows 10, any release' : 'Windows release ' + r; }
  function dxDrivers() {
    var d = DX.drivers || {}, a = d.winpe, b = d.windows, p = d.pack || {}, A = a ? a.data : {}, B = b ? b.data : {}, out = [];
    var run = liveDrivers();
    if (run) out.push('<div class="nim-msg info"><b>Running now:</b> ' + esc(run.name) + (run.e.status === 'progress' && run.e.percent !== null && run.e.percent !== undefined ? ' (' + esc(run.e.percent) + '%)' : '') +
      (run.e.message ? '. ' + esc(run.e.message) : '') + '</div>');
    if (!a && !b) {
      var has = (job.steps || []).some(function (s) { return s.type === 'drivers'; });
      return out.join('') + '<div class="nim-empty">' + (!has ? 'This task sequence has no drivers step.' : run ? 'The details appear here when the step finishes.' : 'The drivers step has not run yet.') + '</div>';
    }
    var where = A.offline ? 'In WinPE, added offline to the new Windows' : A.staged ? 'Staged in WinPE; the pack\'s own installer runs in Windows' : '';
    var secA = '<section class="dx-sec"><h3 class="dx-h">Before Windows Starts ' + (a ? stTag(a.status) : '') + '</h3>' + (!a ? mutedP('No drivers step ran in WinPE.') :
      A.skipped ? mutedP(a.message) : kvx([
        ['Pack', esc(A.name || p.name || '')],
        ['Pack file', mono(p.file)],
        ['Maker and format', esc([p.maker, p.format].filter(function (x) { return !!x; }).join(', '))],
        ['Set for', p.file ? esc(releaseWords(p.release)) : ''],
        ['Version', A.version ? esc(A.version) : null, sentLine('packVersion')],
        ['Files matched', typeof A.matched === 'number' ? esc(A.matched + ' of ' + A.total) + meter(A.matched, A.total) : null, a.status === 'succeeded' ? sentLine('packOffline') : ''],
        ['Unpacked in', typeof A.unpackSeconds === 'number' ? esc(dur(A.unpackSeconds) + (A.unpackedWith ? ', with ' + A.unpackedWith : '')) : ''],
        ['Added in', typeof A.addSeconds === 'number' ? esc(dur(A.addSeconds)) : ''],
        ['Where', esc(where)],
        ['Learned', job.driversLearned ? esc('Learned from ' + job.driversLearned.from + ': ' + (typeof A.learnedAdded === 'number' ? A.learnedAdded : job.driversLearned.count) + ' driver' + ((typeof A.learnedAdded === 'number' ? A.learnedAdded : job.driversLearned.count) === 1 ? '' : 's') + ' added in WinPE') : ''],
        ['Boot image drivers', typeof A.bootDrivers === 'number' ? esc(A.bootDrivers ? A.bootDrivers + ' network or storage driver' + (A.bootDrivers === 1 ? '' : 's') + ' from the boot image, added too' : 'None added') : ''],
        ['Message', a.status === 'failed' || a.status === 'skipped' ? esc(a.message) : '']
      ])) + '</section>';
    var secB = '<section class="dx-sec"><h3 class="dx-h">After Windows Starts ' + (b ? stTag(b.status) : '') + '</h3>' + (!b ? mutedP(DONE[job.state] ? 'No drivers step ran in Windows.' : 'Not reached yet.') : kvx([
      ['Result', esc(b.message)],
      ['Found later', typeof B.late === 'number' ? esc(B.late ? B.late + ' more device' + (B.late === 1 ? '' : 's') + ' got a driver from the pack in Windows' : 'None; every device already had its driver') : ''],
      ['Files matched', typeof B.matched === 'number' && typeof B.total === 'number' ? esc(B.matched + ' of ' + B.total + (B.all ? ' (none named this device, so all were installed)' : '')) + meter(B.matched, B.total) : ''],
      ['Where', typeof B.matched === 'number' ? 'In Windows, with pnputil' : B.staged ? 'Staged; the pack\'s installer runs in Windows' : ''],
      ['Time', typeof B.seconds === 'number' ? esc(dur(B.seconds)) : ''],
      ['Rounds', B.rounds !== undefined && B.rounds !== null ? esc(String(B.rounds)) : ''],
      ['Exit codes', B.exitCodes && [].concat(B.exitCodes).length ? esc([].concat(B.exitCodes).join(', ')) : '']
    ])) + '</section>';
    out.push('<div class="dx-cols">' + secA + secB + '</div>');
    var list = d.list;
    out.push('<section class="dx-sec"><h3 class="dx-h">Each Driver' + (list && list.length ? ' <span class="nim-small">' + list.length + '</span>' : '') + '</h3>' +
      (list && list.length ? table(['Device', 'Hardware ID', 'INF', 'Provider', 'Version', 'Result'], list.map(function (x) {
        var bad = /fail|error/i.test(x.result);
        return [esc(x.device), mono(x.hardwareId), mono(x.inf), esc(x.provider), esc(x.version), '<span class="' + (bad ? 'nim-badline' : '') + '">' + esc(cap(x.result)) + (x.code !== '' ? ' (' + esc(x.code) + ')' : '') + '</span>'];
      }), [22, 26, 13, 13, 10, 16]) : list ? mutedP('The engine listed no drivers for this device.') : mutedP(sentLine('driverList'))) +
      (list && list.length && d.omitted ? mutedP(d.omitted + ' more driver' + (d.omitted === 1 ? ' was' : 's were') + ' left out of this list to keep the report small. The engine log in the Logs tab lists every driver.') : '') + '</section>');
    var pd = d.problemDevices;
    out.push('<section class="dx-sec" style="margin-bottom:0"><h3 class="dx-h">Problem Devices After Windows Starts' + (pd && pd.length ? ' <span class="dx-tag bad">' + pd.length + '</span>' : '') +
      (d.problemsAt ? ' <span class="nim-small">Checked at ' + esc(localTime(d.problemsAt)) + '</span>' : '') + '</h3>' +
      (pd ? (pd.length ? table(['Device', 'Hardware ID', 'Code', 'What it means'], pd.map(function (x) {
        return [esc(x.name), mono(x.hardwareId), esc(x.code), esc(x.problem || CM[parseInt(x.code, 10)] || '')];
      }), [30, 34, 8, 28]) : '<p class="dx-good">&#10003; No problem devices</p>') : mutedP(sentLine('problemDevices'))) + '</section>');
    return out.join('');
  }

  // ---------- Network and download ----------
  function dxNetwork() {
    var n = DX.network || {}, net = n.net || {}, ad = n.adapters || [], nd = n.nicDriver, nt = n.nicTune, tu = n.tuning, sp = n.speedProbe, w = DX.download;
    var first = ad[0], both = function (x) { return [x && x.name, x && x.address].filter(function (v) { return !!v; }).join(', '); };
    var dc = net.dc !== undefined ? (net.dc && net.dc.answered ? 'Answered: ' + both(net.dc) : net.dc ? (both(net.dc) ? 'No answer from ' + both(net.dc) : 'None answered') : 'None found for the DNS suffix') :
      net.dnsSuffix !== undefined ? (net.dnsSuffix ? 'Not checked' : 'Not checked, because DHCP gave no DNS suffix') : '';
    var noBoot = n.net ? 'Not reported by this boot image.' : '';
    // The engine checks and tunes the driver of a built-in (PCI) adapter only.
    var usb = first && /usb/i.test(first.name || '') ? 'Not checked: the engine checks built-in (PCI) adapters only, and this one is USB.' : '';
    var office = n.office ? '<span class="dx-tag ' + (n.office.office ? 'ok' : '') + '">' + (n.office.office ? 'Yes' : 'No') + '</span> ' +
      esc(cap(String(n.office.text || '').replace(/^(Office network( [A-Za-z0-9]+)?|Not an office network): /, ''))) : '';
    var netSec = '<section class="dx-sec"><h3 class="dx-h">Network</h3>' + kvx([
      ['Adapter', first ? esc(first.name) : null, n.reported ? sentLine('adapters') : DONE[job.state] ? 'The device did not report it.' : 'Not reported yet.'],
      ['Link speed', first && first.linkMbps ? esc(first.linkMbps + ' Mbit/s') + (first.linkMbps < 1000 ? ' <span class="dx-warn">Slower than gigabit</span>' : '') : ''],
      ['Other adapters', ad.length > 1 ? esc(ad.slice(1).map(function (x) { return x.name + (x.linkMbps ? ' (' + x.linkMbps + ' Mbit/s)' : ''); }).join('; ')) : ''],
      ['Driver', nd ? esc(cap(nd.result || 'Checked')) + (nd.before || nd.after ? '<div class="nim-small">Before: ' + esc(nd.before || 'unknown') + (nd.after ? '. After: ' + esc(nd.after) : '') +
        (nd.drivers ? '. Drivers on the stick that name it: ' + esc(nd.drivers) : '') + '.</div>' : '') : null, n.reported ? (usb && DX.sentFrom && verCmp(DX.engine, DX.sentFrom.nicDriver) >= 0 ? usb : sentLine('nicDriver')) : ''],
      ['Driver file and version', nd && (nd.file || nd.version) ? esc([nd.file, nd.provider, nd.version, nd.date].filter(function (x) { return !!x; }).join(', ')) :
        sp && sp.nic && sp.nic.version ? esc([sp.nic.inf, sp.nic.provider, sp.nic.version, sp.nic.date].filter(function (x) { return !!x; }).join(', ')) : null, n.reported ? sentLine('nicDriverFile') : ''],
      ['Adapter tuning', nt ? esc(cap(nt.result || '')) + (nt.changed && [].concat(nt.changed).length ? '<div class="nim-small">Changed: ' + esc([].concat(nt.changed).join(', ')) + '</div>' : '') : null, n.reported ? (usb && DX.sentFrom && verCmp(DX.engine, DX.sentFrom.nicTune) >= 0 ? usb : sentLine('nicTune')) : ''],
      ['IP and prefix', net.ip ? esc(net.ip + (typeof net.prefixLength === 'number' ? '/' + net.prefixLength : '')) : ''],
      ['Gateway', esc(net.gateway || '')],
      ['DHCP server', net.dhcpServer !== undefined ? esc(net.dhcpServer || 'None') : null, noBoot],
      ['DNS suffix', net.dnsSuffix !== undefined ? esc(net.dnsSuffix || 'None given by DHCP') : null, noBoot],
      ['Domain controller', dc ? esc(dc) : null, noBoot],
      ['Office network', office],
      ['Public address', esc(n.publicIp || '')],
      ['TCP auto-tuning', tu && tu.autoTuning ? esc(cap(tu.autoTuning) + (tu.autoTuningNow ? ', set to ' + tu.autoTuningNow : '')) : null, n.reported ? sentLine('tuning') : ''],
      ['Power plan', tu && tu.powerPlan ? esc(tu.powerPlan + (tu.powerPlanNow ? ', set to ' + tu.powerPlanNow : '')) : null, n.reported ? sentLine('tuning') : '']
    ]) + '</section>';
    var wRun = w && (w.status === 'started' || w.status === 'progress');
    var dlSec = '<section class="dx-sec"><h3 class="dx-h">Windows Download ' + (w ? stTag(w.status) : '') + '</h3>' + (!w ? mutedP(DONE[job.state] ? 'This job did not download Windows.' : 'Not reached yet.') : wRun ? kvx([
      ['Now', esc(job.lastMessage || w.message || 'Working')],
      ['Step tries', w.stepTries > 1 ? esc(w.stepTries + ' (it started again)') : ''],
      ['Details', null, 'The speed, streams and time appear here when the step finishes.']
    ]) : kvx([
      ['Tool', w.tool ? esc(w.tool) + (w.toolFrom === 'message' ? ' <span class="dx-muted">(from the step\'s message)</span>' : '') : null, sentLine('downloadTool')],
      ['Speed', w.mbps !== null ? esc(w.mbps + ' MB/s') : ''],
      ['Streams', w.streams !== null ? esc(String(w.streams)) : ''],
      ['Duration', w.seconds !== null ? esc(dur(w.seconds)) : ''],
      ['Size', w.sizeGB ? esc(w.sizeGB + ' GB') : ''],
      ['Retries', w.attempts !== null ? esc(String(Math.max(0, w.attempts - 1))) : null, sentLine('downloadAttempts') + (w.stepTries > 1 ? ' The step ran ' + w.stepTries + ' times.' : '')],
      ['Route', esc(w.route === 'direct' ? 'Direct (no proxy)' : w.route === 'system' ? 'The system proxy' : w.route || '')],
      ['Resumed', w.resumedFrom ? esc('Yes, from ' + (w.resumedFrom / 1073741824).toFixed(1) + ' GB kept from an earlier try') : w.resumedFrom === 0 ? 'No, a fresh download' : ''],
      ['Image', esc(w.imageName + (w.index !== null && w.index !== undefined ? ', index ' + w.index : ''))],
      ['Message', w.status === 'failed' ? esc(w.message) : '']
    ])) + '</section>';
    var probe = n.reported && !sp ? '<section class="dx-sec" style="margin-bottom:0"><h3 class="dx-h">Download Test at Job Start</h3>' + mutedP(sentLine('speedProbe')) + '</section>' : '';
    if (sp && (sp.asIs || sp.error)) {
      var mb = function (x) { return x ? x.mbps + ' MB/s' + (x.cpu !== undefined && x.cpu >= 0 ? ' (processor ' + x.cpu + '%)' : '') : ''; };
      var adv = sp.nic && sp.nic.settings ? Object.keys(sp.nic.settings).map(function (k) { return k + ' ' + sp.nic.settings[k]; }).join(', ') : '';
      probe = '<section class="dx-sec" style="margin-bottom:0"><h3 class="dx-h">Download Test at Job Start</h3>' + (sp.error ? mutedP('The test did not run: ' + sp.error) : kvx([
        ['As is', esc(mb(sp.asIs))], ['Screen off', esc(mb(sp.noSplash))], ['IPv4 only', esc(mb(sp.ipv4))], ['From', esc(sp.asIs.ip || '')],
        ['Connect time', typeof sp.asIs.connectMs === 'number' && sp.asIs.connectMs >= 0 ? esc(sp.asIs.connectMs + ' ms') : ''],
        ['Adapter address', sp.net ? esc([sp.net.ip, sp.net.gateway ? 'gateway ' + sp.net.gateway : '', sp.net.dns ? 'DNS ' + sp.net.dns : '', sp.net.dhcp ? 'DHCP ' + sp.net.dhcp : ''].filter(function (x) { return !!x; }).join(', ')) : ''],
        ['Driver', sp.nic ? esc([sp.nic.adapter, sp.nic.provider, sp.nic.version, sp.nic.date, sp.nic.inf].filter(function (x) { return !!x; }).join(', ')) : ''],
        ['Adapter settings', adv ? '<span class="nim-mono">' + esc(adv) + '</span>' : '']
      ])) + '</section>';
    }
    return '<div class="dx-cols">' + netSec + dlSec + '</div>' + probe;
  }

  // ---------- Where the time went ----------
  function dxTime() {
    var t = DX.time || {}, rows = t.steps || [], max = 0, top = null;
    if (!rows.length && !t.setup) return '<div class="nim-empty">' + (DONE[job.state] ? 'No step finished in this job.' : 'No step has finished yet. Each step\'s time appears here as it finishes.') + '</div>';
    rows.forEach(function (r, i) { if (r.seconds > max) { max = r.seconds; top = i; } });
    if (t.setup && t.setup.seconds > max) { max = t.setup.seconds; top = 'gap'; }
    if (t.tail && t.tail.seconds > max) { max = t.tail.seconds; top = 'tail'; }
    var total = t.totalSeconds || null;
    var bar = function (cls, name, sub, secs) {
      var w = max ? Math.max(0.4, secs * 100 / max) : 0;
      return '<div class="dx-bar ' + cls + '"><span class="dx-bl"><b title="' + esc(name) + '">' + esc(name) + '</b><span>' + esc(sub) + '</span></span><span class="dx-bt"><i style="width:' + w.toFixed(1) + '%"></i></span>' +
        '<span class="dx-bv">' + esc(dur(secs)) + (total && secs ? '<span class="dx-pc">' + esc(secs * 100 / total < 1 ? '<1%' : Math.round(secs * 100 / total) + '%') + '</span>' : '') + '</span></div>';
    };
    var out = [], last = '', gapDone = false;
    var gap = function () {
      out.push('<div class="dx-ph">Windows Setup</div>' + bar('gap' + (top === 'gap' ? ' top' : ''), 'Windows setup', 'From the restart into Windows to the first report from Windows', t.setup.seconds));
      gapDone = true; last = 'setup';
    };
    rows.forEach(function (r, i) {
      if (t.setup && !gapDone && r.phase === 'firstboot') gap();
      if (r.phase !== last) { out.push('<div class="dx-ph">' + esc(PH[r.phase] || cap(r.phase)) + '</div>'); last = r.phase; }
      var sub = [localTime(r.start), r.status !== 'succeeded' ? (STT[r.status] || ['', cap(r.status)])[1] : '', r.tries > 1 ? 'ran ' + r.tries + ' times' : ''].filter(function (x) { return !!x; }).join(', ');
      out.push(bar((i === top ? 'top' : '') + (r.status === 'failed' ? ' bad' : ''), r.name, sub, r.seconds));
    });
    if (t.setup && !gapDone) gap();
    if (t.tail) out.push('<div class="dx-ph">Finish</div>' + bar('gap' + (top === 'tail' ? ' top' : ''), 'Until Ready', 'From the last step to Ready, while Windows finishes its setup', t.tail.seconds));
    var longest = top === 'gap' ? 'Windows setup' : top === 'tail' ? 'Until Ready' : top !== null ? rows[top].name : '';
    var head = (total ? 'From start to finish: <b>' + esc(dur(total)) + '</b>. ' : t.started && !DONE[job.state] ? 'Running for ' + esc(dur((Date.now() - new Date(t.started).getTime()) / 1000)) + ' so far. ' : '') +
      (longest ? 'The longest part: <b>' + esc(longest) + '</b>, ' + esc(dur(max)) + (total ? ' (' + Math.round(max * 100 / total) + '%)' : '') + '.' : '');
    var hw = hwWords(hwOf(rowsOf()));
    return '<p class="dx-lead">' + head + '</p>' + (hw.length ? '<div class="nim-msg warn">' + esc(hw.join(' ')) + '</div>' : '') + '<div class="dx-bars">' + out.join('') + '</div>' +
      '<p class="nim-hint" style="margin-top:12px">Each step is timed on the device\'s own clock within its phase; Windows setup is timed on ServiceNow\'s clock. The percent is the share of the whole job.</p>';
  }

  // ---------- Log viewer ----------
  var LV = { files: null, problem: '', loading: false, name: '', data: null, lines: [], groups: [], q: '', issues: false, shut: {}, err: '', built: false, seq: 0, warn: 0, errs: 0, steps: 0 };
  function lvShow() {
    if (!LV.built) {
      $('dxBody').innerHTML = '<div id="lvFiles"></div><div class="lv-view" id="lvView"></div>';
      LV.built = true;
      lvFilesDraw();
      lvFrame();
    }
    if (!LV.files && !LV.loading) lvList();
  }
  function lvList() {
    LV.loading = true;
    lvFilesDraw();
    dxApi('/logs').then(function (res) {
      LV.loading = false;
      if (res.status === 200 && res.json && res.json.files) { LV.files = res.json.files; LV.problem = res.json.problem || ''; }
      else { LV.files = LV.files || []; LV.problem = (res.json && res.json.error && res.json.error.message) || 'The logs could not be listed (HTTP ' + res.status + ').'; }
      lvFilesDraw();
      if (!LV.name) lvFrame();
    }).catch(function () { LV.loading = false; LV.problem = 'ServiceNow did not answer. Press Refresh to try again.'; lvFilesDraw(); });
  }
  function lvFilesDraw() {
    var el = $('lvFiles');
    if (!el) return;
    if (LV.loading && !LV.files) { el.innerHTML = '<p class="nim-hint" style="margin:0 0 14px">Listing the logs in Azure...</p>'; return; }
    var f = LV.files || [];
    el.innerHTML = (LV.problem ? '<div class="nim-msg warn">' + esc(LV.problem) + '</div>' : '') + (f.length
      ? '<div class="dx-scroll lv-files"><table class="data-table"><thead><tr><th>Log</th><th>What It Holds</th><th class="r">Size</th><th>Uploaded</th></tr></thead><tbody>' +
        f.map(function (x) {
          return '<tr data-lv="' + esc(x.name) + '" tabindex="0" class="' + (x.name === LV.name ? 'on' : '') + '"><td><span class="nim-mono lv-fn">' + esc(x.name) + '</span></td><td>' + esc(x.kind) +
            '</td><td class="r">' + esc(kb(x.size)) + '</td><td class="nw">' + esc(stamp(x.modified)) + '</td></tr>';
        }).join('') + '</tbody></table></div>'
      : LV.problem ? '' : '<div class="nim-empty" style="margin-bottom:14px">' + (DONE[job.state] || job.state === 'needs_attention' ? 'No logs arrived from this device.' : 'None yet. The device uploads its logs at each stage and whenever something fails.') + '</div>');
  }
  function lvFrame() {
    var v = $('lvView');
    if (!v) return;
    v.style.display = !LV.name && LV.files && !LV.files.length ? 'none' : '';
    if (!LV.name) { v.className = 'lv-view lv-none'; v.innerHTML = '<p class="nim-hint">Choose a log above to read it here.</p>'; return; }
    v.className = 'lv-view';
    v.innerHTML = '<div class="lv-bar"><div class="lv-id"><div class="lv-name">' + esc(LV.name) + '</div><div class="nim-small" id="lvMeta"></div></div>' +
      '<div class="lv-tools"><input class="nim-in lv-search" id="lvQ" type="search" placeholder="Search this log" aria-label="Search this log" value="' + esc(LV.q) + '">' +
      '<label class="lv-sw"><input type="checkbox" id="lvIssues"' + (LV.issues ? ' checked' : '') + '><span class="lv-track" aria-hidden="true"></span>Errors and warnings only</label>' +
      '<button class="btn btn-secondary btn-sm" type="button" id="lvFold">Collapse All</button>' +
      (window.nimInapp && window.nimInapp() ? '' : '<button class="btn btn-secondary btn-sm" type="button" id="lvDl">Download</button>') + '</div></div>' +
      '<div class="lv-sum" id="lvSum"></div><div class="lv-lines" id="lvLines" role="log" aria-label="Log lines" tabindex="0"></div>';
    lvDraw();
  }
  function lvOpen(name) {
    if (!name) return;
    LV.name = name; LV.data = null; LV.err = ''; LV.lines = []; LV.groups = []; LV.shut = {};
    var seq = ++LV.seq;
    lvFilesDraw();
    lvFrame();
    dxApi('/logs/' + encodeURIComponent(name)).then(function (res) {
      if (seq !== LV.seq) return;
      if (res.status === 200 && res.json && typeof res.json.text === 'string') { LV.data = res.json; lvParse(); }
      else LV.err = (res.json && res.json.error && res.json.error.message) || 'The log could not be read (HTTP ' + res.status + ').';
      lvDraw();
    }).catch(function () { if (seq === LV.seq) { LV.err = 'ServiceNow did not answer. Try again.'; lvDraw(); } });
  }
  // Engine and first boot logs: "yyyy-MM-dd HH:mm:ss [LEVEL] text", steps from "Step <id> (<type>): <name>" to "Step <id> done: ..."
  // (or failed), skipped steps as "Step <id> (<type>) skipped: ...". Lines without a time continue the line above.
  var LV_LINE = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d) (?:\[([A-Z]+)\] )?([\s\S]*)$/;
  var LV_START = /^Step (\S+) \(([^)]*)\)(?:: ([\s\S]*)| skipped: ([\s\S]*))$/, LV_END = /^Step (\S+) (done|failed): /;
  var LV_BAD = /\b(error|exception|failed|failure)\b/i;
  function lvParse() {
    var d = LV.data, off = d.clock && typeof d.clock.offsetSeconds === 'number' ? d.clock.offsetSeconds : null;
    var raw = d.text.split(/\r?\n/);
    if (raw.length && raw[raw.length - 1] === '') raw.pop();
    var lines = [], groups = [], g = null, prev = '', steps = 0, warn = 0, errs = 0;
    var open = function (kind, id, type, title) { g = { i: groups.length, kind: kind, id: id, type: type, title: title, status: kind === 'step' ? 'open' : '', t0: null, t1: null, warn: 0, err: 0, n: 0 }; groups.push(g); };
    for (var i = 0; i < raw.length; i++) {
      var s = raw[i], m = LV_LINE.exec(s), L = { n: i + 1, t: null, clock: '', level: '', lvl: '', text: s };
      if (m) {
        L.t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) + (off !== null ? off * 1000 : 0);
        L.clock = m[4] + ':' + m[5] + ':' + m[6];
        L.level = m[7] || '';
        L.text = m[8];
        L.lvl = /^(ERROR|FAIL|FAILED|FATAL)$/.test(L.level) ? 'e' : /^WARN(ING)?$/.test(L.level) ? 'w' : L.level === 'OK' ? 'ok' : (!L.level && LV_BAD.test(L.text) ? 'w' : '');
        prev = L.lvl === 'ok' ? '' : L.lvl;
      } else L.lvl = prev || (LV_BAD.test(s) ? 'w' : '');
      var st = m ? LV_START.exec(L.text) : null, en = m ? LV_END.exec(L.text) : null;
      if (st) {
        steps++;
        open('step', st[1], st[2], st[3] !== undefined ? st[3] : '');
        if (st[4] !== undefined) g.status = 'skipped';
      } else if (!g) open('start', '', '', '');
      else if (g.kind === 'step' && g.status !== 'open') open('between', '', '', '');
      L.g = g.i;
      g.n++;
      if (L.t !== null) { if (g.t0 === null) g.t0 = L.t; g.t1 = L.t; }
      if (L.lvl === 'w') { g.warn++; warn++; }
      if (L.lvl === 'e') { g.err++; errs++; }
      if (en && g.kind === 'step' && en[1] === g.id) g.status = en[2] === 'done' ? 'done' : 'failed';
      lines.push(L);
    }
    LV.lines = lines;
    LV.groups = steps ? groups : [];
    LV.steps = steps; LV.warn = warn; LV.errs = errs; LV.off = off;
  }
  function lvTime(t, withSeconds) {
    if (t === null || t === undefined) return '';
    var d = new Date(t);
    if (LV.off === null) return d.toISOString().slice(11, withSeconds ? 19 : 16);
    return d.toLocaleTimeString([], withSeconds ? { hour: 'numeric', minute: '2-digit', second: '2-digit' } : { hour: 'numeric', minute: '2-digit' });
  }
  function lvFull(t) { return LV.off === null ? '' : new Date(t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }); }
  function clockWords(c) {
    var f = c && c.from;
    return f === 'log' ? 'Times are in your time zone (from the log\'s clock line).' : f === 'timeline' ? 'Times are in your time zone, lined up with the timeline.' :
      f === 'upload' ? 'Times are in your time zone, worked out from the upload time.' : 'Times are as the device wrote them; its time zone is not known.';
  }
  function hl(text, q) {
    if (!q) return esc(text);
    var low = text.toLowerCase(), out = '', at = 0, i;
    while ((i = low.indexOf(q, at)) >= 0) { out += esc(text.slice(at, i)) + '<mark class="lv-hit">' + esc(text.slice(i, i + q.length)) + '</mark>'; at = i + q.length; }
    return out + esc(text.slice(at));
  }
  function lvRow(L, q) {
    return '<div class="lv-l' + (L.lvl ? ' ' + L.lvl : '') + '"><span class="lv-n">' + L.n + '</span><span class="lv-t"' + (L.t !== null && LV.off !== null ? ' title="' + esc(lvFull(L.t)) + '"' : '') + '>' +
      esc(L.t !== null ? lvTime(L.t, true) : '') + '</span><span class="lv-v">' + esc(L.level) + '</span><span class="lv-x">' + hl(L.text, q) + '</span></div>';
  }
  function lvHead(g, open, shown) {
    var st = g.status === 'done' ? ['ok', 'Done'] : g.status === 'failed' ? ['bad', 'Failed'] : g.status === 'skipped' ? ['', 'Skipped'] : g.kind === 'step' ? (DONE[job.state] ? ['', 'No finish line'] : ['run', 'Running']) : null;
    var s = g.kind === 'step' ? stepOf(g.id) : null;
    var title = g.kind === 'step' ? (g.title || (s && s.name) || g.type || g.id) : g.kind === 'start' ? 'Before the first step' : 'Between steps';
    var span = g.t0 !== null ? lvTime(g.t0, false) + (g.t1 - g.t0 >= 1000 ? ', ' + dur((g.t1 - g.t0) / 1000) : '') : '';
    return '<button type="button" class="lv-g" data-g="' + g.i + '" aria-expanded="' + (open ? 'true' : 'false') + '"><span class="chev">' + (open ? '&#9662;' : '&#9656;') + '</span>' +
      (g.kind === 'step' ? '<span class="lv-gid">' + esc(g.id) + '</span>' : '') + '<span class="lv-gn">' + esc(title) + '</span>' + (g.type ? '<span class="lv-gt">' + esc(g.type) + '</span>' : '') +
      (st ? '<span class="dx-tag ' + st[0] + '">' + st[1] + '</span>' : '') +
      (g.err ? '<span class="lv-ge e">' + g.err + (g.err === 1 ? ' error' : ' errors') + '</span>' : '') + (g.warn ? '<span class="lv-ge w">' + g.warn + (g.warn === 1 ? ' warning' : ' warnings') + '</span>' : '') +
      '<span class="lv-gm">' + esc(span) + (shown !== null ? ', ' + shown + (shown === 1 ? ' line' : ' lines') : '') + '</span></button>';
  }
  function lvNote(text, bad) { var n = $('lvMeta'); if (n) n.innerHTML = '<span class="' + (bad ? 'nim-badline' : 'nim-okline') + '">' + esc(text) + '</span>'; }
  function lvDraw() {
    var box = $('lvLines'), sum = $('lvSum'), meta = $('lvMeta'), fold = $('lvFold');
    if (!box) return;
    var d = LV.data;
    if (LV.err || !d) {
      sum.style.display = 'none';
      box.innerHTML = LV.err ? '<div class="nim-msg err" style="margin:14px">' + esc(LV.err) + '</div>' : '<p class="nim-hint lv-pad">Reading the log...</p>';
      return;
    }
    meta.textContent = d.kind + ', ' + kb(d.size) + ', uploaded ' + stamp(d.modified) + '. ' + clockWords(d.clock);
    var q = LV.q.toLowerCase(), only = LV.issues, filtering = !!q || only, out = [], shown = 0;
    var pass = function (L) { return (!only || L.lvl === 'w' || L.lvl === 'e') && (!q || L.text.toLowerCase().indexOf(q) >= 0); };
    if (d.truncated) out.push('<div class="nim-msg info lv-trunc">This log is ' + esc(kb(d.size)) + '. The viewer shows its last ' + esc(kb(d.shownBytes)) + ', numbered from where that part starts. Download gets the whole file.</div>');
    if (!LV.lines.length) out.push('<p class="nim-hint lv-pad">This log is empty.</p>');
    else if (!LV.groups.length) LV.lines.forEach(function (L) { if (pass(L)) { shown++; out.push(lvRow(L, q)); } });
    else {
      var by = {};
      LV.lines.forEach(function (L) { (by[L.g] = by[L.g] || []).push(L); });
      LV.groups.forEach(function (g) {
        var vis = (by[g.i] || []).filter(pass);
        if (filtering && !vis.length) return;
        var open = filtering || !LV.shut[g.i];
        shown += vis.length;
        out.push(lvHead(g, open, filtering ? vis.length : null));
        if (open) out.push(vis.map(function (L) { return lvRow(L, q); }).join(''));
      });
    }
    if (filtering && !shown) out.push('<p class="nim-hint lv-pad">No line matches' + (q ? ' "' + esc(LV.q) + '"' : '') + (only ? (q ? ' among the errors and warnings' : '. This log has no errors or warnings') : '') + '.</p>');
    box.innerHTML = out.join('');
    var total = LV.lines.length;
    sum.style.display = '';
    sum.innerHTML = '<span><b>' + total + '</b> ' + (total === 1 ? 'line' : 'lines') + '</span>' + (LV.steps ? '<span><b>' + LV.steps + '</b> ' + (LV.steps === 1 ? 'step' : 'steps') + '</span>' : '') +
      '<span class="' + (LV.errs ? 'e' : '') + '"><b>' + LV.errs + '</b> ' + (LV.errs === 1 ? 'error' : 'errors') + '</span><span class="' + (LV.warn ? 'w' : '') + '"><b>' + LV.warn + '</b> ' + (LV.warn === 1 ? 'warning' : 'warnings') + '</span>' +
      (filtering ? '<span>Showing <b>' + shown + '</b> of ' + total + '</span>' : '');
    if (fold) {
      fold.style.display = LV.groups.length ? '' : 'none';
      var anyOpen = LV.groups.some(function (g) { return !LV.shut[g.i]; });
      fold.textContent = anyOpen ? 'Collapse All' : 'Expand All';
      fold.disabled = filtering;
    }
  }
  function lvDownload(btn) {
    if (!LV.name || btn.disabled) return;
    btn.disabled = true;
    btn.textContent = 'Preparing...';
    var name = LV.name;
    dxApi('/logs/' + encodeURIComponent(name) + '/link').then(function (res) {
      btn.disabled = false;
      btn.textContent = 'Download';
      if (res.status === 200 && res.json && res.json.url) {
        var a = document.createElement('a');
        a.href = res.json.url;
        a.rel = 'noopener';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        lvNote('The download of ' + name + ' started. Its link works for ' + (res.json.minutes || 15) + ' minutes.');
      } else lvNote((res.json && res.json.error && res.json.error.message) || 'No download link came back (HTTP ' + res.status + ').', true);
    }).catch(function () { btn.disabled = false; btn.textContent = 'Download'; lvNote('ServiceNow did not answer. Try again.', true); });
  }
  // A log picked in the side card opens here.
  function lvFromSide(name) {
    dxTab = 'logs';
    dxDraw();
    lvOpen(name);
    var card = $('dxCard');
    if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function dxInit() {
    if (!D.admin || !D.api) return;
    var tabs = $('dxTabs'), body = $('dxBody'), qTimer = null;
    tabs.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-tab]') : null;
      if (!b) return;
      dxTab = b.getAttribute('data-tab');
      dxDraw();
    });
    tabs.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var list = Array.prototype.slice.call(tabs.querySelectorAll('button[data-tab]')), at = 0;
      list.forEach(function (b, i) { if (b.getAttribute('data-tab') === dxTab) at = i; });
      var next = list[(at + (e.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length];
      dxTab = next.getAttribute('data-tab');
      dxDraw();
      next.focus();
      e.preventDefault();
    });
    $('dxReload').addEventListener('click', function () {
      dxLoad(true);
      if (dxTab === 'logs') { LV.files = null; lvList(); if (LV.name) lvOpen(LV.name); }
    });
    body.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var row = t.closest('tr[data-lv]');
      if (row) { lvOpen(row.getAttribute('data-lv')); return; }
      var g = t.closest('.lv-g');
      if (g) { var i = parseInt(g.getAttribute('data-g'), 10); LV.shut[i] = !LV.shut[i]; lvDraw(); return; }
      if (t.id === 'lvFold') { var anyOpen = LV.groups.some(function (x) { return !LV.shut[x.i]; }); LV.groups.forEach(function (x) { LV.shut[x.i] = anyOpen; }); lvDraw(); return; }
      if (t.id === 'lvDl') lvDownload(t);
    });
    body.addEventListener('keydown', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('tr[data-lv]') : null;
      if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); lvOpen(row.getAttribute('data-lv')); }
    });
    body.addEventListener('input', function (e) {
      if (!e.target || e.target.id !== 'lvQ') return;
      var v = e.target.value;
      clearTimeout(qTimer);
      qTimer = setTimeout(function () { LV.q = v.replace(/^\s+|\s+$/g, ''); lvDraw(); }, 160);
    });
    body.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'lvIssues') { LV.issues = !!e.target.checked; lvDraw(); }
    });
    // The side card's log links open the viewer for admins (a modified click still opens the raw file).
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[data-log]') : null;
      if (!a || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      lvFromSide(a.getAttribute('data-log'));
    });
  }

  // (32) An Enrollment Repair job: its own view (the approved mockup's view 3), filled from GET tech/jobs/{id}.
  var EN_PILL = { repaired: 'p-ok', not_needed: 'p-ok', checked: '', needs_network: 'p-warn', needs_hybrid_join: 'p-warn', needs_reimage: 'p-warn', failed: 'p-bad' };
  var EN_RES = { ok: ['p-ok', 'OK'], fix: ['p-warn', 'To fix'], stop: ['p-bad', 'Stop'], info: ['', 'Note'] };
  var EN_PATH = { hybrid: 'The device is on the domain. The domain join stays as it is; the repair joins Microsoft Entra and enrolls in Intune again with the enrollment package.',
    entra: 'The device is not on the domain. The repair joins Microsoft Entra and enrolls in Intune again with the enrollment package.' };
  var EN_ERR = { '0x8018002b': 'the MDM user scope or the UPN', '0x80180014': 'an enrollment restriction', '0x80180026': 'the ConfigMgr enrollment flag',
    '0x80180018': 'no Intune license', '0x80180003': 'enrollment not allowed', '0x80180002': 'the device could not authenticate',
    '0x80180013': 'the device limit', '0x8018000a': 'already enrolled' };
  function enSent(s) { s = String(s || ''); return s && !/[.!?:)]$/.test(s) ? s + '.' : s; }
  function enPill(cls, text) { return '<span class="jb-pill ' + cls + '">' + esc(text) + '</span>'; }
  function renderEnroll() {
    var E = job.enroll || {}, ev = job.events || [], i, html = '', last = {}, dn = E.deviceName || job.deviceName || '', boot = job.jobKind === 'repair';
    $('jobEyebrow').textContent = 'Enrollment Repair';
    $('jobTitle').textContent = job.jobNumber || 'Enrollment Repair';
    $('jobSub').textContent = (dn ? dn + ', ' : '') + 'serial ' + (job.serial || '') + '. ' + (boot ? 'Repair from the Nimbus boot menu: nothing on the device is erased.' : E.mode === 'check' ? 'Check only: nothing on the device changes.' : 'Repair: a check runs first, and nothing on the device is erased.');
    $('jobKpis').innerHTML = '';
    for (i = 0; i < ev.length; i++) if (ev[i].phase === 'enroll' && ev[i].step) last[ev[i].step] = ev[i];
    var out = E.outcome ? enPill(EN_PILL[E.outcome] || '', E.outcomeText || E.outcome) : enPill(job.state === 'cancelled' ? 'p-quiet' : 'p-wait', E.stateText || job.state);
    var said = E.why || (E.current ? 'Now: ' + E.current.name + '.' : E.codeExpiresAt ? 'Waiting for the script to use the code, until ' + stamp(E.codeExpiresAt) + '.' : job.lastMessage || '');
    html += '<div class="card"><div class="card-body"' + (boot ? ' style="display:flex;gap:10px 16px;align-items:center;justify-content:space-between;flex-wrap:wrap"' : '') + '><p style="margin:0">' + out + ' ' + esc(said) + '</p>' +
      (boot ? '<button type="button" class="btn btn-secondary btn-sm" id="jobEnReport">Copy Problem Report</button>' : '') + '</div></div>';
    var steps = (E.steps || []).filter(function (s) { return E.mode !== 'check' || s.id === 'e1'; }), sl = '';
    // (42) A repair from the boot menu lists the parts its two steps reported, in the boot image, then in Windows before sign-in.
    var bp = boot ? E.parts || [] : [];
    for (i = 0; i < bp.length; i++) {
      var pw = { done: ['p-ok', 'Done'], failed: ['p-bad', 'Failed'], running: ['p-wait', 'Running'] }[bp[i].status] || ['p-quiet', bp[i].status || ''];
      var took = bp[i].status !== 'running' ? enTook(bp[i].started, bp[i].updated) : '';
      sl += '<li>' + enPill(pw[0], pw[1]) + '<span class="en-t"><b>' + esc(bp[i].name || bp[i].id) + '</b>' + (took ? '<span class="nim-hint">, took ' + took + '</span>' : '') + (bp[i].text ? '<br><span class="nim-hint">' + esc(bp[i].text) + '</span>' : '') + '</span></li>';
    }
    for (i = 0; i < steps.length; i++) {
      var e = last[steps[i].id], st = e ? e.status : (E.current && E.current.id === steps[i].id ? 'running' : 'waiting');
      var cls = st === 'succeeded' ? 'p-ok' : st === 'failed' ? 'p-bad' : st === 'started' || st === 'running' || st === 'progress' ? 'p-wait' : 'p-quiet';
      var word = { succeeded: 'Done', failed: 'Failed', skipped: 'Skipped', started: 'Running', progress: 'Running', running: 'Running', waiting: 'Not yet' }[st] || st;
      sl += '<li>' + enPill(cls, word) + '<span class="en-t"><b>' + esc(steps[i].name) + '</b>' + (e && e.message ? '<br><span class="nim-hint">' + esc(e.message) + '</span>' : '') + '</span></li>';
    }
    var ch = boot ? [] : E.checks || [], cl = '', fk;
    if (boot && E.found) for (fk in E.found) if (E.found.hasOwnProperty(fk)) cl += '<li><span class="en-t"><b>' + esc(fk) + '</b>: ' + esc(typeof E.found[fk] === 'object' ? JSON.stringify(E.found[fk]) : String(E.found[fk])) + '</span></li>';
    for (i = 0; i < ch.length; i++) {
      var r = EN_RES[ch[i].result] || ['', ch[i].result || ''];
      cl += '<li>' + enPill(r[0], r[1]) + '<span class="en-t"><b>' + esc(ch[i].area || ch[i].id) + '</b>: ' + esc(enSent(ch[i].text)) + (ch[i].fix ? '<br><span class="nim-hint">' + esc(enSent(ch[i].fix)) + '</span>' : '') + '</span></li>';
    }
    var pathText = EN_PATH[E.path] || '';
    if (cl && pathText) cl = '<li>' + enPill('', E.path === 'hybrid' ? 'On the domain' : 'Entra only') + '<span class="en-t">' + esc(pathText) + '</span></li>' + cl;
    var kv = function (k, v) { return v ? '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>' : ''; };
    var en = E.enrolled || null, mm = ((job.manufacturer || '') + ' ' + (job.model || '')).trim();
    var det = kv('Device', (dn || 'Name not known') + ', serial ' + (job.serial || '')) + kv('Model', mm) +
      kv('Mode', boot ? 'Repair from the boot menu' : E.mode === 'check' ? 'Check only' : 'Repair (a check runs first)') + kv('Case', E.caseId || '') + kv('Started', job.started ? stamp(job.started) : '') + kv('Finished', job.finished ? stamp(job.finished) : '') +
      kv('Windows error', E.errorCode ? E.errorCode + (EN_ERR[E.errorCode] ? ', ' + EN_ERR[E.errorCode] : '') : '') +
      kv('Script', E.scriptVersion ? 'NimbusEnroll.ps1 ' + E.scriptVersion : '') + kv('Package', E.packageReleased ? (boot ? 'Released once, at ' : 'Released once after a clean check, at ') + stamp(E.packageReleased) : E.mode === 'repair' && DONE[job.state] ? 'Not used' : '') +
      kv('Recovery key', E.keyReleased ? 'Released once to unlock the drive, at ' + stamp(E.keyReleased) : '') +
      kv('Entra device', en && en.entraDeviceId ? en.entraDeviceId : '') + kv('Intune device', en && en.intuneDeviceId ? en.intuneDeviceId : '') + kv('First check-in', en && en.checkIn ? stamp(en.checkIn) : '');
    var tl = '';
    for (i = ev.length - 1; i >= 0; i--) if (ev[i].message) tl += '<li><span class="nim-hint" style="flex:none;min-width:96px">' + esc(stamp(ev[i].received)) + '</span><span class="en-t">' + esc(ev[i].message) + '</span></li>';
    html += '<div class="nim-grid"><div>' +
      '<div class="card"><div class="card-header"><span class="card-title">Steps</span><span class="nim-act"><span class="nim-hint">' + (DONE[job.state] ? 'Finished' : 'Live, updates every few seconds') + '</span></span></div><div class="card-body">' + (sl ? '<ul class="en-list">' + sl + '</ul>' : '<p class="nim-hint" style="margin:0">Nothing yet.</p>') + '</div></div>' +
      '<div class="card"><div class="card-header"><span class="card-title">' + (boot ? 'What the Repair Found' : 'Check Report') + (E.verdictText ? '<span class="nim-sub">' + esc(E.verdictText) + '</span>' : '') + '</span></div><div class="card-body">' + (cl ? '<ul class="en-list">' + cl + '</ul>' : '<p class="nim-hint" style="margin:0">' + (boot ? 'What the repair found shows here once it has read the device.' : 'The check report shows here once the script has checked the device.') + '</p>') + '</div></div>' +
      '</div><div>' +
      '<div class="card"><div class="card-header"><span class="card-title">Details</span></div><div class="card-body"><dl class="nim-kv">' + det + '</dl></div></div>' +
      (boot ? '<div class="card"><div class="card-header"><span class="card-title">Logs<span class="nim-sub">Kept with the job, so a problem can be fixed in an update</span></span><span class="nim-act"><button class="btn btn-secondary btn-sm" type="button" id="jobEnLogsReload">Refresh</button></span></div><div class="card-body" id="jobEnLogs"><p class="nim-hint" style="margin:0">Loading...</p></div></div>' : '') +
      '<div class="card"><div class="card-header"><span class="card-title">Timeline</span></div><div class="card-body">' + (tl ? '<ul class="en-list">' + tl + '</ul>' : '<p class="nim-hint" style="margin:0">Nothing yet.</p>') + '</div></div>' +
      '</div></div>';
    var hs = job.history || [], hr = '';
    for (i = 0; i < hs.length; i++) {
      var h = hs[i], hp = h.kind === 'enroll' || h.kind === 'repair' ? enPill(h.outcome ? EN_PILL[h.outcome] || '' : 'p-quiet', h.text) : enPill(h.state === 'ready' || h.state === 'closed' ? 'p-ok' : 'p-quiet', h.text);
      hr += '<tr><td>' + esc(stamp(h.when)) + '</td><td><a class="nim-link" href="intune_imaging_job.do?job=' + encodeURIComponent(h.jobId) + '">' + esc(h.number) + '</a></td><td>' + esc(h.kind === 'repair' ? 'Boot menu repair' : h.kind === 'enroll' ? (h.mode === 'check' ? 'Check' : 'Repair') : 'Imaging') + '</td><td>' + hp + '</td><td>' + esc(h.why || '') + '</td></tr>';
    }
    html += '<div class="card"><div class="card-header"><span class="card-title">Repairs on This Device</span></div><div class="card-body">' + (hr ? '<table class="en-tbl"><thead><tr><th>When</th><th>Job</th><th>Mode</th><th>Outcome</th><th>Why</th></tr></thead><tbody>' + hr + '</tbody></table>' : '<p class="nim-hint" style="margin:0">Repairs and images of this serial show here once the page has loaded.</p>') + '</div></div>';
    $('jobEnroll').innerHTML = html;
    $('jobEnroll').style.display = '';
    $('jobMain').style.display = 'none';
    if (boot && D.api) { if (job.state !== logsFor) loadLogs(); else drawLogs(); }
  }
  function enTook(a, b) {
    var s = Math.round((new Date(b).getTime() - new Date(a).getTime()) / 1000);
    return isNaN(s) || s < 0 ? '' : s < 60 ? s + ' s' : Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + (s % 60) + ' s' : '');
  }
  // (42) Copy Problem Report: the repair in a few plain lines, for a fix in the next Nimbus update. No key or code is ever in it.
  function enReport(btn) {
    var E = job.enroll || {}, L = [], i, f = E.found || {}, k, fs = [], mm = ((job.manufacturer || '') + ' ' + (job.model || '')).trim();
    var took = job.started && job.finished ? enTook(job.started, job.finished) : '';
    L.push('Nimbus enrollment repair ' + (job.jobNumber || '') + ': ' + (E.outcomeText || E.stateText || job.state) + (took ? ' in ' + took : ''));
    L.push('Device: ' + [(E.deviceName || job.deviceName || 'name not known'), 'serial ' + (job.serial || ''), mm].filter(Boolean).join(', '));
    if (job.started) L.push('Started: ' + stamp(job.started) + (job.finished ? ', finished ' + stamp(job.finished) : ''));
    for (k in f) if (f.hasOwnProperty(k)) fs.push(k + ' ' + (typeof f[k] === 'object' ? JSON.stringify(f[k]) : String(f[k])));
    if (fs.length) L.push('Found: ' + fs.join('; '));
    for (i = 0; i < (E.parts || []).length; i++) { var p = E.parts[i], t = enTook(p.started, p.updated); L.push('  ' + (p.step || '') + ' ' + (p.name || p.id) + ': ' + (p.status || '') + (t && p.status !== 'running' ? ', ' + t : '') + (p.text ? ', ' + p.text : '')); }
    if (E.errorCode) L.push('Windows error: ' + E.errorCode + (EN_ERR[E.errorCode] ? ', ' + EN_ERR[E.errorCode] : ''));
    if (E.why) L.push('Why: ' + E.why);
    if (LOGS && LOGS.files) L.push('Logs: ' + (LOGS.files.map(function (x) { return x.name; }).join(', ') || 'none uploaded'));
    var text = L.join(String.fromCharCode(10)), done = function () { btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = 'Copy Problem Report'; }, 1600); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { note('warn', 'The browser did not allow copying. Try again, or select the steps and copy them by hand.'); });
    else note('warn', 'The browser did not allow copying. Select the steps and copy them by hand.');
  }

  function render() {
    if (job.jobKind === 'enroll' || job.jobKind === 'repair') { renderEnroll(); return; }
    KIND.vpn[0] = job.imaging && job.imaging.waitKind === 'dashboardSetup' ? 'Dashboard setup' : 'VPN sign-in';
    var R = rowsOf(), T = timeOf(), md = mode();
    header(R, md); kpis(R, T, md); banner(R, md); strip(R, T, md); hwNote(R); winCard(); steps(R, T, md); screenPanel(); gateCard(R, md); after(); cards(R); cert();
    if (D.api && job.state !== logsFor) loadLogs();
    $('jobMain').style.display = '';
    $('jobLive').textContent = DONE[job.state] ? 'Finished' : 'Live, updates every few seconds';
    dxTick();
  }

  function refresh() {
    // The first answer replaces the events from the page; after that only new ones come back.
    var from = synced ? job.events.length : 0;
    api('GET', '/tech/jobs/' + encodeURIComponent(job.jobId) + (from ? '?from=' + from : '')).then(function (res) {
      if (res.status !== 200 || !res.json || !res.json.jobId) return;
      var j = res.json;
      if (j.jobKind) job.jobKind = j.jobKind;
      if (j.enroll) job.enroll = j.enroll;
      if (j.history) job.history = j.history;
      ['state', 'percent', 'control', 'deviceName', 'kind', 'started', 'finished', 'handover', 'lastMessage', 'sanitization', 'certificate', 'imaging', 'showedCode', 'showedCodeText', 'intune', 'handoff', 'software', 'entraGroups', 'entraCleanup', 'azureBootTest', 'driversLearned', 'learnedRules', 'health', 'screens', 'cancelLabel', 'cancelled'].forEach(function (k) { if (j[k] !== undefined) job[k] = j[k] === null ? '' : j[k]; });
      job.etaLeft = typeof j.etaLeft === 'number' ? j.etaLeft : null; job.etaGot = Date.now();
      if (j.events) job.events = from ? job.events.concat(j.events) : j.events;
      synced = true;
      render();
    }).catch(function () { /* next tick */ }).then(function () {
      if (!DONE[job.state]) pollTimer = setTimeout(refresh, document.hidden ? 15000 : 3000);
    });
  }

  function control(cmd, btn) {
    if (busy) return;
    busy = true;
    var all = document.querySelectorAll('button[data-cmd]');
    for (var i = 0; i < all.length; i++) all[i].disabled = true;
    btn.textContent = cmd === 'retry' ? 'Retrying...' : cmd === 'keep-waiting' ? 'Sending...' : 'Skipping...';
    // Draw the buttons again after the answer, whatever it is.
    var redraw = function () { ['jobCtl', 'jobBanner'].forEach(function (id) { var el = $(id); if (el) el.__h = null; }); render(); };
    api('POST', '/tech/jobs/' + encodeURIComponent(job.jobId) + '/control', { command: cmd }).then(function (res) {
      busy = false;
      if (res.status === 200) {
        if (cmd === 'keep-waiting') {
          job.state = (res.json && res.json.state) || 'first_boot';
          if (job.personWait && res.json && res.json.capAt) { job.personWait.capAt = res.json.capAt; job.personWait.over = false; }
          note('ok', 'The job waits 3 more days' + (res.json && res.json.capAt ? ', until ' + esc(dayStamp(utc(res.json.capAt))) : '') + '. The device can still report until then.');
          redraw();
          return;
        }
        job.control = cmd;
        var wk = btn.getAttribute('data-wait');
        if (wk && job.state === 'needs_attention') job.state = 'first_boot';
        note('ok', wk ? 'Skip sent. The device skips the ' + (wk === 'dashboardSetup' ? 'dashboard setup' : 'sign-in') + ' the next time it reports.' : cmd === 'retry' ? 'Retry sent. The device tries the step again at its next check, within a few seconds.' :
          (btn.getAttribute('data-vpn') ? 'Skip sent. The device skips the VPN sign-in at its next check, within a few seconds.' : 'Skip sent. The device moves past the step at its next check, within a few seconds.'));
        redraw();
        return;
      }
      var e = (res.json && res.json.error) || {};
      note('err', esc(e.message || ('That did not go through (HTTP ' + res.status + ').')));
      redraw();
    }).catch(function () {
      busy = false;
      note('err', 'ServiceNow did not answer. Check your connection and try again.');
      redraw();
    });
  }

  function init() {
    if (!job) {
      var msg = { none: 'Open a job from the <a class="nim-link" href="intune_imaging_jobs.do">jobs list</a>.',
        missing: 'There is no job with that number, or you cannot see it. Find it in the <a class="nim-link" href="intune_imaging_jobs.do">jobs list</a>.',
        server: 'Something went wrong loading this job. Reload the page, and if it keeps happening, tell a Nimbus admin.' };
      note(D.error === 'none' ? 'info' : 'warn', msg[D.error] || msg.missing);
      return;
    }
    job.events = job.events || [];
    if (window.nimInapp && window.nimInapp() && $('jobCertPrint')) $('jobCertPrint').textContent = 'View';
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t) return;
      if (t.id === 'jobLogsReload' || t.id === 'jobEnLogsReload') loadLogs();
      if (t.id === 'jobEnReport') { enReport(t); return; }
      var al = t.closest ? t.closest('a[data-applog]') : null;
      if (al) { e.preventDefault(); appLog(al.getAttribute('data-applog')); return; }
      if (t.id === 'jobCertPrint') printCert();
      if (!t.closest) return;
      // (58b) The Screen panel and its viewer.
      var vb = t.closest('#jobVw [data-vw]');
      if (vb) {
        var vk = vb.getAttribute('data-vw');
        if (vk === 'close') SCR.vw = null;
        else if (vk === 'prev') vwMove(-1);
        else if (vk === 'next') vwMove(1);
        else if (vk === 'size') SCR.actual = !SCR.actual;
        vwDraw(vk === 'close' ? '' : vk);
        return;
      }
      if (t.closest('#jobVw .pic') && t.tagName !== 'IMG') { SCR.vw = null; vwDraw(''); return; }
      var sv = t.closest('#jobScr [data-scr]');
      if (sv) {
        e.preventDefault();
        var sx = shots()[parseInt(sv.getAttribute('data-scr'), 10)];
        if (sx) { SCR.from = sv.getAttribute('data-scr'); SCR.vw = sx.id; SCR.actual = false; vwDraw(''); }
        return;
      }
      var sr = t.closest('[data-scrretry]');
      if (sr) { var rid = sr.getAttribute('data-scrretry'); SCR.retry[rid] = (SCR.retry[rid] || 0) + 1; delete SCR.bad[rid]; screenPanel(); return; }
      var sg = t.closest('[data-scrgo]');
      if (sg) { e.preventDefault(); goStep(sg.getAttribute('data-scrgo')); return; }
      // Retry, Skip This Step and Skip the VPN Sign-In, wherever they show (header, failure box, VPN wait).
      var cmd = t.closest('button[data-cmd]');
      if (cmd && !cmd.disabled) { control(cmd.getAttribute('data-cmd'), cmd); return; }
      var cp = t.closest('button[data-dn]');
      if (cp) {
        var dn = cp.getAttribute('data-dn'), done = function () { cp.textContent = 'Copied'; };
        try { navigator.clipboard.writeText(dn).then(done, function () { note('warn', 'The browser did not allow copying. The path is ' + esc(dn) + '.'); }); }
        catch (x) { note('warn', 'The browser did not allow copying. The path is ' + esc(dn) + '.'); }
        return;
      }
      // A tap on a strip segment names it under the strip (touch screens have no hover title).
      var seg = t.closest('.jb-seg[data-tip]');
      if (seg) {
        SEG_TIP = SEG_TIP === seg.getAttribute('data-tip') ? '' : seg.getAttribute('data-tip');
        if ($('jobSegTip')) $('jobSegTip').textContent = SEG_TIP;
        return;
      }
      var row = t.closest('.jb-sth[data-key]');
      if (row) {
        OPEN[row.getAttribute('data-key')] = row.getAttribute('aria-expanded') !== 'true';
        steps(rowsOf(), timeOf(), mode());
        var again = $('jobSteps').querySelector('.jb-sth[data-key="' + row.getAttribute('data-key').replace(/["\\]/g, '') + '"]');
        if (again) again.focus();
        return;
      }
      if (t.id === 'jobNotesBtn') {
        NOTES = !NOTES;
        try { window.localStorage.setItem('nimJobNotes', NOTES ? '1' : '0'); } catch (x) { /* a convenience only */ }
        steps(rowsOf(), timeOf(), mode());
      }
    });
    // (58b) A picture's size once it loads, and a picture that could not be loaded (load and error do not bubble: capture).
    document.addEventListener('load', function (e) {
      var im = e.target, id = im && im.getAttribute ? im.getAttribute('data-scrimg') : null;
      if (!id || SCR.dim[id] || !im.naturalWidth) return;
      SCR.dim[id] = im.naturalWidth + ' by ' + im.naturalHeight;
      screenPanel();
      var vs = $('jobVw') ? $('jobVw').querySelector('.tt .s') : null, cur = SCR.vw === id ? shots().filter(function (y) { return y.id === id; })[0] : null;
      if (vs && cur) vs.textContent = shotWhen(cur) + ' ' + shotSize(cur);
    }, true);
    document.addEventListener('error', function (e) {
      var im = e.target, id = im && im.getAttribute ? im.getAttribute('data-scrimg') : null;
      if (!id || SCR.bad[id] || (im.closest && im.closest('#jobVw'))) return;
      SCR.bad[id] = true;
      screenPanel();
    }, true);
    document.addEventListener('keydown', function (e) {
      var kt = e.target;
      if (SCR.vw === null && (e.key === 'Enter' || e.key === ' ') && kt && kt.getAttribute && kt.getAttribute('data-scr') !== null && kt.tagName === 'A') { e.preventDefault(); kt.click(); return; }
      if (SCR.vw === null) return;
      if (e.key === 'Escape') { SCR.vw = null; vwDraw(''); }
      else if (e.key === 'ArrowLeft' && vwMove(-1)) vwDraw('');
      else if (e.key === 'ArrowRight' && vwMove(1)) vwDraw('');
    });
    dxInit();
    render();
    // The first ask comes at once: it brings each event's details (the page's own copy has none). A Ready job asks once:
    // ServiceNow checks then whether the device has reached IntuneSync and Intune. A running job keeps asking.
    if (D.api) refresh();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
