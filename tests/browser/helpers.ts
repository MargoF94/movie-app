// Shared by the browser checks.
import type { Page, TestInfo } from '@playwright/test';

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
      .filter((el) => el.offsetParent !== null && !(el instanceof HTMLInputElement && ['checkbox', 'radio', 'file', 'hidden'].includes(el.type)))
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.height < 43.5 || r.width < 43.5))
      .map(({ el, r }) => `${el.tagName} "${(el.textContent || el.getAttribute('aria-label') || '').trim()}" ${Math.round(r.width)}×${Math.round(r.height)}`),
  );
}
