import * as nodeCrypto from 'crypto';
import {
  GasCryptoProvider,
  PBKDF2_ITERATIONS,
  bytesToHex,
  hexToBytes,
  utf8ToBytes,
  pbkdf2Sha256,
  constantTimeEqual,
  generateSalt,
  generateSessionToken,
  hashToken,
  hashPassword,
  verifyPassword,
} from './crypto';
import { NodeCryptoProvider } from './test-helpers/nodeCryptoProvider';

describe('crypto primitives (PBKDF2-HMAC-SHA256, SHA-256, constant-time compare)', () => {
  const provider = new NodeCryptoProvider(nodeCrypto);

  it('matches Node crypto.pbkdf2Sync bit-for-bit at 10,000 iterations', () => {
    const password = 'CorrectHorseBatteryStaple!2025';
    const saltHex = '00112233445566778899aabbccddeeff';

    const actual = bytesToHex(
      pbkdf2Sha256(provider, password, hexToBytes(saltHex), PBKDF2_ITERATIONS, 32),
    );
    const expected = nodeCrypto
      .pbkdf2Sync(password, Buffer.from(saltHex, 'hex'), PBKDF2_ITERATIONS, 32, 'sha256')
      .toString('hex');

    expect(actual).toBe(expected);
  });

  it('handles multi-block PBKDF2 output (> 32 bytes) and UTF-8 passwords', () => {
    const password = 'รหัสผ่านปลอดภัย123';
    const salt = utf8ToBytes('thai-tax-salt');

    const actual = bytesToHex(pbkdf2Sha256(provider, password, salt, 100, 48));
    const expected = nodeCrypto
      .pbkdf2Sync(password, Buffer.from(salt), 100, 48, 'sha256')
      .toString('hex');

    expect(actual).toBe(expected);
  });

  it('hashes and verifies passwords with unique random per-user salts', () => {
    const first = hashPassword(provider, 'MySecretPass123', undefined, 500);
    const second = hashPassword(provider, 'MySecretPass123', undefined, 500);

    expect(first.salt).toHaveLength(32); // 16 bytes hex
    expect(first.hash).toMatch(/^v1:500:[0-9a-f]{64}$/); // versioned PBKDF2 metadata + 32 bytes hex
    expect(first.salt).not.toBe(second.salt);
    expect(first.hash).not.toBe(second.hash);

    expect(verifyPassword(provider, 'MySecretPass123', first.salt, first.hash, 500)).toBe(true);
    expect(verifyPassword(provider, 'WrongPassword!', first.salt, first.hash, 500)).toBe(false);
    expect(verifyPassword(provider, 'MySecretPass123', second.salt, first.hash, 500)).toBe(false);
  });

  it('generates opaque random 32-byte tokens and deterministic SHA-256 token hashes', () => {
    const t1 = generateSessionToken(provider);
    const t2 = generateSessionToken(provider);
    expect(t1).toHaveLength(64);
    expect(t2).toHaveLength(64);
    expect(t1).not.toBe(t2);

    const h1 = hashToken(provider, t1);
    const expected = nodeCrypto.createHash('sha256').update(t1, 'utf8').digest('hex');
    expect(h1).toBe(expected);
    expect(h1).not.toBe(t1);
    expect(generateSalt(provider)).toHaveLength(32);
  });

  it('performs constant-time comparison accurately across equal, unequal, and different-length inputs', () => {
    expect(constantTimeEqual('abcdef', 'abcdef')).toBe(true);
    expect(constantTimeEqual('abcdef', 'abcdeg')).toBe(false);
    expect(constantTimeEqual('abcdef', 'abcde')).toBe(false);
    expect(constantTimeEqual('', '')).toBe(true);
    expect(constantTimeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3]))).toBe(true);
    expect(constantTimeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4]))).toBe(false);
  });

  it('GasCryptoProvider pure-JS SHA-256, HMAC-SHA256, and PBKDF2 match Node crypto bit-for-bit', () => {
    const gasProvider = new GasCryptoProvider();
    const samples = ['', 'abc', 'a'.repeat(120), 'รหัสผ่านไทย-tax-management-2026'];

    for (const sample of samples) {
      const bytes = utf8ToBytes(sample);
      const actualSha = bytesToHex(gasProvider.sha256(bytes));
      const expectedSha = nodeCrypto.createHash('sha256').update(sample, 'utf8').digest('hex');
      expect(actualSha).toBe(expectedSha);

      const key = utf8ToBytes(sample.length > 0 ? sample : 'secret-key');
      const actualHmac = bytesToHex(gasProvider.hmacSha256(key, bytes));
      const expectedHmac = nodeCrypto
        .createHmac('sha256', Buffer.from(key))
        .update(Buffer.from(bytes))
        .digest('hex');
      expect(actualHmac).toBe(expectedHmac);
    }

    const password = 'CorrectHorseBatteryStaple!2025';
    const saltHex = '00112233445566778899aabbccddeeff';
    const actualPbkdf2 = bytesToHex(
      pbkdf2Sha256(gasProvider, password, hexToBytes(saltHex), PBKDF2_ITERATIONS, 32),
    );
    const expectedPbkdf2 = nodeCrypto
      .pbkdf2Sync(password, Buffer.from(saltHex, 'hex'), PBKDF2_ITERATIONS, 32, 'sha256')
      .toString('hex');
    expect(actualPbkdf2).toBe(expectedPbkdf2);
  });
});

describe('Versioned PBKDF2 hash metadata (Task 3.1)', () => {
  it('encodes v1:<iterations>:<hash> metadata and verifies both versioned and legacy raw hashes', () => {
    const provider = new NodeCryptoProvider();
    const { hash, salt } = hashPassword(provider, 'MyStrongPass123!', undefined, 25);
    expect(hash).toMatch(/^v1:25:[0-9a-f]{64}$/);
    expect(verifyPassword(provider, 'MyStrongPass123!', salt, hash, 10_000)).toBe(true);
    expect(verifyPassword(provider, 'WrongPass123!', salt, hash, 10_000)).toBe(false);

    // Legacy unprefixed hex hash still verifies with explicit fallback iterations
    const legacyHash = bytesToHex(pbkdf2Sha256(provider, 'LegacyPass1!', hexToBytes(salt), 25, 32));
    expect(verifyPassword(provider, 'LegacyPass1!', salt, legacyHash, 25)).toBe(true);
  });
});
