/**
 * Nimbus: RSA-OAEP encryption to a Nimbus Server's link key (contract: set-links), in plain JavaScript,
 * because ServiceNow has no API that encrypts to an arbitrary public certificate. Reads the RSA public
 * key out of an X.509 certificate (base64 DER), pads with OAEP (SHA-256 or SHA-1, MGF1 with the same
 * hash, empty label) and raises to the public exponent with Montgomery multiplication. Encryption only:
 * no private keys ever come near ServiceNow. Tested against Node's crypto (lab, 4096-bit keys).
 * Source of truth: servicenow/script_includes/IntuneImagingCrypto.js.
 */
var IntuneImagingCrypto = {
    // ---------- bytes ----------
    B64: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',
    fromBase64: function (s) {
        var map = {}, out = [], buf = 0, bits = 0, i;
        for (i = 0; i < 64; i++) map[this.B64.charAt(i)] = i;
        s = String(s || '').replace(/[^A-Za-z0-9+\/]/g, '');
        for (i = 0; i < s.length; i++) {
            buf = (buf << 6) | map[s.charAt(i)];
            bits += 6;
            if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
        }
        return out;
    },
    toBase64: function (b) {
        var out = '', i;
        for (i = 0; i < b.length; i += 3) {
            var n = (b[i] << 16) | ((i + 1 < b.length ? b[i + 1] : 0) << 8) | (i + 2 < b.length ? b[i + 2] : 0);
            out += this.B64.charAt((n >> 18) & 63) + this.B64.charAt((n >> 12) & 63) +
                (i + 1 < b.length ? this.B64.charAt((n >> 6) & 63) : '=') + (i + 2 < b.length ? this.B64.charAt(n & 63) : '=');
        }
        return out;
    },
    utf8: function (s) {
        var out = [], i;
        s = String(s);
        for (i = 0; i < s.length; i++) {
            var c = s.charCodeAt(i);
            if (c < 128) out.push(c);
            else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
            else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
        }
        return out;
    },
    hex: function (b) {
        var out = '', i;
        for (i = 0; i < b.length; i++) out += (b[i] < 16 ? '0' : '') + b[i].toString(16);
        return out.toUpperCase();
    },

    // ---------- hashes ----------
    sha256: function (msg) {
        var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
            0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
            0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
            0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
            0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
            0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
        var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
        var m = this.pad64(msg, false), W = [], i, j;
        for (i = 0; i < m.length; i += 64) {
            for (j = 0; j < 16; j++) W[j] = (m[i + 4 * j] << 24) | (m[i + 4 * j + 1] << 16) | (m[i + 4 * j + 2] << 8) | m[i + 4 * j + 3];
            for (j = 16; j < 64; j++) {
                var x = W[j - 15], y = W[j - 2];
                var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
                var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
                W[j] = (W[j - 16] + s0 + W[j - 7] + s1) | 0;
            }
            var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
            for (j = 0; j < 64; j++) {
                var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
                var t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[j] + W[j]) | 0;
                var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
                var t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
                h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
            }
            H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
            H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
        }
        return this.words(H);
    },
    sha1: function (msg) {
        var H = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
        var m = this.pad64(msg, false), W = [], i, j;
        for (i = 0; i < m.length; i += 64) {
            for (j = 0; j < 16; j++) W[j] = (m[i + 4 * j] << 24) | (m[i + 4 * j + 1] << 16) | (m[i + 4 * j + 2] << 8) | m[i + 4 * j + 3];
            for (j = 16; j < 80; j++) { var v = W[j - 3] ^ W[j - 8] ^ W[j - 14] ^ W[j - 16]; W[j] = (v << 1) | (v >>> 31); }
            var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4];
            for (j = 0; j < 80; j++) {
                var f = j < 20 ? (b & c) | (~b & d) : j < 40 ? b ^ c ^ d : j < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d;
                var k = j < 20 ? 0x5a827999 : j < 40 ? 0x6ed9eba1 : j < 60 ? 0x8f1bbcdc : 0xca62c1d6;
                var t = (((a << 5) | (a >>> 27)) + f + e + k + W[j]) | 0;
                e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t;
            }
            H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0; H[4] = (H[4] + e) | 0;
        }
        return this.words(H);
    },
    pad64: function (msg) {
        var m = msg.slice(0), bitLen = msg.length * 8;
        m.push(0x80);
        while (m.length % 64 !== 56) m.push(0);
        var hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
        m.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
        return m;
    },
    words: function (H) {
        var out = [], i;
        for (i = 0; i < H.length; i++) out.push((H[i] >>> 24) & 255, (H[i] >>> 16) & 255, (H[i] >>> 8) & 255, H[i] & 255);
        return out;
    },

    // ---------- the certificate's RSA key ----------
    // X.509 (DER): find rsaEncryption, then its BIT STRING holding SEQUENCE { modulus, publicExponent }.
    publicKey: function (certB64) {
        var der = this.fromBase64(certB64), oid = [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01], p = -1, i, j;
        for (i = 0; i + oid.length <= der.length && p < 0; i++) {
            for (j = 0; j < oid.length && der[i + j] === oid[j]; j++) { /* match */ }
            if (j === oid.length) p = i + oid.length;
        }
        if (p < 0) throw new Error('The certificate holds no RSA key');
        if (der[p] === 0x05) p += 2;
        var self = this;
        function item(tag) {
            if (der[p] !== tag) throw new Error('Unexpected certificate layout');
            p++;
            var len = der[p++];
            if (len & 0x80) { var n = len & 0x7f; len = 0; while (n--) len = len * 256 + der[p++]; }
            return len;
        }
        item(0x03); p++;           // BIT STRING, unused-bits byte
        item(0x30);                // RSAPublicKey SEQUENCE
        var ml = item(0x02), mod = der.slice(p, p + ml); p += ml;
        var el = item(0x02), exp = der.slice(p, p + el);
        while (mod.length && mod[0] === 0) mod.shift();
        return { modulus: mod, exponent: exp, bytes: mod.length, thumbprint: self.hex(self.sha1(der)) };
    },

    // ---------- big numbers: 24-bit limbs, little-endian (products stay below 2^53) ----------
    BASE: 16777216,
    limbs: function (bytes, k) {
        var out = [], i;
        for (i = 0; i < k; i++) out.push(0);
        for (i = 0; i < bytes.length; i++) {
            var pos = bytes.length - 1 - i, limb = Math.floor(pos / 3);
            if (limb < k) out[limb] += bytes[i] * [1, 256, 65536][pos % 3];
        }
        return out;
    },
    toBytes: function (x, len) {
        var out = [], i;
        for (i = len - 1; i >= 0; i--) { var limb = x[Math.floor(i / 3)] || 0; out.push(Math.floor(limb / [1, 256, 65536][i % 3]) % 256); }
        return out;
    },
    geq: function (a, b) {
        for (var i = Math.max(a.length, b.length) - 1; i >= 0; i--) {
            var x = a[i] || 0, y = b[i] || 0;
            if (x !== y) return x > y;
        }
        return true;
    },
    subInPlace: function (a, b) {
        var borrow = 0;
        for (var i = 0; i < a.length; i++) {
            var s = a[i] - (b[i] || 0) - borrow;
            if (s < 0) { s += 16777216; borrow = 1; } else borrow = 0;
            a[i] = s;
        }
    },
    montMul: function (a, b, n, n0, k) {
        var t = [], i, j, s, carry, m;
        for (i = 0; i < k + 2; i++) t.push(0);
        for (i = 0; i < k; i++) {
            var ai = a[i];
            carry = 0;
            for (j = 0; j < k; j++) { s = t[j] + ai * b[j] + carry; t[j] = s % 16777216; carry = Math.floor(s / 16777216); }
            s = t[k] + carry; t[k] = s % 16777216; t[k + 1] += Math.floor(s / 16777216);
            m = (t[0] * n0) % 16777216;
            carry = 0;
            for (j = 0; j < k; j++) { s = t[j] + m * n[j] + carry; t[j] = s % 16777216; carry = Math.floor(s / 16777216); }
            s = t[k] + carry; t[k] = s % 16777216; t[k + 1] += Math.floor(s / 16777216);
            for (j = 0; j <= k; j++) t[j] = t[j + 1];
            t[k + 1] = 0;
        }
        var r = t.slice(0, k + 1);
        if (this.geq(r, n)) this.subInPlace(r, n);
        return r.slice(0, k);
    },
    // a * b mod 2^24 without losing bits (a * b can reach 2^48).
    mulMod: function (a, b) {
        return ((a * (b % 4096)) % 16777216 + ((a * Math.floor(b / 4096)) % 4096) * 4096) % 16777216;
    },
    // m^e mod n, all as big-endian byte arrays; returns len bytes.
    modPow: function (mBytes, eBytes, nBytes, len) {
        var k = Math.ceil(nBytes.length / 3), n = this.limbs(nBytes, k), i;
        // n0 = -n^-1 mod 2^24 (Newton iteration on the low limb: 1, 2, 4, 8, 16, 32 correct bits)
        var inv = 1;
        for (i = 0; i < 5; i++) inv = this.mulMod(inv, (2 - this.mulMod(n[0], inv) + 16777216) % 16777216);
        var n0 = (16777216 - inv) % 16777216;
        // R^2 mod n by doubling 1, 2 * 24k times (kept per modulus: both links use the same key).
        var ck = this.hex(nBytes.slice(-16)), cache = this._r2 || (this._r2 = {});
        var r2 = cache[ck] ? cache[ck].slice(0) : this.limbs([1], k + 1), nn = n.concat([0]);
        for (i = 0; !cache[ck] && i < 48 * k; i++) {
            var c = 0;
            for (var j = 0; j <= k; j++) { var v = r2[j] * 2 + c; r2[j] = v % 16777216; c = Math.floor(v / 16777216); }
            if (this.geq(r2, nn)) this.subInPlace(r2, nn);
        }
        r2 = r2.slice(0, k);
        cache[ck] = r2.slice(0);
        var x = this.montMul(this.limbs(mBytes, k), r2, n, n0, k);
        var acc = this.montMul(this.limbs([1], k), r2, n, n0, k);
        for (i = 0; i < eBytes.length; i++) {
            for (var bit = 7; bit >= 0; bit--) {
                acc = this.montMul(acc, acc, n, n0, k);
                if ((eBytes[i] >> bit) & 1) acc = this.montMul(acc, x, n, n0, k);
            }
        }
        return this.toBytes(this.montMul(acc, this.limbs([1], k), n, n0, k), len);
    },

    // ---------- OAEP (RFC 8017, empty label) ----------
    mgf1: function (seed, len, hash) {
        var out = [], c = 0;
        while (out.length < len) {
            out = out.concat(hash.call(this, seed.concat([(c >>> 24) & 255, (c >>> 16) & 255, (c >>> 8) & 255, c & 255])));
            c++;
        }
        return out.slice(0, len);
    },
    // Encrypts text to the certificate's key. randomBytes(n) returns n random byte values.
    encrypt: function (certB64, text, padding, randomBytes) {
        var key = this.publicKey(certB64), k = key.bytes, hash = padding === 'oaep-sha1' ? this.sha1 : this.sha256, hLen = padding === 'oaep-sha1' ? 20 : 32;
        var msg = this.utf8(text), i;
        if (msg.length > k - 2 * hLen - 2) throw new Error('The link is too long to encrypt to this key');
        var db = hash.call(this, []);
        for (i = 0; i < k - msg.length - 2 * hLen - 2; i++) db.push(0);
        db.push(1);
        db = db.concat(msg);
        var seed = randomBytes(hLen);
        if (!seed || seed.length !== hLen) throw new Error('No random bytes');
        var dbMask = this.mgf1(seed, k - hLen - 1, hash);
        for (i = 0; i < db.length; i++) db[i] ^= dbMask[i];
        var seedMask = this.mgf1(db, hLen, hash);
        for (i = 0; i < hLen; i++) seed[i] ^= seedMask[i];
        var em = [0].concat(seed).concat(db);
        return { cipher: this.toBase64(this.modPow(em, key.exponent, key.modulus, k)), thumbprint: key.thumbprint };
    },
    // ServiceNow's secure random, as bytes.
    secureRandom: function (n) {
        var out = [];
        while (out.length < n) {
            var r = Number(GlideSecureRandomUtil.getSecureRandomInt());
            out.push(r & 255, (r >>> 8) & 255, (r >>> 16) & 255, (r >>> 24) & 255);
        }
        return out.slice(0, n);
    }
};
