// The page styles kept out of the page markup (size limit), added where the page's own styles end; see nim_pages.js.
(function () {
  var R = [".tb-glance{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:16px}",".tb-g{padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--card)}",".tb-g .k{font-size:11.5px;color:var(--text2);font-weight:600}",".tb-g .v{font-size:13.5px;color:var(--heading);font-weight:700;margin-top:3px;overflow-wrap:anywhere}",".tb-main{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:16px;align-items:start}",".tb-main .tb-side{position:sticky;top:12px;max-height:calc(100vh - 24px);overflow-y:auto}","@media (max-width:1100px){.tb-main{grid-template-columns:minmax(0,1fr)}.tb-main .tb-side{position:static;max-height:none}}",".tb-proof{font-size:11px;font-weight:600;border-radius:10px;padding:1px 8px;white-space:nowrap}",".tb-proof.ok{color:var(--fg-green);background:var(--ok-bg)}",".tb-proof.bad{color:var(--fg-red);background:var(--err-bg)}",".tb-proof.warn{color:var(--warn-fg);background:var(--warn-bg)}",".tb-proof.no{color:var(--text2);background:var(--surface2)}",".tb-proofsum{display:flex;gap:8px;flex-wrap:wrap;align-items:center}",".tb-budget{display:flex;height:22px;border-radius:6px;overflow:hidden;border:1px solid var(--border);margin-top:12px}",".tb-budget span{display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;color:var(--card);white-space:nowrap;overflow:hidden}",".tb-run{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:6px 0;border-bottom:1px solid var(--border)}",".tb-drop{display:grid;gap:8px;margin-top:8px;padding:10px;border:1.5px dashed var(--border);border-radius:10px;background:var(--surface2);position:relative}",".tb-drop.over{border-color:var(--blue)}",".tb-finish{display:inline-block;vertical-align:middle;font-size:12px;font-weight:700;letter-spacing:.02em;padding:3px 10px;border-radius:999px;border:1px solid var(--border);margin-left:6px}",".tb-finish.en{color:var(--blue);border-color:var(--blue)}",".tb-finish.hy{color:var(--fg-amber);border-color:var(--fg-amber)}",".tb-rename{vertical-align:middle;font:inherit;font-size:12px;font-weight:600;color:var(--text2);background:transparent;border:1px solid var(--border);border-radius:6px;padding:3px 9px;margin-left:6px;cursor:pointer}",".tb-rename:hover,.tb-rename:focus-visible{color:var(--heading);border-color:var(--blue)}",".tb-brand{margin-bottom:16px}",".tb-brand-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}",".tb-brand .tb-thumb{max-height:120px;font-size:12px}",".tb-brand .card-body{padding-top:10px;padding-bottom:12px}",".tb-brand-tile{display:grid;gap:8px;align-content:start;min-width:0;position:relative}",".tb-brand-tile .k{font-size:12px;font-weight:700;color:var(--text2)}",".tb-thumb{width:100%;max-width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:6px;background:var(--card)}",".tb-none{display:flex;align-items:center;justify-content:center;color:var(--text2);font-size:12px}",".tb-dropmeta{font-size:12px;color:var(--text2)}",".tb-tabs{display:flex;gap:4px;padding:0 12px;border-bottom:1px solid var(--border);flex-wrap:wrap}",".tb-tabs .tb-tab{border:0;border-bottom:2px solid transparent;border-radius:0;background:transparent;box-shadow:none;color:var(--text);padding:11px 12px 9px;font:inherit;font-size:13px;font-weight:600;cursor:pointer;min-height:0}",".tb-tabs .tb-tab:hover{color:var(--heading)}",".tb-tabs .tb-tab.on{color:var(--heading);border-bottom-color:var(--blue)}",".tb-tabs .tb-tab:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}",".tb-pane{padding:16px 20px}",".tb-proofreg{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr) minmax(0,1fr);gap:6px;margin-top:8px}",".tb-thumb.tb-pkg{aspect-ratio:auto;height:56px;font-size:26px;display:flex;align-items:center;justify-content:center}","@media (max-width:760px){.tb-proofreg{grid-template-columns:minmax(0,1fr)}}",".tb-var{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr) auto;gap:8px;margin-bottom:8px}",".tb-json{width:100%;box-sizing:border-box;min-height:160px;font-family:Consolas,'Cascadia Mono',monospace;font-size:12px;padding:9px 11px;border:1px solid var(--border);border-radius:8px;background:var(--card);color:var(--text)}",".tb-change{display:flex;gap:9px;padding:6px 0;font-size:13px;line-height:1.5;border-bottom:1px solid var(--border)}",".tb-change:last-child{border-bottom:none}",".tb-bar{position:sticky;bottom:0;z-index:5;display:flex;gap:10px;align-items:center;justify-content:flex-end;padding:10px 16px;margin-top:16px;border:1px solid var(--border);border-radius:10px;background:var(--card)}",".tb-bar .nim-small{margin:0 auto 0 0}",".tb-bar[hidden]{display:none}",".tb-row2{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:16px;align-items:stretch;margin:12px 0 16px}",".tb-row2 .tb-what{margin:0}",".tb-what-kv{margin:10px 0 0;padding:0;display:grid;gap:6px}",".tb-what-kv div{display:flex;gap:10px;flex-wrap:wrap;min-width:0}",".tb-what-kv dt{color:var(--text2);font-weight:600;min-width:140px}",".tb-what-kv dd{margin:0;color:var(--heading);flex:1;min-width:0;overflow-wrap:anywhere}",".tb-row2 .tb-brand{margin:0}","@media (max-width:1100px){.tb-row2{grid-template-columns:minmax(0,1fr)}}",".tb-what{margin:12px 0 4px;padding:12px 14px;border:1px solid var(--border);border-radius:10px;background:var(--surface2);font-size:13px;line-height:1.55;color:var(--text)}",".tb-what b{color:var(--heading)}",".tb-what p{margin:4px 0 0}",".tb-what p.ok{color:var(--fg-green)}",".tb-what ul{margin:8px 0 0;padding-left:18px;color:var(--fg-amber)}",".tb-i{flex:none;display:block}",".tb-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}",".tb-list{display:grid;gap:14px;min-width:0}",".tb-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center}",".tb-tools .btn,.tb-dlg-f .btn,.tb-ed-f .btn,.tb-acts .btn,.tb-cond-row+div .btn{display:inline-flex;align-items:center;gap:6px}",".tb-tnote{font-size:12.5px;color:var(--text2);margin-left:auto}",".tb-tnote b{color:var(--violet-fg,var(--fg-violet))}",".tb-band{background:var(--card);border:1px solid var(--border);border-radius:12px;overflow:hidden}",".tb-band-h{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:flex-end;justify-content:space-between;padding:11px 16px;background:var(--surface2);border-bottom:1px solid var(--border)}",".tb-band-h h2{margin:0;font-size:13px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--heading)}",".tb-band-h p{margin:2px 0 0;font-size:12.5px;color:var(--text2)}",".tb-band-m{font-size:12.5px;color:var(--text2);white-space:nowrap}",".tb-row{display:grid;grid-template-columns:26px 22px minmax(0,1fr) 78px;gap:0 8px;align-items:start;padding:12px 14px 12px 6px;border-top:1px solid var(--border);background:var(--card);position:relative}",".tb-rows .tb-row:first-child{border-top:0}",".tb-row:hover{background:var(--surface2)}",".tb-row.sel{box-shadow:inset 3px 0 0 var(--blue);background:var(--surface2)}",".tb-row.dragging{z-index:5;box-shadow:var(--shadow);background:var(--surface2)}",".tb-row.flash{animation:tbflash 1.6s ease}","@keyframes tbflash{0%{background:var(--ok-bg)}100%{background:var(--card)}}","html body .tb-grip{width:26px;height:32px;display:grid;place-items:center;border:0;background:none;color:var(--text2);border-radius:6px;touch-action:none;cursor:grab;padding:0}","html body .tb-grip:hover{color:var(--heading);background:var(--surface2)}","html body .tb-grip[disabled]{cursor:default;opacity:.5;background:none}","html body .tb-grip:focus-visible,html body .tb-ibtn:focus-visible,html body .tb-ix:focus-visible{outline:2px solid var(--blue);outline-offset:2px}",".tb-num{font-size:12px;line-height:32px;color:var(--text2);text-align:right;font-variant-numeric:tabular-nums}","html body .tb-sbody{all:unset;box-sizing:border-box;display:grid;grid-template-columns:32px minmax(0,1fr);gap:12px;align-items:start;cursor:pointer;min-width:0;border-radius:8px;padding:1px 0}","html body .tb-sbody:focus-visible{outline:2px solid var(--blue);outline-offset:3px}",".tb-sico{width:30px;height:30px;flex:none;border-radius:8px;display:grid;place-items:center;background:var(--surface2);color:var(--text2);border:1px solid var(--border)}",".tb-row.sel .tb-sico{color:var(--blue)}",".tb-stext{display:grid;gap:3px;min-width:0;padding-top:1px}",".tb-sname{font-weight:600;color:var(--heading);font-size:14px;line-height:1.35;overflow-wrap:anywhere}",".tb-ssum{font-size:13px;color:var(--text);line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}",".tb-scond{display:flex;gap:6px;align-items:flex-start;font-size:12.5px;color:var(--text2)}",".tb-scond .tb-i{margin-top:2px}",".tb-tags{display:flex;flex-wrap:wrap;gap:5px;margin-top:3px}",".tb-row.off .tb-sname,.tb-row.off .tb-ssum,.tb-row.off .tb-sico,.tb-row.off .tb-scond{opacity:.55}",".tb-sright{display:flex;justify-content:flex-start;align-items:center;min-height:32px;padding-left:4px}",".tb-sright .nm-swx{min-width:22px}",".tb-tag{display:inline-flex;align-items:center;font-size:11.5px;font-weight:600;line-height:1.65;padding:0 8px;border-radius:999px;border:1px solid transparent;white-space:nowrap}",".tb-tag.def{background:var(--violet-bg,var(--surface2));color:var(--violet-fg,var(--fg-violet))}",".tb-tag.soon{background:var(--warn-bg);color:var(--warn-fg)}",".tb-tag.new{background:var(--info-bg);color:var(--info-fg)}",".tb-tag.ok{background:var(--ok-bg);color:var(--ok-fg)}",".tb-tag.mute{border-color:var(--border);color:var(--text2)}",".tb-ghost{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;padding:8px 14px 8px 66px;border-top:1px dashed var(--border);font-size:12.5px;color:var(--text2)}",".tb-ghost b{color:var(--text);font-weight:600}","html body .tb-linkbtn{background:none;border:0;padding:0;color:var(--blue);font-weight:600;font-size:12.5px;cursor:pointer}","html body .tb-linkbtn:hover{text-decoration:underline}","html body .tb-band-add{display:flex;align-items:center;gap:8px;width:100%;padding:9px 16px;border:0;border-top:1px solid var(--border);background:transparent;color:var(--blue);font-weight:600;font-size:13px;text-align:left;cursor:pointer}","html body .tb-band-add:hover{background:var(--surface2)}",".tb-dropline{position:fixed;height:3px;border-radius:2px;pointer-events:none;z-index:9500;background:var(--blue)}",".tb-dropline.bad{background:var(--fg-red)}",".tb-drophint{position:fixed;z-index:9501;pointer-events:none;max-width:340px;padding:6px 10px;border-radius:8px;font-size:12.5px;background:var(--heading);color:var(--card);box-shadow:var(--shadow)}",".tb-drophint.bad{background:var(--fg-red);color:var(--card)}",".tb-ed{display:flex;flex-direction:column;max-height:calc(100vh - 24px);min-width:0;overflow:hidden;margin-bottom:0}",".tb-ed-h{display:flex;gap:12px;align-items:flex-start;padding:14px 16px;border-bottom:1px solid var(--border)}",".tb-ed-h .tb-sico{width:36px;height:36px;color:var(--blue)}",".tb-ed-h h2{margin:2px 0 0;font-size:17px;line-height:1.3;color:var(--heading);overflow-wrap:anywhere}",".tb-eyebrow{font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:.08em;color:var(--text2)}","html body .tb-ibtn{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:8px;border:1px solid var(--border);background:transparent;color:var(--text);cursor:pointer;padding:0}","html body .tb-ibtn:hover{color:var(--heading);border-color:var(--text2)}",".tb-ed-b{overflow:auto;padding:16px;min-height:0;flex:1}",".tb-ed-sum{font-size:13.5px;color:var(--text);margin:0}",".tb-ed-f{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:12px 16px;border-top:1px solid var(--border);background:var(--surface2)}",".tb-sp{flex:1}",".tb-edmsg{flex-basis:100%;font-size:12.5px;color:var(--fg-red)}",".tb-confirm{flex-basis:100%;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}",".tb-confirm p{margin:0;flex:1 1 200px;font-size:13px;color:var(--heading);font-weight:600}",".tb-acts{display:flex;gap:8px;flex-wrap:wrap}",".tb-fs{border:0;margin:0;padding:0;min-width:0;display:grid;gap:20px}",".tb-sec{display:grid;gap:10px;min-width:0}",".tb-sec .nim-f{margin-bottom:4px}",".tb-sec-h{font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.09em;color:var(--text2);padding-bottom:6px;border-bottom:1px solid var(--border)}",".tb-ro{padding:8px 11px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);color:var(--text2);font-size:13px}",".tb-okline{display:flex;gap:6px;align-items:center;color:var(--fg-green)}",".tb-callout{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:9px;font-size:12.5px;line-height:1.5}",".tb-callout .tb-i{margin-top:1px}",".tb-callout.warn{background:var(--warn-bg);color:var(--warn-fg)}",".tb-callout.info{background:var(--info-bg);color:var(--info-fg)}",".tb-callout.def{background:var(--violet-bg,var(--surface2));color:var(--violet-fg,var(--fg-violet))}",".tb-callout p{margin:0}",".tb-callout ul{margin:4px 0 0;padding-left:18px}",".tb-callout .tb-acts{margin-top:8px}",".tb-seg{display:inline-flex;flex-wrap:wrap;border:1px solid var(--border);border-radius:8px;overflow:hidden;background:var(--card);max-width:100%}","html body .tb-seg button{border:0;background:transparent;padding:6px 12px;font-size:12.5px;font-weight:600;color:var(--text2);cursor:pointer}","html body .tb-seg button+button{border-left:1px solid var(--border)}","html body .tb-seg button[aria-pressed=\"true\"]{background:var(--info-bg);color:var(--heading)}",".tb-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--fg-red);margin-left:6px;vertical-align:middle}",".tb-opts{display:grid;gap:6px}",".tb-opt{display:flex;gap:10px;align-items:flex-start;padding:9px 12px;border:1px solid var(--border);border-radius:9px;cursor:pointer;background:var(--card)}",".tb-opt input{margin:3px 0 0}",".tb-opt b{display:block;font-weight:600;color:var(--heading);font-size:13px}",".tb-opt small{display:block;color:var(--text2);font-size:12.5px}",".tb-opt:has(input:checked){border-color:var(--blue);background:var(--surface2)}",".tb-chips{display:flex;flex-wrap:wrap;gap:6px}",".tb-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 4px 2px 10px;border-radius:999px;background:var(--surface2);border:1px solid var(--border);font-size:12.5px;color:var(--heading)}","html body .tb-chip button{width:22px;height:22px;display:grid;place-items:center;border:0;border-radius:50%;background:transparent;color:var(--text2);cursor:pointer;padding:0}","html body .tb-chip button:hover{background:var(--err-bg);color:var(--fg-red)}","html body button.tb-chip{padding:3px 11px;cursor:pointer;background:var(--surface2);border:1px solid var(--border);color:var(--text);border-radius:999px;font-size:12.5px}","html body button.tb-chip.add{border-style:dashed;background:transparent;color:var(--blue)}","html body button.tb-chip.pick[aria-pressed=\"true\"]{background:var(--info-bg);border-color:var(--blue);color:var(--heading)}",".tb-chip.add{border-style:dashed;background:transparent;color:var(--blue)}",".tb-chip.pick{color:var(--text)}",".tb-chip.pick[aria-pressed=\"true\"]{background:var(--info-bg);border-color:var(--blue);color:var(--heading)}",".tb-addrow{display:flex;gap:8px}",".tb-addrow .nim-in{flex:1}",".tb-tw{overflow-x:auto;border:1px solid var(--border);border-radius:9px}",".tb-mt{width:100%;border-collapse:collapse;font-size:12.5px}",".tb-mt th{text-align:left;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--text2);padding:7px 10px;background:var(--surface2);border-bottom:1px solid var(--border)}",".tb-mt td{padding:7px 10px;border-top:1px solid var(--border);vertical-align:middle}",".tb-mt tbody tr:first-child td{border-top:0}",".tb-dat{white-space:nowrap}","html body .tb-rowbtn{all:unset;display:grid;gap:1px;cursor:pointer;min-width:0}","html body .tb-rowbtn:focus-visible{outline:2px solid var(--blue);outline-offset:2px}","html body .tb-rowbtn b{font-family:Consolas,'Cascadia Mono',monospace;font-weight:600;color:var(--heading);font-size:12.5px;overflow-wrap:anywhere}","html body .tb-rowbtn small{color:var(--text2);overflow-wrap:anywhere}","html body .tb-rowbtn .rw{color:var(--text)}","html body .tb-mt tr.bad .tb-rowbtn b{color:var(--fg-red)}",".tb-mt tr.open td,.tb-reged td{background:var(--surface2)}",".tb-reggrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 10px}",".tb-wide{grid-column:1/-1}","html body .tb-ix{width:28px;height:28px;display:grid;place-items:center;border-radius:7px;border:1px solid transparent;background:transparent;color:var(--text2);cursor:pointer;padding:0}","html body .tb-ix:hover{color:var(--fg-red);border-color:var(--border)}",".tb-cond-row{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr) auto;gap:8px;align-items:start;padding:10px;border:1px solid var(--border);border-radius:9px}",".tb-sentence{font-size:13px;color:var(--heading);padding:8px 12px;border-radius:8px;background:var(--surface2);display:flex;gap:8px;align-items:flex-start}",".tb-sentence .tb-i{margin-top:2px;color:var(--text2)}",".tb-mini{border-radius:9px;border:1px solid var(--border);background:var(--surface2);padding:12px 14px;display:grid;gap:3px}",".tb-mini-t{font-size:10px;letter-spacing:.3em;color:var(--text2);margin-bottom:4px}",".tb-mini b{font-weight:300;font-size:17px;line-height:1.25;color:var(--heading)}",".tb-mini small{color:var(--text2);font-size:12px}",".tb-checks{list-style:none;margin:0;padding:0;display:grid;gap:7px;font-size:13px}",".tb-checks li{display:flex;gap:8px;align-items:flex-start;color:var(--text)}",".tb-checks li .tb-i{margin-top:2px;color:var(--fg-green)}",".tb-more summary{cursor:pointer;font-size:13px;font-weight:600;color:var(--blue)}",".btn.tb-danger{color:var(--fg-red)}",".btn.tb-solid-danger{background:var(--btn-dng-bg,var(--fg-red));border-color:var(--btn-dng-bg,var(--fg-red));color:var(--btn-dng-ink,var(--card))}",".tb-dlg-back{position:fixed;inset:0;z-index:9800;background:var(--overlay,rgba(0,0,0,.55));display:flex;align-items:center;justify-content:center;padding:16px}",".tb-dlg{width:min(880px,100%);max-height:100%;display:flex;flex-direction:column;background:var(--card);border:1px solid var(--border);border-radius:14px;box-shadow:0 18px 48px rgba(0,0,0,.45);overflow:hidden}",".tb-dlg.narrow{width:min(600px,100%)}",".tb-dlg-h{display:flex;gap:12px;align-items:flex-start;padding:16px 18px;border-bottom:1px solid var(--border)}",".tb-dlg-h h2{margin:0;font-size:17px;color:var(--heading)}",".tb-dlg-h p{margin:3px 0 0;font-size:13px;color:var(--text2);max-width:72ch}",".tb-dlg-b{overflow:auto;padding:16px 18px;display:grid;gap:18px;min-height:0;align-content:start}",".tb-dlg-f{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:12px 18px;border-top:1px solid var(--border);background:var(--surface2)}",".tb-cat-search{position:relative}",".tb-cat-search .tb-i{position:absolute;left:11px;top:11px;color:var(--text2)}",".tb-cat-search .nim-in{padding-left:36px}",".tb-cats{display:grid;gap:22px}",".tb-cat{display:grid;gap:10px}",".tb-cat-h{display:flex;gap:10px;align-items:center}",".tb-cat-h h3{margin:0;font-size:13px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--heading)}",".tb-cat-h p{margin:0;font-size:12.5px;color:var(--text2)}",".tb-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}",".tb-cc{box-sizing:border-box;display:grid;gap:7px;align-content:start;padding:12px 14px;border:1px solid var(--border);border-radius:10px;background:var(--card);cursor:pointer;min-width:0}",".tb-cc:hover{border-color:var(--blue)}",".tb-cc:focus-visible{outline:2px solid var(--blue);outline-offset:2px}",".tb-cc[aria-disabled=\"true\"]{cursor:not-allowed;background:var(--surface2)}",".tb-cc[aria-disabled=\"true\"]:hover{border-color:var(--border)}",".tb-cc-t{display:flex;gap:10px;align-items:center}",".tb-cc b{color:var(--heading);font-size:13.5px}",".tb-cc p{margin:0;font-size:12.5px;color:var(--text)}",".tb-cc dl{margin:0;display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 8px;font-size:12px}",".tb-cc dt{color:var(--text2)}",".tb-cc dd{margin:0;color:var(--text)}",".tb-dl{display:grid;gap:8px}",".tb-di{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;align-items:start;padding:10px 12px;border:1px solid var(--border);border-radius:10px}",".tb-di b{color:var(--heading)}",".tb-di small{color:var(--text2);margin-left:6px}",".tb-di ul{margin:4px 0 0;padding-left:18px;font-size:13px}",".tb-chg{margin:0;padding-left:18px;display:grid;gap:4px;font-size:13px}",".tb-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:24px;z-index:9900;width:max-content;max-width:min(620px,calc(100% - 32px));padding:10px 14px;border-radius:10px;background:var(--heading);color:var(--card);font-size:13px;box-shadow:var(--shadow)}",".tb-toast.bad{background:var(--fg-red);color:var(--card)}",".tb-toast[hidden]{display:none}",".tb-scrim{display:none}","@media (max-width:1100px){.tb-main.editing .tb-ed{position:fixed;top:0;right:0;bottom:0;width:min(580px,100%);max-height:none;border-radius:0;z-index:9000}.tb-main.editing .tb-scrim{display:block;position:fixed;inset:0;background:var(--overlay,rgba(0,0,0,.55));z-index:8999}}","@media (max-width:560px){.tb-row{grid-template-columns:26px minmax(0,1fr) auto;padding-left:2px;padding-right:10px}.tb-num{display:none}html body .tb-sbody{grid-template-columns:minmax(0,1fr)}.tb-sbody .tb-sico{display:none}.tb-ghost{padding-left:14px}.tb-reggrid,.tb-cond-row{grid-template-columns:minmax(0,1fr)}.tb-tnote{margin-left:0;flex-basis:100%}}","html body .nm-sw{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;gap:9px;cursor:pointer;font-size:12.5px;font-weight:600;line-height:1.2;color:var(--text2);border-radius:999px}",".nm-swt{position:relative;flex:none;display:block;box-sizing:border-box;width:36px;height:20px;border-radius:999px;background:var(--surface2);border:1px solid var(--border);transition:background .15s,border-color .15s}",".nm-swt::after{content:\"\";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--text2);transition:left .15s,background .15s}","html body .nm-sw[aria-checked=\"true\"]{color:var(--heading)}","html body .nm-sw[aria-checked=\"true\"] .nm-swt,.nm-swl input:checked + .nm-swt{background:var(--blue);border-color:var(--blue)}","html body .nm-sw[aria-checked=\"true\"] .nm-swt::after,.nm-swl input:checked + .nm-swt::after{left:18px;background:var(--on-accent,#fff)}","html body .nm-sw:focus-visible .nm-swt,.nm-swl input:focus-visible + .nm-swt{outline:2px solid var(--blue);outline-offset:2px;box-shadow:0 0 0 4px var(--focus-ring,transparent)}","html body .nm-sw:hover .nm-swt,.nm-swl:hover .nm-swt{border-color:var(--blue)}","html body .nm-sw[disabled]{cursor:not-allowed;opacity:.5}","html body .nm-sw:disabled,html body .tb-si:disabled,html body .tb-rcard:disabled,html body .tb-tgb:disabled,html body .tb-fchips button:disabled,html body .tb-seg button:disabled,html body .tb-more2:disabled{background-color:transparent;color:var(--text2)}","html body .tb-si.on:disabled,html body .tb-rcard.on:disabled,html body .tb-tgb[aria-pressed=\"true\"]:disabled,html body .tb-seg button[aria-pressed=\"true\"]:disabled{background-color:var(--info-bg);color:var(--heading)}","html body .nm-sw[aria-checked=\"true\"]:disabled{color:var(--heading)}","html body .nm-sw.lg{gap:12px;font-size:15px;font-weight:700;color:var(--heading)}","html body .nm-sw.lg .nm-swt{width:42px;height:24px}","html body .nm-sw.lg .nm-swt::after{width:18px;height:18px}","html body .nm-sw.lg[aria-checked=\"true\"] .nm-swt::after{left:20px}",".nm-swl{display:flex;gap:11px;align-items:flex-start;cursor:pointer;position:relative;margin:2px 0}",".nm-swl input{position:absolute;opacity:0;width:1px;height:1px;margin:0;pointer-events:none}",".nm-swl .nm-swt{margin-top:1px}",".nm-swl b{display:block;font-weight:600;color:var(--heading);font-size:13px}",".nm-swl small{display:block;color:var(--text2);font-size:12.5px;line-height:1.5;margin-top:1px}",".nm-swl input:disabled + .nm-swt{opacity:.5}",".tb-sqctl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:1px;margin-bottom:16px;background:var(--border);border:1px solid var(--border);border-radius:12px;overflow:hidden}",".tb-sqi{display:grid;gap:6px;align-content:start;padding:16px 20px;min-width:0;background:var(--card)}",".tb-sqw{margin:0;padding-left:54px;font-size:12.5px;line-height:1.5;color:var(--text2)}",".tb-sqs{margin:0;padding-left:54px;font-size:13px;line-height:1.45;font-weight:600}",".tb-sqs.on{color:var(--ok-fg,var(--fg-green))}",".tb-sqs.off{color:var(--warn-fg,var(--fg-amber))}","@media (max-width:760px){.tb-sqi{padding:14px 16px}}",".tb-say{padding:14px 16px;border-radius:12px;border:1px solid color-mix(in srgb,var(--blue) 38%,var(--border));background:linear-gradient(135deg,color-mix(in srgb,var(--blue) 14%,var(--card)) 0%,color-mix(in srgb,var(--violet-fg,var(--blue)) 7%,var(--card)) 100%)}",".tb-say-k{display:flex;gap:8px;align-items:center;font-size:11.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--info-fg,var(--blue))}",".tb-say-s{margin:7px 0 0;font-size:15px;line-height:1.5;font-weight:600;color:var(--heading);overflow-wrap:anywhere}",".tb-say-s.empty{color:var(--text2);font-weight:500;font-size:14px}",".tb-say-m{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}",".tb-say-m .tb-tag{gap:5px;background:color-mix(in srgb,var(--card) 75%,transparent);white-space:normal}",".tb-q{display:grid;gap:10px;min-width:0}",".tb-qh{display:flex;gap:10px;align-items:center}",".tb-qn{width:24px;height:24px;flex:none;border-radius:50%;display:grid;place-items:center;font-size:12.5px;font-weight:700;background:var(--info-bg);color:var(--info-fg,var(--blue))}",".tb-qh h3{margin:0;font-size:15.5px;font-weight:700;line-height:1.3;color:var(--heading)}",".tb-q .nim-f{margin-bottom:6px}",".tb-rcards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}","html body .tb-rcard{all:unset;box-sizing:border-box;display:grid;grid-template-columns:18px minmax(0,1fr);gap:10px;align-items:start;padding:11px 13px;border-radius:11px;border:1px solid var(--border);background:transparent;cursor:pointer;min-width:0}","html body .tb-rcard:hover{border-color:color-mix(in srgb,var(--blue) 55%,var(--border))}","html body .tb-rcard.on{border-color:var(--blue);background:color-mix(in srgb,var(--info-bg) 70%,transparent)}","html body .tb-rcard:focus-visible,.tb-rcard:has(input:focus-visible){outline:2px solid var(--blue);outline-offset:2px}",".tb-rcard input{margin:2px 0 0;width:16px;height:16px;accent-color:var(--blue)}",".tb-dotc{width:16px;height:16px;margin-top:1px;border-radius:50%;border:1.5px solid var(--border);box-sizing:border-box;background:var(--card)}",".tb-rcard.on .tb-dotc{border:5px solid var(--blue)}",".tb-rcard b{display:block;font-weight:600;color:var(--heading);font-size:13px}",".tb-rcard small{display:block;font-size:12.5px;line-height:1.45;color:var(--text2)}",".tb-tgs{display:flex;flex-wrap:wrap;gap:6px}","html body .tb-tgb{all:unset;box-sizing:border-box;border:1px solid var(--border);background:var(--card);border-radius:999px;padding:4px 12px;font-size:12.5px;font-weight:600;color:var(--text);cursor:pointer;line-height:1.5}","html body .tb-tgb:hover{border-color:var(--blue)}","html body .tb-tgb[aria-pressed=\"true\"]{background:var(--info-bg);border-color:var(--blue);color:var(--heading)}","html body .tb-tgb:focus-visible{outline:2px solid var(--blue);outline-offset:2px}",".tb-quick{display:grid;grid-template-columns:110px minmax(0,1fr);gap:6px 12px;align-items:center}",".tb-rules{display:grid;gap:10px;padding:12px 14px;border:1px solid var(--border);border-radius:11px;background:var(--surface2)}",".tb-rule{display:grid;grid-template-columns:110px minmax(0,1fr);gap:6px 12px;align-items:center}",".tb-rk{font-size:12.5px;font-weight:600;color:var(--text2)}",".tb-csay{display:flex;gap:10px;align-items:center;padding:10px 14px;border-radius:11px;border:1px solid color-mix(in srgb,var(--blue) 30%,var(--border));background:var(--info-bg);color:var(--heading);font-weight:600;font-size:13px}",".tb-csay .tb-i{color:var(--info-fg,var(--blue))}","details.tb-adv{border:1px solid var(--border);border-radius:12px;background:var(--surface2);min-width:0}","details.tb-adv summary{list-style:none;display:flex;gap:12px;align-items:center;padding:12px 14px;cursor:pointer;border-radius:12px}","details.tb-adv summary::-webkit-details-marker{display:none}","details.tb-adv summary .tb-i{color:var(--text2);transition:transform .15s}","details.tb-adv[open] summary .tb-i{transform:rotate(90deg)}","details.tb-adv summary b{display:block;color:var(--heading);font-weight:600;font-size:13.5px}","details.tb-adv summary small{display:block;font-size:12.5px;line-height:1.45;color:var(--text2)}","details.tb-adv summary:focus-visible{outline:2px solid var(--blue);outline-offset:2px}",".tb-adv-b{display:grid;gap:20px;padding:16px 14px;border-top:1px solid var(--border)}",".tb-advs{display:grid;gap:8px;min-width:0}",".tb-ah{margin:0;font-size:11.5px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:var(--heading)}",".tb-gl{display:grid;gap:4px;margin:4px 0 0;padding:0;list-style:none;font-size:12.5px;color:var(--text2)}",".tb-gl b{color:var(--text);font-weight:600}",".tb-wl{display:grid;border:1px solid var(--border);border-radius:11px;overflow:hidden;background:var(--card)}",".tb-wrow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:start;padding:11px 13px;border-top:1px solid var(--border)}",".tb-wrow:first-child{border-top:0}",".tb-wt{display:grid;gap:4px;min-width:0}",".tb-wt b{font-weight:600;color:var(--heading);font-size:13.5px;overflow-wrap:anywhere}",".tb-wt small{font-size:12.5px;color:var(--text2);line-height:1.45;overflow-wrap:anywhere}",".tb-wt .tb-seg{margin-top:4px;justify-self:start}",".tb-wt .nim-in{margin-top:4px}",".tb-wa{display:flex;gap:8px;align-items:center}",".tb-none{margin:0;padding:12px 14px;font-size:13px;color:var(--text2)}",".tb-fchips{display:flex;flex-wrap:wrap;gap:6px}","html body .tb-fchips button{all:unset;box-sizing:border-box;border:1px solid var(--border);border-radius:999px;padding:3px 11px;font-size:12.5px;font-weight:600;color:var(--text2);cursor:pointer}","html body .tb-fchips button[aria-pressed=\"true\"]{background:var(--info-bg);border-color:transparent;color:var(--info-fg,var(--heading))}","html body .tb-fchips button:focus-visible{outline:2px solid var(--blue);outline-offset:2px}",".tb-fchips .n{opacity:.7;font-weight:500;margin-left:5px}",".tb-sl{border:1px solid var(--border);border-radius:11px;overflow:hidden;background:var(--card)}","html body .tb-si{all:unset;box-sizing:border-box;display:grid;grid-template-columns:22px minmax(0,1fr);gap:12px;width:100%;padding:11px 13px;border-top:1px solid var(--border);cursor:pointer}","html body .tb-si:first-child{border-top:0}","html body .tb-si:hover{background:var(--surface2)}","html body .tb-si.on{background:color-mix(in srgb,var(--info-bg) 70%,transparent)}","html body .tb-si:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}","html body .tb-si[disabled]{cursor:default}",".tb-box{width:20px;height:20px;margin-top:1px;border-radius:6px;border:1.5px solid var(--border);box-sizing:border-box;display:grid;place-items:center;color:transparent;background:var(--card)}",".tb-box.round{border-radius:50%}",".tb-si.on .tb-box{background:var(--blue);border-color:var(--blue);color:var(--on-accent,#fff)}",".tb-sit{display:grid;gap:2px;min-width:0}",".tb-sit b{font-weight:600;color:var(--heading);font-size:13.5px}",".tb-sit small{font-size:12.5px;color:var(--text2);line-height:1.45;overflow-wrap:anywhere}",".tb-sit .tb-tags{margin-top:5px}","html body .tb-more2{all:unset;box-sizing:border-box;display:block;width:100%;border-top:1px solid var(--border);padding:10px 14px;color:var(--blue);font-weight:600;font-size:13px;cursor:pointer}","html body .tb-more2:hover{background:var(--surface2)}",".tb-goals{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}","html body .tb-goal{all:unset;box-sizing:border-box;display:grid;grid-template-columns:40px minmax(0,1fr);gap:14px;align-items:start;padding:14px 15px;border-radius:12px;border:1px solid var(--border);background:var(--surface2);cursor:pointer;min-width:0;transition:border-color .15s,box-shadow .15s}","html body .tb-goal:hover{border-color:color-mix(in srgb,var(--blue) 55%,var(--border));box-shadow:var(--shadow)}","html body .tb-goal:focus-visible{outline:2px solid var(--blue);outline-offset:2px}",".tb-gi{width:40px;height:40px;border-radius:10px;display:grid;place-items:center;background:var(--info-bg);color:var(--info-fg,var(--blue))}",".tb-gt{display:grid;gap:3px;min-width:0}",".tb-gt b{font-size:15px;font-weight:700;line-height:1.3;color:var(--heading)}",".tb-gd{font-size:12.5px;line-height:1.45;color:var(--text2)}",".tb-ge{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-top:6px;font-size:11.5px;color:var(--text2)}",".tb-ge span{padding:1px 8px;border-radius:999px;border:1px solid var(--border);background:var(--card)}",".tb-ge .tb-tag{border-color:transparent}",".tb-team{border:1px solid var(--border);border-radius:12px;overflow:hidden}","html body .tb-tr{all:unset;box-sizing:border-box;display:grid;grid-template-columns:32px minmax(0,1fr) auto;gap:12px;align-items:center;width:100%;padding:10px 14px;border-top:1px solid var(--border);cursor:pointer}","html body .tb-tr:first-child{border-top:0}","html body .tb-tr:hover{background:var(--surface2)}","html body .tb-tr:focus-visible{outline:2px solid var(--blue);outline-offset:-2px}",".tb-tr b{display:block;font-weight:600;color:var(--heading)}",".tb-tr small{display:block;font-size:12.5px;color:var(--text2)}",".tb-tr .tb-i{color:var(--text2)}",".tb-tip{display:grid;grid-template-columns:18px minmax(0,1fr);gap:10px;padding:11px 13px;border-radius:11px;background:var(--info-bg);font-size:13px;line-height:1.5;color:var(--text)}",".tb-tip .tb-i{color:var(--info-fg,var(--blue));margin-top:1px}",".tb-catres{display:grid;gap:18px}","html body .tb-back{display:inline-flex;align-items:center;gap:6px;justify-self:start}","@media (max-width:760px){.tb-goals,.tb-rcards{grid-template-columns:minmax(0,1fr)}.tb-quick,.tb-rule{grid-template-columns:minmax(0,1fr)}}"], G = ["html button.tb-g{padding:10px 12px !important;border:1px solid var(--border) !important;border-radius:10px !important}","html:not([data-themed]) button.tb-g{background:var(--card) !important}","html[data-themed] button.tb-g{background:var(--card) !important}","html .tb-g button.k{font-size:11.5px !important;font-weight:600 !important}","html:not([data-themed]) .tb-g button.k{color:var(--text2) !important}","html[data-themed] .tb-g button.k{color:var(--text2) !important}","html .tb-g button.v{font-size:13.5px !important;font-weight:700 !important}","html:not([data-themed]) .tb-g button.v{color:var(--heading) !important}","html[data-themed] .tb-g button.v{color:var(--heading) !important}","html button.tb-proof{font-size:11px !important;font-weight:600 !important;border-radius:10px !important;padding:1px 8px !important}","html:not([data-themed]) button.tb-proof.ok{color:var(--fg-green) !important;background:var(--ok-bg) !important}","html[data-themed] button.tb-proof.ok{color:var(--fg-green) !important;background:var(--ok-bg) !important}","html:not([data-themed]) button.tb-proof.bad{color:var(--fg-red) !important;background:var(--err-bg) !important}","html[data-themed] button.tb-proof.bad{color:var(--fg-red) !important;background:var(--err-bg) !important}","html:not([data-themed]) button.tb-proof.warn{color:var(--warn-fg) !important;background:var(--warn-bg) !important}","html[data-themed] button.tb-proof.warn{color:var(--warn-fg) !important;background:var(--warn-bg) !important}","html:not([data-themed]) button.tb-proof.no{color:var(--text2) !important;background:var(--surface2) !important}","html[data-themed] button.tb-proof.no{color:var(--text2) !important;background:var(--surface2) !important}","html button.tb-budget{border-radius:6px !important;border:1px solid var(--border) !important}","html button.tb-run{padding:6px 0 !important;border-bottom:1px solid var(--border) !important}","html button.tb-drop{padding:10px !important;border:1.5px dashed var(--border) !important;border-radius:10px !important}","html:not([data-themed]) button.tb-drop{background:var(--surface2) !important}","html[data-themed] button.tb-drop{background:var(--surface2) !important}","html button.tb-drop.over{border-color:var(--blue) !important}","html button.tb-finish{font-size:12px !important;font-weight:700 !important;padding:3px 10px !important;border-radius:999px !important;border:1px solid var(--border) !important}","html button.tb-finish.en{border-color:var(--blue) !important}","html:not([data-themed]) button.tb-finish.en{color:var(--blue) !important}","html[data-themed] button.tb-finish.en{color:var(--blue) !important}","html button.tb-finish.hy{border-color:var(--fg-amber) !important}","html:not([data-themed]) button.tb-finish.hy{color:var(--fg-amber) !important}","html[data-themed] button.tb-finish.hy{color:var(--fg-amber) !important}","html button.tb-rename{font-size:12px !important;font-weight:600 !important;border:1px solid var(--border) !important;border-radius:6px !important;padding:3px 9px !important}","html:not([data-themed]) button.tb-rename{color:var(--text2) !important;background:transparent !important}","html[data-themed] button.tb-rename{color:var(--text2) !important;background:transparent !important}","html button.tb-rename:hover{border-color:var(--blue) !important}","html:not([data-themed]) button.tb-rename:hover{color:var(--heading) !important}","html[data-themed] button.tb-rename:hover{color:var(--heading) !important}","html button.tb-rename:focus-visible{border-color:var(--blue) !important}","html:not([data-themed]) button.tb-rename:focus-visible{color:var(--heading) !important}","html[data-themed] button.tb-rename:focus-visible{color:var(--heading) !important}","html .tb-brand button.tb-thumb{font-size:12px !important}","html .tb-brand button.card-body{padding-top:10px !important;padding-bottom:12px !important}","html button.tb-brand-tile{min-width:0 !important}","html .tb-brand-tile button.k{font-size:12px !important;font-weight:700 !important}","html:not([data-themed]) .tb-brand-tile button.k{color:var(--text2) !important}","html[data-themed] .tb-brand-tile button.k{color:var(--text2) !important}","html button.tb-thumb{border-radius:6px !important}","html:not([data-themed]) button.tb-thumb{background:var(--card) !important}","html[data-themed] button.tb-thumb{background:var(--card) !important}","html button.tb-none{font-size:12px !important}","html:not([data-themed]) button.tb-none{color:var(--text2) !important}","html[data-themed] button.tb-none{color:var(--text2) !important}","html button.tb-dropmeta{font-size:12px !important}","html:not([data-themed]) button.tb-dropmeta{color:var(--text2) !important}","html[data-themed] button.tb-dropmeta{color:var(--text2) !important}","html button.tb-tabs{padding:0 12px !important;border-bottom:1px solid var(--border) !important}","html .tb-tabs button.tb-tab{border:0 !important;border-bottom:2px solid transparent !important;border-radius:0 !important;padding:11px 12px 9px !important;font-size:13px !important;font-weight:600 !important;min-height:0 !important}","html:not([data-themed]) .tb-tabs button.tb-tab{background:transparent !important;color:var(--text) !important}","html[data-themed] .tb-tabs button.tb-tab{background:transparent !important;color:var(--text) !important}","html:not([data-themed]) .tb-tabs button.tb-tab:hover{color:var(--heading) !important}","html[data-themed] .tb-tabs button.tb-tab:hover{color:var(--heading) !important}","html .tb-tabs button.tb-tab.on{border-bottom-color:var(--blue) !important}","html:not([data-themed]) .tb-tabs button.tb-tab.on{color:var(--heading) !important}","html[data-themed] .tb-tabs button.tb-tab.on{color:var(--heading) !important}","html button.tb-pane{padding:16px 20px !important}","html button.tb-thumb.tb-pkg{font-size:26px !important}","html button.tb-json{min-height:160px !important;font-size:12px !important;padding:9px 11px !important;border:1px solid var(--border) !important;border-radius:8px !important}","html:not([data-themed]) button.tb-json{background:var(--card) !important;color:var(--text) !important}","html[data-themed] button.tb-json{background:var(--card) !important;color:var(--text) !important}","html button.tb-change{padding:6px 0 !important;font-size:13px !important;line-height:1.5 !important;border-bottom:1px solid var(--border) !important}","html button.tb-change:last-child{border-bottom:none !important}","html button.tb-bar{padding:10px 16px !important;border:1px solid var(--border) !important;border-radius:10px !important}","html:not([data-themed]) button.tb-bar{background:var(--card) !important}","html[data-themed] button.tb-bar{background:var(--card) !important}","html button.tb-what-kv{padding:0 !important}","html button.tb-what{padding:12px 14px !important;border:1px solid var(--border) !important;border-radius:10px !important;font-size:13px !important;line-height:1.55 !important}","html:not([data-themed]) button.tb-what{background:var(--surface2) !important;color:var(--text) !important}","html[data-themed] button.tb-what{background:var(--surface2) !important;color:var(--text) !important}","html button.tb-list{min-width:0 !important}","html button.tb-tnote{font-size:12.5px !important}","html:not([data-themed]) button.tb-tnote{color:var(--text2) !important}","html[data-themed] button.tb-tnote{color:var(--text2) !important}","html button.tb-band{border:1px solid var(--border) !important;border-radius:12px !important}","html:not([data-themed]) button.tb-band{background:var(--card) !important}","html[data-themed] button.tb-band{background:var(--card) !important}","html button.tb-band-h{padding:11px 16px !important;border-bottom:1px solid var(--border) !important}","html:not([data-themed]) button.tb-band-h{background:var(--surface2) !important}","html[data-themed] button.tb-band-h{background:var(--surface2) !important}","html button.tb-band-m{font-size:12.5px !important}","html:not([data-themed]) button.tb-band-m{color:var(--text2) !important}","html[data-themed] button.tb-band-m{color:var(--text2) !important}","html button.tb-row{padding:12px 14px 12px 6px !important;border-top:1px solid var(--border) !important}","html:not([data-themed]) button.tb-row{background:var(--card) !important}","html[data-themed] button.tb-row{background:var(--card) !important}","html .tb-rows button.tb-row:first-child{border-top:0 !important}","html:not([data-themed]) button.tb-row:hover{background:var(--surface2) !important}","html[data-themed] button.tb-row:hover{background:var(--surface2) !important}","html:not([data-themed]) button.tb-row.sel{background:var(--surface2) !important}","html[data-themed] button.tb-row.sel{background:var(--surface2) !important}","html:not([data-themed]) button.tb-row.dragging{background:var(--surface2) !important}","html[data-themed] button.tb-row.dragging{background:var(--surface2) !important}","html html body button.tb-grip{border:0 !important;border-radius:6px !important;padding:0 !important}","html:not([data-themed]) html body button.tb-grip{background:none !important;color:var(--text2) !important}","html[data-themed] html body button.tb-grip{background:none !important;color:var(--text2) !important}","html:not([data-themed]) html body button.tb-grip:hover{color:var(--heading) !important;background:var(--surface2) !important}","html[data-themed] html body button.tb-grip:hover{color:var(--heading) !important;background:var(--surface2) !important}","html:not([data-themed]) html body button.tb-grip[disabled]{background:none !important}","html[data-themed] html body button.tb-grip[disabled]{background:none !important}","html button.tb-num{font-size:12px !important;line-height:32px !important}","html:not([data-themed]) button.tb-num{color:var(--text2) !important}","html[data-themed] button.tb-num{color:var(--text2) !important}","html html body button.tb-sbody{min-width:0 !important;border-radius:8px !important;padding:1px 0 !important}","html button.tb-sico{border-radius:8px !important;border:1px solid var(--border) !important}","html:not([data-themed]) button.tb-sico{background:var(--surface2) !important;color:var(--text2) !important}","html[data-themed] button.tb-sico{background:var(--surface2) !important;color:var(--text2) !important}","html:not([data-themed]) .tb-row.sel button.tb-sico{color:var(--blue) !important}","html[data-themed] .tb-row.sel button.tb-sico{color:var(--blue) !important}","html button.tb-stext{min-width:0 !important;padding-top:1px !important}","html button.tb-sname{font-weight:600 !important;font-size:14px !important;line-height:1.35 !important}","html:not([data-themed]) button.tb-sname{color:var(--heading) !important}","html[data-themed] button.tb-sname{color:var(--heading) !important}","html button.tb-ssum{font-size:13px !important;line-height:1.45 !important}","html:not([data-themed]) button.tb-ssum{color:var(--text) !important}","html[data-themed] button.tb-ssum{color:var(--text) !important}","html button.tb-scond{font-size:12.5px !important}","html:not([data-themed]) button.tb-scond{color:var(--text2) !important}","html[data-themed] button.tb-scond{color:var(--text2) !important}","html button.tb-sright{min-height:32px !important;padding-left:4px !important}","html .tb-sright button.nm-swx{min-width:22px !important}","html button.tb-tag{font-size:11.5px !important;font-weight:600 !important;line-height:1.65 !important;padding:0 8px !important;border-radius:999px !important;border:1px solid transparent !important}","html:not([data-themed]) button.tb-tag.def{background:var(--violet-bg,var(--surface2)) !important;color:var(--violet-fg,var(--fg-violet)) !important}","html[data-themed] button.tb-tag.def{background:var(--violet-bg,var(--surface2)) !important;color:var(--violet-fg,var(--fg-violet)) !important}","html:not([data-themed]) button.tb-tag.soon{background:var(--warn-bg) !important;color:var(--warn-fg) !important}","html[data-themed] button.tb-tag.soon{background:var(--warn-bg) !important;color:var(--warn-fg) !important}","html:not([data-themed]) button.tb-tag.new{background:var(--info-bg) !important;color:var(--info-fg) !important}","html[data-themed] button.tb-tag.new{background:var(--info-bg) !important;color:var(--info-fg) !important}","html:not([data-themed]) button.tb-tag.ok{background:var(--ok-bg) !important;color:var(--ok-fg) !important}","html[data-themed] button.tb-tag.ok{background:var(--ok-bg) !important;color:var(--ok-fg) !important}","html button.tb-tag.mute{border-color:var(--border) !important}","html:not([data-themed]) button.tb-tag.mute{color:var(--text2) !important}","html[data-themed] button.tb-tag.mute{color:var(--text2) !important}","html button.tb-ghost{padding:8px 14px 8px 66px !important;border-top:1px dashed var(--border) !important;font-size:12.5px !important}","html:not([data-themed]) button.tb-ghost{color:var(--text2) !important}","html[data-themed] button.tb-ghost{color:var(--text2) !important}","html html body button.tb-linkbtn{border:0 !important;padding:0 !important;font-weight:600 !important;font-size:12.5px !important}","html:not([data-themed]) html body button.tb-linkbtn{background:none !important;color:var(--blue) !important}","html[data-themed] html body button.tb-linkbtn{background:none !important;color:var(--blue) !important}","html html body button.tb-band-add{padding:9px 16px !important;border:0 !important;border-top:1px solid var(--border) !important;font-weight:600 !important;font-size:13px !important}","html:not([data-themed]) html body button.tb-band-add{background:transparent !important;color:var(--blue) !important}","html[data-themed] html body button.tb-band-add{background:transparent !important;color:var(--blue) !important}","html:not([data-themed]) html body button.tb-band-add:hover{background:var(--surface2) !important}","html[data-themed] html body button.tb-band-add:hover{background:var(--surface2) !important}","html button.tb-dropline{border-radius:2px !important}","html:not([data-themed]) button.tb-dropline{background:var(--blue) !important}","html[data-themed] button.tb-dropline{background:var(--blue) !important}","html:not([data-themed]) button.tb-dropline.bad{background:var(--fg-red) !important}","html[data-themed] button.tb-dropline.bad{background:var(--fg-red) !important}","html button.tb-drophint{padding:6px 10px !important;border-radius:8px !important;font-size:12.5px !important}","html:not([data-themed]) button.tb-drophint{background:var(--heading) !important;color:var(--card) !important}","html[data-themed] button.tb-drophint{background:var(--heading) !important;color:var(--card) !important}","html:not([data-themed]) button.tb-drophint.bad{background:var(--fg-red) !important;color:var(--card) !important}","html[data-themed] button.tb-drophint.bad{background:var(--fg-red) !important;color:var(--card) !important}","html button.tb-ed{min-width:0 !important}","html button.tb-ed-h{padding:14px 16px !important;border-bottom:1px solid var(--border) !important}","html:not([data-themed]) .tb-ed-h button.tb-sico{color:var(--blue) !important}","html[data-themed] .tb-ed-h button.tb-sico{color:var(--blue) !important}","html button.tb-eyebrow{font-size:11.5px !important;font-weight:600 !important}","html:not([data-themed]) button.tb-eyebrow{color:var(--text2) !important}","html[data-themed] button.tb-eyebrow{color:var(--text2) !important}","html html body button.tb-ibtn{border-radius:8px !important;border:1px solid var(--border) !important;padding:0 !important}","html:not([data-themed]) html body button.tb-ibtn{background:transparent !important;color:var(--text) !important}","html[data-themed] html body button.tb-ibtn{background:transparent !important;color:var(--text) !important}","html html body button.tb-ibtn:hover{border-color:var(--text2) !important}","html:not([data-themed]) html body button.tb-ibtn:hover{color:var(--heading) !important}","html[data-themed] html body button.tb-ibtn:hover{color:var(--heading) !important}","html button.tb-ed-b{padding:16px !important;min-height:0 !important}","html button.tb-ed-sum{font-size:13.5px !important}","html:not([data-themed]) button.tb-ed-sum{color:var(--text) !important}","html[data-themed] button.tb-ed-sum{color:var(--text) !important}","html button.tb-ed-f{padding:12px 16px !important;border-top:1px solid var(--border) !important}","html:not([data-themed]) button.tb-ed-f{background:var(--surface2) !important}","html[data-themed] button.tb-ed-f{background:var(--surface2) !important}","html button.tb-edmsg{font-size:12.5px !important}","html:not([data-themed]) button.tb-edmsg{color:var(--fg-red) !important}","html[data-themed] button.tb-edmsg{color:var(--fg-red) !important}","html button.tb-fs{border:0 !important;padding:0 !important;min-width:0 !important}","html button.tb-sec{min-width:0 !important}","html button.tb-sec-h{font-size:11.5px !important;font-weight:700 !important;padding-bottom:6px !important;border-bottom:1px solid var(--border) !important}","html:not([data-themed]) button.tb-sec-h{color:var(--text2) !important}","html[data-themed] button.tb-sec-h{color:var(--text2) !important}","html button.tb-ro{padding:8px 11px !important;border:1px solid var(--border) !important;border-radius:8px !important;font-size:13px !important}","html:not([data-themed]) button.tb-ro{background:var(--surface2) !important;color:var(--text2) !important}","html[data-themed] button.tb-ro{background:var(--surface2) !important;color:var(--text2) !important}","html:not([data-themed]) button.tb-okline{color:var(--fg-green) !important}","html[data-themed] button.tb-okline{color:var(--fg-green) !important}","html button.tb-callout{padding:10px 12px !important;border-radius:9px !important;font-size:12.5px !important;line-height:1.5 !important}","html:not([data-themed]) button.tb-callout.warn{background:var(--warn-bg) !important;color:var(--warn-fg) !important}","html[data-themed] button.tb-callout.warn{background:var(--warn-bg) !important;color:var(--warn-fg) !important}","html:not([data-themed]) button.tb-callout.info{background:var(--info-bg) !important;color:var(--info-fg) !important}","html[data-themed] button.tb-callout.info{background:var(--info-bg) !important;color:var(--info-fg) !important}","html:not([data-themed]) button.tb-callout.def{background:var(--violet-bg,var(--surface2)) !important;color:var(--violet-fg,var(--fg-violet)) !important}","html[data-themed] button.tb-callout.def{background:var(--violet-bg,var(--surface2)) !important;color:var(--violet-fg,var(--fg-violet)) !important}","html button.tb-seg{border:1px solid var(--border) !important;border-radius:8px !important}","html:not([data-themed]) button.tb-seg{background:var(--card) !important}","html[data-themed] button.tb-seg{background:var(--card) !important}","html button.tb-dot{border-radius:50% !important}","html:not([data-themed]) button.tb-dot{background:var(--fg-red) !important}","html[data-themed] button.tb-dot{background:var(--fg-red) !important}","html button.tb-opt{padding:9px 12px !important;border:1px solid var(--border) !important;border-radius:9px !important}","html:not([data-themed]) button.tb-opt{background:var(--card) !important}","html[data-themed] button.tb-opt{background:var(--card) !important}","html button.tb-opt:has(input:checked){border-color:var(--blue) !important}","html:not([data-themed]) button.tb-opt:has(input:checked){background:var(--surface2) !important}","html[data-themed] button.tb-opt:has(input:checked){background:var(--surface2) !important}","html button.tb-chip{padding:2px 4px 2px 10px !important;border-radius:999px !important;border:1px solid var(--border) !important;font-size:12.5px !important}","html:not([data-themed]) button.tb-chip{background:var(--surface2) !important;color:var(--heading) !important}","html[data-themed] button.tb-chip{background:var(--surface2) !important;color:var(--heading) !important}","html button.tb-chip.add{border-style:dashed !important}","html:not([data-themed]) button.tb-chip.add{background:transparent !important;color:var(--blue) !important}","html[data-themed] button.tb-chip.add{background:transparent !important;color:var(--blue) !important}","html:not([data-themed]) button.tb-chip.pick{color:var(--text) !important}","html[data-themed] button.tb-chip.pick{color:var(--text) !important}","html button.tb-chip.pick[aria-pressed=\"true\"]{border-color:var(--blue) !important}","html:not([data-themed]) button.tb-chip.pick[aria-pressed=\"true\"]{background:var(--info-bg) !important;color:var(--heading) !important}","html[data-themed] button.tb-chip.pick[aria-pressed=\"true\"]{background:var(--info-bg) !important;color:var(--heading) !important}","html button.tb-tw{border:1px solid var(--border) !important;border-radius:9px !important}","html button.tb-mt{font-size:12.5px !important}","html html body button.tb-rowbtn{min-width:0 !important}","html:not([data-themed]) html body .tb-rowbtn button.rw{color:var(--text) !important}","html[data-themed] html body .tb-rowbtn button.rw{color:var(--text) !important}","html html body button.tb-ix{border-radius:7px !important;border:1px solid transparent !important;padding:0 !important}","html:not([data-themed]) html body button.tb-ix{background:transparent !important;color:var(--text2) !important}","html[data-themed] html body button.tb-ix{background:transparent !important;color:var(--text2) !important}","html html body button.tb-ix:hover{border-color:var(--border) !important}","html:not([data-themed]) html body button.tb-ix:hover{color:var(--fg-red) !important}","html[data-themed] html body button.tb-ix:hover{color:var(--fg-red) !important}","html button.tb-cond-row{padding:10px !important;border:1px solid var(--border) !important;border-radius:9px !important}","html button.tb-sentence{font-size:13px !important;padding:8px 12px !important;border-radius:8px !important}","html:not([data-themed]) button.tb-sentence{color:var(--heading) !important;background:var(--surface2) !important}","html[data-themed] button.tb-sentence{color:var(--heading) !important;background:var(--surface2) !important}","html:not([data-themed]) .tb-sentence button.tb-i{color:var(--text2) !important}","html[data-themed] .tb-sentence button.tb-i{color:var(--text2) !important}","html button.tb-mini{border-radius:9px !important;border:1px solid var(--border) !important;padding:12px 14px !important}","html:not([data-themed]) button.tb-mini{background:var(--surface2) !important}","html[data-themed] button.tb-mini{background:var(--surface2) !important}","html button.tb-mini-t{font-size:10px !important}","html:not([data-themed]) button.tb-mini-t{color:var(--text2) !important}","html[data-themed] button.tb-mini-t{color:var(--text2) !important}","html button.tb-checks{padding:0 !important;font-size:13px !important}","html:not([data-themed]) .tb-checks li button.tb-i{color:var(--fg-green) !important}","html[data-themed] .tb-checks li button.tb-i{color:var(--fg-green) !important}","html:not([data-themed]) button.btn.tb-danger{color:var(--fg-red) !important}","html[data-themed] button.btn.tb-danger{color:var(--fg-red) !important}","html button.btn.tb-solid-danger{border-color:var(--btn-dng-bg,var(--fg-red)) !important}","html:not([data-themed]) button.btn.tb-solid-danger{background:var(--btn-dng-bg,var(--fg-red)) !important;color:var(--btn-dng-ink,var(--card)) !important}","html[data-themed] button.btn.tb-solid-danger{background:var(--btn-dng-bg,var(--fg-red)) !important;color:var(--btn-dng-ink,var(--card)) !important}","html button.tb-dlg-back{padding:16px !important}","html:not([data-themed]) button.tb-dlg-back{background:var(--overlay,rgba(0,0,0,.55)) !important}","html[data-themed] button.tb-dlg-back{background:var(--overlay,rgba(0,0,0,.55)) !important}","html button.tb-dlg{border:1px solid var(--border) !important;border-radius:14px !important}","html:not([data-themed]) button.tb-dlg{background:var(--card) !important}","html[data-themed] button.tb-dlg{background:var(--card) !important}","html button.tb-dlg-h{padding:16px 18px !important;border-bottom:1px solid var(--border) !important}","html button.tb-dlg-b{padding:16px 18px !important;min-height:0 !important}","html button.tb-dlg-f{padding:12px 18px !important;border-top:1px solid var(--border) !important}","html:not([data-themed]) button.tb-dlg-f{background:var(--surface2) !important}","html[data-themed] button.tb-dlg-f{background:var(--surface2) !important}","html:not([data-themed]) .tb-cat-search button.tb-i{color:var(--text2) !important}","html[data-themed] .tb-cat-search button.tb-i{color:var(--text2) !important}","html .tb-cat-search button.nim-in{padding-left:36px !important}","html button.tb-cc{padding:12px 14px !important;border:1px solid var(--border) !important;border-radius:10px !important;min-width:0 !important}","html:not([data-themed]) button.tb-cc{background:var(--card) !important}","html[data-themed] button.tb-cc{background:var(--card) !important}","html button.tb-cc:hover{border-color:var(--blue) !important}","html:not([data-themed]) button.tb-cc[aria-disabled=\"true\"]{background:var(--surface2) !important}","html[data-themed] button.tb-cc[aria-disabled=\"true\"]{background:var(--surface2) !important}","html button.tb-cc[aria-disabled=\"true\"]:hover{border-color:var(--border) !important}","html button.tb-di{padding:10px 12px !important;border:1px solid var(--border) !important;border-radius:10px !important}","html button.tb-chg{padding-left:18px !important;font-size:13px !important}","html button.tb-toast{padding:10px 14px !important;border-radius:10px !important;font-size:13px !important}","html:not([data-themed]) button.tb-toast{background:var(--heading) !important;color:var(--card) !important}","html[data-themed] button.tb-toast{background:var(--heading) !important;color:var(--card) !important}","html:not([data-themed]) button.tb-toast.bad{background:var(--fg-red) !important;color:var(--card) !important}","html[data-themed] button.tb-toast.bad{background:var(--fg-red) !important;color:var(--card) !important}","html html body button.nm-sw{font-size:12.5px !important;font-weight:600 !important;line-height:1.2 !important;border-radius:999px !important}","html:not([data-themed]) html body button.nm-sw{color:var(--text2) !important}","html[data-themed] html body button.nm-sw{color:var(--text2) !important}","html button.nm-swt{border-radius:999px !important;border:1px solid var(--border) !important}","html:not([data-themed]) button.nm-swt{background:var(--surface2) !important}","html[data-themed] button.nm-swt{background:var(--surface2) !important}","html:not([data-themed]) html body button.nm-sw[aria-checked=\"true\"]{color:var(--heading) !important}","html[data-themed] html body button.nm-sw[aria-checked=\"true\"]{color:var(--heading) !important}","html html body .nm-sw[aria-checked=\"true\"] button.nm-swt{border-color:var(--blue) !important}","html:not([data-themed]) html body .nm-sw[aria-checked=\"true\"] button.nm-swt{background:var(--blue) !important}","html[data-themed] html body .nm-sw[aria-checked=\"true\"] button.nm-swt{background:var(--blue) !important}","html .nm-swl input:checked + button.nm-swt{border-color:var(--blue) !important}","html:not([data-themed]) .nm-swl input:checked + button.nm-swt{background:var(--blue) !important}","html[data-themed] .nm-swl input:checked + button.nm-swt{background:var(--blue) !important}","html html body .nm-sw:hover button.nm-swt{border-color:var(--blue) !important}","html .nm-swl:hover button.nm-swt{border-color:var(--blue) !important}","html:not([data-themed]) html body button.nm-sw:disabled{background-color:transparent !important;color:var(--text2) !important}","html[data-themed] html body button.nm-sw:disabled{background-color:transparent !important;color:var(--text2) !important}","html:not([data-themed]) html body button.tb-si:disabled{background-color:transparent !important;color:var(--text2) !important}","html[data-themed] html body button.tb-si:disabled{background-color:transparent !important;color:var(--text2) !important}","html:not([data-themed]) html body button.tb-rcard:disabled{background-color:transparent !important;color:var(--text2) !important}","html[data-themed] html body button.tb-rcard:disabled{background-color:transparent !important;color:var(--text2) !important}","html:not([data-themed]) html body button.tb-tgb:disabled{background-color:transparent !important;color:var(--text2) !important}","html[data-themed] html body button.tb-tgb:disabled{background-color:transparent !important;color:var(--text2) !important}","html:not([data-themed]) html body button.tb-more2:disabled{background-color:transparent !important;color:var(--text2) !important}","html[data-themed] html body button.tb-more2:disabled{background-color:transparent !important;color:var(--text2) !important}","html:not([data-themed]) html body button.tb-si.on:disabled{background-color:var(--info-bg) !important;color:var(--heading) !important}","html[data-themed] html body button.tb-si.on:disabled{background-color:var(--info-bg) !important;color:var(--heading) !important}","html:not([data-themed]) html body button.tb-rcard.on:disabled{background-color:var(--info-bg) !important;color:var(--heading) !important}","html[data-themed] html body button.tb-rcard.on:disabled{background-color:var(--info-bg) !important;color:var(--heading) !important}","html:not([data-themed]) html body button.tb-tgb[aria-pressed=\"true\"]:disabled{background-color:var(--info-bg) !important;color:var(--heading) !important}","html[data-themed] html body button.tb-tgb[aria-pressed=\"true\"]:disabled{background-color:var(--info-bg) !important;color:var(--heading) !important}","html:not([data-themed]) html body button.nm-sw[aria-checked=\"true\"]:disabled{color:var(--heading) !important}","html[data-themed] html body button.nm-sw[aria-checked=\"true\"]:disabled{color:var(--heading) !important}","html html body button.nm-sw.lg{font-size:15px !important;font-weight:700 !important}","html:not([data-themed]) html body button.nm-sw.lg{color:var(--heading) !important}","html[data-themed] html body button.nm-sw.lg{color:var(--heading) !important}","html button.tb-sqctl{border:1px solid var(--border) !important;border-radius:12px !important}","html:not([data-themed]) button.tb-sqctl{background:var(--border) !important}","html[data-themed] button.tb-sqctl{background:var(--border) !important}","html button.tb-sqi{padding:16px 20px !important;min-width:0 !important}","html:not([data-themed]) button.tb-sqi{background:var(--card) !important}","html[data-themed] button.tb-sqi{background:var(--card) !important}","html button.tb-sqw{padding-left:54px !important;font-size:12.5px !important;line-height:1.5 !important}","html:not([data-themed]) button.tb-sqw{color:var(--text2) !important}","html[data-themed] button.tb-sqw{color:var(--text2) !important}","html button.tb-sqs{padding-left:54px !important;font-size:13px !important;line-height:1.45 !important;font-weight:600 !important}","html:not([data-themed]) button.tb-sqs.on{color:var(--ok-fg,var(--fg-green)) !important}","html[data-themed] button.tb-sqs.on{color:var(--ok-fg,var(--fg-green)) !important}","html:not([data-themed]) button.tb-sqs.off{color:var(--warn-fg,var(--fg-amber)) !important}","html[data-themed] button.tb-sqs.off{color:var(--warn-fg,var(--fg-amber)) !important}","html button.tb-say{padding:14px 16px !important;border-radius:12px !important;border:1px solid color-mix(in srgb,var(--blue) 38%,var(--border)) !important}","html:not([data-themed]) button.tb-say{background:linear-gradient(135deg,color-mix(in srgb,var(--blue) 14%,var(--card)) 0%,color-mix(in srgb,var(--violet-fg,var(--blue)) 7%,var(--card)) 100%) !important}","html[data-themed] button.tb-say{background:linear-gradient(135deg,color-mix(in srgb,var(--blue) 14%,var(--card)) 0%,color-mix(in srgb,var(--violet-fg,var(--blue)) 7%,var(--card)) 100%) !important}","html button.tb-say-k{font-size:11.5px !important;font-weight:700 !important}","html:not([data-themed]) button.tb-say-k{color:var(--info-fg,var(--blue)) !important}","html[data-themed] button.tb-say-k{color:var(--info-fg,var(--blue)) !important}","html button.tb-say-s{font-size:15px !important;line-height:1.5 !important;font-weight:600 !important}","html:not([data-themed]) button.tb-say-s{color:var(--heading) !important}","html[data-themed] button.tb-say-s{color:var(--heading) !important}","html button.tb-say-s.empty{font-weight:500 !important;font-size:14px !important}","html:not([data-themed]) button.tb-say-s.empty{color:var(--text2) !important}","html[data-themed] button.tb-say-s.empty{color:var(--text2) !important}","html:not([data-themed]) .tb-say-m button.tb-tag{background:color-mix(in srgb,var(--card) 75%,transparent) !important}","html[data-themed] .tb-say-m button.tb-tag{background:color-mix(in srgb,var(--card) 75%,transparent) !important}","html button.tb-q{min-width:0 !important}","html button.tb-qn{border-radius:50% !important;font-size:12.5px !important;font-weight:700 !important}","html:not([data-themed]) button.tb-qn{background:var(--info-bg) !important;color:var(--info-fg,var(--blue)) !important}","html[data-themed] button.tb-qn{background:var(--info-bg) !important;color:var(--info-fg,var(--blue)) !important}","html html body button.tb-rcard{padding:11px 13px !important;border-radius:11px !important;border:1px solid var(--border) !important;min-width:0 !important}","html:not([data-themed]) html body button.tb-rcard{background:transparent !important}","html[data-themed] html body button.tb-rcard{background:transparent !important}","html html body button.tb-rcard:hover{border-color:color-mix(in srgb,var(--blue) 55%,var(--border)) !important}","html html body button.tb-rcard.on{border-color:var(--blue) !important}","html:not([data-themed]) html body button.tb-rcard.on{background:color-mix(in srgb,var(--info-bg) 70%,transparent) !important}","html[data-themed] html body button.tb-rcard.on{background:color-mix(in srgb,var(--info-bg) 70%,transparent) !important}","html button.tb-dotc{border-radius:50% !important;border:1.5px solid var(--border) !important}","html:not([data-themed]) button.tb-dotc{background:var(--card) !important}","html[data-themed] button.tb-dotc{background:var(--card) !important}","html .tb-rcard.on button.tb-dotc{border:5px solid var(--blue) !important}","html html body button.tb-tgb{border:1px solid var(--border) !important;border-radius:999px !important;padding:4px 12px !important;font-size:12.5px !important;font-weight:600 !important;line-height:1.5 !important}","html:not([data-themed]) html body button.tb-tgb{background:var(--card) !important;color:var(--text) !important}","html[data-themed] html body button.tb-tgb{background:var(--card) !important;color:var(--text) !important}","html html body button.tb-tgb:hover{border-color:var(--blue) !important}","html html body button.tb-tgb[aria-pressed=\"true\"]{border-color:var(--blue) !important}","html:not([data-themed]) html body button.tb-tgb[aria-pressed=\"true\"]{background:var(--info-bg) !important;color:var(--heading) !important}","html[data-themed] html body button.tb-tgb[aria-pressed=\"true\"]{background:var(--info-bg) !important;color:var(--heading) !important}","html button.tb-rules{padding:12px 14px !important;border:1px solid var(--border) !important;border-radius:11px !important}","html:not([data-themed]) button.tb-rules{background:var(--surface2) !important}","html[data-themed] button.tb-rules{background:var(--surface2) !important}","html button.tb-rk{font-size:12.5px !important;font-weight:600 !important}","html:not([data-themed]) button.tb-rk{color:var(--text2) !important}","html[data-themed] button.tb-rk{color:var(--text2) !important}","html button.tb-csay{padding:10px 14px !important;border-radius:11px !important;border:1px solid color-mix(in srgb,var(--blue) 30%,var(--border)) !important;font-weight:600 !important;font-size:13px !important}","html:not([data-themed]) button.tb-csay{background:var(--info-bg) !important;color:var(--heading) !important}","html[data-themed] button.tb-csay{background:var(--info-bg) !important;color:var(--heading) !important}","html:not([data-themed]) .tb-csay button.tb-i{color:var(--info-fg,var(--blue)) !important}","html[data-themed] .tb-csay button.tb-i{color:var(--info-fg,var(--blue)) !important}","html:not([data-themed]) details.tb-adv summary button.tb-i{color:var(--text2) !important}","html[data-themed] details.tb-adv summary button.tb-i{color:var(--text2) !important}","html button.tb-adv-b{padding:16px 14px !important;border-top:1px solid var(--border) !important}","html button.tb-advs{min-width:0 !important}","html button.tb-ah{font-size:11.5px !important;font-weight:700 !important}","html:not([data-themed]) button.tb-ah{color:var(--heading) !important}","html[data-themed] button.tb-ah{color:var(--heading) !important}","html button.tb-gl{padding:0 !important;font-size:12.5px !important}","html:not([data-themed]) button.tb-gl{color:var(--text2) !important}","html[data-themed] button.tb-gl{color:var(--text2) !important}","html button.tb-wl{border:1px solid var(--border) !important;border-radius:11px !important}","html:not([data-themed]) button.tb-wl{background:var(--card) !important}","html[data-themed] button.tb-wl{background:var(--card) !important}","html button.tb-wrow{padding:11px 13px !important;border-top:1px solid var(--border) !important}","html button.tb-wrow:first-child{border-top:0 !important}","html button.tb-wt{min-width:0 !important}","html button.tb-none{padding:12px 14px !important;font-size:13px !important}","html .tb-fchips button.n{font-weight:500 !important}","html button.tb-sl{border:1px solid var(--border) !important;border-radius:11px !important}","html:not([data-themed]) button.tb-sl{background:var(--card) !important}","html[data-themed] button.tb-sl{background:var(--card) !important}","html html body button.tb-si{padding:11px 13px !important;border-top:1px solid var(--border) !important}","html html body button.tb-si:first-child{border-top:0 !important}","html:not([data-themed]) html body button.tb-si:hover{background:var(--surface2) !important}","html[data-themed] html body button.tb-si:hover{background:var(--surface2) !important}","html:not([data-themed]) html body button.tb-si.on{background:color-mix(in srgb,var(--info-bg) 70%,transparent) !important}","html[data-themed] html body button.tb-si.on{background:color-mix(in srgb,var(--info-bg) 70%,transparent) !important}","html button.tb-box{border-radius:6px !important;border:1.5px solid var(--border) !important}","html:not([data-themed]) button.tb-box{color:transparent !important;background:var(--card) !important}","html[data-themed] button.tb-box{color:transparent !important;background:var(--card) !important}","html button.tb-box.round{border-radius:50% !important}","html .tb-si.on button.tb-box{border-color:var(--blue) !important}","html:not([data-themed]) .tb-si.on button.tb-box{background:var(--blue) !important;color:var(--on-accent,#fff) !important}","html[data-themed] .tb-si.on button.tb-box{background:var(--blue) !important;color:var(--on-accent,#fff) !important}","html button.tb-sit{min-width:0 !important}","html html body button.tb-more2{border-top:1px solid var(--border) !important;padding:10px 14px !important;font-weight:600 !important;font-size:13px !important}","html:not([data-themed]) html body button.tb-more2{color:var(--blue) !important}","html[data-themed] html body button.tb-more2{color:var(--blue) !important}","html:not([data-themed]) html body button.tb-more2:hover{background:var(--surface2) !important}","html[data-themed] html body button.tb-more2:hover{background:var(--surface2) !important}","html html body button.tb-goal{padding:14px 15px !important;border-radius:12px !important;border:1px solid var(--border) !important;min-width:0 !important}","html:not([data-themed]) html body button.tb-goal{background:var(--surface2) !important}","html[data-themed] html body button.tb-goal{background:var(--surface2) !important}","html html body button.tb-goal:hover{border-color:color-mix(in srgb,var(--blue) 55%,var(--border)) !important}","html button.tb-gi{border-radius:10px !important}","html:not([data-themed]) button.tb-gi{background:var(--info-bg) !important;color:var(--info-fg,var(--blue)) !important}","html[data-themed] button.tb-gi{background:var(--info-bg) !important;color:var(--info-fg,var(--blue)) !important}","html button.tb-gt{min-width:0 !important}","html button.tb-gd{font-size:12.5px !important;line-height:1.45 !important}","html:not([data-themed]) button.tb-gd{color:var(--text2) !important}","html[data-themed] button.tb-gd{color:var(--text2) !important}","html button.tb-ge{font-size:11.5px !important}","html:not([data-themed]) button.tb-ge{color:var(--text2) !important}","html[data-themed] button.tb-ge{color:var(--text2) !important}","html .tb-ge button.tb-tag{border-color:transparent !important}","html button.tb-team{border:1px solid var(--border) !important;border-radius:12px !important}","html html body button.tb-tr{padding:10px 14px !important;border-top:1px solid var(--border) !important}","html html body button.tb-tr:first-child{border-top:0 !important}","html:not([data-themed]) html body button.tb-tr:hover{background:var(--surface2) !important}","html[data-themed] html body button.tb-tr:hover{background:var(--surface2) !important}","html:not([data-themed]) .tb-tr button.tb-i{color:var(--text2) !important}","html[data-themed] .tb-tr button.tb-i{color:var(--text2) !important}","html button.tb-tip{padding:11px 13px !important;border-radius:11px !important;font-size:13px !important;line-height:1.5 !important}","html:not([data-themed]) button.tb-tip{background:var(--info-bg) !important;color:var(--text) !important}","html[data-themed] button.tb-tip{background:var(--info-bg) !important;color:var(--text) !important}","html:not([data-themed]) .tb-tip button.tb-i{color:var(--info-fg,var(--blue)) !important}","html[data-themed] .tb-tip button.tb-i{color:var(--info-fg,var(--blue)) !important}","@media (max-width:1100px){\nhtml .tb-main.editing button.tb-ed{border-radius:0 !important}\nhtml:not([data-themed]) .tb-main.editing button.tb-scrim{background:var(--overlay,rgba(0,0,0,.55)) !important}\nhtml[data-themed] .tb-main.editing button.tb-scrim{background:var(--overlay,rgba(0,0,0,.55)) !important}}","@media (max-width:560px){\nhtml button.tb-row{padding-left:2px !important;padding-right:10px !important}\nhtml button.tb-ghost{padding-left:14px !important}}","@media (max-width:760px){\nhtml button.tb-sqi{padding:14px 16px !important}}"], ss = document.styleSheets, sh = null, at = -1, i, k, rs;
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

/* Nimbus: task sequence builder (intune_imaging_sequence?id=). Built for a Service Desk technician: the sequence's two
   switches (Ready to use, Shown on the device menu) at the top save on the sequence at once; Add a step starts from what the
   step should do (seven plain goals); every step form opens with a live "This step will" sentence, asks plain questions
   (Change a Windows setting picks named settings, each one registry value; Which devices? reads as a sentence) and keeps
   raw details under Advanced. The steps sit in four phase bands (Boot image, Install
   Windows, First boot, Ready check), each in plain words with its condition, an on/off switch and a Changed from default
   badge; drag or the arrow keys move a step only where it may run. A step opens in a side panel with a form for its type;
   Save step saves it into the Draft (an approved current version gets the next version as a Draft first). Add a step,
   Compare with the default sequence and Reset to the company default (IntuneImagingBuilder.template). With no step open
   the side shows the sequence's own settings, what changed against the current version, and the version history. Only
   Draft versions change; Sequence Builders submit, Nimbus Admins approve. Data from the builder API (IntuneImagingBuilder). */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  var M = null, steps = [], vars = {}, seq = null, release = '', notes = '';
  var LIB = null, COLLAPSED = {};
  // A step without a group of its own belongs to the group of the step above it (the first one: Steps).
  function groupOf(s) { var i = steps.indexOf(s); for (var k = i; k >= 0; k--) if (steps[k] && steps[k].group) return steps[k].group; return 'Steps'; }
  function customSteps() { var seen = {}, out = []; ((LIB && LIB.steps) || []).forEach(function (c) { if (!seen[c.name]) { seen[c.name] = true; out.push(c); } }); return out; }
  function customDef(s) { var id = s.params && s.params.definition, d = null; ((LIB && LIB.steps) || []).forEach(function (c) { if (c.id === id) d = c; }); return d; }
  function customName(s) { var d = customDef(s); return d ? d.name + ' v' + d.version : 'Step from the library'; }
  // A Step Library step's own sentence (definition.sentence), each {Question} replaced by this step's answer or the usual one.
  function customSay(s) {
    var d = customDef(s), def = (d && d.definition) || {}, t = String(def.sentence || '').trim(), vals = (s.params && s.params.values) || {}, qs = def.fields || [];
    if (!t) return '';
    t = t.replace(/\{([^{}]+)\}/g, function (m, l) {
      var q = null;
      qs.forEach(function (x) { if (!q && String(x.label || '').trim().toLowerCase() === l.trim().toLowerCase()) q = x; });
      if (!q) return m;
      var v = vals[q.key] !== undefined ? vals[q.key] : q['default'];
      if (q.type === 'boolean') return v === true || v === 'true' ? 'yes' : 'no';
      if (v === undefined || v === null || v === '') return '(no answer yet)';
      if (q.type === 'content') return libName(typeof v === 'string' ? { content: v } : v) || 'a library file';
      return String(v);
    });
    return t.replace(/[.!?]+$/, '');
  }
  var tab = 'sequence', dirty = false, seqDirty = false, busy = false, AFTER = null, PANE0 = null;
  // PLANNED: step types the engine cannot run yet, from ServiceNow (it reads the Current engine's features). MODE: the
  // picked way of a drawer's choice (proof check, Office configuration) per step, kept while its fields are still empty.
  var PLANNED = {}, MODE = {};
  // What a file picker in the step drawer says and takes, by Content Library kind.
  var PKGS = {
    intunewin: { pick: 'Pick a package', drop: 'Drop a .intunewin file here, or upload one.', up: 'Upload a Package', acc: '.intunewin',
      h: 'Made with Microsoft\'s Win32 Content Prep Tool, up to 2 GB. Stored in Azure; the device checks its SHA-256, unpacks it and runs the install command. Each upload is a new version.' },
    msi: { pick: 'Pick an installer', drop: 'Drop the .msi file here, or upload it.', up: 'Upload an Installer', acc: '.msi', h: 'An .msi up to 500 MB, stored in Azure; the device checks its SHA-256. Each upload is a new version.' },
    vpn_profile: { pick: 'Pick a profile', drop: 'Drop the profile (.xml) here, or upload it.', up: 'Upload a Profile', acc: '.xml', h: 'A Secure Client profile (.xml), checked when it is uploaded. Its contents are never shown.' }
  };
  var VER_RE = /^\d{1,5}(\.\d{1,6}){1,3}$/;

  // Every step type: its label, its purpose (c, the catalog group), where it may stand (lane), one per sequence (once), the
  // words the device shows by itself (t, w, as in the engine), what it does (d), what it needs (n), its defaults (def, when,
  // coe) and the ready check it adds (gate). Lanes: disk (boot image, before Apply Windows), pe (between Apply Windows and
  // Stage first boot), fb (first boot, before the Ready check), any (pe or fb), end (after the restart into Windows), free
  // (anywhere) and anchor (a fixed place in every sequence).
  var APPS11 = ['Microsoft.BingNews', 'Microsoft.BingWeather', 'Microsoft.GamingApp', 'Microsoft.Xbox*', 'Microsoft.MicrosoftSolitaireCollection', 'Microsoft.ZuneMusic',
    'Microsoft.ZuneVideo', 'Microsoft.GetHelp', 'Microsoft.People', 'Clipchamp.Clipchamp', 'Microsoft.549981C3F5F10'];
  var TYPES = {
    'facts': { l: 'Collect device facts', c: 'disk', lane: 'free', once: 1, t: 'Checking this device', w: 'Reading the model, serial number and firmware',
      d: 'Reads the model, serial number, drives, firmware and TPM, for the conditions and the device name.', n: 'Nothing' },
    'partition': { l: 'Erase the drives and partition', c: 'disk', lane: 'disk', once: 1, t: 'Preparing the disk', w: 'Erasing the disk and creating the Windows partitions',
      d: 'Erases every internal drive, then makes the EFI, MSR, Windows and Recovery partitions on the fastest drive.', n: 'Nothing. USB drives and SD cards are never touched.',
      def: { targetDisk: 'fastest', allDisks: true, otherDisks: 'data' } },
    'secure-erase': { l: 'Erase the drives for good (NIST 800-88)', c: 'disk', lane: 'disk', once: 1, gate: 'Drives wiped', t: 'Wiping the drives', w: 'Erasing every internal drive, then checking it',
      d: 'Purges every internal drive and records a wipe certificate, for devices that leave the company.', n: 'A wipe sequence, since nothing installs after it',
      def: { method: 'purge', fallback: 'bios', verifySamples: 4096 } },
    'user-capture': { l: 'Copy the user\'s files off', c: 'disk', lane: 'disk', once: 1, t: 'Copying the user\'s files', w: 'Copying the files off before the erase',
      d: 'Copies the user\'s files off before the erase, so the same user gets them back.', n: 'A domain join step that is on', def: { maxGB: 50, skipOneDrive: true },
      when: [{ 'var': 'KeepUserData', exists: true }] },
    'windows-apply': { l: 'Apply Windows', c: 'windows', lane: 'anchor', once: 1, gate: 'Windows installed', t: 'Installing Windows', w: 'Downloading Windows from Microsoft',
      d: 'Downloads Windows Enterprise from Microsoft\'s own servers and writes it to the disk.', n: 'An approved Windows build (Windows versions)' },
    'unattend': { l: 'Name, language and time zone', c: 'windows', lane: 'pe', once: 1, t: 'Naming this device', w: 'Setting the device name, language and time zone',
      d: 'Sets the device name ServiceNow worked out, the display language, the keyboard and the time zone.', n: 'Nothing; it reads the sequence variables',
      def: { language: '{{OSDUILanguage}}', inputLocale: '{{OSDInputLocale}}', timeZone: '{{OSDTimeZone}}' } },
    'stage-firstboot': { l: 'Stage first boot', c: 'windows', lane: 'anchor', once: 1, t: 'Getting Windows ready to start', w: 'Copying the setup files into Windows',
      d: 'Copies what first boot needs into the new Windows. Every first boot step comes after it.', n: 'Nothing' },
    'restart': { l: 'Restart', c: 'windows', lane: 'fb', t: 'Restarting into Windows', w: 'Windows finishes its own setup after the restart',
      d: 'Restarts the device and carries on by itself, for steps that need a restart to finish.', n: 'Nothing' },
    'windows-update': { l: 'Update Windows', c: 'windows', lane: 'fb', once: 1, avoid: 1, gate: 'Windows up to date', t: 'Updating Windows', w: 'Installing the latest updates from Windows Update',
      d: 'Installs the updates Windows Update offers. Adds 10 to 40 minutes to every job.', n: 'Nothing', def: { drivers: true, maxRounds: 5, maxMinutes: 90 }, coe: 1 },
    'drivers': { l: 'Add drivers', c: 'drivers', lane: 'any', gate: 'Drivers', t: 'Adding drivers', w: 'Adding the driver pack for this model',
      d: 'Adds the maker\'s driver pack for this model, or the boot image\'s network and storage drivers when there is none, so Windows never starts offline.',
      n: 'Nothing. Drivers come from the maker, never from Nimbus.' },
    'bios-settings': { l: 'BIOS settings', c: 'drivers', lane: 'pe', once: 1, gate: 'BIOS settings', t: 'Applying BIOS settings', w: 'Setting the BIOS options chosen in the task sequence',
      d: 'Sets BIOS options on Lenovo and Dell. Tries without a password first, then the stored BIOS password.', n: 'The maker\'s BIOS password in Device Secrets',
      def: { lenovo: { settings: { SecureBoot: 'Enable' }, passwordSecret: 'bios-lenovo' }, dell: { settings: { SecureBoot: 'Enabled' }, passwordSecret: 'bios-dell' } },
      when: [{ 'var': 'Vendor', 'in': ['lenovo', 'dell'] }, { 'var': 'LabVirtual', exists: false }] },
    'oem-updates': { l: 'Update drivers, BIOS and firmware', c: 'drivers', lane: 'fb', once: 1, gate: 'Drivers, BIOS and firmware up to date', t: 'Updating drivers, BIOS and firmware',
      w: 'Running the maker\'s update tool', d: 'Runs the maker\'s own update tool for the newest drivers, BIOS and firmware.', n: 'The maker\'s BIOS password in Device Secrets',
      def: { bios: true, maxRounds: 3, dell: { passwordSecret: 'bios-dell' }, lenovo: { passwordSecret: 'bios-lenovo' }, hp: { passwordSecret: 'bios-hp' } },
      when: [{ 'var': 'LabVirtual', exists: false }], coe: 1 },
    'provisioning-package': { l: 'Join Entra and enroll in Intune', c: 'join', lane: 'pe', once: 1, join: 1, gate: 'Joined to Microsoft Entra', t: 'Preparing Microsoft Entra enrollment',
      w: 'Adding the enrollment package to Windows', d: 'Joins Microsoft Entra and enrolls in Intune with the bulk enrollment package. Imaging waits here until the join works.',
      n: 'The Entra enrollment package in Device Secrets, renewed every 180 days', def: { secret: 'provisioning-package' }, when: [{ 'var': 'JoinMethod', equals: 'entra' }] },
    'offline-domain-join': { l: 'Join the domain (offline)', c: 'join', lane: 'pe', once: 1, join: 1, gate: 'Joined to the domain', t: 'Joining the company domain',
      w: 'Preparing the domain join for Windows setup', d: 'Joins the company domain with an offline join file from Nimbus Server, for Hybrid sequences.',
      n: 'Nimbus Server with the domain join connector', def: { domain: '{{DomainName}}', ou: '{{DomainOU}}' }, when: [{ 'var': 'JoinMethod', equals: 'hybrid' }] },
    'registry': { l: 'Windows settings', c: 'company', lane: 'any', t: 'Applying settings', w: 'Writing the task sequence settings into Windows',
      d: 'Changes Windows settings in the new Windows, for this device or for every new user.', n: 'Nothing', def: { values: [] } },
    'local-admin': { l: 'Local administrator', c: 'company', lane: 'fb', once: 1, gate: 'Local administrator', t: 'Setting up the local administrator', w: 'Setting the password from ServiceNow',
      d: 'Sets the local admin account\'s password from Device Secrets, until Intune LAPS rotates it.', n: 'The local admin password in Device Secrets',
      def: { account: '{{LocalAdminAccount}}', secret: 'localadmin' } },
    'sign-in-screen': { l: 'Sign-in screen', c: 'company', lane: 'fb', once: 1, t: 'Preparing the sign-in screen', w: 'Making sure nobody is shown as signed in',
      d: 'Opens Windows with nobody shown as signed in.', n: 'Nothing', def: { hideLastUser: true } },
    'run-script': { l: 'Run a company script', c: 'company', lane: 'any', t: 'Running a setup script', w: 'Running a script from the task sequence',
      d: 'Runs a PowerShell script IT has published in the Content Library. It is checked against its fingerprint first, so a changed file never runs.', n: 'A published script in the Content Library', def: { timeoutMinutes: 30 } },
    'secret-check': { l: 'Check a secret', c: 'company', lane: 'free', t: 'Checking access', w: 'Checking access to ServiceNow',
      d: 'Checks the device can fetch a Device Secret before a later step needs it.', n: 'A Device Secret' },
    'custom': { l: 'Step from the Step library', c: 'company', lane: 'any', t: '', w: '', d: 'Your own steps, built once in the Step library and used in any sequence.', n: 'A step in the Step library' },
    'appx-remove': { l: 'Remove built-in apps', c: 'apps', lane: 'any', once: 1, t: 'Removing built-in apps', w: 'Removing the apps this device does not need',
      d: 'Takes consumer apps like Xbox, Solitaire and Bing News out of Windows before anyone signs in.', n: 'Nothing', def: { packages: APPS11 } },
    'office-install': { l: 'Install Microsoft 365 Apps', c: 'apps', lane: 'fb', once: 1, gate: 'Microsoft 365 Apps', t: 'Installing Microsoft 365 Apps',
      w: 'Starting the Microsoft 365 Apps install; it carries on while setup continues', d: 'Installs Office from an Office Deployment Tool XML in the background at first boot. The ready check waits for it.',
      n: 'An Office Deployment Tool configuration (XML)', def: { background: true, timeoutMinutes: 45 } },
    'intune-app': { l: 'Install an Intune app', c: 'apps', lane: 'fb', soonOk: 1, gate: 'Company apps', t: 'Installing company apps', w: 'Installing an app from the task sequence',
      d: 'Installs a Win32 app package (.intunewin) at first boot, before the ready check. Other apps come from IntuneSync after the join.',
      n: 'A .intunewin package in the Content Library, and its install command', def: { timeoutMinutes: 15 } },
    'secure-client': { l: 'Cisco Secure Client', c: 'apps', lane: 'fb', once: 1, soonOk: 1, gate: 'Cisco Secure Client', t: 'Setting up Cisco Secure Client', w: 'Installing the VPN and its profile',
      d: 'Installs the company VPN at first boot, so a remote laptop can reach the company network for its first sign-in.', n: 'The VPN installer (MSI) and its profile (XML) in the Content Library' },
    'branding': { l: 'Lock screen and wallpaper', c: 'branding', lane: 'fb', once: 1, gate: 'Lock screen and wallpaper', t: 'Applying the company look', w: 'Setting the lock screen and wallpaper',
      d: 'Sets the company lock screen and wallpaper images.', n: 'Images in the Content Library, or upload them here', coe: 1 },
    'gate': { l: 'Ready check', c: 'finish', lane: 'anchor', once: 1, t: 'Running the final checks', w: 'Making sure everything is in place before sign-in',
      d: 'Waits until every ready check passes, then shows Ready. Sign-in opens after it.', n: 'Nothing' },
    'log-upload': { l: 'Upload logs', c: 'finish', lane: 'end', once: 1, t: 'Saving the setup logs', w: 'Uploading the logs for IT',
      d: 'Sends the job\'s logs to Azure for IT, with secrets removed.', n: 'Nothing', coe: 1 },
    'user-restore': { l: 'Put the user\'s files back', c: 'finish', lane: 'fb', once: 1, t: 'Putting the user\'s files back', w: 'Copying the files back for the same user',
      d: 'Puts the copied files back for the same user.', n: 'A Copy the user\'s files off step', when: [{ 'var': 'KeepUserData', exists: true }] },
    'dashboard': { l: 'Dashboard display', c: 'finish', lane: 'fb', once: 1, t: 'Setting up the dashboard display', w: 'Waiting for the technician to pick the dashboard and type its password',
      d: 'Makes the device a dashboard display: the technician picks a dashboard and types the password of its service account, then Windows signs in by itself and opens the pages full screen.',
      n: 'Dashboards picked from the Dashboards list', def: { dashboardIds: [] } },
    'repair-offline': { l: 'Repair in the boot image', c: 'join', lane: 'anchor', once: 1, t: 'Removing the broken enrollment', w: 'Removing the broken enrollment. Nothing is erased.',
      d: 'Unlocks the drive with its BitLocker recovery key, saves a copy of what it removes, then removes the broken Intune enrollment while Windows is not running. Nothing is erased.', n: 'A repair sequence (Enrollment Repair)' },
    'repair-online': { l: 'Repair in Windows before sign-in', c: 'join', lane: 'anchor', once: 1, t: 'Joining Microsoft Entra and Intune again', w: 'Joining again before anyone signs in',
      d: 'Leaves the old Entra join, applies the enrollment package, then confirms the Entra join and the first Intune check-in before anyone signs in.', n: 'A Repair in the boot image step and a restart before it' },
    'wait': { l: 'Wait', c: 'finish', lane: 'free', t: 'Waiting', w: '', d: 'Pauses for a number of seconds, for a device that needs a moment.', n: 'Nothing', def: { seconds: 30 } },
    'power-off': { l: 'Power off', c: 'finish', lane: 'end', once: 1, t: 'Turning off', w: 'The wipe is recorded; this device turns off', d: 'Turns the device off at the end, for wipe sequences.', n: 'Nothing' }
  };
  // The Add a step catalog, grouped by purpose. drivers:fb is the first boot half of the drivers (it installs what the boot image staged).
  var CATS = [['disk', 'Prepare the disk', 'Read the device and get its drives ready.'], ['windows', 'Windows', 'Put Windows on the disk and set it up.'],
    ['drivers', 'Drivers and firmware', 'The maker\'s drivers and BIOS settings.'], ['join', 'Join and enroll', 'Every join must succeed before imaging carries on.'],
    ['company', 'Company settings', 'Settings, accounts and scripts for every device.'], ['apps', 'Apps', 'Most software comes from IntuneSync after the device joins.'],
    ['branding', 'Branding', 'The company look on the lock screen and desktop.'], ['finish', 'Finish', 'The ready check, the logs and the end of the job.']];
  var CATALOG = ['facts', 'partition', 'secure-erase', 'user-capture', 'windows-apply', 'unattend', 'stage-firstboot', 'restart', 'windows-update', 'drivers', 'drivers:fb', 'bios-settings',
    'oem-updates', 'provisioning-package', 'offline-domain-join', 'repair-offline', 'repair-online', 'registry', 'local-admin', 'sign-in-screen', 'run-script', 'secret-check', 'appx-remove', 'office-install', 'intune-app',
    'secure-client', 'branding', 'gate', 'log-upload', 'user-restore', 'dashboard', 'wait', 'power-off'];
  var RO = ['repair-offline', 'restart', 'repair-online', 'log-upload'], REPT = { 'repair-offline': 1, 'repair-online': 1 };
  var RBAND = { boot: 'In the Nimbus boot image, before Windows starts. Nothing is erased.', first: 'In Windows, before anyone can sign in' };
  var BANDS = [{ k: 'boot', n: 'Boot image', sub: 'Before Windows is installed, from the Nimbus boot image' }, { k: 'install', n: 'Install Windows', sub: 'Windows goes onto the disk and is set up before it first starts' },
    { k: 'first', n: 'First boot', sub: 'In the new Windows, after the restart' }, { k: 'ready', n: 'Ready check', sub: 'Sign-in opens when every check passes' }];
  // Where a step runs, at the start of its live sentence.
  var WHEN_BAND = { boot: 'Before Windows is installed', install: 'While Windows is set up', first: 'At first boot', ready: 'At the end' };
  var LANE = { disk: 'Boot image, before Apply Windows', pe: 'Install Windows (boot image)', fb: 'First boot', any: 'Install Windows or First boot', end: 'After the restart into Windows', free: 'Anywhere' };
  var WHY = { disk: 'It runs in the boot image, before Apply Windows.', pe: 'It runs in the boot image, between Apply Windows and Stage first boot.',
    fb: 'It runs in Windows after the restart, before the Ready check.', any: 'It runs after Apply Windows and before the Ready check.', end: 'It runs after the restart into Windows.',
    anchor: 'This step has a fixed place in every sequence.', free: '' };
  // Device facts for conditions, in words. enum: pick from a list; flag: set or not; text: typed.
  var FACTS = [{ v: 'Vendor', l: 'Maker', k: 'enum', o: [['lenovo', 'Lenovo'], ['dell', 'Dell'], ['other', 'Any other maker']] },
    { v: 'FormFactor', l: 'Form factor', k: 'enum', o: [['laptop', 'Laptop'], ['desktop', 'Desktop']] }, { v: 'LabVirtual', l: 'Virtual machine (lab)', k: 'flag' },
    { v: 'NimbusOffice', l: 'Started on the office network', k: 'enum', o: [['true', 'Yes'], ['false', 'No']] },
    { v: 'JoinMethod', l: 'Join method', k: 'enum', o: [['entra', 'Entra'], ['hybrid', 'Hybrid (domain)']] }, { v: 'KeepUserData', l: 'Technician keeps the user\'s files', k: 'flag' },
    { v: 'ModelName', l: 'Model name', k: 'text', ph: 'ThinkPad T14 Gen 5' }, { v: 'Model', l: 'Model number', k: 'text', ph: '21MC' },
    { v: 'Manufacturer', l: 'Manufacturer', k: 'text', ph: 'LENOVO' }, { v: 'WindowsRelease', l: 'Windows release', k: 'text', ph: '25H2' }, { v: 'MemoryGB', l: 'Memory in GB', k: 'text', ph: '16' }];
  var FACT = {};
  FACTS.forEach(function (f) { FACT[f.v] = f; });
  var TESTS_BY = { 'enum': [['in', 'is one of'], ['notEquals', 'is not']], flag: [['exists', 'is']],
    text: [['equals', 'is'], ['notEquals', 'is not'], ['in', 'is one of'], ['match', 'matches the pattern'], ['exists', 'is set']] };
  var LENOVO_SET = { SecureBoot: ['Secure Boot', ['Enable', 'Disable']], WakeOnLAN: ['Wake on LAN', ['ACOnly', 'ACandBattery', 'Disable']],
    VirtualizationTechnology: ['Virtualization (VT-x)', ['Enable', 'Disable']], VTdFeature: ['VT-d (direct I/O)', ['Enable', 'Disable']],
    BootOrderLock: ['Boot order lock', ['Enable', 'Disable']], SecurityChip: ['Security chip (TPM)', ['Enable', 'Disable']] };
  var DELL_SET = { SecureBoot: ['Secure Boot', ['Enabled', 'Disabled']], WakeOnLan: ['Wake on LAN', ['LanOnly', 'LanWithPxeBoot', 'Disabled']],
    Virtualization: ['Virtualization (VT-x)', ['Enabled', 'Disabled']], VtForDirectIo: ['VT for direct I/O', ['Enabled', 'Disabled']],
    TpmSecurity: ['TPM security', ['Enabled', 'Disabled']], UefiNwStack: ['UEFI network stack', ['Enabled', 'Disabled']] };
  var MAKER = { lenovo: 'Lenovo', dell: 'Dell', hp: 'HP', microsoft: 'Surface' };
  var APPN = { 'Microsoft.BingNews': 'Bing News', 'Microsoft.BingWeather': 'Bing Weather', 'Microsoft.GamingApp': 'Xbox app', 'Microsoft.Xbox*': 'Every Xbox app',
    'Microsoft.MicrosoftSolitaireCollection': 'Solitaire', 'Microsoft.ZuneMusic': 'Media Player', 'Microsoft.ZuneVideo': 'Movies and TV', 'Microsoft.GetHelp': 'Get Help',
    'Microsoft.People': 'People', 'Clipchamp.Clipchamp': 'Clipchamp', 'Microsoft.549981C3F5F10': 'Cortana', 'Microsoft.WindowsFeedbackHub': 'Feedback Hub',
    'Microsoft.BingSearch': 'Bing Search', 'Microsoft.Todos': 'Microsoft To Do', 'Microsoft.YourPhone': 'Phone Link', 'Microsoft.WindowsMaps': 'Maps',
    'Microsoft.MicrosoftOfficeHub': 'Microsoft 365 hub app', 'Microsoft.PowerAutomateDesktop': 'Power Automate', 'MSTeams': 'Teams (free)' };
  var SUGGEST = ['Microsoft.WindowsFeedbackHub', 'Microsoft.BingSearch', 'Microsoft.Todos', 'Microsoft.YourPhone', 'Microsoft.WindowsMaps', 'Microsoft.MicrosoftOfficeHub', 'Microsoft.PowerAutomateDesktop'];
  var LANGS = [['en-US', 'English (United States)'], ['en-GB', 'English (United Kingdom)'], ['es-MX', 'Spanish (Mexico)'], ['fr-CA', 'French (Canada)'], ['de-DE', 'German (Germany)'], ['pt-BR', 'Portuguese (Brazil)']];
  var KEYB = [['0409:00000409', 'US'], ['0809:00000809', 'United Kingdom'], ['080a:0000080a', 'Latin American'], ['1009:00011009', 'Canadian Multilingual'], ['0407:00000407', 'German']];
  var TZS = ['Central Standard Time', 'Eastern Standard Time', 'Mountain Standard Time', 'US Mountain Standard Time', 'Pacific Standard Time', 'Alaskan Standard Time', 'Hawaiian Standard Time',
    'GMT Standard Time', 'Central Europe Standard Time', 'Central Standard Time (Mexico)'];
  var HIVES = [['HKLM\\SOFTWARE', 'This device (HKLM\\SOFTWARE)'], ['HKLM\\SYSTEM', 'This device, system part (HKLM\\SYSTEM)'], ['HKDU', 'Every new user (HKDU)']];
  var RTYPES = ['DWord', 'String', 'ExpandString', 'QWord', 'MultiString', 'Binary'];
  var TYPEW = { DWord: 'Whole number', String: 'Text', ExpandString: 'Text with variables', QWord: 'Large number', MultiString: 'List of text', Binary: 'Raw bytes' };
  var REGW = { DisableWindowsConsumerFeatures: function () { return 'no consumer features'; }, DisableConsumerAccountStateContent: function () { return 'no consumer account content'; },
    DisableAutomaticRestartSignOn: function () { return 'no automatic sign-in after a restart'; }, TaskbarAl: function (v) { return String(v) === '0' ? 'taskbar on the left' : 'taskbar in the center'; } };
  // Common Windows settings in plain words, each one registry value behind the scenes (Change a Windows setting). ch: a
  // choice of values; path: a file path typed in; risk: weaker security, flagged Less secure. HKDU is every new user's profile.
  var EXPL = 'HKDU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', CLOUD = 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent', DESK = 'HKDU\\Control Panel\\Desktop';
  var WCAT = [['all', 'All'], ['task', 'Taskbar'], ['apps', 'Apps and tips'], ['sign', 'Sign-in and security'], ['desk', 'Desktop and lock screen'], ['files', 'Files and power']];
  var WSET = [
    { id: 'secs', c: 'task', n: 'Show seconds on the taskbar clock', d: 'The clock reads 10:42:07 instead of 10:42.', say: 'show seconds on the taskbar clock', kw: 'time clock', key: EXPL, vn: 'ShowSecondsInSystemClock', t: 'DWord', v: 1 },
    { id: 'align', c: 'task', n: 'Taskbar position', d: 'Where the Start button and pinned apps sit.', ch: [['0', 'On the left'], ['1', 'In the center']], v: 0, kw: 'start menu align left center', key: EXPL, vn: 'TaskbarAl', t: 'DWord',
      say: function (v) { return String(v) === '1' ? 'put the taskbar in the center' : 'put the taskbar on the left'; } },
    { id: 'search', c: 'task', n: 'Search on the taskbar', d: 'A full search box, just an icon, or nothing.', ch: [['0', 'Hidden'], ['1', 'Icon only'], ['2', 'Search box']], v: 0, kw: 'find search box hide', key: 'HKDU\\Software\\Microsoft\\Windows\\CurrentVersion\\Search', vn: 'SearchboxTaskbarMode', t: 'DWord',
      say: function (v) { return { '1': 'show search on the taskbar as an icon', '2': 'show the full search box on the taskbar' }[String(v)] || 'hide the search box on the taskbar'; } },
    { id: 'taskview', c: 'task', n: 'Hide the Task view button', d: 'Removes the button that shows every open window.', say: 'hide the Task view button', kw: 'windows', key: EXPL, vn: 'ShowTaskViewButton', t: 'DWord', v: 0 },
    { id: 'widgets', c: 'task', n: 'Turn off Widgets', d: 'No news and weather panel on the taskbar.', say: 'turn off Widgets', kw: 'news weather', key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Dsh', vn: 'AllowNewsAndInterests', t: 'DWord', v: 0 },
    { id: 'chat', c: 'task', n: 'Turn off Chat on the taskbar', d: 'Removes the personal Teams Chat icon. The company Teams app is not affected.', say: 'turn off Chat on the taskbar', kw: 'teams chat icon', key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Windows Chat', vn: 'ChatIcon', t: 'DWord', v: 3 },
    { id: 'consumer', c: 'apps', n: 'Turn off consumer features and suggested apps', d: 'Windows installs no suggested games or consumer apps.', say: 'turn off consumer features and suggested apps', kw: 'suggestions games candy', key: CLOUD, vn: 'DisableWindowsConsumerFeatures', t: 'DWord', v: 1 },
    { id: 'acct', c: 'apps', n: 'Turn off consumer account content', d: 'No personal Microsoft account suggestions in Start and Settings.', say: 'turn off consumer account content', kw: 'microsoft account', key: CLOUD, vn: 'DisableConsumerAccountStateContent', t: 'DWord', v: 1 },
    { id: 'tips', c: 'apps', n: 'Turn off Windows tips', d: 'No tips or Get started pop-ups after sign-in.', say: 'turn off Windows tips', kw: 'welcome pop-up suggestions', key: CLOUD, vn: 'DisableSoftLanding', t: 'DWord', v: 1 },
    { id: 'ntlm', c: 'sign', n: 'Allow older apps to use NTLMv1 sign-in', d: 'Windows 11 24H2 and later block it. Keep it only while an older app still needs it.', say: 'allow older apps to use NTLMv1 sign-in', risk: 1, kw: 'ntlm single sign-on sso legacy', key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Lsa\\MSV1_0', vn: 'BlockNtlmv1SSO', t: 'DWord', v: 0 },
    { id: 'arso', c: 'sign', n: 'No automatic sign-in after a restart', d: 'After an update restart, Windows waits for the person to sign in.', say: 'stop automatic sign-in after a restart', kw: 'update restart', key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System', vn: 'DisableAutomaticRestartSignOn', t: 'DWord', v: 1 },
    { id: 'blpin', c: 'sign', n: 'Allow a BitLocker PIN on tablets', d: 'Tablets and 2-in-1s can type a BitLocker PIN or password before Windows starts.', say: 'allow a BitLocker PIN on tablets', kw: 'bitlocker preboot pin slate touch keyboard', key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\FVE', vn: 'OSEnablePrebootInputProtectorsOnSlates', t: 'DWord', v: 1 },
    { id: 'lockimg', c: 'desk', n: 'Set the lock screen picture', d: 'The picture on the lock screen. The file must already be on the device, for example from the Company wallpapers step.', path: 1, kw: 'lock screen image picture background', key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Personalization', vn: 'LockScreenImage', t: 'String', v: '', ph: 'C:\\Windows\\Web\\Wallpaper\\LockScreen.jpg',
      say: function (v) { return v ? 'set the lock screen picture to ' + fileOf(v) : 'set the lock screen picture'; } },
    { id: 'wall', c: 'desk', n: 'Set the default desktop wallpaper', d: 'Every new user starts with this picture. The file must already be on the device.', path: 1, kw: 'wallpaper background desktop picture', key: DESK, vn: 'Wallpaper', t: 'String', v: '', ph: 'C:\\Windows\\Web\\Wallpaper\\Desktop.jpg',
      say: function (v) { return v ? 'set the desktop wallpaper to ' + fileOf(v) : 'set the desktop wallpaper'; } },
    { id: 'wfill', c: 'desk', n: 'Wallpaper fills the screen', d: 'The wallpaper is stretched to fill the screen.', say: 'make the wallpaper fill the screen', kw: 'wallpaper style stretch', key: DESK, vn: 'WallpaperStyle', t: 'String', v: '10' },
    { id: 'wtile', c: 'desk', n: 'Wallpaper is not tiled', d: 'The wallpaper shows once, never repeated.', say: 'stop the wallpaper from tiling', kw: 'wallpaper tile', key: DESK, vn: 'TileWallpaper', t: 'String', v: '0' },
    { id: 'ext', c: 'files', n: 'Show file name extensions', d: 'Files show as Report.pdf, not just Report.', say: 'show file name extensions', kw: 'file explorer', key: EXPL, vn: 'HideFileExt', t: 'DWord', v: 0 },
    { id: 'thispc', c: 'files', n: 'Open File Explorer to This PC', d: 'Instead of Home and recent files.', say: 'open File Explorer to This PC', kw: 'file explorer', key: EXPL, vn: 'LaunchTo', t: 'DWord', v: 1 },
    { id: 'fast', c: 'files', n: 'Turn off Fast Startup', d: 'Shut down really shuts down, so updates and drivers finish cleanly.', say: 'turn off Fast Startup', kw: 'shutdown hibernate boot power', key: 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power', vn: 'HiberbootEnabled', t: 'DWord', v: 0 }
  ];
  // A path as its file name, so a sentence stays short.
  function fileOf(v) { return String(v).replace(/^.*[\\\/]/, ''); }
  var WBY = {};
  WSET.forEach(function (w) { WBY[w.id] = w; });
  // What should this step do? Plain goals (Repair only in a repair version), each with the step types it leads to.
  var GOALS = [
    { k: 'repair', n: 'Repair an enrollment', i: 'join', d: 'Remove a broken Intune enrollment and join again, with nothing erased. These steps run only in a repair sequence.', eg: ['Repair in the boot image', 'Repair in Windows'],
      types: ['repair-offline', 'restart', 'repair-online', 'log-upload'], kw: 'repair fix broken enrollment entra intune rejoin' },
    { k: 'win', n: 'Change a Windows setting', i: 'company', d: 'Turn a Windows option on or off, for this device or for everyone who signs in.', eg: ['Show seconds on the clock', 'Taskbar on the left'], types: ['registry'],
      kw: 'windows setting registry taskbar clock start menu ntlm consumer explorer policy option widgets chat tips bitlocker lock screen wallpaper' },
    { k: 'app', n: 'Install an app', i: 'apps', d: 'Only for an app that must be there at the first sign-in. Everything else arrives from IntuneSync after the device joins.', eg: ['Cisco Secure Client', 'Microsoft 365 Apps'],
      types: ['intune-app', 'office-install', 'secure-client', 'appx-remove'], kw: 'install app software vpn cisco office 365 package intunewin teams remove built-in' },
    { k: 'script', n: 'Run a company script', i: 'script', d: 'Run a script IT has published, and answer its questions in plain words.', eg: ['A script from the Content Library', 'Your team\'s own steps'], types: ['run-script', 'custom'],
      kw: 'run script powershell company ps1 step library custom' },
    { k: 'bios', n: 'Set BIOS options', i: 'drivers', d: 'Options on Lenovo and Dell, set before Windows starts.', eg: ['Turn on Secure Boot', 'Wake on LAN'], types: ['bios-settings', 'oem-updates'],
      kw: 'bios firmware secure boot tpm wake on lan lenovo dell uefi virtualization update' },
    { k: 'join', n: 'Join and enroll', i: 'join', d: 'Join Microsoft Entra or the company domain, so the device gets its apps and policies.', eg: ['Entra and Intune', 'The company domain'],
      types: ['provisioning-package', 'offline-domain-join', 'local-admin'], kw: 'join enroll entra intune domain hybrid azure ad local admin administrator' },
    { k: 'brand', n: 'Show company branding', i: 'branding', d: 'The company lock screen, wallpaper and a blank sign-in screen.', eg: ['Lock screen picture', 'Blank sign-in screen'],
      types: ['branding', 'sign-in-screen'], kw: 'branding wallpaper lock screen logo sign-in screen picture background' },
    { k: 'wait', n: 'Wait or check something', i: 'clock', d: 'Restart, pause for a moment, or make sure a stored password can be reached.', eg: ['Restart', 'Wait 30 seconds'], types: ['restart', 'wait', 'secret-check'],
      kw: 'wait pause restart reboot check secret password delay' },
    { k: 'dash', n: 'Show a dashboard', i: 'display', d: 'Make the device a wall display: Windows signs in by itself and opens the dashboard pages full screen.', eg: ['A status board on a TV', 'Pages that turn every minute'],
      types: ['dashboard'], kw: 'dashboard display kiosk tv wall screen board auto sign-in autologon edge teams' }
  ];
  // Verbs a step summary starts with, so "Installs the app" reads "install the app" after "This step will".
  var VERB = {};
  ['read', 'erase', 'copy', 'purge', 'clear', 'download', 'remove', 'install', 'add', 'run', 'join', 'set', 'write', 'restart', 'put', 'wait', 'check', 'turn', 'send', 'change',
    'open', 'hold', 'show', 'make', 'apply', 'carry', 'enroll', 'record', 'leave', 'update', 'keep', 'stop', 'ask', 'sign'].forEach(function (b) { VERB[/[^aeiou]y$/.test(b) ? b.slice(0, -1) + 'ies' : b + 's'] = b; });
  // Outline icons (24 by 24, stroke in the text colour), by purpose and by action.
  var ICO = {
    disk: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 14.5h18M16.5 17h1.5"/>',
    windows: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
    drivers: '<rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5"/>',
    join: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8.5-8.5M16 7l2.5 2.5M13.5 9.5l2 2"/>',
    company: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    apps: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M16.5 13.5v6M13.5 16.5h6"/>',
    branding: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-4.5-4.5L8 19"/>',
    finish: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.2l2.4 2.4 4.6-5"/>',
    grip: '<circle cx="9" cy="6" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.4" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.4" fill="currentColor" stroke="none"/>',
    lock: '<rect x="5.5" y="11" width="13" height="9" rx="2"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>', plus: '<path d="M12 5v14M5 12h14"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
    reset: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4h4"/>',
    compare: '<rect x="3.5" y="4.5" width="7" height="15" rx="1.5"/><rect x="13.5" y="4.5" width="7" height="15" rx="1.5"/><path d="M6 9h2M16 9h2M16 12.5h2"/>',
    branch: '<circle cx="6" cy="6" r="2"/><path d="M6 8v4a4 4 0 0 0 4 4h6"/><path d="M14 13l3 3-3 3"/>',
    warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.2v.3"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.3"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5"/>', copy: '<rect x="8" y="8" width="11.5" height="11.5" rx="2"/><path d="M5 15.5V5.5a1 1 0 0 1 1-1h10"/>',
    script: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M7 9.5l3 2.5-3 2.5M12.5 15h4.5"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    chev: '<path d="M9.5 6l6 6-6 6"/>', back: '<path d="M14.5 6l-6 6 6 6"/>', text: '<path d="M4 6.5h16M4 12h10M4 17.5h13"/>',
    display: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/>'
  };
  function ico(n, s) { return '<svg class="tb-i" width="' + (s || 18) + '" height="' + (s || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICO[n] || '') + '</svg>'; }
  var RTO = [{ k: 'timeoutMinutes', l: 'Give up after (minutes)', t: 'number', e: true, adv: true, ph: 'The engine\'s own limit', h: 'From 5 to 120. If the step is still running then, the job stops as Needs attention.' }];
  // Each step type's questions, in plain words with the usual answers filled in. adv: a raw detail, shown under Advanced
  // with its one-line explanation (h). rcbool: a yes or no asked as two cards (o: [value, answer, what it means]).
  var FIELDS = {
    'dashboard': [{ k: 'dashboards', t: 'dashboards' },
      { k: 'keepHello', l: 'Keep the Windows Hello PIN set-up', t: 'bool', d: false, adv: true, h: 'Off is the usual answer: the device turns the PIN set-up off, so it never stops the automatic sign-in.' },
      { k: 'domain', l: 'Sign-in domain', t: 'text', adv: true, ph: 'AzureAD', h: 'The domain part of the automatic sign-in. Empty means AzureAD, the usual answer for a Microsoft 365 account.' },
      { k: 'allowLocal', l: 'Allow a stand-in local account', t: 'bool', d: false, adv: true, lab: true, h: 'Lab only. The technician may type a local Windows account instead of a Microsoft 365 account, for a test.' },
      { k: 'createLocal', l: 'Create the stand-in local account', t: 'bool', d: false, adv: true, lab: true, h: 'Lab only. The device makes the local account when it is not there yet.' }],
    'repair-offline': RTO, 'repair-online': RTO,
    'wait': [{ k: 'seconds', l: 'How many seconds should it wait?', t: 'number', ph: '30', h: 'From 1 to 3600. 30 seconds is usually enough for a device that needs a moment.' }],
    'partition': [{ k: 'targetDisk', l: 'Which drive gets Windows?', t: 'choice', o: [['fastest', 'The fastest drive (NVMe first; the largest when several are as fast)'], ['largest', 'The largest drive'],
        ['smallest', 'The smallest drive'], ['previous', 'The drive that held Windows before']] },
      { k: 'allDisks', l: 'Erase every other internal drive too', t: 'bool', d: true, h: 'USB drives and SD cards are never touched.' },
      { k: 'otherDisks', l: 'What happens to the other drives?', t: 'choice', o: [['data', 'Each gets one empty Data drive'], ['empty', 'They are left without partitions']] },
      { k: 'minSizeGB', l: 'Smallest drive Windows may use, in GB', t: 'number', adv: true, ph: '60', h: 'From 32 to 4096. A smaller drive is never picked for Windows. Empty means 60 GB.' }],
    'secret-check': [{ k: 'name', l: 'Which stored password should it check?', t: 'secret' }],
    'local-admin': [{ k: 'account', l: 'Which account?', t: 'account' }, { k: 'secret', l: 'Where its password comes from', t: 'secret' }],
    'sign-in-screen': [{ k: 'hideLastUser', l: 'Open with nobody shown as signed in', t: 'bool', d: true, h: 'The person types their own name at the first sign-in.' }],
    'run-script': [{ k: 'arguments', l: 'Extra settings passed to the script', t: 'text', mono: true, adv: true, ph: '-Plan Balanced', h: 'Only when the script\'s author says it takes some. They are shown on the job page, so never a password.' },
      { k: 'timeoutMinutes', l: 'Give up after (minutes)', t: 'number', adv: true, ph: '30', h: 'From 1 to 240. If the script is still running then, Nimbus stops it and follows If it does not work.' }],
    'branding': [{ k: 'lockScreen', l: 'Lock screen picture', t: 'content', kind: 'image' }, { k: 'wallpaper', l: 'Desktop wallpaper', t: 'content', kind: 'image' }],
    'intune-app': [{ k: 'package', l: 'Which app package?', t: 'pkg', kind: 'intunewin' },
      { k: 'command', l: 'How does it install?', t: 'text', mono: true, e: true, ph: 'powershell.exe -ExecutionPolicy Bypass -NoProfile -File Install.ps1',
        h: 'Copy the install command the app has in Intune. It runs as the system account from the unpacked package.' },
      { k: 'check', t: 'proof' },
      { k: 'background', l: 'Does sign-in wait for it?', t: 'rcbool', d: false, o: [[false, 'Yes, Ready waits for it', 'For an app people need the moment they sign in.'],
        [true, 'No, it finishes in the background', 'Ready does not wait. Nimbus checks it afterwards and tries again if needed.']] },
      { k: 'waitMinutes', l: 'Keep checking for up to (minutes)', t: 'number', e: true, ph: '45', bgOnly: true,
        h: 'From 5 to 120, counted from the start of the install. If the app is still not there then, the job page shows a warning and IT gets an alert.' },
      { k: 'timeoutMinutes', l: 'Give up after (minutes)', t: 'number', e: true, adv: true, ph: '15', h: 'From 1 to 120. If the install is still running then, the job stops as Needs attention, with Retry.' }],
    'office-install': [{ k: 'config', t: 'officecfg' },
      { k: 'background', l: 'Does setup wait for Office?', t: 'rcbool', d: true, o: [[true, 'No, it installs in the background', 'The next steps start while Office installs. The ready check still waits for it.'],
        [false, 'Yes, setup waits here', 'Nothing else runs until Office is installed.']] },
      { k: 'timeoutMinutes', l: 'Give up after (minutes)', t: 'number', e: true, adv: true, ph: '45', h: 'From 5 to 120. Empty means 45 minutes.' }],
    'secure-client': [{ k: 'core', l: 'The VPN installer (MSI)', t: 'pkg', kind: 'msi', h: 'Cisco\'s core VPN pre-deploy installer, like cisco-secure-client-win-5.1.18.314-core-vpn-predeploy-k9.msi. It installs when the device has no Secure Client or an older one.' },
      { k: 'firstSignIn', l: 'How does a remote laptop sign in the first time?', t: 'choice', o: [['connect', 'A Connect screen (the usual answer)'], ['start-before-logon', 'Start Before Logon'], ['off', 'Nothing extra']],
        hs: { connect: 'The device shows a Connect screen: the user connects Cisco Secure Client the usual way and signs in once with the company account, then the sign-in screen works away from the office.',
          'start-before-logon': 'Needs a VPN connection that does not use SAML. The Windows sign-in screen gets a Network sign-in button until the first sign-in, then a one-time task removes the module.',
          off: 'Secure Client is installed with nothing extra for the first sign-in, so a remote laptop needs the office network for its first sign-in.' } },
      { k: 'sbl', l: 'The Start Before Login module (MSI)', t: 'pkg', kind: 'msi', h: 'Cisco\'s SBL pre-deploy installer, the same version as the VPN installer. It is used only when the first sign-in uses Start Before Logon.' },
      { k: 'profile', l: 'The VPN profile (XML)', t: 'pkg', kind: 'vpn_profile', h: 'The VPN profile the device uses. Its contents are never shown in Nimbus, since it holds internal host names.' },
      { k: 'version', l: 'Secure Client version', t: 'text', mono: true, e: true, adv: true, ph: '5.1.18.314', h: 'Both installers must be this version; the device checks each one before it installs. Empty means the VPN installer\'s version from the Content Library.' },
      { k: 'profileName', l: 'Profile file name on the device', t: 'text', mono: true, e: true, adv: true, ph: 'The uploaded file name', h: 'Saved in C:\\ProgramData\\Cisco\\Cisco Secure Client\\VPN\\Profile. Empty means the name of the uploaded profile file.' },
      { k: 'timeoutMinutes', l: 'Give up after (minutes)', t: 'number', e: true, adv: true, ph: '10', h: 'From 1 to 60. A longer install stops the job as Needs attention, with Retry.' }],
    'provisioning-package': [{ k: 'secret', l: 'The enrollment package (kept in Device Secrets)', t: 'secret' },
      { k: 'sha256', l: 'The package fingerprint (SHA-256)', t: 'text', adv: true, h: 'Recommended. The device checks the package against it before it uses it.' }],
    'offline-domain-join': [{ k: 'domain', l: 'Which domain?', t: 'text', ph: '{{DomainName}}', h: 'Usually the sequence variable {{DomainName}}.' },
      { k: 'ou', l: 'Which Active Directory folder (OU)?', t: 'text', ph: '{{DomainOU}}', h: 'Where the computer account goes. Usually the sequence variable {{DomainOU}}.' }],
    'oem-updates': [{ k: 'bios', l: 'Include BIOS and firmware updates', t: 'bool', d: true }, { k: 'maxRounds', l: 'Rounds at most', t: 'number', adv: true, ph: '3', h: 'From 1 to 10. Each round installs what the maker offers, then checks again.' }],
    'user-capture': [{ k: 'maxGB', l: 'Largest copy allowed, in GB', t: 'number', ph: '50', h: 'From 1 to 500. A bigger profile stops the job before anything is erased.' }, { k: 'skipOneDrive', l: 'Leave out folders already in OneDrive', t: 'bool', d: true }],
    'secure-erase': [{ k: 'method', l: 'How should each drive be erased?', t: 'choice', o: [['purge', 'Purge (NIST 800-88): the drive erases itself'], ['clear', 'Clear: one overwrite pass']] },
      { k: 'fallback', l: 'What if a drive cannot purge?', t: 'choice', o: [['bios', 'Use the maker\'s BIOS wipe'], ['overwrite', 'Overwrite once and report Clear'], ['stop', 'Stop and ask']] },
      { k: 'verifySamples', l: 'Sectors checked per drive', t: 'number', adv: true, ph: '4096', h: 'From 64 to 1,000,000. More sectors take longer and prove more.' }],
    'windows-update': [{ k: 'drivers', l: 'Include Microsoft\'s driver and firmware updates (all of a Surface\'s)', t: 'bool', d: true },
      { k: 'maxRounds', l: 'Rounds at most', t: 'number', adv: true, ph: '5', h: 'From 1 to 10.' }, { k: 'maxMinutes', l: 'Minutes at most', t: 'number', adv: true, ph: '90', h: 'From 10 to 240.' }]
  };
  // The heading over a step's own questions.
  var QT = { registry: 'Which settings?', 'run-script': 'Which script?', 'bios-settings': 'Which BIOS options?', 'appx-remove': 'Which built-in apps go?', partition: 'How should the drives be set up?',
    unattend: 'Language, keyboard and time zone', 'intune-app': 'Which app, and how does it install?', 'office-install': 'Which Office setup?', 'secure-client': 'Which VPN files?',
    'provisioning-package': 'Which enrollment package?', 'offline-domain-join': 'Which domain?', 'local-admin': 'Which account?', wait: 'How long?', 'secret-check': 'Which stored password?',
    branding: 'Which pictures?', 'sign-in-screen': 'How should sign-in look?', 'windows-update': 'What should it update?', 'oem-updates': 'What should it update?', 'user-capture': 'How much should it copy?',
    'secure-erase': 'How should the drives be erased?', custom: 'Answer its questions', dashboard: 'Which dashboards?' };
  var VARS = ['Vendor', 'Manufacturer', 'Model', 'ModelName', 'FormFactor', 'MemoryGB', 'Finish', 'WindowsRelease', 'WindowsBuild', 'FirmwareType', 'SecureBoot',
    'TpmPresent', 'TpmVersion', 'BiosVersion', 'DiskCount', 'DeviceName', 'Serial', 'SequenceName', 'NimbusOffice'];
  var VAR_HELP = { NimbusOffice: 'True when the device started on an office network (a site\'s subnet, or the company domain and a domain controller).' };
  var STATE = { draft: ['badge-neutral', 'Draft'], awaiting_approval: ['badge-warning', 'Awaiting approval'], approved: ['badge-success', 'Approved'], retired: ['badge-neutral', 'Retired'] };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function when(iso) { var d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) + ', ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function note(kind, text) { $('tbNote').innerHTML = text ? '<div class="nim-msg ' + kind + '">' + esc(text) + '</div>' : ''; }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function api(method, path, body) {
    return fetch(D.api + path, { method: method, credentials: 'same-origin', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' },
      body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        var err = j && j.error ? j.error.message : '';
        if (j && j.result && typeof j.result === 'object') j = j.result;
        return { status: r.status, json: j, error: err || (r.status < 300 ? '' : 'HTTP ' + r.status) };
      });
    }, function () { return { status: 0, json: null, error: 'ServiceNow did not answer. Your changes are still on this page.' }; });
  }
  function editable() { return !!(M && M.version && M.version.state === 'draft'); }
  function phaseOf(s) { return s.phase === 'firstboot' ? 'firstboot' : 'winpe'; }
  function winLabel(r) { return !r ? '' : r === 'W11' || r === 'W10' ? 'Newest Windows ' + r.slice(1) : /^W10 /i.test(r) ? 'Windows 10 ' + r.slice(4) : 'Windows 11 ' + r; }
  function getPath(o, path) { var parts = path.split('.'), x = o; for (var i = 0; i < parts.length; i++) { if (!x || typeof x !== 'object') return undefined; x = x[parts[i]]; } return x; }
  function setPath(o, path, v) {
    var parts = path.split('.'), x = o;
    for (var i = 0; i < parts.length - 1; i++) { if (!x[parts[i]] || typeof x[parts[i]] !== 'object') x[parts[i]] = {}; x = x[parts[i]]; }
    if (v === undefined || v === '') delete x[parts[parts.length - 1]]; else x[parts[parts.length - 1]] = v;
    if (parts.length === 2 && x && !Object.keys(x).length) delete o[parts[0]];
  }
  function mark() { dirty = true; bar(); }
  function newId() { var n = 0; steps.concat(tpl()).forEach(function (s) { var m = /^s(\d+)/.exec(s.id || ''); if (m) n = Math.max(n, parseInt(m[1], 10)); }); return 's' + (n + 1); }

  // ---------- header and glance ----------
  function header() {
    var v = M.version, st = v ? STATE[v.state] || ['badge-info', v.state] : null;
    $('tbTitle').innerHTML = esc(seq.name) + ' ' + finishChip(seq.finish) +
      ' <button type="button" class="tb-rename" data-act="rename" title="Change the name, or whether it finishes Entra only or Hybrid">&#9998; Rename</button>';
    $('tbSub').textContent = seq.description || 'No description yet. Add one under Sequence; technicians see it on the device menu.';
    // The menu lists the newest 5 versions, plus the one open and the current one when they are older. History lists every version.
    var shown = M.versions.filter(function (x, i) { return i < 5 || x.current || (v && x.id === v.id); });
    var opts = shown.map(function (x) {
      return '<option value="' + esc(x.id) + '"' + (v && x.id === v.id ? ' selected="selected"' : '') + '>v' + esc(x.version) + ', ' + esc((STATE[x.state] || [0, x.state])[1]) + (x.current ? ', current' : '') + '</option>';
    }).join('') + (M.versions.length > shown.length ? '<option value="history">All ' + M.versions.length + ' versions, in History</option>' : '');
    var acts = '';
    if (v) {
      if (v.state === 'draft' && editable() && upToDate(copy(steps), copy(vars)).count) acts += '<button class="btn btn-secondary btn-sm" type="button" data-act="uptodate" title="Adds the default steps and settings this version does not have yet; keeps everything you changed">Bring Up to Date</button>';
      if (v.state === 'draft') acts += '<button class="btn btn-primary btn-sm" type="button" data-act="submit">Submit for Approval</button>';
      if (v.state === 'awaiting_approval') acts += '<button class="btn btn-secondary btn-sm" type="button" data-act="draft">Back to Draft</button>' + (M.canApprove ? '<button class="btn btn-primary btn-sm" type="button" data-act="approve">&#10004; Approve</button>' : '');
      var open = M.versions.some(function (x) { return x.state === 'draft' || x.state === 'awaiting_approval'; });
      if (!open && (v.state === 'approved' || v.state === 'retired')) acts += '<button class="btn btn-primary btn-sm" type="button" data-act="newversion">New version from v' + esc(v.version) + '</button>';
    }
    $('tbCtl').innerHTML = (opts ? '<select class="nim-in" id="tbVersion" style="width:auto">' + opts + '</select>' : '') + (st ? '<span class="badge ' + st[0] + '">' + esc(st[1]) + '</span>' : '') + acts;
  }
  // How the device finishes, in the same words everywhere: Entra only (cloud) or Hybrid (domain joined).
  function finishChip(f) {
    return '<span class="tb-finish ' + (f === 'hybrid' ? 'hy' : 'en') + '">' + (f === 'hybrid' ? '&#127970; Hybrid, domain joined' : '&#9729; Entra only') + '</span>';
  }
  // The one switch on this page (sequence header, step rows, every form): a track in the accent colour when on, neutral when
  // off, its words beside it. sw is a button (saved at once); swl wraps a checkbox that a form reads back.
  function sw(on, label, attrs, off, cls) {
    return '<button type="button" class="nm-sw' + (cls ? ' ' + cls : '') + '" role="switch" aria-checked="' + !!on + '"' + (attrs || '') + (off ? ' disabled="disabled"' : '') + '>' +
      '<span class="nm-swt" aria-hidden="true"></span><span class="nm-swx">' + label + '</span></button>';
  }
  function swl(id, on, label, help, attrs) {
    return '<label class="nm-swl" for="' + id + '"><input type="checkbox" role="switch" id="' + id + '" ' + (attrs || '') + (on ? ' checked="checked"' : '') + '/><span class="nm-swt" aria-hidden="true"></span>' +
      '<span><b>' + esc(label) + '</b>' + (help ? '<small>' + help + '</small>' : '') + '</span></label>';
  }
  // The whole sequence's switches, in plain words, saved on the sequence at once (never a new version).
  function ctlBlock() {
    var ready = !!seq.active, menu = !!seq.menu, cur = (M.versions || []).filter(function (x) { return x.current; })[0], ok = !!(cur && cur.state === 'approved');
    var rs = !ready ? 'Off. Nobody can start it from the device menu, a claim or an assignment.' : ok ? 'On. Technicians can start it on a device' + (seq.lab ? ', lab serials only' : '') + '.' :
      'On, but no version is approved yet, so it cannot start until an admin approves one.';
    var ms = !menu ? 'Hidden. Technicians do not see it in the list when they start a device.' : ready ? 'Shown. Technicians see it in the list when they start a device' + (seq.lab ? ', on lab serials' : '') + '.' :
      'Not shown yet: it appears once Ready to use is on.';
    var item = function (k, on, title, what, state, warn) {
      return '<div class="tb-sqi">' + sw(on, title, ' data-act="seqflag" data-k="' + k + '"', busyFlag, 'lg') + '<p class="tb-sqw">' + what + '</p><p class="tb-sqs ' + (on && !warn ? 'on' : 'off') + '">' + esc(state) + '</p></div>';
    };
    return '<section class="tb-sqctl" id="tbSqCtl" aria-label="This task sequence">' +
      item('active', ready, 'Ready to use', 'Turn it off to stop new jobs from using this sequence. Jobs already running finish.', rs, ready && !ok) +
      item('menu', menu, 'Shown on the device menu', 'Turn it off to take this sequence off the list technicians pick from when they start a device, at the bench or in ServiceNow.', ms, menu && !ready) +
      item('cleanGroups', seq.cleanGroups !== false, 'Remove the device from its old Intune_ groups on a reimage', 'At the start of each job, the device\'s previous Microsoft Entra record leaves its assigned groups with Intune_ in the name, so old apps do not come back. Dynamic groups are left alone, and the apps picked for this job still install.',
        seq.cleanGroups !== false ? 'On. Each removed group is listed on the job, so IT can put one back.' : 'Off. A reimaged device keeps its old Intune_ groups and their apps.', false) + '</section>';
  }
  var busyFlag = false;
  function setFlag(k) {
    if (busyFlag || !seq) return;
    var was = !!seq[k], v = !was, body = {};
    var draw = function () { var el = $('tbSqCtl'); if (el) { el.outerHTML = ctlBlock(); var b = document.querySelector('.nm-sw[data-k="' + k + '"]'); if (b) b.focus(); } };
    seq[k] = v; busyFlag = true; draw();
    body[k] = v;
    api('POST', '/sequences/' + encodeURIComponent(seq.id), body).then(function (r) {
      busyFlag = false;
      if (r.status !== 200) { seq[k] = was; draw(); toast(r.error || 'Not saved. Try again.', true); return; }
      if (M.sequence) M.sequence[k] = v;
      draw();
      toast(k === 'active' ? (v ? 'Ready to use. Technicians can start it now.' : 'Turned off. No new job can start it.') :
        k === 'cleanGroups' ? (v ? 'Old Intune_ groups are removed on a reimage.' : 'Old Intune_ groups are kept on a reimage.') : (v ? 'Shown on the device menu.' : 'Hidden from the device menu.'));
    });
  }
  // Lock screen and wallpaper on the page itself: see both, upload or drop new ones, without hunting for the step.
  // A picture set by a link or a variable (older versions): say where it comes from, or that it is empty.
  function brandFrom(p) {
    var m = p && p.url ? /^\{\{(\w+)/.exec(String(p.url)) : null;
    if (m) return vars[m[1]] ? 'From the ' + m[1] + ' variable' : 'None yet, Windows keeps its own';
    return p && p.url ? 'From a link' : 'None yet, Windows keeps its own';
  }
  function brandIndex() { var bi = -1; steps.forEach(function (s, i) { if (bi < 0 && s.type === 'branding') bi = i; }); return bi; }
  function brandCard() {
    var bi = brandIndex(), files = (LIB ? LIB.files : []).filter(function (x) { return x.kind === 'image'; }), ed = editable();
    var tile = function (k, l) {
      var p = bi >= 0 ? (steps[bi].params || {})[k] : null, id = p && p.content ? p.content : '', f = null;
      files.forEach(function (x) { if (x.id === id) f = x; });
      var src = PREVIEW[k] || (f && f.attachment ? '/sys_attachment.do?sys_id=' + encodeURIComponent(f.attachment) : '');
      return '<div class="tb-brand-tile' + (ed && bi >= 0 ? ' tb-drop' : '') + '"><div class="k">' + esc(l) + '</div>' +
        (src ? '<img class="tb-thumb" alt="' + esc(l) + '" src="' + esc(src) + '"/>' : '<div class="tb-thumb tb-none">' + esc(id ? 'Picked' : brandFrom(p)) + '</div>') +
        '<div class="nim-small" style="margin:0">' + (f ? esc(f.name + ' v' + f.version) : '') + '</div>' +
        (ed && bi >= 0 ? '<label class="btn btn-secondary btn-sm" style="cursor:pointer;margin:0" for="br_' + k + '">Upload ' + esc(l) + '</label>' +
          '<input type="file" accept="image/png,image/jpeg" id="br_' + k + '" data-upimg="' + k + '" data-uplabel="' + esc(l) + '" data-brandstep="' + bi + '" style="position:absolute;left:-9999px"/>' : '') + '</div>';
    };
    var why = '', act = '';
    if (bi < 0) why = 'This version has no Lock screen and wallpaper step.' + (ed ? ' Add it with Add a Step (Branding).' : '');
    else if (steps[bi].disabled) why = 'The Lock screen and wallpaper step is turned off in this version, so devices keep the Windows pictures.';
    if (!ed && M.version) {
      var draft = M.versions.filter(function (x) { return x.state === 'draft'; })[0];
      var waiting = M.versions.some(function (x) { return x.state === 'awaiting_approval'; });
      if (draft) act = '<button class="btn btn-primary btn-sm" type="button" data-act="brandopen" data-v="' + esc(draft.id) + '">Change in v' + esc(draft.version) + ' (Draft)</button>';
      else if (!waiting && (M.version.state === 'approved' || M.version.state === 'retired')) act = '<button class="btn btn-primary btn-sm" type="button" data-act="brandnew">Change Images</button>';
    }
    return '<div class="card tb-brand"><div class="card-header"><span class="card-title">Lock Screen and Wallpaper<span class="nim-sub" style="display:block;margin:3px 0 0">' +
      (ed ? 'Upload or drop a JPG or PNG, then Save.' : 'Change Images makes a new draft version.') +
      '</span></span><span class="nim-act">' + act + '</span></div><div class="card-body">' + (why ? '<p class="nim-hint" style="margin:0 0 10px">' + esc(why) + '</p>' : '') +
      '<div class="tb-brand-row">' + tile('lockScreen', 'Lock screen') + tile('wallpaper', 'Wallpaper') + '</div></div></div>';
  }
  function glance() {
    var boot = steps.filter(function (s) { return phaseOf(s) === 'winpe'; }).length, first = steps.length - boot;
    var secrets = {}, gate = {};
    steps.forEach(function (s) {
      (JSON.stringify(s.params || {}).match(/"[A-Za-z]*[sS]ecret"\s*:\s*"([^"]+)"/g) || []).forEach(function (m) { secrets[m.replace(/.*:\s*"|"$/g, '')] = true; });
      if (s.type === 'secret-check' && s.params && s.params.name) secrets[s.params.name] = true;
      var key = { 'windows-apply': 'Windows', drivers: 'Drivers', 'bios-settings': 'BIOS', 'provisioning-package': 'Join', 'local-admin': 'Admin', branding: 'Branding' }[s.type];
      if (key && !s.disabled) gate[key] = true;
    });
    var u = M.usage;
    var tiles = [['Windows', release ? winLabel(release) : 'No Windows release'], ['Finishes as', seq.finish === 'hybrid' ? 'Hybrid, domain joined' : 'Entra only'],
      ['Steps', steps.length + ' (' + boot + ' before Windows starts, ' + first + ' at first boot)'], ['Takes about', seq.minutes ? seq.minutes + ' minutes' : 'Not set yet'],
      ['Last 30 days', u ? u.jobs + ' jobs, ' + u.ready + ' ready' : 'Not used yet']];
    // The two long facts read better as lines under the description than squeezed into tiles.
    var more = '<dl class="tb-what-kv"><div><dt>Sign-in waits for</dt><dd>' + esc(Object.keys(gate).join(', ') || 'Nothing, sign-in opens at once') + '</dd></div>' +
      '<div><dt>Secrets it uses</dt><dd>' + esc(Object.keys(secrets).map(function (n) { return { localadmin: 'Local administrator password', 'bios-lenovo': 'Lenovo BIOS', 'bios-dell': 'Dell BIOS', 'bios-dell-old': 'Previous Dell BIOS', 'bios-hp': 'HP BIOS', 'provisioning-package': 'Entra enrollment package', 'usmt-key': 'User files key', 'bitlocker-recovery': 'BitLocker recovery key' }[n] || n; }).join(', ') || 'None') + '</dd></div></dl>';
    return '<div class="tb-glance">' + tiles.map(function (t) { return '<div class="tb-g"><div class="k">' + esc(t[0]) + '</div><div class="v">' + esc(t[1]) + '</div></div>'; }).join('') + '</div>' +
      '<div class="tb-row2">' + whatItDoes(secrets).replace(/<\/div>$/, more + '</div>') + brandCard() + '</div>';
  }
  // The whole sequence in one paragraph, from its steps that run, and anything that would stop it on a device.
  var SECRET_LABEL = { localadmin: 'Local administrator password', 'bios-lenovo': 'Lenovo BIOS password', 'bios-dell': 'Dell BIOS password', 'bios-dell-old': 'previous Dell BIOS password',
    'bios-hp': 'HP BIOS password', 'provisioning-package': 'Entra enrollment package' };
  function whatItDoes(secrets) {
    var said = {}, parts = [];
    var say = function (k, t) { if (!said[k]) { said[k] = true; parts.push(t); } };
    steps.forEach(function (s) {
      if (s.disabled) return;
      var p = s.params || {};
      if (s.type === 'user-capture') say('uc', 'copies the user\'s files off when the technician keeps them');
      else if (s.type === 'partition') say('pt', p.allDisks === false ? 'erases the Windows drive' : 'erases every internal drive');
      else if (s.type === 'windows-apply') say('wa', 'installs ' + (release === 'W11' || release === 'W10' ? 'the newest approved Windows ' + release.slice(1) : release ? winLabel(release) : 'Windows') +
        ' on the ' + ({ largest: 'largest', smallest: 'smallest', previous: 'previous Windows' }[(steps.filter(function (x) { return x.type === 'partition'; })[0] || { params: {} }).params.targetDisk] || 'fastest') + ' drive');
      else if (s.type === 'appx-remove') say('ax', 'removes ' + (p.packages || []).length + ' consumer apps');
      else if (s.type === 'drivers') say('dr', 'adds the driver pack for the model');
      else if (s.type === 'bios-settings') say('bs', 'sets BIOS settings' + (makers(p) ? ' on ' + makers(p) : ''));
      else if (s.type === 'provisioning-package') say('pp', 'joins Entra and enrolls in Intune');
      else if (s.type === 'offline-domain-join') say('dj', 'joins the domain');
      else if (s.type === 'unattend') say('un', 'sets the name, language and time zone');
      else if (s.type === 'registry') say('rg', 'applies company settings');
      else if (s.type === 'local-admin') say('la', 'sets the local administrator (' + varText(p.account || 'LocalAdmin') + ')');
      else if (s.type === 'branding') say('br', 'sets the lock screen and wallpaper');
      else if (s.type === 'intune-app') say('ia', 'installs company apps');
      else if (s.type === 'office-install') say('of', 'installs Microsoft 365 Apps');
      else if (s.type === 'secure-client') say('vp', 'sets up the company VPN' + (p.startBeforeLogon === 'off' ? '' : ' for the first sign-in'));
      else if (s.type === 'sign-in-screen') say('si', 'leaves the sign-in screen blank');
      else if (s.type === 'user-restore') say('ur', 'puts the user\'s files back');
      else if (s.type === 'oem-updates') say('ou', 'updates drivers, BIOS and firmware');
      else if (s.type === 'windows-update') say('wu', 'installs every Windows update');
      else if (s.type === 'run-script' || s.type === 'custom') say('sc:' + s.id, 'runs "' + s.name + '"');
      else if (s.type === 'secure-erase') say('se', 'erases every drive to NIST 800-88 and writes a certificate');
      else if (s.type === 'dashboard') say('db', 'ends as a dashboard display that signs in by itself');
    });
    var gateOn = steps.some(function (s) { return s.type === 'gate' && !s.disabled; });
    var text = parts.length ? 'This sequence ' + (parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0]) + '.' +
      (gateOn ? ' The device shows Ready once every ready check passes' + (seq.minutes ? ', about ' + seq.minutes + ' minutes after it starts' : '') + '.' : '') : 'This sequence has no steps that run yet.';
    var warn = [];
    // Secrets of the steps that run (a step turned off needs nothing).
    var need = {};
    steps.forEach(function (s) { if (!s.disabled) (JSON.stringify(s.params || {}).match(/"[A-Za-z]*[sS]ecret"\s*:\s*"([^"]+)"/g) || []).forEach(function (m) { need[m.replace(/.*:\s*"|"$/g, '')] = true; }); });
    Object.keys(need).forEach(function (n) {
      var row = (M.secrets || []).filter(function (x) { return x.name === n; })[0];
      if (row && row.set === false) warn.push('The ' + (SECRET_LABEL[n] || n) + ' is not set in Settings, Device Secrets: the step that uses it fails when it runs.');
      if (!row) warn.push('No secret named ' + n + ' exists: the step that uses it fails when it runs.');
    });
    var rels = M.windows || [];
    var approved = release === 'W11' ? rels.some(function (w) { return !/^W10 /.test(w.release) && w.approved; }) : release === 'W10' ? rels.some(function (w) { return /^W10 /.test(w.release) && w.approved; }) :
      rels.some(function (w) { return w.release === release && w.approved; });
    if (steps.some(function (s) { return s.type === 'windows-apply' && !s.disabled; })) {
      if (!release) warn.push('No Windows release is picked (Sequence tab): devices cannot start it.');
      else if (!approved) warn.push('No approved ' + winLabel(release) + ' build in the Content Library: devices cannot start it until one is approved.');
    }
    var off = steps.filter(function (s) { return s.disabled; }).length;
    return '<div class="tb-what"><b>What This Sequence Does</b><p>' + esc(text) + (off ? ' ' + off + ' step' + (off === 1 ? ' is' : 's are') + ' turned off and never run.' : '') + '</p>' +
      (warn.length ? '<ul>' + warn.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>' : '<p class="ok">Nothing found that would stop it on a device.</p>') + '</div>';
  }

  // ---------- step list ----------
  // ---------- test proof (from the newest jobs that ran exactly this step) ----------
  var PROOF = { proven: ['ok', 'Proven'], failed: ['bad', 'Failed last test'], changed: ['warn', 'Changed, test again'], untested: ['no', 'Not tested yet'], off: ['no', 'Off'] };
  function proofOf(s) { var p = M.version && M.version.proof; return p && p.byId && s.id ? p.byId[s.id] : null; }
  function dur(sec) { return sec === null || sec === undefined ? '' : sec < 60 ? sec + ' s' : (Math.round(sec / 6) / 10) + ' min'; }
  function proofChip(s) {
    var p = proofOf(s);
    if (!p || p.state === 'off' || s.disabled) return '';
    var k = PROOF[p.state] || PROOF.untested;
    return '<span class="tb-proof ' + k[0] + '" title="' + esc(p.runs && p.runs[0] ? p.runs[0].job + ', ' + p.runs[0].sequence + ', ' + when(p.runs[0].at) : 'No test job has run this step with these settings') + '">' +
      esc(k[1] + (p.state === 'proven' && p.medianSecs !== null ? ', ' + dur(p.medianSecs) : '')) + '</span>';
  }
  // How proven this version is, and where its minutes go (median of passed test runs, by group).
  function proofBanner() {
    var p = M.version && M.version.proof;
    if (!p || !p.total) return '';
    var changed = 0, failed = 0, groups = [], idx = {}, total = 0;
    steps.forEach(function (s) {
      var q = proofOf(s);
      if (!q || s.disabled) return;
      if (q.state === 'changed') changed++;
      if (q.state === 'failed') failed++;
      if (q.medianSecs) { var g = groupOf(s); if (idx[g] === undefined) { idx[g] = groups.length; groups.push({ g: g, s: 0 }); } groups[idx[g]].s += q.medianSecs; total += q.medianSecs; }
    });
    var COL = ['var(--blue)', 'var(--fg-green)', 'var(--fg-amber)', 'var(--fg-red)', 'var(--text2)'];
    var line = total ? '<div class="tb-budget">' + groups.map(function (x, i) { var w = 100 * x.s / total; return '<span style="width:' + w + '%;background:' + COL[i % COL.length] + '" title="' + esc(x.g + ': ' + dur(x.s)) + '">' + (w > 11 ? esc(x.g + ' ' + dur(x.s)) : '') + '</span>'; }).join('') + '</div>' +
      '<p class="nim-hint" style="margin:4px 0 0">About ' + esc(dur(total)) + ' of step time in the last test runs, by group. Hover a part for its minutes.</p>' : '';
    return '<div class="card" style="margin-bottom:14px"><div class="card-body"><div class="tb-proofsum"><span class="tb-proof ok">' + p.proven + ' of ' + p.total + ' steps proven on test images</span>' +
      (failed ? '<span class="tb-proof bad">' + failed + ' failed on the last test</span>' : '') + (changed ? '<span class="tb-proof warn">' + changed + ' changed since the last test</span>' : '') +
      '<span class="nim-hint" style="margin:0">A step is proven when a test job ran it with exactly these settings and it passed.</span></div>' + line + '</div></div>';
  }
  function testResults(s) {
    var p = proofOf(s);
    if (!p) return '';
    var runs = p.runs || [];
    return '<div class="nim-f" style="margin-top:16px"><label class="nim-lbl">Test Results</label>' + (runs.length ? runs.map(function (r) {
      return '<div class="tb-run"><span class="tb-proof ' + (r.result === 'passed' ? 'ok' : 'bad') + '">' + (r.result === 'passed' ? 'Passed' : 'Failed') + '</span><a class="nim-link" href="intune_imaging_job.do?job=' + esc(r.jobId) + '">' + esc(r.job) + '</a>' +
        '<span class="nim-hint" style="margin:0">' + esc([r.sequence, dur(r.secs), when(r.at)].filter(Boolean).join(', ')) + '</span></div>';
    }).join('') + (p.state === 'changed' ? '<p class="nim-hint">These ran before the step was changed. A test run with the new settings proves it again.</p>' : '') :
      '<p class="nim-hint">No test job has run this step with these settings yet.</p>') + '</div>';
  }

  // ---------- the company default (IntuneImagingBuilder.template) ----------
  function tpl() { return (M && M.template && M.template.steps) || []; }
  function isRep() { return !!(M && M.version && M.version.repair); }
  // Which step types the catalog offers: a repair version only its four, any other version never the two repair steps.
  function repOk(t) { return isRep() ? RO.indexOf(t) >= 0 : !REPT[t]; }
  // Pairs each step with its step in the default: the same id and type first, then (for steps a sequence has once) the same type.
  // removed: default steps this sequence does not have, with the default step they follow (after, a default id).
  function defMatch(list) {
    var T = tpl(), by = {}, used = {}, L = list || steps;
    T.forEach(function (t) { L.forEach(function (s) { if (!by[s.id] && !used[t.id] && s.id === t.id && s.type === t.type) { by[s.id] = t; used[t.id] = s.id; } }); });
    T.forEach(function (t) {
      if (used[t.id] || MANY[t.type]) return;
      for (var i = 0; i < L.length; i++) if (!by[L[i].id] && L[i].type === t.type) { by[L[i].id] = t; used[t.id] = L[i].id; break; }
    });
    var removed = [];
    T.forEach(function (t, i) {
      if (used[t.id]) return;
      var after = null;
      for (var j = i - 1; j >= 0 && !after; j--) if (used[T[j].id]) after = used[T[j].id];
      removed.push({ t: t, after: after });
    });
    return { by: by, removed: removed };
  }
  function lcFirst(x) { return /^[A-Z][a-z]/.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x; }
  function cap(x) { return x ? x.charAt(0).toUpperCase() + x.slice(1) : x; }
  function andList(a, w) { return a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' ' + (w || 'and') + ' ' + a[a.length - 1]; }
  function canon(o) {
    if (Array.isArray(o)) return '[' + o.map(canon).join(',') + ']';
    if (o && typeof o === 'object') return '{' + Object.keys(o).filter(function (k) { return o[k] !== undefined; }).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(o[k]); }).join(',') + '}';
    return JSON.stringify(o === undefined ? null : o);
  }
  function secretWords(n) { var L = { localadmin: 'the local administrator password', 'bios-lenovo': 'the Lenovo BIOS password', 'bios-dell': 'the Dell BIOS password', 'bios-dell-old': 'the previous Dell BIOS password', 'bios-hp': 'the HP BIOS password', 'provisioning-package': 'the Entra enrollment package' }; return L[n] || (n ? 'the secret ' + n : 'no secret'); }
  function setName(m, k) { var x = (m === 'dell' ? DELL_SET : LENOVO_SET)[k]; return x ? x[0] : k; }
  function appName(x) { return APPN[x] || String(x).replace(/^Microsoft\./, ''); }
  var PK = { targetDisk: function (v) { return 'Windows goes on the ' + ({ largest: 'largest', smallest: 'smallest', previous: 'previous Windows' }[v] || 'fastest') + ' drive'; },
    allDisks: function (v) { return v === false ? 'Leaves the other drives alone' : 'Erases every other internal drive'; },
    otherDisks: function (v) { return v === 'empty' ? 'Other drives are left without partitions' : 'Other drives get one empty Data partition'; },
    minSizeGB: function (v) { return 'Smallest drive for Windows: ' + (v || 60) + ' GB'; }, language: function (v) { return 'Language: ' + varText(v || ''); },
    inputLocale: function (v) { return 'Keyboard: ' + varText(v || ''); }, timeZone: function (v) { return 'Time zone: ' + varText(v || ''); }, account: function (v) { return 'Account: ' + (varText(v || '') || 'none'); },
    secret: function (v) { return 'Uses ' + secretWords(v); }, hideLastUser: function (v) { return v === false ? 'Shows the last user' : 'Nobody shown on the sign-in screen'; },
    seconds: function (v) { return 'Waits ' + v + ' seconds'; }, background: function (v) { return v === false ? 'Installs in the foreground' : 'Installs in the background'; },
    timeoutMinutes: function (v) { return 'Time limit: ' + (v === undefined ? 'the default' : v + ' minutes'); }, config: function () { return 'Different Office configuration'; },
    maxRounds: function (v) { return 'Rounds at most: ' + v; }, waitMinutes: function (v) { return 'Checks for up to ' + (v === undefined ? 45 : v) + ' minutes'; }, maxMinutes: function (v) { return 'At most ' + v + ' minutes'; },
    drivers: function (v) { return v === false ? 'Leaves out driver updates' : 'Includes driver updates'; }, bios: function (v) { return v === false ? 'Leaves out BIOS updates' : 'Includes BIOS updates'; },
    maxGB: function (v) { return 'Copies at most ' + v + ' GB'; }, skipOneDrive: function (v) { return v === false ? 'Copies OneDrive folders too' : 'Leaves out OneDrive folders'; },
    method: function (v) { return v === 'clear' ? 'Clear: one overwrite pass' : 'Purge (NIST 800-88)'; }, fallback: function (v) { return 'When a drive cannot purge: ' + v; },
    verifySamples: function (v) { return 'Checks ' + v + ' sectors per drive'; }, domain: function (v) { return 'Domain: ' + (varText(v || '') || 'none'); }, ou: function (v) { return 'OU: ' + (varText(v || '') || 'none'); },
    script: function () { return 'Different script'; }, 'arguments': function (v) { return 'Arguments: ' + (v || 'none'); }, sha256: function () { return 'Different package hash'; },
    name: function (v) { return 'Checks ' + secretWords(v); }, skipOobe: function (v) { return v ? 'Skips the Windows setup screens' : 'Shows the Windows setup screens'; },
    command: function () { return 'Different install command'; }, check: function () { return 'Different proof that it worked'; }, 'package': function () { return 'Different package'; } };
  // What is different from a to b, in words, for one step's settings.
  function paramDiff(type, a, b) {
    a = a || {}; b = b || {};
    var out = [];
    if (type === 'registry') {
      var key = function (v) { return (v.key + '\\' + v.name).toLowerCase(); }, A = {}, B = {};
      (a.values || []).forEach(function (v) { A[key(v)] = v; });
      (b.values || []).forEach(function (v) { B[key(v)] = v; });
      // Each value by its plain name when it is a known Windows setting.
      var nm = function (v) { var w = wMatch(v); return w ? '"' + wLabel(v, w) + '"' : v.name || 'a value'; };
      Object.keys(B).forEach(function (k) { var o = A[k], v = B[k]; if (!o) out.push('Adds ' + nm(v) + ' (' + (/^HKDU/i.test(v.key) ? 'every new user' : 'this device') + ')'); else if (String(o.value) !== String(v.value) || o.type !== v.type) out.push('Changes ' + nm(v) + (wMatch(v) ? '' : ' to ' + v.value)); });
      Object.keys(A).forEach(function (k) { if (!B[k]) out.push('Removes ' + nm(A[k])); });
      return out;
    }
    if (type === 'appx-remove') {
      var pa = a.packages || [], pb = b.packages || [];
      return pb.filter(function (x) { return pa.indexOf(x) < 0; }).map(function (x) { return 'Also removes ' + appName(x); }).concat(pa.filter(function (x) { return pb.indexOf(x) < 0; }).map(function (x) { return 'Keeps ' + appName(x); }));
    }
    if (type === 'bios-settings') {
      ['lenovo', 'dell'].forEach(function (m) {
        var x = a[m], y = b[m];
        if (!x && !y) return;
        if (!x) { out.push('Sets ' + MAKER[m] + ' BIOS settings'); return; }
        if (!y) { out.push('No longer sets ' + MAKER[m] + ' BIOS settings'); return; }
        var xs = x.settings || {}, ys = y.settings || {};
        Object.keys(ys).forEach(function (k) { if (xs[k] !== ys[k]) out.push(MAKER[m] + ': ' + setName(m, k) + ' set to ' + ys[k]); });
        Object.keys(xs).forEach(function (k) { if (!(k in ys)) out.push(MAKER[m] + ': no longer sets ' + setName(m, k)); });
        if (!!x.loadDefaults !== !!y.loadDefaults) out.push(MAKER[m] + ': ' + (y.loadDefaults ? 'loads' : 'no longer loads') + ' the BIOS defaults first');
        if ((x.passwordSecret || '') !== (y.passwordSecret || '')) out.push(MAKER[m] + ': uses ' + secretWords(y.passwordSecret));
        if ((x.currentPasswordSecret || '') !== (y.currentPasswordSecret || '')) out.push(MAKER[m] + ': ' + (y.currentPasswordSecret ? 'changes the BIOS password' : 'keeps the BIOS password'));
      });
      return out;
    }
    if (type === 'branding') {
      [['lockScreen', 'Lock screen'], ['wallpaper', 'Wallpaper']].forEach(function (z) { if (canon(a[z[0]] || null) !== canon(b[z[0]] || null)) out.push(z[1] + ': ' + (b[z[0]] ? (libName(b[z[0]]) || (/\{\{/.test(b[z[0]].url || '') ? 'the image variable' : 'an image link')) : 'none')); });
      return out;
    }
    var seen = {};
    Object.keys(a).concat(Object.keys(b)).forEach(function (k) {
      if (seen[k] || canon(a[k]) === canon(b[k])) return;
      seen[k] = 1;
      if (type === 'intune-app' && k === 'background') { out.push(b[k] === true ? 'Installs in the background' : 'Ready waits for the install'); return; }
      if (type === 'oem-updates' && MAKER[k]) { out.push(b[k] ? 'Updates ' + MAKER[k] + ' devices' : 'Leaves out ' + MAKER[k] + ' devices'); return; }
      var w = PK[k] ? PK[k](b[k]) : 'Settings changed';
      if (out.indexOf(w) < 0) out.push(w);
    });
    return out;
  }
  // Everything that differs from step a to step b, in words (not its id or group).
  function diffStep(a, b) {
    var out = [];
    if (!!a.disabled !== !!b.disabled) out.push(b.disabled ? 'Turned off' : 'Turned on');
    if ((a.name || '') !== (b.name || '')) out.push('Renamed to "' + b.name + '"');
    if (phaseOf(a) !== phaseOf(b)) out.push(phaseOf(b) === 'firstboot' ? 'Runs at first boot' : 'Runs in the boot image');
    if ((a.title || '') !== (b.title || '') || (a.detail || '') !== (b.detail || '')) out.push('Different words on the device screen');
    if (canon(a.when && a.when.length ? a.when : null) !== canon(b.when && b.when.length ? b.when : null)) out.push(b.when && b.when.length ? 'Condition: ' + (condWords(b.when) || 'changed') : 'Runs on every device (no condition)');
    if (!!a.continueOnError !== !!b.continueOnError) out.push(b.continueOnError ? 'Carries on if it fails' : 'Stops the job if it fails');
    return out.concat(paramDiff(b.type, a.params, b.params));
  }
  // Steps whose order differs from the default (outside the longest run they share).
  function movedIds(ref, cur) {
    var r = ref.map(function (s) { return s.id; }), c = cur.map(function (s) { return s.id; });
    var common = c.filter(function (id) { return r.indexOf(id) >= 0; }), rc = r.filter(function (id) { return c.indexOf(id) >= 0; });
    var n = rc.length, m = common.length, dp = [], i, j, keep = {}, out = {};
    for (i = 0; i <= n; i++) { dp.push([]); for (j = 0; j <= m; j++) dp[i].push(0); }
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) dp[i][j] = rc[i] === common[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    i = 0; j = 0;
    while (i < n && j < m) { if (rc[i] === common[j]) { keep[rc[i]] = 1; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
    common.forEach(function (id) { if (!keep[id]) out[id] = 1; });
    return out;
  }
  // The sequence against the default: changed [{ s, d, ph }], added, removed [{ t, after }], same.
  function defDiff() {
    var dm = defMatch(), out = { changed: [], added: [], removed: dm.removed, same: [], by: dm.by };
    var ref = [], cur = [];
    steps.forEach(function (s) { var d = dm.by[s.id]; if (d) { cur.push({ id: d.id }); } });
    tpl().forEach(function (t) { if (cur.some(function (x) { return x.id === t.id; })) ref.push({ id: t.id }); });
    var mv = movedIds(ref, cur);
    steps.forEach(function (s) {
      var d = dm.by[s.id];
      if (!d) { out.added.push(s); return; }
      var ph = diffStep(d, s);
      if (mv[d.id]) ph.push('In a different place');
      if (ph.length) out.changed.push({ s: s, d: d, ph: ph }); else out.same.push(s);
    });
    return out;
  }

  // ---------- phases, bands and where a step may stand ----------
  function isAnchor(s) { var t = TYPES[s.type]; return (t && t.lane === 'anchor') || (s.type === 'restart' && phaseOf(s) !== 'firstboot'); }
  function laneOf(s) { return isAnchor(s) ? 'anchor' : (TYPES[s.type] || { lane: 'free' }).lane; }
  function anchors(L) {
    var A = -1, St = -1, R = -1, G = -1, i;
    for (i = 0; i < L.length; i++) { if (A < 0 && L[i].type === 'windows-apply') A = i; if (St < 0 && L[i].type === 'stage-firstboot') St = i; if (G < 0 && L[i].type === 'gate') G = i; }
    if (St < 0) return { A: A < 0 ? L.length : A, St: L.length, R: L.length, G: L.length, none: true };
    R = St;
    for (i = St + 1; i < L.length; i++) if (L[i].type === 'restart' && phaseOf(L[i]) !== 'firstboot') { R = i; break; }
    return { A: A < 0 ? 0 : A, St: St, R: R, G: G < 0 ? L.length : G };
  }
  // Whether a step of this lane may stand at position k of L (L without the step itself).
  function allowedLane(lane, k, L) {
    var a = anchors(L);
    if (a.none) return lane !== 'anchor';
    var pe = k > a.A && k <= a.St, fb = k > a.R && k <= a.G;
    if (lane === 'disk') return k <= a.A;
    if (lane === 'pe') return pe;
    if (lane === 'fb') return fb;
    if (lane === 'any') return pe || fb;
    if (lane === 'end') return k > a.R;
    return lane === 'free';
  }
  function phaseAt(k, L) {
    if (isRep()) { for (var i = 0; i < k && i < L.length; i++) if (L[i].type === 'restart') return 'firstboot'; return 'winpe'; }
    return k <= anchors(L).R ? 'winpe' : 'firstboot';
  }
  function bandOf(i, L) {
    var a = anchors(L), s = L[i];
    if (phaseOf(s) === 'firstboot') return i >= a.G ? 'ready' : 'first';
    return i < a.A ? 'boot' : 'install';
  }
  function bandName(k) { var b = BANDS.filter(function (x) { return x.k === k; })[0]; return b ? b.n : k; }
  function idxOf(id) { for (var i = 0; i < steps.length; i++) if (steps[i].id === id) return i; return -1; }
  function stepById(id) { var i = idxOf(id); return i < 0 ? null : steps[i]; }
  // Puts s at position k of list (the steps without s), with the phase that place runs in. True when the phase changed.
  function placeAt(s, k, list) {
    var was = phaseOf(s);
    if (phaseAt(k, list) === 'firstboot') s.phase = 'firstboot'; else delete s.phase;
    list.splice(k, 0, s);
    steps = list;
    if (ED && ED.id === s.id) { if (s.phase) ED.s.phase = s.phase; else delete ED.s.phase; }
    return was !== phaseOf(s);
  }

  // ---------- the step list ----------
  function condChip(s) { var w = condWords(s.when); return w ? '<span class="tb-scond">' + ico('branch', 14) + '<span>' + esc(w) + '</span></span>' : ''; }
  function rowHtml(s, i, by, ro) {
    var t = TYPES[s.type] || { l: s.type, c: 'company' }, anc = isAnchor(s), d = by[s.id], ph = d ? diffStep(d, s) : null, label = esc(s.name || t.l), tags = [];
    var soon = PLANNED[s.type] && !(s.type === 'custom');
    if (soon && s.disabled) tags.push('<span class="tb-tag soon">Coming soon</span>');
    else if (s.disabled) tags.push('<span class="tb-tag mute">Off, never runs</span>');
    if (ph && ph.length) tags.push('<span class="tb-tag def" title="' + esc(ph.join('; ')) + '">Changed from default</span>');
    if (!d) tags.push('<span class="tb-tag new">Not in the default</span>');
    if (ED && ED.id === s.id && ED.dirty) tags.push('<span class="tb-tag new">Not saved</span>');
    var noMove = anc || ro, noTog = ro || (anc && !s.disabled) || (soon && s.disabled), pc = proofChip(s), sum = summary(s);
    if (pc) tags.unshift(pc);
    return '<div class="tb-row' + (s.disabled ? ' off' : '') + (ED && ED.id === s.id ? ' sel' : '') + '" data-id="' + esc(s.id) + '">' +
      '<button class="tb-grip" type="button" data-grip="' + esc(s.id) + '"' + (noMove ? ' disabled="disabled"' : '') + ' aria-label="' + (anc ? label + ' has a fixed place' : 'Move ' + label + '. Drag it, or use the up and down arrow keys.') + '" title="' + (anc ? 'Fixed place' : ro ? 'This version cannot change' : 'Drag to move') + '">' + ico(anc ? 'lock' : 'grip', 16) + '</button>' +
      '<span class="tb-num">' + (i + 1) + '</span>' +
      '<button class="tb-sbody" type="button" data-act="open" data-id="' + esc(s.id) + '"><span class="tb-sico">' + ico(t.c) + '</span><span class="tb-stext"><span class="tb-sname">' + label + '</span>' +
      '<span class="tb-ssum" title="' + esc(sum) + '">' + esc(sum) + '</span>' + condChip(s) + (tags.length ? '<span class="tb-tags">' + tags.join('') + '</span>' : '') + '</span></button>' +
      '<span class="tb-sright">' + sw(!s.disabled, s.disabled ? 'Off' : 'On', ' data-act="tog" data-id="' + esc(s.id) + '" aria-label="' + label + '" title="' +
        (anc && !s.disabled ? 'Always on: every sequence needs it' : soon && s.disabled ? 'Coming soon: it stays off' : s.disabled ? 'Off: it never runs. Turn it on to run it.' : 'On: it runs. Turn it off to skip it.') + '"', noTog) + '</span></div>';
  }
  function ghostHtml(t, ro) {
    return '<div class="tb-ghost"><span><b>' + esc(t.name) + '</b> is in the company default, not in this sequence.</span>' + (ro ? '' : '<button class="tb-linkbtn" type="button" data-act="putback" data-id="' + esc(t.id) + '">Put it back</button>') + '</div>';
  }
  function stepList() {
    var ro = !canChange(), dd = defDiff(), ghosts = {}, html = '';
    dd.removed.forEach(function (r) { if (r.t.disabled) return; var k = r.after || '^'; (ghosts[k] = ghosts[k] || []).push(r.t); });
    var nd = dd.changed.length + dd.added.length + dd.removed.length;
    html += '<div class="tb-tools">' + (ro ? '' : '<button class="btn btn-primary btn-sm" type="button" data-act="add">' + ico('plus', 15) + ' Add a Step</button>') +
      '<button class="btn btn-secondary btn-sm" type="button" data-act="compare">' + ico('compare', 15) + ' Compare with the default sequence</button>' +
      (ro ? '' : '<button class="btn btn-secondary btn-sm" type="button" data-act="resetall">' + ico('reset', 15) + ' Reset to the company default</button>') +
      '<span class="tb-tnote">' + (tpl().length ? (nd ? '<b>' + nd + '</b> difference' + (nd === 1 ? '' : 's') + ' from the company default' : 'Same as the company default') : '') + '</span></div>';
    BANDS.forEach(function (b) {
      var idx = [];
      steps.forEach(function (s, i) { if (bandOf(i, steps) === b.k) idx.push(i); });
      if (isRep() && !idx.length) return;
      var rows = (b.k === 'boot' && ghosts['^'] ? ghosts['^'].map(function (t) { return ghostHtml(t, ro); }).join('') : '') +
        idx.map(function (i) { return rowHtml(steps[i], i, dd.by, ro) + (ghosts[steps[i].id] || []).map(function (t) { return ghostHtml(t, ro); }).join(''); }).join('');
      var on = idx.filter(function (i) { return !steps[i].disabled; }).length;
      html += '<section class="tb-band" aria-labelledby="tbB-' + b.k + '"><header class="tb-band-h"><div><h2 id="tbB-' + b.k + '">' + b.n + '</h2><p>' + ((isRep() && RBAND[b.k]) || b.sub) + '</p></div><span class="tb-band-m">' + idx.length + ' step' + (idx.length === 1 ? '' : 's') + ', ' + on + ' on</span></header>' +
        '<div class="tb-rows">' + (rows || '<p class="nim-hint" style="padding:12px 16px">No steps here yet.</p>') + '</div>' +
        (ro ? '' : '<button class="tb-band-add" type="button" data-act="add" data-band="' + b.k + '">' + ico('plus', 15) + ' Add a Step to ' + esc(String(b.n).replace(/(^| )([a-z])/g, function (m, s, c) { return s + c.toUpperCase(); })) + '</button>') + '</section>';
    });
    return '<div class="tb-list" id="tbList" aria-label="Steps">' + html + '</div>';
  }

  // ---------- dialogs and toasts ----------
  var DLGFOCUS = null, TOAST = null;
  function dlg(html, narrow) {
    var old = $('tbDlg');
    if (old) old.parentNode.removeChild(old); else DLGFOCUS = document.activeElement;
    var b = document.createElement('div');
    b.id = 'tbDlg';
    b.className = 'tb-dlg-back';
    b.innerHTML = '<div class="tb-dlg' + (narrow ? ' narrow' : '') + '" role="dialog" aria-modal="true" aria-labelledby="tbDlgT">' + html + '</div>';
    document.body.appendChild(b);
    var f = b.querySelector('.tb-dlg-b input, .tb-dlg-b button, .tb-dlg-f button');
    if (f) f.focus();
  }
  function closeDlg() { var b = $('tbDlg'); if (b) b.parentNode.removeChild(b); try { if (DLGFOCUS && document.body.contains(DLGFOCUS)) DLGFOCUS.focus(); } catch (e) { /* gone */ } DLGFOCUS = null; }
  function dlgHead(title, sub) { return '<div class="tb-dlg-h"><div style="flex:1;min-width:0"><h2 id="tbDlgT">' + title + '</h2>' + (sub ? '<p>' + sub + '</p>' : '') + '</div><button class="tb-ibtn" type="button" data-act="dlgclose" aria-label="Close">' + ico('x') + '</button></div>'; }
  function toast(m, bad) {
    var x = $('tbToast');
    if (!x) { x = document.createElement('div'); x.id = 'tbToast'; x.className = 'tb-toast'; x.setAttribute('role', 'status'); x.setAttribute('aria-live', 'polite'); document.body.appendChild(x); }
    x.textContent = m;
    x.className = 'tb-toast' + (bad ? ' bad' : '');
    x.hidden = false;
    clearTimeout(TOAST);
    TOAST = setTimeout(function () { x.hidden = true; }, bad ? 9000 : 5000);
  }

  // ---------- Add a step ----------
  var CATQ = '', CATBAND = null;
  function catEntry(key) {
    if (key === 'drivers:fb') return { key: key, type: 'drivers', phase: 'firstboot', l: 'Install staged drivers', d: 'Installs the drivers the boot image staged. Put a restart after it so they finish.', n: 'An Add drivers step in the boot image', lane: 'fb' };
    var t = TYPES[key];
    return { key: key, type: key, l: t.l, d: t.d, n: t.n, lane: key === 'drivers' ? 'pe' : key === 'restart' ? 'fb' : t.lane, none: repOk(key) ? '' : 'Only in a repair sequence' };
  }
  function catWhere(c) {
    if (c.type === 'windows-apply') return 'Install Windows, first (fixed place)';
    if (c.type === 'stage-firstboot') return 'End of Install Windows (fixed place)';
    if (c.type === 'gate') return 'Ready check (fixed place)';
    return LANE[c.lane] || '';
  }
  function bandEnd(band, L) { var a = anchors(L); return { boot: a.A, install: a.St, first: a.G, ready: L.length }[band]; }
  // Where a new step goes: the end of the band it was added from when it may stand there, otherwise the end of its own place.
  function chooseGap(c) {
    var L = steps, a = anchors(L);
    if (isRep()) { var o = RO.indexOf(c.type), j = 0; while (j < L.length && RO.indexOf(L[j].type) <= o) j++; return j; }
    if (CATBAND) { var k = bandEnd(CATBAND, L); if (allowedLane(c.lane, k, L)) return k; }
    if (c.type === 'facts') return 0;
    if (c.type === 'drivers' && c.phase === 'firstboot') return Math.min(a.R + 1, L.length);
    if (a.none) return L.length;
    return { disk: a.A, pe: a.St, fb: a.G, any: a.St, end: L.length, free: a.G }[c.lane];
  }
  function catCard(c) {
    var t = TYPES[c.type], have = t.once && steps.some(function (s) { return s.type === c.type; }), soon = PLANNED[c.type], st, dis = false, ro = !canChange();
    if (soon && !t.soonOk) { st = '<span class="tb-tag soon">Coming soon</span>'; dis = true; }
    else if (c.none) { st = '<span class="tb-tag mute">' + esc(c.none) + '</span>'; dis = true; }
    else if (have) st = '<span class="tb-tag new">In this sequence, open it</span>';
    else if (soon) st = '<span class="tb-tag soon">Coming soon: added turned off</span>';
    else if (t.avoid) st = '<span class="tb-tag mute">Not used in imaging</span>';
    else if (c.lane === 'anchor') st = '<span class="tb-tag mute">Fixed place</span>';
    else st = '<span class="tb-tag ok">Ready</span>';
    if (ro && !have) dis = true;
    return '<div class="tb-cc" role="button" tabindex="0" data-act="' + (have ? 'catopen' : 'catadd') + '" data-key="' + esc(c.key) + '"' + (dis ? ' aria-disabled="true"' : '') + '>' +
      '<span class="tb-cc-t"><span class="tb-sico">' + ico(t.c) + '</span><b>' + esc(c.l) + '</b></span><p>' + esc(c.d) + '</p>' +
      '<dl><dt>Needs</dt><dd>' + esc(c.n) + '</dd><dt>Runs in</dt><dd>' + esc(catWhere(c)) + '</dd></dl><span class="tb-tags">' + st + '</span>' +
      (soon ? '<p class="nim-hint">' + esc(soon) + '</p>' : '') + (t.avoid ? '<p class="nim-hint">Not used in imaging: Intune updates Windows after the join.</p>' : '') + '</div>';
  }
  function catResults() {
    var q = CATQ.trim().toLowerCase(), lib = customSteps();
    var out = CATS.map(function (cat) {
      var items = CATALOG.map(catEntry).filter(function (c) { return TYPES[c.type].c === cat[0]; });
      if (cat[0] === 'company') {
        if (lib.length) lib.forEach(function (d) { items.push({ key: 'custom:' + d.id, type: 'custom', lib: d, l: d.name, d: (d.definition && d.definition.description) || 'A step from the Step library.', n: 'Its fields, filled in here', lane: 'any' }); });
        else items.push({ key: 'custom', type: 'custom', l: TYPES.custom.l, d: TYPES.custom.d, n: TYPES.custom.n, lane: 'any', none: 'The Step library has no steps yet' });
      }
      items = items.filter(function (c) { return repOk(c.type) && (!q || (c.l + ' ' + c.d + ' ' + c.n + ' ' + cat[1] + ' ' + c.type).toLowerCase().indexOf(q) >= 0); });
      if (!items.length) return '';
      return '<section class="tb-cat"><div class="tb-cat-h"><span class="tb-sico">' + ico(cat[0]) + '</span><div><h3>' + cat[1] + '</h3><p>' + cat[2] + '</p></div></div><div class="tb-cards">' + items.map(catCard).join('') + '</div></section>';
    }).join('');
    return out || '<p class="nim-hint">No step matches "' + esc(CATQ) + '". Try BIOS, registry, Office or restart.</p>';
  }
  function catFind(key) {
    if (/^custom:/.test(key)) { var d = null; customSteps().forEach(function (c) { if ('custom:' + c.id === key) d = c; }); return d ? { key: key, type: 'custom', lib: d, l: d.name, lane: 'any' } : null; }
    return CATALOG.indexOf(key) >= 0 ? catEntry(key) : null;
  }
  // Add a step starts from what the step should do (GOALS); each goal opens its guided form, or lists the kinds of step it covers.
  // Every kind of step (the full catalog) stays one click away. CATVIEW: goals, a goal's key, or all.
  var CATVIEW = 'goals';
  function goalCount(g) {
    // "Already in this sequence" only when every kind of step under the goal runs once and is already here.
    var n = steps.filter(function (s) { return g.types.indexOf(s.type) >= 0; }),
      full = g.types.every(function (t) { return TYPES[t] && TYPES[t].once && n.some(function (s) { return s.type === t; }); });
    if (g.k === 'win') { var r = regTarget(); return r ? 'Adds to "' + r.name + '"' : ''; }
    return full ? 'Already in this sequence' : n.length ? (n.length === 1 ? 'One in this sequence' : n.length + ' in this sequence') : '';
  }
  function teamRows() {
    var lib = customSteps();
    if (!lib.length) return '<p class="nim-hint">Your team has no steps of its own yet. They are made in the Step Library, from a company script, and then show up here.</p>';
    return '<div class="tb-team">' + lib.map(function (d) {
      var nq = ((d.definition && d.definition.fields) || []).filter(function (f) { return !f.hidden; }).length;
      return '<button type="button" class="tb-tr" data-act="catadd" data-key="custom:' + esc(d.id) + '"><span class="tb-sico">' + ico('script', 16) + '</span><span><b>' + esc(d.name) + '</b><small>' +
        esc((d.definition && d.definition.description) || 'Made in the Step Library.') + ' ' + (nq ? 'Asks ' + nq + ' question' + (nq === 1 ? '' : 's') + '.' : 'Asks nothing.') + '</small></span>' + ico('chev', 16) + '</button>';
    }).join('') + '</div>';
  }
  function goalsHtml() {
    var q = CATQ.trim().toLowerCase();
    var list = GOALS.filter(function (g) { return (!isRep() || g.k === 'repair') && (!q || (g.n + ' ' + g.d + ' ' + g.eg.join(' ') + ' ' + g.kw + ' ' + g.types.map(function (t) { return TYPES[t].l; }).join(' ')).toLowerCase().indexOf(q) >= 0); });
    var html = list.length ? '<div class="tb-goals">' + list.map(function (g) {
      var c = goalCount(g);
      return '<button type="button" class="tb-goal" data-act="goal" data-k="' + g.k + '"><span class="tb-gi">' + ico(g.i, 20) + '</span><span class="tb-gt"><b>' + esc(g.n) + '</b><span class="tb-gd">' + esc(g.d) + '</span>' +
        '<span class="tb-ge">' + g.eg.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') + (c ? '<span class="tb-tag new">' + esc(c) + '</span>' : '') + '</span></span></button>';
    }).join('') + '</div>' : '<p class="nim-hint">No goal matches yet. Try other words, or pick Run a company script for anything IT has written.</p>';
    if (q) { var m = catResults(); html += '<section class="tb-sec"><div class="tb-sec-h">Every kind of step that matches</div><div class="tb-cats">' + m + '</div></section>'; }
    else html += '<section class="tb-sec"><div class="tb-sec-h">Your team\'s steps</div>' + teamRows() + '</section>';
    return html + '<div class="tb-tip">' + ico('info', 16) + '<span>Not sure a step is needed? Apps, printers and most settings arrive from Intune and IntuneSync after the device joins. A step is for what must be in place at the first sign-in.</span></div>';
  }
  function goalSub(g) {
    var items = g.types.filter(function (t) { return t !== 'custom'; }).map(catEntry);
    if (g.k === 'brand') items = items.concat([{ key: 'win:lockimg', type: 'registry', l: 'Set the lock screen picture', d: 'A Windows setting that points the lock screen at a picture already on the device.', n: 'The picture on the device, for example from the Company wallpapers step', lane: 'any' },
      { key: 'win:wall', type: 'registry', l: 'Set the default desktop wallpaper', d: 'A Windows setting that gives every new user this desktop picture.', n: 'The picture on the device, for example from the Company wallpapers step', lane: 'any' }]);
    return '<div class="tb-cards">' + items.map(catCard).join('') + '</div>' + (g.k === 'script' ? '<section class="tb-sec"><div class="tb-sec-h">Your team\'s steps</div>' + teamRows() + '</section>' : '');
  }
  function catBody() {
    if (CATVIEW === 'goals') return goalsHtml();
    if (CATVIEW === 'all') return '<div class="tb-cats">' + catResults() + '</div>';
    var g = GOALS.filter(function (x) { return x.k === CATVIEW; })[0];
    return g ? goalSub(g) : '';
  }
  function drawCat() {
    var g = GOALS.filter(function (x) { return x.k === CATVIEW; })[0], to = CATBAND ? ' to ' + esc(bandName(CATBAND)) : '';
    var back = CATVIEW === 'goals' ? '' : '<button class="tb-linkbtn tb-back" type="button" data-act="catback">' + ico('back', 15) + ' What should this step do?</button>';
    var head = CATVIEW === 'goals' ? dlgHead('What should this step do?', 'Pick the closest match. Each one asks a few questions in plain words, with the company\'s usual answers already filled in.') :
      CATVIEW === 'all' ? dlgHead('Every kind of step' + to, 'Every step Nimbus can run. It goes in the right place with the company defaults, and its form opens so you can check it.') :
      dlgHead(esc(g ? g.n : 'Add a Step') + to, esc(g ? g.d : ''));
    var search = CATVIEW !== 'goals' && CATVIEW !== 'all' ? '' : '<div class="tb-cat-search">' + ico('search', 16) + '<input class="nim-in" id="tbCatQ" type="search" value="' + esc(CATQ) + '" placeholder="' +
      (CATVIEW === 'goals' ? 'Or type what you want, like wallpaper, VPN or Secure Boot' : 'Search, like BIOS, registry or Office') + '" autocomplete="off" aria-label="Search for a kind of step"/></div>';
    dlg(head + '<div class="tb-dlg-b">' + back + search + '<div id="tbCatRes" class="tb-catres">' + catBody() + '</div></div>' +
      '<div class="tb-dlg-f">' + (CATVIEW === 'all' ? '' : '<button class="tb-linkbtn" type="button" data-act="catall">Show every kind of step</button>') + '<span class="tb-sp"></span><button class="btn btn-secondary btn-sm" type="button" data-act="dlgclose">Cancel</button></div>');
  }
  function openCatalog(band) {
    if (!canChange()) { toast(frozenWhy()); return; }
    CATBAND = band || null; CATQ = ''; CATVIEW = 'goals';
    drawCat();
  }
  // Windows settings live in one step with a note per value: the registry step in the band the step was added from, else
  // the first one that is on. Make a separate step instead adds a new one.
  function regTarget() {
    var regs = steps.filter(function (s) { return s.type === 'registry' && !s.disabled; });
    return regs.filter(function (s) { return CATBAND && bandOf(idxOf(s.id), steps) === CATBAND; })[0] || regs[0] || null;
  }
  function goWin(pre, separate) {
    if (!canChange()) { toast(frozenWhy()); return; }
    var target = separate ? null : regTarget();
    closeDlg();
    if (target) {
      openStep(target.id);
      if (!ED || ED.id !== target.id) return;
      ED.winNote = true;
      if (pre) { wAdd(pre); ED.dirty = true; }
      renderEd();
      toast(pre ? 'Added "' + WBY[pre].n + '" to "' + target.name + '". Check it, then Save step.' : 'Pick the settings in "' + target.name + '", the step that holds this sequence\'s Windows settings.');
      return;
    }
    insertEntry(catEntry('registry'));
    if (pre && ED && ED.fresh) { wAdd(pre); wName(); renderEd(); }
  }
  // A new step with the company defaults: the default sequence's own step of that type when it has one, else the type's defaults.
  function insertEntry(c) {
    var t = TYPES[c.type];
    if (PLANNED[c.type] && !t.soonOk) { toast(PLANNED[c.type]); return; }
    if (ED && ED.dirty) { closeDlg(); ED.ask = 'discard'; ED.next = null; renderEd(); toast('Save or discard the changes to this step first.'); return; }
    dropFresh();
    // A new Windows settings or script step starts empty: its guided form asks what it should do.
    var d = c.type === 'restart' || c.type === 'registry' || c.type === 'run-script' ? null : tpl().filter(function (x) { return x.type === c.type && (c.type !== 'drivers' || phaseOf(x) === (c.phase === 'firstboot' ? 'firstboot' : 'winpe')); })[0], s;
    if (d) { s = copy(d); delete s.group; s.disabled = false; }
    else s = { type: c.type, name: c.l, params: copy(t.def || {}), continueOnError: !!t.coe };
    if (!d && t.when) s.when = copy(t.when);
    s.id = newId();
    if (!s.params) s.params = {};
    if (c.type === 'restart' && !d) { s.name = 'Restart to finish setup'; s.title = 'Restarting to finish setup'; s.detail = 'Setup continues by itself after the restart'; }
    if (c.type === 'drivers' && c.phase === 'firstboot') s.name = c.l;
    if (c.type === 'custom') { s.name = c.lib ? c.lib.name : 'Step'; s.params = { definition: c.lib ? c.lib.id : '', values: {} }; }
    if (c.type === 'secure-client') secureClientNew(s);
    if (c.type === 'office-install' && !s.params.config) delete s.params.config;
    if (PLANNED[c.type]) s.disabled = true; else delete s.disabled;
    var k = chooseGap(c);
    if (k === undefined || k < 0) k = steps.length;
    if (phaseAt(k, steps) === 'firstboot') s.phase = 'firstboot'; else delete s.phase;
    steps.splice(k, 0, s);
    closeDlg();
    openStep(s.id, true);
    var i = idxOf(s.id), prev = steps[i - 1];
    toast('Added "' + s.name + '" to ' + bandName(bandOf(i, steps)) + (prev ? ', after ' + prev.name : '') + '. Check it, then Save step.' + (s.disabled ? ' It stays off until the engine runs it.' : ''));
  }

  // ---------- compare and reset ----------
  function openCompare() {
    var d = defDiff(), ro = !canChange();
    if (!tpl().length) { toast('The company default could not be read.'); return; }
    var band = function (s) { var i = idxOf(s.id); return i < 0 ? '' : bandName(bandOf(i, steps)); };
    var item = function (c) { return '<div class="tb-di"><div><b>' + esc(c.s.name) + '</b><small>' + esc(band(c.s)) + '</small><ul>' + c.ph.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div><div class="tb-acts"><button class="btn btn-secondary btn-sm" type="button" data-act="cmpopen" data-id="' + esc(c.s.id) + '">Open</button>' + (ro ? '' : '<button class="btn btn-secondary btn-sm" type="button" data-act="cmpreset" data-id="' + esc(c.s.id) + '">' + ico('reset', 14) + ' Reset</button>') + '</div></div>'; };
    var rem = function (r) { return '<div class="tb-di"><div><b>' + esc(r.t.name) + '</b><small>' + (r.t.disabled ? 'Off in the default' : 'Not in this sequence') + '</small></div><div class="tb-acts">' + (ro ? '' : '<button class="btn btn-secondary btn-sm" type="button" data-act="cmpput" data-id="' + esc(r.t.id) + '">Put it back</button>') + '</div></div>'; };
    var add = function (s) { return '<div class="tb-di"><div><b>' + esc(s.name) + '</b><small>' + esc(band(s)) + '</small></div><div class="tb-acts"><button class="btn btn-secondary btn-sm" type="button" data-act="cmpopen" data-id="' + esc(s.id) + '">Open</button></div></div>'; };
    dlg(dlgHead('Compare with the default sequence', 'The company default is what every new ' + (isRep() ? 'Enrollment Repair' : seq.finish === 'hybrid' ? 'Hybrid' : 'Entra only') + ' sequence starts from. A difference is often on purpose; reset only what you did not mean to change.') +
      '<div class="tb-dlg-b"><div class="tb-tags"><span class="tb-tag def">' + d.changed.length + ' changed</span><span class="tb-tag mute">' + d.removed.length + ' not in this sequence</span><span class="tb-tag new">' + d.added.length + ' added</span><span class="tb-tag ok">' + d.same.length + ' the same</span></div>' +
      (d.changed.length ? '<section class="tb-sec"><div class="tb-sec-h">Different from the default</div><div class="tb-dl">' + d.changed.map(item).join('') + '</div></section>' : '') +
      (d.removed.length ? '<section class="tb-sec"><div class="tb-sec-h">In the default, not in this sequence</div><div class="tb-dl">' + d.removed.map(rem).join('') + '</div></section>' : '') +
      (d.added.length ? '<section class="tb-sec"><div class="tb-sec-h">Only in this sequence</div><div class="tb-dl">' + d.added.map(add).join('') + '</div></section>' : '') +
      (d.same.length ? '<details class="tb-more"><summary>The same as the default (' + d.same.length + ')</summary><p class="nim-hint">' + esc(d.same.map(function (s) { return s.name; }).join(', ')) + '.</p></details>' : '') + '</div>' +
      '<div class="tb-dlg-f">' + (ro ? '' : '<button class="btn btn-secondary btn-sm tb-danger" type="button" data-act="resetall">' + ico('reset', 15) + ' Reset the whole sequence to the company default</button>') + '<span class="tb-sp"></span><button class="btn btn-secondary btn-sm" type="button" data-act="dlgclose">Close</button></div>');
  }
  // A default step, ready to go into this sequence in place of (or as) step id.
  function fromDefault(t, cur) {
    var c = copy(t);
    c.id = cur ? cur.id : (idxOf(t.id) < 0 ? t.id : newId());
    if (cur && cur.group) c.group = cur.group; else if (cur) delete c.group;
    return c;
  }
  function resetStep(id) {
    var i = idxOf(id), d = i < 0 ? null : defMatch().by[id];
    if (!d) return false;
    steps[i] = fromDefault(d, steps[i]);
    return true;
  }
  function putBack(tid) {
    var r = defMatch().removed.filter(function (x) { return x.t.id === tid; })[0];
    if (!r) return null;
    var c = fromDefault(r.t, null), k = r.after ? idxOf(r.after) + 1 : 0;
    steps.splice(k, 0, c);
    return c;
  }
  function openResetAll() {
    if (!canChange()) return;
    var d = defDiff(), L = [], warn = [];
    d.changed.forEach(function (c) { var w = diffStep(c.s, c.d); if (c.ph.indexOf('In a different place') >= 0) w.push('Back in its default place'); L.push(c.s.name + ': ' + w.join('; ')); });
    d.removed.forEach(function (r) { L.push(r.t.name + ': added back' + (r.t.disabled ? ', turned off' : '')); });
    d.added.forEach(function (s) { L.push(s.name + ': removed'); });
    if (d.added.length) warn.push('Steps that are only in this sequence go away: ' + andList(d.added.map(function (s) { return s.name; })) + '. Add them again afterwards if you need them.');
    var br = steps.filter(function (s) { return s.type === 'branding' && !s.disabled; })[0];
    if (br) warn.push('The lock screen and wallpaper step goes back to off, as in the default, so devices keep the Windows look until it is turned on again.');
    dlg(dlgHead('Reset the whole sequence to the company default?', L.length ? 'Every step goes back to the company default, ' + tpl().length + ' steps. ' + (editable() ? 'This changes v' + M.version.version + ' (Draft) only.' : 'It is saved as a new draft; v' + M.version.version + ' keeps running until an admin approves the draft.') : 'This sequence already matches the company default.') +
      (L.length ? '<div class="tb-dlg-b"><section class="tb-sec"><div class="tb-sec-h">What changes (' + L.length + ')</div><ul class="tb-chg">' + L.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></section>' +
        (warn.length ? '<div class="tb-callout warn">' + ico('warn', 16) + '<div><p><b>Check before you reset:</b></p><ul>' + warn.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div></div>' : '') + '</div>' : '') +
      '<div class="tb-dlg-f"><span class="tb-sp"></span><button class="btn btn-secondary btn-sm" type="button" data-act="dlgclose">' + (L.length ? 'Keep my steps' : 'Close') + '</button>' + (L.length ? '<button class="btn btn-primary btn-sm tb-solid-danger" type="button" data-act="resetallyes">Reset to the company default</button>' : '') + '</div>', true);
  }
  // The tabs beside the steps when no step is open.
  function tabs() {
    var list = [['sequence', 'Sequence'], ['changes', 'Changes'], ['history', 'History']];
    return '<div class="tb-tabs" role="tablist">' + list.map(function (t) { return '<button type="button" role="tab" aria-selected="' + (tab === t[0]) + '" class="tb-tab' + (tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
  }
  function dis() { return canChange() ? '' : ' disabled="disabled"'; }
  // An image picked for a step: its preview (or the one just chosen), and an upload that adds a new library version and picks it.
  var PREVIEW = {};
  function imageBox(f, files, cur) {
    var pick = null;
    files.forEach(function (x) { if (x.id === cur) pick = x; });
    var src = PREVIEW[f.k] || (pick && pick.attachment ? '/sys_attachment.do?sys_id=' + encodeURIComponent(pick.attachment) : '');
    return '<div class="tb-drop" data-drop="' + esc(f.k) + '">' + (src ? '<img class="tb-thumb" alt="' + esc(f.l) + '" src="' + esc(src) + '"/>' : '<div class="tb-thumb tb-none">No image yet</div>') +
      '<div class="tb-dropmeta">' + (pick ? esc(pick.name + ' v' + pick.version + (pick.size ? ', ' + Math.ceil(pick.size / 1024) + ' KB' : '')) : 'Drop a JPG or PNG here, or upload one.') + '</div>' +
      (canChange() ? '<label class="btn btn-secondary btn-sm" style="cursor:pointer;margin:0" for="up_' + esc(f.k) + '">Upload a New Image</label><input type="file" accept="image/png,image/jpeg" id="up_' + esc(f.k) + '" data-upimg="' + esc(f.k) + '" data-uplabel="' + esc(f.l) + '" style="position:absolute;left:-9999px"/>' : '') +
      '<p class="nim-hint" style="margin:0">Stored in Azure and checked by its SHA-256 on the device. Each upload is a new version.</p></div>';
  }
  function uploadImage(k, labelText, file, brandId) { uploadFile(k, labelText, file, 'image', brandId); }
  // A file uploaded from the step drawer (an image, or an Intune app package): a new Content Library version, published and picked for this step.
  function uploadFile(k, labelText, file, kind, brandId) {
    var img = kind === 'image';
    if (img && (!file || !/^image\/(png|jpeg)$/.test(file.type))) { note('err', 'Pick a JPG or PNG image.'); return; }
    if (img && file.size > 20 * 1048576) { note('err', 'Images up to 20 MB.'); return; }
    if (kind === 'intunewin' && (!file || !/\.intunewin$/i.test(file.name))) { note('err', 'Pick a file that ends in .intunewin, made with Microsoft\'s Win32 Content Prep Tool.'); return; }
    if (kind === 'intunewin' && file.size > 2 * 1073741824) { note('err', 'Intune app packages up to 2 GB.'); return; }
    if (kind === 'msi' && (!file || !/\.msi$/i.test(file.name) || file.size > 500 * 1048576)) { note('err', 'Pick a Windows Installer file (.msi), up to 500 MB.'); return; }
    if (kind === 'vpn_profile' && (!file || !/\.xml$/i.test(file.name) || file.size >= 204800)) { note('err', 'Pick a Secure Client profile (.xml), under 200 KB.'); return; }
    if (kind === 'script' && (!file || !/\.ps1$/i.test(file.name) || file.size > 200 * 1048576)) { note('err', 'Pick a PowerShell script (.ps1), up to 200 MB.'); return; }
    var pv = '', ve = document.querySelector('[data-pf="version"]');
    if (kind === 'msi') {
      pv = ve ? String(ve.value || '').trim() : '';
      if (!VER_RE.test(pv)) { note('err', 'Type the Secure Client version first, like 5.1.18.314, then upload the installer. It is recorded with that version.'); return; }
    }
    var pre = kind === 'vpn_profile' ? file.text().then(function (x) { return window.nimVpnProfileProblem(x); }) : Promise.resolve('');
    var s = brandId ? null : ED ? ED.s : null;
    if (!brandId && !s) return;
    if (img) { PREVIEW[k] = URL.createObjectURL(file); if (s) renderEd(); else render(); }
    note('info', 'Uploading ' + file.name + '...');
    var name = img ? labelText + ' (' + (M.sequence ? M.sequence.name : 'task sequence') + ')' : file.name.replace(/\.[^.]+$/, '').slice(0, 120);
    pre.then(function (why) {
      if (why) { note('err', why); return null; }
      return api('POST', '/content/files', { kind: kind, name: name, notes: 'Uploaded in the task sequence editor.', productVersion: pv || undefined });
    }).then(function (r) {
      if (!r) return null;
      if (r.status !== 201 || !r.json || !r.json.id) { note('err', r.error || 'The upload could not be started.'); return null; }
      var id = r.json.id;
      return fetch('/api/now/attachment/file?table_name=u_intune_img_media&table_sys_id=' + encodeURIComponent(id) + '&file_name=' + encodeURIComponent(file.name), {
        method: 'POST', credentials: 'same-origin', headers: { 'Accept': 'application/json', 'Content-Type': file.type || 'application/octet-stream', 'X-UserToken': window.g_ck || '' }, body: file
      }).then(function (x) { return x.status < 300; }, function () { return false; }).then(function (ok) {
        if (!ok) { note('err', 'The upload to ServiceNow failed. Try again.'); return null; }
        if (!img) note('info', 'Hashing ' + file.name + ' and copying it to Azure...');
        return api('POST', '/content/files/' + encodeURIComponent(id) + '/publish').then(function (p) {
          if (p.status !== 200) { note('err', p.error || 'The file could not be stored in Azure.'); return null; }
          return api('GET', '/content').then(function (cl) {
            if (cl.status === 200 && cl.json) LIB = cl.json;
            var bs = brandId ? stepById(brandId) : null;
            if (bs) { if (!bs.params) bs.params = {}; bs.params[k] = { content: id }; render(); persist(file.name + ' is uploaded and picked.'); return; }
            if (!ED || ED.s !== s) { note('info', file.name + ' is uploaded to the Content Library.'); return; }
            if (!s.params) s.params = {};
            s.params[k] = { content: id };
            ED.dirty = true;
            renderEd();
            note('ok', file.name + ' is uploaded and picked for this step. Press Save Step to keep it.');
          });
        });
      });
    });
  }
  // A choice's hint, per option when the field has one for each (hs); the connect screen adds why it waits for the engine.
  function choiceHint(f, cv) {
    var h = f.hs && f.hs[cv] ? f.hs[cv] : f.h || '';
    if (f.k === 'firstSignIn' && cv === 'connect' && PLANNED['secure-client:connect']) h += ' ' + PLANNED['secure-client:connect'];
    return h;
  }
  function field(f, s) {
    var v = f.k ? getPath(s.params || {}, f.k) : s.params, id = 'pf_' + f.k.replace(/\./g, '_'), d = dis();
    if (f.t === 'dashboards') return fDash(s);
    if (f.t === 'bool') {
      var on = v === undefined ? !!f.d : !!v;
      return '<div class="nim-f">' + swl(id, on, f.l, f.h ? esc(f.h) : '', 'data-pf="' + esc(f.k) + '" data-kind="bool"' + d) + err(f.k) + '</div>';
    }
    if (f.t === 'rcbool') {
      // A yes or no asked as two cards, each saying what it means.
      var bv = v === undefined ? !!f.d : v === true;
      return '<div class="nim-f"><span class="nim-lbl">' + esc(f.l) + '</span><div class="tb-rcards">' + f.o.map(function (o) {
        var sel = o[0] === bv;
        return '<label class="tb-rcard' + (sel ? ' on' : '') + '"><input type="radio" name="rc_' + esc(f.k) + '" value="' + o[0] + '" data-pf="' + esc(f.k) + '" data-kind="rcbool"' + (sel ? ' checked="checked"' : '') + d + '/>' +
          '<span><b>' + esc(o[1]) + '</b><small>' + esc(o[2]) + '</small></span></label>';
      }).join('') + '</div>' + err(f.k) + '</div>';
    }
    if (f.t === 'account') {
      var am = /^\{\{([A-Za-z0-9_]+)(\|([^}]*))?\}\}$/.exec(String(v || '')), avar = am ? am[1] : '', vars = (M.version && M.version.variables) || {};
      var shown = am ? String(vars[avar] !== undefined && vars[avar] !== '' ? vars[avar] : (am[3] || '')) : String(v || '');
      return '<div class="nim-f"><label class="nim-lbl" for="pf_account">' + esc(f.l) + '</label><input class="nim-in" id="pf_account" data-pf="account" data-kind="account" data-var="' + esc(avar) + '" data-orig="' + esc(shown) + '" value="' + esc(shown) + '" placeholder="LocalAdmin"' + d + '/>' +
        '<p class="nim-hint">' + (avar ? 'From the sequence variable <b>' + esc(avar) + '</b> (Options, Variables). Type another name here to use it for this step only.' : 'Typed for this step. Windows creates this account if it is not there, or resets its password if it is.') + '</p>' + err('account') + '</div>';
    }
    if (f.t === 'secret') {
      var SL = { localadmin: 'Local administrator password', 'bios-lenovo': 'Lenovo BIOS password', 'bios-dell': 'Dell BIOS password', 'bios-hp': 'HP BIOS password', 'provisioning-package': 'Entra enrollment package' };
      var list = (M.secrets || []).slice(), known = list.some(function (x) { return x.name === v; });
      if (v && !known) list.unshift({ name: v, set: false });
      var cur = list.filter(function (x) { return x.name === v; })[0];
      return '<div class="nim-f"><label class="nim-lbl">' + esc(f.l) + '</label><select class="nim-in" data-pf="' + esc(f.k) + '" data-kind="text"' + d + '><option value="">Pick a secret</option>' +
        list.map(function (x) { return '<option value="' + esc(x.name) + '"' + (x.name === v ? ' selected="selected"' : '') + '>' + esc((SL[x.name] || x.name) + (x.set === false ? ' (not set yet)' : '')) + '</option>'; }).join('') + '</select>' +
        '<p class="nim-hint">' + (cur ? (cur.set === false ? '<b>Not set yet.</b> Set it in Settings, Device Secrets, or this step fails when it runs.' : 'Set in Settings, Device Secrets. The device gets it only when this step runs, and it never shows in logs.') : 'Pick the secret this step uses; values are set in Settings, Device Secrets.') + '</p>' + err(f.k) + '</div>';
    }
    if (f.t === 'content') {
      // A file from the content library ({ content: id }), or a link kept from before ({ url, sha256 }, often variables).
      var files = (LIB ? LIB.files : []).filter(function (x) { return x.kind === f.kind && x.published; });
      var cur = v && v.content ? v.content : '', keep = v && v.url && !v.content;
      return '<div class="nim-f"><label class="nim-lbl">' + esc(f.l) + '</label><select class="nim-in" data-pf="' + esc(f.k) + '" data-kind="content"' + d + '><option value="">None</option>' +
        (keep ? '<option value="__keep" selected="selected">Link: ' + esc(v.url) + '</option>' : '') +
        files.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === cur ? ' selected="selected"' : '') + '>' + esc(x.name + ' v' + x.version) + '</option>'; }).join('') +
        '</select>' + (f.kind === 'image' ? imageBox(f, files, cur) : '<p class="nim-hint">' + (files.length ? 'From the content library; the device checks its SHA-256.' : 'Upload one under Content library first.') + '</p>') + err(f.k) + '</div>';
    }
    if (f.t === 'pkg') {
      var PK = PKGS[f.kind] || PKGS.intunewin;
      // An Intune app package from the Content Library, with an upload right here (a new library version, picked for this step).
      var pf = (LIB ? LIB.files : []).filter(function (x) { return x.kind === f.kind && x.published; }), pc = v && v.content ? v.content : '', pk = v && v.url && !v.content, pp = null;
      pf.forEach(function (x) { if (x.id === pc) pp = x; });
      return '<div class="nim-f"><label class="nim-lbl">' + esc(f.l) + '</label><select class="nim-in" data-pf="' + esc(f.k) + '" data-kind="content"' + d + '><option value="">' + esc(PK.pick) + '</option>' +
        (pk ? '<option value="__keep" selected="selected">Link: ' + esc(v.url) + '</option>' : '') +
        pf.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === pc ? ' selected="selected"' : '') + '>' + esc(x.name + ' v' + x.version) + '</option>'; }).join('') + '</select>' +
        '<div class="tb-drop" data-drop="' + esc(f.k) + '"><div class="tb-thumb tb-none tb-pkg" aria-hidden="true">&#128230;</div><div class="tb-dropmeta">' +
        (pp ? esc(pp.name + ' v' + pp.version + (pp.productVersion ? ', version ' + pp.productVersion : '') + (pp.size ? ', ' + sizeText(pp.size) : '') + ', SHA-256 ' + pp.sha256.slice(0, 12) + '...') : esc(PK.drop)) + '</div>' +
        (canChange() ? '<label class="btn btn-secondary btn-sm" style="cursor:pointer;margin:0" for="up_' + esc(f.k) + '">' + esc(PK.up) + '</label><input type="file" accept="' + PK.acc + '" id="up_' + esc(f.k) + '" data-upfile="' + esc(f.k) + '" data-upkind="' + esc(f.kind) + '" style="position:absolute;left:-9999px"/>' : '') +
        '<p class="nim-hint" style="margin:0">' + esc(f.h || PK.h) + '</p></div>' + err(f.k) + '</div>';
    }
    if (f.t === 'proof') {
      // Proof that the install worked: a file the app puts down, or a registry value it sets (HKLM).
      var ck = s.params && s.params.check, pm = MODE[s.id + ':proof'] || (ck && ck.registry ? 'registry' : ck && ck.file !== undefined ? 'file' : 'none'), rg = (ck && ck.registry) || {};
      return '<div class="nim-f"><label class="nim-lbl">How does Nimbus know it worked?</label><select class="nim-in" data-proof="mode"' + d + '>' +
        [['none', 'It does not check: the install command\'s result decides'], ['file', 'A file the app puts on the device'], ['registry', 'A registry value the app sets']].map(function (o) {
          return '<option value="' + o[0] + '"' + (o[0] === pm ? ' selected="selected"' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>' +
        (pm === 'file' ? '<input class="nim-in nim-mono" style="margin-top:8px" data-proof="file" value="' + esc((ck && ck.file) || '') + '" placeholder="C:\\Windows\\Web\\Wallpaper\\picture.jpg"' + d + '/>' : '') +
        (pm === 'registry' ? '<div class="tb-proofreg"><input class="nim-in nim-mono" data-proof="key" value="' + esc(rg.key || '') + '" placeholder="HKLM\\SOFTWARE\\Company\\App"' + d + '/><input class="nim-in" data-proof="name" value="' + esc(rg.name || '') + '" placeholder="Value name"' + d + '/>' +
          '<input class="nim-in" data-proof="value" value="' + esc(rg.value === undefined ? '' : rg.value) + '" placeholder="Value (optional)"' + d + '/></div>' : '') +
        '<p class="nim-hint">' + (pm === 'file' ? 'After the install, the step checks that this file is there. When it is not, the job stops as Needs attention, with Retry.' :
          pm === 'registry' ? 'After the install, the step checks this value under HKLM. Leave the value empty when it only has to exist.' : 'Add a check when the app leaves something to find: it proves the install really worked.') + '</p>' + err('proof') + '</div>';
    }
    if (f.t === 'officecfg') {
      // The Office Deployment Tool XML: a Content Library file, or pasted into the step.
      var oc = s.params && s.params.config, pasted = !!(oc && typeof oc.content === 'string' && !/^[0-9a-f]{32}$/.test(oc.content)), om = MODE[s.id + ':office'] || (pasted ? 'paste' : 'library');
      var ofl = (LIB ? LIB.files : []).filter(function (x) { return x.kind === 'office_xml' && x.published; }), occ = oc && !pasted && oc.content ? oc.content : '', okeep = oc && oc.url && !oc.content;
      return '<div class="nim-f"><label class="nim-lbl">Which Office setup?</label><select class="nim-in" data-office="mode"' + d + '><option value="library"' + (om === 'library' ? ' selected="selected"' : '') + '>From the Content Library</option>' +
        '<option value="paste"' + (om === 'paste' ? ' selected="selected"' : '') + '>Pasted here</option></select>' +
        (om === 'library' ? '<select class="nim-in" style="margin-top:8px" data-pf="config" data-kind="content"' + d + '><option value="">Pick a configuration</option>' + (okeep ? '<option value="__keep" selected="selected">Link: ' + esc(oc.url) + '</option>' : '') +
          ofl.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === occ ? ' selected="selected"' : '') + '>' + esc(x.name + ' v' + x.version) + '</option>'; }).join('') + '</select>' +
          '<p class="nim-hint">' + (ofl.length ? 'An Office Deployment Tool XML from the Content Library. The device checks its SHA-256.' : 'There is no Office configuration in the Content Library yet. Add one there (Files, Office configuration), or paste it here.') + '</p>' :
          '<textarea class="nim-in nim-mono" style="margin-top:8px" rows="10" spellcheck="false" data-office="xml" placeholder="' + esc('<Configuration>\n  <Add OfficeClientEdition="64" Channel="MonthlyEnterprise">\n    <Product ID="O365ProPlusRetail">') + '"' + d + '>' + esc(pasted ? oc.content : '') + '</textarea>' +
          '<p class="nim-hint">The Office Deployment Tool XML, starting with &lt;Configuration&gt;, under 20,000 characters. It is saved with this step.</p>') + err('config') + '</div>';
    }
    if (f.t === 'choice') {
      var cv = v === undefined || v === null || v === '' ? f.o[0][0] : String(v);
      return '<div class="nim-f"><label class="nim-lbl">' + esc(f.l) + '</label><select class="nim-in" data-pf="' + esc(f.k) + '" data-kind="text"' + d + '>' +
        f.o.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === cv ? ' selected="selected"' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>' + (choiceHint(f, cv) ? '<p class="nim-hint">' + esc(choiceHint(f, cv)) + '</p>' : '') + err(f.k) + '</div>';
    }
    if (f.t === 'list') return '<div class="nim-f"><label class="nim-lbl">' + esc(f.l) + '</label><textarea class="nim-in" rows="6" data-pf="' + esc(f.k) + '" data-kind="list"' + d + '>' + esc((v || []).join('\n')) + '</textarea></div>';
    if (f.t === 'json') return '<div class="nim-f"><label class="nim-lbl">Settings (JSON)</label><p class="nim-hint">' + esc(f.l) + '</p><textarea class="tb-json" data-pf="" data-kind="json"' + d + '>' + esc(JSON.stringify(s.params || {}, null, 2)) + '</textarea></div>';
    if (f.t === 'registry') {
      var rows = (s.params && s.params.values) || [];
      return '<div class="nim-f"><label class="nim-lbl">Registry Values</label><p class="nim-hint">Key starts with HKLM\\SOFTWARE, HKLM\\SYSTEM or HKDU (every new user).</p>' +
        rows.map(function (r, i) {
          return '<div class="tb-reg" data-reg="' + i + '"><input class="nim-in nim-mono" data-rk="key" value="' + esc(r.key) + '" placeholder="HKLM\\SOFTWARE\\..."' + d + '/><input class="nim-in" data-rk="name" value="' + esc(r.name) + '" placeholder="Value name"' + d + '/>' +
            '<select class="nim-in" data-rk="type"' + d + '>' + ['DWord', 'String', 'ExpandString', 'QWord', 'MultiString', 'Binary'].map(function (t) { return '<option' + (r.type === t ? ' selected="selected"' : '') + '>' + t + '</option>'; }).join('') + '</select>' +
            '<input class="nim-in" data-rk="value" value="' + esc(r.value === undefined ? '' : r.value) + '" placeholder="Value"' + d + '/>' +
            (editable() ? '<button class="btn btn-secondary btn-sm" type="button" data-regdel="' + i + '">Remove</button>' : '<span></span>') + '</div>';
        }).join('') + (editable() ? '<button class="btn btn-secondary btn-sm" type="button" data-regadd="1">+ Add a value</button>' : '') + '</div>';
    }
    return '<div class="nim-f"><label class="nim-lbl">' + esc(f.l) + '</label><input class="nim-in' + (f.mono || /url|sha|secret/i.test(f.k) ? ' nim-mono' : '') + '" type="' + (f.t === 'number' ? 'number' : 'text') + '" data-pf="' + esc(f.k) + '" data-kind="' + f.t + '" value="' + esc(v === undefined ? '' : v) + '" placeholder="' + esc(f.ph || '') + '"' + d + '/>' +
      (f.h ? '<p class="nim-hint">' + esc(f.h) + '</p>' : '') + err(f.k) + '</div>';
  }
  function err(k) { return '<p class="nim-hint" data-err="' + esc(k) + '" style="display:none;color:var(--fg-red)"></p>'; }
  function sizeText(n) { return n < 1048576 ? Math.ceil(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }
  function libName(v) { var id = v && v.content, n = ''; ((LIB && LIB.files) || []).forEach(function (x) { if (x.id === id) n = x.name + ' v' + x.version; }); return n || (v && v.url ? 'From a link' : ''); }
  function libVer(v) { var id = v && v.content, n = ''; ((LIB && LIB.files) || []).forEach(function (x) { if (x.id === id) n = x.productVersion || ''; }); return n; }
  // The first Intune app most sequences need: InstallWallpapers, which puts the lock screen and wallpaper files where Intune's policy looks.
  function exampleWallpapers(s) {
    if (!s) return;
    if (!s.params) s.params = {};
    var pick = null;
    ((LIB && LIB.files) || []).forEach(function (x) { if (x.kind === 'intunewin' && x.published && /installwallpapers/i.test(x.name) && (!pick || x.version > pick.version)) pick = x; });
    if (pick) s.params['package'] = { content: pick.id };
    s.params.command = 'powershell.exe -ExecutionPolicy Bypass -NoProfile -File InstallWallpapers.ps1';
    s.params.check = { file: 'C:\\Windows\\Web\\Wallpaper\\LockScreenWallpaper_v1.jpg' };
    s.params.timeoutMinutes = 15;
    if (s.name === TYPES['intune-app'].l) s.name = 'Install the wallpapers';
    delete MODE[s.id + ':proof'];
    note(pick ? 'ok' : 'info', pick ? 'Filled in the wallpaper example with ' + pick.name + ' v' + pick.version + '. Press Save Step to keep it.' : 'Filled in the command and the proof. Upload InstallWallpapers.intunewin in the step to finish.');
  }
  // A new Cisco Secure Client step: the newest installers and profile in the Content Library, their version, and the
  // suggested condition (only away from the office).
  function secureClientNew(s) {
    var best = {};
    ((LIB && LIB.files) || []).forEach(function (x) {
      if (!x.published) return;
      var tx = x.name + ' ' + (x.file || '');
      var slot = x.kind === 'vpn_profile' ? 'profile' : x.kind !== 'msi' ? '' : /start before|sbl/i.test(tx) ? 'sbl' : /secure client|anyconnect|core-vpn/i.test(tx) ? 'core' : '';
      if (slot && (!best[slot] || x.updated > best[slot].updated)) best[slot] = x;
    });
    s.params = { firstSignIn: 'connect', startBeforeLogon: 'first-sign-in' };
    ['core', 'sbl', 'profile'].forEach(function (k) { if (best[k]) s.params[k] = { content: best[k].id }; });
    if (best.core && best.core.productVersion) s.params.version = best.core.productVersion;
    s.when = [{ 'var': 'NimbusOffice', equals: 'false' }];
  }
  // A step from the Step library: its fields, filled in here, become the script's parameters.
  function customFields(s) {
    var def = customDef(s), d = dis(), vals = (s.params && s.params.values) || {};
    if (!def) return '<div class="nim-msg warn">This step is not in the Step library any more. Remove it, or pick another step.</div>';
    var df = (def.definition && def.definition.fields) || [];
    var out = '<p class="nim-hint" style="margin-bottom:12px">From the Step Library: <b>' + esc(def.name + ' v' + def.version) + '</b>. ' + esc((def.definition && def.definition.description) || '') + '</p>';
    if (!df.length) return out + '<div class="nim-empty">This step has no fields to fill in.</div>';
    return out + df.filter(function (f) { return !f.hidden; }).map(function (f) {
      var v = vals[f.key] !== undefined ? vals[f.key] : f['default'], lbl = '<label class="nim-lbl">' + esc(f.label) + (f.required ? ' (required)' : '') + '</label>', hint = f.help ? '<p class="nim-hint">' + esc(f.help) + '</p>' : '';
      if (f.type === 'boolean') return '<div class="nim-f">' + swl('cv_' + String(f.key).replace(/[^A-Za-z0-9_]/g, '_'), v === true || v === 'true', f.label, f.help ? esc(f.help) : '', 'data-pf="' + esc(f.key) + '" data-kind="cv"' + d) + '</div>';
      if (f.type === 'dropdown') return '<div class="nim-f">' + lbl + '<select class="nim-in" data-pf="' + esc(f.key) + '" data-kind="cv"' + d + '><option value="">Pick one</option>' +
        (f.options || []).map(function (o) { return '<option' + (String(v) === o ? ' selected="selected"' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>' + hint + '</div>';
      if (f.type === 'content') {
        var files = ((LIB && LIB.files) || []).filter(function (x) { return x.published; });
        return '<div class="nim-f">' + lbl + '<select class="nim-in" data-pf="' + esc(f.key) + '" data-kind="cv"' + d + '><option value="">None</option>' +
          files.map(function (x) { return '<option value="' + esc(x.id) + '"' + (String(v) === x.id ? ' selected="selected"' : '') + '>' + esc(x.name + ' v' + x.version) + '</option>'; }).join('') + '</select>' + hint + '</div>';
      }
      if (f.type === 'longtext') return '<div class="nim-f">' + lbl + '<textarea class="nim-in" rows="4" data-pf="' + esc(f.key) + '" data-kind="cv"' + d + '>' + esc(v) + '</textarea>' + hint + '</div>';
      return '<div class="nim-f">' + lbl + '<input class="nim-in" type="' + (f.type === 'number' ? 'number' : 'text') + '"' + (f.type === 'number' ? ' data-num="1"' : '') + ' data-pf="' + esc(f.key) + '" data-kind="cv" value="' + esc(v) + '"' + d + '/>' + hint + '</div>';
    }).join('');
  }
  // Bring Up to Date: the default template's steps this version lacks (placed after the step they follow in the template),
  // settings added to the template since, and its variables. Nothing the builder changed is overwritten. One-of-a-kind
  // steps match by type as well as by id, so a step the builder added under another id is not added twice.
  var MANY = { restart: 1, registry: 1, 'run-script': 1, wait: 1, custom: 1, drivers: 1, 'secret-check': 1 };
  var FILL = { partition: { targetDisk: 'fastest', allDisks: true, otherDisks: 'data' } };
  function upToDate(st, vr) {
    var tpl = (M.template && M.template.steps) || [], added = [], filled = [], n = 0;
    var same = function (s, t) { return s.id === t.id || (!MANY[t.type] && s.type === t.type); };
    tpl.forEach(function (t, i) {
      var have = st.filter(function (s) { return same(s, t); })[0];
      if (have) {
        var f = FILL[have.type], p = have.params || (have.params = {});
        if (f) Object.keys(f).forEach(function (k) { if (p[k] === undefined) { p[k] = f[k]; n++; if (filled.indexOf(have.name) < 0) filled.push(have.name); } });
        if (have.type === 'branding') ['lockScreen', 'wallpaper'].forEach(function (k) {
          var x = p[k];
          if (x && /^\{\{\w+\}\}$/.test(x.url || '')) { x.url = x.url.replace('}}', '|}}'); x.sha256 = String(x.sha256 || '').replace(/\}\}$/, '|}}').replace('||', '|'); n++; if (filled.indexOf(have.name) < 0) filled.push(have.name); }
        });
        if (have.type === 'partition' && have.name === 'Partition the disk') { have.name = t.name; n++; }
        return;
      }
      var pos = -1;
      for (var j = i - 1; j >= 0 && pos < 0; j--) for (var k = 0; k < st.length; k++) if (same(st[k], tpl[j])) { pos = k; break; }
      var c = copy(t);
      if (st.some(function (s) { return s.id === c.id; })) c.id = newId();
      st.splice(pos + 1, 0, c); added.push(t.name); n++;
    });
    var tv = (M.template && M.template.variables) || {}, vAdded = [];
    Object.keys(tv).forEach(function (k) { if (vr[k] === undefined) { vr[k] = tv[k]; vAdded.push(k); n++; } });
    var parts = [];
    if (added.length) parts.push('added ' + added.join(', '));
    if (filled.length) parts.push('new settings on ' + filled.join(', '));
    if (vAdded.length) parts.push('new variables ' + vAdded.join(', '));
    return { steps: st, vars: vr, count: n, text: parts.length ? parts.join('; ') + '.' : 'nothing to change.' };
  }
  // What a step does, in one plain sentence from its settings (the second line of a step, and the top of its form).
  // A registry value as a known Windows setting (WSET), when its key and name match (and its value, for an on or off setting).
  function wMatch(v) {
    if (!v) return null;
    var k = String(v.key || '').toLowerCase(), n = String(v.name || '').toLowerCase();
    return WSET.filter(function (w) {
      if (w.key.toLowerCase() !== k || w.vn.toLowerCase() !== n) return false;
      if (w.path) return true;
      if (w.ch) return w.ch.some(function (o) { return o[0] === String(v.value); });
      return String(w.v) === String(v.value);
    })[0] || null;
  }
  function wLabel(v, w) { if (!w.ch) return w.n; var o = w.ch.filter(function (x) { return x[0] === String(v.value); })[0]; return w.n + ': ' + (o ? o[1].toLowerCase() : v.value); }
  function wPhrase(v, w) { return typeof w.say === 'function' ? w.say(v.value) : w.say; }
  function regWho(v) { return /^HKDU/i.test(String(v.key || '')) ? 'Every new user' : 'This device'; }
  function regWords(v) { var w = wMatch(v); if (w) return wPhrase(v, w); if (REGW[v.name]) return REGW[v.name](v.value); return v.note ? lcFirst(String(v.note)) : (v.name || 'a value') + ' set to ' + v.value; }
  // A BIOS option name as people read it: the known name, or the maker's name split into words.
  function biosName(m, k) {
    var x = (m === 'dell' ? DELL_SET : LENOVO_SET)[k];
    if (x) return x[0];
    var w = String(k).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(' ').map(function (p, i) { return p.length > 1 && p === p.toUpperCase() ? p : i ? p.toLowerCase() : p; });
    return w.join(' ');
  }
  function biosWords(p) {
    var parts = ['lenovo', 'dell'].filter(function (m) { return p[m]; }).map(function (m) {
      var x = p[m], keys = Object.keys(x.settings || {}), w = keys.slice(0, 3).map(function (k) { var v = x.settings[k], n = biosName(m, k); return /^enable/i.test(v) ? n + ' on' : /^disable/i.test(v) ? n + ' off' : n + ' set to ' + v; });
      if (keys.length > 3) w.push((keys.length - 3) + ' more');
      if (x.loadDefaults) w.unshift('the maker\'s defaults first');
      return { m: m, w: andList(w) || 'no options' };
    });
    if (!parts.length) return 'No makers picked yet';
    var s = parts.length === 2 && parts[0].w === parts[1].w ? 'Sets on Lenovo and Dell: ' + parts[0].w : 'Sets ' + parts.map(function (x) { return 'on ' + MAKER[x.m] + ': ' + x.w; }).join('; ');
    return s + '. It tries without a password first, then the stored BIOS password';
  }
  function gateItems(L) {
    var seen = {}, out = [];
    L.forEach(function (s) { var t = TYPES[s.type]; if (!t || !t.gate || s.disabled || seen[t.gate]) return; seen[t.gate] = 1; out.push(t.gate); });
    return out;
  }
  function summary(s) {
    var p = s.params || {}, t = TYPES[s.type] || { l: s.type, d: '' };
    switch (s.type) {
      case 'facts': return 'Reads the model, serial number, drives, firmware and TPM, for the conditions and the device name';
      case 'user-capture': return 'Copies the user\'s files off before the erase, up to ' + (p.maxGB || 50) + ' GB' + (p.skipOneDrive !== false ? ', leaving out folders already in OneDrive' : '');
      case 'partition': {
        var dk = p.targetDisk === 'previous' ? 'the drive that held Windows before' : 'the ' + ({ largest: 'largest', smallest: 'smallest' }[p.targetDisk] || 'fastest') + ' drive';
        if (p.allDisks === false) return 'Erases ' + dk + ' only, then makes the EFI, MSR, Windows and Recovery partitions on it. Other drives are left alone';
        return 'Erases every internal drive, then makes the EFI, MSR, Windows and Recovery partitions on ' + dk + (p.otherDisks === 'empty' ? '. Other drives are left without partitions' : '');
      }
      case 'secure-erase': return (p.method === 'clear' ? 'Clears every internal drive with one overwrite pass' : 'Purges every internal drive (NIST 800-88)') + ', then records a wipe certificate';
      case 'windows-apply': return release ? 'Downloads ' + (release === 'W11' || release === 'W10' ? 'the newest approved Windows ' + release.slice(1) + ' build' : winLabel(release) + ', the newest approved build') + ' from Microsoft and writes it to the disk' : 'No Windows release is picked yet (Sequence tab)';
      case 'appx-remove': { var a = (p.packages || []).map(appName); return a.length ? 'Removes ' + a.length + ' built-in app' + (a.length === 1 ? '' : 's') + ': ' + (a.length > 4 ? a.slice(0, 4).join(', ') + ' and ' + (a.length - 4) + ' more' : andList(a)) : 'No apps picked yet'; }
      case 'drivers': return phaseOf(s) === 'firstboot' ? 'Installs the drivers staged in the boot image' : 'Adds the maker\'s driver pack for this model, or the boot image\'s network and storage drivers when there is none';
      case 'bios-settings': return biosWords(p);
      case 'oem-updates': return 'Runs the ' + (makers(p) || 'Dell, Lenovo and HP') + ' update tools for drivers' + (p.bios !== false ? ', BIOS and firmware' : '') + ', up to ' + (p.maxRounds || 3) + ' rounds';
      case 'provisioning-package': return 'Joins Microsoft Entra and enrolls in Intune with ' + secretWords(p.secret) + ' from Device Secrets. Imaging waits until the join works';
      case 'offline-domain-join': return 'Joins ' + (varText(p.domain || '') || 'the company domain') + ' offline, with a join file from Nimbus Server';
      case 'unattend': return 'Sets the name ServiceNow worked out, ' + (varText(p.language || '{{OSDUILanguage}}') || 'the language') + ', the ' + (varText(p.inputLocale || '{{OSDInputLocale}}') || 'default') + ' keyboard and ' + (varText(p.timeZone || '{{OSDTimeZone}}') || 'the time zone');
      case 'registry': { var v = p.values || []; if (!v.length) return 'No settings picked yet'; var w = v.map(regWords); return (v.length === 1 ? 'Changes one Windows setting: ' : 'Changes ' + v.length + ' Windows settings: ') + (w.length > 3 ? w.slice(0, 3).join(', ') + ' and ' + (w.length - 3) + ' more' : andList(w)); }
      case 'stage-firstboot': return 'Copies what first boot needs into the new Windows';
      case 'restart': { if (phaseOf(s) !== 'firstboot') return 'Restarts into the new Windows, which finishes its own setup'; var i = idxOf(s.id); return i > 0 && steps[i - 1].type === 'drivers' ? 'Restarts so the drivers finish installing' : 'Restarts the device and carries on by itself'; }
      case 'local-admin': return 'Sets the ' + (varText(p.account || '') || 'local admin') + ' password from Device Secrets, until Intune LAPS rotates it';
      case 'branding': {
        var ln = p.lockScreen ? libName(p.lockScreen) : '', wn = p.wallpaper ? libName(p.wallpaper) : '';
        if (p.lockScreen && p.lockScreen.content || p.wallpaper && p.wallpaper.content) return 'Sets ' + andList([ln && 'the lock screen ' + ln, wn && 'the wallpaper ' + wn].filter(Boolean)) + ' from the Content Library';
        if (p.lockScreen || p.wallpaper) { var bf = brandFrom(p.lockScreen || p.wallpaper); return 'Sets the lock screen and wallpaper from ' + (bf === 'From a link' ? 'links' : /^From the/.test(bf) ? 'the image variables' : 'the image variables, which are empty, so Windows keeps its own look'); }
        return 'No images picked yet';
      }
      case 'sign-in-screen': return p.hideLastUser === false ? 'Shows the last user on the sign-in screen' : 'Opens Windows with nobody shown as signed in';
      case 'user-restore': return 'Puts the copied files back for the same user';
      case 'windows-update': return 'Installs every update Windows Update offers' + (p.drivers !== false ? ', drivers included' : '') + ', for up to ' + (p.maxMinutes || 90) + ' minutes';
      case 'gate': { var g = gateItems(steps); return g.length ? 'Holds sign-in until these are done: ' + andList(g) : 'Waits until every ready check passes, then shows Ready'; }
      case 'log-upload': return 'Sends the job\'s logs to Azure for IT, with secrets removed';
      case 'office-install': return 'Installs Microsoft 365 Apps from ' + (p.config && typeof p.config.content === 'string' && !/^[0-9a-f]{32}$/.test(p.config.content) ? 'a pasted configuration' : p.config ? (libName(p.config) || 'a configuration link') : 'no configuration yet') + (p.background === false ? '' : '. It runs in the background and the ready check waits for it');
      case 'intune-app': return 'Installs ' + (libName(p['package']) || 'no package yet') + (p.check && p.check.file ? ', proved by a file' : p.check && p.check.registry ? ', proved by a registry value' : '') +
        (p.background === true ? '. It installs in the background: Ready does not wait, and Nimbus checks it for up to ' + (p.waitMinutes || 45) + ' minutes from the start of the install' : '');
      case 'secure-client': return 'Installs Cisco Secure Client ' + (p.version || libVer(p.core) || '(no version yet)') + ', with ' + ({ connect: 'a connect screen for the first sign-in', 'start-before-logon': 'Start Before Logon until the first sign-in', off: 'nothing extra for the first sign-in' })[p.firstSignIn || (p.startBeforeLogon === 'off' ? 'off' : 'connect')] + (p.profile ? '' : '. No profile picked yet');
      case 'run-script': return p.script ? 'Runs ' + (libName(p.script) || 'a script') + (p['arguments'] ? ' with extra settings' : '') + ', checked against its fingerprint first so a changed file never runs' : 'No script picked yet';
      case 'dashboard': {
        var dbs = dashOf(p);
        if (!dbs.length) return 'No dashboards picked yet';
        var dbn = function (d) { return typeof d.name === 'string' && d.name.trim() ? '"' + d.name.trim() + '"' : 'an unnamed dashboard'; }, db1 = dbs[0], dbp = Array.isArray(db1.pages) ? db1.pages.length : 0;
        var dbPick = dbs.length === 1 ? 'type the password for ' + dbn(db1) : 'pick one of ' + dbs.length + ' dashboards (' + (dbs.length > 4 ? andList(dbs.slice(0, 3).map(dbn).concat([(dbs.length - 3) + ' more'])) : andList(dbs.map(dbn))) + ') and type its password';
        var dbOpen = dbs.length === 1 ? (dbp > 1 ? 'its ' + dbp + ' pages' : 'its page') + (db1.kiosk === false ? ' in a window' : ' full screen') + (dbp > 1 ? ', turning every ' + (typeof db1.everySeconds === 'number' ? db1.everySeconds : 60) + ' seconds' : '') : 'the picked dashboard\'s pages';
        var dbTeams = dbs.some(function (d) { return d.teams === true; }) ? (dbs.length === 1 ? ', with Teams' : ', with Teams where the dashboard asks for it') : '';
        return 'Asks the technician to ' + dbPick + ', then signs Windows in by itself and opens ' + dbOpen + dbTeams + (p.keepHello === true ? '. The Windows Hello PIN set-up stays on' : '') +
          (p.allowLocal === true || p.createLocal === true ? '. A stand-in local account is allowed, for lab tests' : '');
      }
      case 'wait': return 'Waits ' + (p.seconds || 0) + ' seconds';
      case 'secret-check': return p.name ? 'Checks the device can fetch ' + secretWords(p.name) : 'No secret picked yet';
      case 'power-off': return 'Turns the device off';
      case 'custom': return customSay(s) || 'Runs ' + customName(s) + ', a step from the Step Library';
      default: return t.d || t.l;
    }
  }
  // A condition in words: "Only on Lenovo and Dell, not on virtual machines".
  function condPart(c) {
    var f = FACT[c['var']] || { l: c['var'], k: 'text' }, nm = function (v) { var o = (f.o || []).filter(function (x) { return x[0] === String(v); })[0]; return o ? o[1] : String(v); };
    var L = lcFirst(f.l), v = c['var'];
    if (v === 'Vendor') { if (c['in']) return 'on ' + andList(c['in'].map(nm)); if (c.equals !== undefined) return 'on ' + nm(c.equals); if (c.notEquals !== undefined) return 'not on ' + nm(c.notEquals); }
    if (v === 'LabVirtual' && c.exists !== undefined) return c.exists ? 'on lab devices (virtual machines)' : 'not on lab virtual machines';
    if (v === 'KeepUserData' && c.exists !== undefined) return c.exists ? 'when the technician keeps the user\'s files' : 'when the technician does not keep the user\'s files';
    if (v === 'NimbusOffice' && (c.equals !== undefined || c.notEquals !== undefined)) { var on = String(c.equals !== undefined ? c.equals : c.notEquals) === 'true'; if (c.notEquals !== undefined) on = !on; return on ? 'when the device started on the office network' : 'when the device started away from the office'; }
    if (v === 'JoinMethod') return c.notEquals !== undefined ? 'when the join is not ' + nm(c.notEquals) : 'when the join is ' + (c['in'] ? andList(c['in'].map(nm), 'or') : nm(c.equals));
    if (v === 'FormFactor') { var pl = function (x) { return nm(x).toLowerCase() + 's'; }; if (c['in']) return 'on ' + andList(c['in'].map(pl), 'or'); if (c.equals !== undefined) return 'on ' + pl(c.equals); if (c.notEquals !== undefined) return 'not on ' + pl(c.notEquals); }
    if (c['in']) return 'when the ' + L + ' is ' + andList(c['in'].map(nm), 'or');
    if (c.equals !== undefined) return 'when the ' + L + ' is ' + nm(c.equals);
    if (c.notEquals !== undefined) return 'when the ' + L + ' is not ' + nm(c.notEquals);
    if (c.match !== undefined) return 'when the ' + L + ' matches ' + c.match;
    if (c.exists !== undefined) return c.exists ? 'when ' + L + ' is set' : 'when ' + L + ' is not set';
    return '';
  }
  function condWords(w) {
    if (!w || (Array.isArray(w) && !w.length)) return '';
    var list = Array.isArray(w) ? w : [w], any = false;
    if (list.length === 1 && list[0] && list[0].any) { any = true; list = list[0].any; }
    var parts = [], vi = -1, fi = -1;
    // A maker and a kind of device read as one phrase: "on Dell laptops", not "on Dell, on laptops".
    if (!any) list.forEach(function (c, j) { if (c && (c['in'] || c.equals !== undefined)) { if (c['var'] === 'Vendor') vi = j; else if (c['var'] === 'FormFactor') fi = j; } });
    for (var i = 0; i < list.length; i++) {
      if (!list[i] || list[i].any) return 'Only under a condition';
      if (vi >= 0 && fi >= 0 && i === fi) continue;
      var x = condPart(list[i]);
      if (x && vi >= 0 && fi >= 0 && i === vi) x += ' ' + String(condPart(list[fi]) || '').replace(/^on /, '');
      if (x) parts.push(x);
    }
    if (!parts.length) return '';
    var s = any ? parts.join(', or ') : parts.join(', ');
    return /^not /.test(s) ? cap(s) : 'Only ' + s;
  }
  // A step value as people read it: {{Name}} becomes the variable's value in this sequence, or its name.
  function varText(v) { return String(v).replace(/\{\{([A-Za-z0-9_]+)(\|[^}]*)?\}\}/g, function (m, n) { return vars[n] !== undefined && vars[n] !== '' ? String(vars[n]) : n; }); }
  function makers(p) {
    var names = { lenovo: 'Lenovo', dell: 'Dell', hp: 'HP', microsoft: 'Surface' }, out = [];
    for (var k in p) if (p.hasOwnProperty(k) && names[k]) out.push(names[k]);
    return out.length ? out.join(', ').replace(/, ([^,]*)$/, ' and $1') : '';
  }
  // ---------- the step form (side panel) ----------
  // ED: the step open in the form. s is a copy, so the list only changes on Save step; fresh: just added, so Cancel takes it
  // out again; cond: its condition as rows (null when it is too complex for rows); bios: its BIOS settings per maker; ask: a
  // question shown in the footer (remove, discard, reset); touched: fields typed in, whose problems show while typing.
  var ED = null;
  function openVersion() { return ((M && M.versions) || []).filter(function (x) { return x.state === 'draft' || x.state === 'awaiting_approval'; })[0] || null; }
  // An approved current version with no other version open: a change starts the next version as a Draft.
  function canDraft() { return !!(M && M.version && M.version.state === 'approved' && seq && M.version.id === seq.currentVersion && !openVersion()); }
  function canChange() { return editable() || canDraft(); }
  function frozenWhy() {
    var o = openVersion(), v = M && M.version;
    if (!v) return 'There is no version to change.';
    if (v.state === 'awaiting_approval') return 'v' + v.version + ' is waiting for an admin. Move it back to Draft to change it.';
    if (o && o.id !== v.id) return 'v' + o.version + ' is open as ' + (o.state === 'draft' ? 'a Draft' : 'awaiting approval') + '. Change the steps there.';
    return 'v' + v.version + ' cannot change. Use New version to change it.';
  }
  function initEd(s, fresh) {
    var p = s.params || {};
    // adv: Advanced is open; named: the name was typed, so picks no longer suggest one; wq, wcat, wall: the Windows settings
    // list's search, kind and Show all; winNote: opened from Change a Windows setting.
    ED = { id: s.id, s: copy(s), fresh: !!fresh, pos: idxOf(s.id), dirty: false, ask: null, next: null, tried: false, touched: {}, cond: parseCond(s.when),
      bios: s.type === 'bios-settings' ? biosFrom(p) : null, biosM: !p.lenovo && p.dell ? 'dell' : 'lenovo', regOpen: -1, raw: false, addMsg: '',
      adv: false, named: !fresh, wq: '', wcat: 'all', wall: false, winNote: false };
    if (!ED.s.params) ED.s.params = {};
    if (s.type === 'registry' && !ED.s.params.values) ED.s.params.values = [];
  }
  function dropFresh() { if (ED && ED.fresh) { var i = idxOf(ED.id); if (i >= 0) steps.splice(i, 1); } }
  function openStep(id, fresh) {
    if (ED && ED.id === id && !fresh) return;
    if (ED && ED.dirty) { ED.ask = 'discard'; ED.next = id; renderEd(); toast('Save or discard the changes to this step first.'); return; }
    if (ED) dropFresh();
    var s = stepById(id);
    if (!s) { ED = null; render(); return; }
    initEd(s, fresh);
    render();
    var h = $('tbEd');
    if (h && window.innerWidth < 1100) { var b = h.querySelector('.tb-ibtn'); if (b) b.focus(); }
    else if (h && h.getBoundingClientRect().top < 0) h.scrollIntoView({ block: 'start' });
  }
  function closeEd(force) {
    if (!ED) return;
    if (ED.dirty && !force && canChange()) { ED.ask = 'discard'; ED.next = null; renderEd(); return; }
    var nm = ED.fresh ? ED.s.name : '';
    dropFresh();
    ED = null;
    render();
    if (nm) toast('"' + nm + '" was not added.');
  }

  // Conditions as rows: { mode: always, all or any; rows: [{ v: variable, t: test, x: value }] }. null: too complex for rows.
  function parseCond(w) {
    if (!w || (Array.isArray(w) && !w.length)) return { mode: 'always', rows: [] };
    var list = Array.isArray(w) ? w : [w], mode = 'all', rows = [];
    if (list.length === 1 && list[0] && list[0].any) { list = list[0].any; mode = 'any'; }
    if (!Array.isArray(list)) return null;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c || !c['var'] || c.any) return null;
      var ts = ['in', 'equals', 'notEquals', 'match', 'exists'].filter(function (k) { return c[k] !== undefined; });
      if (ts.length !== 1) return null;
      var t = ts[0], x = c[t], f = FACT[c['var']];
      if (t === 'in' && !Array.isArray(x)) return null;
      if (f && f.k === 'enum' && (t === 'equals' || t === 'in')) rows.push({ v: c['var'], t: 'in', x: (t === 'in' ? x : [x]).map(String) });
      else if (t === 'exists') rows.push({ v: c['var'], t: t, x: !!x });
      else if (t === 'in') rows.push({ v: c['var'], t: t, x: x.join(', ') });
      else rows.push({ v: c['var'], t: t, x: String(x) });
    }
    return { mode: mode, rows: rows };
  }
  function buildCond(c) {
    if (!c || c.mode === 'always') return undefined;
    var list = [];
    c.rows.forEach(function (r) {
      if (!r.v) return;
      var o = { 'var': r.v };
      if (r.t === 'exists') o.exists = !!r.x;
      else if (r.t === 'in') {
        var a = Array.isArray(r.x) ? r.x.slice() : String(r.x || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
        if (!a.length) return;
        if (a.length === 1 && Array.isArray(r.x)) o.equals = a[0]; else o['in'] = a;
      } else { if (!String(r.x || '').trim()) return; o[r.t] = String(r.x).trim(); }
      list.push(o);
    });
    if (!list.length) return undefined;
    return c.mode === 'any' ? [{ any: list }] : list;
  }
  function rowKind(r) { var f = FACT[r.v]; return f && TESTS_BY[f.k].some(function (t) { return t[0] === r.t; }) ? f.k : 'text'; }
  function opt(v, l, cur) { return '<option value="' + esc(v) + '"' + (String(cur) === String(v) ? ' selected="selected"' : '') + '>' + esc(l) + '</option>'; }
  function seg(act, cur, opts, extra) { return '<div class="tb-seg" role="group">' + opts.map(function (o) { return '<button type="button" data-act="' + act + '" data-v="' + esc(o[0]) + '"' + (extra || '') + ' aria-pressed="' + (String(cur) === String(o[0])) + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>'; }
  function condRow(r, i) {
    var k = rowKind(r), f = FACT[r.v], tests = TESTS_BY[k], val;
    var fs = '<select class="nim-in" data-cond="' + i + '.v" aria-label="Device fact">' + FACTS.map(function (o) { return opt(o.v, o.l, r.v); }).join('') + '<option value="__other"' + (f ? '' : ' selected="selected"') + '>Another variable</option></select>';
    var ts = '<select class="nim-in" data-cond="' + i + '.t" aria-label="Test"' + (tests.length < 2 ? ' disabled="disabled"' : '') + '>' + tests.map(function (t) { return opt(t[0], t[1], r.t); }).join('') + '</select>';
    if (k === 'enum' && r.t === 'in') {
      var o = f.o.slice();
      (r.x || []).forEach(function (x) { if (!o.some(function (y) { return y[0] === x; })) o.push([x, x]); });
      val = '<div class="tb-chips" role="group" aria-label="' + esc(f.l) + '">' + o.map(function (y) { return '<button type="button" class="tb-chip pick" data-act="condchip" data-i="' + i + '" data-v="' + esc(y[0]) + '" aria-pressed="' + ((r.x || []).indexOf(y[0]) >= 0) + '">' + esc(y[1]) + '</button>'; }).join('') + '</div>';
    } else if (k === 'enum') val = '<select class="nim-in" data-cond="' + i + '.x" aria-label="Value">' + f.o.map(function (y) { return opt(y[0], y[1], r.x); }).join('') + '</select>';
    else if (r.t === 'exists') val = seg('condflag', String(!!r.x), [['true', k === 'flag' ? 'Yes' : 'Set'], ['false', k === 'flag' ? 'No' : 'Not set']], ' data-i="' + i + '"');
    else val = '<input class="nim-in' + (r.t === 'match' ? ' nim-mono' : '') + '" data-cond="' + i + '.x" value="' + esc(r.x || '') + '" placeholder="' + esc(r.t === 'in' ? 'Values with commas between them' : r.t === 'match' ? 'A pattern, like ^ThinkPad T1[46]' : (f && f.ph) || 'Value') + '" aria-label="Value"/>';
    return '<div class="tb-cond-row">' + fs + ts + '<button class="tb-ix" type="button" data-act="condx" data-i="' + i + '" aria-label="Remove this condition">' + ico('x', 15) + '</button>' +
      (f ? '' : '<div class="tb-wide"><input class="nim-in nim-mono" data-cond="' + i + '.n" value="' + esc(r.v) + '" placeholder="Variable name, like SequenceName" list="tbVars" aria-label="Variable name"/></div>') +
      '<div class="tb-wide">' + val + err('cv' + i) + '</div></div>';
  }
  function condSec(s) {
    if (isAnchor(s)) return '<p class="nim-hint">Always runs. Every sequence needs this step' + (s.type === 'gate' ? ' to hold sign-in until the device is ready' : '') + '.</p>';
    var c = ED.cond;
    if (!c) return '<p class="nim-hint">This condition is advanced, so it shows as JSON.</p><textarea class="tb-json" id="tbWhenJson" data-json="when" spellcheck="false">' + esc(JSON.stringify(s.when, null, 2)) + '</textarea>' + err('whenJson') +
      '<p class="nim-hint"><a class="nim-link" href="#" data-act="condsimple">Start over with simple conditions</a></p>';
    var h = seg('condmode', c.mode, [['always', 'Every device'], ['all', 'When all are true'], ['any', 'When any is true']]);
    if (c.mode !== 'always') h += '<div class="tb-opts">' + c.rows.map(condRow).join('') + '</div><div><button class="btn btn-secondary btn-sm" type="button" data-act="condadd">' + ico('plus', 14) + ' Add a rule</button></div>' + err('cond') +
      '<datalist id="tbVars">' + VARS.concat(Object.keys(vars)).map(function (v) { return '<option value="' + esc(v) + '"></option>'; }).join('') + '</datalist>';
    if (s.type === 'provisioning-package') h += '<p class="nim-hint">JoinMethod comes from the sequence variables. The rule keeps this step out of a Hybrid job.</p>';
    return h;
  }
  // Which devices? In plain words: every device, or simple rules that read as one sentence. A rule the buttons cannot show
  // (a model, memory, any of several) still reads as a sentence here and changes under Advanced, in The exact rule.
  var PRESETS = [['dell-laptops', 'Only on Dell laptops', { mk: ['dell'], kind: ['laptop'] }], ['lenovo-laptops', 'Only on Lenovo laptops', { mk: ['lenovo'], kind: ['laptop'] }],
    ['hybrid', 'Only for hybrid joins', { join: 'hybrid' }], ['lab', 'Only on lab devices', { lab: 'only' }], ['away', 'Only away from the office', { place: 'away' }]];
  function fillRules(x) { return { mk: x.mk || [], kind: x.kind || [], join: x.join || '', place: x.place || '', lab: x.lab || '', keep: x.keep || '' }; }
  function simpleOf(c) {
    var o = fillRules({}), seen = {};
    if (!c) return null;
    if (c.mode === 'always') return o;
    if (c.mode !== 'all') return null;
    for (var i = 0; i < c.rows.length; i++) {
      var r = c.rows[i], one = Array.isArray(r.x) && r.x.length === 1 ? r.x[0] : null;
      if (seen[r.v]) return null;
      seen[r.v] = 1;
      if (r.v === 'Vendor' && r.t === 'in' && Array.isArray(r.x) && r.x.every(function (x) { return x === 'lenovo' || x === 'dell'; })) o.mk = r.x.slice();
      else if (r.v === 'FormFactor' && r.t === 'in' && Array.isArray(r.x)) o.kind = r.x.slice();
      else if (r.v === 'JoinMethod' && r.t === 'in' && (one === 'entra' || one === 'hybrid')) o.join = one;
      else if (r.v === 'NimbusOffice' && r.t === 'in' && (one === 'true' || one === 'false')) o.place = one === 'true' ? 'office' : 'away';
      else if (r.v === 'LabVirtual' && r.t === 'exists') o.lab = r.x ? 'only' : 'never';
      else if (r.v === 'KeepUserData' && r.t === 'exists' && r.x) o.keep = 'yes';
      else return null;
    }
    return o;
  }
  // The rules back as condition rows, in the order the step had them, then the usual order.
  function condFrom(o, was) {
    var by = {}, order = [], rows = [];
    if (o.mk.length) by.Vendor = { v: 'Vendor', t: 'in', x: o.mk.slice() };
    if (o.kind.length) by.FormFactor = { v: 'FormFactor', t: 'in', x: o.kind.slice() };
    if (o.join) by.JoinMethod = { v: 'JoinMethod', t: 'in', x: [o.join] };
    if (o.place) by.NimbusOffice = { v: 'NimbusOffice', t: 'in', x: [o.place === 'office' ? 'true' : 'false'] };
    if (o.lab) by.LabVirtual = { v: 'LabVirtual', t: 'exists', x: o.lab === 'only' };
    if (o.keep) by.KeepUserData = { v: 'KeepUserData', t: 'exists', x: true };
    ((was && was.rows) || []).forEach(function (r) { if (by[r.v] && order.indexOf(r.v) < 0) order.push(r.v); });
    ['Vendor', 'FormFactor', 'JoinMethod', 'NimbusOffice', 'LabVirtual', 'KeepUserData'].forEach(function (k) { if (by[k] && order.indexOf(k) < 0) order.push(k); });
    order.forEach(function (k) { rows.push(by[k]); });
    return { mode: rows.length ? 'all' : (was && was.mode === 'all' && !rows.length ? 'all' : 'always'), rows: rows };
  }
  function condPlain(s) {
    if (isAnchor(s)) return '<p class="nim-hint">Every device. Every sequence needs this step' + (s.type === 'gate' ? ' to hold sign-in until the device is ready' : '') + '.</p>';
    var c = ED.cond, o = simpleOf(c), some = !c || c.mode !== 'always', ro = !canChange();
    var rc = function (v, b, sm, on) { return '<button type="button" class="tb-rcard' + (on ? ' on' : '') + '" data-act="' + v + '" aria-pressed="' + on + '"><span class="tb-dotc" aria-hidden="true"></span><span><b>' + b + '</b><small>' + sm + '</small></span></button>'; };
    var h = '<div class="tb-rcards">' + rc('cevery', 'Every device', 'No rules. Most steps are like this.', !some) + rc('csome', 'Only some devices', 'Pick rules below. Nimbus writes them as a sentence.', some) + '</div>';
    var tg = function (g, v, l, on) { return '<button type="button" class="tb-tgb" data-act="crule" data-g="' + g + '" data-v="' + v + '" aria-pressed="' + !!on + '">' + l + '</button>'; };
    if (o && !ro) h += '<div class="tb-quick"><span class="tb-rk">Quick picks</span><div class="tb-tgs">' + PRESETS.map(function (p) {
      var on = some && same(fillRules(p[2]), o);
      return '<button type="button" class="tb-tgb" data-act="cpre" data-v="' + p[0] + '" aria-pressed="' + on + '">' + esc(p[1]) + '</button>';
    }).join('') + '</div></div>';
    if (some && o) {
      var row = function (l, chips) { return '<div class="tb-rule"><span class="tb-rk">' + l + '</span><div class="tb-tgs">' + chips + '</div></div>'; };
      h += '<div class="tb-rules">' + row('Made by', tg('mk', 'lenovo', 'Lenovo', o.mk.indexOf('lenovo') >= 0) + tg('mk', 'dell', 'Dell', o.mk.indexOf('dell') >= 0)) +
        row('Kind of device', tg('kind', 'laptop', 'Laptops', o.kind.indexOf('laptop') >= 0) + tg('kind', 'desktop', 'Desktops', o.kind.indexOf('desktop') >= 0)) +
        row('How it joins', tg('join', 'entra', 'Entra only', o.join === 'entra') + tg('join', 'hybrid', 'Hybrid (domain)', o.join === 'hybrid')) +
        row('Where it starts', tg('place', 'office', 'On the office network', o.place === 'office') + tg('place', 'away', 'Away from the office', o.place === 'away')) +
        row('Lab devices', tg('lab', 'only', 'Only on lab devices', o.lab === 'only') + tg('lab', 'never', 'Never on lab devices', o.lab === 'never')) +
        row('User\'s files', tg('keep', 'yes', 'Only when the technician keeps them', o.keep === 'yes')) + '</div>' + err('cond');
    }
    h += '<div class="tb-csay" id="tbEdCond">' + ico('branch', 16) + '<span>' + esc(condWords(c ? buildCond(c) : s.when) || (some ? 'Pick a rule above. With no rules, it runs on every device.' : 'Runs on every device.')) + '</span></div>';
    if (!o) h += '<p class="nim-hint">This rule is more detailed than the buttons show. Change it under Advanced, in The exact rule.</p>';
    else if (some) h += '<p class="nim-hint">Need a rule on the model, memory or Windows release? Add it under Advanced, and it still reads as a sentence here.</p>';
    return h;
  }
  function failSec(s) {
    var t = TYPES[s.type] || {};
    if (t.join) return '<div class="tb-callout info">' + ico('info', 16) + '<div><p><b>Must succeed.</b> If the join does not work, the job stops here as Needs attention and Retry runs the join again. A device never reaches Ready unjoined.</p></div></div>';
    if (isAnchor(s)) return '<p class="nim-hint">The job stops here as Needs attention, with Retry and Skip on the job page.</p>';
    var r = function (v, b, sm) { var on = String(!!s.continueOnError) === v; return '<label class="tb-rcard' + (on ? ' on' : '') + '"><input type="radio" name="tbFail" data-fail="' + v + '"' + (on ? ' checked="checked"' : '') + '/><span><b>' + b + '</b><small>' + sm + '</small></span></label>'; };
    return '<div class="tb-rcards">' + r('false', 'Stop for a technician', 'The job shows Needs attention, with Retry and Skip.') + r('true', 'Carry on and note it', 'For steps a device can do without, like the wallpaper. The job page shows it did not work.') + '</div>';
  }

  // BIOS settings per maker, as rows.
  function biosFrom(p) {
    var o = {};
    ['lenovo', 'dell'].forEach(function (m) { var x = p && p[m]; o[m] = { on: !!x, rows: x ? Object.keys(x.settings || {}).map(function (k) { return [k, String(x.settings[k])]; }) : [], loadDefaults: !!(x && x.loadDefaults), passwordSecret: (x && x.passwordSecret) || 'bios-' + m, currentPasswordSecret: (x && x.currentPasswordSecret) || '' }; });
    return o;
  }
  function biosTo() {
    // Each maker keeps what this form does not show (like Dell's tool and setPasswordIfNone) and its keys' order, so an
    // untouched maker saves exactly as it was.
    var p = ED.s.params || {}, out = {}, made = {};
    ['lenovo', 'dell'].forEach(function (m) {
      var b = ED.bios[m], was = p[m] && typeof p[m] === 'object' ? p[m] : null, o = was ? copy(was) : { settings: {} }, ws = (was && was.settings) || {};
      if (!b.on) return;
      o.settings = {};
      b.rows.forEach(function (r) { if (r[0]) o.settings[r[0]] = ws[r[0]] !== undefined && String(ws[r[0]]) === r[1] ? ws[r[0]] : r[1]; });
      if (b.loadDefaults) o.loadDefaults = true; else if (o.loadDefaults !== false) delete o.loadDefaults;
      if (b.passwordSecret && (!was || was.passwordSecret !== undefined || b.passwordSecret !== 'bios-' + m)) o.passwordSecret = b.passwordSecret; else delete o.passwordSecret;
      if (b.currentPasswordSecret) o.currentPasswordSecret = b.currentPasswordSecret; else delete o.currentPasswordSecret;
      made[m] = o;
    });
    Object.keys(p).forEach(function (k) { if (k !== 'lenovo' && k !== 'dell') out[k] = p[k]; else if (made[k]) out[k] = made[k]; });
    ['lenovo', 'dell'].forEach(function (m) { if (made[m] && !out[m]) out[m] = made[m]; });
    ED.s.params = out;
  }
  var SL = { localadmin: 'Local administrator password', 'bios-lenovo': 'Lenovo BIOS password', 'bios-dell': 'Dell BIOS password', 'bios-dell-old': 'Previous Dell BIOS password', 'bios-hp': 'HP BIOS password', 'provisioning-package': 'Entra enrollment package' };
  function secretSel(id, cur, attrs, none) {
    var list = (M.secrets || []).slice();
    if (cur && !list.some(function (x) { return x.name === cur; })) list.unshift({ name: cur, set: false });
    return '<select class="nim-in" id="' + id + '" ' + attrs + '>' + (none ? '<option value="">None</option>' : cur ? '' : '<option value="">Pick a secret</option>') +
      list.map(function (x) { return opt(x.name, (SL[x.name] || x.name) + (SL[x.name] ? ' (' + x.name + ')' : '') + (x.set === false ? ', not set yet' : ''), cur); }).join('') + '</select>';
  }
  function fBios() {
    var m = ED.biosM, b = ED.bios[m], known = m === 'lenovo' ? LENOVO_SET : DELL_SET, E = validate(ED.s, ED.cond);
    var tabBtn = function (x) { var bad = Object.keys(E).some(function (k) { return k.indexOf('b' + x) === 0 || k === 'bp' + x; }); return '<button type="button" data-act="biosm" data-v="' + x + '" aria-pressed="' + (m === x) + '">' + MAKER[x] + (ED.bios[x].on ? '' : ' (off)') + (bad ? '<span class="tb-dot" title="Needs a fix"></span>' : '') + '</button>'; };
    var h = '<div class="tb-seg" role="group" aria-label="Maker">' + tabBtn('lenovo') + tabBtn('dell') + '</div>' + err('bios') +
      tog('tbBiosOn', b.on, 'Set ' + MAKER[m] + ' BIOS settings', m === 'lenovo' ? 'Through Lenovo WMI, on ThinkPad, ThinkCentre and ThinkStation.' : 'Through Dell Command | Configure, on Latitude, OptiPlex and Precision.', 'data-bioson="' + m + '"');
    if (!b.on) return h;
    var rows = b.rows.map(function (r, i) {
      var kn = known[r[0]], opts = [['', 'Pick a setting']].concat(Object.keys(known).map(function (x) { return [x, known[x][0] + ' (' + x + ')']; })).concat(r[0] && !kn ? [[r[0], r[0]]] : []);
      var val = kn ? '<select class="nim-in" data-bios="' + i + '.1" aria-label="Value">' + kn[1].map(function (x) { return opt(x, x, r[1]); }).join('') + '</select>' : '<input class="nim-in nim-mono" data-bios="' + i + '.1" value="' + esc(r[1] || '') + '" aria-label="Value"/>';
      return '<tr><td><select class="nim-in" data-bios="' + i + '.0" aria-label="Setting">' + opts.map(function (o) { return opt(o[0], o[1], r[0]); }).join('') + '</select>' + err('b' + m + i + 'k') + '</td><td>' + val + err('b' + m + i + 'v') + '</td>' +
        '<td><button class="tb-ix" type="button" data-act="biosx" data-i="' + i + '" aria-label="Remove this setting">' + ico('x', 15) + '</button></td></tr>';
    }).join('');
    return h + '<div class="tb-tw"><table class="tb-mt"><thead><tr><th>Setting</th><th>Value</th><th><span class="tb-sr">Remove</span></th></tr></thead><tbody>' + (rows || '<tr><td colspan="3" class="nim-hint">No settings yet.</td></tr>') + '</tbody></table></div>' +
      err('b' + m) + '<div><button class="btn btn-secondary btn-sm" type="button" data-act="biosadd">' + ico('plus', 14) + ' Add a setting</button></div>' +
      tog('tbBiosDef', b.loadDefaults, 'Load the maker\'s BIOS defaults first', 'The settings above then go on top.', 'data-biosdef="' + m + '"') +
      '<div class="nim-f"><label class="nim-lbl" for="tbBp">BIOS Password</label>' + secretSel('tbBp', b.passwordSecret, 'data-biospw="' + m + '"') + '<p class="nim-hint">Tried without a password first. The stored password is only used when the BIOS asks for one, and it never goes on the boot media.</p>' + err('bp' + m) + '</div>' +
      '<details class="tb-more"' + (b.currentPasswordSecret ? ' open="open"' : '') + '><summary>Change the BIOS password</summary><div class="nim-f"><label class="nim-lbl" for="tbBc">Current Password, to Change It From</label>' + secretSel('tbBc', b.currentPasswordSecret, 'data-bioscur="' + m + '"', true) +
      '<p class="nim-hint">Pick the old password here and the new one above. Leave it on None to keep the password as it is.</p></div></details>';
  }
  function tog(id, on, label, help, attrs) { return swl(id, on, label, help ? esc(help) : '', attrs); }
  // Dashboard display (79): dashboards picked from the Dashboards list by reference (params.dashboardIds); each job takes them as
  // they are at its start. Copies kept in an older version (params.dashboards) are listed, and picking from the list replaces them.
  function dashSum(d) {
    var n = Array.isArray(d.pages) ? d.pages.length : 0, b = [n === 1 ? '1 page' : n + ' pages'];
    if (n > 1) b.push('turns every ' + (d.everySeconds || 60) + ' seconds');
    b.push(d.kiosk === false ? 'in a window' : 'full screen');
    if (d.teams === true) b.push('with Teams');
    return cap(b.join(', ')) + (d.account ? '. Signs in as ' + d.account : '');
  }
  // The dashboards a step shows: picked from the list (as the list has them now), else its own copies.
  function dashOf(p) {
    if (Array.isArray(p.dashboardIds)) return (M.dashboards || []).filter(function (d) { return p.dashboardIds.indexOf(d.id) > -1; });
    return Array.isArray(p.dashboards) ? p.dashboards.filter(function (d) { return d && typeof d === 'object'; }) : [];
  }
  function fDash(s) {
    var p = s.params || {}, ids = Array.isArray(p.dashboardIds) ? p.dashboardIds : [], old = Array.isArray(p.dashboards) ? p.dashboards : [], d0 = dis();
    var L = (M.dashboards || []).filter(function (d) { return d.active || ids.indexOf(d.id) > -1; });
    return (seq.finish === 'hybrid' ? '<div class="tb-callout warn">' + ico('warn', 16) + '<div><p>A dashboard display finishes as Entra only (Intune). This task sequence finishes Hybrid, so it cannot be submitted with this step. Change Finishes as to Entra only, or turn the step off.</p></div></div>' : '') +
      '<div class="nim-f"><span class="nim-lbl">Dashboards the technician can pick</span>' +
      (L.length ? L.map(function (d) { return swl('tbDp' + d.id, ids.indexOf(d.id) > -1, d.name + (d.active ? '' : ' (turned off)'), esc(dashSum(d)), 'data-dpick="' + esc(d.id) + '"' + d0); }).join('') :
        '<p class="nim-hint">No dashboards yet. A Nimbus Admin adds them on the Dashboards page.</p>') +
      (old.length ? '<p class="nim-hint">This version keeps its own copies of ' + esc(andList(old.map(function (d) { return '"' + (d && d.name || 'unnamed') + '"'; }))) + '. Pick dashboards above to use the live list instead; the copies go when you save.</p>' : '') +
      '<p class="nim-hint"><a class="nim-link" href="intune_imaging_dashboards.do" target="_blank">Open the Dashboards page</a> to add a dashboard or change its pages. A change reaches the next job with no new version.</p>' + err('dash') + '</div>';
  }
  // Registry values: a table, one value open at a time for editing.
  function splitKey(k) {
    var m = /^(HKLM\\SOFTWARE|HKLM\\SYSTEM|HKDU)(?:\\(.*))?$/i.exec(String(k || ''));
    if (!m) return { hive: '', path: String(k || '') };
    return { hive: HIVES.filter(function (h) { return h[0].toLowerCase() === m[1].toLowerCase(); })[0][0], path: m[2] || '' };
  }
  // What Nimbus writes into Windows (Advanced): every registry value of the step, one open at a time for editing, with its note.
  function fReg(p) {
    var vals = p.values || [], E = validate(ED.s, ED.cond), ro = !canChange();
    var rows = vals.map(function (v, i) {
      var sk = splitKey(v.key), open = ED.regOpen === i, re = new RegExp('^r' + i + '[hpnv]$'), bad = Object.keys(E).some(function (k) { return re.test(k) && (ED.tried || ED.touched[k]); });
      var hs = HIVES.filter(function (h) { return h[0] === sk.hive; })[0], w = wMatch(v);
      var h = '<tr class="' + (open ? 'open' : '') + (bad ? ' bad' : '') + '"><td><button type="button" class="tb-rowbtn" data-act="regopen" data-i="' + i + '" aria-expanded="' + open + '"><b>' + esc(v.name || 'New value') + '</b><small>' + esc(hs ? hs[1].replace(/ \(.*/, '') : 'Pick who gets it') + (sk.path ? ', ' + esc(sk.path) : '') + '</small>' +
        (w ? '<small class="rw">' + esc(wLabel(v, w)) + '</small>' : '') + (v.note ? '<small>' + esc(v.note) + '</small>' : '') + '</button></td><td class="nim-mono tb-dat">' + esc(v.type || '') + ' ' + esc(v.value === undefined ? '' : v.value) + '</td>' +
        '<td>' + (ro ? '' : '<button class="tb-ix" type="button" data-act="regx" data-i="' + i + '" aria-label="Remove ' + esc(v.name || 'this value') + '">' + ico('x', 15) + '</button>') + '</td></tr>';
      if (open) h += '<tr class="tb-reged"><td colspan="3"><div class="tb-reggrid">' +
        '<div class="nim-f"><label class="nim-lbl" for="tbR' + i + 'h">Who gets it?</label><select class="nim-in" id="tbR' + i + 'h" data-reg="' + i + '.hive">' + (sk.hive ? '' : '<option value="">Pick who gets it</option>') + HIVES.map(function (x) { return opt(x[0], x[1], sk.hive); }).join('') + '</select>' +
          '<p class="nim-hint">This device is everyone who uses the computer. Every new user is copied into each person\'s profile at their first sign-in.</p>' + err('r' + i + 'h') + '</div>' +
        '<div class="nim-f"><label class="nim-lbl" for="tbR' + i + 't">Kind of value</label><select class="nim-in" id="tbR' + i + 't" data-reg="' + i + '.type">' + RTYPES.map(function (x) { return opt(x, TYPEW[x] + ' (' + x + ')', v.type); }).join('') + '</select>' +
          '<p class="nim-hint">The guide names it. Pick Whole number when it says 0 or 1.</p></div>' +
        '<div class="nim-f tb-wide"><label class="nim-lbl" for="tbR' + i + 'p">Registry key</label><input class="nim-in nim-mono" id="tbR' + i + 'p" data-reg="' + i + '.path" value="' + esc(sk.path) + '" placeholder="Policies\\Microsoft\\Windows\\CloudContent" spellcheck="false"/><p class="nim-hint">The folder the value lives in, after ' + esc(sk.hive || 'the part Who gets it picks') + '. For example: Policies\\Microsoft\\Edge.</p>' + err('r' + i + 'p') + '</div>' +
        '<div class="nim-f"><label class="nim-lbl" for="tbR' + i + 'n">Value name</label><input class="nim-in nim-mono" id="tbR' + i + 'n" data-reg="' + i + '.name" value="' + esc(v.name || '') + '" spellcheck="false"/><p class="nim-hint">The one option inside that folder, copied exactly from the guide.</p>' + err('r' + i + 'n') + '</div>' +
        '<div class="nim-f"><label class="nim-lbl" for="tbR' + i + 'v">Value</label><input class="nim-in nim-mono" id="tbR' + i + 'v" data-reg="' + i + '.value" value="' + esc(v.value === undefined ? '' : v.value) + '" spellcheck="false"/><p class="nim-hint">' + esc({ DWord: 'A whole number. 1 usually means on and 0 means off.', String: 'Text.', ExpandString: 'Text that may hold variables like %SystemRoot%.', QWord: 'A large whole number.', MultiString: 'Several text values.', Binary: 'Hex pairs, like 01 00 FF.' }[v.type] || '') + '</p>' + err('r' + i + 'v') + '</div>' +
        '<div class="nim-f tb-wide"><label class="nim-lbl" for="tbR' + i + 'o">Why it is set</label><input class="nim-in" id="tbR' + i + 'o" data-reg="' + i + '.note" value="' + esc(v.note || '') + '" maxlength="300" placeholder="Why this is set, for whoever reads the sequence later"/><p class="nim-hint">Shown next to it in the sequence, so the next person knows why. Never a password.</p></div>' +
        '</div><div style="display:flex;justify-content:flex-end"><button class="btn btn-secondary btn-sm" type="button" data-act="regopen" data-i="' + i + '">Done</button></div></td></tr>';
      return h;
    }).join('');
    return '<div class="tb-tw"><table class="tb-mt"><thead><tr><th>Value</th><th>Set to</th><th><span class="tb-sr">Remove</span></th></tr></thead><tbody>' + (rows || '<tr><td colspan="3" class="nim-hint">No values yet.</td></tr>') + '</tbody></table></div>' +
      (ro ? '' : '<div><button class="btn btn-secondary btn-sm" type="button" data-act="regadd">' + ico('plus', 14) + ' Set my own registry value</button></div>') +
      '<ul class="tb-gl"><li><b>Who gets it:</b> this device (HKLM), or every new user (HKDU, copied into each person\'s profile the first time they sign in).</li>' +
      '<li><b>Registry key:</b> the folder the value lives in. <b>Value name:</b> the one option inside it.</li><li><b>Kind of value:</b> most on and off options are whole numbers, 1 for on and 0 for off.</li></ul>';
  }
  // Change a Windows setting: the settings in this step by their plain names, then a searchable list of common settings.
  function wIndex(vals, w) { for (var i = 0; i < vals.length; i++) if (String(vals[i].key).toLowerCase() === w.key.toLowerCase() && String(vals[i].name).toLowerCase() === w.vn.toLowerCase()) return i; return -1; }
  function wAdd(id) {
    var w = WBY[id], vals = ED.s.params.values || (ED.s.params.values = []);
    if (!w || wIndex(vals, w) >= 0) return;
    vals.push({ key: w.key, name: w.vn, type: w.t, value: w.ch ? Number(w.v) : w.path ? '' : w.v, note: w.n });
  }
  // A new step is named after what it does until someone types a name.
  function wName() {
    if (!ED || ED.named) return;
    var vals = ED.s.params.values || [], w = vals.length === 1 ? wMatch(vals[0]) : null;
    ED.s.name = w ? wLabel(vals[0], w) : 'Windows settings';
  }
  function otherRegs() {
    var out = {};
    steps.forEach(function (s) { if (s.type !== 'registry' || s.id === ED.id) return; ((s.params && s.params.values) || []).forEach(function (v) { out[(String(v.key) + '|' + String(v.name)).toLowerCase()] = s.name; }); });
    return out;
  }
  function wList() {
    var q = ED.wq.trim().toLowerCase(), vals = ED.s.params.values || [], other = otherRegs();
    var list = WSET.filter(function (w) { return (ED.wcat === 'all' || w.c === ED.wcat) && (!q || (w.n + ' ' + w.d + ' ' + (w.kw || '') + ' ' + w.vn).toLowerCase().indexOf(q) >= 0); }), more = 0;
    if (ED.wcat === 'all' && !q && !ED.wall && list.length > 6) { more = list.length - 6; list = list.slice(0, 6); }
    return (list.length ? list.map(function (w) {
      var on = wIndex(vals, w) >= 0, elsewhere = other[(w.key + '|' + w.vn).toLowerCase()];
      return '<button type="button" class="tb-si' + (on ? ' on' : '') + '" id="tbW_' + w.id + '" data-act="wpick" data-w="' + w.id + '" aria-pressed="' + on + '"><span class="tb-box" aria-hidden="true">' + ico('check', 14) + '</span>' +
        '<span class="tb-sit"><b>' + esc(w.n) + '</b><small>' + esc(w.d) + '</small><span class="tb-tags"><span class="tb-tag mute">' + (/^HKDU/.test(w.key) ? 'Every new user' : 'This device') + '</span>' +
        (w.risk ? '<span class="tb-tag soon">Less secure</span>' : '') + (elsewhere ? '<span class="tb-tag def">Also in "' + esc(elsewhere) + '"</span>' : '') + '</span></span></button>';
    }).join('') : '<p class="tb-none">Nothing matches "' + esc(ED.wq) + '". Try other words, like clock or sign-in, or set your own registry value.</p>') +
      (more ? '<button type="button" class="tb-more2" id="tbWall" data-act="wall">Show all ' + WSET.length + ' settings</button>' : '');
  }
  function fWin(s) {
    var vals = (s.params && s.params.values) || [], ro = !canChange();
    var mine = vals.map(function (v, i) {
      var w = wMatch(v), nm = w ? wLabel(v, w) : (v.note || v.name || 'New value'), ctl = '';
      if (w && w.ch && !ro) ctl = '<div class="tb-seg" role="group" aria-label="' + esc(w.n) + '">' + w.ch.map(function (o) { return '<button type="button" id="tbWc' + i + '_' + o[0] + '" data-act="wch" data-i="' + i + '" data-v="' + o[0] + '" aria-pressed="' + (String(v.value) === o[0]) + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>';
      if (w && w.path) ctl = '<input class="nim-in nim-mono" id="tbWp' + i + '" data-wpath="' + i + '" value="' + esc(v.value === undefined ? '' : v.value) + '" placeholder="' + esc(w.ph) + '" aria-label="Where the picture is on the device" spellcheck="false"' + (ro ? ' disabled="disabled"' : '') + '/>';
      return '<div class="tb-wrow"><div class="tb-wt"><b>' + esc(nm) + '</b>' +
        (w ? (v.note && v.note !== w.n ? '<small>' + esc(v.note) + '</small>' : '<small>' + esc(w.d) + '</small>') : '<small class="nim-mono">' + esc(String(v.key || '') + ', ' + (v.name || '') + ' set to ' + (v.value === undefined ? '' : v.value)) + '</small>') +
        '<span class="tb-tags"><span class="tb-tag mute">' + regWho(v) + '</span>' + (w && w.risk ? '<span class="tb-tag soon">Less secure</span>' : '') + (w ? '' : '<span class="tb-tag new">Your own value</span>') + '</span>' + ctl +
        err('r' + i + 'v') + err('r' + i + 'n') + err('r' + i + 'p') + '</div>' +
        '<div class="tb-wa">' + (w || ro ? '' : '<button class="tb-linkbtn" type="button" data-act="regedit" data-i="' + i + '">Edit</button>') +
        (ro ? '' : '<button class="tb-ix" type="button" data-act="regx" data-i="' + i + '" aria-label="Remove ' + esc(nm) + '">' + ico('x', 15) + '</button>') + '</div></div>';
    }).join('');
    var h = '<p class="nim-hint">' + (ro ? 'The settings this step changes.' : 'Pick one or more. Each is written the way a person sees it on the device. For example, search for clock, taskbar or sign-in.') + '</p>' +
      '<div class="tb-wl">' + (mine || '<p class="tb-none">Nothing picked yet.' + (ro ? '' : ' Pick a setting below.') + '</p>') + '</div>' + err('reg');
    if (ro) return h;
    return h + '<div class="tb-cat-search">' + ico('search', 16) + '<input class="nim-in" id="tbWq" type="search" value="' + esc(ED.wq) + '" placeholder="Search settings in plain words" autocomplete="off" aria-label="Search Windows settings"/></div>' +
      '<div class="tb-fchips" role="group" aria-label="Kind of setting">' + WCAT.map(function (c) { var n = c[0] === 'all' ? WSET.length : WSET.filter(function (w) { return w.c === c[0]; }).length; return '<button type="button" id="tbWk_' + c[0] + '" data-act="wcat" data-v="' + c[0] + '" aria-pressed="' + (ED.wcat === c[0]) + '">' + esc(c[1]) + '<span class="n">' + n + '</span></button>'; }).join('') + '</div>' +
      '<div class="tb-sl" id="tbWList">' + wList() + '</div>' +
      '<p class="nim-hint">Not in the list? <button class="tb-linkbtn" type="button" data-act="regown">Set my own registry value</button>, from a vendor\'s guide or an admin.</p>';
  }
  // Run a company script: the published scripts, picked by name. Extra settings and the time limit wait under Advanced.
  function fScript(s) {
    var p = s.params || {}, cur = p.script && p.script.content ? p.script.content : '', keep = p.script && p.script.url && !p.script.content, ro = !canChange();
    // Only PowerShell files run here (a .zip of kind script is a tool for another step, such as Dell Command Configure for the BIOS).
    var files = ((LIB && LIB.files) || []).filter(function (x) { return x.kind === 'script' && (x.id === cur || (x.published && /\.ps1$/i.test(x.file || x.path || ''))); });
    var row = function (id, b, sm, on) {
      return '<button type="button" class="tb-si' + (on ? ' on' : '') + '" id="tbS_' + esc(id) + '" data-act="spick" data-v="' + esc(id) + '" aria-pressed="' + on + '"' + (ro ? ' disabled="disabled"' : '') + '><span class="tb-box round" aria-hidden="true">' + ico('check', 14) + '</span><span class="tb-sit"><b>' + esc(b) + '</b><small>' + esc(sm) + '</small></span></button>';
    };
    var list = (keep ? row('__keep', 'From a link', String(p.script.url), true) : '') + files.map(function (x) {
      return row(x.id, x.name + ', version ' + x.version, (x.notes ? x.notes + ' ' : '') + (x.file ? x.file : '') + (x.size ? ', ' + sizeText(x.size) : '') + (x.published ? '' : ', not published'), x.id === cur);
    }).join('');
    return '<p class="nim-hint">It runs as SYSTEM in Windows PowerShell, hidden, with no one signed in. Published scripts only: each is checked against its SHA-256 fingerprint before it runs, so a changed file never runs.</p>' +
      '<div class="tb-sl">' + (list || '<p class="tb-none">No published scripts yet. Upload one below; it is published and picked for this step.</p>') + '</div>' + err('script') +
      (ro ? '' : '<div class="tb-upl" style="margin:10px 0 4px"><label class="btn btn-secondary btn-sm" style="cursor:pointer;margin:0" for="up_script">Upload a Script (.ps1)</label><input type="file" accept=".ps1" id="up_script" data-upfile="script" data-upkind="script" style="position:absolute;left:-9999px"/></div>') +
      '<p class="nim-hint"><b>Never put a password in a script</b>; passwords go in Device Secrets. A script with settings is easier as a step: <a class="nim-link" href="intune_imaging_steps.do" target="_blank" rel="noopener">Run Your Own Script</a> in the Step Library turns its settings into plain questions.</p>';
  }
  function fApps(p) {
    var list = p.packages || [], sug = SUGGEST.filter(function (x) { return list.indexOf(x) < 0; });
    return '<div class="nim-f"><span class="nim-lbl">Apps it removes (' + list.length + ')</span><div class="tb-chips">' + list.map(function (x, i) { return '<span class="tb-chip" title="' + esc(x) + '">' + esc(appName(x)) + '<button type="button" data-act="chipx" data-i="' + i + '" aria-label="Keep ' + esc(appName(x)) + '">' + ico('x', 13) + '</button></span>'; }).join('') + '</div>' + err('apps') + '</div>' +
      (sug.length ? '<div class="nim-f"><span class="nim-lbl">Often removed too</span><div class="tb-chips">' + sug.map(function (x) { return '<button type="button" class="tb-chip add" data-act="chipsug" data-v="' + esc(x) + '">' + ico('plus', 13) + esc(appName(x)) + '</button>'; }).join('') + '</div></div>' : '');
  }
  // Another app by its package name: a raw detail, under Advanced.
  function fAppsAdv() {
    return '<div class="nim-f"><label class="nim-lbl" for="tbAppAdd">Remove another app, by its package name</label><div class="tb-addrow"><input class="nim-in nim-mono" id="tbAppAdd" list="tbAppSug" placeholder="Microsoft.WindowsFeedbackHub" autocomplete="off" spellcheck="false"/><button class="btn btn-secondary btn-sm" type="button" data-act="chipadd">Add</button></div>' +
      '<datalist id="tbAppSug">' + Object.keys(APPN).map(function (x) { return '<option value="' + esc(x) + '">' + esc(APPN[x]) + '</option>'; }).join('') + '</datalist>' +
      '<p class="nim-hint" data-err="appAdd" style="' + (ED.addMsg ? '' : 'display:none;') + 'color:var(--fg-red)">' + esc(ED.addMsg) + '</p><p class="nim-hint">Windows knows each app by a package name. A * matches many, like Microsoft.Xbox* for every Xbox app.</p></div>';
  }
  function fUnattend(p, s) {
    var pick = function (id, k, label, vname, list) {
      var cur = p[k] === undefined ? '{{' + vname + '}}' : String(p[k]), o = [['{{' + vname + '}}', 'The sequence\'s ' + label.toLowerCase() + ' (' + (varText('{{' + vname + '}}') || 'not set') + ')']].concat(list);
      if (!o.some(function (x) { return x[0] === cur; })) o.push([cur, cur]);
      return '<div class="nim-f"><label class="nim-lbl" for="' + id + '">' + label + '</label><select class="nim-in" id="' + id + '" data-pf="' + k + '" data-kind="text">' + o.map(function (x) { return opt(x[0], x[1], cur); }).join('') + '</select></div>';
    };
    return '<div class="nim-f"><span class="nim-lbl">Device name</span><div class="tb-ro">Worked out by ServiceNow for every job: the site code, L, D or T for the kind of device, and the serial number.</div><p class="nim-hint">Only an approved imaging job sets a device name, so it cannot be typed here.</p></div>' +
      pick('tbUaL', 'language', 'Display language', 'OSDUILanguage', LANGS) + pick('tbUaK', 'inputLocale', 'Keyboard', 'OSDInputLocale', KEYB) + pick('tbUaT', 'timeZone', 'Time zone', 'OSDTimeZone', TZS.map(function (x) { return [x, x]; })) +
      '<p class="nim-hint" style="margin-bottom:14px">The first choice in each list follows the sequence variable, so one change on the Sequence tab moves every step that uses it.</p>' + field({ k: 'skipOobe', l: 'Skip the Windows setup screens', t: 'bool' }, s);
  }
  var NOSET = { facts: 'The facts feed the rules on other steps (maker, model, virtual machine) and the device name ServiceNow works out.',
    'stage-firstboot': 'It copies the engine, the plan and the staged drivers into the new Windows, so first boot carries on by itself.',
    restart: 'The device restarts and the job carries on by itself. ServiceNow shows lost contact if it does not come back.',
    'log-upload': 'Logs also go up at every phase boundary and when a step fails. Each job gets its own write-only link, and secrets are removed first.',
    'repair-offline': 'It finds the Windows drive and unlocks it by itself. A copy of everything it removes is uploaded before anything changes.',
    'repair-online': 'It runs as the device starts, with the Nimbus screen up, and the sign-in screen opens only when the device is joined and enrolled again.',
    'user-restore': 'It puts the files back for the same user only.', 'power-off': 'The device turns off after the last step. Use it at the end of a wipe sequence.' };
  // The step's own questions, in plain words (raw details go to advFields, under Advanced).
  function settingsForm(s) {
    var p = s.params || (s.params = {}), fl = (FIELDS[s.type] || []).filter(function (f) { return !f.adv; }), html = '';
    if (s.type === 'bios-settings') return fBios();
    if (s.type === 'registry') return fWin(s);
    if (s.type === 'run-script') return fScript(s);
    if (s.type === 'appx-remove') return fApps(p);
    if (s.type === 'unattend') return fUnattend(p, s);
    if (s.type === 'custom') return customFields(s);
    if (s.type === 'windows-apply') return '<div class="nim-f"><span class="nim-lbl">Windows for this sequence</span><div class="tb-ro">' + esc(release ? winLabel(release) + ', the newest approved build' : 'No Windows release is picked yet') + '</div>' +
      '<p class="nim-hint">Windows Enterprise, downloaded from Microsoft\'s own servers and checked against the fingerprint ServiceNow pinned. The release is set for the whole sequence, on the <a class="nim-link" href="#" data-act="toseq">Sequence tab</a>.</p></div>';
    if (s.type === 'gate') { var g = gateItems(steps); return '<div class="nim-f"><span class="nim-lbl">Sign-in waits for</span>' + (g.length ? '<ul class="tb-checks">' + g.map(function (x) { return '<li>' + ico('check', 15) + '<span>' + esc(x) + '</span></li>'; }).join('') + '</ul>' : '<p class="nim-hint">Nothing yet.</p>') + '<p class="nim-hint">The list comes from the steps that are on. A step that is off adds nothing. Apps from IntuneSync and LAPS finish after sign-in.</p></div>'; }
    if (s.type === 'drivers') return '<p class="nim-hint">Nothing to answer. ' + (phaseOf(s) === 'firstboot' ? 'It installs what the boot image staged. Keep a restart after it so the drivers finish.' : 'It finds the maker\'s driver pack for this exact model and downloads it from the maker. When there is none, Windows gets the boot image\'s own network and storage drivers, so it never starts offline. Nimbus never stores drivers.') + '</p>';
    if (NOSET[s.type]) return '<p class="nim-hint">Nothing to answer. ' + NOSET[s.type] + '</p>';
    var view = s;
    if (s.type === 'secure-client') {
      // Steps saved before firstSignIn: Start Before Logon off is off, anything else the connect screen. The module picker shows
      // only for Start Before Logon. The form shows that answer without writing it, so an untouched step saves as it was.
      var fsi = p.firstSignIn || (p.startBeforeLogon === 'off' ? 'off' : 'connect');
      if (!p.firstSignIn) { view = copy(s); view.params.firstSignIn = fsi; }
      fl = fl.filter(function (f) { return f.k !== 'sbl' || fsi === 'start-before-logon'; });
      var away = JSON.stringify(s.when || null) === JSON.stringify([{ 'var': 'NimbusOffice', equals: 'false' }]);
      html += '<p class="nim-hint" style="margin-bottom:10px">Installs Cisco Secure Client at first boot, so a remote laptop can reach the company network before its first Windows sign-in. To move to a new version or profile, upload the new files here and pick them in a new version of this task sequence.</p>' +
        '<p class="nim-hint" style="margin-bottom:14px">Suggested rule: <b>only away from the office</b>. ' + (away ? 'This step has it.' : canChange() ? '<a class="nim-link" href="#" data-act="suggest">Use the suggested rule</a>.' : '') + '</p>';
    }
    // Keep checking after Ready shows only for a background install.
    if (s.type === 'intune-app') fl = fl.filter(function (f) { return !f.bgOnly || p.background === true; });
    if (s.type === 'dashboard') html += '<p class="nim-hint" style="margin-bottom:14px">After every other step passes, the device asks the technician to pick one of these dashboards and type the password of its service account. Nimbus never keeps that password. ' +
      'That wait does not count as imaging time. Windows then signs in by itself and Edge opens the pages. If Intune ever gets a Windows Hello for Business or screen lock policy, leave the display accounts or devices out of it.</p>';
    if (s.type === 'intune-app' && canChange()) html += '<p class="nim-hint" style="margin-bottom:14px">First time? <a class="nim-link" href="#" data-act="example">Fill in the wallpaper example</a>: the InstallWallpapers package, its install command and the lock screen picture it copies as the proof.</p>';
    return html + fl.map(function (f) { return field(f, view); }).join('');
  }
  // The step's raw details for Advanced, each with its one-line explanation.
  function advFields(s) {
    if (s.type === 'registry') return '<div class="tb-advs"><p class="tb-ah">What Nimbus writes into Windows</p><p class="nim-hint">Each setting is one value in the Windows registry, the place Windows keeps its options. Open a value to change it, or to say why it is set.</p>' + fReg(s.params || {}) + '</div>';
    if (s.type === 'appx-remove') return canChange() ? '<div class="tb-advs">' + fAppsAdv() + '</div>' : '';
    // Lab only fields show on a Lab only sequence, or when the step already has them, so they can be turned off.
    var fl = (FIELDS[s.type] || []).filter(function (f) { return f.adv && (!f.lab || (seq && seq.lab) || (s.params && s.params[f.k] !== undefined)); });
    return fl.length ? '<div class="tb-advs"><p class="tb-ah">More about this step</p><div class="nim-two">' + fl.map(function (f) { return field(f, s); }).join('') + '</div></div>' : '';
  }

  // Problems that stop Save step, by field: { key: sentence }.
  function validate(s, cond) {
    var E = {}, p = s.params || {}, nm = String(s.name || '').trim(), whole = function (v, lo, hi) { return typeof v === 'number' && Math.floor(v) === v && v >= lo && v <= hi; };
    var num = function (k, lo, hi, what) { if (p[k] !== undefined && !whole(p[k], lo, hi)) E[k] = 'Use a whole number from ' + lo + ' to ' + hi + (what ? ' ' + what : '') + ', or leave it empty for the default.'; };
    var str = function (v) { return String(v === undefined || v === null ? '' : v).trim(); };
    if (!nm) E.edName = 'Give the step a name. It shows in ServiceNow and on the job timeline.';
    else if (nm.length > 100) E.edName = 'Keep the name under 100 characters.';
    if (str(s.title).length > 80) E.edTitle = 'Keep the screen title under 80 characters so it fits on one line.';
    switch (s.type) {
      case 'partition': num('minSizeGB', 32, 4096); break;
      case 'appx-remove': if (!(p.packages || []).length) E.apps = 'Add at least one app, or turn the step off.'; break;
      case 'registry':
        if (!(p.values || []).length) E.reg = 'Pick at least one setting, or turn the step off.';
        (p.values || []).forEach(function (v, i) {
          var sk = splitKey(v.key), pre = 'r' + i, val = str(v.value), w = wMatch(v);
          if (!sk.hive) E[pre + 'h'] = 'Pick who gets this value: this device or every new user.';
          if (!sk.path) E[pre + 'p'] = 'Type the registry key, like Policies\\Microsoft\\Windows\\CloudContent.';
          else if (/^(HKCU|HKEY_CURRENT_USER)\b/i.test(sk.path)) E[pre + 'p'] = 'HKCU is the setup account during imaging, so the value would be lost. Pick Every new user in Who gets it, and leave HKCU out of the key.';
          else if (/^(HKLM|HKEY_|HKU|HKCR|HKDU)\b/i.test(sk.path)) E[pre + 'p'] = 'Leave HKLM or HKDU out of the key. Who gets it already says where it goes.';
          if (!str(v.name)) E[pre + 'n'] = 'Type the value name, copied exactly from the guide.';
          if (w && w.path && !/^([A-Za-z]:\\|%[A-Za-z_]+%\\)./.test(val)) E[pre + 'v'] = 'Type where the picture is on the device, starting with a drive, like ' + w.ph + '.';
          else if (v.type === 'DWord' && !(/^\d+$/.test(val) && +val <= 4294967295)) E[pre + 'v'] = 'A whole number is from 0 to 4,294,967,295. Most on and off settings use 1 or 0.';
          if (v.type === 'QWord' && !/^\d+$/.test(val)) E[pre + 'v'] = 'A large number is a whole number, with no letters or dots.';
          if (v.type === 'Binary' && !/^([0-9a-f]{2}[ ,]?)+$/i.test(val)) E[pre + 'v'] = 'Raw bytes are hex pairs, like 01 00 FF.';
          for (var j = 0; j < i; j++) { var o = p.values[j]; if (v.name && String(o.key).toLowerCase() === String(v.key).toLowerCase() && String(o.name).toLowerCase() === String(v.name).toLowerCase()) { E[pre + 'n'] = 'This value is already in the step (value ' + (j + 1) + '). Keep one of them.'; break; } }
        });
        break;
      case 'bios-settings': {
        var B = ED && ED.bios ? ED.bios : biosFrom(p), on = ['lenovo', 'dell'].filter(function (m) { return B[m].on; });
        if (!on.length) E.bios = 'Turn on at least one maker, or turn the step off.';
        on.forEach(function (m) {
          var b = B[m];
          b.rows.forEach(function (r, i) {
            if (!r[0]) E['b' + m + i + 'k'] = 'Pick a setting, or remove the row.';
            else if (b.rows.map(function (x) { return x[0]; }).indexOf(r[0]) < i) E['b' + m + i + 'k'] = 'This setting is already in the list.';
            if (r[0] && !str(r[1])) E['b' + m + i + 'v'] = 'Pick a value.';
          });
          if (!b.rows.length && !b.loadDefaults) E['b' + m] = 'Add a ' + MAKER[m] + ' setting, or load the maker\'s defaults.';
          if (!b.passwordSecret) E['bp' + m] = 'Pick the BIOS password. It is only used when the BIOS asks for one.';
        });
        break;
      }
      case 'local-admin':
        if (!/\{\{/.test(p.account || '')) { var a = str(p.account); if (!a) E.account = 'Enter the account name.'; else if (a.length > 20 || /[\\\/\[\]:;|=,+*?<>"@]/.test(a)) E.account = 'Windows account names have up to 20 characters and none of these: \\ / [ ] : ; | = , + * ? < > " @'; }
        if (!p.secret) E.secret = 'Pick the password secret.';
        break;
      case 'provisioning-package':
        if (!p.secret) E.secret = 'Pick the enrollment package secret.';
        if (p.sha256 && !/^[0-9a-f]{64}$/i.test(p.sha256)) E.sha256 = 'A SHA-256 is 64 characters, 0 to 9 and a to f.';
        break;
      case 'offline-domain-join': if (!str(p.domain)) E.domain = 'Enter the domain, or use the sequence variable {{DomainName}}.'; break;
      case 'branding': if (!p.lockScreen && !p.wallpaper) E.lockScreen = 'Pick a lock screen or a wallpaper, or turn the step off.'; break;
      case 'office-install': {
        var oc = p.config, pasted = oc && typeof oc.content === 'string' && !/^[0-9a-f]{32}$/.test(oc.content);
        if (pasted) { var why = window.nimOfficeXmlProblem ? window.nimOfficeXmlProblem(oc.content) : ''; if (why) E.config = why; }
        else if (!oc || (!oc.content && !oc.url)) E.config = 'Pick the Office configuration, or choose Pasted here and paste it.';
        num('timeoutMinutes', 5, 120);
        break;
      }
      case 'intune-app': {
        var pk = p['package'];
        if (!pk || (!pk.content && !pk.url)) E['package'] = 'Pick the package, or upload the .intunewin file.';
        if (!str(p.command)) E.command = 'The install command is required.';
        else if (str(p.command).length > 1000) E.command = 'Keep the install command under 1,000 characters.';
        var ck = p.check;
        if (ck && ck.file !== undefined && !/^([A-Za-z]:\\|%[A-Za-z_]+%\\)./.test(ck.file || '')) E.proof = 'Give the full path of a file the app puts on the device, starting with a drive like C:\\.';
        if (ck && ck.registry && !/^(HKLM|HKEY_LOCAL_MACHINE)\\./i.test(ck.registry.key || '')) E.proof = 'The key starts with HKLM\\, like HKLM\\SOFTWARE\\Company\\App.';
        num('timeoutMinutes', 1, 120);
        if (p.background === true) num('waitMinutes', 5, 120);
        break;
      }
      case 'secure-client': {
        var fs = p.firstSignIn || (p.startBeforeLogon === 'off' ? 'off' : 'connect');
        if (!p.core) E.core = 'Pick the VPN installer, or upload the .msi file.';
        if (fs === 'start-before-logon' && !p.sbl) E.sbl = 'Pick the Start Before Login module, or choose another way for the first sign-in.';
        if (!p.profile) E.profile = 'Pick the Secure Client profile, or upload it.';
        if (p.version && !VER_RE.test(p.version)) E.version = 'The version is numbers and dots, like 5.1.18.314.';
        if (p.profileName && !/^[A-Za-z0-9][A-Za-z0-9._ -]{0,95}\.xml$/i.test(p.profileName)) E.profileName = 'A plain file name ending in .xml, with no folder.';
        num('timeoutMinutes', 1, 60);
        break;
      }
      case 'dashboard': {
        // Picked from the Dashboards list (the Builder checks each pick again); copies in an older version stay as they are.
        var yn = function (v) { return v === undefined || v === true || v === false; }, dids = p.dashboardIds;
        if (Array.isArray(dids) ? !dids.length : !(Array.isArray(p.dashboards) && p.dashboards.length)) E.dash = 'Pick at least one dashboard, or turn the step off.';
        else if (Array.isArray(dids) && dids.length > 10) E.dash = 'Pick up to 10 dashboards.';
        else if (Array.isArray(dids) && dids.some(function (id) { return !(M.dashboards || []).some(function (d) { return d.id === id; }); })) E.dash = 'A picked dashboard is no longer in the Dashboards list. Pick again.';
        if (!yn(p.keepHello)) E.keepHello = 'Keep the Windows Hello PIN set-up must be on or off.';
        if (p.domain !== undefined && (typeof p.domain !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9.-]{0,99}$/.test(p.domain))) E.domain = 'Type a domain name with no spaces, like AzureAD, or leave it empty for AzureAD.';
        if (!yn(p.allowLocal) || !yn(p.createLocal)) E.allowLocal = 'Stand-in local accounts must be on or off.';
        else if ((p.allowLocal || p.createLocal) && !(seq && seq.lab)) E.allowLocal = 'Stand-in local accounts work only in a Lab only sequence. Turn both off, or make the sequence Lab only.';
        break;
      }
      case 'wait': if (!whole(p.seconds, 1, 3600)) E.seconds = 'Use a whole number of seconds from 1 to 3600.'; break;
      case 'secret-check': if (!p.name) E.name = 'Pick the secret to check.'; break;
      case 'run-script': if (!p.script) E.script = 'Pick the script this step runs.'; num('timeoutMinutes', 1, 240); break;
      case 'repair-offline': case 'repair-online': num('timeoutMinutes', 5, 120); break;
      case 'user-capture': num('maxGB', 1, 500); break;
      case 'windows-update': num('maxRounds', 1, 10); num('maxMinutes', 10, 240); break;
      case 'oem-updates': num('maxRounds', 1, 10); break;
      case 'secure-erase': num('verifySamples', 64, 1000000); break;
    }
    var c = cond === undefined ? parseCond(s.when) : cond;
    if (c && c.mode !== 'always' && !isAnchor(s)) {
      if (!c.rows.length) E.cond = 'Pick at least one rule, or choose Every device.';
      c.rows.forEach(function (r, i) {
        var f = FACT[r.v] || { l: r.v || 'variable' };
        if (!r.v) E['cv' + i] = 'Type the variable name.';
        else if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(r.v)) E['cv' + i] = 'A variable name is letters, digits and _, starting with a letter.';
        else if (r.t === 'in' && Array.isArray(r.x) && !r.x.length) E['cv' + i] = 'Pick at least one ' + lcFirst(f.l) + '.';
        else if (r.t !== 'exists' && !Array.isArray(r.x) && !String(r.x || '').trim()) E['cv' + i] = 'Type a value, or remove this rule.';
        else if (r.t === 'match') { try { new RegExp(r.x); } catch (x) { E['cv' + i] = 'This pattern is not a valid regular expression.'; } }
      });
    }
    if (ED && ED.jsonBad) E.json = ED.jsonBad;
    if (ED && ED.whenBad) E.whenJson = ED.whenBad;
    return E;
  }

  // The form. Its parts update as you type (live); a structural change (a row added, a choice that shows other fields) draws it again.
  function edTags() {
    var s = ED.s, d = defMatch().by[ED.id], out = [], soon = PLANNED[s.type];
    if (soon && s.disabled) out.push('<span class="tb-tag soon">Coming soon</span>');
    else if (s.disabled) out.push('<span class="tb-tag mute">Off, never runs</span>');
    if (!d) out.push('<span class="tb-tag new">Not in the default</span>');
    else if (diffStep(d, s).length) out.push('<span class="tb-tag def">Changed from default</span>');
    if (ED.dirty || ED.fresh) out.push('<span class="tb-tag new">Not saved</span>');
    return out.join('');
  }
  function defBox() {
    var s = ED.s, d = defMatch().by[ED.id];
    if (!d) return '<div class="tb-callout info">' + ico('info', 16) + '<div><p>Not in the company default' + (ED.fresh ? '. It is added to this sequence when you save it.' : '. It was added to this sequence.') + '</p></div></div>';
    var ph = diffStep(d, s);
    if (!ph.length) return '<p class="nim-hint tb-okline">' + ico('check', 15) + ' Same as the company default.</p>';
    if (ED.ask === 'reset') return '<div class="tb-callout def">' + ico('reset', 16) + '<div><p><b>Reset "' + esc(s.name) + '" to the default?</b> It will:</p><ul>' + diffStep(s, d).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      '<div class="tb-acts"><button class="btn btn-secondary btn-sm" type="button" data-act="resetno">Keep my changes</button><button class="btn btn-primary btn-sm" type="button" data-act="resetyes">Reset this step</button></div></div></div>';
    return '<div class="tb-callout def">' + ico('compare', 16) + '<div><p><b>Changed from the default:</b></p><ul>' + ph.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      (canChange() ? '<div class="tb-acts"><button class="btn btn-secondary btn-sm" type="button" data-act="resetask">' + ico('reset', 14) + ' Reset this step to the default</button></div>' : '') + '</div></div>';
  }
  function edFoot() {
    var s = ED.s, ro = !canChange();
    if (ro) return '<span class="tb-sp"></span><button class="btn btn-secondary btn-sm" type="button" data-act="edclose">Close</button>';
    var ask = function (text, no, noL, yes, yesL) { return '<div class="tb-confirm"><p>' + text + '</p><div class="tb-acts"><button class="btn btn-secondary btn-sm" type="button" data-act="' + no + '">' + noL + '</button><button class="btn btn-primary btn-sm tb-solid-danger" type="button" data-act="' + yes + '">' + yesL + '</button></div></div>'; };
    if (ED.ask === 'remove') return ask('Remove "' + esc(s.name) + '" from the sequence?', 'askno', 'Keep it', 'removeyes', 'Remove step');
    if (ED.ask === 'discard') return ask('Discard your changes to "' + esc(s.name) + '"?', 'askno', 'Keep editing', 'discardyes', 'Discard changes');
    var n = Object.keys(validate(s, ED.cond)).length;
    return (isAnchor(s) ? '' : '<button class="btn btn-secondary btn-sm tb-danger" type="button" data-act="removeask">' + ico('trash', 14) + ' Remove</button>') +
      (!ED.fresh && MANY[s.type] ? '<button class="btn btn-secondary btn-sm" type="button" data-act="dup" title="A copy of this step, right after it">' + ico('copy', 14) + ' Duplicate</button>' : '') +
      '<span class="tb-sp"></span><button class="btn btn-secondary btn-sm" type="button" data-act="edcancel">Cancel</button><button class="btn btn-primary btn-sm" type="button" data-act="edsave">Save Step</button>' +
      (ED.tried && n ? '<div class="tb-edmsg" role="alert">Fix ' + (n === 1 ? 'the 1 thing' : 'the ' + n + ' things') + ' marked above to save this step.</div>' : '');
  }
  // The live sentence at the top of every step form: where it runs, on which devices, and what it does, from its answers.
  function willOf(x) {
    var m = /^([A-Z][a-z]+)([\s\S]*)$/.exec(x || '');
    if (!m || !VERB[m[1].toLowerCase()]) return null;
    return VERB[m[1].toLowerCase()] + m[2].replace(/\b(then|and|or) ([a-z]+)\b/g, function (a, j, w) { return VERB[w] ? j + ' ' + VERB[w] : a; });
  }
  function sayData(s) {
    var i = idxOf(s.id), b = i >= 0 ? bandOf(i, steps) : (phaseOf(s) === 'firstboot' ? 'first' : 'install');
    var cw = isAnchor(s) ? '' : condWords(ED && ED.s === s && ED.cond ? buildCond(ED.cond) : s.when), head = WHEN_BAND[b] + (cw ? ', ' + lcFirst(cw) : ''), sum = summary(s);
    if (s.type === 'registry') {
      var vals = (s.params && s.params.values) || [], u = [], d = [], parts = [];
      if (!vals.length) return { b: b, cw: cw, empty: true, text: 'Pick a setting below, and this sentence says exactly what the step will do.' };
      vals.forEach(function (v) { (/^HKDU/i.test(String(v.key)) ? u : d).push(regWords(v)); });
      // A long list keeps its first three, so the sentence stays readable; the list below shows them all.
      var few = function (a) { return a.length > 4 ? andList(a.slice(0, 3).concat([(a.length - 3) + ' more settings'])) : andList(a); };
      if (u.length) parts.push('for every new user, ' + few(u));
      if (d.length) parts.push('for the whole device, ' + few(d));
      return { b: b, cw: cw, text: head + ': ' + parts[0] + (parts[1] ? '. ' + cap(parts[1]) : '') + '.' };
    }
    if (/^No /.test(sum)) return { b: b, cw: cw, empty: true, text: sum + '.' };
    var w = willOf(sum);
    return { b: b, cw: cw, text: head + ': ' + (w || lcFirst(sum)) + '.' };
  }
  function sayHtml(s) {
    var d = sayData(s), t = TYPES[s.type] || {};
    var fail = t.join ? 'Must succeed before imaging carries on' : isAnchor(s) || !s.continueOnError ? 'Stops for a technician if it does not work' : 'Carries on if it does not work';
    return '<div class="tb-say" aria-live="polite"><div class="tb-say-k">' + ico('text', 15) + 'This step will</div><p class="tb-say-s' + (d.empty ? ' empty' : '') + '">' + esc(d.text) + '</p>' +
      '<div class="tb-say-m"><span class="tb-tag mute">' + ico('clock', 13) + esc(WHEN_BAND[d.b]) + '</span><span class="tb-tag mute">' + ico('branch', 13) + esc(d.cw || 'Every device') + '</span>' +
      '<span class="tb-tag mute">' + esc(fail) + '</span>' + (s.disabled ? '<span class="tb-tag soon">Off, so it never runs</span>' : '') + '</div></div>';
  }
  // Advanced: the raw details, each with a line on what it is. Closed unless someone opened it.
  function advHtml(s) {
    var t = TYPES[s.type] || {}, parts = [], f = advFields(s);
    if (f) parts.push(f);
    if (!isAnchor(s)) parts.push('<div class="tb-advs"><p class="tb-ah">The exact rule</p><p class="nim-hint">Every rule as Nimbus stores it, for a model, memory or Windows release rule. The buttons in Which devices change it too.</p>' + condSec(s) + '</div>');
    parts.push('<div class="tb-advs"><p class="tb-ah">If it does not work</p>' + failSec(s) + '</div>');
    parts.push('<div class="tb-advs"><p class="tb-ah">What the device screen says</p><div class="nim-two"><div class="nim-f"><label class="nim-lbl" for="tbTitleW">Title</label><input class="nim-in" id="tbTitleW" value="' + esc(s.title || '') + '" placeholder="' + esc(t.t || s.name || '') + '"/>' + err('edTitle') + '</div>' +
      '<div class="nim-f"><label class="nim-lbl" for="tbDetailW">Line under it</label><input class="nim-in" id="tbDetailW" value="' + esc(s.detail || '') + '" placeholder="' + esc(t.w || '') + '"/></div></div>' +
      '<p class="nim-hint">Leave both empty for the words shown in grey. The person at the device reads these while the step runs.</p><div class="tb-mini" id="tbEdMini">' + miniHtml(s) + '</div></div>');
    parts.push('<div class="tb-advs"><p class="tb-ah">How Nimbus stores it</p><p class="nim-hint">The step\'s settings exactly as the engine gets them, for admins and for troubleshooting with the logs. <a class="nim-link" href="#" data-act="raw">' + (ED.raw ? 'Hide' : 'Show') + ' them as JSON</a></p>' +
      (ED.raw ? '<textarea class="tb-json" data-json="params" spellcheck="false">' + esc(JSON.stringify(s.params || {}, null, 2)) + '</textarea>' + err('json') : '') + '</div>');
    var sub = { registry: 'What Nimbus writes into Windows, your own registry values, failures and screen words. Not needed for settings in the list.',
      'run-script': 'Extra settings for the script, the time limit, failures and screen words. The usual answers are already in.',
      'intune-app': 'The time limit, failures and screen words. The usual answers are already in.' }[s.type] ||
      'The exact rule, what happens if it does not work, the words on the device screen and how Nimbus stores it. The usual answers are already in.';
    return '<details class="tb-adv" data-adv="1"' + (ED.adv ? ' open="open"' : '') + '><summary>' + ico('chev', 16) + '<span><b>Advanced</b><small>' + sub + '</small></span></summary><div class="tb-adv-b">' + parts.join('') + '</div></details>';
  }
  function edHtml() {
    var s = ED.s, t = TYPES[s.type] || { l: s.type, c: 'company', t: '', w: '' }, i = idxOf(ED.id), ro = !canChange(), soon = PLANNED[s.type];
    var kind = s.type === 'drivers' && phaseOf(s) === 'firstboot' ? 'Install staged drivers' : s.type === 'custom' ? customName(s) : t.l;
    var note0 = ro ? '<div class="tb-callout info">' + ico('info', 16) + '<div><p>' + esc(frozenWhy()) + '</p></div></div>' :
      !editable() ? '<div class="tb-callout info">' + ico('info', 16) + '<div><p>v' + M.version.version + ' is approved. Saving this step starts draft v' + (latestNum() + 1) + '; v' + M.version.version + ' keeps running until an admin approves the draft.</p></div></div>' : '';
    var noSet = !!NOSET[s.type] || s.type === 'drivers' || s.type === 'gate' || s.type === 'windows-apply', qn = 0;
    var q = function (title, body) { qn++; return '<section class="tb-q"><div class="tb-qh"><span class="tb-qn">' + qn + '</span><h3>' + esc(title) + '</h3></div>' + body + '</section>'; };
    var win = s.type === 'registry' && ED.winNote && !ro ? '<div class="tb-callout info">' + ico('info', 16) + '<div><p>This sequence keeps its Windows settings together in this step, each with a note on why it is set. ' +
      '<button class="tb-linkbtn" type="button" data-act="winsep">Make a separate step instead</button></p></div></div>' : '';
    return '<div class="tb-ed-h"><span class="tb-sico">' + ico(t.c, 20) + '</span><div style="min-width:0;flex:1"><div class="tb-eyebrow">Step ' + (i + 1) + (i >= 0 ? ', ' + esc(bandName(bandOf(i, steps))) : '') + ', ' + esc(kind) + '</div>' +
      '<h2 id="tbEdH">' + esc(s.name || 'Untitled step') + '</h2><div class="tb-tags" id="tbEdTags">' + edTags() + '</div></div><button class="tb-ibtn" type="button" data-act="edclose" aria-label="Close">' + ico('x') + '</button></div>' +
      '<div class="tb-ed-b"><fieldset class="tb-fs"' + (ro ? ' disabled="disabled"' : '') + '>' + note0 + '<div id="tbEdSay">' + sayHtml(s) + '</div><div id="tbEdDef">' + defBox() + '</div>' +
      (soon ? '<div class="tb-callout warn">' + ico('warn', 16) + '<div><p>' + esc(soon) + ' You can set it up now.</p></div></div>' : '') +
      (t.avoid ? '<div class="tb-callout warn">' + ico('warn', 16) + '<div><p>Not used in imaging: Intune updates Windows after the join. It adds 10 to 40 minutes to every job.</p></div></div>' : '') + win +
      q(noSet ? 'What it does' : QT[s.type] || 'A few questions', settingsForm(s)) +
      q('Which devices?', condPlain(s)) +
      q('What should it be called?', '<input class="nim-in" id="tbName" maxlength="100" value="' + esc(s.name) + '" aria-label="Step name"/><p class="nim-hint">How it shows in the sequence and on the job page.' +
        (ED.fresh && !ED.named ? ' Suggested from what you picked; type your own to keep it.' : '') + '</p>' + err('edName')) +
      advHtml(s) +
      '<section class="tb-sec"><div class="tb-sec-h">Tested</div>' + (testResults(s) || '<p class="nim-hint">' + (proofOf(s) ? '' : 'No test job has run this step with these settings yet. Run a lab test job (NIMTEST) before an admin approves the version.') + '</p>') + '</section>' +
      '</fieldset></div><div class="tb-ed-f" id="tbEdF">' + edFoot() + '</div>';
  }
  function miniHtml(s) { var t = TYPES[s.type] || {}; return '<span class="tb-mini-t">NIMBUS</span><b>' + esc(s.title || t.t || s.name) + '</b>' + ((s.detail || t.w) ? '<small>' + esc(s.detail || t.w) + '</small>' : ''); }
  function latestNum() { var n = 0; ((M && M.versions) || []).forEach(function (x) { if (x.version > n) n = x.version; }); return n; }
  function renderEd() {
    var host = $('tbEd');
    if (!host || !ED) { render(); return; }
    var ae = document.activeElement, fid = ae && host.contains(ae) ? ae.id : null, ss = null, se = null;
    try { ss = ae.selectionStart; se = ae.selectionEnd; } catch (x) { /* not a text field */ }
    var body = host.querySelector('.tb-ed-b'), st = body ? body.scrollTop : 0;
    host.innerHTML = edHtml();
    refreshErr();
    var nb = host.querySelector('.tb-ed-b');
    if (nb) nb.scrollTop = st;
    if (fid) { var el = document.getElementById(fid); if (el) { el.focus(); try { if (ss !== null) el.setSelectionRange(ss, se); } catch (x) { /* not a text field */ } } }
    var row = document.querySelector('.tb-row[data-id="' + ED.id + '"]');
    if (row) row.classList.add('sel');
  }
  var ALWAYS = { apps: 1, bios: 1, blenovo: 1, bdell: 1, json: 1, whenJson: 1 };
  function refreshErr() {
    var host = $('tbEd');
    if (!host || !ED) return;
    var E = validate(ED.s, ED.cond);
    Array.prototype.forEach.call(host.querySelectorAll('[data-err]'), function (x) {
      var k = x.getAttribute('data-err');
      if (k === 'appAdd') return;
      var m = E[k] && (ED.tried || ED.touched[k] || ALWAYS[k]) ? E[k] : '';
      x.textContent = m;
      x.style.display = m ? '' : 'none';
    });
  }
  function live() {
    if (!ED) return;
    var set = function (id, h) { var x = $(id); if (x) x.innerHTML = h; };
    set('tbEdSay', sayHtml(ED.s));
    var h = $('tbEdH'); if (h) h.textContent = ED.s.name || 'Untitled step';
    if (ED.ask !== 'reset') set('tbEdDef', defBox());
    set('tbEdTags', edTags());
    set('tbEdMini', miniHtml(ED.s));
    var c = document.querySelector('#tbEdCond span'); if (c) c.textContent = condWords(ED.cond ? buildCond(ED.cond) : ED.s.when) || (ED.cond && ED.cond.mode !== 'always' ? 'Pick a rule above. With no rules, it runs on every device.' : 'Runs on every device.');
    refreshErr();
    set('tbEdF', edFoot());
  }
  function sequencePane() {
    var d = dis(), sd = '', rels = (M.windows || []).map(function (w) { return w.release; });
    if (release && rels.indexOf(release) < 0 && release !== 'W11' && release !== 'W10') rels.unshift(release);
    var html = '<div class="tb-pane"><div class="nim-two"><div class="nim-f"><label class="nim-lbl" for="sqName">Name</label><input class="nim-in" id="sqName" maxlength="100" value="' + esc(seq.name) + '"' + sd + '/></div>' +
      '<div class="nim-f"><label class="nim-lbl" for="sqFinish">Finishes as</label><select class="nim-in" id="sqFinish"' + sd + '><option value="entra"' + (seq.finish !== 'hybrid' ? ' selected="selected"' : '') + '>Entra joined</option><option value="hybrid"' + (seq.finish === 'hybrid' ? ' selected="selected"' : '') + '>Hybrid (domain joined)</option></select></div></div>' +
      '<div class="nim-f"><label class="nim-lbl" for="sqDesc">Description, shown on the device menu</label><input class="nim-in" id="sqDesc" maxlength="1000" value="' + esc(seq.description) + '"' + sd + '/></div>' +
      '<div class="nim-two"><div class="nim-f"><span class="nim-lbl">Models so far</span><p class="nim-hint" style="margin-top:8px">' + (M.modelsUsed ? 'Used on ' + M.modelsUsed + (M.modelsUsed === 1 ? ' model' : ' models') + ' so far (lab jobs not counted).' : 'No real device has run it yet.') + '</p></div>' +
      '<div class="nim-f"><label class="nim-lbl" for="sqMinutes">About how many minutes</label><input class="nim-in" id="sqMinutes" type="number" value="' + esc(seq.minutes || '') + '"' + sd + '/></div></div>' +
      '<div class="nim-two"><div class="nim-f">' + swl('sqLab', seq.lab, 'Lab only', 'Runs only on lab serials (NIMTEST). Only a Nimbus admin changes it.', M.canApprove ? '' : 'disabled="disabled"') + '</div>' +
      '<div class="nim-f"><label class="nim-lbl" for="sqOrder">Place on the device menu</label><input class="nim-in" id="sqOrder" type="number" value="' + esc(seq.order) + '" style="max-width:110px"' + sd + '/><p class="nim-hint">Lower numbers come first. Ready to use and Shown on the device menu are at the top of the page.</p></div></div>' +
      '<div class="nim-lbl" style="margin:4px 0 6px">This version (v' + esc(M.version ? M.version.version : '') + ')</div>' +
      (M.version && M.version.engineVersion ? '<p class="nim-hint" style="margin-bottom:8px">Engine pinned to <span class="nim-mono">' + esc(M.version.engineVersion) + '</span> for lab tests. Jobs from this version run it instead of the Current engine.</p>' : '') +
      '<div class="nim-two"><div class="nim-f"><label class="nim-lbl" for="vRelease">Windows release</label><select class="nim-in" id="vRelease"' + d + '><option value="">None</option>' +
      [['W11', 'Newest Windows 11 (moves to each new release you approve)'], ['W10', 'Newest Windows 10']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === release ? ' selected="selected"' : '') + '>' + o[1] + '</option>'; }).join('') +
      rels.map(function (r) { var w = (M.windows || []).filter(function (x) { return x.release === r; })[0]; return '<option value="' + esc(r) + '"' + (r === release ? ' selected="selected"' : '') + '>' + esc(winLabel(r)) + (w ? ' (' + w.approved + ' approved build' + (w.approved === 1 ? '' : 's') + ')' : '') + '</option>'; }).join('') +
      '</select><p class="nim-hint">Devices get the latest approved build of this release. Newest Windows 11 also moves to a new release, such as 26H2, once an admin approves a build of it.</p></div>' +
      '<div class="nim-f"><label class="nim-lbl" for="vNotes">Version notes</label><input class="nim-in" id="vNotes" maxlength="1000" value="' + esc(notes) + '"' + d + '/></div></div>' +
      '<div class="nim-lbl" style="margin:6px 0">Task sequence variables</div><p class="nim-hint" style="margin-bottom:8px">Used in step settings as {{Name}}. Shown and logged: never a password.</p>' +
      Object.keys(vars).filter(function (k) { return k !== 'NimbusRecoveryLoader' && k !== 'NimbusBootLink' && k !== 'NimbusHttpBootEntry'; }).map(function (k, i) {
        return '<div class="tb-var" data-var="' + i + '"><input class="nim-in nim-mono" data-vk="k" value="' + esc(k) + '"' + d + '/><input class="nim-in" data-vk="v" value="' + esc(typeof vars[k] === 'object' ? JSON.stringify(vars[k]) : vars[k]) + '"' + d + '/>' +
          (canChange() ? '<button class="btn btn-secondary btn-sm" type="button" data-vardel="' + esc(k) + '">Remove</button>' : '<span></span>') + '</div>';
      }).join('') + (canChange() ? '<button class="btn btn-secondary btn-sm" type="button" data-varadd="1">+ Add a variable</button>' : '') +
      // The recovery loader (engine 0.13.72) and the Azure Boot entry: off or empty unless a lab or recovery test needs them.
      '<details class="tb-more" style="margin-top:16px"' + (vars.NimbusRecoveryLoader !== undefined || vars.NimbusBootLink !== undefined || vars.NimbusHttpBootEntry !== undefined ? ' open="open"' : '') + '><summary>Azure Boot and recovery</summary>' +
      '<div class="tb-advs" style="margin-top:12px">' + swl('sqRecov', String(vars.NimbusRecoveryLoader) === 'true', 'Boot back into Nimbus after a power cut', 'If the power is cut after the drives are erased, the device starts Nimbus again instead of an empty disk. Off by default. <span class="nim-mono">NimbusRecoveryLoader</span>', d) +
      swl('sqHttpEntry', String(vars.NimbusHttpBootEntry) === 'true', 'Write the Nimbus Azure Boot entry', 'Adds Nimbus Azure Boot to the firmware boot list after Windows Boot Manager, so a wiped or failed disk starts Nimbus and F12 lists it. Off by default. <span class="nim-mono">NimbusHttpBootEntry</span>', d) +
      '<div class="nim-f"><label class="nim-lbl" for="sqBootLink">Azure Boot link</label><input class="nim-in nim-mono" id="sqBootLink" value="' + esc(vars.NimbusBootLink || '') + '" placeholder="https://..."' + d + '/>' +
      '<p class="nim-hint">The https link the recovery loader and the Azure Boot entry start from. Empty by default. <span class="nim-mono">NimbusBootLink</span></p></div></div></details></div>';
    return html;
  }
  function changes() {
    var base = M.base, out = [];
    if (!base) return ['This is the first version, or it is the current one. Changes show against the current approved version.'];
    var b = base.steps || [], bi = {}, ni = {};
    b.forEach(function (s, i) { bi[s.id] = i; });
    steps.forEach(function (s, i) { ni[s.id] = i; });
    steps.forEach(function (s, i) {
      if (bi[s.id] === undefined) { out.push('Added "' + s.name + '" (' + ((TYPES[s.type] || {}).l || s.type) + ') as step ' + (i + 1) + '.'); return; }
      var o = b[bi[s.id]];
      if (o.name !== s.name) out.push('Renamed "' + o.name + '" to "' + s.name + '".');
      if (!same(o.params || {}, s.params || {})) out.push('Changed the settings of "' + s.name + '".');
      if (!same(o.when || null, s.when || null)) out.push(s.when ? (o.when ? 'Changed when "' + s.name + '" runs.' : '"' + s.name + '" now runs only under a condition.') : '"' + s.name + '" now always runs.');
      if (!!o.continueOnError !== !!s.continueOnError) out.push('"' + s.name + '" ' + (s.continueOnError ? 'now keeps going' : 'now stops the device') + ' when it fails.');
      if (!!o.disabled !== !!s.disabled) out.push('"' + s.name + '" was turned ' + (s.disabled ? 'off.' : 'back on.'));
      if (phaseOf(o) !== phaseOf(s)) out.push('"' + s.name + '" now runs ' + (phaseOf(s) === 'winpe' ? 'in the boot image.' : 'at first boot.'));
    });
    b.forEach(function (s) { if (ni[s.id] === undefined) out.push('Removed "' + s.name + '".'); });
    var common = steps.filter(function (s) { return bi[s.id] !== undefined; }).map(function (s) { return s.id; });
    var baseOrder = b.filter(function (s) { return ni[s.id] !== undefined; }).map(function (s) { return s.id; });
    if (!same(common, baseOrder)) out.push('Changed the order of steps.');
    if ((base.windowsRelease || '') !== release) out.push('Windows release ' + (base.windowsRelease || 'none') + ' became ' + (release || 'none') + '.');
    var bv = base.variables || {};
    Object.keys(vars).forEach(function (k) { if (bv[k] === undefined) out.push('Added variable ' + k + '.'); else if (!same(bv[k], vars[k]) && (typeof vars[k] === 'object' || String(bv[k]) !== String(vars[k]))) out.push('Variable ' + k + ' changed from "' + bv[k] + '" to "' + vars[k] + '".'); });
    Object.keys(bv).forEach(function (k) { if (vars[k] === undefined) out.push('Removed variable ' + k + '.'); });
    return out.length ? out : ['No changes against v' + base.version + ' (the current version).'];
  }
  function changesPane() {
    return '<div class="tb-pane"><p class="nim-hint" style="margin-bottom:10px">' + (M.base ? 'Against v' + esc(M.base.version) + ', the version devices run today. This is what the approver reads.' : '') + '</p>' +
      changes().map(function (c) { return '<div class="tb-change"><span>&#8226;</span><span>' + esc(c) + '</span></div>'; }).join('') + '</div>';
  }
  function historyPane() {
    return '<div style="overflow-x:auto"><table class="data-table"><thead><tr><th>Version</th><th>State</th><th>Approved</th><th>Notes</th><th></th></tr></thead><tbody>' +
      M.versions.map(function (x) {
        var st = STATE[x.state] || ['badge-info', x.state];
        return '<tr><td>v' + esc(x.version) + (x.current ? ' <span class="badge badge-success">Current</span>' : '') + '</td><td><span class="badge ' + st[0] + '">' + esc(st[1]) + '</span><div class="nim-small">' + esc(when(x.updated)) + '</div></td>' +
          '<td>' + esc(x.approvedBy ? x.approvedBy + ', ' + when(x.approvedOn) : '') + '</td><td>' + esc(x.notes) + '</td><td>' + (M.version && x.id === M.version.id ? 'Open' : '<a class="nim-link" href="intune_imaging_sequence.do?id=' + encodeURIComponent(seq.id) + '&amp;version=' + encodeURIComponent(x.id) + '">Open</a>') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function right() {
    if (ED) return '<div class="card tb-ed" id="tbEd" role="region" aria-label="Step">' + edHtml() + '</div><div class="tb-scrim" data-act="edclose"></div>';
    var body = tab === 'changes' ? changesPane() : tab === 'history' ? historyPane() : sequencePane();
    return '<div class="card">' + tabs() + body + '</div>';
  }
  function bar() {
    var el = $('tbBar');
    if (!el) return;
    // Shown only while there is something to save; step changes save by themselves, so this is for the Sequence tab or a failed save.
    el.hidden = !(dirty || seqDirty);
    el.innerHTML = '<span class="nim-small">' + (busy ? 'Saving...' : 'Unsaved changes.' + (dirty && !editable() && canDraft() ? ' Saving starts draft v' + (latestNum() + 1) + '; v' + M.version.version + ' keeps running until an admin approves it.' : '')) + '</span>' +
      '<button class="btn btn-secondary btn-sm" type="button" data-act="discardall"' + (busy ? ' disabled="disabled"' : '') + '>Discard changes</button>' +
      '<button class="btn btn-primary btn-sm" type="button" id="tbSave"' + (busy ? ' disabled="disabled"' : '') + '>Save</button>';
  }
  function roNote() {
    var v = M.version;
    if (!v || editable()) return '';
    if (canDraft()) return '<div class="nim-msg info">v' + esc(v.version) + ' is approved and runs on devices. Change any step and it is saved as draft v' + (latestNum() + 1) + '; v' + esc(v.version) + ' keeps running until an admin approves the draft.</div>';
    var o = openVersion();
    if (o && o.id !== v.id) return '<div class="nim-msg info">v' + esc(v.version) + ' is ' + esc((STATE[v.state] || [0, v.state])[1]) + '. v' + esc(o.version) + ' is open as ' + (o.state === 'draft' ? 'a Draft' : 'awaiting approval') + ': <a class="nim-link" href="intune_imaging_sequence.do?id=' + encodeURIComponent(seq.id) + '&amp;version=' + encodeURIComponent(o.id) + '">open v' + esc(o.version) + '</a> to change the steps.</div>';
    return '<div class="nim-msg info">v' + esc(v.version) + ' is ' + esc((STATE[v.state] || [0, v.state])[1]) + '. ' +
      (v.state === 'approved' ? 'It is not the current version, so it stays as it is. Use New version to start a draft from it.' : v.state === 'awaiting_approval' ? 'It is waiting for an admin. Move it back to Draft to change it.' : 'Use New version to start a draft from it.') + '</div>';
  }
  function render() {
    header();
    $('tbBody').innerHTML = ctlBlock() + roNote() + glance() + proofBanner() + '<div class="tb-main' + (ED ? ' editing' : '') + '"><div>' + stepList() + '</div><div class="tb-side" id="tbSide">' + right() + '</div></div><div class="tb-bar" id="tbBar"></div>';
    // What the Sequence tab shows now, and the saved values behind it (readSequence compares with these).
    PANE0 = !ED && $('vRelease') ? { read: paneRead(), was: { release: release, notes: notes, vars: copy(vars) } } : null;
    bar();
    if (ED) refreshErr();
  }
  function flash(id) { var r = document.querySelector('.tb-row[data-id="' + id + '"]'); if (r) { r.classList.remove('flash'); void r.offsetWidth; r.classList.add('flash'); try { r.scrollIntoView({ block: 'nearest' }); } catch (e) { /* older browsers */ } } }

  // ---------- reading the forms back ----------
  // The open step form into ED.s. target: the field that changed; a JSON box is read only when it is the one typed in.
  function readEd(target) {
    if (!ED || !canChange()) return;
    var s = ED.s, host = $('tbEd');
    if (!host) return;
    if (!s.params) s.params = {};
    var jt = target && target.getAttribute ? target.getAttribute('data-json') : null;
    if (jt === 'params') { try { s.params = JSON.parse(target.value || '{}') || {}; ED.jsonBad = ''; if (s.type === 'bios-settings') ED.bios = biosFrom(s.params); } catch (e) { ED.jsonBad = 'The JSON is not valid yet.'; } return; }
    if (jt === 'when') { try { var w = target.value.trim() ? JSON.parse(target.value) : null; if (w) s.when = w; else delete s.when; ED.whenBad = ''; } catch (e) { ED.whenBad = 'The condition JSON is not valid yet.'; } return; }
    if ($('tbName')) s.name = $('tbName').value;
    var tw = $('tbTitleW'), dw = $('tbDetailW');
    if (tw) { if (tw.value.trim()) s.title = tw.value; else delete s.title; }
    if (dw) { if (dw.value.trim()) s.detail = dw.value; else delete s.detail; }
    var fo = host.querySelector('[data-fail]:checked');
    if (fo) s.continueOnError = fo.getAttribute('data-fail') === 'true';
    Array.prototype.forEach.call(host.querySelectorAll('[data-pf]'), function (el) {
      var k = el.getAttribute('data-pf'), kind = el.getAttribute('data-kind');
      if (kind === 'json') return;
      // A setting never set on the step stays unset while its field still shows what the form drew (the usual answer), so an
      // untouched step saves exactly as it was.
      if (kind !== 'cv' && kind !== 'account' && getPath(s.params, k) === undefined && untouched(el)) return;
      if (kind === 'rcbool') { if (el.checked) s.params[k] = el.value === 'true'; return; }
      if (kind === 'content') { if (el.value === '__keep') return; if (el.value) s.params[k] = { content: el.value }; else delete s.params[k]; return; }
      if (kind === 'account') { var typed = el.value.trim(), av = el.getAttribute('data-var'); if (av && typed === el.getAttribute('data-orig')) return; s.params.account = typed; return; }
      if (kind === 'cv') {
        var cvv = el.type === 'checkbox' ? el.checked : el.getAttribute('data-num') ? (el.value === '' ? '' : Number(el.value)) : el.value.trim();
        // An answer never set on the step stays unset while it still shows the question's usual answer.
        if ((!s.params.values || s.params.values[k] === undefined) && untouched(el)) return;
        if (!s.params.values) s.params.values = {};
        if (cvv === '' || cvv === undefined) delete s.params.values[k]; else s.params.values[k] = cvv;
        return;
      }
      setPath(s.params, k, kind === 'bool' ? el.checked : kind === 'number' ? (el.value === '' ? undefined : Number(el.value)) : kind === 'list' ? el.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean) : el.value.trim());
    });
    if (s.type === 'dashboard') {
      // (79) The picks, in the order they were picked. The step's own copies go once anything is picked from the list.
      var dpk = host.querySelectorAll('[data-dpick]'), had = Array.isArray(s.params.dashboardIds) ? s.params.dashboardIds : [], on = [];
      Array.prototype.forEach.call(dpk, function (el) { if (el.checked) on.push(el.getAttribute('data-dpick')); });
      if (dpk.length && (on.length || had.length)) {
        s.params.dashboardIds = had.filter(function (x) { return on.indexOf(x) > -1; }).concat(on.filter(function (x) { return had.indexOf(x) < 0; }));
        delete s.params.dashboards;
      }
      if (s.params.domain === '') delete s.params.domain;
    }
    // The older startBeforeLogon follows the first sign-in answer, only once someone changes that answer.
    var fsEl = host.querySelector('[data-pf="firstSignIn"]');
    if (s.type === 'secure-client' && s.params.firstSignIn && fsEl && !untouched(fsEl)) s.params.startBeforeLogon = s.params.firstSignIn === 'off' ? 'off' : 'first-sign-in';
    var pmEl = host.querySelector('[data-proof="mode"]');
    if (s.type === 'intune-app' && pmEl) {
      var pv = function (n) { var x = host.querySelector('[data-proof="' + n + '"]'); return x ? x.value.trim() : ''; };
      MODE[s.id + ':proof'] = pmEl.value;
      if (pmEl.value === 'file') s.params.check = { file: pv('file') };
      else if (pmEl.value === 'registry') { var rgv = { key: pv('key'), name: pv('name') }; if (pv('value') !== '') rgv.value = pv('value'); s.params.check = { registry: rgv }; }
      else delete s.params.check;
    }
    // Background is kept only when on; its wait goes with it.
    if (s.type === 'intune-app' && s.params.background !== true) { delete s.params.background; delete s.params.waitMinutes; }
    if (s.type === 'office-install') {
      var omEl = host.querySelector('[data-office="mode"]'), oxEl = host.querySelector('[data-office="xml"]');
      if (omEl) MODE[s.id + ':office'] = omEl.value;
      if (oxEl) { if (oxEl.value.replace(/\s+/g, '')) s.params.config = { content: oxEl.value.replace(/^\s+|\s+$/g, '') }; else delete s.params.config; }
    }
    if (ED.cond) { var bw = buildCond(ED.cond); if (bw) s.when = bw; else delete s.when; }
    if (ED.bios) biosTo();
    var jb = host.querySelector('[data-json="params"]');
    if (jb && jb !== target) jb.value = JSON.stringify(s.params || {}, null, 2);
  }
  // A field still as the form drew it: nobody has changed it since the last draw.
  function untouched(el) {
    if (el.type === 'checkbox' || el.type === 'radio') return el.checked === el.defaultChecked;
    if (el.tagName === 'SELECT') {
      var o = el.options, any = false, i;
      for (i = 0; i < o.length; i++) if (o[i].defaultSelected) any = true;
      if (!any) return el.selectedIndex <= 0;
      for (i = 0; i < o.length; i++) if (o[i].selected !== o[i].defaultSelected) return false;
      return true;
    }
    return el.value === el.defaultValue;
  }
  function errKey(el) {
    if (el.id === 'tbName') return 'edName';
    if (el.id === 'tbTitleW') return 'edTitle';
    if (el.getAttribute('data-wpath') !== null) return 'r' + el.getAttribute('data-wpath') + 'v';
    var r = el.getAttribute('data-reg'), c = el.getAttribute('data-cond'), b = el.getAttribute('data-bios');
    if (r) { var p = r.split('.'); return 'r' + p[0] + ({ hive: 'h', path: 'p', name: 'n', value: 'v', type: 't' }[p[1]] || ''); }
    if (c) return 'cv' + c.split('.')[0];
    if (b) { var q = b.split('.'); return 'b' + ED.biosM + q[0] + (q[1] === '1' ? 'v' : 'k'); }
    if (el.getAttribute('data-dpick')) return 'dash';
    if (el.getAttribute('data-proof')) return 'proof';
    if (el.getAttribute('data-office')) return 'config';
    return el.getAttribute('data-pf') || '';
  }
  function bindReg(el) {
    var parts = el.getAttribute('data-reg').split('.'), v = ED.s.params.values[parseInt(parts[0], 10)], f = parts[1];
    if (!v) return;
    if (f === 'hive' || f === 'path') {
      var sk = splitKey(v.key), hive = f === 'hive' ? el.value : (sk.hive || 'HKLM\\SOFTWARE'), path = f === 'path' ? el.value.replace(/^\\+/, '') : sk.path;
      v.key = hive + (path ? '\\' + path : '');
    } else if (f === 'note') { if (el.value.trim()) v.note = el.value.trim(); else delete v.note; } else v[f] = el.value;
  }
  function bindCond(el) {
    var parts = el.getAttribute('data-cond').split('.'), r = ED.cond.rows[parseInt(parts[0], 10)], f = parts[1], fd;
    if (!r) return;
    if (f === 'v') {
      if (el.value === '__other') { r.v = ''; r.t = 'equals'; r.x = ''; }
      else { r.v = el.value; fd = FACT[r.v]; r.t = TESTS_BY[fd.k][0][0]; r.x = fd.k === 'enum' ? [] : fd.k === 'flag' ? true : ''; }
    } else if (f === 't') {
      var was = r.t;
      r.t = el.value; fd = FACT[r.v];
      if (fd && fd.k === 'enum') r.x = r.t === 'in' ? [] : fd.o[0][0];
      else if (r.t === 'exists') r.x = true;
      else if (was === 'exists' || Array.isArray(r.x)) r.x = '';
    } else if (f === 'n') r.v = el.value.trim();
    else r.x = el.value;
  }
  function bindBios(el) {
    var parts = el.getAttribute('data-bios').split('.'), b = ED.bios[ED.biosM], i = parseInt(parts[0], 10), j = parseInt(parts[1], 10);
    if (!b.rows[i]) return;
    b.rows[i][j] = el.value;
    if (j === 0) { var kn = (ED.biosM === 'lenovo' ? LENOVO_SET : DELL_SET)[el.value]; b.rows[i][1] = kn ? kn[1][0] : ''; }
  }
  function addApp() {
    var el = $('tbAppAdd'), v = el ? el.value.trim() : '', list = ED.s.params.packages || (ED.s.params.packages = []);
    if (!v) ED.addMsg = 'Type an app name first.';
    else if (!/^[A-Za-z0-9][A-Za-z0-9._*-]*$/.test(v)) ED.addMsg = 'App names have no spaces, like Microsoft.BingNews. A * matches many, like Microsoft.Xbox*.';
    else if (list.indexOf(v) >= 0) ED.addMsg = 'That app is already in the list.';
    else { list.push(v); ED.addMsg = ''; ED.dirty = true; renderEd(); var a = $('tbAppAdd'); if (a) a.focus(); return; }
    renderEd();
  }
  function readSequence() {
    if (!$('sqName')) return;
    var next = { name: $('sqName').value.trim() || seq.name, description: $('sqDesc').value.trim(), finish: $('sqFinish').value,
      minutes: $('sqMinutes').value ? parseInt($('sqMinutes').value, 10) : null, lab: $('sqLab').checked, order: parseInt($('sqOrder').value, 10) || 100 };
    // Ready to use and Shown on the device menu save at once from the header switches (setFlag), so they are not read here.
    ['name', 'description', 'finish', 'minutes', 'lab', 'order'].forEach(function (k) { if (!same(seq[k], next[k])) { seq[k] = next[k]; seqDirty = true; } });
    // The version's fields change (and an approved version starts a new draft) only when someone edited them since the tab was
    // drawn: compared with what the tab read back then (PANE0), never with the saved values, because a variable saved as the text
    // "true" reads back as true. Turning a sequence Active, onto the Device Menu, or renaming it is a sequence setting only.
    if (canChange() && PANE0) {
      var cur = paneRead();
      ['release', 'notes', 'vars'].forEach(function (k) {
        var edited = !same(cur[k], PANE0.read[k]);
        if (edited) dirty = true;
        var v = edited ? cur[k] : PANE0.was[k];
        if (k === 'release') release = v; else if (k === 'notes') notes = v; else vars = v;
      });
    }
  }
  // The version fields as the Sequence tab shows them, read back the way a save takes them.
  function paneRead() {
    var nv = {};
    Array.prototype.forEach.call(document.querySelectorAll('[data-var]'), function (r) {
      var k = r.querySelector('[data-vk="k"]').value.trim(), v = r.querySelector('[data-vk="v"]').value;
      if (!k) return;
      nv[k] = /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : /^(true|false)$/i.test(v) ? /^true$/i.test(v) : v;
    });
    // The recovery loader pair lives in its own lab section: set only when turned on or filled in.
    var rl = $('sqRecov'), bl = $('sqBootLink'), he = $('sqHttpEntry');
    if (rl) { if (rl.checked) nv.NimbusRecoveryLoader = true; else delete nv.NimbusRecoveryLoader; } else if (vars.NimbusRecoveryLoader !== undefined) nv.NimbusRecoveryLoader = vars.NimbusRecoveryLoader;
    if (bl) { if (bl.value.trim()) nv.NimbusBootLink = bl.value.trim(); else delete nv.NimbusBootLink; } else if (vars.NimbusBootLink !== undefined) nv.NimbusBootLink = vars.NimbusBootLink;
    if (he) { if (he.checked) nv.NimbusHttpBootEntry = true; else delete nv.NimbusHttpBootEntry; } else if (vars.NimbusHttpBootEntry !== undefined) nv.NimbusHttpBootEntry = vars.NimbusHttpBootEntry;
    return { release: $('vRelease').value, notes: $('vNotes').value.trim(), vars: nv };
  }
  function readAll() { if (!ED && tab === 'sequence') readSequence(); }

  // ---------- saving ----------
  // Step changes save by themselves (persist). Saving an approved current version makes the next version first, a Draft copied
  // from it, and the change lands there. A change made while a save runs waits (again) and goes in the next save.
  var MSG = '', again = false, notes0 = '';
  function persist(msg) { MSG = msg || ''; dirty = true; if (busy) { again = true; bar(); return; } save(); }
  function payloadSteps() { return steps.filter(function (s) { return !(ED && ED.fresh && s.id === ED.id); }); }
  function fail(msg) { note('err', msg); toast(msg, true); bar(); }
  function save(then) {
    readAll();
    if (busy) { again = true; return; }
    if (!dirty && !seqDirty) { if (then) then(); return; }
    if (dirty && !editable() && !canDraft()) { fail(frozenWhy()); return; }
    busy = true; again = false; bar();
    var from = M.version ? M.version.version : 0, drafted = 0, wasD = dirty, wasS = seqDirty;
    var start = dirty && !editable() ? api('POST', '/sequences/' + encodeURIComponent(seq.id) + '/versions', { from: M.version.id }).then(function (r) {
      if (r.status !== 201 || !r.json || !r.json.id) return r.error || 'The new draft version could not be made.';
      drafted = r.json.version;
      M.version = { id: r.json.id, version: r.json.version, state: 'draft', steps: [], variables: {}, notes: '' };
      M.versions.unshift({ id: r.json.id, version: r.json.version, state: 'draft' });
      notes0 = notes;
      return '';
    }) : Promise.resolve('');
    start.then(function (bad) {
      if (bad) { busy = false; fail(bad); return; }
      var jobs = [], i = 0;
      if (seqDirty) jobs.push(function () { return api('POST', '/sequences/' + encodeURIComponent(seq.id), seq); });
      if (dirty) jobs.push(function () { var b = { steps: payloadSteps(), variables: vars, windowsRelease: release }; if (notes !== notes0) b.notes = notes; return api('POST', '/versions/' + encodeURIComponent(M.version.id), b); });
      dirty = false; seqDirty = false;
      (function next(prev) {
        if (prev && prev.status >= 300) { busy = false; dirty = dirty || wasD; seqDirty = seqDirty || wasS; MSG = ''; fail(prev.error || 'Not saved.'); if (drafted) load(M.version.id, true); return; }
        if (i < jobs.length) { jobs[i++]().then(next); return; }
        var m = (MSG ? MSG + ' ' : '') + (drafted ? 'Saved as draft v' + drafted + '; v' + from + ' keeps running until an admin approves it.' : 'Saved.');
        MSG = '';
        toast(m);
        if (then) { busy = false; then(); return; }
        load(M.version.id, true);
      })(null);
    });
  }
  function setState(state, confirmText) {
    if (ED && ED.dirty) { ED.ask = 'discard'; ED.next = null; renderEd(); toast('Save or discard the open step first.'); return; }
    if (confirmText && !nimConfirm(function () { setState(state); }, confirmText)) return;
    var go = function () {
      busy = true;
      api('POST', '/versions/' + encodeURIComponent(M.version.id) + '/state', { state: state }).then(function (r) {
        busy = false;
        if (r.status !== 200) { fail(r.error || 'That did not work.'); return; }
        note('ok', state === 'approved' ? 'Approved. This version is now what the device menu, claims and assignments run.' : state === 'awaiting_approval' ? 'Submitted. A Nimbus admin approves it from this page.' : 'Moved back to Draft.');
        if (ED) dropFresh();
        ED = null;
        load(M.version.id);
      });
    };
    if (dirty || seqDirty) save(go); else go();
  }

  // ---------- step actions ----------
  function finalize(s) {
    if (!s.title) delete s.title;
    if (!s.detail) delete s.detail;
    if (!s.when || (Array.isArray(s.when) && !s.when.length)) delete s.when;
    if (s.type === 'registry') (s.params.values || []).forEach(function (v) { if ((v.type === 'DWord' || v.type === 'QWord') && /^\d+$/.test(String(v.value))) v.value = Number(v.value); });
    if (s.type === 'local-admin' && s.params.account) s.params.account = String(s.params.account).trim();
    s.name = String(s.name || '').trim();
    return s;
  }
  function saveEd() {
    readEd();
    var E = validate(ED.s, ED.cond), keys = Object.keys(E);
    if (keys.length) {
      ED.tried = true;
      if (ED.s.type === 'registry') { var rk = keys.filter(function (x) { return /^r\d+[hpnv]$/.test(x); })[0]; if (rk) ED.regOpen = parseInt(rk.slice(1, -1), 10); }
      // A problem under Advanced opens it, so nobody is told to fix something they cannot see.
      if (keys.some(function (k) { return /^r\d+[hp]$/.test(k); })) ED.adv = true;
      renderEd();
      var host = $('tbEd'), first = host ? host.querySelector('[data-err]:not([style*="none"])') : null, dd = first && first.closest ? first.closest('details') : null;
      if (dd && !dd.open) { dd.open = true; if (dd.getAttribute('data-adv')) ED.adv = true; }
      if (first) { var f = first.parentNode.querySelector('input,select,textarea'); if (f) f.focus(); else first.scrollIntoView({ block: 'center' }); }
      return;
    }
    var s = finalize(copy(ED.s)), i = idxOf(ED.id), fresh = ED.fresh;
    if (i < 0) steps.splice(Math.min(ED.pos < 0 ? steps.length : ED.pos, steps.length), 0, s); else steps[i] = s;
    ED = null;
    render();
    flash(s.id);
    persist((fresh ? 'Added "' : 'Saved "') + s.name + '".');
  }
  function toggleStep(id) {
    if (!canChange()) { toast(frozenWhy()); return; }
    var s = stepById(id), t;
    if (!s) return;
    t = TYPES[s.type] || {};
    if (s.disabled && PLANNED[s.type]) { toast(PLANNED[s.type], true); return; }
    if (isAnchor(s) && !s.disabled) return;
    if (s.disabled) delete s.disabled; else s.disabled = true;
    if (ED && ED.id === id) { if (s.disabled) ED.s.disabled = true; else delete ED.s.disabled; }
    render();
    var b = document.querySelector('.nm-sw[data-id="' + id + '"]');
    if (b) b.focus();
    if (ED && ED.fresh && ED.id === id) return;
    persist(s.disabled ? (t.join ? '"' + s.name + '" is off. Devices would finish without joining; only lab sequences may do that.' : '"' + s.name + '" is off. It never reaches a device.') : '"' + s.name + '" is on.');
  }
  function moveBy(id, dir) {
    var i = idxOf(id), s = steps[i], lane = laneOf(s), list = steps.filter(function (x) { return x.id !== id; }), k = i + dir;
    while (k >= 0 && k <= list.length && !allowedLane(lane, k, list)) k += dir;
    if (k < 0 || k > list.length) { toast('"' + s.name + '" cannot move further. ' + WHY[lane]); return; }
    var ch = placeAt(s, k, list);
    render();
    var g = document.querySelector('.tb-grip[data-grip="' + id + '"]');
    if (g) g.focus();
    persist('Moved "' + s.name + '" to step ' + (k + 1) + (ch ? '. It now runs ' + (phaseOf(s) === 'firstboot' ? 'at first boot' : 'in the boot image') : '') + '.');
  }
  // Drag to reorder: the row follows the pointer and a line shows where it lands, red where the step cannot go.
  var DRAG = null;
  function dragDown(ev) {
    var g = ev.target.closest ? ev.target.closest('.tb-grip') : null;
    if (!g || g.disabled || ev.button > 0 || !canChange()) return;
    ev.preventDefault();
    var id = g.getAttribute('data-grip'), line = document.createElement('div'), hint = document.createElement('div');
    line.className = 'tb-dropline'; hint.className = 'tb-drophint'; line.hidden = true; hint.hidden = true;
    document.body.appendChild(line); document.body.appendChild(hint);
    DRAG = { id: id, i: idxOf(id), k: idxOf(id), ok: true, moved: false, y0: ev.clientY, row: g.closest('.tb-row'), list: steps.filter(function (s) { return s.id !== id; }), line: line, hint: hint };
    try { g.setPointerCapture(ev.pointerId); } catch (e) { /* older browsers */ }
    DRAG.row.classList.add('dragging');
  }
  function dragMove(ev) {
    if (!DRAG) return;
    var dy = ev.clientY - DRAG.y0;
    if (Math.abs(dy) > 4) DRAG.moved = true;
    if (!DRAG.moved) return;
    DRAG.row.style.transform = 'translateY(' + dy + 'px)';
    var rows = Array.prototype.filter.call(document.querySelectorAll('.tb-row'), function (r) { return r !== DRAG.row; }), k = rows.length, y = null, j;
    for (j = 0; j < rows.length; j++) { var rc = rows[j].getBoundingClientRect(); if (ev.clientY < rc.top + rc.height / 2) { k = j; y = rc.top; break; } }
    if (y === null && rows.length) y = rows[rows.length - 1].getBoundingClientRect().bottom;
    var s = steps[DRAG.i], lane = laneOf(s), ok = allowedLane(lane, k, DRAG.list), col = $('tbList').getBoundingClientRect();
    DRAG.k = k; DRAG.ok = ok;
    DRAG.line.style.top = (y - 1.5) + 'px'; DRAG.line.style.left = (col.left + 8) + 'px'; DRAG.line.style.width = (col.width - 16) + 'px';
    DRAG.line.className = 'tb-dropline' + (ok ? '' : ' bad'); DRAG.line.hidden = false;
    var tmp = DRAG.list.slice(), probe = copy(s);
    if (phaseAt(k, DRAG.list) === 'firstboot') probe.phase = 'firstboot'; else delete probe.phase;
    tmp.splice(k, 0, probe);
    DRAG.hint.textContent = !ok ? 'Not here. ' + WHY[lane] : k === DRAG.i ? 'Same place' : 'Moves to ' + bandName(bandOf(k, tmp)) + ', step ' + (k + 1);
    DRAG.hint.className = 'tb-drophint' + (ok ? '' : ' bad'); DRAG.hint.hidden = false;
    DRAG.hint.style.top = Math.min(window.innerHeight - 50, ev.clientY + 16) + 'px'; DRAG.hint.style.left = Math.max(8, Math.min(window.innerWidth - 350, col.left + 56)) + 'px';
    if (ev.clientY < 70) window.scrollBy(0, -14); else if (ev.clientY > window.innerHeight - 90) window.scrollBy(0, 14);
  }
  function dragEnd() {
    if (!DRAG) return;
    var d = DRAG;
    DRAG = null;
    d.line.parentNode.removeChild(d.line); d.hint.parentNode.removeChild(d.hint); d.row.style.transform = ''; d.row.classList.remove('dragging');
    if (!d.moved) return;
    var s = steps[d.i];
    if (!d.ok) { toast('"' + s.name + '" cannot go there. ' + WHY[laneOf(s)]); render(); return; }
    if (d.k === d.i) return;
    var ch = placeAt(s, d.k, d.list);
    render();
    flash(s.id);
    var i = idxOf(s.id), prev = steps[i - 1];
    persist('Moved "' + s.name + '"' + (prev ? ' after ' + prev.name : ' to the top') + (ch ? '. It now runs ' + (phaseOf(s) === 'firstboot' ? 'at first boot' : 'in the boot image') : '') + '.');
  }

  // ---------- events ----------
  function onClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.id === 'tbDlg') { closeDlg(); return; }
    var b = t.closest('[data-act],[data-tab],[data-varadd],[data-vardel],#tbSave');
    if (!b) return;
    if (b.tagName === 'A') e.preventDefault();
    if (b.id === 'tbSave') { save(); return; }
    if (b.getAttribute('data-tab')) { readAll(); tab = b.getAttribute('data-tab'); render(); return; }
    if (b.getAttribute('data-varadd')) { readSequence(); var vn = 'NewVariable', vk = 1; while (vars[vn + (vk > 1 ? vk : '')] !== undefined) vk++; vars[vn + (vk > 1 ? vk : '')] = ''; mark(); render(); return; }
    if (b.getAttribute('data-vardel')) { readSequence(); delete vars[b.getAttribute('data-vardel')]; mark(); render(); return; }
    if (b.getAttribute('aria-disabled') === 'true') { var c0 = catFind(b.getAttribute('data-key')); toast(!canChange() ? frozenWhy() : c0 && REPT[c0.type] ? 'This step runs only in a repair sequence. Create one on the task sequence list and pick Enrollment Repair.' : c0 && PLANNED[c0.type] ? PLANNED[c0.type] : 'The Step library has no steps yet. Add one under Content Library, Step library.'); return; }
    var a = b.getAttribute('data-act'), id = b.getAttribute('data-id'), i = parseInt(b.getAttribute('data-i'), 10), p = ED ? ED.s.params : null, r;
    var ed = function () { ED.dirty = true; readEd(); renderEd(); };
    switch (a) {
      case 'open': openStep(id); return;
      case 'tog': toggleStep(id); return;
      case 'add': openCatalog(b.getAttribute('data-band')); return;
      case 'compare': openCompare(); return;
      case 'resetall': openResetAll(); return;
      case 'dlgclose': closeDlg(); return;
      case 'seqflag': setFlag(b.getAttribute('data-k')); return;
      case 'goal': { var gk = b.getAttribute('data-k'); if (gk === 'win') { goWin(); return; } CATVIEW = gk; drawCat(); return; }
      case 'catback': CATVIEW = 'goals'; CATQ = ''; drawCat(); return;
      case 'catall': CATVIEW = 'all'; CATQ = ''; drawCat(); return;
      case 'catadd': {
        var ck = b.getAttribute('data-key');
        if (/^win:/.test(ck)) { goWin(ck.slice(4)); return; }
        var ce = catFind(ck);
        if (ce && ce.type === 'registry') { goWin(); return; }
        if (ce) insertEntry(ce);
        return;
      }
      case 'catopen': { var co = catFind(b.getAttribute('data-key')), cs = co ? steps.filter(function (x) { return x.type === co.type; })[0] : null; closeDlg(); if (cs) openStep(cs.id); return; }
      case 'cmpopen': closeDlg(); openStep(id); return;
      case 'cmpreset': if (resetStep(id)) { if (ED && ED.id === id) initEd(stepById(id)); render(); persist('"' + stepById(id).name + '" is back to the company default.'); } openCompare(); return;
      case 'cmpput': case 'putback': { var pb = putBack(id); if (pb) { render(); flash(pb.id); persist('"' + pb.name + '" is back, with the company default settings.'); } if (a === 'cmpput') openCompare(); return; }
      case 'resetallyes': if (ED) dropFresh(); ED = null; steps = tpl().map(function (x) { return copy(x); }); closeDlg(); render(); persist('The sequence is back to the company default.'); return;
      case 'discardall': nimConfirm(function () { dirty = false; seqDirty = false; again = false; if (ED) dropFresh(); ED = null; load(M.version.id); }, 'Discard the unsaved changes?', { ok: 'Discard', danger: true }); return;
      case 'submit': setState('awaiting_approval'); return;
      case 'draft': setState('draft'); return;
      case 'approve': setState('approved', 'Approve v' + M.version.version + '? It becomes the version every device runs for "' + seq.name + '".'); return;
      case 'uptodate': { readAll(); var u = upToDate(steps, vars); steps = u.steps; vars = u.vars; if (ED) dropFresh(); ED = null; tab = 'changes'; render(); persist('Brought up to date: ' + u.text + ' Steps that are not ready yet came in turned off.'); return; }
      case 'rename': case 'toseq': {
        if (ED) closeEd();
        if (ED) return;
        tab = 'sequence'; render();
        var nm = $(a === 'rename' ? 'sqName' : 'vRelease');
        if (nm) { nm.scrollIntoView({ behavior: 'smooth', block: 'center' }); nm.focus(); if (a === 'rename') nm.select(); }
        return;
      }
      case 'brandnew': case 'brandopen': {
        // After the version loads: open the Lock screen and wallpaper step and bring the pictures into view.
        var openBrand = function (vid) { AFTER = function () { var bi = brandIndex(); if (bi >= 0) openStep(steps[bi].id); var c = document.querySelector('.tb-brand'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; load(vid); };
        if (a === 'brandopen') { openBrand(b.getAttribute('data-v')); return; }
        b.disabled = true;
        api('POST', '/sequences/' + encodeURIComponent(seq.id) + '/versions', { from: M.version.id }).then(function (rr) {
          b.disabled = false;
          if (rr.status !== 201) { fail(rr.error || 'No new version.'); return; }
          note('ok', 'v' + rr.json.version + ' is a draft copy of v' + M.version.version + '. Upload the new pictures, then Submit for Approval.');
          openBrand(rr.json.id);
        });
        return;
      }
      case 'newversion':
        api('POST', '/sequences/' + encodeURIComponent(seq.id) + '/versions', { from: M.version.id }).then(function (rr) {
          if (rr.status !== 201) { fail(rr.error || 'No new version.'); return; }
          note('ok', 'v' + rr.json.version + ' is a Draft copy. Change it, then submit it.');
          load(rr.json.id);
        });
        return;
    }
    if (!ED) return;
    switch (a) {
      case 'edclose': closeEd(); return;
      case 'edcancel': ED.dirty = false; closeEd(true); return;
      case 'edsave': saveEd(); return;
      case 'removeask': ED.ask = 'remove'; renderEd(); return;
      case 'askno': case 'resetno': ED.ask = null; ED.next = null; renderEd(); return;
      case 'resetask': ED.ask = 'reset'; renderEd(); return;
      case 'removeyes': {
        var rn = ED.s.name, wasFresh = ED.fresh, inDef = !!defMatch().by[ED.id], ri = idxOf(ED.id);
        if (ri >= 0) steps.splice(ri, 1);
        ED = null; render();
        if (wasFresh) toast('"' + rn + '" was not added.'); else persist('Removed "' + rn + '".' + (inDef ? ' It is still in the company default, so you can put it back.' : ''));
        return;
      }
      case 'discardyes': { var nx = ED.next; ED.dirty = false; dropFresh(); ED = null; if (nx && stepById(nx)) openStep(nx); else render(); return; }
      case 'resetyes': {
        var dd = defMatch().by[ED.id];
        if (!dd) return;
        if (ED.fresh) { var keep = ED; initEd(fromDefault(dd, ED.s), true); ED.pos = keep.pos; ED.dirty = true; steps[idxOf(ED.id)] = copy(ED.s); renderEd(); return; }
        resetStep(ED.id); initEd(stepById(ED.id)); render(); flash(ED.id);
        persist('"' + ED.s.name + '" is back to the company default.');
        return;
      }
      case 'dup': {
        var src = stepById(ED.id);
        if (!src || ED.dirty) { toast('Save or discard the changes to this step first.'); return; }
        var c2 = copy(src); c2.id = newId(); c2.name = (src.name + ' (copy)').slice(0, 100);
        steps.splice(idxOf(src.id) + 1, 0, c2);
        ED = null; persist('Added "' + c2.name + '" right after "' + src.name + '".'); openStep(c2.id);
        return;
      }
      case 'condmode': ED.cond.mode = b.getAttribute('data-v'); if (ED.cond.mode !== 'always' && !ED.cond.rows.length) ED.cond.rows.push({ v: 'Vendor', t: 'in', x: [] }); ed(); return;
      case 'condadd': { var used = ED.cond.rows.map(function (x) { return x.v; }), nf = FACTS.filter(function (x) { return used.indexOf(x.v) < 0; })[0] || FACTS[0]; ED.cond.rows.push({ v: nf.v, t: TESTS_BY[nf.k][0][0], x: nf.k === 'enum' ? [] : nf.k === 'flag' ? true : '' }); ed(); return; }
      case 'condx': ED.cond.rows.splice(i, 1); if (!ED.cond.rows.length) ED.cond.mode = 'always'; ed(); return;
      case 'condchip': { r = ED.cond.rows[i]; var cv = b.getAttribute('data-v'); r.x = Array.isArray(r.x) ? r.x : []; var at = r.x.indexOf(cv); if (at >= 0) r.x.splice(at, 1); else r.x.push(cv); ED.touched['cv' + i] = 1; ed(); return; }
      case 'condflag': ED.cond.rows[i].x = b.getAttribute('data-v') === 'true'; ed(); return;
      case 'condsimple': ED.cond = { mode: 'always', rows: [] }; delete ED.s.when; ED.whenBad = ''; ed(); return;
      case 'biosm': ED.biosM = b.getAttribute('data-v'); renderEd(); return;
      case 'biosadd': { var bb = ED.bios[ED.biosM], kn = ED.biosM === 'lenovo' ? LENOVO_SET : DELL_SET, nk = Object.keys(kn).filter(function (x) { return !bb.rows.some(function (y) { return y[0] === x; }); })[0]; bb.rows.push([nk || '', nk ? kn[nk][1][0] : '']); ed(); return; }
      case 'biosx': ED.bios[ED.biosM].rows.splice(i, 1); ed(); return;
      case 'regopen': ED.regOpen = ED.regOpen === i ? -1 : i; renderEd(); return;
      case 'regx': readEd(); p = ED.s.params; p.values.splice(i, 1); if (ED.regOpen === i) ED.regOpen = -1; else if (ED.regOpen > i) ED.regOpen--; wName(); ED.dirty = true; renderEd(); return;
      case 'regedit': ED.adv = true; ED.regOpen = i; renderEd(); { var re0 = $('tbR' + i + 'p'); if (re0) { re0.scrollIntoView({ block: 'center' }); re0.focus(); } } return;
      case 'regadd': case 'regown': { readEd(); p = ED.s.params; (p.values = p.values || []).push({ key: 'HKLM\\SOFTWARE', name: '', type: 'DWord', value: '' }); ED.regOpen = p.values.length - 1; ED.adv = true; ED.dirty = true; renderEd(); var rp = $('tbR' + ED.regOpen + 'p'); if (rp) { rp.scrollIntoView({ block: 'center' }); rp.focus(); } return; }
      // Change a Windows setting: pick or drop a setting from the list, pick a choice, or search and filter the list.
      case 'wpick': { readEd(); p = ED.s.params; var wv = WBY[b.getAttribute('data-w')], vals = p.values || (p.values = []), at = wv ? wIndex(vals, wv) : -1; if (!wv) return; if (at >= 0) vals.splice(at, 1); else wAdd(wv.id); wName(); ED.dirty = true; renderEd(); return; }
      case 'wch': { readEd(); var wcv = ED.s.params.values[i]; if (wcv) wcv.value = wcv.type === 'DWord' ? Number(b.getAttribute('data-v')) : b.getAttribute('data-v'); wName(); ED.dirty = true; renderEd(); return; }
      case 'wcat': ED.wcat = b.getAttribute('data-v'); ED.wall = false; renderEd(); return;
      case 'wall': ED.wall = true; renderEd(); { var wl = $('tbW_' + WSET[6].id); if (wl) wl.focus(); } return;
      case 'winsep': {
        if (ED.dirty) { ED.ask = 'discard'; ED.next = null; renderEd(); toast('Save or discard the changes to this step first.'); return; }
        var wb = bandOf(idxOf(ED.id), steps);
        closeEd(true); CATBAND = wb; goWin(null, true);
        return;
      }
      // Run a company script: pick the script; a new step is named after it until someone types a name.
      case 'spick': {
        var sv = b.getAttribute('data-v'), sf = null;
        if (sv === '__keep') return;
        readEd();
        ((LIB && LIB.files) || []).forEach(function (x) { if (x.id === sv) sf = x; });
        ED.s.params.script = { content: sv };
        if (!ED.named && sf) ED.s.name = ('Run ' + sf.name).slice(0, 100);
        ED.dirty = true; ED.touched.script = 1; renderEd();
        return;
      }
      // Which devices? Every device, only some, a quick pick or one rule button.
      case 'cevery': readEd(); ED.cond = { mode: 'always', rows: [] }; ED.dirty = true; readEd(); renderEd(); return;
      case 'csome': readEd(); if (!ED.cond || ED.cond.mode === 'always') ED.cond = { mode: 'all', rows: [] }; ED.dirty = true; readEd(); renderEd(); return;
      case 'cpre': {
        readEd();
        var pr = PRESETS.filter(function (x) { return x[0] === b.getAttribute('data-v'); })[0], cur0 = simpleOf(ED.cond);
        if (!pr) return;
        ED.cond = cur0 && ED.cond.mode !== 'always' && same(fillRules(pr[2]), cur0) ? { mode: 'always', rows: [] } : condFrom(fillRules(pr[2]), ED.cond);
        ED.dirty = true; readEd(); renderEd();
        return;
      }
      case 'crule': {
        readEd();
        var so = simpleOf(ED.cond), g = b.getAttribute('data-g'), gv = b.getAttribute('data-v');
        if (!so) return;
        if (g === 'mk' || g === 'kind') { var ix = so[g].indexOf(gv); if (ix >= 0) so[g].splice(ix, 1); else so[g].push(gv); }
        else so[g] = so[g] === gv ? '' : gv;
        ED.cond = condFrom(so, ED.cond.mode === 'always' ? { mode: 'all', rows: [] } : ED.cond);
        ED.touched.cond = 1; ED.dirty = true; readEd(); renderEd();
        return;
      }
      case 'chipx': p.packages.splice(i, 1); ed(); return;
      case 'chipadd': addApp(); return;
      case 'chipsug': (p.packages = p.packages || []).push(b.getAttribute('data-v')); ed(); return;
      case 'raw': ED.raw = !ED.raw; renderEd(); return;
      case 'example': exampleWallpapers(ED.s); ED.dirty = true; renderEd(); return;
      case 'suggest': ED.s.when = [{ 'var': 'NimbusOffice', equals: 'false' }]; ED.cond = parseCond(ED.s.when); ED.dirty = true; renderEd(); toast('The step now runs only when the device started away from the office. Save step to keep it.'); return;
    }
  }
  function inEd(el) { return !!(ED && el && el.closest && el.closest('#tbEd')); }
  function onChange(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.getAttribute('data-upimg') && t.files && t.files[0]) {
      var upf = t.files[0], upk = t.getAttribute('data-upimg'), upl = t.getAttribute('data-uplabel'), bs = t.getAttribute('data-brandstep');
      t.value = '';
      uploadImage(upk, upl, upf, bs !== null && steps[parseInt(bs, 10)] ? steps[parseInt(bs, 10)].id : null);
      return;
    }
    if (t.getAttribute('data-upfile') && t.files && t.files[0]) { var uf = t.files[0]; t.value = ''; readEd(); uploadFile(t.getAttribute('data-upfile'), '', uf, t.getAttribute('data-upkind')); return; }
    if (t.id === 'tbVersion' && t.value === 'history') { t.value = M.version ? M.version.id : ''; if (ED) closeEd(); if (ED) return; tab = 'history'; render(); return; }
    if (t.id === 'tbVersion') { if ((dirty || seqDirty || (ED && ED.dirty)) && !nimConfirm(t, 'Leave without saving? Your unsaved changes are lost.', { ok: 'Leave' })) { t.value = M.version.id; return; } window.location.href = window.nimHref('intune_imaging_sequence.do?id=' + encodeURIComponent(seq.id) + '&version=' + encodeURIComponent(t.value)); return; }
    if (inEd(t)) {
      if (!canChange()) return;
      var isText = /^(text|search|number|url)$/.test(t.type || '') || t.tagName === 'TEXTAREA';
      if (isText && !t.getAttribute('data-json') && !(t.getAttribute('data-cond') || '').match(/\.n$/)) return;
      ED.dirty = true;
      ED.touched[errKey(t)] = 1;
      if (t.getAttribute('data-reg')) bindReg(t);
      else if (t.getAttribute('data-cond')) bindCond(t);
      else if (t.getAttribute('data-bios')) bindBios(t);
      else if (t.getAttribute('data-bioson')) { var bo = ED.bios[t.getAttribute('data-bioson')]; bo.on = t.checked; if (bo.on && !bo.rows.length) bo.rows.push(['SecureBoot', ED.biosM === 'dell' ? 'Enabled' : 'Enable']); }
      else if (t.getAttribute('data-biosdef')) ED.bios[t.getAttribute('data-biosdef')].loadDefaults = t.checked;
      else if (t.getAttribute('data-biospw')) ED.bios[t.getAttribute('data-biospw')].passwordSecret = t.value;
      else if (t.getAttribute('data-bioscur')) ED.bios[t.getAttribute('data-bioscur')].currentPasswordSecret = t.value;
      readEd(t);
      renderEd();
      return;
    }
    if (t.closest && t.closest('.tb-pane')) { readSequence(); bar(); }
  }
  function onInput(e) {
    var t = e.target;
    if (!t) return;
    if (t.id === 'tbCatQ') { CATQ = t.value; var cr = $('tbCatRes'); if (cr) cr.innerHTML = catBody(); return; }
    if (inEd(t)) {
      if (!canChange()) return;
      if (t.id === 'tbAppAdd') { if (ED.addMsg) { ED.addMsg = ''; var am = document.querySelector('[data-err="appAdd"]'); if (am) am.style.display = 'none'; } return; }
      if (t.id === 'tbWq') { ED.wq = t.value; var wl = $('tbWList'); if (wl) wl.innerHTML = wList(); return; }
      if (t.type === 'file' || t.tagName === 'SELECT' || t.type === 'checkbox' || t.type === 'radio') return;
      ED.dirty = true;
      ED.touched[errKey(t)] = 1;
      if (t.id === 'tbName') ED.named = true;
      if (t.getAttribute('data-wpath') !== null) { var wpv = ED.s.params.values[parseInt(t.getAttribute('data-wpath'), 10)]; if (wpv) wpv.value = t.value; }
      else if (t.getAttribute('data-reg')) {
        bindReg(t);
        var tr = t.closest('tr'), row = tr ? tr.previousElementSibling : null, v = ED.s.params.values[parseInt(t.getAttribute('data-reg'), 10)];
        if (row && v) { var sk = splitKey(v.key), hs = HIVES.filter(function (h) { return h[0] === sk.hive; })[0], bt = row.querySelector('.tb-rowbtn b'), sm = row.querySelector('.tb-rowbtn small'), dt = row.querySelector('.tb-dat'); if (bt) bt.textContent = v.name || 'New value'; if (sm) sm.textContent = (hs ? hs[1].replace(/ \(.*/, '') : 'Pick where') + (sk.path ? ', ' + sk.path : ''); if (dt) dt.textContent = (v.type || '') + ' ' + v.value; }
      } else if (t.getAttribute('data-cond')) bindCond(t);
      else if (t.getAttribute('data-bios')) bindBios(t);
      readEd(t);
      live();
      return;
    }
    if (t.closest && t.closest('.tb-pane')) { readSequence(); bar(); }
  }
  function onKey(e) {
    var t = e.target;
    if (e.key === 'Escape') { if ($('tbDlg')) { closeDlg(); return; } if (ED && !document.getElementById('nimDlg')) { closeEd(); return; } }
    if (!t || !t.closest) return;
    var g = t.closest('.tb-grip');
    if (g && !g.disabled && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); moveBy(g.getAttribute('data-grip'), e.key === 'ArrowUp' ? -1 : 1); return; }
    if ((e.key === 'Enter' || e.key === ' ') && t.getAttribute('role') === 'button' && t.getAttribute('data-act')) { e.preventDefault(); t.click(); return; }
    if (e.key === 'Enter' && t.id === 'tbAppAdd') { e.preventDefault(); addApp(); }
  }

  function load(versionId, afterSave) {
    api('GET', '/sequences/' + encodeURIComponent(D.id) + (versionId ? '?version=' + encodeURIComponent(versionId) : '')).then(function (r) {
      if (r.status !== 200 || !r.json) { busy = false; note('err', r.error || 'The task sequence could not be loaded.'); if (!afterSave) $('tbBody').innerHTML = ''; return; }
      // A change made while this was loading stays on the page and goes in the next save.
      var keep = afterSave && again && (dirty || seqDirty);
      M = r.json;
      PLANNED = M.planned || {};
      if (!LIB) api('GET', '/content').then(function (c) { if (c.status === 200 && c.json) { LIB = c.json; render(); } });
      if (!keep) {
        seq = copy(M.sequence);
        steps = M.version ? copy(M.version.steps || []) : [];
        vars = M.version ? copy(M.version.variables || {}) : {};
        release = M.version ? M.version.windowsRelease || '' : '';
        notes = M.version ? M.version.notes || '' : '';
        dirty = false; seqDirty = false;
      }
      notes0 = M.version ? M.version.notes || '' : '';
      if (!afterSave) ED = null;
      if (ED && !stepById(ED.id)) { if (ED.fresh) steps.splice(Math.min(ED.pos < 0 ? steps.length : ED.pos, steps.length), 0, copy(ED.s)); else ED = null; }
      render();
      busy = false;
      if (again) { again = false; if (dirty || seqDirty) save(); else bar(); }
      if (AFTER) { var after = AFTER; AFTER = null; after(); }
    });
  }
  function init() {
    if (!D.api) { note('err', 'The Nimbus API is not on this instance yet.'); return; }
    if (!D.id) { note('info', 'Open a task sequence from the task sequence list.'); $('tbBody').innerHTML = '<a class="nim-link" href="intune_imaging_sequences.do">All task sequences</a>'; return; }
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onInput);
    document.addEventListener('keydown', onKey);
    // Advanced stays open or closed while the form redraws (toggle does not bubble, so it is caught on the way down).
    document.addEventListener('toggle', function (e) { var x = e.target; if (ED && x && x.getAttribute && x.getAttribute('data-adv')) ED.adv = !!x.open; }, true);
    document.addEventListener('pointerdown', dragDown);
    document.addEventListener('pointermove', dragMove);
    document.addEventListener('pointerup', dragEnd);
    document.addEventListener('pointercancel', dragEnd);
    // Files dropped on a picture or package box upload into the Content Library and are picked for the step.
    document.addEventListener('dragover', function (e) { var d = e.target.closest && e.target.closest('.tb-drop'); if (d && canChange()) { e.preventDefault(); d.classList.add('over'); } });
    document.addEventListener('dragleave', function (e) { var d = e.target.closest && e.target.closest('.tb-drop'); if (d) d.classList.remove('over'); });
    document.addEventListener('drop', function (e) {
      var d = e.target.closest && e.target.closest('.tb-drop');
      if (!d || !canChange()) return;
      e.preventDefault();
      d.classList.remove('over');
      var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0], inp = d.querySelector('[data-upimg]'), pin = d.querySelector('[data-upfile]');
      if (file && pin) { readEd(); uploadFile(pin.getAttribute('data-upfile'), '', file, pin.getAttribute('data-upkind')); return; }
      if (file && inp) { var bs = inp.getAttribute('data-brandstep'); uploadImage(inp.getAttribute('data-upimg'), inp.getAttribute('data-uplabel'), file, bs !== null && steps[parseInt(bs, 10)] ? steps[parseInt(bs, 10)].id : null); }
    });
    window.addEventListener('beforeunload', function (e) { if (dirty || seqDirty || (ED && ED.dirty)) { e.preventDefault(); e.returnValue = ''; } });
    load(D.version);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
