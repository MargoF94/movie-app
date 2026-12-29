// Browser checks for Home: the movies watched in the last 12 months, newest first. With the made-up
// library; the clock is set to Dec 29, 2026.
import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { importFile, importSample, SAMPLE, smallTargets, watchErrors } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00'));
});

const lately = (page: import('@playwright/test').Page) => page.getByRole('region', { name: 'Watched in the last 12 months' });

test('Home lists the movies watched in the last 12 months, newest first', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Movie Log' })).toBeVisible();
  await expect(lately(page)).toHaveCount(0);

  await importSample(page);
  await page.goto('./');
  await expect(lately(page)).toContainText('5 movies');
  // Each once, on its latest viewing (Paper Lanterns was watched in January too). The one stopped part
  // way and the one without a day are left out.
  await expect(lately(page).locator('a > .title')).toHaveText([
    'Paper Lanterns at Dusk',
    'Saltwater Hymns',
    'Orbit of Small Things',
    'The Last Tram Before Dawn',
    'The Station at Summer’s End',
  ]);
  await expect(lately(page).locator('.when')).toHaveText(['Nov 29, 2026', 'Oct 14, 2026', 'Jun 27, 2026', 'Apr 19, 2026', 'Mar 8, 2026']);
  await expect(lately(page).getByRole('button', { name: /Show all/ })).toHaveCount(0);
  // Before Recently added.
  const sections = await page.getByRole('main').getByRole('heading', { level: 2 }).allTextContents();
  expect(sections.indexOf('Watched in the last 12 months')).toBeLessThan(sections.indexOf('Recently added'));
  expect(await smallTargets(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('home.png'), fullPage: true });

  await lately(page).getByRole('link', { name: /Saltwater Hymns/ }).click();
  await expect(page).toHaveURL(/#\/movie\/m-hymns$/);

  // Half a year on, only what was watched since then.
  await page.clock.setFixedTime(new Date('2027-07-01T12:00:00'));
  await page.goto('./');
  await page.reload();
  await expect(lately(page)).toContainText('2 movies');
  await expect(lately(page).locator('a > .title')).toHaveText(['Paper Lanterns at Dusk', 'Saltwater Hymns']);
  expect(errors).toEqual([]);
});

test('after a busy year, Home shows the newest 12 and the rest with Show all', async ({ page }, info) => {
  const errors = watchErrors(page);
  // The made-up library with 14 more made-up movies, one watched each day from Dec 1, 2026.
  const data = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  const base = data.movies.find((m: { id: string }) => m.id === 'm-lanterns');
  for (let i = 1; i <= 14; i++) {
    const date = `2026-12-${String(i).padStart(2, '0')}`;
    data.movies.push({ ...base, id: `m-extra-${i}`, title: `Made-up Movie ${i}`, wikidataId: undefined, imdbId: undefined });
    data.viewings.push({ id: `v-extra-${i}`, createdAt: `${date}T20:00:00.000Z`, updatedAt: `${date}T20:00:00.000Z`, movieId: `m-extra-${i}`, date, place: 'streaming' });
  }
  const file = info.outputPath('busy-library.json');
  writeFileSync(file, JSON.stringify(data));
  await importFile(page, file, '22 movies');
  await page.goto('./');

  await expect(lately(page)).toContainText('19 movies');
  const titles = lately(page).locator('a > .title');
  await expect(titles).toHaveCount(12);
  await expect(titles.first()).toHaveText('Made-up Movie 14');
  await expect(titles.last()).toHaveText('Made-up Movie 3');
  const all = lately(page).getByRole('button', { name: 'Show all 19' });
  await expect(all).toHaveAttribute('aria-expanded', 'false');
  await all.click();
  await expect(titles).toHaveCount(19);
  await expect(titles.last()).toHaveText('The Station at Summer’s End');
  const fewer = lately(page).getByRole('button', { name: 'Show fewer' });
  await expect(fewer).toHaveAttribute('aria-expanded', 'true');
  expect(await smallTargets(page)).toEqual([]);
  await fewer.click();
  await expect(titles).toHaveCount(12);
  expect(errors).toEqual([]);
});
