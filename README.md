# Projektni dokument: Izletniške točke

* **Naziv projekta:** Izletniške točke
* **GitHub repozitorij:** `Skriti-koticki` *(potrditev: repozitorij `Skriti-koticki` je uradni repozitorij tega projekta, kjer se vodi razvoj, razveje in GitHub Actions CI)*
* **Ciljna platforma:** Samo **Android** (med razvojem se uporablja Expo Go, za oddajo/oceno O4 pa se izvede samostojna gradnja za Android — APK/AAB prek EAS Build ali lokalnega Android gradnika)

---

## 1. Funkcionalne in nefunkcionalne zahteve

### 1.1 Lokalna prijava in registracija (`Login` / `Register`)
* Ustvarjanje lokalnega uporabniškega računa, prijava in odjava.
* Stroga ločitev uporabniških podatkov v lokalni bazi (vsak uporabnik vidi in ureja le svoje priljubljene točke in seje).
* **Varnost gesel:** Gesla se **nikoli** ne shranjujejo v čistem besedilu. Ob registraciji se generira naključni `salt`, geslo pa se pretvori v kriptografsko zgoščeno vrednost (npr. SHA-256 / PBKDF2 prek `expo-crypto`).

### 1.2 Pregled izletniških točk
* Seznam izletniških točk (`FlatList`) z naslovom, fotografijo, kratkim in podrobnim opisom poti, dolžino (km), predvidenim časom hoje/vožnje in zahtevnostjo (`lahka`, `srednja`, `težka`).

### 1.3 Iskanje in filtriranje
* Iskanje po ključnih besedah (naslov, lokacija/opis).
* Filtriranje po **zahtevnosti** (`lahka`, `srednja`, `težka`), **trajanju** in **vrsti aktivnosti** (`sprehod`, `pohod`, `kolesarjenje`).

### 1.4 Interaktivni zemljevid (GPS)
* Prikaz trenutne lokacije uporabnika in izletniških točk z označevalci (`react-native-maps`).
* Zagon zunanje navigacije do izhodišča (npr. odpiranje Google Maps / geo namere).

### 1.5 Zunanja API-ja, predpomnjenje v bazi in delovanje brez interneta
Za doseganje ravni ocene 5 aplikacija uporablja **dva zunanja API-ja**, oba pa imata **predpomnjenje v lokalni bazi SQLite**, **obravnavo napak** in **podporo delovanju brez interneta**:

1. **Open-Meteo API (trenutno vreme):** Pridobivanje temperature, hitrosti vetra in vremenskega stanja prek HTTP `GET` in obdelave JSON. Podatki se shranijo v predpomnilnik v SQLite skupaj s časovnim žigom (`fetched_at`).
2. **Drugi zunanji API (npr. Overpass API / Open-Elevation / Nominatim):** Pridobivanje dodatnih podatkov o točki/okolici (npr. nadmorska višina iz Open-Elevation API ali bližnje naravne/pohodne točke iz Overpass API) prek HTTP `GET` in JSON, prav tako s shranjevanjem v SQLite predpomnilnik.

**Obravnava napak in offline način:**
* Pri napakah omrežja, časovnih omejitvah (`timeout`) ali napakah HTTP statusa (`4xx`/`5xx`) aplikacija ne pade (`no crash`).
* Prikaz uporabniku prijaznega sporočila o stanju povezave/podatkov in samodejni preklop na zadnje shranjene podatke iz SQLite baze (vključno z oznako, kdaj so bili podatki nazadnje osveženi).
* Če podatki v predpomnilniku še ne obstajajo in ni povezave, se vremenski/zunanji blok varno skrije ali prikaže nadomestno stanje brez sesutja.

### 1.6 Seznam priljubljenih
* Dodajanje in odstranjevanje izletov med priljubljene (ikona srca) za prijavljenega uporabnika, shranjeno v lokalno bazo SQLite.

### 1.7 UI/UX in ciljna platforma (Android)
* Minimalističen vmesnik z visokim kontrastom in naravno zeleno-belo barvno paleto, prilagojen berljivosti na prostem/soncu.
* Ciljna platforma: **Android** (preverjeno z dejanskim buildom za Android — zahteva O4).

---

## 2. Podatkovna arhitektura (SQLite) in `ARCHITECTURE.md`

Namesto `AsyncStorage` (ki ni relacijska baza podatkov) se za trajno shranjevanje uporablja **SQLite** (`expo-sqlite`) z najmanj **tremi povezanimi tabelami** (s tujimi ključi `FOREIGN KEY` in vklopljenim `PRAGMA foreign_keys = ON`):

| Tabela | Namen | Ključni stolpci in relacije |
| :--- | :--- | :--- |
| `users` | Lokalni uporabniški računi | `id` (PK), `username` (UNIQUE), `password_hash`, `password_salt`, `created_at` |
| `trails` | Izletniške točke | `id` (PK), `title`, `description`, `image_uri`, `length_km`, `duration_min`, `difficulty`, `activity_type`, `latitude`, `longitude` |
| `favorites` | Priljubljene točke po uporabniku | `id` (PK), `user_id` (FK -> `users.id`), `trail_id` (FK -> `trails.id`), `created_at`, `UNIQUE(user_id, trail_id)` |
| `external_cache` | Predpomnilnik zunanjih API-jev (vreme + 2. API) | `id` (PK), `trail_id` (FK -> `trails.id`), `provider` (`'open-meteo'` \| `'elevation'`), `payload_json`, `fetched_at` |

V korenu repozitorija `Skriti-koticki` bo datoteka **`ARCHITECTURE.md`**, ki opisuje:
* strukturo map in modulov (`src/db`, `src/api`, `src/screens`, `src/components`, `src/utils`),
* ER/relacijski model SQLite tabel in potek podatkov (`UI -> Service/Repository -> SQLite / External API`),
* strategijo predpomnjenja, obravnave napak in delovanja brez povezave,
* postopek gradnje za Android (O4).

---

## 3. Git in GitHub

* **Repozitorij:** `https://github.com/<uporabnisko-ime>/Skriti-koticki` (projekt: *Izletniške točke*).
* **Potek dela z vejami (branching):** razvoj novih funkcij poteka v ločenih vejah (`feat/...`, `fix/...`), spremembe se združujejo v glavno vejo (`main`) prek Pull Requestov (ali pregledanih commitov).
* **Commit sporočila:** jasna in smiselna (npr. `feat(db): add sqlite schema with users, trails, favorites and cache`, `fix(api): handle offline fallback for open-meteo`).
* **GitHub Actions (CI):** avtomatski workflow (`.github/workflows/ci.yml`), ki ob vsakem `push` in `pull_request` na `main` izvede:
  1. namestitev odvisnosti (`npm ci`),
  2. statično analizo in formatiranje (`npm run lint`, `npm run format:check`),
  3. avtomatske teste (`npm test`).

---

## 4. Testiranje

* **Enotni testi (Jest):** testiranje poslovne logike, filtriranja in iskanja po točkah, zgoščevanja gesel (`hashPassword` / `verifyPassword`), obdelave JSON odzivov obeh API-jev ter logike padca v predpomnilnik ob napaki omrežja.
* **Komponentni ali E2E testi:**
  * komponentni testi z **React Native Testing Library** (npr. prikaz seznama točk, filtriranje po zahtevnosti, preklop priljubljenega izleta, prikaz nadomestnega sporočila ob napaki API-ja) **in/ali**
  * E2E test (npr. **Maestro** ali **Detox**) za ključne uporabniške poti (registracija/prijava, iskanje/filtriranje, dodajanje med priljubljene).

---

## 5. Slog kode (`ESLint` in `Prettier`)

* **ESLint:** konfiguriran za TypeScript / React Native in Expo (pravila za neuporabljene spremenljivke, hooks, kakovost kode, brez `console.log` v produkcijski kodi).
* **Prettier:** enotno oblikovanje kode (enojni narekovaji, podpičja, zamiki, širina vrstice).
* Skripte v `package.json`:
  * `"lint": "eslint ."`
  * `"format": "prettier --write ."`
  * `"format:check": "prettier --check ."`

---

## 6. Prompt sistemi in preverjanje izhoda AI

### 6.1 Načela promptanja pri razvoju
1. **Določanje vloge:** AI nastopa kot izkušen razvijalec za React Native, TypeScript, Expo (Android) in SQLite.
2. **Verižno spraševanje (po fazah):**
   * *Faza 1:* SQLite shema (4 povezane tabele), varno zgoščevanje gesel, začetni podatki (seed) in `ARCHITECTURE.md`.
   * *Faza 2:* Avtentikacija (Login/Register) in ločitev uporabniških podatkov.
   * *Faza 3:* Seznam točk (`FlatList`), iskanje, filtriranje in priljubljene.
   * *Faza 4:* Zemljevid (`react-native-maps`), zunanja API-ja (Open-Meteo + drugi API) in SQLite predpomnilnik.
   * *Faza 5:* Obravnava napak in offline način.
   * *Faza 6:* Testi (Jest + komponentni/E2E), ESLint, Prettier in GitHub Actions CI.
3. **Natančne tehnične zahteve:** Expo, ciljna platforma Android, `expo-sqlite`, `expo-crypto`, `react-native-maps`, dva zunanja API-ja s predpomnilnikom v bazi.
4. **Jasni gradniki in dizajn:** `FlatList`, filtri, ikona srca, minimalističen videz, visok kontrast, naravna zeleno-bela barvna shema za dobro berljivost na soncu.
5. **Delovanje brez interneta:** branje iz SQLite in varna obravnava napak brez sesutja.
6. **Ciljno odpravljanje napak:** ob napaki se prilepi natančno sporočilo napake (iz Expo Go, Metro bundlerja, Gradle/Android builda ali Jest/ESLint) ter zahteva razlaga vzroka in minimalen, ciljni popravek.

### 6.2 Konkreten primer prompta
> »Deluj kot senior razvijalec za React Native, TypeScript in Expo (ciljna platforma: samo Android). V fazi 1 za projekt 'Izletniške točke' napiši modul za lokalno bazo z `expo-sqlite` in `expo-crypto`. Ustvari tabele `users`, `trails`, `favorites` in `external_cache` s tujimi ključi (`PRAGMA foreign_keys = ON`). Pri registraciji generiraj naključni `salt` in izračunaj SHA-256 zgoščeno vrednost gesla (brez shranjevanja gesel v čistem besedilu). Dodaj še funkcijo za branje in shranjevanje predpomnjenih odgovorov zunanjih API-jev (`open-meteo` in `elevation`) s časovnim žigom. Uporabljaj stroge tipe TypeScript, čisto kodo skladno z ESLint/Prettier in razloži robne primere.«

### 6.3 Kako preverim izhod AI (verifikacija)
Preden kodo sprejmem in commitam v repozitorij `Skriti-koticki`, izvede se naslednje preverjanje:
1. **Varnost in podatkovni model:** preverim, da gesla nikjer niso shranjena v čistem besedilu, da obstajajo vsaj 3 povezane tabele s tujimi ključi in da so uporabniški podatki v `favorites` vezani na `user_id`.
2. **Omrežje, predpomnilnik in napake:** preverim, da oba zunanja API-ja uporabljata `try/catch`, časovno omejitev (`timeout`), shranjujeta podatke v SQLite in ob napaki vrnejo predpomnjene podatke ali varno nadomestno stanje brez padca aplikacije.
3. **Statična analiza in testi:** zaženem `npm run lint`, `npm run format:check` in `npm test` (vključno s komponentnim/E2E testom) ter potrdim, da ni opozoril ali napak.
4. **Android build in delovanje:** preverim aplikacijo v Expo Go in izvedem gradnjo za Android (zahteva O4) ter ročno preizkusim uporabo z vključenim in izključenim internetom (letalski način).