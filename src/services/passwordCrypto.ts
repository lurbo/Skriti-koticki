import * as Crypto from 'expo-crypto';

export interface PasswordCredential {
  passwordHash: string;
  passwordSalt: string;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function createPasswordCredential(
  password: string,
  saltByteLength = 16,
): Promise<PasswordCredential> {
  if (password.length === 0) {
    throw new Error('Geslo ne sme biti prazno.');
  }

  const randomBytes = await Crypto.getRandomBytesAsync(saltByteLength);
  const passwordSalt = bytesToHex(randomBytes);
  const passwordHash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${passwordSalt}:${password}`,
  );

  return { passwordHash, passwordSalt };
}

export async function verifyPassword(
  password: string,
  passwordSalt: string,
  expectedHash: string,
): Promise<boolean> {
  if (password.length === 0 || passwordSalt.length === 0 || expectedHash.length === 0) {
    return false;
  }

  const candidateHash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${passwordSalt}:${password}`,
  );

  return constantTimeEqual(candidateHash, expectedHash);
}