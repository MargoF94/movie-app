// Browser checks for the diary: the month calendar with posters, the keyboard, a day's viewings,
// logging a viewing on a past day (from the library, or a new movie through Add with a pretend
// Wikidata), and the list by month. With the made-up library; the clock is set to Dec 29, 2026.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fakeWiki, importSample, SAMPLE, smallTargets, toast, watchErrors } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00'));
});

/** Every visible control has a name, none is too small to tap, and nothing runs off the side. */
async function checkControls(page: Page) {
  const controls = page.locator('main').locator('button, a[href], input:not([type=hidden]):not([type=file]), select, textarea');
  for (const c of await controls.all()) if (await c.isVisible()) await expect(c).toHaveAccessibleName(/\S/);
  expect(await smallTargets(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

const main = (page: Page) => page.getByRole('main');
/** A day in the calendar, by its whole name ("Sunday, December 20, 1 movie"), or a part of it. */
const day = (page: Page, name: string | RegExp) => page.getByRole('gridcell', { name, exact: typeof name === 'string' });
const card = (page: Page) => main(page).getByRole('region').filter({ has: page.getByRole('heading', { level: 3 }) });

test('the calendar: posters on the days, today marked, weeks as set, and Back returns to the day', async ({ page }, info) => {
  const errors = watchErrors(page);

  // An empty diary says how things get there.
  await page.goto('./#/diary');
  await expect(main(page).getByRole('heading', { level: 1, name: 'Diary' })).toBeVisible();
  await expect(main(page)).toContainText('Your diary is empty.');
  await page.goto('./#/diary?view=list');
  await expect(main(page)).toContainText('Your diary is empty.');

  await importSample(page);
  await page.goto('./#/diary');
  await expect(main(page).getByRole('heading', { level: 2, name: 'December 2026' })).toBeVisible();
  await expect(main(page).getByText('Nothing logged', { exact: true })).toBeVisible();
  await expect(main(page)).not.toContainText('Your diary is empty.');
  const today = day(page, 'Tuesday, December 29, today');
  await expect(today).toHaveAttribute('aria-selected', 'true');
  await expect(today).toHaveAttribute('tabindex', '0');
  await expect(page.getByRole('columnheader')).toHaveText(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  await expect(page.getByRole('columnheader').first()).toHaveAccessibleName('Monday');
  // December 2026 starts on a Tuesday: the grid starts on the Monday before.
  await expect(page.getByRole('gridcell').first()).toHaveAttribute('data-day', '2026-11-30');
  await expect(card(page).getByRole('heading')).toHaveText('Tuesday, December 29 · Today');
  await expect(card(page)).toContainText('Nothing logged on this day.');

  await main(page).getByRole('button', { name: 'Previous month' }).click();
  await expect(main(page).getByRole('heading', { level: 2, name: 'November 2026' })).toBeVisible();
  await expect(main(page).getByText('1 watched', { exact: true })).toBeVisible();
  const lanterns = day(page, 'Sunday, November 29, 1 movie');
  await expect(lanterns.locator('.poster')).toHaveCount(1);
  await expect(day(page, 'Saturday, November 28')).toBeVisible();
  await expect(day(page, 'Saturday, November 28').locator('.poster')).toHaveCount(0);
  await lanterns.click();
  await expect(page).toHaveURL(/#\/diary\?d=2026-11-29$/);
  await expect(lanterns).toHaveAttribute('aria-selected', 'true');
  await expect(card(page).getByRole('heading')).toHaveText('Sunday, November 29');
  const entry = card(page).getByRole('listitem');
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText('Paper Lanterns at Dusk');
  await expect(entry).toContainText('Rewatch');
  await expect(entry).toContainText('TV · with Sam');
  // The rating that day, in words for screen readers.
  await expect(entry).toContainText('4½ stars out of 5');
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('calendar.png'), fullPage: true });

  // Open the movie, then Back: the same day again.
  await entry.getByRole('link', { name: /Paper Lanterns at Dusk/ }).click();
  await expect(page).toHaveURL(/#\/movie\/m-lanterns$/);
  await page.goBack();
  await expect(page).toHaveURL(/#\/diary\?d=2026-11-29$/);
  await expect(card(page).getByRole('heading')).toHaveText('Sunday, November 29');

  // Today comes back to the current month; the Diary tab too.
  await main(page).getByRole('button', { name: 'Today' }).click();
  await expect(page).toHaveURL(/#\/diary$/);
  await expect(main(page).getByRole('heading', { level: 2, name: 'December 2026' })).toBeVisible();

  // Weeks start on the day set in Settings.
  await page.goto('./#/settings');
  await page.getByLabel('First day of the week').selectOption('Sunday');
  await page.goto('./#/diary?d=2026-11-29');
  await expect(page.getByRole('columnheader')).toHaveText(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  // November 1, 2026 is a Sunday: the first day shown.
  await expect(page.getByRole('gridcell').first()).toHaveAttribute('data-day', '2026-11-01');
  expect(errors).toEqual([]);
});

test('the keyboard: one stop for Tab, arrows between days, Page Up and Down by a month', async ({ page }) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/diary?d=2026-11-29');
  await day(page, /November 29/).focus();

  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('data-day'));
  await page.keyboard.press('ArrowRight');
  await expect.poll(focused).toBe('2026-11-30');
  await page.keyboard.press('ArrowDown');
  await expect.poll(focused).toBe('2026-12-07');
  await expect(main(page).getByRole('heading', { level: 2, name: 'December 2026' })).toBeVisible();
  await expect(day(page, /December 7/)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect.poll(focused).toBe('2026-12-13');
  await page.keyboard.press('Home');
  await expect.poll(focused).toBe('2026-12-07');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(focused).toBe('2026-12-06');
  await page.keyboard.press('PageUp');
  await expect.poll(focused).toBe('2026-11-06');
  await page.keyboard.press('PageDown');
  await page.keyboard.press('PageDown');
  await expect.poll(focused).toBe('2027-01-06');
  await page.keyboard.press('ArrowUp');
  await expect.poll(focused).toBe('2026-12-30');
  // The address follows once the keys stop, for Back.
  await expect(page).toHaveURL(/#\/diary\?d=2026-12-30$/);
  await expect(card(page).getByRole('heading')).toHaveText('Wednesday, December 30');
  await expect(card(page)).toContainText('This day hasn’t come yet.');
  await expect(card(page).getByRole('button', { name: 'Log a viewing on this day' })).toHaveCount(0);

  // Only the chosen day is a Tab stop: Tab leaves the calendar.
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator(':focus')).toHaveAccessibleName('Today');
  await page.keyboard.press('Tab');
  await expect.poll(focused).toBe('2026-12-30');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/diary\?d=2026-12-29$|#\/diary$/);
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveAccessibleName('Log a viewing on this day');
  expect(errors).toEqual([]);
});

test('logs a viewing on a past day: the watchlist first, the sheet starts on that day, with Undo', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/diary?d=2026-12-20');
  await expect(card(page)).toContainText('Nothing logged on this day.');

  const open = card(page).getByRole('button', { name: 'Log a viewing on this day' });
  await open.click();
  const pick = page.getByRole('dialog', { name: 'Log a viewing' });
  await expect(pick).toContainText('On Sunday, December 20');
  const movies = pick.getByRole('list', { name: 'Movies in your library' }).getByRole('button');
  await expect(movies).toHaveCount(8);
  // The watchlist first, newest on it first; then the rest.
  await expect(movies.nth(0)).toContainText('Night Market Detectives');
  await expect(movies.nth(0)).toContainText('Want to watch');
  await expect(movies.nth(1)).toContainText('Orbit of Small Things II: Driftwork');
  await expect(movies.nth(2)).toContainText('The Cartographer’s Dog');
  await expect(movies.nth(2)).toContainText('Didn’t finish');
  await expect(movies.nth(3)).toContainText('Watched');
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('pick.png') });

  // Titles in any script, original titles and their readings.
  const find = pick.getByRole('searchbox', { name: 'Find a movie in your library' });
  await find.fill('трамвай');
  await expect(movies).toHaveText([/The Last Tram Before Dawn/]);
  await find.fill('natsu no');
  await expect(movies).toHaveText([/The Station at Summer’s End/]);
  await find.fill('lanterns');
  await movies.first().click();

  const sheet = page.getByRole('dialog', { name: 'When did you watch it?' });
  await expect(sheet).toContainText('Paper Lanterns at Dusk');
  await expect(sheet.getByRole('radio', { name: 'Another day' })).toBeChecked();
  await expect(sheet.getByLabel('Day', { exact: true })).toHaveValue('2026-12-20');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Logged “Paper Lanterns at Dusk” on Dec 20, 2026.')).toBeVisible();
  await expect(open).toBeFocused();
  await expect(day(page, 'Sunday, December 20, 1 movie')).toBeVisible();
  await expect(card(page).getByRole('listitem')).toContainText('Rewatch');
  await expect(main(page).getByText('1 watched', { exact: true })).toBeVisible();

  await toast(page, 'Logged “Paper Lanterns at Dusk”').getByRole('button', { name: 'Undo' }).click();
  await expect(day(page, 'Sunday, December 20')).toBeVisible();
  await expect(card(page)).toContainText('Nothing logged on this day.');

  // Another day chosen in the sheet: the calendar follows it.
  await open.click();
  await pick.getByRole('button', { name: /Orbit of Small Things II/ }).click();
  await sheet.getByLabel('Day', { exact: true }).fill('2026-11-14');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Logged “Orbit of Small Things II: Driftwork” on Nov 14, 2026.')).toBeVisible();
  await expect(page).toHaveURL(/#\/diary\?d=2026-11-14$/);
  await expect(card(page).getByRole('heading')).toHaveText('Saturday, November 14');
  await expect(card(page)).toContainText('Orbit of Small Things II: Driftwork');
  // Logging took it off the watchlist.
  await open.click();
  await expect(movies.first()).toContainText('Night Market Detectives');
  await expect(pick.getByRole('button', { name: /Driftwork/ })).toContainText('Watched');
  await pick.getByRole('button', { name: 'Close' }).click();
  await expect(open).toBeFocused();

  // A day in another year: the sheet, which covers the month on a phone, says the year.
  await page.goto('./#/diary?d=2025-12-20');
  await card(page).getByRole('button', { name: 'Log a viewing on this day' }).click();
  await expect(pick).toContainText('On Saturday, December 20, 2025');
  await pick.getByRole('button', { name: 'Close' }).click();
  await page.goto('./#/diary?d=2026-11-14');

  // Editing a viewing from the day: moved to another day, the calendar follows.
  await card(page).getByRole('button', { name: 'Edit viewing: Orbit of Small Things II: Driftwork, Nov 14, 2026' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit viewing' });
  await edit.getByLabel('Day', { exact: true }).fill('2026-11-15');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Viewing saved.')).toBeVisible();
  await expect(card(page).getByRole('heading')).toHaveText('Sunday, November 15');
  await expect(card(page)).toContainText('Orbit of Small Things II: Driftwork');
  expect(errors).toEqual([]);
});

test('Find a new movie opens Add with the day and what was typed; Watched starts on that day', async ({ page }) => {
  const errors = watchErrors(page);
  const seen = await fakeWiki(page, { search: () => ['Q900001'] });
  await importSample(page);
  await page.goto('./#/diary?d=2026-12-20');
  await card(page).getByRole('button', { name: 'Log a viewing on this day' }).click();
  const pick = page.getByRole('dialog', { name: 'Log a viewing' });
  await pick.getByRole('searchbox').fill('Orbit Station');
  await expect(pick.getByRole('status')).toHaveText('No movie in your library matches “Orbit Station”. Find a new movie looks for it everywhere.');
  await pick.getByRole('button', { name: 'Find a new movie' }).click();

  await expect(page).toHaveURL(/#\/add\?on=2026-12-20&q=Orbit%20Station$/);
  await expect(main(page)).toContainText('For your diary: find the movie, then choose Watched. It’s logged on Dec 20, 2026.');
  await expect(page.getByLabel('Title or link')).toHaveValue('Orbit Station');
  await expect(main(page).getByRole('link', { name: 'Type it in' }).first()).toHaveAttribute('href', '#/add/new?on=2026-12-20');
  await main(page).getByRole('button', { name: /Orbit Station/ }).click();
  const preview = main(page).getByRole('region', { name: 'Orbit Station' });
  await preview.getByRole('button', { name: 'Watched' }).click();
  const sheet = page.getByRole('dialog', { name: 'When did you watch it?' });
  await expect(sheet.getByLabel('Day', { exact: true })).toHaveValue('2026-12-20');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Added “Orbit Station” as watched on Dec 20, 2026.')).toBeVisible();

  // A search of your own replaces the diary's, and the day stays.
  await page.getByLabel('Title or link').fill('Orbit');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page).toHaveURL(/#\/add\?on=2026-12-20$/);

  await main(page).getByRole('link', { name: 'Back to the diary' }).click();
  await expect(page).toHaveURL(/#\/diary\?d=2026-12-20$/);
  await expect(day(page, 'Sunday, December 20, 1 movie')).toBeVisible();
  await expect(card(page)).toContainText('Orbit Station');
  expect(seen.elsewhere).toEqual([]);
  expect(seen.withCredentials).toEqual([]);
  expect(errors).toEqual([]);
});

test('the list: by month, newest first, rewatches marked, Day not known last, 100 at a time', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/diary?d=2026-11-29');
  await main(page).getByRole('button', { name: 'List' }).click();
  await expect(page).toHaveURL(/#\/diary\?d=2026-11-29&view=list$/);
  await expect(main(page).getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');

  const months = main(page).getByRole('heading', { level: 2 });
  await expect(months).toHaveText(['November 2026', 'October 2026', 'August 2026', 'June 2026', 'April 2026', 'March 2026', 'January 2026', 'Day not known']);
  const section = (name: string) => main(page).getByRole('region', { name });
  await expect(section('November 2026')).toContainText('1 watched');
  await expect(section('November 2026').getByRole('listitem')).toContainText('Sun29');
  await expect(section('November 2026').getByRole('listitem')).toContainText('Rewatch');
  await expect(section('August 2026')).toContainText('1 didn’t finish');
  await expect(section('August 2026').getByRole('listitem')).toContainText('Didn’t finish at 40 min');
  await expect(section('August 2026').getByRole('listitem')).toContainText('Streaming: Prime Video');
  await expect(section('Day not known').getByRole('listitem')).toContainText('Saltwater Hymns');
  await expect(main(page).getByRole('button', { name: /Show older/ })).toHaveCount(0);
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('list.png'), fullPage: true });

  // Editing from the list: moved to December, it's listed there; Undo puts it back.
  await main(page).getByRole('button', { name: 'Edit viewing: Paper Lanterns at Dusk, Nov 29, 2026' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit viewing' });
  await edit.getByLabel('Day', { exact: true }).fill('2026-12-01');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(months.first()).toHaveText('December 2026');
  await toast(page, 'Viewing saved.').getByRole('button', { name: 'Undo' }).click();
  await expect(months.first()).toHaveText('November 2026');

  // Back to the calendar, on the same day.
  await main(page).getByRole('button', { name: 'Calendar' }).click();
  await expect(page).toHaveURL(/#\/diary\?d=2026-11-29$/);
  await expect(card(page).getByRole('heading')).toHaveText('Sunday, November 29');
  expect(errors).toEqual([]);
});

test('a long diary shows 100 viewings at a time', async ({ page }, info) => {
  const errors = watchErrors(page);
  // The made-up library with 150 more viewings, one a day from Jan 1, 2025.
  const data = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  const start = Date.UTC(2025, 0, 1);
  for (let i = 0; i < 150; i++) {
    const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
    data.viewings.push({ id: `long-${i}`, createdAt: `${date}T20:00:00.000Z`, updatedAt: `${date}T20:00:00.000Z`, movieId: 'm-tram', date, place: 'tv' });
  }
  const file = info.outputPath('long-library.json');
  writeFileSync(file, JSON.stringify(data));
  await page.goto('./#/settings');
  await page.locator('input[type=file]').setInputFiles(file);
  const dialog = page.getByRole('dialog', { name: 'Import this backup?' });
  await expect(dialog).toContainText('158 viewings');
  await dialog.getByRole('button', { name: 'Import' }).click();
  await expect(page.getByText(/Imported \d+ changes/)).toBeVisible();

  await page.goto('./#/diary?view=list');
  const rows = main(page).getByRole('listitem');
  await expect(rows).toHaveCount(100);
  const more = main(page).getByRole('button', { name: 'Show older (58 viewings more)' });
  await more.click();
  await expect(rows).toHaveCount(158);
  await expect(more).toHaveCount(0);
  // Before Show older, the month cut short still counted all of its viewings.
  await page.reload();
  const february = main(page).getByRole('region', { name: 'February 2025' });
  await expect(february.getByRole('listitem')).toHaveCount(2);
  await expect(february).toContainText('28 watched');
  expect(errors).toEqual([]);
});
