// Browser checks for Search, with the made-up library.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fakeWiki, importFile, importSample, SAMPLE, smallTargets, watchErrors } from './helpers';

const box = (page: Page) => page.getByRole('searchbox', { name: 'Search your movies' });
const group = (page: Page, name: string) => page.getByRole('region', { name });
const rows = (page: Page, name: string) => group(page, name).getByRole('listitem');

test('finds titles in any script, people, series, lists, genres and tags', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./');
  await page.getByRole('link', { name: 'Search', exact: true }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/#\/search$/);
  await expect(box(page)).toBeFocused();
  await expect(page.getByText('Search your movies on this device')).toBeVisible();

  await box(page).fill('orbit');
  await expect(rows(page, 'Movies')).toHaveText([/Orbit of Small Things\s*2023/, /Orbit of Small Things II: Driftwork/]);
  await expect(rows(page, 'Movies').first().locator('mark')).toHaveText('Orbit');
  await expect(rows(page, 'Series')).toHaveText([/The Orbit Cycle\s*Series · 2 of 3 in your library/]);
  const kinds = page.getByRole('group', { name: 'Show' });
  await expect(kinds.getByRole('button')).toHaveText([/All\s*3/, /Movies\s*2/, /Series\s*1/]);
  await expect(page.getByRole('search').getByRole('status')).toHaveText('3 results for “orbit”');
  expect(await smallTargets(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('orbit.png'), fullPage: true });

  // Original titles, their Latin letters, and other scripts.
  await box(page).fill('夏の');
  await expect(rows(page, 'Movies')).toHaveText([/The Station at Summer’s End\s*Original title: 夏の終わりの駅/]);
  await expect(rows(page, 'Movies').locator('mark')).toHaveText('夏の');
  await box(page).fill('owari');
  await expect(rows(page, 'Movies')).toHaveText([/In Latin letters: Natsu no Owari no Eki/]);
  await box(page).fill('ТРАМВАЙ');
  await expect(rows(page, 'Movies')).toHaveText([/The Last Tram Before Dawn\s*Original title: Последний трамвай/]);
  // A straight apostrophe finds a curly one.
  await box(page).fill("summer's");
  await expect(rows(page, 'Movies').locator('mark')).toHaveText('Summer’s');

  // People by any of their names.
  await box(page).fill('мельников');
  await expect(rows(page, 'People')).toHaveText([/Arkady Melnikov\s*Also known as: Аркадий Мельников\s*Director · 1 movie/]);
  await box(page).fill('高村');
  await expect(rows(page, 'People')).toHaveText([/Sumiko Takamura/]);
  await rows(page, 'People').getByRole('link').click();
  await expect(page).toHaveURL(/#\/person\/p-takamura$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Sumiko Takamura' })).toBeVisible();
  await page.goBack();
  await expect(box(page)).toHaveValue('高村');
  await expect(rows(page, 'People')).toHaveCount(1);
  await expect(box(page)).not.toBeFocused(); // back to the results: they stay in view

  // Lists, genres and tags; a tag opens the Library showing its movies.
  await box(page).fill('best of');
  await expect(rows(page, 'Lists')).toHaveText([/Best of 2026\s*Ranked list · 2 movies/]);
  await box(page).fill('drama');
  await expect(rows(page, 'Genres and tags')).toHaveText([/Drama\s*Genre · 3 movies/]);
  await box(page).fill('rainy');
  await expect(rows(page, 'Genres and tags')).toHaveText([/rainy day\s*Tag · 2 movies/]);
  await rows(page, 'Genres and tags').getByRole('link').click();
  await expect(page).toHaveURL(/#\/library\?tag=t-rainy$/);
  expect(errors).toEqual([]);
});

test('finds my words in reviews and notes, and keeps spoilers hidden', async ({ page }) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/search');

  await box(page).fill('quiet');
  const notes = rows(page, 'Reviews and notes');
  await expect(notes).toHaveText([/Quiet and warm\. \(spoiler\) got me\.\s*Your review · Paper Lanterns at Dusk/]);
  await expect(notes.locator('mark')).toHaveText('Quiet');

  // Words in a spoiler are found, but not shown.
  await box(page).fill('the river');
  await expect(notes).toHaveText([/Found in a spoiler, so it stays hidden here\.\s*Your review · Paper Lanterns at Dusk/]);
  await expect(page.getByText(/ending at the river/)).toHaveCount(0);

  await box(page).fill('second time');
  await expect(notes).toHaveText([/Better the second time\.\s*Viewing on Nov 29, 2026 · Paper Lanterns at Dusk/]);
  await box(page).fill('easily');
  await expect(notes).toHaveText([/Easily first\.\s*Note in “Best of 2026” · The Station at Summer’s End/]);
  await notes.getByRole('link').click();
  await expect(page).toHaveURL(/#\/list\/l-best$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Best of 2026' })).toBeVisible();
  await page.goBack();
  await expect(box(page)).toHaveValue('easily');
  await box(page).fill('so far');
  await expect(notes).toHaveText([/So far\.\s*List description · Best of 2026/]);
  expect(errors).toEqual([]);
});

test('keeps the search for Back, shows one kind, and long results 50 at a time', async ({ page }, info) => {
  const errors = watchErrors(page);
  // The made-up library with 60 more made-up movies.
  const data = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  const base = data.movies.find((m: { id: string }) => m.id === 'm-market');
  for (let i = 1; i <= 60; i++) data.movies.push({ ...base, id: `m-extra-${i}`, title: `Made-up Night ${String(i).padStart(2, '0')}`, wikidataId: undefined, imdbId: undefined });
  const file = info.outputPath('long-library.json');
  writeFileSync(file, JSON.stringify(data));
  await importFile(page, file, '68 movies');
  await page.goto('./#/search');

  // Opening a result straight after typing (before the pause that saves it) still keeps it for Back.
  await box(page).fill('orbit cy');
  await group(page, 'Series').getByRole('link').click();
  await expect(page).toHaveURL(/#\/series\/c-orbit$/);
  // Back only once the series' page is open, as a person would (else the search page never closed).
  await expect(page.getByRole('heading', { level: 1, name: 'The Orbit Cycle' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/#\/search\?q=orbit\+cy$/);
  await expect(box(page)).toHaveValue('orbit cy');
  await expect(rows(page, 'Series')).toHaveCount(1);

  // The address follows once typing pauses.
  await box(page).fill('night');
  await expect(page).toHaveURL(/#\/search\?q=night$/);
  const movies = rows(page, 'Movies');
  await expect(movies).toHaveCount(50);
  await expect(movies.first()).toContainText('Night Market Detectives'); // starts with it: first
  const more = page.getByRole('button', { name: 'Show more (11 more)' });
  await more.click();
  await expect(movies).toHaveCount(61);
  await expect(more).toHaveCount(0);

  // One kind only, kept in the address; a kind with nothing found shows everything.
  await box(page).fill('orbit');
  const kinds = page.getByRole('group', { name: 'Show' });
  await kinds.getByRole('button', { name: 'Series, 1' }).click();
  await expect(page).toHaveURL(/#\/search\?q=orbit&in=series$/);
  await expect(kinds.getByRole('button', { name: 'Series, 1' })).toHaveAttribute('aria-pressed', 'true');
  await expect(group(page, 'Movies')).toHaveCount(0);
  await expect(rows(page, 'Series')).toHaveCount(1);
  await box(page).fill('night');
  await expect(rows(page, 'Movies')).toHaveCount(50);
  await expect(kinds).toHaveCount(0);
  await box(page).fill('orbit');
  await kinds.getByRole('button', { name: 'All, 3' }).click();
  await expect(group(page, 'Movies')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('with nothing found, offers to look the movie up to add it', async ({ page }) => {
  const errors = watchErrors(page);
  const wiki = await fakeWiki(page, { search: () => ['Q900001'] });
  await page.goto('./#/search');
  await box(page).fill('Orbit Station');
  await expect(page.getByText('Nothing in your library matches “Orbit Station”.')).toBeVisible();
  await expect(page.getByRole('search').getByRole('status')).toHaveText('Nothing matches “Orbit Station”');
  expect(await smallTargets(page)).toEqual([]);
  // Search itself never goes online; Add does, to look the movie up.
  expect(wiki.requests).toEqual([]);
  await page.getByRole('link', { name: 'Look for it to add it' }).click();
  await expect(page).toHaveURL(/#\/add\?q=Orbit%20Station$/);
  await expect(page.getByLabel('Title or link')).toHaveValue('Orbit Station');
  await expect(page.getByRole('main').getByRole('button', { name: /Orbit Station/ })).toBeVisible();
  await page.goBack();
  await expect(box(page)).toHaveValue('Orbit Station');
  expect(errors).toEqual([]);
});

test('the Search key puts the phone keyboard away; on a computer the box keeps the focus', async ({ page }, info) => {
  await importSample(page);
  await page.goto('./#/search');
  await box(page).fill('drama');
  await box(page).press('Enter');
  await expect(page).toHaveURL(/q=drama/);
  if (info.project.name.startsWith('phone')) await expect(box(page)).not.toBeFocused();
  else await expect(box(page)).toBeFocused();
  // The results come next with Tab.
  await box(page).focus();
  await page.keyboard.press('Tab');
  await expect(group(page, 'Genres and tags').getByRole('link', { name: /Drama/ })).toBeFocused();
});
