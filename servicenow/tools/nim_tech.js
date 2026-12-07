#!/usr/bin/env node
// Nimbus technician actions from the command line, through the authenticated tech/ resources of
// the Nimbus REST API (what the ServiceNow pages will do). For lab runs and the contract test.
//   node servicenow/tools/nim_tech.js assign <serial> [sequence] [--countdown 0] [--site BEJ]
//   node servicenow/tools/nim_tech.js claim <code> [sequence] [--site BEJ]
//   node servicenow/tools/nim_tech.js claims [serial]
//   node servicenow/tools/nim_tech.js job <jobId or IMG number>
//   node servicenow/tools/nim_tech.js control <jobId or IMG number> <none|retry|skip|abort>
// Signs in as SN_USER from <root>\IntuneSync-Dev\.env (or --env); never prints the credentials.
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');

const argv = process.argv.slice(2);
const opts = {};
const pos = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) { opts[argv[i].slice(2)] = argv[i + 1]; i++; } else pos.push(argv[i]);
}
const envFile = opts.env || process.env.NIMBUS_ENV || path.resolve(__dirname, '..', '..', '..', 'IntuneSync-Dev', '.env');
const env = {};
for (const line of fs.readFileSync(envFile, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
}
const host = String(env.SN_INSTANCE || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^([^.]+)$/, '$1.service-now.com');
const auth = 'Basic ' + Buffer.from(env.SN_USER + ':' + env.SN_PASS).toString('base64');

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
  const def = await call('GET', '/api/now/table/sys_ws_definition?sysparm_query=service_id%3Dnimbus&sysparm_fields=base_uri');
  const baseUri = def.json && def.json.result && def.json.result[0] && def.json.result[0].base_uri;
  if (!baseUri) throw new Error('The nimbus Scripted REST API is not on this instance; run nim_push.js first');
  const tech = (m, p, b) => call(m, `${baseUri}/v1/tech/${p}`, b);
  const [cmd, a, b] = pos;
  let r;
  if (cmd === 'assign' && a) {
    const body = { serial: a, sequence: b || 'Contract skeleton' };
    if (opts.countdown !== undefined) body.countdownSeconds = Number(opts.countdown);
    if (opts.site) body.site = opts.site;
    r = await tech('POST', 'assignments', body);
  } else if (cmd === 'claim' && a) {
    const body = { sequence: b || 'Contract skeleton' };
    if (opts.site) body.site = opts.site;
    r = await tech('POST', `claims/${encodeURIComponent(a.replace(/-/g, ''))}/claim`, body);
  } else if (cmd === 'claims') {
    r = await tech('GET', 'claims' + (a ? `?serial=${encodeURIComponent(a)}` : ''));
  } else if (cmd === 'job' && a) {
    r = await tech('GET', `jobs/${encodeURIComponent(a)}`);
  } else if (cmd === 'control' && a && b) {
    r = await tech('POST', `jobs/${encodeURIComponent(a)}/control`, { command: b });
  } else {
    console.log('usage: nim_tech.js assign <serial> [sequence] | claim <code> [sequence] | claims [serial] | job <id> | control <id> <command>');
    process.exit(2);
  }
  console.log(`${r.status} ${JSON.stringify(r.json && (r.json.result !== undefined ? r.json.result : r.json), null, 2)}`);
  process.exit(r.status < 300 ? 0 : 1);
})().catch((e) => { console.error('nim_tech: ' + e.message); process.exit(2); });
