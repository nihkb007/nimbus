// Lab only: decodes the QR code in a PNG (a rendered splash) with jsQR, to prove it scans.
// Usage: node qr-decode.js <toolsDir> <png> [x y w h]   (optional crop around the code)
'use strict';
const path = require('path');
const fs = require('fs');
const req = (m) => require(path.join(process.argv[2], 'node_modules', m));
const { PNG } = req('pngjs');
const jsQR = req('jsqr');
const png = PNG.sync.read(fs.readFileSync(process.argv[3]));
let [x, y, w, h] = process.argv.slice(4).map(Number);
if (!w) { x = 0; y = 0; w = png.width; h = png.height; }
const data = new Uint8ClampedArray(w * h * 4);
for (let r = 0; r < h; r++) {
  png.data.copy(Buffer.from(data.buffer), r * w * 4, ((y + r) * png.width + x) * 4, ((y + r) * png.width + x + w) * 4);
}
const code = jsQR(data, w, h);
process.stdout.write(code ? code.data : '');
process.exit(code ? 0 : 1);
