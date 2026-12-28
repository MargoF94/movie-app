// Browser checks for adding movies, with a pretend Wikidata and Wikipedia answering from made-up
// movies (tests/fixtures/wikidata.ts). Nothing real is contacted.
import { expect, test, type Page } from '@playwright/test';
import { ORBIT_SUMMARY, wikiAnswer, type FakeWiki } from '../fixtures/wikidata';
import { smallTargets, watchErrors } from './helpers';

const POSTER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="385" viewBox="0 0 260 385">
  <rect width="260" height="385" fill="#2d3f5c"/><circle cx="130" cy="150" r="70" fill="#d9a441"/>
  <text x="130" y="320" fill="#fff" font-family="sans-serif" font-size="26" text-anchor="middle">ORBIT</text></svg>`;

const WIKI: FakeWiki = {
  search: (q) => (/orbit/i.test(q) ? ['Q900001', 'Q900011', 'Q900012'] : q.includes('P345=tt9000001') ? ['Q900001'] : []),
  thumbs: { 'Orbit (1997 film)': 'https://upload.wikimedia.org/wikipedia/en/thumb/x/xx/Orbit.jpg/120px-Orbit.jpg' },
  summaries: { 'en.wikipedia.org:Orbit_Station_(film)': ORBIT_SUMMARY },
};

/** Answers Wikidata, Wikipedia and Wikimedia's pictures; notes anything else the page asks for. */
async function fakeWiki(page: Page, f: FakeWiki | 'busy' = WIKI) {
  const seen = { requests: [] as string[], withCredentials: [] as string[], elsewhere: [] as string[] };
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.hostname === 'localhost') return;
    seen.requests.push(r.url());
    if (r.headers()['authorization'] || r.headers()['cookie']) seen.withCredentials.push(r.url());
    if (!['www.wikidata.org', 'en.wikipedia.org', 'upload.wikimedia.org'].includes(url.hostname)) seen.elsewhere.push(r.url());
  });
  const cors = { 'access-control-allow-origin': '*' };
  for (const host of ['www.wikidata.org', 'en.wikipedia.org']) {
    await page.route(`https://${host}/**`, (route) => {
      // Wikimedia's "too many requests" answer has no CORS header, so the browser sees a failed request.
      if (f === 'busy') return route.fulfill({ status: 429, body: 'Too many requests' });
      const { status, body } = wikiAnswer(new URL(route.request().url()), f);
      return route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
    });
  }
  await page.route('https://upload.wikimedia.org/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/svg+xml', headers: cors, body: POSTER_SVG }),
  );
  return seen;
}

async function searchFor(page: Page, text: string) {
  await page.getByLabel('Title or link').fill(text);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
}

/** Every visible control on the page has a name, and none is too small to tap. */
async function checkControls(page: Page) {
  const controls = page.locator('button, a[href], input:not([type=hidden]):not([type=file]), select, textarea, summary');
  for (const c of await controls.all()) {
    if (await c.isVisible()) await expect(c).toHaveAccessibleName(/\S/);
  }
  expect(await smallTargets(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // Nothing sticks out of its card.
  const outside = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.card button, .card a.btn, .card input, .card select, .card textarea')]
      .filter((el) => el.offsetParent !== null)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const c = el.closest('.card')!.getBoundingClientRect();
        return r.width > 1 && (r.left < c.left - 0.5 || r.right > c.right + 0.5);
      })
      .map((el) => (el.textContent || el.getAttribute('aria-label') || el.tagName).trim()),
  );
  expect(outside).toEqual([]);
}

const posterShown = (page: Page, scope = page.locator('main')) =>
  scope.locator('.poster img').first().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);

test('finds a movie by title, adds it, and knows it’s in the library', async ({ page }, info) => {
  const errors = watchErrors(page);
  const seen = await fakeWiki(page);
  await page.goto('./#/add');
  await searchFor(page, 'Orbit');

  const results = page.getByRole('list').filter({ has: page.getByRole('button', { name: /Orbit Station/ }) });
  await expect(results.getByRole('button')).toHaveCount(3);
  await expect(results.getByRole('button').nth(1)).toContainText('1997 film by Ada Holm');
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('add-results.png') });

  await results.getByRole('button', { name: /Orbit Station/ }).click();
  const preview = page.getByRole('region', { name: 'Orbit Station' });
  await expect(preview).toContainText('Орбитальная станция');
  await expect(preview).toContainText('2019 · 1 h 56 min · Russia, China');
  await expect(preview).toContainText('Directed by Mira Kalnins');
  await expect(preview).toContainText('Science fiction');
  await expect(preview).toContainText('Orbit Station is a 2019 science fiction drama film');
  await expect(preview.getByRole('link', { name: 'Wikipedia' })).toHaveAttribute('href', 'https://en.wikipedia.org/wiki/Orbit_Station_(film)');
  await expect.poll(() => posterShown(page, preview)).toBe(true);
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('add-preview.png') });

  // Added as watched: it asks which day first.
  await preview.getByRole('group', { name: 'Add as' }).getByRole('button', { name: 'Watched' }).click();
  const when = page.getByRole('dialog', { name: 'When did you watch it?' });
  await expect(when.getByRole('radio', { name: 'Today' })).toBeChecked();
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('add-when.png') });
  await when.getByRole('radio', { name: 'Yesterday' }).check();
  await when.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Added “Orbit Station” as watched yesterday.')).toBeVisible();
  await expect(preview).toContainText('In your library: watched');
  await expect(preview.getByRole('group', { name: 'Add as' })).toHaveCount(0);

  // Back to the results: the movie is marked, and searching again knows it too.
  await preview.getByRole('button', { name: 'Back to results' }).click();
  await expect(results.getByRole('button', { name: /Orbit Station/ })).toContainText('In your library');

  await page.getByRole('button', { name: 'Open' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Orbit Station' })).toBeVisible();
  const main = page.locator('main');
  await expect(main).toContainText('Anna Vetrova');
  await expect(main).toContainText('as Commander Vega');
  await expect(main).toContainText('Анна Ветрова');
  await expect(main).toContainText('Orbit Station series, part 1');
  await expect(main.getByRole('link', { name: /IMDb/ })).toHaveAttribute('href', 'https://www.imdb.com/title/tt9000001/');
  await expect(main.getByRole('link', { name: /Letterboxd/ })).toHaveAttribute('href', 'https://letterboxd.com/film/orbit-station/');
  await expect(main).toContainText('CC BY-SA 4.0');
  await expect(main.getByRole('button', { name: 'Status: Watched' })).toBeVisible();
  await expect(main.getByRole('region', { name: 'Your viewings' }).getByRole('listitem')).toHaveCount(1);
  await expect.poll(() => posterShown(page)).toBe(true);
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('movie.png'), fullPage: true });

  // It's in the library and on Home, and still there after reopening the app.
  await page.reload();
  await page.goto('./#/library');
  await expect(page.getByRole('link', { name: /Orbit Station/ })).toBeVisible();
  await page.goto('./');
  await expect(page.getByRole('region', { name: 'Recently added' }).getByRole('link', { name: /Orbit Station/ })).toBeVisible();

  // Only Wikimedia was asked, without any token or cookie.
  expect(seen.requests.length).toBeGreaterThan(0);
  expect(seen.elsewhere).toEqual([]);
  expect(seen.withCredentials).toEqual([]);
  expect(errors).toEqual([]);
});

test('a pasted link opens that movie at once, to put on the watchlist', async ({ page }) => {
  const errors = watchErrors(page);
  await fakeWiki(page);
  await page.goto('./#/add');
  await searchFor(page, 'https://www.imdb.com/title/tt9000001/?ref_=fn_al_tt_1');
  const preview = page.getByRole('region', { name: 'Orbit Station' });
  await expect(preview).toContainText('Directed by Mira Kalnins');
  await expect(preview.getByRole('button', { name: 'Back to results' })).toHaveCount(0);
  await preview.getByRole('button', { name: 'Want to watch' }).click();
  await expect(page.getByText('Added “Orbit Station” to your watchlist.')).toBeVisible();
  await expect(preview).toContainText('In your library: want to watch');

  // The watchlist's address from before statuses still works.
  await page.goto('./#/library?show=watchlist');
  await expect(page.getByRole('button', { name: 'Want to watch, 1' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', { name: /Orbit Station/ })).toBeVisible();
  await page.getByRole('link', { name: /Orbit Station/ }).click();
  await page.getByRole('button', { name: 'Status: Want to watch' }).click();
  await page.getByRole('menuitem', { name: 'Take off watchlist' }).click();
  await expect(page.getByText('Taken off your watchlist.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Status: Set status' })).toBeVisible();
  await page.goto('./#/library?show=want');
  await expect(page.getByText('Nothing on your watchlist yet.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('says what to do when Wikidata is busy, or the phone is offline', async ({ page, context }) => {
  await fakeWiki(page, 'busy');
  await page.goto('./#/add');
  await searchFor(page, 'Orbit');
  await expect(page.getByRole('status').filter({ hasText: 'busy' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Type it in' })).toBeVisible();

  await context.setOffline(true);
  await expect(page.getByText('You’re offline. Searching needs the internet, but you can type a movie in.')).toBeVisible();
  await context.setOffline(false);
});

test('types a movie in with a picture, edits it, and deletes it with Undo', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto('./#/add');
  await page.getByRole('link', { name: 'Type it in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Type a movie in' })).toBeVisible();
  await checkControls(page);

  // An empty title is caught first.
  await page.getByRole('button', { name: 'Want to watch' }).click();
  await expect(page.getByText('Give the movie a title.')).toBeVisible();
  await expect(page.getByLabel('Title', { exact: true })).toBeFocused();

  await page.getByLabel('Title', { exact: true }).fill('Kitchen Light');
  await page.getByLabel('Original title', { exact: true }).fill('台所の灯り');
  await page.getByLabel('Original title in Latin letters').fill('Daidokoro no Akari');
  await page.getByLabel('Year').fill('2011');
  await page.getByLabel('Running time (minutes)').fill('95');
  await page.getByLabel('Directed by').fill('Haru Sato, Ada Holm');
  await page.getByRole('button', { name: 'Drama', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Drama', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Another genre').fill('Slice of life');
  await page.getByLabel('Another genre').press('Enter');
  await expect(page.getByRole('button', { name: 'Remove genre Slice of life' })).toBeVisible();
  await page.getByLabel('Countries').selectOption('JP');
  await page.getByLabel('Languages').selectOption('ja');
  await expect(page.getByRole('button', { name: 'Remove Japan', exact: true })).toBeVisible();
  await page.getByLabel('Summary').fill('A cook keeps the **night shift** going.');

  // A made-up picture, drawn by the browser.
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 600;
    c.height = 900;
    const g = c.getContext('2d')!;
    g.fillStyle = '#7a4b2a';
    g.fillRect(0, 0, 600, 900);
    g.fillStyle = '#f4d58d';
    g.fillRect(150, 300, 300, 200);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.locator('#poster-file').setInputFiles({ name: 'poster.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(page.getByRole('button', { name: 'Remove picture' })).toBeVisible();
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('type-in.png'), fullPage: true });

  await page.getByRole('group', { name: 'Add as' }).getByRole('button', { name: 'Watched' }).click();
  const when = page.getByRole('dialog', { name: 'When did you watch it?' });
  await when.getByRole('radio', { name: 'I don’t remember' }).check();
  await when.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Kitchen Light' })).toBeVisible();
  await expect(page.getByText('Added “Kitchen Light” as watched.')).toBeVisible();
  const main = page.locator('main');
  await expect(main.getByRole('button', { name: 'Status: Watched' })).toBeVisible();
  await expect(main.getByRole('region', { name: 'Your viewings' })).toContainText('Day not known');
  await expect(main).toContainText('台所の灯り');
  await expect(main).toContainText('2011 · 1 h 35 min · Japan');
  await expect(main).toContainText('Directed by Haru Sato, Ada Holm');
  await expect(main).toContainText('Slice of life');
  await expect(main.locator('.prose strong')).toHaveText('night shift');
  await expect.poll(() => posterShown(page)).toBe(true);

  // Adding the same movie again asks first.
  await page.goto('./#/add/new');
  await page.getByLabel('Title', { exact: true }).fill('kitchen light');
  await page.getByLabel('Year').fill('2011');
  let asked = '';
  page.once('dialog', (d) => {
    asked = d.message();
    void d.dismiss();
  });
  await page.getByRole('button', { name: 'Want to watch' }).click();
  await expect.poll(() => asked).toContain('“Kitchen Light” (2011) is already in your library');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.goto('./#/library');
  await page.getByRole('link', { name: /Kitchen Light/ }).click();
  await page.getByRole('link', { name: 'Edit details' }).click();
  await expect(page.getByLabel('Year')).toHaveValue('2011');
  await page.getByLabel('Year').fill('2012');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await expect(main).toContainText('2012 · 1 h 35 min · Japan');

  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete movie' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible();
  await expect(page.getByText('No movies yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('link', { name: /Kitchen Light/ })).toBeVisible();
  expect(errors).toEqual([]);
});
