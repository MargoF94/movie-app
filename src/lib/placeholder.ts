// A drawn poster for movies without a picture: the title and year on a muted colour picked from
// the title, so a movie always gets the same one.
import { hslToRgb, type Rgb } from './posterColour';

/** A number from text (FNV-1a), the same every time. */
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * The background for a title: a dark, muted colour, so light text on it is always easy to read
 * (contrast stays above 7:1 at this lightness).
 */
export function placeholderColour(title: string): string {
  return `hsl(${placeholderHue(title)} 24% 27%)`;
}

/** The same colour as numbers (for the movie page's wash). */
export function placeholderRgb(title: string): Rgb {
  return hslToRgb(placeholderHue(title), 0.24, 0.27);
}

/** Twelve clearly different hues, so a grid of drawn posters doesn't come out all one colour. */
function placeholderHue(title: string): number {
  return HUES[hash(title.trim().toLowerCase()) % HUES.length];
}

const HUES = [0, 22, 40, 75, 115, 150, 175, 195, 215, 240, 270, 320];

/**
 * How big to write a title on a drawn poster, as a share of the usual size: smaller when it has a
 * long word, so "Cartographer's" isn't split in two. Chinese and Japanese break between any
 * characters, so their length doesn't matter.
 */
export function titleScale(title: string): number {
  const longest = Math.max(0, ...title.split(/\s+/).filter((w) => !/[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(w)).map((w) => [...w].length));
  return longest > 10 ? Math.max(0.6, 10 / longest) : 1;
}
