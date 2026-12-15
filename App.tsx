import { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  getAllTrails,
  getDatabase,
  getFavoriteTrailIds,
  toggleFavoriteTrail,
} from './src/db/database';
import {
  loginUser,
  registerUser,
  type SessionUser,
} from './src/services/authService';
import {
  getTrailElevation,
  getTrailWeather,
  type ElevationInfo,
  type WeatherInfo,
} from './src/services/externalCacheService';
import type { ActivityType, Difficulty, Trail } from './src/types/models';

type AuthMode = 'login' | 'register';
type DifficultyFilter = 'all' | Difficulty;
type ActivityFilter = 'all' | ActivityType;

interface TrailEnvState {
  loading: boolean;
  error?: string;
  weather?: WeatherInfo;
  elevation?: ElevationInfo;
}

const DIFFICULTIES: ReadonlyArray<{ value: DifficultyFilter; label: string }> = [
  { value: 'all', label: 'Vse' },
  { value: 'lahka', label: 'Lahka' },
  { value: 'srednja', label: 'Srednja' },
  { value: 'težka', label: 'Težka' },
];

const ACTIVITIES: ReadonlyArray<{ value: ActivityFilter; label: string }> = [
  { value: 'all', label: 'Vse' },
  { value: 'sprehod', label: 'Sprehod' },
  { value: 'pohod', label: 'Pohod' },
  { value: 'kolesarjenje', label: 'Kolesarjenje' },
];

function formatSourceLabel(source: 'cache' | 'network' | 'stale-cache'): string {
  if (source === 'cache') {
    return 'predpomnilnik (SQLite)';
  }
  if (source === 'stale-cache') {
    return 'starejši predpomnilnik (brez omrežja)';
  }
  return 'sveže iz omrežja';
}

export default function App() {
  const [trails, setTrails] = useState<Trail[]>([]);
  const [statusMessage, setStatusMessage] = useState<string>('Nalagam bazo...');

  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [authMessage, setAuthMessage] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [togglingTrailId, setTogglingTrailId] = useState<number | null>(null);
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const [onlyFavorites, setOnlyFavorites] = useState<boolean>(false);

  const [trailEnvById, setTrailEnvById] = useState<Record<number, TrailEnvState>>({});

  useEffect(() => {
    let isMounted = true;

    async function initApp() {
      try {
        await getDatabase();
        const loadedTrails = await getAllTrails();
        if (!isMounted) {
          return;
        }
        setTrails(loadedTrails);
        setStatusMessage(`Baza pripravljena. Število točk: ${loadedTrails.length}`);
      } catch (error: unknown) {
        if (!isMounted) {
          return;
        }
        const detail = error instanceof Error ? error.message : 'Neznana napaka';
        setStatusMessage(`Napaka baze: ${detail}`);
      }
    }

    void initApp();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadFavorites() {
      if (!currentUser) {
        if (isMounted) {
          setFavoriteIds([]);
          setOnlyFavorites(false);
        }
        return;
      }

      try {
        const ids = await getFavoriteTrailIds(currentUser.id);
        if (isMounted) {
          setFavoriteIds(ids);
        }
      } catch {
        if (isMounted) {
          setAuthMessage('Napaka pri nalaganju priljubljenih točk.');
        }
      }
    }

    void loadFavorites();

    return () => {
      isMounted = false;
    };
  }, [currentUser]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const filteredTrails = useMemo(() => {
    return trails.filter((trail) => {
      if (difficultyFilter !== 'all' && trail.difficulty !== difficultyFilter) {
        return false;
      }
      if (activityFilter !== 'all' && trail.activityType !== activityFilter) {
        return false;
      }
      if (onlyFavorites && !favoriteSet.has(trail.id)) {
        return false;
      }
      return true;
    });
  }, [trails, difficultyFilter, activityFilter, onlyFavorites, favoriteSet]);

  async function handleAuthSubmit() {
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setAuthMessage('');

    try {
      const result =
        authMode === 'register'
          ? await registerUser(username, password)
          : await loginUser(username, password);

      if (!result.ok || !result.user) {
        setAuthMessage(result.error ?? 'Postopek ni uspel.');
        return;
      }

      setCurrentUser(result.user);
      setPassword('');
      setAuthMessage(
        authMode === 'register'
          ? `Račun ustvarjen. Prijavljeni kot ${result.user.username}.`
          : `Prijavljeni kot ${result.user.username}.`,
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleLogout() {
    setCurrentUser(null);
    setFavoriteIds([]);
    setOnlyFavorites(false);
    setPassword('');
    setAuthMessage('Odjavljeni ste.');
  }

  async function handleToggleFavorite(trailId: number) {
    if (!currentUser) {
      setAuthMessage('Za dodajanje priljubljenih se najprej prijavite.');
      return;
    }

    if (togglingTrailId === trailId) {
      return;
    }

    setTogglingTrailId(trailId);
    try {
      const isNowFavorite = await toggleFavoriteTrail(currentUser.id, trailId);
      setFavoriteIds((prev) => {
        if (isNowFavorite) {
          return prev.includes(trailId) ? prev : [...prev, trailId];
        }
        return prev.filter((id) => id !== trailId);
      });
    } catch {
      setAuthMessage('Priljubljene točke ni bilo mogoče posodobiti.');
    } finally {
      setTogglingTrailId(null);
    }
  }

  async function handleLoadTrailEnvironment(trail: Trail) {
    if (trailEnvById[trail.id]?.loading) {
      return;
    }

    setTrailEnvById((prev) => ({
      ...prev,
      [trail.id]: {
        ...prev[trail.id],
        loading: true,
        error: undefined,
      },
    }));

    const [weatherResult, elevationResult] = await Promise.allSettled([
      getTrailWeather(trail),
      getTrailElevation(trail),
    ]);

    setTrailEnvById((prev) => {
      const current = prev[trail.id] ?? { loading: false };
      const nextWeather =
        weatherResult.status === 'fulfilled' ? weatherResult.value : current.weather;
      const nextElevation =
        elevationResult.status === 'fulfilled' ? elevationResult.value : current.elevation;

      const errors: string[] = [];
      if (weatherResult.status === 'rejected') {
        errors.push('Vreme ni na voljo');
      }
      if (elevationResult.status === 'rejected') {
        errors.push('Višina ni na voljo');
      }

      return {
        ...prev,
        [trail.id]: {
          loading: false,
          weather: nextWeather,
          elevation: nextElevation,
          error: errors.length > 0 ? errors.join(' · ') : undefined,
        },
      };
    });
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Skriti kotički</Text>
      <Text style={styles.status}>{statusMessage}</Text>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Račun</Text>

        {currentUser ? (
          <View>
            <Text style={styles.loggedInText}>
              Aktivni uporabnik: {currentUser.username} (ID: {currentUser.id})
            </Text>
            <Pressable style={styles.secondaryButton} onPress={handleLogout}>
              <Text style={styles.secondaryButtonText}>Odjavi se</Text>
            </Pressable>
          </View>
        ) : (
          <View>
            <View style={styles.modeRow}>
              <Pressable
                style={[
                  styles.modeButton,
                  authMode === 'login' && styles.modeButtonActive,
                ]}
                onPress={() => {
                  setAuthMode('login');
                  setAuthMessage('');
                }}
              >
                <Text
                  style={[
                    styles.modeButtonText,
                    authMode === 'login' && styles.modeButtonTextActive,
                  ]}
                >
                  Prijava
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.modeButton,
                  authMode === 'register' && styles.modeButtonActive,
                ]}
                onPress={() => {
                  setAuthMode('register');
                  setAuthMessage('');
                }}
              >
                <Text
                  style={[
                    styles.modeButtonText,
                    authMode === 'register' && styles.modeButtonTextActive,
                  ]}
                >
                  Registracija
                </Text>
              </Pressable>
            </View>

            <TextInput
              style={styles.input}
              placeholder="Uporabniško ime"
              autoCapitalize="none"
              value={username}
              onChangeText={setUsername}
            />

            <TextInput
              style={styles.input}
              placeholder="Geslo (vsaj 6 znakov)"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />

            <Pressable
              style={[styles.primaryButton, isSubmitting && styles.buttonDisabled]}
              disabled={isSubmitting}
              onPress={handleAuthSubmit}
            >
              <Text style={styles.primaryButtonText}>
                {isSubmitting
                  ? 'Pošiljam...'
                  : authMode === 'register'
                    ? 'Ustvari račun'
                    : 'Prijavi se'}
              </Text>
            </Pressable>
          </View>
        )}

        {authMessage.length > 0 && (
          <Text style={styles.authMessage}>{authMessage}</Text>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Filtri</Text>

        <Text style={styles.filterLabel}>Zahtevnost</Text>
        <View style={styles.chipRow}>
          {DIFFICULTIES.map((item) => {
            const active = difficultyFilter === item.value;
            return (
              <Pressable
                key={item.value}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setDifficultyFilter(item.value)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.filterLabel}>Aktivnost</Text>
        <View style={styles.chipRow}>
          {ACTIVITIES.map((item) => {
            const active = activityFilter === item.value;
            return (
              <Pressable
                key={item.value}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setActivityFilter(item.value)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          style={[
            styles.favFilterButton,
            onlyFavorites && styles.favFilterButtonActive,
            !currentUser && styles.buttonDisabled,
          ]}
          disabled={!currentUser}
          onPress={() => setOnlyFavorites((prev) => !prev)}
        >
          <Text
            style={[
              styles.favFilterButtonText,
              onlyFavorites && styles.favFilterButtonTextActive,
            ]}
          >
            {onlyFavorites
              ? `Samo priljubljene (${favoriteIds.length}) · VKLOPLJENO`
              : `Samo priljubljene (${favoriteIds.length})`}
          </Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          Izletniške točke ({filteredTrails.length}/{trails.length})
        </Text>

        {filteredTrails.length === 0 ? (
          <Text style={styles.emptyText}>
            Nobena točka ne ustreza izbranim filtrom.
          </Text>
        ) : (
          filteredTrails.map((trail) => {
            const isFav = favoriteSet.has(trail.id);
            const isBusy = togglingTrailId === trail.id;
            const envState = trailEnvById[trail.id];

            return (
              <View key={trail.id} style={styles.trailItem}>
                <View style={styles.trailHeader}>
                  <Text style={styles.trailTitle}>{trail.title}</Text>
                  <Pressable
                    style={[styles.favButton, isFav && styles.favButtonActive]}
                    disabled={isBusy}
                    onPress={() => void handleToggleFavorite(trail.id)}
                  >
                    <Text
                      style={[
                        styles.favButtonText,
                        isFav && styles.favButtonTextActive,
                      ]}
                    >
                      {isFav ? '★ Priljubljena' : '☆ Všeč mi je'}
                    </Text>
                  </Pressable>
                </View>

                <Text style={styles.trailMeta}>
                  {trail.difficulty} · {trail.activityType} · {trail.lengthKm} km ·{' '}
                  {trail.durationMin} min
                </Text>
                <Text style={styles.trailDescription}>{trail.description}</Text>

                <View style={styles.envActionsRow}>
                  <Pressable
                    style={[
                      styles.envButton,
                      envState?.loading && styles.buttonDisabled,
                    ]}
                    disabled={Boolean(envState?.loading)}
                    onPress={() => void handleLoadTrailEnvironment(trail)}
                  >
                    <Text style={styles.envButtonText}>
                      {envState?.loading
                        ? 'Nalagam vreme/višino...'
                        : 'Vreme in višina'}
                    </Text>
                  </Pressable>
                </View>

                {envState?.weather && (
                  <Text style={styles.envText}>
                    Vreme: {envState.weather.temperatureC} °C, veter{' '}
                    {envState.weather.windSpeedKmh} km/h (
                    {formatSourceLabel(envState.weather.source)})
                  </Text>
                )}

                {envState?.elevation && (
                  <Text style={styles.envText}>
                    Nadmorska višina: {envState.elevation.elevationM} m (
                    {formatSourceLabel(envState.elevation.source)})
                  </Text>
                )}

                {envState?.error && (
                  <Text style={styles.envError}>{envState.error}</Text>
                )}
              </View>
            );
          })
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: '#f4f7f5',
    padding: 20,
    paddingTop: 48,
    paddingBottom: 40,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1b4332',
    marginBottom: 4,
  },
  status: {
    fontSize: 13,
    color: '#2d6a4f',
    marginBottom: 16,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#dce5df',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  modeButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#b7c9be',
    alignItems: 'center',
  },
  modeButtonActive: {
    backgroundColor: '#1b4332',
    borderColor: '#1b4332',
  },
  modeButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1b4332',
  },
  modeButtonTextActive: {
    color: '#ffffff',
  },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#111827',
    marginBottom: 10,
    backgroundColor: '#fafafa',
  },
  primaryButton: {
    backgroundColor: '#2d6a4f',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 2,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: '#e2e8f0',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
  },
  secondaryButtonText: {
    color: '#0f172a',
    fontSize: 14,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  loggedInText: {
    fontSize: 14,
    color: '#1b4332',
    fontWeight: '600',
  },
  authMessage: {
    marginTop: 10,
    fontSize: 13,
    color: '#1b4332',
  },
  filterLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 6,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  chipActive: {
    backgroundColor: '#1b4332',
    borderColor: '#1b4332',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  chipTextActive: {
    color: '#ffffff',
  },
  favFilterButton: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#b7c9be',
    backgroundColor: '#f4f7f5',
    alignItems: 'center',
  },
  favFilterButtonActive: {
    backgroundColor: '#2d6a4f',
    borderColor: '#2d6a4f',
  },
  favFilterButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1b4332',
  },
  favFilterButtonTextActive: {
    color: '#ffffff',
  },
  trailItem: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f0',
  },
  trailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  trailTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  favButton: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  favButtonActive: {
    backgroundColor: '#fef3c7',
    borderColor: '#f59e0b',
  },
  favButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  favButtonTextActive: {
    color: '#92400e',
  },
  trailMeta: {
    fontSize: 13,
    color: '#4b5563',
    marginTop: 4,
  },
  trailDescription: {
    fontSize: 13,
    color: '#374151',
    marginTop: 4,
  },
  envActionsRow: {
    flexDirection: 'row',
    marginTop: 8,
  },
  envButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#b7c9be',
    backgroundColor: '#f4f7f5',
  },
  envButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1b4332',
  },
  envText: {
    fontSize: 12,
    color: '#1f2937',
    marginTop: 4,
  },
  envError: {
    fontSize: 12,
    color: '#b91c1c',
    marginTop: 4,
  },
  emptyText: {
    fontSize: 14,
    color: '#6b7280',
  },
});