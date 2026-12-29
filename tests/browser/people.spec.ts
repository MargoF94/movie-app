// Browser checks for people's pages: names on a movie's page open them; they list the person's
// movies in the library by role, and their other movies from a pretend Wikidata (nothing real is
// contacted).
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { MIRA, MIRA_SUMMARY, ORBIT_SUMMARY, type FakeWiki } from '../fixtures/wikidata';
import { fakeWiki, importSample, SAMPLE, smallTargets, watchErrors } from './helpers';

// Mira Kalnins directed and wrote Orbit Station, directed Orbit (2012) and acted in Orbit (1997).
const WIKI: FakeWiki = {
  search: (q) =>
    q.startsWith('haswbstatement:P57=Q900101 ') ? ['Q900001', 'Q900012'] :
    q.startsWith('haswbstatement:P58=Q900101 ') ? ['Q900001'] :
    q.startsWith('haswbstatement:P161=Q900101|P725=Q900101 ') ? ['Q900011'] :
    /orbit/i.test(q) ? ['Q900001', 'Q900011', 'Q900012'] : [],
  total: (q) => (q.startsWith('haswbstatement:P161=') ? 75 : 0),
  entities: [MIRA],
  thumbs: { 'Orbit (1997 film)': 'https://upload.wikimedia.org/wikipedia/en/thumb/x/xx/Orbit.jpg/120px-Orbit.jpg' },
  summaries: { 'en.wikipedia.org:Orbit_Station_(film)': ORBIT_SUMMARY, 'en.wikipedia.org:Mira_Kalnins': MIRA_SUMMARY },
};

const toast = (page: Page, text: string) => page.locator('.toast').filter({ hasText: text }).last();

/** Every visible control has a name, and none is too small to tap. */
async function checkControls(page: Page) {
  const controls = page.locator('main').locator('button, a[href], input:not([type=hidden]):not([type=file]), select, textarea');
  for (const c of await controls.all()) if (await c.isVisible()) await expect(c).toHaveAccessibleName(/\S/);
  expect(await smallTargets(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test('names on a movie’s page open the person’s page, with their movies by role', async ({ page }) => {
  const errors = watchErrors(page);
  const asked: string[] = [];
  page.on('request', (r) => !r.url().startsWith('http://localhost') && asked.push(r.url()));
  await importSample(page);

  // The director, from the line under the title.
  await page.goto('./#/movie/m-lanterns');
  await page.getByRole('main').getByRole('link', { name: 'Mira Okonkwo-Hale' }).first().click();
  await expect(page).toHaveURL(/#\/person\/p-okonkwo$/);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Mira Okonkwo-Hale' })).toBeVisible();
  await expect(main).toContainText('2 movies in your library · 1 watched · your average 4.5\u00a0★');
  const directed = main.getByRole('region', { name: /Directed/ });
  await expect(directed.getByRole('link')).toHaveCount(2);
  // Newest first, with the status and my rating.
  await expect(directed.getByRole('link').first()).toContainText('Paper Lanterns at Dusk');
  await expect(directed.getByRole('link').first()).toContainText('Watched');
  await expect(directed.getByRole('link').first()).toContainText('4½ stars out of 5');
  await expect(directed.getByRole('link').last()).toContainText('The Cartographer’s Dog');
  await expect(directed.getByRole('link').last()).toContainText('Didn’t finish');
  // Not on Wikidata: nothing to look up.
  await expect(main.getByRole('region', { name: 'Their other movies and shows' })).toHaveCount(0);
  await checkControls(page);
  await directed.getByRole('link', { name: /The Cartographer’s Dog/ }).click();
  await expect(main.getByRole('heading', { level: 1, name: 'The Cartographer’s Dog' })).toBeVisible();

  // An actor, from the cast list, with who she played.
  await page.goto('./#/movie/m-orbit1');
  await main.getByRole('region', { name: 'Cast' }).getByRole('link', { name: /Paloma Ruiz/ }).click();
  await expect(main.getByRole('heading', { level: 1, name: 'Paloma Ruiz' })).toBeVisible();
  await expect(main.getByRole('region', { name: /Acted in/ })).toContainText('Orbit of Small Things');
  await expect(main.getByRole('region', { name: /Acted in/ })).toContainText('as Commander Ilse');
  await expect(main).toContainText('1 movie in your library · 1 watched · your average 4\u00a0★');

  // A name in another script is shown too.
  await page.goto('./#/movie/m-station');
  await main.getByRole('link', { name: 'Sumiko Takamura' }).first().click();
  await expect(main).toContainText('高村 澄子');

  // A person who isn't there any more.
  await page.goto('./#/person/p-nobody');
  await expect(main.getByRole('heading', { level: 1, name: 'Person not found' })).toBeVisible();

  expect(asked).toEqual([]);
  expect(errors).toEqual([]);
});

test('a person from Wikidata shows a bio and their other movies, to open or add', async ({ page }, info) => {
  const errors = watchErrors(page);
  const seen = await fakeWiki(page, WIKI);

  // Add Orbit Station to the watchlist, then open its director.
  await page.goto('./#/add');
  await page.getByLabel('Title or link').fill('Orbit');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('button', { name: /Orbit Station/ }).click();
  const preview = page.getByRole('region', { name: 'Orbit Station' });
  await preview.getByRole('group', { name: 'Add as' }).getByRole('button', { name: 'Want to watch' }).click();
  await expect(preview).toContainText('In your library: want to watch');
  await preview.getByRole('link', { name: 'Open' }).click();
  const main = page.getByRole('main');
  // Directed by, and Written by in Crew: both links.
  await expect(main.getByRole('link', { name: 'Mira Kalnins' })).toHaveCount(3);
  await main.getByRole('region', { name: 'Crew' }).getByRole('link', { name: 'Mira Kalnins' }).first().click();

  await expect(main.getByRole('heading', { level: 1, name: 'Mira Kalnins' })).toBeVisible();
  await expect(main).toContainText('Мира Калныньш');
  await expect(main).toContainText('Latvian film director (born 1975)');
  await expect(main.getByRole('region', { name: 'About Mira Kalnins' })).toContainText('is a Latvian film director and screenwriter');
  await expect(main.getByRole('region', { name: 'About Mira Kalnins' }).getByRole('link', { name: 'Wikipedia' })).toHaveAttribute(
    'href',
    'https://en.wikipedia.org/wiki/Mira_Kalnins',
  );
  await expect.poll(() => main.getByRole('img', { name: 'Photo of Mira Kalnins' }).evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  await expect(main).toContainText('1 movie in your library · 0 watched');
  await expect(main.getByRole('region', { name: /Directed/ })).toContainText('Orbit Station');
  await expect(main.getByRole('region', { name: /Wrote/ })).toContainText('Orbit Station');

  // Their other movies: the ones above aren't repeated; the rest can be added.
  const more = main.getByRole('region', { name: 'Their other movies and shows' });
  await expect(more.getByRole('listitem')).toHaveCount(2);
  await expect(more.getByRole('listitem').first()).toContainText('2012 · Director');
  await expect(more.getByRole('listitem').last()).toContainText('1997 · Actor');
  await expect(more).not.toContainText('Orbit Station');
  await expect(more).toContainText('These are their best-known movies; Wikidata has more.');
  await checkControls(page);
  await page.screenshot({ path: info.outputPath('person.png'), fullPage: true });

  // Adding one opens its details on the Add page, with a way back.
  await more.getByRole('link', { name: 'Add “Orbit” (2012)' }).click();
  await expect(page).toHaveURL(/#\/add\?wd=Q900012/);
  const added = page.getByRole('region', { name: 'Orbit' });
  await expect(added.getByRole('group', { name: 'Add as' })).toBeVisible();
  await added.getByRole('group', { name: 'Add as' }).getByRole('button', { name: 'Want to watch' }).click();
  await expect(added).toContainText('In your library: want to watch');
  await added.getByRole('button', { name: 'Back' }).click();
  await expect(main.getByRole('heading', { level: 1, name: 'Mira Kalnins' })).toBeVisible();
  // Wikidata doesn't name her on that movie, so it's still listed here, now to open.
  await expect(more.getByRole('link', { name: 'Open “Orbit”, in your library' })).toBeVisible();
  await expect(more.getByRole('link', { name: 'Add “Orbit” (1997)' })).toBeVisible();

  // Searching on the Add page afterwards starts afresh.
  await page.goto('./#/add?wd=Q900011&title=Orbit&year=1997');
  await expect(page.getByRole('region', { name: 'Orbit' }).getByRole('group', { name: 'Add as' })).toBeVisible();
  await page.getByLabel('Title or link').fill('Orbit');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page).toHaveURL(/#\/add$/);
  await expect(page.getByRole('button', { name: /Orbit Station/ })).toBeVisible();

  expect(seen.elsewhere).toEqual([]);
  expect(seen.withCredentials).toEqual([]);
  expect(errors).toEqual([]);
});

test('says plainly when Wikidata can’t be reached, and tries again', async ({ page, context }, info) => {
  const errors = watchErrors(page);
  // The made-up library, with its director on Wikidata.
  const lib = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  lib.people.find((p: { id: string }) => p.id === 'p-okonkwo').wikidataId = 'Q900101';
  lib.people.find((p: { id: string }) => p.id === 'p-takamura').wikidataId = 'Q900103';
  const file = info.outputPath('library.json');
  writeFileSync(file, JSON.stringify(lib));
  await importSample(page, file);
  await fakeWiki(page, 'busy');

  await page.goto('./#/person/p-okonkwo');
  const main = page.getByRole('main');
  const more = main.getByRole('region', { name: 'Their other movies and shows' });
  await expect(more.getByRole('alert')).toContainText('Wikidata');
  // Their movies in the library are there all the same.
  await expect(main.getByRole('region', { name: /Directed/ }).getByRole('link')).toHaveCount(2);

  await page.unroute('https://www.wikidata.org/**');
  await page.unroute('https://en.wikipedia.org/**');
  await fakeWiki(page, WIKI);
  await more.getByRole('button', { name: 'Try again' }).click();
  await expect(more.getByRole('listitem')).toHaveCount(3);

  // Offline: what was fetched still shows; for anyone else it says so, without asking.
  await context.setOffline(true);
  await page.goto('./#/movie/m-station');
  await main.getByRole('link', { name: 'Sumiko Takamura' }).first().click();
  await expect(more.getByRole('alert')).toHaveText('You’re offline. Their other movies and shows appear when you’re back online.');
  await expect(more.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await page.goto('./#/movie/m-lanterns');
  await main.getByRole('link', { name: 'Mira Okonkwo-Hale' }).first().click();
  await expect(main.getByRole('heading', { level: 1, name: 'Mira Okonkwo-Hale' })).toBeVisible();
  await expect(more.getByRole('listitem')).toHaveCount(3);
  await context.setOffline(false);
  expect(errors.filter((e) => !/Failed to load resource|ERR_/.test(e))).toEqual([]);
});
