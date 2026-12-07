#!/usr/bin/env node
// Creates ServiceNow's request signing key for Nimbus Server (docs/03-api-contract.md, "Nimbus
// Server requests"), once per instance:
//   node servicenow/tools/nim_signing.js --out <folder>        # create (refuses if one exists)
//   node servicenow/tools/nim_signing.js --out <folder> --new  # replace (Nimbus Server then needs the new .cer)
// An RSA 3072 key and a self-signed certificate (3 years) are made with openssl in a temporary
// folder, packed as PKCS12 with a random password, uploaded as a sys_certificate PKCS12 Key Store
// record, and the password goes into the u_intune_img_credential row nimbus-signing-key (write
// only). Settings nimbus.signing.certificate and nimbus.signing.alias point at it. Only the public
// certificate (.cer, DER) is written to --out; the temporary folder with the private key is
// removed. Never prints the password or the key. Signs in as SN_USER from <root>\IntuneSync-Dev\.env.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const argv = process.argv.slice(2);
const outDir = argv.indexOf('--out') > -1 ? argv[argv.indexOf('--out') + 1] : '';
const replace = argv.includes('--new');
if (!outDir) { console.error('Usage: nim_signing.js --out <folder> [--new]'); process.exit(2); }
const envFile = path.resolve(__dirname, '..', '..', '..', 'IntuneSync-Dev', '.env');
const env = {};
for (const line of fs.readFileSync(envFile, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
}
const host = String(env.SN_INSTANCE || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^([^.]+)$/, '$1.service-now.com');
const instance = host.split('.')[0];
const auth = 'Basic ' + Buffer.from(env.SN_USER + ':' + env.SN_PASS).toString('base64');
const OPENSSL = ['C:\\Program Files\\Git\\usr\\bin\\openssl.exe', 'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe'].find((p) => fs.existsSync(p)) || 'openssl';
const ALIAS = 'nimbus-signing';

async function call(method, p, body, type) {
  const headers = { Authorization: auth, Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = type || 'application/json';
  const r = await fetch('https://' + host + p, { method, headers, body: body === undefined ? undefined : (type ? body : JSON.stringify(body)) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  if (r.status >= 300) throw new Error(method + ' ' + p.split('?')[0] + ': HTTP ' + r.status + ' ' + text.slice(0, 200));
  return json && json.result;
}
const one = async (table, query, fields) => ((await call('GET', `/api/now/table/${table}?sysparm_limit=1&sysparm_fields=${fields}&sysparm_query=${encodeURIComponent(query)}`)) || [])[0] || null;

(async () => {
  console.log('Nimbus signing key for ' + host);
  const setCert = await one('u_intune_img_setting', 'u_name=nimbus.signing.certificate', 'sys_id,u_value');
  const setAlias = await one('u_intune_img_setting', 'u_name=nimbus.signing.alias', 'sys_id,u_value');
  const credRow = await one('u_intune_img_credential', 'u_name=nimbus-signing-key', 'sys_id');
  if (!setCert || !setAlias || !credRow) throw new Error('Run nim_push.js first: the nimbus.signing settings or the nimbus-signing-key credential row is missing');
  if (setCert.u_value && !replace) throw new Error('A signing key already exists (sys_certificate ' + setCert.u_value + '). Use --new to replace it.');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nimbus-sign-'));
  try {
    const pw = crypto.randomBytes(24).toString('base64').replace(/[+/=]/g, 'x');
    const childEnv = Object.assign({}, process.env, { NIMBUS_P12_PW: pw, MSYS_NO_PATHCONV: '1' });
    const subj = '/CN=Nimbus request signing (' + instance + ')/O=Nimbus';
    execFileSync(OPENSSL, ['req', '-x509', '-newkey', 'rsa:3072', '-sha256', '-days', '1095', '-nodes', '-keyout', path.join(tmp, 'key.pem'),
      '-out', path.join(tmp, 'cert.pem'), '-subj', subj], { env: childEnv, stdio: ['ignore', 'ignore', 'pipe'] });
    execFileSync(OPENSSL, ['pkcs12', '-export', '-inkey', path.join(tmp, 'key.pem'), '-in', path.join(tmp, 'cert.pem'), '-name', ALIAS,
      '-out', path.join(tmp, 'store.p12'), '-passout', 'env:NIMBUS_P12_PW'], { env: childEnv, stdio: ['ignore', 'ignore', 'pipe'] });
    const pem = fs.readFileSync(path.join(tmp, 'cert.pem'), 'utf8');
    const x = new crypto.X509Certificate(pem);
    const der = x.raw;
    const thumb = crypto.createHash('sha1').update(der).digest('hex').toUpperCase();

    const rec = await call('POST', '/api/now/table/sys_certificate', {
      name: 'Nimbus request signing', type: 'pkcs12_key_store', key_store_password: pw, active: 'true',
      short_description: 'Nimbus (IntuneSync Imaging): signs requests for Nimbus Server. Thumbprint ' + thumb + '. Created by nim_signing.js; the password is in the Nimbus credential nimbus-signing-key.'
    });
    await call('POST', `/api/now/attachment/file?table_name=sys_certificate&table_sys_id=${rec.sys_id}&file_name=nimbus-signing.p12`,
      fs.readFileSync(path.join(tmp, 'store.p12')), 'application/x-pkcs12');
    await call('PATCH', '/api/now/table/u_intune_img_credential/' + credRow.sys_id, { u_value: pw, u_active: 'true', u_test_value: 'false' });
    await call('PATCH', '/api/now/table/u_intune_img_setting/' + setCert.sys_id, { u_value: rec.sys_id });
    await call('PATCH', '/api/now/table/u_intune_img_setting/' + setAlias.sys_id, { u_value: ALIAS });

    fs.mkdirSync(outDir, { recursive: true });
    const cerFile = path.join(outDir, 'ServiceNow-Nimbus-signing-' + instance + '.cer');
    fs.writeFileSync(cerFile, der);
    console.log('Created sys_certificate ' + rec.sys_id + ' (PKCS12 key store, alias ' + ALIAS + ')');
    console.log('Thumbprint ' + thumb + ', valid until ' + new Date(x.validTo).toISOString().slice(0, 10));
    console.log('Public certificate for Nimbus Server Setup: ' + cerFile);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error('Stopped: ' + e.message); process.exit(1); });
