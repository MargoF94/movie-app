// Shared by the browser checks.
import { expect, type Page, type Request, type Route, type TestInfo } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { wikiAnswer, type FakeWiki } from '../fixtures/wikidata';

/** Made-up movies, saved as an app of schema 1 would have (tests/fixtures/make-sample-library.mjs). */
export const SAMPLE = fileURLToPath(new URL('../fixtures/sample-library.json', import.meta.url));

/** Imports the made-up library (or a changed copy of it) from Settings. */
export async function importSample(page: Page, file = SAMPLE) {
  await page.goto('./#/settings');
  await page.locator('input[type=file]').setInputFiles(file);
  const dialog = page.getByRole('dialog', { name: 'Import this backup?' });
  await expect(dialog).toContainText('8 movies');
  await expect(dialog).toContainText('8 viewings');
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
