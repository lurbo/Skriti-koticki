import { findUserByUsername, insertUser } from '../db/database';
import type { User } from '../types/models';
import { createPasswordCredential, verifyPassword } from './passwordCrypto';

export type SessionUser = Omit<User, 'passwordHash' | 'passwordSalt'>;

export interface AuthResult {
  ok: boolean;
  user?: SessionUser;
  error?: string;
}

function toSessionUser(user: User): SessionUser {
  return {
    id: user.id,
    username: user.username,
    createdAt: user.createdAt,
  };
}

export async function registerUser(
  username: string,
  password: string,
): Promise<AuthResult> {
  const cleanUsername = username.trim();
  if (cleanUsername.length < 3) {
    return { ok: false, error: 'Uporabniško ime mora imeti vsaj 3 znake.' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Geslo mora imeti vsaj 6 znakov.' };
  }

  try {
    const existing = await findUserByUsername(cleanUsername);
    if (existing) {
      return { ok: false, error: 'Uporabniško ime že obstaja.' };
    }

    const credential = await createPasswordCredential(password);
    const created = await insertUser(
      cleanUsername,
      credential.passwordHash,
      credential.passwordSalt,
    );

    return { ok: true, user: toSessionUser(created) };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Napaka pri registraciji.';
    if (message.toUpperCase().includes('UNIQUE')) {
      return { ok: false, error: 'Uporabniško ime že obstaja.' };
    }
    return { ok: false, error: 'Registracija ni uspela.' };
  }
}

export async function loginUser(
  username: string,
  password: string,
): Promise<AuthResult> {
  const cleanUsername = username.trim();
  if (!cleanUsername || !password) {
    return { ok: false, error: 'Vnesite uporabniško ime in geslo.' };
  }

  try {
    const user = await findUserByUsername(cleanUsername);
    if (!user) {
      return { ok: false, error: 'Neveljavno uporabniško ime ali geslo.' };
    }

    const isValid = await verifyPassword(
      password,
      user.passwordSalt,
      user.passwordHash,
    );
    if (!isValid) {
      return { ok: false, error: 'Neveljavno uporabniško ime ali geslo.' };
    }

    return { ok: true, user: toSessionUser(user) };
  } catch {
    return { ok: false, error: 'Prijava ni uspela.' };
  }
}