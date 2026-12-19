# Movie Log — Plan

A private app for logging the movies I watch, built the same way as Reading Log. A web app installed on
an iPhone from Safari (and used on a computer), keeping everything on the device and syncing through a
private GitHub repository. No server, no account, no ads. Interface in English; titles and names in any
script (English, Japanese, Russian…).

Status: **phase 1 (Foundation) built.** Phase 2 is planned below, waiting for a go-ahead.

---

## 1. Decisions

| Topic | Decision |
|---|---|
| Hosting | GitHub Pages from `movie-app` (code only), built and published by GitHub Actions |
| Data | IndexedDB on each device (Dexie, database `movie-app`) + `library.json` in the private `movie-data` repo |
| Stack | TypeScript, Svelte 5 with runes, Vite (no SvelteKit), Dexie 4, vite-plugin-pwa, marked + DOMPurify, fflate, SVG charts |
| Routing | Address hash (`#/library`, `#/movie/<id>`), so refreshing works on GitHub Pages |
| Paths | Relative (`base: './'`), so the app works at `https://<user>.github.io/movie-app/` |
| Ratings | Half stars, 0.5 to 5. The movie's rating is my opinion now; a viewing's rating is what I thought that day |
| Status | Worked out, never stored: Watched (a finished viewing), Stopped (only stopped viewings), On the watchlist (`watchlistAt` set) |
| Movie details | TMDB, with my own free key (API Read Access Token, sent as a Bearer token; the short v3 key also works) |
| Look | Dark mode on an iPhone first; a calm plum-slate palette like Reading Log's; text contrast ≥ 4.5:1 in both themes |
| Later | TV shows, a Year in Movies picture, where to watch, release reminders, a poster maker |

## 2. Where the data lives

```
movie-data/ (private)
  library.json                 every record, one array per kind (sorted keys, 2-space indents)
  posters/<movie id>-<stamp>.webp   only pictures I add (resized on the device)
```

- **Device first.** Every change is saved on the device at once; sync copies it to GitHub afterwards.
- **One way to write:** `library.put(collection, records)` stamps `updatedAt`, saves to IndexedDB, tells
  other open tabs and tells sync. Screens read the store's copy in memory.
- **Nothing is removed outright:** a deleted record stays as `deleted: true`, so the deletion reaches other devices.
- **Device-only values** (`meta` table, never synced): sync settings with the GitHub token, last sync time,
  whether changes are waiting, poster deletions to do, screen choices.
- **Pictures added on the device** (`posterFiles` table): path, image, and whether it still has to be uploaded.
  Replaced pictures are removed from the repository on a later sync.
- **TMDB posters** are stored as TMDB's image path (`/abc.jpg`), shown from `image.tmdb.org`; the service
  worker keeps the ones seen (up to 3,000, a year) for offline use.
- **Upgrades:** each new table is a new Dexie version; old records are brought up to date on load and when a
  copy comes in, by steps that are safe to run twice and never drop a field the app doesn't know.
- **Backup:** Settings → Download backup (the same format as `library.json`) and Import backup (shows what's
  in the file and what would change, then merges: newer wins). Movies and viewings also export as CSV.

## 3. Sync

1. Download `library.json` with GitHub's contents API, keeping its `sha` (files over 1 MB: fetched again raw).
2. Merge with the device's copy record by record: the newest `updatedAt` wins, deletion markers included.
   (On an exact tie, a deletion wins, then the larger content, so every device picks the same one.)
3. Save the merged result on the device.
4. Upload only if something changed, sending the `sha`. GitHub answering 409 (another device saved first):
   start again, up to 3 times.

- **When:** on opening the app; on coming back to it; 3 seconds after the last change; at once when the app
  goes to the background with changes waiting; when the device comes back online; from Sync now.
  Connection trouble or GitHub being busy: tries again by itself after 30 s, 1 min, 2 min… up to 5 min.
- **Versions:** `library.json` has `"schema": 1`. It goes up whenever a kind of record is added or changed.
  An older app that meets a newer file says "This library was saved by a newer version of the app", keeps
  its data, uploads nothing, and updates itself.
- **Status** in the top bar (side menu on a computer): Synced, Changes waiting, Syncing…, Offline, Can't sync,
  Sync off. Settings → Sync says what went wrong and what to do, in plain words.
- **Waiting for newer data:** a screen that could overwrite newer changes from another device (Settings'
  preferences now; editing screens later) waits for the first sync to finish, or 6 seconds at most.
- **Access:** a fine-grained token limited to `movie-data`, *Contents: Read and write*, pasted once per device.
  It stays in that device's database and is sent only to `api.github.com`.

## 4. Data model

Nine kinds of record, each a table on the device and an array in `library.json`. Records point to each other
by id. Every record has `id`, `createdAt`, `updatedAt` and, once deleted, `deleted`. Field by field in
`src/lib/types.ts`.

| Collection | One record is | Fields |
|---|---|---|
| `movies` | A movie I watched or want to | title, originalTitle, titleReading, year, releaseDate, runtimeMinutes, directorIds, writerIds, cast (`{personId, character}`, first 10), genreIds, tagIds, countries, languages, originalLanguage, overview, posterUrl, backdropUrl, collectionId, collectionNumber, tmdbId, imdbId, letterboxdUrl, watchlistAt, rating, review, reviewSpoiler, favorite, notes, pinnedAt |
| `viewings` | One time I watched (or started) a movie | movieId, date, place, service, venue, with, format, rating, note, stoppedAtMinutes |
| `people` | A director, actor or writer | name, altNames, tmdbId, photoUrl, note |
| `collections` | A franchise | name, tmdbCollectionId, totalCount, notes |
| `genres`, `tags` | A name to sort by | name |
| `lists` | One of my lists | name, description, entries (`{movieId, note}`), ranked |
| `goals` | One year's target (id `goal-<year>`) | year, movies, hours |
| `settings` | Preferences (one record, id `settings`) | theme, tmdbKey, region, place, weekStart, homeSections |

- Rewatches are worked out from earlier finished viewings of the same movie; undated old viewings count as the earliest.
- A stopped viewing counts only the minutes watched; runtime is what hours-watched use.
- Records made from TMDB (people, genres, collections) will get ids from TMDB's (`tmdb-person-123`), so two
  devices adding the same person never make two records.

## 5. Build phases

1. ✅ **Foundation** (Dec 19, 2026)
   - Project (Vite, Svelte 5, TypeScript), publishing by GitHub Actions (check, unit tests, build, browser
     checks; deploy only from `main` when all pass), installable app that works offline and updates itself
     (checks every 5 minutes and on coming back; reloads when nothing is being typed).
   - Device database with all nine kinds of record, the store, upgrades, sync with merging, posters storage.
   - Settings: Sync (with step-by-step help), TMDB key with a check and TMDB's credit, theme, usual place,
     first day of the week, country for release dates, genres and tags (rename, merge, delete with Undo),
     backup download/import with a preview, movies and viewings as CSV, app version and Check for updates.
   - Shell: bottom tabs on phones (Home, Library, Add, Diary, Stats; Search and Settings in the top bar),
     side menu from 900 px, sync status, short messages with Undo, light/dark/device theme.
   - Home shows setup steps and what's in the library; the other tabs say what's coming.
   - Tests: 56 unit tests (merging, sync steps, GitHub client, upgrades, store, posters, viewings, backup, CSV);
     18 browser checks (phone dark, phone light, computer) with made-up movies, including a full sync against
     a pretend GitHub, theme, backup round trip, labels and 44 px touch targets.
2. **Adding** — planned, see below.
3. **Logging:** log a viewing (one tap: today, usual place; details to adjust), ratings, reviews with spoilers,
   watchlist, the movie page (poster colour washed behind it, viewings with edit/delete + Undo, cast and crew,
   collection with previous/next, lists, links), the Library (posters or list, Watched/Watchlist/All, filters,
   sorting, select several to edit together).
4. **Organising:** lists (drag or up/down, notes, ranking), tags, people pages, collections, Browse, Diary
   (month calendar with posters, list by month).
5. **Stats, goals, Home:** stats for any period with a table view under every chart, yearly goal and pace,
   Home sections I choose and order.
6. **Imports:** Letterboxd ZIP and IMDb CSVs, with a preview, matching to TMDB in small batches, confirming
   unsure matches, safe to run again.

### Phase 2 plan: Adding (to approve)

- **Add tab:** one box. Typing a title searches TMDB (`search/movie`, with the year when typed, e.g.
  "Orbit 2023"); results show poster, title, year, original title and director, and say "In your library"
  when it's already there. Pasting a TMDB link uses its id; an IMDb link goes through `find/{tt id}`; a
  Letterboxd link becomes a title search from its name and the link is kept on the movie.
- **Choosing a result** fetches its details (`movie/{id}?append_to_response=credits,release_dates,external_ids`)
  and saves the movie with its directors, writers, first 10 of the cast, genres, countries, languages, runtime,
  overview, poster and franchise (`collection/{id}` for its total). Release date for my country when set.
  Two buttons: **Add to watchlist** and **Add** (logging a viewing arrives in phase 3).
- **Typing it in:** a form for anything TMDB doesn't have, working offline: title, original title, reading,
  year, runtime, directors, genres, countries, languages, overview, poster.
- **Posters:** TMDB's, a photo or picture I upload (resized on the device, synced as `posters/…`), or a drawn
  placeholder with the title and year on a colour picked from the title. Shown everywhere at 2:3.
- **A simple movie page** to see what was added and edit its details (the full page comes in phase 3).
- **Duplicates:** checked by TMDB id, then IMDb id, then title and year.
- Unit tests for link parsing, TMDB answers → records (with made-up answers), duplicates and placeholders;
  browser checks for searching (TMDB answered by the test), adding, typing in and posters.

## 6. Not possible / changed

| Wish | Result |
|---|---|
| Fetching Letterboxd pages | Letterboxd has no API the app can call: a film link becomes a title search, and the link is kept. |
| IMDb watch dates | IMDb's export has no watch dates: imported viewings come without a date unless the date rated is used. |
| TMDB's attribution pages | Couldn't be opened from the build environment; the notice wording and logo rules were confirmed through search results (TMDB's FAQ and API terms). The logo is TMDB's, in one of their colours, from Simple Icons. |
