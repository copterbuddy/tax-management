import type { CryptoProvider } from '../crypto';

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
    return new Uint8Array(this.nodeCrypto.createHmac('sha256', key).update(message).digest());
  }

  randomBytes(length: number): Uint8Array {
    return new Uint8Array(this.nodeCrypto.randomBytes(length));
  }

  randomUuid(): string {
    return this.nodeCrypto.randomUUID();
  }
}
