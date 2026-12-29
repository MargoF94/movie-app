// My lists: making one, adding movies from a movie's page and from the Library's Select, putting
// them in order (buttons, keyboard, dragging), notes, ranking, and taking things away with Undo.
// Made-up movies (tests/fixtures/sample-library.json, whose list "Best of 2026" has "The Station
// at Summer's End", noted "Easily first.", then "Paper Lanterns at Dusk").
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { importSample, phone, SAMPLE, smallTargets, toast, watchErrors } from './helpers';

/** The movies of the list on screen, in order, by id. */
const shown = (page: Page) =>
  page.locator('.entries > li').evaluateAll((lis) =>
    lis.map((li) => (li as HTMLElement).dataset.id ?? li.querySelector('a')?.getAttribute('href')?.replace('#/movie/', '')),
  );

/** The sample library, with four movies on "Best of 2026". */
async function importLongerList(page: Page, path: string) {
  const library = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  library.lists[0].entries.push({ movieId: 'm-tram' }, { movieId: 'm-dog' });
  writeFileSync(path, JSON.stringify(library));
  await importSample(page, path);
}

/** Drags a row by its handle to just above another row: a finger on a phone, a mouse elsewhere. */
async function drag(page: Page, from: string, to: string, touch: boolean) {
  const handle = page.getByRole('button', { name: `Move “${from}”`, exact: true });
  const a = (await handle.boundingBox())!;
  const b = (await page.locator('.entries > li').filter({ hasText: to }).boundingBox())!;
  const start = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  const end = { x: start.x, y: b.y + 8 };
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
    for (let i = 1; i <= 12; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x, y: start.y + ((end.y - start.y) * i) / 12 }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 12 });
    await page.mouse.up();
  }
}

test('makes a list and adds movies from a movie’s page and from Select', async ({ page }) => {
  const errors = watchErrors(page);
  await importSample(page);

  await page.goto('./#/lists');
  await expect(page.getByRole('navigation', { name: 'Browse your library' }).getByRole('link', { name: 'Lists' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: /Best of 2026/ })).toContainText('2 movies · ranked');
  await page.getByRole('button', { name: 'New list' }).click();
  // A name that's taken (any capitals) is refused, with a link to that list.
  await page.getByLabel('Name').fill('best of 2026');
  await expect(page.getByText('You already have a list called')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make the list' })).toBeDisabled();
  await page.getByLabel('Name').fill('Watch with Sam');
  await page.getByLabel(/Description/).fill('For **Sundays**.');
  expect(await smallTargets(page)).toEqual([]);
  await page.getByRole('button', { name: 'Make the list' }).click();

  await expect(page.getByRole('heading', { name: 'Watch with Sam', level: 1 })).toBeVisible();
  await expect(page.locator('.desc strong')).toHaveText('Sundays');
  await expect(page.getByText('No movies on this list yet.')).toBeVisible();
  expect(await smallTargets(page)).toEqual([]);

  // From a movie's page.
  await page.goto('./#/movie/m-orbit1');
  const section = page.getByRole('region', { name: 'Lists' });
  await section.getByRole('button', { name: 'Add to a list' }).click();
  const sheet = page.getByRole('dialog', { name: 'Lists for “Orbit of Small Things”' });
  await sheet.getByRole('checkbox', { name: 'Watch with Sam' }).click();
  await expect(sheet.getByRole('checkbox', { name: 'Watch with Sam' })).toHaveAttribute('aria-checked', 'true');
  expect(await smallTargets(page)).toEqual([]);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Added “Orbit of Small Things” to “Watch with Sam”.')).toBeVisible();
  await expect(section.getByRole('link', { name: 'Watch with Sam' })).toBeVisible();
  // A long title wraps; the sheet's close button keeps its size (it was squeezed to 35 px).
  await page.goto('./#/movie/m-orbit2');
  await page.getByRole('region', { name: 'Lists' }).getByRole('button', { name: 'Add to a list' }).click();
  await expect(page.getByRole('dialog', { name: 'Lists for “Orbit of Small Things II: Driftwork”' })).toBeVisible();
  expect(await smallTargets(page)).toEqual([]);
  await page.keyboard.press('Escape');
  // On a ranked list, its number shows too.
  await page.goto('./#/movie/m-station');
  await expect(page.getByRole('region', { name: 'Lists' }).getByRole('link', { name: /Best of 2026/ })).toContainText('No. 1');
  expect(await smallTargets(page)).toEqual([]);

  // Several at once, from the Library.
  await page.goto('./#/library');
  await expect(page.getByRole('navigation', { name: 'Browse your library' }).getByRole('link', { name: 'Movies' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Select' }).click();
  await page.getByRole('button', { name: /The Last Tram Before Dawn/ }).click();
  await page.getByRole('button', { name: /Orbit of Small Things 2023/ }).click();
  await page.getByRole('toolbar').getByRole('button', { name: 'Lists' }).click();
  const bulk = page.getByRole('dialog', { name: 'Lists for 2 movies' });
  // One of the two is on it already: a dash, kept unless changed.
  await expect(bulk.getByRole('checkbox', { name: /^Watch with Sam/ })).toHaveAttribute('aria-checked', 'mixed');
  await bulk.getByRole('checkbox', { name: /^Watch with Sam/ }).click();
  await bulk.getByLabel('New list').fill('Rainy days');
  await bulk.getByRole('button', { name: 'Add', exact: true }).click();
  await bulk.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Changed the lists of 2 movies.')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();

  await page.goto('./#/lists');
  await expect(page.getByRole('link', { name: /Watch with Sam/ })).toContainText('2 movies');
  await expect(page.getByRole('link', { name: /Watch with Sam/ })).toContainText('For Sundays.');
  await expect(page.getByRole('link', { name: /Rainy days/ })).toContainText('2 movies');
  await page.getByRole('link', { name: /Watch with Sam/ }).click();
  await expect.poll(() => shown(page)).toEqual(['m-orbit1', 'm-tram']);

  // Undo takes back only what that change did.
  await page.goto('./#/library');
  await page.getByRole('button', { name: 'Select' }).click();
  await page.getByRole('button', { name: /Saltwater Hymns/ }).click();
  await page.getByRole('toolbar').getByRole('button', { name: 'Lists' }).click();
  await page.getByRole('dialog', { name: 'Lists for “Saltwater Hymns”' }).getByRole('checkbox', { name: 'Rainy days' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await toast(page, 'Added “Saltwater Hymns” to “Rainy days”.').getByRole('button', { name: 'Undo' }).click();
  await expect(toast(page, 'Undone.')).toBeVisible();
  await page.goto('./#/lists');
  await expect(page.getByRole('link', { name: /Rainy days/ })).toContainText('2 movies');
  expect(errors).toEqual([]);
});

test('puts a list in order by buttons, keys and dragging, with notes, and undoes taking things away', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importLongerList(page, info.outputPath('library.json'));
  await page.goto('./#/list/l-best');
  await expect.poll(() => shown(page)).toEqual(['m-station', 'm-lanterns', 'm-tram', 'm-dog']);
  await expect(page.locator('.entries .num').first()).toHaveText('1');
  await expect(page.locator('.entries').getByText('Easily first.')).toBeVisible();

  await page.getByRole('button', { name: 'Edit list' }).click();
  expect(await smallTargets(page)).toEqual([]);

  // Move up: the focus stays with the movie (on Move down once it's first).
  await page.getByRole('button', { name: 'Move “Paper Lanterns at Dusk” up' }).click();
  await expect.poll(() => shown(page)).toEqual(['m-lanterns', 'm-station', 'm-tram', 'm-dog']);
  await expect(page.getByRole('button', { name: 'Move “Paper Lanterns at Dusk” down' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Move “Paper Lanterns at Dusk” up' })).toBeDisabled();

  // Keys on the handle: arrows one place, End to the bottom; each move is read out.
  const handle = page.getByRole('button', { name: 'Move “Paper Lanterns at Dusk”', exact: true });
  await handle.focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => shown(page)).toEqual(['m-station', 'm-lanterns', 'm-tram', 'm-dog']);
  await expect(page.getByRole('status').filter({ hasText: 'is now' })).toHaveText('“Paper Lanterns at Dusk” is now 2 of 4.');
  await expect(handle).toBeFocused();
  await page.keyboard.press('End');
  await expect.poll(() => shown(page)).toEqual(['m-station', 'm-tram', 'm-dog', 'm-lanterns']);

  // Dragging: a finger on a phone, a mouse on a computer.
  await page.locator('.entries').scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollTo(0, scrollY + document.querySelector('.entries')!.getBoundingClientRect().top - 160));
  await drag(page, 'The Cartographer’s Dog', 'The Station at Summer’s End', phone(info));
  await expect.poll(() => shown(page)).toEqual(['m-dog', 'm-station', 'm-tram', 'm-lanterns']);
  await expect(page.getByRole('status').filter({ hasText: 'is now' })).toHaveText('“The Cartographer’s Dog” is now 1 of 4.');

  // A note, saved on Enter; taking one away can be undone.
  await page.getByLabel('Note for “The Last Tram Before Dawn”').fill('On a rainy night');
  await page.keyboard.press('Enter');
  await expect(toast(page, 'Saved the note for “The Last Tram Before Dawn”.')).toBeVisible();
  await page.getByLabel('Note for “The Station at Summer’s End”').fill('');
  await page.getByLabel('Note for “The Station at Summer’s End”').blur();
  await toast(page, 'Took the note off “The Station at Summer’s End”.').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Note for “The Station at Summer’s End”')).toHaveValue('Easily first.');

  // Taking a movie off: Undo puts it back in its place; the focus moves on to the next movie.
  await page.getByRole('button', { name: 'Take “The Station at Summer’s End” off the list' }).click();
  await expect.poll(() => shown(page)).toEqual(['m-dog', 'm-tram', 'm-lanterns']);
  await expect(page.getByRole('button', { name: 'Take “The Last Tram Before Dawn” off the list' })).toBeFocused();
  await toast(page, 'Took “The Station at Summer’s End” off “Best of 2026”.').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => shown(page)).toEqual(['m-dog', 'm-station', 'm-tram', 'm-lanterns']);

  // Name and numbers.
  await page.getByLabel('Name').fill('Best of the year');
  await page.getByLabel('Name').blur();
  await expect(page.getByRole('heading', { name: 'Best of the year', level: 1 })).toBeVisible();
  await page.getByLabel('Number the movies, as a ranking').uncheck();
  await expect(toast(page, 'Took the numbers away.')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).first().click();
  await expect(page.locator('.entries .num')).toHaveCount(0);
  await expect(page.locator('.entries').getByText('On a rainy night')).toBeVisible();
  await expect.poll(() => shown(page)).toEqual(['m-dog', 'm-station', 'm-tram', 'm-lanterns']);

  // Deleting the list asks first, then can be undone.
  await page.getByRole('button', { name: 'Edit list' }).click();
  page.once('dialog', (d) => {
    expect(d.message()).toBe('Delete the list “Best of the year”? The movies on it stay in your library.');
    void d.accept();
  });
  await page.getByRole('button', { name: 'Delete list' }).click();
  await expect(page.getByRole('heading', { name: 'Lists', level: 1 })).toBeVisible();
  await expect(page.getByText('No lists yet.')).toBeVisible();
  await toast(page, 'Deleted the list “Best of the year”.').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('heading', { name: 'Best of the year', level: 1 })).toBeVisible();
  await expect.poll(() => shown(page)).toEqual(['m-dog', 'm-station', 'm-tram', 'm-lanterns']);
  expect(errors).toEqual([]);
});

test('a movie deleted from the library leaves its lists, and Undo puts it back in its place', async ({ page }) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/movie/m-station');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete movie' }).click();
  await expect(toast(page, 'Deleted “The Station at Summer’s End”.')).toBeVisible();
  await page.goto('./#/list/l-best');
  await expect.poll(() => shown(page)).toEqual(['m-lanterns']);
  await expect(page.getByText('1 movie ·')).toBeVisible();
  await toast(page, 'Deleted “The Station at Summer’s End”.').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => shown(page)).toEqual(['m-station', 'm-lanterns']);
  await expect(page.locator('.entries').getByText('Easily first.')).toBeVisible();
  expect(errors).toEqual([]);
});
