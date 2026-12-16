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
    const message = error instanceof Error ? error.message : '';
    if (message.toUpperCase().includes('UNIQUE')) {
      return { ok: false, error: 'Uporabniško ime že obstaja.' };
    }
    return {
      ok: false,
      error: 'Registracija ali šifriranje novega računa ni uspelo.',
    };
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

  let user: User | null;
  try {
    user = await findUserByUsername(safeUsername);
  } catch {
    return {
      ok: false,
      error: 'Šifrirani zapis uporabnika je poškodovan ali nepreverljiv.',
    };
  }

  if (!user) {
    return { ok: false, error: 'Neveljavno uporabniško ime ali geslo.' };
  }

  if (
    typeof user.passwordSalt !== 'string' ||
    typeof user.passwordHash !== 'string' ||
    user.passwordSalt.length === 0 ||
    user.passwordHash.length === 0
  ) {
    return { ok: false, error: 'Račun nima veljavnih podatkov za prijavo.' };
  }

  try {
    const isValid = await verifyPassword(
      safePassword,
      user.passwordSalt,
      user.passwordHash,
    );
    if (!isValid) {
      return { ok: false, error: 'Neveljavno uporabniško ime ali geslo.' };
    }

    return { ok: true, user: toSessionUser(user) };
  } catch {
    return {
      ok: false,
      error: 'Preverjanje poverilnic ni uspelo.',
    };
  }
}

export async function saveUserProfile(
  userId: number,
  avatarUri: string | null,
  aboutMe: string,
): Promise<ProfileUpdateResult> {
  if (!Number.isInteger(userId) || userId <= 0) {
    return { ok: false, error: 'Neveljaven uporabniški račun.' };
  }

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
  } catch {
    return {
      ok: false,
      error: 'Shranjevanje ali šifriranje profila ni uspelo.',
    };
  }
}

export async function changeOwnPassword(
  user: SessionUser,
  currentPassword: string,
  newPassword: string,
): Promise<ActionResult> {
  if (!user || !Number.isInteger(user.id) || user.id <= 0 || !user.username) {
    return { ok: false, error: 'Ni aktivne prijave.' };
  }
  if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
    return { ok: false, error: 'Vnesite trenutno geslo.' };
  }
  if (typeof newPassword !== 'string' || newPassword.length < 4) {
    return { ok: false, error: 'Novo geslo mora imeti vsaj 4 znake.' };
  }

  let dbUser: User | null;
  try {
    dbUser = await findUserByUsername(user.username);
  } catch {
    return {
      ok: false,
      error: 'Šifriranega zapisa uporabnika ni bilo mogoče dešifrirati.',
    };
  }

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

  try {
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
  } catch {
    return {
      ok: false,
      error: 'Posodobitev ali šifriranje novega gesla ni uspelo.',
    };
  }
}

export async function deleteUserAccount(
  userId: number,
  confirmationText: string,
): Promise<ActionResult> {
  if (!Number.isInteger(userId) || userId <= 0) {
    return { ok: false, error: 'Neveljaven uporabniški račun.' };
  }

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
  } catch {
    return { ok: false, error: 'Brisanje računa ni uspelo.' };
  }
}