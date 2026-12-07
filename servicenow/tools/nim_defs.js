// Nimbus record definitions shared by nim_push.js (deploy and check) and nim_build_updateset.js
// (the add-on update set), so both write exactly the same field values. Pure: reads the repo's
// servicenow/ files only, never the instance. Throws on a bad definition.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
function readJson(rel) { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/^\uFEFF/, '')); }
function readText(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'); }

// ---------- tables, fields, choices ----------
const TYPE = { string: 'string', json: 'string', choice: 'string', integer: 'integer', boolean: 'boolean', datetime: 'glide_date_time',
  date: 'glide_date', ref: 'reference', list: 'glide_list', password2: 'password2' };
function fieldDict(t, f) {
  const d = { column_label: f.l, internal_type: TYPE[f.t], mandatory: f.mandatory ? 'true' : 'false', display: f.display ? 'true' : 'false',
    default_value: f.default || '', active: 'true' };
  if (!d.internal_type) throw new Error(`unknown type ${f.t} for ${t.name}.${f.n}`);
  if (['string', 'json', 'password2'].includes(f.t)) d.max_length = String(f.len || 255);
  if (f.t === 'choice') { d.max_length = String(f.len || 40); d.choice = f.default ? '3' : '1'; }
  if (f.t === 'ref' || f.t === 'list') d.reference = f.ref;
  if (f.unique) d.unique = 'true';
  return d;
}
function choiceLabel(v) { return v.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()); }
// [{ value, label, sequence }] in the repo's order, sequence 10, 20, ...
function choiceRows(f) {
  return (f.choices || []).map((c, i) => {
    const [value, label] = Array.isArray(c) ? c : [c, choiceLabel(c)];
    return { value, label, sequence: String((i + 1) * 10) };
  });
}

// ---------- ACLs ----------
// acls.json: an operation is a role key, a list of role keys (any passes), "deny" (the deny role
// plus the deny script), or { roles, script } with script naming an entry in "scripts".
function aclDefs() {
  const def = readJson('acls.json');
  const list = [];
  const add = (name, type, op, spec) => {
    let keys;
    let script = '';
    const deny = spec === 'deny';
    if (deny) { keys = [def.deny.role]; script = def.deny.script; }
    else if (typeof spec === 'string') keys = [spec];
    else if (Array.isArray(spec)) keys = spec;
    else if (spec && typeof spec === 'object') {
      keys = [].concat(spec.roles);
      if (spec.script) {
        script = (def.scripts || {})[spec.script];
        if (!script) throw new Error(`acls.json: unknown script ${spec.script} for ${name} ${op}`);
      }
    } else throw new Error(`acls.json: bad entry for ${name} ${op}`);
    const roles = keys.map((k) => {
      const r = def.roles[k];
      if (!r) throw new Error(`acls.json: unknown role key ${k} for ${name} ${op}`);
      return r;
    });
    list.push({ name, type, op, roles, deny, script });
  };
  for (const [name, ops] of Object.entries(def.tables)) for (const [op, spec] of Object.entries(ops)) add(name, 'record', op, spec);
  for (const [name, ops] of Object.entries(def.fields || {})) for (const [op, spec] of Object.entries(ops)) add(name, 'record', op, spec);
  // The ACL type is a reference to sys_security_type, whose id for REST endpoints is REST_Endpoint
  // (exact case: the table query ignores case, but the stored reference must be the type's own id).
  for (const [name, r] of Object.entries(def.rest || {})) add(name, 'REST_Endpoint', 'execute', r.execute);
  return list;
}
function aclWanted(a) {
  return { active: 'true', admin_overrides: 'false', decision_type: 'allow', advanced: a.script ? 'true' : 'false', script: a.script, condition: '' };
}
function aclDescription(a) {
  return 'Nimbus: ' + a.op + (a.deny ? ' is denied to everyone; only server code writes these' : ' needs ' + a.roles.join(' or ') +
    (a.script ? ' and the script' : '')) + '. From servicenow/acls.json.';
}
// The REST ACL each technician resource (by handler) is enforced with: { handler: aclName }.
function restAclByHandler() {
  const out = {};
  for (const [aclName, r] of Object.entries(readJson('acls.json').rest || {})) for (const h of r.resources) out[h] = aclName;
  return out;
}

// ---------- code ----------
function scriptIncludeFields(s) {
  return { api_name: 'global.' + s.name, script: readText(`script_includes/${s.name}.js`), active: 'true', client_callable: 'false',
    access: 'package_private', description: s.description };
}
function ruleFields(r) {
  return { when: r.when, order: String(r.order), action_insert: String(!!r.action_insert), action_update: String(!!r.action_update),
    action_delete: String(!!r.action_delete), action_query: String(!!r.action_query), active: 'true', advanced: 'true',
    script: readText(`business_rules/${r.file}`), description: r.description };
}
function restDefFields(d) {
  return { name: d.name, active: 'true', is_versioned: 'false', consumes: 'application/json', produces: 'application/json', short_description: d.short_description };
}
// Without enforce_acl; the caller adds it for technician resources once the ACL exists.
function restOpFields(r) {
  return { http_method: r.method, relative_path: r.path, operation_script: readText(`rest/resources/${r.handler}.js`), active: 'true',
    requires_authentication: r.auth ? 'true' : 'false', requires_acl_authorization: 'false',
    requires_snc_internal_role: r.auth ? 'true' : 'false', consumes: 'application/json', produces: r.produces || 'application/json',
    produces_customized: r.produces ? 'true' : 'false',
    short_description: (r.auth ? 'Technician: ' : 'Device: ') + r.name };
}

module.exports = { ROOT, readJson, readText, TYPE, fieldDict, choiceLabel, choiceRows, aclDefs, aclWanted, aclDescription, restAclByHandler,
  scriptIncludeFields, ruleFields, restDefFields, restOpFields };
