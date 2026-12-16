import { describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import {
  findUserByUsername,
  getDatabase,
  insertUser,
  updateUserPassword,
  updateUserProfile,
} from '../db/database';

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY',
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
  };
});

jest.mock('expo-crypto', () => {
  return {
    CryptoDigestAlgorithm: {
      SHA256: 'SHA-256',
    },
    getRandomBytes: jest.fn((length: number) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const nodeCrypto = require('crypto') as {
        randomBytes: (size: number) => Uint8Array;
      };
      return new Uint8Array(nodeCrypto.randomBytes(length));
    }),
    digestStringAsync: jest.fn(async (_algorithm: string, input: string) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const nodeCrypto = require('crypto') as {
        createHash: (algorithm: string) => {
          update: (data: string) => { digest: (encoding: string) => string };
        };
      };
      return nodeCrypto.createHash('sha256').update(input).digest('hex');
    }),
  };
});

jest.mock('expo-sqlite', () => {
  interface MockUserRecord {
    id: number;
    username_lookup: string;
    encrypted_payload: string;
    created_at: string;
  }

  const users: MockUserRecord[] = [];
  const trails: { id: number; title: string }[] = [];
  let nextUserId = 1;
  let nextTrailId = 1;

  const db = {
    execSync: jest.fn(),
    runSync: jest.fn((sql: string, ...params: unknown[]) => {
      const normalized = sql.replace(/\s+/g, ' ').trim().toUpperCase();

      if (normalized.startsWith('INSERT INTO TRAILS')) {
        const id = nextTrailId++;
        trails.push({ id, title: String(params[0] ?? '') });
        return { lastInsertRowId: id, changes: 1 };
      }

      if (normalized.startsWith('INSERT INTO USERS')) {
        const id = nextUserId++;
        const record: MockUserRecord = {
          id,
          username_lookup: String(params[0] ?? ''),
          encrypted_payload: String(params[1] ?? ''),
          created_at: String(params[2] ?? new Date().toISOString()),
        };
        users.push(record);
        return { lastInsertRowId: id, changes: 1 };
      }

      if (normalized.startsWith('UPDATE USERS SET ENCRYPTED_PAYLOAD = ? WHERE ID = ?')) {
        const payload = String(params[0] ?? '');
        const userId = Number(params[1]);
        const target = users.find((u) => u.id === userId);
        if (!target) {
          return { lastInsertRowId: 0, changes: 0 };
        }
        target.encrypted_payload = payload;
        return { lastInsertRowId: userId, changes: 1 };
      }

      return { lastInsertRowId: 0, changes: 0 };
    }),
    getFirstSync: jest.fn((sql: string, ...params: unknown[]) => {
      const normalized = sql.replace(/\s+/g, ' ').trim().toUpperCase();

      if (normalized.includes('COUNT(*) AS COUNT FROM TRAILS')) {
        return { count: trails.length };
      }

      if (normalized.includes('FROM USERS WHERE USERNAME_LOOKUP = ?')) {
        const lookup = String(params[0] ?? '');
        return users.find((u) => u.username_lookup === lookup) ?? null;
      }

      if (normalized.includes('SELECT ENCRYPTED_PAYLOAD FROM USERS WHERE ID = ?')) {
        const userId = Number(params[0]);
        const found = users.find((u) => u.id === userId);
        return found ? { encrypted_payload: found.encrypted_payload } : null;
      }

      if (normalized.includes('FROM USERS WHERE ID = ?')) {
        const userId = Number(params[0]);
        return users.find((u) => u.id === userId) ?? null;
      }

      return null;
    }),
    getAllSync: jest.fn(() => []),
  };

  return {
    openDatabaseSync: jest.fn(() => db),
  };
});

describe('Šifriran zapis uporabnikov v SQLite', () => {
  it('shrani, prebere in posodobi uporabnika ter v surovi vrstici ne hrani čistega imena ali gesla', async () => {
    const db = await getDatabase();
    const created = await insertUser('maja', 'hash_abc', 'salt_xyz');
    expect(created.username).toBe('maja');

    const rawRow = db.getFirstSync<{ encrypted_payload: string }>(
      'SELECT encrypted_payload FROM users WHERE id = ?;',
      created.id,
    );
    expect(rawRow?.encrypted_payload).toBeDefined();
    expect(rawRow?.encrypted_payload).not.toContain('maja');
    expect(rawRow?.encrypted_payload).not.toContain('hash_abc');

    const found = await findUserByUsername('maja');
    expect(found?.username).toBe('maja');
    expect(found?.passwordHash).toBe('hash_abc');

    const updatedProfile = await updateUserProfile(
      created.id,
      'file:///avatar.png',
      'Gorski tek',
    );
    expect(updatedProfile?.aboutMe).toBe('Gorski tek');
    expect(updatedProfile?.avatarUri).toBe('file:///avatar.png');

    const passUpdated = await updateUserPassword(created.id, 'hash_new', 'salt_new');
    expect(passUpdated).toBe(true);
    const afterPass = await findUserByUsername('maja');
    expect(afterPass?.passwordHash).toBe('hash_new');

    expect(SecureStore.setItemAsync).toHaveBeenCalled();
  });

  it('zavrne branje ob posegu v šifrirani zapis v bazi', async () => {
    const db = await getDatabase();
    const created = await insertUser('luka', 'hash_123', 'salt_456');

    const rawRow = db.getFirstSync<{ encrypted_payload: string }>(
      'SELECT encrypted_payload FROM users WHERE id = ?;',
      created.id,
    );
    expect(rawRow?.encrypted_payload).toBeDefined();

    const tamperedPayload = String(rawRow?.encrypted_payload).replace(
      '"cipherHex":"',
      '"cipherHex":"ff',
    );
    db.runSync(
      'UPDATE users SET encrypted_payload = ? WHERE id = ?;',
      tamperedPayload,
      created.id,
    );

    await expect(findUserByUsername('luka')).rejects.toThrow();
  });
});