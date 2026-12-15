import * as SQLite from 'expo-sqlite';
import type {
  ActivityType,
  CacheProvider,
  Difficulty,
  ExternalCacheEntry,
  NewTrailInput,
  Trail,
  TrailComment,
  User,
  VoteValue,
} from '../types/models';

const DATABASE_NAME = 'skriti_koticki.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  password_salt: string;
  avatar_uri: string | null;
  about_me: string | null;
  created_at: string;
}

interface TrailWithVotesRow {
  id: number;
  title: string;
  description: string;
  image_uri: string;
  length_km: number;
  duration_min: number;
  difficulty: Difficulty;
  activity_type: ActivityType;
  latitude: number;
  longitude: number;
  added_by_username: string | null;
  upvotes_count: number;
  downvotes_count: number;
  user_vote: number | null;
}

interface CommentRow {
  id: number;
  trail_id: number;
  user_id: number;
  username: string;
  body: string;
  created_at: string;
}

interface CacheRow {
  id: number;
  trail_id: number;
  provider: CacheProvider;
  payload_json: string;
  fetched_at: string;
}

const DEFAULT_TRAIL_IMAGE_URI =
  'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4e/Velenje_lake.jpg/640px-Velenje_lake.jpg';

const INITIAL_TRAILS: ReadonlyArray<
  Omit<Trail, 'id' | 'upvotesCount' | 'downvotesCount' | 'userVote'>
> = [
  {
    title: 'Šaleški grad in Velenjsko jezero',
    description:
      'Prijeten krožni sprehod ob jezeru z razgledom na grad in okoliške griče.',
    imageUri: DEFAULT_TRAIL_IMAGE_URI,
    lengthKm: 6.4,
    durationMin: 95,
    difficulty: 'lahka',
    activityType: 'sprehod',
    latitude: 46.3647,
    longitude: 15.1103,
    addedByUsername: 'sistem',
  },
  {
    title: 'Golte – razgledni greben',
    description:
      'Razgiban pohod po planoti s pogledom na Kamniško-Savinjske Alpe.',
    imageUri:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/8/88/Golte_Slovenia.jpg/640px-Golte_Slovenia.jpg',
    lengthKm: 11.2,
    durationMin: 210,
    difficulty: 'srednja',
    activityType: 'pohod',
    latitude: 46.3672,
    longitude: 14.9169,
    addedByUsername: 'sistem',
  },
  {
    title: 'Smrekovec – vulkanski vrh',
    description:
      'Daljša gorska tura čez prostrane travnike in gozdne pobočja.',
    imageUri:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/2/2d/Smrekovec.jpg/640px-Smrekovec.jpg',
    lengthKm: 14.8,
    durationMin: 290,
    difficulty: 'težka',
    activityType: 'pohod',
    latitude: 46.4256,
    longitude: 14.8414,
    addedByUsername: 'sistem',
  },
];

function normalizeVoteValue(raw: number | null | undefined): VoteValue | null {
  if (raw === 1) {
    return 1;
  }
  if (raw === -1) {
    return -1;
  }
  return null;
}

function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    passwordHash: row.password_hash,
    passwordSalt: row.password_salt,
    avatarUri: row.avatar_uri ?? null,
    aboutMe: row.about_me ?? '',
    createdAt: row.created_at,
  };
}

function mapTrailWithVotesRow(row: TrailWithVotesRow): Trail {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    imageUri: row.image_uri,
    lengthKm: row.length_km,
    durationMin: row.duration_min,
    difficulty: row.difficulty,
    activityType: row.activity_type,
    latitude: row.latitude,
    longitude: row.longitude,
    addedByUsername:
      typeof row.added_by_username === 'string' &&
      row.added_by_username.trim().length > 0
        ? row.added_by_username.trim()
        : 'sistem',
    upvotesCount: Number(row.upvotes_count ?? 0),
    downvotesCount: Number(row.downvotes_count ?? 0),
    userVote: normalizeVoteValue(row.user_vote),
  };
}

function mapCommentRow(row: CommentRow): TrailComment {
  return {
    id: row.id,
    trailId: row.trail_id,
    userId: row.user_id,
    username: row.username,
    body: row.body,
    createdAt: row.created_at,
  };
}

function mapCacheRow(row: CacheRow): ExternalCacheEntry {
  return {
    id: row.id,
    trailId: row.trail_id,
    provider: row.provider,
    payloadJson: row.payload_json,
    fetchedAt: row.fetched_at,
  };
}

function seedInitialTrails(db: SQLite.SQLiteDatabase): void {
  const existing = db.getFirstSync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM trails;',
  );
  if ((existing?.count ?? 0) > 0) {
    return;
  }

  db.execSync('BEGIN;');
  try {
    for (const trail of INITIAL_TRAILS) {
      db.runSync(
        `INSERT INTO trails (
          title, description, image_uri, length_km, duration_min,
          difficulty, activity_type, latitude, longitude, added_by_username
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        trail.title,
        trail.description,
        trail.imageUri,
        trail.lengthKm,
        trail.durationMin,
        trail.difficulty,
        trail.activityType,
        trail.latitude,
        trail.longitude,
        trail.addedByUsername,
      );
    }
    db.execSync('COMMIT;');
  } catch (error) {
    try {
      db.execSync('ROLLBACK;');
    } catch {
      // Ignoriraj napako ROLLBACK, če transakcija ni bila odprta
    }
    throw error;
  }
}

function ensureUsersProfileColumns(db: SQLite.SQLiteDatabase): void {
  const columns = db.getAllSync<{ name: string }>('PRAGMA table_info(users);');
  const columnNames = new Set(columns.map((col) => col.name));

  if (!columnNames.has('avatar_uri')) {
    db.execSync('ALTER TABLE users ADD COLUMN avatar_uri TEXT;');
  }
  if (!columnNames.has('about_me')) {
    db.execSync("ALTER TABLE users ADD COLUMN about_me TEXT NOT NULL DEFAULT '';");
  }
}

function ensureTrailsAuthorColumn(db: SQLite.SQLiteDatabase): void {
  const columns = db.getAllSync<{ name: string }>('PRAGMA table_info(trails);');
  const columnNames = new Set(columns.map((col) => col.name));

  if (!columnNames.has('added_by_username')) {
    db.execSync(
      "ALTER TABLE trails ADD COLUMN added_by_username TEXT NOT NULL DEFAULT 'sistem';",
    );
  }
}

function createSchema(db: SQLite.SQLiteDatabase): void {
  db.execSync('PRAGMA foreign_keys = ON;');
  db.execSync(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      avatar_uri TEXT,
      about_me TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trails (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      image_uri TEXT NOT NULL,
      length_km REAL NOT NULL,
      duration_min INTEGER NOT NULL,
      difficulty TEXT NOT NULL CHECK (difficulty IN ('lahka', 'srednja', 'težka')),
      activity_type TEXT NOT NULL CHECK (activity_type IN ('sprehod', 'pohod', 'kolesarjenje')),
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      added_by_username TEXT NOT NULL DEFAULT 'sistem'
    );

    CREATE TABLE IF NOT EXISTS favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      trail_id INTEGER NOT NULL,
      UNIQUE (user_id, trail_id),
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
      FOREIGN KEY (trail_id) REFERENCES trails (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trail_votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      trail_id INTEGER NOT NULL,
      vote_value INTEGER NOT NULL CHECK (vote_value IN (-1, 1)),
      UNIQUE (user_id, trail_id),
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
      FOREIGN KEY (trail_id) REFERENCES trails (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trail_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trail_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (trail_id) REFERENCES trails (id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS external_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trail_id INTEGER NOT NULL,
      provider TEXT NOT NULL CHECK (provider IN ('open-meteo', 'open-elevation')),
      payload_json TEXT NOT NULL,
      fetched_at TEXT NOT NULL,
      UNIQUE (trail_id, provider),
      FOREIGN KEY (trail_id) REFERENCES trails (id) ON DELETE CASCADE
    );
  `);

  ensureUsersProfileColumns(db);
  ensureTrailsAuthorColumn(db);
  seedInitialTrails(db);
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbInstance) {
    const db = SQLite.openDatabaseSync(DATABASE_NAME);
    createSchema(db);
    dbInstance = db;
  } else {
    dbInstance.execSync('PRAGMA foreign_keys = ON;');
  }

  return dbInstance;
}

export async function deleteUserById(userId: number): Promise<boolean> {
  const db = await getDatabase();
  const result = db.runSync('DELETE FROM users WHERE id = ?;', userId);
  return Number(result.changes ?? 0) > 0;
}

export async function updateUserPassword(
  userId: number,
  passwordHash: string,
  passwordSalt: string,
): Promise<boolean> {
  const db = await getDatabase();
  const result = db.runSync(
    'UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?;',
    passwordHash,
    passwordSalt,
    userId,
  );
  return Number(result.changes ?? 0) > 0;
}

export async function insertUser(
  username: string,
  passwordHash: string,
  passwordSalt: string,
): Promise<User> {
  const db = await getDatabase();
  const normalizedUsername = username.trim();
  const createdAt = new Date().toISOString();

  const result = db.runSync(
    `INSERT INTO users (username, password_hash, password_salt, avatar_uri, about_me, created_at)
     VALUES (?, ?, ?, NULL, '', ?);`,
    normalizedUsername,
    passwordHash,
    passwordSalt,
    createdAt,
  );

  return {
    id: Number(result.lastInsertRowId),
    username: normalizedUsername,
    passwordHash,
    passwordSalt,
    avatarUri: null,
    aboutMe: '',
    createdAt,
  };
}

export async function findUserByUsername(username: string): Promise<User | null> {
  const db = await getDatabase();
  const row = db.getFirstSync<UserRow>(
    `SELECT id, username, password_hash, password_salt, avatar_uri, about_me, created_at
     FROM users
     WHERE username = ?;`,
    username.trim(),
  );
  return row ? mapUserRow(row) : null;
}

export async function updateUserProfile(
  userId: number,
  avatarUri: string | null,
  aboutMe: string,
): Promise<User | null> {
  const db = await getDatabase();
  const cleanAboutMe = aboutMe.trim();

  db.runSync(
    'UPDATE users SET avatar_uri = ?, about_me = ? WHERE id = ?;',
    avatarUri,
    cleanAboutMe,
    userId,
  );

  const row = db.getFirstSync<UserRow>(
    `SELECT id, username, password_hash, password_salt, avatar_uri, about_me, created_at
     FROM users
     WHERE id = ?;`,
    userId,
  );

  return row ? mapUserRow(row) : null;
}

export async function getAllTrailsWithVotes(
  currentUserId: number | null,
): Promise<Trail[]> {
  const db = await getDatabase();
  const effectiveUserId = currentUserId ?? -1;

  const rows = db.getAllSync<TrailWithVotesRow>(
    `SELECT
      t.id,
      t.title,
      t.description,
      t.image_uri,
      t.length_km,
      t.duration_min,
      t.difficulty,
      t.activity_type,
      t.latitude,
      t.longitude,
      t.added_by_username,
      COALESCE(SUM(CASE WHEN v.vote_value = 1 THEN 1 ELSE 0 END), 0) AS upvotes_count,
      COALESCE(SUM(CASE WHEN v.vote_value = -1 THEN 1 ELSE 0 END), 0) AS downvotes_count,
      MAX(CASE WHEN v.user_id = ? THEN v.vote_value ELSE NULL END) AS user_vote
     FROM trails t
     LEFT JOIN trail_votes v ON v.trail_id = t.id
     GROUP BY t.id
     ORDER BY t.id ASC;`,
    effectiveUserId,
  );

  return rows.map(mapTrailWithVotesRow);
}

export async function getAllTrails(): Promise<Trail[]> {
  return getAllTrailsWithVotes(null);
}

export async function insertTrail(input: NewTrailInput): Promise<Trail> {
  const db = await getDatabase();
  const cleanTitle = input.title.trim();
  const cleanDescription = input.description.trim();
  const cleanAuthor =
    typeof input.addedByUsername === 'string' &&
    input.addedByUsername.trim().length > 0
      ? input.addedByUsername.trim()
      : 'neznan uporabnik';

  const result = db.runSync(
    `INSERT INTO trails (
      title, description, image_uri, length_km, duration_min,
      difficulty, activity_type, latitude, longitude, added_by_username
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    cleanTitle,
    cleanDescription,
    DEFAULT_TRAIL_IMAGE_URI,
    input.lengthKm,
    input.durationMin,
    input.difficulty,
    input.activityType,
    input.latitude,
    input.longitude,
    cleanAuthor,
  );

  return {
    id: Number(result.lastInsertRowId),
    title: cleanTitle,
    description: cleanDescription,
    imageUri: DEFAULT_TRAIL_IMAGE_URI,
    lengthKm: input.lengthKm,
    durationMin: input.durationMin,
    difficulty: input.difficulty,
    activityType: input.activityType,
    latitude: input.latitude,
    longitude: input.longitude,
    addedByUsername: cleanAuthor,
    upvotesCount: 0,
    downvotesCount: 0,
    userVote: null,
  };
}

export async function voteOnTrail(
  userId: number,
  trailId: number,
  vote: VoteValue,
): Promise<{
  upvotesCount: number;
  downvotesCount: number;
  userVote: VoteValue | null;
}> {
  const db = await getDatabase();

  const existing = db.getFirstSync<{ id: number; vote_value: number }>(
    'SELECT id, vote_value FROM trail_votes WHERE user_id = ? AND trail_id = ?;',
    userId,
    trailId,
  );

  if (existing && existing.vote_value === vote) {
    db.runSync('DELETE FROM trail_votes WHERE id = ?;', existing.id);
  } else if (existing) {
    db.runSync(
      'UPDATE trail_votes SET vote_value = ? WHERE id = ?;',
      vote,
      existing.id,
    );
  } else {
    db.runSync(
      'INSERT INTO trail_votes (user_id, trail_id, vote_value) VALUES (?, ?, ?);',
      userId,
      trailId,
      vote,
    );
  }

  const counts = db.getFirstSync<{
    upvotes_count: number;
    downvotes_count: number;
    user_vote: number | null;
  }>(
    `SELECT
      COALESCE(SUM(CASE WHEN vote_value = 1 THEN 1 ELSE 0 END), 0) AS upvotes_count,
      COALESCE(SUM(CASE WHEN vote_value = -1 THEN 1 ELSE 0 END), 0) AS downvotes_count,
      MAX(CASE WHEN user_id = ? THEN vote_value ELSE NULL END) AS user_vote
     FROM trail_votes
     WHERE trail_id = ?;`,
    userId,
    trailId,
  );

  return {
    upvotesCount: Number(counts?.upvotes_count ?? 0),
    downvotesCount: Number(counts?.downvotes_count ?? 0),
    userVote: normalizeVoteValue(counts?.user_vote),
  };
}

export async function getTrailComments(trailId: number): Promise<TrailComment[]> {
  const db = await getDatabase();
  const rows = db.getAllSync<CommentRow>(
    `SELECT
      c.id,
      c.trail_id,
      c.user_id,
      u.username,
      c.body,
      c.created_at
     FROM trail_comments c
     INNER JOIN users u ON u.id = c.user_id
     WHERE c.trail_id = ?
     ORDER BY c.id DESC;`,
    trailId,
  );
  return rows.map(mapCommentRow);
}

export async function addTrailComment(
  trailId: number,
  userId: number,
  username: string,
  body: string,
): Promise<TrailComment> {
  const db = await getDatabase();
  const cleanBody = body.trim();
  const createdAt = new Date().toISOString();

  const result = db.runSync(
    `INSERT INTO trail_comments (trail_id, user_id, body, created_at)
     VALUES (?, ?, ?, ?);`,
    trailId,
    userId,
    cleanBody,
    createdAt,
  );

  return {
    id: Number(result.lastInsertRowId),
    trailId,
    userId,
    username,
    body: cleanBody,
    createdAt,
  };
}

export async function deleteTrailComment(
  commentId: number,
  userId: number,
): Promise<boolean> {
  const db = await getDatabase();
  const result = db.runSync(
    'DELETE FROM trail_comments WHERE id = ? AND user_id = ?;',
    commentId,
    userId,
  );
  return Number(result.changes ?? 0) > 0;
}

export async function getFavoriteTrailIds(userId: number): Promise<number[]> {
  const db = await getDatabase();
  const rows = db.getAllSync<{ trail_id: number }>(
    'SELECT trail_id FROM favorites WHERE user_id = ?;',
    userId,
  );
  return rows.map((row) => row.trail_id);
}

export async function toggleFavoriteTrail(
  userId: number,
  trailId: number,
): Promise<boolean> {
  const db = await getDatabase();
  const existing = db.getFirstSync<{ id: number }>(
    'SELECT id FROM favorites WHERE user_id = ? AND trail_id = ?;',
    userId,
    trailId,
  );

  if (existing) {
    db.runSync('DELETE FROM favorites WHERE id = ?;', existing.id);
    return false;
  }

  db.runSync(
    'INSERT INTO favorites (user_id, trail_id) VALUES (?, ?);',
    userId,
    trailId,
  );
  return true;
}

export async function upsertExternalCache(
  trailId: number,
  provider: CacheProvider,
  payloadJson: string,
): Promise<void> {
  const db = await getDatabase();
  const fetchedAt = new Date().toISOString();

  db.runSync(
    `INSERT INTO external_cache (trail_id, provider, payload_json, fetched_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(trail_id, provider) DO UPDATE SET
       payload_json = excluded.payload_json,
       fetched_at = excluded.fetched_at;`,
    trailId,
    provider,
    payloadJson,
    fetchedAt,
  );
}

export async function getExternalCache(
  trailId: number,
  provider: CacheProvider,
): Promise<ExternalCacheEntry | null> {
  const db = await getDatabase();
  const row = db.getFirstSync<CacheRow>(
    `SELECT id, trail_id, provider, payload_json, fetched_at
     FROM external_cache
     WHERE trail_id = ? AND provider = ?;`,
    trailId,
    provider,
  );
  return row ? mapCacheRow(row) : null;
}