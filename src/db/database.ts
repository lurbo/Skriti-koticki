import * as SQLite from 'expo-sqlite';
import type {
  ActivityType,
  CacheProvider,
  Difficulty,
  ExternalCacheEntry,
  Trail,
  User,
} from '../types/models';

const DATABASE_NAME = 'skriti_koticki.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  password_salt: string;
  created_at: string;
}

interface TrailRow {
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
}

interface CacheRow {
  id: number;
  trail_id: number;
  provider: CacheProvider;
  payload_json: string;
  fetched_at: string;
}

const INITIAL_TRAILS: ReadonlyArray<Omit<Trail, 'id'>> = [
  {
    title: 'Šaleški grad in Velenjsko jezero',
    description: 'Prijeten krožni sprehod ob jezeru z razgledom na grad in okoliške griče.',
    imageUri:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4e/Velenje_lake.jpg/640px-Velenje_lake.jpg',
    lengthKm: 6.4,
    durationMin: 95,
    difficulty: 'lahka',
    activityType: 'sprehod',
    latitude: 46.3647,
    longitude: 15.1103,
  },
  {
    title: 'Golte – razgledni greben',
    description: 'Razgiban pohod po planoti s pogledom na Kamniško-Savinjske Alpe.',
    imageUri:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/8/88/Golte_Slovenia.jpg/640px-Golte_Slovenia.jpg',
    lengthKm: 11.2,
    durationMin: 210,
    difficulty: 'srednja',
    activityType: 'pohod',
    latitude: 46.3672,
    longitude: 14.9169,
  },
  {
    title: 'Smrekovec – vulkanski vrh',
    description: 'Daljša gorska tura čez prostrane travnike in gozdne pobočja.',
    imageUri:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/2/2d/Smrekovec.jpg/640px-Smrekovec.jpg',
    lengthKm: 14.8,
    durationMin: 290,
    difficulty: 'težka',
    activityType: 'pohod',
    latitude: 46.4256,
    longitude: 14.8414,
  },
];

function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    passwordHash: row.password_hash,
    passwordSalt: row.password_salt,
    createdAt: row.created_at,
  };
}

function mapTrailRow(row: TrailRow): Trail {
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
  const existing = db.getFirstSync<{ count: number }>('SELECT COUNT(*) AS count FROM trails;');
  if ((existing?.count ?? 0) > 0) {
    return;
  }

  db.execSync('BEGIN;');
  try {
    for (const trail of INITIAL_TRAILS) {
      db.runSync(
        `INSERT INTO trails (
          title, description, image_uri, length_km, duration_min,
          difficulty, activity_type, latitude, longitude
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        trail.title,
        trail.description,
        trail.imageUri,
        trail.lengthKm,
        trail.durationMin,
        trail.difficulty,
        trail.activityType,
        trail.latitude,
        trail.longitude,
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

function createSchema(db: SQLite.SQLiteDatabase): void {
  db.execSync('PRAGMA foreign_keys = ON;');
  db.execSync(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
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
      longitude REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      trail_id INTEGER NOT NULL,
      UNIQUE (user_id, trail_id),
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
      FOREIGN KEY (trail_id) REFERENCES trails (id) ON DELETE CASCADE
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

export async function insertUser(
  username: string,
  passwordHash: string,
  passwordSalt: string,
): Promise<User> {
  const db = await getDatabase();
  const normalizedUsername = username.trim();
  const createdAt = new Date().toISOString();

  const result = db.runSync(
    'INSERT INTO users (username, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?);',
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
    createdAt,
  };
}

export async function findUserByUsername(username: string): Promise<User | null> {
  const db = await getDatabase();
  const row = db.getFirstSync<UserRow>(
    'SELECT id, username, password_hash, password_salt, created_at FROM users WHERE username = ?;',
    username.trim(),
  );
  return row ? mapUserRow(row) : null;
}

export async function getAllTrails(): Promise<Trail[]> {
  const db = await getDatabase();
  const rows = db.getAllSync<TrailRow>(
    `SELECT
      id, title, description, image_uri, length_km, duration_min,
      difficulty, activity_type, latitude, longitude
     FROM trails
     ORDER BY id ASC;`,
  );
  return rows.map(mapTrailRow);
}

export async function getFavoriteTrailIds(userId: number): Promise<number[]> {
  const db = await getDatabase();
  const rows = db.getAllSync<{ trail_id: number }>(
    'SELECT trail_id FROM favorites WHERE user_id = ?;',
    userId,
  );
  return rows.map((row) => row.trail_id);
}

export async function toggleFavoriteTrail(userId: number, trailId: number): Promise<boolean> {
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

  db.runSync('INSERT INTO favorites (user_id, trail_id) VALUES (?, ?);', userId, trailId);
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