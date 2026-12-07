// The page styles kept out of the page markup (size limit), added where the page's own styles end; see nim_pages.js.
(function () {
  var R = ["@media (min-width:700px){#ovSub b{white-space:nowrap}}",".ov{container:ov/inline-size;--ov-line2:color-mix(in srgb,var(--border) 60%,transparent);--ov-faint:color-mix(in srgb,var(--text2) 80%,var(--card));\r\n  --ov-card2:color-mix(in srgb,var(--card) 60%,var(--bg));--ov-acc:var(--btn-pri-bg);--ov-bad:var(--fg-red);--ov-ok:var(--fg-green);--ov-warn:var(--fg-amber);--ov-wait:var(--fg-violet);--ov-info:var(--blue);\r\n  --ov-bad-bg:color-mix(in srgb,var(--fg-red) 10%,transparent);--ov-bad-line:color-mix(in srgb,var(--fg-red) 48%,transparent);--ov-bad-wash:color-mix(in srgb,var(--fg-red) 5%,transparent);\r\n  --ov-ok-bg:color-mix(in srgb,var(--fg-green) 10%,transparent);--ov-ok-line:color-mix(in srgb,var(--fg-green) 42%,transparent);\r\n  --ov-warn-bg:color-mix(in srgb,var(--fg-amber) 12%,transparent);--ov-warn-line:color-mix(in srgb,var(--fg-amber) 48%,transparent);\r\n  --ov-wait-bg:color-mix(in srgb,var(--fg-violet) 11%,transparent);--ov-wait-line:color-mix(in srgb,var(--fg-violet) 48%,transparent);\r\n  --ov-info-line:color-mix(in srgb,var(--blue) 42%,transparent);--ov-acc-line:color-mix(in srgb,var(--btn-pri-bg) 55%,transparent);--ov-acc-wash:color-mix(in srgb,var(--btn-pri-bg) 8%,transparent)}",".ov [hidden]{display:none!important}",".ov .tn{font-variant-numeric:tabular-nums}",".ov .mono{font-family:'Cascadia Mono',Consolas,ui-monospace,monospace}",".ov .faint{color:var(--ov-faint)}",".ov-main{display:grid;gap:16px;min-width:0}",".ov-live{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;color:var(--text2);padding:0 4px}",".ov-live i{width:8px;height:8px;border-radius:50%;background:var(--ov-ok);box-shadow:0 0 0 3px var(--ov-ok-bg)}",".ov-live.stale i{background:var(--ov-warn);box-shadow:0 0 0 3px var(--ov-warn-bg)}",".ov .lnk{background:none;border:0;padding:0;color:var(--blue);font:600 12.5px 'Segoe UI',sans-serif;cursor:pointer;text-decoration:none}",".ov .lnk:hover{text-decoration:underline}",".ov .lnk:focus-visible,.ov-seg:focus-visible,.ov-jc:focus-visible,.ov summary:focus-visible{outline:2px solid var(--ov-acc);outline-offset:2px}",".ov-slim{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 14px;border-radius:10px;border:1px solid var(--border);background:var(--ov-card2);font-size:13px;color:var(--text)}",".ov-slim .dot{width:8px;height:8px;border-radius:50%;flex:none}",".ov-slim.bad{border-color:var(--ov-bad-line)}",".ov-slim.bad .dot{background:var(--ov-bad)}",".ov-slim.warn{border-color:var(--ov-warn-line);background:var(--ov-warn-bg)}",".ov-slim.warn .dot{background:var(--ov-warn)}",".ov-slim.ok{border-color:var(--ov-ok-line);background:var(--ov-ok-bg)}",".ov-slim.ok .dot{background:var(--ov-ok)}",".ov-slim .tx{flex:1 1 0;min-width:0}",".ov-slim .cnt b{color:var(--ov-bad)}",".ov-slim .cnt em{font-style:normal;color:var(--ov-warn);font-weight:700}",".ov-slim .end{margin-left:auto;display:flex;gap:14px;align-items:center}",".ov-slim ul{flex-basis:100%;margin:8px 0 2px;padding:0;list-style:none;display:grid;gap:9px}",".ov-slim li{display:flex;gap:8px;align-items:baseline;font-size:12.5px;color:var(--text2)}",".ov-slim li b{display:block;color:var(--text);font-weight:600;font-size:13px}",".ov-slim li a{font-weight:600;white-space:nowrap}",".ov-slim li i{width:6px;height:6px;border-radius:50%;flex:none;transform:translateY(-1px)}",".ov-slim li i.b{background:var(--ov-bad)}",".ov-slim li i.w{background:var(--ov-warn)}",".ov-ribbon{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));border:1px solid var(--border);border-radius:12px;background:var(--card);overflow:hidden}",".ov-seg{all:unset;box-sizing:border-box;cursor:pointer;padding:11px 16px 12px;border-right:1px solid var(--ov-line2);min-width:0;position:relative;display:grid;gap:1px}",".ov-seg:last-child{border-right:0}",".ov-ribbon .ov-seg{border:0;border-right:1px solid var(--ov-line2);border-radius:0;box-shadow:none;background:transparent;margin:0;min-width:0;min-height:0;width:auto;height:auto;color:inherit;text-align:left;font:inherit}",".ov-ribbon .ov-seg:last-child{border-right:0}",".ov-ribbon .ov-seg:hover,.ov-ribbon .ov-seg[aria-pressed=\"true\"]{background:var(--surface2)}",".ov-ribbon .ov-seg.att:not(.zero){background:var(--ov-bad-wash)}",".ov-seg:hover{background:var(--surface2)}",".ov-seg .k{font:600 11px Bahnschrift,'Segoe UI',sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--text2);display:flex;align-items:center;gap:7px}",".ov-seg .k i{width:7px;height:7px;border-radius:50%;background:var(--ov-faint)}",".ov-seg .v{font:700 26px/1.15 Bahnschrift,'Segoe UI',sans-serif;color:var(--heading);font-variant-numeric:tabular-nums}",".ov-seg .d{font-size:12px;color:var(--ov-faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",".ov-seg.zero .v{color:var(--ov-faint)}",".ov-seg.att:not(.zero){background:var(--ov-bad-wash)}",".ov-seg.att:not(.zero) .k i{background:var(--ov-bad)}",".ov-seg.att:not(.zero) .v{color:var(--ov-bad)}",".ov-seg.run .k i{background:var(--ov-info)}",".ov-seg.wt .k i{background:var(--ov-wait)}",".ov-seg.sch .k i{background:var(--text2)}",".ov-seg.fin .k i{background:var(--ov-ok)}",".ov-seg[aria-pressed=\"true\"]{background:var(--surface2)}",".ov-seg[aria-pressed=\"true\"]::after{content:\"\";position:absolute;left:0;right:0;bottom:0;height:3px;background:var(--ov-acc)}",".ov .card.ov-c{margin:0;padding:0;border-radius:12px;min-width:0;overflow:visible}",".ov-hd{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid var(--border)}",".ov-hd h2{margin:0;font:700 15px Bahnschrift,'Segoe UI',sans-serif;color:var(--heading);letter-spacing:.01em}",".ov-hd .s{font-size:12.5px;color:var(--ov-faint)}",".ov-hd .s b{color:var(--heading)}",".ov-hd .end{margin-left:auto;display:flex;gap:8px;align-items:center;flex-wrap:wrap}",".ov-bd{padding:14px 16px}",".ov-cols{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(300px,1fr);gap:16px;align-items:start}",".ov-col{display:grid;gap:16px;min-width:0}",".ov-pill{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:700;padding:1px 9px;border-radius:999px;border:1px solid var(--border);white-space:nowrap;color:var(--text2);line-height:18px}",".ov-pill i{width:6px;height:6px;border-radius:50%;background:currentColor}",".ov-pill.run{color:var(--ov-info);border-color:var(--ov-info-line)}",".ov-pill.att,.ov-pill.bad{color:var(--ov-bad);border-color:var(--ov-bad-line);background:var(--ov-bad-bg)}",".ov-pill.wait{color:var(--ov-wait);border-color:var(--ov-wait-line);background:var(--ov-wait-bg)}",".ov-pill.warn{color:var(--ov-warn);border-color:var(--ov-warn-line);background:var(--ov-warn-bg)}",".ov-pill.ok{color:var(--ov-ok);border-color:var(--ov-ok-line)}",".ov-pill.lab{color:var(--ov-faint);border-style:dashed;font-weight:600}",".ov-lane{border:1px solid var(--ov-bad-line);border-left:4px solid var(--ov-bad);border-radius:12px;background:linear-gradient(var(--ov-bad-wash),var(--ov-bad-wash)),var(--ov-card2)}",".ov-lane .ov-hd{border-bottom-color:var(--ov-bad-line)}",".ov-lane .ov-hd h2{color:var(--ov-bad)}",".ov-lane .ov-hd .n{font:700 13px Bahnschrift,'Segoe UI',sans-serif;color:var(--ov-bad);background:var(--ov-bad-bg);border:1px solid var(--ov-bad-line);border-radius:999px;padding:0 9px}",".ov-lane .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:12px;padding:14px 16px}",".ov-lane.flash{animation:ovflash 1.2s ease}","@keyframes ovflash{0%{box-shadow:0 0 0 0 var(--ov-acc-line)}30%{box-shadow:0 0 0 6px var(--ov-acc-line)}100%{box-shadow:0 0 0 0 transparent}}",".ov-board{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,262px),1fr));gap:12px;padding:14px 16px}",".ov-bgrp{grid-column:1/-1;display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;padding-top:6px;border-top:1px dashed var(--ov-line2);margin-top:2px}",".ov-bgrp b{font:700 12px Bahnschrift,'Segoe UI',sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--ov-wait)}",".ov-bgrp span{font-size:12.5px;color:var(--ov-faint)}",".ov-filt{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;padding:2px 4px 2px 10px;border-radius:999px;background:var(--ov-acc-wash);border:1px solid var(--ov-acc-line);color:var(--ov-acc)}",".ov-filt button{all:unset;cursor:pointer;width:18px;height:18px;border-radius:50%;display:grid;place-items:center;font-weight:700}",".ov-labt{display:inline-flex;align-items:center;gap:7px;font-size:12px;color:var(--ov-faint);cursor:pointer;user-select:none;text-decoration:none}",".ov-labt:hover{text-decoration:none;color:var(--text)}",".ov-labt i{width:26px;height:15px;border-radius:999px;background:var(--surface2);border:1px solid var(--border);position:relative}",".ov-labt i::after{content:\"\";position:absolute;top:2px;left:2px;width:9px;height:9px;border-radius:50%;background:var(--ov-faint)}",".ov-labt[aria-checked=\"true\"]{color:var(--text)}",".ov-labt[aria-checked=\"true\"] i{border-color:var(--ov-acc)}",".ov-labt[aria-checked=\"true\"] i::after{left:13px;background:var(--ov-acc)}",".ov-jc{display:flex;flex-direction:column;border:1px solid var(--border);border-radius:10px;background:var(--card);cursor:pointer;min-width:0;overflow:hidden}",".ov-jc:hover{border-color:var(--ov-info)}",".ov-jc .in{padding:12px 14px 10px;display:grid;gap:6px;flex:1 1 auto;align-content:start}",".ov-jc .r1{display:flex;align-items:center;gap:8px;min-width:0}",".ov-jc .r1 b{font-size:14.5px;color:var(--heading);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;margin-right:auto}",".ov-jc .r2{font-size:12.5px;color:var(--text2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",".ov-jc .r3{display:grid;grid-template-columns:minmax(0,1fr) 40px;gap:10px;align-items:center}",".ov-jc .bar{height:6px;border-radius:999px;background:var(--surface2);overflow:hidden}",".ov-jc .bar i{display:block;height:100%;border-radius:999px;background:var(--ov-info)}",".ov-jc .pc{text-align:right;font:700 13px Bahnschrift,'Segoe UI',sans-serif;color:var(--heading);font-variant-numeric:tabular-nums}",".ov-jc .r4{margin:0;font-size:12.5px;line-height:1.45;color:var(--text);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:2.9em;overflow-wrap:anywhere}",".ov-jc .r4 .ld{color:var(--ov-faint);font-weight:600}",".ov-jc .r4 .q{color:var(--ov-faint);font-style:italic}",".ov-jc .ft{display:flex;justify-content:space-between;gap:10px;padding:8px 14px;border-top:1px solid var(--ov-line2);font-size:12px;color:var(--ov-faint);font-variant-numeric:tabular-nums;white-space:nowrap}",".ov-jc .ft .r{overflow:hidden;text-overflow:ellipsis}",".ov-jc .ft .r b{color:var(--text2);font-weight:600}",".ov-jc .acts{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-height:46px;padding:7px 14px;border-top:1px solid var(--ov-line2);background:var(--ov-card2)}",".ov-jc .acts .lnk{margin-left:auto}",".ov-jc.att{border-color:var(--ov-bad-line)}",".ov-jc.att .bar i{background:var(--ov-bad)}",".ov-jc.wait .bar i,.ov-jc.capw .bar i{background:var(--ov-wait)}",".ov-jc.capw{border-color:var(--ov-bad-line)}",".ov-jc.intune{border-color:var(--ov-warn-line)}",".ov-jc.intune .bar i{background:var(--ov-ok)}",".ov-lane .ov-jc .r4{-webkit-line-clamp:3;min-height:4.35em}",".ov-jc .r4.has{display:grid;grid-template-columns:96px minmax(0,1fr);gap:10px;align-items:start;-webkit-line-clamp:unset;min-height:0;overflow:visible}",".ov-jc .r4.has .msg{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}",".ov-jc .ov-mth{display:block;position:relative;width:96px;aspect-ratio:16/10;border-radius:6px;overflow:hidden;border:1px solid var(--border);background:#05070F;cursor:zoom-in;text-decoration:none}",".ov-jc .ov-mth img{display:block;width:100%;height:100%;object-fit:cover}",".ov-jc .ov-mth:hover{border-color:var(--ov-info)}",".ov-jc .ov-mth:focus-visible{outline:2px solid var(--ov-acc);outline-offset:2px}",".ov-jc .ov-mth em{position:absolute;left:0;right:0;bottom:0;font:600 10px/1.6 'Segoe UI',sans-serif;font-style:normal;color:#fff;background:rgba(0,0,0,.55);text-align:center}",".ov-vw{position:fixed;inset:0;z-index:2147483000;background:#030712;display:grid;grid-template-rows:auto minmax(0,1fr);color:#E8F0FF}",".ov-vw .top{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid var(--glass-edge)}",".ov-vw .tt{min-width:0;flex:1 1 260px}",".ov-vw .tt b{display:block;font:700 16px Bahnschrift,'Segoe UI',sans-serif;color:#fff}",".ov-vw .tt span{font-size:12.5px;color:rgba(255,255,255,.72)}",".ov-vw .end{display:flex;gap:8px;align-items:center;flex-wrap:wrap}",".ov-vw .end .ov-vb{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;padding:5px 12px;border-radius:8px;border:1px solid var(--glass-edge);background:var(--glass);color:#fff;font:600 13px 'Segoe UI',sans-serif;cursor:pointer;text-decoration:none;box-shadow:none}",".ov-vw .end .ov-vb:hover{border-color:var(--glass-edge);background:var(--glass)}",".ov-vw .end .ov-vb:focus-visible{outline:2px solid var(--ov-acc);outline-offset:2px}",".ov-vw .pic{min-height:0;overflow:auto;display:grid;place-items:center;padding:16px}",".ov-vw .pic img{max-width:100%;max-height:100%;object-fit:contain;border-radius:6px}",".ov-vw .pic.actual{place-items:start center}",".ov-vw .pic.actual img{max-width:none;max-height:none}",".ov-rows{list-style:none;margin:0;padding:0}",".ov-rows li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;padding:11px 16px;border-bottom:1px solid var(--ov-line2);align-items:center}",".ov-rows li:last-child{border-bottom:0}",".ov-rows b{color:var(--heading);font-weight:600}",".ov-rows .m{grid-column:1;font-size:12.5px;color:var(--text2);min-width:0}",".ov-rows .t{font-size:12px;color:var(--ov-faint);font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}",".ov-more{padding:10px 16px;font-size:12.5px;color:var(--ov-faint);border-top:1px solid var(--ov-line2)}",".ov-net .ov-hd h2::before{content:\"\";display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--ov-acc);margin-right:8px;vertical-align:2px}",".ov-sug{padding:14px 16px;border-bottom:1px solid var(--ov-line2);display:grid;gap:9px}",".ov-sug:last-of-type{border-bottom:0}",".ov-sug .top{display:flex;align-items:baseline;gap:8px 12px;flex-wrap:wrap}",".ov-sug .cidr{font:700 17px 'Cascadia Mono',Consolas,monospace;color:var(--heading);overflow-wrap:anywhere}",".ov-sug p{margin:0;font-size:13px;color:var(--text)}",".ov-sug p span{color:var(--text2)}",".ov-ev{display:flex;flex-wrap:wrap;gap:6px}",".ov-ev span{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--text2);padding:2px 9px;border-radius:999px;background:var(--surface2)}",".ov-ev span::before{content:\"\";width:6px;height:6px;border-radius:50%;background:var(--ov-ok)}",".ov-ev span.q::before{background:var(--ov-warn)}",".ov-sug .acts{display:flex;gap:8px;flex-wrap:wrap;align-items:center}",".ov-sug details summary{cursor:pointer;font-size:12.5px;font-weight:600;color:var(--blue);list-style:none}",".ov-sug details summary::-webkit-details-marker{display:none}",".ov-mini{width:100%;border-collapse:collapse;font-size:12.5px;font-variant-numeric:tabular-nums;margin-top:6px}",".ov-mini td{padding:4px 8px 4px 0;border-bottom:1px solid var(--ov-line2);color:var(--text2);white-space:normal;overflow-wrap:anywhere}",".ov-mini td.mono{white-space:nowrap}",".ov-cf{border:1px solid var(--ov-acc-line);background:var(--ov-acc-wash);border-radius:10px;padding:10px 12px;display:grid;gap:8px;font-size:13px;color:var(--text)}",".ov-cf .acts{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}",".ov-cf .acts .ov-netsel{width:auto;min-width:120px;padding:5px 10px;margin-right:auto}",".ov-netok{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px;color:var(--text)}",".ov-netok .ic{color:var(--ov-ok);font-weight:700}",".ov-netok .btn{margin-left:auto}",".ov-tip{position:relative;display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;border:1px solid var(--border);color:var(--text2);font:700 11px 'Segoe UI',sans-serif;cursor:help;background:none;padding:0}",".ov-tip .pop{display:none;position:absolute;right:0;top:24px;z-index:5;width:260px;padding:10px 12px;border-radius:10px;background:var(--surface2);border:1px solid var(--border);box-shadow:0 10px 30px rgba(0,0,0,.45);font:400 12.5px/1.5 'Segoe UI',sans-serif;color:var(--text);text-align:left}",".ov-tip:hover .pop,.ov-tip:focus .pop{display:block}",".ov-tc .line{display:flex;align-items:center;gap:10px 14px;flex-wrap:wrap;padding:12px 16px}",".ov-tc .code{font:600 20px 'Cascadia Mono',Consolas,monospace;letter-spacing:.14em;color:var(--heading);white-space:nowrap}",".ov-tc .code.mask{color:var(--ov-faint);letter-spacing:.22em}",".ov-tc .line .end{margin-left:auto;display:flex;gap:8px;flex-wrap:wrap}",".ov-tc .exp{border-top:1px solid var(--ov-line2);padding:12px 16px;display:grid;gap:12px}",".ov-tc .exp:empty{display:none}",".ov-kv{display:grid;grid-template-columns:92px minmax(0,1fr);gap:6px 12px;margin:0;font-size:13px}",".ov-kv dt{color:var(--ov-faint)}",".ov-kv dd{margin:0;min-width:0;color:var(--text)}",".ov-pin{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;border-radius:10px;background:var(--ov-card2);border:1px solid var(--ov-line2);font-size:12.5px;color:var(--text2);margin:0 16px 14px}",".ov-pin .code{font-size:18px}",".ov-pin .end{margin-left:auto}",".ov-tc .note{margin:0;font-size:12.5px;color:var(--ov-faint)}",".ov-tc .say{margin:0;padding:0 16px 12px;font-size:13px;color:var(--text2)}",".ov-tc .say.warn{color:var(--text)}",".ov-tc .msgw{margin:0 16px 12px;padding:9px 12px;border-radius:10px;border:1px solid var(--ov-warn-line);background:var(--ov-warn-bg);font-size:13px;color:var(--text)}",".ov-tc .msgw b{color:var(--ov-warn)}",".ov-tc .nim-msg{margin:12px 16px 0}",".ov-uses{list-style:none;margin:-4px 0 0;padding:0}",".ov-uses li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;padding:8px 0;border-bottom:1px solid var(--ov-line2);font-size:13px}",".ov-uses li:last-child{border-bottom:0}",".ov-uses .u1{min-width:0;overflow-wrap:anywhere;color:var(--text)}",".ov-uses .t{font-size:12px;color:var(--ov-faint);white-space:nowrap;text-align:right}",".ov-uses .u2{grid-column:1/-1;font-size:12.5px;color:var(--text2)}",".ov-sub3{font:700 12px Bahnschrift,'Segoe UI',sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--text2);margin:0}",".ov-tbl{overflow-x:auto}",".ov-dt{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}",".ov-dt th{text-align:left;font:600 11px 'Cascadia Mono',Consolas,monospace;letter-spacing:.04em;text-transform:uppercase;color:var(--ov-faint);padding:8px 10px;border-bottom:1px solid var(--border);white-space:nowrap}",".ov-dt td{padding:9px 10px;border-bottom:1px solid var(--ov-line2);white-space:nowrap;color:var(--text)}",".ov-dt tr:last-child td{border-bottom:0}",".ov-dt .num{text-align:right}",".ov-dt td.ts{white-space:normal;min-width:100px}",".ov-dt td.dev{max-width:180px}",".ov-dt td.dev a{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis}",".ov-dt td.dev .sm{display:block;font-size:12px;color:var(--ov-faint);overflow:hidden;text-overflow:ellipsis}",".ov-ready{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:10px;padding:14px 16px}",".ov-ri{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--ov-card2);color:var(--text);text-decoration:none}",".ov-ri:hover{border-color:var(--ov-info);text-decoration:none}",".ov-ri b{display:block;color:var(--heading);font-size:13px}",".ov-ri span{font-size:12.5px;color:var(--text2)}",".ov-ri .d{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:800;border:1px solid var(--border);color:var(--text2)}",".ov-ri.ok .d{background:var(--ov-ok-bg);color:var(--ov-ok);border-color:var(--ov-ok-line)}",".ov-ri.ok span{color:var(--ov-ok)}",".ov-prog{height:6px;border-radius:999px;background:var(--surface2);overflow:hidden;width:140px}",".ov-prog i{display:block;height:100%;background:var(--ov-ok)}",".ov-empty{grid-column:1/-1;padding:30px 20px;text-align:center;display:grid;gap:6px;justify-items:center}",".ov-empty .ic{width:46px;height:46px;border-radius:50%;display:grid;place-items:center;background:var(--surface2);color:var(--text2);border:1px solid var(--border);font-size:20px}",".ov-empty.good .ic{background:var(--ov-ok-bg);color:var(--ov-ok);border-color:var(--ov-ok-line)}",".ov-empty h3{margin:4px 0 0;font:700 15px Bahnschrift,'Segoe UI',sans-serif;color:var(--heading)}",".ov-empty p{margin:0;color:var(--text2);font-size:13px;max-width:460px}",".ov-err{grid-column:1/-1;display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:10px 14px;border-radius:10px;border:1px solid var(--ov-warn-line);background:var(--ov-warn-bg);font-size:13px;color:var(--text)}",".ov-err b{color:var(--ov-warn)}",".ov-err .btn{margin-left:auto}",".ov-sk{border-radius:8px;height:12px;background:linear-gradient(90deg,var(--surface2) 0%,color-mix(in srgb,var(--surface2) 60%,var(--border)) 50%,var(--surface2) 100%);background-size:200% 100%;animation:ovsk 1.4s linear infinite}",".ov-sk.w55{width:55%}",".ov-sk.w80{width:80%}",".ov-sk.w40{width:40%}",".ov-sk.h18{height:18px;width:150px}","@keyframes ovsk{from{background-position:200% 0}to{background-position:0 0}}","@media (prefers-reduced-motion:reduce){.ov-sk{animation:none}.ov-lane.flash{animation:none}}",".ov-skwrap{display:grid;gap:9px;padding:14px 16px}",".ov-sticky{display:none}",".nim-inapp .ov-sticky{display:none}","@container ov (max-width:900px){.ov-cols{grid-template-columns:minmax(0,1fr)}}","@container ov (max-width:700px){\r\n  .ov-ribbon{grid-template-columns:repeat(3,minmax(0,1fr))}\r\n  .ov-ribbon .ov-seg:nth-child(3){border-right:0}\r\n  .ov-ribbon .ov-seg:nth-child(-n+3){border-bottom:1px solid var(--ov-line2)}\r\n}","@container ov (max-width:560px){\r\n  .ov-main{display:flex;flex-direction:column;gap:12px}\r\n  .ov .ph-tile,.ov .ph-eyebrow,.ov .ov-hdimg{display:none}\r\n  .ov-ribbon{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;border:0;background:none;border-radius:0}\r\n  .ov-ribbon::-webkit-scrollbar{display:none}\r\n  .ov-ribbon .ov-seg{flex:none;display:flex;align-items:center;gap:7px;padding:6px 12px;border:1px solid var(--border)!important;border-radius:999px;background:var(--card)}\r\n  .ov-ribbon .ov-seg .k{font:600 12.5px 'Segoe UI',sans-serif;letter-spacing:0;text-transform:none;color:var(--text)}\r\n  .ov-ribbon .ov-seg .v{font-size:14px;order:2}\r\n  .ov-ribbon .ov-seg .d{display:none}\r\n  .ov-ribbon .ov-seg[aria-pressed=\"true\"]::after{display:none}\r\n  .ov-ribbon .ov-seg[aria-pressed=\"true\"]{border-color:var(--ov-acc)!important}\r\n  .ov-lane{border-left-width:1px;border-top:4px solid var(--ov-bad)}\r\n  .ov-lane .grid,.ov-board{padding:12px;grid-template-columns:minmax(0,1fr)}\r\n  .ov-cols,.ov-col{display:contents}\r\n  .ov-o1{order:1}.ov-o2{order:2}.ov-o3{order:3}.ov-o4{order:4}.ov-o5{order:5}.ov-o6{order:6}\r\n  .ov-hd{padding:11px 14px}\r\n  .ov-rows li{padding:10px 14px}\r\n  .ov-tc .line .end{margin-left:0;width:100%}\r\n  .ov-pin{margin:0 14px 12px}\r\n  .ov-tc .say{padding:0 14px 12px}\r\n  .ov-tc .msgw{margin:0 14px 12px}\r\n  .ov-dt thead{display:none}\r\n  .ov-dt,.ov-dt tbody,.ov-dt tr{display:block;width:100%}\r\n  .ov-dt tr{padding:10px 14px;border-bottom:1px solid var(--ov-line2)}\r\n  .ov-dt tr:last-child{border-bottom:0}\r\n  .ov-dt td{display:grid;grid-template-columns:110px minmax(0,1fr);gap:8px;border:0;padding:2px 0;white-space:normal}\r\n  .ov-dt td::before{content:attr(data-l);color:var(--ov-faint);font-size:12px}\r\n  .ov-dt td.dev{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;max-width:none;padding-bottom:4px}\r\n  .ov-dt td.dev::before{content:none}\r\n  .ov-dt td.dev .sm{white-space:normal}\r\n  .ov-dt .num{text-align:left}\r\n  .ov-slim .end{margin-left:0}\r\n  .ov-sticky{display:block;position:sticky;bottom:0;z-index:7;padding:10px 0 14px;background:linear-gradient(transparent,var(--bg) 30%);order:9}\r\n  .ov-sticky .btn{width:100%;justify-content:center;padding:12px;font-size:14.5px}\r\n}"], G = ["html:not([data-themed]) .ov button.faint{color:var(--ov-faint) !important}","html[data-themed] .ov button.faint{color:var(--ov-faint) !important}","html button.ov-main{min-width:0 !important}","html button.ov-live{font-size:12.5px !important;padding:0 4px !important}","html:not([data-themed]) button.ov-live{color:var(--text2) !important}","html[data-themed] button.ov-live{color:var(--text2) !important}","html .ov button.lnk{border:0 !important;padding:0 !important}","html:not([data-themed]) .ov button.lnk{background:none !important;color:var(--blue) !important}","html[data-themed] .ov button.lnk{background:none !important;color:var(--blue) !important}","html button.ov-slim{padding:8px 14px !important;border-radius:10px !important;border:1px solid var(--border) !important;font-size:13px !important}","html:not([data-themed]) button.ov-slim{background:var(--ov-card2) !important;color:var(--text) !important}","html[data-themed] button.ov-slim{background:var(--ov-card2) !important;color:var(--text) !important}","html .ov-slim button.dot{border-radius:50% !important}","html button.ov-slim.bad{border-color:var(--ov-bad-line) !important}","html:not([data-themed]) .ov-slim.bad button.dot{background:var(--ov-bad) !important}","html[data-themed] .ov-slim.bad button.dot{background:var(--ov-bad) !important}","html button.ov-slim.warn{border-color:var(--ov-warn-line) !important}","html:not([data-themed]) button.ov-slim.warn{background:var(--ov-warn-bg) !important}","html[data-themed] button.ov-slim.warn{background:var(--ov-warn-bg) !important}","html:not([data-themed]) .ov-slim.warn button.dot{background:var(--ov-warn) !important}","html[data-themed] .ov-slim.warn button.dot{background:var(--ov-warn) !important}","html button.ov-slim.ok{border-color:var(--ov-ok-line) !important}","html:not([data-themed]) button.ov-slim.ok{background:var(--ov-ok-bg) !important}","html[data-themed] button.ov-slim.ok{background:var(--ov-ok-bg) !important}","html:not([data-themed]) .ov-slim.ok button.dot{background:var(--ov-ok) !important}","html[data-themed] .ov-slim.ok button.dot{background:var(--ov-ok) !important}","html .ov-slim button.tx{min-width:0 !important}","html button.ov-ribbon{border:1px solid var(--border) !important;border-radius:12px !important}","html:not([data-themed]) button.ov-ribbon{background:var(--card) !important}","html[data-themed] button.ov-ribbon{background:var(--card) !important}","html button.ov-seg{padding:11px 16px 12px !important;border-right:1px solid var(--ov-line2) !important;min-width:0 !important}","html button.ov-seg:last-child{border-right:0 !important}","html .ov-ribbon button.ov-seg{border:0 !important;border-right:1px solid var(--ov-line2) !important;border-radius:0 !important;min-width:0 !important;min-height:0 !important}","html:not([data-themed]) .ov-ribbon button.ov-seg{background:transparent !important;color:inherit !important}","html[data-themed] .ov-ribbon button.ov-seg{background:transparent !important;color:inherit !important}","html .ov-ribbon button.ov-seg:last-child{border-right:0 !important}","html:not([data-themed]) .ov-ribbon button.ov-seg:hover{background:var(--surface2) !important}","html[data-themed] .ov-ribbon button.ov-seg:hover{background:var(--surface2) !important}","html:not([data-themed]) .ov-ribbon button.ov-seg[aria-pressed=\"true\"]{background:var(--surface2) !important}","html[data-themed] .ov-ribbon button.ov-seg[aria-pressed=\"true\"]{background:var(--surface2) !important}","html:not([data-themed]) .ov-ribbon button.ov-seg.att:not(.zero){background:var(--ov-bad-wash) !important}","html[data-themed] .ov-ribbon button.ov-seg.att:not(.zero){background:var(--ov-bad-wash) !important}","html:not([data-themed]) button.ov-seg:hover{background:var(--surface2) !important}","html[data-themed] button.ov-seg:hover{background:var(--surface2) !important}","html:not([data-themed]) .ov-seg button.k{color:var(--text2) !important}","html[data-themed] .ov-seg button.k{color:var(--text2) !important}","html:not([data-themed]) .ov-seg button.v{color:var(--heading) !important}","html[data-themed] .ov-seg button.v{color:var(--heading) !important}","html .ov-seg button.d{font-size:12px !important}","html:not([data-themed]) .ov-seg button.d{color:var(--ov-faint) !important}","html[data-themed] .ov-seg button.d{color:var(--ov-faint) !important}","html:not([data-themed]) .ov-seg.zero button.v{color:var(--ov-faint) !important}","html[data-themed] .ov-seg.zero button.v{color:var(--ov-faint) !important}","html:not([data-themed]) button.ov-seg.att:not(.zero){background:var(--ov-bad-wash) !important}","html[data-themed] button.ov-seg.att:not(.zero){background:var(--ov-bad-wash) !important}","html:not([data-themed]) .ov-seg.att:not(.zero) button.v{color:var(--ov-bad) !important}","html[data-themed] .ov-seg.att:not(.zero) button.v{color:var(--ov-bad) !important}","html:not([data-themed]) button.ov-seg[aria-pressed=\"true\"]{background:var(--surface2) !important}","html[data-themed] button.ov-seg[aria-pressed=\"true\"]{background:var(--surface2) !important}","html .ov button.card.ov-c{padding:0 !important;border-radius:12px !important;min-width:0 !important}","html button.ov-hd{padding:12px 16px !important;border-bottom:1px solid var(--border) !important}","html .ov-hd button.s{font-size:12.5px !important}","html:not([data-themed]) .ov-hd button.s{color:var(--ov-faint) !important}","html[data-themed] .ov-hd button.s{color:var(--ov-faint) !important}","html button.ov-bd{padding:14px 16px !important}","html button.ov-col{min-width:0 !important}","html button.ov-pill{font-size:11.5px !important;font-weight:700 !important;padding:1px 9px !important;border-radius:999px !important;border:1px solid var(--border) !important;line-height:18px !important}","html:not([data-themed]) button.ov-pill{color:var(--text2) !important}","html[data-themed] button.ov-pill{color:var(--text2) !important}","html button.ov-pill.run{border-color:var(--ov-info-line) !important}","html:not([data-themed]) button.ov-pill.run{color:var(--ov-info) !important}","html[data-themed] button.ov-pill.run{color:var(--ov-info) !important}","html button.ov-pill.att{border-color:var(--ov-bad-line) !important}","html:not([data-themed]) button.ov-pill.att{color:var(--ov-bad) !important;background:var(--ov-bad-bg) !important}","html[data-themed] button.ov-pill.att{color:var(--ov-bad) !important;background:var(--ov-bad-bg) !important}","html button.ov-pill.bad{border-color:var(--ov-bad-line) !important}","html:not([data-themed]) button.ov-pill.bad{color:var(--ov-bad) !important;background:var(--ov-bad-bg) !important}","html[data-themed] button.ov-pill.bad{color:var(--ov-bad) !important;background:var(--ov-bad-bg) !important}","html button.ov-pill.wait{border-color:var(--ov-wait-line) !important}","html:not([data-themed]) button.ov-pill.wait{color:var(--ov-wait) !important;background:var(--ov-wait-bg) !important}","html[data-themed] button.ov-pill.wait{color:var(--ov-wait) !important;background:var(--ov-wait-bg) !important}","html button.ov-pill.warn{border-color:var(--ov-warn-line) !important}","html:not([data-themed]) button.ov-pill.warn{color:var(--ov-warn) !important;background:var(--ov-warn-bg) !important}","html[data-themed] button.ov-pill.warn{color:var(--ov-warn) !important;background:var(--ov-warn-bg) !important}","html button.ov-pill.ok{border-color:var(--ov-ok-line) !important}","html:not([data-themed]) button.ov-pill.ok{color:var(--ov-ok) !important}","html[data-themed] button.ov-pill.ok{color:var(--ov-ok) !important}","html button.ov-pill.lab{border-style:dashed !important;font-weight:600 !important}","html:not([data-themed]) button.ov-pill.lab{color:var(--ov-faint) !important}","html[data-themed] button.ov-pill.lab{color:var(--ov-faint) !important}","html button.ov-lane{border:1px solid var(--ov-bad-line) !important;border-left:4px solid var(--ov-bad) !important;border-radius:12px !important}","html:not([data-themed]) button.ov-lane{background:linear-gradient(var(--ov-bad-wash),var(--ov-bad-wash)),var(--ov-card2) !important}","html[data-themed] button.ov-lane{background:linear-gradient(var(--ov-bad-wash),var(--ov-bad-wash)),var(--ov-card2) !important}","html .ov-lane button.ov-hd{border-bottom-color:var(--ov-bad-line) !important}","html .ov-lane .ov-hd button.n{border:1px solid var(--ov-bad-line) !important;border-radius:999px !important;padding:0 9px !important}","html:not([data-themed]) .ov-lane .ov-hd button.n{color:var(--ov-bad) !important;background:var(--ov-bad-bg) !important}","html[data-themed] .ov-lane .ov-hd button.n{color:var(--ov-bad) !important;background:var(--ov-bad-bg) !important}","html .ov-lane button.grid{padding:14px 16px !important}","html button.ov-board{padding:14px 16px !important}","html button.ov-bgrp{padding-top:6px !important;border-top:1px dashed var(--ov-line2) !important}","html button.ov-filt{font-size:12px !important;font-weight:600 !important;padding:2px 4px 2px 10px !important;border-radius:999px !important;border:1px solid var(--ov-acc-line) !important}","html:not([data-themed]) button.ov-filt{background:var(--ov-acc-wash) !important;color:var(--ov-acc) !important}","html[data-themed] button.ov-filt{background:var(--ov-acc-wash) !important;color:var(--ov-acc) !important}","html button.ov-labt{font-size:12px !important}","html:not([data-themed]) button.ov-labt{color:var(--ov-faint) !important}","html[data-themed] button.ov-labt{color:var(--ov-faint) !important}","html:not([data-themed]) button.ov-labt:hover{color:var(--text) !important}","html[data-themed] button.ov-labt:hover{color:var(--text) !important}","html:not([data-themed]) button.ov-labt[aria-checked=\"true\"]{color:var(--text) !important}","html[data-themed] button.ov-labt[aria-checked=\"true\"]{color:var(--text) !important}","html button.ov-jc{border:1px solid var(--border) !important;border-radius:10px !important;min-width:0 !important}","html:not([data-themed]) button.ov-jc{background:var(--card) !important}","html[data-themed] button.ov-jc{background:var(--card) !important}","html button.ov-jc:hover{border-color:var(--ov-info) !important}","html .ov-jc button.in{padding:12px 14px 10px !important}","html .ov-jc button.r1{min-width:0 !important}","html .ov-jc button.r2{font-size:12.5px !important}","html:not([data-themed]) .ov-jc button.r2{color:var(--text2) !important}","html[data-themed] .ov-jc button.r2{color:var(--text2) !important}","html .ov-jc button.bar{border-radius:999px !important}","html:not([data-themed]) .ov-jc button.bar{background:var(--surface2) !important}","html[data-themed] .ov-jc button.bar{background:var(--surface2) !important}","html:not([data-themed]) .ov-jc button.pc{color:var(--heading) !important}","html[data-themed] .ov-jc button.pc{color:var(--heading) !important}","html .ov-jc button.r4{font-size:12.5px !important;line-height:1.45 !important;min-height:2.9em !important}","html:not([data-themed]) .ov-jc button.r4{color:var(--text) !important}","html[data-themed] .ov-jc button.r4{color:var(--text) !important}","html .ov-jc .r4 button.ld{font-weight:600 !important}","html:not([data-themed]) .ov-jc .r4 button.ld{color:var(--ov-faint) !important}","html[data-themed] .ov-jc .r4 button.ld{color:var(--ov-faint) !important}","html:not([data-themed]) .ov-jc .r4 button.q{color:var(--ov-faint) !important}","html[data-themed] .ov-jc .r4 button.q{color:var(--ov-faint) !important}","html .ov-jc button.ft{padding:8px 14px !important;border-top:1px solid var(--ov-line2) !important;font-size:12px !important}","html:not([data-themed]) .ov-jc button.ft{color:var(--ov-faint) !important}","html[data-themed] .ov-jc button.ft{color:var(--ov-faint) !important}","html .ov-jc button.acts{min-height:46px !important;padding:7px 14px !important;border-top:1px solid var(--ov-line2) !important}","html:not([data-themed]) .ov-jc button.acts{background:var(--ov-card2) !important}","html[data-themed] .ov-jc button.acts{background:var(--ov-card2) !important}","html button.ov-jc.att{border-color:var(--ov-bad-line) !important}","html button.ov-jc.capw{border-color:var(--ov-bad-line) !important}","html button.ov-jc.intune{border-color:var(--ov-warn-line) !important}","html .ov-lane .ov-jc button.r4{min-height:4.35em !important}","html .ov-jc button.r4.has{min-height:0 !important}","html .ov-jc button.ov-mth{border-radius:6px !important;border:1px solid var(--border) !important}","html:not([data-themed]) .ov-jc button.ov-mth{background:#05070F !important}","html[data-themed] .ov-jc button.ov-mth{background:#05070F !important}","html .ov-jc button.ov-mth:hover{border-color:var(--ov-info) !important}","html:not([data-themed]) button.ov-vw{background:#030712 !important;color:#E8F0FF !important}","html[data-themed] button.ov-vw{background:#030712 !important;color:#E8F0FF !important}","html .ov-vw button.top{padding:12px 16px !important;border-bottom:1px solid var(--glass-edge) !important}","html .ov-vw button.tt{min-width:0 !important}","html .ov-vw .end button.ov-vb{min-height:32px !important;padding:5px 12px !important;border-radius:8px !important;border:1px solid var(--glass-edge) !important}","html:not([data-themed]) .ov-vw .end button.ov-vb{background:var(--glass) !important;color:#fff !important}","html[data-themed] .ov-vw .end button.ov-vb{background:var(--glass) !important;color:#fff !important}","html .ov-vw .end button.ov-vb:hover{border-color:var(--glass-edge) !important}","html:not([data-themed]) .ov-vw .end button.ov-vb:hover{background:var(--glass) !important}","html[data-themed] .ov-vw .end button.ov-vb:hover{background:var(--glass) !important}","html .ov-vw button.pic{min-height:0 !important;padding:16px !important}","html button.ov-rows{padding:0 !important}","html .ov-rows button.m{font-size:12.5px !important;min-width:0 !important}","html:not([data-themed]) .ov-rows button.m{color:var(--text2) !important}","html[data-themed] .ov-rows button.m{color:var(--text2) !important}","html .ov-rows button.t{font-size:12px !important}","html:not([data-themed]) .ov-rows button.t{color:var(--ov-faint) !important}","html[data-themed] .ov-rows button.t{color:var(--ov-faint) !important}","html button.ov-more{padding:10px 16px !important;font-size:12.5px !important;border-top:1px solid var(--ov-line2) !important}","html:not([data-themed]) button.ov-more{color:var(--ov-faint) !important}","html[data-themed] button.ov-more{color:var(--ov-faint) !important}","html button.ov-sug{padding:14px 16px !important;border-bottom:1px solid var(--ov-line2) !important}","html button.ov-sug:last-of-type{border-bottom:0 !important}","html:not([data-themed]) .ov-sug button.cidr{color:var(--heading) !important}","html[data-themed] .ov-sug button.cidr{color:var(--heading) !important}","html button.ov-mini{font-size:12.5px !important}","html button.ov-cf{border:1px solid var(--ov-acc-line) !important;border-radius:10px !important;padding:10px 12px !important;font-size:13px !important}","html:not([data-themed]) button.ov-cf{background:var(--ov-acc-wash) !important;color:var(--text) !important}","html[data-themed] button.ov-cf{background:var(--ov-acc-wash) !important;color:var(--text) !important}","html .ov-cf .acts button.ov-netsel{min-width:120px !important;padding:5px 10px !important}","html button.ov-netok{font-size:13px !important}","html:not([data-themed]) button.ov-netok{color:var(--text) !important}","html[data-themed] button.ov-netok{color:var(--text) !important}","html .ov-netok button.ic{font-weight:700 !important}","html:not([data-themed]) .ov-netok button.ic{color:var(--ov-ok) !important}","html[data-themed] .ov-netok button.ic{color:var(--ov-ok) !important}","html button.ov-tip{border-radius:50% !important;border:1px solid var(--border) !important;padding:0 !important}","html:not([data-themed]) button.ov-tip{color:var(--text2) !important;background:none !important}","html[data-themed] button.ov-tip{color:var(--text2) !important;background:none !important}","html .ov-tip button.pop{padding:10px 12px !important;border-radius:10px !important;border:1px solid var(--border) !important}","html:not([data-themed]) .ov-tip button.pop{background:var(--surface2) !important;color:var(--text) !important}","html[data-themed] .ov-tip button.pop{background:var(--surface2) !important;color:var(--text) !important}","html .ov-tc button.line{padding:12px 16px !important}","html:not([data-themed]) .ov-tc button.code{color:var(--heading) !important}","html[data-themed] .ov-tc button.code{color:var(--heading) !important}","html:not([data-themed]) .ov-tc button.code.mask{color:var(--ov-faint) !important}","html[data-themed] .ov-tc button.code.mask{color:var(--ov-faint) !important}","html .ov-tc button.exp{border-top:1px solid var(--ov-line2) !important;padding:12px 16px !important}","html button.ov-kv{font-size:13px !important}","html button.ov-pin{padding:10px 12px !important;border-radius:10px !important;border:1px solid var(--ov-line2) !important;font-size:12.5px !important}","html:not([data-themed]) button.ov-pin{background:var(--ov-card2) !important;color:var(--text2) !important}","html[data-themed] button.ov-pin{background:var(--ov-card2) !important;color:var(--text2) !important}","html .ov-pin button.code{font-size:18px !important}","html .ov-tc button.note{font-size:12.5px !important}","html:not([data-themed]) .ov-tc button.note{color:var(--ov-faint) !important}","html[data-themed] .ov-tc button.note{color:var(--ov-faint) !important}","html .ov-tc button.say{padding:0 16px 12px !important;font-size:13px !important}","html:not([data-themed]) .ov-tc button.say{color:var(--text2) !important}","html[data-themed] .ov-tc button.say{color:var(--text2) !important}","html:not([data-themed]) .ov-tc button.say.warn{color:var(--text) !important}","html[data-themed] .ov-tc button.say.warn{color:var(--text) !important}","html .ov-tc button.msgw{padding:9px 12px !important;border-radius:10px !important;border:1px solid var(--ov-warn-line) !important;font-size:13px !important}","html:not([data-themed]) .ov-tc button.msgw{background:var(--ov-warn-bg) !important;color:var(--text) !important}","html[data-themed] .ov-tc button.msgw{background:var(--ov-warn-bg) !important;color:var(--text) !important}","html button.ov-uses{padding:0 !important}","html .ov-uses button.u1{min-width:0 !important}","html:not([data-themed]) .ov-uses button.u1{color:var(--text) !important}","html[data-themed] .ov-uses button.u1{color:var(--text) !important}","html .ov-uses button.t{font-size:12px !important}","html:not([data-themed]) .ov-uses button.t{color:var(--ov-faint) !important}","html[data-themed] .ov-uses button.t{color:var(--ov-faint) !important}","html .ov-uses button.u2{font-size:12.5px !important}","html:not([data-themed]) .ov-uses button.u2{color:var(--text2) !important}","html[data-themed] .ov-uses button.u2{color:var(--text2) !important}","html:not([data-themed]) button.ov-sub3{color:var(--text2) !important}","html[data-themed] button.ov-sub3{color:var(--text2) !important}","html button.ov-dt{font-size:13px !important}","html .ov-dt td.dev button.sm{font-size:12px !important}","html:not([data-themed]) .ov-dt td.dev button.sm{color:var(--ov-faint) !important}","html[data-themed] .ov-dt td.dev button.sm{color:var(--ov-faint) !important}","html button.ov-ready{padding:14px 16px !important}","html button.ov-ri{padding:10px 12px !important;border:1px solid var(--border) !important;border-radius:10px !important}","html:not([data-themed]) button.ov-ri{background:var(--ov-card2) !important;color:var(--text) !important}","html[data-themed] button.ov-ri{background:var(--ov-card2) !important;color:var(--text) !important}","html button.ov-ri:hover{border-color:var(--ov-info) !important}","html .ov-ri button.d{border-radius:50% !important;font-size:12px !important;font-weight:800 !important;border:1px solid var(--border) !important}","html:not([data-themed]) .ov-ri button.d{color:var(--text2) !important}","html[data-themed] .ov-ri button.d{color:var(--text2) !important}","html .ov-ri.ok button.d{border-color:var(--ov-ok-line) !important}","html:not([data-themed]) .ov-ri.ok button.d{background:var(--ov-ok-bg) !important;color:var(--ov-ok) !important}","html[data-themed] .ov-ri.ok button.d{background:var(--ov-ok-bg) !important;color:var(--ov-ok) !important}","html button.ov-prog{border-radius:999px !important}","html:not([data-themed]) button.ov-prog{background:var(--surface2) !important}","html[data-themed] button.ov-prog{background:var(--surface2) !important}","html button.ov-empty{padding:30px 20px !important}","html .ov-empty button.ic{border-radius:50% !important;border:1px solid var(--border) !important;font-size:20px !important}","html:not([data-themed]) .ov-empty button.ic{background:var(--surface2) !important;color:var(--text2) !important}","html[data-themed] .ov-empty button.ic{background:var(--surface2) !important;color:var(--text2) !important}","html .ov-empty.good button.ic{border-color:var(--ov-ok-line) !important}","html:not([data-themed]) .ov-empty.good button.ic{background:var(--ov-ok-bg) !important;color:var(--ov-ok) !important}","html[data-themed] .ov-empty.good button.ic{background:var(--ov-ok-bg) !important;color:var(--ov-ok) !important}","html button.ov-err{padding:10px 14px !important;border-radius:10px !important;border:1px solid var(--ov-warn-line) !important;font-size:13px !important}","html:not([data-themed]) button.ov-err{background:var(--ov-warn-bg) !important;color:var(--text) !important}","html[data-themed] button.ov-err{background:var(--ov-warn-bg) !important;color:var(--text) !important}","html button.ov-sk{border-radius:8px !important}","html:not([data-themed]) button.ov-sk{background:linear-gradient(90deg,var(--surface2) 0%,color-mix(in srgb,var(--surface2) 60%,var(--border)) 50%,var(--surface2) 100%) !important}","html[data-themed] button.ov-sk{background:linear-gradient(90deg,var(--surface2) 0%,color-mix(in srgb,var(--surface2) 60%,var(--border)) 50%,var(--surface2) 100%) !important}","html button.ov-skwrap{padding:14px 16px !important}","@container ov (max-width:700px){\nhtml .ov-ribbon button.ov-seg:nth-child(3){border-right:0 !important}}","@container ov (max-width:560px){\nhtml button.ov-ribbon{border:0 !important;border-radius:0 !important}\nhtml:not([data-themed]) button.ov-ribbon{background:none !important}\nhtml[data-themed] button.ov-ribbon{background:none !important}\nhtml .ov-ribbon button.ov-seg{padding:6px 12px !important;border:1px solid var(--border) !important;border-radius:999px !important}\nhtml:not([data-themed]) .ov-ribbon button.ov-seg{background:var(--card) !important}\nhtml[data-themed] .ov-ribbon button.ov-seg{background:var(--card) !important}\nhtml:not([data-themed]) .ov-ribbon .ov-seg button.k{color:var(--text) !important}\nhtml[data-themed] .ov-ribbon .ov-seg button.k{color:var(--text) !important}\nhtml .ov-ribbon .ov-seg button.v{font-size:14px !important}\nhtml .ov-ribbon button.ov-seg[aria-pressed=\"true\"]{border-color:var(--ov-acc) !important}\nhtml button.ov-lane{border-top:4px solid var(--ov-bad) !important}\nhtml .ov-lane button.grid{padding:12px !important}\nhtml button.ov-board{padding:12px !important}\nhtml button.ov-hd{padding:11px 14px !important}\nhtml .ov-tc button.say{padding:0 14px 12px !important}\nhtml button.ov-sticky{padding:10px 0 14px !important}\nhtml:not([data-themed]) button.ov-sticky{background:linear-gradient(transparent,var(--bg) 30%) !important}\nhtml[data-themed] button.ov-sticky{background:linear-gradient(transparent,var(--bg) 30%) !important}\nhtml .ov-sticky button.btn{padding:12px !important;font-size:14.5px !important}}"], ss = document.styleSheets, sh = null, at = -1, i, k, rs;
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

/* Nimbus: Imaging overview (intune_imaging_overview), redesigned to the approved mockup (nimbus-redesign-overview.html).
   First drawn from the page's g:evaluate (GlideRecordSecure), then kept live by start/live?summary=1 every 3 seconds. The status
   ribbon holds the counts; Needs You comes first; Imaging Now, Finished Today and the right rail follow. */
(function () {
  'use strict';
  var D = {};
  try { D = JSON.parse(decodeURIComponent(window.NIM_DATA || '')) || {}; } catch (e) { D = {}; }
  ['running', 'attention', 'scheduled', 'approval', 'finished', 'intuneMissing'].forEach(function (k) { D[k] = D[k] || []; });
  D.counts = D.counts || {};
  D.days30 = D.days30 || { ok: 0, bad: 0 };
  // (26) Imaged and waiting for a person (the user's VPN sign-in, the tech's dashboard setup): its own group, never Running or
  // Needs Attention before the 3-day cap (j.wait from IntuneImagingUtil.personWaitOf; atCap is Needs Attention).
  function isWait(j) { return !!(j.wait && !j.wait.atCap); }
  D.waiting = D.running.filter(isWait);
  D.running = D.running.filter(function (j) { return !isWait(j); });
  D.counts.running = Math.max(0, (D.counts.running || 0) - D.waiting.length);
  D.counts.waiting = D.waiting.length;
  var FILTER = 'all', SENT = {}, STLIST = false, FINALL = false, BOARD_ERR = 0, LAST_OK = Date.now(), POLL_T = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function utc(s) { if (!s) return null; var t = Date.parse(String(s).replace(' ', 'T').replace(/Z?$/, 'Z')); return isNaN(t) ? null : new Date(t); }
  function when(s) {
    var d = utc(s);
    if (!d) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + t;
  }
  function n(k) { return D.counts[k] || 0; }
  // "4:05 PM" today, "yesterday, 4:05 PM", else "Nov 9, 4:05 PM".
  function sinceText(d) {
    if (!d) return 'not known';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (d.toDateString() === new Date().toDateString()) return t;
    if (d.toDateString() === new Date(Date.now() - 86400000).toDateString()) return 'yesterday, ' + t;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + t;
  }
  function minsOf(m) { m = Math.max(0, Math.round(m || 0)); return m < 1 ? 'under a minute' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60 < 10 ? '0' : '') + (m % 60) + ' min'; }
  function link(j) { return setHref('intune_imaging_job.do?job=' + encodeURIComponent(j.id)); }
  function plural(x, one, many) { return x + ' ' + (x === 1 ? one : many); }
  function apiBase() { var p = $('ovRoot'); return p ? (p.getAttribute('data-api') || '') : ''; }
  // At the cap the server's message carries a UTC stamp; the board says it in plain words with the local time.
  function msgOf(j) {
    var w = j.wait, seen = w && w.atCap ? utc(w.seen) : null;
    if (!w || !w.atCap) return j.message;
    return (w.kind === 'dashboardSetup' ? 'The dashboard setup has not been finished for 3 days.' : 'The user has not signed in for 3 days.') + (seen ? ' Last word from the device: ' + sinceText(seen) + '.' : '');
  }
  var STEPS = { scheduled: 'Waiting for the device to boot', prestaging: 'Downloading before the restart', starting: 'Starting', imaging: 'Imaging', first_boot: 'Setting up Windows', needs_attention: 'Needs help' };
  // A step's message in plain words for the card, two lines at most: command-line arguments and long paths cut, the first
  // sentence kept, plus the retry line when there is one. The card's title and the job page keep the full text.
  function plain(msg, engine) {
    var s = String(msg || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').replace(/^Needs attention:\s*/i, '');
    if (!s) return '';
    // Dell Command | Configure 5.2 answers a setting the model lacks with a usage error (exit 150) and its whole option list.
    // Engine 0.14.21 leaves those settings out; an older engine fails the step. (55) From engine 0.14.22 BIOS settings never stop a
    // job: the step carries on and the job page lists what was left for IT, so only old engines need Skip Step.
    if (/cctk|Dell Command/i.test(s) && /failed \(150\)|exit(?: code)? 150\b/i.test(s)) {
      return 'Dell BIOS settings: this model does not have some of the settings asked for (Dell Command | Configure exit 150).' +
        (engine && !older(engine, '0.14.22') ? ' On this engine BIOS settings never stop a job; it carries on and IT can set them in the BIOS later.' :
          ' Engine 0.14.22 and later never stop a job for BIOS settings. This device runs an older engine, so press Skip Step.');
    }
    var opt = /option\s+['"]?([A-Za-z][\w.]*)['"]?\s+is not available/i.exec(s);
    var again = /\b(?:trying again|retrying|try \d+ of \d+)\b[^.]*\.?/i.exec(s), head;
    if (opt) head = (/cctk|dell/i.test(s) ? 'Dell BIOS' : 'The BIOS') + ' refused a setting this model does not have (' + opt[1] + ').';
    else {
      var t = s.replace(/"[A-Za-z]:\\[^"]*\\([^"\\]+)"/g, '$1').replace(/[A-Za-z]:\\(?:[^\\\s"]+\\)+([^\\\s"]+)/g, '$1')
        .replace(/(^|\s)(?:--?|\/)[A-Za-z][\w.-]*(?:[=:](?:"[^"]*"|'[^']*'|\S+))?(?=\s|$)/g, ' ')
        .replace(/\(\s*\)|\[\s*\]/g, '').replace(/\s+([.,:;])/g, '$1').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
      var m = /^.*?[.!?](?=\s|$)/.exec(t);
      head = m ? m[0] : t;
      if (head.length < 70 && m && t.length > head.length) { var m2 = /^.*?[.!?](?=\s|$)/.exec(t.slice(head.length + 1)); if (m2) head += ' ' + m2[0]; }
      if (head.length > 170) head = head.slice(0, 167).replace(/\s+\S*$/, '') + '...';
    }
    if (again && head.indexOf(again[0].replace(/^\s+/, '')) < 0) head += ' ' + again[0].replace(/^\s+/, '').replace(/([^.])$/, '$1.');
    return head;
  }
  function older(a, b) {
    var x = String(a || '').split('.'), y = String(b || '').split('.');
    for (var i = 0; i < 3; i++) { var p = parseInt(x[i], 10) || 0, q = parseInt(y[i], 10) || 0; if (p !== q) return p < q; }
    return false;
  }
  function mins(iso) { var t = Date.parse(iso || ''); if (isNaN(t)) t = utc(iso) ? utc(iso).getTime() : NaN; if (isNaN(t)) return ''; var m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; }
  // Time left by the device's own count (engine 0.13.97), less the time since the board was fetched.
  function etaText(j) {
    if (typeof j.etaLeft !== 'number' || j.state === 'needs_attention' || j.state === 'scheduled') return '';
    var s = j.etaLeft - (Date.now() - (D.boardAt || Date.now())) / 1000;
    return s < 45 ? 'Almost done' : 'About ' + Math.max(1, Math.round(s / 60)) + ' min left';
  }
  // (56d) The freeze watch: "Stuck in <step> for N minutes", counted from the newest freeze watch event.
  function stuckText(j) {
    var z = j.stuck, at = Date.parse(z.at || ''), q = typeof z.quietMinutes === 'number' ? z.quietMinutes : 0;
    var m = Math.max(1, Math.round(q + (isNaN(at) ? 0 : Math.max(0, (Date.now() - at) / 60000))));
    return 'Stuck in ' + (z.name || z.step || 'a step') + ' for ' + m + ' minutes.';
  }
  function isStuckCard(j) { return !!j.stuck && (j.state !== 'needs_attention' || /^Lost contact/i.test(j.message || '')); }

  // ---------- header, status line, ribbon ----------
  function header() {
    $('ovSub').innerHTML = (D.boot ? 'Boot media <b>' + esc(D.boot) + '</b>' : 'Boot media is not published yet') +
      (D.windows ? (String(D.windows).indexOf('Windows') === 0 ? ' and ' : ' and Windows ') + '<b>' + esc(D.windows) + '</b>.' : '. No Windows build is approved yet.');
    var lab = $('ovLab');
    lab.setAttribute('aria-checked', D.lab ? 'true' : 'false');
    lab.setAttribute('href', setHref(D.lab ? 'intune_imaging_overview.do' : 'intune_imaging_overview.do?lab=1'));
    lab.title = D.lab ? 'Lab and test jobs are counted. Press to leave them out.' : 'Lab jobs show on the board but stay out of the counts. Press to count them.';
  }
  function note() {
    var el = $('ovNote');
    el.hidden = !D.error;
    if (D.error) el.innerHTML = '<div class="ov-slim warn" role="alert"><span class="dot"></span><span class="tx">Some numbers could not be loaded. Reload the page, and if it keeps happening, tell a Nimbus admin.</span></div>';
  }
  // The Status verdict for admins: one slim line; Show List gives each item with its short fix and the link that names where it goes.
  function statusLine() {
    var el = $('ovStatus'), st = D.status;
    el.hidden = !(D.admin && st);
    if (el.hidden) return;
    var at = utc(st.at), chk = at ? ' Checked ' + sinceText(at) + '.' : '';
    if (!st.problems && !st.warnings) {
      el.innerHTML = '<div class="ov-slim ok"><span class="dot"></span><span class="tx">Status is all clear.' + esc(chk) + '</span><span class="end"><a href="' + setHref('intune_imaging_status.do') + '">Open Status</a></span></div>';
      return;
    }
    var items = st.items || [];
    el.innerHTML = '<div class="ov-slim ' + (st.problems ? 'bad' : 'warn') + '"><span class="dot"></span><span class="tx cnt">Status: ' +
      (st.problems ? '<b>' + plural(st.problems, 'problem', 'problems') + '</b>' : '') + (st.problems && st.warnings ? ' and ' : '') + (st.warnings ? '<em>' + plural(st.warnings, 'warning', 'warnings') + '</em>' : '') + '.' + esc(chk) + '</span>' +
      '<span class="end">' + (items.length ? '<button class="lnk" type="button" data-ov="stlist" aria-expanded="' + STLIST + '">' + (STLIST ? 'Hide List' : 'Show List') + '</button>' : '') + '<a href="' + setHref('intune_imaging_status.do') + '">Open Status</a></span>' +
      (STLIST ? '<ul>' + items.filter(function (x) { return x.state === 'bad' || x.state === 'warn'; }).map(function (x) {
        return '<li><i class="' + (x.state === 'bad' ? 'b' : 'w') + '"></i><span><b>' + esc(x.text) + '</b>' + esc(x.fix || '') + (x.link ? ' <a href="' + esc(x.link) + '">' + esc(x.go || 'Open the page') + '</a>' : '') + '</span></li>';
      }).join('') + '</ul>' : '') + '</div>';
  }
  function laneJobs() { return (D.board || D.attention).filter(function (j) { return j.state === 'needs_attention' || !!j.stuck; }); }
  function ribbon() {
    var src = {}, att = laneJobs(), stuck = 0, cap = 0, help = 0;
    D.running.forEach(function (j) { var k = j.sourceLabel || j.source || 'Imaging'; src[k] = (src[k] || 0) + 1; });
    var srcText = Object.keys(src).map(function (k) { return src[k] + ' ' + k.toLowerCase(); }).join(', ');
    D.attention.forEach(function (j) { if (isStuckCard(j)) stuck++; else if (j.wait && j.wait.atCap) cap++; else help++; });
    var wu = D.waiting.filter(function (j) { return j.wait.who === 'user'; }).length, wt = D.waiting.length - wu, oldest = null;
    D.waiting.forEach(function (j) { var a = utc(j.wait.since); if (a && (!oldest || a < oldest)) oldest = a; });
    var nm = n('intuneMissing'), fw = n('finishedWaiting'), nAtt = n('attention') + nm, labAtt = D.lab ? 0 : att.filter(function (j) { return !!j.lab; }).length;
    var attBits = [help ? help + ' need help' : '', stuck ? stuck + ' stuck' : '', cap ? cap + ' past the 3-day wait' : '', nm ? nm + ' not in Intune' : ''].filter(Boolean);
    var segs = [
      ['att', 'Needs You', nAtt, nAtt ? attBits.join(', ').replace(/^./, function (c) { return c.toUpperCase(); }) : (labAtt ? plural(labAtt, 'lab job needs', 'lab jobs need').replace(/^./, function (c) { return c.toUpperCase(); }) + ' help, not counted' : 'Nothing is stuck'), 'lane'],
      ['run', 'Running', n('running'), srcText ? srcText.charAt(0).toUpperCase() + srcText.slice(1) : 'Nothing imaging right now', 'running'],
      ['wt', 'Waiting on a Person', n('waiting'), n('waiting') ? [wu ? plural(wu, 'user', 'users') : '', wt ? plural(wt, 'tech', 'techs') : ''].filter(Boolean).join(', ').replace(/^./, function (c) { return c.toUpperCase(); }) + '. Oldest since ' + sinceText(oldest) + '.' : 'Nobody to wait for', 'waiting'],
      ['sch', 'Scheduled', n('scheduled'), n('scheduled') ? 'Waiting for the device to boot' : 'Nothing scheduled', 'sched'],
      ['fin', 'Finished Today', n('finished'), n('finished') ? (fw ? 'Includes ' + fw + ' imaged and waiting on a person' : 'Ready or closed today') : 'None yet today', 'finished']
    ];
    $('ovRibbon').innerHTML = segs.map(function (s) {
      var pressed = (s[4] === 'running' || s[4] === 'waiting') && FILTER === s[4];
      return '<div class="ov-seg ' + s[0] + (s[2] ? '' : ' zero') + '" role="button" tabindex="0" data-seg="' + s[4] + '" aria-pressed="' + pressed + '"><span class="k"><i></i>' + esc(s[1]) + '</span><span class="v">' + s[2] + '</span><span class="d" title="' + esc(s[3]) + '">' + esc(s[3]) + '</span></div>';
    }).join('');

  }

  // ---------- job cards: one anatomy (name and state, sequence and owner, bar, Now line, footer, actions) ----------
  function ctlBtn(j, cmd, label, cls) {
    var st = SENT[j.id + cmd], dis = st || (cmd === 'skip' && j.control === 'skip');
    return '<button class="btn ' + (cls || 'btn-secondary') + ' btn-sm" type="button" data-ctl="' + cmd + '" data-job="' + esc(j.id) + '"' + (dis ? ' disabled' : '') + '>' +
      (st && st.s === 'sending' ? 'Sending...' : st && st.s === 'sent' ? 'Sent' : st && st.s === 'failed' ? 'Did Not Go Through' : label) + '</button>';
  }
  function details(j) { return '<a class="lnk" href="' + esc(link(j)) + '">Details</a>'; }
  function card(j) {
    var cls = '', pill = '', r4 = '', ft = '', acts = '', bar = Math.max(0, Math.min(100, j.percent || 0)), pc = bar + '%', title = j.message || '';
    var w = j.wait, imaged = w && typeof w.imagingMinutes === 'number' ? 'Imaged in <b>' + esc(minsOf(w.imagingMinutes)) + '</b>' : 'Imaged';
    var run = j.started ? 'Running <b>' + esc(mins(j.started)) + '</b>' : '';
    if (isStuckCard(j)) {
      cls = 'att'; pill = '<span class="ov-pill att"><i></i>Stuck</span>';
      r4 = '<span class="ld">Needs help:</span> ' + esc(stuckText(j) + ' Its last log lines are on the job page.'); title = stuckText(j); ft = run;
      acts = details(j);
    } else if (j.state === 'needs_attention' && w && w.atCap) {
      // (26) At the cap the device is imaged and still waiting: no percent or running time, the imaging time and the wait instead.
      cls = 'capw'; bar = 100; pc = 'Done'; pill = '<span class="ov-pill att"><i></i>Over 3 Days</span>';
      r4 = esc(plain(msgOf(j), j.engine)); title = msgOf(j); ft = imaged;
      acts = ctlBtn(j, 'keep-waiting', 'Keep Waiting 3 More Days', 'btn-primary') + ctlBtn(j, 'skip', w.kind === 'dashboardSetup' ? 'Skip the Dashboard Setup' : 'Skip the Sign-In') + details(j);
    } else if (j.state === 'needs_attention') {
      cls = 'att'; pill = '<span class="ov-pill att"><i></i>Needs Help</span>';
      r4 = '<span class="ld">' + esc(STEPS.needs_attention) + ':</span> ' + esc(plain(j.message, j.engine) || 'Waiting for you.'); ft = run;
      acts = ctlBtn(j, 'retry', 'Retry Step', 'btn-primary') + ctlBtn(j, 'skip', 'Skip Step') + details(j);
    } else if (isWait(j)) {
      var tech = w.kind === 'dashboardSetup', seen = utc(w.seen);
      cls = 'wait'; bar = 100; pc = 'Done'; pill = '<span class="ov-pill wait"><i></i>Imaged</span>';
      r4 = esc((tech ? 'Waiting for the tech to set up the dashboard, ' : 'Waiting for the user to connect the VPN and sign in, ') + minsOf(w.waitMinutes + (Date.now() - (D.boardAt || Date.now())) / 60000) + '.') +
        (w.quiet && seen ? ' <span class="q">' + esc('Quiet since ' + sinceText(seen) + '; it may be off or asleep.') + '</span>' : '');
      title = ''; ft = imaged;
      acts = ctlBtn(j, 'skip', tech ? 'Skip the Dashboard Setup' : 'Skip the Sign-In') + details(j);
    } else {
      pill = '<span class="ov-pill run"><i></i>' + esc(STEPS[j.state] || j.stateLabel || 'Imaging') + '</span>';
      r4 = j.message ? '<span class="ld">Now:</span> ' + esc(plain(j.message, j.engine)) : esc((STEPS[j.state] || j.stateLabel || 'Working') + '.');
      var eta = etaText(j);
      ft = run + (run && eta ? ', ' : '') + esc(eta);
    }
    var r2 = [j.sequence || 'No task sequence', j.owner || 'Shared device'].join(', ');
    // (58b) A card that needs help and has a picture from the device shows the newest one small beside the message.
    var shot = (cls === 'att' || cls === 'capw') && j.screen && j.screen.id ? j.screen : null, sat = shot ? when(shot.received) : '';
    var body = shot ? '<div class="r4 has"><a class="ov-mth" role="button" tabindex="0" data-shot="' + esc(shot.id) + '" data-at="' + esc(sat) +
      '" data-name="' + esc((j.name || j.serial) + ', job ' + j.number) + '" aria-label="' + esc('Open the device\'s screen' + (sat ? ' at ' + sat : '') + ' full size') + '"><img data-shotimg="' + esc(shot.id) + '" src="sys_attachment.do?sys_id=' + encodeURIComponent(shot.id) +
      '" alt="" loading="lazy"><em>' + esc(sat) + '</em></a><span class="msg" title="' + esc(title) + '">' + r4 + '</span></div>' : '<p class="r4" title="' + esc(title) + '">' + r4 + '</p>';
    return '<article class="ov-jc ' + cls + '" tabindex="0" data-href="' + esc(link(j)) + '" aria-label="' + esc((j.name || j.serial) + ', job ' + j.number) + '"><div class="in">' +
      '<div class="r1"><b title="' + esc(j.name || j.serial) + '">' + esc(j.name || j.serial) + '</b>' + (j.lab ? '<span class="ov-pill lab">Lab</span>' : '') + pill + '</div>' +
      '<div class="r2" title="' + esc(r2) + '">' + esc(r2) + '</div>' +
      '<div class="r3"><div class="bar"><i style="width:' + Math.max(2, bar) + '%"></i></div><span class="pc">' + pc + '</span></div>' +
      body + '</div>' +
      '<div class="ft"><span class="mono">' + esc(j.number) + '</span><span class="r">' + ft + '</span></div>' + (acts ? '<div class="acts">' + acts + '</div>' : '') + '</article>';
  }
  // Ready devices Intune has not listed yet (the device said so after Ready): the jobs stay Ready, but their apps may not install.
  function intuneCard(j) {
    var after = typeof j.minutes === 'number' ? Math.max(1, Math.round(j.minutes)) + ' min after Ready' : '';
    return '<article class="ov-jc intune" tabindex="0" data-href="' + esc(link(j)) + '" aria-label="' + esc((j.name || j.number) + ', job ' + j.number) + '"><div class="in">' +
      '<div class="r1"><b title="' + esc(j.name || j.number) + '">' + esc(j.name || j.number) + '</b><span class="ov-pill warn"><i></i>Not in Intune</span></div>' +
      '<div class="r2">' + esc(j.finished ? 'Ready at ' + when(j.finished) : 'Ready') + '</div>' +
      '<div class="r3"><div class="bar"><i style="width:100%"></i></div><span class="pc">Done</span></div>' +
      '<p class="r4">Intune has not listed this device yet, so its apps may not install. Check it in Intune; this clears when Intune lists it.</p></div>' +
      '<div class="ft"><span class="mono">' + esc(j.number) + '</span><span class="r">' + esc(after) + '</span></div><div class="acts">' + details(j) + '</div></article>';
  }
  function lane() {
    var att = laneJobs(), nm = D.intuneMissing || [], extra = n('intuneMissing') - nm.length;
    if (!att.length && !nm.length) {
      $('ovLane').innerHTML = '<div class="ov-slim ok" id="lane"><span class="dot"></span><span class="tx">Nothing needs you. No job is stuck, and every Ready device is in Intune.</span></div>';
      return;
    }
    // Pictures already loaded keep their img element, so the redraw every few seconds never loads them again or flickers.
    var keepImg = {}, olds = $('ovLane').querySelectorAll('img[data-shotimg]'), ki;
    for (ki = 0; ki < olds.length; ki++) if (olds[ki].complete) keepImg[olds[ki].getAttribute('data-shotimg')] = olds[ki];
    $('ovLane').innerHTML = '<section class="ov-lane" id="lane" aria-label="Needs You"><div class="ov-hd"><h2>Needs You</h2><span class="n tn">' + (att.length + n('intuneMissing')) + '</span>' +
      '<span class="s">Fix these first. Retry or skip right here; Details has the logs.</span></div><div class="grid">' + att.slice(0, 24).map(card).join('') + nm.map(intuneCard).join('') +
      (extra > 0 ? '<p class="ov-empty"><a href="' + setHref('intune_imaging_jobs.do') + '">' + plural(extra, 'more Ready device is', 'more Ready devices are') + ' not in Intune yet. Open Jobs.</a></p>' : '') + '</div></section>';
    var news = $('ovLane').querySelectorAll('img[data-shotimg]');
    for (ki = 0; ki < news.length; ki++) { var ko = keepImg[news[ki].getAttribute('data-shotimg')]; if (ko) news[ki].parentNode.replaceChild(ko, news[ki]); }
  }
  // (58b) The full-size viewer for a card's picture: Actual Size or Fit to Window, Open Original (the attachment) and Close.
  var SHOT_FROM = null;
  function shotClose() {
    var v = $('ovVw');
    if (!v) return;
    v.parentNode.removeChild(v);
    document.documentElement.style.overflow = '';
    // The lane may have been drawn again while the viewer was open: focus the same picture's link.
    var back = SHOT_FROM ? document.querySelector('#ovLane [data-shot="' + SHOT_FROM + '"]') : null;
    if (back) back.focus();
    SHOT_FROM = null;
  }
  function shotOpen(a) {
    shotClose();
    var id = a.getAttribute('data-shot'), at = a.getAttribute('data-at'), url = 'sys_attachment.do?sys_id=' + encodeURIComponent(id);
    SHOT_FROM = id;
    var v = document.createElement('div');
    v.className = 'ov-vw'; v.id = 'ovVw';
    v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', 'The device\'s screen, full size');
    v.innerHTML = '<div class="top"><div class="tt"><b>' + esc(a.getAttribute('data-name')) + '</b><span>' + esc('The newest picture from the device' + (at ? ', received at ' + at : '') + '.') + '</span></div>' +
      '<div class="end"><button type="button" class="ov-vb" data-vw="size">Actual Size</button><a class="ov-vb" href="' + url + '" target="_blank" rel="noopener">Open Original</a>' +
      '<button type="button" class="ov-vb" data-vw="close" aria-label="Close">&#215;</button></div></div><div class="pic"><img src="' + url + '" alt="' + esc('The device\'s screen' + (at ? ' at ' + at : '') + '.') + '"></div>';
    document.body.appendChild(v);
    document.documentElement.style.overflow = 'hidden';
    v.addEventListener('click', function (e) {
      var b = e.target.closest('[data-vw]');
      if (b && b.getAttribute('data-vw') === 'close') { shotClose(); return; }
      if (b) {
        var p = v.querySelector('.pic'), on = p.className.indexOf('actual') < 0;
        p.className = on ? 'pic actual' : 'pic';
        b.textContent = on ? 'Fit to Window' : 'Actual Size';
        return;
      }
      if (e.target.closest('.pic') && e.target.tagName !== 'IMG') shotClose();
    });
    v.querySelector('[data-vw="close"]').focus();
  }
  function board() {
    var all = D.board || D.attention.concat(D.running).concat(D.waiting);
    var run = all.filter(function (j) { return !isWait(j) && j.state !== 'needs_attention' && j.state !== 'scheduled' && !j.stuck; }), waits = all.filter(isWait), h = '';
    $('ovFilt').innerHTML = FILTER === 'all' ? '' : '<span class="ov-filt">' + (FILTER === 'running' ? 'Running Only' : 'Waiting on a Person Only') + '<button type="button" data-ov="clearf" aria-label="Show all jobs">&#215;</button></span>';
    if (BOARD_ERR) h += '<div class="ov-err" role="alert"><span><b>The live board could not be refreshed.</b> ' + esc('Showing what it held at ' + new Date(LAST_OK).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '. Trying again in 15 seconds.') + '</span><button class="btn btn-secondary btn-sm" type="button" data-ov="trynow">Try Now</button></div>';
    if (FILTER !== 'waiting') h += run.slice(0, 24).map(card).join('');
    if (FILTER !== 'running' && waits.length) h += '<div class="ov-bgrp"><b>Waiting on a Person</b><span>Imaged. Each one finishes by itself once someone signs in or sets it up.</span></div>' + waits.slice(0, 24).map(card).join('');
    if ((FILTER !== 'waiting' && !run.length && (FILTER === 'running' || !waits.length)) || (FILTER === 'waiting' && !waits.length)) {
      h += FILTER === 'waiting' ? '<div class="ov-empty good"><div class="ic">&#10003;</div><h3>Nobody to Wait For</h3><p>No imaged device is waiting on a person.</p></div>' :
        '<div class="ov-empty"><div class="ic">&#128187;</div><h3>Nothing Is Imaging</h3><p>Nothing is imaging right now. Press Image a Device to start one.</p></div>';
    }
    $('ovLive').innerHTML = h;
  }
  // Until setup is complete, the overview opens with what is left, each item a link to where it is done.
  function readyCard() {
    var list = D.ready || [], left = list.filter(function (r) { return !r.ok; }).length, el = $('ovReady'), done = list.length - left;
    el.hidden = !list.length || !left;
    if (el.hidden) { el.innerHTML = ''; return; }
    el.innerHTML = '<div class="ov-hd"><h2>Get Ready to Image</h2><span class="s">' + done + ' of ' + list.length + ' done. This goes away when all are.</span><span class="end"><span class="ov-prog" role="img" aria-label="' + done + ' of ' + list.length + ' done"><i style="width:' + Math.round(100 * done / list.length) + '%"></i></span></span></div>' +
      '<div class="ov-ready">' + list.map(function (r, i) {
        return '<a class="ov-ri' + (r.ok ? ' ok' : '') + '" href="' + esc(r.href) + '"><span class="d">' + (r.ok ? '&#10003;' : (i + 1)) + '</span><span><b>' + esc(r.t) + '</b>' + (r.ok ? 'Done' : esc(r.d)) + '</span></a>';
      }).join('') + '</div>';
  }

  // ---------- Finished Today, Waiting for Approval, Scheduled ----------
  function done() {
    var total30 = D.days30.ok + D.days30.bad, rate = total30 ? ' 30-day ready rate <b class="tn">' + Math.round(100 * D.days30.ok / total30) + '%</b> of ' + total30 + ' jobs.' : ' No finished jobs in 30 days.';
    $('ovDoneCount').innerHTML = (n('finished') ? '<span class="tn">' + plural(n('finished'), 'job', 'jobs') + '</span>.' : '') + rate;
    if (!D.finished.length) { $('ovDone').innerHTML = '<div class="ov-empty"><h3>No Jobs Finished Today Yet</h3><p>Finished jobs show here with how long each one took.</p></div>'; return; }
    var rows = FINALL ? D.finished : D.finished.slice(0, 6);
    $('ovDone').innerHTML = '<div class="ov-tbl"><table class="ov-dt"><thead><tr><th>Device</th><th>Task Sequence</th><th class="num">Time to Sign-In</th><th class="num">Finished</th><th>Result</th></tr></thead><tbody>' +
      rows.map(function (j) {
        var s = utc(j.started), f = utc(j.finished);
        var took = j.wait && typeof j.wait.imagingMinutes === 'number' ? minsOf(j.wait.imagingMinutes) : s && f && j.state !== 'rolled_back' ? minsOf((f - s) / 60000) : 'n/a';
        var pill = j.wait ? 'wait' : j.state === 'rolled_back' ? 'warn' : 'ok';
        return '<tr><td class="dev"><a href="' + esc(link(j)) + '" title="' + esc(j.name || j.serial) + '">' + esc(j.name || j.serial) + '</a>' + (j.model ? '<span class="sm" title="' + esc(j.model) + '">' + esc(j.model) + '</span>' : '') + '</td>' +
          '<td class="ts" data-l="Task Sequence">' + esc(j.sequence) + '</td><td class="num" data-l="Time to Sign-In">' + esc(took) + '</td><td class="num" data-l="Finished">' + esc(when(j.finished)) + '</td>' +
          '<td data-l="Result"><span class="ov-pill ' + pill + '">' + esc(j.stateLabel) + '</span></td></tr>';
      }).join('') + '</tbody></table></div>' +
      (D.finished.length > 6 ? '<div class="ov-more"><button class="lnk" type="button" data-ov="finall">' + (FINALL ? 'Show Fewer' : 'Show All ' + D.finished.length) + '</button>' + (n('finished') > D.finished.length ? ' <a href="' + setHref('intune_imaging_jobs.do') + '">All ' + n('finished') + ' in Jobs</a>' : '') + '</div>' : '');
  }
  // Waiting for Approval shows only to Nimbus admins (they approve), and only while a job waits.
  function approvals() {
    var card = $('ovApprCard');
    card.hidden = !(D.admin && D.approval.length);
    if (card.hidden) { $('ovAppr').innerHTML = ''; return; }
    $('ovApprCount').textContent = plural(n('approval') || D.approval.length, 'job', 'jobs');
    $('ovAppr').innerHTML = D.approval.map(function (j) {
      return '<li><span><b>' + esc(j.name || j.serial) + '</b>' + (j.model ? ' <span class="faint">' + esc(j.model) + '</span>' : '') + '</span><span class="t">' + esc(when(j.created)) + '</span>' +
        '<span class="m">' + esc((j.sequence ? j.sequence + '. ' : '') + 'Requested by ' + (j.requestedBy || 'someone') + (j.ticket ? ' for ' + j.ticket : '') + '.') + '</span><a class="btn btn-secondary btn-sm" href="' + esc(link(j)) + '">Details</a></li>';
    }).join('');
  }
  // Scheduled shows only while a job waits for its device.
  function scheduled() {
    var card = $('ovSchedCard');
    card.hidden = !D.scheduled.length;
    if (card.hidden) { $('ovSched').innerHTML = ''; return; }
    $('ovSchedCount').textContent = 'Waiting for the device to boot';
    $('ovSched').innerHTML = '<ul class="ov-rows">' + D.scheduled.slice(0, 8).map(function (j) {
      return '<li><span><a href="' + esc(link(j)) + '">' + esc(j.name || j.serial) + '</a> <span class="faint mono">' + esc(j.number) + '</span>' + (j.lab ? ' <span class="ov-pill lab">Lab</span>' : '') + '</span><span class="t">' + esc(when(j.created)) + '</span><span class="m">' + esc(j.sourceLabel || '') + '</span></li>';
    }).join('') + '</ul>' + (n('scheduled') > 8 ? '<div class="ov-more">And ' + (n('scheduled') - 8) + ' more in <a href="' + setHref('intune_imaging_jobs.do') + '">Jobs</a>.</div>' : '');
  }

  // ---------- New Network Seen (admins): Add to a Site, Choose Site and Ignore, with an in-card confirm and Undo. Uses the same
  // routes as Settings, Suggested Subnets (admin/subnets/add, dismiss, restore), so both pages agree. ----------
  var NET = null, NET_ACT = {}, NET_DONE = [], NET_SITES = null, NET_BUSY = false;
  function dayOf(s) { var t = Date.parse(s || ''); var d = isNaN(t) ? utc(s) : new Date(t); return d ? d.toLocaleDateString([], { month: 'short', day: 'numeric' }) : ''; }
  function net24(x) { return String(x || '').replace(/\.0$/, '.x'); }
  function netList(sg) { return (sg.subnets || []).map(function (x) { return x.subnet; }); }
  function netById(id) { return ((NET && NET.suggestions) || []).filter(function (x) { return x.id === id; })[0] || null; }
  function setHref(u) { return window.nimHref ? window.nimHref(u) : u; }
  function loadNets(quiet) {
    if (!D.admin || !apiBase()) return;
    $('ovNetCard').hidden = false;
    if (!quiet) $('ovNet').innerHTML = '<div class="ov-skwrap"><div class="ov-sk w80"></div><div class="ov-sk w55"></div><div class="ov-sk w40"></div></div>';
    call('GET', '/admin/subnets/suggestions').then(function (r) {
      NET = r.status === 200 && r.json ? r.json : { error: r.error || 'New networks could not be checked. Reload the page to try again.' };
      nets();
    });
  }
  function loadNetSites() {
    return call('GET', '/admin/sites').then(function (r) {
      NET_SITES = r.status === 200 && r.json ? (r.json.sites || []).filter(function (s) { return s.active; }) : null;
      return r;
    });
  }
  function netDone() {
    return NET_DONE.map(function (d, i) {
      return '<div class="ov-sug"><div class="ov-netok"><span class="ic">&#10003;</span><span>' + d.html + '</span>' +
        (d.undo ? '<button class="btn btn-secondary btn-sm" type="button" data-net="undo" data-id="' + i + '">Undo</button>' : '') + '</div>' +
        (d.err ? '<div class="nim-msg err">' + esc(d.err) + '</div>' : '') + '</div>';
    }).join('');
  }
  function netActs(sg) {
    var a = NET_ACT[sg.id], site = sg.site, nets = '<b class="mono">' + esc(netList(sg).map(net24).join(', ')) + '</b>', id = esc(sg.id);
    var cancel = '<button class="btn btn-secondary btn-sm" type="button" data-net="cancel" data-id="' + id + '">Cancel</button>';
    var err = a && a.err ? '<div class="nim-msg err">' + esc(a.err) + '</div>' : '';
    if (!a) {
      var b = [];
      if (site && site.exists && site.active) b.push('<button class="btn btn-primary btn-sm" type="button" data-net="confirm" data-id="' + id + '">Add to ' + esc(site.code) + '</button>');
      b.push('<button class="btn ' + (b.length ? 'btn-secondary' : 'btn-primary') + ' btn-sm" type="button" data-net="choose" data-id="' + id + '">Choose Site</button>');
      if (site && !site.exists) b.push('<a class="btn btn-secondary btn-sm" href="' + esc(setHref('intune_imaging_settings.do#naming')) + '">Create Site in Settings</a>');
      b.push('<button class="btn btn-secondary btn-sm" type="button" data-net="ignore" data-id="' + id + '">Ignore</button>');
      return '<div class="acts">' + b.join('') + '</div>';
    }
    if (a.home) return '<div class="ov-cf" role="group" aria-label="Confirm">' + err + '<span>' + esc(a.home) + ' Add it anyway only if this really is an office network.</span><div class="acts">' + cancel +
      '<button class="btn btn-primary btn-sm" type="button" data-net="add" data-home="1" data-id="' + id + '">Add Anyway</button></div></div>';
    if (a.mode === 'confirm') return '<div class="ov-cf" role="group" aria-label="Confirm">' + err + '<span>Add ' + nets + ' to <b>' + esc(a.site) + '</b>? New jobs from this network will be named with ' + esc(a.site) + '. The change is logged in Recent Alerts.</span><div class="acts">' + cancel +
      '<button class="btn btn-primary btn-sm" type="button" data-net="add" data-id="' + id + '">Add to ' + esc(a.site) + '</button></div></div>';
    if (a.mode === 'choose') {
      if (!NET_SITES) return '<div class="ov-cf">' + err + '<span>' + (a.loading ? 'Loading the sites...' : 'The sites could not be loaded.') + '</span><div class="acts">' + cancel + '</div></div>';
      var codes = (sg.alternatives || []).slice();
      NET_SITES.forEach(function (s) { if (codes.indexOf(s.code) < 0) codes.push(s.code); });
      if (!codes.length) return '<div class="ov-cf"><span>No site is turned on yet. Add one in Settings, Sites and Naming.</span><div class="acts">' + cancel + '</div></div>';
      return '<div class="ov-cf">' + err + '<label class="nim-lbl" for="ovNetPick_' + id + '">Add ' + nets + ' to which site?</label><div class="acts"><select class="nim-in ov-netsel" id="ovNetPick_' + id + '">' +
        codes.map(function (c) { return '<option value="' + esc(c) + '"' + (site && site.code === c ? ' selected="selected"' : '') + '>' + esc(c) + ((sg.alternatives || []).indexOf(c) > -1 ? ', also likely' : '') + '</option>'; }).join('') + '</select>' +
        cancel + '<button class="btn btn-primary btn-sm" type="button" data-net="pick" data-id="' + id + '">Continue</button></div></div>';
    }
    if (a.mode === 'ignore') return '<div class="ov-cf" role="group" aria-label="Confirm">' + err + '<span>Ignore ' + nets + '? It will not be suggested again. You can bring it back in Settings, under Suggested Subnets.</span><div class="acts">' + cancel +
      '<button class="btn btn-danger btn-sm" type="button" data-net="ignored" data-id="' + id + '">Ignore Network</button></div></div>';
    return '';
  }
  function nets() {
    if (!NET) return;
    $('ovNetSub').textContent = NET.days ? 'Last ' + NET.days + ' days' : '';
    if (NET.error) { $('ovNet').innerHTML = netDone() + '<div class="ov-bd"><div class="nim-msg err">' + esc(NET.error) + '</div></div>'; return; }
    var list = (NET.suggestions || []).filter(function (x) { return x.level === 'recommended'; }), more = Math.max(0, list.length - 3);
    if (!list.length) {
      $('ovNet').innerHTML = netDone() + (NET_DONE.length ? '<div class="ov-empty good"><div class="ic">&#10003;</div><h3>Nothing Left to Review</h3><p>A new network shows here when enough devices start jobs from it.</p></div>' :
        '<div class="ov-empty good"><div class="ic">&#10003;</div><h3>Every Network Is Known</h3><p>No new office network to review. One shows here when enough devices start jobs from it.</p></div>');
      return;
    }
    $('ovNet').innerHTML = netDone() + list.slice(0, 3).map(function (sg) {
      var nets = netList(sg), first = '', site = sg.site;
      (sg.subnets || []).forEach(function (x) { if (x.firstSeen && (!first || x.firstSeen < first)) first = x.firstSeen; });
      var ev = '<span>' + esc(plural(sg.devices || 0, 'device', 'devices')) + '</span><span>' + esc((sg.companyDevices || 0) + ' with the company DNS suffix') + '</span>' +
        (sg.warnings || []).map(function (w) { return '<span class="q">' + esc(w) + '</span>'; }).join('');
      var jobs = sg.jobs && sg.jobs.length ? '<details><summary>See the ' + plural(sg.jobCount || sg.jobs.length, 'Job', 'Jobs') + '</summary><div class="ov-tbl"><table class="ov-mini"><tbody>' + sg.jobs.map(function (j) {
        return '<tr><td class="mono">' + esc(j.number) + '</td><td>' + esc(j.serial || '') + '</td><td>' + esc(j.siteCode ? 'Named ' + j.siteCode : '') + '</td><td>' + esc(j.day || '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' + (sg.jobCount > sg.jobs.length ? '<p class="ov-mini">And ' + (sg.jobCount - sg.jobs.length) + ' more.</p>' : '') + '</details>' : '';
      return '<div class="ov-sug"><div class="top"><span class="cidr">' + esc(nets.map(net24).join(', ')) + '</span><span class="faint tn">' + esc(plural(sg.jobCount || 0, 'job', 'jobs') + (first ? ' since ' + dayOf(first) : '')) + '</span></div>' +
        '<p>' + (site ? 'This looks like an office network. Suggested site: <b>' + esc(site.code) + '</b>' + (site.exists ? (site.active ? '.' : ' (turned off).') : ' (a new site).') + ' <span>' + esc(site.why || '') + '</span>' : 'This looks like an office network, but the site is not clear.') + '</p>' +
        '<div class="ov-ev">' + ev + '</div>' + netActs(sg) + jobs + '</div>';
    }).join('') + (more ? '<div class="ov-more">' + plural(more, 'more network', 'more networks') + ' in <a href="' + esc(setHref('intune_imaging_settings.do#naming')) + '">Settings, Sites and Naming</a>.</div>' : '');
  }
  // One button press on the card. Every change goes through Settings' routes and reloads the suggestions after.
  function netClick(b) {
    var c = b.getAttribute('data-net'), id = b.getAttribute('data-id'), sg, a, p;
    if (NET_BUSY) return;
    if (c === 'undo') {
      var d = NET_DONE[+id];
      if (!d || !d.undo) return;
      NET_BUSY = true; b.disabled = true; b.textContent = 'Undoing...';
      d.undo().then(function (r) {
        NET_BUSY = false;
        if (r.status === 200) NET_DONE.splice(+id, 1); else d.err = r.error || 'That did not go through. Try again.';
        loadNets(true);
      });
      return;
    }
    sg = netById(id);
    if (!sg) return;
    if (c === 'cancel') { delete NET_ACT[id]; nets(); return; }
    if (c === 'confirm') { NET_ACT[id] = { mode: 'confirm', site: sg.site.code }; nets(); return; }
    if (c === 'ignore') { NET_ACT[id] = { mode: 'ignore' }; nets(); return; }
    if (c === 'choose') {
      NET_ACT[id] = { mode: 'choose', loading: !NET_SITES };
      nets();
      if (!NET_SITES) loadNetSites().then(function (r) { if (NET_ACT[id]) { NET_ACT[id].loading = false; if (r.status !== 200) NET_ACT[id].err = r.error || 'The sites could not be loaded.'; } nets(); });
      return;
    }
    if (c === 'pick') { var sel = $('ovNetPick_' + id); if (!sel || !sel.value) return; NET_ACT[id] = { mode: 'confirm', site: sel.value }; nets(); return; }
    a = NET_ACT[id];
    if (!a) return;
    var list = netList(sg), shown = list.map(net24).join(', ');
    if (c === 'add') {
      var home = b.getAttribute('data-home') === '1', body = { subnets: list, site: a.site };
      if (home) body.confirmHome = true;
      NET_BUSY = true; b.disabled = true; b.textContent = 'Saving...';
      call('POST', '/admin/subnets/add', body).then(function (r) {
        NET_BUSY = false;
        if (r.status !== 200) {
          if (r.code === 'home_range') { a.home = r.error; a.err = ''; } else { a.err = r.error || 'That did not go through. Try again.'; a.home = ''; }
          nets();
          return;
        }
        delete NET_ACT[id];
        var site = r.json && r.json.site, added = (r.json && r.json.added) || [];
        NET_DONE.unshift({ html: '<b class="mono">' + esc(shown) + '</b> was added to ' + esc(a.site) + '. The change is logged in Recent Alerts.',
          // Undo saves the site again without the networks this add put on it, like Edit on the Sites table in Settings.
          undo: site && site.id && added.length ? function () {
            return call('GET', '/admin/sites').then(function (g) {
              var cur = g.status === 200 && g.json ? (g.json.sites || []).filter(function (s) { return s.id === site.id; })[0] : null;
              if (!cur) return { status: g.status === 200 ? 404 : g.status, error: g.status === 200 ? 'Site ' + a.site + ' was not found. Check it in Settings, Sites and Naming.' : g.error };
              return call('POST', '/admin/sites', { id: cur.id, code: cur.code, name: cur.name, subnets: cur.subnets.filter(function (x) { return added.indexOf(x) < 0; }), location: cur.location, active: cur.active, timeZone: cur.timeZone });
            });
          } : null });
        NET_SITES = null;
        loadNets(true);
      });
      return;
    }
    if (c === 'ignored') {
      NET_BUSY = true; b.disabled = true; b.textContent = 'Saving...';
      p = Promise.resolve({ status: 200 });
      list.forEach(function (x) { p = p.then(function (r) { return r.status !== 200 ? r : call('POST', '/admin/subnets/dismiss', { subnet: x, reason: 'not_office' }); }); });
      p.then(function (r) {
        NET_BUSY = false;
        if (r.status !== 200) { a.err = r.error || 'That did not go through. Try again.'; nets(); return; }
        delete NET_ACT[id];
        NET_DONE.unshift({ html: '<b class="mono">' + esc(shown) + '</b> will not be suggested again.', undo: function () {
          var q = Promise.resolve({ status: 200 });
          list.forEach(function (x) { q = q.then(function (r2) { return r2.status !== 200 ? r2 : call('POST', '/admin/subnets/restore', { subnet: x }); }); });
          return q;
        } });
        loadNets(true);
      });
    }
  }

  // ---------- live board ----------
  var lastSummary = '';
  function call(method, path, body) {
    return fetch(apiBase() + path, { method: method, credentials: 'same-origin', cache: 'no-store', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' }, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) { j = null; } return { status: r.status, json: j && j.result ? j.result : j, error: j && j.error ? j.error.message || '' : '', code: j && j.error ? j.error.code || '' : '' }; });
    }, function () { return { status: 0, json: null, error: 'ServiceNow did not answer. Check your connection and try again.' }; });
  }
  function liveTag() {
    var tag = $('ovLiveTag');
    tag.className = 'ov-live' + (BOARD_ERR ? ' stale' : '');
    $('ovLiveTx').textContent = BOARD_ERR ? 'Not updating, retrying' : D.boardAt ? 'Live, updated ' + new Date(D.boardAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : 'Live';
  }
  function poll() {
    if (POLL_T) { clearTimeout(POLL_T); POLL_T = null; }
    if (!apiBase()) return;
    call('GET', '/start/live?lab=1&summary=1' + (D.lab ? '&summaryLab=1' : '')).then(function (r) {
      var b = r.status === 200 && r.json ? r.json : null;
      if (!b || !b.jobs) { BOARD_ERR = BOARD_ERR || Date.now(); board(); liveTag(); return; }
      BOARD_ERR = 0; LAST_OK = Date.now();
      D.boardAt = Date.now();
      // The board shows every job imaging now, lab ones marked; the counts and Scheduled leave lab jobs out unless lab=1.
      var real = D.lab ? b.jobs : b.jobs.filter(function (x) { return !x.lab; });
      var running = function (x) { return !isWait(x) && ['starting', 'imaging', 'first_boot', 'prestaging'].indexOf(x.state) > -1; };
      var attn = function (x) { return x.state === 'needs_attention' || !!x.stuck; };
      D.waiting = real.filter(isWait);
      // (56d) A job whose step is stuck (the freeze watch) counts as attention, not as running.
      D.attention = real.filter(attn);
      D.running = real.filter(function (x) { return running(x) && !x.stuck; });
      D.scheduled = real.filter(function (x) { return x.state === 'scheduled'; });
      D.board = b.jobs.filter(function (x) { return attn(x) && !x.lab; }).concat(b.jobs.filter(function (x) { return attn(x) && x.lab; })).concat(b.jobs.filter(function (x) { return running(x) && !x.stuck; })).concat(b.jobs.filter(isWait));
      D.counts.attention = D.attention.length; D.counts.running = D.running.length; D.counts.scheduled = D.scheduled.length; D.counts.waiting = D.waiting.length;
      // Approvals, finished today and 30 days come with the board, so nothing on the page stays as first drawn.
      var sm = b.summary;
      if (sm) {
        D.counts.approval = sm.counts.approval; D.counts.finished = sm.counts.finished; D.counts.finishedWaiting = sm.counts.finishedWaiting || 0; D.days30 = sm.days30;
        D.approval = sm.approval; D.finished = sm.finished; D.intuneMissing = sm.intuneMissing || []; D.counts.intuneMissing = sm.counts.intuneMissing || 0;
        var key = JSON.stringify(sm);
        if (key !== lastSummary) { lastSummary = key; done(); approvals(); }
      }
      liveDraw();
    }).then(function () { POLL_T = setTimeout(poll, BOARD_ERR ? 15000 : document.hidden ? 15000 : 3000); });
  }
  // A focused card button keeps its place: the board is only redrawn when nothing inside it has focus.
  function liveDraw() {
    var a = document.activeElement, keep = a && a.closest && a.closest('#lane, #ovLive') && a.tagName === 'BUTTON';
    ribbon(); scheduled(); liveTag();
    if (!keep) { lane(); board(); }
  }
  function jump(id) {
    var el = $(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (id === 'lane') { el.className = el.className.replace(/\s*flash/g, ''); void el.offsetWidth; el.className += ' flash'; }
  }
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t || !t.closest('#ovRoot')) return;
    var sh = t.closest('[data-shot]');
    if (sh) { e.preventDefault(); e.stopPropagation(); shotOpen(sh); return; }
    var b = t.closest('[data-ctl]');
    if (b) {
      e.stopPropagation();
      var id = b.getAttribute('data-job'), cmd = b.getAttribute('data-ctl');
      SENT[id + cmd] = { s: 'sending' }; b.disabled = true; b.textContent = 'Sending...';
      call('POST', '/tech/jobs/' + encodeURIComponent(id) + '/control', { command: cmd }).then(function (r) {
        SENT[id + cmd] = { s: r.status === 200 ? 'sent' : 'failed' };
        b.textContent = r.status === 200 ? 'Sent' : 'Did Not Go Through';
        setTimeout(function () { delete SENT[id + cmd]; }, 60000);
        b.blur();
      });
      return;
    }
    var nb = t.closest('[data-net]');
    if (nb) { netClick(nb); return; }
    var o = t.closest('[data-ov]');
    if (o) {
      var k = o.getAttribute('data-ov');
      if (k === 'stlist') { STLIST = !STLIST; statusLine(); }
      else if (k === 'clearf') { FILTER = 'all'; ribbon(); board(); }
      else if (k === 'trynow') { o.disabled = true; o.textContent = 'Trying...'; poll(); }
      else if (k === 'finall') { FINALL = !FINALL; done(); }
      return;
    }
    var s = t.closest('[data-seg]');
    if (s) {
      var g = s.getAttribute('data-seg');
      if (g === 'running' || g === 'waiting') { FILTER = FILTER === g ? 'all' : g; ribbon(); board(); if (FILTER !== 'all') jump('ovBoardCard'); }
      else jump(g === 'lane' ? 'lane' : g === 'sched' ? (D.scheduled.length ? 'ovSchedCard' : 'ovBoardCard') : 'ovDoneCard');
      return;
    }
    if (t.closest('a, button, summary, details')) return;
    var card = t.closest('.ov-jc[data-href]');
    if (card) window.location.href = window.nimHref ? window.nimHref(card.getAttribute('data-href')) : card.getAttribute('data-href');
  }, true);
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if ($('ovVw')) { if (e.key === 'Escape') shotClose(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && t && t.getAttribute && t.getAttribute('data-shot')) { e.preventDefault(); shotOpen(t); return; }
    // The ribbon segments are div role=button (not button: the page build restates button rules outside their width queries).
    if ((e.key === 'Enter' || e.key === ' ') && t && t.classList && t.classList.contains('ov-seg')) { e.preventDefault(); t.click(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && t && t.classList && t.classList.contains('ov-jc')) { e.preventDefault(); window.location.href = window.nimHref ? window.nimHref(t.getAttribute('data-href')) : t.getAttribute('data-href'); }
  });
  function init() {
    // Technicians see My Tech Code first in the right rail, since the code is what they need at the bench.
    if (!D.admin) { var tc = $('my-tech-code'), rail = $('ovRail'); rail.insertBefore(tc, rail.firstChild); tc.className = tc.className.replace('ov-o5', 'ov-o2'); }
    header(); note(); statusLine(); readyCard(); ribbon(); lane(); board(); done(); approvals(); scheduled(); liveTag(); loadNets();
    POLL_T = setTimeout(poll, 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

/* Nimbus: My Tech Code on the Imaging overview (contract draft 6).
   The signed-in technician's own 10-digit code (GET tech/techcode gives its state, never the value). Show asks for the value
   (POST tech/techcode/show) and hides it again after a minute; New Code (POST tech/techcode/new, confirmed in the card first
   while the old code still works) stops the old code at once. More opens the details and Where My Code Was Used (the last 10
   uses). The 5-Minute Code line is always in view: six digits (POST tech/code), good for 5 minutes on one device. */
(function () {
  'use strict';
  var root = document.getElementById('ovRoot'), pinBox = document.getElementById('ovPin'), tcBox = document.getElementById('ovTc'), expBox = document.getElementById('ovTcExp');
  if (!root || !pinBox) return;
  var API = root.getAttribute('data-api') || '';
  var shown = null, expiredPin = false, tick = null, TC = null, tcValue = '', tcHideT = null, tcFresh = false, busy = false, OPEN = false, CONFIRM = false, MSG = '';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function call(method, path) {
    return fetch(API + path, { method: method, credentials: 'same-origin', cache: 'no-store', headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-UserToken': window.g_ck || '' } }).then(function (r) {
      return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) { j = null; } return { status: r.status, json: j && j.result ? j.result : j, error: j && j.error ? j.error.message || '' : '' }; });
    }, function () { return { status: 0, json: null, error: 'ServiceNow did not answer. Check your connection and try again.' }; });
  }
  function day(iso, year) {
    var d = new Date(iso || '');
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], year ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' });
  }
  function when(iso) {
    var d = new Date(iso || '');
    if (isNaN(d.getTime())) return '';
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? 'Today, ' + t : day(iso, d.getFullYear() !== new Date().getFullYear()) + ', ' + t;
  }
  function groups(code) { return String(code).slice(0, 5) + ' ' + String(code).slice(5); }
  var WHERE = { menu: 'Device menu', retry: 'Retry at the device', skip: 'Skip at the device', cancel: 'Cancel at the device' };
  function chip(s) {
    if (s.state === 'current') return '<span class="ov-pill ok"><i></i>' + (tcFresh ? 'New. ' : '') + 'Good Until ' + esc(day(s.expiresAt, true)) + '</span>';
    if (s.state === 'warn') return '<span class="ov-pill warn"><i></i>Expires in ' + s.daysLeft + (s.daysLeft === 1 ? ' Day' : ' Days') + ', on ' + esc(day(s.expiresAt)) + '</span>';
    if (s.state === 'expired') return '<span class="ov-pill bad"><i></i>Expired ' + esc(day(s.expiresAt)) + '</span>';
    if (s.state === 'off') return '<span class="ov-pill bad"><i></i>Turned Off</span>';
    return '<span class="ov-pill"><i></i>None Yet</span>';
  }
  function whereText(s) {
    var sites = s.sites;
    return 'Every approved task sequence ' + (sites && sites.length ? 'at your ' + (sites.length === 1 ? 'site' : 'sites') + ' (' + esc(sites.join(', ')) + ')' : 'at every site');
  }
  function confirmBox() {
    return '<div class="ov-cf"><span>Make a new tech code? Your current code stops working at once, on every device.</span><div class="acts"><button class="btn btn-secondary btn-sm" type="button" data-tc="cancel">Cancel</button>' +
      '<button class="btn btn-primary btn-sm" type="button" data-tc="make">Make a New Code</button></div></div>';
  }
  function drawTc() {
    var s = TC, h = MSG ? '<div class="nim-msg ' + MSG.split('|')[0] + '">' + MSG.split('|').slice(1).join('|') + '</div>' : '', x = '';
    if (!s) { $('ovTcState').innerHTML = ''; tcBox.innerHTML = h + '<p class="say">Your tech code could not be loaded. Reload the page to try again.</p>'; expBox.innerHTML = ''; return; }
    $('ovTcState').innerHTML = chip(s);
    var live = s.state === 'current' || s.state === 'warn', urgent = s.state === 'warn' || s.state === 'expired';
    if (s.state === 'off') {
      h += '<p class="say">An admin turned off your tech code. Ask a Nimbus admin to turn it back on. Until then, use a 5-minute code.</p>';
    } else if (s.state === 'none') {
      h += '<p class="say">Get your own 10-digit code for the device\'s code screen. It works on any number of devices for ' + s.expireDays + ' days, with no user ID to type, and every job you start with it says so.</p>' +
        '<div class="line"><button class="btn btn-primary btn-sm" type="button" data-tc="make">Get My Code</button></div>';
    } else {
      h += '<div class="line"><span class="code' + (tcValue ? '' : ' mask') + '" aria-live="polite">' + (tcValue ? esc(groups(tcValue)) : '&#8226;&#8226;&#8226;&#8226;&#8226; &#8226;&#8226;&#8226;&#8226;&#8226;') + '</span><span class="end">' +
        (live ? '<button class="btn btn-secondary btn-sm" type="button" data-tc="show">' + (tcValue ? 'Hide' : 'Show') + '</button>' : '') +
        (urgent ? '<button class="btn btn-primary btn-sm" type="button" data-tc="' + (s.state === 'expired' ? 'make' : 'new') + '">New Code</button>' : '') +
        '<button class="btn btn-secondary btn-sm" type="button" data-tc="open" aria-expanded="' + OPEN + '">' + (OPEN ? 'Less' : 'More') + '</button></span></div>';
      if (s.state === 'expired') h += '<div class="msgw"><b>Your code expired on ' + esc(day(s.expiresAt, true)) + '.</b> The devices ask for a 5-minute code until you get a new one.</div>';
      if (s.state === 'warn' && !CONFIRM) h += '<p class="say warn">Your code stops working on ' + esc(day(s.expiresAt)) + '. Get a new one before then so the devices keep taking it.</p>';
      if (urgent && CONFIRM) h += '<div class="exp">' + confirmBox() + '</div>';
      if (OPEN) {
        x = '<dl class="ov-kv"><dt>Made</dt><dd>' + esc(day(s.made, true)) + (s.madeByOwner ? ' by you' : '') + '. It lasts ' + s.expireDays + ' days.</dd>' +
          '<dt>Last used</dt><dd>' + (s.lastUsed ? esc(when(s.lastUsed.at)) + (s.lastUsed.device ? ' on ' + esc(s.lastUsed.device) : '') + (s.lastUsed.job ? ' (' + esc(s.lastUsed.job) + ')' : '') : 'Not yet') + '</dd>' +
          '<dt>Works for</dt><dd>' + whereText(s) + '</dd></dl>' +
          (urgent ? '' : CONFIRM ? confirmBox() : '<div><button class="btn btn-secondary btn-sm" type="button" data-tc="new">New Code</button> <span class="note">Stops the old code at once.</span></div>') +
          (live ? '<p class="note">Every job you start with it says so, and you are warned here ' + s.warnDays + ' days before it expires.</p>' : '') +
          '<p class="ov-sub3">Where My Code Was Used</p>' + uses(s);
      }
    }
    tcBox.innerHTML = h;
    expBox.innerHTML = x;
  }
  function uses(s) {
    var list = s.uses || [];
    if (!list.length) return '<p class="note">Your code has not been used yet. Each job you start with it shows here.</p>';
    return '<ul class="ov-uses" aria-label="Where My Code Was Used">' + list.map(function (u) {
      return '<li><span class="u1">' + (u.jobId ? '<a class="mono" href="' + esc(window.nimHref ? window.nimHref('intune_imaging_job.do?job=' + encodeURIComponent(u.jobId)) : 'intune_imaging_job.do?job=' + encodeURIComponent(u.jobId)) + '">' + esc(u.job || 'Job') + '</a>' : '<span class="mono">' + esc(u.job || '') + '</span>') + ' ' + esc(u.device || '') + '</span>' +
        '<span class="t tn">' + esc(when(u.at)) + '</span><span class="u2">' + esc((u.sequence ? u.sequence + '. ' : '') + (WHERE[u.where] || 'Device menu') + '.') + '</span></li>';
    }).join('') + '</ul><p class="note">The last 10 jobs. Not you? Press New Code and tell IT.</p>';
  }
  function hideSoon() {
    if (tcHideT) clearTimeout(tcHideT);
    tcHideT = setTimeout(function () { tcValue = ''; tcFresh = false; MSG = ''; drawTc(); }, 60000);
  }
  function loadTc(then) {
    call('GET', '/tech/techcode').then(function (r) {
      TC = r.status === 200 && r.json ? r.json : null;
      MSG = r.status === 200 ? '' : 'err|' + esc(r.error || 'Your tech code could not be loaded.');
      drawTc();
      if (then) then();
    });
  }
  // A code that still works is only replaced after the in-card confirm; an expired one (or none yet) has nothing to lose.
  function newCode() {
    if (busy) return;
    var live = TC && (TC.state === 'current' || TC.state === 'warn');
    if (live) { CONFIRM = true; if (TC.state !== 'warn') OPEN = true; drawTc(); return; }
    make();
  }
  function make(btn) {
    if (busy) return;
    var had = TC && TC.state !== 'none';
    busy = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Making...'; }
    call('POST', '/tech/techcode/new').then(function (r) {
      busy = false; CONFIRM = false;
      if (r.status === 200 && r.json && r.json.code) {
        TC = r.json.state; tcValue = r.json.code; tcFresh = true;
        MSG = 'ok|' + (had ? 'Your new code works now, and the old one has stopped.' : 'Your code works now.') + ' It hides again in a minute; Show brings it back whenever you need it.';
        drawTc(); hideSoon();
        var b = document.getElementById('nimTcBanner');
        if (b) b.innerHTML = '';
        return;
      }
      MSG = 'err|' + esc(r.error || 'No code was made. Try again.');
      drawTc();
    });
  }
  function showCode(btn) {
    if (tcValue) { tcValue = ''; tcFresh = false; MSG = ''; if (tcHideT) clearTimeout(tcHideT); drawTc(); return; }
    if (busy) return;
    busy = true;
    btn.disabled = true;
    call('POST', '/tech/techcode/show').then(function (r) {
      busy = false;
      if (r.status === 200 && r.json && r.json.code) { tcValue = r.json.code; TC = r.json.state || TC; MSG = ''; drawTc(); hideSoon(); return; }
      MSG = 'err|' + esc(r.error || 'Your code could not be shown. Try again.');
      drawTc();
    });
  }
  // The banner's Get a New Code lands here (#my-tech-code): bring the card into view and, for a code that ends soon or has
  // ended, open the New Code confirm straight away.
  function fromBanner() {
    if (String(window.location.hash || '') !== '#my-tech-code') return;
    var card = $('my-tech-code');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (TC && (TC.state === 'warn' || TC.state === 'expired')) { CONFIRM = true; drawTc(); }
    try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) { /* the hash stays */ }
  }
  window.addEventListener('hashchange', fromBanner);
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-tc]') : null;
    if (!t || !t.closest('#my-tech-code')) return;
    var k = t.getAttribute('data-tc');
    if (k === 'new') newCode();
    else if (k === 'make') make(t);
    else if (k === 'cancel') { CONFIRM = false; drawTc(); }
    else if (k === 'show') showCode(t);
    else if (k === 'open') { OPEN = !OPEN; drawTc(); }
  });

  // ---------- 5-Minute Code ----------
  function left() { return shown ? Math.max(0, Math.round((new Date(shown.expiresAt).getTime() - Date.now()) / 1000)) : 0; }
  function draw(msg) {
    var s = left();
    if (shown && s > 0) {
      pinBox.innerHTML = '<span class="code tn" aria-live="polite">' + esc(shown.code.slice(0, 3) + ' ' + shown.code.slice(3)) + '</span><span>Type it on the device. It works on one device for <b class="tn" id="ovCodeLeft">' +
        Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2) + '</b>.</span><span class="end"><button class="btn btn-secondary btn-sm" type="button" id="ovCodeNew">Get Another 5-Minute Code</button></span>';
    } else {
      if (shown) expiredPin = true;
      shown = null;
      pinBox.innerHTML = (msg || '') + '<span>' + (expiredPin ? 'That code expired. ' : '') + 'No code with you? A 5-minute code has six digits and works on one device.</span>' +
        '<span class="end"><button class="btn btn-secondary btn-sm" type="button" id="ovCodeNew">' + (expiredPin ? 'Get a New 5-Minute Code' : 'Get a 5-Minute Code') + '</button></span>';
    }
    document.getElementById('ovCodeNew').addEventListener('click', makePin);
  }
  function makePin() {
    this.disabled = true;
    this.textContent = 'Making...';
    call('POST', '/tech/code').then(function (r) {
      if (r.status === 200 && r.json && r.json.code) { shown = r.json; expiredPin = false; draw(); start(); return; }
      shown = null;
      draw('<span class="nim-msg err">' + esc(r.error || 'No code was made. Try again.') + '</span>');
    });
  }
  function start() {
    if (tick) clearInterval(tick);
    tick = setInterval(function () {
      var s = left(), el = document.getElementById('ovCodeLeft');
      if (s <= 0) { clearInterval(tick); tick = null; draw(); return; }
      if (el) el.textContent = Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
    }, 1000);
  }
  if (API) { draw(); loadTc(fromBanner); }
  else { pinBox.innerHTML = '<span>The Nimbus API is not on this instance yet.</span>'; tcBox.innerHTML = '<p class="say">The Nimbus API is not on this instance yet.</p>'; }
})();
