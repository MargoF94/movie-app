// Browser checks for a Home I choose: pinning on a movie's page, Didn't finish, From your watchlist,
// and Customize (hide, move, reset with Undo, kept after reloading, waiting for newer changes from
// another device, keeping what a newer version of the app saved). With the made-up library; the clock
// is set to Dec 29, 2026.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fakeGitHub, importSample, SAMPLE, smallTargets, stored, toast, watchErrors } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00Z'));
});

const main = (page: Page) => page.getByRole('main');
const region = (page: Page, name: string) => main(page).getByRole('region', { name, exact: true });
/** Home's sections, by their headings. */
const sections = (page: Page) => main(page).getByRole('heading', { level: 2 }).allTextContents();
/** The captions under a section's posters (a drawn poster has its own title inside). */
const posters = (r: Locator) => r.locator('li > a > .title');
const sheetOf = (page: Page) => page.getByRole('dialog', { name: 'Customize Home' });
/** The sections listed in Customize, in order. */
const listed = (sheet: Locator) => sheet.locator('li strong').allTextContents();

/** Nothing too small to tap, and nothing runs off the side. */
async function fits(page: Page) {
  expect(await smallTargets(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

const USUAL = ['2026 goal', 'Watched in the last 12 months', 'Didn’t finish', 'From your watchlist', 'Recently added', 'Your library'];
const ALL = [
  'Pinned',
  'Currently watching',
  'This year’s goal',
  'Watched in the last 12 months',
  'Didn’t finish',
  'From your watchlist',
  'Recently added',
  'Your library',
];

test('a movie pinned on its page leads Home, the newest pin first; unpinning has Undo', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./');
  await expect.poll(() => sections(page)).toEqual(USUAL);

  const pin = main(page).getByRole('button', { name: 'Pin to Home' });
  await page.goto('./#/movie/m-hymns');
  await expect(pin).toHaveAttribute('aria-pressed', 'false');
  await pin.click();
  await expect(toast(page, 'Pinned to the top of Home.')).toBeVisible();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await fits(page);
  // A day later, one on the watchlist.
  await page.clock.setFixedTime(new Date('2026-12-30T12:00:00Z'));
  await page.goto('./#/movie/m-market');
  await expect(main(page).getByRole('heading', { level: 1, name: 'Night Market Detectives' })).toBeVisible();
  await pin.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => !!(await stored(page, 'movies', 'm-market'))?.pinnedAt).toBe(true);

  await page.goto('./');
  const pinned = region(page, 'Pinned');
  await expect(posters(pinned)).toHaveText(['Night Market Detectives', 'Saltwater Hymns']);
  await expect(pinned.locator('li > a > .when')).toHaveText(['On watchlist', 'Watched']);
  expect((await sections(page))[0]).toBe('Pinned');
  // The pinned watchlist movie isn't repeated in the picks.
  await expect(posters(region(page, 'From your watchlist'))).toHaveText(['Orbit of Small Things II: Driftwork']);
  await fits(page);
  await page.screenshot({ path: info.outputPath('home-pinned.png'), fullPage: true });

  // Unpinned, then put back with Undo.
  await pinned.getByRole('link', { name: /Saltwater Hymns/ }).click();
  await expect(page).toHaveURL(/#\/movie\/m-hymns$/);
  await pin.click();
  await expect(toast(page, 'Unpinned from Home.')).toBeVisible();
  await expect(pin).toHaveAttribute('aria-pressed', 'false');
  await toast(page, 'Unpinned from Home.').getByRole('button', { name: 'Undo' }).click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => !!(await stored(page, 'movies', 'm-hymns'))?.pinnedAt).toBe(true);
  await page.goto('./');
  await expect(posters(region(page, 'Pinned'))).toHaveText(['Night Market Detectives', 'Saltwater Hymns']);
  expect(errors).toEqual([]);
});

test('Didn’t finish shows how far you got, and the watchlist picks lead to the watchlist', async ({ page }) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./');
  const stopped = region(page, 'Didn’t finish');
  await expect(stopped.locator('.name')).toHaveText(['The Cartographer’s Dog']);
  await expect(stopped).toContainText('Stopped Aug 2, 2026, at 40 of 95 min');
  await stopped.getByRole('link', { name: 'See all' }).click();
  await expect(page).toHaveURL(/#\/library\?show=stopped$/);
  await expect(main(page).getByText('The Cartographer’s Dog').first()).toBeVisible();

  await page.goto('./');
  const picks = region(page, 'From your watchlist');
  // A short watchlist is shown whole.
  await expect.poll(async () => (await posters(picks).allTextContents()).sort()).toEqual(['Night Market Detectives', 'Orbit of Small Things II: Driftwork']);
  await picks.getByRole('link', { name: /Night Market Detectives/ }).click();
  await expect(page).toHaveURL(/#\/movie\/m-market$/);
  await page.goBack();
  await region(page, 'From your watchlist').getByRole('link', { name: 'See all' }).click();
  await expect(page).toHaveURL(/#\/library\?show=want$/);
  expect(errors).toEqual([]);
});

test('Customize hides and moves sections, kept after reloading; Reset has Undo', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./');
  await expect.poll(() => sections(page)).toEqual(USUAL);
  await main(page).getByRole('button', { name: 'Customize Home' }).click();
  const sheet = sheetOf(page);
  await expect.poll(() => listed(sheet)).toEqual(ALL);
  await expect(sheet.getByRole('button', { name: 'Reset to usual' })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: 'Move Pinned up' })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: 'Move Your library down' })).toBeDisabled();
  await fits(page);
  await page.screenshot({ path: info.outputPath('customize.png') });

  // Recently added hidden.
  await sheet.getByRole('checkbox', { name: /^Recently added/ }).uncheck();
  // Didn't finish moved to the top with the keyboard: the focus stays on the section that moves.
  await sheet.getByRole('button', { name: 'Move Didn’t finish up' }).focus();
  const without = ALL.filter((s) => s !== 'Didn’t finish');
  for (const at of [3, 2, 1, 0]) {
    await page.keyboard.press('Enter');
    await expect.poll(() => listed(sheet)).toEqual([...without.slice(0, at), 'Didn’t finish', ...without.slice(at)]);
  }
  await expect(sheet.getByRole('button', { name: 'Move Didn’t finish up' })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: 'Move Didn’t finish down' })).toBeFocused();
  await sheet.getByRole('button', { name: 'Done' }).click();
  const chosen = ['Didn’t finish', '2026 goal', 'Watched in the last 12 months', 'From your watchlist', 'Your library'];
  await expect.poll(() => sections(page)).toEqual(chosen);

  // Kept on the device.
  await page.reload();
  await expect.poll(() => sections(page)).toEqual(chosen);

  // Reset closes the sheet, so its message (with Undo) can be tapped.
  await main(page).getByRole('button', { name: 'Customize Home' }).click();
  await expect(sheet.getByRole('checkbox', { name: /^Recently added/ })).not.toBeChecked();
  await sheet.getByRole('button', { name: 'Reset to usual' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => sections(page)).toEqual(USUAL);
  await toast(page, 'Home is back to the usual sections and order.').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => sections(page)).toEqual(chosen);
  expect(errors).toEqual([]);
});

test('Customize keeps sections a newer version of the app added, and waits for newer changes from another device', async ({ page }, info) => {
  const errors = watchErrors(page);
  // Saved by a newer version: a section this one doesn't know, after Pinned, and its own field.
  const data = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  data.settings = [
    {
      id: 'settings',
      createdAt: '2026-12-01T12:00:00.000Z',
      updatedAt: '2026-12-01T12:00:00.000Z',
      theme: 'system',
      place: 'streaming',
      weekStart: 1,
      homeSections: [{ id: 'pinned' }, { id: 'calendar', hidden: true, weeks: 2 }, { id: 'recent', hidden: true }],
    },
  ];
  const file = info.outputPath('library.json');
  writeFileSync(file, JSON.stringify(data));
  const repo = await fakeGitHub(page);
  await importSample(page, file);
  await page.goto('./');
  await expect.poll(() => sections(page)).toEqual(USUAL.filter((s) => s !== 'Recently added'));

  // Sync on, then another device hides Your library.
  await page.goto('./#/settings');
  await page.getByLabel('GitHub user name').fill('someone');
  await page.getByLabel('Access token', { exact: true }).fill('made-up-token');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByText('Sync is on.')).toBeVisible();
  await expect.poll(() => (repo.file ? JSON.parse(repo.file.text).settings.length : 0)).toBe(1);
  const theirs = JSON.parse(repo.file!.text);
  Object.assign(theirs.settings[0], {
    homeSections: [{ id: 'pinned' }, { id: 'calendar', hidden: true, weeks: 2 }, { id: 'recent', hidden: true }, { id: 'library', hidden: true }],
    // Earlier today on the other device; this one's clock says 12:00.
    updatedAt: '2026-12-29T11:00:00.000Z',
  });
  repo.file = { text: JSON.stringify(theirs), sha: repo.file!.sha + 1 };

  // Just after opening, with GitHub slow to answer: Customize waits for the newer choice.
  const release = repo.hold();
  await page.goto('./');
  await page.reload();
  await expect.poll(() => sections(page)).toContain('Your library');
  await main(page).getByRole('button', { name: 'Customize Home' }).click();
  await expect(main(page).getByRole('button', { name: 'Getting the latest…' })).toBeDisabled();
  await expect(sheetOf(page)).toHaveCount(0);
  release();
  const sheet = sheetOf(page);
  await expect(sheet.getByRole('checkbox', { name: /^Your library/ })).not.toBeChecked();
  await expect.poll(() => sections(page)).not.toContain('Your library');

  // A change here keeps the newer version's section where it was.
  await sheet.getByRole('checkbox', { name: /^Recently added/ }).check();
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect.poll(() => sections(page)).toContain('Recently added');
  await expect
    .poll(async () => JSON.parse(repo.file!.text).settings[0].homeSections.slice(0, 3))
    .toEqual([{ id: 'pinned' }, { id: 'calendar', hidden: true, weeks: 2 }, { id: 'watching' }]);
  expect(JSON.parse(repo.file!.text).settings[0].homeSections.find((s: { id: string }) => s.id === 'library')).toEqual({ id: 'library', hidden: true });
  expect(errors).toEqual([]);
});
