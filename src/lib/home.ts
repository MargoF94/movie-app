// Home's sections, worked out from the library, and the order I choose for them (as Reading Log's).
// Pure, so they can be tested without a screen.
import { isDay, shiftMonth } from './diary';
import type { Movie, Status, Viewing } from './types';
import { formatDate } from './util';
import { isFinished, isStopped, sortViewings } from './viewings';

// ---- the sections, and their order ------------------------------------------------------------

/** Home's sections, in the order they start in. Saved in the synced settings (`homeSections`). */
export const HOME_SECTIONS = [
  { id: 'pinned', label: 'Pinned', about: 'Movies you pin on their page' },
  { id: 'watching', label: 'Currently watching', about: 'Movies you’ve started' },
  { id: 'goal', label: 'This year’s goal', about: 'Your goal and pace, or a button to set one' },
  { id: 'lately', label: 'Watched in the last 12 months', about: 'Each movie once, newest first' },
  { id: 'stopped', label: 'Didn’t finish', about: 'Movies you stopped part way, with how far you got' },
  { id: 'watchlist', label: 'From your watchlist', about: 'Six picks, a new set each day' },
  { id: 'recent', label: 'Recently added', about: 'The last six you added' },
  { id: 'library', label: 'Your library', about: 'How many movies you have, by status' },
] as const;

export type HomeSectionId = (typeof HOME_SECTIONS)[number]['id'];

export interface HomeSection {
  id: HomeSectionId;
  hidden?: boolean;
}

/** As saved: a section's id, whether it's hidden, and whatever a newer version of the app adds. */
export type SavedSection = { id: string; hidden?: boolean } & Record<string, unknown>;

const IDS: readonly string[] = HOME_SECTIONS.map((s) => s.id);
const isSection = (id: unknown): id is HomeSectionId => typeof id === 'string' && IDS.includes(id);

export const DEFAULT_HOME: HomeSection[] = HOME_SECTIONS.map((s) => ({ id: s.id }));

/**
 * The layout to show: the saved one (sections this version doesn't know left out), with any it lacks
 * added where they'd be by default: a section new in the app appears without anyone moving it there.
 */
export function homeLayout(saved: readonly SavedSection[] | undefined): HomeSection[] {
  const out: HomeSection[] = [];
  for (const s of Array.isArray(saved) ? saved : []) {
    if (s && isSection(s.id) && !out.some((x) => x.id === s.id)) out.push(s.hidden ? { id: s.id, hidden: true } : { id: s.id });
  }
  IDS.forEach((id, i) => {
    if (out.some((x) => x.id === id) || !isSection(id)) return;
    // After the nearest section that comes before it by default, or first.
    const before = IDS.slice(0, i).reverse().find((b) => out.some((x) => x.id === b));
    out.splice(before ? out.findIndex((x) => x.id === before) + 1 : 0, 0, { id });
  });
  return out;
}

/** The layout with one section moved up (-1) or down (+1). */
export function moveSection(layout: HomeSection[], id: HomeSectionId, by: -1 | 1): HomeSection[] {
  const i = layout.findIndex((s) => s.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= layout.length) return layout;
  const next = [...layout];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** The layout with one section shown or hidden. */
export function showSection(layout: HomeSection[], id: HomeSectionId, show: boolean): HomeSection[] {
  return layout.map((s) => (s.id !== id ? s : show ? { id: s.id } : { id: s.id, hidden: true }));
}

export function isDefaultHome(layout: HomeSection[]): boolean {
  return layout.length === DEFAULT_HOME.length && layout.every((s, i) => s.id === DEFAULT_HOME[i].id && !s.hidden);
}

/**
 * What to save for a changed layout. Sections a newer version of the app added (this one doesn't know
 * them) stay where they were, after the section they followed, and fields it added stay too: changing
 * Home on a device that hasn't updated yet never loses a choice made on one that has.
 */
export function savedLayout(saved: readonly SavedSection[] | undefined, layout: HomeSection[]): SavedSection[] {
  const before = Array.isArray(saved) ? saved.filter((s) => s && typeof s.id === 'string') : [];
  const out: SavedSection[] = layout.map((s) => {
    const { hidden: _, ...rest } = before.find((b) => b.id === s.id) ?? { id: s.id };
    return s.hidden ? { ...rest, id: s.id, hidden: true } : { ...rest, id: s.id };
  });
  let at = 0;
  for (const s of before) {
    if (isSection(s.id)) at = out.findIndex((x) => x.id === s.id) + 1;
    else if (!out.some((x) => x.id === s.id)) out.splice(at++, 0, { ...s });
  }
  return out;
}

// ---- Didn't finish ----------------------------------------------------------------------------

export interface StoppedMovie {
  movie: Movie;
  /** The viewing I stopped, the latest. */
  viewing: Viewing;
}

/** Movies I didn't finish (their latest viewing was stopped part way), the most recently stopped first. */
export function didntFinish(movies: Movie[], viewingsOf: (id: string) => Viewing[], statusOf: (id: string) => Status): StoppedMovie[] {
  const out: StoppedMovie[] = [];
  for (const movie of movies) {
    if (movie.deleted || statusOf(movie.id) !== 'stopped') continue;
    const viewing = sortViewings(viewingsOf(movie.id).filter((v) => !v.deleted && isStopped(v))).at(-1);
    if (viewing) out.push({ movie, viewing });
  }
  return out.sort(
    (a, b) =>
      (b.viewing.date ?? '').localeCompare(a.viewing.date ?? '') ||
      b.viewing.createdAt.localeCompare(a.viewing.createdAt) ||
      a.movie.id.localeCompare(b.movie.id),
  );
}

/** "Stopped Aug 2, 2026, at 40 of 108 min", "Stopped at 40 min", "Stopped Aug 2, 2026", "Stopped part way". */
export function stoppedLine(movie: Movie, v: Viewing): string {
  const at =
    v.stoppedAtMinutes !== undefined && v.stoppedAtMinutes !== null
      ? `at ${v.stoppedAtMinutes}${movie.runtimeMinutes ? ` of ${movie.runtimeMinutes}` : ''} min`
      : '';
  if (isDay(v.date)) return `Stopped ${formatDate(v.date)}${at ? `, ${at}` : ''}`;
  return at ? `Stopped ${at}` : 'Stopped part way';
}

// ---- From your watchlist ----------------------------------------------------------------------

/** A number from a text that looks random but is always the same for the same text. */
function scramble(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Some movies from the watchlist: a new set each day, the same all day long (and on every device),
 * so Home doesn't change while I look at it.
 */
export function watchlistPicks(movies: Movie[], isWanted: (m: Movie) => boolean, day: string, n = 6): Movie[] {
  return movies
    .filter((m) => !m.deleted && isWanted(m))
    .map((m) => ({ m, k: scramble(`${day} ${m.id}`) }))
    .sort((a, b) => a.k - b.k || a.m.id.localeCompare(b.m.id))
    .slice(0, n)
    .map((x) => x.m);
}

// ---- Watched in the last 12 months -------------------------------------------------------------

export interface WatchedMovie {
  movie: Movie;
  /** The day of its latest viewing in the period. */
  date: string;
  viewing: Viewing;
}

/**
 * Movies watched to the end in the last `months` months, up to and including `now` (a day), newest
 * first, each once: on its latest viewing. Viewings without a day, stopped or still in progress are
 * left out.
 */
export function watchedLately(viewings: Viewing[], movieOf: (id: string) => Movie | undefined, now: string, months = 12): WatchedMovie[] {
  const after = shiftMonth(now, -months);
  const latest = new Map<string, WatchedMovie>();
  for (const v of viewings) {
    if (v.deleted || !isFinished(v) || !isDay(v.date) || v.date <= after || v.date > now) continue;
    const movie = movieOf(v.movieId);
    if (!movie || movie.deleted) continue;
    const had = latest.get(movie.id);
    if (!had || v.date > had.date || (v.date === had.date && v.createdAt > had.viewing.createdAt)) {
      latest.set(movie.id, { movie, date: v.date, viewing: v });
    }
  }
  return [...latest.values()].sort(
    (a, b) => b.date.localeCompare(a.date) || b.viewing.createdAt.localeCompare(a.viewing.createdAt) || a.movie.id.localeCompare(b.movie.id),
  );
}
