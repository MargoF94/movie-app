// The movie page's look: its poster's colour behind the top of the page, and the previous and
// next movies of a series. Made-up movies (tests/fixtures/sample-library.json).
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { contrast, type Rgb } from '../../src/lib/posterColour';
import { fakeWiki, importSample, SAMPLE, watchErrors } from './helpers';

// Served by the fake Wikipedia: dark blue, with a gold circle.
const POSTER = 'https://upload.wikimedia.org/wikipedia/en/0/0a/Orbit_poster.svg';
// Can't be loaded (offline, say).
const MISSING = 'https://upload.wikimedia.org/wikipedia/en/9/99/Missing_poster.jpg';

/** The sample library, with a Wikipedia poster for "Orbit of Small Things" and one that won't load for "Tram". */
async function importWithPosters(page: Page, path: string) {
  const library = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  for (const m of library.movies) {
    if (m.id === 'm-orbit1') m.posterUrl = POSTER;
    if (m.id === 'm-tram') m.posterUrl = MISSING;
  }
  writeFileSync(path, JSON.stringify(library));
  await importSample(page, path);
}

/** The colours on the page: the wash at its top, the background, and text, muted text and a link. */
function colours(page: Page) {
  return page.evaluate(() => {
    const parse = (v: string) => (v.match(/\d+/g) ?? []).slice(0, 3).map(Number) as [number, number, number];
    const colour = (selector: string) => parse(getComputedStyle(document.querySelector(selector)!).color);
    const moviePage = document.querySelector('.movie-page')!;
    return {
      tinted: moviePage.classList.contains('tinted'),
      washTop: parse(getComputedStyle(moviePage).getPropertyValue('--wash-top')),
      bg: parse(getComputedStyle(document.body).backgroundColor),
      text: colour('h1'),
      muted: colour('.movie-page .muted'),
      link: colour('.info a'),
    };
  });
}

/** The colour on screen at a point (from a screenshot: what's really drawn there). */
async function pixelAt(page: Page, x: number, y: number): Promise<Rgb> {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 }, animations: 'disabled' });
  const data: Buffer[] = [];
  for (let i = 8; i < png.length; ) {
    const length = png.readUInt32BE(i);
    if (png.toString('ascii', i + 4, i + 8) === 'IDAT') data.push(png.subarray(i + 8, i + 8 + length));
    i += 12 + length;
  }
  // The first pixel of the first row comes out as it is whatever the row's filter.
  const raw = inflateSync(Buffer.concat(data));
  return [raw[1], raw[2], raw[3]];
}

/** Beside the page's title, in the margin (nothing but the wash there). */
const besideTitle = (page: Page) => pixelAt(page, page.viewportSize()!.width - 6, 120);

test('a series shows the previous and next movies in the library', async ({ page }) => {
  const errors = watchErrors(page);
  await importSample(page);
  await page.goto('./#/movie/m-orbit1');
  const series = page.getByRole('region', { name: 'Series' });
  await expect(series).toContainText('The Orbit Cycle');
  await expect(series).toContainText('Part 1 · 2 of 3 in your library');
  await expect(series.getByRole('link', { name: /^Previous/ })).toHaveCount(0);

  await series.getByRole('link', { name: 'Next: Orbit of Small Things II: Driftwork (2025)' }).click();
  await expect(page).toHaveURL(/#\/movie\/m-orbit2$/);
  await expect(page.locator('h1')).toHaveText('Orbit of Small Things II: Driftwork');
  expect(await page.evaluate(() => window.scrollY)).toBe(0); // opens at the top
  await expect(series).toContainText('Part 2 · 2 of 3 in your library');
  await expect(series.getByRole('link', { name: /^Next/ })).toHaveCount(0);

  await series.getByRole('link', { name: 'Previous: Orbit of Small Things (2023)' }).click();
  await expect(page.locator('h1')).toHaveText('Orbit of Small Things');

  // Not in a series: no Series section.
  await page.goto('./#/movie/m-station');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Series' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the page takes its poster’s colour, and text stays readable on it', async ({ page }, info) => {
  const errors = watchErrors(page);
  await fakeWiki(page, {});
  await page.route(MISSING, (route) => route.fulfill({ status: 404, body: '' }));
  await importWithPosters(page, info.outputPath('library.json'));

  // Wikipedia's poster, dark blue: a blue wash at the top, and links in a shade of the blue.
  await page.goto('./#/movie/m-orbit1');
  await expect(page.locator('.movie-page.tinted')).toBeAttached();
  let c = await colours(page);
  expect(c.washTop).not.toEqual(c.bg);
  expect(c.washTop[2]).toBeGreaterThan(c.washTop[0]);
  expect(c.link[2]).toBeGreaterThan(c.link[0]);
  for (const fg of [c.text, c.muted, c.link]) expect(contrast(fg, c.washTop)).toBeGreaterThanOrEqual(4.5);
  // Really drawn: blue beside the title, not the plain background.
  const shown = await besideTitle(page);
  expect(shown).not.toEqual(c.bg);
  expect(shown[2]).toBeGreaterThan(shown[0]);

  // Remembered on this device: there straight away next time.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('movie-app:poster-colours') ?? '')).toContain('Orbit_poster.svg');
  await page.reload();
  await expect(page.locator('.movie-page.tinted')).toBeAttached();

  // A drawn poster: its own colour behind the page; links keep the app's colour.
  await page.goto('./#/movie/m-station');
  await expect(page.locator('.wash')).toBeAttached();
  c = await colours(page);
  expect(c.tinted).toBe(false);
  expect(c.washTop).not.toEqual(c.bg);
  for (const fg of [c.text, c.muted, c.link]) expect(contrast(fg, c.washTop)).toBeGreaterThanOrEqual(4.5);
  expect(await besideTitle(page)).not.toEqual(c.bg);

  // A poster that can't be loaded just now: drawn, and so is its colour; not remembered, so it's
  // tried again next time.
  await page.goto('./#/movie/m-tram');
  await expect(page.locator('.wash')).toBeAttached();
  expect((await colours(page)).tinted).toBe(false);
  await page.waitForTimeout(1200); // past the moment colours are saved
  expect(await page.evaluate(() => localStorage.getItem('movie-app:poster-colours') ?? '')).not.toContain('Missing_poster');
  expect(errors).toEqual([]);
});
