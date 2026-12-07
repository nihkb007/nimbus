// Lab only: prints the npm "qrcode" package's matrix (rows of 0 and 1) for a byte-mode, level M
// code, to check boot/splash/NimbusQr.psm1 against an independent implementation.
// Usage: node qr-reference.js <toolsDir> <text> <version> <mask>
'use strict';
const path = require('path');
const QRCode = require(path.join(process.argv[2], 'node_modules', 'qrcode'));
const [text, version, mask] = [process.argv[3], Number(process.argv[4]), Number(process.argv[5])];
const qr = QRCode.create([{ data: Buffer.from(text, 'utf8'), mode: 'byte' }],
  { errorCorrectionLevel: 'M', version, maskPattern: mask });
const n = qr.modules.size;
const rows = [];
for (let y = 0; y < n; y++) {
  let r = '';
  for (let x = 0; x < n; x++) r += qr.modules.get(y, x) ? '1' : '0';
  rows.push(r);
}
process.stdout.write(rows.join('\n'));
