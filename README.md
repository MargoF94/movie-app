# Movie Log

A private log of the movies and TV shows I watch: every viewing, ratings, reviews, a watchlist, lists and stats.
It runs entirely in the browser, hosted on GitHub Pages, and installs on an iPhone from Safari. The
library is kept on each device and synced through a private GitHub repository (`movie-data`).
No server, no account, no ads, no trackers.

See [PLAN.md](PLAN.md) for the plan, the data model and what's built.

## Using it

1. Open `https://<your-username>.github.io/movie-app/` in Safari.
2. Install it: Share → **Add to Home Screen**.
3. **Settings → Sync:** your GitHub user name, `movie-data`, and a fine-grained token limited to that
   repository with *Contents: Read and write*. The app shows the steps. Do this once on each device.
4. **Add** a movie or TV show by searching its title (in any language), pasting a Wikipedia, IMDb, Letterboxd or
   TMDB link, or typing it in. Details and posters come from Wikidata and Wikipedia, with no key or account.
   Add it as **Watched** (it asks which day), **Currently watching** or **Want to watch**.
   **Settings → Add from TMDB** has a bookmark that opens this for the movie or show page you're on (TMDB, IMDb,
   Letterboxd or Wikipedia): drag it to the bookmarks bar on a computer, or copy it into Safari on iPhone.
   **TV shows** are marked "TV show" in the results and "TV" on their posters. A show's page has its years
   ("2019–2023", or "2021–" while it's running), seasons and episodes, and who created it. For a show, one
   tap is **Start watching**; how far you are (season and episode) goes in **Edit viewing**, and **Didn't
   finish** asks how far you got. The Library and Stats show **Both**, **Movies** or **TV shows**; the
   yearly goal counts movies only.
   A show's **Seasons** come from [TVmaze](https://www.tvmaze.com/) (free, no key): tick each episode you
   watch, or **Mark several** at once (a range, on a day or "I don't remember"). **Up next** has the next
   episode with **Watched it today**. Ticking an episode starts the show, and its last episode marks a show
   that has ended as watched. The list is kept on the device, so it works offline once seen. Home's
   **Currently watching** shows the next episode, with **Watched** to mark it in one tap, and the diary shows
   the episodes on the days you watched them.
5. **Home** shows your pinned movies, what you're watching, this year's goal, the movies you watched in the
   last 12 months (newest first; **Show all** when there are more than 12), the ones you didn't finish (with
   how far you got), six picks from your watchlist (a new set each day), what you added lately, and what's in
   your library. **Pin** a movie with the pin button beside the heart on its page; it stays until you take it
   off. **Customize** chooses which sections show and in what order, the same on all your devices; **Reset to
   usual** puts it back, with Undo.
6. **Statuses:** on a movie's page, the status button changes it: Want to watch, Currently watching, Watched,
   Didn't finish (with how far you got), or Watched it again. Every viewing is listed there to edit or delete,
   and the Library has a tab for each status.
7. **Logging:** **Log a viewing** on a movie's page logs it for today at your usual place (Settings), in one tap;
   **Add details** in the message that follows adds where, who with, the format, your rating that day and a note.
   Services, cinemas and the people you watch with are offered in dropdowns once you've used them.
8. **Rating and reviews:** half stars from ½ to 5 (tap a star's left or right half; tap again to clear). The
   movie's rating is what you think now; each viewing keeps the rating from that day. Reviews and notes take
   Markdown, with `||spoilers||` hidden until tapped, and a review can be hidden whole. The heart marks a favourite.
9. **People:** every director, writer and actor on a movie's page opens their page: their movies in your
   library by role, how many you've watched and your average rating, and (for people on Wikidata) a short bio,
   a photo and their other movies, which you can add from there.
10. **A movie's page** takes its poster's colour: a soft wash behind the top, and links and buttons in a shade of
   it (a drawn poster colours the wash only). A movie in a series shows the previous and next ones in your library.
11. **Library:** a tab for each status, and **Sort and filter** for the order and the filters (year watched,
   decade, genre, tag, country, language, your rating, where and which service), each choice showing how many
   movies it leaves. Posters or a list: each device remembers which. **Select** picks several movies to change
   their tags, genres, series or lists together, with Undo. On a movie's page, a genre or tag shows the Library
   filtered by it; tags are added in Edit details or with Select.
12. **Lists:** Library → Lists. Make a list (optionally numbered, as a ranking), add movies from a movie's
   page (Add to a list) or several at once with Select. On a list, **Edit list** lets you drag movies into
   order (or use Move up and Move down), write a note for each, take movies off (with Undo), rename or describe
   it, or delete it (asks first, then Undo).
13. **Browsing:** the row of links at the top of the Library. **People**: everyone in your movies, most watched
   first (or A to Z), one role at a time, found by name in any script. **Series**: each series with how many
   you have and have watched; a series' page lists its movies in order, takes notes, and (for series on
   Wikidata) shows the rest of the series to add. A movie's series name opens it. **Genres**, **Tags**,
   **Countries**, **Languages** and **Decades** each list theirs with counts and open the Library filtered.
14. **Diary:** a month calendar with a small poster on each day you watched something (Previous, Next and
   Today; the arrow keys work too), or a list by month, newest first. Tap a day to see what you watched, edit
   a viewing, or **Log a viewing on this day**: pick a movie from your library (the watchlist first), or
   **Find a new movie** to add one watched that day. Weeks start on the day set in Settings. A show's
   episodes on a day show as one entry ("Season 1, episodes 1–4"), with the episode's title when there's one;
   you tick and untick them on the show's page.
15. **Search** (top bar on phones, side menu on computers): one box finds titles in any language and script,
   people by any of their names, series, lists, genres and tags, and the words in your reviews and notes.
   Capitals and accents don't matter; words in spoilers are found but stay hidden. It works offline. When
   nothing matches, **Look for it to add it** looks the movie up online.
16. **Stats:** pick a period (this year, last year, the last 12 months, this month, all time or your own
   dates) to see how many movies you watched, how many times (new and rewatched), the hours, the ones you
   didn't finish and your average rating; a chart of each month (or day, or year), your ratings spread, your
   most watched directors, actors, genres, countries, languages and decades, and where you watched. Tap a
   column for its numbers; **Show table** lists them all. Names open their page, and the rest open those
   movies in the Library. Once you have a TV show, **Both**, **Movies** or **TV shows** choose what's counted:
   TV adds the episodes you watched (with their own chart), the shows you finished, each episode's length in
   the hours, and the shows' creators.
17. **Yearly goal** (on Stats and Home): **Set a goal** for a number of movies, and hours if you like. A bar
   shows how far you are ("24 of 30") and whether you're ahead of or behind an even pace through the year.
   Each movie counts once, so rewatches don't add to the movies goal; every viewing counts towards hours.
   Stats shows the goal of the year you're looking at (a year that's over only if it had one). **Edit** changes
   or removes it, with Undo.
18. **Settings → Backup and export:** download the whole library as one file, import it back, or export
   movies and viewings as CSV for spreadsheets.

New versions install themselves; **Settings → Check for updates** looks straight away.

Movie details are from [Wikidata](https://www.wikidata.org) (CC0); summaries and posters from
[Wikipedia](https://www.wikipedia.org) (summaries under CC BY-SA 4.0, credited on each movie).

## Development

```sh
npm install
npm run dev           # local dev server
npm run check         # type check (svelte-check)
npm test              # unit tests (Vitest)
npm run build         # production build into dist/
npm run test:browser  # browser checks on the build (Playwright)
```

Every push is checked, tested and built by `.github/workflows/deploy.yml`; only the default branch is
published to GitHub Pages, and only when everything passes. Tests and screenshots use made-up movies
(`tests/fixtures/sample-library.json`, `tests/fixtures/wikidata.ts`); personal data never goes into this repository.
