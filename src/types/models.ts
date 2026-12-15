export type Difficulty = 'lahka' | 'srednja' | 'težka';
export type ActivityType = 'sprehod' | 'pohod' | 'kolesarjenje';
export type CacheProvider = 'open-meteo' | 'open-elevation';
export type VoteValue = 1 | -1;

export interface User {
  id: number;
  username: string;
  passwordHash: string;
  passwordSalt: string;
  avatarUri?: string | null;
  aboutMe?: string;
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
  addedByUsername: string;
  upvotesCount: number;
  downvotesCount: number;
  userVote: VoteValue | null;
}

export interface NewTrailInput {
  title: string;
  description: string;
  lengthKm: number;
  durationMin: number;
  difficulty: Difficulty;
  activityType: ActivityType;
  latitude: number;
  longitude: number;
  addedByUsername: string;
}

export interface TrailComment {
  id: number;
  trailId: number;
  userId: number;
  username: string;
  body: string;
  createdAt: string;
}

export interface ExternalCacheEntry {
  id: number;
  trailId: number;
  provider: CacheProvider;
  payloadJson: string;
  fetchedAt: string;
}