#!/usr/bin/env node
// Registers the Nimbus "Imaging" section in IntuneSync's menu (system property intunesync.addons,
// docs/06-intunesync-addon-hook.md). Merges the "nimbus" entry into the JSON array and never touches
// another add-on's entry. Items are added only for pages that exist on the instance.
//   node servicenow/tools/nim_addons.js            # show what would change (read only)
//   node servicenow/tools/nim_addons.js --write    # merge and save
// Signs in as SN_USER from <root>\IntuneSync-Dev\.env (or --env); never prints the credentials.
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');

const argv = process.argv.slice(2);
const write = argv.includes('--write');
const ei = argv.indexOf('--env');
const envFile = ei > -1 ? argv[ei + 1] : path.resolve(__dirname, '..', '..', '..', 'IntuneSync-Dev', '.env');
const env = {};
for (const line of fs.readFileSync(envFile, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
}
const host = String(env.SN_INSTANCE || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^([^.]+)$/, '$1.service-now.com');
const auth = 'Basic ' + Buffer.from(env.SN_USER + ':' + env.SN_PASS).toString('base64');

const PROP = 'intunesync.addons';
// The menu, in three sections, in order (the owner, 2026-12-04: "better categorize the imaging menu"). Each section is its own
// add-on entry placed right after Hardware, in this order (IntuneSync keeps entries with the same "after" in "order").
// Only items whose page exists are registered. The Enrollment Repairs row stays in the first entry ("nimbus") after Wipes,
// where IntuneImagingUtil.syncRepairsMenu puts it back or takes it out.
const SECTIONS = [
  { id: 'nimbus', section: 'Imaging', role: 'x_intune_imaging', order: 900, items: [
    { label: 'Overview', page: 'intune_imaging_overview', icon: 'cloud' },
    { label: 'Image a Device', page: 'intune_imaging_start', icon: 'computer' },
    { label: 'Bulk Imaging', page: 'intune_imaging_bulk', icon: 'list' },
    { label: 'Jobs', page: 'intune_imaging_jobs', icon: 'list' },
    { label: 'Wipes', page: 'intune_imaging_wipes', icon: 'tasks' },
    { label: 'Enrollment Repairs', page: 'intune_imaging_repairs', icon: 'build' },
    { label: 'USB and Boot Media', page: 'intune_imaging_media', icon: 'media' }
  ] },
  { id: 'nimbus_build', section: 'Imaging Setup', role: 'x_intune_imaging_builder', order: 901, items: [
    { label: 'Task Sequences', page: 'intune_imaging_sequences', icon: 'sequences', role: 'x_intune_imaging_builder' },
    { label: 'Step Library', page: 'intune_imaging_steps', icon: 'tasks', role: 'x_intune_imaging_builder' },
    { label: 'Content Library', page: 'intune_imaging_content', icon: 'build', role: 'x_intune_imaging_builder' },
    { label: 'Dashboards', page: 'intune_imaging_dashboards', icon: 'dashboard', role: 'x_intune_imaging_builder' }
  ] },
  { id: 'nimbus_admin', section: 'Imaging Admin', role: 'x_intune_imaging_admin', order: 902, items: [
    { label: 'Status', page: 'intune_imaging_status', icon: 'dashboard', role: 'x_intune_imaging_admin' },
    { label: 'Insights', page: 'intune_imaging_insights', icon: 'dashboard', role: 'x_intune_imaging_admin' },
    { label: 'Enrollment Package', page: 'intune_imaging_package', icon: 'media', role: 'x_intune_imaging_admin' },
    { label: 'Settings', page: 'intune_imaging_settings', icon: 'settings', role: 'x_intune_imaging_admin' }
  ] }
];
const NIMBUS_IDS = SECTIONS.map((s) => s.id);

function call(method, p, body) {
  return new Promise((resolve, reject) => {
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const headers = { Accept: 'application/json', Authorization: auth };
    if (data) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = data.length; }
    const req = https.request({ host, path: p, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, json, text });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

(async () => {
  const pages = await call('GET', '/api/now/table/sys_ui_page?sysparm_fields=name&sysparm_query=nameSTARTSWITHintune_imaging_');
  if (pages.status !== 200) throw new Error('page list failed: HTTP ' + pages.status);
  const have = new Set(pages.json.result.map((r) => r.name));
  // Settings, Advanced, Features: the Enrollment Repairs row is left out while nimbus.repairs.page_enabled is off (the default),
  // as the Settings switch does on the instance (IntuneImagingUtil.syncRepairsMenu).
  const rs = await call('GET', '/api/now/table/u_intune_img_setting?sysparm_fields=u_value&sysparm_query=u_name=nimbus.repairs.page_enabled');
  if (rs.status !== 200) throw new Error('setting read failed: HTTP ' + rs.status);
  const repairsOn = /^(true|yes|1)$/i.test(String(((rs.json.result || [])[0] || {}).u_value || ''));
  console.log('Enrollment Repairs page: ' + (repairsOn ? 'on' : 'off (row left out)'));
  // IntuneSync places an add-on section right after the named built-in section (main, hardware, software, security, administration).
  const entries = SECTIONS.map((s) => ({ id: s.id, section: s.section, role: s.role, order: s.order, after: 'hardware',
    items: s.items.filter((i) => have.has(i.page) && (repairsOn || i.page !== 'intune_imaging_repairs')) }))
    .filter((e) => e.items.length);

  const r = await call('GET', '/api/now/table/sys_properties?sysparm_fields=sys_id,name,value&sysparm_query=name=' + PROP);
  if (r.status !== 200) throw new Error('property read failed: HTTP ' + r.status);
  const row = r.json.result[0];
  let list = [];
  if (row && String(row.value || '').trim()) {
    try { list = JSON.parse(row.value); } catch (e) { throw new Error(PROP + ' is not valid JSON; fix it by hand first, nothing was changed'); }
    if (!Array.isArray(list)) throw new Error(PROP + ' is not a JSON array; nothing was changed');
  }
  const mine = (x) => x && NIMBUS_IDS.indexOf(x.id) > -1;
  const others = list.filter((x) => !mine(x));
  const before = list.filter(mine);
  // Nimbus's entries take the place of the first one already there (or go at the end); other add-ons keep theirs untouched.
  const at = list.findIndex(mine);
  const merged = at > -1 ? list.slice(0, at).filter((x) => !mine(x)).concat(entries, list.slice(at).filter((x) => !mine(x))) : list.concat(entries);
  const value = JSON.stringify(merged);
  console.log('Pages installed: ' + ([...have].sort().join(', ') || 'none'));
  console.log('Other add-on entries kept: ' + others.length);
  console.log('Nimbus entries before: ' + JSON.stringify(before));
  console.log('Nimbus entries after:  ' + JSON.stringify(entries));
  if (!write) { console.log('Read only. Run with --write to save.'); return; }
  if (JSON.stringify(before) === JSON.stringify(entries)) { console.log('No change.'); return; }
  let w;
  if (row) w = await call('PATCH', '/api/now/table/sys_properties/' + row.sys_id, { value });
  else w = await call('POST', '/api/now/table/sys_properties', { name: PROP, type: 'string', value,
    description: 'IntuneSync add-on menu sections (JSON array). Each add-on owns its own entry.' });
  if (w.status !== 200 && w.status !== 201) throw new Error('save failed: HTTP ' + w.status);
  const check = await call('GET', '/api/now/table/sys_properties?sysparm_fields=value&sysparm_query=name=' + PROP);
  const saved = JSON.parse(check.json.result[0].value);
  if (saved.length !== merged.length) throw new Error('read-back mismatch');
  console.log('Saved. Entries now: ' + saved.map((x) => x.id || '?').join(', '));
})().catch((e) => { console.error(e.message); process.exit(1); });
