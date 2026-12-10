// ─── Cryptographic Primitives (GAS Utilities + Node Crypto) ──────────────────
// Provides PBKDF2-HMAC-SHA256 (10,000 iterations), SHA-256 token hashing,
// random salt/token generation, and constant-time equality across both
// Google Apps Script V8 and Node.js (Jest).

import type {} from './gasGlobals';

export const PBKDF2_ITERATIONS = 10_000;
export const PBKDF2_KEY_LENGTH = 32;
export const SALT_BYTE_LENGTH = 16;
export const TOKEN_BYTE_LENGTH = 32;

// ─── Provider Interface ──────────────────────────────────────────────────────

export interface CryptoProvider {
  sha256(data: Uint8Array): Uint8Array;
  hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array;
  randomBytes(length: number): Uint8Array;
  randomUuid(): string;
}

// ─── Encoding Helpers (Runtime-Agnostic, No TextEncoder Required) ────────────

export function utf8ToBytes(str: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let codePoint = str.charCodeAt(i);
    if (codePoint >= 0xd800 && codePoint <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        codePoint = ((codePoint - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i += 1;
      }
    }
    if (codePoint < 0x80) {
      bytes.push(codePoint);
    } else if (codePoint < 0x800) {
      bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint < 0x10000) {
      bytes.push(
        0xe0 | (codePoint >> 12),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    } else {
      bytes.push(
        0xf0 | (codePoint >> 18),
        0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    throw new Error('Invalid hex string');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

// ─── Pure-JS SHA-256 (FIPS 180-4) & HMAC-SHA256 (RFC 2104) ───────────────────
// Used by GasCryptoProvider so GAS V8 never hits Utilities.computeHmacSha256Signature
// byte-array overload incompatibilities or 10,000x Java-bridge overhead.

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function pureSha256(data: Uint8Array): Uint8Array {
  const len = data.length;
  const bitLenHi = Math.floor(len / 0x20000000);
  const bitLenLo = (len << 3) >>> 0;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data, 0);
  padded[len] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const w15 = w[i - 15];
      const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
      const w2 = w[i - 2];
      const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

export function pureHmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
  const blockSize = 64;
  const keyBlock = new Uint8Array(blockSize);
  if (key.length > blockSize) {
    keyBlock.set(pureSha256(key), 0);
  } else {
    keyBlock.set(key, 0);
  }

  const inner = new Uint8Array(blockSize + message.length);
  const outer = new Uint8Array(blockSize + 32);
  for (let i = 0; i < blockSize; i++) {
    inner[i] = keyBlock[i] ^ 0x36;
    outer[i] = keyBlock[i] ^ 0x5c;
  }
  inner.set(message, blockSize);
  outer.set(pureSha256(inner), blockSize);
  return pureSha256(outer);
}

// ─── GAS Utilities Adapter ───────────────────────────────────────────────────

export class GasCryptoProvider implements CryptoProvider {
  sha256(data: Uint8Array): Uint8Array {
    return pureSha256(data);
  }

  hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
    return pureHmacSha256(key, message);
  }

  randomBytes(length: number): Uint8Array {
    const out = new Uint8Array(length);
    let offset = 0;
    let counter = 0;
    while (offset < length) {
      // Combine two CSPRNG UUIDv4s (~244 bits entropy) + counter and whiten with SHA-256
      const seed = `${Utilities.getUuid()}:${Utilities.getUuid()}:${Date.now()}:${counter++}`;
      const block = this.sha256(utf8ToBytes(seed));
      const copyLen = Math.min(block.length, length - offset);
      out.set(block.subarray(0, copyLen), offset);
      offset += copyLen;
    }
    return out;
  }

  randomUuid(): string {
    return Utilities.getUuid();
  }
}

// ─── Node Crypto Adapter (for Jest Tests) ────────────────────────────────────

interface NodeHashLike {
  update(data: Uint8Array): NodeHashLike;
  digest(): Uint8Array;
}

export interface NodeCryptoModule {
  createHash(algorithm: string): NodeHashLike;
  createHmac(algorithm: string, key: Uint8Array): NodeHashLike;
  randomBytes(size: number): Uint8Array;
  randomUUID(): string;
}

declare const require: ((id: string) => unknown) | undefined;

export class NodeCryptoProvider implements CryptoProvider {
  private readonly nodeCrypto: NodeCryptoModule;

  constructor(nodeCrypto?: NodeCryptoModule) {
    if (nodeCrypto) {
      this.nodeCrypto = nodeCrypto;
    } else if (typeof require === 'function') {
      const nodeCryptoId = ['cry', 'pto'].join('');
      this.nodeCrypto = require(nodeCryptoId) as NodeCryptoModule;
    } else {
      throw new Error('NodeCryptoProvider requires Node.js crypto module');
    }
  }

  sha256(data: Uint8Array): Uint8Array {
    return new Uint8Array(this.nodeCrypto.createHash('sha256').update(data).digest());
  }

  hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
    return new Uint8Array(
      this.nodeCrypto.createHmac('sha256', key).update(message).digest(),
    );
  }

  randomBytes(length: number): Uint8Array {
    return new Uint8Array(this.nodeCrypto.randomBytes(length));
  }

  randomUuid(): string {
    return this.nodeCrypto.randomUUID();
  }
}

// ─── PBKDF2-HMAC-SHA256 (RFC 2898) ──────────────────────────────────────────

export function pbkdf2Sha256(
  provider: CryptoProvider,
  password: string | Uint8Array,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS,
  keyLength = PBKDF2_KEY_LENGTH,
): Uint8Array {
  if (!Number.isInteger(iterations) || iterations < 1) {
    throw new Error('PBKDF2 iterations must be a positive integer');
  }
  if (!Number.isInteger(keyLength) || keyLength < 1) {
    throw new Error('PBKDF2 keyLength must be a positive integer');
  }

  const passwordBytes = typeof password === 'string' ? utf8ToBytes(password) : password;
  const hLen = 32;
  const blockCount = Math.ceil(keyLength / hLen);
  const derived = new Uint8Array(blockCount * hLen);

  const saltWithCounter = new Uint8Array(salt.length + 4);
  saltWithCounter.set(salt, 0);

  for (let block = 1; block <= blockCount; block++) {
    saltWithCounter[salt.length] = (block >>> 24) & 0xff;
    saltWithCounter[salt.length + 1] = (block >>> 16) & 0xff;
    saltWithCounter[salt.length + 2] = (block >>> 8) & 0xff;
    saltWithCounter[salt.length + 3] = block & 0xff;

    let u = provider.hmacSha256(passwordBytes, saltWithCounter);
    const t = new Uint8Array(u);

    for (let iter = 2; iter <= iterations; iter++) {
      u = provider.hmacSha256(passwordBytes, u);
      for (let k = 0; k < hLen; k++) {
        t[k] ^= u[k];
      }
    }

    derived.set(t, (block - 1) * hLen);
  }

  return derived.subarray(0, keyLength);
}

// ─── Constant-Time Comparison ────────────────────────────────────────────────

export function constantTimeEqual(
  a: string | Uint8Array,
  b: string | Uint8Array,
): boolean {
  const bytesA = typeof a === 'string' ? utf8ToBytes(a) : a;
  const bytesB = typeof b === 'string' ? utf8ToBytes(b) : b;

  let diff = bytesA.length ^ bytesB.length;
  const maxLen = Math.max(bytesA.length, bytesB.length);
  for (let i = 0; i < maxLen; i++) {
    const va = i < bytesA.length ? bytesA[i] : 0;
    const vb = i < bytesB.length ? bytesB[i] : 0;
    diff |= va ^ vb;
  }
  return diff === 0;
}

// ─── High-Level Auth Crypto Helpers ──────────────────────────────────────────

export function generateSalt(provider: CryptoProvider): string {
  return bytesToHex(provider.randomBytes(SALT_BYTE_LENGTH));
}

export function generateSessionToken(provider: CryptoProvider): string {
  return bytesToHex(provider.randomBytes(TOKEN_BYTE_LENGTH));
}

export function hashToken(provider: CryptoProvider, token: string): string {
  return bytesToHex(provider.sha256(utf8ToBytes(token)));
}

export function hashPassword(
  provider: CryptoProvider,
  password: string,
  saltHex?: string,
  iterations = PBKDF2_ITERATIONS,
): { hash: string; salt: string } {
  const salt = saltHex ?? generateSalt(provider);
  const derived = pbkdf2Sha256(provider, password, hexToBytes(salt), iterations);
  return { hash: bytesToHex(derived), salt };
}

export function verifyPassword(
  provider: CryptoProvider,
  password: string,
  saltHex: string,
  expectedHashHex: string,
  iterations = PBKDF2_ITERATIONS,
): boolean {
  if (!saltHex || !expectedHashHex) return false;
  try {
    const derived = pbkdf2Sha256(provider, password, hexToBytes(saltHex), iterations);
    return constantTimeEqual(bytesToHex(derived), expectedHashHex);
  } catch {
    return false;
  }
}
