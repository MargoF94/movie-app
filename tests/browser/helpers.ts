// Shared by the browser checks.
import { expect, type Page, type TestInfo } from '@playwright/test';
import { fileURLToPath } from 'node:url';

/** Made-up movies, saved as an app of schema 1 would have (tests/fixtures/make-sample-library.mjs). */
export const SAMPLE = fileURLToPath(new URL('../fixtures/sample-library.json', import.meta.url));

/** Imports the made-up library from Settings. */
export async function importSample(page: Page) {
  await page.goto('./#/settings');
  await page.locator('input[type=file]').setInputFiles(SAMPLE);
  const dialog = page.getByRole('dialog', { name: 'Import this backup?' });
  await expect(dialog).toContainText('8 movies');
  await expect(dialog).toContainText('8 viewings');
  await dialog.getByRole('button', { name: 'Import' }).click();
  await expect(page.getByText(/Imported \d+ changes/)).toBeVisible();
}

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
