#!/usr/bin/env node
// Nimbus add-on update set builder (Node 18+, no dependencies). The IntuneSync way: one importable
// update set, in the format of IntuneSync's tools/build_full_updateset.js, that an admin imports in
// System Update Sets > Retrieved Update Sets > Import Update Set from XML, previews and commits.
// Committing needs no security_admin elevation, which is why the ACLs ship here.
//
//   node servicenow/tools/nim_build_updateset.js              read dev sys_ids, write both files
//   node servicenow/tools/nim_build_updateset.js --offline    no instance at all: generated sys_ids only
//   options: --version <v> (default servicenow/addon.json)   --env <file>   --verbose
//
// Writes (dist/ is gitignored):
//   dist/Nimbus_addon_<version>.xml   every Nimbus record: roles, tables, dictionary, labels, choices,
//                                     the IMG number, Script Includes, business rules, the nimbus REST
//                                     API and its resources, every ACL with its roles, the intune_imaging_*
//                                     UI pages as dev serves them (read back, so sn_push's shared CSS and
//                                     runtime tag match), the "Nimbus:" scheduled jobs (Run as empty), and
//                                     the Nimbus settings as names and descriptions only (no value: the
//                                     built-in defaults apply until an admin sets one; no nimbus.state.*).
//                                     No credentials, no variables, no task sequences, no lab data.
//   dist/Nimbus_menu_<version>.js     the "nimbus" entry of intunesync.addons as a background script that
//                                     merges it (a property holds every add-on, so an update set cannot).
//                                     The task sequences and their data move with nim_build_datamove.js.
//   dist/Nimbus_acls_<version>.xml    only the roles and the ACLs (with their role links), for dev,
//                                     where nim_push.js deployed everything else.
//   dist/Nimbus_addon_<version>.manifest.json   every record: set, table, update name, sys_id, on dev.
//
// Update sets match records by sys_id, so every record reuses the sys_id it already has on dev
// (read only, by natural key); a record dev does not have gets md5('nimbus|' + key). Reading dev
// needs SN_INSTANCE in DEV_HOSTS (from <root>\IntuneSync-Dev\.env); the tool only ever sends GET.
// It refuses to put anything in the set that is not a Nimbus record. Credentials are never printed.
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const D = require('./nim_defs.js');

const DEV_HOSTS = ['example.service-now.com'];
const ROOT = D.ROOT;
const DIST = path.join(ROOT, 'dist');
const NUL = String.fromCharCode(0);
const args = parseArgs(process.argv.slice(2));
const ADDON = D.readJson('addon.json');
const VERSION = String(args.version || ADDON.version);
const OFFLINE = !!args.offline;
const VERBOSE = !!args.verbose;
const ENV_FILE = args.env || process.env.NIMBUS_ENV || path.resolve(ROOT, '..', '..', 'IntuneSync-Dev', '.env');
if (!/^[0-9A-Za-z][0-9A-Za-z.-]*$/.test(VERSION)) die('bad version ' + VERSION);
const SET_NAME_FULL = ADDON.name + ' ' + VERSION;
const SET_NAME_ACLS = ADDON.name + ' ' + VERSION + ' (roles and ACLs only)';

function parseArgs(list) {
  const out = {};
  for (let i = 0; i < list.length; i++) {
    if (!list[i].startsWith('--')) continue;
    const k = list[i].slice(2);
    if (list[i + 1] && !list[i + 1].startsWith('--')) { out[k] = list[i + 1]; i++; } else out[k] = true;
  }
  return out;
}
function die(m) { console.error('nim_build_updateset: ' + m); process.exit(2); }
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');

// ---------- dev, read only ----------
let HOST = '', AUTH = '', SN_USER = '';
function loadEnv(file) {
  if (!fs.existsSync(file)) die('No .env at ' + file + ' (use --env, or --offline)');
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return out;
}
function get(p) {
  return new Promise((resolve, reject) => {
    const req = https.request({ host: HOST, path: p, method: 'GET', headers: { Accept: 'application/json', Authorization: AUTH }, timeout: 120000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        if (res.statusCode >= 300) return reject(new Error(`GET ${p.split('?')[0]} answered ${res.statusCode}`.split(SN_USER || NUL).join('<deploy account>')));
        resolve(json && json.result !== undefined ? json.result : json);
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}
const enc = encodeURIComponent;
const rows = (table, query, fields) => get(`/api/now/table/${table}?sysparm_query=${enc(query)}&sysparm_fields=${enc(fields)}` +
  '&sysparm_limit=10000&sysparm_exclude_reference_link=true');

// ---------- the records ----------
const recs = [];   // { table, key, fields, acls (also in the ACL set), choices (sys_choice only) }
const byKey = {};
function add(table, key, fields, extra) {
  const r = Object.assign({ table, key: table + '|' + key, fields }, extra || {});
  if (byKey[r.key]) die('duplicate natural key ' + r.key);
  byKey[r.key] = r;
  recs.push(r);
  return r;
}
const ref = (r) => '@' + r.key;   // replaced by the record's sys_id once ids are known

const rolesDef = D.readJson('roles.json');
const roleRec = {};
for (const r of rolesDef.roles) {
  roleRec[r.name] = add('sys_user_role', r.name, { name: r.name, description: r.description, elevated_privilege: 'false', grantable: 'true',
    can_delegate: 'true', scoped_admin: 'false' }, { acls: true });
}
for (const c of rolesDef.contains) {
  if (!roleRec[c.role] || !roleRec[c.contains]) die(`roles.json: contains ${c.role} > ${c.contains} names a role it does not define`);
  add('sys_user_role_contains', c.role + '>' + c.contains, { role: ref(roleRec[c.role]), contains: ref(roleRec[c.contains]) },
    { acls: true, target: c.contains + '.' + c.role });
}

const tablesDef = D.readJson('tables.json');
const numberRec = {};
for (const n of tablesDef.numbers) {
  numberRec[n.table] = add('sys_number', n.table, { category: n.table, prefix: n.prefix, maximum_digits: String(n.digits), number: String(n.start) },
    { target: n.prefix });
}
for (const t of tablesDef.tables) {
  const f = { name: t.name, label: t.label, super_class: '', is_extendable: 'false', create_access_controls: 'false' };
  if (numberRec[t.name]) f.number_ref = ref(numberRec[t.name]);
  add('sys_db_object', t.name, f);
  add('sys_dictionary', t.name + '.', { name: t.name, element: '', internal_type: 'collection', max_length: '40', column_label: '' });
  add('sys_documentation', t.name + '..en', { name: t.name, element: '', language: 'en', label: t.label, plural: t.label + 's' });
  for (const fd of t.fields) {
    add('sys_dictionary', t.name + '.' + fd.n, Object.assign({ name: t.name, element: fd.n }, D.fieldDict(t, fd)));
    add('sys_documentation', t.name + '.' + fd.n + '.en', { name: t.name, element: fd.n, language: 'en', label: fd.l, plural: fd.l });
    if (fd.choices) add('sys_choice', t.name + '.' + fd.n, { name: t.name, element: fd.n }, { choices: D.choiceRows(fd), target: t.label + '.' + fd.l });
  }
}

const aclRec = {};
const aclKey = (a) => `${a.type}|${a.name}|${a.op}`;
for (const a of D.aclDefs()) {
  const r = add('sys_security_acl', aclKey(a), Object.assign({ name: a.name, operation: a.op, type: a.type, description: D.aclDescription(a) }, D.aclWanted(a)),
    { acls: true, acl: a });
  aclRec[aclKey(a)] = r;
  for (const role of a.roles) {
    add('sys_security_acl_role', aclKey(a) + '>' + role, { sys_security_acl: ref(r), sys_user_role: ref(roleRec[role]) },
      { acls: true, target: a.name + '.' + role });
  }
}

for (const s of D.readJson('script_includes/script_includes.json').records) {
  add('sys_script_include', s.name, Object.assign({ name: s.name }, D.scriptIncludeFields(s)));
}
for (const r of D.readJson('business_rules/business_rules.json').records) {
  add('sys_script', r.collection + '/' + r.name, Object.assign({ name: r.name, collection: r.collection, priority: '100' }, D.ruleFields(r)));
}
const api = D.readJson('rest/api.json');
const defRec = add('sys_ws_definition', api.definition.service_id, Object.assign({ service_id: api.definition.service_id }, D.restDefFields(api.definition)));
const restAcl = D.restAclByHandler();
for (const r of api.resources) {
  const f = Object.assign({ name: r.name, web_service_definition: ref(defRec) }, D.restOpFields(r));
  if (restAcl[r.handler]) {
    const acl = aclRec[`REST_Endpoint|${restAcl[r.handler]}|execute`];
    if (!acl) die(`acls.json rest: no ACL ${restAcl[r.handler]}`);
    f.requires_acl_authorization = 'true';
    f.enforce_acl = ref(acl);
  }
  add('sys_ws_operation', api.definition.service_id + '/' + r.name, f);
}
// Settings: names, types and descriptions only. No u_value element, so a later version of this
// set never overwrites a value an admin set; until then the built-in defaults apply.
for (const s of D.readJson('seed/settings.json').records) {
  if (/^nimbus\.state\./.test(s.u_name)) continue;   // live state rows never ship (docs/19, 4.2)
  add('u_intune_img_setting', s.u_name, { u_name: s.u_name, u_type: s.u_type, u_description: s.u_description }, { target: s.u_name });
}

// ---------- only Nimbus records ----------
const NIMBUS_ROLE = /^x_intune_imaging(_[a-z]+)?$/;
const REST_ACLS = new Set(Object.keys(D.readJson('acls.json').rest || {}));
function nimbusTable(t) { return /^u_intune_img_[a-z_]+$/.test(String(t || '')); }
function isNimbus(r) {
  const f = r.fields;
  const target = (v) => byKey[String(v).slice(1)];
  switch (r.table) {
    case 'sys_user_role': return NIMBUS_ROLE.test(f.name);
    case 'sys_user_role_contains': return [f.role, f.contains].every((v) => target(v) && target(v).table === 'sys_user_role');
    case 'sys_security_acl': return r.acl.roles.every((x) => NIMBUS_ROLE.test(x)) &&
      (r.acl.type === 'REST_Endpoint' ? REST_ACLS.has(f.name) : nimbusTable(String(f.name).split('.')[0]));
    case 'sys_security_acl_role': return !!(target(f.sys_security_acl) && target(f.sys_user_role) && target(f.sys_user_role).table === 'sys_user_role');
    case 'sys_db_object': case 'sys_dictionary': case 'sys_documentation': case 'sys_choice': return nimbusTable(f.name);
    case 'sys_number': return nimbusTable(f.category);
    case 'sys_script_include': return /^IntuneImaging[A-Za-z]*$/.test(f.name);
    case 'sys_script': return /^Nimbus: /.test(f.name) && nimbusTable(f.collection);
    case 'sys_ws_definition': return f.service_id === 'nimbus';
    case 'sys_ws_operation': return f.web_service_definition === ref(defRec);
    case 'sys_ui_page': return /^intune_imaging_[a-z_]+$/.test(f.name);
    case 'sysauto_script': return /^Nimbus: /.test(f.name);
    case 'u_intune_img_setting': return /^nimbus\.[a-z0-9_.]+$/.test(f.u_name) && !/^nimbus\.state\./.test(f.u_name);
    default: return false;
  }
}
function checkForeign() {
  const foreign = recs.filter((r) => !isNimbus(r));
  if (foreign.length) die('records that are not Nimbus records: ' + foreign.map((r) => r.key).join(', '));
}

// ---------- sys_ids: dev's, else generated ----------
async function devIds() {
  const ids = {};
  const dups = [];
  const info = {};
  const put = (key, id) => { if (!id) return; if (ids[key] && ids[key] !== id) { dups.push(key); return; } ids[key] = id; };
  const roleNames = rolesDef.roles.map((r) => r.name);
  (await rows('sys_user_role', 'nameIN' + roleNames.join(','), 'sys_id,name')).forEach((x) => put('sys_user_role|' + x.name, x.sys_id));
  (await rows('sys_user_role_contains', 'role.nameIN' + roleNames.join(','), 'sys_id,role.name,contains.name'))
    .forEach((x) => put('sys_user_role_contains|' + x['role.name'] + '>' + x['contains.name'], x.sys_id));
  const acls = await rows('sys_security_acl', 'nameSTARTSWITHu_intune_img_^ORnameIN' + Array.from(REST_ACLS).join(','), 'sys_id,name,operation,type');
  const aclById = {};
  acls.forEach((x) => { const k = `${x.type}|${x.name}|${x.operation}`; put('sys_security_acl|' + k, x.sys_id); aclById[x.sys_id] = k; });
  if (acls.length) {
    (await rows('sys_security_acl_role', 'sys_security_aclIN' + acls.map((x) => x.sys_id).join(','), 'sys_id,sys_security_acl,sys_user_role.name'))
      .forEach((x) => put('sys_security_acl_role|' + aclById[x.sys_security_acl] + '>' + x['sys_user_role.name'], x.sys_id));
  }
  (await rows('sys_db_object', 'nameSTARTSWITHu_intune_img_', 'sys_id,name')).forEach((x) => put('sys_db_object|' + x.name, x.sys_id));
  (await rows('sys_dictionary', 'nameSTARTSWITHu_intune_img_', 'sys_id,name,element')).forEach((x) => put('sys_dictionary|' + x.name + '.' + (x.element || ''), x.sys_id));
  (await rows('sys_documentation', 'nameSTARTSWITHu_intune_img_^language=en', 'sys_id,name,element'))
    .forEach((x) => put('sys_documentation|' + x.name + '.' + (x.element || '') + '.en', x.sys_id));
  (await rows('sys_choice_set', 'nameSTARTSWITHu_intune_img_', 'sys_id,name,element')).forEach((x) => put('sys_choice_set|' + x.name + '.' + x.element, x.sys_id));
  (await rows('sys_choice', 'nameSTARTSWITHu_intune_img_^language=en', 'sys_id,name,element,value'))
    .forEach((x) => put('sys_choice_row|' + x.name + '.' + x.element + '=' + x.value, x.sys_id));
  // category is a table name field: STARTSWITH finds nothing there, IN does.
  (await rows('sys_number', 'categoryIN' + tablesDef.numbers.map((n) => n.table).join(','), 'sys_id,category')).forEach((x) => put('sys_number|' + x.category, x.sys_id));
  (await rows('sys_script_include', 'nameSTARTSWITHIntuneImaging', 'sys_id,name')).forEach((x) => put('sys_script_include|' + x.name, x.sys_id));
  (await rows('sys_script', 'collectionSTARTSWITHu_intune_img_^nameSTARTSWITHNimbus:', 'sys_id,name,collection'))
    .forEach((x) => put('sys_script|' + x.collection + '/' + x.name, x.sys_id));
  const defs = await rows('sys_ws_definition', 'service_id=' + api.definition.service_id, 'sys_id,service_id,namespace,base_uri');
  defs.forEach((x) => { put('sys_ws_definition|' + x.service_id, x.sys_id); info.namespace = x.namespace; info.base_uri = x.base_uri; });
  if (defs.length === 1) {
    (await rows('sys_ws_operation', 'web_service_definition=' + defs[0].sys_id, 'sys_id,name'))
      .forEach((x) => put('sys_ws_operation|' + api.definition.service_id + '/' + x.name, x.sys_id));
  }
  (await rows('u_intune_img_setting', 'u_nameSTARTSWITHnimbus.', 'sys_id,u_name')).forEach((x) => put('u_intune_img_setting|' + x.u_name, x.sys_id));
  return { ids, dups, info };
}

// UI pages and scheduled jobs: exactly as they are on dev (sn_push.js builds the pages with the shared CSS and the
// runtime tag, so the deployed html and client_script are read back, not the repo copies). --offline: repo copies.
const PAGE_FIELDS = ['name', 'html', 'client_script', 'processing_script', 'category', 'description', 'direct', 'endpoint'];
const JOB_FIELDS = ['name', 'script', 'active', 'run_type', 'run_period', 'run_time', 'run_dayofweek', 'run_dayofmonth', 'run_start',
  'conditional', 'condition', 'time_zone'];
const norm = (s) => String(s == null ? '' : s).replace(/\r\n/g, '\n');
async function addPagesAndJobs(dev) {
  const localPages = fs.readdirSync(path.join(ROOT, 'ui_pages')).filter((n) => /^intune_imaging_[a-z_]+$/.test(n)).sort();
  const jobsDef = D.readJson('scheduled_jobs/scheduled_jobs.json').records;
  if (OFFLINE) {
    console.log('[WARN] --offline: UI pages from the repo copies (not what sn_push deployed) and jobs from scheduled_jobs.json');
    for (const n of localPages) {
      const dir = path.join(ROOT, 'ui_pages', n);
      add('sys_ui_page', n, { name: n, html: norm(fs.readFileSync(path.join(dir, 'html.html'), 'utf8')),
        client_script: norm(fs.readFileSync(path.join(dir, 'client_script.js'), 'utf8')), processing_script: '', category: 'general', description: '', direct: 'false', endpoint: '' });
    }
    for (const j of jobsDef) {
      add('sysauto_script', j.name, { name: j.name, script: D.readText('scheduled_jobs/' + j.file), active: 'true',
        run_type: j.minutes ? 'periodically' : 'daily', run_period: j.minutes ? '1970-01-01 00:' + String(j.minutes).padStart(2, '0') + ':00' : '',
        run_time: j.daily ? '1970-01-01 ' + j.daily : '', run_dayofweek: '', run_dayofmonth: '1', run_start: '', conditional: 'false', condition: '', time_zone: '' });
    }
    return;
  }
  const pages = await rows('sys_ui_page', 'nameSTARTSWITHintune_imaging_^ORDERBYname', 'sys_id,' + PAGE_FIELDS.join(','));
  const devNames = pages.map((p) => p.name);
  const missing = localPages.filter((n) => devNames.indexOf(n) < 0);
  const extra = devNames.filter((n) => localPages.indexOf(n) < 0);
  if (missing.length) die('pages in the repo that dev does not have (deploy them first): ' + missing.join(', '));
  if (extra.length) die('pages on dev that the repo does not have: ' + extra.join(', '));
  for (const p of pages) {
    const f = {};
    PAGE_FIELDS.forEach((k) => { f[k] = norm(p[k]); });
    if (f.client_script.indexOf(']]>') > -1) die(p.name + ': the deployed client script contains ]]> (ends the Jelly CDATA)');
    dev.ids['sys_ui_page|' + p.name] = p.sys_id;
    add('sys_ui_page', p.name, f, { target: p.name });
  }
  const jobs = await rows('sysauto_script', 'nameSTARTSWITHNimbus: ^ORDERBYname', 'sys_id,' + JOB_FIELDS.join(','));
  for (const j of jobsDef) {
    const d = jobs.filter((x) => x.name === j.name);
    if (d.length !== 1) die('scheduled job "' + j.name + '" found ' + d.length + ' times on dev');
    if (norm(d[0].script).trim() !== D.readText('scheduled_jobs/' + j.file).trim()) die('scheduled job "' + j.name + '" on dev differs from scheduled_jobs/' + j.file + ' (run nim_push first)');
    const f = {};
    JOB_FIELDS.forEach((k) => { f[k] = norm(d[0][k]); });
    f.run_as = '';   // dev's deploy account: Prod runs the job as the system
    dev.ids['sysauto_script|' + j.name] = d[0].sys_id;
    add('sysauto_script', j.name, f, { target: j.name });
  }
  if (jobs.length !== jobsDef.length) die('dev has ' + jobs.length + ' "Nimbus:" scheduled jobs, scheduled_jobs.json lists ' + jobsDef.length);
}

// The menu: intunesync.addons is one JSON property shared by every add-on, so an update set (which replaces a whole
// record) cannot merge into it. The Nimbus entries (one per menu section: ids nimbus and nimbus_*) ship as a short
// background script that merges them instead.
function menuScript(entries) {
  const json = JSON.stringify(entries, null, 1).replace(/[^\x20-\x7e\n]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  return [
    '// Nimbus ' + VERSION + ': adds the Imaging sections to the IntuneSync menu (system property intunesync.addons).',
    '// Run in Scripts - Background after the Nimbus update set is committed. It merges the Nimbus entries (ids nimbus and',
    '// nimbus_*) into the JSON array and keeps every other add-on\'s entry as it is. Menu rows whose page is not on this',
    '// instance are left out. DRY_RUN true (the default) only reports; set it to false to save.',
    'var DRY_RUN = true;',
    '// Pages to keep out of the menu on this instance, for example [\'intune_imaging_bulk\'] until Bulk Imaging is proven (D10).',
    'var HIDE_PAGES = [];',
    'var ENTRIES = ' + json + ';',
    '(function () {',
    '    var PROP = \'intunesync.addons\';',
    '    var out = [];',
    '    var want = [];',
    '    for (var e = 0; e < ENTRIES.length; e++) {',
    '        var items = [];',
    '        for (var i = 0; i < ENTRIES[e].items.length; i++) {',
    '            var it = ENTRIES[e].items[i];',
    '            var hidden = false;',
    '            for (var h = 0; h < HIDE_PAGES.length; h++) if (HIDE_PAGES[h] === it.page) hidden = true;',
    '            var pg = new GlideRecord(\'sys_ui_page\');',
    '            pg.addQuery(\'name\', it.page);',
    '            pg.query();',
    '            if (hidden) out.push(\'Left out (HIDE_PAGES): \' + it.label);',
    '            else if (!pg.next()) out.push(\'Left out (no page on this instance): \' + it.label + \' (\' + it.page + \')\');',
    '            else items.push(it);',
    '        }',
    '        var one = {};',
    '        for (var k in ENTRIES[e]) if (ENTRIES[e].hasOwnProperty(k)) one[k] = ENTRIES[e][k];',
    '        one.items = items;',
    '        if (items.length) want.push(one); else out.push(\'Section left out (no rows): \' + one.section);',
    '    }',
    '    var gr = new GlideRecord(\'sys_properties\');',
    '    gr.addQuery(\'name\', PROP);',
    '    gr.query();',
    '    var have = gr.next();',
    '    var list = [];',
    '    var raw = have ? String(gr.getValue(\'value\') || \'\') : \'\';',
    '    if (raw.replace(/\\s/g, \'\')) {',
    '        try { list = JSON.parse(raw); } catch (e) { gs.print(PROP + \' is not valid JSON. Nothing was changed.\'); return; }',
    '        if (Object.prototype.toString.call(list) !== \'[object Array]\') { gs.print(PROP + \' is not a JSON array. Nothing was changed.\'); return; }',
    '    }',
    '    var merged = list.slice(0), others = 0, changed = 0;',
    '    for (var j = 0; j < list.length; j++) {',
    '        var id = list[j] ? String(list[j].id || \'\') : \'\';',
    '        if (id !== \'nimbus\' && id.indexOf(\'nimbus_\') !== 0) others++;',
    '    }',
    '    for (var w = 0; w < want.length; w++) {',
    '        var at = -1;',
    '        for (var m = 0; m < merged.length; m++) if (merged[m] && merged[m].id === want[w].id) at = m;',
    '        var before = at > -1 ? JSON.stringify(merged[at]) : \'\';',
    '        var after = JSON.stringify(want[w]);',
    '        if (before === after) { out.push(\'Present, no change: \' + want[w].section + \' (\' + want[w].items.length + \' rows)\'); continue; }',
    '        changed++;',
    '        out.push((at > -1 ? \'Replace: \' : \'Add: \') + want[w].section + \' (\' + want[w].items.length + \' rows)\');',
    '        out.push(\'  before: \' + (before || \'none\'));',
    '        out.push(\'  after:  \' + after);',
    '        if (at > -1) merged[at] = want[w]; else merged.push(want[w]);',
    '    }',
    '    for (var s = 0; s < list.length; s++) {',
    '        var sid = list[s] ? String(list[s].id || \'\') : \'\';',
    '        var known = false;',
    '        for (var w2 = 0; w2 < want.length; w2++) if (want[w2].id === sid) known = true;',
    '        if (!known && (sid === \'nimbus\' || sid.indexOf(\'nimbus_\') === 0)) out.push(\'Another Nimbus entry is there and was kept as it is: \' + sid);',
    '    }',
    '    out.push(\'Property \' + PROP + (have ? \' found\' : \' not found (it will be created)\') + \'; other add-on entries kept: \' + others + \'.\');',
    '    if (!changed) { out.push(\'Already present, no change.\'); gs.print(out.join(\'\\n\')); return; }',
    '    if (DRY_RUN) { out.push(\'DRY RUN: nothing was saved. Set DRY_RUN = false and run again to save.\'); gs.print(out.join(\'\\n\')); return; }',
    '    if (have) { gr.setValue(\'value\', JSON.stringify(merged)); gr.update(); }',
    '    else { gr.initialize(); gr.setValue(\'name\', PROP); gr.setValue(\'type\', \'string\'); gr.setValue(\'value\', JSON.stringify(merged));',
    '        gr.setValue(\'description\', \'IntuneSync add-on menu sections (JSON array). Each add-on owns its own entry.\'); gr.insert(); }',
    '    out.push(\'Saved. Reload an IntuneSync page to see the Imaging section.\');',
    '    gs.print(out.join(\'\\n\'));',
    '})();',
    ''
  ].join('\n');
}

const LARGE = new Set(['script', 'html', 'client_script', 'processing_script', 'xml', 'query_with', 'condition', 'operation_script']);
// Payload fields beyond what Nimbus sets, as the platform stores them (IntuneSync's list).
const DEFAULTS = {
  sys_db_object: { access: 'public', actions_access: 'false', alter_access: 'false', caller_access: '', client_scripts_access: 'false', configuration_access: 'false', create_access: 'false', create_access_controls: 'false', delete_access: 'false', is_extendable: 'false', live_feed_enabled: 'false', read_access: 'true', scriptable_table: 'false', super_class: '', update_access: 'false', user_role: '', ws_access: 'true' },
  sys_dictionary: { active: 'true', array: 'false', attributes: '', audit: 'false', choice: '', column_label: '', default_value: '', display: 'false', dynamic_creation: 'false', element_reference: 'false', function_field: 'false', mandatory: 'false', primary: 'false', read_only: 'false', reference: '', spell_check: 'false', staged: 'false', table_reference: 'false', text_index: 'false', unique: 'false', use_dynamic_default: 'false', use_reference_qualifier: 'simple', virtual: 'false', xml_view: 'false' },
  sys_documentation: { help: '', hint: '', url: '', url_target: '' },
  sys_script_include: { caller_access: '', sandbox_callable: 'false' }
};
const TYPE = {
  sys_db_object: 'Table', sys_dictionary: 'Dictionary', sys_documentation: 'Field Label', sys_choice: 'Choice list', sys_number: 'Number',
  sys_user_role: 'Role', sys_user_role_contains: 'Contains Role', sys_security_acl: 'Access Control', sys_security_acl_role: 'Access Role',
  sys_script_include: 'Script Include', sys_script: 'Business Rule', sys_ws_definition: 'Scripted REST Service',
  sys_ws_operation: 'Scripted REST Resource', sys_ui_page: 'UI Page', sysauto_script: 'Scheduled Script Execution', u_intune_img_setting: 'Nimbus Setting'
};
// Commit order: tables before their columns, labels and choices; roles before what they gate.
const ORDER = ['sys_number', 'sys_db_object', 'sys_dictionary', 'sys_documentation', 'sys_choice', 'sys_user_role', 'sys_user_role_contains',
  'sys_security_acl', 'sys_security_acl_role', 'sys_script_include', 'sys_script', 'sys_ws_definition', 'sys_ws_operation', 'sys_ui_page', 'sysauto_script',
  'u_intune_img_setting'];
const DATA_TABLES = new Set(['u_intune_img_setting']);

function x(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function cdata(s) { return '<![CDATA[' + String(s).replace(/\]\]>/g, ']]]]><![CDATA[>') + ']]>'; }
const BAD_XML_CHARS = new RegExp('[\x00-\x08\x0B\x0C\x0E-\x1F' + String.fromCharCode(0xFFFE, 0xFFFF) + ']');
function fmt(ms) { return new Date(ms).toISOString().replace('T', ' ').slice(0, 19); }
const PKG = '<sys_package display_value="Global" source="global">global</sys_package><sys_scope display_value="Global">global</sys_scope>';

function updateName(r) {
  const f = r.fields;
  if (r.table === 'sys_dictionary') return 'sys_dictionary_' + f.name + '_' + (f.element || 'null');
  if (r.table === 'sys_documentation') return 'sys_documentation_' + f.name + '_' + (f.element || '') + '_' + (f.language || 'en');
  if (r.table === 'sys_choice') return 'sys_choice_' + f.name + '_' + f.element;
  return r.table + '_' + f.sys_id;
}
function targetName(r) {
  const f = r.fields;
  if (r.target) return r.target;
  if (r.table === 'sys_dictionary') return f.name + (f.element ? '.' + f.element : '');
  if (r.table === 'sys_documentation') return f.name + (f.element ? '.' + f.element : '') + ' (' + f.label + ')';
  return f.name || f.short_description || f.sys_id;
}
function body(all, un) {
  return Object.keys(all).sort().map((k) => {
    let v = all[k];
    if (v === undefined || v === null) v = '';
    v = String(v);
    if (BAD_XML_CHARS.test(v)) die('illegal XML control character in ' + un + '.' + k);
    if (v === '') return '<' + k + '/>';
    return '<' + k + '>' + (LARGE.has(k) && /[<&]/.test(v) ? cdata(v) : x(v)) + '</' + k + '>';
  }).join('');
}
function meta(table, un, stamp, isData) {
  const m = { sys_class_name: table, sys_created_by: 'nimbus.build', sys_updated_by: 'nimbus.build', sys_created_on: stamp, sys_updated_on: stamp, sys_mod_count: '0' };
  if (!isData) Object.assign(m, { sys_update_name: un, sys_customer_update: 'false', sys_replace_on_upgrade: 'false', sys_policy: '' });
  return m;
}
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>';
function payloadOf(r, stamp) {
  const t = r.table;
  const un = updateName(r);
  if (t === 'sys_choice') {
    // The platform's own choice list format: the set, then every choice (the list as a whole).
    const f = r.fields;
    const set = Object.assign(meta('sys_choice_set', un, stamp, false), { element: f.element, name: f.name, sys_id: r.setId, sys_name: f.element });
    let xml = XML_HEAD + '<record_update><sys_choice action="INSERT_OR_UPDATE" field="' + x(f.element) + '" table="' + x(f.name) + '" version="3">' +
      '<sys_choice_set action="INSERT_OR_UPDATE">' + body(set, un) + PKG + '</sys_choice_set>';
    for (const c of r.choices) {
      const row = { dependent_value: '', element: f.element, hint: '', inactive: 'false', label: c.label, language: 'en', name: f.name, sequence: c.sequence,
        synonyms: '', sys_created_by: 'nimbus.build', sys_created_on: stamp, sys_domain: 'global', sys_domain_path: '/', sys_id: c.sys_id,
        sys_mod_count: '0', sys_updated_by: 'nimbus.build', sys_updated_on: stamp, value: c.value };
      xml += '<sys_choice action="INSERT_OR_UPDATE">' + body(row, un) + '</sys_choice>';
    }
    return { un, xml: xml + '</sys_choice></record_update>' };
  }
  const isData = DATA_TABLES.has(t);
  const all = Object.assign({}, DEFAULTS[t] || {}, r.fields, meta(t, un, stamp, isData));
  if (!isData) {
    if (t === 'sys_documentation') all.sys_name = all.label;
    else if (t === 'sys_dictionary') all.sys_name = all.element || all.name;
    else if (t === 'sys_number') all.sys_name = all.prefix;
    else if (t !== 'sys_user_role_contains' && t !== 'sys_security_acl_role') all.sys_name = all.name || '';
  }
  const inner = body(all, un) + (isData ? '' : PKG);
  if (t === 'sys_dictionary') {
    return { un, xml: XML_HEAD + '<record_update><sys_dictionary action="INSERT_OR_UPDATE" element="' + x(all.element || '') + '" table="' + x(all.name) + '">' + inner + '</sys_dictionary></record_update>' };
  }
  if (t === 'sys_documentation') {
    return { un, xml: XML_HEAD + '<record_update><sys_documentation element="' + x(all.element || '') + '" label="' + x(all.label) + '" language="' + x(all.language || 'en') + '" table="' + x(all.name) + '"><sys_documentation action="INSERT_OR_UPDATE">' + inner + '</sys_documentation></sys_documentation></record_update>' };
  }
  return { un, xml: XML_HEAD + '<record_update table="' + t + '"><' + t + ' action="INSERT_OR_UPDATE">' + inner + '</' + t + '></record_update>' };
}

function buildXml(list, setName, description, buildTime) {
  const setId = md5('nimbus_remote_set|' + setName + '|' + buildTime);
  const pieces = list.map((r, i) => {
    const stamp = fmt(buildTime - (list.length - i) * 1000);
    const p = payloadOf(r, stamp);
    const envId = md5('nimbus_update_xml|' + setId + '|' + p.un);
    const table = ['sys_dictionary', 'sys_documentation', 'sys_choice'].includes(r.table) ? r.fields.name : '';
    return '<sys_update_xml action="INSERT_OR_UPDATE">' +
      '<action>INSERT_OR_UPDATE</action>' +
      '<application display_value="Global">global</application>' +
      '<category>customer</category>' +
      '<comments/>' +
      '<name>' + x(p.un) + '</name>' +
      '<payload>' + x(p.xml) + '</payload>' +
      '<payload_hash>' + md5(p.xml) + '</payload_hash>' +
      '<remote_update_set display_value="' + x(setName) + '">' + setId + '</remote_update_set>' +
      '<replace_on_upgrade>false</replace_on_upgrade>' +
      '<sys_created_by>nimbus.build</sys_created_by>' +
      '<sys_created_on>' + stamp + '</sys_created_on>' +
      '<sys_id>' + envId + '</sys_id>' +
      '<sys_mod_count>0</sys_mod_count>' +
      '<sys_recorded_at>' + stamp + '</sys_recorded_at>' +
      '<sys_updated_by>nimbus.build</sys_updated_by>' +
      '<sys_updated_on>' + stamp + '</sys_updated_on>' +
      '<table>' + x(table) + '</table>' +
      '<target_name>' + x(targetName(r)) + '</target_name>' +
      '<type>' + x(TYPE[r.table] || r.table) + '</type>' +
      '<update_domain>global</update_domain>' +
      '<update_guid>' + md5('guid|' + envId) + '</update_guid>' +
      '<update_guid_history>' + md5('guid|' + envId) + ':0</update_guid_history>' +
      '<update_set display_value=""/>' +
      '<view/>' +
      '</sys_update_xml>';
  });
  let xml = XML_HEAD + '\n<unload unload_date="' + fmt(buildTime) + '">\n' +
    '<sys_remote_update_set action="INSERT_OR_UPDATE">' +
    '<application display_value="Global">global</application>' +
    '<application_name>Global</application_name>' +
    '<application_scope>global</application_scope>' +
    '<application_version/>' +
    '<collisions/><commit_date/><deleted/>' +
    '<description>' + x(description) + '</description>' +
    '<inserted/>' +
    '<name>' + x(setName) + '</name>' +
    '<origin_sys_id/><parent display_value=""/><release_date/>' +
    '<remote_base_update_set display_value=""/><remote_parent_id/>' +
    '<remote_sys_id>' + md5('local|' + setId) + '</remote_sys_id>' +
    '<state>loaded</state><summary/>' +
    '<sys_class_name>sys_remote_update_set</sys_class_name>' +
    '<sys_created_by>nimbus.build</sys_created_by><sys_created_on>' + fmt(buildTime) + '</sys_created_on>' +
    '<sys_id>' + setId + '</sys_id><sys_mod_count>0</sys_mod_count>' +
    '<sys_updated_by>nimbus.build</sys_updated_by><sys_updated_on>' + fmt(buildTime) + '</sys_updated_on>' +
    '<update_set display_value=""/><update_source display_value=""/><updated/>' +
    '</sys_remote_update_set>\n' + pieces.join('\n') + '\n</unload>\n';
  // ASCII only on the wire (IntuneSync's rule): every non-ASCII character becomes a character reference.
  xml = xml.replace(/[^\x00-\x7F]/g, (c, i, s) => {
    const cc = c.charCodeAt(0);
    if (cc >= 0xD800 && cc <= 0xDBFF) return '&#x' + s.codePointAt(i).toString(16) + ';';
    if (cc >= 0xDC00 && cc <= 0xDFFF) return '';
    return '&#x' + cc.toString(16) + ';';
  });
  return { xml, setId };
}

// ---------- checks (IntuneSync's) ----------
function checkXml(s, label) {
  let i = 0, n = 0; const stack = [];
  const fail = (m) => die(label + ': not well-formed XML at offset ' + i + ': ' + m);
  const entity = (t) => { const r = /&(amp|lt|gt|quot|apos|#[0-9]+|#x[0-9a-fA-F]+);/y; let p = t.indexOf('&'); while (p > -1) { r.lastIndex = p; if (!r.test(t)) { i += p; fail('bad entity'); } p = t.indexOf('&', p + 1); } };
  if (s.indexOf('<?xml') === 0) i = s.indexOf('?>') + 2;
  let rootSeen = false;
  while (i < s.length) {
    const lt = s.indexOf('<', i);
    const text = s.slice(i, lt < 0 ? s.length : lt);
    if (/]]>/.test(text)) fail(']]> in text');
    entity(text);
    if (!stack.length && text.trim()) fail('text outside root');
    if (lt < 0) break;
    i = lt;
    if (s.startsWith('<!--', i)) { const e = s.indexOf('-->', i); if (e < 0) fail('unterminated comment'); i = e + 3; continue; }
    if (s.startsWith('<![CDATA[', i)) { if (!stack.length) fail('CDATA outside root'); const e = s.indexOf(']]>', i); if (e < 0) fail('unterminated CDATA'); i = e + 3; continue; }
    if (s.startsWith('<?', i)) { i = s.indexOf('?>', i) + 2; continue; }
    const gt = s.indexOf('>', i);
    if (gt < 0) fail('unterminated tag');
    const tag = s.slice(i + 1, gt);
    if (tag[0] === '/') { if (stack.pop() !== tag.slice(1).trim()) fail('mismatched </' + tag.slice(1) + '>'); }
    else {
      const self = tag.endsWith('/');
      const m = /^([A-Za-z_][\w.:-]*)((?:\s+[A-Za-z_][\w.:-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*\/?$/.exec(tag);
      if (!m) fail('bad start tag <' + tag.slice(0, 40) + '>');
      entity(m[2]);
      if (!stack.length) { if (rootSeen) fail('second root element'); rootSeen = true; }
      n++;
      if (!self) stack.push(m[1]);
    }
    i = gt + 1;
  }
  if (stack.length) die(label + ': unclosed <' + stack.join('><') + '>');
  if (!rootSeen) die(label + ': no root element');
  return n;
}
const unesc = (t) => t.replace(/&(amp|lt|gt|quot|apos|#[0-9]+|#x[0-9a-fA-F]+);/g, (m, e) => e === 'amp' ? '&' : e === 'lt' ? '<' : e === 'gt' ? '>' : e === 'quot' ? '"' : e === 'apos' ? "'" : String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)));
function payloadField(p, name) {
  // The element itself, never the same text inside another field's CDATA (a client script can contain "<html>").
  let open = -1;
  for (let j = p.indexOf('<'); j > -1; j = p.indexOf('<', j + 1)) {
    if (p.startsWith('<![CDATA[', j)) { j = p.indexOf(']]>', j) + 2; continue; }
    if (p.startsWith('<' + name + '>', j)) { open = j; break; }
  }
  if (open < 0) return null;
  let i = open + name.length + 2;
  let v = '';
  if (p.startsWith('<![CDATA[', i)) { while (p.startsWith('<![CDATA[', i)) { const e = p.indexOf(']]>', i + 9); v += p.slice(i + 9, e); i = e + 3; } }
  else v = unesc(p.slice(i, p.indexOf('</' + name + '>', i)));
  return v;
}
const EM_DASH = String.fromCharCode(0x2014);
function validate(xml, list, label) {
  const elements = checkXml(xml, label);
  if (/[^\x09\x0A\x0D\x20-\x7E]/.test(xml)) die(label + ' is not pure ASCII');
  if (xml.includes('&#x2014;') || xml.includes(EM_DASH)) die(label + ' contains an em dash');
  const ids = new Set(), names = new Set();
  const payloads = {};
  xml.replace(/<sys_update_xml action="INSERT_OR_UPDATE">[\s\S]*?<\/sys_update_xml>/g, (blk) => {
    const p = unesc(/<payload>([\s\S]*?)<\/payload>/.exec(blk)[1]);
    const nm = unesc(/<name>([\s\S]*?)<\/name>/.exec(blk)[1]);
    checkXml(p, 'payload ' + nm);
    for (const m of p.matchAll(/<sys_id>([^<]*)<\/sys_id>/g)) {
      if (!/^[0-9a-f]{32}$/.test(m[1])) die('payload ' + nm + ' has a sys_id that is not 32 hex: ' + m[1]);
      if (ids.has(m[1])) die('sys_id used twice: ' + m[1] + ' (' + nm + ')');
      ids.add(m[1]);
    }
    if (/>@(sys_|u_intune)/.test(p)) die('payload ' + nm + ' has an unresolved reference');
    if (names.has(nm)) die('update name used twice: ' + nm);
    names.add(nm);
    payloads[nm] = p;
    return '';
  });
  if (names.size !== list.length) die(label + ': payload count ' + names.size + ' != record count ' + list.length);
  // Round trip: the text the platform will store equals the repo's, byte for byte.
  let roundTripped = 0;
  for (const r of list) {
    for (const k of ['script', 'operation_script', 'description', 'u_description', 'html', 'client_script']) {
      if (!r.fields[k]) continue;
      const got = payloadField(payloads[updateName(r)], k);
      if (got !== r.fields[k]) { let d = 0; while (d < got.length && got[d] === r.fields[k][d]) d++; die('round-trip mismatch on ' + updateName(r) + '.' + k + ' at ' + d + ': ' + JSON.stringify(String(got).slice(Math.max(0, d - 40), d + 40)) + ' vs ' + JSON.stringify(r.fields[k].slice(Math.max(0, d - 40), d + 40))); }
      roundTripped++;
    }
  }
  return { elements, payloads: names.size, roundTripped };
}

// ---------- main ----------
(async () => {
  let dev = { ids: {}, dups: [], info: {} };
  if (!OFFLINE) {
    const env = loadEnv(ENV_FILE);
    HOST = String(env.SN_INSTANCE || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^([^.]+)$/, '$1.service-now.com').toLowerCase();
    if (!HOST || !env.SN_USER || !env.SN_PASS) die('SN_INSTANCE, SN_USER and SN_PASS must be set in ' + ENV_FILE);
    if (!DEV_HOSTS.includes(HOST)) die(`sys_ids are read from dev only (${DEV_HOSTS.join(', ')}); this .env points at ${HOST}. Use --offline for generated ids.`);
    AUTH = 'Basic ' + Buffer.from(env.SN_USER + ':' + env.SN_PASS).toString('base64');
    SN_USER = env.SN_USER;
    console.log('Reading Nimbus sys_ids from ' + HOST + ' (read only)');
    dev = await devIds();
  }
  await addPagesAndJobs(dev);
  checkForeign();
  // The menu entry as it is on dev now (nim_addons.js --write keeps it current).
  let menuEntry = null;
  if (!OFFLINE) {
    const prop = (await rows('sys_properties', 'name=intunesync.addons', 'value'))[0];
    try { menuEntry = (JSON.parse(prop.value) || []).filter((e) => e && /^nimbus(_[a-z]+)?$/.test(String(e.id || ''))); } catch (e) { menuEntry = null; }
    if (!menuEntry || !menuEntry.length) die('dev has no Nimbus entries in intunesync.addons (run nim_addons.js --write)');
  }
  const src = { dev: 0, generated: 0 };
  const idOf = (key) => {
    if (dev.ids[key]) { src.dev++; return { id: dev.ids[key], onDev: true }; }
    src.generated++;
    return { id: md5('nimbus|' + key), onDev: false };
  };
  for (const r of recs) {
    // A choice list is one update: its id is the choice set's, and each choice keeps its own.
    const k = idOf(r.table === 'sys_choice' ? 'sys_choice_set|' + r.fields.name + '.' + r.fields.element : r.key);
    r.fields.sys_id = k.id;
    r.onDev = k.onDev;
    if (r.table === 'sys_choice') {
      r.setId = k.id;
      for (const c of r.choices) {
        const ck = idOf('sys_choice_row|' + r.fields.name + '.' + r.fields.element + '=' + c.value);
        c.sys_id = ck.id;
        if (!ck.onDev && r.onDev) r.newChoices = (r.newChoices || 0) + 1;
      }
    }
  }
  for (const r of recs) {
    for (const k of Object.keys(r.fields)) {
      const v = r.fields[k];
      if (typeof v === 'string' && v.startsWith('@') && byKey[v.slice(1)]) r.fields[k] = byKey[v.slice(1)].fields.sys_id;
    }
  }
  // The REST API keeps the namespace dev gave it (the instance's company code), as a captured update would.
  if (dev.info.namespace) {
    defRec.fields.namespace = dev.info.namespace;
    defRec.fields.base_uri = dev.info.base_uri;
    for (const r of recs) if (r.table === 'sys_ws_operation') r.fields.operation_uri = dev.info.base_uri + r.fields.relative_path;
  }
  if (recs.some((r) => ORDER.indexOf(r.table) < 0)) die('a table is missing from ORDER');
  recs.sort((a, b) => ORDER.indexOf(a.table) - ORDER.indexOf(b.table) ||
    (a.table === 'sys_dictionary' ? (a.fields.element ? 1 : 0) - (b.fields.element ? 1 : 0) : 0));

  fs.mkdirSync(DIST, { recursive: true });
  const buildTime = Date.now();
  const aclList = recs.filter((r) => r.acls);
  const full = buildXml(recs, SET_NAME_FULL, `Nimbus, the IntuneSync Imaging add-on, version ${VERSION}: every Nimbus record (roles, tables, dictionary, choices, ` +
    'the IMG and BAT numbers, Script Includes, business rules, the nimbus REST API, every ACL with admin overrides off, the intune_imaging_* UI pages, ' +
    'the Nimbus scheduled jobs) and the Nimbus settings with no values. No credentials, variables, task sequences or state. ' +
    'Only Nimbus records (u_intune_img_*, IntuneImaging*, x_intune_imaging*, intune_imaging_*, the nimbus API). The menu entry is a separate ' +
    'background script (Nimbus_menu_' + VERSION + '.js). Generated by servicenow/tools/nim_build_updateset.js.', buildTime);
  const acls = buildXml(aclList, SET_NAME_ACLS, `Nimbus ${VERSION}: the Nimbus roles and every Nimbus ACL with its role links, nothing else. ` +
    'For dev, where nim_push.js deployed the other Nimbus records. Generated by servicenow/tools/nim_build_updateset.js.', buildTime + 1000);
  const vFull = validate(full.xml, recs, 'Nimbus_addon');
  const vAcls = validate(acls.xml, aclList, 'Nimbus_acls');
  const fullFile = path.join(DIST, `Nimbus_addon_${VERSION}.xml`);
  const aclFile = path.join(DIST, `Nimbus_acls_${VERSION}.xml`);
  // Hand-over checks (docs/19, 4.2): nothing lab, test-only or dev-specific in the full set.
  const BAD = [/NIMTEST/, /NIMCONTRACT/, /TEST-ONLY-/, /exampledev/i];
  for (const re of BAD) {
    const at = full.xml.search(re);
    if (at > -1) {
      const blk = full.xml.lastIndexOf('<name>', at);
      console.log('[CHECK] ' + re + ' appears in ' + full.xml.slice(blk + 6, full.xml.indexOf('</name>', blk)) + ' (code that refers to lab serials is expected; data is not)');
    }
  }
  fs.writeFileSync(fullFile, full.xml);
  fs.writeFileSync(aclFile, acls.xml);
  let menuFile = '';
  if (menuEntry) {
    menuFile = path.join(DIST, `Nimbus_menu_${VERSION}.js`);
    const ms = menuScript(menuEntry);
    new Function(ms);
    fs.writeFileSync(menuFile, ms);
  }
  const manifest = {
    version: VERSION, built: fmt(buildTime), offline: OFFLINE,
    sets: { full: { name: SET_NAME_FULL, sys_id: full.setId, file: path.basename(fullFile) }, acls: { name: SET_NAME_ACLS, sys_id: acls.setId, file: path.basename(aclFile) } },
    menu: menuFile ? { file: path.basename(menuFile), property: 'intunesync.addons', entries: menuEntry.map((e) => ({ id: e.id, section: e.section, items: e.items.map((i) => i.label) })) } : null,
    counts: (() => { const c = {}; recs.forEach((r) => { c[r.table] = (c[r.table] || 0) + 1; }); return c; })(),
    records: recs.map((r) => ({ set: r.acls ? 'full+acls' : 'full', table: r.table, update_name: updateName(r), sys_id: r.fields.sys_id, on_dev: !!r.onDev,
      key: r.key, choice_set: r.setId, choices: r.choices ? r.choices.map((c) => c.sys_id) : undefined }))
  };
  fs.writeFileSync(path.join(DIST, `Nimbus_addon_${VERSION}.manifest.json`), JSON.stringify(manifest, null, 1) + '\n');

  const counts = (list) => { const c = {}; list.forEach((r) => { c[r.table] = (c[r.table] || 0) + 1; }); return c; };
  const kb = (f) => (fs.statSync(f).size / 1024).toFixed(0) + ' KB';
  console.log(`\n${path.basename(fullFile)}: ${kb(fullFile)}, ${recs.length} records, ${vFull.elements} elements, well-formed, ASCII only, ${vFull.roundTripped} texts round-trip`);
  for (const [t, n] of Object.entries(counts(recs))) console.log('  ' + (t + ' ').padEnd(26, '.') + ' ' + String(n).padStart(4) + '   ' + TYPE[t]);
  console.log(`${path.basename(aclFile)}: ${kb(aclFile)}, ${aclList.length} records, ${vAcls.elements} elements, well-formed, ASCII only`);
  for (const [t, n] of Object.entries(counts(aclList))) console.log('  ' + (t + ' ').padEnd(26, '.') + ' ' + String(n).padStart(4) + '   ' + TYPE[t]);
  if (menuFile) console.log(`${path.basename(menuFile)}: the menu entries (${menuEntry.map((e) => e.section + ' ' + e.items.length).join(', ')} rows) as a background script that merges into intunesync.addons`);
  console.log(`sys_ids: ${src.dev} reused from dev, ${src.generated} generated` + (OFFLINE ? ' (--offline: never import this on dev)' : ''));
  const existing = aclList.filter((r) => r.onDev).map((r) => updateName(r) + ' (' + targetName(r) + ')');
  console.log(`ACL set records already on dev (the commit updates them in place): ${existing.length}` + (existing.length ? '\n  ' + existing.join('\n  ') : ''));
  const fullNew = recs.filter((r) => !r.acls && (!r.onDev || r.newChoices)).map((r) => r.key + (r.newChoices ? ' (' + r.newChoices + ' new choices)' : ''));
  console.log(`Records of the full set that dev does not have yet: ${fullNew.length}` + (fullNew.length ? '\n  ' + fullNew.join('\n  ') : ''));
  if (dev.dups.length) console.log('[WARN] natural keys with more than one record on dev (the first is used): ' + dev.dups.join('; '));
  if (VERBOSE) recs.forEach((r) => console.log('  ' + (r.onDev ? 'dev ' : 'new ') + updateName(r) + '  ' + r.key));
})().catch((e) => die(e.message));
