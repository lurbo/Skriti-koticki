export type Difficulty = 'lahka' | 'srednja' | 'težka';

export type ActivityType = 'sprehod' | 'pohod' | 'kolesarjenje';

export type CacheProvider = 'open-meteo' | 'open-elevation';

export interface User {
  id: number;
  username: string;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
}

export interface Trail {
  id: number;
  title: string;
  description: string;
  imageUri: string;
  lengthKm: number;
  durationMin: number;
  difficulty: Difficulty;
  activityType: ActivityType;
  latitude: number;
  longitude: number;
}

export interface Favorite {
  id: number;
  userId: number;
  trailId: number;
}

export interface ExternalCacheEntry {
  id: number;
  trailId: number;
  provider: CacheProvider;
  payloadJson: string;
  fetchedAt: string;
}