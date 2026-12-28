// Browser checks for statuses and viewings, with the made-up library (tests/fixtures/sample-library.json).
import { expect, test, type Page } from '@playwright/test';
import { importSample, smallTargets, watchErrors } from './helpers';

/** A day `back` days ago, as the app writes it (YYYY-MM-DD, local time) and shows it (Dec 19, 2026). */
async function dayAgo(page: Page, back: number) {
  return page.evaluate((n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const shown = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    return { iso, shown };
  }, back);
}

const toast = (page: Page, text: string) => page.locator('.toast').filter({ hasText: text }).last();

test('the library has a tab for each status, with counts', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/library');
  const tabs = page.getByRole('group', { name: 'Status' });
  await expect(tabs.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  await expect(tabs.getByRole('button', { name: 'Want to watch, 2' })).toBeVisible();
  await expect(tabs.getByRole('button', { name: 'Currently watching, 0' })).toBeVisible();
  await expect(tabs.getByRole('button', { name: 'Watched, 5' })).toBeVisible();
  await expect(tabs.getByRole('button', { name: 'Didn’t finish, 1' })).toBeVisible();
  // Every tab fits on the screen, without scrolling sideways.
  expect(await tabs.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  // All shows each movie's status.
  await expect(page.getByRole('link', { name: /The Cartographer’s Dog/ })).toContainText('Didn’t finish');
  await expect(page.getByRole('link', { name: /Night Market Detectives/ })).toContainText('Want to watch');
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('library-all.png') });

  await tabs.getByRole('button', { name: 'Watched, 5' }).click();
  await expect(page).toHaveURL(/#\/library\?show=watched$/);
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(5);
  // The latest watched first.
  await expect(page.getByRole('main').getByRole('listitem').first()).toContainText('Paper Lanterns at Dusk');
  await expect(page.getByText('5 movies · date watched, latest first')).toBeVisible();

  await tabs.getByRole('button', { name: 'Currently watching, 0' }).click();
  await expect(page.getByText('You’re not watching anything right now.')).toBeVisible();
  // Pressing the chosen tab again shows them all.
  await tabs.getByRole('button', { name: 'Currently watching, 0' }).click();
  await expect(page).toHaveURL(/#\/library$/);
  expect(errors).toEqual([]);
});

test('changes a status from its menu, with Undo, and keeps every viewing', async ({ page }, info) => {
  const errors = watchErrors(page);
  await importSample(page);
  const today = await dayAgo(page, 0);
  const earlier = await dayAgo(page, 3);
  const later = await dayAgo(page, -2);

  await page.goto('./#/library?show=want');
  await page.getByRole('link', { name: /Night Market Detectives/ }).click();
  const main = page.getByRole('main');
  const toggle = main.getByRole('button', { name: 'Status: Want to watch' });
  await expect(toggle).toBeVisible();

  // The menu works by keyboard: it opens on the current status and closes with Escape.
  await toggle.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'Status' });
  await expect(menu.getByRole('menuitemradio', { name: /Want to watch/ })).toBeFocused();
  await expect(menu.getByRole('menuitemradio', { name: /Want to watch/ })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitemradio', { name: /Currently watching/ })).toBeFocused();
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('status-menu.png') });
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(toggle).toBeFocused();

  // Currently watching, then Undo.
  await toggle.click();
  await menu.getByRole('menuitemradio', { name: /Currently watching/ }).click();
  await expect(toast(page, 'Marked as currently watching.')).toBeVisible();
  const viewings = main.getByRole('region', { name: 'Your viewings' });
  await expect(viewings.getByRole('listitem')).toHaveCount(1);
  await expect(viewings).toContainText(`Since ${today.shown}`);
  await toast(page, 'Marked as currently watching.').getByRole('button', { name: 'Undo' }).click();
  await expect(main.getByRole('button', { name: 'Status: Want to watch' })).toBeVisible();
  await expect(viewings).toHaveCount(0);

  // Again, and Home shows it.
  await main.getByRole('button', { name: 'Status: Want to watch' }).click();
  await menu.getByRole('menuitemradio', { name: /Currently watching/ }).click();
  await expect(main.getByRole('button', { name: 'Status: Currently watching' })).toBeVisible();
  // The message comes once it's saved on the device (the screen changes a moment before).
  await expect(toast(page, 'Marked as currently watching.')).toBeVisible();
  await page.goto('./');
  const now = page.getByRole('region', { name: 'Currently watching' });
  await expect(now.getByRole('link', { name: /Night Market Detectives/ })).toContainText(new RegExp(`Since ${today.shown}$`));
  await expect(page.locator('.counts')).toContainText('1 currently watching');
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('home-watching.png') });
  await now.getByRole('link', { name: /Night Market Detectives/ }).click();

  // Finished: it asks which day, and won't take one that hasn't come yet.
  await main.getByRole('button', { name: 'Status: Currently watching' }).click();
  await menu.getByRole('menuitemradio', { name: /^Watched/ }).click();
  const finish = page.getByRole('dialog', { name: 'When did you finish it?' });
  await finish.getByRole('radio', { name: 'Another day' }).check();
  await finish.getByLabel('Day', { exact: true }).fill(later.iso);
  await finish.getByRole('button', { name: 'Save' }).click();
  await expect(finish.getByRole('alert')).toContainText('That day hasn’t come yet.');
  await finish.getByLabel('Day', { exact: true }).fill(earlier.iso);
  await finish.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, `Marked as watched on ${earlier.shown}.`)).toBeVisible();
  await expect(main.getByRole('button', { name: 'Status: Watched' })).toBeVisible();
  await expect(viewings.getByRole('listitem')).toHaveCount(1);
  await expect(viewings.getByRole('listitem').first()).toContainText(new RegExp(`^\\s*Watched\\s*${earlier.shown}\\s*$`));

  // Watched it again, today: a rewatch.
  await main.getByRole('button', { name: 'Status: Watched' }).click();
  await menu.getByRole('menuitem', { name: 'Watched it again…' }).click();
  const again = page.getByRole('dialog', { name: 'When did you watch it?' });
  await again.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Marked as watched today.')).toBeVisible();
  await expect(viewings.getByRole('listitem')).toHaveCount(2);
  await expect(viewings.getByRole('listitem').first()).toContainText('Watched (rewatch)');

  // Didn't finish, at 50 minutes.
  await main.getByRole('button', { name: 'Status: Watched' }).click();
  await menu.getByRole('menuitemradio', { name: /Didn’t finish/ }).click();
  const stop = page.getByRole('dialog', { name: 'Didn’t finish' });
  await stop.getByLabel('How far did you get? (minutes, optional)').fill('50');
  expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('stopped-dialog.png') });
  await stop.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Marked as didn’t finish, at 50 min.')).toBeVisible();
  await expect(main.getByRole('button', { name: 'Status: Didn’t finish' })).toBeVisible();
  await expect(viewings.getByRole('listitem')).toHaveCount(3);
  await expect(viewings.getByRole('listitem').first()).toContainText(`${today.shown}, stopped at 50 min`);
  await page.screenshot({ path: info.outputPath('movie-viewings.png'), fullPage: true });

  // Edit it: watched all of it after all, on a day I don't remember (the oldest, then).
  await viewings.getByRole('button', { name: /^Edit viewing: Didn’t finish/ }).click();
  const edit = page.getByRole('dialog', { name: 'Edit viewing' });
  await expect(edit.getByRole('radio', { name: 'Didn’t finish' })).toBeChecked();
  await expect(edit.getByLabel('How far did you get? (minutes, optional)')).toHaveValue('50');
  await edit.getByRole('radio', { name: 'Watched all of it' }).check();
  await expect(edit.getByLabel('How far did you get? (minutes, optional)')).toHaveCount(0);
  await edit.getByRole('radio', { name: 'I don’t remember' }).check();
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page, 'Viewing saved.')).toBeVisible();
  await expect(main.getByRole('button', { name: 'Status: Watched' })).toBeVisible();
  // It keeps where it was watched (the usual place, Streaming, filled in when it was logged).
  await expect(viewings.getByRole('listitem').last()).toContainText(/^\s*Watched\s*Day not known\s*Streaming\s*$/);

  // Delete one, then Undo.
  await viewings.getByRole('button', { name: 'Delete viewing: Watched, Day not known' }).click();
  await expect(viewings.getByRole('listitem')).toHaveCount(2);
  await toast(page, 'Viewing deleted.').getByRole('button', { name: 'Undo' }).click();
  await expect(viewings.getByRole('listitem')).toHaveCount(3);
  await page.waitForTimeout(300); // the Undo has no message of its own to wait for

  // The library counts follow, also after reopening the app.
  await page.reload();
  await page.goto('./#/library');
  const tabs = page.getByRole('group', { name: 'Status' });
  await expect(tabs.getByRole('button', { name: 'Want to watch, 1' })).toBeVisible();
  await expect(tabs.getByRole('button', { name: 'Watched, 6' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a movie started can be stopped, or not watched after all', async ({ page }) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/library?show=want');
  await page.getByRole('link', { name: /Night Market Detectives/ }).click();
  const main = page.getByRole('main');
  const menu = page.getByRole('menu', { name: 'Status' });

  await main.getByRole('button', { name: 'Status: Want to watch' }).click();
  await menu.getByRole('menuitemradio', { name: /Currently watching/ }).click();
  await main.getByRole('button', { name: 'Status: Currently watching' }).click();
  await menu.getByRole('menuitem', { name: 'Not watching it after all' }).click();
  await expect(toast(page, 'No longer marked as watching.')).toBeVisible();
  await expect(main.getByRole('button', { name: 'Status: Set status' })).toBeVisible();
  await expect(main.getByRole('region', { name: 'Your viewings' })).toHaveCount(0);

  // Started, then stopped part way: the viewing becomes a stopped one.
  await main.getByRole('button', { name: 'Status: Set status' }).click();
  await menu.getByRole('menuitemradio', { name: /Currently watching/ }).click();
  await main.getByRole('button', { name: 'Status: Currently watching' }).click();
  await menu.getByRole('menuitemradio', { name: /Didn’t finish/ }).click();
  await page.getByRole('dialog', { name: 'Didn’t finish' }).getByRole('button', { name: 'Save' }).click();
  await expect(main.getByRole('button', { name: 'Status: Didn’t finish' })).toBeVisible();
  await expect(main.getByRole('region', { name: 'Your viewings' }).getByRole('listitem')).toHaveCount(1);
  expect(errors).toEqual([]);
});
