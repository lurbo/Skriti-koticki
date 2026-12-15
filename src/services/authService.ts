import {
  deleteUserById,
  findUserByUsername,
  insertUser,
  updateUserPassword,
  updateUserProfile,
} from '../db/database';
import type { User } from '../types/models';
import { createPasswordCredential, verifyPassword } from './passwordCrypto';

export type SessionUser = Omit<User, 'passwordHash' | 'passwordSalt'>;

export interface AuthResult {
  ok: boolean;
  user?: SessionUser;
  error?: string;
}

export interface ProfileUpdateResult {
  ok: boolean;
  user?: SessionUser;
  error?: string;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}

export function toSessionUser(user: User): SessionUser {
  return {
    id: user.id,
    username: user.username,
    avatarUri: user.avatarUri ?? null,
    aboutMe: user.aboutMe ?? '',
    createdAt: user.createdAt,
  };
}

export async function registerUser(
  username: string,
  password: string,
): Promise<AuthResult> {
  const safeUsername = typeof username === 'string' ? username.trim() : '';
  const safePassword = typeof password === 'string' ? password : '';

  if (safeUsername.length < 3) {
    return { ok: false, error: 'Uporabniško ime mora imeti vsaj 3 znake.' };
  }
  if (safePassword.length < 4) {
    return { ok: false, error: 'Geslo mora imeti vsaj 4 znake.' };
  }

  try {
    const existing = await findUserByUsername(safeUsername);
    if (existing) {
      return { ok: false, error: 'Uporabniško ime že obstaja.' };
    }

    const credential = await createPasswordCredential(safePassword);
    const created = await insertUser(
      safeUsername,
      credential.passwordHash,
      credential.passwordSalt,
    );

    return { ok: true, user: toSessionUser(created) };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Neznana napaka';
    if (typeof message === 'string' && message.toUpperCase().includes('UNIQUE')) {
      return { ok: false, error: 'Uporabniško ime že obstaja.' };
    }
    return { ok: false, error: `Registracija ni uspela: ${message}` };
  }
}

export async function loginUser(
  username: string,
  password: string,
): Promise<AuthResult> {
  const safeUsername = typeof username === 'string' ? username.trim() : '';
  const safePassword = typeof password === 'string' ? password : '';

  if (safeUsername.length === 0 || safePassword.length === 0) {
    return { ok: false, error: 'Vnesite uporabniško ime in geslo.' };
  }

  try {
    const user = await findUserByUsername(safeUsername);
    if (!user) {
      return { ok: false, error: 'Uporabnik s tem imenom ne obstaja.' };
    }

    if (
      typeof user.passwordSalt !== 'string' ||
      typeof user.passwordHash !== 'string' ||
      user.passwordSalt.length === 0 ||
      user.passwordHash.length === 0
    ) {
      return { ok: false, error: 'Račun nima veljavnih podatkov za prijavo.' };
    }

    const isValid = await verifyPassword(
      safePassword,
      user.passwordSalt,
      user.passwordHash,
    );
    if (!isValid) {
      return { ok: false, error: 'Neveljavno uporabniško ime ali geslo.' };
    }

    return { ok: true, user: toSessionUser(user) };
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : 'Neznana napaka';
    return { ok: false, error: `Prijava ni uspela: ${detail}` };
  }
}

export async function saveUserProfile(
  userId: number,
  avatarUri: string | null,
  aboutMe: string,
): Promise<ProfileUpdateResult> {
  const trimmedAboutMe = typeof aboutMe === 'string' ? aboutMe.trim() : '';
  if (trimmedAboutMe.length > 400) {
    return { ok: false, error: 'Opis "About me" je lahko dolg največ 400 znakov.' };
  }

  try {
    const updated = await updateUserProfile(userId, avatarUri, trimmedAboutMe);
    if (!updated) {
      return { ok: false, error: 'Uporabniškega računa ni bilo mogoče najti.' };
    }
    return { ok: true, user: toSessionUser(updated) };
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : 'Neznana napaka';
    return { ok: false, error: `Shranjevanje profila ni uspelo: ${detail}` };
  }
}

export async function changeOwnPassword(
  user: SessionUser,
  currentPassword: string,
  newPassword: string,
): Promise<ActionResult> {
  if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
    return { ok: false, error: 'Vnesite trenutno geslo.' };
  }
  if (typeof newPassword !== 'string' || newPassword.length < 4) {
    return { ok: false, error: 'Novo geslo mora imeti vsaj 4 znake.' };
  }

  try {
    const dbUser = await findUserByUsername(user.username);
    if (!dbUser) {
      return { ok: false, error: 'Uporabnik ne obstaja.' };
    }

    const validCurrent = await verifyPassword(
      currentPassword,
      dbUser.passwordSalt,
      dbUser.passwordHash,
    );
    if (!validCurrent) {
      return { ok: false, error: 'Trenutno geslo ni pravilno.' };
    }

    const credential = await createPasswordCredential(newPassword);
    const updated = await updateUserPassword(
      dbUser.id,
      credential.passwordHash,
      credential.passwordSalt,
    );
    if (!updated) {
      return { ok: false, error: 'Gesla ni bilo mogoče posodobiti.' };
    }
    return { ok: true };
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : 'Neznana napaka';
    return { ok: false, error: `Menjava gesla ni uspela: ${detail}` };
  }
}

export async function deleteUserAccount(
  userId: number,
  confirmationText: string,
): Promise<ActionResult> {
  const normalized =
    typeof confirmationText === 'string'
      ? confirmationText.trim().toLowerCase()
      : '';

  if (normalized !== 'izbriši') {
    return { ok: false, error: 'Za potrditev vpišite "izbriši".' };
  }

  try {
    const deleted = await deleteUserById(userId);
    if (!deleted) {
      return { ok: false, error: 'Uporabniškega računa ni bilo mogoče najti.' };
    }
    return { ok: true };
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : 'Neznana napaka';
    return { ok: false, error: `Brisanje računa ni uspelo: ${detail}` };
  }
}