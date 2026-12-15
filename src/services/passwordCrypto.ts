import * as Crypto from 'expo-crypto';

export interface PasswordCredential {
  passwordHash: string;
  passwordSalt: string;
}

function generateSaltHex(byteLength = 16): string {
  const bytes = Crypto.getRandomBytes(byteLength);
  if (!bytes || typeof (bytes as Uint8Array).length !== 'number') {
    return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2)}`;
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashSaltedPassword(password: string, salt: string): Promise<string> {
  const safePassword = typeof password === 'string' ? password : '';
  const safeSalt = typeof salt === 'string' ? salt : '';
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${safeSalt}:${safePassword}`,
  );
}

export async function createPasswordCredential(
  password: string,
): Promise<PasswordCredential> {
  const safePassword = typeof password === 'string' ? password : '';
  const passwordSalt = generateSaltHex(16);
  const passwordHash = await hashSaltedPassword(safePassword, passwordSalt);
  return { passwordHash, passwordSalt };
}

export async function createDeterministicCredential(
  namespace: string,
  password: string,
): Promise<PasswordCredential> {
  const safeNamespace = typeof namespace === 'string' ? namespace.trim() : 'sysadm';
  const safePassword = typeof password === 'string' ? password : '';
  const passwordSalt = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `skriti_koticki_salt_v1:${safeNamespace}`,
  );
  const passwordHash = await hashSaltedPassword(safePassword, passwordSalt);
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

  const computedHash = await hashSaltedPassword(password, salt);
  return computedHash === expectedHash;
}