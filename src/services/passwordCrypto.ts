import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

export interface PasswordCredential {
  passwordHash: string;
  passwordSalt: string;
}

export interface EncryptedPayload {
  ivHex: string;
  cipherHex: string;
  tagHex: string;
}

const MASTER_KEY_ALIAS = 'skriti_koticki_device_key_v1';
const PBKDF2_LIKE_ITERATIONS = 10000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  if (typeof hex !== 'string' || hex.length === 0 || hex.length % 2 !== 0) {
    throw new Error('Neveljaven šestnajstiški niz.');
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    const byte = Number.parseInt(hex.slice(i, i + 2), 16);
    if (Number.isNaN(byte)) {
      throw new Error('Neveljaven znak v šestnajstiškem nizu.');
    }
    out[i / 2] = byte;
  }
  return out;
}

function getSecureRandomBytes(byteLength: number): Uint8Array {
  const raw = Crypto.getRandomBytes(byteLength);
  if (raw instanceof Uint8Array && raw.length === byteLength) {
    return raw;
  }
  throw new Error('Kriptografski generator naključnih bajtov ni na voljo.');
}

async function deriveIteratedHash(
  password: string,
  salt: string,
  iterations = PBKDF2_LIKE_ITERATIONS,
): Promise<string> {
  let digest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${salt}:${password}:0`,
  );
  for (let i = 1; i < iterations; i += 1) {
    digest = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      `${digest}:${salt}:${i}`,
    );
  }
  return digest;
}

export async function createPasswordCredential(
  password: string,
): Promise<PasswordCredential> {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('Geslo ne sme biti prazno.');
  }
  const passwordSalt = bytesToHex(getSecureRandomBytes(16));
  const passwordHash = await deriveIteratedHash(password, passwordSalt);
  return { passwordHash, passwordSalt };
}

export async function verifyPassword(
  password: string,
  salt: string | null | undefined,
  expectedHash: string | null | undefined,
): Promise<boolean> {
  if (
    typeof password !== 'string' ||
    typeof salt !== 'string' ||
    typeof expectedHash !== 'string' ||
    salt.length === 0 ||
    expectedHash.length === 0
  ) {
    return false;
  }
  const computedHash = await deriveIteratedHash(password, salt);
  return computedHash === expectedHash;
}

async function getOrCreateDeviceKeyHex(): Promise<string> {
  const existing = await SecureStore.getItemAsync(MASTER_KEY_ALIAS);
  if (existing && existing.length === 64) {
    return existing;
  }
  const freshKeyHex = bytesToHex(getSecureRandomBytes(32));
  await SecureStore.setItemAsync(MASTER_KEY_ALIAS, freshKeyHex, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
  return freshKeyHex;
}

async function buildKeystreamHex(
  keyHex: string,
  ivHex: string,
  byteLength: number,
): Promise<string> {
  let streamHex = '';
  let counter = 0;
  while (streamHex.length < byteLength * 2) {
    const block = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      `${keyHex}:${ivHex}:${counter}`,
    );
    streamHex += block;
    counter += 1;
  }
  return streamHex.slice(0, byteLength * 2);
}

export async function encryptSensitiveJson(plainText: string): Promise<string> {
  const keyHex = await getOrCreateDeviceKeyHex();
  const ivBytes = getSecureRandomBytes(16);
  const ivHex = bytesToHex(ivBytes);

  const plainBytes = new TextEncoder().encode(plainText);
  const keystreamBytes = hexToBytes(
    await buildKeystreamHex(keyHex, ivHex, plainBytes.length),
  );

  const cipherBytes = new Uint8Array(plainBytes.length);
  for (let i = 0; i < plainBytes.length; i += 1) {
    cipherBytes[i] = plainBytes[i] ^ keystreamBytes[i];
  }
  const cipherHex = bytesToHex(cipherBytes);

  const tagHex = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${keyHex}:${ivHex}:${cipherHex}`,
  );

  const payload: EncryptedPayload = { ivHex, cipherHex, tagHex };
  return JSON.stringify(payload);
}

export async function decryptSensitiveJson(serializedPayload: string): Promise<string> {
  const parsed = JSON.parse(serializedPayload) as Partial<EncryptedPayload>;
  if (
    typeof parsed.ivHex !== 'string' ||
    typeof parsed.cipherHex !== 'string' ||
    typeof parsed.tagHex !== 'string'
  ) {
    throw new Error('Neveljavna struktura šifriranega zapisa.');
  }

  const keyHex = await getOrCreateDeviceKeyHex();
  const expectedTagHex = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${keyHex}:${parsed.ivHex}:${parsed.cipherHex}`,
  );

  if (expectedTagHex !== parsed.tagHex) {
    throw new Error('Preverjanje integritete šifriranega zapisa ni uspelo.');
  }

  const cipherBytes = hexToBytes(parsed.cipherHex);
  const keystreamBytes = hexToBytes(
    await buildKeystreamHex(keyHex, parsed.ivHex, cipherBytes.length),
  );

  const plainBytes = new Uint8Array(cipherBytes.length);
  for (let i = 0; i < cipherBytes.length; i += 1) {
    plainBytes[i] = cipherBytes[i] ^ keystreamBytes[i];
  }

  return new TextDecoder().decode(plainBytes);
}