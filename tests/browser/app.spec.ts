// Browser checks on the built app, at phone size in dark and light mode and on a computer screen,
// with made-up movies (tests/fixtures/sample-library.json). GitHub's API is answered by the
// test itself, so nothing real is contacted and no real token is used.
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SAMPLE = fileURLToPath(new URL('../fixtures/sample-library.json', import.meta.url));
const phone = (info: TestInfo) => info.project.name.startsWith('phone');
const dark = (info: TestInfo) => info.project.name !== 'phone-light';

/** Fails the test on any error in the page. */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    // The browser also logs failed requests, such as the expected 404 for library.json in a new,
    // empty data repo; those aren't errors in the app.
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text());
  });
  return errors;
}

async function importSample(page: Page) {
  await page.goto('./#/settings');
  await page.locator('input[type=file]').setInputFiles(SAMPLE);
  const dialog = page.getByRole('dialog', { name: 'Import this backup?' });
  await expect(dialog).toContainText('8 movies');
  await expect(dialog).toContainText('8 viewings');
  await dialog.getByRole('button', { name: 'Import' }).click();
  await expect(page.getByText(/Imported \d+ changes/)).toBeVisible();
}

/** Visible controls smaller than 44 px to tap (text links inside sentences are fine). */
async function smallTargets(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a.btn, nav a, .topbar a, input, select, summary, .sync')]
      .filter((el) => el.offsetParent !== null && !(el instanceof HTMLInputElement && ['checkbox', 'radio', 'file', 'hidden'].includes(el.type)))
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.height < 43.5 || r.width < 43.5))
      .map(({ el, r }) => `${el.tagName} "${(el.textContent || el.getAttribute('aria-label') || '').trim()}" ${Math.round(r.width)}×${Math.round(r.height)}`),
  );
}

test('opens without errors, and every tab and menu item works', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Movie Log' })).toBeVisible();
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe(dark(info) ? 'rgb(18, 17, 20)' : 'rgb(235, 233, 237)');

  const nav = page.getByRole('navigation', { name: 'Main' });
  const pages: [string, string][] = [
    ['Library', 'Library'],
    ['Add', 'Add a movie'],
    ['Diary', 'Diary'],
    ['Stats', 'Stats'],
    ['Search', 'Search'],
    ['Settings', 'Settings'],
    ['Home', 'Movie Log'],
  ];
  for (const [link, heading] of pages) {
    // On phones, Search and Settings are in the top bar.
    const target = phone(info) && (link === 'Search' || link === 'Settings') ? page.locator('.topbar').getByRole('link', { name: link, exact: true }) : nav.getByRole('link', { name: link, exact: true });
    await target.click();
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);
  }
  if (phone(info)) await expect(page.locator('nav.tabs')).toBeVisible();
  else await expect(page.locator('nav.side')).toBeVisible();
  expect(errors).toEqual([]);
});

test('every control has a name for screen readers', async ({ page }) => {
  for (const url of ['./', './#/settings']) {
    await page.goto(url);
    await page.getByRole('heading', { level: 1 }).waitFor();
    for (const d of await page.locator('details').all()) await d.evaluate((el) => ((el as HTMLDetailsElement).open = true));
    const controls = page.locator('button, a[href], input:not([type=hidden]):not([hidden]), select, textarea, summary');
    for (const c of await controls.all()) {
      if (!(await c.isVisible())) continue;
      await expect(c).toHaveAccessibleName(/\S/);
    }
  }
});

test('imports a backup, shows the library, and exports it again', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./');
  await expect(page.getByText('8 movies saved on this device.')).toBeVisible();
  await expect(page.locator('.counts')).toContainText('2 on the watchlist');
  await page.screenshot({ path: info.outputPath('home.png') });

  await page.goto('./#/settings');
  const [backup] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()]);
  const saved = JSON.parse(readFileSync((await backup.path())!, 'utf8'));
  expect(saved).toMatchObject({ app: 'movie-app', schema: 1 });
  expect(saved.movies).toHaveLength(8);
  expect(backup.suggestedFilename()).toMatch(/^movie-log-\d{4}-\d{2}-\d{2}\.json$/);

  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Movies as CSV' }).click()]);
  const text = readFileSync((await csv.path())!, 'utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff);
  expect(text).toContain('夏の終わりの駅');
  expect(text).toContain('Последний трамвай до рассвета');

  // The same file again changes nothing.
  await page.locator('input[type=file]').setInputFiles(SAMPLE);
  const dialog = page.getByRole('dialog', { name: 'Import this backup?' });
  await expect(dialog).toContainText('Nothing would change');
  await expect(dialog.getByRole('button', { name: 'Import' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await page.screenshot({ path: info.outputPath('settings.png'), fullPage: true });
  expect(errors).toEqual([]);
});

test('the theme chosen in Settings applies at once and after reopening', async ({ page }, info) => {
  await page.goto('./#/settings');
  const theme = page.getByLabel('Theme');
  const other = dark(info) ? 'light' : 'dark';
  await theme.selectOption(other);
  await expect(page.locator('html')).toHaveAttribute('data-theme', other);
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await bg()).toBe(other === 'dark' ? 'rgb(18, 17, 20)' : 'rgb(235, 233, 237)');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', other);
  await expect(page.getByLabel('Theme')).toHaveValue(other);
  await page.getByLabel('Theme').selectOption('system');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /./);
});

test('genres and tags can be renamed, merged and deleted, with Undo', async ({ page }) => {
  await importSample(page);
  await page.getByText('Tags (3)').click();
  const row = page.locator('li', { hasText: 'with friends' });
  await expect(row).toContainText('1 movie');
  page.once('dialog', (d) => d.accept()); // it's on a movie: asks first
  await row.getByRole('button', { name: 'Delete with friends' }).click();
  await expect(page.getByText('Tags (2)')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Tags (3)')).toBeVisible();

  await page.locator('li', { hasText: 'comfort watch' }).getByRole('button', { name: 'Rename comfort watch' }).click();
  await page.getByLabel('New name for “comfort watch”').fill('Rainy Day');
  page.once('dialog', (d) => d.accept()); // merge into the existing “rainy day”
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Merged “comfort watch” into “rainy day”.')).toBeVisible();
  await expect(page.locator('li', { hasText: 'rainy day' })).toContainText('2 movies');
});

/** A pretend data repo on GitHub: library.json with a sha, refusing out-of-date writes. */
async function fakeGitHub(page: Page) {
  const repo = { file: null as null | { text: string; sha: number }, puts: 0, tokens: new Set<string>(), elsewhere: [] as string[] };
  page.on('request', (r) => {
    const auth = r.headers()['authorization'];
    if (auth && !r.url().startsWith('https://api.github.com/')) repo.elsewhere.push(r.url());
  });
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    repo.tokens.add(req.headers()['authorization']);
    const url = new URL(req.url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/repos/someone/movie-data') return json(200, { private: true, full_name: 'someone/movie-data', permissions: { push: true } });
    if (url.pathname === '/repos/someone/movie-data/contents/library.json') {
      if (req.method() === 'GET') {
        if (!repo.file) return json(404, { message: 'Not Found' });
        return json(200, { encoding: 'base64', content: Buffer.from(repo.file.text).toString('base64'), sha: String(repo.file.sha) });
      }
      if (req.method() === 'PUT') {
        const body = JSON.parse(req.postData()!);
        if ((repo.file && body.sha !== String(repo.file.sha)) || (!repo.file && body.sha)) return json(409, { message: 'conflict' });
        repo.puts++;
        repo.file = { text: Buffer.from(body.content, 'base64').toString('utf8'), sha: (repo.file?.sha ?? 0) + 1 };
        return json(200, { content: { sha: String(repo.file.sha) } });
      }
    }
    return json(404, { message: 'Not Found' });
  });
  return repo;
}

test('syncs with the data repository, and keeps everything when it meets a newer library', async ({ page }, info) => {
  const errors = watchErrors(page);
  const repo = await fakeGitHub(page);
  await importSample(page);

  await page.getByLabel('GitHub user name').fill('someone');
  await page.getByLabel('Access token', { exact: true }).fill('made-up-token');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByText('Sync is on.')).toBeVisible();
  await expect(page.getByText('Connected to someone/movie-data')).toBeVisible();
  const status = phone(info) ? page.locator('.topbar .sync') : page.locator('.side .sync');
  await expect(status).toHaveText('Synced');
  expect(JSON.parse(repo.file!.text).movies).toHaveLength(8);
  expect(repo.file!.text).toContain('\n  "app": "movie-app",\n');

  // A change here goes up a few seconds later.
  await page.getByLabel('Country for release dates').selectOption('JP');
  await expect(status).toHaveText('Changes waiting');
  await expect(status).toHaveText('Synced', { timeout: 10_000 });
  expect(JSON.parse(repo.file!.text).settings[0].region).toBe('JP');

  // Another device adds a movie: it comes in with the next sync.
  const data = JSON.parse(repo.file!.text);
  data.movies.push({ id: 'm-new', createdAt: '2026-12-18T10:00:00.000Z', updatedAt: '2026-12-18T10:00:00.000Z', title: 'Fog Over Kestrel Bay', directorIds: [], writerIds: [], cast: [], genreIds: [], tagIds: [], countries: [], languages: [] });
  repo.file = { text: JSON.stringify(data), sha: repo.file!.sha + 1 };
  const puts = repo.puts;
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(status).toHaveText('Synced');
  expect(repo.puts).toBe(puts); // nothing new to send back
  await page.goto('./');
  await expect(page.getByText('9 movies saved on this device.')).toBeVisible();

  // A newer version of the app saved the library: this one refuses it and keeps its data.
  repo.file = { text: JSON.stringify({ ...data, schema: 99 }), sha: repo.file!.sha + 1 };
  await page.goto('./#/settings');
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.getByRole('alert')).toContainText('This library was saved by a newer version of the app.');
  await expect(status).toHaveText('Can’t sync');
  expect(repo.puts).toBe(puts);
  expect(JSON.parse(repo.file!.text).schema).toBe(99);
  await page.screenshot({ path: info.outputPath('sync-error.png') });
  await page.goto('./');
  await expect(page.getByText('9 movies saved on this device.')).toBeVisible();

  expect([...repo.tokens]).toEqual(['Bearer made-up-token']);
  expect(repo.elsewhere).toEqual([]);
  expect(errors).toEqual([]);
});
