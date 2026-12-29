// A movie's page takes on its poster's colour, as Reading Log's book pages do (its coverColour.ts):
// a soft wash of it at the top of the page, and links and buttons in a shade of it that's easy to
// read. The colour is the poster's most common one, favouring vivid colours over greys. Movie Log
// writes the title over the top of the wash, so the wash is kept light (or dark) enough for text.

export type Rgb = [number, number, number];

/** The page backgrounds (--bg in app.css), light and dark. */
const BG_LIGHT: Rgb = [0xeb, 0xe9, 0xed];
const BG_DARK: Rgb = [0x12, 0x11, 0x14];
/** Cards, buttons and chips (--surface, --surface-2): links and buttons in the poster's colour sit on them too. */
const SURFACES_LIGHT: Rgb[] = [
  [0xf7, 0xf6, 0xf8],
  [0xe6, 0xe3, 0xe9],
];
const SURFACES_DARK: Rgb[] = [
  [0x1b, 0x1a, 0x1f],
  [0x25, 0x23, 0x2a],
];
/** Text and muted text (--text, --text-2), light and dark: they must stay readable on the wash. */
const TEXT_LIGHT: Rgb[] = [
  [0x1f, 0x1c, 0x23],
  [0x5c, 0x57, 0x64],
];
const TEXT_DARK: Rgb[] = [
  [0xe4, 0xe1, 0xe8],
  [0xa1, 0x9b, 0xa9],
];
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** The most common colour among the pixels (RGBA, as canvas gives them), vivid ones counting more. */
export function dominantColour(data: ArrayLike<number>): Rgb | null {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue; // see-through
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const max = Math.max(r, g, b);
    const weight = 1 + (max ? (max - Math.min(r, g, b)) / max : 0) * 2;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    let e = buckets.get(key);
    if (!e) buckets.set(key, (e = { n: 0, r: 0, g: 0, b: 0 }));
    e.n += weight;
    e.r += r * weight;
    e.g += g * weight;
    e.b += b * weight;
  }
  let best: { n: number; r: number; g: number; b: number } | undefined;
  for (const e of buckets.values()) if (!best || e.n > best.n) best = e;
  return best ? [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)] : null;
}

const cache = new Map<string, Promise<Rgb | null | undefined>>();

/**
 * The main colour of the picture at `src`: null when it can't be read (another site's picture
 * that doesn't allow it), undefined when it can't be loaded at all just now (offline, say).
 */
export function imageColour(src: string): Promise<Rgb | null | undefined> {
  let p = cache.get(src);
  if (!p) {
    const local = /^(blob|data):/.test(src);
    p = readPixels(src, local).then(async (c) => {
      // Not loaded with leave to read it: is it there at all?
      if (c === undefined && !local && (await loads(src))) return null;
      return c;
    });
    cache.set(src, p);
    void p.then((c) => {
      if (c === undefined) cache.delete(src); // tried again next time
    });
  }
  return p;
}

function readPixels(src: string, local: boolean): Promise<Rgb | null | undefined> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!local) img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 30;
        canvas.height = 45;
        const g = canvas.getContext('2d', { willReadFrequently: true });
        if (!g) return resolve(null);
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(dominantColour(g.getImageData(0, 0, canvas.width, canvas.height).data));
      } catch {
        resolve(null); // shown, but the browser won't let the app read it
      }
    };
    img.onerror = () => resolve(undefined);
    img.src = src;
  });
}

/** Whether a picture loads when the app doesn't ask to read it. */
function loads(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = src;
  });
}

// ---- a poster's colour, remembered on this device ----

const STORE_KEY = 'movie-app:poster-colours';
/** Days before trying again a poster whose colours couldn't be read. */
const RETRY_DAYS = 30;
type Stored = Rgb | number; // the colour, or the day it couldn't be read

let stored: Record<string, Stored> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const today = () => Math.floor(Date.now() / 86_400_000);

function remembered(): Record<string, Stored> {
  if (!stored) {
    try {
      stored = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') ?? {};
    } catch {
      stored = {};
    }
  }
  return stored!;
}

function remember(url: string, value: Stored) {
  const all = remembered();
  delete all[url]; // newest last
  all[url] = value;
  const keys = Object.keys(all);
  for (const k of keys.slice(0, Math.max(0, keys.length - 3000))) delete all[k];
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(all));
    } catch {
      /* storage full or blocked: worked out again next time */
    }
  }, 1000);
}

/** The colour already worked out for a poster, if any (undefined: not yet; null: can't be read). */
export function knownPosterColour(posterUrl: string): Rgb | null | undefined {
  const v = remembered()[posterUrl];
  if (Array.isArray(v)) return v;
  if (typeof v === 'number' && today() - v < RETRY_DAYS) return null;
  return undefined;
}

const pending = new Map<string, Promise<Rgb | null | undefined>>();

/**
 * The main colour of a poster (one I added, or a picture on Wikipedia), remembered on this
 * device. `src` gives a displayable address for the poster (posters.ts posterSrc). Null: the
 * picture can't be read (remembered too, for a while); undefined: it can't be loaded just now
 * (offline, say), so the poster is drawn instead, and it's tried again next time.
 */
export function posterColour(
  posterUrl: string,
  src: (posterUrl: string) => Promise<string | null>,
): Promise<Rgb | null | undefined> {
  const known = knownPosterColour(posterUrl);
  if (known !== undefined) return Promise.resolve(known);
  let p = pending.get(posterUrl);
  if (!p) {
    p = (async () => {
      const at = await src(posterUrl);
      if (!at) return undefined; // not downloaded yet (offline)
      const c = await imageColour(at);
      if (c !== undefined) remember(posterUrl, c ?? today());
      return c;
    })().finally(() => pending.delete(posterUrl));
    pending.set(posterUrl, p);
  }
  return p;
}

const linear = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** Relative luminance (WCAG). */
export const luminance = ([r, g, b]: Rgb): number => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** Contrast ratio (WCAG): 4.5 or more reads well as text. */
export function contrast(a: Rgb, b: Rgb): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** `t` of `a` and the rest `b`. */
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i] * t + b[i] * (1 - t))) as Rgb;

const saturation = ([r, g, b]: Rgb) => {
  const max = Math.max(r, g, b);
  return max ? (max - Math.min(r, g, b)) / max : 0;
};

/** A shade of `c` that reads well on every one of `backgrounds`: darker on light pages, lighter on dark ones. */
export function readableShade(c: Rgb, backgrounds: Rgb[], dark: boolean): Rgb {
  const towards = dark ? WHITE : BLACK;
  for (let t = 1; t > 0; t -= 0.05) {
    const shade = mix(c, towards, t);
    if (backgrounds.every((bg) => contrast(shade, bg) >= 4.5)) return shade;
  }
  return towards;
}

/** As much of `c` mixed into `bg` as `most`, but no more than keeps every text colour readable on it. */
export function readableWash(c: Rgb, bg: Rgb, most: number, texts: Rgb[]): Rgb {
  for (let t = most; t > 0; t -= 0.02) {
    const wash = mix(c, bg, t);
    if (texts.every((text) => contrast(text, wash) >= 4.5)) return wash;
  }
  return bg;
}

const css = ([r, g, b]: Rgb) => `rgb(${r} ${g} ${b})`;

export interface PageTint {
  /** CSS variables, for light pages (-l) and dark ones (-d); the page picks by theme. */
  vars: Record<string, string>;
  /** False for greyish posters (and drawn ones): the page keeps its usual accent colour. */
  vivid: boolean;
}

/**
 * The colours of a movie's page for a poster whose main colour is `c`. Without `accent` (drawn
 * posters, muted on purpose), only the wash takes the colour.
 */
export function pageTint(c: Rgb, accent = true): PageTint {
  const vivid = accent && saturation(c) >= 0.15;
  const vars: Record<string, string> = {};
  const themes = [
    { k: 'l', bg: BG_LIGHT, surfaces: SURFACES_LIGHT, texts: TEXT_LIGHT, dark: false, top: 0.24, middle: 0.08, soft: 0.18 },
    { k: 'd', bg: BG_DARK, surfaces: SURFACES_DARK, texts: TEXT_DARK, dark: true, top: 0.34, middle: 0.12, soft: 0.3 },
  ];
  for (const { k, bg, surfaces, texts, dark, top, middle, soft } of themes) {
    const washTop = readableWash(c, bg, top, texts);
    vars[`--wash-top-${k}`] = css(washTop);
    vars[`--wash-middle-${k}`] = css(readableWash(c, bg, middle, texts));
    if (vivid) {
      vars[`--poster-accent-${k}`] = css(readableShade(c, [washTop, bg, ...surfaces], dark));
      // Behind chosen buttons (the status button), with text on it.
      vars[`--poster-accent-soft-${k}`] = css(readableWash(c, bg, soft, texts));
    }
  }
  return { vars, vivid };
}

/** The variables as an inline style. */
export const styleOf = (vars: Record<string, string>): string =>
  Object.entries(vars)
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ');

/** An HSL colour (hue in degrees, saturation and lightness 0 to 1) as RGB. */
export function hslToRgb(h: number, s: number, l: number): Rgb {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255)) as Rgb;
}
