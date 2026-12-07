#!/usr/bin/env node
// Builds the Nimbus ServiceNow pages from servicenow/ui_src into servicenow/ui_pages, ready for
// IntuneSync's tools/sn_push.js (which adds the theme runtime, shared CSS and js_min):
//   node servicenow/tools/nim_pages.js [name ...]      # e.g. claim job (default: every page)
// ui_src/chrome.html is IntuneSync's page chrome (head, page gate, sidebar with the add-on and nav
// lines). ui_src/nimbus.css is shared by every Nimbus page. ui_src/<name>.html holds one page:
//   <!--@meta title="Claim a device" role="x_intune_imaging"-->
//   <!--@css--> page styles <!--@eval--> Jelly g:evaluate blocks <!--@body--> page markup
// ui_src/<name>.client.js becomes ui_pages/intune_imaging_<name>/client_script.js.
// Optional <!--@pagecss--> section: page styles that ride in the client script instead of the markup, for a page whose
// inline styles would push the pushed html past ServiceNow's 200,000-character limit (sn_push adds about 130,000 chars of
// shared and theme CSS). The client script adds them at load with insertRule right after a marker rule at the end of the
// page's own styles, so they keep exactly the place in the cascade that <!--@css--> would give them. sn_push also writes a
// button guard from a page's own styles (theme_dark.js protectButtons, at the end of the first style block); the guard for
// these rules is built here the same way and appended at the end of that block, so the result matches an inline build.
// Checks the Jelly rules (no raw & or < in inline script or style, no > in style), the size budget
// and the no em dash rule, and refuses to write a page that breaks them.
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const src = path.join(root, 'ui_src');
const out = path.join(root, 'ui_pages');
const chrome = fs.readFileSync(path.join(src, 'chrome.html'), 'utf8');
const shared = fs.readFileSync(path.join(src, 'nimbus.css'), 'utf8');
const names = process.argv.slice(2).length ? process.argv.slice(2)
  : fs.readdirSync(src).filter((f) => /^[a-z_]+\.html$/.test(f) && f !== 'chrome.html').map((f) => f.replace('.html', ''));

function section(text, name) {
  const m = new RegExp('<!--@' + name + '-->([\\s\\S]*?)(?=<!--@|$)').exec(text);
  return m ? m[1].trim() : '';
}
// Top-level CSS rules (an @media or @keyframes block is one rule), for insertRule.
function cssRules(css) {
  const rules = [];
  let depth = 0, start = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) { const r = css.slice(start, i + 1).trim(); if (r) rules.push(r); start = i + 1; }
  }
  if (depth !== 0 || css.slice(start).trim()) throw new Error('unbalanced braces in @pagecss');
  return rules;
}
const PAGECSS_MARK = '#nim-pagecss-at{--nim-pagecss:1}';
// IntuneSync's theme tools (laptop only, like sn_push): colours tokenised first, as sn_push does to the markup, then the guard.
function pageCssParts(css) {
  const D = require(path.resolve(root, '..', '..', 'IntuneSync-Dev', 'tools', 'theme_dark.js'));
  const own = D.tokeniseColours(css).src;
  // The guard is built per width query: protectButtons reads a block's inner rules as plain rules, so a phone-only button
  // style inside @container or @media would otherwise be restated for every width (the phone pill reached desktop).
  const flat = [], wrapped = [];
  cssRules(own).forEach((r) => {
    const m = /^(@(?:container|media)[^{]*)\{([\s\S]*)\}$/.exec(r);
    if (!m) { flat.push(r); return; }
    const g = D.protectButtons(m[2], D.DARK_CSS).trim();
    if (g) wrapped.push(m[1].trim() + '{' + g + '}');
  });
  const guard = (D.protectButtons(flat.join('\n'), D.DARK_CSS) + '\n' + wrapped.join('\n') + '\n' + D.retintGradients(own)).replace(/\/\*[\s\S]*?\*\//g, '');
  return { rules: cssRules(own), guard: cssRules(guard) };
}
function pageCssLoader(parts) {
  // < > and & escaped so the client script never holds markup or a CDATA end.
  const esc = (v) => JSON.stringify(v).replace(/[<>&]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const data = esc(parts.rules), guard = esc(parts.guard);
  return [
    '// The page styles kept out of the page markup (size limit), added where the page\'s own styles end; see nim_pages.js.',
    '(function () {',
    '  var R = ' + data + ', G = ' + guard + ', ss = document.styleSheets, sh = null, at = -1, i, k, rs;',
    '  for (i = 0; i < ss.length && !sh; i++) {',
    '    try { rs = ss[i].cssRules; } catch (e) { continue; }',
    "    for (k = 0; k < rs.length; k++) if (rs[k].selectorText === '#nim-pagecss-at') { sh = ss[i]; at = k + 1; break; }",
    '  }',
    "  if (!sh) { var el = document.createElement('style'); el.textContent = R.concat(G).join('\\n'); document.head.appendChild(el); return; }",
    '  for (i = 0; i < R.length; i++) { try { sh.insertRule(R[i], at); at++; } catch (e2) { /* dropped, as the parser would */ } }',
    '  for (i = 0; i < G.length; i++) { try { sh.insertRule(G[i], sh.cssRules.length); } catch (e3) { /* dropped, as the parser would */ } }',
    '})();',
    ''
  ].join('\n');
}
let bad = 0;
for (const name of names) {
  const page = 'intune_imaging_' + name;
  const text = fs.readFileSync(path.join(src, name + '.html'), 'utf8');
  const meta = /<!--@meta title="([^"]+)" role="([a-z_]+)"-->/.exec(text);
  if (!meta) { console.error(name + ': missing @meta'); bad++; continue; }
  const pageCss = section(text, 'pagecss').replace(/\/\*[\s\S]*?\*\//g, '');
  const css = (shared + '\n' + section(text, 'css')).replace(/\/\*[\s\S]*?\*\//g, '') + (pageCss ? '\n' + PAGECSS_MARK : '');
  const html = chrome
    .split('{{TITLE}}').join(meta[1]).split('{{PAGE}}').join(page).split('{{ROLE}}').join(meta[2])
    .replace('{{CSS}}', () => css).replace('{{EVAL}}', () => section(text, 'eval')).replace('{{BODY}}', () => section(text, 'body'));
  // The Jelly checks cover this page's own parts; the chrome is IntuneSync's and passes its own lint.
  const own = '<style>' + css + '</style>' + section(text, 'eval') + section(text, 'body');
  const problems = [];
  if (html.indexOf('\u2014') > -1) problems.push('em dash');
  if (html.length >= 190000) problems.push('size ' + html.length);
  if (/\{\{[A-Z]+\}\}/.test(html)) problems.push('unfilled placeholder');
  own.replace(/<style[^>]*>([\s\S]*?)<\/style>/g, (m, b) => { if (/[&<>]/.test(b)) problems.push('raw & < or > in a style block'); });
  own.replace(/<script[^>]*>([\s\S]*?)<\/script>/g, (m, b) => { if (/&(?!#?\w+;)|</.test(b)) problems.push('raw & or < in an inline script'); });
  own.replace(/<g:evaluate[^>]*>([\s\S]*?)<\/g:evaluate>/g, (m, b) => { if (/&(?!#?\w+;)|</.test(b)) problems.push('raw & or < in g:evaluate'); });
  if (problems.length) { console.error(page + ': ' + [...new Set(problems)].join(', ')); bad++; continue; }
  fs.mkdirSync(path.join(out, page), { recursive: true });
  fs.writeFileSync(path.join(out, page, 'html.html'), html);
  const cjs = path.join(src, name + '.client.js');
  // ui_src/shared.client.js (in-page dialogs) goes in front of every page's own client script.
  const sharedJs = path.join(src, 'shared.client.js');
  const client = (pageCss ? pageCssLoader(pageCssParts(pageCss)) : '') +
    (fs.existsSync(cjs) ? (fs.existsSync(sharedJs) ? fs.readFileSync(sharedJs, 'utf8') + '\n' : '') + fs.readFileSync(cjs, 'utf8') : '');
  if (client.indexOf('\u2014') > -1) { console.error(page + ': em dash in client script'); bad++; continue; }
  fs.writeFileSync(path.join(out, page, 'client_script.js'), client);
  console.log(page + ': ' + html.length + ' chars');
}
process.exit(bad ? 1 : 0);
