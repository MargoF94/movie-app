// The "Add to Movie Log" bookmark, run on made-up TMDB pages that the test serves itself (nothing
// reaches the real site), with made-up movies from a pretend Wikidata.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { ORBIT_SUMMARY, type FakeWiki } from '../fixtures/wikidata';
import { fakeWiki, importSample, smallTargets, watchErrors } from './helpers';

const toast = (page: Page, text: string) => page.locator('.toast').filter({ hasText: text }).last();

const WIKI: FakeWiki = {
  // Wikidata knows TMDB's movie 900001; 900077 isn't on Wikidata, but its title is.
  search: (q) => (q.includes('P4947=900001') || /^orbit station/i.test(q) ? ['Q900001'] : []),
  summaries: { 'en.wikipedia.org:Orbit_Station_(film)': ORBIT_SUMMARY },
};

const TITLES: Record<string, string> = {
  '/movie/900001-orbit-station': 'Orbit Station (2019) — The Movie Database (TMDB)',
  '/movie/900077-orbit-station': 'Orbit Station (2019) — The Movie Database (TMDB)',
  '/person/900101-mira-kalnins': 'Mira Kalnins — The Movie Database (TMDB)',
};

/** Made-up TMDB pages: just a title, as the bookmark only reads the address and the title. */
async function fakeTmdb(context: BrowserContext) {
  await context.route('https://www.themoviedb.org/**', (route) => {
    const title = TITLES[new URL(route.request().url()).pathname] ?? 'The Movie Database (TMDB)';
    const body = `<!doctype html><meta charset="utf-8"><title>${title}</title><h1>${title}</h1>`;
    return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
  });
}

/** The bookmark, as Settings offers it. */
async function bookmarkCode(page: Page) {
  await page.goto('./#/settings');
  const href = await page.getByRole('link', { name: 'Add to Movie Log' }).getAttribute('href');
  expect(href).toMatch(/^javascript:\(function/);
  return href!;
}

/** Runs the bookmark on the page, as a browser does: the address, percent-decoded, as a script. */
const runBookmark = (page: Page, code: string) =>
  page.evaluate((source) => (0, eval)(source), decodeURIComponent(code.slice('javascript:'.length)));

test('adds a movie from its page on TMDB', async ({ page, context }, info) => {
  await importSample(page);
  const seen = await fakeWiki(context, WIKI);
  await fakeTmdb(context);
  const code = await bookmarkCode(page);

  await page.goto('https://www.themoviedb.org/movie/900001-orbit-station');
  const [tab] = await Promise.all([context.waitForEvent('page'), runBookmark(page, code)]);
  const errors = watchErrors(tab);
  // Movie Log opens in a new tab; the TMDB page stays where it was.
  await expect(tab).toHaveURL(/#\/add\?url=https%3A%2F%2Fwww\.themoviedb\.org%2Fmovie%2F900001-orbit-station&title=/);
  expect(page.url()).toBe('https://www.themoviedb.org/movie/900001-orbit-station');

  const preview = tab.getByRole('region', { name: 'Orbit Station' });
  const addAs = preview.getByRole('group', { name: 'Add as' });
  await expect(addAs).toBeVisible();
  await expect(tab.getByLabel('Title or link')).toHaveValue('https://www.themoviedb.org/movie/900001-orbit-station');
  // This browser isn't connected to sync: it says where the movie will be kept.
  await expect(tab.getByText('Sync isn’t connected in this browser')).toBeVisible();
  expect(await smallTargets(tab)).toEqual([]);
  await tab.screenshot({ path: info.outputPath('from-tmdb.png') });

  // Nothing is added until it's tapped.
  await addAs.getByRole('button', { name: 'Want to watch' }).click();
  await toast(tab, 'Added “Orbit Station” to your watchlist.').getByRole('button', { name: 'Open' }).click();
  await expect(tab.getByRole('heading', { level: 1, name: 'Orbit Station' })).toBeVisible();
  await expect(tab.getByRole('main').getByRole('link', { name: /TMDB/ })).toHaveAttribute('href', /themoviedb\.org\/movie\/900001/);

  // Back to the Add page: the address still has the link, and the movie is in the library now.
  await tab.goBack();
  await expect(tab.getByRole('region', { name: 'Orbit Station' }).getByText('In your library')).toBeVisible();

  // Movie Log asked Wikidata and Wikipedia only; the TMDB page is the test's own.
  expect(seen.elsewhere.every((u) => u.startsWith('https://www.themoviedb.org/'))).toBe(true);
  expect(seen.withCredentials).toEqual([]);
  expect(errors).toEqual([]);
});

test('falls back to the page’s title, and says what it can’t use', async ({ page, context }) => {
  await importSample(page);
  await fakeWiki(context, WIKI);
  await fakeTmdb(context);
  const code = await bookmarkCode(page);

  // A browser that blocks new tabs: Movie Log opens in the same one.
  await page.goto('https://www.themoviedb.org/movie/900077-orbit-station');
  await page.evaluate(() => (window.open = () => null));
  await runBookmark(page, code);
  await expect(page).toHaveURL(/localhost:4173\/#\/add\?url=/);
  const errors = watchErrors(page);
  // Wikidata doesn't know this TMDB movie: the page's title finds it.
  await expect(page.getByRole('status').filter({ hasText: 'these match its title (“Orbit Station (2019)”)' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Orbit Station/ })).toBeVisible();

  // Searching for something else forgets the bookmark's page.
  await page.getByLabel('Title or link').fill('Orbit Station');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page).not.toHaveURL(/url=/);
  await expect(page.getByText('Sync isn’t connected in this browser')).toHaveCount(0);

  // A TMDB page that isn't a movie.
  await page.goto('https://www.themoviedb.org/person/900101-mira-kalnins');
  await page.evaluate(() => (window.open = () => null));
  await runBookmark(page, code);
  await expect(page.getByRole('status').filter({ hasText: 'That TMDB page isn’t a movie or a TV show.' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Settings offers the bookmark to drag or copy', async ({ page, context }, info) => {
  const errors = watchErrors(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./#/settings');
  const section = page.getByRole('region', { name: 'Add from TMDB' });
  await section.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('settings-bookmark.png') });

  // Clicking it in the app only explains.
  await section.getByRole('link', { name: 'Add to Movie Log' }).click();
  await expect(toast(page, 'Drag this button to your bookmarks bar.')).toBeVisible();
  await expect(page).toHaveURL(/#\/settings$/);

  await section.getByRole('button', { name: 'Copy the bookmark' }).click();
  await expect(toast(page, 'Copied.')).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(await section.getByRole('link', { name: 'Add to Movie Log' }).getAttribute('href'));
  await section.getByText('Show the code').click();
  await expect(section.getByRole('textbox', { name: 'The bookmark’s code' })).toHaveValue(copied);
  expect(await smallTargets(page)).toEqual([]);
  expect(errors).toEqual([]);
});
