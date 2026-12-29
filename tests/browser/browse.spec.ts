// Browser checks for browsing: the row of links, People, Series and a series' page (with the rest of
// a series from a pretend Wikidata: nothing real is contacted), and Genres, Tags, Countries,
// Languages and Decades opening the Library filtered. With the made-up library.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fakeGitHub, fakeWiki, importSample, SAMPLE, smallTargets, toast, watchErrors } from './helpers';

/** Every visible control has a name, none is too small to tap, and nothing runs off the side. */
async function checkControls(page: Page) {
  const controls = page.locator('main').locator('button, a[href], input:not([type=hidden]):not([type=file]), select, textarea');
  for (const c of await controls.all()) if (await c.isVisible()) await expect(c).toHaveAccessibleName(/\S/);
  expect(await smallTargets(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

const main = (page: Page) => page.getByRole('main');
const names = (page: Page, list: string) => main(page).getByRole('list', { name: list, exact: true }).locator('.name').allTextContents();

test('the row of links reaches every browse page, with the open one in view', async ({ page }, info) => {
  const errors = watchErrors(page);

  // Before anything is added, each page says how things get there.
  await page.goto('./#/people');
  await expect(main(page)).toContainText('No people yet.');
  await page.goto('./#/series');
  await expect(main(page)).toContainText('No series yet.');
  await page.goto('./#/browse/tags');
  await expect(main(page)).toContainText('No tags yet.');
  await page.goto('./#/browse/nonsense');
  await expect(main(page).getByRole('heading', { name: 'Page not found' })).toBeVisible();

  await importSample(page);
  await page.goto('./#/library');
  const nav = page.getByRole('navigation', { name: 'Browse your library' });
  await expect(nav.getByRole('link')).toHaveText(['Movies', 'Lists', 'People', 'Series', 'Genres', 'Tags', 'Countries', 'Languages', 'Decades']);
  await expect(nav.getByRole('link', { name: 'Movies' })).toHaveAttribute('aria-current', 'page');

  const pages: [string, RegExp][] = [
    ['People', /#\/people$/],
    ['Series', /#\/series$/],
    ['Genres', /#\/browse\/genres$/],
    ['Tags', /#\/browse\/tags$/],
    ['Countries', /#\/browse\/countries$/],
    ['Languages', /#\/browse\/languages$/],
    ['Decades', /#\/browse\/decades$/],
  ];
  for (const [label, url] of pages) {
    await nav.getByRole('link', { name: label }).click();
    await expect(page).toHaveURL(url);
    await expect(main(page).getByRole('heading', { level: 1, name: label })).toBeVisible();
    const on = nav.getByRole('link', { name: label });
    await expect(on).toHaveAttribute('aria-current', 'page');
    // On a phone the later links start off-screen: the open one is brought into view.
    const box = (await on.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await checkControls(page);
    // The Library tab stays lit below.
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' }).last()).toHaveAttribute('aria-current', 'page');
  }
  await page.screenshot({ path: info.outputPath('decades.png') });
  expect(errors).toEqual([]);
});

test('People: most watched first, one role at a time, and a name in any script', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/people');

  await expect(main(page).getByRole('status').filter({ hasText: 'people' })).toHaveText('6 people');
  expect(await names(page, 'People')).toEqual(['Ada Lindqvist', 'Mira Okonkwo-Hale', 'Theo Vance', 'Arkady Melnikov', 'Paloma Ruiz', 'Sumiko Takamura']);
  const ada = main(page).getByRole('link', { name: /Ada Lindqvist/ });
  await expect(ada).toContainText('Director, actor');
  await expect(ada).toContainText('2 movies');
  await expect(ada).toContainText('2 watched');
  await expect(ada).toContainText('Your average rating');
  // Names in other scripts show under the name.
  await expect(main(page).getByRole('link', { name: /Arkady Melnikov/ })).toContainText('Аркадий Мельников');
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('people.png'), fullPage: true });

  // One role at a time, with how many people have it.
  const roles = main(page).getByRole('group', { name: 'Role' });
  expect(await roles.getByRole('button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual([
    'Everyone, 6',
    'Directors, 5',
    'Writers, 0',
    'Actors, 2',
  ]);
  await roles.getByRole('button', { name: /^Actors/ }).click();
  await expect(roles.getByRole('button', { name: /^Actors/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/role=cast/);
  expect(await names(page, 'People')).toEqual(['Ada Lindqvist', 'Paloma Ruiz']);
  await expect(main(page).getByRole('status').filter({ hasText: 'people' })).toHaveText('2 of 6 people');
  // By keyboard too.
  await roles.getByRole('button', { name: /^Writers/ }).focus();
  await page.keyboard.press('Enter');
  await expect(main(page)).toContainText('None of your movies list writers yet.');
  await roles.getByRole('button', { name: /^Everyone/ }).click();
  await expect(page).not.toHaveURL(/role=/);

  // A name in another script, whatever the capitals.
  const find = main(page).getByRole('searchbox', { name: 'Find a name' });
  await find.fill('МЕЛЬН');
  expect(await names(page, 'People')).toEqual(['Arkady Melnikov']);
  await expect(page).toHaveURL(/find=/);
  // Opening someone and coming back shows the same list.
  await main(page).getByRole('link', { name: /Arkady Melnikov/ }).click();
  await expect(main(page).getByRole('heading', { level: 1, name: 'Arkady Melnikov' })).toBeVisible();
  await page.goBack();
  await expect(find).toHaveValue('МЕЛЬН');
  expect(await names(page, 'People')).toEqual(['Arkady Melnikov']);
  await find.fill('高村');
  expect(await names(page, 'People')).toEqual(['Sumiko Takamura']);
  await find.fill('nobody at all');
  await expect(main(page)).toContainText('No one matches “nobody at all”.');

  // A to Z.
  await find.fill('');
  await main(page).getByRole('combobox', { name: 'Order' }).selectOption('A to Z');
  await expect(page).toHaveURL(/sort=name/);
  expect(await names(page, 'People')).toEqual(['Ada Lindqvist', 'Arkady Melnikov', 'Mira Okonkwo-Hale', 'Paloma Ruiz', 'Sumiko Takamura', 'Theo Vance']);
  expect(errors).toEqual([]);
});

test('Series: every series, its page in order, notes, and changes with Undo', async ({ page }, info) => {
  const errors = watchErrors(page);
  const asked: string[] = [];
  page.on('request', (r) => !r.url().startsWith('http://localhost') && asked.push(r.url()));
  await importSample(page);
  await page.goto('./#/series');
  const card = main(page).getByRole('list', { name: 'Series' }).getByRole('link');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('The Orbit Cycle');
  await expect(card).toContainText('2 of 3 in your library');
  await expect(card).toContainText('1 watched');
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('series.png') });

  await card.click();
  await expect(page).toHaveURL(/#\/series\/c-orbit$/);
  await expect(main(page).getByRole('heading', { level: 1, name: 'The Orbit Cycle' })).toBeVisible();
  await expect(main(page)).toContainText('2 of 3 in your library · 1 watched · your average 4\u00a0★');
  // Its movies in order, watched or not, with my rating.
  const yours = main(page).getByRole('region', { name: /Your movies/ }).getByRole('link');
  await expect(yours).toHaveCount(2);
  await expect(yours.first()).toContainText('Orbit of Small Things');
  await expect(yours.first()).toContainText('Part 1 · 2023 · Theo Vance');
  await expect(yours.first()).toContainText('Watched');
  await expect(yours.first()).toContainText('4 stars out of 5');
  await expect(yours.last()).toContainText('Orbit of Small Things II: Driftwork');
  await expect(yours.last()).toContainText('Part 2 · 2025');
  // Not from Wikidata: nothing to look up.
  await expect(main(page).getByRole('region', { name: 'The rest of the series' })).toHaveCount(0);
  await checkControls(page);

  // Name and how many there are in all; never fewer than I have.
  await main(page).getByRole('button', { name: 'Edit series' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit series' });
  await sheet.getByLabel('Name').fill('The Orbit Films');
  await sheet.getByLabel(/Movies in the series/).fill('1');
  await expect(sheet).toContainText('You have 2 of its movies, so it has at least 2.');
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled();
  await sheet.getByLabel(/Movies in the series/).fill('4');
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeEnabled();
  expect(await smallTargets(page)).toEqual([]);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Saved the series.')).toBeVisible();
  await expect(main(page).getByRole('heading', { level: 1, name: 'The Orbit Films' })).toBeVisible();
  await expect(main(page)).toContainText('2 of 4 in your library');
  await toast(page, 'Saved the series.').getByRole('button', { name: 'Undo' }).click();
  await expect(main(page).getByRole('heading', { level: 1, name: 'The Orbit Cycle' })).toBeVisible();
  await expect(main(page)).toContainText('2 of 3 in your library');

  // Notes, in Markdown.
  await main(page).getByRole('button', { name: 'Add notes' }).click();
  const notes = page.getByRole('dialog', { name: 'Notes on The Orbit Cycle' });
  await notes.getByLabel('Notes').fill('Watch them **in order**.');
  await notes.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Notes saved.')).toBeVisible();
  await expect(main(page).locator('.prose strong')).toHaveText('in order');
  await page.screenshot({ path: info.outputPath('series-page.png'), fullPage: true });

  // A movie's series opens this page.
  await yours.last().click();
  await expect(main(page).getByRole('heading', { level: 1, name: 'Orbit of Small Things II: Driftwork' })).toBeVisible();
  await main(page).getByRole('region', { name: 'Series' }).getByRole('link', { name: 'The Orbit Cycle' }).click();
  await expect(page).toHaveURL(/#\/series\/c-orbit$/);
  await expect(main(page).locator('.prose')).toContainText('Watch them in order.');

  // One that isn't there.
  await page.goto('./#/series/c-nothing');
  await expect(main(page).getByRole('heading', { level: 1, name: 'Series not found' })).toBeVisible();

  expect(asked).toEqual([]);
  expect(errors).toEqual([]);
});

test('just after opening, a series’ Edit waits for newer changes from another device', async ({ page }) => {
  const errors = watchErrors(page);
  const repo = await fakeGitHub(page);
  await importSample(page);
  await page.getByLabel('GitHub user name').fill('someone');
  await page.getByLabel('Access token', { exact: true }).fill('made-up-token');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByText('Sync is on.')).toBeVisible();
  await expect.poll(() => (repo.file ? JSON.parse(repo.file.text).collections.length : 0)).toBe(1);

  // Another device renames the series.
  const data = JSON.parse(repo.file!.text);
  Object.assign(data.collections[0], { name: 'The Orbit Saga', updatedAt: new Date(Date.now() + 60_000).toISOString() });
  repo.file = { text: JSON.stringify(data), sha: repo.file!.sha + 1 };

  // The app opens on the series' page, with GitHub slow to answer: Edit waits for the newer name.
  const release = repo.hold();
  await page.goto('./#/series/c-orbit');
  await page.reload();
  await expect(main(page).getByRole('heading', { level: 1, name: 'The Orbit Cycle' })).toBeVisible();
  await main(page).getByRole('button', { name: 'Edit series' }).click();
  await expect(main(page).getByRole('button', { name: 'Getting the latest…' })).toBeDisabled();
  await expect(page.getByRole('dialog', { name: 'Edit series' })).toHaveCount(0);
  release();
  await expect(page.getByRole('dialog', { name: 'Edit series' }).getByLabel('Name')).toHaveValue('The Orbit Saga');
  await expect(main(page).getByRole('heading', { level: 1, name: 'The Orbit Saga' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a series from Wikidata shows the rest of it, to open or add', async ({ page }, info) => {
  const errors = watchErrors(page);
  // The Orbit Cycle on Wikidata holds Orbit (1997, which I have as Orbit of Small Things), Orbit
  // (2012) and Orbit Station (2019, which I have as Saltwater Hymns, outside the series).
  const seen = await fakeWiki(page, {
    search: (q: string) => (q.startsWith('haswbstatement:P179=Q900500 ') ? ['Q900001', 'Q900011', 'Q900012'] : []),
    thumbs: { 'Orbit (1997 film)': 'https://upload.wikimedia.org/wikipedia/en/thumb/x/xx/Orbit.jpg/120px-Orbit.jpg' },
  });
  const data = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  data.collections.find((c: { id: string }) => c.id === 'c-orbit').wikidataId = 'Q900500';
  data.movies.find((m: { id: string }) => m.id === 'm-orbit1').wikidataId = 'Q900011';
  data.movies.find((m: { id: string }) => m.id === 'm-hymns').wikidataId = 'Q900001';
  const file = info.outputPath('library.json');
  writeFileSync(file, JSON.stringify(data));
  await importSample(page, file);

  // Offline, it says when the rest will show.
  await page.context().setOffline(true);
  await page.goto('./#/series/c-orbit');
  const rest = main(page).getByRole('region', { name: 'The rest of the series' });
  await expect(rest).toContainText('You’re offline. The rest of the series shows when you’re back online.');
  await expect(rest.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await page.context().setOffline(false);

  await page.goto('./#/series');
  await main(page).getByRole('link', { name: /The Orbit Cycle/ }).click();
  // What I have isn't repeated; the rest, oldest first.
  await expect(rest.getByRole('listitem')).toHaveCount(2);
  await expect(rest.getByRole('listitem').first()).toContainText('Orbit');
  await expect(rest.getByRole('listitem').first()).toContainText('2012');
  await expect(rest.getByRole('listitem').last()).toContainText('Orbit Station');
  await expect(rest).toContainText('From Wikidata.');
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('series-wikidata.png'), fullPage: true });

  // One already in the library (outside the series) opens; the other can be added.
  await rest.getByRole('link', { name: 'Open “Orbit Station”, in your library' }).click();
  await expect(main(page).getByRole('heading', { level: 1, name: 'Saltwater Hymns' })).toBeVisible();
  await page.goBack();
  await rest.getByRole('link', { name: 'Add “Orbit” (2012)' }).click();
  await expect(page).toHaveURL(/#\/add\?wd=Q900012/);

  // Films in this series only, from Wikimedia only, without credentials.
  expect(seen.requests.some((u) => decodeURIComponent(u).includes('haswbstatement:P179=Q900500'))).toBe(true);
  expect(seen.withCredentials).toEqual([]);
  expect(seen.elsewhere).toEqual([]);
  expect(errors).toEqual([]);
});

test('Genres, tags, countries, languages and decades open the Library filtered by them', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/browse/genres');

  expect(await names(page, 'Genres')).toEqual(['Comedy', 'Documentary', 'Drama', 'Mystery', 'Science Fiction']);
  const genres = main(page).getByRole('list', { name: 'Genres' });
  await expect(genres.getByRole('link', { name: /Drama/ })).toContainText('3 movies · 3 watched');
  await expect(genres.getByRole('link', { name: /Comedy/ })).toContainText('2 movies');
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('genres.png') });

  // Most movies first, then a search; both kept when coming back from the Library.
  await main(page).getByRole('combobox', { name: 'Order' }).selectOption('Most movies');
  await expect(page).toHaveURL(/sort=count/);
  expect((await names(page, 'Genres'))[0]).toBe('Drama');
  await main(page).getByRole('searchbox', { name: 'Find a genre' }).fill('SCI');
  expect(await names(page, 'Genres')).toEqual(['Science Fiction']);
  await expect(main(page).getByRole('status').filter({ hasText: 'genres' })).toHaveText('1 of 5 genres');
  await expect(page).toHaveURL(/find=SCI/);
  await genres.getByRole('link', { name: /Science Fiction/ }).click();
  await expect(page).toHaveURL(/#\/library\?genre=g-scifi$/);
  await expect(page.getByRole('list', { name: 'Filters on' }).getByRole('button', { name: 'Remove filter: Genre, Science Fiction' })).toBeVisible();
  await expect(main(page)).toContainText('2 movies');
  await page.goBack();
  await expect(main(page).getByRole('searchbox', { name: 'Find a genre' })).toHaveValue('SCI');
  await expect(main(page).getByRole('combobox', { name: 'Order' })).toHaveValue('count');

  // Tags.
  await page.goto('./#/browse/tags');
  expect(await names(page, 'Tags')).toEqual(['comfort watch', 'rainy day', 'with friends']);
  await main(page).getByRole('list', { name: 'Tags' }).getByRole('link', { name: /rainy day/ }).click();
  await expect(page).toHaveURL(/#\/library\?tag=t-rainy$/);
  await expect(page.getByRole('list', { name: 'Filters on' }).getByRole('button', { name: 'Remove filter: Tag, rainy day' })).toBeVisible();

  // Countries, found by name or code.
  await page.goto('./#/browse/countries');
  await expect(main(page).getByRole('status').filter({ hasText: 'countries' })).toHaveText('7 countries');
  await main(page).getByRole('searchbox', { name: 'Find a country' }).fill('jp');
  expect(await names(page, 'Countries')).toEqual(['Japan']);

  // Languages: the original language counts when no other is listed.
  await page.goto('./#/browse/languages');
  await expect(main(page).getByRole('list', { name: 'Languages' }).getByRole('link', { name: /English/ })).toContainText('4 movies');

  // Decades, newest first.
  await page.goto('./#/browse/decades');
  expect(await names(page, 'Decades')).toEqual(['2020s', '2010s']);
  await main(page).getByRole('list', { name: 'Decades' }).getByRole('link', { name: /2010s/ }).click();
  await expect(page).toHaveURL(/#\/library\?decade=2010s$/);
  await expect(main(page)).toContainText('4 movies');
  expect(errors).toEqual([]);
});
