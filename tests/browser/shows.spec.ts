// Browser checks for TV shows: adding them from Wikidata, by a TMDB link and by typing them in; their
// page, how far I am, and where they show in the app (Library, Home, Search, a person's page). Made-up
// shows and movies only (tests/fixtures/wikidata.ts and sample-library.json); nothing real is contacted.
import { expect, test, type Page } from '@playwright/test';
import { ORBIT_SUMMARY, type FakeWiki } from '../fixtures/wikidata';
import { fakeGitHub, fakeWiki, importSample, phone, smallTargets, toast, watchErrors } from './helpers';

const WIKI: FakeWiki = {
  search: (q) => (/lantern/i.test(q) ? ['Q900003', 'Q900002'] : q.startsWith('haswbstatement:P4983=900003 ') ? ['Q900003'] : []),
  summaries: {
    'en.wikipedia.org:Lantern_Street_(TV_series)': {
      ...ORBIT_SUMMARY,
      extract: 'Lantern Street is a Japanese television drama series created by Haru Sato.',
    },
  },
};

async function searchFor(page: Page, text: string) {
  await page.getByLabel('Title or link').fill(text);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
}

/** Every visible control has a name; none is too small to tap; nothing is wider than the screen. */
async function checkControls(page: Page) {
  const controls = page.locator('main').locator('button, a[href], input:not([type=hidden]):not([type=file]), select, textarea, summary');
  for (const c of await controls.all()) {
    if (await c.isVisible()) await expect(c).toHaveAccessibleName(/\S/);
  }
  expect(await smallTargets(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

/** A movie's viewings as the device's database has them (a change is saved a moment after it shows). */
const savedViewings = (page: Page, movieId: string) =>
  page.evaluate(
    (movieId) =>
      new Promise<Record<string, unknown>[]>((resolve, reject) => {
        const open = indexedDB.open('movie-app');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('viewings').objectStore('viewings').getAll();
          all.onerror = () => reject(all.error);
          all.onsuccess = () => {
            resolve((all.result as Record<string, unknown>[]).filter((v) => v.movieId === movieId));
            open.result.close();
          };
        };
      }),
    movieId,
  );

/** The Stats numbers, as read on screen. */
const statNumbers = (page: Page) => page.locator('dl.numbers').innerText();

test('finds a TV show, adds it as currently watching, and keeps how far I am', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  // Stats before there's any show, to compare.
  await page.goto('./#/stats?period=all');
  await expect(page.locator('dl.numbers')).toContainText('Movies watched');
  const before = await statNumbers(page);
  await expect(page.getByRole('group', { name: 'Movies or TV shows' })).toHaveCount(0);

  const seen = await fakeWiki(page, WIKI);
  await page.goto('./#/add');
  await expect(page.getByRole('heading', { level: 1, name: 'Add a movie or TV show' })).toBeVisible();
  await searchFor(page, 'Lantern');
  const results = page.getByRole('list').filter({ has: page.getByRole('button', { name: /Lantern Street/ }) });
  await expect(results.getByRole('button')).toHaveCount(2);
  // The show is marked; the movie isn't.
  await expect(results.getByRole('button', { name: /Lantern Street/ })).toContainText('TV show');
  await expect(results.getByRole('button', { name: /Paper Fox/ })).not.toContainText('TV show');
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('show-results.png') });

  await results.getByRole('button', { name: /Lantern Street/ }).click();
  const preview = page.getByRole('region', { name: 'Lantern Street' });
  await expect(preview).toContainText('TV show · 2019–2023 · 3 seasons, 30 episodes · 50 min an episode · Japan');
  await expect(preview).toContainText('Created by Haru Sato');
  await expect(preview).toContainText('Lantern Street is a Japanese television drama series');
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('show-preview.png') });
  await preview.getByRole('group', { name: 'Add as' }).getByRole('button', { name: 'Currently watching' }).click();
  await expect(toast(page, 'Added “Lantern Street” as currently watching.')).toBeVisible();
  await toast(page, 'Added “Lantern Street”').getByRole('button', { name: 'Open' }).click();

  // Its page: a show's facts, who created it, and a start (not a finish) for one tap.
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Lantern Street' })).toBeVisible();
  await expect(main).toContainText('TV show · 2019–2023 · 3 seasons, 30 episodes · 50 min an episode · Japan');
  await expect(main.getByRole('link', { name: 'Haru Sato' }).first()).toBeVisible();
  // Under the title, who created it; the crew lists the directors of some episodes too.
  await expect(main.locator('header')).toContainText('Created by Haru Sato');
  await expect(main.locator('header')).not.toContainText('Directed by');
  await expect(main.locator('dt', { hasText: 'Created by' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Status: Currently watching' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Finished it today' })).toBeVisible();
  await expect(main.getByRole('link', { name: /TMDB/ })).toHaveAttribute('href', 'https://www.themoviedb.org/tv/900003');
  await expect(main.getByRole('link', { name: /IMDb/ })).toHaveAttribute('href', 'https://www.imdb.com/title/tt9000003/');
  await expect(main.getByRole('link', { name: /Letterboxd/ })).toHaveCount(0);

  // How far I am: a season and an episode, checked for whole numbers.
  const viewings = main.getByRole('region', { name: 'Your viewings' });
  await viewings.getByRole('button', { name: /^Edit viewing/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit viewing' });
  const far = sheet.getByRole('group', { name: 'How far are you? (optional)' });
  await expect(sheet).toContainText('It has 3 seasons, 30 episodes.');
  await expect(sheet.getByLabel(/minutes/)).toHaveCount(0);
  await far.getByLabel('Season').fill('two');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByText('The season should be a whole number, such as 2.')).toBeVisible();
  await far.getByLabel('Season').fill('2');
  await far.getByLabel('Episode').fill('5');
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('show-how-far.png') });
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(viewings).toContainText('up to season 2, episode 5');
  const id = page.url().split('/movie/')[1];
  await expect.poll(async () => (await savedViewings(page, id)).map((v) => [v.outcome, v.stoppedAtSeason, v.stoppedAtEpisode])).toEqual([['watching', 2, 5]]);
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('show-page.png'), fullPage: true });

  // Home: currently watching, with how far; the library card counts movies and shows apart.
  await page.goto('./');
  const watching = page.getByRole('region', { name: 'Currently watching' });
  await expect(watching.getByRole('link', { name: /Lantern Street/ })).toBeVisible();
  await expect(watching).toContainText('up to season 2, episode 5');
  await expect(page.getByRole('link', { name: '8 movies' })).toHaveAttribute('href', '#/library?type=movie');
  await expect(page.getByRole('link', { name: '1 TV show' })).toHaveAttribute('href', '#/library?type=show');

  // The Library: Both, Movies or TV shows; the show's poster is marked TV.
  await page.getByRole('link', { name: '1 TV show' }).click();
  await expect(page.getByRole('navigation', { name: 'Browse your library' }).getByRole('link', { name: 'Movies and TV' })).toHaveAttribute('aria-current', 'page');
  const types = page.getByRole('group', { name: 'Movies or TV shows' });
  await expect(types.getByRole('button', { name: 'TV shows' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status').filter({ hasText: '1 TV show ·' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Lantern Street/ })).toBeVisible();
  await expect(page.locator('main .poster .tv')).toHaveCount(1);
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('library-shows.png') });
  await types.getByRole('button', { name: 'Movies' }).click();
  await expect(page.getByRole('status').filter({ hasText: '8 movies ·' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Lantern Street/ })).toHaveCount(0);
  await types.getByRole('button', { name: 'Both' }).click();
  await expect(page.getByRole('status').filter({ hasText: '8 movies, 1 TV show ·' })).toBeVisible();
  await expect(page.locator('main .poster .tv')).toHaveCount(1);

  // Search finds it as a show, with its years and creator.
  await page.goto('./#/search');
  await page.getByRole('searchbox').fill('lantern street');
  const found = page.getByRole('region', { name: 'Movies and shows' });
  await expect(found.getByRole('link', { name: /Lantern Street/ })).toContainText('TV show · 2019–2023 · Haru Sato · Currently watching');

  // Its creator's page lists it under Created.
  await page.goto(`./#/movie/${id}`);
  await main.getByRole('link', { name: 'Haru Sato' }).first().click();
  await expect(main.getByRole('heading', { level: 1, name: 'Haru Sato' })).toBeVisible();
  const created = main.getByRole('region', { name: /^Created/ });
  await expect(created.getByRole('link', { name: /Lantern Street/ })).toContainText('TV show · 2019–2023');
  await expect(main).toContainText('1 TV show in your library');

  // Finishing it today: Stats count it as a show; Movies alone are as before.
  await page.goto(`./#/movie/${id}`);
  await main.getByRole('button', { name: 'Finished it today' }).click();
  await expect(toast(page, 'Marked as watched today.')).toBeVisible();
  await expect(main.getByRole('button', { name: 'Status: Watched' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Watch it again' })).toBeVisible();
  await page.goto('./#/stats?period=all');
  const kinds = page.getByRole('group', { name: 'Movies or TV shows' });
  await expect(kinds.getByRole('button', { name: 'Both' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('dl.numbers')).toContainText('TV shows finished');
  // Finished without ticking its episodes: no hours, and it says so.
  await expect(page.getByText('1 TV show you finished has no episodes ticked, so it adds no hours.')).toBeVisible();
  await kinds.getByRole('button', { name: 'Movies' }).click();
  await expect(page.locator('dl.numbers')).not.toContainText('TV shows finished');
  expect(await statNumbers(page)).toBe(before);

  // Only Wikimedia was asked.
  expect(seen.elsewhere).toEqual([]);
  expect(seen.withCredentials).toEqual([]);
  expect(errors).toEqual([]);
});

test('a TMDB TV link finds the show at once', async ({ page }) => {
  const errors = watchErrors(page);
  await fakeWiki(page, WIKI);
  await page.goto('./#/add');
  await searchFor(page, 'https://www.themoviedb.org/tv/900003-lantern-street?language=en-US');
  const preview = page.getByRole('region', { name: 'Lantern Street' });
  await expect(preview).toContainText('TV show · 2019–2023');
  await preview.getByRole('button', { name: 'Want to watch' }).click();
  await expect(toast(page, 'Added “Lantern Street” to your watchlist.')).toBeVisible();
  await expect(preview).toContainText('In your library: want to watch');
  // Searching again by title knows it's there.
  await searchFor(page, 'Lantern');
  await expect(page.getByRole('button', { name: /Lantern Street/ })).toContainText('In your library');
  // The one tap on a show I haven't started: start watching it today.
  await page.goto('./#/library?type=show');
  await page.getByRole('link', { name: /Lantern Street/ }).click();
  await page.getByRole('main').getByRole('button', { name: 'Start watching' }).click();
  await expect(toast(page, 'Marked as currently watching, from today.')).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: 'Status: Currently watching' })).toBeVisible();
  await toast(page, 'Marked as currently watching').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('main').getByRole('button', { name: 'Status: Want to watch' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('types a TV show in, with its years, seasons and creators', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto('./#/add');
  await page.getByRole('link', { name: 'Type it in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Type a movie or TV show in' })).toBeVisible();
  // A movie's fields first; a show's once I say it's one.
  await expect(page.getByLabel('Directed by')).toBeVisible();
  await page.getByText('TV show', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'TV show' })).toBeChecked();
  await expect(page.getByLabel('Directed by')).toHaveCount(0);
  for (const label of ['First year', 'Last year', 'Seasons', 'Episodes', 'Episode length (minutes)', 'Created by']) {
    await expect(page.getByLabel(label, { exact: true })).toBeVisible();
  }
  // The choice is big enough to tap.
  for (const pill of await page.locator('.kinds .kind').all()) expect((await pill.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('type-in-show.png'), fullPage: true });

  await page.getByLabel('Title', { exact: true }).fill('Moonlight Ferry');
  await page.getByLabel('First year', { exact: true }).fill('2021');
  await page.getByLabel('Last year', { exact: true }).fill('2019');
  await page.getByRole('button', { name: 'Want to watch' }).click();
  await expect(page.getByText('The last year can’t come before the first.')).toBeVisible();
  await page.getByLabel('Last year', { exact: true }).fill('');
  await page.getByLabel('Episodes', { exact: true }).fill('four');
  await page.getByRole('button', { name: 'Want to watch' }).click();
  await expect(page.getByText('The number of episodes should be a whole number, such as 3.')).toBeVisible();
  await page.getByLabel('Episodes', { exact: true }).fill('4');
  await page.getByLabel('Episode length (minutes)', { exact: true }).fill('58');
  await page.getByLabel('Created by', { exact: true }).fill('Ada Holm');
  await page.getByRole('button', { name: 'Want to watch' }).click();

  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Moonlight Ferry' })).toBeVisible();
  // Still running: no last year.
  await expect(main).toContainText('TV show · 2021– · 4 episodes · 58 min an episode');
  await expect(main.getByRole('link', { name: 'Ada Holm' }).first()).toBeVisible();
  await expect(main.getByRole('button', { name: 'Start watching' })).toBeVisible();

  // Edit details opens it as a show; making it a movie drops what only shows have.
  await main.getByRole('link', { name: 'Edit details' }).click();
  await expect(page.getByRole('radio', { name: 'TV show' })).toBeChecked();
  await expect(page.getByLabel('Episodes', { exact: true })).toHaveValue('4');
  await page.getByText('Movie', { exact: true }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(main.getByRole('heading', { level: 1, name: 'Moonlight Ferry' })).toBeVisible();
  await expect(main).not.toContainText('TV show');
  await expect(main).toContainText('2021 · 58 min');
  await expect(main.getByRole('button', { name: 'Log a viewing' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a show’s Didn’t finish asks how far by season and episode', async ({ page }, info) => {
  test.skip(!phone(info), 'on phones only: the computer screen adds nothing here');
  const errors = watchErrors(page);
  await fakeWiki(page, WIKI);
  await page.goto('./#/add');
  await searchFor(page, 'https://www.themoviedb.org/tv/900003');
  await page.getByRole('region', { name: 'Lantern Street' }).getByRole('button', { name: 'Currently watching' }).click();
  await toast(page, 'Added “Lantern Street”').getByRole('button', { name: 'Open' }).click();
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Status: Currently watching' }).click();
  await page.getByRole('menuitemradio', { name: /Didn’t finish/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Didn’t finish' });
  const far = sheet.getByRole('group', { name: 'How far did you get? (optional)' });
  await far.getByLabel('Season').fill('1');
  await far.getByLabel('Episode').fill('3');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'season 1, episode 3')).toBeVisible();
  await expect(main.getByRole('region', { name: 'Your viewings' })).toContainText('stopped at season 1, episode 3');
  await page.goto('./');
  await expect(page.getByRole('region', { name: 'Didn’t finish' })).toContainText('season 1, episode 3');
  expect(errors).toEqual([]);
});

/** Lantern Street on TVmaze, made up: two seasons, three episodes then two. */
const TVMAZE_LANTERN = {
  id: 900003,
  name: 'Lantern Street',
  premiered: '2019-04-07',
  status: 'Ended',
  _embedded: {
    seasons: [
      { number: 1, name: '', premiereDate: '2019-04-07', endDate: '2019-04-21' },
      { number: 2, name: '', premiereDate: '2020-04-05', endDate: '2020-04-12' },
    ],
    episodes: [
      { season: 1, number: 1, name: 'The Lamplighter', type: 'regular', airdate: '2019-04-07', runtime: 50 },
      { season: 1, number: 2, name: 'Paper Moons', type: 'regular', airdate: '2019-04-14', runtime: 50 },
      { season: 1, number: 3, name: 'Last Tram', type: 'regular', airdate: '2019-04-21', runtime: 50 },
      { season: 2, number: 1, name: 'Fog', type: 'regular', airdate: '2020-04-05', runtime: 50 },
      { season: 2, number: 2, name: 'Home', type: 'regular', airdate: '2020-04-12', runtime: 50 },
    ],
  },
};
const WITH_EPISODES: FakeWiki = { ...WIKI, tvmaze: { '/shows/900003?embed[]=seasons&embed[]=episodes': TVMAZE_LANTERN } };

test('ticks a show’s episodes from TVmaze’s list, up to its last one', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00Z'));
  const seen = await fakeWiki(page, WITH_EPISODES);
  await page.goto('./#/add');
  await searchFor(page, 'https://www.themoviedb.org/tv/900003-lantern-street');
  const preview = page.getByRole('region', { name: 'Lantern Street' });
  await preview.getByRole('button', { name: 'Want to watch' }).click();
  await toast(page, 'Added “Lantern Street” to your watchlist.').getByRole('button', { name: 'Open' }).click();

  const main = page.getByRole('main');
  const seasons = main.getByRole('region', { name: 'Seasons' });
  const season = (n: number) => seasons.locator('details.season').filter({ has: page.locator('summary', { hasText: `Season ${n}` }) });
  await expect(season(1).locator('summary')).toContainText('Season 1 · 2019');
  await expect(season(1).locator('summary')).toContainText('0 of 3');
  await expect(season(2).locator('summary')).toContainText('0 of 2');
  await expect(seasons).toContainText('Episodes from TVmaze (CC BY-SA).');
  await expect(seasons.getByRole('link', { name: 'TVmaze' })).toHaveAttribute('href', 'https://www.tvmaze.com/shows/900003');
  // The first season not finished is open; the other one isn't.
  await expect(season(1)).toHaveAttribute('open', '');
  await expect(season(2)).not.toHaveAttribute('open', '');
  // The show page's size follows TVmaze's list now: 2 seasons, 5 episodes.
  await expect(main.locator('header')).toContainText('2 seasons, 5 episodes');

  // Ticking the first episode starts the show.
  await season(1).getByRole('checkbox', { name: /^Episode 1 The Lamplighter/ }).check();
  await expect(toast(page, 'Marked season 1, episode 1 as watched today, and “Lantern Street” as currently watching.')).toBeVisible();
  await expect(main.getByRole('button', { name: 'Status: Currently watching' })).toBeVisible();
  await expect(season(1).locator('summary')).toContainText('1 of 3');

  // Up next, one tap.
  const next = seasons.locator('.next');
  await expect(next).toContainText('Up next');
  await expect(next).toContainText('Season 1, episode 2 · Paper Moons');
  await next.getByRole('button', { name: 'Watched it today' }).click();
  await expect(toast(page, 'Marked season 1, episode 2 as watched today.')).toBeVisible();
  await expect(next).toContainText('Season 1, episode 3 · Last Tram');
  await expect(main.getByRole('region', { name: 'Your viewings' })).toContainText('up to season 1, episode 2');

  // Unticking, with Undo.
  const second = season(1).getByRole('checkbox', { name: /^Episode 2 Paper Moons/ });
  await second.uncheck();
  await expect(toast(page, 'Unticked season 1, episode 2.')).toBeVisible();
  await expect(main.getByRole('region', { name: 'Your viewings' })).toContainText('up to season 1, episode 1');
  await toast(page, 'Unticked season 1, episode 2.').getByRole('button', { name: 'Undo' }).click();
  await expect(second).toBeChecked();
  await expect(main.getByRole('region', { name: 'Your viewings' })).toContainText('up to season 1, episode 2');

  // A whole season at once, the day not known: its last episode is the show's, so it's finished.
  await season(2).locator('summary').click();
  await season(2).getByRole('button', { name: 'Mark season 2 as watched' }).click();
  const sheet = page.getByRole('dialog', { name: 'Mark episodes as watched' });
  await expect(sheet.getByLabel('From', { exact: true })).toHaveValue('2:1');
  await expect(sheet.getByLabel('To', { exact: true })).toHaveValue('2:2');
  await sheet.getByLabel('I don’t remember').check();
  await expect(sheet).toContainText('2 episodes to mark.');
  if (info.project.name === 'phone-dark') await page.screenshot({ path: info.outputPath('mark-several.png') });
  await sheet.getByRole('button', { name: 'Mark 2 episodes' }).click();
  const finished = 'Marked 2 episodes as watched. That was the last episode, so “Lantern Street” is marked as watched.';
  await expect(toast(page, finished)).toBeVisible();
  await expect(main.getByRole('button', { name: 'Status: Watched' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Watch it again' })).toBeVisible();
  await expect(season(2).locator('summary')).toContainText('2 of 2');
  await expect(seasons.locator('.next')).toHaveCount(0);
  await toast(page, finished).getByRole('button', { name: 'Undo' }).click();
  await expect(main.getByRole('button', { name: 'Status: Currently watching' })).toBeVisible();
  await expect(season(2).locator('summary')).toContainText('0 of 2');

  // Marking a range: from the next episode, skipping the ones ticked, on another day.
  await seasons.getByRole('button', { name: 'Mark several' }).click();
  await expect(sheet.getByLabel('From', { exact: true })).toHaveValue('1:3');
  await sheet.getByLabel('From', { exact: true }).selectOption('1:1');
  await sheet.getByLabel('To', { exact: true }).selectOption('2:1');
  await expect(sheet).toContainText('2 episodes to mark. The ones you’ve already ticked stay as they are.');
  await sheet.getByLabel('Another day').check();
  await sheet.getByLabel('Day', { exact: true }).fill('2026-12-20');
  await sheet.getByRole('button', { name: 'Mark 2 episodes' }).click();
  await expect(toast(page, 'Marked 2 episodes as watched on Dec 20, 2026.')).toBeVisible();
  await expect(seasons.locator('.next')).toContainText('Season 2, episode 2 · Home');
  if (info.project.name === 'phone-dark') {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: info.outputPath('seasons.png'), fullPage: true });
  }
  await checkControls(page);

  // Episodes are kept apart from the show's own viewings: one viewing, four episodes.
  const id = new URL(page.url()).hash.split('/').pop()!;
  await expect.poll(async () => (await savedViewings(page, id)).filter((v) => !v.deleted).length).toBe(5);
  const saved = (await savedViewings(page, id)).filter((v) => !v.deleted);
  expect(saved.filter((v) => v.episode === undefined).map((v) => [v.outcome, v.stoppedAtSeason, v.stoppedAtEpisode])).toEqual([['watching', 2, 1]]);
  expect(saved.filter((v) => v.episode !== undefined).map((v) => `${v.season}:${v.episode} ${v.date}`).sort()).toEqual([
    '1:1 2026-12-29',
    '1:2 2026-12-29',
    '1:3 2026-12-20',
    '2:1 2026-12-20',
  ]);

  // After a reload the list comes from the device, without asking TVmaze again.
  const asked = seen.requests.filter((u) => u.startsWith('https://api.tvmaze.com/')).length;
  expect(asked).toBe(1);
  await page.reload();
  await expect(season(1).locator('summary')).toContainText('3 of 3');
  await expect(seasons.locator('.next')).toContainText('Season 2, episode 2 · Home');
  expect(seen.requests.filter((u) => u.startsWith('https://api.tvmaze.com/')).length).toBe(asked);
  expect(seen.elsewhere).toEqual([]);
  expect(seen.withCredentials).toEqual([]);
  expect(errors).toEqual([]);
});

test('a show TVmaze doesn’t have, and being offline, are said plainly', async ({ page, context }) => {
  const errors = watchErrors(page);
  await fakeWiki(page, WIKI);
  await page.goto('./#/add');
  await searchFor(page, 'https://www.themoviedb.org/tv/900003-lantern-street');
  await page.getByRole('region', { name: 'Lantern Street' }).getByRole('button', { name: 'Want to watch' }).click();
  await toast(page, 'Added “Lantern Street” to your watchlist.').getByRole('button', { name: 'Open' }).click();
  const seasons = page.getByRole('main').getByRole('region', { name: 'Seasons' });
  await expect(seasons).toContainText('TVmaze doesn’t seem to have this show, so there’s no episode list.');
  await expect(seasons.getByRole('checkbox')).toHaveCount(0);
  // Offline, typing a show in: its page says why there's no list, and asks nothing.
  await page.goto('./#/add');
  await page.getByRole('link', { name: 'Type it in' }).click();
  await page.getByText('TV show', { exact: true }).click();
  await page.getByLabel('Title', { exact: true }).fill('Moonlight Ferry');
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Want to watch' }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'Moonlight Ferry' })).toBeVisible();
  await expect(seasons).toContainText('You’re offline. The episode list appears when you’re back online.');
  await context.setOffline(false);
  expect(errors).toEqual([]);
});

/** Adds the made-up show and marks its episodes 1 and 2 as watched on Dec 20. */
async function watchedTwo(page: Page) {
  await page.goto('./#/add');
  await searchFor(page, 'https://www.themoviedb.org/tv/900003-lantern-street');
  await page.getByRole('region', { name: 'Lantern Street' }).getByRole('button', { name: 'Want to watch' }).click();
  await toast(page, 'Added “Lantern Street” to your watchlist.').getByRole('button', { name: 'Open' }).click();
  const main = page.getByRole('main');
  // Episodes 1 and 2 on Dec 20.
  await main.getByRole('region', { name: 'Seasons' }).getByRole('button', { name: 'Mark several' }).click();
  const sheet = page.getByRole('dialog', { name: 'Mark episodes as watched' });
  await sheet.getByLabel('To', { exact: true }).selectOption('1:2');
  await sheet.getByLabel('Another day').check();
  await sheet.getByLabel('Day', { exact: true }).fill('2026-12-20');
  await sheet.getByRole('button', { name: 'Mark 2 episodes' }).click();
  await expect(toast(page, 'Marked 2 episodes as watched on Dec 20, 2026, and “Lantern Street” as currently watching.')).toBeVisible();
}

const watchingRow = (page: Page) =>
  page.getByRole('region', { name: 'Currently watching' }).getByRole('listitem').filter({ hasText: 'Lantern Street' });

test('a show’s episodes on Home, in the diary, in Stats and in the People list', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00Z'));
  await importSample(page);
  const seen = await fakeWiki(page, WITH_EPISODES);
  await watchedTwo(page);
  const main = page.getByRole('main');

  // Home: the next episode, with its title, and one tap to watch it.
  await page.getByRole('navigation').getByRole('link', { name: 'Home' }).filter({ visible: true }).click();
  const row = watchingRow(page);
  await expect(row).toContainText('Since Dec 20, 2026');
  await expect(row).toContainText('Next: season 1, episode 3 · Last Tram');
  await expect(row).not.toContainText('up to');
  const watched = row.getByRole('button', { name: 'Watched season 1, episode 3 of “Lantern Street” today' });
  await watched.click();
  const marked = toast(page, 'Marked season 1, episode 3 as watched today.');
  await expect(marked).toBeVisible();
  await expect(row).toContainText('Next: season 2, episode 1 · Fog');
  await marked.getByRole('button', { name: 'Undo' }).click();
  await expect(row).toContainText('Next: season 1, episode 3 · Last Tram');
  await watched.click();
  await expect(row).toContainText('Next: season 2, episode 1 · Fog');
  await checkControls(page);
  if (info.project.name === 'phone-dark') {
    await expect(page.locator('.toast')).toHaveCount(0, { timeout: 15000 });
    await page.screenshot({ path: info.outputPath('home-next.png') });
  }

  // The diary: the episodes on their days, one entry a show a day.
  await page.goto('./#/diary?d=2026-12-20');
  await expect(page.getByRole('gridcell', { name: 'Sunday, December 20, 1 TV show' })).toBeVisible();
  const dec20 = page.getByRole('region', { name: 'Sunday, December 20' });
  const entry = dec20.getByRole('listitem').filter({ hasText: 'Lantern Street' });
  await expect(entry).toContainText('Season 1, episodes 1, 2');
  // Episodes are changed on the show's page: nothing to edit here.
  await expect(entry.getByRole('button')).toHaveCount(0);
  await expect(page.locator('.count')).toHaveText('3 episodes');
  await page.getByRole('button', { name: 'Today' }).click();
  const today = page.getByRole('region', { name: 'Tuesday, December 29 · Today' });
  await expect(today.getByRole('listitem').filter({ hasText: 'Lantern Street' })).toContainText('Season 1, episode 3 · Last Tram');
  await checkControls(page);
  if (info.project.name === 'phone-dark') await page.screenshot({ path: info.outputPath('diary-episodes.png'), fullPage: true });
  await page.goto('./#/diary?view=list');
  const december = page.getByRole('region', { name: 'December 2026' });
  await expect(december).toContainText('3 episodes');
  await expect(december.getByRole('listitem').filter({ hasText: 'Lantern Street' })).toHaveCount(2);

  // Stats: both, then TV shows alone (no goal: it's about movies), then movies alone.
  await page.goto('./#/stats');
  const kinds = page.getByRole('group', { name: 'Movies or TV shows' });
  const numbers = page.locator('dl.numbers');
  await expect(numbers).toContainText('Episodes watched 3 from 1 TV show');
  await expect(numbers).toContainText('Movies watched');
  const episodesChart = main.locator('figure.chart').filter({ has: page.getByRole('heading', { name: 'Episodes watched each month', exact: true }) });
  await expect(episodesChart).toBeVisible();
  await expect(main.locator('figure.chart').filter({ has: page.getByRole('heading', { name: 'Movies watched each month', exact: true }) })).toBeVisible();
  await expect(page.getByRole('region', { name: '2026 goal' })).toBeVisible();
  await kinds.getByRole('button', { name: 'TV shows' }).click();
  await expect(page).toHaveURL(/type=show/);
  await expect(numbers).not.toContainText('Movies watched');
  await expect(numbers).toContainText('Episodes watched 3');
  await expect(page.getByRole('region', { name: '2026 goal' })).toHaveCount(0);
  await expect(main.locator('section.bars').filter({ has: page.getByRole('heading', { name: 'Creators', exact: true }) })).toContainText('Haru Sato');
  await checkControls(page);
  if (info.project.name === 'phone-dark') await page.screenshot({ path: info.outputPath('stats-tv.png'), fullPage: true });
  await kinds.getByRole('button', { name: 'Movies' }).click();
  await expect(numbers).not.toContainText('Episodes watched');
  await expect(episodesChart).toHaveCount(0);

  // The People list counts the show apart.
  await page.goto('./#/people');
  await expect(main.getByRole('link', { name: /^Haru Sato/ })).toContainText('1 TV show');
  expect(seen.elsewhere).toEqual([]);
  expect(errors).toEqual([]);
});

type Repo = Awaited<ReturnType<typeof fakeGitHub>>;
const episodesIn = (text: string) => (JSON.parse(text).viewings as Record<string, unknown>[]).filter((v) => v.season && !v.deleted);

/** Another device ticks episodes of the made-up show at `at`, and moves the show on (or finishes it). */
function otherDevice(repo: Repo, at: string, eps: [number, number][], finished = false) {
  const theirs = JSON.parse(repo.file!.text);
  const show = theirs.movies.find((m: { title: string }) => m.title === 'Lantern Street');
  const watching = theirs.viewings.find((v: Record<string, unknown>) => v.movieId === show.id && v.outcome === 'watching');
  const [season, episode] = eps[eps.length - 1];
  Object.assign(watching, { stoppedAtSeason: season, stoppedAtEpisode: episode, updatedAt: at });
  if (finished) {
    for (const k of ['outcome', 'stoppedAtSeason', 'stoppedAtEpisode', 'stoppedAtMinutes']) delete watching[k];
    watching.date = '2026-12-29';
  }
  for (const [season, episode] of eps)
    theirs.viewings.push({ id: `other-${season}-${episode}`, movieId: show.id, date: '2026-12-29', season, episode, createdAt: at, updatedAt: at });
  repo.file = { text: JSON.stringify(theirs), sha: repo.file!.sha + 1 };
  return show.id as string;
}

/** Opens the app at `time` (as on a phone taken out of a pocket), with GitHub slow to answer. */
async function openWithGitHubSlow(page: Page, repo: Repo, time: string, url: string) {
  await page.clock.setFixedTime(new Date(time));
  const release = repo.hold();
  await page.goto(url);
  await page.reload();
  return release;
}

test('marking episodes waits for the latest, and doesn’t mark again what another device marked', async ({ page }) => {
  const errors = watchErrors(page);
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00Z'));
  const repo = await fakeGitHub(page);
  await importSample(page);
  await fakeWiki(page, WITH_EPISODES);
  await watchedTwo(page);
  await page.goto('./#/settings');
  await page.getByLabel('GitHub user name').fill('someone');
  await page.getByLabel('Access token', { exact: true }).fill('made-up-token');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByText('Sync is on.')).toBeVisible();
  await expect.poll(() => (repo.file ? episodesIn(repo.file.text).length : 0)).toBe(2);
  const main = page.getByRole('main');

  // A tick box on the show's page: another device ticked episode 3 at 12:30; this one, opened at
  // 13:00, still shows it unticked.
  const id = otherDevice(repo, '2026-12-29T12:30:00.000Z', [[1, 3]]);
  let release = await openWithGitHubSlow(page, repo, '2026-12-29T13:00:00Z', `./#/movie/${id}`);
  const seasons = main.getByRole('region', { name: 'Seasons' });
  const box = seasons.getByRole('checkbox', { name: /^Episode 3 Last Tram/ });
  await expect(box).not.toBeChecked();
  await box.check();
  release();
  await expect(toast(page, 'Another device had already ticked season 1, episode 3.')).toBeVisible();
  await expect(box).toBeChecked();

  // Watched on Home: another device marked the next one at 13:30.
  otherDevice(repo, '2026-12-29T13:30:00.000Z', [[2, 1]]);
  release = await openWithGitHubSlow(page, repo, '2026-12-29T14:00:00Z', './');
  const row = watchingRow(page);
  await expect(row).toContainText('Next: season 2, episode 1 · Fog');
  await row.getByRole('button', { name: 'Watched season 2, episode 1 of “Lantern Street” today' }).click();
  release();
  await expect(toast(page, 'Nothing was marked, because “Lantern Street” changed on another device. Up next is now season 2, episode 2.')).toBeVisible();
  await expect(row).toContainText('Next: season 2, episode 2 · Home');

  // Watched it today on the show's page: another device marked the last one at 14:30, finishing it.
  otherDevice(repo, '2026-12-29T14:30:00.000Z', [[2, 2]], true);
  release = await openWithGitHubSlow(page, repo, '2026-12-29T15:00:00Z', `./#/movie/${id}`);
  await expect(seasons).toContainText('Season 2, episode 2 · Home');
  await seasons.getByRole('button', { name: 'Watched it today' }).click();
  release();
  await expect(toast(page, 'Nothing was marked, because “Lantern Street” changed on another device.')).toBeVisible();
  await expect(main.getByRole('button', { name: 'Status: Watched' })).toBeVisible();

  // Each episode is there once.
  const once = (season: number, episode: number) =>
    episodesIn(repo.file!.text)
      .filter((v) => v.season === season && v.episode === episode)
      .map((v) => v.id);
  expect([once(1, 3), once(2, 1), once(2, 2)]).toEqual([['other-1-3'], ['other-2-1'], ['other-2-2']]);
  await page.goto('./#/diary?d=2026-12-29');
  await expect(page.locator('.count')).toHaveText('1 watched · 5 episodes');
  await expect(page.getByRole('region', { name: 'Tuesday, December 29 · Today' }).getByRole('listitem')).toContainText(
    'Season 1, episode 3; season 2, episodes 1, 2',
  );
  expect(errors).toEqual([]);
});
