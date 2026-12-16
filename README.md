# Projektni dokument: Izletniške točke

- **Projekt:** Izletniške točke
- **GitHub repozitorij:** `Skriti-koticki`
- **Ciljna platforma:** Samo **Android** (Expo Go / razvojni gradnik za razvoj, končni APK/AAB build za oddajo O4)

---

## 1. Glavne funkcionalnosti in zahteve

- **Lokalna prijava, registracija in upravljanje seje:**
  - Ustvarjanje računa, prijava, odjava, menjava gesla ter trajno brisanje računa (s potrditvijo `izbriši`) za vsakega uporabnika posebej.
  - Ob odjavi ali brisanju računa se aktivna seja in občutljivi vnosi v vmesniku (`App.tsx` / `authService.ts`) takoj ponastavijo.
  - Vsak uporabnik ima svoj profil (opis `About me` in profilna slika prek `expo-image-picker`) ter vidi izključno svoje priljubljene točke.
  - **Varnost gesel in šifriranje na napravi:** Gesel ne hranim v čistem besedilu — ob registraciji ali menjavi gesla se ustvari naključna sol (`passwordSalt`), geslo pa se zgošči z iterativnim `SHA-256` (10.000 krogov prek `expo-crypto` v `passwordCrypto.ts`). Občutljivi podatki uporabnika se shranjujejo šifrirano v `encrypted_payload` s 256-bitnim ključem v `expo-secure-store` (`THIS_DEVICE_ONLY`) in preverjanjem integritete (`tagHex`).
- **Pregled in dodajanje izletniških točk:**
  - Seznam točk z naslovom, sliko, opisom poti, dolžino (km), časom hoje/vožnje, zahtevnostjo (`lahka`, `srednja`, `težka`), aktivnostjo (`sprehod`, `pohod`, `kolesarjenje`) ter avtorjem vnosa (`added_by_username`).
  - Prijavljeni uporabniki lahko dodajajo nove točke neposredno v lokalno bazo.
- **Glasovanje in komentarji:**
  - `Upvote` / `downvote` točk za prijavljene uporabnike ter dodajanje in brisanje lastnih komentarjev na posamezni točki.
- **Iskanje in filtriranje:**
  - Filtriranje po zahtevnosti, vrsti aktivnosti in priljubljenih točkah (`Samo Priljubljene`).
- **Interaktivni zemljevid (GPS):**
  - Prikaz moje lokacije in označevalcev izletniških točk (`react-native-maps`).
  - Gumb za zagon navigacije do izhodišča v Google Maps.
- **Priljubljene točke:**
  - Shranjevanje in odstranjevanje izletov med priljubljene (ikona srca) v lokalno bazo za prijavljenega uporabnika.
- **UI/UX:**
  - Minimalističen videz z visokim kontrastom in naravno zeleno-belo barvno shemo, da je zaslon dobro berljiv tudi na močnem soncu.

---

## 2. Zunanja API-ja, predpomnjenje in offline delovanje

Aplikacija uporablja **dva zunanja API-ja** (HTTP `GET` + JSON), oba pa shranjujeta podatke v lokalno bazo SQLite:

1. **Open-Meteo API:** Pridobivanje trenutne temperature, vetra in vremena za izbrano točko.
2. **Open-Elevation API (ali Overpass API):** Pridobivanje nadmorske višine izhodišča oziroma bližnjih naravnih znamenitosti.

**Kako deluje brez interneta in ob napakah:**
- Vsak uspešen odgovor iz API-ja se shrani v SQLite predpomnilnik (`external_cache`) skupaj s časom osvežitve.
- Če ni interneta, poteče čas (`timeout`) ali strežnik vrne napako, se aplikacija **ne sesuje**.
- Samodejno prikaže zadnje shranjene podatke iz lokalne baze (z oznako, kdaj so bili osveženi — `cache` / `stale-cache`), če predpomnilnika še ni, pa vremenski blok varno skrije in prikaže obvestilo.

---

## 3. Lokalna baza (SQLite) in `ARCHITECTURE.md`

Namesto `AsyncStorage` uporabljam **SQLite** (`expo-sqlite`) s povezanimi tabelami (vklopljeni tuji ključi `FOREIGN KEY` / `PRAGMA foreign_keys = ON`):

- **`users`:** šifrirani uporabniški računi (`id`, `username_lookup` za iskanje po zgoščenem uporabniškem imenu, `encrypted_payload` s šifriranim JSON zapisom uporabniškega imena, zgoščenega gesla, soli, `avatarUri`, `aboutMe` in `createdAt`, ter `created_at`). Ob starejši shemi `ensureUsersEncryptionSchema` posodobi strukturo tabel.
- **`trails`:** podatki o izletniških točkah (`id`, `title`, `description`, `image_uri`, `length_km`, `duration_min`, `difficulty`, `activity_type`, `latitude`, `longitude`, `added_by_username`).
- **`favorites`:** povezava med uporabnikom in priljubljenimi točkami (`id`, `user_id` -> `users`, `trail_id` -> `trails`).
- **`trail_votes`:** glasovi uporabnikov za točke (`id`, `user_id` -> `users`, `trail_id` -> `trails`, `vote_value` `-1` ali `1`).
- **`trail_comments`:** komentarji uporabnikov na točkah (`id`, `trail_id` -> `trails`, `user_id` -> `users`, `body`, `created_at`).
- **`external_cache`:** shranjeni odgovori obeh zunanjih API-jev za offline uporabo (`id`, `trail_id` -> `trails`, `provider`, `payload_json`, `fetched_at`).

V korenu repozitorija bo tudi datoteka **`ARCHITECTURE.md`**, kjer so na kratko opisane mape projekta, povezave med tabelami, logika predpomnjenja in postopek gradnje za Android.

---

## 4. Git, GitHub in CI

- **Repozitorij:** `Skriti-koticki` na GitHubu.
- **Delo z vejami:** Nove funkcionalnosti razvijam na ločenih vejah (`feat/...`, `fix/...`) in jih združujem v `main` z jasnimi commit sporočili.
- **GitHub Actions (CI):** Ob vsakem `push` in `pull_request` se samodejno zaženejo preverjanje sloga kode (`lint`, `format:check`) in vsi testi (`npm test`).

---

## 5. Testiranje in slog kode

- **Testi (Jest + React Native Testing Library):**
  - Enotni testi za iterativno zgoščevanje gesel, šifriranje/dešifriranje zapisov (`encrypted_payload`), preverjanje integritete (`tagHex`) ob posegu v podatke, filtriranje točk, obdelavo JSON podatkov iz API-jev in padec na predpomnilnik ob napaki.
  - Komponentni testi za prikaz seznama točk, delovanje filtrov, upravljanje seje in dodajanje med priljubljene.
- **Slog kode (`ESLint` + `Prettier` / `expo lint` / `tsc`):**
  - Konfigurirana pravila za čist TypeScript/React Native zapis in enotno oblikovanje kode (`npx jest`, `npx tsc --noEmit`, `npx expo lint`).

---

## 6. Uporaba AI (Prompting) in preverjanje kode

### Moj pristop k promptanju
- **Vloga in kontekst:** AI vedno usmerim v vlogo razvijalca za React Native, TypeScript in Expo (samo Android).
- **Po korakih:** Razvoj razdelim na manjše faze (1. SQLite baza in gesla -> 2. prijava -> 3. seznam in filtri -> 4. zemljevid in API-ja -> 5. offline/napake -> 6. testi in CI).
- **Odpravljanje napak:** Ko se pojavi napaka, prilepim točen izpis iz konzole ali Expo Go in zahtevam razlago vzroka ter popravek.

### Primer konkretnega prompta
> »Deluj kot razvijalec za React Native, TypeScript in Expo (ciljna platforma: samo Android). Napiši modul za SQLite (`expo-sqlite`) s tabelami `users`, `trails`, `favorites` in `external_cache` z vklopljenimi tujimi ključi. Pri registraciji uporabi `expo-crypto` za generiranje `salt`-a in SHA-256 zgostitve gesla, da gesla nikoli niso v čistem besedilu. Dodaj še funkcije za shranjevanje in branje predpomnjenih JSON odgovorov za Open-Meteo in Open-Elevation API s časovnim žigom.«

### Kako preverim AI kodo, preden jo shranim
- **Varnost in baza:** Preverim, da se gesla res ne shranjujejo v navadnem besedilu, da so občutljivi zapisi šifrirani z `SecureStore` ključem in `tagHex`, ter da so tabele pravilno povezane.
- **Offline preizkus:** Vklopim letalski način na telefonu/emulatorju in preverim, ali aplikacija deluje brez sesutja in pravilno bere iz SQLite predpomnilnika.
- **Testi in lint:** Zaženem `npx jest`, `npx tsc --noEmit` in `npx expo lint`, da potrdim, da ni napak.
- **Android build:** Na koncu izvedem dejanski build za Android in preverim delovanje na napravi.
