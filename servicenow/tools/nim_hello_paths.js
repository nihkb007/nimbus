#!/usr/bin/env node
// Nimbus: proves on dev which hellos may take an assigned serial's job token (docs/03-api-contract.md,
// boot/hello). Dev only. Each branch gets its own fresh test serial and assignment:
//   spoofed address headers (claim), an office address in nimbus.hello.assigned_sources (assigned),
//   the hardware UUID in the Nimbus agent table (assigned), an unknown UUID and a placeholder UUID
//   (claim, with the timeline event for IT), and the hardware UUID of a real CMDB computer (assigned,
//   read only, job cancelled at once). The lab branch is the contract test with a NIMCONTRACT serial.
// It sets nimbus.hello.assigned_sources to this machine's address for one hello, then back to empty.
// Creates on first run: site TST and the non-lab sequence "Dev hello path test" (facts step only).
// Prints no tokens, UUIDs, user names or addresses. Usage: node servicenow/tools/nim_hello_paths.js [--env <file>]
const fs = require('fs'), https = require('https'), crypto = require('crypto'), path = require('path');
const argi = process.argv.indexOf('--env');
const ENV_FILE = argi > 0 ? process.argv[argi + 1] : (process.env.NIMBUS_ENV || path.resolve(__dirname, '..', '..', '..', 'IntuneSync-Dev', '.env'));
const env = {}; for (const l of fs.readFileSync(ENV_FILE, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) { const m = l.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/); if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2'); }
const host = String(env.SN_INSTANCE).replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^([^.]+)$/, '$1.service-now.com');
if (!['example.service-now.com'].includes(host.toLowerCase())) { console.error('nim_hello_paths: dev instances only'); process.exit(2); }
const AUTH = 'Basic ' + Buffer.from(env.SN_USER + ':' + env.SN_PASS).toString('base64');
const BASE = '/api/contoso/nimbus/v1';
function call(method, p, body, headers = {}, auth = true) {
  return new Promise((res, rej) => {
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const h = Object.assign({ Accept: 'application/json' }, headers);
    if (auth) h.Authorization = AUTH;
    if (data) { h['Content-Type'] = 'application/json'; h['Content-Length'] = data.length; }
    const r = https.request({ host, path: p, method, headers: h }, (x) => { const c = []; x.on('data', (d) => c.push(d)); x.on('end', () => { const t = Buffer.concat(c).toString(); let j = null; try { j = JSON.parse(t); } catch {} res({ status: x.statusCode, json: j && j.result !== undefined ? j.result : j, raw: j }); }); });
    r.on('error', rej); if (data) r.write(data); r.end();
  });
}
const q = encodeURIComponent;
const table = (t, query, fields) => call('GET', `/api/now/table/${t}?sysparm_query=${q(query)}&sysparm_fields=${fields}&sysparm_exclude_reference_link=true&sysparm_limit=20`).then((r) => r.json || []);
const mask = (s) => String(s || '').replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, (ip) => ip === '198.51.100.7' ? ip : 'x.x.x.x').split(env.SN_USER).join('<deploy account>');
const uuid = () => crypto.randomUUID().toUpperCase();
const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
const hello = (serial, u, headers) => call('POST', BASE + '/boot/hello', { serial, uuid: u, manufacturer: 'LENOVO', model: '21HD', chassisTypes: [10], mac: ['00-11-22-33-44-55'],
  network: { ip: '10.99.99.10', prefixLength: 24, gateway: '10.99.99.1' }, bootImageVersion: '0.1.0', mode: 'walkup', agentTicket: null }, headers || {}, false);
const SEQ = 'Dev hello path test';
const assign = (serial) => call('POST', BASE + '/tech/assignments', { serial, sequence: SEQ, site: 'TST', countdownSeconds: 0 });
const setSetting = async (name, value) => { const r = await table('u_intune_img_setting', `u_name=${name}`, 'sys_id'); return call('PATCH', `/api/now/table/u_intune_img_setting/${r[0].sys_id}`, { u_value: value }); };
async function cancel(h) { if (h.json && h.json.jobToken) await call('POST', `${BASE}/job/${h.json.jobId}/event`, { seq: 0, time: new Date().toISOString(), phase: 'boot', status: 'cancelled', percent: 0, message: 'Hello path test done' }, { Authorization: 'Bearer ' + h.json.jobToken }, false); }
async function report(label, expect, h, a) {
  const jobId = a && a.json && a.json.jobId;
  if (!jobId) { console.log(`FAIL ${label}: the assignment failed ${a && a.status} ${JSON.stringify(a && a.raw)}`); return; }
  const job = (await table('u_intune_img_job', `sys_id=${jobId}`, 'u_handover,u_state,u_number'))[0] || {};
  const ev = await table('u_intune_img_job_event', `u_job=${jobId}^u_phase=server^ORDERBYDESCsys_created_on`, 'u_message');
  const got = h.json && h.json.status;
  console.log(`${got === expect ? 'PASS' : 'FAIL'} ${label}: expected ${expect}, got ${h.status} ${got || JSON.stringify(h.raw)} | ${job.u_number} handover=${job.u_handover || '-'} state=${job.u_state}`);
  const shown = ev.map((e) => e.u_message).filter((m) => /^(Job token issued|A device said hello|The device said hello)/.test(m));
  if (shown.length) console.log('     timeline: ' + mask(shown[0]).slice(0, 500));
}
(async () => {
  let site = await table('u_intune_img_site', 'u_code=TST', 'sys_id');
  if (!site.length) await call('POST', '/api/now/table/u_intune_img_site', { u_code: 'TST', u_name: 'Dev test site (not real; Nimbus hello path tests)', u_active: 'true' });
  let seq = await table('u_intune_img_sequence', `u_name=${SEQ}`, 'sys_id');
  if (!seq.length) {
    const s = await call('POST', '/api/now/table/u_intune_img_sequence', { u_name: SEQ, u_lab: 'false', u_active: 'true', u_finish: 'entra', u_description: 'Dev only: proves the assigned-path rules (not lab-only on purpose). Facts step only. Not for devices.' });
    const v = await call('POST', '/api/now/table/u_intune_img_sequence_version', { u_sequence: s.json.sys_id, u_version: '1', u_name: SEQ + ' v1', u_state: 'approved',
      u_steps: JSON.stringify([{ id: 's1', type: 'facts', name: 'Collect device facts', params: {}, continueOnError: false }]), u_variables: '{}' });
    await call('PATCH', `/api/now/table/u_intune_img_sequence/${s.json.sys_id}`, { u_current_version: v.json.sys_id });
    console.log('setup: created the dev test sequence and site');
  }
  const ipSerial = 'NIMPATHIP' + stamp;
  await hello(ipSerial, uuid());
  const myIp = ((await table('u_intune_img_claim', `u_serial=${ipSerial}`, 'u_source_ip'))[0] || {}).u_source_ip || '';
  console.log(`source: ServiceNow records an address for this machine: ${myIp ? 'yes' : 'NO'}`);

  await setSetting('nimbus.hello.assigned_sources', '198.51.100.7');
  let s = 'NIMPATHX' + stamp, a = await assign(s);
  let h = await hello(s, uuid(), { 'X-Forwarded-For': '198.51.100.7', 'True-Client-IP': '198.51.100.7', 'X-Real-IP': '198.51.100.7', 'X-Client-IP': '198.51.100.7' });
  const spoof = ((await table('u_intune_img_claim', `u_serial=${s}`, 'u_source_ip'))[0] || {}).u_source_ip;
  await report('spoofed X-Forwarded-For, True-Client-IP, X-Real-IP, X-Client-IP naming an office address', 'claim', h, a);
  console.log(`     recorded source with spoof headers: ${spoof === myIp ? 'unchanged (the real address)' : spoof === '198.51.100.7' ? 'THE SPOOFED ADDRESS' : 'something else'}`);

  await setSetting('nimbus.hello.assigned_sources', myIp);
  s = 'NIMPATHS' + stamp; a = await assign(s);
  h = await hello(s, uuid());
  await report('office address in nimbus.hello.assigned_sources', 'assigned', h, a);
  await cancel(h);
  await setSetting('nimbus.hello.assigned_sources', '');
  console.log('     nimbus.hello.assigned_sources set back to empty');

  s = 'NIMPATHH' + stamp; const hu = uuid();
  await call('POST', '/api/now/table/u_intune_img_agent', { u_serial: s, u_uuid: hu, u_state: 'active', u_agent_version: 'test', u_facts: '{"note":"dev hello path test"}' });
  a = await assign(s);
  h = await hello(s, '{' + hu.toLowerCase() + '}');
  await report('hardware UUID matches the Nimbus agent record (sent lower case in braces)', 'assigned', h, a);
  await cancel(h);

  s = 'NIMPATHN' + stamp; a = await assign(s);
  h = await hello(s, uuid());
  await report('no office address, unknown UUID, not a lab serial', 'claim', h, a);
  s = 'NIMPATHZ' + stamp; a = await assign(s);
  h = await hello(s, '00000000-0000-0000-0000-000000000000');
  await report('placeholder UUID (all zeros) is never trusted', 'claim', h, a);

  const rows = await table('cmdb_serial_number', 'serial_number_type=uuid^valid=true^absent=false^cmdb_ci.sys_class_name=cmdb_ci_computer^cmdb_ci.serial_numberISNOTEMPTY^ORDERBYDESCsys_updated_on', 'serial_number,cmdb_ci.serial_number');
  let pick = null;
  for (const r of rows) {
    const same = await table('cmdb_serial_number', `serial_number_type=uuid^serial_number=${r.serial_number}`, 'sys_id');
    const asg = await table('u_intune_img_assignment', `u_serial=${r['cmdb_ci.serial_number']}`, 'sys_id');
    if (same.length === 1 && !asg.length && /^[A-Za-z0-9]{5,20}$/.test(r['cmdb_ci.serial_number'])) { pick = r; break; }
  }
  if (!pick) { console.log('SKIP CMDB branch: no computer CI with a unique UUID found'); return; }
  s = pick['cmdb_ci.serial_number']; a = await assign(s);
  h = await hello(s, pick.serial_number);
  await report('hardware UUID matches the CMDB (cmdb_serial_number, type uuid, of a real computer CI)', 'assigned', h, a);
  await cancel(h);
  const after = (await table('u_intune_img_job', `sys_id=${a.json && a.json.jobId}`, 'u_state'))[0] || {};
  console.log(`     that job after the cancel event: ${after.u_state}`);
})().catch((e) => { console.error(e.message); process.exit(2); });