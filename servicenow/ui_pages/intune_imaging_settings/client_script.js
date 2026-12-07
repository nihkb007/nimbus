// The page styles kept out of the page markup (size limit), added where the page's own styles end; see nim_pages.js.
(function () {
  var R = [".st{container:st/inline-size;--st-acc:var(--btn-pri-bg);--st-acc-ink:var(--btn-pri-ink);--st-acc-bg:color-mix(in srgb,var(--btn-pri-bg) 13%,transparent);--st-acc-line:color-mix(in srgb,var(--btn-pri-bg) 55%,transparent)}",".st [hidden]{display:none!important}",".st-m0{margin:0!important}",".st-mt{margin-top:10px}",".st-mt6{margin-top:6px}",".st-mb{margin-bottom:12px}",".st-ml{margin-left:auto}",".st-pb0{padding-bottom:0}",".st-pt0{padding-top:0}",".st-w100{width:100%}",".st-w50{width:50%}",".st-w60{width:60%}",".st-w70{width:70%}",".st-w80{width:80%}",".st-auto{width:auto}",".st-f12{font-size:12px}",".st-block{display:block;margin-bottom:8px}",".st-between{justify-content:space-between}",".st-bb{border-bottom:1px solid var(--border)}",".st-r{text-align:right}",".st-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}",".st-faint{color:var(--text2);font-weight:400;font-size:12.5px}",".st-badtx{color:var(--fg-red)}",".st-oktx{color:var(--fg-green)}",".st-warntx{color:var(--fg-amber)}",".st-acctx{color:var(--st-acc)}",".st-status{display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;padding:9px 14px;margin:0 0 14px;border:1px solid var(--border);border-radius:10px;background:var(--surface2);font-size:13px}",".st-status button{border:0;background:none;padding:0;cursor:pointer;display:inline-flex;gap:7px;align-items:center;color:var(--text);font:inherit;min-height:0;text-align:left}",".st-status button:hover{color:var(--heading);text-decoration:underline}",".st-dot{width:8px;height:8px;border-radius:50%;background:var(--text2);flex:none;display:inline-block}",".st-dot.ok{background:var(--fg-green)}",".st-dot.warn{background:var(--fg-amber)}",".st-dot.bad{background:var(--fg-red)}",".st-dot.acc{background:var(--st-acc)}",".st-wrap{display:grid;grid-template-columns:220px minmax(0,1fr);gap:20px;align-items:start}",".st-nav{position:sticky;top:12px;display:grid;gap:4px;font-size:13px;min-width:0}",".st-search{position:relative}",".st-search input{width:100%;box-sizing:border-box;border:1px solid var(--border);background:var(--card);color:var(--text);border-radius:8px;padding:8px 30px 8px 32px;min-height:36px;font:inherit;outline:none}",".st-search input:focus{border-color:var(--blue)}",".st-search svg{position:absolute;left:10px;top:11px;color:var(--text2)}",".st-search kbd{position:absolute;right:8px;top:8px;font:11px Consolas,monospace;color:var(--text2);border:1px solid var(--border);border-radius:4px;padding:1px 5px}",".st-chgt{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin:6px 0 4px;color:var(--text2);cursor:pointer;background:none;width:100%;text-align:left;font:inherit;min-height:0}",".st-chgt b{color:var(--heading)}",".st-chgt[aria-pressed=\"true\"]{border-color:var(--blue);color:var(--blue);background:var(--info-bg)}",".st-navg{display:grid;gap:2px;position:relative}",".st-navg h6{margin:12px 10px 2px;font-size:10.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--text2)}",".st-si{display:flex;align-items:center;gap:9px;padding:7px 10px;border:0;border-radius:8px;background:none;color:var(--text2);cursor:pointer;white-space:nowrap;font:inherit;text-align:left;min-height:0;width:100%}",".st-si svg{flex:none;opacity:.8}",".st-si:hover{background:var(--surface2);color:var(--heading)}",".st-si.on{background:var(--surface2);color:var(--heading);box-shadow:inset 3px 0 var(--st-acc)}",".st-ct{margin-left:auto;font-size:11px;font-weight:800;border-radius:999px;padding:1px 7px;color:var(--st-acc-ink);background:var(--st-acc)}",".st-h3 .st-ct{margin-left:0}",".st-ct.bad{background:var(--fg-red)}",".st-ct.warn{background:var(--fg-amber)}",".st-ud{width:7px;height:7px;border-radius:50%;background:var(--st-acc);margin-left:auto}",".st-content{min-width:0;display:grid;gap:16px}",".st-sec{display:grid;gap:16px;min-width:0}",".st-sech h2{margin:0;font-size:19px;color:var(--heading)}",".st-sech p{margin:2px 0 0;color:var(--text2);font-size:13px;max-width:720px}",".st .st-card{margin:0;min-width:0;container-type:inline-size;padding:0}",".st-card.st-dirty{box-shadow:inset 3px 0 var(--st-acc)}",".st-hd{display:flex;align-items:center;justify-content:space-between;gap:8px 14px;flex-wrap:wrap;padding:12px 18px;border-bottom:1px solid var(--border)}",".st-h3{margin:0;font-size:15px;font-weight:700;color:var(--heading);display:flex;gap:8px;align-items:center;flex-wrap:wrap}",".st-s{display:block;font-size:12.5px;color:var(--text2);font-weight:400;margin-top:2px}",".st-ctl{display:flex;gap:8px;flex-wrap:wrap;align-items:center}",".st-bd{padding:14px 18px}",".st-bd0{padding-top:0}",".st-ft{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 18px;border-top:1px solid var(--border);font-size:12.5px;color:var(--text2)}",".st-utag{font-size:11px;font-weight:800;color:var(--st-acc-ink);background:var(--st-acc);border-radius:6px;padding:1px 7px}",".st-cmsg{font-size:12.5px;font-weight:600}",".st-cmsg.ok{color:var(--fg-green)}",".st-cmsg.bad{color:var(--fg-red)}",".st-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}",".st-stack{display:grid;gap:16px;min-width:0;align-content:start}",".st-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,.85fr);gap:6px 20px;padding:12px 0;border-bottom:1px solid var(--border)}",".st-row:last-child{border-bottom:0}","@container (max-width:560px){.st-row{grid-template-columns:minmax(0,1fr)}.st-help{grid-template-columns:minmax(0,1fr)!important}.st-ev{grid-template-columns:minmax(0,1fr)!important}}",".st-sn{font-size:13px;font-weight:700;color:var(--heading);display:flex;gap:7px;align-items:center;flex-wrap:wrap}",".st-sk{font-family:Consolas,'Cascadia Mono',monospace;font-size:11.5px;color:var(--text2);margin-top:1px;overflow-wrap:anywhere;font-weight:400}",".st-sp{margin:3px 0 0;font-size:12.5px;color:var(--text2);line-height:1.5}",".st-ib{width:18px;height:18px;border-radius:50%;border:1px solid var(--border);background:var(--surface2);color:var(--text2);font:italic 700 11px Georgia,serif;cursor:pointer;padding:0;min-height:0;flex:none}",".st-ib[aria-expanded=\"true\"]{color:var(--blue);border-color:var(--blue)}",".st-help{grid-column:1/-1;font-size:12.5px;padding:9px 12px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);display:grid;grid-template-columns:120px minmax(0,1fr);gap:4px 12px;line-height:1.5;overflow-wrap:anywhere}",".st-help b{color:var(--text2);font-weight:600}",".st-tg{font-size:11px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;border-radius:5px;padding:1px 6px;border:1px solid}",".st-tg.chg{color:var(--blue);border-color:var(--blue)}",".st-tg.risk{color:var(--fg-red);border-color:var(--fg-red);background:var(--err-bg)}",".st-su{display:flex;justify-content:space-between;gap:10px;margin-top:4px;font-size:12px;color:var(--text2)}",".st-ferr{font-size:12px;color:var(--fg-red);margin-top:4px}",".st-ferr:empty{display:none}",".st-lnk{border:0;background:none;color:var(--blue);font:inherit;font-size:12.5px;cursor:pointer;padding:0;min-height:0;font-weight:600}",".st-lnk:hover{text-decoration:underline}",".st-dtxt{border:0;background:none;color:var(--fg-red);font:inherit;font-size:13px;font-weight:600;cursor:pointer;padding:4px 2px;min-height:0}",".st-dtxt:disabled{opacity:.5;cursor:default}",".st .nim-in.st-bad{border-color:var(--fg-red)}",".st-pw{max-width:320px;flex:1 1 200px}",".st-tog{display:inline-flex;align-items:center;gap:9px;background:none;border:0;cursor:pointer;padding:4px 0;color:var(--text2);font:inherit;font-size:13px;min-height:0}",".st-tog i{width:34px;height:19px;border-radius:999px;background:var(--surface2);border:1px solid var(--border);position:relative;flex:none;box-sizing:border-box}",".st-tog i::after{content:\"\";position:absolute;top:2px;left:2px;width:13px;height:13px;border-radius:50%;background:var(--text2);transition:left .15s}",".st-tog[aria-checked=\"true\"] i{background:var(--st-acc-bg);border-color:var(--st-acc)}",".st-tog[aria-checked=\"true\"] i::after{left:17px;background:var(--st-acc)}",".st-tog[aria-checked=\"true\"]{color:var(--heading)}",".st-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr));gap:10px}",".st-tile{background:var(--card);border:1px solid var(--border);border-radius:10px;padding:11px 13px;min-width:0}",".st-tile .k{font-size:11.5px;color:var(--text2);font-weight:600;display:flex;gap:7px;align-items:center}",".st-tile .v{font-size:14px;font-weight:700;color:var(--heading);margin-top:5px}",".st-tile .d{font-size:12px;color:var(--text2);margin-top:2px;overflow-wrap:anywhere}",".st-pill{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;padding:2px 10px;border-radius:999px;border:1px solid var(--border);color:var(--text2);white-space:nowrap;vertical-align:middle}",".st-pill i{width:7px;height:7px;border-radius:50%;background:currentColor}",".st-pill.ok{color:var(--fg-green);border-color:var(--fg-green)}",".st-pill.warn{color:var(--fg-amber);border-color:var(--fg-amber);background:var(--warn-bg)}",".st-pill.bad{color:var(--fg-red);border-color:var(--fg-red);background:var(--err-bg)}",".st-pill.info{color:var(--blue);border-color:var(--blue)}",".ph-title .st-pill{font-size:12px;margin-left:6px}",".st-fcs{display:flex;gap:6px;flex-wrap:wrap;align-items:center}",".st-fc{font:inherit;font-weight:600;font-size:12px;border-radius:16px;padding:4px 11px;border:1px solid var(--border);background:var(--surface2);color:var(--text);cursor:pointer;white-space:nowrap;min-height:0;display:inline-flex;align-items:center}",".st-fc b{margin-left:5px;opacity:.85}",".st-fc.on{background:var(--st-acc);border-color:var(--st-acc);color:var(--st-acc-ink)}",".st-fc.w b{color:var(--fg-amber);opacity:1}",".st-fc.on.w b{color:var(--st-acc-ink)}","span.st-fc{cursor:default}",".st-fcl input{margin:0 6px 0 0}",".st-net{display:inline-flex;align-items:center;font:12px Consolas,'Cascadia Mono',monospace;padding:1px 7px;border-radius:5px;background:var(--surface2);border:1px solid var(--border);color:var(--text);white-space:nowrap}",".st-net button{border:0;background:none;cursor:pointer;margin-left:5px;color:var(--text2);padding:0;min-height:0;font-size:14px;line-height:1}",".st-net button:hover{color:var(--fg-red)}",".st-nets{display:flex;gap:4px;flex-wrap:wrap}",".st-tw{overflow-x:auto}",".st .data-table td{vertical-align:top}",".st-gap{color:var(--fg-amber);display:inline-flex;gap:6px;align-items:center;font-size:12.5px;white-space:nowrap}",".st-gap::before{content:\"\";width:7px;height:7px;border-radius:50%;background:var(--fg-amber)}",".st-gaplnk{color:var(--fg-amber)}",".st .data-table tr.st-sel td{background:var(--surface2)}",".st .data-table tr.st-edrow td{padding:0;background:var(--surface2)}",".st-ed{padding:14px 16px;display:grid;gap:12px;border-left:3px solid var(--st-acc)}",".st-egrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}",".st-egrid.st-g2{grid-template-columns:repeat(2,minmax(0,1fr))}",".st-egrid.st-g3{grid-template-columns:repeat(3,minmax(0,1fr))}",".st-span2{grid-column:span 2}",".st-chipin{display:flex;gap:5px;flex-wrap:wrap;align-items:center;border:1px solid var(--border);background:var(--card);border-radius:8px;padding:5px 7px;min-height:36px;margin-top:6px}",".st-chipin input{border:0;background:none;outline:none;min-width:150px;flex:1;font:12.5px Consolas,'Cascadia Mono',monospace;color:var(--text)}",".st-conf{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:9px 12px;border:1px solid var(--fg-red);background:var(--err-bg);border-radius:8px;font-size:13px;margin-top:4px}",".st-conf.acc{border-color:var(--st-acc-line);background:var(--st-acc-bg)}",".st-conf.st-col{flex-direction:column;align-items:stretch}",".st-disc{border-color:var(--st-acc-line)}",".st-drow{display:grid;grid-template-columns:150px minmax(0,1fr) auto;gap:6px 16px;padding:13px 18px;border-bottom:1px solid var(--border);align-items:start}",".st-drow.st-one{grid-template-columns:minmax(0,1fr)}",".st-nb{font:600 14px Consolas,'Cascadia Mono',monospace;color:var(--heading);margin-bottom:4px;overflow-wrap:anywhere}",".st-facts{display:flex;gap:4px 14px;flex-wrap:wrap;font-size:12.5px;color:var(--text2)}",".st-facts b{color:var(--text)}",".st-why{margin:6px 0 0;font-size:13px;line-height:1.5}",".st-acts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;align-items:center}",".st-actp{grid-column:2/-1}",".st-ev{grid-column:2/-1;font-size:12.5px;color:var(--text2);display:grid;grid-template-columns:100px minmax(0,1fr);gap:3px 10px;padding:8px 11px;background:var(--surface2);border-radius:8px;line-height:1.5}",".st-ev b{font-weight:600}",".st-ev span{color:var(--text);overflow-wrap:anywhere}",".st-dsub{padding:8px 18px;font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--text2);background:var(--surface2);border-bottom:1px solid var(--border)}",".st-skel{height:14px;border-radius:6px;background:linear-gradient(90deg,var(--surface2),var(--border),var(--surface2));background-size:200% 100%;animation:stsk 1.2s infinite linear}","@keyframes stsk{to{background-position:-200% 0}}",".st-empty{padding:22px;text-align:center;display:grid;gap:6px;justify-items:center;color:var(--text2);font-size:13px}",".st-empty b{color:var(--heading)}",".st-empty .ok{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:var(--ok-bg);color:var(--fg-green);border:1px solid var(--fg-green);font-weight:800}",".st-filt{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;border-bottom:1px solid var(--border)}",".st-find{max-width:230px}",".st-filein{max-width:420px;margin-top:6px}",".st-file{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}",".st-hdl{cursor:grab;color:var(--text2);display:grid;grid-template-columns:repeat(2,3px);gap:3px;padding:2px;flex:none}",".st-hdl i{width:3px;height:3px;border-radius:50%;background:currentColor}",".bm-drag{opacity:.5}",".st-prev{background:var(--surface2);border:1px solid var(--border);border-radius:10px;padding:14px;font:12.5px Consolas,'Cascadia Mono',monospace;color:var(--text2)}",".st-prev .pg{color:var(--st-acc);margin-top:10px}",".st-prev .pg:first-child{margin-top:0}",".st-prev .pi{padding:3px 0 3px 12px}",".st-prev .pi b{color:var(--heading);font-weight:400}",".st-dev{background:var(--surface2);border:1px solid var(--border);border-radius:12px;aspect-ratio:16/10;padding:18px;display:flex;flex-direction:column;gap:8px;font-size:12.5px;overflow:hidden}",".st-dev .co{font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--text2)}",".st-dev .big{font-size:17px;font-weight:700;color:var(--heading)}",".st-dev .bar{height:6px;border-radius:999px;background:var(--card);overflow:hidden}",".st-dev .bar i{display:block;height:100%;width:62%;background:var(--st-acc)}",".st-dev .low{margin-top:auto}",".st-seg{display:flex;gap:2px;background:var(--surface2);border-radius:999px;padding:2px}",".st-seg button{border:0;background:none;cursor:pointer;padding:4px 10px;border-radius:999px;color:var(--text2);font:inherit;font-size:12px;min-height:0}",".st-seg button[aria-pressed=\"true\"]{background:var(--card);color:var(--heading)}",".st-sticky{position:sticky;top:12px}",".st-ubar{position:sticky;bottom:0;z-index:30;margin-top:16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:10px 14px;border:1px solid var(--st-acc-line);border-radius:12px;background:var(--card)}",".st-ubtx{flex:1 1 240px;min-width:0;font-size:13px}",".st-ubtx b{color:var(--heading)}",".st-ubtx b.st-badtx{color:var(--fg-red)}",".st-minnav{position:sticky;top:8px;z-index:5;display:flex;gap:6px;overflow-x:auto;padding:8px;background:var(--card);border:1px solid var(--border);border-radius:10px;scrollbar-width:none}",".st-minnav .st-fc{flex:0 0 auto}",".st-kv{display:grid;grid-template-columns:130px minmax(0,1fr);gap:6px 12px;font-size:13px;margin:0}",".st-kv dt{color:var(--text2)}",".st-kv dd{margin:0;min-width:0;overflow-wrap:anywhere}","details.st-more{border-top:1px solid var(--border)}",".st-fold details.st-more{border-top:0}","details.st-more summary{cursor:pointer;list-style:none;padding:11px 18px;color:var(--blue);font-size:13px;font-weight:600;display:flex;gap:8px;align-items:center;flex-wrap:wrap}","details.st-more summary::-webkit-details-marker{display:none}","details.st-more summary::before{content:\"\";width:7px;height:7px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(-45deg);transition:transform .15s}","details.st-more[open] summary::before{transform:rotate(45deg)}",".st-res a{display:flex;justify-content:space-between;gap:10px;padding:10px 18px;border-bottom:1px solid var(--border);color:var(--text);text-decoration:none}",".st-res a:hover{background:var(--surface2)}",".st-flash{animation:stfl 1.6s}","@keyframes stfl{0%,40%{background:var(--st-acc-bg)}100%{background:transparent}}",".st-chgonly .st-row[data-name]:not(.chg){display:none}",".st-chgonly .st-card.st-nochg{display:none}",".st-checks{display:grid;gap:4px;width:100%}",".st-check{display:flex;gap:8px;align-items:flex-start;font-size:12.5px;color:var(--text)}",".st-check .st-dot{margin-top:5px}",".st-domres{display:grid;gap:8px;width:100%}",".st-once{display:grid;gap:8px;padding:14px 16px;border:1px dashed var(--fg-amber);border-radius:12px;background:var(--warn-bg)}",".st-once-v{font-size:28px;font-weight:700;letter-spacing:.12em;color:var(--heading);line-height:1.1}",".st-rule{font-size:15px;font-weight:700;color:var(--heading)}",".st-test{margin-top:14px;padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--surface2)}",".st-chk{display:flex;gap:8px;align-items:flex-start;font-size:12.5px;margin-top:10px;cursor:pointer}",".st-implist{display:grid;gap:6px;max-height:320px;overflow:auto}",".st-impi{display:block;padding:7px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface2)}",".st-impi b{color:var(--heading)}",".st-old{text-decoration:line-through;color:var(--text2)}",".st-dlg{max-width:560px}",".st-links{display:grid;gap:10px;margin-top:12px}",".set-link textarea{width:100%;box-sizing:border-box;min-height:64px;font-family:Consolas,'Cascadia Mono',monospace;font-size:12px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);color:var(--text);resize:vertical;margin:4px 0 6px}",".set-locs{display:flex;flex-direction:column;gap:3px;margin-top:6px;max-height:220px;overflow:auto}",".set-loc{text-align:left;border:1px solid var(--border);border-radius:6px;background:var(--card);color:var(--text);padding:7px 10px;font:inherit;font-size:13px;cursor:pointer}",".set-loc:hover{border-color:var(--blue)}",".set-locpick{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:6px 0;color:var(--heading)}",".set-order{margin:6px 0 10px;padding-left:20px;font-size:13px;line-height:1.7;color:var(--text)}",".set-test-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;align-items:center;margin-top:6px}",".set-test-out{margin-top:12px;padding:10px 12px;border:1px solid var(--border);border-radius:8px;background:var(--card)}",".set-test-name{font-size:16px;font-weight:700;color:var(--heading)}",".rc-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}",".rc-chip{display:inline-flex;align-items:center;gap:6px;max-width:100%;border:1px solid var(--border);border-radius:999px;background:var(--surface2);color:var(--text);padding:4px 4px 4px 12px}",".rc-txt{display:flex;flex-direction:column;min-width:0;line-height:1.25;font-size:13px}",".rc-txt .nim-small{margin:0;overflow-wrap:anywhere}",".rc-del{border:0;background:transparent;color:var(--text2);font-size:17px;line-height:1;cursor:pointer;width:26px;height:26px;border-radius:50%;flex:none}",".rc-del:hover,.rc-del:focus-visible{color:var(--fg-red);background:var(--card)}",".rc-bad{border-color:var(--fg-red)}",".rc-found{display:flex;flex-direction:column;gap:4px;margin-top:6px}",".rc-none{display:block;padding:4px 0}",".ac-roles{display:flex;flex-wrap:wrap;gap:6px}",".ac-role{display:inline-flex;align-items:center;gap:4px;padding:2px 4px 2px 10px;border:1px solid var(--border);border-radius:14px;font-size:12.5px;color:var(--heading);background:var(--surface2)}",".ac-x{border:0;background:transparent;color:var(--text2);font-size:15px;line-height:1;padding:0 5px;cursor:pointer;border-radius:10px;min-height:0}",".ac-x:hover{color:var(--fg-red)}",".tc-off td{opacity:.7}",".tc-nowrap{white-space:nowrap}",".tc-acts{flex-wrap:wrap;gap:6px;justify-content:flex-end}",".bm-opt{display:flex;gap:8px;align-items:flex-start;font-size:13px;margin:0 0 12px;cursor:pointer}",".bm-ord{display:grid;gap:10px}",".bm-g{border:1px solid var(--border);border-radius:10px;background:var(--surface2);overflow:hidden;min-width:0}",".bm-gh,.bm-s{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 10px}",".bm-gh{background:var(--card);border-bottom:1px solid var(--border)}",".bm-gh b{color:var(--heading);font-size:12.5px;letter-spacing:.06em;text-transform:uppercase}",".bm-gh b small{color:var(--text2);font-weight:600;letter-spacing:0;text-transform:none;margin-left:8px}",".bm-s{border-top:1px solid var(--border);font-size:13px;overflow-wrap:anywhere}",".bm-gh + .bm-s{border-top:0}",".bm-s.bm-none{grid-template-columns:minmax(0,1fr)}",".bm-tag{font-size:11px;font-weight:600;color:var(--text2);border:1px solid var(--border);border-radius:6px;padding:0 6px;margin-left:4px;white-space:nowrap}",".bm-mv{display:flex;gap:4px}",".bm-mv button{width:30px;height:28px;border-radius:6px;border:1px solid var(--border);background:var(--card);color:var(--text);cursor:pointer;display:grid;place-items:center;padding:0;min-height:0}",".bm-mv button:disabled{opacity:.35;cursor:default}","@container st (max-width:1100px){.st-pair{grid-template-columns:minmax(0,1fr)}.st-egrid{grid-template-columns:repeat(2,minmax(0,1fr))}.st-sticky{position:static}}","@container st (max-width:760px){\n.st-status{padding:8px 12px;gap:6px 12px;font-size:12.5px}\n.st-status .st-more-st{display:none}\n.st-wrap{grid-template-columns:minmax(0,1fr);gap:12px}\n.st-nav{position:sticky;top:0;z-index:20;background:var(--card);border:1px solid var(--border);border-radius:10px;padding:6px 8px;display:flex;flex-direction:column;gap:6px}\n.st-navg h6,.st-chgt,.st-search kbd{display:none}\n.st-navg{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}\n.st-si{border:1px solid var(--border);border-radius:999px;padding:5px 11px;font-size:12.5px;width:auto;flex:0 0 auto;background:var(--surface2)}\n#setBody [data-card],#setBody .st-row{scroll-margin-top:110px}\n.st-si svg{display:none}\n.st-si.on{background:var(--st-acc);color:var(--st-acc-ink);box-shadow:none;border-color:var(--st-acc)}\n.st-ct,.st-ud{margin-left:4px}\n.st-hd,.st-bd,.st-ft{padding-left:14px;padding-right:14px}\n.st-drow{grid-template-columns:minmax(0,1fr);padding:12px 14px}\n.st-acts{justify-content:flex-start}\n.st-ev,.st-actp{grid-column:1}\n.st-egrid,.st-egrid.st-g2,.st-egrid.st-g3{grid-template-columns:minmax(0,1fr)}\n.st-span2{grid-column:auto}\n.st-find{max-width:none}\n.st-stk thead{display:none}\ntable.st-stk,.st-stk tbody,.st-stk tr,.st-stk td{display:block;width:100%;box-sizing:border-box}\n.st-stk tr{padding:10px 12px;border-bottom:1px solid var(--border)}\n.st-stk td{border:0!important;padding:3px 0!important;text-align:left!important}\n.st-stk td[data-l]::before{content:attr(data-l);display:block;position:static!important;width:auto!important;font-size:11px;color:var(--text2);text-transform:uppercase;letter-spacing:.05em}\n.st-stk td:not([data-l])::before{display:none!important}\n.st-stk tr.st-edrow{padding:0}\n.tc-acts{justify-content:flex-start}\n.st-kv{grid-template-columns:minmax(0,1fr);gap:0}\n.st-kv dt{margin-top:6px}\n.st-help{grid-template-columns:minmax(0,1fr)}\n}","@media (max-width:760px){.st-hide-ph{display:none!important}}"], G = ["html button.st-pb0{padding-bottom:0 !important}","html button.st-pt0{padding-top:0 !important}","html button.st-f12{font-size:12px !important}","html button.st-bb{border-bottom:1px solid var(--border) !important}","html button.st-faint{font-weight:400 !important;font-size:12.5px !important}","html:not([data-themed]) button.st-faint{color:var(--text2) !important}","html[data-themed] button.st-faint{color:var(--text2) !important}","html:not([data-themed]) button.st-badtx{color:var(--fg-red) !important}","html[data-themed] button.st-badtx{color:var(--fg-red) !important}","html:not([data-themed]) button.st-oktx{color:var(--fg-green) !important}","html[data-themed] button.st-oktx{color:var(--fg-green) !important}","html:not([data-themed]) button.st-warntx{color:var(--fg-amber) !important}","html[data-themed] button.st-warntx{color:var(--fg-amber) !important}","html:not([data-themed]) button.st-acctx{color:var(--st-acc) !important}","html[data-themed] button.st-acctx{color:var(--st-acc) !important}","html button.st-status{padding:9px 14px !important;border:1px solid var(--border) !important;border-radius:10px !important;font-size:13px !important}","html:not([data-themed]) button.st-status{background:var(--surface2) !important}","html[data-themed] button.st-status{background:var(--surface2) !important}","html button.st-dot{border-radius:50% !important}","html:not([data-themed]) button.st-dot{background:var(--text2) !important}","html[data-themed] button.st-dot{background:var(--text2) !important}","html:not([data-themed]) button.st-dot.ok{background:var(--fg-green) !important}","html[data-themed] button.st-dot.ok{background:var(--fg-green) !important}","html:not([data-themed]) button.st-dot.warn{background:var(--fg-amber) !important}","html[data-themed] button.st-dot.warn{background:var(--fg-amber) !important}","html:not([data-themed]) button.st-dot.bad{background:var(--fg-red) !important}","html[data-themed] button.st-dot.bad{background:var(--fg-red) !important}","html:not([data-themed]) button.st-dot.acc{background:var(--st-acc) !important}","html[data-themed] button.st-dot.acc{background:var(--st-acc) !important}","html button.st-nav{font-size:13px !important;min-width:0 !important}","html button.st-chgt{padding:8px 10px !important;border:1px solid var(--border) !important;border-radius:8px !important;min-height:0 !important}","html:not([data-themed]) button.st-chgt{color:var(--text2) !important;background:none !important}","html[data-themed] button.st-chgt{color:var(--text2) !important;background:none !important}","html button.st-chgt[aria-pressed=\"true\"]{border-color:var(--blue) !important}","html:not([data-themed]) button.st-chgt[aria-pressed=\"true\"]{color:var(--blue) !important;background:var(--info-bg) !important}","html[data-themed] button.st-chgt[aria-pressed=\"true\"]{color:var(--blue) !important;background:var(--info-bg) !important}","html button.st-si{padding:7px 10px !important;border:0 !important;border-radius:8px !important;min-height:0 !important}","html:not([data-themed]) button.st-si{background:none !important;color:var(--text2) !important}","html[data-themed] button.st-si{background:none !important;color:var(--text2) !important}","html:not([data-themed]) button.st-si:hover{background:var(--surface2) !important;color:var(--heading) !important}","html[data-themed] button.st-si:hover{background:var(--surface2) !important;color:var(--heading) !important}","html:not([data-themed]) button.st-si.on{background:var(--surface2) !important;color:var(--heading) !important}","html[data-themed] button.st-si.on{background:var(--surface2) !important;color:var(--heading) !important}","html button.st-ct{font-size:11px !important;font-weight:800 !important;border-radius:999px !important;padding:1px 7px !important}","html:not([data-themed]) button.st-ct{color:var(--st-acc-ink) !important;background:var(--st-acc) !important}","html[data-themed] button.st-ct{color:var(--st-acc-ink) !important;background:var(--st-acc) !important}","html:not([data-themed]) button.st-ct.bad{background:var(--fg-red) !important}","html[data-themed] button.st-ct.bad{background:var(--fg-red) !important}","html:not([data-themed]) button.st-ct.warn{background:var(--fg-amber) !important}","html[data-themed] button.st-ct.warn{background:var(--fg-amber) !important}","html button.st-ud{border-radius:50% !important}","html:not([data-themed]) button.st-ud{background:var(--st-acc) !important}","html[data-themed] button.st-ud{background:var(--st-acc) !important}","html button.st-content{min-width:0 !important}","html button.st-sec{min-width:0 !important}","html .st button.st-card{min-width:0 !important;padding:0 !important}","html button.st-hd{padding:12px 18px !important;border-bottom:1px solid var(--border) !important}","html button.st-h3{font-size:15px !important;font-weight:700 !important}","html:not([data-themed]) button.st-h3{color:var(--heading) !important}","html[data-themed] button.st-h3{color:var(--heading) !important}","html button.st-s{font-size:12.5px !important;font-weight:400 !important}","html:not([data-themed]) button.st-s{color:var(--text2) !important}","html[data-themed] button.st-s{color:var(--text2) !important}","html button.st-bd{padding:14px 18px !important}","html button.st-bd0{padding-top:0 !important}","html button.st-ft{padding:10px 18px !important;border-top:1px solid var(--border) !important;font-size:12.5px !important}","html:not([data-themed]) button.st-ft{color:var(--text2) !important}","html[data-themed] button.st-ft{color:var(--text2) !important}","html button.st-utag{font-size:11px !important;font-weight:800 !important;border-radius:6px !important;padding:1px 7px !important}","html:not([data-themed]) button.st-utag{color:var(--st-acc-ink) !important;background:var(--st-acc) !important}","html[data-themed] button.st-utag{color:var(--st-acc-ink) !important;background:var(--st-acc) !important}","html button.st-cmsg{font-size:12.5px !important;font-weight:600 !important}","html:not([data-themed]) button.st-cmsg.ok{color:var(--fg-green) !important}","html[data-themed] button.st-cmsg.ok{color:var(--fg-green) !important}","html:not([data-themed]) button.st-cmsg.bad{color:var(--fg-red) !important}","html[data-themed] button.st-cmsg.bad{color:var(--fg-red) !important}","html button.st-stack{min-width:0 !important}","html button.st-row{padding:12px 0 !important;border-bottom:1px solid var(--border) !important}","html button.st-row:last-child{border-bottom:0 !important}","html button.st-sn{font-size:13px !important;font-weight:700 !important}","html:not([data-themed]) button.st-sn{color:var(--heading) !important}","html[data-themed] button.st-sn{color:var(--heading) !important}","html button.st-sk{font-size:11.5px !important;font-weight:400 !important}","html:not([data-themed]) button.st-sk{color:var(--text2) !important}","html[data-themed] button.st-sk{color:var(--text2) !important}","html button.st-sp{font-size:12.5px !important;line-height:1.5 !important}","html:not([data-themed]) button.st-sp{color:var(--text2) !important}","html[data-themed] button.st-sp{color:var(--text2) !important}","html button.st-ib{border-radius:50% !important;border:1px solid var(--border) !important;padding:0 !important;min-height:0 !important}","html:not([data-themed]) button.st-ib{background:var(--surface2) !important;color:var(--text2) !important}","html[data-themed] button.st-ib{background:var(--surface2) !important;color:var(--text2) !important}","html button.st-ib[aria-expanded=\"true\"]{border-color:var(--blue) !important}","html:not([data-themed]) button.st-ib[aria-expanded=\"true\"]{color:var(--blue) !important}","html[data-themed] button.st-ib[aria-expanded=\"true\"]{color:var(--blue) !important}","html button.st-help{font-size:12.5px !important;padding:9px 12px !important;border:1px solid var(--border) !important;border-radius:8px !important;line-height:1.5 !important}","html:not([data-themed]) button.st-help{background:var(--surface2) !important}","html[data-themed] button.st-help{background:var(--surface2) !important}","html button.st-tg{font-size:11px !important;font-weight:800 !important;border-radius:5px !important;padding:1px 6px !important;border:1px solid !important}","html button.st-tg.chg{border-color:var(--blue) !important}","html:not([data-themed]) button.st-tg.chg{color:var(--blue) !important}","html[data-themed] button.st-tg.chg{color:var(--blue) !important}","html button.st-tg.risk{border-color:var(--fg-red) !important}","html:not([data-themed]) button.st-tg.risk{color:var(--fg-red) !important;background:var(--err-bg) !important}","html[data-themed] button.st-tg.risk{color:var(--fg-red) !important;background:var(--err-bg) !important}","html button.st-su{font-size:12px !important}","html:not([data-themed]) button.st-su{color:var(--text2) !important}","html[data-themed] button.st-su{color:var(--text2) !important}","html button.st-ferr{font-size:12px !important}","html:not([data-themed]) button.st-ferr{color:var(--fg-red) !important}","html[data-themed] button.st-ferr{color:var(--fg-red) !important}","html button.st-lnk{border:0 !important;font-size:12.5px !important;padding:0 !important;min-height:0 !important;font-weight:600 !important}","html:not([data-themed]) button.st-lnk{background:none !important;color:var(--blue) !important}","html[data-themed] button.st-lnk{background:none !important;color:var(--blue) !important}","html button.st-dtxt{border:0 !important;font-size:13px !important;font-weight:600 !important;padding:4px 2px !important;min-height:0 !important}","html:not([data-themed]) button.st-dtxt{background:none !important;color:var(--fg-red) !important}","html[data-themed] button.st-dtxt{background:none !important;color:var(--fg-red) !important}","html .st button.nim-in.st-bad{border-color:var(--fg-red) !important}","html button.st-tog{border:0 !important;padding:4px 0 !important;font-size:13px !important;min-height:0 !important}","html:not([data-themed]) button.st-tog{background:none !important;color:var(--text2) !important}","html[data-themed] button.st-tog{background:none !important;color:var(--text2) !important}","html:not([data-themed]) button.st-tog[aria-checked=\"true\"]{color:var(--heading) !important}","html[data-themed] button.st-tog[aria-checked=\"true\"]{color:var(--heading) !important}","html button.st-tile{border:1px solid var(--border) !important;border-radius:10px !important;padding:11px 13px !important;min-width:0 !important}","html:not([data-themed]) button.st-tile{background:var(--card) !important}","html[data-themed] button.st-tile{background:var(--card) !important}","html .st-tile button.k{font-size:11.5px !important;font-weight:600 !important}","html:not([data-themed]) .st-tile button.k{color:var(--text2) !important}","html[data-themed] .st-tile button.k{color:var(--text2) !important}","html .st-tile button.v{font-size:14px !important;font-weight:700 !important}","html:not([data-themed]) .st-tile button.v{color:var(--heading) !important}","html[data-themed] .st-tile button.v{color:var(--heading) !important}","html .st-tile button.d{font-size:12px !important}","html:not([data-themed]) .st-tile button.d{color:var(--text2) !important}","html[data-themed] .st-tile button.d{color:var(--text2) !important}","html button.st-pill{font-size:12px !important;font-weight:700 !important;padding:2px 10px !important;border-radius:999px !important;border:1px solid var(--border) !important}","html:not([data-themed]) button.st-pill{color:var(--text2) !important}","html[data-themed] button.st-pill{color:var(--text2) !important}","html button.st-pill.ok{border-color:var(--fg-green) !important}","html:not([data-themed]) button.st-pill.ok{color:var(--fg-green) !important}","html[data-themed] button.st-pill.ok{color:var(--fg-green) !important}","html button.st-pill.warn{border-color:var(--fg-amber) !important}","html:not([data-themed]) button.st-pill.warn{color:var(--fg-amber) !important;background:var(--warn-bg) !important}","html[data-themed] button.st-pill.warn{color:var(--fg-amber) !important;background:var(--warn-bg) !important}","html button.st-pill.bad{border-color:var(--fg-red) !important}","html:not([data-themed]) button.st-pill.bad{color:var(--fg-red) !important;background:var(--err-bg) !important}","html[data-themed] button.st-pill.bad{color:var(--fg-red) !important;background:var(--err-bg) !important}","html button.st-pill.info{border-color:var(--blue) !important}","html:not([data-themed]) button.st-pill.info{color:var(--blue) !important}","html[data-themed] button.st-pill.info{color:var(--blue) !important}","html .ph-title button.st-pill{font-size:12px !important}","html button.st-fc{font-weight:600 !important;font-size:12px !important;border-radius:16px !important;padding:4px 11px !important;border:1px solid var(--border) !important;min-height:0 !important}","html:not([data-themed]) button.st-fc{background:var(--surface2) !important;color:var(--text) !important}","html[data-themed] button.st-fc{background:var(--surface2) !important;color:var(--text) !important}","html button.st-fc.on{border-color:var(--st-acc) !important}","html:not([data-themed]) button.st-fc.on{background:var(--st-acc) !important;color:var(--st-acc-ink) !important}","html[data-themed] button.st-fc.on{background:var(--st-acc) !important;color:var(--st-acc-ink) !important}","html button.st-net{padding:1px 7px !important;border-radius:5px !important;border:1px solid var(--border) !important}","html:not([data-themed]) button.st-net{background:var(--surface2) !important;color:var(--text) !important}","html[data-themed] button.st-net{background:var(--surface2) !important;color:var(--text) !important}","html button.st-gap{font-size:12.5px !important}","html:not([data-themed]) button.st-gap{color:var(--fg-amber) !important}","html[data-themed] button.st-gap{color:var(--fg-amber) !important}","html:not([data-themed]) button.st-gaplnk{color:var(--fg-amber) !important}","html[data-themed] button.st-gaplnk{color:var(--fg-amber) !important}","html button.st-ed{padding:14px 16px !important;border-left:3px solid var(--st-acc) !important}","html button.st-chipin{border:1px solid var(--border) !important;border-radius:8px !important;padding:5px 7px !important;min-height:36px !important}","html:not([data-themed]) button.st-chipin{background:var(--card) !important}","html[data-themed] button.st-chipin{background:var(--card) !important}","html button.st-conf{padding:9px 12px !important;border:1px solid var(--fg-red) !important;border-radius:8px !important;font-size:13px !important}","html:not([data-themed]) button.st-conf{background:var(--err-bg) !important}","html[data-themed] button.st-conf{background:var(--err-bg) !important}","html button.st-conf.acc{border-color:var(--st-acc-line) !important}","html:not([data-themed]) button.st-conf.acc{background:var(--st-acc-bg) !important}","html[data-themed] button.st-conf.acc{background:var(--st-acc-bg) !important}","html button.st-disc{border-color:var(--st-acc-line) !important}","html button.st-drow{padding:13px 18px !important;border-bottom:1px solid var(--border) !important}","html:not([data-themed]) button.st-nb{color:var(--heading) !important}","html[data-themed] button.st-nb{color:var(--heading) !important}","html button.st-facts{font-size:12.5px !important}","html:not([data-themed]) button.st-facts{color:var(--text2) !important}","html[data-themed] button.st-facts{color:var(--text2) !important}","html button.st-why{font-size:13px !important;line-height:1.5 !important}","html button.st-ev{font-size:12.5px !important;padding:8px 11px !important;border-radius:8px !important;line-height:1.5 !important}","html:not([data-themed]) button.st-ev{color:var(--text2) !important;background:var(--surface2) !important}","html[data-themed] button.st-ev{color:var(--text2) !important;background:var(--surface2) !important}","html button.st-dsub{padding:8px 18px !important;font-size:11px !important;font-weight:700 !important;border-bottom:1px solid var(--border) !important}","html:not([data-themed]) button.st-dsub{color:var(--text2) !important;background:var(--surface2) !important}","html[data-themed] button.st-dsub{color:var(--text2) !important;background:var(--surface2) !important}","html button.st-skel{border-radius:6px !important}","html:not([data-themed]) button.st-skel{background:linear-gradient(90deg,var(--surface2),var(--border),var(--surface2)) !important}","html[data-themed] button.st-skel{background:linear-gradient(90deg,var(--surface2),var(--border),var(--surface2)) !important}","html button.st-empty{padding:22px !important;font-size:13px !important}","html:not([data-themed]) button.st-empty{color:var(--text2) !important}","html[data-themed] button.st-empty{color:var(--text2) !important}","html .st-empty button.ok{border-radius:50% !important;border:1px solid var(--fg-green) !important;font-weight:800 !important}","html:not([data-themed]) .st-empty button.ok{background:var(--ok-bg) !important;color:var(--fg-green) !important}","html[data-themed] .st-empty button.ok{background:var(--ok-bg) !important;color:var(--fg-green) !important}","html button.st-filt{border-bottom:1px solid var(--border) !important}","html button.st-hdl{padding:2px !important}","html:not([data-themed]) button.st-hdl{color:var(--text2) !important}","html[data-themed] button.st-hdl{color:var(--text2) !important}","html button.st-prev{border:1px solid var(--border) !important;border-radius:10px !important;padding:14px !important}","html:not([data-themed]) button.st-prev{background:var(--surface2) !important;color:var(--text2) !important}","html[data-themed] button.st-prev{background:var(--surface2) !important;color:var(--text2) !important}","html:not([data-themed]) .st-prev button.pg{color:var(--st-acc) !important}","html[data-themed] .st-prev button.pg{color:var(--st-acc) !important}","html .st-prev button.pi{padding:3px 0 3px 12px !important}","html button.st-dev{border:1px solid var(--border) !important;border-radius:12px !important;padding:18px !important;font-size:12.5px !important}","html:not([data-themed]) button.st-dev{background:var(--surface2) !important}","html[data-themed] button.st-dev{background:var(--surface2) !important}","html .st-dev button.co{font-size:11px !important;font-weight:700 !important}","html:not([data-themed]) .st-dev button.co{color:var(--text2) !important}","html[data-themed] .st-dev button.co{color:var(--text2) !important}","html .st-dev button.big{font-size:17px !important;font-weight:700 !important}","html:not([data-themed]) .st-dev button.big{color:var(--heading) !important}","html[data-themed] .st-dev button.big{color:var(--heading) !important}","html .st-dev button.bar{border-radius:999px !important}","html:not([data-themed]) .st-dev button.bar{background:var(--card) !important}","html[data-themed] .st-dev button.bar{background:var(--card) !important}","html button.st-seg{border-radius:999px !important;padding:2px !important}","html:not([data-themed]) button.st-seg{background:var(--surface2) !important}","html[data-themed] button.st-seg{background:var(--surface2) !important}","html button.st-ubar{padding:10px 14px !important;border:1px solid var(--st-acc-line) !important;border-radius:12px !important}","html:not([data-themed]) button.st-ubar{background:var(--card) !important}","html[data-themed] button.st-ubar{background:var(--card) !important}","html button.st-ubtx{min-width:0 !important;font-size:13px !important}","html button.st-minnav{padding:8px !important;border:1px solid var(--border) !important;border-radius:10px !important}","html:not([data-themed]) button.st-minnav{background:var(--card) !important}","html[data-themed] button.st-minnav{background:var(--card) !important}","html button.st-kv{font-size:13px !important}","html button.st-check{font-size:12.5px !important}","html:not([data-themed]) button.st-check{color:var(--text) !important}","html[data-themed] button.st-check{color:var(--text) !important}","html button.st-once{padding:14px 16px !important;border:1px dashed var(--fg-amber) !important;border-radius:12px !important}","html:not([data-themed]) button.st-once{background:var(--warn-bg) !important}","html[data-themed] button.st-once{background:var(--warn-bg) !important}","html button.st-once-v{font-size:28px !important;font-weight:700 !important;line-height:1.1 !important}","html:not([data-themed]) button.st-once-v{color:var(--heading) !important}","html[data-themed] button.st-once-v{color:var(--heading) !important}","html button.st-rule{font-size:15px !important;font-weight:700 !important}","html:not([data-themed]) button.st-rule{color:var(--heading) !important}","html[data-themed] button.st-rule{color:var(--heading) !important}","html button.st-test{padding:12px !important;border:1px solid var(--border) !important;border-radius:10px !important}","html:not([data-themed]) button.st-test{background:var(--surface2) !important}","html[data-themed] button.st-test{background:var(--surface2) !important}","html button.st-chk{font-size:12.5px !important}","html button.st-impi{padding:7px 10px !important;border:1px solid var(--border) !important;border-radius:8px !important}","html:not([data-themed]) button.st-impi{background:var(--surface2) !important}","html[data-themed] button.st-impi{background:var(--surface2) !important}","html:not([data-themed]) button.st-old{color:var(--text2) !important}","html[data-themed] button.st-old{color:var(--text2) !important}","html button.set-loc{border:1px solid var(--border) !important;border-radius:6px !important;padding:7px 10px !important;font-size:13px !important}","html:not([data-themed]) button.set-loc{background:var(--card) !important;color:var(--text) !important}","html[data-themed] button.set-loc{background:var(--card) !important;color:var(--text) !important}","html button.set-loc:hover{border-color:var(--blue) !important}","html button.set-locpick{padding:6px 0 !important}","html:not([data-themed]) button.set-locpick{color:var(--heading) !important}","html[data-themed] button.set-locpick{color:var(--heading) !important}","html button.set-order{padding-left:20px !important;font-size:13px !important;line-height:1.7 !important}","html:not([data-themed]) button.set-order{color:var(--text) !important}","html[data-themed] button.set-order{color:var(--text) !important}","html button.set-test-out{padding:10px 12px !important;border:1px solid var(--border) !important;border-radius:8px !important}","html:not([data-themed]) button.set-test-out{background:var(--card) !important}","html[data-themed] button.set-test-out{background:var(--card) !important}","html button.set-test-name{font-size:16px !important;font-weight:700 !important}","html:not([data-themed]) button.set-test-name{color:var(--heading) !important}","html[data-themed] button.set-test-name{color:var(--heading) !important}","html button.rc-chip{border:1px solid var(--border) !important;border-radius:999px !important;padding:4px 4px 4px 12px !important}","html:not([data-themed]) button.rc-chip{background:var(--surface2) !important;color:var(--text) !important}","html[data-themed] button.rc-chip{background:var(--surface2) !important;color:var(--text) !important}","html button.rc-txt{min-width:0 !important;line-height:1.25 !important;font-size:13px !important}","html button.rc-del{border:0 !important;font-size:17px !important;line-height:1 !important;border-radius:50% !important}","html:not([data-themed]) button.rc-del{background:transparent !important;color:var(--text2) !important}","html[data-themed] button.rc-del{background:transparent !important;color:var(--text2) !important}","html:not([data-themed]) button.rc-del:hover{color:var(--fg-red) !important;background:var(--card) !important}","html[data-themed] button.rc-del:hover{color:var(--fg-red) !important;background:var(--card) !important}","html:not([data-themed]) button.rc-del:focus-visible{color:var(--fg-red) !important;background:var(--card) !important}","html[data-themed] button.rc-del:focus-visible{color:var(--fg-red) !important;background:var(--card) !important}","html button.rc-bad{border-color:var(--fg-red) !important}","html button.rc-none{padding:4px 0 !important}","html button.ac-role{padding:2px 4px 2px 10px !important;border:1px solid var(--border) !important;border-radius:14px !important;font-size:12.5px !important}","html:not([data-themed]) button.ac-role{color:var(--heading) !important;background:var(--surface2) !important}","html[data-themed] button.ac-role{color:var(--heading) !important;background:var(--surface2) !important}","html button.ac-x{border:0 !important;font-size:15px !important;line-height:1 !important;padding:0 5px !important;border-radius:10px !important;min-height:0 !important}","html:not([data-themed]) button.ac-x{background:transparent !important;color:var(--text2) !important}","html[data-themed] button.ac-x{background:transparent !important;color:var(--text2) !important}","html:not([data-themed]) button.ac-x:hover{color:var(--fg-red) !important}","html[data-themed] button.ac-x:hover{color:var(--fg-red) !important}","html button.bm-opt{font-size:13px !important}","html button.bm-g{border:1px solid var(--border) !important;border-radius:10px !important;min-width:0 !important}","html:not([data-themed]) button.bm-g{background:var(--surface2) !important}","html[data-themed] button.bm-g{background:var(--surface2) !important}","html button.bm-gh{padding:8px 10px !important}","html button.bm-s{padding:8px 10px !important}","html button.bm-gh{border-bottom:1px solid var(--border) !important}","html:not([data-themed]) button.bm-gh{background:var(--card) !important}","html[data-themed] button.bm-gh{background:var(--card) !important}","html button.bm-s{border-top:1px solid var(--border) !important;font-size:13px !important}","html .bm-gh + button.bm-s{border-top:0 !important}","html button.bm-tag{font-size:11px !important;font-weight:600 !important;border:1px solid var(--border) !important;border-radius:6px !important;padding:0 6px !important}","html:not([data-themed]) button.bm-tag{color:var(--text2) !important}","html[data-themed] button.bm-tag{color:var(--text2) !important}","@container st (max-width:760px){\nhtml button.st-status{padding:8px 12px !important;font-size:12.5px !important}\nhtml button.st-nav{border:1px solid var(--border) !important;border-radius:10px !important;padding:6px 8px !important}\nhtml:not([data-themed]) button.st-nav{background:var(--card) !important}\nhtml[data-themed] button.st-nav{background:var(--card) !important}\nhtml button.st-si{border:1px solid var(--border) !important;border-radius:999px !important;padding:5px 11px !important;font-size:12.5px !important}\nhtml:not([data-themed]) button.st-si{background:var(--surface2) !important}\nhtml[data-themed] button.st-si{background:var(--surface2) !important}\nhtml button.st-si.on{border-color:var(--st-acc) !important}\nhtml:not([data-themed]) button.st-si.on{background:var(--st-acc) !important;color:var(--st-acc-ink) !important}\nhtml[data-themed] button.st-si.on{background:var(--st-acc) !important;color:var(--st-acc-ink) !important}\nhtml button.st-hd{padding-left:14px !important;padding-right:14px !important}\nhtml button.st-bd{padding-left:14px !important;padding-right:14px !important}\nhtml button.st-ft{padding-left:14px !important;padding-right:14px !important}\nhtml button.st-drow{padding:12px 14px !important}}"], ss = document.styleSheets, sh = null, at = -1, i, k, rs;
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

/* Nimbus: Imaging > Settings (intune_imaging_settings). Nimbus Admin only. Everything loads and
   saves through the admin API (IntuneImagingAdmin); credential values are write only and never
   come back to the page. One save model: edited cards are marked and Save All sends them together;
   secrets, sites, access and codes save at once. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var S = null, busy = false, shownLinks = null, openReplace = '';

  // Every setting an admin sees: a plain label, one line on what it is for, the help panel text, where it takes effect,
  // and the check run before Save. w marks a risky one (r says why).
  var META = {
    'nimbus.azure.account': { d: 'Not set', l: 'Storage Account', p: 'The Azure storage account for device logs, boot media and the imaging engine.',
      h: 'Devices download the engine from this account and upload their logs to it, through short-lived links that ServiceNow signs with the storage key. Without it, no device can image.',
      u: 'Every job (engine download, log upload) and every boot media build.', v: 'account' },
    'nimbus.azure.logs_container': { l: 'Device Logs Container', p: 'Where each job uploads its logs.',
      h: 'Each device gets a link that can only write to its own job folder. The account needs Data Lake (hierarchical namespace) turned on for that.', u: 'Log uploads in every job; Logs on the job page.', v: 'container' },
    'nimbus.azure.media_container': { l: 'Boot Media Container', p: 'Where Nimbus Server puts USB stick images and ISO files.',
      h: 'Technicians download boot media from here on USB and Boot Media. It never holds passwords, packages or join files.', u: 'USB and Boot Media downloads.', v: 'container' },
    'nimbus.azure.engine_container': { l: 'Engine Container', p: 'Where the imaging engine is published.',
      h: 'Every job gets a read link to this container to download the engine. Keep only engine files in it.', u: 'Every job (engine download).', v: 'container' },
    'nimbus.azure.requests_container': { l: 'Nimbus Server Container', p: 'Where ServiceNow leaves signed requests for Nimbus Server and reads its answers.',
      h: 'Boot media builds, engine publishing, driver packs, updates and diagnostics travel through this private container. Devices never get a link to it.', u: 'Nimbus Server.', v: 'container' },
    'nimbus.domain.name': { l: 'Domain', p: 'The Active Directory domain Hybrid task sequences join, as a full DNS name.',
      h: 'Hybrid devices get an offline join file made by Nimbus Server, running as the domain join account. A sequence or job can still name another domain with DomainName.', u: 'Hybrid task sequences (offline domain join).' },
    'nimbus.domain.ou': { l: 'OU for New Computers', p: 'Where new Hybrid computers are created. Paste the distinguished name, or the path as Active Directory shows it.',
      h: 'Like OU=Imaged,OU=Computers,DC=company,DC=com, or company.com/Computers/Imaged (turned into the distinguished name when saved). A sequence or job can still name another OU with DomainOU.', u: 'Hybrid task sequences (offline domain join).' },
    'nimbus.domain.existing': { l: 'When the Name Is Already in Active Directory', p: 'What a Hybrid job does when its computer name is already in Active Directory.',
      h: 'Stop: the job waits before anything is erased until the computer is removed from AD. Reuse: the existing computer account is reset and used, only when the join account may reset it.',
      u: 'Hybrid task sequences (the check at Start, before the wipe).', o: [['stop', 'Stop'], ['reuse', 'Reuse']] },
    'nimbus.entra.cleanup_mode': { l: 'Old Microsoft Entra Devices', p: 'After Ready, Nimbus looks for other Microsoft Entra devices with the job\'s name and lists them on the job.', d: 'report',
      h: 'Report only: the job shows which Entra device is the live one and which old ones would be removed. Nothing is removed yet. Off: no check.',
      u: 'Entra and Hybrid jobs, for a day after Ready.', o: [['report', 'Report Only'], ['off', 'Off']] },
    'nimbus.azure.userstate_container': { l: 'User Files Container', p: 'Where a job keeps the user\'s files while the device is rebuilt.',
      h: 'Only domain-joined (hybrid) sequences with the user files steps use it. Each job gets a link to its own file only, written once before the wipe and read once after. Data Lake must be on, like the logs container.', u: 'User files steps (domain-joined sequences).', v: 'container' },
    'nimbus.azure.blob_endpoint': { d: 'Azure', l: 'Blob Endpoint', p: 'Leave empty for Azure. Only for a private endpoint or a test emulator.',
      h: 'Empty means https://<storage account>.blob.core.windows.net, which is right for Azure.', u: 'Every link ServiceNow signs.', v: 'https' },
    'nimbus.windows.auto_approve': { l: 'Approve Newer Windows Builds Automatically', p: 'A build newer than every build of its release becomes the build devices get; older builds of that release are retired, never deleted, so no device installs an old image.',
      h: 'OSDCloud\'s catalog comes first. A build from Microsoft\'s catalog is approved only for a Windows family OSDCloud has nothing for (Windows 10 today), and it is retired once an OSDCloud build of its release is approved. Only a release in use is approved this way (it has an approved build, or an approved task sequence names it); the first build of a new release waits for you. Task sequence versions pinned to one exact build are never changed: Content and Status list any that are pinned to a retired build. Off: every new build waits as New for an admin.', u: 'The daily Windows check (Content Library).' },
    'nimbus.windows.monthly_images': { l: 'Monthly Updated Windows Images', p: 'Nimbus Server builds each release in use with the month\'s updates, the day after Patch Tuesday.', w: 1,
      h: 'Devices then install Windows already up to date, so the Windows Update step is short. Each image arrives in the Content Library as New and reaches devices only after you approve it. Off (the default): devices install Microsoft\'s download and Intune updates Windows after the device joins.', u: 'The daily Windows check (Content Library).' },
    'nimbus.windows.language': { l: 'Windows Language', p: 'The language of the Windows builds Nimbus adds from Microsoft.', d: 'en-us',
      h: 'The daily Windows check adds only builds in this language, for example en-us or en-gb. Builds already in the Content Library stay as they are.', u: 'The daily Windows check (Content Library).', v: 'lang' },
    'nimbus.windows.catalogs': { l: 'Windows Catalog Links', p: 'Advanced. Extra Microsoft catalog links the daily Windows check reads. Nimbus finds new releases by itself, so you do not need to add any.', d: 'The built-in Windows 11 catalog',
      h: 'JSON, a list of links, for example ["https://download.microsoft.com/.../products.xml"]. The release of each build comes from Microsoft\'s file names. The older form {"25H2": "link"} still works. Catalogs Microsoft ships as a cabinet file are read by Nimbus Server.', u: 'The daily Windows check (Content Library).', v: 'json' },
    'nimbus.drivers.lenovo_catalog': { l: 'Lenovo Driver Catalog', p: 'Lenovo\'s driver pack list, read the first time a Lenovo model images.', d: 'Lenovo\'s public catalog',
      h: 'Empty uses https://download.lenovo.com/cdrt/td/catalogv2.xml. The pack Lenovo lists for the model and Windows release is saved in the Content Library for every later device.', u: 'Drivers step on Lenovo devices.', v: 'https' },
    'nimbus.hello.assigned_sources': { d: 'None', l: 'Office Network Addresses', p: 'Optional. The public addresses your offices reach the internet from, one per line.',
      h: 'Office detection comes from the device\'s internal network, not from this list: the domain\'s DNS suffix from DHCP with a domain controller answering, or else a site\'s subnets (Sites). A subnet match only names the site and the network; it never opens the device menu without a tech code. This list is optional and only used for the hello rate limits and for handing an assigned device its job. Use IPv4 addresses or ranges such as 203.0.113.0/24, or exact IPv6 addresses.',
      u: 'Every device that starts (on-site check, site from the network).', v: 'cidrs' },
    'nimbus.hello.learn_sources': { l: 'Learn Office Addresses From Imaging', p: 'Trust a public address once real jobs prove it is an office.', w: 1,
      h: 'An address is learned after at least 5 real jobs reached Ready from it in the last 90 days, from at least 2 devices, each started by a technician with a tech code or from ServiceNow. Then a device assigned by serial starts its job by itself from that address. Off: only the addresses typed above count.',
      u: 'Assigned devices on an office network that is not typed above.' },
    'nimbus.claim.minutes': { l: 'Code Lifetime (Minutes)', p: 'How long a device\'s claim code works before it shows a new one.',
      h: 'A device nobody assigned shows a code and QR. A technician claims it on Image a Device within this time.', u: 'Claim codes on devices.', v: { min: 5, max: 60 } },
    'nimbus.claim.poll_seconds': { l: 'Check Interval (Seconds)', p: 'How often a waiting device asks whether it was claimed.',
      h: 'Lower starts a claimed device sooner; higher means less traffic. 3 seconds suits most sites.', u: 'Devices showing a claim code.', v: { min: 2, max: 30 } },
    'nimbus.assignment.hours': { l: 'Assignment Lifetime (Hours)', p: 'How long an assignment waits for its device to boot.',
      h: 'After this, the assignment expires and the device shows a claim code instead. At most 24 hours. Each assignment is used once, when its device starts the job.', u: 'Image a Device (Assign).', v: { min: 1, max: 24 } },
    'nimbus.countdown.seconds': { l: 'Start Countdown (Seconds)', p: 'How long an assigned device counts down before it erases the disk.',
      h: 'Gives anyone at the device a moment to stop it. 0 starts at once.', u: 'Assigned devices.', v: { min: 0, max: 300 } },
    'nimbus.menu.enabled': { l: 'Show the Device Menu', p: 'Technicians pick a task sequence on the device itself.', w: 1,
      h: 'On the office network, or anywhere after a tech code. Off: devices show only a claim code.', u: 'The device menu in boot media.' },
    'nimbus.menu.pin_enabled': { l: 'Tech Codes Away From the Office', p: 'Technicians open the device menu off the office network with their own code.', w: 1,
      h: 'Off: away from the office, devices show only a claim code.', u: 'The device menu in boot media.' },
    'nimbus.menu.default_sequence': { l: 'Default Task Sequence', p: 'Preselected on the device menu, Image a Device, Reimage a Device and the Deskside app. A device not offered it keeps the usual first choice.',
      h: 'A technician can still pick another sequence. A scheduled job, or the sequence last started at the same bench, still comes first.', u: 'The next menu on every device and the next page load.', d: 'None, the first sequence on the menu' },
    'nimbus.repairs.page_enabled': { l: 'Enrollment Repairs Page', p: 'Shows the Enrollment Repairs page in the Imaging menu. It is still being built, so it stays off for now.', d: 'false',
      h: 'Off: the Enrollment Repairs row leaves the Imaging menu, and opening the page shows that it is turned off. Repairs started from the boot menu or the repair script still run and are still recorded; only the page is hidden.',
      u: 'The Imaging menu and the Enrollment Repairs page, on the next page load.' },
    'nimbus.menu.confirm_hold_seconds': { l: 'Hold to Erase (Seconds)', p: 'How long a technician holds Start before the disk is erased. 0 is one press.', w: 1,
      h: 'A longer hold prevents an accidental start.', u: 'The device menu in boot media.', v: { min: 0, max: 10 } },
    'nimbus.pin.max_tries': { l: 'Wrong Codes Before a Lock', p: 'How many wrong tries a technician gets before a lock.', w: 1,
      h: 'After this many wrong tries the technician is locked out for the lock time below.', u: 'The device menu in boot media.', v: { min: 3, max: 10 } },
    'nimbus.pin.lock_minutes': { l: 'Lock Time (Minutes)', p: 'How long a technician stays locked out after too many wrong tries.', w: 1,
      h: 'They can still start the device from ServiceNow with its claim code meanwhile.', u: 'The device menu in boot media.', v: { min: 5, max: 1440 } },
    'nimbus.savings.tool_cost': { l: 'Imaging Tool Cost per Device ($)', p: 'What a paid imaging tool would cost for each device imaged. Empty: not counted.', u: 'Insights, Estimated Savings.', v: { min: 0, max: 100000 } },
    'nimbus.savings.tech_rate': { l: 'Technician Cost per Hour ($)', p: 'What an hour of a technician costs, for the hands-on time saved.', d: '35', u: 'Insights, Estimated Savings.', v: { min: 0, max: 10000 } },
    'nimbus.savings.old_minutes': { l: 'Hands-On Minutes per Device Before', p: 'Technician minutes per device the old way: preparing, watching, finishing by hand.', d: '45', u: 'Insights, Estimated Savings.', v: { min: 0, max: 600 } },
    'nimbus.savings.nimbus_minutes': { l: 'Hands-On Minutes with Nimbus', p: 'Technician minutes per device with Nimbus: pick the sequence, type the code, plug in.', d: '3', u: 'Insights, Savings.', v: { min: 0, max: 600 } },
    'nimbus.prices.storage_gb_month': { l: 'Storage, per GB a Month ($)', p: 'What Azure charges to keep 1 GB for a month.', d: '0.0208', v: 'price',
      h: 'Copy your own price from the Azure invoice or the Azure pricing page (Blob Storage, your region, tier and redundancy). Empty uses 0.0208, Hot LRS in a US region.', u: 'Insights, Costs (an estimate; the invoice is the real figure).' },
    'nimbus.prices.egress_gb': { l: 'Downloads, per GB ($)', p: 'What Azure charges for each GB devices download out of Azure, after the free allowance.', d: '0.087', v: 'price',
      h: 'Called data transfer out, or internet egress, on the invoice. Empty uses 0.087, the first price tier in North America.', u: 'Insights, Costs (an estimate; the invoice is the real figure).' },
    'nimbus.prices.free_egress_gb': { l: 'Free Downloads a Month (GB)', p: 'How many GB a month Azure lets out free of charge.', d: '100', v: 'price',
      h: 'Most plans include the first 100 GB a month. The allowance is shared by everything in the subscription, so the High figure on Insights leaves it out. Enter 0 if your plan has none.', u: 'Insights, Costs (an estimate; the invoice is the real figure).' },
    'nimbus.prices.write_10k': { l: 'Write Operations, per 10,000 ($)', p: 'What Azure charges for 10,000 writes. Listing a container is billed like a write on the Hot tier.', d: '0.065', v: 'price',
      h: 'Copy it from the invoice or the pricing page (Write Operations, and List and Create Container Operations). Empty uses 0.065, Hot LRS in a US region.', u: 'Insights, Costs (an estimate; the invoice is the real figure).' },
    'nimbus.prices.read_10k': { l: 'Read Operations, per 10,000 ($)', p: 'What Azure charges for 10,000 reads.', d: '0.005', v: 'price',
      h: 'Copy it from the invoice or the pricing page (Read Operations). Empty uses 0.005, Hot LRS in a US region.', u: 'Insights, Costs (an estimate; the invoice is the real figure).' },
    'nimbus.menu.always_code': { l: 'Always Ask for a Tech Code', p: 'Every device that starts without a claim or an assignment asks for a code before it shows any task sequence, on any network.', w: 1,
      h: 'Off: devices that show the office domain (its DNS suffix and a domain controller answering) or connect from an Office Network Address show the menu with no code; a site subnet alone never does. On: a stick found in a drawer cannot image anything. A technician types their own code (My Tech Code on the Overview) or the global tech password. Claimed and assigned devices never ask.', u: 'The device menu on every USB stick.' },
    'nimbus.test.intune_limit': { l: 'Test Devices in Intune', p: 'While testing, how many imaged devices may join Entra and Intune. Empty: no limit (production).',
      h: 'The first devices that reach the join hold a place; every later job images without joining Entra, Intune or the domain, and its timeline says why. A place comes back when its job ends before the package was sent.', u: 'The Join Entra and domain join steps.', v: { min: 0, max: 1000 } },
    'nimbus.hello.per_serial_limit': { l: 'New Codes per Device (5 Minutes)', p: 'How many claim codes one device may open from one address in 5 minutes.',
      h: 'Protects ServiceNow from a device stuck in a restart loop. Raise it only if real devices are refused.', u: 'Devices starting without an assignment.', v: { min: 1, max: 100 } },
    'nimbus.hello.per_source_limit': { l: 'New Codes per Address (5 Minutes)', p: 'How many claim codes one public address may open in 5 minutes.',
      h: 'Office network addresses are exempt. Raise it for a busy site behind one address.', u: 'Devices starting without an assignment.', v: { min: 1, max: 1000 } },
    'nimbus.hello.global_limit': { l: 'New Codes for Everyone (15 Minutes)', p: 'A ceiling on new claim codes for the whole instance.',
      h: 'Above it, every new device waits a few minutes. It only matters in a flood.', u: 'Devices starting without an assignment.', v: { min: 10, max: 10000 } },
    'nimbus.job_token.hours': { l: 'Job Token Lifetime (Hours)', p: 'How long a device may keep reporting on its job.',
      h: 'Must outlast the download, the install and first boot, including updates. The token is cut to 15 minutes when the job ends.', u: 'Every job.', v: { min: 1, max: 12 } },
    'nimbus.logsas.minutes': { l: 'Log Upload Link Lifetime (Minutes)', p: 'How long each log upload link works.',
      h: 'A device asks for a fresh link for every upload, so this only covers one upload. Shorter is safer.', u: 'Log uploads in every job.', v: { min: 5, max: 120 } },
    'nimbus.media_sas.minutes': { l: 'Engine Download Link Lifetime (Minutes)', p: 'How long the engine download links in a job work.',
      h: 'Must cover the engine download at the start of a job. Shorter is safer.', u: 'Every job (engine download).', v: { min: 5, max: 240 } },
    'nimbus.links.claim_url': { l: 'Claim QR Link', p: 'Where the QR code on a waiting device leads. Must contain {code}.',
      h: '{base} is this instance\'s address. Keep it short: a shorter link makes a QR code that scans more easily.', u: 'The claim screen on devices.', v: 'claimurl' },
    'nimbus.links.job_url': { l: 'Needs Attention QR Link', p: 'Where the QR code on a failed device leads. Must contain {id} or {number}.',
      h: '{base} is this instance\'s address, {id} the job and {number} the job number. The default opens the job page.', u: 'The Needs Attention screen on devices.', v: 'joburl' },
    'nimbus.boot.api_bases': { d: 'This instance only', l: 'ServiceNow Addresses for Boot Media', p: 'The address a USB stick talks to, then any fallbacks, comma separated.',
      h: 'Empty means this instance only. Built into each new boot media build; sticks already made keep their addresses.', u: 'New boot media builds.', v: 'bases' },
    'nimbus.boot.environment': { d: 'From the instance name', l: 'Environment Name', p: 'Dev, test or prod, shown on the stick and its screens.',
      h: 'Empty takes it from the instance name. Built into each new boot media build.', u: 'New boot media builds.' },
    'nimbus.boot.failover_seconds': { l: 'Failover Wait (Seconds)', p: 'How long a device waits before it tries the next ServiceNow address.',
      h: 'Only matters when boot media has more than one address.', u: 'New boot media builds.', v: { min: 30, max: 900 } },
    'nimbus.requests.hours': { l: 'Nimbus Server Request Lifetime (Hours)', p: 'A request Nimbus Server has not picked up in this time is refused.',
      h: 'Stops an old request from running long after it was asked for, for example after the server was off for a day.', u: 'Nimbus Server.', v: { min: 1, max: 168 } },
    'nimbus.engine.version': { d: 'The Current engine', l: 'Engine Version Override', p: 'Leave empty to use the engine marked Current on USB and Boot Media.',
      h: 'Pins every new job to one engine version, for example while a new engine is checked. A task sequence version can also pin its own.', u: 'Every new job.' },
    'nimbus.alerts.email': { d: 'Nobody (Status page and Overview only)', l: 'Send Alerts To', p: 'People and groups from ServiceNow, or any email address. Search, then pick.',
      h: 'Each problem is mailed once when it starts and once when it clears: the server offline, a failed build, an expiring package or link, jobs that lost contact, a step failing on several devices. The Status page and the Overview show the same.', u: 'The 5-minute status check.', v: 'recipients' },
    'nimbus.access.people_domains': { d: 'The domain under Domain Join', l: 'Company Email Domains', p: 'Only people with an email address at one of these domains can get an Imaging role. Comma separated, like example.com.',
      h: 'Grant Access offers only enabled Microsoft 365 people: active and not locked out in ServiceNow, synced from the company directory, with an email address at one of these domains. Service, integration, room and shared mailbox accounts are never offered, and ServiceNow refuses a grant to them.', u: 'Grant Access (Settings, Access).' },
    'nimbus.access.skip_folders': { d: 'None', l: 'Directory Folders That Are Not People', p: 'Accounts in these Active Directory folders (OU names) never get an Imaging role. Comma separated.',
      h: 'For folders that hold shared mailboxes, meeting rooms, service accounts or hires who have not started yet. Use the folder name only, for example Shared-Mailboxes.', u: 'Grant Access (Settings, Access).' },
    'nimbus.access.need_manager': { d: 'true', l: 'Only People With a Manager', p: 'On: an account needs a manager in the company directory to get an Imaging role, as every staff member synced from HR has.',
      h: 'Test, training and other odd accounts in the staff folders usually have no manager. Turn this off only if real technicians are missing from the search because their manager is not set.', u: 'Grant Access (Settings, Access).' },
    'nimbus.ppkg.expires': { l: 'Entra Enrollment Package Expires', p: 'The date the package\'s bulk token expires (at most 180 days after it was made).',
      h: 'The Overview and Status turn yellow 30 days before this date and red after it; Entra joins fail once it has passed. Update it whenever you upload a new package.', u: 'The 5-minute status check, Overview and Status.', v: 'date' },
    'nimbus.ppkg.sccm_reminder': { d: 'true', l: 'SCCM Reminder', p: 'After each new package, show Update the package in SCCM on the Enrollment Package page and the Overview until an admin marks it done. Turn it off when SCCM is gone.',
      u: 'The Enrollment Package page, the Overview and Status.' },
    'nimbus.ppkg.account': { l: 'Package Service Account', p: 'The account that signs in once at each Renew Package (like name@company.com). It must not need MFA; its password is never stored.', u: 'Renew Package on the Enrollment Package page.' },
    'nimbus.ppkg.lab_sequence': { l: 'Lab Sequence for the Test', p: 'The lab Entra task sequence (its sys_id) a renewed package is tested with before it is put in use. Pick it on the Enrollment Package page, Template tab.', u: 'Renew Package, the lab test.' },
    'nimbus.ppkg.lab_serial': { d: 'NIMTEST-PPKG', l: 'Lab Serial for the Test', p: 'The lab serial a renewed package is tested on before it is put in use.', u: 'Renew Package, the lab test.' },
    'nimbus.ppkg.client_id': { l: 'App Registration Client ID', p: 'Only for Sign In with Microsoft at Renew Package: the app registration Nimbus Server signs in with. Leave empty for the device code.', u: 'Renew Package, the sign-in.' },
    'nimbus.jobs.stale_hours': { l: 'Close Stalled Jobs After (Hours)', p: 'A job that hears nothing from its device for this many hours closes by itself. 0 never closes one.',
      h: 'For a device that failed, was turned off or was taken away while its job stayed open, imaging or in Needs Attention. The job ends Cancelled, its time stops at the device\'s last contact so imaging times and Insights stay true, and its timeline says why. Nothing is deleted.', u: 'The 5-minute status check.', v: { min: 0, max: 168 } },
    'nimbus.techcode.expire_days': { l: 'A Code Lasts (Days)', p: 'How long a personal or vendor tech code works after it was made.', d: '90', v: { min: 7, max: 365 },
      h: 'Then the technician gets a new one under My Tech Code. A changed number applies to every code at once.', u: 'Personal and vendor tech codes (Settings, Access).' },
    'nimbus.techcode.warn_days': { l: 'Warn Before It Expires (Days)', p: 'How many days before a tech code ends its owner is warned.', d: '14', v: { min: 1, max: 60 },
      h: 'A banner on every Imaging page, and the device says so after the code is typed. Fewer days than a code lasts.', u: 'Personal and vendor tech codes (Settings, Access).' },
    'nimbus.freeze.restart': { d: 'false', l: 'Restart a Frozen Step', p: 'A device whose step in the boot image has not moved restarts itself once for that step, then picks its job up again.',
      h: 'Before it restarts it sends a screenshot and says so on the timeline of its job. It restarts only once for each step; stuck again in the same step, it only reports it. Off: the freeze watch only reports a stuck step.', u: 'Jobs in the boot image, from their next plan.' },
    'nimbus.freeze.restart_minutes': { d: '20', l: 'Restart After (Minutes)', p: 'How long a step in the boot image may stay stuck before the device restarts itself. At least 15.', v: { min: 15, max: 240 },
      h: 'The freeze watch reports a stuck step after 10 minutes either way.', u: 'Jobs in the boot image, when Restart a Frozen Step is on.' },
    'nimbus.lab.code_test': { l: 'Lab Devices Use Tech Codes', p: 'Development only. Lab devices show the tech code screen instead of the menu, to test that screen.',
      h: 'Off: lab devices get the device menu at once. On: they must enter a tech code first, as a device away from the office does.', u: 'Lab devices that start without an assignment.' },
    'nimbus.lab.enabled': { l: 'Lab Devices', p: 'Test serials (NIMTEST, NIMCONTRACT) and lab-only task sequences. Development instances only.',
      h: 'Off: test serials are treated like any other device and lab task sequences cannot start.', u: 'Image a Device, the device menu, every job.' },
    // Device screens (task sequence variables every device gets).
    NimbusCompanyName: { l: 'Company Name', p: 'Shown beside the Nimbus name on every device screen while it images.', h: 'Windows has no place for a company name on its lock or sign-in screen. To brand those, upload a company lock screen image in the task sequence (Lock screen and wallpaper step).', u: 'Every Nimbus device screen.' },
    NimbusNotice: { l: 'Message While Imaging', p: 'One line under the progress, for example "Please keep this device plugged in."', u: 'The imaging screen.' },
    NimbusSecondsPerWeight: { d: '7', l: 'Time Estimate Pace', p: 'Advanced. Where the "About N min left" estimate starts; it corrects itself as the job runs.', u: 'The imaging screen.', v: { min: 1, max: 60 } },
    NimbusPrefetch: { d: 'true', l: 'Download Drivers During the Windows Install', p: 'Saves several minutes by downloading the driver pack while Windows installs.', u: 'Every job with a driver pack.' },
    NimbusAttentionNotice: { l: 'Needs Attention Message', p: 'The line a technician reads when a job stops.', u: 'The Needs Attention screen.' },
    NimbusSupportText: { l: 'Support Contact', p: 'Added to the Needs Attention and Could Not Start screens, for example the Service Desk number.', u: 'The Needs Attention and Could Not Start screens.' },
    NimbusReadyNotice: { l: 'Ready Message', p: 'The line on the Ready screen when imaging is done.', u: 'The Ready screen.' },
    NimbusGateNote: { l: 'Ready Check Note', p: 'The note under the list of checks on the Ready screen.', u: 'The Ready screen.' },
    NimbusNextNote: { l: 'What Happens Next Note', p: 'The note under What Happens Next, shown before the job\'s plan arrives.', u: 'The imaging screen.' },
    NimbusReadyCountdownSeconds: { d: '10', l: 'Ready Screen Time (Seconds)', p: 'How long the Ready screen stays before the device restarts to the sign-in screen.', u: 'The Ready screen.', v: { min: 0, max: 600 } },
    NimbusAutoRetries: { d: '2', l: 'Tries Before Asking for Help', p: 'How many times a failed step tries again by itself before the job goes to Needs Attention.',
      h: 'Each try shows on the job\'s timeline. The start checks, restarts, power off and refusals are never retried. A step can set its own number in the Builder.', u: 'Every step that fails (engine 0.13.2 or later).', v: { min: 0, max: 5 } },
    NimbusAutoRetrySeconds: { d: '60,300', l: 'Wait Before Each Try (Seconds)', p: 'Seconds to wait before each new try, separated by commas.',
      h: 'The first number is the wait before the second try, the next before the third, and so on. The last number repeats if there are more tries than numbers.', u: 'Every step that fails (engine 0.13.2 or later).', v: 'seconds' },
    NimbusRestartDelaySeconds: { d: '3', l: 'Restart Delay (Seconds)', p: 'How long the Restarting Into Windows screen shows.', u: 'The restart screen.', v: { min: 0, max: 60 } },
    NimbusReadyWatchMinutes: { d: '120', l: 'Time Allowed to Reach Sign-In (Minutes)', p: 'If Windows takes longer than this after imaging, the job fails and its logs are sent.', u: 'First boot.', v: { min: 15, max: 600 } },
    // Secrets.
    'azure-storage-key': { l: 'Storage Account Key', p: 'Signs the short-lived links devices and Nimbus Server use. Paste key1 from the storage account\'s Access Keys.' },
    localadmin: { l: 'Local Administrator Password', p: 'The starting password of the local administrator account until Intune LAPS rotates it.' },
    'bios-lenovo': { l: 'Lenovo BIOS Password', p: 'The supervisor password on Lenovo devices, for BIOS settings and BIOS updates.' },
    'bios-dell': { l: 'Dell BIOS Password', p: 'The setup password on Dell devices, for BIOS settings and BIOS updates.' },
    'bios-dell-old': { l: 'Previous Dell BIOS Password', p: 'Lets a device that still has the old password be changed to the new one.' },
    'bios-hp': { l: 'HP BIOS Password', p: 'The setup password on HP devices, for BIOS settings and BIOS updates.' },
    'provisioning-package': { l: 'Entra Enrollment Package', p: 'The bulk enrollment package (.ppkg) that joins Entra and enrolls in Intune. Upload the file made in Windows Configuration Designer; renew it before its token expires (180 days).',
      h: 'The file is stored in Azure like a library file. A device gets a 30-minute link to it only when its own Join Entra step runs, and the link is scrubbed from its logs.' },
    'nimbus-claim-pepper': { l: 'Claim Code Key', p: 'Protects claim codes. Made automatically and never leaves ServiceNow.' },
    'nimbus-signing-key': { l: 'Request Signing Key Password', p: 'Protects the key ServiceNow signs Nimbus Server requests with. Made automatically and never leaves ServiceNow.' }
  };
  // Settings that came after the first build of this page, and the risky ones.
  META['nimbus.subnets.lookback_days'] = { l: 'Look Back (Days)', p: 'How many days of imaging jobs Suggested Subnets reads.',
    h: 'Only real imaging jobs count: never lab serials, virtual machines, Enrollment Repairs or jobs that never started.', u: 'Suggested Subnets (Sites and Naming).', v: { min: 7, max: 365 } };
  META['nimbus.subnets.min_devices'] = { l: 'Devices Needed to Recommend a Network', p: 'Different devices with the company DNS suffix on the same network.',
    h: 'One device is enough when the network sits next to a site subnet. Fewer devices than this show as Watching.', u: 'Suggested Subnets (Sites and Naming).', v: { min: 1, max: 10 } };
  META['nimbus.subnets.ignore'] = { l: 'Networks Never Suggested', p: 'One per line, like 10.99.0.0/16 or 10.0.2.0. Lab and virtual machine networks belong here.',
    h: 'Dismissing a network as a lab network adds it here. ServiceNow checks each line when you save.', u: 'Suggested Subnets (Sites and Naming).', v: 'cidrs' };
  META['nimbus.lab.enabled'].w = 1;
  META['nimbus.lab.enabled'].r = 'On TEST or Prod this lets lab task sequences and test serials reach real imaging. Keep it on only on a development instance.';
  META['nimbus.engine.version'].w = 1;
  META['nimbus.engine.version'].r = 'Every new job downloads the version picked here. Pick an older one only to roll back a bad release, then go back to Default.';
  META['nimbus.menu.always_code'].r = 'Off: devices on the office domain, or connecting from an office network address, show the menu with no code. A stick found in a drawer could then start an erase.';
  META['nimbus.menu.enabled'].r = 'Off: technicians can no longer pick a task sequence on the device, only from a claim code.';

  // Cards of settings. Each name is one row; a card saves with Save All.
  var GROUPS = [
    { id: 'azure', title: 'Azure Storage', sub: 'Device logs, boot media, the engine and Nimbus Server requests.', names: ['nimbus.azure.account', 'nimbus.azure.blob_endpoint'] },
    { id: 'containers', title: 'Containers', sub: '', names: ['nimbus.azure.media_container', 'nimbus.azure.engine_container', 'nimbus.azure.logs_container', 'nimbus.azure.requests_container', 'nimbus.azure.userstate_container'] },
    { id: 'domain', title: 'Domain Join', sub: 'For Hybrid task sequences. Nimbus Server makes each device\'s join file as its service account.', names: ['nimbus.domain.name', 'nimbus.domain.ou', 'nimbus.domain.existing'] },
    { id: 'entra', title: 'Microsoft Entra Cleanup', sub: 'Old Entra device records that a reimage leaves behind.', names: ['nimbus.entra.cleanup_mode'] },
    { id: 'catalogs', title: 'Windows and Driver Catalogs', sub: 'Where Nimbus finds new Windows builds and driver packs.', names: ['nimbus.windows.auto_approve', 'nimbus.windows.monthly_images', 'nimbus.windows.language', 'nimbus.drivers.lenovo_catalog', 'nimbus.windows.catalogs'] },
    { id: 'package', title: 'Enrollment Package', sub: 'Renew, upload and download it on its own page.', names: ['nimbus.ppkg.expires', 'nimbus.ppkg.sccm_reminder', 'nimbus.ppkg.account', 'nimbus.ppkg.lab_sequence', 'nimbus.ppkg.lab_serial', 'nimbus.ppkg.client_id'] },
    { id: 'office', title: 'Networks', sub: 'How a device knows it is at an office.', names: ['nimbus.hello.assigned_sources', 'nimbus.hello.learn_sources'] },
    { id: 'subnets', title: 'Suggested Subnets Rules', sub: 'When Nimbus suggests a network for a site.', names: ['nimbus.subnets.lookback_days', 'nimbus.subnets.min_devices', 'nimbus.subnets.ignore'] },
    { id: 'claim', title: 'Claim Codes', sub: 'The code a device shows until a technician claims it on Image a Device.', names: ['nimbus.claim.minutes', 'nimbus.claim.poll_seconds'] },
    { id: 'assign', title: 'Assigned Devices', sub: 'Devices a technician assigned by serial before they boot.', names: ['nimbus.assignment.hours', 'nimbus.countdown.seconds', 'nimbus.test.intune_limit'] },
    { id: 'menu', title: 'Device Menu', sub: 'Technicians pick a task sequence on the device itself.', names: ['nimbus.menu.enabled', 'nimbus.menu.pin_enabled', 'nimbus.menu.confirm_hold_seconds', 'nimbus.pin.max_tries', 'nimbus.pin.lock_minutes'] },
    { id: 'security', title: 'Device Menu Security', sub: '', names: ['nimbus.menu.always_code'] },
    { id: 'techcodes', title: 'Tech Codes', sub: '', names: ['nimbus.techcode.expire_days', 'nimbus.techcode.warn_days'] },
    { id: 'people', title: 'Who Can Get a Role', sub: 'Who Grant Access offers: enabled Microsoft 365 people and active groups, never service, room or shared mailbox accounts.', names: ['nimbus.access.need_manager', 'nimbus.access.people_domains', 'nimbus.access.skip_folders'] },
    { id: 'alerts', title: 'Alerts', sub: 'Each problem is mailed once when it starts and once when it clears.', names: ['nimbus.alerts.email', 'nimbus.jobs.stale_hours'] },
    { id: 'prices', title: 'Azure Prices', sub: 'US dollars, from the Azure invoice or price sheet for this storage account.', names: ['nimbus.prices.storage_gb_month', 'nimbus.prices.egress_gb', 'nimbus.prices.free_egress_gb', 'nimbus.prices.read_10k', 'nimbus.prices.write_10k'] },
    { id: 'savings', title: 'Cost of Imaging', sub: 'Feeds the time and money saved on Insights.', names: ['nimbus.savings.old_minutes', 'nimbus.savings.nimbus_minutes', 'nimbus.savings.tech_rate', 'nimbus.savings.tool_cost'] },
    { id: 'lab', title: 'Lab Switch', sub: 'Changes what devices are offered.', names: ['nimbus.lab.enabled', 'nimbus.lab.code_test'] },
    { id: 'features', title: 'Features', sub: 'Turn pages that are still being built on or off.', names: ['nimbus.repairs.page_enabled'] },
    { id: 'engine', title: 'Engine Version', sub: 'Which Nimbus engine new jobs download.', names: ['nimbus.engine.version'] },
    { id: 'limits', title: 'Security Limits', sub: 'Protect ServiceNow from floods of new devices.', names: ['nimbus.hello.per_serial_limit', 'nimbus.hello.per_source_limit', 'nimbus.hello.global_limit', 'nimbus.job_token.hours'] },
    { id: 'links', title: 'Links', sub: 'QR codes on device screens and signed link lifetimes.', names: ['nimbus.links.claim_url', 'nimbus.links.job_url', 'nimbus.logsas.minutes', 'nimbus.media_sas.minutes'] },
    { id: 'bootmedia', title: 'Boot Media and Nimbus Server', sub: 'Addresses built into new USB sticks, and request lifetimes.', names: ['nimbus.boot.api_bases', 'nimbus.boot.environment', 'nimbus.boot.failover_seconds', 'nimbus.requests.hours'] },
    { id: 'freeze', title: 'Frozen Steps', sub: 'What a device does when a step in the boot image stops moving.', names: ['nimbus.freeze.restart', 'nimbus.freeze.restart_minutes'] },
    // Saved by the Boot Menu section, never shown as a row.
    { id: 'bootorder', title: 'Boot Menu', sub: '', names: ['nimbus.menu.group_order', 'nimbus.menu.default_sequence'] }
  ];
  // Device screens: the wording and timing every device gets, by the screen it shows on.
  var SCREENS = [
    { id: 'scr-all', title: 'Every Screen', names: ['NimbusCompanyName'] },
    { id: 'scr-imaging', title: 'While Imaging', names: ['NimbusNotice', 'NimbusNextNote', 'NimbusPrefetch', 'NimbusSecondsPerWeight'] },
    { id: 'scr-attention', title: 'Needs Attention', names: ['NimbusAttentionNotice', 'NimbusSupportText'] },
    { id: 'scr-retry', title: 'When Something Fails', names: ['NimbusAutoRetries', 'NimbusAutoRetrySeconds'] },
    { id: 'scr-ready', title: 'Ready and First Boot', names: ['NimbusReadyNotice', 'NimbusGateNote', 'NimbusReadyCountdownSeconds', 'NimbusRestartDelaySeconds', 'NimbusReadyWatchMinutes'] }
  ];
  // Sections. The ids are the deep links (#naming) and stay as they were before the redesign.
  var SECS = [['Setup', [['server', 'Connections', 'plug'], ['naming', 'Sites and Naming', 'pin'], ['secrets', 'Device Secrets', 'key']]],
    ['Devices', [['devices', 'How Devices Start', 'play'], ['menu', 'Boot Menu', 'list'], ['splash', 'Device Screens', 'scr']]],
    ['People', [['access', 'Access', 'user']]], ['Operations', [['alerts', 'Alerts', 'bell'], ['costs', 'Costs', 'coin']]], ['Rare', [['advanced', 'Advanced', 'sl']]]];
  var ORDER = [], SECNAME = {};
  SECS.forEach(function (g) { g[1].forEach(function (s) { ORDER.push(s[0]); SECNAME[s[0]] = s[1]; }); });
  var IC = { plug: 'M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4', pin: 'M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', play: 'M6 4l14 8-14 8z',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01', user: 'M16 21v-2a4 4 0 0 0-8 0v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', key: 'M15 7a4 4 0 1 1-3.9 5H7v3H4v-3M15 7h.01',
    scr: 'M3 4h18v12H3zM8 20h8M12 16v4', bell: 'M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4', coin: 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
    sl: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6' };
  function ic(n) { return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + IC[n] + '"/></svg>'; }
  var HDL = '<span class="st-hdl" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>';

  function meta(n) { return META[n] || {}; }
  function label(n) { return meta(n).l || n; }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function trim(x) { return String(x === null || x === undefined ? '' : x).replace(/^\s+|\s+$/g, ''); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function day(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function when(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? 'today ' + t : day(iso) + ', ' + t;
  }
  function When(iso) { var w = when(iso); return w.charAt(0).toUpperCase() + w.slice(1); }
  function daysLeft(iso) { if (!iso) return null; var d = new Date(iso); return isNaN(d.getTime()) ? null : Math.floor((d.getTime() - Date.now()) / 86400000); }
  // A message for the whole page, above the sections. Card results show inside their card (say).
  function note(kind, text) {
    var el = $('setNote');
    if (!el) return;
    el.innerHTML = text ? '<div class="nim-msg ' + kind + '">' + esc(text) + '</div>' : '';
    if (text && (kind === 'ok' || kind === 'err')) {
      var r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > (window.innerHeight || 0)) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
  // A short result inside a card's header, kept across redraws until the card changes again.
  var FLASH = {};
  function say(cardId, kind, text) { FLASH[cardId] = text ? [kind, text] : null; applyFlash(); }
  function applyFlash() {
    for (var k in FLASH) if (FLASH.hasOwnProperty(k)) {
      var c = document.querySelector('#setBody [data-card="' + k + '"] .st-cmsg');
      if (c) { c.className = 'st-cmsg' + (FLASH[k] ? ' ' + FLASH[k][0] : ''); c.textContent = FLASH[k] ? FLASH[k][1] : ''; }
    }
  }
  function cardOf(el) { var c = el && el.closest ? el.closest('[data-card]') : null; return c ? c.getAttribute('data-card') : ''; }
  function api(method, path, body) {
    return fetch(D.api + path, {
      method: method, credentials: 'same-origin',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        var eo = j && (j.error || (j.result && j.result.error)) || null;
        var err = eo ? (eo.message || eo.code || '') : '';
        if (j && j.result && typeof j.result === 'object') j = j.result;
        return { status: r.status, json: j, error: err || (r.status === 200 ? '' : 'HTTP ' + r.status), code: eo && eo.code ? String(eo.code) : '' };
      });
    }, function () { return { status: 0, json: null, error: 'ServiceNow did not answer. Check your connection and try again.', code: '' }; });
  }
  function byName(list, n) { for (var i = 0; i < (list || []).length; i++) if (list[i].name === n) return list[i]; return null; }
  function cred(n) { return byName(S.credentials, n); }
  function setting(n) { return byName(S.settings, n); }
  function eff(n) { var s = setting(n); return s ? (s.value !== '' ? s.value : (defRaw(s) || '')) : ''; }

  // ---------- Connections health: tiles on Connections, and the status line ----------
  function tiles() {
    var key = cred(S.keyCredential), t = S.azureTest, l = S.serverLinks, out = [];
    out.push(key && key.set ? ['ok', 'Storage Key', 'Set', 'Replaced ' + when(key.changedOn) + '. It cannot be read back.'] : ['bad', 'Storage Key', 'Not set', 'Set it in Device Secrets.']);
    out.push(!t ? ['', 'Azure Test', 'Not run yet', 'Run Test Azure after the key is set.'] : [t.ok ? 'ok' : 'bad', 'Azure Test', t.ok ? 'Passed' : 'Failed', When(t.at) + (t.by ? ' by ' + t.by : '')]);
    out.push(!t || t.dataLake === null || t.dataLake === undefined ? ['', 'Data Lake', 'Unknown', 'Shown after the Azure test.']
      : [t.dataLake ? 'ok' : 'bad', 'Data Lake', t.dataLake ? 'On' : 'Off', t.dataLake ? 'Each device reaches only its own log folder.' : 'Turn on the Data Lake Gen2 upgrade in Azure.']);
    if (!l) out.push(['', 'Server Links', 'Not made yet', 'Make them under Nimbus Server.']);
    else {
      var dl = daysLeft(l.expiresAt);
      out.push([dl === null ? '' : dl < 0 ? 'bad' : dl < 14 ? 'warn' : 'ok', 'Server Links', dl === null ? 'Unknown' : dl < 0 ? 'Expired' : 'Valid ' + plural(dl, 'more day', 'more days'),
        (dl !== null && dl < 0 ? 'Expired ' : 'Until ') + day(l.expiresAt) + '.']);
    }
    var sg = S.signing || {};
    if (!sg.ready) out.push(['bad', 'Signing Certificate', 'Not created', sg.problem || 'ServiceNow signs Nimbus Server requests with it.']);
    else {
      var cl = daysLeft(sg.expires);
      out.push([cl === null ? 'ok' : cl < 0 ? 'bad' : cl < 30 ? 'warn' : 'ok', 'Signing Certificate', cl === null ? 'Ready' : cl < 0 ? 'Expired' : 'Valid ' + cl + ' more days', sg.expires ? 'Until ' + day(sg.expires) + '.' : 'Signs Nimbus Server requests.']);
    }
    out.push(serverTile());
    return out;
  }
  // Nimbus Server writes its status about every minute; older than 10 minutes means it is not running.
  function serverTile() {
    var list = S.servers || [];
    if (!list.length) return ['', 'Server Check-In', 'No check-in yet', 'Shows here once the server is installed.'];
    var s = list[0];
    for (var i = 1; i < list.length; i++) if (String(list[i].lastSeen) > String(s.lastSeen)) s = list[i];
    var mins = s.lastSeen ? Math.floor((Date.now() - new Date(s.lastSeen).getTime()) / 60000) : null;
    return [mins === null ? 'warn' : mins > 10 ? 'bad' : 'ok', 'Server Check-In', (s.name || 'Server') + ', ' + (s.version || '?'),
      (mins === null ? 'No time reported' : mins < 2 ? 'Just now' : mins + ' min ago') + (list.length > 1 ? ', ' + list.length + ' servers.' : '.')];
  }
  function tilesHtml() {
    return '<div class="st-tiles">' + tiles().map(function (t) {
      return '<div class="st-tile"><div class="k"><span class="st-dot ' + t[0] + '"></span>' + esc(t[1]) + '</div><div class="v">' + esc(t[2]) + '</div>' + (t[3] ? '<div class="d">' + esc(t[3]) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }

  // ---------- setting rows and the one save model ----------
  // The raw default: the server's fallback, or the built-in one this page knows. Null when there is none.
  function defRaw(s) {
    if (s.fallback !== undefined && s.fallback !== null && s.fallback !== '') return String(s.fallback);
    var d = meta(s.name).d;
    return d !== undefined && /^[A-Za-z0-9.,_-]+$/.test(String(d)) && String(d).indexOf(' ') < 0 ? String(d) : null;
  }
  function isChg(s, v) { var d = defRaw(s); return v !== '' && d !== null && v !== d; }
  function defaultText(s) {
    var m = meta(s.name);
    var d = s.fallback !== '' && s.fallback !== undefined ? s.fallback : m.d || (s.fallback === undefined ? 'Built into the engine' : '');
    if (s.type === 'boolean') d = d === 'true' ? 'On' : d === 'false' ? 'Off' : d;
    if (m.o) for (var i = 0; i < m.o.length; i++) if (m.o[i][0] === d) d = m.o[i][1];
    return d === '' ? 'Empty' : d;
  }
  var SEQ = 0;
  function control(id, s) {
    var m = meta(s.name), v = m.v && typeof m.v === 'object' ? m.v : null, o = ' id="' + id + '" data-orig="' + esc(s.value) + '"';
    if (m.v === 'recipients') return recipients(id, s.value);
    if (s.name === 'nimbus.menu.default_sequence') return bmDefSelect(o, s.value);
    if (s.name === 'nimbus.engine.version' && ENG && ENG.length) {
      var cur = ENG.filter(function (x) { return x.state === 'current'; })[0], seen = false;
      var opts = ENG.map(function (x) { if (x.version === s.value) seen = true; return '<option value="' + esc(x.version) + '"' + (x.version === s.value ? ' selected="selected"' : '') + '>' + esc(x.version + (x.state === 'current' ? ', Current' : ', ' + day(x.created))) + '</option>'; });
      if (s.value && !seen) opts.unshift('<option value="' + esc(s.value) + '" selected="selected">' + esc(s.value) + ', not on the list</option>');
      return '<select class="nim-in"' + o + '><option value="">Default' + (cur ? ' (the Current engine, ' + esc(cur.version) + ')' : ' (the Current engine)') + '</option>' + opts.join('') + '</select>';
    }
    if (m.o) {
      var sel = '<select class="nim-in"' + o + '><option value="">Default (' + esc(defaultText(s)) + ')</option>';
      for (var i = 0; i < m.o.length; i++) sel += '<option value="' + esc(m.o[i][0]) + '"' + (s.value === m.o[i][0] ? ' selected="selected"' : '') + '>' + esc(m.o[i][1]) + '</option>';
      return sel + '</select>';
    }
    if (s.type === 'boolean') {
      var dv = defRaw(s) || 'false', on = (s.value !== '' ? s.value : dv) === 'true';
      return '<button type="button" class="st-tog" role="switch"' + o + ' data-v="' + esc(s.value) + '" data-def="' + dv + '" aria-checked="' + on + '" aria-label="' + esc(label(s.name)) + '"><i></i><span>' + (on ? 'On' : 'Off') + '</span></button>';
    }
    if (m.v === 'cidrs' || m.v === 'json' || s.value.length > 90) {
      return '<textarea class="nim-in' + (m.v === 'json' || m.v === 'cidrs' ? ' nim-mono' : '') + '"' + o + ' rows="3" spellcheck="false" placeholder="' + esc(m.v === 'cidrs' ? 'One address or range per line, for example 203.0.113.0/24' :'Default: ' + defaultText(s)) + '">' + esc(s.value) + '</textarea>';
    }
    return '<input class="nim-in' + (/container|account|endpoint|url|version|catalog|bases|domain\.|ppkg/.test(s.name) ? ' nim-mono' : '') + '"' + o + ' type="' + (s.type === 'number' ? 'number' : m.v === 'date' ? 'date' : 'text') + '"' +
      (v ? ' min="' + v.min + '" max="' + v.max + '"' : '') + ' autocomplete="off" spellcheck="false" value="' + esc(s.value) + '" placeholder="Default: ' + esc(defaultText(s)) + '"/>';
  }
  function helpPanel(id, rows) {
    return '<div class="st-help" id="' + id + '_help" hidden>' + rows.filter(function (r) { return r && r[1]; }).map(function (r) {
      return '<b>' + esc(r[0]) + '</b><span' + (r[0] === 'Technical Name' ? ' class="nim-mono"' : '') + '>' + esc(r[1]) + '</span>';
    }).join('') + '</div>';
  }
  function infoButton(id, name) {
    return '<button type="button" class="st-ib" data-help="' + id + '" aria-expanded="false" aria-controls="' + id + '_help" title="About this setting" aria-label="About ' + esc(name) + '">i</button>';
  }
  function row(kind, s) {
    var id = 'f_' + (++SEQ), m = meta(s.name), lbl = label(s.name), chg = isChg(s, s.value);
    return '<div class="st-row' + (chg ? ' chg' : '') + '" data-kind="' + kind + '" data-name="' + esc(s.name) + '" data-id="' + id + '" data-q="' + esc((lbl + ' ' + s.name + ' ' + (m.p || s.description || '')).toLowerCase()) + '">' +
      '<div><div class="st-sn"><label for="' + id + '">' + esc(lbl) + '</label>' + infoButton(id, lbl) + (m.w ? '<span class="st-tg risk">Risky</span>' : '') +
      '<span class="st-tg chg"' + (chg ? '' : ' hidden') + '>Changed</span></div><div class="st-sk">' + esc(s.name) + '</div><p class="st-sp">' + esc(m.p || s.description) + '</p></div>' +
      '<div>' + control(id, s) + '<div class="st-ferr" id="' + id + '_err" role="alert"></div><div class="st-su"><span>Default: ' + esc(defaultText(s)) + '</span>' +
      '<button type="button" class="st-lnk st-rst" data-reset="' + id + '"' + (s.value !== '' ? '' : ' hidden') + '>Reset to Default</button></div></div>' +
      helpPanel(id, [['What It Does', m.h || s.description], m.w ? ['Why Risky', m.r || 'It changes what every device does at once. Read What It Does first.'] : null, ['Takes Effect', m.u],
        ['Default', defaultText(s)], ['Technical Name', s.name], ['Last Changed', s.changedOn ? When(s.changedOn) + (s.changedBy ? ' by ' + s.changedBy : '') : 'Never']]) + '</div>';
  }
  function group(id) { for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].id === id) return GROUPS[i]; return null; }
  function rowsOf(id) {
    var g = group(id), out = [];
    if (!g) return '';
    for (var i = 0; i < g.names.length; i++) { var s = setting(g.names[i]); if (s) out.push(row('setting', s)); }
    return out.join('');
  }
  function card(id, title, sub, body, o) {
    o = o || {};
    return '<div class="card st-card' + (o.cls ? ' ' + o.cls : '') + '" data-card="' + id + '" data-title="' + esc(o.name || title) + '"' + (o.anchor ? ' id="' + o.anchor + '"' : '') + '>' +
      '<div class="st-hd"><div class="st-h3"><span>' + (o.rawTitle || esc(title)) + (sub ? '<span class="st-s">' + esc(sub) + '</span>' : '') + '</span><span class="st-utag" hidden>Unsaved</span></div>' +
      '<div class="st-ctl"><span class="st-cmsg" aria-live="polite"></span>' + (o.act || '') + '</div></div>' +
      (o.raw ? body : '<div class="st-bd">' + body + '</div>') + (o.after || '') + (o.foot ? '<div class="st-ft">' + o.foot + '</div>' : '') + '</div>';
  }
  function setCard(id, o) {
    var g = group(id), body = rowsOf(id);
    if (!body) return '';
    o = o || {};
    return card(id, g.title, g.sub, (o.before || '') + body + (o.extra || ''), o);
  }
  // A card of rare settings that folds away until it is needed.
  function fold(id) {
    var g = group(id), body = rowsOf(id);
    if (!body) return '';
    return '<div class="card st-card st-fold" data-card="' + id + '" data-title="' + esc(g.title) + '"><details class="st-more"><summary>' + esc(g.title) +
      ' <span class="st-faint">' + esc(g.sub) + '</span><span class="st-utag" hidden>Unsaved</span><span class="st-cmsg"></span></summary><div class="st-bd st-bd0">' + body + '</div></details></div>';
  }
  function secH(t, p) { return '<div class="st-sech"><h2>' + esc(t) + '</h2>' + (p ? '<p>' + esc(p) + '</p>' : '') + '</div>'; }
  function pill(cls, text) { return '<span class="st-pill ' + cls + '"><i></i>' + esc(text) + '</span>'; }

  function valOf(el) { return /st-tog/.test(el.className) ? el.getAttribute('data-v') || '' : trim(el.value); }
  function isDirtyEl(el) { return valOf(el) !== (el.getAttribute('data-orig') || ''); }
  function setTog(el, v) {
    el.setAttribute('data-v', v);
    var on = (v !== '' ? v : el.getAttribute('data-def')) === 'true';
    el.setAttribute('aria-checked', on ? 'true' : 'false');
    var sp = el.querySelector('span');
    if (sp) sp.textContent = on ? 'On' : 'Off';
  }
  function setVal(el, v) {
    if (/st-tog/.test(el.className)) { setTog(el, v); return; }
    el.value = v;
    if ($(el.id + '_chips')) $(el.id + '_chips').innerHTML = rcChips(el.id, v);
  }
  function rowSetting(r) { return byName(r.getAttribute('data-kind') === 'variable' ? S.variables : S.settings, r.getAttribute('data-name')); }
  function touched(el) {
    var r = el.closest('.st-row'), c = el.closest('[data-card]');
    if (r && r.getAttribute('data-name')) {
      var s = rowSetting(r), v = valOf(el), chg = s ? isChg(s, v) : false;
      r.className = r.className.replace(/ chg/g, '') + (chg ? ' chg' : '');
      var tg = r.querySelector('.st-tg.chg'), rs = r.querySelector('.st-rst'), fe = $(r.getAttribute('data-id') + '_err');
      if (tg) tg.hidden = !chg;
      if (rs) rs.hidden = v === '';
      if (fe) fe.textContent = '';
      el.className = el.className.replace(/ st-bad/g, '');
    }
    if (c) { FLASH[c.getAttribute('data-card')] = null; refreshCard(c); applyFlash(); }
    bar();
    chgCount();
    if (el.closest('[data-sec="splash"]')) devPv();
    if (c && c.getAttribute('data-card') === 'savings') calc();
  }
  function cardDirty(c) {
    var n = 0, els = c.querySelectorAll('[data-orig]');
    for (var i = 0; i < els.length; i++) if (isDirtyEl(els[i])) n++;
    if (c.getAttribute('data-card') === 'bm' && BM && BM.moves) n += BM.moves;
    return n;
  }
  function refreshCard(c) {
    if (!c) return;
    var d = cardDirty(c) > 0, u = c.querySelectorAll('.st-utag');
    c.className = c.className.replace(/ st-dirty/g, '') + (d ? ' st-dirty' : '');
    for (var i = 0; i < u.length; i++) u[i].hidden = !d;
  }
  function dirtyCards() {
    var all = document.querySelectorAll('#setBody [data-card]'), out = [];
    for (var i = 0; i < all.length; i++) if (cardDirty(all[i])) out.push(all[i]);
    return out;
  }
  function dirtyIn(sec) {
    var s = document.querySelector('#setBody [data-sec="' + sec + '"]');
    if (!s) return 0;
    return dirtyCards().filter(function (c) { return s.contains(c); }).length;
  }
  function bar() {
    var d = dirtyCards(), n = 0, ub = $('ubar');
    d.forEach(function (c) { n += cardDirty(c); });
    if (!ub) return;
    ub.hidden = !d.length;
    if (d.length) {
      var names = d.map(function (c) { return c.getAttribute('data-title'); });
      $('ubarTx').innerHTML = '<b>' + plural(n, 'unsaved change', 'unsaved changes') + '</b> in ' + esc(names.length > 2 ? names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more' : names.join(' and ')) + '.';
    }
    nav();
  }
  function chgCount() { if ($('chgCount')) $('chgCount').textContent = document.querySelectorAll('#setBody .st-row.chg').length; }
  // Edits not saved yet survive a redraw of the page (after a secret, a test or a site save).
  function keepEdits(drop) {
    var out = [], els = document.querySelectorAll('#setBody [data-orig]');
    for (var i = 0; i < els.length; i++) {
      if (!isDirtyEl(els[i])) continue;
      var r = els[i].closest('.st-row');
      if (r && !(drop && drop[r.getAttribute('data-name')])) out.push([r.getAttribute('data-kind'), r.getAttribute('data-name'), valOf(els[i])]);
    }
    return out;
  }
  function restoreEdits(list) {
    list.forEach(function (k) {
      var r = document.querySelector('#setBody .st-row[data-kind="' + k[0] + '"][data-name="' + k[1] + '"]'), el = r ? $(r.getAttribute('data-id')) : null;
      if (el) { setVal(el, k[2]); touched(el); }
    });
  }
  // Checks the changed values of one card. Good ones go into body; a card with a bad value sends nothing.
  function collectCard(c, body) {
    var items = c.querySelectorAll('.st-row[data-kind]'), n = 0, bad = 0, part = { settings: {}, variables: {}, labels: {} };
    for (var i = 0; i < items.length; i++) {
      var kind = items[i].getAttribute('data-kind'), name = items[i].getAttribute('data-name'), el = $(items[i].getAttribute('data-id'));
      if (!el || !isDirtyEl(el)) continue;
      var cur = rowSetting(items[i]), err = $(items[i].getAttribute('data-id') + '_err'), v = valOf(el);
      if (!cur) continue;
      var why = problem(name, cur.type, v);
      if (!why && name === 'nimbus.techcode.warn_days') {
        var ex = c.querySelector('.st-row[data-name="nimbus.techcode.expire_days"]'), e = ex ? valOf($(ex.getAttribute('data-id'))) : eff('nimbus.techcode.expire_days');
        var w2 = v === '' ? eff(name) : v, e2 = e === '' ? eff('nimbus.techcode.expire_days') : e;
        if (+w2 >= +e2) why = 'Warn fewer days before than a code lasts.';
      }
      if (why) { if (err) err.textContent = why; el.className += ' st-bad'; bad++; continue; }
      part[kind === 'variable' ? 'variables' : 'settings'][name] = v;
      part.labels[name] = label(name);
      n++;
    }
    if (bad) return { bad: bad, n: 0 };
    ['settings', 'variables', 'labels'].forEach(function (k) { for (var x in part[k]) if (part[k].hasOwnProperty(x)) body[k][x] = part[k][x]; });
    return { bad: 0, n: n };
  }
  function openFolds(c) { var d = c.querySelectorAll('details'); for (var i = 0; i < d.length; i++) d[i].open = true; }
  function saveAll(after) {
    if (busy) return;
    var cards = dirtyCards(), body = { settings: {}, variables: {}, labels: {} }, n = 0, bad = 0, saved = [], bmMoved = false;
    cards.forEach(function (c) {
      var id = c.getAttribute('data-card');
      if (id === 'bm') { bmMoved = !!(BM && BM.moves); return; }
      var r = collectCard(c, body);
      if (r.bad) { bad++; say(id, 'bad', 'Not saved. Fix the marked field.'); openFolds(c); return; }
      if (r.n) { n += r.n; saved.push(id); }
    });
    if (!n && !bmMoved) {
      if (bad) $('ubarTx').innerHTML = '<b class="st-badtx">' + plural(bad, 'card has', 'cards have') + ' a problem.</b> Fix the marked field and save again.';
      return;
    }
    busy = true;
    var btn = $('saveAll');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    var p = n ? api('POST', '/admin/settings', body) : Promise.resolve({ status: 200, json: null });
    p.then(function (r) {
      if (r.status !== 200) return r;
      if (r.json && r.json.snapshot) S = r.json.snapshot;
      return bmMoved ? bmSave() : r;
    }).then(function (r) {
      busy = false;
      btn.disabled = false;
      btn.textContent = 'Save All';
      if (r.status !== 200) { $('ubarTx').innerHTML = '<b class="st-badtx">Not saved.</b> ' + esc(r.error || 'ServiceNow refused the change.'); return; }
      var drop = {};
      for (var k in body.settings) if (body.settings.hasOwnProperty(k)) drop[k] = 1;
      for (var k2 in body.variables) if (body.variables.hasOwnProperty(k2)) drop[k2] = 1;
      saved.forEach(function (id) { FLASH[id] = ['ok', 'Saved just now']; });
      if (bmMoved) FLASH.bm = ['ok', 'Saved. Every device shows this order on its next menu.'];
      render({ drop: drop });
      if (bad) $('ubarTx').innerHTML = '<b class="st-badtx">' + plural(bad, 'card has', 'cards have') + ' a problem.</b> Everything else saved. Fix the marked field and save again.';
      if (drop['nimbus.techcode.expire_days'] || drop['nimbus.techcode.warn_days']) refreshAccess();
      else if (drop['nimbus.access.people_domains'] || drop['nimbus.access.skip_folders'] || drop['nimbus.access.need_manager']) loadAccess();
      if (drop['nimbus.subnets.lookback_days'] || drop['nimbus.subnets.min_devices'] || drop['nimbus.subnets.ignore']) loadSubnets();
      if (!bad && after) after();
    });
  }
  function discardAll() {
    var bmWas = BM && BM.moves;
    dirtyCards().forEach(function (c) {
      var els = c.querySelectorAll('[data-orig]');
      for (var i = 0; i < els.length; i++) if (isDirtyEl(els[i])) { setVal(els[i], els[i].getAttribute('data-orig') || ''); touched(els[i]); }
    });
    if (bmWas) bmLoad();
    bar();
  }

  // ---------- Send Alerts To: people and groups from ServiceNow, or any email address ----------
  // The hidden input holds what is saved (emails and group names, comma separated); the chips show who that is.
  var RC = {}, RC_FOUND = [], RC_T = null;
  function rcList(v) { return String(v || '').split(/[,;\n]+/).map(function (x) { return trim(x); }).filter(function (x) { return x; }); }
  function rcInfo(v) {
    return RC[v.toLowerCase()] || (v.indexOf('@') > 0 ? { kind: 'email', value: v, name: v } : { kind: 'group', value: v, name: v });
  }
  function rcChips(id, value) {
    var list = rcList(value);
    if (!list.length) return '<span class="nim-small rc-none">Nobody yet. Problems show only on Status and the Overview.</span>';
    return list.map(function (v) {
      var x = rcInfo(v), sub = x.kind === 'user' ? x.value : x.kind === 'missing' ? 'No group or person with this name' :
        x.kind === 'group' ? 'Group' + (x.members !== undefined ? ', ' + x.members + (x.members === 1 ? ' person' : ' people') + ' with email' : '') : 'Email address';
      return '<span class="rc-chip' + (x.kind === 'missing' ? ' rc-bad' : '') + '"><span class="rc-txt"><b>' + esc(x.name) + '</b><span class="nim-small">' + esc(sub) + '</span></span>' +
        '<button type="button" class="rc-del" data-rc-del="' + esc(v) + '" data-rc-id="' + id + '" title="Remove" aria-label="Remove ' + esc(x.name) + '">×</button></span>';
    }).join('');
  }
  function recipients(id, value) {
    (S.alertTo || []).forEach(function (x) { RC[String(x.value).toLowerCase()] = x; });
    return '<input type="hidden" id="' + id + '" data-orig="' + esc(value) + '" value="' + esc(value) + '"/><div class="rc-chips" id="' + id + '_chips">' + rcChips(id, value) + '</div>' +
      '<input class="nim-in" id="' + id + '_q" data-rc="' + id + '" type="text" autocomplete="off" placeholder="Search people or groups, or type an email address" aria-label="Add an alert recipient"/>' +
      '<div class="rc-found" id="' + id + '_found"></div><p class="nim-hint" style="margin-top:6px">Groups work best, so alerts survive staff changes.</p>';
  }
  function rcSet(id, list) {
    $(id).value = list.join(', ');
    $(id + '_chips').innerHTML = rcChips(id, $(id).value);
    touched($(id));
  }
  function rcAdd(id, v, info) {
    var list = rcList($(id).value);
    if (info) RC[v.toLowerCase()] = info;
    if (!list.some(function (x) { return x.toLowerCase() === v.toLowerCase(); })) list.push(v);
    rcSet(id, list);
    $(id + '_q').value = '';
    $(id + '_found').innerHTML = '';
    $(id + '_q').focus();
  }
  function rcMail(q) { q = trim(q); return /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(q) ? q : ''; }
  function rcSearch(t) {
    var id = t.getAttribute('data-rc'), q = trim(t.value);
    clearTimeout(RC_T);
    RC_T = setTimeout(function () {
      var box = $(id + '_found');
      if (!box) return;
      if (q.replace(/\s/g, '').length < 2) { box.innerHTML = ''; return; }
      api('GET', '/admin/people?q=' + encodeURIComponent(q)).then(function (r) {
        if (!$(id + '_q') || trim($(id + '_q').value) !== q) return;
        RC_FOUND = r.status === 200 && r.json && r.json.length !== undefined ? r.json : [];
        var mail = rcMail(q), html = RC_FOUND.map(function (p, i) {
          return '<button type="button" class="set-loc" data-rc-pick="' + i + '" data-rc-id="' + id + '"><b>' + esc(p.name) + '</b> <span class="nim-small">' +
            esc(p.to === 'group' ? 'Group' + (p.members !== undefined ? ', ' + p.members + (p.members === 1 ? ' person' : ' people') + ' with email' : '') : (p.email || 'No email address in ServiceNow')) + '</span></button>';
        }).join('');
        if (mail) html = '<button type="button" class="set-loc" data-rc-mail="' + esc(mail) + '" data-rc-id="' + id + '"><b>Add ' + esc(mail) + '</b> <span class="nim-small">Email address</span></button>' + html;
        box.innerHTML = html || '<div class="nim-small">Nobody matches that. For someone outside ServiceNow, type their full email address.</div>';
      });
    }, 250);
  }
  function rcClick(t) {
    var id = t.getAttribute('data-rc-id');
    if (!id || !$(id)) return false;
    if (t.hasAttribute('data-rc-del')) {
      var d = t.getAttribute('data-rc-del').toLowerCase();
      rcSet(id, rcList($(id).value).filter(function (x) { return x.toLowerCase() !== d; }));
      return true;
    }
    if (t.hasAttribute('data-rc-mail')) { var m = t.getAttribute('data-rc-mail'); rcAdd(id, m, { kind: 'email', value: m, name: m }); return true; }
    if (t.hasAttribute('data-rc-pick')) {
      var p = RC_FOUND[parseInt(t.getAttribute('data-rc-pick'), 10)];
      if (!p) return true;
      if (p.to === 'group') { rcAdd(id, p.name, { kind: 'group', value: p.name, name: p.name, members: p.members }); return true; }
      if (!p.email) { $(id + '_found').innerHTML = '<div class="nim-msg err">' + esc(p.name) + ' has no email address in ServiceNow, so alerts cannot reach them. Pick a group they are in, or type an address.</div>'; return true; }
      rcAdd(id, p.email, { kind: 'user', value: p.email, name: p.name });
      return true;
    }
    return false;
  }
  function rcEnter(t) {
    var id = t.getAttribute('data-rc'), mail = rcMail(t.value);
    if (mail) { rcAdd(id, mail, null); return; }
    if (RC_FOUND.length === 1) { var b = document.querySelector('[data-rc-pick="0"][data-rc-id="' + id + '"]'); if (b) rcClick(b); }
  }

  // ---------- Domain join (Hybrid task sequences) ----------
  var DT_T = null;
  function yesNo(v) { return v === true ? 'Yes' : v === false ? 'No' : 'Not checked'; }
  function domTestHtml(t) {
    if (!t || !t.requestId) return '<span>Not tested yet.</span>';
    var head = 'Asked ' + esc(when(t.requestedAt)) + (t.by ? ' by ' + esc(t.by) : '') + (t.server ? ', answered by ' + esc(t.server) : '') + '.';
    if (t.state === 'waiting') return '<div class="nim-msg info st-m0">Waiting for Nimbus Server to check. ' + head + '</div>';
    if (t.state === 'no_answer') return '<div class="nim-msg warn st-m0">Nimbus Server did not answer in 10 minutes. Check it shows on Connections and is up to date, then test again.</div>';
    var r = t.result;
    if (!r) return '<div class="nim-msg err st-m0">' + esc(t.message || 'The test did not finish.') + ' ' + head + '</div>';
    var ok = t.state === 'done' && r.ok;
    var rows = [['Runs as', r.account || 'Unknown'], ['Domain controller', r.dc || 'None found'], ['OU found', yesNo(r.ouFound)],
      ['May create computers there', yesNo(r.canCreateComputers)], ['May reuse a computer when reimaging', yesNo(r.canResetExisting)], ['Join tool (djoin) on the server', yesNo(r.djoin)]];
    return '<div class="st-domres"><div class="nim-msg ' + (ok ? 'ok' : 'err') + ' st-m0">' + (ok ? 'Passed. The join account works, so Hybrid jobs can get their join files.' : 'Not ready yet: ' + esc((r.problems || []).join(' ') || t.message || 'see below.')) + '</div>' +
      '<dl class="st-kv">' + rows.map(function (x) { return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>'; }).join('') + '</dl>' +
      '<span>' + head + ' Nothing was created or changed in Active Directory.</span></div>';
  }
  function domPoll(n) {
    clearTimeout(DT_T);
    if (!S.domainTest || S.domainTest.state !== 'waiting' || n > 150) return;
    DT_T = setTimeout(function () {
      api('GET', '/admin/domain/test').then(function (r) {
        if (r.status === 200 && r.json && r.json.test) { S.domainTest = r.json.test; if ($('domTest')) $('domTest').innerHTML = domTestHtml(S.domainTest); }
        domPoll(n + 1);
      });
    }, 4000);
  }
  function domTest(t) {
    var c = document.querySelector('#setBody [data-card="domain"]');
    if (c && cardDirty(c)) { say('domain', 'bad', 'Save All first, then test.'); return; }
    run(t, 'Asking...', function () { return api('POST', '/admin/domain/test', {}); }, function (j) {
      S.domainTest = j.test || S.domainTest;
      if ($('domTest')) $('domTest').innerHTML = domTestHtml(S.domainTest);
      domPoll(0);
    });
  }

  // ---------- checks before Save ----------
  function ipv4(x) { var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(\/(\d{1,2}))?$/.exec(x); if (!m) return false; for (var i = 1; i <= 4; i++) if (+m[i] > 255) return false; return !m[6] || +m[6] <= 32; }
  function problem(name, type, v) {
    if (v === '') return '';
    var m = meta(name), c = m.v;
    if (type === 'number' && !/^-?\d+$/.test(v)) return 'Enter a whole number.';
    if (c && typeof c === 'object' && (+v < c.min || +v > c.max)) return 'Enter a number from ' + c.min + ' to ' + c.max + '.';
    if (c === 'account' && !/^[a-z0-9]{3,24}$/.test(v)) return 'A storage account name is 3 to 24 lowercase letters and numbers.';
    if (c === 'container' && !/^[a-z0-9](?!.*--)[a-z0-9-]{1,61}[a-z0-9]$/.test(v)) return 'A container name is 3 to 63 lowercase letters, numbers and single hyphens.';
    if (c === 'https' && !/^https:\/\/\S+$/.test(v)) return 'Enter a link that starts with https://';
    if (c === 'seconds' && !/^\d{1,5}(\s*,\s*\d{1,5})*$/.test(v)) return 'Enter whole seconds separated by commas, for example 60,300.';
    if (c === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'Enter the date as YYYY-MM-DD, for example 2027-04-08.';
    if (c === 'price' && !/^\d{0,6}(\.\d{1,6})?$/.test(v.replace(/^\$/, ''))) return 'Enter a number in US dollars, for example 0.0208.';
    if (c === 'recipients' && v.split(/[\s,;]+/).some(function (x) { return x && x.indexOf('@') === 0; })) return 'Each address needs a name before the @.';
    if (c === 'lang' && !/^[a-z]{2}-[a-z]{2}$/i.test(v)) return 'Enter a language tag such as en-us.';
    if (c === 'json') { try { JSON.parse(v); } catch (e) { return 'This is not valid JSON.'; } }
    if (c === 'claimurl' && v.indexOf('{code}') < 0) return 'The link must contain {code}.';
    if (c === 'joburl' && v.indexOf('{id}') < 0 && v.indexOf('{number}') < 0) return 'The link must contain {id} or {number}.';
    if ((c === 'claimurl' || c === 'joburl') && !/^(\{base\}|https:\/\/)/.test(v)) return 'Start the link with {base} or https://';
    if (c === 'bases') { var bad = v.split(',').filter(function (x) { return !/^https:\/\/\S+$/.test(trim(x)); }); if (bad.length) return 'Each address must start with https:// (comma separated).'; }
    if (c === 'cidrs') {
      var wrong = v.split(/[\s,]+/).filter(function (x) { return x && !ipv4(x) && !/^[0-9a-f:]+$/i.test(x); });
      if (wrong.length) return 'Not an address or range: ' + wrong.slice(0, 3).join(', ') + '.';
    }
    return '';
  }

  // ---------- Device Secrets ----------
  function credUse(c) { return (S.secretUse || {})[c.name] || []; }
  function credState(c) {
    var use = credUse(c);
    if (c.generated) return ['info', 'Made by ServiceNow', 'gen'];
    if ((c.device && use.length || c.name === S.keyCredential) && !c.set) return ['bad', 'Not Set, Needed', 'need'];
    if (!c.set) return ['', 'Not Set', 'none'];
    if (c.test) return ['warn', 'Test Value', 'set'];
    if (!c.active) return ['', 'Set, Not Active', 'set'];
    if (c.device && !use.length) return ['', 'Set, Not Used', 'unused'];
    return ['ok', 'Set', 'set'];
  }
  function credFor(c) {
    if (c.name === S.keyCredential) return 'Connections';
    if (!c.device) return 'ServiceNow Only';
    if (c.name === 'provisioning-package') return 'Entra Enrollment';
    if (/^bios-/.test(c.name)) return 'BIOS Settings';
    if (c.name === 'localadmin') return 'First Boot';
    return 'Task Sequences';
  }
  function credUsedBy(c) {
    var use = credUse(c);
    if (c.name === S.keyCredential) return 'Every link ServiceNow signs';
    if (!c.device) return 'Never sent to devices';
    return use.length ? '<span title="' + esc(use.join(', ')) + '">' + plural(use.length, 'task sequence', 'task sequences') + '</span>' : 'Nothing uses it yet';
  }
  function missingSecrets() { return (S.credentials || []).filter(function (c) { return credState(c)[2] === 'need'; }); }
  function sSecrets() {
    var list = (S.credentials || []).slice(), cnt = { need: 0, set: 0, unused: 0 };
    list.sort(function (a, b) { var x = credState(a)[2] === 'need' ? 0 : 1, y = credState(b)[2] === 'need' ? 0 : 1; return x - y; });
    list.forEach(function (c) { var k = credState(c)[2]; if (cnt[k] !== undefined) cnt[k]++; });
    var miss = list.filter(function (c) { return credState(c)[2] === 'need'; }).map(function (c) {
      var use = credUse(c);
      return '<div class="nim-msg err st-m0"><b>' + esc(label(c.name)) + ' is not set.</b> ' + (c.name === S.keyCredential ? 'No link can be signed for devices or Nimbus Server until it is set.'
        : 'A step in ' + esc(use.slice(0, 3).join(', ') + (use.length > 3 ? ' and ' + (use.length - 3) + ' more' : '')) + ' uses it, and that step fails whenever it runs until this is set.') + '</div>';
    }).join('');
    var rows = list.map(function (c) {
      var st = credState(c), m = meta(c.name), id = 'c_' + c.name.replace(/[^A-Za-z0-9]/g, '_'), open = openReplace === c.name;
      var act = c.generated ? '' : c.name === 'provisioning-package' ? '<a class="btn btn-secondary btn-sm" href="intune_imaging_package.do">Open Package</a>'
        : '<button class="btn ' + (st[2] === 'need' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" type="button" data-cred-open="' + esc(c.name) + '" aria-expanded="' + open + '">' + (c.set ? 'Replace' : 'Set Value') + '</button>';
      return '<tr id="' + id + '"><td data-l="Name"><b>' + esc(label(c.name)) + '</b><div class="st-sk">' + esc(c.name) + '</div><div class="nim-small">' + esc(m.p || c.description) + '</div></td>' +
        '<td data-l="Needed For">' + esc(credFor(c)) + '</td><td data-l="Used By">' + credUsedBy(c) + '</td><td data-l="State">' + pill(st[0], st[1]) + '</td>' +
        '<td data-l="Last Changed" class="nim-small">' + (c.generated ? 'Made by ServiceNow' : c.changedOn ? esc(When(c.changedOn) + (c.changedBy ? ' by ' + c.changedBy : '')) : 'Never') + '</td>' +
        '<td class="st-r">' + act + '</td></tr>' +
        (open ? '<tr class="st-edrow"><td colspan="6"><div class="st-ed"><div class="nim-row"><input class="nim-in st-pw" type="password" id="credValue" autocomplete="new-password" spellcheck="false" placeholder="Paste the new value" aria-label="New value for ' + esc(label(c.name)) + '"/>' +
          '<button class="btn btn-primary btn-sm" type="button" data-cred-save="' + esc(c.name) + '">Save Secret</button><button class="btn btn-secondary btn-sm" type="button" data-cred-cancel="1">Cancel</button></div>' +
          '<p class="nim-hint">Stored encrypted. Nobody can read it back here, including you. It saves at once. ' + (c.device ? 'A device gets it once for each step of its own task sequence that names it, and it is scrubbed from the job\'s timeline and logs.' : 'It never leaves ServiceNow.') + '</p></div></td></tr>' : '');
    }).join('');
    return secH('Device Secrets', 'Passwords and packages devices need while imaging. Write only: nobody can read a value back, including admins. Each one saves at once.') +
      '<div class="st-fcs"><span class="st-fc">Secrets<b>' + list.length + '</b></span><span class="st-fc' + (cnt.need ? ' w' : '') + '">Needed and Missing<b>' + cnt.need + '</b></span><span class="st-fc">Set<b>' + cnt.set + '</b></span><span class="st-fc">Set, Not Used<b>' + cnt.unused + '</b></span></div>' + miss +
      card('secrets', 'Secrets', 'Sent only to the step that names it. Missing secrets that something uses are listed first.',
        '<div class="st-tw"><table class="data-table st-stk"><thead><tr><th>Name</th><th>Needed For</th><th>Used By</th><th>State</th><th>Last Changed</th><th><span class="st-sr">Actions</span></th></tr></thead><tbody>' + rows + '</tbody></table></div>', { raw: 1 });
  }

  // ---------- Connections ----------
  function pkgWarn() {
    var exp = setting('nimbus.ppkg.expires'), w = window.nimPkgWarn ? window.nimPkgWarn(exp ? exp.value : '') : null;
    return w ? '<div class="nim-msg ' + w.cls + ' st-m0">' + esc(w.text) + ' <a href="intune_imaging_package.do">Open Enrollment Package</a></div>' : '';
  }
  function azureCard() {
    var key = cred(S.keyCredential), t = S.azureTest, g = group('containers'), nc = 0;
    g.names.forEach(function (n) { var s = setting(n); if (s && isChg(s, s.value)) nc++; });
    var keyRow = '<div class="st-row"><div><div class="st-sn">' + esc(label(S.keyCredential)) + '</div><div class="st-sk">' + esc(S.keyCredential) + '</div><p class="st-sp">Write only. It is kept in Device Secrets.</p></div><div>' +
      (key ? pill(credState(key)[0], credState(key)[1]) : pill('bad', 'Missing')) + ' <button type="button" class="st-lnk" data-cred-go="' + esc(S.keyCredential) + '">Replace in Device Secrets</button></div></div>';
    var checks = t ? '<div class="st-checks"><span>Last test ' + esc(when(t.at)) + (t.by ? ' by ' + esc(t.by) : '') + ': ' + t.checks.filter(function (c) { return c.ok; }).length + ' of ' + t.checks.length + ' checks passed.</span>' +
      t.checks.map(function (c) { return '<div class="st-check"><span class="st-dot ' + (c.ok ? 'ok' : 'bad') + '"></span><span>' + esc(c.text) + '</span></div>'; }).join('') + '</div>' : '<span>Not tested yet. Run Test Azure after the key is set.</span>';
    return card('azure', 'Azure Storage', group('azure').sub, keyRow + rowsOf('azure'), {
      act: '<button class="btn btn-secondary btn-sm" type="button" id="setTest">Test Azure</button>',
      after: '<details class="st-more"><summary>Containers <span class="st-faint">' + g.names.length + ', ' + (nc ? plural(nc, 'changed', 'changed') : 'all default') + '</span></summary><div class="st-bd st-bd0">' + rowsOf('containers') + '</div></details>',
      foot: checks });
  }
  function serverCard() {
    var l = S.serverLinks, sg = S.signing || {}, sv = S.servers || [], body = '', dl = l ? daysLeft(l.expiresAt) : null;
    body += '<dl class="st-kv"><dt>Last Links</dt><dd>' + (l ? 'Made ' + esc(when(l.issuedAt)) + ' by ' + esc(l.issuedBy || 'an admin') + ', valid until <b>' + esc(day(l.expiresAt)) + '</b>' + (dl !== null && dl < 60 ? ' ' + pill(dl < 14 ? 'bad' : 'warn', plural(dl, 'day', 'days')) : '') : 'Not made yet.') + '</dd>' +
      '<dt>Signing Certificate</dt><dd><span class="st-dot ' + (sg.ready ? 'ok' : 'bad') + '"></span> ' + (sg.ready ? 'Ready' + (sg.expires ? ', valid until ' + esc(day(sg.expires)) : '') + '. Nimbus Server Setup asks for its public certificate (.cer).' : esc(sg.problem || 'Not created yet.')) + '</dd>' +
      '<dt>Check-In</dt><dd><span class="st-dot ' + (sv.length ? serverTile()[0] : '') + '"></span> ' + (sv.length ? esc(sv.map(function (x) { return x.name + ', version ' + (x.version || '?'); }).join('; ')) + '. Builds and requests are on USB and Boot Media.' :
        'Each Nimbus Server reports its version and health here once it is installed.') + '</dd></dl>';
    body += '<div class="nim-row st-mt"><label class="nim-lbl" for="linkDays">Valid For</label><select class="nim-in st-auto" id="linkDays">' +
      [[90, '90 days'], [180, '180 days'], [365, '1 year'], [730, '2 years']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === 365 ? ' selected="selected"' : '') + '>' + o[1] + '</option>'; }).join('') +
      '</select><button class="btn btn-secondary btn-sm" type="button" id="setLinks">Make Server Links</button></div>';
    if (shownLinks) {
      body += '<div class="st-links"><div class="nim-msg warn st-m0">Shown once. Paste each link into Nimbus Server Setup now. Do not keep them in a file, an email or a chat. Valid until ' + esc(day(shownLinks.expiresAt)) + '.</div>' +
        shownLinks.links.map(function (k, i) {
          return '<div class="set-link"><div class="nim-row st-between"><span class="nim-lbl">' + esc(k.label) + '</span><span class="nim-small">' + esc(k.permissions) + '</span></div>' +
            '<textarea readonly="readonly" id="link' + i + '" aria-label="' + esc(k.label) + '">' + esc(k.url) + '</textarea><div class="nim-row"><button class="btn btn-secondary btn-sm" type="button" data-copy="link' + i + '">Copy</button></div></div>';
        }).join('') + '<div><button class="btn btn-secondary btn-sm" type="button" id="linksDone">Done, Hide the Links</button></div></div>';
    }
    body += '<p class="nim-hint st-mt">Nimbus Server Setup asks for two links: one for requests and one for boot media. ServiceNow signs them with the storage key. New links do not stop the old ones; they work until they expire, or until key1 is replaced in Azure.</p>';
    return card('server', 'Nimbus Server', 'Builds boot media and takes requests through Azure.', body);
  }
  function domainCard() {
    var body = rowsOf('domain');
    if (!body) return '';
    if (S.domainTest && S.domainTest.state === 'waiting') setTimeout(function () { domPoll(0); }, 0);
    return card('domain', 'Domain Join', group('domain').sub, body + '<p class="nim-hint st-mt">Test the Join Account: Nimbus Server checks, as its service account, that it reaches a domain controller, finds the OU and may create computers in it. It creates nothing.</p>',
      { act: '<button class="btn btn-secondary btn-sm" type="button" data-domtest="1">Test Domain Join</button>', foot: '<div id="domTest" class="st-w100">' + domTestHtml(S.domainTest) + '</div>' });
  }
  function packageCard() {
    var c = cred('provisioning-package'), f = c && c.file, exp = setting('nimbus.ppkg.expires'), w = exp && exp.value && window.nimPkgWarn ? window.nimPkgWarn(exp.value) : null;
    var kv = '<dl class="st-kv st-mb"><dt>Package</dt><dd>' + (f && f.name ? 'Version ' + esc(f.version || '1') + (exp && exp.value ? ', expires ' + esc(exp.value) + (w ? ' (' + (w.days < 0 ? 'expired' : plural(w.days, 'day', 'days')) + ')' : '') : ', no expiry date recorded') : 'No package uploaded yet.') + '</dd></dl>';
    return setCard('package', { before: kv, act: '<a class="btn btn-secondary btn-sm" href="intune_imaging_package.do">Open Enrollment Package</a>' });
  }
  function sServer() {
    return secH('Connections', 'Azure storage, Nimbus Server, the domain join and the catalogs devices download from.') + pkgWarn() + tilesHtml() +
      '<div class="st-pair">' + azureCard() + serverCard() + domainCard() + setCard('entra') + setCard('catalogs') + packageCard() + '</div>';
  }

  // ---------- moving settings to TEST and Prod ----------
  var IMP = null;
  function moveCard() {
    var inapp = window.nimInapp && window.nimInapp();
    return card('move', 'Move Settings to TEST or Prod', 'Copy this setup to another instance.',
      '<p class="st-sp st-m0">Export everything on this page except secrets to a file, then import it on the other instance. Import shows every change before it makes one, and never deletes anything.</p>' +
      '<div class="nim-row st-mt">' + (inapp ? '<span class="nim-small">Export and import settings from a computer.</span>' : '<button class="btn btn-secondary btn-sm" type="button" data-export="1">Export Settings</button>' +
      '<button class="btn btn-secondary btn-sm" type="button" data-import="1">Import Settings</button>') + '</div>');
  }
  function exportSettings(t) {
    run(t, 'Exporting...', function () { return api('GET', '/admin/export'); }, function (j) {
      var name = 'nimbus-settings-' + (j.from || 'instance') + '-' + String(j.exportedAt || '').slice(0, 10) + '.json';
      var blob = new Blob([JSON.stringify(j, null, 2)], { type: 'application/json' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 1000);
      note('ok', 'Exported ' + j.settings.length + ' settings, ' + j.variables.length + ' screen values and ' + j.sites.length + ' sites to ' + name + '. Secrets are not in the file.');
    });
  }
  function previewImport(file) {
    var local = !!(IMP && IMP.local), rd = file.text !== undefined && typeof file.text === 'string' ? null : new FileReader();
    var go = function (text) {
      var data = null;
      try { data = JSON.parse(String(text || '')); } catch (e) { note('err', file.name + ' is not a settings file (it is not JSON).'); return; }
      busy = true;
      note('info', 'Reading ' + file.name + '...');
      api('POST', '/admin/import', { data: data, apply: false, includeLocal: local }).then(function (r) {
        busy = false;
        if (r.status !== 200) { note('err', r.error || 'That file could not be read.'); return; }
        IMP = { name: file.name, data: data, local: local, preview: r.json };
        note('', '');
        showImport();
      });
    };
    if (!rd) { go(file.text); return; }
    rd.onload = function () { go(rd.result); };
    rd.readAsText(file);
  }
  // Every change, old value to new, before Apply.
  function showImport() {
    var p = IMP.preview, real = p.changes.filter(function (c) { return c.action !== 'skip'; }), skip = p.changes.length - real.length;
    var html = '<span class="st-block">' + esc(IMP.name) + ', exported from ' + esc(p.from || 'an instance') + (p.exportedAt ? ' ' + esc(when(p.exportedAt)) : '') + '. ' +
      (real.length ? plural(real.length, 'change', 'changes') + ' to make' : 'Nothing to change; this instance already matches') + (skip ? ', ' + skip + ' already match or are skipped' : '') + '. Secrets are never in the file.</span>' +
      '<span class="st-implist">' + real.map(function (c) {
        return '<span class="st-impi"><b>' + esc(c.kind === 'Setting' ? label(c.name) : c.name) + '</b>' + (c.action === 'add' ? ' <span class="st-tg chg">New</span>' : '') + '<br><span class="st-old">' + esc(c.from || (c.action === 'add' ? 'Not here yet' : 'Empty')) + '</span> to ' + esc(c.to || 'Empty') +
          (c.why ? '<br><span class="nim-small">' + esc(c.why) + '</span>' : '') + '</span>';
      }).join('') + '</span>' +
      (p.secretsToSet && p.secretsToSet.length ? '<span class="st-block nim-small">Then set these in Device Secrets: ' + esc(p.secretsToSet.map(function (n) { return label(n); }).join(', ')) + '.</span>' : '') +
      '<label class="st-chk"><input type="checkbox" id="impLocal"' + (IMP.local ? ' checked="checked"' : '') + '/> Also bring the source instance\'s own values (storage, boot addresses, lab and test switches)</label>';
    ask(real.length ? 'Review ' + plural(real.length, 'Change', 'Changes') + ' From the File' : 'Nothing to Import', html,
      real.length ? [['Cancel', function () { IMP = null; }], ['Apply ' + plural(real.length, 'Change', 'Changes'), applyImport, 'pri']] : [['Close', function () { IMP = null; }, 'pri']]);
  }
  function applyImport() {
    if (!IMP || busy) return;
    busy = true;
    note('info', 'Applying the changes from ' + IMP.name + '...');
    api('POST', '/admin/import', { data: IMP.data, apply: true, includeLocal: IMP.local }).then(function (r) {
      busy = false;
      if (r.status !== 200) { note('err', r.error || 'The import did not work. Nothing was changed.'); return; }
      var j = r.json || {};
      S = j.snapshot || S;
      IMP = null;
      render();
      note('ok', 'Imported ' + plural(j.made || 0, 'change', 'changes') + ' from ' + (j.from || 'the file') + '. Nothing was deleted.' + (j.secretsToSet && j.secretsToSet.length ? ' Now set these in Device Secrets: ' + j.secretsToSet.map(function (x) { return label(x); }).join(', ') + '.' : ''));
    });
  }

  // ---------- 5-Minute Codes ----------
  var PINS = null;
  function pinsCard() {
    var body;
    if (PINS === null) body = '<div class="st-bd"><div class="st-skel st-w70"></div></div>';
    else if (!PINS.length) body = '<div class="st-bd"><div class="nim-empty">No technician has made a 5-minute code yet. Each gets one on the Imaging Overview, under 5-Minute Code.</div></div>';
    else body = '<div class="st-tw"><table class="data-table st-stk"><thead><tr><th>Technician</th><th>Code</th><th>Last Used</th><th><span class="st-sr">Actions</span></th></tr></thead><tbody>' +
      PINS.map(function (p) {
        return '<tr><td data-l="Technician"><b>' + esc(p.user) + '</b><div class="nim-small">' + esc(p.userName) + (p.technician ? '' : ', no Technician role') + '</div></td><td data-l="Code">' +
          (p.lockedUntil ? pill('bad', 'Locked until ' + when(p.lockedUntil)) : p.codeActive ? pill('ok', 'Live until ' + when(p.codeExpiresAt)) : pill('', 'None Live')) +
          (p.setOn ? '<div class="nim-small">Last made ' + esc(when(p.setOn)) + '</div>' : '') + '</td><td data-l="Last Used">' + esc(p.usedOn ? When(p.usedOn) : 'Never') + '</td><td class="st-r">' +
          (p.codeActive || p.lockedUntil ? '<button class="btn btn-secondary btn-sm" type="button" data-pin-reset="' + esc(p.userId) + '">Cancel Code</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    return card('pins', '5-Minute Codes', 'Codes technicians make on the Overview. One device, five minutes. Personal codes are under Access.', '<div id="setPins">' + body + '</div>', { raw: 1 });
  }
  function loadPins() {
    api('GET', '/admin/pins').then(function (r) { PINS = r.status === 200 && r.json && r.json.length !== undefined ? r.json : []; var el = document.querySelector('#setBody [data-card="pins"]'); if (el) el.outerHTML = pinsCard(); applyFlash(); });
  }
  function sDevices() {
    return secH('How Devices Start', 'Claim codes, assigned devices and the device menu technicians see at a bench.') +
      '<div class="st-pair">' + setCard('claim') + setCard('assign') + setCard('menu') + pinsCard() + '</div>';
  }

  // ---------- Tech codes and vendor codes (Access; contract draft 6) ----------
  // Every technician's own code state (never a value), the global tech password, and the vendor and contractor codes an
  // admin hands out. A vendor's code is shown once, right after it is made, and is never emailed.
  var TCS = null, VADD = null, VONCE = null, GC_OPEN = false, VSHOW_ALL = false, TC_ALL = false;
  function loadCodes() {
    api('GET', '/admin/techcodes').then(function (r) { TCS = r.status === 200 && r.json ? r.json : { error: r.error || 'Tech codes could not be loaded.' }; drawCodes(); status(); nav(); });
  }
  function drawCodes() {
    readVendor();
    if ($('setCodes')) $('setCodes').innerHTML = codesInner();
    if ($('setVendors')) $('setVendors').innerHTML = vendorsInner();
  }
  function shortDay(iso) { var d = new Date(iso || ''); return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); }
  // A day as ServiceNow counts it (yyyy-MM-dd, in its own time zone, like the device), shown as that same day in every browser.
  function ymdText(s, year) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString([], year ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' }) : '';
  }
  function endDay(v) { return ymdText(v && v.endsOn, true) || day(v && v.endsAt); }
  function codeChip(c, vendor) {
    if (c.state === 'current') return pill('ok', vendor ? 'Current' : 'Until ' + (ymdText(c.expiresOn) || shortDay(c.expiresAt)));
    if (c.state === 'warn') return pill('warn', (vendor ? 'Ends' : 'Expires') + ' in ' + plural(c.daysLeft, 'day', 'days'));
    if (c.state === 'expired') return pill('bad', (vendor ? 'Ended ' : 'Expired ') + (ymdText(c.expiresOn) || shortDay(c.expiresAt)));
    if (c.state === 'off') return pill('', vendor && c.ended ? 'Ended' : 'Turned Off');
    return pill('', 'None Yet');
  }
  function codesAttention() {
    if (!TCS || TCS.error) return 0;
    return (TCS.technicians || []).filter(function (t) { var s = (t.code || {}).state; return s === 'warn' || s === 'expired'; }).length;
  }
  function gcField() {
    var g = S.globalCode || {};
    return '<div class="nim-row">' + (g.set ? pill('warn', 'Still On') : pill('', 'Off')) +
      (g.set ? '<button class="btn btn-secondary btn-sm" type="button" data-gc-open="1">Change</button><button class="st-dtxt" type="button" data-gc-remove="1">Remove</button>' :
        '<button class="btn btn-secondary btn-sm" type="button" data-gc-open="1">Set Password</button>') + '</div>' +
      '<div class="st-su"><span>' + (g.set ? (g.by ? 'Set by ' + esc(g.by) + (g.at ? ' on ' + esc(day(g.at)) : '') + '.' : 'Set.') : 'Nobody can read a password back once it is set.') + '</span></div>' +
      (GC_OPEN ? '<div class="nim-row st-mt"><input class="nim-in st-pw" type="password" inputmode="numeric" id="gcValue" autocomplete="one-time-code" placeholder="6 to 12 digits" maxlength="12" aria-label="Global tech password"/>' +
        '<button class="btn btn-primary btn-sm" type="button" data-gc-save="1">' + (g.set ? 'Change' : 'Set Password') + '</button><button class="btn btn-secondary btn-sm" type="button" data-gc-close="1">Cancel</button></div>' +
        '<p class="nim-hint">Use 6 to 12 digits, not all the same and not in a row (so not 111111 or 123456). It saves at once. 5 wrong codes from one device lock it for 15 minutes, and the alert says which device.</p>' : '') +
      '<div id="gcMsg"></div>';
  }
  function gcRow() {
    return '<div class="st-row" data-q="global tech password code everyone"><div><div class="st-sn">Global Tech Password <span class="st-tg risk">Risky</span></div>' +
      '<p class="st-sp">One code for everyone, so jobs cannot say who started them. Remove it once everyone has their own code.</p></div><div id="gcBox">' + gcField() + '</div></div>';
  }
  function codesCard() {
    return card('codes', 'Tech Codes', 'Each technician makes and changes their own code on the Overview, under My Tech Code.',
      rowsOf('security') + gcRow() + rowsOf('techcodes') + '<div id="setCodes">' + codesInner() + '</div>', { anchor: 'acc0' });
  }
  function codesInner() {
    if (TCS === null) return '<div class="st-skel st-w70 st-mt"></div>';
    if (TCS.error) return '<div class="nim-msg err st-mt">' + esc(TCS.error) + '</div>';
    var list = TCS.technicians || [], n = function (k) { return list.filter(function (t) { return ((t.code || {}).state || 'none') === k; }).length; };
    var off = n('off'), shown = TC_ALL ? list : list.filter(function (t) { return (t.code || {}).state !== 'off'; });
    var h = '<div class="st-fcs st-mt"><span class="st-fc">Technicians<b>' + TCS.total + '</b></span><span class="st-fc">Have a Current Code<b>' + TCS.current + '</b></span>' +
      '<span class="st-fc' + (n('warn') ? ' w' : '') + '">Expire Within ' + TCS.warnDays + ' Days<b>' + n('warn') + '</b></span><span class="st-fc' + (n('expired') ? ' w' : '') + '">Expired<b>' + n('expired') + '</b></span><span class="st-fc">Turned Off<b>' + off + '</b></span></div>';
    if (!list.length) return h + '<div class="nim-empty st-mt">Nobody holds the Technician role yet. Grant it below.</div>';
    return h + '<div class="st-tw st-mt"><table class="data-table st-stk"><thead><tr><th>Technician</th><th>Sites</th><th>Code</th><th>Last Used</th><th><span class="st-sr">Actions</span></th></tr></thead><tbody>' +
      shown.map(function (t) {
        var c = t.code || { state: 'none' }, acts = [];
        if (c.id && (c.state === 'current' || c.state === 'warn' || c.state === 'expired')) acts.push('<button class="btn btn-secondary btn-sm" type="button" data-tc-reset="' + esc(c.id) + '" data-name="' + esc(t.name) + '">Reset</button>');
        if (c.id && c.state !== 'off' && c.state !== 'expired') acts.push('<button class="st-dtxt" type="button" data-tc-off="' + esc(c.id) + '" data-name="' + esc(t.name) + '">Turn Off</button>');
        if (c.id && c.state === 'off') acts.push('<button class="btn btn-secondary btn-sm" type="button" data-tc-on="' + esc(c.id) + '" data-name="' + esc(t.name) + '">Turn On</button>');
        return '<tr' + (c.state === 'off' ? ' class="tc-off"' : '') + '><td data-l="Technician"><b>' + esc(t.name) + '</b><div class="nim-small">' + esc(t.userName) + (t.technician ? '' : ', no Technician role (the code does not work)') + '</div></td>' +
          '<td data-l="Sites">' + (t.sites && t.sites.length ? '<span class="nim-mono">' + esc(t.sites.join(', ')) + '</span>' : '<span class="nim-small">All sites</span>') + '</td><td data-l="Code">' + codeChip(c, false) + '</td>' +
          '<td data-l="Last Used">' + (c.lastUsed ? esc(When(c.lastUsed.at)) : '<span class="nim-small">Never</span>') + '</td><td class="st-r"><div class="nim-row tc-acts">' + acts.join('') + '</div></td></tr>';
      }).join('') + '</tbody></table></div>' +
      (off ? '<div class="st-mt"><button class="st-lnk" type="button" id="tcAll">' + (TC_ALL ? 'Hide Turned Off Codes' : 'Show ' + off + ' Turned Off') + '</button></div>' : '');
  }
  function vendorsCard() {
    return card('vendors', 'Vendor and Contractor Codes', 'For people who image for us but are not technicians. Each code can be limited to the task sequences you pick.',
      '<div id="setVendors">' + vendorsInner() + '</div>', { raw: 1, anchor: 'acc1', act: '<button class="btn btn-secondary btn-sm" type="button" id="vAdd">Add a Vendor or Contractor</button>' });
  }
  function vendorForm() {
    var v = VADD, today = new Date(), max = new Date(today.getTime() + ((TCS && TCS.expireDays) || 90) * 86400000);
    var iso = function (d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
    var seqs = (TCS && TCS.sequences) || [];
    return '<div class="st-ed st-bb"><div class="st-egrid">' +
      '<div><label class="nim-lbl" for="vName">Name</label><input class="nim-in" id="vName" maxlength="100" autocomplete="off" placeholder="Person or team" value="' + esc(v.name) + '"/></div>' +
      '<div><label class="nim-lbl" for="vCompany">Company</label><input class="nim-in" id="vCompany" maxlength="100" autocomplete="off" placeholder="Who they work for" value="' + esc(v.company) + '"/></div>' +
      '<div><label class="nim-lbl" for="vEmail">Email (Optional)</label><input class="nim-in" id="vEmail" type="email" maxlength="100" autocomplete="off" value="' + esc(v.email) + '"/><p class="nim-hint">Only to reach them. The code is never emailed.</p></div>' +
      '<div><label class="nim-lbl" for="vPhone">Phone (Optional)</label><input class="nim-in" id="vPhone" type="tel" maxlength="40" autocomplete="off" value="' + esc(v.phone) + '"/></div>' +
      '<div><label class="nim-lbl" for="vEnd">Code Ends</label><input class="nim-in" id="vEnd" type="date" min="' + iso(today) + '" max="' + iso(max) + '" value="' + esc(v.end) + '"/>' +
      '<p class="nim-hint">Required, at most ' + ((TCS && TCS.expireDays) || 90) + ' days away. The code stops at the end of that day.</p></div></div>' +
      '<div><span class="nim-lbl">Task Sequences They May Run</span><div class="st-fcs st-mt6">' + (seqs.map(function (q) {
        return '<label class="st-fc st-fcl"><input type="checkbox" data-v-seq="' + esc(q.id) + '"' + (v.seqs.indexOf(q.id) > -1 ? ' checked="checked"' : '') + '/> ' + esc(q.name) + '</label>';
      }).join('') || '<span class="nim-small">No live task sequences yet.</span>') + '</div><p class="nim-hint">Only live task sequences are listed. Leave all unticked for any of them. Their code works at every site.</p></div>' +
      '<div id="vMsg"></div><div class="nim-row"><button class="btn btn-primary btn-sm" type="button" id="vSave">Make the Code</button><button class="btn btn-secondary btn-sm" type="button" id="vCancel">Cancel</button></div></div>';
  }
  function vendorsInner() {
    if (TCS === null) return '<div class="st-bd"><div class="st-skel st-w70"></div></div>';
    if (TCS.error) return '<div class="st-bd"><div class="nim-msg err st-m0">' + esc(TCS.error) + '</div></div>';
    var h = '', list = TCS.vendors || [];
    if (VONCE) {
      var vv = VONCE.vendor.vendor || {};
      h += '<div class="st-ed st-bb"><div class="st-once"><span class="nim-small">Their tech code, shown now so you can hand it over in person or by phone</span>' +
        '<span class="st-once-v nim-mono">' + esc(VONCE.code.slice(0, 5) + ' ' + VONCE.code.slice(5)) + '</span><input class="st-file" readonly="readonly" id="vCodeTxt" tabindex="-1" aria-hidden="true" value="' + esc(VONCE.code) + '"/>' +
        '<span class="nim-hint">Ends ' + esc(endDay(vv)) + '. Every job they start says "' + esc(vv.name) + ' (' + esc(vv.company) + ', contractor)". New Code makes another; Turn Off ends it at once. It is not shown again.</span>' +
        '<span class="nim-row"><button class="btn btn-secondary btn-sm" type="button" data-copy="vCodeTxt">Copy</button><button class="btn btn-secondary btn-sm" type="button" id="vDone">Done, Hide the Code</button></span></div></div>';
    }
    if (VADD) h += vendorForm();
    var soon = list.filter(function (x) { return x.state === 'warn'; });
    if (soon.length) h += '<div class="st-bd st-pb0"><div class="nim-msg warn st-m0">' + (soon.length === 1 ? '1 vendor code ends' : soon.length + ' vendor codes end') + ' within ' + TCS.warnDays + ' days: ' +
      esc(soon.map(function (x) { return (x.vendor ? x.vendor.name : 'a vendor') + ' (' + (ymdText(x.expiresOn) || shortDay(x.expiresAt)) + ')'; }).join(', ')) + '. To keep one going, add them again with a new end date.</div></div>';
    if (!list.length) return h + '<div class="st-bd"><div class="nim-empty">No vendor or contractor codes yet. Add one when someone outside IT images for you.</div></div>';
    // Working codes only by default; codes that are turned off or have ended sit behind a link.
    var shown = VSHOW_ALL ? list : list.filter(function (x) { return x.state !== 'off' && !x.ended; }), hidden = list.length - shown.length;
    var more = hidden ? '<div class="st-bd st-pt0"><button class="st-lnk" type="button" id="vShowAll">Show ' + hidden + ' Turned Off or Ended</button></div>' :
      VSHOW_ALL && list.some(function (x) { return x.state === 'off' || x.ended; }) ? '<div class="st-bd st-pt0"><button class="st-lnk" type="button" id="vShowAll">Hide Turned Off or Ended</button></div>' : '';
    if (!shown.length) return h + '<div class="st-bd"><div class="nim-empty">No working vendor or contractor codes.</div></div>' + more;
    return h + '<div class="st-tw"><table class="data-table st-stk"><thead><tr><th>Vendor or Contractor</th><th>Task Sequences</th><th>Code</th><th>Code Ends</th><th><span class="st-sr">Actions</span></th></tr></thead><tbody>' +
      shown.map(function (x) {
        var v = x.vendor || {}, acts = [], live = x.state !== 'off' && !x.ended;
        if (!x.ended) acts.push('<button class="btn btn-secondary btn-sm" type="button" data-v-code="' + esc(x.id) + '" data-name="' + esc(v.name) + '">New Code</button>');
        if (live) acts.push('<button class="st-dtxt" type="button" data-tc-off="' + esc(x.id) + '" data-name="' + esc(v.name) + '" data-vendor="1">Turn Off</button>');
        return '<tr' + (live ? '' : ' class="tc-off"') + '><td data-l="Vendor or Contractor"><b>' + esc(v.name) + '</b><div class="nim-small">' + esc([v.company, v.email, v.phone].filter(Boolean).join(', ')) + '</div></td>' +
          '<td data-l="Task Sequences">' + (v.sequences && v.sequences.length ? esc(v.sequences.map(function (q) { return q.name; }).join(', ')) : '<span class="nim-small">Any live sequence</span>') + '</td>' +
          '<td data-l="Code">' + codeChip(x, true) + '</td><td data-l="Code Ends" class="tc-nowrap">' + esc(endDay(v)) + '</td><td class="st-r"><div class="nim-row tc-acts">' + acts.join('') + '</div></td></tr>';
      }).join('') + '</tbody></table></div>' + more;
  }
  function readVendor() {
    if (!VADD || !$('vName')) return;
    VADD.name = $('vName').value; VADD.company = $('vCompany').value; VADD.email = $('vEmail').value; VADD.phone = $('vPhone').value; VADD.end = $('vEnd').value;
    var b = document.querySelectorAll('[data-v-seq]'), i;
    VADD.seqs = [];
    for (i = 0; i < b.length; i++) if (b[i].checked) VADD.seqs.push(b[i].getAttribute('data-v-seq'));
  }
  function vSay(text) { if ($('vMsg')) { $('vMsg').innerHTML = text ? '<div class="nim-msg err st-m0">' + esc(text) + '</div>' : ''; if (text) $('vMsg').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } else note('err', text); }
  function saveVendor(btn) {
    readVendor();
    var v = VADD;
    if (!trim(v.name)) { vSay('Enter their name.'); return; }
    if (!trim(v.company)) { vSay('Enter their company.'); return; }
    if (trim(v.email) && !/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(trim(v.email))) { vSay('That email address does not look right.'); return; }
    // The picked day goes to ServiceNow as it is (yyyy-MM-dd). ServiceNow checks it again in its own time zone and ends the code
    // at the end of that day there, the day the device and this page show.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.end || '')) { vSay('Pick the day their code ends.'); return; }
    var today = new Date(), ymdOf = function (d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
    if (v.end < ymdOf(today)) { vSay('The end date cannot be in the past.'); return; }
    if (v.end > ymdOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() + TCS.expireDays))) { vSay('The end date can be at most ' + TCS.expireDays + ' days away, the longest a tech code lasts.'); return; }
    vSay('');
    run(btn, 'Saving...', function () {
      return api('POST', '/admin/vendors', { name: trim(v.name), company: trim(v.company), email: trim(v.email), phone: trim(v.phone), sequences: v.seqs, endsOn: v.end });
    }, function (j) {
      VADD = null;
      VONCE = j.code ? { code: j.code, vendor: j.vendor } : null;
      say('vendors', 'ok', 'Added ' + ((j.vendor && j.vendor.vendor && j.vendor.vendor.name) || 'them') + '. Hand over their code now.');
      refreshAccess();
    });
  }
  function codesClick(t) {
    var nm = t.getAttribute('data-name') || '';
    if (t.getAttribute('data-gc-open')) { GC_OPEN = true; $('gcBox').innerHTML = gcField(); if ($('gcValue')) $('gcValue').focus(); return true; }
    if (t.getAttribute('data-gc-close')) { GC_OPEN = false; $('gcBox').innerHTML = gcField(); return true; }
    if (t.getAttribute('data-tc-reset')) {
      var rid = t.getAttribute('data-tc-reset');
      if (!nimConfirm(t, 'Reset the tech code of ' + nm + '? It stops working at once, on every device. They make a new one themselves, under My Tech Code.', { ok: 'Reset Code', title: 'Reset the Tech Code?' })) return true;
      run(t, 'Resetting...', function () { return api('POST', '/admin/techcodes/' + encodeURIComponent(rid) + '/reset'); }, function () { say('codes', 'ok', 'Reset the code of ' + nm + '.'); refreshAccess(); });
      return true;
    }
    if (t.getAttribute('data-tc-off')) {
      var oid = t.getAttribute('data-tc-off'), vend = !!t.getAttribute('data-vendor');
      if (!nimConfirm(t, 'Turn off the tech code of ' + nm + '? It stops working at once, on every device.' + (vend ? ' New Code turns it back on with a new code.' : ' They cannot make a new one until an admin turns it back on.'), { ok: 'Turn Off', danger: true, title: 'Turn Off the Code?' })) return true;
      run(t, 'Turning off...', function () { return api('POST', '/admin/techcodes/' + encodeURIComponent(oid) + '/off'); }, function () { say(vend ? 'vendors' : 'codes', 'ok', 'Turned off the code of ' + nm + '.'); refreshAccess(); });
      return true;
    }
    if (t.getAttribute('data-tc-on')) {
      var nid = t.getAttribute('data-tc-on');
      run(t, 'Turning on...', function () { return api('POST', '/admin/techcodes/' + encodeURIComponent(nid) + '/on'); }, function () { say('codes', 'ok', nm + ' can make a tech code again, under My Tech Code.'); refreshAccess(); });
      return true;
    }
    if (t.getAttribute('data-v-code')) {
      var vid = t.getAttribute('data-v-code');
      if (!nimConfirm(t, 'Make a new tech code for ' + nm + '? Their current code stops working at once. You see the new one here once, to hand over.', { ok: 'Make a New Code', title: 'Make a New Code?' })) return true;
      run(t, 'Making...', function () { return api('POST', '/admin/vendors/' + encodeURIComponent(vid) + '/code'); }, function (j) {
        VONCE = j.code ? { code: j.code, vendor: j.vendor } : null;
        say('vendors', 'ok', 'New code made for ' + nm + '. Hand it over now.');
        refreshAccess();
      });
      return true;
    }
    if (t.id === 'tcAll') { TC_ALL = !TC_ALL; drawCodes(); return true; }
    if (t.id === 'vShowAll') { VSHOW_ALL = !VSHOW_ALL; drawCodes(); return true; }
    if (t.id === 'vAdd') { VADD = { name: '', company: '', email: '', phone: '', seqs: [], end: '' }; VONCE = null; drawCodes(); if ($('vName')) $('vName').focus(); return true; }
    if (t.id === 'vCancel') { VADD = null; drawCodes(); return true; }
    if (t.id === 'vSave') { saveVendor(t); return true; }
    if (t.id === 'vDone') { VONCE = null; drawCodes(); return true; }
    return false;
  }
  // The global tech password saves at once, by its button or by Enter in its field. Its messages show under the field.
  function gcSay(kind, text) {
    var el = $('gcMsg');
    if (!el) { note(kind, text); return; }
    el.innerHTML = text ? '<div class="nim-msg ' + kind + ' st-m0 st-mt">' + esc(text) + '</div>' : '';
  }
  function saveGlobal(btn) {
    var gv = $('gcValue') ? $('gcValue').value.replace(/\s+/g, '') : '';
    if (!gv) { gcSay('err', 'Type the global tech password in the box first (6 to 12 digits).'); return; }
    if (/\D/.test(gv)) { gcSay('err', 'Digits only. The device\'s code screen takes numbers, so use 6 to 12 digits and no letters.'); return; }
    if (gv.length < 6) { gcSay('err', 'That is ' + plural(gv.length, 'digit', 'digits') + '. Use 6 to 12 digits.'); return; }
    if (busy) { gcSay('info', 'Still saving the last change. Try again in a moment.'); return; }
    busy = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    api('POST', '/admin/tech-password', { password: gv }).then(function (r) {
      busy = false;
      if (r.status !== 200) { if (btn) { btn.disabled = false; btn.textContent = 'Save'; } gcSay('err', r.error || 'That did not save. Try again.'); return; }
      GC_OPEN = false;
      S = (r.json && r.json.snapshot) || S;
      $('gcBox').innerHTML = gcField();
      gcSay('ok', 'Saved. The global tech password works on every device now; tell your technicians.');
    });
  }

  // ---------- Boot Menu (42): the order of the groups and of the sequences in each, as the start screens sort them ----------
  // Groups come from what a sequence is (its Windows release, a repair, a wipe). Saved to nimbus.menu.group_order and each sequence's order.
  var BM = null, BM_LAB = false, PV_LAB = false, DRAG = null;
  var BM_G = { w11: 'Windows 11', w10: 'Windows 10', repair: 'Repair, Nothing Erased', other: 'Other', wipe: 'Not an Install' }, BM_DEF = ['w11', 'w10', 'repair', 'other', 'wipe'];
  function bmGroup(s) { var c = s.current || {}; return c.repair ? 'repair' : c.wipe ? 'wipe' : /^W10/i.test(c.windows || '') ? 'w10' : c.windows ? 'w11' : 'other'; }
  function bmSaved() {
    var cur = setting('nimbus.menu.group_order'), seen = {}, out = [];
    String(cur && cur.value || '').toLowerCase().split(/[\s,;]+/).concat(BM_DEF).forEach(function (g) { if (BM_G[g] && !seen[g]) { seen[g] = 1; out.push(g); } });
    return out;
  }
  function bmByName(a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; }
  function bmLoad() {
    BM = null;
    bmDraw();
    api('GET', '/sequences').then(function (r) {
      var list = r.status === 200 && r.json && r.json.sequences ? r.json.sequences : null;
      if (!list) { BM = { error: r.error || 'The task sequences could not be loaded. Press Refresh to try again.' }; bmDraw(); return; }
      var groups = {}, g;
      BM_DEF.forEach(function (x) { groups[x] = []; });
      list.forEach(function (s) {
        if (s.active && s.menu !== false) groups[bmGroup(s)].push({ id: s.id, name: s.name, was: s.order || 100, lab: !!s.lab, ok: !!(s.current && s.current.state === 'approved') });
      });
      for (g in groups) if (groups.hasOwnProperty(g)) groups[g].sort(function (a, b) { return a.was - b.was || bmByName(a, b); });
      BM = { order: bmSaved(), groups: groups, moves: 0 };
      bmDraw();
    });
  }
  function bmVis(x) { return BM_LAB || !x.lab; }
  function bmArrow(up) { return '<svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="' + (up ? 'M0 5l5-5 5 5' : 'M0 0l5 5 5-5') + '" fill="none" stroke="currentColor" stroke-width="2"/></svg>'; }
  function bmMv(k, g, i, first, last, lbl) {
    var b = function (d, off, word) { return '<button type="button" data-bm="' + k + '" data-g="' + esc(g) + '" data-i="' + i + '" data-d="' + d + '" aria-label="Move ' + esc(lbl) + ' ' + word + '"' + (off ? ' disabled' : '') + '>' + bmArrow(d < 0) + '</button>'; };
    return '<span class="bm-mv">' + b(-1, first, 'up') + b(1, last, 'down') + '</span>';
  }
  function bmDraw() {
    var el = $('setBm');
    if (!el) return;
    el.innerHTML = bmInner();
    bmDefDraw();
    refreshCard(el.querySelector('[data-card="bm"]'));
    bar();
    applyFlash();
  }
  function bmPreview() {
    return BM.order.map(function (g) {
      var l = BM.groups[g].filter(function (x) { return x.ok && (PV_LAB || !x.lab); });
      return l.length ? '<div class="pg">' + esc(BM_G[g]) + '</div>' + l.map(function (x, i) { return '<div class="pi">' + (i + 1) + '. <b>' + esc(x.name) + '</b>' + (x.lab ? ' (lab)' : '') + '</div>'; }).join('') : '';
    }).join('');
  }
  function bmInner() {
    if (!BM) return card('bm', 'Menu Order', 'Groups first, then the sequences inside each group.', '<div class="st-skel st-w70"></div><div class="st-skel st-w50 st-mt"></div>');
    if (BM.error) return card('bm', 'Menu Order', '', '<div class="nim-msg warn st-m0">' + esc(BM.error) + '</div>');
    var last = BM.order.length - 1;
    var ed = BM.order.map(function (g, gi) {
      var list = BM.groups[g], vis = list.filter(bmVis);
      return '<div class="bm-g" draggable="true" data-dg="' + g + '"><div class="bm-gh">' + HDL + '<b>' + esc(BM_G[g]) + '<small>' + plural(vis.length, 'sequence', 'sequences') + '</small></b>' + bmMv('g', g, gi, gi === 0, gi === last, BM_G[g]) + '</div>' +
        (vis.length ? vis.map(function (x, vi) {
          return '<div class="bm-s" draggable="true" data-ds="' + g + '|' + list.indexOf(x) + '">' + HDL + '<span>' + esc(x.name) + (x.lab ? ' <span class="bm-tag">Lab</span>' : '') + (x.ok ? '' : ' <span class="bm-tag">Not Approved Yet</span>') + '</span>' +
            bmMv('s', g, list.indexOf(x), vi === 0, vi === vis.length - 1, x.name) + '</div>';
        }).join('') : '<div class="bm-s bm-none nim-hint">No task sequence in this group.</div>') + '</div>';
    }).join('');
    var pv = bmPreview();
    return card('bm', 'Menu Order', 'Groups first, then the sequences inside each group. Drag a row, or use the arrows.',
      '<p class="nim-hint st-mb">Each sequence\'s group comes from what it is (its Windows release, a repair, a wipe), so a Windows 10 image never sits among the Windows 11 ones.</p>' +
      '<label class="bm-opt"><input type="checkbox" id="bmLab"' + (BM_LAB ? ' checked' : '') + '/> <span>Show lab sequences (only lab devices list them)</span></label><div class="bm-ord">' + ed + '</div>',
      { foot: '<button type="button" class="st-lnk" id="bmReset">Put Back the Default Order</button><span id="bmCt">' + (BM.moves ? '<span class="st-utag">' + plural(BM.moves, 'move', 'moves') + ' not saved</span>' : 'No moves yet') + '</span>' }) +
      card('bmpv', 'What Techs See', 'Every device\'s next menu.', '<div class="st-mb"><label class="nim-lbl" for="pvSerial">Preview For</label><select class="nim-in st-auto" id="pvSerial"><option value=""' + (PV_LAB ? '' : ' selected="selected"') + '>A normal serial</option>' +
        '<option value="lab"' + (PV_LAB ? ' selected="selected"' : '') + '>A lab serial (NIMTEST or NIMCONTRACT)</option></select></div><div class="st-prev">' + (pv || 'No approved task sequence is on the menu yet.') + '</div>' +
        '<p class="nim-hint st-mt">A device lists only the approved sequences for its model and site, in this order. Lab sequences show only to lab serials while the lab switch is on. When they do not all fit, the list scrolls.</p>');
  }
  function bmMoved() { BM.moves = (BM.moves || 0) + 1; bmDraw(); }
  function bmClick(t) {
    var k = t.getAttribute('data-bm');
    if (k && BM && BM.order) {
      var d = parseInt(t.getAttribute('data-d'), 10), g = t.getAttribute('data-g'), i = parseInt(t.getAttribute('data-i'), 10), list, j;
      if (k === 'g') { list = BM.order; j = i + d; }
      else { list = BM.groups[g]; var vis = []; for (var n = 0; n < list.length; n++) if (bmVis(list[n])) vis.push(n); j = vis[vis.indexOf(i) + d]; }
      if (j === undefined || j < 0 || j >= list.length) return true;
      var x = list[i]; list[i] = list[j]; list[j] = x;
      bmMoved();
      var again = document.querySelector('#setBm button[data-bm="' + k + '"][data-g="' + (k === 'g' ? list[j] : g) + '"][data-i="' + j + '"][data-d="' + d + '"]');
      if (again && !again.disabled) again.focus();
      return true;
    }
    if (t.id === 'bmReset' && BM && BM.order) {
      BM.order = BM_DEF.slice();
      for (var gg in BM.groups) if (BM.groups.hasOwnProperty(gg)) BM.groups[gg].sort(bmByName);
      bmMoved();
      return true;
    }
    return false;
  }
  function bmDrop(e) {
    if (!DRAG || !BM || !BM.order) return;
    e.preventDefault();
    var ds = DRAG.getAttribute('data-ds'), t;
    if (ds) {
      t = e.target.closest ? e.target.closest('[data-ds]') : null;
      if (!t) return;
      var a1 = ds.split('|'), a2 = t.getAttribute('data-ds').split('|');
      if (a1[0] !== a2[0] || a1[1] === a2[1]) return;
      var a = BM.groups[a1[0]], x = a.splice(+a1[1], 1)[0];
      a.splice(+a2[1], 0, x);
    } else {
      t = e.target.closest ? e.target.closest('[data-dg]') : null;
      if (!t || t === DRAG) return;
      var key = DRAG.getAttribute('data-dg'), to = BM.order.indexOf(t.getAttribute('data-dg'));
      BM.order.splice(BM.order.indexOf(key), 1);
      BM.order.splice(to, 0, key);
    }
    DRAG = null;
    bmMoved();
  }
  // Saves the group order, then the order number of each sequence whose place changed (10, 20, 30 in its group).
  function bmSave() {
    var go = BM.order.join(','), changed = [];
    BM.order.forEach(function (g) {
      var l = BM.groups[g], keep = true, i;
      for (i = 1; i < l.length; i++) if (l[i].was <= l[i - 1].was) keep = false;
      if (!keep) for (i = 0; i < l.length; i++) if (l[i].was !== (i + 1) * 10) changed.push({ x: l[i], order: (i + 1) * 10 });
    });
    var p = api('POST', '/admin/settings', { settings: { 'nimbus.menu.group_order': go }, labels: { 'nimbus.menu.group_order': 'Boot Menu Group Order' } }).then(function (r) {
      if (r.status === 200) { if (r.json && r.json.snapshot) S = r.json.snapshot; else { var cur = setting('nimbus.menu.group_order'); if (cur) cur.value = go; } }
      return r;
    });
    changed.forEach(function (c) {
      p = p.then(function (r) {
        if (r.status !== 200) return r;
        return api('POST', '/sequences/' + encodeURIComponent(c.x.id), { order: c.order }).then(function (q) { if (q.status === 200) c.x.was = c.order; return q; });
      });
    });
    return p.then(function (r) { if (r.status === 200) BM.moves = 0; return r; });
  }
  // (73) Default Task Sequence: only active, approved sequences that install Windows (no repair, no wipe); a lab one only while the lab switch is on.
  function bmDefList() {
    var lab = eff('nimbus.lab.enabled') === 'true', out = [];
    if (!BM || !BM.groups) return out;
    ['w11', 'w10', 'other'].forEach(function (g) { BM.groups[g].forEach(function (x) { if (x.ok && (lab || !x.lab)) out.push(x); }); });
    return out;
  }
  function bmDefSelect(o, v) {
    var list = bmDefList(), seen = false;
    // Real sequences first; lab ones (only while the lab switch is on) in their own group below, so the real choices are easy to find.
    var opt = function (x) { if (x.id === v) seen = true; return '<option value="' + esc(x.id) + '"' + (x.id === v ? ' selected="selected"' : '') + '>' + esc(x.name) + '</option>'; };
    var real = list.filter(function (x) { return !x.lab; }).map(opt), labs = list.filter(function (x) { return x.lab; }).map(opt);
    var opts = real.concat(labs.length ? ['<optgroup label="Lab sequences (only while Lab is on)">' + labs.join('') + '</optgroup>'] : []);
    if (v && !seen) opts.unshift('<option value="' + esc(v) + '" selected="selected">Not offered now (inactive, not approved or lab only)</option>');
    return '<select class="nim-in"' + o + '><option value="">None (the first sequence on the menu)</option>' + opts.join('') + '</select>';
  }
  function bmDefCard() {
    var s = setting('nimbus.menu.default_sequence');
    if (!s) return '';
    if (!BM || BM.error) return card('bmdef', 'Default Task Sequence', 'Preselected wherever a technician picks one.', BM ? '<div class="nim-msg warn st-m0">' + esc(BM.error) + '</div>' : '<div class="st-skel st-w50"></div>');
    return card('bmdef', 'Default Task Sequence', 'Preselected wherever a technician picks one.', row('setting', s));
  }
  function bmDefDraw() {
    var el = $('setBmDef'), sel = el ? el.querySelector('[data-orig]') : null;
    if (!el || (sel && isDirtyEl(sel))) return;
    el.innerHTML = bmDefCard();
  }
  function sMenu() {
    return secH('Boot Menu', 'The order technicians see on the Nimbus start screen of a device with no job.') + '<div id="setBmDef">' + bmDefCard() + '</div><div class="st-pair" id="setBm">' + bmInner() + '</div>';
  }

  // ---------- Access ----------
  var ACCESS = null, AC = { who: null, role: 'tech', sites: [] }, AC_T = null, AC_FOUND = [];
  var ROLE_TXT = { tech: ['Technician', 'Images devices: Image a Device, Jobs, USB and Boot Media, their own tech code.'],
    builder: ['Task Sequence Builder', 'A technician who also builds and changes task sequences and content.'],
    admin: ['Nimbus Admin', 'Everything in Imaging, including Settings, Status, Access and approvals.'] };
  function loadAccess() {
    api('GET', '/admin/access').then(function (r) { ACCESS = r.status === 200 && r.json ? r.json : { holders: [], error: r.error }; drawAccess(); });
  }
  function drawAccess() { var el = $('setAccess'); if (el) el.innerHTML = accessInner(); }
  // After any change on Access: Who Has Access and the tech codes list (it follows the Technician role) load again, in place.
  function refreshAccess() { loadAccess(); loadCodes(); }
  function grantForm() {
    var sitesOk = AC.role !== 'admin';
    return '<div class="st-egrid st-g3">' +
      '<div class="st-span2"><label class="nim-lbl" for="acQ">Person or Group</label>' +
      (AC.who ? '<div class="set-locpick"><b>' + esc(AC.who.name) + '</b><span class="nim-small">' + esc(AC.who.to === 'group' ? 'Group' : AC.who.detail) + '</span><button class="btn btn-secondary btn-sm" type="button" id="acClear">Change</button></div>'
        : '<input class="nim-in" id="acQ" autocomplete="off" placeholder="Search by name, user ID or group"/><div id="acFound" class="set-locs"></div>' +
          '<p class="nim-hint">Only enabled Microsoft 365 people and active groups are offered. <button type="button" class="st-lnk" data-jump="acc4">Who can get a role</button></p>') + '</div>' +
      '<div><label class="nim-lbl" for="acRole">Role</label><select class="nim-in" id="acRole">' +
      ['tech', 'builder', 'admin'].map(function (k) { return '<option value="' + k + '"' + (AC.role === k ? ' selected="selected"' : '') + '>' + esc(ROLE_TXT[k][0]) + '</option>'; }).join('') +
      '</select><p class="nim-hint">' + esc(ROLE_TXT[AC.role][1]) + '</p></div></div>' +
      (sitesOk ? '<div class="st-mt"><span class="nim-lbl">Sites</span><div class="st-fcs st-mt6">' +
        ((SITES || []).filter(function (s) { return s.active; }).map(function (s) {
          return '<label class="st-fc st-fcl nim-mono"><input type="checkbox" data-ac-site="' + esc(s.id) + '"' + (AC.sites.indexOf(s.id) > -1 ? ' checked="checked"' : '') + '/> ' + esc(s.code) + '</label>';
        }).join('') || '<span class="nim-small">No sites yet.</span>') +
        '</div><p class="nim-hint">None ticked means every site. Ticked sites limit what this technician may image.</p></div>' : '') +
      '<div class="nim-row st-mt"><button class="btn btn-primary btn-sm" type="button" id="acGrant"' + (AC.who ? '' : ' disabled') + '>Grant Access</button></div>';
  }
  function accessInner() {
    if (ACCESS === null) return '<div class="st-bd"><div class="st-skel st-w70"></div></div>';
    if (ACCESS.error) return '<div class="st-bd"><div class="nim-msg err st-m0">' + esc(ACCESS.error) + '</div></div>';
    var h = ACCESS.holders || [];
    if (!h.length) return '<div class="st-bd"><div class="nim-empty">Nobody holds an Imaging role directly yet.</div></div>';
    return '<div class="st-tw"><table class="data-table st-stk"><thead><tr><th>Holder</th><th>Roles</th><th>Sites</th></tr></thead><tbody>' + h.map(function (x) {
      var mine = false;
      var roles = x.roles.map(function (r) {
        var self = x.to === 'user' && x.id === ACCESS.me && r === 'admin';
        if (self) mine = true;
        return '<span class="ac-role">' + esc(ROLE_TXT[r] ? ROLE_TXT[r][0] : r) + (self ? '' : '<button type="button" class="ac-x" title="Remove" aria-label="Remove ' + esc(ROLE_TXT[r] ? ROLE_TXT[r][0] : r) + ' from ' + esc(x.name) + '" data-ac-remove="' + esc(r) + '" data-to="' + esc(x.to) + '" data-id="' + esc(x.id) + '" data-name="' + esc(x.name) + '">&#215;</button>') + '</span>';
      }).join('');
      return '<tr><td data-l="Holder"><b>' + esc(x.name) + '</b><div class="nim-small">' + esc(x.to === 'group' ? 'Group, ' + x.detail : x.detail) + (x.active ? '' : ', inactive account') + '</div>' +
        (x.notPerson ? '<div class="nim-small st-warntx">Not a Microsoft 365 person: ' + esc(x.notPerson) + '.</div>' : '') + '</td><td data-l="Roles"><div class="ac-roles">' + roles + '</div>' +
        (mine ? '<div class="nim-small">Your own Nimbus Admin role, so you cannot remove it here.</div>' : '') + '</td><td data-l="Sites">' +
        (x.roles[0] === 'admin' ? '<span class="nim-small">Every site</span>' : x.sites.length ? '<span class="nim-mono">' + esc(x.sites.map(function (s) { return s.code; }).join(', ')) + '</span>' : '<span class="nim-small">Every site</span>') + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  }
  function readGrant() {
    if ($('acRole')) AC.role = $('acRole').value;
    var boxes = document.querySelectorAll('[data-ac-site]');
    if (boxes.length) { AC.sites = []; for (var i = 0; i < boxes.length; i++) if (boxes[i].checked) AC.sites.push(boxes[i].getAttribute('data-ac-site')); }
  }
  function drawGrant() { if ($('setGrant')) $('setGrant').innerHTML = grantForm(); }
  function accessClick(t) {
    if (t.hasAttribute('data-ac-pick')) { readGrant(); AC.who = AC_FOUND[parseInt(t.getAttribute('data-ac-pick'), 10)] || null; drawGrant(); return true; }
    if (t.id === 'acClear') { readGrant(); AC.who = null; drawGrant(); if ($('acQ')) $('acQ').focus(); return true; }
    if (t.id === 'acGrant') {
      readGrant();
      if (!AC.who) { say('grant', 'bad', 'Search for a person or group first.'); return true; }
      if (AC.role === 'admin' && !nimConfirm(t, 'Make ' + AC.who.name + ' a Nimbus Admin? They see and change everything in Imaging, including Settings and Access.', { ok: 'Make Admin', title: 'Grant Nimbus Admin?' })) return true;
      run(t, 'Granting...', function () { return api('POST', '/admin/access', { to: AC.who.to, id: AC.who.id, role: AC.role, sites: AC.sites }); }, function (j) {
        say('grant', 'ok', ROLE_TXT[AC.role][0] + ' granted to ' + AC.who.name + (AC.role !== 'admin' && AC.sites.length ? ' for ' + plural(AC.sites.length, 'site', 'sites') : '') + '. It shows in Who Has Access.');
        ACCESS = j; AC = { who: null, role: 'tech', sites: [] }; drawGrant(); drawAccess(); loadCodes();
      });
      return true;
    }
    if (t.hasAttribute('data-ac-remove')) {
      var role = t.getAttribute('data-ac-remove'), nm = t.getAttribute('data-name'), rn = ROLE_TXT[role] ? ROLE_TXT[role][0] : role;
      if (!nimConfirm(t, 'Remove ' + rn + ' from ' + nm + '? ' + (t.getAttribute('data-to') === 'group' ? 'Every member of the group loses it at once, unless they hold it another way.' : 'They lose it at once. Jobs they started keep running.'), { ok: 'Remove Role', danger: true, title: 'Remove the Role?' })) return true;
      run(t, '...', function () { return api('POST', '/admin/access/remove', { to: t.getAttribute('data-to'), id: t.getAttribute('data-id'), role: role }); }, function (j) {
        say('who', 'ok', rn + ' removed from ' + nm + '.'); ACCESS = j; drawAccess(); loadCodes();
      });
      return true;
    }
    return false;
  }
  function accessInput(t) {
    if (t.id === 'acRole') { readGrant(); drawGrant(); return true; }
    if (t.id !== 'acQ') return false;
    clearTimeout(AC_T);
    var q = String(t.value || '');
    AC_T = setTimeout(function () {
      if (!$('acFound')) return;
      if (q.replace(/\s/g, '').length < 2) { $('acFound').innerHTML = ''; return; }
      api('GET', '/admin/people?q=' + encodeURIComponent(q)).then(function (r) {
        AC_FOUND = r.status === 200 && r.json && r.json.length !== undefined ? r.json : [];
        if ($('acFound')) $('acFound').innerHTML = AC_FOUND.length ? AC_FOUND.map(function (p, i) {
          return '<button type="button" class="set-loc" data-ac-pick="' + i + '"><b>' + esc(p.name) + '</b> <span class="nim-small">' + esc(p.detail) + '</span></button>';
        }).join('') : '<div class="nim-small">Nobody matches that.</div>';
      });
    }, 250);
    return true;
  }
  function sAccess() {
    return secH('Access', 'Who can image, build and run Nimbus, and the codes they start devices with.') +
      '<nav class="st-minnav" aria-label="On this section">' + ['Tech Codes', 'Vendors', 'Grant Access', 'Who Has Access', 'Who Can Get a Role'].map(function (t, i) {
        return '<button type="button" class="st-fc" data-jump="acc' + i + '">' + t + '</button>'; }).join('') + '</nav>' +
      codesCard() + vendorsCard() +
      card('grant', 'Grant Access', 'Imaging roles are not in IntuneSync\'s Audit and Access, so IntuneSync admins cannot give them to themselves.', '<div id="setGrant">' + grantForm() + '</div>', { anchor: 'acc2' }) +
      card('who', 'Who Has Access', 'People and groups holding an Imaging role. Group members follow the group automatically. Select the cross on a role to remove it.', '<div id="setAccess">' + accessInner() + '</div>', { raw: 1, anchor: 'acc3' }) +
      setCard('people', { anchor: 'acc4' });
  }

  // ---------- Sites ----------
  var SITES_ERR = '', SITES = null, TZS = [], SITE_EDIT = null, SITE_DEL = false, LOCS = [], LOC_T = null, NAMETEST = null, IMPORT = null, SCCM_OPEN = false, FILT = 'all', SQS = '';
  function loadSites() {
    api('GET', '/admin/sites').then(function (r) { SITES_ERR = r.status === 200 && r.json ? '' : r.error || 'The sites could not be loaded.'; SITES = r.status === 200 && r.json ? r.json.sites || [] : []; TZS = r.status === 200 && r.json ? r.json.timeZones || [] : []; drawSites(); status(); });
  }
  function net24(x) { return String(x || '').replace(/\.0$/, '.x'); }
  function drawSites() {
    var el = $('setSites');
    if (el) el.innerHTML = sitesInner();
    var c = document.querySelector('#setBody [data-card="sites"] .st-s');
    if (c) c.textContent = sitesSub();
    if ($('setGrant')) { readGrant(); drawGrant(); }
    if ($('ntSteps')) $('ntSteps').innerHTML = namingSteps();
    applyFlash();
  }
  function sitesSub() {
    if (!SITES) return 'The first part of every device name, and how Nimbus finds it.';
    var n = 0;
    SITES.forEach(function (s) { n += s.subnets.length; });
    return plural(SITES.length, 'site', 'sites') + ', ' + plural(n, 'site subnet', 'site subnets') + '. The first part of every device name.';
  }
  function sitesCard() {
    return card('sites', 'Sites', sitesSub(), '<div id="setSites">' + sitesInner() + '</div>', { raw: 1,
      act: '<button class="btn btn-secondary btn-sm" type="button" id="sccmBtn" aria-expanded="' + SCCM_OPEN + '">Load From SCCM File</button><button class="btn btn-primary btn-sm" type="button" id="siteAdd">Add a Site</button>' });
  }
  function sitesInner() {
    if (SITES === null) return '<div class="st-bd"><div class="st-skel st-w70"></div><div class="st-skel st-w50 st-mt"></div></div>';
    if (SITES_ERR) return '<div class="st-bd"><div class="nim-msg err st-m0">' + esc(SITES_ERR) + ' Nothing was changed. <button class="btn btn-secondary btn-sm" type="button" id="sitesRetry">Try Again</button></div></div>';
    var noLoc = SITES.filter(function (s) { return !s.location; }).length, noTz = SITES.filter(function (s) { return !s.timeZone; }).length, off = SITES.filter(function (s) { return !s.active; }).length;
    var fc = function (k, t, n, w) { return '<button type="button" class="st-fc' + (w && n ? ' w' : '') + (FILT === k ? ' on' : '') + '" data-filt="' + k + '" aria-pressed="' + (FILT === k) + '">' + t + '<b>' + n + '</b></button>'; };
    var h = (SCCM_OPEN ? sccmPanel() : '') +
      '<div class="st-bd st-filt"><div class="st-fcs" role="group" aria-label="Filter sites">' + fc('all', 'All Sites', SITES.length) + fc('noloc', 'No Owner Location', noLoc, 1) + fc('notz', 'No Time Zone', noTz, 1) + fc('off', 'Not in Use', off) + '</div>' +
      '<input class="nim-in st-find" id="siteQ" placeholder="Find a site or subnet" aria-label="Find a site or subnet" autocomplete="off" value="' + esc(SQS) + '"/></div>';
    if (SITES.length && noLoc === SITES.length) h += '<div class="st-bd st-pb0"><div class="nim-msg warn st-m0">No site is mapped to an owner location, so naming step 2 never runs. Edit a site to map it.</div></div>';
    if (!SITES.length && !SITE_EDIT) return h + '<div class="st-bd"><div class="nim-empty">No sites yet. Load them from SCCM\'s naming file (OSDNameComputer.xml), or add them one at a time.</div></div>';
    return h + '<div class="st-tw"><table class="data-table st-stk"><thead><tr><th>Site</th><th>Site Subnets</th><th>Owner Location</th><th>Time Zone</th><th>Devices, 90 Days</th><th><span class="st-sr">Actions</span></th></tr></thead><tbody id="sitesBody">' + sitesRows() + '</tbody></table></div>';
  }
  function sitesRows() {
    var q = SQS.toLowerCase(), h = '';
    var list = SITES.filter(function (s) {
      return (FILT === 'all' || (FILT === 'noloc' && !s.location) || (FILT === 'notz' && !s.timeZone) || (FILT === 'off' && !s.active)) &&
        (!q || (s.code + ' ' + s.name + ' ' + s.subnets.join(' ') + ' ' + s.subnets.map(net24).join(' ')).toLowerCase().indexOf(q) > -1);
    });
    if (SITE_EDIT && !SITE_EDIT.id) h += '<tr class="st-edrow"><td colspan="6">' + siteEditor() + '</td></tr>';
    if (!list.length) return h + '<tr><td colspan="6"><div class="st-empty">No site matches that. <button class="btn btn-secondary btn-sm" type="button" data-filt="all" data-clear="1">Show All Sites</button></div></td></tr>';
    return h + list.map(function (s) {
      var open = SITE_EDIT && SITE_EDIT.id === s.id;
      return '<tr' + (open ? ' class="st-sel"' : s.active ? '' : ' class="tc-off"') + '><td data-l="Site"><b class="nim-mono">' + esc(s.code) + '</b><div class="nim-small">' + esc(s.name || 'No name yet') + '</div>' + (s.active ? '' : pill('', 'Not in Use')) + '</td>' +
        '<td data-l="Site Subnets"><div class="st-nets">' + (s.subnets.length ? s.subnets.map(function (x) { return '<span class="st-net" data-snet="' + esc(x) + '"' + netTitle(x) + '>' + esc(net24(x)) + '</span>'; }).join('') : '<span class="st-gap">None yet</span>') + '</div></td>' +
        '<td data-l="Owner Location">' + (s.locationName ? esc(s.locationName) : '<span class="st-gap">Not mapped</span>') + '</td>' +
        '<td data-l="Time Zone">' + (s.timeZone ? '<span class="nim-mono st-f12">' + esc(s.timeZone) + '</span>' : '<span class="st-gap">Not set</span>') + '</td>' +
        '<td data-l="Devices, 90 Days" data-sst="' + esc(s.code) + '">' + siteSeenCell(s.code) + '</td>' +
        '<td class="st-r"><button class="btn btn-secondary btn-sm" type="button" data-site-edit="' + esc(s.id) + '" aria-expanded="' + !!open + '">' + (open ? 'Close' : 'Edit') + '</button></td></tr>' +
        (open ? '<tr class="st-edrow"><td colspan="6">' + siteEditor() + '</td></tr>' : '');
    }).join('');
  }
  function siteEditor() {
    var s = SITE_EDIT;
    return '<div class="st-ed"><div class="st-egrid">' +
      '<div><label class="nim-lbl" for="siteCode">Site Code</label><input class="nim-in nim-mono" id="siteCode" maxlength="6" autocomplete="off" spellcheck="false" value="' + esc(s.code) + '" placeholder="NYC"/>' +
      '<p class="nim-hint">Starts every device name: 2 to 5 letters or digits.</p></div>' +
      '<div><label class="nim-lbl" for="siteName">Name</label><input class="nim-in" id="siteName" maxlength="100" autocomplete="off" value="' + esc(s.name) + '" placeholder="Headquarters"/></div>' +
      '<div><label class="nim-lbl" for="siteLocQ">Owner Location</label>' +
      (s.location ? '<div class="set-locpick"><b>' + esc(s.locationName) + '</b><button class="btn btn-secondary btn-sm" type="button" id="siteLocClear">Remove</button></div>'
        : '<input class="nim-in" id="siteLocQ" autocomplete="off" placeholder="Search ServiceNow locations"/><div id="siteLocs" class="set-locs"></div>') +
      '<p class="nim-hint">When a device\'s new owner sits here, the device gets this site.</p></div>' +
      '<div><label class="nim-lbl" for="siteTz">Time Zone</label><select class="nim-in" id="siteTz"><option value="">Not set: the task sequence decides</option>' +
        TZS.map(function (z) { return '<option value="' + esc(z) + '"' + (z === s.timeZone ? ' selected="selected"' : '') + '>' + esc(z) + '</option>'; }).join('') + '</select>' +
      '<p class="nim-hint">Devices imaged for this site get this Windows time zone.</p></div></div>' +
      '<div><label class="nim-lbl" for="siteNetQ">Site Subnets</label><div class="st-chipin">' + s.subnets.map(function (x, i) {
        return '<span class="st-net">' + esc(net24(x)) + '<button type="button" data-net-rm="' + i + '" aria-label="Remove ' + esc(net24(x)) + '">&#215;</button></span>'; }).join('') +
      '<input id="siteNetQ" autocomplete="off" spellcheck="false" placeholder="Add a subnet, like 10.50.177.x" aria-label="Add a subnet"/></div>' +
      '<p class="nim-hint">A /24 written as 10.50.170.x or 10.50.170.0. Press Enter after each one. A device on one of these networks gets this site.</p></div>' +
      '<div id="siteMsg"></div>' +
      (SITE_DEL ? '<div class="st-conf"><span>Delete <b>' + esc(s.code) + '</b>? New devices can no longer get it, and its ' + plural(s.subnets.length, 'subnet stops', 'subnets stop') + ' pointing anywhere. Jobs already done keep their names.</span>' +
        '<span class="nim-row st-ml"><button class="btn btn-secondary btn-sm" type="button" id="siteDelNo">Keep Site</button><button class="btn btn-danger btn-sm" type="button" id="siteDelYes">Delete Site</button></span></div>' : '') +
      '<div class="nim-row st-between"><div class="nim-row"><button type="button" class="st-tog" role="switch" id="siteActive" aria-checked="' + (s.active ? 'true' : 'false') + '"><i></i><span>In Use</span></button>' +
      (s.id ? '<button type="button" class="st-dtxt" id="siteDel"' + (SITE_DEL ? ' disabled' : '') + '>Delete Site</button>' : '') + '</div>' +
      '<div class="nim-row"><button class="btn btn-secondary btn-sm" type="button" id="siteCancel">Cancel</button><button class="btn btn-primary btn-sm" type="button" id="siteSave">Save Site</button></div></div></div>';
  }
  function netNorm(x) { x = trim(x).replace(/\.x$/i, '.0'); return x; }
  function siteAddNet() {
    var q = $('siteNetQ');
    if (!q || !SITE_EDIT) return true;
    var parts = q.value.split(/[\s,;]+/).filter(function (x) { return x; }), bad = [];
    parts.forEach(function (p) { var n = netNorm(p); if (!ipv4(n)) bad.push(p); else if (SITE_EDIT.subnets.indexOf(n) < 0) SITE_EDIT.subnets.push(n); });
    readSite();
    drawSiteRows();
    if ($('siteNetQ')) { $('siteNetQ').value = bad.join(' '); $('siteNetQ').focus(); }
    if (bad.length && $('siteMsg')) $('siteMsg').innerHTML = '<div class="nim-msg err st-m0">Not a subnet: ' + esc(bad.join(', ')) + '. Write it like 10.50.170.x.</div>';
    return !bad.length;
  }
  // Devices seen on each site and site subnet in the last 90 days, from the Suggested Subnets scan.
  function subStats(k) { return SUB && !SUB.error && SUB[k] ? SUB[k] : null; }
  function plDev(n) { return n + (n === 1 ? ' device' : ' devices'); }
  function netTitle(x) { var m = subStats('netStats'); if (!m) return ''; var e = m[x]; return ' title="' + plDev(e ? e.devices : 0) + ' in ' + (SUB.days || 90) + ' days"'; }
  function siteSeenCell(code) {
    var m = subStats('siteStats');
    if (!m) return SUB && SUB.error ? '<span class="nim-small">Not available</span>' : '<div class="st-skel st-w50"></div>';
    var e = m[code];
    return e ? '<b>' + e.devices + '</b>' + (e.lastSeen ? '<div class="nim-small">Last seen ' + esc(ymdText(e.lastSeen)) + '</div>' : '') : '<span class="nim-small">None seen</span>';
  }
  function fillSiteStats() {
    var i, c = document.querySelectorAll('#sitesBody [data-sst]'), n = document.querySelectorAll('#sitesBody [data-snet]');
    for (i = 0; i < c.length; i++) c[i].innerHTML = siteSeenCell(c[i].getAttribute('data-sst'));
    var m = subStats('netStats');
    for (i = 0; i < n.length; i++) { var e = m ? m[n[i].getAttribute('data-snet')] : null; if (m) n[i].title = plDev(e ? e.devices : 0) + ' in ' + (SUB.days || 90) + ' days'; }
  }
  function drawSiteRows() { if ($('sitesBody')) $('sitesBody').innerHTML = sitesRows(); else drawSites(); }
  function readSite() {
    if (!SITE_EDIT || !$('siteCode')) return;
    SITE_EDIT.code = trim($('siteCode').value).toUpperCase();
    SITE_EDIT.name = trim($('siteName').value);
    SITE_EDIT.active = $('siteActive').getAttribute('aria-checked') === 'true';
    if ($('siteTz')) SITE_EDIT.timeZone = $('siteTz').value || '';
  }
  function sccmPanel() {
    var h = '<div class="st-ed st-bb"><div><label class="nim-lbl" for="siteFile">SCCM Naming File</label><input type="file" id="siteFile" accept=".xml,text/xml" class="nim-in st-filein"/>' +
      '<p class="nim-hint">Pick OSDNameComputer.xml from the old SCCM naming script. It is read in your browser.</p></div>';
    if (IMPORT && IMPORT.done) h += '<div class="nim-msg ' + IMPORT.done[0] + ' st-m0">' + esc(IMPORT.done[1]) + '</div>';
    else if (IMPORT) {
      var n = 0, have = {}, haveNet = {}, newSites = [], newNets = 0;
      (SITES || []).forEach(function (s) { have[s.code] = 1; s.subnets.forEach(function (x) { haveNet[x] = 1; }); });
      IMPORT.sites.forEach(function (s) { n += s.subnets.length; if (!have[s.code]) newSites.push(s.code); s.subnets.forEach(function (x) { if (!haveNet[x]) newNets++; }); });
      h += '<div class="nim-msg info st-m0"><b>' + esc(IMPORT.file) + ':</b> ' + plural(IMPORT.sites.length, 'site', 'sites') + ' and ' + plural(n, 'subnet', 'subnets') + '. ' +
        (newSites.length || newNets ? (newSites.length ? plural(newSites.length, 'site', 'sites') + ' (' + esc(newSites.slice(0, 8).join(', ') + (newSites.length > 8 ? ' and more' : '')) + ')' : 'No new sites') + ' and ' + plural(newNets, 'subnet are', 'subnets are') + ' not here yet. '
          : 'Everything in it is here already. ') + 'Loading adds only what is missing. It never changes or removes anything.</div>' +
        '<div class="nim-row"><button class="btn btn-primary btn-sm" type="button" id="siteImportGo">Load Them</button><button class="btn btn-secondary btn-sm" type="button" id="siteImportCancel">Cancel</button></div>';
    }
    return h + '</div>';
  }
  // SCCM's OSDNameComputer.xml: <Site Name='NYC' Subnet='10.1.2.0' />, read here and sent as JSON.
  function readNamingFile(file) {
    if (file.size > 1048576) { say('sites', 'bad', 'That file is too big to be a naming file.'); return; }
    var rd = new FileReader();
    rd.onload = function () {
      var text = String(rd.result || ''), map = {}, order = [], re = /<Site\b([^>]*)>/gi, m;
      while ((m = re.exec(text)) !== null) {
        var nm = /\bName\s*=\s*['"]([^'"]+)['"]/i.exec(m[1]), sb = /\bSubnet\s*=\s*['"]([^'"]+)['"]/i.exec(m[1]);
        if (!nm || !sb) continue;
        var code = trim(nm[1]).toUpperCase(), sub = trim(sb[1]);
        if (!map[code]) { map[code] = []; order.push(code); }
        if (map[code].indexOf(sub) < 0) map[code].push(sub);
      }
      if (!order.length) { say('sites', 'bad', 'No sites found in that file. Pick SCCM\'s OSDNameComputer.xml.'); return; }
      IMPORT = { file: file.name, sites: order.map(function (c) { return { code: c, subnets: map[c] }; }) };
      SITE_EDIT = null;
      drawSites();
    };
    rd.readAsText(file);
  }
  function sitesClick(t) {
    if (t.id === 'siteAdd') {
      IMPORT = null; SCCM_OPEN = false; SITE_DEL = false; FILT = 'all'; SQS = '';
      SITE_EDIT = { id: '', code: '', name: '', subnets: [], location: '', locationName: '', active: true, timeZone: '' };
      drawSites();
      if ($('siteCode')) $('siteCode').focus();
      return true;
    }
    if (t.id === 'sccmBtn') { SCCM_OPEN = !SCCM_OPEN; IMPORT = null; t.setAttribute('aria-expanded', SCCM_OPEN); drawSites(); return true; }
    if (t.getAttribute('data-filt')) { FILT = t.getAttribute('data-filt'); if (t.getAttribute('data-clear')) SQS = ''; drawSites(); return true; }
    if (t.getAttribute('data-site-edit')) {
      var id = t.getAttribute('data-site-edit'), found = (SITES || []).filter(function (x) { return x.id === id; })[0];
      SITE_DEL = false;
      if (SITE_EDIT && SITE_EDIT.id === id) SITE_EDIT = null;
      else if (found) { IMPORT = null; SITE_EDIT = JSON.parse(JSON.stringify(found)); }
      drawSiteRows();
      if (SITE_EDIT && $('siteCode')) $('siteCode').focus();
      return true;
    }
    if (t.id === 'siteCancel') { SITE_EDIT = null; SITE_DEL = false; drawSiteRows(); return true; }
    if (t.id === 'siteActive') { var on = t.getAttribute('aria-checked') !== 'true'; t.setAttribute('aria-checked', on ? 'true' : 'false'); return true; }
    if (t.getAttribute('data-net-rm')) { readSite(); SITE_EDIT.subnets.splice(parseInt(t.getAttribute('data-net-rm'), 10), 1); drawSiteRows(); return true; }
    if (t.id === 'siteDel') { readSite(); SITE_DEL = true; drawSiteRows(); return true; }
    if (t.id === 'siteDelNo') { readSite(); SITE_DEL = false; drawSiteRows(); return true; }
    if (t.id === 'siteDelYes') {
      var del = SITE_EDIT.id, dc = SITE_EDIT.code;
      run(t, 'Deleting...', function () { return api('POST', '/admin/sites/delete', { id: del }); }, function () {
        SITE_EDIT = null; SITE_DEL = false;
        say('sites', 'ok', 'Deleted site ' + dc + '.');
        loadSites();
      });
      return true;
    }
    if (t.hasAttribute('data-loc')) {
      readSite();
      var l = LOCS[parseInt(t.getAttribute('data-loc'), 10)];
      if (l && SITE_EDIT) { SITE_EDIT.location = l.id; SITE_EDIT.locationName = l.name; drawSiteRows(); }
      return true;
    }
    if (t.id === 'siteLocClear') { readSite(); SITE_EDIT.location = ''; SITE_EDIT.locationName = ''; drawSiteRows(); return true; }
    if (t.id === 'siteSave') {
      if ($('siteNetQ') && trim($('siteNetQ').value) && !siteAddNet()) return true;
      readSite();
      run(t, 'Saving...', function () { return api('POST', '/admin/sites', SITE_EDIT); }, function (j) {
        SITE_EDIT = null;
        say('sites', 'ok', 'Saved site ' + (j.site ? j.site.code : '') + '.');
        loadSites();
        loadSubnets();
      }, function (r) { if ($('siteMsg')) $('siteMsg').innerHTML = '<div class="nim-msg err st-m0">' + esc(r.error || 'That did not save.') + '</div>'; });
      return true;
    }
    if (t.id === 'siteImportCancel') { IMPORT = null; SCCM_OPEN = false; drawSites(); return true; }
    if (t.id === 'siteImportGo') {
      run(t, 'Loading...', function () { return api('POST', '/admin/sites/import', { sites: IMPORT.sites }); }, function (j) {
        var skipped = j.skipped || [];
        IMPORT.done = [skipped.length ? 'warn' : 'ok', 'Loaded ' + plural((j.sitesAdded || []).length, 'new site', 'new sites') + ' and ' + plural(j.subnetsAdded || 0, 'new subnet', 'new subnets') + ' from ' + IMPORT.file + '. Nothing else changed.' + (skipped.length ? ' Skipped: ' + skipped.join('; ') + '.' : ' Map new sites to an owner location and time zone below.')];
        loadSites();
      });
      return true;
    }
    if (t.id === 'ntGo') {
      var serial = trim($('ntSerial').value);
      if (!serial) { say('naming', 'bad', 'Type a serial number to test.'); return true; }
      run(t, 'Testing...', function () {
        return api('GET', '/admin/naming/test?serial=' + encodeURIComponent(serial) + '&chassis=' + encodeURIComponent($('ntChassis').value) +
          '&ip=' + encodeURIComponent(String($('ntIp').value || '').replace(/\s/g, '')) + '&office=' + encodeURIComponent($('ntOffice').value));
      }, function (j) { NAMETEST = j; NAMETEST.ip = String($('ntIp').value || '').replace(/\s/g, ''); say('naming', '', ''); if ($('ntOut')) $('ntOut').innerHTML = nameTestOut(); });
      return true;
    }
    return false;
  }

  // ---------- Suggested Subnets: office networks devices used that are in no site yet ----------
  var SUB = null, SUB_OPEN = {}, SUB_ACT = {}, SUB_DONE = [], SUB_SHOWDIS = false;
  function loadSubnets(btn) {
    if (btn) { SUB = null; drawSubnets(); }
    api('GET', '/admin/subnets/suggestions').then(function (r) {
      SUB = r.status === 200 && r.json ? r.json : { error: r.error || 'Suggested Subnets could not be loaded.' };
      drawSubnets(); fillSiteStats();
      if (btn) say('subnets-sug', SUB.error ? 'bad' : 'ok', SUB.error ? '' : 'Checked just now');
      status(); nav();
    });
  }
  function subCount() { return SUB && !SUB.error && SUB.counts ? SUB.counts.recommended || 0 : 0; }
  function subById(id) { return SUB && SUB.suggestions ? SUB.suggestions.filter(function (x) { return x.id === id; })[0] : null; }
  function drawSubnets() {
    var b = $('subBody');
    if (b) b.innerHTML = subInner();
    var ct = $('subCt');
    if (ct) { ct.textContent = subCount(); ct.hidden = !subCount(); }
    var sb = document.querySelector('#setBody [data-card="subnets-sug"] .st-s');
    if (sb) sb.textContent = subSub();
    var f = $('subFoot');
    if (f) f.innerHTML = subFoot();
    if ($('ntSteps')) $('ntSteps').innerHTML = namingSteps();
    applyFlash();
  }
  function subSub() {
    var d = SUB && SUB.days ? SUB.days : eff('nimbus.subnets.lookback_days') || 90;
    return 'From real imaging jobs in the last ' + d + ' days.' + (SUB && SUB.generatedAt ? ' Checked ' + when(SUB.generatedAt) + '.' : '');
  }
  function subLevel(sg) { return sg.level === 'recommended' ? pill('ok', 'High Confidence') : pill('', 'Watching, Low Confidence'); }
  function subNets(sg) { return sg.subnets.map(function (x) { return x.subnet; }); }
  function subFirst(sg) { var f = ''; sg.subnets.forEach(function (x) { if (x.firstSeen && (!f || x.firstSeen < f)) f = x.firstSeen; }); return f; }
  function subAct(sg) {
    var a = SUB_ACT[sg.id], site = sg.site, nets = esc(subNets(sg).map(net24).join(', '));
    if (!a) {
      var b = [];
      if (site && site.exists && site.active) b.push('<button class="btn btn-primary btn-sm" type="button" data-sub-add="' + esc(sg.id) + '">Add to ' + esc(site.code) + '</button>');
      if (site && !site.exists && site.create) b.push('<button class="btn btn-primary btn-sm" type="button" data-sub-create="' + esc(sg.id) + '">Create Site ' + esc(site.code) + '</button>');
      b.push('<button class="btn btn-secondary btn-sm" type="button" data-sub-pick="' + esc(sg.id) + '">' + (site ? 'Pick Another Site' : 'Pick a Site') + '</button>');
      b.push('<button class="btn btn-secondary btn-sm" type="button" data-sub-dis="' + esc(sg.id) + '">Dismiss</button>');
      return '<div class="st-acts">' + b.join('') + '</div>';
    }
    var err = a.err ? '<div class="nim-msg err st-m0">' + esc(a.err) + '</div>' : '', h = '';
    if (a.home) h = '<div class="st-conf acc"><span>' + esc(a.home) + ' Add it anyway only if this really is an office network.</span><span class="nim-row st-ml"><button class="btn btn-secondary btn-sm" type="button" data-sub-cancel="' + esc(sg.id) + '">Cancel</button>' +
      '<button class="btn btn-primary btn-sm" type="button" data-sub-go="' + esc(sg.id) + '" data-home="1">Add Anyway</button></span></div>';
    else if (a.mode === 'add') h = '<div class="st-conf acc"><span>Add <b class="nim-mono">' + nets + '</b> to <b>' + esc(a.site) + '</b>? Devices on it are named ' + esc(a.site) + ' from now on. This saves the site in ServiceNow, like Edit on the Sites table.</span>' +
      '<span class="nim-row st-ml"><button class="btn btn-secondary btn-sm" type="button" data-sub-cancel="' + esc(sg.id) + '">Cancel</button><button class="btn btn-primary btn-sm" type="button" data-sub-go="' + esc(sg.id) + '">Add to ' + esc(a.site) + '</button></span></div>';
    else if (a.mode === 'pick') {
      var codes = (sg.alternatives || []).slice();
      (SITES || []).filter(function (s) { return s.active; }).forEach(function (s) { if (codes.indexOf(s.code) < 0) codes.push(s.code); });
      h = '<div class="st-conf acc"><label class="nim-lbl" for="subPick_' + esc(sg.id) + '">Add ' + nets + ' to</label><select class="nim-in st-auto" id="subPick_' + esc(sg.id) + '">' +
        codes.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + ((sg.alternatives || []).indexOf(c) > -1 ? ', also likely' : '') + '</option>'; }).join('') + '</select>' +
        '<span class="nim-row st-ml"><button class="btn btn-secondary btn-sm" type="button" data-sub-cancel="' + esc(sg.id) + '">Cancel</button><button class="btn btn-primary btn-sm" type="button" data-sub-go="' + esc(sg.id) + '">Add to Site</button></span></div>';
    } else if (a.mode === 'create') h = '<div class="st-conf acc st-col"><span>Create site <b>' + esc(a.site) + '</b> with <b class="nim-mono">' + nets + '</b>? Devices on it are named ' + esc(a.site) + ' from now on.</span>' +
      '<div class="st-egrid st-g2"><div><label class="nim-lbl" for="subName_' + esc(sg.id) + '">Name</label><input class="nim-in" id="subName_' + esc(sg.id) + '" maxlength="100" autocomplete="off"/></div>' +
      '<div><label class="nim-lbl" for="subTz_' + esc(sg.id) + '">Time Zone</label><select class="nim-in" id="subTz_' + esc(sg.id) + '"><option value="">Not set: the task sequence decides</option>' + TZS.map(function (z) { return '<option value="' + esc(z) + '">' + esc(z) + '</option>'; }).join('') + '</select></div></div>' +
      '<span class="nim-row"><button class="btn btn-secondary btn-sm" type="button" data-sub-cancel="' + esc(sg.id) + '">Cancel</button><button class="btn btn-primary btn-sm" type="button" data-sub-go="' + esc(sg.id) + '">Create Site ' + esc(a.site) + '</button></span></div>';
    else if (a.mode === 'dismiss') h = '<div class="st-conf acc st-col"><div class="st-egrid st-g2"><div><label class="nim-lbl" for="subWhy_' + esc(sg.id) + '">Reason</label><select class="nim-in" id="subWhy_' + esc(sg.id) + '">' +
      [['not_office', 'Not an office network'], ['home', 'A home network'], ['vpn', 'A VPN or remote access network'], ['lab', 'A lab or test network'], ['later', 'Not now, ask again in 30 days']].map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('') + '</select>' +
      '<p class="nim-hint">A lab or test network is also added to Networks Never Suggested.</p></div>' +
      '<div><label class="nim-lbl" for="subNote_' + esc(sg.id) + '">Note (Optional)</label><input class="nim-in" id="subNote_' + esc(sg.id) + '" maxlength="200" autocomplete="off"/></div></div>' +
      '<span class="nim-row"><button class="btn btn-secondary btn-sm" type="button" data-sub-cancel="' + esc(sg.id) + '">Cancel</button><button class="btn btn-primary btn-sm" type="button" data-sub-go="' + esc(sg.id) + '">Dismiss ' + nets + '</button></span></div>';
    return '<div class="st-actp">' + err + h + '</div>';
  }
  function subRow(sg) {
    var open = !!SUB_OPEN[sg.id], site = sg.site, a = SUB_ACT[sg.id], gws = [], fs = subFirst(sg);
    sg.subnets.forEach(function (x) { (x.gateways || []).forEach(function (g) { if (gws.indexOf(g) < 0) gws.push(g); }); });
    var ev = '<div class="st-ev"' + (open ? '' : ' hidden') + '>' +
      (sg.reasons && sg.reasons.length ? '<b>Why</b><span>' + esc(sg.reasons.join(' ')) + '</span>' : '') +
      (sg.warnings && sg.warnings.length ? '<b>Careful</b><span class="st-warntx">' + esc(sg.warnings.join(' ')) + '</span>' : '') +
      (sg.notes && sg.notes.length ? '<b>Notes</b><span>' + esc(sg.notes.join(' ')) + '</span>' : '') +
      (sg.egressHint ? '<b>Internet</b><span>' + esc(sg.egressHint) + '</span>' : '') +
      (gws.length ? '<b>Gateways</b><span class="nim-mono">' + esc(gws.join(', ')) + '</span>' : '') +
      (sg.alternatives && sg.alternatives.length ? '<b>Also Likely</b><span>' + esc(sg.alternatives.join(', ')) + '</span>' : '') +
      (sg.jobs && sg.jobs.length ? '<b>Jobs</b><span>' + sg.jobs.map(function (j) { return '<span class="nim-mono">' + esc(j.number) + '</span> ' + esc(j.serial + (j.siteCode ? ', named ' + j.siteCode : '') + (j.day ? ', ' + j.day : '')); }).join('<br>') +
        (sg.jobCount > sg.jobs.length ? '<br>and ' + (sg.jobCount - sg.jobs.length) + ' more' : '') + '</span>' : '') + '</div>';
    return '<div class="st-drow"><div><div class="st-nb">' + esc(subNets(sg).map(net24).join(', ')) + '</div>' + subLevel(sg) + '</div>' +
      '<div><div class="st-facts"><span><b>' + sg.devices + '</b> ' + (sg.devices === 1 ? 'device' : 'devices') + '</span><span><b>' + sg.companyDevices + '</b> with the company DNS suffix</span><span><b>' + sg.jobCount + '</b> ' + (sg.jobCount === 1 ? 'job' : 'jobs') + '</span>' +
      (fs ? '<span>First seen <b>' + esc(shortDay(fs)) + '</b></span>' : '') + (sg.lastSeen ? '<span>Last seen <b>' + esc(When(sg.lastSeen)) + '</b></span>' : '') + '</div>' +
      '<p class="st-why">' + (site ? 'Suggested: <b class="st-acctx">' + esc(site.code) + '</b>' + (site.exists ? (site.active ? '' : ' (turned off)') : ' (a new site)') + '. ' + esc(site.why || '') : 'No site to suggest yet.') +
      ' <button class="st-lnk" type="button" data-sub-ev="' + esc(sg.id) + '" aria-expanded="' + open + '">' + (open ? 'Hide Evidence' : 'Show Evidence') + '</button></p></div>' +
      (a ? '<div></div>' + subAct(sg) : subAct(sg)) + ev + '</div>';
  }
  function subInner() {
    if (SUB === null) return '<div class="st-bd"><div class="st-skel st-w80"></div><div class="st-skel st-w60 st-mt"></div><p class="nim-hint st-mt">Reading ' + (eff('nimbus.subnets.lookback_days') || 90) + ' days of imaging jobs...</p></div>';
    if (SUB.error) return '<div class="st-bd"><div class="nim-msg err st-m0">' + esc(SUB.error) + ' <button class="btn btn-secondary btn-sm" type="button" id="subCheck">Try Again</button></div></div>';
    var rec = (SUB.suggestions || []).filter(function (x) { return x.level === 'recommended'; }), wat = (SUB.suggestions || []).filter(function (x) { return x.level !== 'recommended'; }), rv = SUB.reviews || [];
    var h = SUB_DONE.map(function (d, i) {
      return '<div class="st-drow st-one"><div class="nim-msg ok st-m0">' + esc(d.text) + (d.undo ? ' <button class="st-lnk" type="button" data-sub-undo="' + i + '">Undo</button>' : '') + '</div></div>';
    }).join('');
    if (!SUB.domainSet) h += '<div class="st-bd st-pb0"><div class="nim-msg warn st-m0">Set the company domain under Connections, Domain Join, so Nimbus can tell office networks from home networks.</div></div>';
    if (rec.length) h += '<div class="st-dsub">Recommended (' + rec.length + ')</div>' + rec.map(subRow).join('');
    if (wat.length) h += '<div class="st-dsub">Watching (' + wat.length + ')</div>' + wat.map(subRow).join('');
    if (rv.length) h += '<div class="st-dsub">On a Site, Worth a Look (' + rv.length + ')</div>' + rv.map(function (r) {
      var site = (SITES || []).filter(function (s) { return s.code === r.site; })[0];
      return '<div class="st-drow"><div><div class="st-nb">' + esc(net24(r.subnet)) + '</div>' + pill('warn', r.kind === 'public' ? 'Public Range' : r.kind === 'home' ? 'Home Router Range' : r.kind === 'bench' ? 'Imaging Bench' : 'Check It') + '</div>' +
        '<div><p class="st-why st-m0">' + esc(r.text) + '</p></div><div class="st-acts">' + (site ? '<button class="btn btn-secondary btn-sm" type="button" data-sub-site="' + esc(site.id) + '">Edit ' + esc(r.site) + '</button>' : '') + '</div></div>';
    }).join('');
    if (!rec.length && !wat.length && !rv.length) h += '<div class="st-empty"><span class="ok">&#10003;</span><b>Every network devices used is on a site</b><span>Nimbus read the real imaging jobs of the last ' + (SUB.days || 90) + ' days.</span></div>';
    else if (!rec.length && !wat.length) h += '<div class="st-bd st-faint">No network outside the sites needs a decision.</div>';
    if (SUB_SHOWDIS) h += '<div class="st-dsub">Dismissed (' + (SUB.dismissed || []).length + ')</div>' + ((SUB.dismissed || []).length ? '<div class="st-tw"><table class="data-table st-stk"><thead><tr><th>Network</th><th>Reason</th><th>Dismissed By</th><th>Until</th><th><span class="st-sr">Actions</span></th></tr></thead><tbody>' +
      SUB.dismissed.map(function (d) {
        return '<tr><td data-l="Network"><span class="st-net">' + esc(net24(d.subnet)) + '</span></td><td data-l="Reason">' + esc(d.reasonText || d.reason) + (d.note ? '<div class="nim-small">' + esc(d.note) + '</div>' : '') + '</td>' +
          '<td data-l="Dismissed By">' + esc((d.by || 'An admin') + (d.at ? ', ' + when(d.at) : '')) + '</td><td data-l="Until">' + esc(d.until ? day(d.until) : 'Always') + '</td>' +
          '<td class="st-r"><button class="btn btn-secondary btn-sm" type="button" data-sub-restore="' + esc(d.subnet) + '">Restore</button></td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="st-bd st-faint">Nothing is dismissed.</div>');
    return h;
  }
  function subFoot() {
    if (!SUB || SUB.error) return '';
    var c = SUB.counts || {};
    return '<span>' + plural(c.dismissed || 0, 'network dismissed', 'networks dismissed') + '. <button class="st-lnk" type="button" id="subShowDis">' + (SUB_SHOWDIS ? 'Hide Dismissed' : 'Show Dismissed') + '</button></span>' +
      '<span>' + plural(c.ignored || 0, 'network is', 'networks are') + ' never suggested. <button class="st-lnk" type="button" data-jump-card="subnets">Edit the List</button></span>';
  }
  function subnetsCard() {
    return card('subnets-sug', 'Suggested Subnets', subSub(), '<div id="subBody">' + subInner() + '</div>', { raw: 1, cls: 'st-disc', name: 'Suggested Subnets',
      rawTitle: 'Suggested Subnets <span class="st-ct" id="subCt"' + (subCount() ? '' : ' hidden') + '>' + subCount() + '</span>',
      act: '<button class="btn btn-secondary btn-sm" type="button" id="subCheck">Check Now</button><button class="st-ib" type="button" id="subInfo" aria-label="How Suggested Subnets works">i</button>',
      foot: '<div id="subFoot" class="st-w100 st-between nim-row">' + subFoot() + '</div>' });
  }
  function subDo(sg, extra) {
    var a = SUB_ACT[sg.id], nets = subNets(sg), body, label2;
    if (a.mode === 'dismiss') {
      var why = $('subWhy_' + sg.id).value, nt = trim($('subNote_' + sg.id).value), p = Promise.resolve({ status: 200 });
      nets.forEach(function (n) { p = p.then(function (r) { return r.status !== 200 ? r : api('POST', '/admin/subnets/dismiss', { subnet: n, reason: why, note: nt }); }); });
      return p.then(function (r) {
        if (r.status !== 200) return r;
        SUB_DONE.unshift({ text: 'Dismissed ' + nets.map(net24).join(', ') + ': ' + ((r.json && r.json.dismissed && r.json.dismissed.reasonText) || 'not suggested again') + '.', undo: nets });
        return r;
      });
    }
    if (a.mode === 'pick') a.site = $('subPick_' + sg.id).value;
    body = { subnets: nets, site: a.site };
    if (a.mode === 'create') body.create = { name: trim($('subName_' + sg.id).value), timeZone: $('subTz_' + sg.id).value };
    if (extra) body.confirmHome = true;
    label2 = a.mode === 'create' ? 'Created site ' + a.site + ' with ' : 'Added ';
    return api('POST', '/admin/subnets/add', body).then(function (r) {
      if (r.status === 200) SUB_DONE.unshift({ text: label2 + nets.map(net24).join(', ') + (a.mode === 'create' ? '' : ' to ' + a.site) + '. Devices on it are named ' + a.site + ' from now on. To take it out, edit the site.' });
      return r;
    });
  }
  function subClick(t) {
    var id;
    if (t.id === 'subCheck') { loadSubnets(t); return true; }
    if (t.id === 'sitesRetry') { SITES = null; SITES_ERR = ''; drawSites(); loadSites(); return true; }
    if (t.id === 'subShowDis') { SUB_SHOWDIS = !SUB_SHOWDIS; drawSubnets(); return true; }
    if (t.id === 'subInfo') {
      ask('How Suggested Subnets Works', '<span class="st-block">Nimbus reads the real imaging jobs of the last ' + esc(eff('nimbus.subnets.lookback_days') || 90) + ' days (never lab serials, virtual machines or Enrollment Repairs) and groups each device\'s network by /24 where no site matched.</span>' +
        '<span class="st-block"><b>High Confidence:</b> at least ' + esc(eff('nimbus.subnets.min_devices') || 2) + ' devices got the company DNS suffix there, or one did on a network next to a site subnet. A domain controller answer adds to it. <b>Watching:</b> seen, but not enough yet.</span>' +
        '<span class="st-block">Add to Site and Create Site save the site in ServiceNow, like the Sites table. Dismiss keeps a network off this list; Restore brings it back.</span>', [['Got It', null, 'pri']]);
      return true;
    }
    if ((id = t.getAttribute('data-sub-ev'))) { SUB_OPEN[id] = !SUB_OPEN[id]; drawSubnets(); return true; }
    if ((id = t.getAttribute('data-sub-add'))) { var s1 = subById(id); SUB_ACT[id] = { mode: 'add', site: s1.site.code }; drawSubnets(); return true; }
    if ((id = t.getAttribute('data-sub-create'))) { var s2 = subById(id); SUB_ACT[id] = { mode: 'create', site: s2.site.code }; drawSubnets(); if ($('subName_' + id)) $('subName_' + id).focus(); return true; }
    if ((id = t.getAttribute('data-sub-pick'))) { SUB_ACT[id] = { mode: 'pick' }; drawSubnets(); return true; }
    if ((id = t.getAttribute('data-sub-dis'))) { SUB_ACT[id] = { mode: 'dismiss' }; drawSubnets(); return true; }
    if ((id = t.getAttribute('data-sub-cancel'))) { delete SUB_ACT[id]; drawSubnets(); return true; }
    if ((id = t.getAttribute('data-sub-go'))) {
      var sg = subById(id), a = SUB_ACT[id];
      if (!sg || !a || busy) return true;
      var home = !!t.getAttribute('data-home');
      if (home) a.mode = a.homeMode || a.mode;
      if (a.mode === 'pick' && $('subPick_' + id)) { a.site = $('subPick_' + id).value; a.mode = 'add'; }
      if (a.mode === 'create' && $('subName_' + id)) { a.cname = trim($('subName_' + id).value); a.ctz = $('subTz_' + id).value; }
      run(t, 'Saving...', function () {
        if (home && a.mode === 'create') { var b2 = { subnets: subNets(sg), site: a.site, create: { name: a.cname || '', timeZone: a.ctz || '' }, confirmHome: true }; return api('POST', '/admin/subnets/add', b2).then(function (r) { if (r.status === 200) SUB_DONE.unshift({ text: 'Created site ' + a.site + ' with ' + subNets(sg).map(net24).join(', ') + '.' }); return r; }); }
        return subDo(sg, home);
      }, function () {
        delete SUB_ACT[id];
        say('subnets-sug', 'ok', 'Saved just now');
        loadSites();
        loadSubnets();
      }, function (r) {
        if (r.code === 'home_range') { a.home = r.error; a.homeMode = a.mode; } else { a.err = r.error || 'That did not work.'; a.home = ''; }
        drawSubnets();
      });
      return true;
    }
    if ((id = t.getAttribute('data-sub-undo'))) {
      var d = SUB_DONE[+id];
      if (!d || !d.undo) return true;
      var p = Promise.resolve({ status: 200 });
      d.undo.forEach(function (n) { p = p.then(function (r) { return r.status !== 200 ? r : api('POST', '/admin/subnets/restore', { subnet: n }); }); });
      run(t, 'Restoring...', function () { return p; }, function () { SUB_DONE.splice(+id, 1); loadSubnets(); });
      return true;
    }
    if ((id = t.getAttribute('data-sub-restore'))) {
      var net = id;
      run(t, 'Restoring...', function () { return api('POST', '/admin/subnets/restore', { subnet: net }); }, function () { say('subnets-sug', 'ok', 'Restored ' + net24(net) + '.'); loadSubnets(); });
      return true;
    }
    if ((id = t.getAttribute('data-sub-site'))) {
      var f = (SITES || []).filter(function (x) { return x.id === id; })[0];
      if (f) { SITE_EDIT = JSON.parse(JSON.stringify(f)); SITE_DEL = false; FILT = 'all'; SQS = ''; drawSites(); var c = document.querySelector('#setBody [data-card="sites"]'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      return true;
    }
    return false;
  }

  // ---------- How devices are named ----------
  function namingSteps() {
    var noLoc = SITES && SITES.length && !SITES.some(function (s) { return s.location; }), n = subCount();
    return '<li><b>The site the technician picks</b> on Image a Device or on the device.</li>' +
      '<li><b>The new owner\'s location</b>, when a site is mapped to it.' + (noLoc ? ' <span class="st-gap">Off: no site has an owner location</span>' : '') + '</li>' +
      '<li><b>At an office:</b> the office network (the subnets of each site), then the device\'s last known name.' + (n ? ' <button type="button" class="st-lnk st-gaplnk" data-jump-card="subnets-sug">' + plural(n, 'network is', 'networks are') + ' on no site</button>' : '') + '</li>' +
      '<li><b>Away from an office, or not booted yet:</b> the device\'s last known name, then its network.</li>' +
      '<li><b>Otherwise</b> the technician picks the site before Start.</li>';
  }
  function namingCard() {
    return card('naming', 'How Devices Are Named', 'The rule from SCCM\'s naming script, run in ServiceNow.',
      '<div class="st-rule nim-mono">SITE-L1234567890</div><p class="nim-hint">The site code, then L for a laptop, D for a desktop or T for a tablet, then the last 10 characters of the serial. Only the site part can change.</p>' +
      '<div class="nim-lbl st-mt">Where the Site Comes From, in Order</div><ol class="set-order" id="ntSteps">' + namingSteps() + '</ol>' +
      '<p class="nim-hint">The last known name is the device\'s name in IntuneSync (the CMDB), or the name an earlier Nimbus job gave it. It counts when it starts with a site code, like NYC-L5CG1234567.</p>' +
      '<div class="st-test"><div class="nim-lbl">Test a Serial</div><div class="set-test-row">' +
      '<input class="nim-in nim-mono" id="ntSerial" autocomplete="off" spellcheck="false" placeholder="Serial number" aria-label="Serial number"/>' +
      '<select class="nim-in" id="ntChassis" aria-label="Type of device"><option value="L">Laptop</option><option value="D">Desktop</option><option value="T">Tablet</option></select>' +
      '<input class="nim-in nim-mono" id="ntIp" autocomplete="off" spellcheck="false" placeholder="Network address (optional)" aria-label="Network address"/>' +
      '<select class="nim-in" id="ntOffice" aria-label="Where the device is"><option value="">Office: Not Known</option><option value="1">At an Office</option><option value="0">Away From an Office</option></select>' +
      '<button class="btn btn-secondary btn-sm" type="button" id="ntGo">Test</button></div><div id="ntOut">' + nameTestOut() + '</div>' +
      '<p class="nim-hint st-mt">Shows the name for a device with no new owner. Nothing is saved.</p></div>');
  }
  function nameTestOut() {
    var r = NAMETEST;
    if (!r) return '';
    var ip = String(r.ip || ''), p = ip.split('.'), sug = null;
    if (p.length === 4 && SUB && SUB.suggestions) {
      var n24 = p[0] + '.' + p[1] + '.' + p[2] + '.0';
      sug = SUB.suggestions.filter(function (x) { return subNets(x).indexOf(n24) > -1; })[0] || null;
    }
    return '<div class="set-test-out"><div class="nim-mono set-test-name">' + esc(r.name) + '</div><p class="nim-hint st-mt6">' +
      (r.site ? 'The site ' + esc(r.site) + ' comes from ' + esc(r.siteFrom) + '.' : 'No site found, so the technician picks it before Start.') +
      (r.lastName ? ' Last known name: ' + esc(r.lastName) + ', from ' + esc(r.lastFrom) + '.' : ' No last known name.') +
      (r.inUse ? ' This name is already used in ' + esc(r.inUse) + '.' : '') +
      (sug ? ' This network is on no site yet and is in Suggested Subnets. <button type="button" class="st-lnk" data-jump-card="subnets-sug">Review It</button>' : '') + '</p></div>';
  }
  function networksCard() {
    var s = setting('nimbus.hello.assigned_sources');
    return setCard('office', { before: '<div class="nim-msg info st-m0 st-mb">A device knows it is at an office from its own network: the domain\'s DNS suffix with a domain controller answering, or a site subnet from the Sites table, which also picks the site. Office network addresses are optional. They are the public addresses your offices reach the internet from.</div>',
      extra: (s && !s.value ? (S && S.learnedSources && S.learnedSources.on && (S.learnedSources.list || []).length
        ? '<div class="nim-msg info st-m0 st-mt">None typed. The addresses learned from imaging below are in use, so you only need to type an office address that imaging has not proved yet.</div>'
        : '<div class="nim-msg info st-m0 st-mt">None set. That is fine while every office has a domain controller. Add the busiest office addresses so a crowded site is not slowed by the per-address code limit.</div>') : '') + learnedBlock() });
  }
  // (70) Learned From Imaging: the office addresses real jobs proved, each with its proof and Remove (it stays removed).
  function learnedBlock() {
    var L = S && S.learnedSources;
    if (!L) return '';
    var list = L.list || [], rule = L.rule || { jobs: 5, devices: 2, days: 90 };
    var h = '<div class="st-dsub">Learned From Imaging (' + list.length + ')</div>';
    if (!L.on) h += '<div class="st-bd st-faint">Learning is off, so only the addresses typed above count.</div>';
    else if (!list.length) h += '<div class="st-bd st-faint">None yet. An address is learned after ' + rule.jobs + ' real jobs started by technicians reach Ready from it on ' + rule.devices + ' or more devices in ' + rule.days + ' days.</div>';
    else h += '<div class="st-tw"><table class="data-table st-stk"><thead><tr><th>Address</th><th>Proof</th><th>Seen</th><th></th></tr></thead><tbody>' + list.map(function (x) {
      return '<tr><td data-l="Address"><span class="st-net">' + esc(x.ip) + '</span></td><td data-l="Proof">' + esc(plural(x.n, 'job', 'jobs') + ' on ' + plural(x.d, 'device', 'devices')) +
        '<div class="nim-small">' + esc((x.jobs || []).join(', ')) + '</div></td><td data-l="Seen">' + esc(day(x.first + 'T12:00:00Z') + ' to ' + day(x.last + 'T12:00:00Z')) + '<div class="nim-small">' + esc('Learned ' + when(x.at)) + '</div></td>' +
        '<td class="st-r"><button class="btn btn-secondary btn-sm" type="button" data-learn-rm="' + esc(x.ip) + '">Remove</button></td></tr>';
    }).join('') + '</tbody></table></div>';
    var rm = L.removed || [];
    if (rm.length) h += '<div class="nim-small st-mt">' + esc('Removed and never learned again: ' + rm.map(function (r) { return r.ip + ' (' + (r.by || 'an admin') + (r.at ? ', ' + day(r.at) : '') + ')'; }).join(', ') + '. Type one above to trust it again.') + '</div>';
    return '<div id="stLearned">' + h + '</div>';
  }
  function learnClick(t) {
    var ip = t.getAttribute('data-learn-rm');
    if (!ip) return false;
    ask('Remove ' + ip + '?', '<span class="st-block">Assigned devices will no longer start their jobs by themselves from this address. Nimbus will not learn it again; type it in Office Network Addresses to trust it later.</span>', [
      ['Cancel', null], ['Remove', function () {
        run(t, 'Removing...', function () { return api('POST', '/admin/sources/learned/remove', { address: ip }); }, function (j) {
          if (j.learnedSources) S.learnedSources = j.learnedSources;
          if ($('stLearned')) $('stLearned').outerHTML = learnedBlock();
          say('office', 'ok', 'Removed ' + ip + '. It stays removed.');
        });
      }, 'dng']]);
    return true;
  }
  function sNaming() {
    return secH('Sites and Naming', 'Sites pick the first part of every device name. Nimbus watches where devices image and suggests what to add.') +
      subnetsCard() + sitesCard() + '<div class="st-pair">' + networksCard() + namingCard() + '</div>' + setCard('subnets', { name: 'Suggested Subnets Rules' });
  }

  // ---------- Device Screens, with a live preview ----------
  var PV = 'img';
  function screenCard(sc) {
    var rows = [];
    for (var i = 0; i < sc.names.length; i++) { var v = byName(S.variables, sc.names[i]); if (v) rows.push(row('variable', v)); }
    return rows.length ? card(sc.id, sc.title, '', rows.join('')) : '';
  }
  function sSplash() {
    var known = {}, extra = [];
    for (var i = 0; i < SCREENS.length; i++) for (var j = 0; j < SCREENS[i].names.length; j++) known[SCREENS[i].names[j]] = true;
    for (var k = 0; k < S.variables.length; k++) if (!known[S.variables[k].name]) extra.push(S.variables[k].name);
    var cards = SCREENS.map(screenCard);
    if (extra.length) cards.push(screenCard({ id: 'scr-other', title: 'Other Device Values', names: extra }));
    return secH('Device Screens', 'What devices show while they image. Every device gets these; empty uses the wording built into the engine. Never put anything private here.') +
      '<div class="st-pair st-pv"><div class="st-stack">' + cards.join('') + '</div><div><div class="card st-card st-sticky" data-title="Preview"><div class="st-hd"><div class="st-h3">Preview</div>' +
      '<div class="st-seg" role="group" aria-label="Preview screen">' + [['img', 'Imaging'], ['att', 'Attention'], ['ready', 'Ready']].map(function (x) { return '<button type="button" data-pv="' + x[0] + '" aria-pressed="' + (PV === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="st-bd"><div class="st-dev" id="stDev"></div><p class="nim-hint st-mt">Updates as you type. The step, progress and time are examples; empty fields show the engine\'s own wording on the device.</p></div></div></div></div>';
  }
  function scrVal(n) {
    var r = document.querySelector('#setBody .st-row[data-kind="variable"][data-name="' + n + '"]'), el = r ? $(r.getAttribute('data-id')) : null;
    return el ? valOf(el) : '';
  }
  function devPv() {
    var el = $('stDev');
    if (!el) return;
    var v = function (n, d) { var x = scrVal(n); return x ? esc(x) : '<span class="st-faint">' + esc(d) + '</span>'; }, co = '<div class="co">' + (scrVal('NimbusCompanyName') ? esc(scrVal('NimbusCompanyName')) + ', ' : '') + 'Nimbus</div>';
    if (PV === 'att') el.innerHTML = co + '<div class="big st-badtx">' + v('NimbusAttentionNotice', 'The engine\'s Needs Attention message') + '</div><div class="st-faint">Step 14 of 31, Apply Drivers. Tried ' + esc(scrVal('NimbusAutoRetries') || '2') + ' more times by itself.</div><div class="low">' + v('NimbusSupportText', 'No support contact') + '</div>';
    else if (PV === 'ready') el.innerHTML = co + '<div class="big st-oktx">' + v('NimbusReadyNotice', 'The engine\'s Ready message') + '</div><div class="st-faint">' + v('NimbusGateNote', 'The engine\'s ready check note') + '</div><div class="low st-faint">Restarting in ' + esc(scrVal('NimbusReadyCountdownSeconds') || '10') + ' seconds</div>';
    else el.innerHTML = co + '<div class="big">' + v('NimbusNotice', 'The engine\'s imaging message') + '</div><div class="bar"><i></i></div><div class="st-faint">Step 19 of 31, Install Apps. About 14 minutes left.</div><div class="low">' + v('NimbusNextNote', 'The engine\'s What Happens Next note') + '</div>';
  }

  // ---------- Alerts, Costs, Advanced ----------
  function sAlerts() {
    return secH('Alerts', 'Who hears about problems. Problems also show on Status and the Overview.') + setCard('alerts');
  }
  function calc() {
    var el = $('saveCalc');
    if (!el) return;
    var v = function (n) { var r = document.querySelector('#setBody .st-row[data-name="' + n + '"]'), x = r ? valOf($(r.getAttribute('data-id'))) : ''; return x === '' ? +(eff(n) || 0) : +x; };
    var m = v('nimbus.savings.old_minutes') - v('nimbus.savings.nimbus_minutes'), usd = m / 60 * v('nimbus.savings.tech_rate') - v('nimbus.savings.tool_cost');
    el.innerHTML = isNaN(usd) ? 'Fill in whole numbers to see the savings per device.' : 'With these figures each device saves <b>' + m + ' minutes</b> of hands-on time, about <b>$' + usd.toFixed(2) + '</b>. Insights multiplies it by the devices imaged.';
  }
  function sCosts() {
    return secH('Costs', 'Prices and times behind the cost and savings figures on Insights.') +
      '<div class="st-pair">' + setCard('prices') + setCard('savings', { extra: '<div id="saveCalc" class="nim-msg ok st-m0 st-mt"></div>' }) + '</div>';
  }
  var ENG = null;
  function loadEngines() {
    api('GET', '/media').then(function (r) {
      var rows = r.status === 200 && r.json && r.json.rows ? r.json.rows : [];
      ENG = rows.filter(function (x) { return x.type === 'engine' && (x.state === 'current' || x.state === 'available'); }).slice(0, 15);
      if (ENG.length && S) render();
    });
  }
  function otherCard() {
    var known = {}, rows = [];
    for (var g = 0; g < GROUPS.length; g++) for (var i = 0; i < GROUPS[g].names.length; i++) known[GROUPS[g].names[i]] = true;
    for (var j = 0; j < S.settings.length; j++) if (!known[S.settings[j].name]) rows.push(row('setting', S.settings[j]));
    if (!rows.length) return card('other', 'Other Settings', '', '<div class="st-empty"><span class="ok">&#10003;</span><span>Every setting on this instance is described on this page.</span></div>', { raw: 1 });
    return '<div class="card st-card st-fold" data-card="other" data-title="Other Settings"><details class="st-more"><summary>Other Settings <span class="st-faint">' + plural(rows.length, 'setting', 'settings') + ' this page does not describe yet</span><span class="st-utag" hidden>Unsaved</span><span class="st-cmsg"></span></summary><div class="st-bd st-bd0">' + rows.join('') + '</div></details></div>';
  }
  function sAdvanced() {
    var dev = /dev/i.test(S.instance || '');
    return secH('Advanced', 'Rarely changed. Groups fold away until you need them.') + setCard('features') +
      '<div class="st-pair">' + setCard('lab', { extra: '<div class="nim-msg info st-m0 st-mt">' + (dev ? 'This is a development instance, so lab is expected here. On TEST or Prod this lets lab sequences reach real devices.' : 'Keep this off on TEST and Prod. Lab sequences are for the development lab.') + '</div>' }) +
      setCard('engine', { extra: '<p class="nim-hint st-mt">Running jobs keep their version. A task sequence version can also pin its own.</p>' }) + '</div>' +
      moveCard() + fold('limits') + fold('links') + fold('bootmedia') + fold('freeze') + otherCard();
  }

  // ---------- page frame: sections, side list, status line, search ----------
  var TAB = 'server', SQ = '';
  var ALIAS = { connections: 'server', start: 'devices', screens: 'splash', adv: 'advanced', features: 'advanced', prices: 'costs', costs: 'costs', alerts: 'alerts', subnets: 'naming', sites: 'naming' };
  try {
    var hashTab = String(window.location.hash || '').replace('#', '');
    hashTab = ALIAS[hashTab] || hashTab;
    var savedTab = hashTab || window.localStorage.getItem('nimSettingsTab') || '';
    if (SECNAME[savedTab]) TAB = savedTab;
  } catch (e) { TAB = 'server'; }
  function render(o) {
    if (!S) return;
    var keep = keepEdits(o && o.drop), B = { server: sServer, naming: sNaming, secrets: sSecrets, devices: sDevices, menu: sMenu, splash: sSplash, access: sAccess, alerts: sAlerts, costs: sCosts, advanced: sAdvanced };
    SEQ = 0;
    $('setBody').innerHTML = ORDER.map(function (k) { return '<section class="st-sec" data-sec="' + k + '"' + (k === TAB ? '' : ' hidden') + ' aria-label="' + esc(SECNAME[k]) + '">' + B[k]() + '</section>'; }).join('') +
      '<section class="st-sec" data-sec="results" hidden aria-label="Search results"></section>';
    restoreEdits(keep);
    $('setStatus').hidden = false;
    pills(); status(); nav(); bar(); chgCount(); applyChg(); devPv(); calc(); applyFlash();
    if (SQ) search(SQ);
    if (openReplace && $('credValue')) $('credValue').focus();
  }
  function pills() {
    var inst = String(S.instance || ''), env = /dev/i.test(inst) ? 'Dev Instance' : /test/i.test(inst) ? 'Test Instance' : '';
    $('setPills').innerHTML = (env ? '<span class="st-pill info">' + env + '</span>' : '') + (eff('nimbus.lab.enabled') === 'true' ? ' <span class="st-pill warn"><i></i>Lab Is On</span>' : '');
  }
  function nav() {
    var el = $('setNav');
    if (!el || !S) return;
    var cts = { naming: [subCount(), ''], secrets: [missingSecrets().length, 'bad'], access: [codesAttention(), 'warn'] };
    el.innerHTML = SECS.map(function (g) {
      return '<h6>' + esc(g[0]) + '</h6>' + g[1].map(function (s) {
        var d = dirtyIn(s[0]), c = cts[s[0]], on = s[0] === TAB && !SQ;
        return '<button type="button" class="st-si' + (on ? ' on' : '') + '" data-go="' + s[0] + '"' + (on ? ' aria-current="true"' : '') + '>' + ic(s[2]) + '<span>' + esc(s[1]) + '</span>' +
          (d ? '<span class="st-ud" title="Unsaved changes"></span>' : c && c[0] ? '<span class="st-ct ' + c[1] + '">' + c[0] + '</span>' : '') + '</button>';
      }).join('');
    }).join('');
    var on = el.querySelector('.st-si.on');
    if (on && el.scrollWidth > el.clientWidth) el.scrollLeft = Math.max(0, on.offsetLeft - 8);
  }
  function stItem(sec, dot, text, more) { return '<button type="button" data-go="' + sec + '"' + (more ? ' class="st-more-st"' : '') + '><span class="st-dot ' + dot + '"></span>' + esc(text) + '</button>'; }
  function status() {
    var el = $('setStatus');
    if (!el || !S) return;
    var t = tiles(), bad = t.filter(function (x) { return x[0] === 'bad'; }), warn = t.filter(function (x) { return x[0] === 'warn'; }), h = '';
    h += bad.length ? stItem('server', 'bad', 'Connections need attention: ' + bad.map(function (x) { return x[1]; }).join(', ')) :
      warn.length ? stItem('server', 'warn', 'Connections working, check ' + warn.map(function (x) { return x[1]; }).join(', ')) : stItem('server', 'ok', 'Connections healthy');
    if (SUB && !SUB.error) h += subCount() ? stItem('naming', 'acc', plural(subCount(), 'network', 'networks') + ' to review') : stItem('naming', 'ok', 'Every network is on a site');
    var miss = missingSecrets().length;
    if (miss) h += stItem('secrets', 'bad', plural(miss, 'secret', 'secrets') + ' missing');
    var exp = setting('nimbus.ppkg.expires'), w = exp && exp.value && window.nimPkgWarn ? window.nimPkgWarn(exp.value) : null;
    if (w) h += stItem('server', w.cls === 'err' ? 'bad' : 'warn', w.days < 0 ? 'Enrollment package expired' : 'Enrollment package expires in ' + plural(w.days, 'day', 'days'));
    if (SITES && SITES.length) { var nl = SITES.filter(function (s) { return !s.location; }).length; if (nl) h += stItem('naming', 'warn', plural(nl, 'site', 'sites') + ' without an owner location', 1); }
    var ca = codesAttention();
    if (ca) h += stItem('access', 'warn', plural(ca, 'tech code expires', 'tech codes expire') + ' soon or expired', 1);
    if (eff('nimbus.lab.enabled') === 'true') h += stItem('advanced', 'warn', 'Lab is on', 1);
    el.innerHTML = h;
  }
  function show(id) {
    TAB = id;
    try { window.localStorage.setItem('nimSettingsTab', id); } catch (e) { /* remembered for this visit only */ }
    var ss = document.querySelectorAll('#setBody [data-sec]');
    for (var i = 0; i < ss.length; i++) ss[i].hidden = ss[i].getAttribute('data-sec') !== id;
    nav();
    applyChg();
    if (id === 'splash') devPv();
    var top = $('setRoot').getBoundingClientRect().top;
    if (top < 0) window.scrollBy(0, top - 8);
  }
  function go(id) {
    if (SQ) { SQ = ''; $('setQ').value = ''; search(''); }
    if (id === TAB) { show(id); return; }
    var n = dirtyIn(TAB);
    if (!n) { show(id); return; }
    ask('Leave With Unsaved Changes?', $('ubarTx').innerHTML + ' If you leave, they stay marked and Save All still saves them.',
      [['Stay', null], ['Discard and Leave', function () { discardAll(); show(id); }, 'dng'], ['Keep and Leave', function () { show(id); }], ['Save All and Leave', function () { saveAll(function () { show(id); }); }, 'pri']]);
  }
  function search(q) {
    SQ = trim(q).toLowerCase();
    var res = document.querySelector('#setBody [data-sec="results"]');
    if (!res) return;
    if (!SQ) { res.hidden = true; var cur = document.querySelector('#setBody [data-sec="' + TAB + '"]'); if (cur) cur.hidden = false; nav(); return; }
    var all = document.querySelectorAll('#setBody [data-sec]');
    for (var i = 0; i < all.length; i++) all[i].hidden = true;
    res.hidden = false;
    var rows = document.querySelectorAll('#setBody .st-row[data-q]'), hits = [];
    for (var j = 0; j < rows.length; j++) if (rows[j].getAttribute('data-q').indexOf(SQ) > -1) hits.push(rows[j]);
    res.innerHTML = secH(plural(hits.length, 'setting matches', 'settings match') + ' "' + q + '"', 'Select one to open it in its section.') +
      '<div class="card st-card st-res">' + (hits.length ? hits.map(function (r, i) {
        var sec = r.closest('[data-sec]').getAttribute('data-sec'), sk = r.querySelector('.st-sk'), nm = r.querySelector('.st-sn label') || r.querySelector('.st-sn');
        return '<a href="#' + sec + '" data-hit="' + i + '"><span><b>' + esc(nm ? nm.textContent : '') + '</b><span class="st-sk st-block">' + esc(sk ? sk.textContent : '') + '</span></span><span class="st-faint">' + esc(SECNAME[sec]) + '</span></a>';
      }).join('') : '<div class="st-empty">No setting matches. Try a technical name like <span class="nim-mono">claim</span> or a word like <span class="nim-mono">minutes</span>.</div>') + '</div>';
    res.setAttribute('data-hits', '');
    HITS = hits;
    nav();
  }
  var HITS = [];
  function openHit(i) {
    var r = HITS[i];
    if (!r) return;
    var sec = r.closest('[data-sec]').getAttribute('data-sec');
    SQ = ''; $('setQ').value = ''; search('');
    show(sec);
    var d = r.closest('details');
    if (d) d.open = true;
    setTimeout(function () { r.scrollIntoView({ block: 'center' }); r.className += ' st-flash'; setTimeout(function () { r.className = r.className.replace(/ st-flash/g, ''); }, 1700); }, 30);
  }
  function applyChg() {
    var on = $('chgTog') && $('chgTog').getAttribute('aria-pressed') === 'true', body = $('setBody');
    body.className = body.className.replace(/ st-chgonly/g, '') + (on ? ' st-chgonly' : '');
    var cards = document.querySelectorAll('#setBody [data-card]');
    for (var i = 0; i < cards.length; i++) {
      var rs = cards[i].querySelectorAll('.st-row[data-name]'), any = cards[i].querySelectorAll('.st-row.chg').length;
      cards[i].className = cards[i].className.replace(/ st-nochg/g, '') + (on && (!rs.length || !any) ? ' st-nochg' : '');
      if (on && any) openFolds(cards[i]);
    }
    // A section with nothing changed says so instead of showing only its heading.
    var secs = document.querySelectorAll('#setBody [data-sec]');
    for (var j = 0; j < secs.length; j++) {
      var sid = secs[j].getAttribute('data-sec'), msg = secs[j].querySelector('.st-nochg-msg');
      if (sid === 'results') continue;
      var none = on && !secs[j].querySelector('.st-row.chg');
      if (none && !msg) { msg = document.createElement('p'); msg.className = 'nim-hint st-nochg-msg'; msg.textContent = 'No setting in this section differs from its default. Turn off Changed From Default Only to see them all.'; secs[j].appendChild(msg); }
      if (msg) msg.hidden = !none;
    }
  }
  // An in-page dialog with several answers: [[label, fn, 'pri' or 'dng'], ...]. The text is HTML the caller escaped.
  function ask(title, html, btns) {
    var old = $('stDlg');
    if (old) old.parentNode.removeChild(old);
    var back = document.createElement('div'), before = document.activeElement;
    back.id = 'stDlg';
    back.className = 'nim-dlg-back';
    back.innerHTML = '<div class="nim-dlg st-dlg" role="dialog" aria-modal="true" aria-labelledby="stDlgT"><div class="nim-dlg-title" id="stDlgT">' + esc(title) + '</div><div class="nim-dlg-text">' + html + '</div><div class="nim-dlg-acts"></div></div>';
    var acts = back.querySelector('.nim-dlg-acts');
    function close() { document.removeEventListener('keydown', key, true); if (back.parentNode) back.parentNode.removeChild(back); try { if (before && before.focus) before.focus(); } catch (e) { /* gone */ } }
    function key(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }
    btns.forEach(function (b) {
      var x = document.createElement('button');
      x.type = 'button';
      x.className = 'btn btn-sm ' + (b[2] === 'pri' ? 'btn-primary' : b[2] === 'dng' ? 'btn-danger' : 'btn-secondary');
      x.textContent = b[0];
      x.onclick = function (e) { e.stopPropagation(); close(); if (b[1]) b[1](); };
      acts.appendChild(x);
    });
    back.addEventListener('click', function (e) { if (e.target === back) close(); e.stopPropagation(); });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(back);
    acts.lastChild.focus();
  }
  // Runs one action from a button. Errors show in the button's card (or fail decides), never in a browser box.
  function run(btn, text, promise, done, fail) {
    if (busy) return;
    busy = true;
    var old = btn ? btn.textContent : '', cid = cardOf(btn);
    if (btn) { btn.disabled = true; btn.textContent = text; }
    promise().then(function (r) {
      busy = false;
      if (btn) { btn.disabled = false; btn.textContent = old; }
      if (r.status !== 200) {
        if (fail) fail(r);
        else if (cid) say(cid, 'bad', r.error || 'That did not work.');
        else note('err', r.error || 'That did not work.');
        return;
      }
      done(r.json || {});
    });
  }
  function copyFrom(t) {
    var area = $(t.getAttribute('data-copy'));
    if (!area) return;
    area.select();
    var copied = false;
    try { copied = document.execCommand('copy'); } catch (err) { copied = false; }
    t.textContent = copied ? 'Copied' : 'Select and Copy';
    setTimeout(function () { t.textContent = 'Copy'; }, 1600);
  }

  // ---------- events ----------
  function onInput(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.getAttribute('data-rc')) { rcSearch(t); return; }
    if (t.hasAttribute('data-orig')) { touched(t); return; }
    if (t.id === 'setQ') { search(t.value); return; }
    if (t.id === 'siteQ') { SQS = t.value; if ($('sitesBody')) $('sitesBody').innerHTML = sitesRows(); return; }
    if (accessInput(t)) return;
    if (t.id !== 'siteLocQ') return;
    clearTimeout(LOC_T);
    var q = String(t.value || '');
    LOC_T = setTimeout(function () {
      if (!$('siteLocs')) return;
      if (q.replace(/\s/g, '').length < 2) { $('siteLocs').innerHTML = ''; return; }
      api('GET', '/admin/locations?q=' + encodeURIComponent(q)).then(function (r) {
        LOCS = r.status === 200 && r.json && r.json.length !== undefined ? r.json : [];
        if ($('siteLocs')) $('siteLocs').innerHTML = LOCS.length ? LOCS.map(function (l, i) { return '<button type="button" class="set-loc" data-loc="' + i + '">' + esc(l.name) + '</button>'; }).join('')
          : '<div class="nim-small">No location matches that.</div>';
      });
    }, 250);
  }
  function onChange(e) {
    var t = e.target;
    if (!t) return;
    if (t.hasAttribute && t.hasAttribute('data-orig')) { touched(t); return; }
    if (t.id === 'acRole') { accessInput(t); return; }
    if (t.id === 'bmLab') { BM_LAB = t.checked; bmDraw(); return; }
    if (t.id === 'pvSerial') { PV_LAB = t.value === 'lab'; bmDraw(); return; }
    if (t.id === 'impLocal' && IMP) { IMP.local = t.checked; previewImport({ name: IMP.name, text: JSON.stringify(IMP.data) }); return; }
    if (t.id === 'impFile' && t.files && t.files[0]) { var impf = t.files[0]; t.value = ''; IMP = null; previewImport(impf); return; }
    if (t.id === 'siteFile' && t.files && t.files[0]) { var f = t.files[0]; t.value = ''; readNamingFile(f); }
  }
  function onKey(e) {
    var t = e.target, tag = t && t.tagName;
    if (e.key === 'Enter' && t && t.id === 'gcValue') { e.preventDefault(); saveGlobal(document.querySelector('[data-gc-save]')); return; }
    if (e.key === 'Enter' && t && t.getAttribute && t.getAttribute('data-rc')) { e.preventDefault(); rcEnter(t); return; }
    if ((e.key === 'Enter' || e.key === ',') && t && t.id === 'siteNetQ') { e.preventDefault(); siteAddNet(); return; }
    if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !$('stDlg') && !$('nimDlg') && $('setQ')) { e.preventDefault(); $('setQ').focus(); }
  }
  function onClick(e) {
    var t = e.target && e.target.closest ? e.target.closest('button,a[data-hit]') : null;
    if (!t) return;
    if (t.getAttribute('data-hit') !== null && t.tagName === 'A') { e.preventDefault(); openHit(+t.getAttribute('data-hit')); return; }
    if (t.getAttribute('data-rc-id') && rcClick(t)) return;
    if (t.id === 'setReload') {
      var n = dirtyCards().length;
      if (n) { ask('Refresh and Lose Unsaved Changes?', $('ubarTx').innerHTML + ' Refresh loads every section again from ServiceNow.', [['Keep Editing', null], ['Refresh', load, 'dng']]); return; }
      load();
      return;
    }
    if (t.getAttribute('data-retry')) { load(); return; }
    if (t.getAttribute('data-go')) { go(t.getAttribute('data-go')); return; }
    if (t.getAttribute('data-jump')) { var j = $(t.getAttribute('data-jump')); if (j) j.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (t.getAttribute('data-jump-card')) { var jc = document.querySelector('#setBody [data-card="' + t.getAttribute('data-jump-card') + '"]'); if (jc) jc.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (t.id === 'chgTog') { t.setAttribute('aria-pressed', t.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'); applyChg(); return; }
    if (t.id === 'saveAll') { saveAll(); return; }
    if (t.id === 'discardAll') { ask('Discard All Unsaved Changes?', 'Every marked card goes back to its saved values.', [['Keep Editing', null], ['Discard', discardAll, 'dng']]); return; }
    if (t.getAttribute('data-pv')) { PV = t.getAttribute('data-pv'); var sg = t.parentNode.querySelectorAll('button'); for (var p = 0; p < sg.length; p++) sg[p].setAttribute('aria-pressed', sg[p] === t ? 'true' : 'false'); devPv(); return; }
    if (/st-tog/.test(t.className) && t.hasAttribute('data-orig')) {
      var cur = (t.getAttribute('data-v') || t.getAttribute('data-def')) === 'true' ? 'false' : 'true';
      if ((t.getAttribute('data-orig') || '') === '' && cur === t.getAttribute('data-def')) cur = '';
      setTog(t, cur);
      touched(t);
      return;
    }
    if (subClick(t)) return;
    if (learnClick(t)) return;
    if (bmClick(t)) return;
    if (sitesClick(t)) return;
    if (accessClick(t)) return;
    if (codesClick(t)) return;
    if (t.getAttribute('data-help')) {
      var hp = $(t.getAttribute('data-help') + '_help');
      if (hp) { hp.hidden = !hp.hidden; t.setAttribute('aria-expanded', hp.hidden ? 'false' : 'true'); }
      return;
    }
    if (t.getAttribute('data-reset')) {
      var rs = $(t.getAttribute('data-reset'));
      if (rs) { setVal(rs, ''); touched(rs); }
      return;
    }
    if (t.getAttribute('data-cred-go')) { openReplace = t.getAttribute('data-cred-go'); render(); show('secrets'); if ($('credValue')) $('credValue').focus(); return; }
    if (t.getAttribute('data-cred-open')) { var nm0 = t.getAttribute('data-cred-open'); openReplace = openReplace === nm0 ? '' : nm0; render(); return; }
    if (t.getAttribute('data-cred-cancel')) { openReplace = ''; render(); return; }
    if (t.getAttribute('data-export') || t.id === 'setExport') { exportSettings(t); return; }
    if (t.getAttribute('data-import') || t.id === 'setImport') { $('impFile').click(); return; }
    if (t.getAttribute('data-gc-save')) { saveGlobal(t); return; }
    if (t.getAttribute('data-domtest')) { domTest(t); return; }
    if (t.getAttribute('data-gc-remove')) {
      if (!nimConfirm(t, 'Remove the global tech password? It stops working at once on every device. Technicians then need their own code from My Tech Code.', { ok: 'Remove', danger: true, title: 'Remove the Global Tech Password?' })) return;
      run(t, 'Removing...', function () { return api('POST', '/admin/tech-password', { password: '' }); }, function (j) { S = j.snapshot || S; GC_OPEN = false; $('gcBox').innerHTML = gcField(); gcSay('ok', 'Global tech password removed. Technicians use their own code from My Tech Code.'); });
      return;
    }
    if (t.getAttribute('data-cred-save')) {
      var name = t.getAttribute('data-cred-save'), value = $('credValue') ? $('credValue').value : '';
      if (!value) { say('secrets', 'bad', 'Paste the new value first.'); return; }
      run(t, 'Saving...', function () { return api('POST', '/admin/credentials/' + encodeURIComponent(name), { value: value }); }, function (j) {
        openReplace = '';
        S = j.snapshot || S;
        say('secrets', 'ok', label(name) + ' saved.' + (name === S.keyCredential ? ' Run Test Azure on Connections to check it.' : ''));
        render();
      });
      if ($('credValue')) $('credValue').value = '';
      return;
    }
    if (t.id === 'setTest') {
      run(t, 'Testing...', function () { return api('POST', '/admin/azure/test'); }, function (j) {
        S = j.snapshot || S;
        say('azure', j.test && j.test.ok ? 'ok' : 'bad', j.test && j.test.ok ? 'Azure passed every check.' : 'Azure did not pass every check. See below.');
        render();
      });
      return;
    }
    if (t.id === 'setLinks') {
      var days = parseInt($('linkDays').value, 10);
      run(t, 'Making...', function () { return api('POST', '/admin/server-links', { days: days }); }, function (j) {
        shownLinks = { links: j.links || [], expiresAt: j.expiresAt };
        S = j.snapshot || S;
        say('server', 'ok', 'Server links made. Copy them into Nimbus Server Setup.');
        render();
      });
      return;
    }
    if (t.id === 'linksDone') { shownLinks = null; say('server', 'ok', 'Links hidden. They keep working until they expire.'); render(); return; }
    if (t.getAttribute('data-pin-reset')) {
      if (!nimConfirm(t, 'Cancel this technician\'s live code? They can make a new one at any time.', { ok: 'Cancel Code', title: 'Cancel the 5-Minute Code?' })) return;
      run(t, 'Cancelling...', function () { return api('POST', '/admin/pins/' + encodeURIComponent(t.getAttribute('data-pin-reset')) + '/reset'); }, function () { say('pins', 'ok', 'Code cancelled.'); loadPins(); });
      return;
    }
    if (t.getAttribute('data-copy')) copyFrom(t);
  }
  function onDrag(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-ds],[data-dg]') : null;
    if (e.type === 'dragstart') {
      if (!t) return;
      e.stopPropagation();
      DRAG = t;
      t.className += ' bm-drag';
      try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'x'); } catch (x) { /* some browsers refuse */ }
    } else if (e.type === 'dragend') { if (DRAG) DRAG.className = DRAG.className.replace(/ bm-drag/g, ''); DRAG = null; }
    else if (e.type === 'dragover') { if (DRAG && t) e.preventDefault(); }
    else if (e.type === 'drop') bmDrop(e);
  }

  function skeleton() {
    var sk = '<div class="card st-card"><div class="st-bd"><div class="st-skel st-w70"></div><div class="st-skel st-w50 st-mt"></div><div class="st-skel st-w80 st-mt"></div></div></div>';
    return '<div class="st-sec"><p class="nim-hint" role="status">Loading settings...</p>' + sk + sk + '</div>';
  }
  function load() {
    if (!D.api) { $('setBody').innerHTML = '<div class="nim-msg err">The Nimbus API is not on this instance yet.</div>'; return; }
    shownLinks = null;
    openReplace = '';
    FLASH = {};
    S = null;
    $('setStatus').hidden = true;
    $('ubar').hidden = true;
    $('setBody').innerHTML = skeleton();
    api('GET', '/admin/settings').then(function (r) {
      if (r.status !== 200 || !r.json) {
        $('setBody').innerHTML = '<div class="nim-msg err"><b>Settings could not load.</b> ' + esc(r.error || 'ServiceNow did not answer.') + ' Nothing was changed. <button class="btn btn-secondary btn-sm" type="button" data-retry="1">Try Again</button></div>';
        return;
      }
      S = r.json;
      note('', '');
      PINS = null; SITES = null; ACCESS = null; TCS = null; SUB = null;
      render();
      loadPins();
      loadSites();
      loadAccess();
      loadCodes();
      bmLoad();
      loadSubnets();
      loadEngines();
    });
  }
  function init() {
    if (window.nimInapp && window.nimInapp()) ['setExport', 'setImport'].forEach(function (id) { if ($(id)) $(id).hidden = true; });
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    ['dragstart', 'dragend', 'dragover', 'drop'].forEach(function (k) { document.addEventListener(k, onDrag); });
    load();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
