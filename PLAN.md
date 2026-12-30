# Movie Log — Plan

A private app for logging the movies I watch, built the same way as Reading Log. A web app installed on
an iPhone from Safari (and used on a computer), keeping everything on the device and syncing through a
private GitHub repository. No server, no account, no ads. Interface in English; titles and names in any
script (English, Japanese, Russian…).

Status: **phases 1 (Foundation) and 2 (Adding) built and live, plus statuses** (asked for Dec 22, 2026), and
phase 3 (Logging), people pages and the TMDB bookmark, phase 4 (Organising: lists, browsing, the diary and
search), on Home the movies watched in the last 12 months (asked for Dec 29, 2026), phase 5 (Stats, the
yearly goal, a Home I choose) and phase 6 (TV shows: in the library; seasons and episodes, from TVmaze; and
across the app: diary, Stats, Home, people), at https://margof94.github.io/movie-app/.
Next: phase 7, the imports from Letterboxd and IMDb, planned below.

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
| Status | Want to watch, Currently watching, Watched, Didn't finish (as Reading Log's statuses). Worked out, never stored, from the viewings and `watchlistAt`: see "Statuses" below |
| Movie details | Wikidata and Wikipedia, asked straight from the browser: no key, no account, no sign-up (Dec 22, 2026: TMDB dropped, because its key form asks for a name, address and phone number) |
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
- **Wikipedia posters** are stored as their link on `upload.wikimedia.org`, not copied into the repository; the
  service worker keeps the ones seen (up to 3,000, a year) for offline use.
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
- **Versions:** `library.json` has a `schema` number (3 since statuses). It goes up whenever a kind of record is added or changed.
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
| `movies` | A movie or TV show I watched or want to | kind (unset: a movie; `show`), title, originalTitle, titleReading, year (a show's first), endYear (a show's last; unset while running), releaseDate, runtimeMinutes (a show's: one episode), seasonCount, episodeCount, directorIds, creatorIds, writerIds, cast (`{personId, character}`, first 10), genreIds, tagIds, countries, languages, originalLanguage, overview, posterUrl, backdropUrl, collectionId, collectionNumber, wikidataId, tmdbId (a movie's), tmdbTvId (a show's), imdbId, letterboxdUrl, watchlistAt, rating, review, reviewSpoiler, favorite, notes, pinnedAt |
| `viewings` | One time I watched (or started) a movie or show | movieId, date, place, service, venue, with, format, rating, note, outcome (unset: finished; `watching`; `stopped`), stoppedAtMinutes (how far I got into a movie), stoppedAtSeason and stoppedAtEpisode (how far into a show) |
| `people` | A director, creator, actor or writer | name, altNames, wikidataId, tmdbId, photoUrl, note |
| `collections` | A franchise | name, wikidataId, tmdbCollectionId, totalCount, notes |
| `genres`, `tags` | A name to sort by | name |
| `lists` | One of my lists | name, description, entries (`{movieId, note}`), ranked |
| `goals` | One year's target (id `goal-<year>`) | year, movies, hours |
| `settings` | Preferences (one record, id `settings`) | theme, region, place, weekStart, homeSections (`tmdbKey` from phase 1 is kept but no longer used) |

- Rewatches are worked out from earlier finished viewings of the same movie; undated old viewings count as the earliest.
- A stopped viewing counts only the minutes watched; runtime is what hours-watched use. A viewing still in
  progress counts the minutes watched so far; the diary and stats leave it out until it's finished or stopped.
- `outcome` is added in schema 3. Viewings saved before it are stopped when they have `stoppedAtMinutes`.
- TV shows (schema 4) are records in `movies` with `kind: 'show'`; a show's episodes watched (schema 5) are
  viewings with `season` and `episode`; see phase 6.

### Statuses (Dec 22, 2026)

- **Want to watch** while `watchlistAt` is newer than the last viewing logged (so a watched movie can go back on
  the watchlist to watch again, and an old watchlist mark from another device doesn't hide a viewing logged since).
- **Currently watching** while a viewing is in progress (`outcome: 'watching'`); it wins over everything.
- Otherwise the **latest viewing** decides: **Watched** if I finished it, **Didn't finish** if I stopped part
  way (giving up on a rewatch too; the earlier viewing still counts as watched in stats).
- Movies added before statuses with nothing logged have no status ("Set status").
- Changing it (the menu on the movie page, or the buttons when adding): Want to watch and Currently watching
  apply at once (started today); Watched and Didn't finish ask which day (today, yesterday, another day, I don't
  remember), and Didn't finish how far I got. Finishing or stopping changes the viewing in progress; starting,
  finishing or stopping takes the movie off the watchlist; back to Want to watch (or "Not watching it after all")
  drops the viewing in progress. Every change has Undo. "Watched it again…" logs a rewatch.
- On hold (Reading Log has it) is left out for now: a paused movie stays Currently watching.
- Records made from Wikidata (people, collections) get ids from Wikidata's (`wd-Q55400`), so two devices adding
  the same person never make two records. `wikidataId` is added in phase 2 (library file schema 2).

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
2. ✅ **Adding** (Dec 22, 2026) — details below.
   - Add tab: search Wikidata by title in any script (a year narrows it), or paste a Wikipedia, IMDb,
     Letterboxd, TMDB or Wikidata link; a preview with poster, facts, directors, genres and Wikipedia's
     summary; **Add** or **Add to watchlist**; "In your library" on movies already there.
   - Type a movie in (works offline), and edit any movie's details with the same form; own picture as poster.
   - Simple movie page (details, cast, crew, series, links, watchlist, edit, delete with Undo), a simple
     Library grid (All / Watchlist), Recently added on Home, drawn posters for movies without a picture.
   - The TMDB key and credit are gone from Settings; it credits Wikidata and Wikipedia instead.
   - Tests: 107 unit tests (51 new: links, searches, Wikidata answers → records, duplicates, names → codes);
     30 browser checks (12 new: search and add, link to watchlist, busy/offline messages, typing in with a
     picture, edit, delete with Undo; nothing sticks out of its card).
   - Not checked from the build machine: real searches (Wikimedia limits shared cloud addresses) and the
     small posters in search results; checked with made-up answers shaped like the real ones. The owner
     confirmed on their iPhone that searching works (Dec 23, 2026).
   **Statuses** (Dec 22, 2026, asked for by the owner): Want to watch, Currently watching, Watched, Didn't
   finish, from a menu on the movie page and when adding ("Add as"); "When did you watch it?" asks the day;
   "Your viewings" on the movie page (edit, delete with Undo, rewatches marked); Library tabs per status with
   counts (`?show=want|watching|watched|stopped`; the old `?show=watchlist` still works); Currently watching and
   status counts on Home. Tests: 120 unit tests (status rules, every change between statuses, Undo); 39 browser
   checks (new: status menu by keyboard and touch, finishing on another day, a rewatch, Didn't finish with
   minutes, editing and deleting a viewing, tabs that fit across a phone).
3. ✅ **Logging:** statuses, the watchlist and viewings with edit/delete + Undo are done (above). The rest, in
   three steps, each published on its own (details below): (1) logging a viewing in one tap with details,
   ratings, reviews; (2) the Library: list view, filters, sorting, editing several movies together; (3) the
   movie page's look: poster colour behind it, previous/next in a series.
4. ✅ **Organising:** lists (drag or up/down, notes, ranking), tags, people pages, collections, Browse, Diary
   (month calendar with posters, list by month). In four steps, each published on its own (details below):
   (1) lists; (2) browsing: people, series, genres and the rest; (3) the diary; (4) search.
5. ✅ **Stats, goals, Home:** stats for any period with a table view under every chart, yearly goal and pace,
   Home sections I choose and order.
   - Built early (asked for Dec 29, 2026): Home's **Watched in the last 12 months**, after Currently watching:
     each movie watched to the end once, on its latest viewing, newest first, with its day; the newest 12, then
     Show all. Stopped viewings, ones in progress and ones without a day are left out (`watchedLately` in
     home.ts, unit-tested; browser checks with the clock set). It becomes one of the sections to choose and
     order in phase 5.
6. **TV shows** (asked for Dec 29, 2026, before the imports; the brief had them for later): shows in the
   library, then seasons and episodes, then TV in the diary, Stats and Home. Three steps (details below).
7. **Imports:** Letterboxd ZIP and IMDb CSVs, with a preview, matching to Wikidata in small, slow batches
   (IMDb ids match exactly; Letterboxd rows by title and year), confirming unsure matches, safe to run again.

### Phase 2: Adding (approved and built Dec 22, 2026)

Movie details come from **Wikidata** (Wikipedia's free database of facts) and **Wikipedia**, asked straight
from the browser: no key, no account. About 3 small requests per search and 4 per movie added.

Checked on Dec 22, 2026 with five movies (Spirited Away, Brother 1997, Aftersun, Perfect Days, One Battle After
Another): all had titles in English, Japanese and Russian, directors, writers, running time, release dates by
country, IMDb, TMDB and Letterboxd ids, and a poster on English Wikipedia; four had cast lists, mostly with
character names (the animated one lists its voice cast separately). Searching couldn't be tried from the build
machine: Wikimedia limits requests from shared cloud addresses, so it is tried on a real device.

- **Add tab:** one box. Typing a title searches Wikidata in any script (`list=search`, limited to films with
  `haswbstatement`; a year typed after the title narrows it, e.g. "Brother 1997"). Results show the poster,
  title, year, original title and Wikidata's one-line description ("2001 film by Hayao Miyazaki"), and say
  "In your library" when it's already there.
- **Pasting a link** finds the exact movie through the ids Wikidata stores: TMDB (P4947), IMDb (P345),
  Letterboxd (P6127, the film's name in the link) and Wikipedia links. With no match it becomes a title
  search, and the link is kept on the movie.
- **Choosing a result** reads the movie (`wbgetentities`), the names it points to (people, genres, countries,
  languages, series) in one more request, and the Wikipedia summary (`page/summary`) for the poster and the
  overview. It saves: title, original title, year and release date (for my country when set), runtime
  (minutes), directors, writers, first 10 of the cast (voice cast for animation) with characters when given,
  genres (tidied into a short familiar list: Drama, Comedy, Animation, Thriller…), countries and languages
  (ISO codes), series and part number, and the Wikidata, TMDB, IMDb and Letterboxd ids. The overview is
  Wikipedia's first paragraph, with a "From Wikipedia" link (Wikipedia's text licence asks for credit).
  Two buttons: **Add to watchlist** and **Add** (logging a viewing arrives in phase 3).
- **People** get their name in English and in the movie's own language (宮崎駿, Алексей Балабанов) as other
  names, and an id from Wikidata's, so the same person is never added twice.
- **Typing it in:** a form for anything Wikidata doesn't have, working offline: title, original title,
  reading, year, runtime, directors, genres, countries, languages, overview, poster.
- **Posters:** Wikipedia's, a photo or picture I upload (resized on the device, synced as `posters/…`), or a
  drawn placeholder with the title and year on a colour picked from the title. Shown everywhere at 2:3.
- **A simple movie page** to see what was added and edit its details (the full page comes in phase 3).
- **Duplicates:** checked by Wikidata id, then TMDB id, then IMDb id, then title and year.
- **Settings and Home:** the TMDB key section and the "Find movie details" card go; Settings says where
  details come from, with credit to Wikidata and Wikipedia.
- **Weaker than TMDB:** small or very new movies may be missing or thin (type the rest in), fewer posters,
  and the cast is often in no particular order.
- Unit tests for link parsing, Wikidata answers → records (made-up answers shaped like the real ones checked
  above), runtime units, release date by country, duplicates and placeholders; browser checks for searching
  (answered by the test), adding, typing in and posters.

### Phase 3: Logging, the rest (plan, Dec 23, 2026; step 1 approved and built Dec 28, 2026)

**Step 1: logging a viewing, ratings, reviews (built Dec 28, 2026)**
- **Log a viewing** on the movie page: one tap logs it for today at your usual place (Settings), then a message
  with **Add details** and Undo. Watched and "Watched it again…" in the status menu open the same sheet.
- **The viewing sheet** (today's "When did you watch it?" grows): the day, then all optional: where (cinema,
  streaming, TV, disc, download, other) with the service (Netflix…) or the cinema's name, suggested from ones
  typed before; who with; format (IMAX, 3D, dubbed, subtitled… as chips); the rating that day; a note.
- **Ratings** in half stars, 0.5 to 5, as Reading Log's `StarRating` (tap a star's left or right half; tap the
  same again to clear; arrow keys). The movie's rating is my opinion now; a viewing keeps the one from that
  day. Rating a new viewing also sets the movie's rating; changing the movie's rating leaves old viewings alone.
- **Review** in Markdown with Write / Preview, `||spoilers||` hidden until tapped, and "Has spoilers" to hide
  the whole review behind a tap. **Favourite** (a heart) and private **notes**.
- **Your viewings** shows where, who with, format, rating and note.
- As built:
  - The one-tap log finishes a viewing in progress instead ("Finished it today"), keeping where it was watched.
  - The sheet is filled with the usual place for a new viewing, and with the viewing's own details otherwise.
    It fills itself only when it opens, so a sync arriving meanwhile can't wipe what's being typed.
  - No rating while still watching. Clearing the movie's rating has Undo; so does every other change.
  - The rating rule (`ratingAfter` in viewings.ts): a rating newly given to the latest viewing becomes the movie's.
    Rating an older viewing, or editing a viewing for something else, leaves the movie's rating alone.
  - Format stays one text field, as in the data model: the buttons and "Other format" are joined ("IMAX, Subtitled").
  - Suggestions for service, cinema and who with come from earlier viewings, the most recently used first.
  - Dropdowns (asked for Dec 28, 2026): Service, Channel and Cinema are one choice each from the ones used before
    (streaming services and TV channels kept apart; well-known streaming services listed after them), with
    "Another …" to type a new one. Who with: pick people one by one (shown as names with a remove button), or
    "Someone new…". A name typed but not added yet is saved too. Stored as before: text, names joined by ", ".
  - The favourite heart sits beside the stars; Edit details and Delete movie moved to the bottom of the page.
  - Asked for at the same time (Dec 28): people's names become links to a page with their movies. Built as its
    own step next, see "People pages" below.

**People pages (asked for and built Dec 28, 2026)**
- Every actor, director and writer name on a movie page links to `#/person/<id>`.
- The person page: name (and other scripts), their movies in my library by role (directed, wrote, acted in), with
  counts and my average rating; then their other movies from Wikidata, to open and add (searches by role:
  `haswbstatement:P57=…` director, `P58` writer, `P161` cast, `P725` voice), and a photo and short bio from
  Wikipedia when there is one.
- People in the brief's phase 4 (a list of everyone, most watched first) builds on this.
- As built:
  - Names under the title, in Cast and in Crew are links; each cast entry is one link at least 44 px tall.
  - "Their other movies" leaves out the ones listed above. A movie that's in the library without this person on
    it (only the first ten of a cast are kept) shows **Open** instead of **Add**. **Add** opens
    `#/add?wd=Q…&title=…&year=…`: the movie's details on the Add page, with a Back button.
  - Up to 50 films per role, the best-known first (Wikidata's search ranking); a note says when there are more.
  - Fetched once per person while the app is open; offline, what was fetched still shows, otherwise it says
    it's offline. A refusal shows "Try again". The photo and bio are best effort, never saved in the library.
  - Couldn't be checked against the real Wikidata from the build machine (Wikimedia refuses it). Confirmed on
    the owner's iPhone on Dec 28, 2026: "Their other movies" appears for someone added through search.

**Add from TMDB: a bookmark (asked for and built Dec 28, 2026)**
- Settings → **Add from TMDB**: an "Add to Movie Log" button to drag to the bookmarks bar, and for iPhone a
  **Copy the bookmark** button with the steps to make it in Safari (••• → Share → Add Bookmark; then Bookmarks →
  Edit, paste it as the address). The code is shown too, in case copying fails.
- The bookmark (`bookmarkletCode()` in `bookmarklet.ts`) sends only the page's address and title. It opens
  `#/add?url=…&title=…` in a new tab, or the same tab when new ones are blocked.
- The Add page looks the link up like a pasted one (TMDB id → Wikidata P4947). When Wikidata doesn't know it, it
  searches for the page's own title ("Orbit Station (2019) — The Movie Database (TMDB)" → "Orbit Station (2019)"),
  which also covers IMDb pages, whose links have no words. A TMDB page that isn't a movie says so; another site's
  page is searched by its title. The TMDB id is kept on the movie added.
- It only shows the movie: adding takes a tap, because any site could open that address. The address keeps the
  link until you search for something else, so a tab the browser reloads finds it again.
- On iPhone the bookmark opens Movie Log in Safari, which keeps its own copy apart from the Home Screen app.
  When sync isn't connected in that browser, the Add page says so and links to Settings → Sync.
- Checked with made-up TMDB pages served by the tests. Not checked: real TMDB pages (their title format was
  confirmed from one example), a real iPhone's Safari, and Safari's steps, which change between iOS versions.

**Step 2: the Library**
- Posters or a list (small poster, title, year, director, my rating, last watched), remembered on each device.
- Filters, kept in the address so Back returns to them: year watched, decade, genre, tag, country, language,
  my rating, place, service. Sorting: date watched, date added, title, year, my rating, running time.
- **Select** several movies to change their tags, genres or series together, as Reading Log's bulk edit (lists
  join in phase 4). Tags can be added to a movie in Edit details.
- Three mockups of reaching the filters were shown on Dec 28, 2026 (a Filters panel of dropdowns as Reading
  Log's, a sideways row of chips, one sheet); the owner chose **one sheet**.
- As built (Dec 28, 2026):
  - **Sort and filter** opens one sheet: the order (and which way round), then each filter as buttons with how
    many movies each would leave, counted with the other filters on. Groups longer than 14 show 12 and
    "Show all". The filters on show under the button as chips with ×, and "Clear all" when there are several.
  - The tab, filters and order are in the address (`#/library?show=watched&genre=g-drama&sort=title&order=reversed`),
    so Back from a movie returns to them. Usual order: date added for All and Want to watch, else date watched.
    Movies without the value (never watched, not rated…) come last either way; "The", "A", "An" don't count.
  - Posters or a list: kept in the device's `meta` table (`library-view`, never synced), read before the
    first screen so a list doesn't flash as posters. The list shows the poster, title, year · directors, the
    status with when (watched, started, added), and my rating.
  - **Select**: tapping posters picks them; a bar above the tabs has All N / None, Tags, Genres and Series.
    Tags and genres: each shows whether all, some (a dash, with how many) or none of the selected have it; tick
    to add to all, untick to take off all, leave the dash to keep them; new ones can be typed. Series: one
    choice for all of them, or a new series; a movie moving to another series loses its number. One message
    with Undo, which takes back only what that change did; a tag, genre or series it made goes again if unused.
    Messages move up above the bar while it's there.
  - Edit details has a Tags section; a genre or tag typed but not added yet is saved too.
  - On a movie's page, genres and tags are links to the Library filtered by them.
  - Small drawn posters (80 px wide or less: lists, search results) show the title's first letter instead
    of a title that can't fit.

**Step 3: the movie page's look**
- The poster's colour washed behind the top of the page (drawn posters use their own colour).
- Previous and next in a series, when they're in the library.
- As built (Dec 29, 2026):
  - Reading Log's cover colours (its coverColour.ts) copied as `posterColour.ts`: the poster's most common
    colour, vivid ones counting more, makes a soft wash across the top of the window (the first screen, fading
    out), and links and buttons take a shade of it that reads well. Unlike Reading Log, the wash is kept light
    (or dark) enough for the title, muted text and links written on it (4.5:1, checked against app.css's colours).
  - Drawn posters colour the wash only: their colours are muted on purpose, and links in them looked grey.
  - A poster's colour is worked out once per device and remembered (localStorage, as Reading Log), so the page
    has it at once next time. A picture that can't be loaded (offline) isn't remembered: the page uses the drawn
    poster's colour, as the poster itself is drawn then, and tries again next time. One that loads but can't be
    read (another site that doesn't allow it) is remembered for 30 days, with no wash.
  - Series is its own section (it was a line under Crew, shown only with a director or writer): the series'
    name, "Part 2 · 2 of 3 in your library" (the total when Wikidata gives it), and cards for the previous and
    next movies in the library, one under the other on phones, side by side from 600 px. The order is the part
    numbers when every movie has one, otherwise when they came out.

### Phase 4: Organising (plan, Dec 29, 2026)

Tags (on movies, as Library filters, with Select, managed in Settings) and people's pages are done. Search isn't
in the brief's build order; it's added here as step 4, being a way to find things.

As in Reading Log, lists and browsing live in the Library tab: a row of links at the top of the Library
(**Movies**, Lists, People, Series, Genres, Tags, Countries, Languages, Decades), scrolling sideways on a phone
(Reading Log's BrowseNav). The Library tab stays lit on those pages. "Movies" rather than Reading Log's "All",
as the Library's status tabs already have an All.

**Step 1: lists**
- Lists (`#/lists`): every list with its first posters and how many movies it has; **New list**.
- A list's page (`#/list/<id>`), as Reading Log's ListPage: name, description (Markdown), and its movies in order.
  Each row: a handle to drag, **Move up** and **Move down** (for the keyboard and VoiceOver), poster, title,
  year · director, my rating, and a note written on the row. **Ranked** shows numbers 1, 2, 3… Removing a movie
  gives Undo; deleting the list asks first, then gives Undo. Name and description can be changed.
- On a movie's page, a Lists section: the lists it's in, and **Add to a list** (tick lists, or start a new one).
- Library → Select gets **Lists**: all / some / none for each list, as tags do (added at the end; taken off).
- A list is one record (as Reading Log's): if the same list is changed on two devices before they sync, the
  later change wins. A movie deleted from the library is left out of lists shown, but its entry is kept, so
  undoing the deletion puts it back in its place.
- **As built (Dec 29, 2026):**
  - `src/lib/lists.ts` holds the changes, all pure: `newList`, `shownEntries`, `editLists` (add at the end / take
    off, with an undo that only takes back what it did, as bulk.ts), `arrange` (a new order for the shown movies;
    hidden entries keep their places), `moved`, `setNote`. The store adds `lists`, `list(id)`, `listEntries`,
    `listsOf(movieId)`, `createList`, `saveList`, `changeLists` and `deleteList` (both return an Undo).
  - A list's page reads cleanly (numbers when ranked, poster, title, year · director, status line, note in
    italics, my rating). **Edit list** shows the editing tools, so a phone isn't crowded with them while
    reading: the name, the description and "Number the movies, as a ranking", saved as each is changed;
    each movie gets a drag handle (which also takes the arrow keys, Home and End), Move up, Move down, a note
    box (saved on Enter or leaving it) and Take off (with Undo). **Done** leaves it; **Delete list** asks first,
    then gives Undo. Each move is read out ("… is now 2 of 4").
  - Dragging follows the pointer across the page (the row moves under the finger), scrolls near the top and
    bottom of the screen, and saves when let go. The handle has `touch-action: none`, so the page doesn't
    scroll instead; a browser check drags with a real touch (and fails without it).
  - Adding uses Select's sheet (BulkEdit `lists`): from the Library for several movies, and from a movie's page
    ("Add to a list", or "Change lists" once it's on some) for one, where it reads as plain ticks. A new list can
    be started in it. A movie page shows the lists it's on, with its number on ranked ones.
  - Two lists can't have the same name (any capitals): New list says so, with a link to the other one, and a
    rename to a taken name is refused.
  - Opening Edit list, or saving lists from the sheet, just after the app opened waits for the first sync
    (`sync.fresh()`), as Edit details does, since a list is one record.

**Step 2: browsing: people, series and the rest**
- People (`#/people`): everyone in the library, most watched first (then most movies, then name); a box to find
  a name in any script; Directors, Writers and Actors chips. Each row: the name (and in its own script), roles,
  "3 movies · 2 watched", my average rating; it opens the person's page. No photos in the list: they come from
  Wikipedia on each person's page, and a list would ask for too many at once.
- Series (`#/series`): every series with how many of its movies I have and have watched ("2 of 5" when the
  total is known). A series page (`#/series/<id>`): its movies in the library in order, watched or not, with my
  ratings; notes (Markdown); and for series from Wikidata the rest of the series, to add
  (`haswbstatement:P179=Q…`, as people's other movies; nothing fetched is saved). The movie page's series name
  becomes a link to it.
- Genres, Tags, Countries, Languages, Decades (`#/browse/<kind>`), as Reading Log's BrowseIndex: each with how
  many movies I have and have watched; A–Z or most movies; a box to filter. Each opens the Library filtered by
  it, so the Library is their detail page.
- **As built (Dec 29, 2026):**
  - The row of links at the top of the Library (BrowseNav) has every page: Movies, Lists, People, Series,
    Genres, Tags, Countries, Languages, Decades. On a phone it scrolls sideways and brings the open page's
    link into view (a browser check fails without that).
  - Pure logic, unit-tested: `peopleIndex` and `nameMatches` (people.ts), `seriesIndex` (series.ts),
    `browseIndex` and `libraryLink` (browse.ts, from the Library's own `valuesOf`, so a count always matches
    what the filtered Library shows), `watchedMovieIds` (viewings.ts, the store's `watchedIds`), and
    `fetchSeries` (wikidata.ts, sharing the film search with people's other movies). The store adds
    `updateSeries` (returns an Undo).
  - People: Everyone, Directors, Writers and Actors as tabs with counts (as the Library's); Most watched or
    A to Z; long lists show 100 at a time ("Show 100 more"). Genres and tags that were deleted are left out.
  - Series: cards with a fan of posters, like the Lists page (`PosterFan`, now shared). A series' page shows
    "2 of 3 in your library · 1 watched · your average", its movies in order with Part numbers, notes
    (Markdown, as a movie's), and **Edit** for its name and how many movies it has in all (never fewer than
    the ones I have), saved with Undo; both wait for the first sync just after the app opens, as Edit list
    does. The rest of a Wikidata series is listed oldest first, with Add, or
    Open for one already in the library outside the series; offline it says when it will show.
  - The find boxes and orders are kept in the address, so Back from a person, series or the Library shows the
    same list. What's typed is written there half a second after typing stops (`FindBox`): Safari refuses
    pages that change their address too often. The router no longer rewrites the address once a link has
    been followed, so a late write can't undo a tap.

**Step 3: the diary**
- Diary tab (`#/diary`), as Reading Log's calendar: a month of days with a small poster on each day I watched
  something (more than one: the first and "+2"), today marked, weeks starting on the day set in Settings;
  Previous, Next and Today; how many movies that month. The month and the view are in the address
  (`?d=2026-12-29&view=list`), so Back returns to them.
- List view: by month, newest first: the day, poster, title, rewatch, rating that day and where; a heading per
  month with its count. Old viewings without a day come last, under "Day not known".
- Tapping a day: its viewings (open the movie, edit the viewing) and **Log a viewing on this day**: pick a movie
  from the library (a box to find it; the watchlist and recently added first), then the usual viewing sheet for
  that day; or **Find a new movie**, which opens Add and logs it on that day.
- Viewings still in progress stay out until they end (as now).
- **As built (Dec 29, 2026):**
  - Pure logic, unit-tested, in `diary.ts`: days and months in UTC so no time zone moves them (`addDays`,
    `addMonths`, `shiftMonth`, `monthGrid` for weeks starting Monday, Sunday or Saturday), `diaryEntries`
    (finished and stopped viewings, rewatches marked as on the movie page), `entriesByDay`, `entriesByMonth`
    (newest first, Day not known last), `firstEntries` (the list 100 at a time, cutting a month short but
    counting all of it), `pickMovies` (watchlist first, newest on it first, then most recently added; titles,
    original titles and readings in any script, or the year), `countText` ("6 watched · 1 didn’t finish")
    and `loggedMessage`. The movie page's "Cinema: Odeon · with Anna · IMAX" is now `whereLine` (viewings.ts),
    shared with the diary.
  - The calendar is one Tab stop: the arrow keys move between days, Home and End to the ends of the week, Page
    Up and Page Down by a month. A tap writes the day to the address at once; the keys write it after a pause
    (Safari refuses pages that change their address too often). `#/diary` alone is today. On wide screens
    the chosen day sits beside the month.
  - A day's card lists its viewings (each opens the movie; Edit opens the viewing sheet, and a viewing moved to
    another day is followed there) and **Log a viewing on this day** (not for days to come). The picker
    (`PickMovie`) shows 50 at a time; **Find a new movie** opens `#/add?on=<day>&q=<what was typed>`: Add
    searches for it, says the day in a note with "Back to the diary", and its Watched (also when typing a movie
    in, `#/add/new?on=`) starts on that day. A search of your own drops `q` and keeps the day.
  - The viewing sheet takes a `date` to start on (AddAs passes it on). Logging uses `setStatus(movie,
    'watched', …)`, so a movie being watched is finished that day, and it leaves the watchlist; Undo as
    everywhere. Deleting a viewing stays on the movie's page.

**Step 4: search**
- Search (top bar on phones, side menu on computers), as Reading Log's SearchPage: one box, results by kind:
  movies (title, original title, romanisation, in any script), people (names in every script), series, lists,
  genres and tags; then movies whose review, notes or a viewing's note has the words, shown in context.
  Capitals and accents don't matter (е and ё count as one). It searches the device only, so it works offline.
- As built (Dec 29, 2026): `search.ts` (pure, unit-tested) and `SearchPage` at `#/search`.
  - Matching folds both sides the same way: capitals, accents on Latin and Greek letters (é is e; й stays й,
    since it's its own letter in Russian), ё/е, katakana/hiragana, full-width letters, curly or straight quotes
    and dashes, and runs of spaces. Japanese, Russian and English titles and names are all found.
  - Results by kind, each linking to its page: Movies (title, then original title and its Latin letters, with
    year, director and status), People (any of their names; roles and count), Series ("2 of 3 in your
    library"), Lists, Genres and tags (each opens the Library filtered by it), then Reviews and notes: your
    review and notes, viewings' notes ("Viewing on Nov 29, 2026"), notes on people and series, lists'
    descriptions and the notes in them. Notes show the words around the match, with Markdown's marks removed;
    newest changes first.
  - Best matches first: the whole title, then its start, then a word's start, then anywhere.
  - Spoilers: words in `||spoilers||` or in a review marked as having spoilers are found, but the result only
    says "Found in a spoiler, so it stays hidden here"; other spoilers near a match show as "(spoiler)".
  - A row of buttons (All, Movies 2, Series 1…) shows one kind; it's kept in the address (`?in=`). Long
    results come 50 at a time per kind, with Show more.
  - What's typed is kept in the address (`?q=`) after a half-second pause, and straight away when a result is
    opened, so Back shows the same results. The box takes the focus when Search opens empty; on a phone the
    Search key puts the keyboard away. Screen readers hear the number of results once typing pauses.
  - Nothing found: "Look for it to add it" opens Add searching for the same words (Add needs the internet;
    Search never goes online).
  - Quick with a big library: about 0.1 s to prepare 2,000 movies and 6,000 viewings with notes, and a few
    milliseconds a search.

### Phase 5: Stats, goals, Home (plan, Dec 29, 2026)

As in Reading Log: its Stats page (a period, number tiles, charts with a table under each), its goals card
(`GoalsCard`, `Meter`, `goalPace`) and its Customize Home (`home.ts`: the sections saved in the synced settings
as `homeSections`, a section added to the app later appearing where it would be by default). Charts are plain
SVG, from Reading Log's `ColumnChart`, `BarList` and `StatTile`, in the app's colours for dark and light. All of
it reads only what's on the device, so it works offline. The Year in Movies picture stays for later.

What counts, the same on Stats, for the goal and on Home:
- A viewing counts on its day. Viewings without a day count only in All time. A viewing still in progress
  counts once it ends.
- **Movies watched:** different movies watched to the end. **Times watched:** every viewing watched to the end,
  rewatches included. **New:** the first time I watched that movie to the end; **rewatch:** I had before
  (`rewatchIds`).
- **Hours:** each movie's running time; a viewing I didn't finish counts only the minutes I watched
  (`minutesWatched`). A movie with no running time adds nothing, and Stats says how many those are.
- **Ratings:** the rating I gave that day, or my current one when I didn't rate it that day.

**Step 1: Stats** (the Stats tab)
- Period: This year (first), Last year, Last 12 months, This month, All time, or Custom dates. Kept in the
  address, so Back returns to it.
- Numbers: movies watched, times watched (new and rewatched), hours, didn't finish, average rating.
- **Watched per month**, new and rewatches stacked (by day for one month, by year for All time).
- **Ratings spread:** how many movies at each rating, ½ to 5 stars.
- **Top** directors, actors, genres, countries, languages and decades, ten each. A person opens their page;
  the others open the Library showing those movies.
- **Where:** cinema, streaming, TV, disc, download, other; then streaming services and TV channels, and cinemas.
- Every chart has **Show table** with the same numbers, which is also what screen readers get.
- Logic in `stats.ts`, unit-tested with made-up viewings: periods, rewatches, hours, viewings without a day,
  in progress or stopped, ratings that day.
- **As built (Dec 29, 2026):**
  - `stats.ts` is pure: `PRESETS`, `presetPeriod`, `customPeriod` (drops days that don't exist, swaps a
    reversed pair), `inPeriod`, `periodText` ("Jan 1 – Dec 29, 2026": up to today, unless it's all still to
    come), `makeBuckets`, `computeStats`, `hoursText` (one decimal under 100 hours), `starLabel`. Last 12
    months is the same window as Home's (Dec 30, 2025 – Dec 29, 2026 on Dec 29), so they agree; a test checks.
  - Rewatches are worked out over every viewing, not only the period's, so a rewatch in March stays one when
    the period starts in March. A movie's rating in a period is the latest rating given that day within it,
    else the one it has now; ratings are rounded to halves and kept from ½ to 5.
  - The page (`StatsPage`, `#/stats`): the period's buttons, kept in the address (`?p=last-year`;
    `?p=custom&from=…&to=…` with two date fields), so Back and reloading return to it; "Showing …" under them.
    Five numbers (Movies watched large), a note for viewings without a day and for movies without a running
    time, then the charts and lists.
  - Watched each month: a column a day for up to 62 days, a month for up to two years, then a year; new and
    rewatches stacked, the highest labelled. Labels under the columns are only shown where they fit without
    touching; on a phone they turn into one letter ("J F M…", with each January's year over a year's span).
  - The charts (`charts/ColumnChart`) are drawn for the eyes only (hidden from screen readers): a column's
    numbers show when pointed at with a mouse, or tapped (a second tap or a tap elsewhere hides them); for the
    keyboard and screen readers, a hidden slider steps through the columns ("January 2026: 1 new, 0
    rewatch"). Each has **Show table**. Colours: `--series-1` (violet, new) and `--series-2` (amber,
    rewatch), checked for colour blindness and contrast in both themes.
  - Top lists (`charts/BarList`) print every number at the bar's end, so they need no table: each row is a
    link (44 px), to a person's page or to the Library filtered by that genre, country, language or decade,
    with `&year=2026` for a calendar year (the Library's Year watched) or `&show=watched` for other periods.
    Where: places, then streaming services, TV channels and cinemas, with names in any capitals grouped.

**Step 2: the yearly goal**
- A goal for a year: a number of movies, and hours if I like. Each year has its own (`goals`, synced).
- Shown on Stats (for the year being looked at) and on Home (this year): "32 of 50", a bar, and the pace:
  "3 ahead of pace", "On pace", "5 behind pace"; for a past year "Goal reached" or "8 short".
- The goal counts movies watched, each once: a rewatch doesn't add to it (easy to change).
- **As built (Dec 29, 2026):**
  - `goals.ts` is pure: `goalFor` (a year's goal: the record id `goal-<year>` that every device makes, else the
    newest; never one taken away or with no target), `goalYear` (Stats' period's year when it lies within one
    year, else this year), `yearTotals` (the year's movies, each once, and minutes, counted as Stats counts
    them; a test checks they agree), Reading Log's `goalPace`, `paceNote` ("3 movies ahead of pace", "On pace",
    "1 hour behind pace", "Goal reached", "8 movies short" for a year that's over, "Starts on Jan 1, 2027"),
    `goalMeters`, `parseTarget` (whole numbers 1 to 9,999; full-width digits and "1,000" are fine).
  - Store: `goal(year)`, and `saveGoal(year, { movies, hours })` returning an Undo. With neither number the
    goal is taken away (a deletion marker, so it reaches other devices); set again, the same record comes
    back. Fields a newer app version added are kept.
  - `GoalCard` ("2026 goal", Edit or Set a goal) with a bar per target (`charts/Meter`, as Reading Log's: a
    progress bar for screen readers, "5 of 50 movies"), and a sheet: Movies to watch, Hours to watch
    (optional), Save, Cancel and Remove; with both fields empty, Save removes it. Each change says what it did,
    with Undo. Edit waits for the first sync just after opening the app, like a series' Edit.
  - On Stats under "Showing …": the period's year; periods longer than a year, or across two, show this
    year's. A year that's over shows its goal only if it had one, so there's no card to set one afterwards;
    next year's can be set ahead (Custom dates in that year). On Home after Currently watching, once the
    library has movies.

**Step 3: Home I choose**
- New sections: **Pinned** (a Pin button on each movie's page; the newest pin first), **This year's goal**,
  **Didn't finish** (movies I stopped part way, with how far I got), **From your watchlist** (six picks, a new
  set each day, and See all).
- **Customize**, as Reading Log's: tick the sections to show, and move them up or down. Saved in the synced
  settings, so every device shows the same Home. A section only shows when there's something in it.
- Order to start with: Pinned, Currently watching, This year's goal, Watched in the last 12 months, Didn't
  finish, From your watchlist, Recently added, Your library. The card about setting up sync stays on top
  until sync is on.
- **As built (Dec 29, 2026):**
  - `home.ts` is pure: `HOME_SECTIONS` (id, label, about), `homeLayout` (Reading Log's: the saved order, with
    sections the saved list doesn't name put back after the nearest one before them by default; repeats and
    sections it doesn't know left out), `moveSection`, `showSection`, `isDefaultHome`, and `savedLayout`, which
    turns a layout back into what is saved while keeping sections a newer app version added (after the
    section they followed) and any other fields of an entry. Also `didntFinish` (movies whose status is
    Didn't finish, newest first, with their latest stopped viewing), `stoppedLine` ("Stopped Aug 2, 2026, at
    40 of 95 min"), and `watchlistPicks` (six from the watchlist, in an order mixed from the day and the
    movie's id: the same all day, on every device, and a new set tomorrow; a short watchlist is shown whole).
  - Pins: `pinnedAt` on the movie (synced), set and cleared by the pin button beside the heart on the movie's
    page ("Pinned to the top of Home.", with Undo). `library.pinned` lists them newest first. A pin stays
    until taken off by hand (Reading Log unpins a book when it's finished; a favourite movie would lose its
    pin on a rewatch). Under a pinned poster: On watchlist, Watching, Watched or Didn't finish. While Pinned
    is shown, pinned movies aren't repeated in Currently watching or the watchlist picks.
  - Customize (`HomeCustomize`, beside the page's title once the library has movies): Reading Log's sheet, a
    tick and up and down buttons per section, saved at once in the synced settings (`homeSections`); the
    keyboard stays on the section that moves. Reset to usual closes the sheet (messages sit under an open
    sheet, so its Undo can be tapped) and says so, with Undo. Just after opening the app it waits for the first
    sync, so it can't overwrite a newer choice made on another device.
  - The goal section shows its card even with no goal yet (a button to set one); it can be hidden.

### Phase 6: TV shows (plan, Dec 29, 2026; steps 1 and 2 built Dec 29, 2026)

Asked for before the imports, so the IMDb import can bring in rated TV shows instead of skipping them. In
three steps, each published on its own.

**Step 1: TV shows in the library**
- Add finds TV shows as well as movies: by title in any script, a Wikipedia, IMDb, TMDB or Wikidata link to a
  show (TMDB TV links and the bookmark too), or typed in. Details come from Wikidata and Wikipedia, as for movies.
- A show's page, like a movie's: poster and its colour, years ("2019–2023", or "2021–" while it's running),
  number of seasons and episodes, who created it, who's in it, genres, countries, languages; my rating,
  review, notes, favourite, pin, tags, lists; links.
- Statuses as for movies: Want to watch, Currently watching (optionally "up to season 2, episode 5"),
  Watched (the day I finished it), Didn't finish (how far I got).
- The Library shows movies, TV shows or both; search, lists, tags, pins and Home include shows. Stats and the
  goal stay about movies until step 3.
- **As built (Dec 29, 2026):**
  - `shows.ts` (pure, unit-tested): `isShow`, `kindWord`, the Library's `KIND_FILTERS` and `ofKind`,
    `yearsText` ("2019–2023", "2021–", or one year), `sizeText` ("3 seasons, 30 episodes"), `progressWords` /
    `progressText` (a show's "season 2, episode 5", a movie's "40 of 95 min") and `countText` ("8 movies,
    1 TV show"). Schema 4.
  - Wikidata: searches, a person's other works and a series' parts now ask for films and shows together
    (`WORK_FILTER`: a TMDB movie or TV id, or a film or show class). Results say "TV show" when the description
    reads like one (`showDescription`, in several languages); a label-search fallback keeps films and shows
    and leaves people out. `parseMovie` knows a show by its class (TV series, anime and animated series, web
    series, miniseries, TV programme) or, when it isn't one it knows, by having seasons, episodes or a TMDB TV
    id; a TV film stays a film. A show's years come from its start and end times (P580, P582) or first airing;
    a miniseries with no end ended the year it aired; seasons (P2437), episodes (P1113), creators (P170), TMDB
    TV id (P4983). A TMDB TV link (pasted, or from the bookmark) is looked up by P4983, else by the words in
    the link. None of these could be checked against live Wikidata from here: made-up shows only.
  - Adding: `findDuplicate` matches TMDB TV ids, and a title and year only within the same kind.
    `recordsFromDetails` keeps a show's fields and creators (people records with Wikidata ids, as directors);
    a pasted TMDB TV id is kept for shows only, and shows get no Letterboxd link. Typing in: "It's a" Movie or
    TV show; a show asks First year, Last year (empty while running), Seasons, Episodes, Episode length and
    Created by. Changing a show into a movie drops what only shows have.
  - How far: a show's viewing in progress or stopped keeps `stoppedAtSeason` and `stoppedAtEpisode` (not
    minutes); the viewing sheet asks Season and Episode, with "It has 3 seasons, 30 episodes." Finishing clears
    them. Step 2's episode viewings will use `season` and `episode`, so the two never mix.
  - Screens: the show page (facts, Created by, "Delete TV show", TMDB's TV link; one tap is Start watching,
    then Finished it today, then Watch it again); a "TV" mark on posters; the Library's Both / Movies / TV shows
    row (`?type=`, shown once there's a show; shelf counts follow it) and its first tab named "Movies and TV";
    Home's library card counts movies and shows apart; Search's group "Movies and shows"; people pages gain
    Created (and a Creators tab in People when anyone has created a show), and "Their other movies and shows".
    Stats and the goal use `library.films` / `filmViewings` (movies only) and Stats says so once there's a show.
    The CSV exports gain Type, Last year, Seasons, Episodes, Created by, TMDB TV id and how far into a show.
  - Genres: sitcoms count as Comedy, soap operas and telenovelas as Drama.

**Step 2: seasons and episodes**
- Each show's seasons with their episodes: number, title, the day it aired.
- Tick what I've watched: one episode, or several at once ("episodes 1 to 4 today", "all of season 1, day
  not known"). Each episode watched is a viewing of the show with its season and episode number.
- The next episode to watch, and how far I am in each season ("Season 2: 5 of 10").
- A show is Watched once I've seen its last episode (when it has ended), or I say I've finished it.
- **Where episode lists come from (to decide before this step):** Wikidata has every show's details but lists
  episodes only for some, mostly popular English-language ones. TVmaze (api.tvmaze.com) lists episodes for
  most shows: free, no key, no account, no personal details; it would be sent only a show's IMDb id or title,
  and its terms (CC BY-SA) ask for a credit, shown in Settings beside Wikidata's. Recommended: Wikidata for the
  show itself (so the same people link movies and shows), TVmaze for seasons and episodes, found by the
  show's IMDb id. The episode list is kept on the device for offline use, not in `library.json`; only the
  number of episodes in each season is saved with the show.
- **Chosen (Dec 29, 2026): TVmaze.** As built (Dec 29, 2026):
  - Data (schema 5): an episode watched is a viewing with `season` and `episode`; a show keeps `tvmazeId`
    (Wikidata's P8600, or found once) and `seasons` (`[{ number, episodes }]`). Episodes stay out of the
    show's status and its viewings list (`library.viewings` leaves them out; `library.episodeViewings` has
    them); step 3 brings them to the diary, Home and Stats. The CSVs: viewings gain Season and Episode (a
    rewatched episode is a rewatch of that episode only); movies gain Episodes watched.
  - TVmaze (`tvmaze.ts`): found by its number, else the IMDb id (`/lookup/shows`), else an exact title and
    first year (`/search/shows`, only when one show matches); then `/shows/{id}?embed[]=seasons&embed[]=episodes`,
    regular episodes only (specials have no number). Kept in the device-only table `episodeLists`, asked
    again after a day while the show runs, a month once it has ended, or with **Check for new episodes**.
    Tried with real answers: Game of Thrones by IMDb id (8 seasons, 73 episodes), Breaking Bad by title and
    year, The Simpsons by number (38 seasons, 816 episodes, shown in under a second).
  - Rules (`episodes.ts`): ticking an episode of a show I'm not watching starts it (from that day, off the
    watchlist); how far I am moves on to the furthest episode ticked, never back; the last episode of a show
    TVmaze says has ended (or with a last year, without a list) finishes it. Unticking the furthest episode
    moves how far back to the furthest one still ticked. One Undo for each change.
  - Screens: the show page's **Seasons** (Up next with Watched it today; each season with "5 of 10" and a bar,
    the one with the next episode open; episode checkboxes with their titles and days; Mark season N as
    watched), the **Mark episodes as watched** sheet (From and To, when: today, yesterday, another day or I
    don't remember; skips the ones ticked), TVmaze's credit there and in Settings, and messages when TVmaze
    doesn't have a show or the device is offline. A show's size ("8 seasons, 73 episodes") follows TVmaze.
  - Pasting a TVmaze link (`tvmaze.com/shows/82/…`) finds the show on Wikidata by P8600.

**Step 3: TV across the app**
- Diary: episodes on their days ("S2 E5", with the episode's title when known).
- Stats: Movies, TV shows or both (as Reading Log's Books / Fics): episodes watched, shows finished, hours.
- Home: Currently watching shows the next episode. People's pages list their shows too.
- The yearly goal stays about movies (a TV goal could come later).
- **As built (Dec 30, 2026):**
  - Diary (`diary.ts`): a show's episodes on a day make one entry ("Season 1, episodes 1–4, 6", with the
    episode's title when there's one), joined to the show's own viewing when that ended the same day (then
    marked Finished). Episodes alone have no Edit (they're ticked on the show's page) and count apart in the
    month ("2 watched · 8 episodes"). An entry is a rewatch only when every episode in it was seen before.
  - Stats (`stats.ts`, `?type=movie|show`, buttons Both / Movies / TV shows once there's a show): Movies
    watched and Times watched stay movies only; TV adds Episodes watched (from N TV shows), TV shows finished
    and an **Episodes watched each month** chart (new and rewatched episodes, its own axis). Hours add each
    episode at the show's episode length; notes say when a show has no episode length, or was finished with
    no episodes ticked. Ratings, Most watched (with Creators) and Where you watched follow the choice. The
    goal shows only with movies in view.
  - Home: Currently watching shows a show's next episode ("Next: season 2, episode 1 · Fog", from TVmaze's
    list kept on the device, else numbered from the show's seasons) with **Watched** beside it.
  - People: the list counts shows apart ("2 movies, 1 TV show"); person pages already listed shows.
  - Years watched (Library filter, Browse) and the Library's "date watched" sort count episodes' days.
  - Found while building: after waiting for the latest from GitHub, ticking an episode could log it again if
    another device had ticked it meanwhile. Watched (Home, show page) now marks only what's still up next,
    and a tick box skips an episode already ticked, each saying so.

**Built how**
- Shows are records in `movies` with `kind: 'show'` (none = a movie), as Reading Log keeps books and fics in
  one collection: lists, tags, pins, search and the Library work for both, and lists and viewings keep
  pointing by `movieId`. Show-only fields (step 1): `creatorIds`, `endYear`, `seasonCount`, `episodeCount`,
  episode `runtimeMinutes`, `tmdbTvId`. Step 2 adds `seasons` (`[{ number, episodes }]`) and a TVmaze id if
  chosen; episode viewings add `season` and `episode`.
- `library.json`'s `schema` goes up: other devices need the update before they sync again (an older app says
  "saved by a newer version" and keeps its data). Each device updates itself within minutes while open.

### Phase 7: Imports from Letterboxd and IMDb (plan, Dec 29, 2026)

In two steps, each published on its own: (1) Letterboxd, (2) IMDb. Letterboxd first: its diary has the days
I watched; IMDb only has ratings. What step 1 builds (the page, finding movies, checking matches) step 2 reuses.

**Every import**
- Settings → **Import from Letterboxd or IMDb** opens a page of its own (`#/import`): choose the file there.
- It all happens on the device. To find each movie, only its title and year (or IMDb id) go to Wikidata;
  ratings, dates, reviews and lists go nowhere but my own library (and my private `movie-data` by sync).
- **Preview first:** what the file has, what's new, what's already in the library, and what's skipped
  (anything it can't read). Nothing is saved before **Import**; a button offers a backup download first.
- **Finding the movies:** sure matches go in by themselves (an IMDb id Wikidata knows, or the same title and
  year). The rest are listed to check: the best guess with its poster and year, other likely ones, Search
  again, Type it in myself (with the file's title and year), or Skip. It shows how far it has got; choosing
  the same file again continues where it stopped (big libraries take a few minutes).
- **Already in the library:** not added again. Only what's missing is added to them: viewings on days not
  logged yet, and a rating, review or tags where Movie Log has none. Nothing already here is changed or removed.
- **Safe to run again:** the same file twice adds nothing twice (each Letterboxd diary entry keeps its own
  link; IMDb has one rating per movie).
- **After:** what was imported, with **Undo this import** (while on the page). Like other edits, the save
  waits for the latest from my other devices first.
- Neither site records where I watched, so imported viewings have no place; I can add it later.
- The files are read by their column names, and the preview says what it couldn't read, so a change on
  Letterboxd's or IMDb's side can't lose anything silently. (The exact layouts couldn't be checked from the
  build machine: their help pages can't be reached from it. Checks use made-up files in the known layout.)

**Step 1: Letterboxd**
- The file: the Letterboxd website, Settings → Data → Export your data. It downloads a ZIP; choose it as it is
  (no need to unzip).
- **Diary:** each entry becomes a viewing on the day I watched, with the rating I gave that day.
- **Rewatches:** an entry marked as a rewatch, with no earlier viewing known, gets an earlier viewing with no
  day before it, so Stats counts it as a rewatch, as Letterboxd does.
- **Watched without a diary entry:** one viewing with no day ("Day not known").
- **Ratings:** my current rating of each movie. **Tags:** tags on the movie.
- **Reviews:** the newest becomes the movie's review; older ones stay with the viewings they were written
  for, as their notes.
- **Watchlist:** Want to watch, from the day added. **Lists:** my lists, in order, with each movie's note.
- Liked films (hearts), if the export has them, become favourites. Each movie keeps its Letterboxd link.

**Step 2: IMDb**
- The files: on the IMDb website, Export on my Ratings page and on my Watchlist (exact steps when it's built).
- **Ratings:** 1 to 10, halved into stars (7 → 3½ stars, 1 → ½ star). Each rated movie is Watched, with a
  viewing with no day, or on the day I rated it if I tick **Use the day I rated it as the day I watched it**.
- **Watchlist:** Want to watch, from the day added. Other IMDb lists, exported the same way, become lists.
- Rated TV shows come in as shows (phase 6); ratings of single episodes are skipped. TV movies and shorts
  come in as movies.
- IMDb ids find movies exactly; ones Wikidata doesn't know get a title search, to check as in step 1.

## 6. Not possible / changed

| Wish | Result |
|---|---|
| Fetching Letterboxd pages | Letterboxd has no API the app can call: a film link finds the movie through the Letterboxd id Wikidata stores, or becomes a title search; the link is kept. |
| IMDb watch dates | IMDb's export has no watch dates: imported viewings come without a date unless the date rated is used. |
| TMDB for movie details | Its free key needs a name, address and phone number on a form, which I don't want to give. Wikidata and Wikipedia instead (no key); TMDB ids are still saved when Wikidata knows them. |
