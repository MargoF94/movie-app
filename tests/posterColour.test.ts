// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { placeholderColour, placeholderRgb } from '../src/lib/placeholder';
import { contrast, dominantColour, hslToRgb, pageTint, type Rgb } from '../src/lib/posterColour';

// The app's own colours, read from app.css: a change there that makes text hard to read on a
// wash shows up here.
// (jsdom has its own URL, which node:fs doesn't take: hence the path.)
const css = readFileSync(fileURLToPath(new globalThis.URL('../src/app.css', import.meta.url).href), 'utf8');
function theme(selector: string) {
  const start = css.indexOf(selector);
  const block = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const hex = (name: string): Rgb => {
    const m = block.match(new RegExp(`${name}:\\s*#([0-9a-f]{6})`, 'i'));
    if (!m) throw new Error(`${name} not found under ${selector}`);
    return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as Rgb;
  };
  return { bg: hex('--bg'), surfaces: [hex('--surface'), hex('--surface-2')], texts: [hex('--text'), hex('--text-2')] };
}
const THEMES = { l: theme(':root {'), d: theme(":root[data-theme='dark'] {") };

const rgb = (v: string): Rgb => v.match(/\d+/g)!.slice(0, 3).map(Number) as Rgb;
/** Canvas-style pixels (RGBA): runs of one colour, optionally see-through. */
const pixels = (...runs: [Rgb, number, number?][]) => runs.flatMap(([c, n, alpha = 255]) => Array.from({ length: n }, () => [...c, alpha]).flat());

describe('contrast', () => {
  it('works as WCAG says', () => {
    expect(contrast([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 5);
    expect(contrast([90, 90, 90], [90, 90, 90])).toBe(1);
    expect(contrast([0, 0, 0], [255, 255, 255])).toBe(contrast([255, 255, 255], [0, 0, 0]));
  });
});

describe('dominantColour', () => {
  it('finds the most common colour, vivid ones counting more', () => {
    expect(dominantColour(pixels([[128, 128, 128], 60], [[200, 30, 30], 40]))).toEqual([200, 30, 30]);
    expect(dominantColour(pixels([[128, 128, 128], 200], [[200, 30, 30], 20]))).toEqual([128, 128, 128]);
  });

  it('leaves out see-through pixels', () => {
    expect(dominantColour(pixels([[200, 30, 30], 100, 0], [[30, 60, 200], 5]))).toEqual([30, 60, 200]);
    expect(dominantColour([])).toBeNull();
  });

  it('averages the shades of the winning colour', () => {
    expect(dominantColour(pixels([[40, 90, 100], 10], [[44, 94, 104], 10]))).toEqual([42, 92, 102]);
  });
});

// Teal, gold, white, black, the pure colours, bright yellow, pink, grey, near-black navy,
// cream, and the browser checks' made-up poster.
const POSTERS: Rgb[] = [
  [24, 92, 104],
  [217, 164, 65],
  [255, 255, 255],
  [0, 0, 0],
  [255, 0, 0],
  [0, 255, 0],
  [0, 0, 255],
  [255, 230, 0],
  [255, 105, 180],
  [128, 128, 128],
  [10, 20, 40],
  [240, 235, 220],
  [45, 63, 92],
];

describe('pageTint', () => {
  it.each(POSTERS)('keeps text, links and buttons readable for rgb(%i, %i, %i)', (...c) => {
    const { vars, vivid } = pageTint(c as Rgb);
    for (const k of ['l', 'd'] as const) {
      const { bg, surfaces, texts } = THEMES[k];
      const top = rgb(vars[`--wash-top-${k}`]);
      for (const wash of [top, rgb(vars[`--wash-middle-${k}`])]) {
        for (const text of texts) expect(contrast(text, wash)).toBeGreaterThanOrEqual(4.5);
      }
      if (!vivid) continue;
      const accent = rgb(vars[`--poster-accent-${k}`]);
      for (const behind of [top, bg, ...surfaces]) expect(contrast(accent, behind)).toBeGreaterThanOrEqual(4.5);
      const soft = rgb(vars[`--poster-accent-soft-${k}`]);
      for (const text of texts) expect(contrast(text, soft)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('colours links and buttons for vivid posters only, and not for drawn ones', () => {
    expect(pageTint([24, 92, 104]).vivid).toBe(true);
    expect(pageTint([128, 128, 128]).vivid).toBe(false);
    expect(pageTint([128, 128, 128]).vars['--poster-accent-d']).toBeUndefined();
    const drawn = pageTint([24, 92, 104], false);
    expect(drawn.vivid).toBe(false);
    expect(drawn.vars['--poster-accent-l']).toBeUndefined();
    expect(drawn.vars['--wash-top-l']).toBe(pageTint([24, 92, 104]).vars['--wash-top-l']);
  });

  it('gives a wash you can see, in both themes', () => {
    const { vars } = pageTint([24, 92, 104]);
    for (const k of ['l', 'd'] as const) expect(contrast(rgb(vars[`--wash-top-${k}`]), THEMES[k].bg)).toBeGreaterThan(1.15);
  });
});

describe('drawn posters', () => {
  it('converts HSL as CSS does', () => {
    expect(hslToRgb(0, 0, 0.5)).toEqual([128, 128, 128]);
    expect(hslToRgb(120, 1, 0.5)).toEqual([0, 255, 0]);
    expect(hslToRgb(240, 1, 0.25)).toEqual([0, 0, 128]);
    expect(hslToRgb(30, 0.5, 0.5)).toEqual([191, 128, 64]);
  });

  it('give the wash the colour the drawn poster shows', () => {
    for (const title of ['The Station at Summer’s End', 'Orbit of Small Things', 'Брат', '千と千尋の神隠し']) {
      const [, h, s, l] = placeholderColour(title).match(/hsl\((\d+) (\d+)% (\d+)%\)/)!.map(Number);
      expect(placeholderRgb(title)).toEqual(hslToRgb(h, s / 100, l / 100));
    }
  });
});

describe('remembered colours', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it('uses colours worked out before, and tries unreadable pictures again after 30 days', async () => {
    const day = Math.floor(Date.now() / 86_400_000);
    localStorage.setItem(
      'movie-app:poster-colours',
      JSON.stringify({ 'https://a.test/1.jpg': [1, 2, 3], 'https://a.test/2.jpg': day - 2, 'https://a.test/3.jpg': day - 40 }),
    );
    const { knownPosterColour, posterColour } = await import('../src/lib/posterColour');
    expect(knownPosterColour('https://a.test/1.jpg')).toEqual([1, 2, 3]);
    expect(knownPosterColour('https://a.test/2.jpg')).toBeNull();
    expect(knownPosterColour('https://a.test/3.jpg')).toBeUndefined();
    expect(knownPosterColour('https://a.test/4.jpg')).toBeUndefined();
    const notAsked = async (): Promise<string | null> => {
      throw new Error('should not load the picture');
    };
    await expect(posterColour('https://a.test/1.jpg', notAsked)).resolves.toEqual([1, 2, 3]);
  });

  it('doesn’t remember a picture that isn’t on this device yet', async () => {
    const { knownPosterColour, posterColour } = await import('../src/lib/posterColour');
    await expect(posterColour('repo:posters/m1-1.webp', async () => null)).resolves.toBeUndefined();
    expect(knownPosterColour('repo:posters/m1-1.webp')).toBeUndefined();
  });
});
