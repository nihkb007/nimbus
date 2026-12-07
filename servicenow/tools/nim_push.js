#!/usr/bin/env node
// Nimbus ServiceNow push tool (Node, no dependencies). Upserts every definition under servicenow/
// through the Table API by its natural key, reads each record back to verify, and never deletes.
//   node servicenow/tools/nim_push.js --dev --allow-open   deploy to dev (the only way lab data goes anywhere)
//   node servicenow/tools/nim_push.js            deploy and verify (TEST, Prod: no lab data, no test secrets)
//   node servicenow/tools/nim_push.js --check    read only: missing records, drift, ACL settings; exit 1 if any
//   node servicenow/tools/nim_push.js --acl-script servicenow/acl_background_script.js   (re)generate the ACL script, the prod
//     path for the roles and ACLs (a background script; regenerate it whenever acls.json, roles.json or the REST API changes)
//   options: --only roles,tables,fields,choices,numbers,acls,scripts,rules,rest,deployer,seed   --env <file>   --verbose
// --dev: only when SN_INSTANCE is in DEV_HOSTS. Seeds the lab task sequences, TEST-ONLY credential
//   values and nimbus.lab.enabled=true, and gives the deploy account Nimbus Admin right away.
//   Without it: no lab sequences, credentials are created empty and inactive, the lab stays off.
// --allow-open: seed even though the Nimbus ACLs are missing (the tables are then open to every
//   signed-in user). Without it, seeding stops until the ACLs are in (the add-on update set).
// Credentials come from <root>\IntuneSync-Dev\.env (SN_INSTANCE, SN_USER, SN_PASS) or --env /
// NIMBUS_ENV. Their values are never printed, logged or written anywhere; neither are the
// secrets nim_push generates (TEST-ONLY values, the claim code pepper).
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const D = require('./nim_defs.js');

const DEV_HOSTS = ['example.service-now.com'];
const ROOT = path.resolve(__dirname, '..');
// NIM_PUSH_HELP: --help prints usage and exits; an unknown flag stops before anything is sent.
{
  const KNOWN = ['--dev', '--allow-open', '--check', '--acl-script', '--only', '--env', '--verbose', '--help', '-h'];
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    const lines = require('fs').readFileSync(__filename, 'utf8').split('\n');
    console.log(lines.filter((l) => l.startsWith('//')).slice(0, 16).map((l) => l.slice(2).trim()).join('\n'));
    process.exit(0);
  }
  const bad = argv.filter((a) => a.startsWith('-') && !KNOWN.includes(a));
  if (bad.length) { console.error('Unknown option(s): ' + bad.join(' ') + '. Nothing was sent. Use --help.'); process.exit(2); }
}
const args = parseArgs(process.argv.slice(2));
const CHECK = !!args.check;
const DEV = !!args.dev;
const ALLOW_OPEN = !!args['allow-open'];
const ONLY = args.only ? new Set(String(args.only).split(',')) : null;
const ENV_FILE = args.env || process.env.NIMBUS_ENV || path.resolve(ROOT, '..', '..', 'IntuneSync-Dev', '.env');
const counts = {};
const problems = [];
let HOST = '', AUTH = '', SN_USER = '';
if (!args['acl-script']) {
  const env = loadEnv(ENV_FILE);
  HOST = String(env.SN_INSTANCE || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^([^.]+)$/, '$1.service-now.com').toLowerCase();
  if (!HOST || !env.SN_USER || !env.SN_PASS) fatal('SN_INSTANCE, SN_USER and SN_PASS must be set in ' + ENV_FILE);
  AUTH = 'Basic ' + Buffer.from(env.SN_USER + ':' + env.SN_PASS).toString('base64');
  SN_USER = env.SN_USER;
  if (DEV && !DEV_HOSTS.includes(HOST)) fatal(`--dev is only for the dev instances in DEV_HOSTS (${DEV_HOSTS.join(', ')}); this .env points at ${HOST}`);
}

function parseArgs(list) {
  const out = {};
  for (let i = 0; i < list.length; i++) {
    if (!list[i].startsWith('--')) continue;
    const k = list[i].slice(2);
    if (list[i + 1] && !list[i + 1].startsWith('--')) { out[k] = list[i + 1]; i++; } else out[k] = true;
  }
  return out;
}
function loadEnv(file) {
  if (!fs.existsSync(file)) fatal('No .env at ' + file + ' (use --env)');
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return out;
}
function fatal(msg) { console.error('nim_push: ' + msg); process.exit(2); }
const readJson = D.readJson;
function want(section) { return !ONLY || ONLY.has(section); }

// ---------- HTTP (Table API) ----------
function request(method, p, body, attempt = 1) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : Buffer.from(JSON.stringify(body), 'utf8');
    const headers = { Accept: 'application/json', Authorization: AUTH };
    if (data) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = data.length; }
    const req = https.request({ host: HOST, path: p, method, headers, timeout: 120000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        if ((res.statusCode === 429 || res.statusCode >= 500) && attempt < 4) {
          return setTimeout(() => request(method, p, body, attempt + 1).then(resolve, reject), 2000 * attempt);
        }
        if (res.statusCode >= 300) {
          const why = json && json.error ? (json.error.message || '') + (json.error.detail ? ': ' + json.error.detail : '') : text.slice(0, 200);
          return reject(new Error(`${method} ${p.split('?')[0]} answered ${res.statusCode} ${why}`.split(SN_USER || '\u0000').join('<deploy account>')));
        }
        resolve(json && json.result !== undefined ? json.result : json);
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
const enc = encodeURIComponent;
function queryOf(key) { return Object.entries(key).map(([k, v]) => `${k}=${v}`).join('^'); }
async function find(table, key, fields, limit = 5) {
  return request('GET', `/api/now/table/${table}?sysparm_query=${enc(queryOf(key) + '^ORDERBYsys_created_on')}` +
    `&sysparm_fields=${enc(fields.join(','))}&sysparm_limit=${limit}&sysparm_exclude_reference_link=true`);
}
async function getOne(table, id, fields) {
  return request('GET', `/api/now/table/${table}/${id}?sysparm_fields=${enc(fields.join(','))}&sysparm_exclude_reference_link=true`);
}
const insert = (table, data) => request('POST', `/api/now/table/${table}?sysparm_fields=sys_id`, data);
const patch = (table, id, data) => request('PATCH', `/api/now/table/${table}/${id}?sysparm_fields=sys_id`, data);

function norm(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return String(v).replace(/\r\n/g, '\n');
}
function differing(row, wanted) {
  return Object.keys(wanted).filter((k) => norm(row[k]) !== norm(wanted[k]));
}
function note(action, label, extra) {
  counts[action] = (counts[action] || 0) + 1;
  if (action !== 'ok' || args.verbose) console.log(`[${action}] ${label}${extra ? '  (' + extra + ')' : ''}`);
  if (['missing', 'drift', 'verify-failed', 'error', 'warn'].includes(action)) problems.push(`${action}: ${label}${extra ? ' (' + extra + ')' : ''}`);
}

// Upsert one record by natural key. managed: kept equal to the repo. insertOnly: set on create
// only (values admins change on the instance, generated secrets). Never deletes.
async function upsert(table, key, managed, opts = {}) {
  const label = `${table} ${opts.label || Object.values(key).join(' / ')}`;
  const fields = ['sys_id', ...Object.keys(key), ...Object.keys(managed)];
  let rows;
  try { rows = await find(table, key, fields); } catch (e) { note('error', label, e.message); return null; }
  if (rows.length > 1) note('warn', label, `${rows.length} rows match; using the oldest, remove the others by hand`);
  let row = rows[0];
  let action = 'ok';
  try {
    if (!row) {
      if (CHECK) { note('missing', label); return null; }
      row = await insert(table, Object.assign({}, key, managed, opts.insertOnly || {}));
      action = 'created';
    } else {
      const diff = differing(row, managed);
      if (diff.length) {
        if (CHECK) { note('drift', label, diff.join(', ')); return row.sys_id; }
        await patch(table, row.sys_id, Object.fromEntries(diff.map((k) => [k, managed[k]])));
        action = 'updated';
      }
    }
    if (CHECK) { note('ok', label); return row.sys_id; }
    const back = await getOne(table, row.sys_id, fields);
    const bad = differing(back, Object.assign({}, key, managed));
    if (bad.length) note('verify-failed', label, 'read back differs: ' + bad.join(', '));
    else note(action, label);
    return row.sys_id;
  } catch (e) { note('error', label, e.message); return row ? row.sys_id : null; }
}

// ---------- definitions (field values come from nim_defs.js, shared with the update set builder) ----------
const roleIds = {};

async function roles() {
  const def = readJson('roles.json');
  for (const r of def.roles) roleIds[r.name] = await upsert('sys_user_role', { name: r.name }, { description: r.description });
  for (const c of def.contains) {
    if (!roleIds[c.role] || !roleIds[c.contains]) { note('error', `sys_user_role_contains ${c.role} > ${c.contains}`, 'role missing'); continue; }
    await upsert('sys_user_role_contains', { role: roleIds[c.role], contains: roleIds[c.contains] }, {}, { label: `${c.role} contains ${c.contains}` });
  }
}
async function roleId(name) {
  if (roleIds[name]) return roleIds[name];
  const rows = await find('sys_user_role', { name }, ['sys_id']);
  return (roleIds[name] = rows[0] ? rows[0].sys_id : null);
}

async function tables() {
  for (const t of readJson('tables.json').tables) {
    await upsert('sys_db_object', { name: t.name }, { label: t.label },
      { insertOnly: { create_access_controls: 'false', is_extendable: 'false', super_class: '' } });
  }
}
async function fields() {
  for (const t of readJson('tables.json').tables) {
    for (const f of t.fields) await upsert('sys_dictionary', { name: t.name, element: f.n }, D.fieldDict(t, f), { label: `${t.name}.${f.n}` });
  }
}
async function choices() {
  for (const t of readJson('tables.json').tables) {
    for (const f of t.fields.filter((x) => x.choices)) {
      for (const c of D.choiceRows(f)) {
        await upsert('sys_choice', { name: t.name, element: f.n, value: c.value, language: 'en' }, { label: c.label, sequence: c.sequence, inactive: 'false' },
          { label: `${t.name}.${f.n} = ${c.value}` });
      }
    }
  }
}
async function numbers() {
  for (const n of readJson('tables.json').numbers) {
    await upsert('sys_number', { category: n.table }, { prefix: n.prefix, maximum_digits: String(n.digits) },
      { insertOnly: { number: String(n.start) }, label: `${n.table} ${n.prefix}` });
  }
}
// ---------- ACLs ----------
// Every Nimbus ACL names Nimbus roles only and has admin_overrides false. They ship in the add-on
// update set (nim_build_updateset.js), which needs no elevation to commit; REST sessions cannot
// insert ACLs, so nim_push only checks them (every attribute and the role links).
// acl_background_script.js (a background script run after elevating to security_admin) is the prod path for them (2026-11-07).
const aclDefs = D.aclDefs;
const aclWanted = D.aclWanted;
const aclKey = (type, name, op) => `${type}|${name}|${op}`;
let aclState = null;
// { total, missing, ids }. report: note every finding (the acls step); otherwise just count.
async function aclStatus(report) {
  if (aclState && !report) return aclState;
  const st = { total: 0, missing: 0, ids: {} };
  const missingList = [];
  for (const a of aclDefs()) {
    st.total++;
    const label = `ACL ${a.type} ${a.name} ${a.op}`;
    const rids = [];
    for (const r of a.roles) rids.push(await roleId(r));
    if (rids.some((x) => !x)) { if (report) note('error', label, `role ${a.roles.filter((r, i) => !rids[i]).join(', ')} missing`); continue; }
    const w = aclWanted(a);
    let rows;
    try { rows = await find('sys_security_acl', { name: a.name, operation: a.op, type: a.type }, ['sys_id', ...Object.keys(w)], 10); }
    catch (e) { if (report) note('error', label, e.message); continue; }
    if (!rows.length) { st.missing++; missingList.push(`${a.name} ${a.op}`); continue; }
    st.ids[aclKey(a.type, a.name, a.op)] = rows[0].sys_id;
    if (!report) continue;
    // ACLs on one object and operation are alternatives: every one must be as tight as the repo's.
    const bad = [];
    for (const row of rows) {
      const diff = differing(row, w);
      if (diff.length) bad.push(diff.join(', '));
      const links = await request('GET', `/api/now/table/sys_security_acl_role?sysparm_query=${enc('sys_security_acl=' + row.sys_id)}` +
        '&sysparm_fields=sys_user_role,sys_user_role.name&sysparm_exclude_reference_link=true');
      a.roles.forEach((r, i) => { if (!links.some((l) => l.sys_user_role === rids[i])) bad.push(`role link ${r} missing`); });
      const foreign = links.filter((l) => !rids.includes(l.sys_user_role)).map((l) => l['sys_user_role.name'] || l.sys_user_role);
      if (foreign.length) bad.push(`also allows other roles: ${foreign.join(', ')}`);
    }
    if (rows.length > 1) bad.push(`${rows.length} ACLs match`);
    if (bad.length) note('drift', label, bad.join('; '));
    else note('ok', label);
  }
  if (report && st.missing) {
    counts.missing = (counts.missing || 0) + st.missing;
    console.log(`[missing] ${st.missing} of ${st.total} Nimbus ACLs` + (args.verbose ? ': ' + missingList.join(', ') : ' (--verbose lists them)'));
    problems.push(`acls: ${st.missing} of ${st.total} Nimbus ACLs are missing. Build them with tools/nim_build_updateset.js, import and commit ` +
      'dist/Nimbus_acls_<version>.xml (dev) or dist/Nimbus_addon_<version>.xml in Retrieved Update Sets, then nim_push --check ' +
      '(prod: acl_background_script.js as a background script after elevating to security_admin)');
  }
  aclState = st;
  return st;
}
async function acls() { await aclStatus(true); }

function aclScript(file) {
  const defs = aclDefs().map((a) => Object.assign({}, a, { description: D.aclDescription(a) }));
  const rolesDef = readJson('roles.json');
  const roles = rolesDef.roles.map((r) => ({ name: r.name, description: r.description }));
  const contains = rolesDef.contains.map((c) => ({ role: c.role, contains: c.contains }));
  for (const c of contains) if (!roles.some((r) => r.name === c.role) || !roles.some((r) => r.name === c.contains)) fatal(`roles.json: contains ${c.role} > ${c.contains} names a role it does not define`);
  const fieldAcls = defs.filter((a) => a.type === 'record' && a.name.indexOf('.') > 0);
  const accessFields = fieldAcls.filter((a) => a.name.indexOf('u_intune_img_access.') === 0).map((a) => `${a.name.split('.')[1]} ${a.op}`);
  const restDef = readJson('acls.json').rest || {};
  const api = readJson('rest/api.json');
  const restOps = [];
  for (const [aclName, r] of Object.entries(restDef)) {
    for (const h of r.resources) {
      const res = api.resources.find((x) => x.handler === h);
      if (!res) fatal(`acls.json rest: no resource with handler ${h}`);
      restOps.push({ acl: aclName, name: res.name });
    }
  }
  const body = `// Nimbus access control. Generated by nim_push.js --acl-script from servicenow/acls.json, roles.json and
// rest/api.json; do not edit.
// THE PROD PATH FOR THE NIMBUS ROLES AND ACLS (2026-11-07: the ACL import is this background script). Run it in
// System Definition > Scripts - Background after elevating to security_admin, once the main Nimbus add-on update set
// (dist/Nimbus_addon_<version>.xml, built by tools/nim_build_updateset.js) is committed: that set carries everything
// that is not an ACL (tables, fields, Script Includes, the REST API and its resources, the business rules from
// business_rules/business_rules.json, among them the query rule "Nimbus: tech code rows stay hidden" in
// business_rules/codeRowsHidden.js). This script covers what the ACL update set (dist/Nimbus_acls_<version>.xml) carries:
// the roles, the roles they contain, every ACL and its role links. It is idempotent and deletes nothing except the role link snc_internal that ServiceNow adds to every new ACL, so it can run
// again at any time. It:
//  1. creates each Nimbus role that is missing and each role it contains; existing roles are left as they are:
//     ${roles.map((r) => r.name).join(', ')};
//     ${contains.map((c) => c.role + ' contains ' + c.contains).join(', ')}.
//  2. creates each Nimbus ACL that is missing (${defs.length} in all, ${fieldAcls.length} of them on single fields) and puts the
//     repo's settings back on existing ones: active, Admin overrides OFF, the Nimbus roles and their role links, the ACL
//     scripts, answer = false on the deny ACLs. The field ACLs on u_intune_img_access (tech codes and vendors):
//     ${accessFields.join(', ')}.
//     So a ServiceNow admin without a Nimbus role is refused like anyone else, and nobody can read a
//     credential or code value back (server code still can).
//  3. points the ${restOps.length} technician REST resources (among them the phone app's tech/me, tech/jobs, the brief,
//     the notifications and tech/dashboard) at the "Nimbus technician API" ACL.
//  4. grants Nimbus Admin (x_intune_imaging_admin, which contains x_intune_imaging) to you, and to the
//     deploy and test account named by the Nimbus setting nimbus.deploy.user (nim_push writes it
//     while signed in as that account; it is skipped unless that account wrote the row itself and
//     is a ServiceNow admin). Nobody else gets a role. Remove the deploy account's role by hand to stop it.
// Other roles linked to a Nimbus ACL are reported, never removed: check them by hand.
(function () {
    var ROLES = ${JSON.stringify(roles)};
    var CONTAINS = ${JSON.stringify(contains)};
    var DEFS = ${JSON.stringify(defs)};
    var REST_OPS = ${JSON.stringify(restOps)};
    var SERVICE_ID = ${JSON.stringify(api.definition.service_id)};
    var GRANT = 'x_intune_imaging_admin';
    var n = { roles: 0, contains: 0, made: 0, fixed: 0, ok: 0, links: 0, unlinked: 0, rest: 0, warn: 0, refused: 0 };
    var roleIds = {};
    function roleId(name) {
        if (roleIds[name] === undefined) {
            var r = new GlideRecord('sys_user_role');
            roleIds[name] = r.get('name', name) ? r.getUniqueValue() : null;
        }
        return roleIds[name];
    }
    function flag(v) { return /^(1|true)$/i.test(String(v)); }
    function same(cur, w) { return typeof w === 'boolean' ? flag(cur) === w : String(cur === null || cur === undefined ? '' : cur) === String(w); }
    ROLES.forEach(function (r) {
        if (roleId(r.name)) return;
        var nr = new GlideRecord('sys_user_role');
        nr.initialize();
        nr.setValue('name', r.name);
        nr.setValue('description', r.description);
        nr.setValue('elevated_privilege', false);
        nr.setValue('grantable', true);
        nr.setValue('can_delegate', true);
        nr.setValue('scoped_admin', false);
        var rid = nr.insert();
        if (rid) { roleIds[r.name] = rid; n.roles++; }
        else { gs.print('Refused: role ' + r.name + ' (elevate to security_admin, then run again)'); n.refused++; }
    });
    CONTAINS.forEach(function (c) {
        var parent = roleId(c.role), child = roleId(c.contains);
        if (!parent || !child) return;
        var rc = new GlideRecord('sys_user_role_contains');
        rc.addQuery('role', parent);
        rc.addQuery('contains', child);
        rc.setLimit(1);
        rc.query();
        if (rc.hasNext()) return;
        rc = new GlideRecord('sys_user_role_contains');
        rc.initialize();
        rc.setValue('role', parent);
        rc.setValue('contains', child);
        if (rc.insert()) n.contains++;
        else { gs.print('Refused: ' + c.role + ' contains ' + c.contains); n.refused++; }
    });
    var aclIds = {};
    DEFS.forEach(function (d) {
        var rids = [];
        for (var ri = 0; ri < d.roles.length; ri++) {
            var one = roleId(d.roles[ri]);
            if (!one) { gs.print('Missing role ' + d.roles[ri] + ': it could not be created above'); n.warn++; return; }
            rids.push(one);
        }
        var w = { active: true, admin_overrides: false, decision_type: 'allow', advanced: !!d.script, script: d.script, condition: '' };
        var ids = [];
        var acl = new GlideRecord('sys_security_acl');
        acl.addQuery('name', d.name);
        acl.addQuery('operation', d.op);
        acl.addQuery('type', d.type);
        acl.query();
        while (acl.next()) {
            var diff = false;
            for (var k in w) if (w.hasOwnProperty(k) && !same(acl.getValue(k), w[k])) { acl.setValue(k, w[k]); diff = true; }
            if (diff) { if (acl.update()) n.fixed++; else { gs.print('Refused: update of ACL ' + d.name + ' ' + d.op + ' (elevate to security_admin, then run again)'); n.refused++; } }
            else n.ok++;
            ids.push(acl.getUniqueValue());
        }
        if (!ids.length) {
            var add = new GlideRecord('sys_security_acl');
            add.initialize();
            add.setValue('name', d.name);
            add.setValue('operation', d.op);
            add.setValue('type', d.type);
            for (var k2 in w) if (w.hasOwnProperty(k2)) add.setValue(k2, w[k2]);
            add.setValue('description', d.description);
            var id = add.insert();
            if (!id) { gs.print('Refused: ACL ' + d.type + ' ' + d.name + ' ' + d.op + ' (elevate to security_admin, then run again)'); n.refused++; return; }
            ids.push(id);
            n.made++;
        }
        ids.forEach(function (id) {
            var link = new GlideRecord('sys_security_acl_role');
            link.addQuery('sys_security_acl', id);
            link.query();
            var has = {};
            while (link.next()) {
                if (rids.indexOf(link.getValue('sys_user_role')) >= 0) has[link.getValue('sys_user_role')] = true;
                else if (String(link.sys_user_role.name) === 'snc_internal') {
                    // ServiceNow adds snc_internal (every internal user) to each new ACL. A Nimbus ACL names its own roles, so that link is removed.
                    if (link.deleteRecord()) { gs.print('Removed the automatic role snc_internal from ACL ' + d.name + ' ' + d.op); n.unlinked++; }
                    else { gs.print('Check by hand: ACL ' + d.name + ' ' + d.op + ' still allows snc_internal (removing it was refused)'); n.warn++; }
                }
                else { gs.print('Check by hand: ACL ' + d.name + ' ' + d.op + ' also allows the role ' + link.sys_user_role.getDisplayValue()); n.warn++; }
            }
            rids.forEach(function (rid) {
                if (has[rid]) return;
                var nl = new GlideRecord('sys_security_acl_role');
                nl.initialize();
                nl.setValue('sys_security_acl', id);
                nl.setValue('sys_user_role', rid);
                if (nl.insert()) n.links++;
                else { gs.print('Refused: role link on ACL ' + d.name + ' ' + d.op); n.refused++; }
            });
        });
        if (d.type === 'REST_Endpoint') aclIds[d.name] = ids[0];
    });

    var api = new GlideRecord('sys_ws_definition');
    if (!api.get('service_id', SERVICE_ID)) { gs.print('Missing the ' + SERVICE_ID + ' REST API: commit the Nimbus add-on update set first'); n.warn++; }
    else REST_OPS.forEach(function (o) {
        if (!aclIds[o.acl]) return;
        var op = new GlideRecord('sys_ws_operation');
        op.addQuery('web_service_definition', api.getUniqueValue());
        op.addQuery('name', o.name);
        op.query();
        if (!op.next()) { gs.print('Missing REST resource ' + o.name + ': commit the Nimbus add-on update set first'); n.warn++; return; }
        if (!flag(op.getValue('requires_acl_authorization')) || String(op.getValue('enforce_acl') || '') !== aclIds[o.acl]) {
            op.setValue('requires_acl_authorization', true);
            op.setValue('enforce_acl', aclIds[o.acl]);
            op.update();
            n.rest++;
        }
    });

    var grantId = roleId(GRANT);
    function holds(userId, roleName) {
        var h = new GlideRecord('sys_user_has_role');
        h.addQuery('user', userId);
        h.addQuery('role.name', roleName);
        h.addEncodedQuery('state=active^ORstateISEMPTY');
        h.setLimit(1);
        h.query();
        return h.hasNext();
    }
    function grant(userId, who) {
        var h = new GlideRecord('sys_user_has_role');
        h.addQuery('user', userId);
        h.addQuery('role', grantId);
        h.addQuery('inherited', false);
        h.query();
        if (h.hasNext()) { gs.print(who + ' already has ' + GRANT); return; }
        h.initialize();
        h.setValue('user', userId);
        h.setValue('role', grantId);
        gs.print(h.insert() ? 'Granted ' + GRANT + ' to ' + who : 'Could not grant ' + GRANT + ' to ' + who);
    }
    if (!grantId) { gs.print('Missing role ' + GRANT + ': it could not be created above'); n.warn++; }
    else {
        grant(gs.getUserID(), 'you (' + gs.getUserName() + ')');
        var s = new GlideRecord('u_intune_img_setting');
        var u = new GlideRecord('sys_user');
        var why = '';
        if (!s.get('u_name', 'nimbus.deploy.user') || !s.getValue('u_value')) why = 'the Nimbus setting nimbus.deploy.user is empty (nim_push.js writes it)';
        else if (!u.get(s.getValue('u_value')) || !flag(u.getValue('active'))) why = 'nimbus.deploy.user names no active user';
        else if (s.getValue('sys_created_by') !== u.getValue('user_name') || s.getValue('sys_updated_by') !== u.getValue('user_name')) {
            why = 'the setting nimbus.deploy.user was not written by the account it names, so someone else changed it: check it by hand';
        } else if (!holds(u.getUniqueValue(), 'admin')) why = 'the account in nimbus.deploy.user is not a ServiceNow admin';
        if (why) { gs.print('Deploy account skipped: ' + why); n.warn++; }
        else if (u.getUniqueValue() === gs.getUserID()) gs.print('The deploy account is you');
        else grant(u.getUniqueValue(), 'the deploy and test account ' + u.getValue('user_name'));
    }
    gs.print('Nimbus roles: ' + n.roles + ' created, ' + n.contains + ' contained roles added. Nimbus ACLs: ' + n.made + ' created, ' + n.fixed + ' repaired, ' + n.ok + ' already right, ' + n.links + ' role links added, ' + n.unlinked + ' automatic snc_internal links removed, ' +
        n.rest + ' REST resources pointed at their ACL, ' + n.warn + ' to check, ' + n.refused + ' refused. Then run: node servicenow/tools/nim_push.js --check');
})();
`;
  fs.writeFileSync(file, body);
  console.log(`Wrote ${defs.length} ACL definitions and ${restOps.length} REST resource links to ${file}`);
}
async function scripts() {
  for (const s of readJson('script_includes/script_includes.json').records) {
    await upsert('sys_script_include', { name: s.name }, D.scriptIncludeFields(s));
  }
}
async function rules() {
  for (const r of readJson('business_rules/business_rules.json').records) {
    await upsert('sys_script', { name: r.name, collection: r.collection }, D.ruleFields(r), { label: `${r.collection}: ${r.name}` });
  }
}

// Scheduled jobs (sysauto_script): every n minutes, or daily at a time. Never deleted; turn one off by hand.
async function jobs() {
  for (const j of readJson('scheduled_jobs/scheduled_jobs.json').records) {
    const script = fs.readFileSync(path.join(ROOT, 'scheduled_jobs', j.file), 'utf8').replace(/\r\n/g, '\n');
    const managed = { active: 'true', script: script };
    if (j.minutes) { managed.run_type = 'periodically'; managed.run_period = '1970-01-01 00:' + String(j.minutes).padStart(2, '0') + ':00'; }
    else { managed.run_type = 'daily'; managed.run_time = '1970-01-01 ' + j.daily; }
    await upsert('sysauto_script', { name: j.name }, managed);
  }
}

async function rest() {
  const def = readJson('rest/api.json');
  const d = def.definition;
  const defId = await upsert('sys_ws_definition', { service_id: d.service_id }, D.restDefFields(d));
  if (!defId) return;
  // Technician resources use the "Nimbus technician API" ACL once the ACL script has made it.
  const st = await aclStatus(false);
  const restAcl = {};
  for (const [aclName, r] of Object.entries(readJson('acls.json').rest || {})) {
    for (const h of r.resources) restAcl[h] = st.ids[aclKey('REST_Endpoint', aclName, 'execute')] || null;
  }
  for (const r of def.resources) {
    const managed = D.restOpFields(r);
    if (r.auth && restAcl[r.handler] !== undefined) {
      managed.requires_acl_authorization = restAcl[r.handler] ? 'true' : 'false';
      managed.enforce_acl = restAcl[r.handler] || '';
    }
    await upsert('sys_ws_operation', { web_service_definition: defId, name: r.name }, managed, { label: `${r.method} ${r.path}` });
  }
  const api = await getOne('sys_ws_definition', defId, ['base_uri', 'namespace']);
  console.log(`API base path: ${api.base_uri}/v1   (namespace "${api.namespace}")`);
}

// The account nim_push signs in with is the deploy and test account. Its sys_id goes into the
// setting nimbus.deploy.user (on the instance, never in the repo), where acl_background_script.js
// finds it. With --dev it also gets Nimbus Admin now: technician resources check roles exactly.
async function deployer() {
  const me = await request('GET', `/api/now/table/sys_user?sysparm_query=${enc('user_name=' + SN_USER)}&sysparm_fields=sys_id&sysparm_limit=2`);
  if (me.length !== 1) { note('error', 'deploy account', 'cannot find the account nim_push signs in with'); return; }
  const id = me[0].sys_id;
  const s = readJson('seed/settings.json').records.find((r) => r.u_name === 'nimbus.deploy.user');
  await upsert('u_intune_img_setting', { u_name: s.u_name }, { u_type: s.u_type, u_description: s.u_description, u_value: id });
  const rid = await roleId('x_intune_imaging_admin');
  if (!rid) { note('error', 'deploy account role', 'x_intune_imaging_admin missing'); return; }
  const has = await request('GET', `/api/now/table/sys_user_has_role?sysparm_query=${enc(`user=${id}^role=${rid}^inherited=false`)}&sysparm_fields=sys_id&sysparm_limit=1`);
  if (has.length) { note('ok', 'deploy account holds x_intune_imaging_admin'); return; }
  if (!DEV) { console.log('[info] the deploy account does not hold x_intune_imaging_admin; an admin grants it by hand where it is wanted'); return; }
  if (CHECK) { note('missing', 'deploy account role x_intune_imaging_admin (dev)'); return; }
  try { await insert('sys_user_has_role', { user: id, role: rid }); note('created', 'deploy account role x_intune_imaging_admin (dev)'); }
  catch (e) { note('error', 'deploy account role x_intune_imaging_admin (dev)', e.message); }
}

async function seed() {
  if (!CHECK) {
    const st = await aclStatus(false);
    if (st.missing && !ALLOW_OPEN) {
      problems.push(`seed: refused. ${st.missing} of ${st.total} Nimbus ACLs are missing, so the Nimbus tables are open to every signed-in user. ` +
        'Commit the Nimbus add-on update set first (tools/nim_build_updateset.js), or pass --allow-open to seed anyway (dev)');
      console.log('[refused] seed: Nimbus ACLs are missing (see the problems below)');
      return;
    }
    if (st.missing) console.log(`[warn] seeding with ${st.missing} Nimbus ACLs missing (--allow-open)`);
  }
  for (const r of readJson('seed/settings.json').records) {
    if (r.managed) continue;
    const value = DEV && r.devValue !== undefined ? r.devValue : r.u_value;
    await upsert('u_intune_img_setting', { u_name: r.u_name }, { u_type: r.u_type, u_description: r.u_description }, { insertOnly: { u_value: value } });
  }
  for (const r of readJson('seed/variables.json').records) {
    await upsert('u_intune_img_variable', { u_name: r.u_name }, { u_type: r.u_type, u_description: r.u_description },
      { insertOnly: { u_value: r.u_value, u_active: 'true' } });
  }
  for (const r of readJson('seed/credentials.json').records) {
    // Generated values are never printed, never read back and never overwritten.
    let insertOnly;
    if (r.generate === 'pepper') insertOnly = { u_value: crypto.randomBytes(32).toString('base64'), u_test_value: 'false', u_active: 'true' };
    else if (r.testValue && DEV) insertOnly = { u_value: 'TEST-ONLY-' + crypto.randomBytes(12).toString('hex'), u_test_value: 'true', u_active: 'true' };
    else if (r.testValue) insertOnly = { u_value: '', u_test_value: 'false', u_active: 'false' };
    else insertOnly = { u_value: '', u_test_value: 'false', u_active: 'true' };
    await upsert('u_intune_img_credential', { u_name: r.u_name }, { u_description: r.u_description, u_release_to_device: r.u_release_to_device }, { insertOnly });
  }
  for (const s of readJson('seed/sequences.json').records) {
    if (String(s.u_lab) === 'true' && !DEV) { console.log(`[skip] lab task sequence ${s.u_name} (dev only, --dev)`); continue; }
    const seqId = await upsert('u_intune_img_sequence', { u_name: s.u_name },
      { u_description: s.u_description, u_finish: s.u_finish, u_lab: s.u_lab, u_active: s.u_active });
    if (!seqId) continue;
    let current = null;
    for (const v of s.versions) {
      // Approved versions are frozen on the instance (business rule): change steps in a new version.
      const id = await upsert('u_intune_img_sequence_version', { u_sequence: seqId, u_version: String(v.u_version) }, {
        u_name: `${s.u_name} v${v.u_version}`, u_state: v.u_state, u_windows_release: v.u_windows_release || '', u_notes: v.u_notes || '',
        u_steps: JSON.stringify(v.steps, null, 2), u_variables: JSON.stringify(v.variables || {}, null, 2) }, { label: `${s.u_name} v${v.u_version}` });
      if (v.u_version === s.current) current = id;
    }
    if (current) await upsert('u_intune_img_sequence', { u_name: s.u_name }, { u_current_version: current }, { label: `${s.u_name} current version` });
  }
}

(async () => {
  if (args['acl-script']) return aclScript(path.resolve(String(args['acl-script'])));
  console.log(`nim_push ${CHECK ? '--check (read only)' : '(deploy)'}${DEV ? ' --dev' : ''} to ${HOST} from ${ROOT}`);
  const steps = [['roles', roles], ['tables', tables], ['fields', fields], ['choices', choices], ['numbers', numbers],
    ['acls', acls], ['scripts', scripts], ['rules', rules], ['jobs', jobs], ['rest', rest], ['deployer', deployer], ['seed', seed]];
  for (const [name, fn] of steps) {
    if (!want(name)) continue;
    console.log(`-- ${name}`);
    await fn();
  }
  console.log('Summary: ' + Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', '));
  if (problems.length) { console.log(`${problems.length} problem(s):`); problems.forEach((p) => console.log('  ' + p)); process.exit(1); }
})().catch((e) => fatal(e.message));