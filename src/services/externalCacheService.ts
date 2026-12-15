import { getExternalCache, upsertExternalCache } from '../db/database';
import type { CacheProvider, Trail } from '../types/models';

const CACHE_TTL_MS = 60 * 60 * 1000; // 60 minut

export interface WeatherInfo {
  temperatureC: number;
  windSpeedKmh: number;
  source: 'cache' | 'network' | 'stale-cache';
  fetchedAt: string;
}

export interface ElevationInfo {
  elevationM: number;
  source: 'cache' | 'network' | 'stale-cache';
  fetchedAt: string;
}

interface OpenMeteoResponse {
  current?: {
    temperature_2m?: number;
    wind_speed_10m?: number;
  };
}

interface OpenElevationResponse {
  results?: Array<{
    elevation?: number;
  }>;
}

function isCacheFresh(fetchedAtIso: string, ttlMs: number): boolean {
  const parsed = Date.parse(fetchedAtIso);
  if (Number.isNaN(parsed)) {
    return false;
  }
  return Date.now() - parsed < ttlMs;
}

function parseWeatherPayload(payloadJson: string): Omit<WeatherInfo, 'source' | 'fetchedAt'> | null {
  try {
    const raw = JSON.parse(payloadJson) as {
      temperatureC?: unknown;
      windSpeedKmh?: unknown;
    };
    if (typeof raw.temperatureC === 'number' && typeof raw.windSpeedKmh === 'number') {
      return {
        temperatureC: raw.temperatureC,
        windSpeedKmh: raw.windSpeedKmh,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function parseElevationPayload(payloadJson: string): Omit<ElevationInfo, 'source' | 'fetchedAt'> | null {
  try {
    const raw = JSON.parse(payloadJson) as {
      elevationM?: unknown;
    };
    if (typeof raw.elevationM === 'number') {
      return {
        elevationM: raw.elevationM,
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchWeatherFromNetwork(trail: Trail): Promise<{ temperatureC: number; windSpeedKmh: number }> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(trail.latitude)}` +
    `&longitude=${encodeURIComponent(trail.longitude)}` +
    `&current=temperature_2m,wind_speed_10m`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Open-Meteo HTTP ${response.status}`);
  }

  const data = (await response.json()) as OpenMeteoResponse;
  const temperatureC = data.current?.temperature_2m;
  const windSpeedKmh = data.current?.wind_speed_10m;

  if (typeof temperatureC !== 'number' || typeof windSpeedKmh !== 'number') {
    throw new Error('Neveljaven odgovor Open-Meteo.');
  }

  return { temperatureC, windSpeedKmh };
}

async function fetchElevationFromNetwork(trail: Trail): Promise<{ elevationM: number }> {
  const url =
    `https://api.open-elevation.com/api/v1/lookup?locations=` +
    `${encodeURIComponent(`${trail.latitude},${trail.longitude}`)}`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Open-Elevation HTTP ${response.status}`);
  }

  const data = (await response.json()) as OpenElevationResponse;
  const elevationM = data.results?.[0]?.elevation;

  if (typeof elevationM !== 'number') {
    throw new Error('Neveljaven odgovor Open-Elevation.');
  }

  return { elevationM: Math.round(elevationM) };
}

export async function getTrailWeather(trail: Trail): Promise<WeatherInfo> {
  const provider: CacheProvider = 'open-meteo';
  const cached = await getExternalCache(trail.id, provider);

  if (cached && isCacheFresh(cached.fetchedAt, CACHE_TTL_MS)) {
    const parsed = parseWeatherPayload(cached.payloadJson);
    if (parsed) {
      return {
        ...parsed,
        source: 'cache',
        fetchedAt: cached.fetchedAt,
      };
    }
  }

  try {
    const fresh = await fetchWeatherFromNetwork(trail);
    await upsertExternalCache(trail.id, provider, JSON.stringify(fresh));
    return {
      ...fresh,
      source: 'network',
      fetchedAt: new Date().toISOString(),
    };
  } catch (error) {
    if (cached) {
      const parsed = parseWeatherPayload(cached.payloadJson);
      if (parsed) {
        return {
          ...parsed,
          source: 'stale-cache',
          fetchedAt: cached.fetchedAt,
        };
      }
    }
    throw error;
  }
}

export async function getTrailElevation(trail: Trail): Promise<ElevationInfo> {
  const provider: CacheProvider = 'open-elevation';
  const cached = await getExternalCache(trail.id, provider);

  if (cached && isCacheFresh(cached.fetchedAt, CACHE_TTL_MS)) {
    const parsed = parseElevationPayload(cached.payloadJson);
    if (parsed) {
      return {
        ...parsed,
        source: 'cache',
        fetchedAt: cached.fetchedAt,
      };
    }
  }

  try {
    const fresh = await fetchElevationFromNetwork(trail);
    await upsertExternalCache(trail.id, provider, JSON.stringify(fresh));
    return {
      ...fresh,
      source: 'network',
      fetchedAt: new Date().toISOString(),
    };
  } catch (error) {
    if (cached) {
      const parsed = parseElevationPayload(cached.payloadJson);
      if (parsed) {
        return {
          ...parsed,
          source: 'stale-cache',
          fetchedAt: cached.fetchedAt,
        };
      }
    }
    throw error;
  }
}