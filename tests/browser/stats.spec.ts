// Browser checks for Stats, with the made-up library (tests/fixtures/sample-library.json: 8 movies and
// 8 viewings, one of them without a day). The clock is set to Dec 29, 2026, so This year is 2026.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { dark, importSample, phone, smallTargets, watchErrors } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00'));
});

const main = (page: Page) => page.getByRole('main');
const exactly = (text: string) => new RegExp(`^${text}$`);
/** One of the numbers on top, found by its label. */
const tile = (page: Page, label: string) => main(page).locator('.numbers .tile').filter({ has: page.locator('dt', { hasText: exactly(label) }) });
const chart = (page: Page, title: string) => main(page).locator('figure.chart').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const bars = (page: Page, title: string) => main(page).locator('section.bars').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
/** A top list's rows, as "name count". */
const rows = (list: Locator) =>
  list.locator('a').evaluateAll((as) => as.map((a) => `${a.querySelector('.name')!.textContent} ${a.querySelector('.value')!.firstChild!.textContent}`));
const labelsOf = (c: Locator) => c.locator('svg text.tick[text-anchor="middle"]');
/** How many labels under a chart's columns touch or overlap the one before. */
const crowded = (c: Locator) =>
  labelsOf(c).evaluateAll((ts) => {
    const boxes = ts.map((t) => t.getBoundingClientRect());
    return boxes.slice(1).filter((b, i) => b.left < boxes[i].right + 2).length;
  });
/** A table's body rows, each as its cells joined by spaces. */
const tableRows = (t: Locator) =>
  t.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent).join(' ')));

/** Opens Stats, with the mouse out of the way (a pointer resting on a chart shows its numbers). */
async function openStats(page: Page, query = '') {
  await page.goto(`./#/stats${query}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Stats' })).toBeVisible();
  await page.mouse.move(1, 1);
}

test('Stats counts this year: numbers, charts with tables, top lists that open their movies', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await openStats(page);
  const periods = main(page).getByRole('group', { name: 'Period' });
  await expect(periods.getByRole('button', { name: 'This year' })).toHaveAttribute('aria-pressed', 'true');
  await expect(periods.getByRole('button', { name: 'All time' })).toHaveAttribute('aria-pressed', 'false');
  await expect(main(page).getByText('Showing Jan 1 – Dec 29, 2026')).toBeVisible();

  // Five movies to the end. Paper Lanterns twice (January, then a rewatch in November); Saltwater
  // Hymns once, a rewatch because its first viewing (no day) came before; the dog movie was stopped.
  await expect(tile(page, 'Movies watched').locator('.value')).toHaveText('5');
  await expect(tile(page, 'Times watched').locator('.value')).toHaveText('6');
  await expect(tile(page, 'Times watched').locator('.sub')).toHaveText('4 new · 2 rewatches');
  // 703 minutes: the five movies' running times, Paper Lanterns twice, and 40 of the stopped one.
  await expect(tile(page, 'Hours watched').locator('.value')).toHaveText('11.7');
  await expect(tile(page, 'Didn’t finish').locator('.value')).toHaveText('1');
  // Paper Lanterns counts with November's 4½ stars, not January's 4.
  await expect(tile(page, 'Average rating').locator('.value')).toHaveText('4.2');
  await expect(tile(page, 'Average rating').locator('.sub')).toHaveText('out of 5, from 5 movies');
  await expect(main(page).getByText('1 viewing has no day, so it counts only in All time.')).toBeVisible();

  // Every month labelled, with none touching: one letter each on a phone, short names on a computer.
  const months = chart(page, 'Watched each month');
  await expect(labelsOf(months)).toHaveText(
    phone(info) ? [...'JFMAMJJASOND'] : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  );
  expect(await crowded(months)).toBe(0);
  // The theme's colours: new viewings violet, rewatches amber.
  const fill = (k: number) => months.locator(`path.k${k}`).first().evaluate((p) => getComputedStyle(p).fill);
  expect(await fill(0)).toBe(dark(info) ? 'rgb(147, 128, 208)' : 'rgb(103, 80, 164)');
  expect(await fill(1)).toBe(dark(info) ? 'rgb(196, 127, 63)' : 'rgb(176, 103, 42)');

  // A column's numbers: tapped on a phone (a second tap hides them), pointed at with a mouse. The chart
  // is brought to the middle of the screen first, as a person would scroll to it: a column half under
  // the tab bar would get the tap on the tab (it did with GitHub's taller fonts).
  await months.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const tip = months.locator('.tip');
  const march = months.locator('rect.hit').nth(2);
  if (phone(info)) await march.tap();
  else await march.hover();
  await expect(tip.locator('.tip-title')).toHaveText('March 2026');
  await expect(tip.locator('.tip-row')).toHaveText(['1New', '0Rewatch']);
  if (phone(info)) await march.tap();
  else await page.mouse.move(1, 1);
  await expect(tip).toHaveCount(0);
  if (phone(info)) {
    // A tap anywhere else hides them too.
    await march.tap();
    await expect(tip).toBeVisible();
    await page.getByRole('heading', { level: 1, name: 'Stats' }).tap();
    await expect(tip).toHaveCount(0);
  }

  // With a keyboard or a screen reader: a slider over the columns, starting at the highest one.
  const slider = months.getByRole('slider', { name: 'Watched each month' });
  await expect(slider).toHaveAttribute('aria-valuetext', 'January 2026: 1 new, 0 rewatch');
  await slider.focus();
  await expect(tip.locator('.tip-title')).toHaveText('January 2026');
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', 'February 2026: 0 new, 0 rewatch');
  await expect(tip.locator('.tip-title')).toHaveText('February 2026');
  await slider.blur();
  await expect(tip).toHaveCount(0);

  // The same numbers as a table.
  await months.getByText('Show table').click();
  await expect(months.locator('summary')).toHaveText('Hide table');
  const monthTable = months.getByRole('table', { name: 'Watched each month' });
  await expect(monthTable.locator('thead th')).toHaveText(['Month', 'New', 'Rewatch', 'Total']);
  expect(await tableRows(monthTable)).toEqual([
    'January 2026 1 0 1',
    'February 2026 0 0 0',
    'March 2026 1 0 1',
    'April 2026 1 0 1',
    'May 2026 0 0 0',
    'June 2026 1 0 1',
    'July 2026 0 0 0',
    'August 2026 0 0 0',
    'September 2026 0 0 0',
    'October 2026 0 1 1',
    'November 2026 0 1 1',
    'December 2026 0 0 0',
  ]);

  const ratings = chart(page, 'Your ratings');
  await expect(labelsOf(ratings)).toHaveText(['½', '1', '1½', '2', '2½', '3', '3½', '4', '4½', '5']);
  expect(await crowded(ratings)).toBe(0);
  await ratings.getByText('Show table').click();
  const ratingTable = ratings.getByRole('table', { name: 'Your ratings' });
  await expect(ratingTable.locator('thead th')).toHaveText(['Rating', 'Movies']);
  expect(await tableRows(ratingTable)).toEqual([
    '½ star 0',
    '1 star 0',
    '1½ stars 0',
    '2 stars 0',
    '2½ stars 0',
    '3 stars 0',
    '3½ stars 1',
    '4 stars 2',
    '4½ stars 1',
    '5 stars 1',
  ]);

  // Top lists: the most first, ties A to Z.
  expect(await rows(bars(page, 'Directors'))).toEqual([
    'Ada Lindqvist 1',
    'Arkady Melnikov 1',
    'Mira Okonkwo-Hale 1',
    'Sumiko Takamura 1',
    'Theo Vance 1',
  ]);
  expect(await rows(bars(page, 'Actors'))).toEqual(['Ada Lindqvist 1', 'Paloma Ruiz 1']);
  expect(await rows(bars(page, 'Genres'))).toEqual(['Drama 3', 'Documentary 1', 'Mystery 1', 'Science Fiction 1']);
  expect(await rows(bars(page, 'Countries'))).toEqual(['Japan 1', 'Norway 1', 'Russia 1', 'United Kingdom 1', 'United States 1']);
  expect(await rows(bars(page, 'Languages'))).toEqual(['English 2', 'Japanese 1', 'Norwegian 1', 'Russian 1']);
  expect(await rows(bars(page, 'Decades'))).toEqual(['2010s 3', '2020s 2']);
  expect(await rows(bars(page, 'Places'))).toEqual(['Cinema 2', 'Streaming 2', 'TV 1', 'Download 1']);
  expect(await rows(bars(page, 'Streaming services'))).toEqual(['MUBI 1', 'Netflix 1']);
  expect(await rows(bars(page, 'Cinemas'))).toEqual(['Odeon Riverside 1', 'Rio Cinema 1']);
  // The TV viewing doesn't name a channel.
  await expect(bars(page, 'TV channels')).toHaveCount(0);
  await expect(bars(page, 'Genres').getByRole('link', { name: /Drama/ })).toHaveAccessibleName(/^Drama\s*3\s+movies$/);
  await expect(bars(page, 'Places').getByRole('link', { name: /Cinema/ })).toHaveAccessibleName(/^Cinema\s*2\s+times$/);

  // Each row is big enough to tap; nothing is too small or wider than the screen.
  const heights = await main(page).locator('section.bars a').evaluateAll((as) => as.map((a) => a.getBoundingClientRect().height));
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
  expect(await smallTargets(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('stats.png'), fullPage: true });

  // A genre opens those movies in the Library, watched this year; a person opens their page.
  await bars(page, 'Genres').getByRole('link', { name: /Drama/ }).click();
  await expect(page).toHaveURL(/#\/library\?genre=g-drama&year=2026$/);
  const on = page.getByRole('list', { name: 'Filters on' });
  await expect(on.getByRole('button', { name: 'Remove filter: Genre, Drama' })).toBeVisible();
  await expect(on.getByRole('button', { name: 'Remove filter: Year watched, Watched in 2026' })).toBeVisible();
  await expect(main(page)).toContainText('3 movies');
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Stats' })).toBeVisible();
  await bars(page, 'Directors').getByRole('link', { name: /Theo Vance/ }).click();
  await expect(page).toHaveURL(/#\/person\/p-vance$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Theo Vance' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Stats keeps the period in the address, and counts custom dates', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await openStats(page);
  const periods = main(page).getByRole('group', { name: 'Period' });

  // A year with nothing logged.
  await periods.getByRole('button', { name: 'Last year' }).click();
  await expect(page).toHaveURL(/#\/stats\?p=last-year$/);
  await expect(periods.getByRole('button', { name: 'Last year' })).toHaveAttribute('aria-pressed', 'true');
  await expect(periods.getByRole('button', { name: 'This year' })).toHaveAttribute('aria-pressed', 'false');
  await expect(main(page).getByText('Showing Jan 1 – Dec 31, 2025')).toBeVisible();
  await expect(tile(page, 'Movies watched').locator('.value')).toHaveText('0');
  await expect(tile(page, 'Average rating').locator('.value')).toHaveText('—');
  await expect(tile(page, 'Average rating').locator('.sub')).toHaveText('no ratings in this period');
  await expect(chart(page, 'Watched each month')).toContainText('Nothing in this period.');
  await expect(chart(page, 'Your ratings')).toContainText('No ratings in this period.');
  await expect(main(page).getByRole('heading', { name: 'Most watched' })).toHaveCount(0);
  await expect(main(page).getByRole('heading', { name: 'Where you watched' })).toHaveCount(0);
  expect(await smallTargets(page)).toEqual([]);

  // All time: the viewing without a day counts, but has no column.
  await periods.getByRole('button', { name: 'All time' }).click();
  await expect(page).toHaveURL(/#\/stats\?p=all$/);
  await expect(main(page).getByText('Showing everything you’ve logged')).toBeVisible();
  await expect(tile(page, 'Times watched').locator('.value')).toHaveText('7');
  await expect(tile(page, 'Times watched').locator('.sub')).toHaveText('5 new · 2 rewatches');
  await expect(tile(page, 'Hours watched').locator('.value')).toHaveText('13.2');
  await expect(main(page).getByText(/has no day/)).toHaveCount(0);
  await expect(chart(page, 'Watched each month')).toContainText('1 viewing without a day isn’t shown.');
  expect(await rows(bars(page, 'Places'))).toEqual(['Cinema 2', 'Streaming 2', 'TV 1', 'Disc 1', 'Download 1']);

  // Coming back from a movie's page keeps the period.
  await bars(page, 'Genres').getByRole('link', { name: /Documentary/ }).click();
  await expect(page).toHaveURL(/#\/library\?genre=g-doc&show=watched$/);
  await expect(main(page)).toContainText('1 movie');
  await page.goBack();
  await expect(page).toHaveURL(/#\/stats\?p=all$/);
  await expect(periods.getByRole('button', { name: 'All time' })).toHaveAttribute('aria-pressed', 'true');
  await expect(tile(page, 'Times watched').locator('.value')).toHaveText('7');

  // This month: a column a day; nothing was watched in December.
  await periods.getByRole('button', { name: 'This month' }).click();
  await expect(page).toHaveURL(/#\/stats\?p=this-month$/);
  await expect(main(page).getByText('Showing Dec 1 – 29, 2026')).toBeVisible();
  await expect(chart(page, 'Watched each day')).toContainText('Nothing in this period.');

  // The last 12 months run up to today, as on Home: 13 columns, from December 2025.
  await periods.getByRole('button', { name: 'Last 12 months' }).click();
  await expect(page).toHaveURL(/#\/stats\?p=last-12$/);
  await expect(main(page).getByText('Showing Dec 30, 2025 – Dec 29, 2026')).toBeVisible();
  await expect(tile(page, 'Movies watched').locator('.value')).toHaveText('5');
  const months = chart(page, 'Watched each month');
  await expect(months.locator('rect.hit')).toHaveCount(13);
  expect(await crowded(months)).toBe(0);

  // Custom dates start from the period on screen, up to today.
  await periods.getByRole('button', { name: 'This year' }).click();
  await expect(page).toHaveURL(/#\/stats$/);
  await periods.getByRole('button', { name: 'Custom dates' }).click();
  await expect(page).toHaveURL(/#\/stats\?p=custom&from=2026-01-01&to=2026-12-29$/);
  const from = main(page).getByLabel('From', { exact: true });
  const to = main(page).getByLabel('To', { exact: true });
  await expect(from).toHaveValue('2026-01-01');
  await expect(to).toHaveValue('2026-12-29');
  await from.fill('2026-03-01');
  await to.fill('2026-06-30');
  await expect(main(page).getByText('Showing Mar 1 – Jun 30, 2026')).toBeVisible();
  await expect(page).toHaveURL(/#\/stats\?p=custom&from=2026-03-01&to=2026-06-30$/);
  // The Station (March), the Last Tram (April) and Orbit (June).
  await expect(tile(page, 'Movies watched').locator('.value')).toHaveText('3');
  await expect(tile(page, 'Times watched').locator('.sub')).toHaveText('3 new · 0 rewatches');
  await expect(chart(page, 'Watched each month').locator('rect.hit')).toHaveCount(4);
  expect(await smallTargets(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('custom.png'), fullPage: true });

  // Still the same after reloading.
  await page.reload();
  await expect(main(page).getByText('Showing Mar 1 – Jun 30, 2026')).toBeVisible();
  await expect(periods.getByRole('button', { name: 'Custom dates' })).toHaveAttribute('aria-pressed', 'true');
  await expect(tile(page, 'Movies watched').locator('.value')).toHaveText('3');
  expect(errors).toEqual([]);
});

test('Stats with nothing logged says how to start', async ({ page }) => {
  const errors = watchErrors(page);
  await openStats(page);
  await expect(main(page)).toContainText('Nothing to count yet. Log a viewing on a movie’s page');
  await expect(main(page).getByRole('group', { name: 'Period' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
