// Shared by the browser checks.
import { expect, type Page, type Request, type Route, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wikiAnswer, type FakeWiki } from '../fixtures/wikidata';

/** Made-up movies, saved as an app of schema 1 would have (tests/fixtures/make-sample-library.mjs). */
export const SAMPLE = fileURLToPath(new URL('../fixtures/sample-library.json', import.meta.url));

/**
 * Chooses a backup file in Settings. It goes in as its contents, not its path: Playwright can't
 * choose a file whose path has a curly apostrophe (’), as a check's own output folder does when the
 * check's title has one (the page then never hears of the file).
 */
export async function chooseBackup(page: Page, file: string) {
  await page.locator('input[type=file]').setInputFiles({ name: basename(file), mimeType: 'application/json', buffer: readFileSync(file) });
}

/** Imports the made-up library (or a changed copy of it) from Settings. */
export async function importSample(page: Page, file = SAMPLE) {
  await page.goto('./#/settings');
  await chooseBackup(page, file);
  const dialog = page.getByRole('dialog', { name: 'Import this backup?' });
  await expect(dialog).toContainText('8 movies');
  await expect(dialog).toContainText('8 viewings');
  await dialog.getByRole('button', { name: 'Import' }).click();
  await expect(page.getByText(/Imported \d+ changes/)).toBeVisible();
}

/** Imports a changed copy of the made-up library from Settings; the preview must say `expected` ("22 movies"). */
export async function importFile(page: Page, file: string, expected: string) {
  await page.goto('./#/settings');
  await chooseBackup(page, file);
  const dialog = page.getByRole('dialog', { name: 'Import this backup?' });
  await expect(dialog).toContainText(expected);
  await dialog.getByRole('button', { name: 'Import' }).click();
  await expect(page.getByText(/Imported \d+ changes/)).toBeVisible();
}

/** The latest message at the bottom of the screen with this text. */
export const toast = (page: Page, text: string) => page.locator('.toast').filter({ hasText: text }).last();

export const phone = (info: TestInfo) => info.project.name.startsWith('phone');
export const dark = (info: TestInfo) => info.project.name !== 'phone-light';

/** Fails the test on any error in the page. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    // The browser also logs failed requests, such as the expected 404 for library.json in a new,
    // empty data repo; those aren't errors in the app.
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text());
  });
  return errors;
}

/**
 * A record as the device's database has it now. A change shows on screen a moment before it's saved
 * there, so a check that reloads straight after a change waits for this first (a person can't be that
 * quick; a reload in between would lose the change).
 */
export function stored(page: Page, table: string, id: string) {
  return page.evaluate(
    ([table, id]) =>
      new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
        const open = indexedDB.open('movie-app');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction(table).objectStore(table).get(id);
          get.onerror = () => reject(get.error);
          get.onsuccess = () => {
            resolve(get.result);
            open.result.close();
          };
        };
      }),
    [table, id] as const,
  );
}

/** Visible controls smaller than 44 px to tap (text links inside sentences are fine). */
export async function smallTargets(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a.btn, nav a, .topbar a, input, select, summary, .sync')]
      // Hidden helpers for keyboards and screen readers (such as the stars' slider) aren't tapped.
      .filter((el) => el.offsetParent !== null && !el.classList.contains('visually-hidden'))
      .filter((el) => !(el instanceof HTMLInputElement && ['checkbox', 'radio', 'file', 'hidden'].includes(el.type)))
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.height < 43.5 || r.width < 43.5))
      .map(({ el, r }) => `${el.tagName} "${(el.textContent || el.getAttribute('aria-label') || '').trim()}" ${Math.round(r.width)}×${Math.round(r.height)}`),
  );
}

const POSTER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="385" viewBox="0 0 260 385">
  <rect width="260" height="385" fill="#2d3f5c"/><circle cx="130" cy="150" r="70" fill="#d9a441"/>
  <text x="130" y="320" fill="#fff" font-family="sans-serif" font-size="26" text-anchor="middle">ORBIT</text></svg>`;

/** Answers Wikidata, Wikipedia and Wikimedia's pictures; notes anything else the page asks for. */
/** A page, or a whole browser context (so tabs the app opens get the same answers). */
interface Routable {
  on(event: 'request', listener: (request: Request) => unknown): unknown;
  route(url: string, handler: (route: Route) => unknown): Promise<unknown>;
}

export async function fakeWiki(page: Routable, f: FakeWiki | 'busy') {
  const seen = { requests: [] as string[], withCredentials: [] as string[], elsewhere: [] as string[] };
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.hostname === 'localhost') return;
    seen.requests.push(r.url());
    if (r.headers()['authorization'] || r.headers()['cookie']) seen.withCredentials.push(r.url());
    if (!['www.wikidata.org', 'en.wikipedia.org', 'upload.wikimedia.org', 'api.tvmaze.com'].includes(url.hostname)) seen.elsewhere.push(r.url());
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
  // TVmaze: episode lists for TV shows. What a test doesn't give is "not found".
  await page.route('https://api.tvmaze.com/**', (route) => {
    if (f === 'busy') return route.fulfill({ status: 429, headers: cors, body: 'Too many requests' });
    const url = new URL(route.request().url());
    const body = f.tvmaze?.[decodeURIComponent(url.pathname + url.search)];
    if (body === undefined) return route.fulfill({ status: 404, contentType: 'application/json', headers: cors, body: 'null' });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  });
  return seen;
}

/**
 * A pretend data repo on GitHub: library.json with a sha, refusing out-of-date writes. `hold()` keeps
 * reads of library.json waiting until the function it returns is called (a slow connection).
 */
export async function fakeGitHub(page: Page) {
  let gate: Promise<void> | null = null;
  const repo = {
    file: null as null | { text: string; sha: number },
    puts: 0,
    tokens: new Set<string>(),
    elsewhere: [] as string[],
    hold() {
      let release = () => {};
      gate = new Promise<void>((done) => (release = done));
      return () => {
        gate = null;
        release();
      };
    },
  };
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
        if (gate) await gate;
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
