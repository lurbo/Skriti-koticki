import * as ImagePicker from 'expo-image-picker';
import { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  addTrailComment,
  deleteTrailComment,
  getAllTrailsWithVotes,
  getDatabase,
  getFavoriteTrailIds,
  getTrailComments,
  insertTrail,
  toggleFavoriteTrail,
  voteOnTrail,
} from './src/db/database';
import {
  changeOwnPassword,
  deleteUserAccount,
  loginUser,
  registerUser,
  saveUserProfile,
  type SessionUser,
} from './src/services/authService';
import {
  getTrailElevation,
  getTrailWeather,
  type ElevationInfo,
  type WeatherInfo,
} from './src/services/externalCacheService';
import type {
  ActivityType,
  Difficulty,
  Trail,
  TrailComment,
  VoteValue,
} from './src/types/models';

type ActiveTab = 'home' | 'profile';
type AuthMode = 'login' | 'register';
type DifficultyFilter = 'all' | Difficulty;
type ActivityFilter = 'all' | ActivityType;

interface TrailEnvState {
  loading: boolean;
  error?: string;
  weather?: WeatherInfo;
  elevation?: ElevationInfo;
}

interface TrailCommentsState {
  open: boolean;
  loading: boolean;
  items: TrailComment[];
  draft: string;
  submitting: boolean;
  error?: string;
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

const TRAIL_DIFFICULTIES: ReadonlyArray<{ value: Difficulty; label: string }> = [
  { value: 'lahka', label: 'Lahka' },
  { value: 'srednja', label: 'Srednja' },
  { value: 'težka', label: 'Težka' },
];

const TRAIL_ACTIVITIES: ReadonlyArray<{ value: ActivityType; label: string }> = [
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

function SkritiKotickiApp() {
  const insets = useSafeAreaInsets();

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');

  const [trails, setTrails] = useState<Trail[]>([]);
  const [statusMessage, setStatusMessage] = useState<string>('Nalagam bazo...');

  // Stanje obrazca za vnos nove točke (zahteva prijavo)
  const [showAddTrailForm, setShowAddTrailForm] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>('');
  const [newDescription, setNewDescription] = useState<string>('');
  const [newLengthKm, setNewLengthKm] = useState<string>('5.0');
  const [newDurationMin, setNewDurationMin] = useState<string>('90');
  const [newDifficulty, setNewDifficulty] = useState<Difficulty>('lahka');
  const [newActivityType, setNewActivityType] = useState<ActivityType>('sprehod');
  const [newLatitude, setNewLatitude] = useState<string>('46.3625');
  const [newLongitude, setNewLongitude] = useState<string>('15.1103');
  const [addTrailMessage, setAddTrailMessage] = useState<string>('');
  const [isAddingTrail, setIsAddingTrail] = useState<boolean>(false);

  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [authMessage, setAuthMessage] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Profil: slika in About me
  const [draftAvatarUri, setDraftAvatarUri] = useState<string | null>(null);
  const [draftAboutMe, setDraftAboutMe] = useState<string>('');
  const [profileMessage, setProfileMessage] = useState<string>('');
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);

  // Sprememba gesla
  const [currentPasswordInput, setCurrentPasswordInput] = useState<string>('');
  const [newPasswordInput, setNewPasswordInput] = useState<string>('');
  const [passwordChangeMessage, setPasswordChangeMessage] = useState<string>('');
  const [isChangingPassword, setIsChangingPassword] = useState<boolean>(false);

  // Brisanje računa
  const [showDeletePrompt, setShowDeletePrompt] = useState<boolean>(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState<string>('');
  const [deleteMessage, setDeleteMessage] = useState<string>('');
  const [isDeletingAccount, setIsDeletingAccount] = useState<boolean>(false);

  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [togglingTrailId, setTogglingTrailId] = useState<number | null>(null);
  const [votingTrailId, setVotingTrailId] = useState<number | null>(null);
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const [onlyFavorites, setOnlyFavorites] = useState<boolean>(false);

  const [trailEnvById, setTrailEnvById] = useState<Record<number, TrailEnvState>>({});
  const [commentsByTrailId, setCommentsByTrailId] = useState<
    Record<number, TrailCommentsState>
  >({});

  useEffect(() => {
    let isMounted = true;

    async function initApp() {
      try {
        await getDatabase();
        const loadedTrails = await getAllTrailsWithVotes(null);
        if (!isMounted) {
          return;
        }
        setTrails(loadedTrails);
        setStatusMessage(
          `Baza pripravljena. Število točk: ${loadedTrails.length}`,
        );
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

    async function loadUserData() {
      const updatedTrails = await getAllTrailsWithVotes(currentUser?.id ?? null);
      if (isMounted) {
        setTrails(updatedTrails);
        setStatusMessage(
          `Baza pripravljena. Število točk: ${updatedTrails.length}`,
        );
      }

      if (!currentUser) {
        if (isMounted) {
          setFavoriteIds([]);
          setOnlyFavorites(false);
          setDraftAvatarUri(null);
          setDraftAboutMe('');
          setShowDeletePrompt(false);
          setDeleteConfirmInput('');
          setDeleteMessage('');
          setCurrentPasswordInput('');
          setNewPasswordInput('');
          setPasswordChangeMessage('');
          setShowAddTrailForm(false);
        }
        return;
      }

      if (isMounted) {
        setDraftAvatarUri(currentUser.avatarUri ?? null);
        setDraftAboutMe(currentUser.aboutMe ?? '');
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

    void loadUserData();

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

  const isDeleteKeywordMatched =
    deleteConfirmInput.trim().toLowerCase() === 'izbriši';

  function handleToggleAddTrailForm() {
    if (!currentUser) {
      setShowAddTrailForm(false);
      setAuthMessage('Za dodajanje novih točk se morate najprej prijaviti.');
      setActiveTab('profile');
      return;
    }

    setAddTrailMessage('');
    setShowAddTrailForm((prev) => !prev);
  }

  async function handleCreateTrail() {
    if (!currentUser) {
      setAuthMessage('Za dodajanje novih točk se morate najprej prijaviti.');
      setActiveTab('profile');
      return;
    }

    if (isAddingTrail) {
      return;
    }

    setAddTrailMessage('');
    const trimmedTitle = newTitle.trim();
    const trimmedDescription = newDescription.trim();

    if (trimmedTitle.length < 3) {
      setAddTrailMessage('Naziv točke mora imeti vsaj 3 znake.');
      return;
    }
    if (trimmedDescription.length < 5) {
      setAddTrailMessage('Opis točke mora imeti vsaj 5 znakov.');
      return;
    }

    const parsedLength = Number(newLengthKm.replace(',', '.'));
    const parsedDuration = Number(newDurationMin);
    const parsedLat = Number(newLatitude.replace(',', '.'));
    const parsedLon = Number(newLongitude.replace(',', '.'));

    if (!Number.isFinite(parsedLength) || parsedLength <= 0) {
      setAddTrailMessage('Dolžina (km) mora biti pozitivno število.');
      return;
    }
    if (!Number.isInteger(parsedDuration) || parsedDuration <= 0) {
      setAddTrailMessage('Trajanje (min) mora biti celo pozitivno število.');
      return;
    }
    if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
      setAddTrailMessage('Zemljepisna širina mora biti med -90 in 90.');
      return;
    }
    if (!Number.isFinite(parsedLon) || parsedLon < -180 || parsedLon > 180) {
      setAddTrailMessage('Zemljepisna dolžina mora biti med -180 in 180.');
      return;
    }

    setIsAddingTrail(true);
    try {
      const createdTrail = await insertTrail({
        title: trimmedTitle,
        description: trimmedDescription,
        lengthKm: parsedLength,
        durationMin: parsedDuration,
        difficulty: newDifficulty,
        activityType: newActivityType,
        latitude: parsedLat,
        longitude: parsedLon,
        addedByUsername: currentUser.username,
      });

      setTrails((prev) => {
        const nextList = [...prev, createdTrail];
        setStatusMessage(`Baza pripravljena. Število točk: ${nextList.length}`);
        return nextList;
      });

      setNewTitle('');
      setNewDescription('');
      setAddTrailMessage(
        `Točka "${createdTrail.title}" je shranjena v bazo (dodal: ${createdTrail.addedByUsername}).`,
      );
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : 'Neznana napaka';
      setAddTrailMessage(`Shranjevanje točke ni uspelo: ${detail}`);
    } finally {
      setIsAddingTrail(false);
    }
  }

  async function handleVoteTrail(trailId: number, vote: VoteValue) {
    if (!currentUser) {
      setAuthMessage('Za glasovanje (upvote/downvote) se prijavite.');
      setActiveTab('profile');
      return;
    }

    if (votingTrailId === trailId) {
      return;
    }

    setVotingTrailId(trailId);
    try {
      const result = await voteOnTrail(currentUser.id, trailId, vote);
      setTrails((prev) =>
        prev.map((item) =>
          item.id === trailId
            ? {
                ...item,
                upvotesCount: result.upvotesCount,
                downvotesCount: result.downvotesCount,
                userVote: result.userVote,
              }
            : item,
        ),
      );
    } catch {
      setAuthMessage('Glasovanja ni bilo mogoče shraniti.');
    } finally {
      setVotingTrailId(null);
    }
  }

  async function handleToggleCommentsSection(trailId: number) {
    const existing = commentsByTrailId[trailId];
    const nextOpen = !(existing?.open ?? false);

    if (!nextOpen) {
      setCommentsByTrailId((prev) => ({
        ...prev,
        [trailId]: {
          open: false,
          loading: false,
          items: prev[trailId]?.items ?? [],
          draft: prev[trailId]?.draft ?? '',
          submitting: false,
          error: undefined,
        },
      }));
      return;
    }

    setCommentsByTrailId((prev) => ({
      ...prev,
      [trailId]: {
        open: true,
        loading: true,
        items: prev[trailId]?.items ?? [],
        draft: prev[trailId]?.draft ?? '',
        submitting: false,
        error: undefined,
      },
    }));

    try {
      const list = await getTrailComments(trailId);
      setCommentsByTrailId((prev) => ({
        ...prev,
        [trailId]: {
          open: true,
          loading: false,
          items: list,
          draft: prev[trailId]?.draft ?? '',
          submitting: false,
          error: undefined,
        },
      }));
    } catch {
      setCommentsByTrailId((prev) => ({
        ...prev,
        [trailId]: {
          open: true,
          loading: false,
          items: prev[trailId]?.items ?? [],
          draft: prev[trailId]?.draft ?? '',
          submitting: false,
          error: 'Komentarjev ni bilo mogoče naložiti.',
        },
      }));
    }
  }

  function handleCommentDraftChange(trailId: number, text: string) {
    setCommentsByTrailId((prev) => ({
      ...prev,
      [trailId]: {
        open: prev[trailId]?.open ?? true,
        loading: prev[trailId]?.loading ?? false,
        items: prev[trailId]?.items ?? [],
        draft: text,
        submitting: prev[trailId]?.submitting ?? false,
        error: undefined,
      },
    }));
  }

  async function handleAddComment(trailId: number) {
    if (!currentUser) {
      setAuthMessage('Za komentiranje se prijavite.');
      setActiveTab('profile');
      return;
    }

    const state = commentsByTrailId[trailId];
    const cleanBody = (state?.draft ?? '').trim();
    if (cleanBody.length === 0) {
      setCommentsByTrailId((prev) => ({
        ...prev,
        [trailId]: {
          open: true,
          loading: false,
          items: prev[trailId]?.items ?? [],
          draft: prev[trailId]?.draft ?? '',
          submitting: false,
          error: 'Vnesite besedilo komentarja.',
        },
      }));
      return;
    }

    if (state?.submitting) {
      return;
    }

    setCommentsByTrailId((prev) => ({
      ...prev,
      [trailId]: {
        open: true,
        loading: false,
        items: prev[trailId]?.items ?? [],
        draft: prev[trailId]?.draft ?? '',
        submitting: true,
        error: undefined,
      },
    }));

    try {
      const created = await addTrailComment(
        trailId,
        currentUser.id,
        currentUser.username,
        cleanBody,
      );
      setCommentsByTrailId((prev) => ({
        ...prev,
        [trailId]: {
          open: true,
          loading: false,
          items: [created, ...(prev[trailId]?.items ?? [])],
          draft: '',
          submitting: false,
          error: undefined,
        },
      }));
    } catch {
      setCommentsByTrailId((prev) => ({
        ...prev,
        [trailId]: {
          open: true,
          loading: false,
          items: prev[trailId]?.items ?? [],
          draft: prev[trailId]?.draft ?? '',
          submitting: false,
          error: 'Komentarja ni bilo mogoče shraniti.',
        },
      }));
    }
  }

  async function handleDeleteComment(trailId: number, commentId: number) {
    if (!currentUser) {
      return;
    }

    try {
      const removed = await deleteTrailComment(commentId, currentUser.id);
      if (!removed) {
        return;
      }
      setCommentsByTrailId((prev) => ({
        ...prev,
        [trailId]: {
          open: prev[trailId]?.open ?? true,
          loading: false,
          items: (prev[trailId]?.items ?? []).filter((c) => c.id !== commentId),
          draft: prev[trailId]?.draft ?? '',
          submitting: false,
          error: undefined,
        },
      }));
    } catch {
      setCommentsByTrailId((prev) => ({
        ...prev,
        [trailId]: {
          open: prev[trailId]?.open ?? true,
          loading: false,
          items: prev[trailId]?.items ?? [],
          draft: prev[trailId]?.draft ?? '',
          submitting: false,
          error: 'Komentarja ni bilo mogoče izbrisati.',
        },
      }));
    }
  }

  async function handleAuthSubmit() {
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setAuthMessage('');
    setProfileMessage('');
    setDeleteMessage('');
    setPasswordChangeMessage('');

    try {
      const result =
        authMode === 'register'
          ? await registerUser(username, password)
          : await loginUser(username, password);

      if (!result || !result.ok || !result.user) {
        setAuthMessage(result?.error ?? 'Postopek ni uspel.');
        return;
      }

      setCurrentUser(result.user);
      setDraftAvatarUri(result.user.avatarUri ?? null);
      setDraftAboutMe(result.user.aboutMe ?? '');
      setPassword('');
      setShowDeletePrompt(false);
      setDeleteConfirmInput('');
      setAuthMessage(
        authMode === 'register'
          ? `Račun ustvarjen. Prijavljeni kot ${result.user.username}.`
          : `Prijavljeni kot ${result.user.username}.`,
      );
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const stack =
        error instanceof Error && error.stack
          ? `\n${error.stack.split('\n').slice(0, 4).join('\n')}`
          : '';
      console.error('Auth error:', error);
      setAuthMessage(`Napaka: ${message}${stack}`);
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleLogout() {
    setCurrentUser(null);
    setFavoriteIds([]);
    setOnlyFavorites(false);
    setDraftAvatarUri(null);
    setDraftAboutMe('');
    setPassword('');
    setShowDeletePrompt(false);
    setDeleteConfirmInput('');
    setDeleteMessage('');
    setCurrentPasswordInput('');
    setNewPasswordInput('');
    setPasswordChangeMessage('');
    setProfileMessage('');
    setAuthMessage('Odjavljeni ste.');
  }

  async function handleChangePassword() {
    if (!currentUser || isChangingPassword) {
      return;
    }

    setIsChangingPassword(true);
    setPasswordChangeMessage('');

    try {
      const res = await changeOwnPassword(
        currentUser,
        currentPasswordInput,
        newPasswordInput,
      );
      if (!res.ok) {
        setPasswordChangeMessage(res.error ?? 'Menjava gesla ni uspela.');
        return;
      }
      setCurrentPasswordInput('');
      setNewPasswordInput('');
      setPasswordChangeMessage('Geslo je bilo uspešno spremenjeno.');
    } finally {
      setIsChangingPassword(false);
    }
  }

  async function handleConfirmDeleteAccount() {
    if (!currentUser || isDeletingAccount) {
      return;
    }

    setIsDeletingAccount(true);
    setDeleteMessage('');

    try {
      const result = await deleteUserAccount(currentUser.id, deleteConfirmInput);
      if (!result || !result.ok) {
        setDeleteMessage(result?.error ?? 'Brisanje računa ni uspelo.');
        return;
      }

      setCurrentUser(null);
      setFavoriteIds([]);
      setOnlyFavorites(false);
      setDraftAvatarUri(null);
      setDraftAboutMe('');
      setUsername('');
      setPassword('');
      setShowDeletePrompt(false);
      setDeleteConfirmInput('');
      setProfileMessage('');
      setAuthMessage('Račun je bil trajno izbrisan.');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      setDeleteMessage(`Napaka pri brisanju: ${message}`);
    } finally {
      setIsDeletingAccount(false);
    }
  }

  async function handlePickAvatar() {
    if (!currentUser) {
      setProfileMessage('Za nalaganje profilne slike se prijavite.');
      return;
    }

    setProfileMessage('');
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setProfileMessage('Dovoljenje za dostop do galerije ni bilo odobreno.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (result.canceled || !result.assets[0]?.uri) {
      return;
    }

    const pickedUri = result.assets[0].uri;
    setDraftAvatarUri(pickedUri);
    setProfileMessage('Slika izbrana. Kliknite "Shrani profil" za zapis v bazo.');
  }

  async function handleSaveProfile() {
    if (!currentUser || isSavingProfile) {
      return;
    }

    setIsSavingProfile(true);
    setProfileMessage('');

    try {
      const result = await saveUserProfile(
        currentUser.id,
        draftAvatarUri,
        draftAboutMe,
      );

      if (!result || !result.ok || !result.user) {
        setProfileMessage(result?.error ?? 'Shranjevanje ni uspelo.');
        return;
      }

      setCurrentUser(result.user);
      setDraftAvatarUri(result.user.avatarUri ?? null);
      setDraftAboutMe(result.user.aboutMe ?? '');
      setProfileMessage('Profil (slika in About me) je shranjen v SQLite bazo.');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      setProfileMessage(`Napaka pri shranjevanju: ${message}`);
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function handleToggleFavorite(trailId: number) {
    if (!currentUser) {
      setAuthMessage('Za dodajanje v priljubljene se prijavite v zavihku Profil.');
      setActiveTab('profile');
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
        elevationResult.status === 'fulfilled'
          ? elevationResult.value
          : current.elevation;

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

  const bottomInset = Math.max(insets.bottom, 12);
  const topInset = Math.max(insets.top, 20);

  return (
    <View style={styles.screen}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: topInset + 16 },
        ]}
      >
        <Text style={styles.title}>Skriti kotički</Text>
        <Text style={styles.status}>
          {statusMessage}
          {currentUser ? ` · Prijavljen: ${currentUser.username}` : ' · Odjavljen'}
        </Text>

        {activeTab === 'home' ? (
          <>
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.sectionTitleNoMargin}>Dodaj novo točko</Text>
                <Pressable
                  style={styles.toggleFormButton}
                  onPress={handleToggleAddTrailForm}
                >
                  <Text style={styles.toggleFormButtonText}>
                    {!currentUser
                      ? 'Prijavi se za dodajanje'
                      : showAddTrailForm
                        ? 'Skrij obrazec'
                        : '+ Nova točka'}
                  </Text>
                </Pressable>
              </View>

              {currentUser && showAddTrailForm && (
                <View style={styles.addTrailForm}>
                  <Text style={styles.authorHint}>
                    Avtor točke bo: {currentUser.username}
                  </Text>

                  <TextInput
                    style={styles.input}
                    placeholder="Naziv točke (npr. Grajski hrib)"
                    value={newTitle}
                    onChangeText={setNewTitle}
                  />

                  <TextInput
                    style={[styles.input, styles.aboutInput]}
                    placeholder="Kratek opis poti ali kotička..."
                    multiline
                    numberOfLines={3}
                    value={newDescription}
                    onChangeText={setNewDescription}
                    textAlignVertical="top"
                  />

                  <View style={styles.rowInputs}>
                    <View style={styles.halfInputWrap}>
                      <Text style={styles.filterLabel}>Dolžina (km)</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="5.0"
                        keyboardType="decimal-pad"
                        value={newLengthKm}
                        onChangeText={setNewLengthKm}
                      />
                    </View>
                    <View style={styles.halfInputWrap}>
                      <Text style={styles.filterLabel}>Trajanje (min)</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="90"
                        keyboardType="number-pad"
                        value={newDurationMin}
                        onChangeText={setNewDurationMin}
                      />
                    </View>
                  </View>

                  <Text style={styles.filterLabel}>Zahtevnost</Text>
                  <View style={styles.chipRow}>
                    {TRAIL_DIFFICULTIES.map((item) => {
                      const active = newDifficulty === item.value;
                      return (
                        <Pressable
                          key={item.value}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => setNewDifficulty(item.value)}
                        >
                          <Text
                            style={[styles.chipText, active && styles.chipTextActive]}
                          >
                            {item.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={styles.filterLabel}>Aktivnost</Text>
                  <View style={styles.chipRow}>
                    {TRAIL_ACTIVITIES.map((item) => {
                      const active = newActivityType === item.value;
                      return (
                        <Pressable
                          key={item.value}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => setNewActivityType(item.value)}
                        >
                          <Text
                            style={[styles.chipText, active && styles.chipTextActive]}
                          >
                            {item.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <View style={styles.rowInputs}>
                    <View style={styles.halfInputWrap}>
                      <Text style={styles.filterLabel}>Zem. širina (lat)</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="46.3625"
                        keyboardType="decimal-pad"
                        value={newLatitude}
                        onChangeText={setNewLatitude}
                      />
                    </View>
                    <View style={styles.halfInputWrap}>
                      <Text style={styles.filterLabel}>Zem. dolžina (lon)</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="15.1103"
                        keyboardType="decimal-pad"
                        value={newLongitude}
                        onChangeText={setNewLongitude}
                      />
                    </View>
                  </View>

                  <Pressable
                    style={[
                      styles.primaryButton,
                      isAddingTrail && styles.buttonDisabled,
                    ]}
                    disabled={isAddingTrail}
                    onPress={() => void handleCreateTrail()}
                  >
                    <Text style={styles.primaryButtonText}>
                      {isAddingTrail ? 'Shranjujem točko...' : 'Shrani točko v bazo'}
                    </Text>
                  </Pressable>
                </View>
              )}

              {addTrailMessage.length > 0 && (
                <Text style={styles.authMessage}>{addTrailMessage}</Text>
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
                  <Text style={styles.redHeart}>♥</Text>{' '}
                  {onlyFavorites
                    ? `Samo Priljubljene (${favoriteIds.length}) · VKLOPLJENO`
                    : `Samo Priljubljene (${favoriteIds.length})`}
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
                  const isFavBusy = togglingTrailId === trail.id;
                  const isVoteBusy = votingTrailId === trail.id;
                  const envState = trailEnvById[trail.id];
                  const commentState = commentsByTrailId[trail.id];
                  const isCommentsOpen = Boolean(commentState?.open);

                  return (
                    <View key={trail.id} style={styles.trailItem}>
                      <View style={styles.trailHeader}>
                        <Text style={styles.trailTitle}>{trail.title}</Text>
                        <Pressable
                          style={[styles.favButton, isFav && styles.favButtonActive]}
                          disabled={isFavBusy}
                          onPress={() => void handleToggleFavorite(trail.id)}
                        >
                          <Text
                            style={[
                              styles.favButtonText,
                              isFav && styles.favButtonTextActive,
                            ]}
                          >
                            <Text style={styles.redHeart}>
                              {isFav ? '♥' : '♡'}
                            </Text>
                          </Text>
                        </Pressable>
                      </View>

                      <Text style={styles.trailMeta}>
                        {trail.difficulty}, {trail.lengthKm} km, {trail.activityType},{' '}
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
                            {envState?.loading ? 'Nalagam...' : 'Vreme in višina'}
                          </Text>
                        </Pressable>

                        <Pressable
                          style={[
                            styles.envButton,
                            isCommentsOpen && styles.commentsToggleActive,
                          ]}
                          onPress={() => void handleToggleCommentsSection(trail.id)}
                        >
                          <Text
                            style={[
                              styles.envButtonText,
                              isCommentsOpen && styles.commentsToggleTextActive,
                            ]}
                          >
                            {isCommentsOpen ? 'Skrij komentarje' : 'Komentarji'}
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

                      {isCommentsOpen && (
                        <View style={styles.commentsBox}>
                          {currentUser ? (
                            <View style={styles.commentForm}>
                              <TextInput
                                style={styles.commentInput}
                                placeholder="Napišite komentar o tej točki..."
                                value={commentState?.draft ?? ''}
                                onChangeText={(text) =>
                                  handleCommentDraftChange(trail.id, text)
                                }
                              />
                              <Pressable
                                style={[
                                  styles.commentSendButton,
                                  commentState?.submitting && styles.buttonDisabled,
                                ]}
                                disabled={Boolean(commentState?.submitting)}
                                onPress={() => void handleAddComment(trail.id)}
                              >
                                <Text style={styles.commentSendButtonText}>
                                  {commentState?.submitting ? 'Pošiljam...' : 'Objavi'}
                                </Text>
                              </Pressable>
                            </View>
                          ) : (
                            <Text style={styles.commentLoginHint}>
                              Za dodajanje komentarjev se prijavite v zavihku Profil.
                            </Text>
                          )}

                          {commentState?.error && (
                            <Text style={styles.envError}>{commentState.error}</Text>
                          )}

                          {commentState?.loading ? (
                            <Text style={styles.emptyText}>
                              Nalagam komentarje...
                            </Text>
                          ) : (commentState?.items.length ?? 0) === 0 ? (
                            <Text style={styles.emptyText}>
                              Ni še nobenega komentarja.
                            </Text>
                          ) : (
                            commentState?.items.map((comment) => {
                              const isOwner =
                                currentUser !== null &&
                                comment.userId === currentUser.id;
                              return (
                                <View key={comment.id} style={styles.commentItem}>
                                  <View style={styles.commentHeader}>
                                    <Text style={styles.commentAuthor}>
                                      {comment.username}
                                    </Text>
                                    {isOwner && (
                                      <Pressable
                                        onPress={() =>
                                          void handleDeleteComment(
                                            trail.id,
                                            comment.id,
                                          )
                                        }
                                      >
                                        <Text style={styles.commentDeleteText}>
                                          Izbriši
                                        </Text>
                                      </Pressable>
                                    )}
                                  </View>
                                  <Text style={styles.commentBody}>
                                    {comment.body}
                                  </Text>
                                </View>
                              );
                            })
                          )}
                        </View>
                      )}

                      <View style={styles.voteRow}>
                        <Pressable
                          style={[
                            styles.voteButton,
                            trail.userVote === 1 && styles.upvoteButtonActive,
                            isVoteBusy && styles.buttonDisabled,
                          ]}
                          disabled={isVoteBusy}
                          onPress={() => void handleVoteTrail(trail.id, 1)}
                        >
                          <Text
                            style={[
                              styles.voteButtonText,
                              trail.userVote === 1 && styles.voteButtonTextActive,
                            ]}
                          >
                            ▲ Upvote ({trail.upvotesCount})
                          </Text>
                        </Pressable>

                        <Pressable
                          style={[
                            styles.voteButton,
                            trail.userVote === -1 && styles.downvoteButtonActive,
                            isVoteBusy && styles.buttonDisabled,
                          ]}
                          disabled={isVoteBusy}
                          onPress={() => void handleVoteTrail(trail.id, -1)}
                        >
                          <Text
                            style={[
                              styles.voteButtonText,
                              trail.userVote === -1 && styles.voteButtonTextActive,
                            ]}
                          >
                            ▼ Downvote ({trail.downvotesCount})
                          </Text>
                        </Pressable>
                      </View>

                      <Text style={styles.trailAuthor}>
                        dodal {trail.addedByUsername}
                      </Text>
                    </View>
                  );
                })
              )}
            </View>
          </>
        ) : (
          <>
            {!currentUser ? (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Račun</Text>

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
                  value={username ?? ''}
                  onChangeText={setUsername}
                />

                <TextInput
                  style={styles.input}
                  placeholder="Geslo"
                  secureTextEntry
                  value={password ?? ''}
                  onChangeText={setPassword}
                />

                <Pressable
                  style={[styles.primaryButton, isSubmitting && styles.buttonDisabled]}
                  disabled={isSubmitting}
                  onPress={() => void handleAuthSubmit()}
                >
                  <Text style={styles.primaryButtonText}>
                    {isSubmitting
                      ? 'Pošiljam...'
                      : authMode === 'register'
                        ? 'Ustvari račun'
                        : 'Prijavi se'}
                  </Text>
                </Pressable>

                {authMessage.length > 0 && (
                  <Text style={styles.authMessage}>{authMessage}</Text>
                )}
              </View>
            ) : (
              <>
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Profilna slika</Text>

                  <View style={styles.avatarSection}>
                    {draftAvatarUri ? (
                      <Image
                        source={{ uri: draftAvatarUri }}
                        style={styles.avatarImage}
                      />
                    ) : (
                      <View style={styles.avatarPlaceholder}>
                        <Text style={styles.avatarPlaceholderText}>
                          {currentUser.username.slice(0, 2).toUpperCase()}
                        </Text>
                      </View>
                    )}

                    <View style={styles.avatarButtons}>
                      <Pressable
                        style={styles.secondaryButtonCompact}
                        onPress={() => void handlePickAvatar()}
                      >
                        <Text style={styles.secondaryButtonText}>
                          {draftAvatarUri ? 'Zamenjaj sliko' : 'Naloži sliko'}
                        </Text>
                      </Pressable>

                      {draftAvatarUri && (
                        <Pressable
                          style={styles.removeAvatarButton}
                          onPress={() => {
                            setDraftAvatarUri(null);
                            setProfileMessage(
                              'Slika odstranjena iz osnutka. Kliknite "Shrani profil".',
                            );
                          }}
                        >
                          <Text style={styles.removeAvatarText}>Odstrani sliko</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>

                  <Text style={styles.sectionTitle}>About me</Text>
                  <TextInput
                    style={[styles.input, styles.aboutInput]}
                    placeholder="Napišite nekaj o sebi, najljubših poteh ali opremi..."
                    multiline
                    numberOfLines={4}
                    maxLength={400}
                    value={draftAboutMe ?? ''}
                    onChangeText={setDraftAboutMe}
                    textAlignVertical="top"
                  />
                  <Text style={styles.charCounter}>
                    {(draftAboutMe ?? '').length}/400
                  </Text>

                  <Pressable
                    style={[
                      styles.primaryButton,
                      isSavingProfile && styles.buttonDisabled,
                    ]}
                    disabled={isSavingProfile}
                    onPress={() => void handleSaveProfile()}
                  >
                    <Text style={styles.primaryButtonText}>
                      {isSavingProfile ? 'Shranjujem...' : 'Shrani profil'}
                    </Text>
                  </Pressable>

                  {profileMessage.length > 0 && (
                    <Text style={styles.authMessage}>{profileMessage}</Text>
                  )}
                </View>

                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Nastavitve računa</Text>
                  <Text style={styles.loggedInText}>
                    Prijavljeni kot: {currentUser.username} (ID: {currentUser.id})
                  </Text>

                  <Text style={styles.subSectionTitle}>Spremeni geslo</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Trenutno geslo"
                    secureTextEntry
                    value={currentPasswordInput}
                    onChangeText={setCurrentPasswordInput}
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="Novo geslo (vsaj 4 znaki)"
                    secureTextEntry
                    value={newPasswordInput}
                    onChangeText={setNewPasswordInput}
                  />
                  <Pressable
                    style={[
                      styles.secondaryButton,
                      isChangingPassword && styles.buttonDisabled,
                    ]}
                    disabled={isChangingPassword}
                    onPress={() => void handleChangePassword()}
                  >
                    <Text style={styles.secondaryButtonText}>
                      {isChangingPassword ? 'Shranjujem geslo...' : 'Spremeni geslo'}
                    </Text>
                  </Pressable>
                  {passwordChangeMessage.length > 0 && (
                    <Text style={styles.authMessage}>{passwordChangeMessage}</Text>
                  )}

                  <Pressable style={styles.secondaryButton} onPress={handleLogout}>
                    <Text style={styles.secondaryButtonText}>Odjavi se</Text>
                  </Pressable>

                  {!showDeletePrompt ? (
                    <Pressable
                      style={styles.deleteTriggerButton}
                      onPress={() => {
                        setShowDeletePrompt(true);
                        setDeleteConfirmInput('');
                        setDeleteMessage('');
                      }}
                    >
                      <Text style={styles.deleteTriggerButtonText}>
                        Izbriši račun
                      </Text>
                    </Pressable>
                  ) : (
                    <View style={styles.deleteBox}>
                      <Text style={styles.deleteWarningText}>
                        Brisanje je trajno in bo odstranilo račun ter priljubljene
                        točke. Za potrditev vpišite &quot;izbriši&quot;.
                      </Text>

                      <TextInput
                        style={styles.input}
                        placeholder='Vpišite "izbriši"'
                        autoCapitalize="none"
                        value={deleteConfirmInput}
                        onChangeText={(text) => {
                          setDeleteConfirmInput(text);
                          if (deleteMessage.length > 0) {
                            setDeleteMessage('');
                          }
                        }}
                      />

                      <View style={styles.deleteActionsRow}>
                        <Pressable
                          style={styles.deleteCancelButton}
                          disabled={isDeletingAccount}
                          onPress={() => {
                            setShowDeletePrompt(false);
                            setDeleteConfirmInput('');
                            setDeleteMessage('');
                          }}
                        >
                          <Text style={styles.secondaryButtonText}>Prekliči</Text>
                        </Pressable>

                        <Pressable
                          style={[
                            styles.deleteConfirmButton,
                            (!isDeleteKeywordMatched || isDeletingAccount) &&
                              styles.buttonDisabled,
                          ]}
                          disabled={!isDeleteKeywordMatched || isDeletingAccount}
                          onPress={() => void handleConfirmDeleteAccount()}
                        >
                          <Text style={styles.deleteConfirmButtonText}>
                            {isDeletingAccount ? 'Brišem...' : 'Potrdi brisanje'}
                          </Text>
                        </Pressable>
                      </View>

                      {deleteMessage.length > 0 && (
                        <Text style={styles.envError}>{deleteMessage}</Text>
                      )}
                    </View>
                  )}
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>

      <View
        style={[
          styles.taskbar,
          { paddingBottom: bottomInset },
        ]}
      >
        <Pressable
          style={[styles.tabButton, activeTab === 'home' && styles.tabButtonActive]}
          onPress={() => setActiveTab('home')}
        >
          <Text
            style={[styles.tabLabel, activeTab === 'home' && styles.tabLabelActive]}
          >
            Domov
          </Text>
        </Pressable>

        <Pressable
          style={[styles.tabButton, activeTab === 'profile' && styles.tabButtonActive]}
          onPress={() => setActiveTab('profile')}
        >
          <Text
            style={[
              styles.tabLabel,
              activeTab === 'profile' && styles.tabLabelActive,
            ]}
          >
            Profil
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SkritiKotickiApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#f4f7f5',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingBottom: 28,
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
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
  },
  sectionTitleNoMargin: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
  },
  subSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1f2937',
    marginTop: 14,
    marginBottom: 8,
  },
  toggleFormButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#1b4332',
  },
  toggleFormButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  addTrailForm: {
    marginTop: 14,
  },
  authorHint: {
    fontSize: 13,
    color: '#2d6a4f',
    fontWeight: '600',
    marginBottom: 10,
  },
  rowInputs: {
    flexDirection: 'row',
    gap: 10,
  },
  halfInputWrap: {
    flex: 1,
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
  aboutInput: {
    minHeight: 84,
    marginBottom: 10,
  },
  charCounter: {
    fontSize: 12,
    color: '#6b7280',
    textAlign: 'right',
    marginBottom: 12,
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
  secondaryButtonCompact: {
    backgroundColor: '#e2e8f0',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: '#0f172a',
    fontSize: 14,
    fontWeight: '600',
  },
  deleteTriggerButton: {
    marginTop: 10,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fecaca',
    backgroundColor: '#fef2f2',
    alignItems: 'center',
  },
  deleteTriggerButtonText: {
    color: '#b91c1c',
    fontSize: 14,
    fontWeight: '700',
  },
  deleteBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fca5a5',
    backgroundColor: '#fef2f2',
  },
  deleteWarningText: {
    fontSize: 13,
    color: '#991b1b',
    marginBottom: 10,
  },
  deleteActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  deleteCancelButton: {
    flex: 1,
    backgroundColor: '#e2e8f0',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  deleteConfirmButton: {
    flex: 1,
    backgroundColor: '#b91c1c',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  deleteConfirmButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  removeAvatarButton: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fecaca',
    backgroundColor: '#fef2f2',
    alignItems: 'center',
    marginTop: 8,
  },
  removeAvatarText: {
    color: '#b91c1c',
    fontSize: 13,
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
  avatarSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 20,
  },
  avatarImage: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
    borderColor: '#2d6a4f',
    backgroundColor: '#e2e8f0',
  },
  avatarPlaceholder: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#1b4332',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPlaceholderText: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '700',
  },
  avatarButtons: {
    flex: 1,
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
  redHeart: {
    color: '#dc2626',
    fontWeight: '700',
  },
  trailItem: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f0',
  },
  trailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  trailTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  favButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  favButtonActive: {
    backgroundColor: '#fee2e2',
    borderColor: '#dc2626',
  },
  favButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  favButtonTextActive: {
    color: '#991b1b',
  },
  trailMeta: {
    fontSize: 13,
    color: '#4b5563',
    marginTop: 4,
  },
  trailDescription: {
    fontSize: 13,
    color: '#374151',
    marginTop: 6,
  },
  trailAuthor: {
    fontSize: 12,
    fontWeight: '600',
    color: '#2d6a4f',
    marginTop: 8,
  },
  voteRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  voteButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  upvoteButtonActive: {
    backgroundColor: '#dcfce7',
    borderColor: '#16a34a',
  },
  downvoteButtonActive: {
    backgroundColor: '#fee2e2',
    borderColor: '#dc2626',
  },
  voteButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  voteButtonTextActive: {
    color: '#111827',
    fontWeight: '700',
  },
  envActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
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
  commentsToggleActive: {
    backgroundColor: '#1b4332',
    borderColor: '#1b4332',
  },
  envButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1b4332',
  },
  commentsToggleTextActive: {
    color: '#ffffff',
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
  commentsBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  commentForm: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  commentInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    color: '#111827',
    backgroundColor: '#ffffff',
  },
  commentSendButton: {
    backgroundColor: '#2d6a4f',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  commentSendButtonText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  commentLoginHint: {
    fontSize: 12,
    color: '#475569',
    marginBottom: 8,
  },
  commentItem: {
    paddingVertical: 7,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  commentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  commentAuthor: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1b4332',
  },
  commentDeleteText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#b91c1c',
  },
  commentBody: {
    fontSize: 13,
    color: '#1f2937',
    marginTop: 2,
  },
  emptyText: {
    fontSize: 14,
    color: '#6b7280',
  },
  taskbar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#cbd5e1',
    backgroundColor: '#ffffff',
    paddingTop: 8,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabButtonActive: {
    borderTopWidth: 2,
    borderTopColor: '#1b4332',
  },
  tabLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
  },
  tabLabelActive: {
    color: '#1b4332',
    fontWeight: '700',
  },
});