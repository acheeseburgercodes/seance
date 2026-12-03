import type { DB } from '../database/db';
import { SeanceError, now } from '../util';

/**
 * Credential vault. Secrets are encrypted with Electron safeStorage (DPAPI on Windows, Keychain on macOS,
 * libsecret on Linux) and only the ciphertext is stored in SQLite. Plaintext never crosses IPC to the renderer.
 */
export interface Cipher {
  available(): boolean;
  encrypt(plain: string): Buffer;
  decrypt(cipher: Buffer): string;
  scheme: string;
}

export function electronCipher(): Cipher {
  // Imported lazily so unit tests can run without Electron's app module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { safeStorage } = require('electron') as typeof import('electron');
  return {
    scheme: 'safeStorage',
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (plain) => safeStorage.encryptString(plain),
    decrypt: (c) => safeStorage.decryptString(c),
  };
}

export class Vault {
  constructor(private readonly db: DB, private readonly cipher: Cipher) {}

  set(ownerId: string, secret: string): void {
    if (!secret) {
      this.delete(ownerId);
      return;
    }
    if (!this.cipher.available()) {
      throw new SeanceError('vault_unavailable', 'OS-backed secure storage is unavailable; refusing to store the credential in plain text.');
    }
    const ct = this.cipher.encrypt(secret);
    this.db
      .prepare('INSERT INTO credentials (owner_id, ciphertext, scheme, updated_at) VALUES (?,?,?,?) ON CONFLICT(owner_id) DO UPDATE SET ciphertext=excluded.ciphertext, scheme=excluded.scheme, updated_at=excluded.updated_at')
      .run(ownerId, ct, this.cipher.scheme, now());
  }

  get(ownerId: string): string | null {
    const row = this.db.prepare('SELECT ciphertext FROM credentials WHERE owner_id = ?').get(ownerId) as { ciphertext: Buffer } | undefined;
    if (!row) return null;
    try {
      return this.cipher.decrypt(row.ciphertext);
    } catch {
      return null;
    }
  }

  has(ownerId: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM credentials WHERE owner_id = ?').get(ownerId);
  }

  delete(ownerId: string): void {
    this.db.prepare('DELETE FROM credentials WHERE owner_id = ?').run(ownerId);
  }
}
