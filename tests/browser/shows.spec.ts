// Browser checks for TV shows: adding them from Wikidata, by a TMDB link and by typing them in; their
// page, how far I am, and where they show in the app (Library, Home, Search, a person's page). Made-up
// shows and movies only (tests/fixtures/wikidata.ts and sample-library.json); nothing real is contacted.
import { expect, test, type Page } from '@playwright/test';
import { ORBIT_SUMMARY, type FakeWiki } from '../fixtures/wikidata';
import { fakeWiki, importSample, phone, smallTargets, toast, watchErrors } from './helpers';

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
  await expect(page.getByText('Stats count movies only for now')).toHaveCount(0);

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

  // Finishing it today; Stats still count movies only, and say so.
  await page.goto(`./#/movie/${id}`);
  await main.getByRole('button', { name: 'Finished it today' }).click();
  await expect(toast(page, 'Marked as watched today.')).toBeVisible();
  await expect(main.getByRole('button', { name: 'Status: Watched' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Watch it again' })).toBeVisible();
  await page.goto('./#/stats?period=all');
  await expect(page.getByText('Stats count movies only for now. TV shows will join them later.')).toBeVisible();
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
