// Browser checks for logging viewings, ratings, reviews, favourites and notes, with the made-up
// library (tests/fixtures/sample-library.json).
import { expect, test, type Page } from '@playwright/test';
import { importSample, smallTargets, watchErrors } from './helpers';

const toast = (page: Page, text: string) => page.locator('.toast').filter({ hasText: text }).last();

async function todayShown(page: Page) {
  return page.evaluate(() => new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }));
}

async function openMovie(page: Page, title: string) {
  await page.goto('./#/library');
  await page.getByRole('link', { name: new RegExp(title) }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

test('logs a viewing in one tap, then adds its details', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  const today = await todayShown(page);
  await openMovie(page, 'Night Market Detectives');
  const main = page.getByRole('main');
  const viewings = main.getByRole('region', { name: 'Your viewings' });

  // One tap: watched today, at the usual place (Streaming unless changed in Settings).
  await main.getByRole('button', { name: 'Log a viewing' }).click();
  const logged = toast(page, 'Logged for today.');
  await expect(logged.getByRole('button', { name: 'Add details' })).toBeVisible();
  await expect(logged.getByRole('button', { name: 'Undo' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Status: Watched' })).toBeVisible();
  await expect(viewings.getByRole('listitem')).toHaveCount(1);
  await expect(viewings.getByRole('listitem').first()).toContainText(today);
  await expect(viewings.getByRole('listitem').first()).toContainText('Streaming');

  // Add details: where, which cinema (earlier ones are suggested), who with, format, rating, note.
  await logged.getByRole('button', { name: 'Add details' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit viewing' });
  await expect(sheet.getByRole('button', { name: 'Streaming' })).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('button', { name: 'Cinema' }).click();
  await expect(sheet.getByRole('button', { name: 'Streaming' })).toHaveAttribute('aria-pressed', 'false');
  // Cinemas used before are in a dropdown.
  const cinema = sheet.getByRole('combobox', { name: 'Cinema' });
  expect((await cinema.locator('optgroup[label="Used before"] option').allTextContents()).sort()).toEqual(['Odeon Riverside', 'Rio Cinema']);
  await cinema.selectOption('Rio Cinema');
  // Who with: people watched with before, one by one, and someone new.
  const who = sheet.getByRole('group', { name: 'Who with' });
  const pick = who.getByRole('combobox', { name: 'Choose who' });
  expect((await pick.locator('optgroup option').allTextContents()).sort()).toEqual(['Lou', 'Sam']);
  await pick.selectOption('Sam');
  await expect(who.getByRole('listitem')).toHaveText(['Sam']);
  await who.getByRole('combobox', { name: 'Add someone else' }).selectOption({ label: 'Someone new…' });
  await who.getByRole('textbox', { name: 'Name of someone else' }).fill('Ivan');
  await who.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(who.getByRole('listitem')).toHaveText(['Sam', 'Ivan']);
  await expect(who.getByRole('combobox', { name: 'Add someone else' })).toBeFocused();
  await who.getByRole('button', { name: 'Remove Ivan' }).click();
  await expect(who.getByRole('listitem')).toHaveText(['Sam']);
  // A name typed but not added is kept too, and leaving its box moves nothing.
  await who.getByRole('combobox', { name: 'Add someone else' }).selectOption({ label: 'Someone new…' });
  await who.getByRole('textbox', { name: 'Name of someone else' }).fill('Noor');
  await sheet.getByRole('button', { name: 'IMAX' }).click();
  await expect(who.getByRole('textbox', { name: 'Name of someone else' })).toHaveValue('Noor');
  await expect(sheet.getByRole('button', { name: 'IMAX' })).toHaveAttribute('aria-pressed', 'true');
  // The stars work by keyboard: each arrow press is half a star.
  const dayRating = sheet.getByRole('slider', { name: 'Your rating that day' });
  await dayRating.focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
  await expect(dayRating).toHaveAttribute('aria-valuetext', '4 stars');
  await sheet.getByRole('textbox', { name: 'Note', exact: true }).fill('The rooftop chase. ||The cook did it.||');
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('viewing-sheet.png') });
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Viewing saved.')).toBeVisible();

  const item = viewings.getByRole('listitem').first();
  await expect(item).toContainText('Cinema: Rio Cinema · with Sam, Noor · IMAX');
  await expect(item).toContainText('4 stars out of 5');
  // The spoiler in the note stays hidden until tapped.
  const spoiler = item.locator('.spoiler');
  await expect(spoiler).toHaveText('The cook did it.');
  await expect(spoiler).toHaveAttribute('aria-label', 'Spoiler, activate to reveal');
  await spoiler.click();
  await expect(spoiler).toHaveClass(/revealed/);
  // A rating given that day is the movie's rating now.
  await expect(main.getByRole('slider', { name: 'Your rating' })).toHaveAttribute('aria-valuetext', '4 stars');
  await page.screenshot({ path: info.outputPath('movie-logged.png'), fullPage: true });

  // Editing it again shows what was saved.
  await viewings.getByRole('button', { name: /^Edit viewing/ }).click();
  await expect(sheet.getByRole('combobox', { name: 'Cinema' })).toHaveValue('Rio Cinema');
  await expect(sheet.getByRole('group', { name: 'Who with' }).getByRole('listitem')).toHaveText(['Sam', 'Noor']);
  await expect(sheet.getByRole('slider', { name: 'Your rating that day' })).toHaveAttribute('aria-valuetext', '4 stars');
  await sheet.getByRole('button', { name: 'Cancel' }).click();

  // Kept after reopening the app.
  await page.reload();
  await expect(viewings.getByRole('listitem').first()).toContainText('Cinema: Rio Cinema · with Sam, Noor · IMAX');

  // Another one-tap log is a rewatch; Undo takes it away again.
  await main.getByRole('button', { name: 'Log a viewing' }).click();
  await expect(viewings.getByRole('listitem')).toHaveCount(2);
  await expect(viewings.getByRole('listitem').first()).toContainText('Watched (rewatch)');
  await toast(page, 'Logged for today.').getByRole('button', { name: 'Undo' }).click();
  await expect(viewings.getByRole('listitem')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('a movie being watched is finished in one tap, keeping its details', async ({ page }) => {
  const errors = watchErrors(page);
  await importSample(page);
  await openMovie(page, 'Night Market Detectives');
  const main = page.getByRole('main');
  const menu = page.getByRole('menu', { name: 'Status' });

  await main.getByRole('button', { name: 'Status: Want to watch' }).click();
  await menu.getByRole('menuitemradio', { name: /Currently watching/ }).click();
  await expect(toast(page, 'Marked as currently watching.')).toBeVisible();
  // Started on TV with Ivan.
  const viewings = main.getByRole('region', { name: 'Your viewings' });
  await viewings.getByRole('button', { name: /^Edit viewing/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit viewing' });
  // No rating while still watching.
  await expect(sheet.getByRole('slider', { name: 'Your rating that day' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'TV' }).click();
  const who = sheet.getByRole('group', { name: 'Who with' });
  await who.getByRole('combobox', { name: 'Choose who' }).selectOption({ label: 'Someone new…' });
  await who.getByRole('textbox', { name: 'Name', exact: true }).fill('Ivan');
  await who.getByRole('textbox', { name: 'Name', exact: true }).press('Enter');
  await expect(who.getByRole('listitem')).toHaveText(['Ivan']);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Viewing saved.')).toBeVisible();

  await main.getByRole('button', { name: 'Finished it today' }).click();
  await expect(toast(page, 'Marked as watched today.')).toBeVisible();
  await expect(main.getByRole('button', { name: 'Status: Watched' })).toBeVisible();
  await expect(viewings.getByRole('listitem')).toHaveCount(1);
  await expect(viewings.getByRole('listitem').first()).toContainText('TV · with Ivan');
  expect(errors).toEqual([]);
});

test('offers services used before, well-known ones, and any other', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await openMovie(page, 'Night Market Detectives');
  const main = page.getByRole('main');
  const viewings = main.getByRole('region', { name: 'Your viewings' });
  await main.getByRole('button', { name: 'Log a viewing' }).click();
  await toast(page, 'Logged for today.').getByRole('button', { name: 'Add details' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit viewing' });

  // Streaming, the usual place: the services used before first, then well-known ones.
  const service = sheet.getByRole('combobox', { name: 'Service' });
  await expect(service).toHaveValue('');
  expect((await service.locator('optgroup[label="Used before"] option').allTextContents()).sort()).toEqual(['MUBI', 'Netflix', 'Prime Video']);
  const others = await service.locator('optgroup[label="Streaming services"] option').allTextContents();
  expect(others).toContain('Disney+');
  expect(others).not.toContain('Netflix');
  await service.selectOption('MUBI');
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('service-dropdown.png') });
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(viewings.getByRole('listitem').first()).toContainText('Streaming: MUBI');

  // Another one, typed in: offered next time.
  await viewings.getByRole('button', { name: /^Edit viewing/ }).click();
  await expect(service).toHaveValue('MUBI');
  await service.selectOption({ label: 'Another service…' });
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Kinopoisk');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(viewings.getByRole('listitem').first()).toContainText('Streaming: Kinopoisk');
  await viewings.getByRole('button', { name: /^Edit viewing/ }).click();
  await expect(service).toHaveValue('Kinopoisk');
  expect(await service.locator('optgroup[label="Used before"] option').allTextContents()).toContain('Kinopoisk');

  // TV: no channel used before yet, so it's typed straight away; the service isn't kept.
  await sheet.getByRole('button', { name: 'TV' }).click();
  await expect(sheet.getByRole('textbox', { name: 'Channel' })).toHaveValue('');
  await sheet.getByRole('textbox', { name: 'Channel' }).fill('BBC Four');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(viewings.getByRole('listitem').first()).toContainText('TV: BBC Four');
  expect(errors).toEqual([]);
});

test('rates a movie, marks it a favourite, and keeps a review and notes', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await openMovie(page, 'The Cartographer’s Dog');
  const main = page.getByRole('main');

  // Rating: by keyboard, then by tapping the stars (the middle of five stars is 2½).
  const rating = main.getByRole('slider', { name: 'Your rating' });
  await expect(rating).toHaveAttribute('aria-valuetext', 'Not rated');
  await rating.focus();
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
  await expect(rating).toHaveAttribute('aria-valuetext', '3½ stars');
  await expect(main.locator('.rate')).toContainText('3½ stars');
  const stars = main.locator('.rate .stars');
  await stars.click();
  await expect(rating).toHaveAttribute('aria-valuetext', '2½ stars');
  // Tapping the same rating again clears it, with Undo.
  await stars.click();
  await expect(rating).toHaveAttribute('aria-valuetext', 'Not rated');
  await toast(page, 'Rating cleared.').getByRole('button', { name: 'Undo' }).click();
  await expect(rating).toHaveAttribute('aria-valuetext', '2½ stars');

  // Favourite.
  const fav = main.getByRole('button', { name: 'Favourite' });
  await expect(fav).toHaveAttribute('aria-pressed', 'false');
  await fav.click();
  await expect(fav).toHaveAttribute('aria-pressed', 'true');
  await expect(toast(page, 'Added to your favourites.')).toBeVisible();

  // A review with spoilers, previewed before saving.
  await main.getByRole('button', { name: 'Write a review' }).click();
  const write = page.getByRole('dialog', { name: 'Your review' });
  await write.getByRole('textbox', { name: 'Review' }).fill('A **gentle** film about maps.\n\n||The dog drew them all.||');
  await write.getByRole('button', { name: 'Preview' }).click();
  await expect(write.locator('.preview strong')).toHaveText('gentle');
  await write.getByRole('checkbox', { name: /Has spoilers/ }).check();
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('review-sheet.png') });
  await write.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Review saved.')).toBeVisible();
  const review = main.getByRole('region', { name: 'Your review' });
  await expect(review).toContainText('This review has spoilers.');
  await expect(review).not.toContainText('gentle');
  await review.getByRole('button', { name: 'Show review' }).click();
  await expect(review.locator('strong')).toHaveText('gentle');
  await expect(review.locator('.spoiler')).not.toHaveClass(/revealed/);

  // Notes.
  const notes = main.getByRole('region', { name: 'Notes' });
  await notes.getByRole('button', { name: 'Add notes' }).click();
  const writeNotes = page.getByRole('dialog', { name: 'Notes' });
  await expect(writeNotes.getByRole('checkbox')).toHaveCount(0);
  await writeNotes.getByRole('textbox', { name: 'Notes' }).fill('Recommended by the bookshop.');
  await writeNotes.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Notes saved.')).toBeVisible();
  await expect(notes).toContainText('Recommended by the bookshop.');
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('movie-rated.png'), fullPage: true });

  // All kept after reopening; the review is hidden again.
  await page.reload();
  await expect(main.getByRole('slider', { name: 'Your rating' })).toHaveAttribute('aria-valuetext', '2½ stars');
  await expect(main.getByRole('button', { name: 'Favourite' })).toHaveAttribute('aria-pressed', 'true');
  await expect(review).toContainText('This review has spoilers.');
  await expect(notes).toContainText('Recommended by the bookshop.');

  // Deleting the review (saving it empty) has Undo.
  await review.getByRole('button', { name: 'Edit review' }).click();
  await write.getByRole('textbox', { name: 'Review' }).fill('');
  await write.getByRole('button', { name: 'Save' }).click();
  await expect(review.getByRole('button', { name: 'Write a review' })).toBeVisible();
  await toast(page, 'Review deleted.').getByRole('button', { name: 'Undo' }).click();
  await expect(review).toContainText('This review has spoilers.');
  expect(errors).toEqual([]);
});
