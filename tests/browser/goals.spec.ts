// Browser checks for the yearly goal, with the made-up library (tests/fixtures/sample-library.json:
// a 2026 goal of 50 movies; 5 movies watched to the end in 2026, in 703 minutes). The clock is set
// to Dec 29, 2026, when an even pace would be at 49.7 of 50.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fakeGitHub, importSample, SAMPLE, smallTargets, stored, toast, watchErrors } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00Z'));
});

const main = (page: Page) => page.getByRole('main');
const card = (page: Page, year: number) => main(page).getByRole('region', { name: `${year} goal`, exact: true });
const sheetOf = (page: Page, year: number) => page.getByRole('dialog', { name: `${year} goal`, exact: true });
/** A goal's bars, each as "label: done of target · note". */
const meters = (c: Locator) =>
  c.locator('.meter').evaluateAll((ms) =>
    ms.map((m) => `${m.querySelector('.head > span')!.textContent}: ${m.querySelector('.value')!.textContent} · ${m.querySelector('.note')?.textContent ?? ''}`),
  );
/** How much of its track a bar fills, from 0 to 1. */
const filled = (bar: Locator) => bar.locator('.fill').evaluate((f) => f.getBoundingClientRect().width / f.parentElement!.getBoundingClientRect().width);

/** Nothing too small to tap, and nothing runs off the side. */
async function fits(page: Page) {
  expect(await smallTargets(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test('Stats and Home show this year’s goal and the pace; Edit changes it, with Undo', async ({ page }, info) => {
  const errors = watchErrors(page);
  // Nothing on Home before there's anything to count.
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Movie Log' })).toBeVisible();
  await expect(card(page, 2026)).toHaveCount(0);

  await importSample(page);
  await page.goto('./#/stats');
  const goal = card(page, 2026);
  await expect.poll(() => meters(goal)).toEqual(['Movies: 5 of 50 · 45 movies behind pace']);
  const bar = goal.getByRole('progressbar', { name: 'Movies' });
  await expect(bar).toHaveAttribute('aria-valuenow', '5');
  await expect(bar).toHaveAttribute('aria-valuemax', '50');
  await expect(bar).toHaveAttribute('aria-valuetext', '5 of 50 movies');
  await expect.poll(() => filled(bar)).toBeCloseTo(0.1, 2);
  // Right under the period, above the numbers.
  expect(await main(page).locator('.showing ~ .goal + .numbers').count()).toBe(1);
  await fits(page);
  await page.screenshot({ path: info.outputPath('stats-goal.png') });

  // Movies and hours.
  await goal.getByRole('button', { name: 'Edit the 2026 goal' }).click();
  const sheet = sheetOf(page, 2026);
  await expect(sheet.getByLabel('Movies to watch')).toHaveValue('50');
  await expect(sheet.getByLabel('Hours to watch')).toHaveValue('');
  await expect(sheet.getByLabel('Movies to watch')).toHaveAccessibleDescription('Each movie counts once, so a rewatch doesn’t add to it.');
  await sheet.getByLabel('Movies to watch').fill('6');
  await sheet.getByLabel('Hours to watch').fill('10');
  await fits(page);
  await page.screenshot({ path: info.outputPath('sheet.png') });
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(toast(page, 'Saved the 2026 goal.')).toBeVisible();
  // 11.7 hours of 10: reached, and the bar full.
  await expect.poll(() => meters(goal)).toEqual(['Movies: 5 of 6 · 1 movie behind pace', 'Hours: 11.7 of 10 · Goal reached']);
  const hours = goal.getByRole('progressbar', { name: 'Hours' });
  await expect(hours).toHaveAttribute('aria-valuenow', '10');
  await expect(hours).toHaveAttribute('aria-valuetext', '11.7 of 10 hours');
  await expect.poll(() => filled(hours)).toBeCloseTo(1, 2);
  await fits(page);

  // Undo puts back 50 movies, and no hours.
  await toast(page, 'Saved the 2026 goal.').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => meters(goal)).toEqual(['Movies: 5 of 50 · 45 movies behind pace']);
  await expect
    .poll(async () => {
      const saved = await stored(page, 'goals', 'goal-2026');
      return [saved?.movies, saved?.hours];
    })
    .toEqual([50, undefined]);

  // Home shows the same goal, before the movies of the last 12 months.
  await page.goto('./');
  await expect.poll(() => meters(card(page, 2026))).toEqual(['Movies: 5 of 50 · 45 movies behind pace']);
  const sections = await main(page).getByRole('heading', { level: 2 }).allTextContents();
  expect(sections.indexOf('2026 goal')).toBeGreaterThan(-1);
  expect(sections.indexOf('2026 goal')).toBeLessThan(sections.indexOf('Watched in the last 12 months'));
  await fits(page);
  await page.screenshot({ path: info.outputPath('home-goal.png'), fullPage: true });

  // A change made on Home shows on Stats.
  await card(page, 2026).getByRole('button', { name: 'Edit the 2026 goal' }).click();
  await sheetOf(page, 2026).getByLabel('Movies to watch').fill('5');
  await sheetOf(page, 2026).getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => meters(card(page, 2026))).toEqual(['Movies: 5 of 5 · Goal reached']);
  await page.goto('./#/stats');
  await expect.poll(() => meters(card(page, 2026))).toEqual(['Movies: 5 of 5 · Goal reached']);
  expect(errors).toEqual([]);
});

test('Remove takes a goal away with Undo; Set a goal makes one, with hours alone too', async ({ page }) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/stats');
  const goal = card(page, 2026);
  const sheet = sheetOf(page, 2026);
  await goal.getByRole('button', { name: 'Edit the 2026 goal' }).click();

  // Only whole numbers.
  const movies = sheet.getByLabel('Movies to watch');
  await movies.fill('2.5');
  await expect(movies).toHaveAttribute('aria-invalid', 'true');
  await expect(movies).toHaveAccessibleDescription('Type a whole number from 1 to 9,999, or leave it empty.');
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled();
  // With no numbers, Save would take the goal away. Remove does it straight away.
  await movies.fill('');
  await expect(movies).not.toHaveAttribute('aria-invalid', 'true');
  await expect(sheet.getByText('With no numbers, Save removes the goal.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Remove' }).click();
  await expect(sheet).toBeHidden();
  await expect(toast(page, 'Removed the 2026 goal.')).toBeVisible();
  await expect(goal).toContainText('No goal yet. Every movie you watch to the end in 2026 counts towards it, once.');
  await expect(goal.getByRole('progressbar')).toHaveCount(0);
  await toast(page, 'Removed the 2026 goal.').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => meters(goal)).toEqual(['Movies: 5 of 50 · 45 movies behind pace']);

  // Taken away again, then set with hours only, saved with Enter.
  await goal.getByRole('button', { name: 'Edit the 2026 goal' }).click();
  await sheet.getByRole('button', { name: 'Remove' }).click();
  await expect(goal).toContainText('No goal yet.');
  await goal.getByRole('button', { name: 'Set a goal for 2026' }).click();
  await expect(movies).toHaveValue('');
  await expect(sheet.getByRole('button', { name: 'Remove' })).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled();
  await sheet.getByLabel('Hours to watch').fill('20');
  await sheet.getByLabel('Hours to watch').press('Enter');
  await expect(sheet).toBeHidden();
  await expect(toast(page, 'Set a goal for 2026.')).toBeVisible();
  // 11.7 of 20 by Dec 29: an even pace would be at 19.9.
  await expect.poll(() => meters(goal)).toEqual(['Hours: 11.7 of 20 · 8 hours behind pace']);

  // Kept on the device.
  await page.reload();
  await expect.poll(() => meters(card(page, 2026))).toEqual(['Hours: 11.7 of 20 · 8 hours behind pace']);
  expect(errors).toEqual([]);
});

test('Stats shows the goal of the year it covers: a year that’s over only if it had one', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  const exactly = (text: string) => main(page).getByText(text, { exact: true });

  // 2025 had no goal: nothing to show, and no way to set one after the year.
  await page.goto('./#/stats?p=last-year');
  await expect(exactly('Showing Jan 1 – Dec 31, 2025')).toBeVisible();
  await expect(main(page).getByRole('heading', { name: /goal$/ })).toHaveCount(0);
  // Periods longer than a year, or across two, show this year's.
  for (const q of ['p=all', 'p=last-12', 'p=custom&from=2025-11-01&to=2026-02-28']) {
    await page.goto(`./#/stats?${q}`);
    await expect.poll(() => meters(card(page, 2026))).toEqual(['Movies: 5 of 50 · 45 movies behind pace']);
  }
  // Part of 2026: still the whole year's count.
  await page.goto('./#/stats?p=custom&from=2026-03-01&to=2026-06-30');
  await expect(exactly('Showing Mar 1 – Jun 30, 2026')).toBeVisible();
  await expect.poll(() => meters(card(page, 2026))).toEqual(['Movies: 5 of 50 · 45 movies behind pace']);

  // With a goal for 2025: how far short it fell.
  const data = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  data.goals.push({ id: 'goal-2025', createdAt: '2025-01-01T12:00:00.000Z', updatedAt: '2025-01-01T12:00:00.000Z', year: 2025, movies: 12, hours: 30 });
  const file = info.outputPath('library.json');
  writeFileSync(file, JSON.stringify(data));
  await importSample(page, file);
  await page.goto('./#/stats?p=last-year');
  await expect.poll(() => meters(card(page, 2025))).toEqual(['Movies: 0 of 12 · 12 movies short', 'Hours: 0 of 30 · 30 hours short']);
  await expect(card(page, 2025).getByRole('progressbar', { name: 'Movies' })).toHaveAttribute('aria-valuenow', '0');
  expect(await filled(card(page, 2025).getByRole('progressbar', { name: 'Movies' }))).toBe(0);
  // Next year's can be set ahead of time.
  await page.goto('./#/stats?p=custom&from=2027-01-01&to=2027-12-31');
  await card(page, 2027).getByRole('button', { name: 'Set a goal for 2027' }).click();
  await sheetOf(page, 2027).getByLabel('Movies to watch').fill('60');
  await sheetOf(page, 2027).getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => meters(card(page, 2027))).toEqual(['Movies: 0 of 60 · Starts on Jan 1, 2027']);
  await page.goto('./#/stats');
  await expect.poll(() => meters(card(page, 2026))).toEqual(['Movies: 5 of 50 · 45 movies behind pace']);
  expect(errors).toEqual([]);
});

test('just after opening, the goal’s Edit waits for newer changes from another device', async ({ page }) => {
  const errors = watchErrors(page);
  const repo = await fakeGitHub(page);
  await importSample(page);
  await page.getByLabel('GitHub user name').fill('someone');
  await page.getByLabel('Access token', { exact: true }).fill('made-up-token');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByText('Sync is on.')).toBeVisible();
  await expect.poll(() => (repo.file ? JSON.parse(repo.file.text).goals.length : 0)).toBe(1);

  // Another device changes the goal to 40 movies.
  const data = JSON.parse(repo.file!.text);
  Object.assign(data.goals[0], { movies: 40, updatedAt: '2026-12-29T18:00:00.000Z' });
  repo.file = { text: JSON.stringify(data), sha: repo.file!.sha + 1 };

  // The app opens on Stats, with GitHub slow to answer: Edit waits for the newer goal.
  const release = repo.hold();
  await page.goto('./#/stats');
  await page.reload();
  const goal = card(page, 2026);
  await expect.poll(() => meters(goal)).toEqual(['Movies: 5 of 50 · 45 movies behind pace']);
  await goal.getByRole('button', { name: 'Edit the 2026 goal' }).click();
  await expect(goal.getByRole('button', { name: 'Getting the latest…' })).toBeDisabled();
  await expect(sheetOf(page, 2026)).toHaveCount(0);
  release();
  await expect(sheetOf(page, 2026).getByLabel('Movies to watch')).toHaveValue('40');
  await expect.poll(() => meters(goal)).toEqual(['Movies: 5 of 40 · 35 movies behind pace']);
  expect(errors).toEqual([]);
});
