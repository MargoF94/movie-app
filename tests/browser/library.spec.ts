// Browser checks for the Library: the "Sort and filter" sheet, posters or a list, selecting several
// movies to change their tags, genres or series together, and tags in Edit details. With the
// made-up library (tests/fixtures/sample-library.json).
import { expect, test, type Page } from '@playwright/test';
import { importSample, smallTargets, watchErrors } from './helpers';

const toast = (page: Page, text: string) => page.locator('.toast').filter({ hasText: text }).last();
// Each movie's title once (drawn posters show it too).
const titles = (page: Page) => page.getByRole('main').locator('.card-link > .title, .row-link .text > strong').allTextContents();

async function openSheet(page: Page) {
  await page.getByRole('main').getByRole('button', { name: 'Sort and filter' }).click();
  const sheet = page.getByRole('dialog', { name: 'Sort and filter' });
  await expect(sheet).toBeVisible();
  return sheet;
}

test('sorts and filters in one sheet, and keeps them after opening a movie', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/library?show=watched');
  await expect(page.getByText('5 movies · date watched, latest first')).toBeVisible();

  const sheet = await openSheet(page);
  // Each choice says how many movies it would show.
  const genre = sheet.getByRole('region', { name: 'Genre' });
  await expect(genre.getByRole('button')).toHaveText(['Drama 3', 'Documentary 1', 'Mystery 1', 'Science Fiction 1']);
  await genre.getByRole('button', { name: 'Drama 3' }).click();
  await expect(genre.getByRole('button', { name: 'Drama 3' })).toHaveAttribute('aria-pressed', 'true');
  // The other filters count within Drama now.
  await expect(sheet.getByRole('region', { name: 'Country' }).getByRole('button')).toHaveText(['Japan 1', 'Russia 1', 'United Kingdom 1']);
  await sheet.getByRole('region', { name: 'Where' }).getByRole('button', { name: /^Streaming/ }).click();
  await expect(sheet.getByRole('button', { name: 'Show 2 movies' })).toBeVisible();
  await sheet.getByRole('region', { name: 'Sort by' }).getByRole('button', { name: 'Title' }).click();
  await expect(sheet.getByRole('button', { name: 'A to Z' })).toHaveAttribute('aria-pressed', 'true');
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('sheet.png') });
  await sheet.getByRole('button', { name: 'Show 2 movies' }).click();

  // The filters on show above the movies, each with a way to remove it.
  await expect(page).toHaveURL(/show=watched/);
  await expect(page).toHaveURL(/genre=g-drama/);
  await expect(page).toHaveURL(/place=streaming/);
  await expect(page).toHaveURL(/sort=title/);
  const on = page.getByRole('list', { name: 'Filters on' });
  await expect(on.getByRole('button', { name: 'Remove filter: Genre, Drama' })).toBeVisible();
  await expect(page.getByText('2 movies · title, a to z')).toBeVisible();
  // “The” doesn't count: Last Tram before Paper Lanterns.
  expect(await titles(page)).toEqual(['The Last Tram Before Dawn', 'Paper Lanterns at Dusk']);
  await expect(page.getByRole('main').getByRole('button', { name: /Sort and filter 2 filters on/ })).toBeVisible();
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('filtered.png') });

  // Opening a movie and coming back keeps them.
  await page.getByRole('link', { name: /Paper Lanterns at Dusk/ }).click();
  await expect(page.getByRole('heading', { name: 'Paper Lanterns at Dusk' })).toBeVisible();
  await page.goBack();
  expect(await titles(page)).toEqual(['The Last Tram Before Dawn', 'Paper Lanterns at Dusk']);

  // Removing one filter, the other order, then clearing them all.
  await on.getByRole('button', { name: 'Remove filter: Where, Streaming' }).click();
  expect(await titles(page)).toEqual(['The Last Tram Before Dawn', 'Paper Lanterns at Dusk', 'The Station at Summer’s End']);
  const again = await openSheet(page);
  await again.getByRole('button', { name: 'Z to A' }).click();
  await again.getByRole('button', { name: 'Show 3 movies' }).click();
  expect(await titles(page)).toEqual(['The Station at Summer’s End', 'Paper Lanterns at Dusk', 'The Last Tram Before Dawn']);
  await on.getByRole('button', { name: 'Remove filter: Genre, Drama' }).click();
  await expect(on).toHaveCount(0);
  await expect(page.getByText('5 movies · title, z to a')).toBeVisible();

  // A filter that leaves nothing says so, with a way out.
  await page.goto('./#/library?show=watched&genre=g-comedy');
  await expect(page.getByText('No movies match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByText('5 movies · date watched, latest first')).toBeVisible();
  expect(errors).toEqual([]);
});

test('shows posters or a list, and remembers the choice on this device', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/library');
  const views = page.getByRole('group', { name: 'View' });
  await expect(views.getByRole('button', { name: 'Posters' })).toHaveAttribute('aria-pressed', 'true');
  await views.getByRole('button', { name: 'List' }).click();
  const row = page.getByRole('link', { name: /Paper Lanterns at Dusk/ });
  await expect(row).toContainText('2019 · Mira Okonkwo-Hale');
  await expect(row).toContainText('Watched Nov 29, 2026');
  await expect(page.getByRole('link', { name: /Night Market Detectives/ })).toContainText('Added');
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('list.png') });

  // Still a list after reopening the app (kept on the device, not synced).
  await page.reload();
  await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', { name: /Paper Lanterns at Dusk/ })).toContainText('Watched Nov 29, 2026');
  const saved = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('movie-app');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('meta').objectStore('meta').get('library-view');
          get.onsuccess = () => resolve(get.result?.value);
        };
      }),
  );
  expect(saved).toBe('list');
  expect(errors).toEqual([]);
});

test('selects several movies and changes their tags, genres and series together, with Undo', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/library?show=watched');
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Select', exact: true }).click();
  await expect(main.getByRole('heading', { name: 'Select movies' })).toBeVisible();
  const bar = page.getByRole('toolbar', { name: 'Change the selected movies' });
  await expect(bar.getByRole('button', { name: 'Tags' })).toBeDisabled();

  // "All 5" picks every movie shown; then "None".
  await bar.getByRole('button', { name: 'All 5' }).click();
  await expect(main.getByRole('heading', { name: '5 selected' })).toBeVisible();
  await bar.getByRole('button', { name: 'None' }).click();

  // Tapping a poster picks it instead of opening it.
  await main.getByRole('button', { name: /Paper Lanterns at Dusk/ }).click();
  await main.getByRole('button', { name: /Saltwater Hymns/ }).click();
  await expect(page).toHaveURL(/#\/library\?show=watched$/);
  await expect(main.getByRole('heading', { name: '2 selected' })).toBeVisible();
  await expect(main.getByRole('button', { name: /Saltwater Hymns/ })).toHaveAttribute('aria-pressed', 'true');
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('select.png') });

  // Tags: both have "rainy day", one has "comfort watch", neither "with friends".
  await bar.getByRole('button', { name: 'Tags' }).click();
  let sheet = page.getByRole('dialog', { name: 'Tags for 2 movies' });
  const box = (name: string) => sheet.getByRole('checkbox', { name: new RegExp(`^${name}:`) });
  await expect(box('rainy day')).toHaveAttribute('aria-checked', 'true');
  await expect(box('comfort watch')).toHaveAttribute('aria-checked', 'mixed');
  await expect(box('with friends')).toHaveAttribute('aria-checked', 'false');
  await box('comfort watch').click();
  await expect(box('comfort watch')).toHaveAttribute('aria-checked', 'true');
  await box('rainy day').click();
  await expect(box('rainy day')).toHaveAttribute('aria-checked', 'false');
  await sheet.getByLabel('New tag').fill('festival');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(box('festival')).toHaveAttribute('aria-checked', 'true');
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('bulk-tags.png') });
  await sheet.getByRole('button', { name: 'Save' }).click();
  const changed = toast(page, 'Changed the tags of 2 movies.');
  await expect(changed).toBeVisible();
  // The message sits above the selection bar, not behind it.
  const t = (await changed.boundingBox())!;
  const b = (await bar.boundingBox())!;
  expect(t.y + t.height).toBeLessThanOrEqual(b.y + 1);
  await changed.getByRole('button', { name: 'Undo' }).click();
  await expect(toast(page, 'Undone.')).toBeVisible();

  // Undone: as before, and the new tag is gone again.
  let filters = await openSheet(page);
  await expect(filters.getByRole('region', { name: 'Tag' }).getByRole('button')).toHaveText(['rainy day 2', 'comfort watch 1', 'with friends 1']);
  await filters.getByRole('button', { name: 'Close' }).click();

  // Genres: tick one of the usual ones the library doesn't have yet.
  await bar.getByRole('button', { name: 'Genres' }).click();
  sheet = page.getByRole('dialog', { name: 'Genres for 2 movies' });
  await expect(sheet.getByRole('checkbox', { name: /^Drama:/ })).toHaveAttribute('aria-checked', 'mixed');
  await sheet.getByRole('checkbox', { name: /^Music:/ }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Added the genre “Music” to 2 movies.')).toBeVisible();
  filters = await openSheet(page);
  await expect(filters.getByRole('region', { name: 'Genre' }).getByRole('button', { name: 'Music 2' })).toBeVisible();
  await filters.getByRole('button', { name: 'Close' }).click();

  // Series: a new one, undone; then an existing one.
  await bar.getByRole('button', { name: 'Series' }).click();
  sheet = page.getByRole('dialog', { name: 'Series for 2 movies' });
  await expect(sheet.getByRole('radio', { name: /Not in a series/ })).toBeChecked();
  await sheet.getByRole('radio', { name: 'New series…' }).check();
  await sheet.getByLabel('Name of the new series').fill('Quiet Dramas');
  await page.screenshot({ path: info.outputPath('bulk-series.png') });
  await sheet.getByRole('button', { name: 'Save' }).click();
  const put = toast(page, 'Put 2 movies in the series “Quiet Dramas”.');
  await put.getByRole('button', { name: 'Undo' }).click();
  await expect(toast(page, 'Undone.')).toBeVisible();
  await bar.getByRole('button', { name: 'Series' }).click();
  await expect(sheet.getByRole('radio', { name: /Not in a series/ })).toBeChecked();
  await expect(sheet.getByRole('radio', { name: /Quiet Dramas/ })).toHaveCount(0);
  await sheet.getByRole('radio', { name: /The Orbit Cycle/ }).check();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Put 2 movies in the series “The Orbit Cycle”.')).toBeVisible();

  // Done: back to opening movies; the changes are on their pages.
  await main.getByRole('button', { name: 'Done' }).click();
  await expect(bar).toHaveCount(0);
  await main.getByRole('link', { name: /Paper Lanterns at Dusk/ }).click();
  await expect(main.getByRole('link', { name: 'Genre: Music' })).toBeVisible();
  await expect(main.getByRole('link', { name: 'Tag: rainy day' })).toBeVisible();
  await expect(main).toContainText('The Orbit Cycle');
  expect(errors).toEqual([]);
});

test('adds tags in Edit details, and a tag or genre on a movie opens the Library with it', async ({ page }) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/movie/m-dog');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Edit details' }).click();
  const tags = main.getByRole('group', { name: 'Tags' });
  await tags.getByRole('button', { name: 'rainy day' }).click();
  await expect(tags.getByRole('button', { name: 'rainy day' })).toHaveAttribute('aria-pressed', 'true');
  await main.getByLabel('New tag').fill('dog days');
  await main.getByLabel('New tag').press('Enter');
  await expect(tags.getByRole('button', { name: 'Remove tag dog days' })).toBeVisible();
  // Typed but not added: saved too.
  await main.getByLabel('New tag').fill('Festival');
  expect(await smallTargets(page)).toEqual([]);
  await main.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();

  await expect(main.getByRole('link', { name: /^Tag: / })).toHaveText(['rainy day', 'dog days', 'Festival']);
  await main.getByRole('link', { name: 'Tag: rainy day' }).click();
  await expect(page).toHaveURL(/#\/library\?tag=t-rainy$/);
  await expect(page.getByRole('button', { name: 'Remove filter: Tag, rainy day' })).toBeVisible();
  // Added at the same time: then by title.
  expect(await titles(page)).toEqual(['The Cartographer’s Dog', 'Paper Lanterns at Dusk', 'Saltwater Hymns']);

  await page.goto('./#/movie/m-dog');
  await main.getByRole('link', { name: 'Genre: Comedy' }).click();
  await expect(page).toHaveURL(/#\/library\?genre=g-comedy$/);
  await expect(page.getByText('2 movies · date added, newest first')).toBeVisible();
  expect(errors).toEqual([]);
});
