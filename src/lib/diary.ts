// The diary: what I watched, by day and by month. A month as a calendar (weeks starting on the
// day set in Settings) and a list by month, newest first. Finished and stopped viewings are in it;
// viewings still in progress stay out until they end. A show's episodes are in it on their days, one
// entry a show a day. All dates are plain local days (YYYY-MM-DD), worked out in UTC so no time
// zone moves them.
import { compareEp, epOf, episodeRewatchIds, isEpisode } from './episodes';
import type { Movie, Status, Viewing } from './types';
import { formatDate, normalize, plural } from './util';
import { isStopped, isWatching, rewatchIds, sortViewings } from './viewings';

const DAY_MS = 86_400_000;
const utc = (date: string) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10));

/** A real day written YYYY-MM-DD (not 2026-02-31). */
export function isDay(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = utc(s);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

export function addDays(date: string, n: number): string {
  return new Date(utc(date) + n * DAY_MS).toISOString().slice(0, 10);
}

/** "2026-12" plus some months. */
export function addMonths(month: string, n: number): string {
  return new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);
}

/** The same day in another month, or that month's last day (Jan 31 and one month on: Feb 28). */
export function shiftMonth(date: string, n: number): string {
  const month = addMonths(date.slice(0, 7), n);
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const same = `${month}-${date.slice(8, 10)}`;
  return same > last ? last : same;
}

/** 0 Sunday … 6 Saturday. */
export const weekday = (date: string): number => new Date(utc(date)).getUTCDay();

/** The weeks (4 to 6) that show a month, as days, each week starting on `weekStart` (0 Sunday, 1 Monday, 6 Saturday). */
export function monthGrid(month: string, weekStart = 1): string[][] {
  const first = `${month}-01`;
  const next = `${addMonths(month, 1)}-01`;
  const weeks: string[][] = [];
  for (let d = addDays(first, -((weekday(first) - weekStart + 7) % 7)); d < next; d = addDays(d, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  }
  return weeks;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The week's days in calendar order, from `weekStart`. */
export const weekdayNames = (weekStart = 1): string[] => Array.from({ length: 7 }, (_, i) => WEEKDAYS[(weekStart + i) % 7]);

/** "December 2026". */
export const monthTitle = (month: string): string => `${MONTH_NAMES[+month.slice(5, 7) - 1]} ${+month.slice(0, 4)}`;

/** "Saturday, December 20", or with the year: "Saturday, December 20, 2025". */
export const dayTitle = (date: string, withYear = false): string =>
  `${WEEKDAYS[weekday(date)]}, ${MONTH_NAMES[+date.slice(5, 7) - 1]} ${+date.slice(8, 10)}${withYear ? `, ${+date.slice(0, 4)}` : ''}`;

/** "Sat 20", for the list. */
export const shortDay = (date: string): string => `${WEEKDAYS[weekday(date)].slice(0, 3)} ${+date.slice(8, 10)}`;

// ---- what's in it -----------------------------------------------------------------------------

export interface DiaryEntry {
  /** The movie's or show's own viewing that ended that day; for a show's episodes alone, the first of them logged. */
  viewing: Viewing;
  movie: Movie;
  /** A finished viewing of the same movie came before; for episodes alone, every one of them was watched before. */
  rewatch: boolean;
  /** Stopped part way (Didn't finish). */
  stopped: boolean;
  /** A show's episodes watched that day (or, without a day, those without one), in episode order. */
  episodes: Viewing[];
  /** Episodes alone: no viewing of the show itself ended that day, so there's no viewing to edit. */
  episodesOnly: boolean;
}

/** One entry a show a day: the day, or '' without one. */
const groupKey = (v: Viewing) => `${v.movieId}|${isDay(v.date) ? v.date : ''}`;
const byEpisode = (list: Viewing[]) => [...list].sort((a, b) => compareEp(epOf(a), epOf(b)));

/**
 * Finished and stopped viewings of movies and shows in the library, oldest first, and the episodes
 * watched of each show: one entry a show a day, joined to the show's own viewing when that ended
 * the same day. Viewings in progress stay out until they end; rewatches are worked out from all
 * of a movie's viewings (and an episode's from that episode's).
 */
export function diaryEntries(viewings: Viewing[], movieOf: (id: string) => Movie | undefined, episodeViewings: Viewing[] = []): DiaryEntry[] {
  const live = viewings.filter((v) => !v.deleted && !isEpisode(v));
  const rewatches = rewatchIds(live);
  const episodes = episodeViewings.filter((v) => !v.deleted && isEpisode(v));
  const again = episodeRewatchIds(episodes);
  const groups = new Map<string, Viewing[]>();
  for (const v of sortViewings(episodes)) {
    const list = groups.get(groupKey(v));
    if (list) list.push(v);
    else groups.set(groupKey(v), [v]);
  }
  const out: DiaryEntry[] = [];
  for (const v of sortViewings(live)) {
    if (isWatching(v)) continue;
    const movie = movieOf(v.movieId);
    if (!movie || movie.deleted) continue;
    const eps = groups.get(groupKey(v)) ?? [];
    groups.delete(groupKey(v));
    out.push({ viewing: v, movie, rewatch: rewatches.has(v.id), stopped: isStopped(v), episodes: byEpisode(eps), episodesOnly: false });
  }
  for (const list of groups.values()) {
    const movie = movieOf(list[0].movieId);
    if (!movie || movie.deleted) continue;
    out.push({ viewing: list[0], movie, rewatch: list.every((v) => again.has(v.id)), stopped: false, episodes: byEpisode(list), episodesOnly: true });
  }
  const order = new Map(sortViewings(out.map((e) => e.viewing)).map((v, i) => [v.id, i]));
  return out.sort((a, b) => order.get(a.viewing.id)! - order.get(b.viewing.id)!);
}

function addTo(map: Map<string, DiaryEntry[]>, key: string, e: DiaryEntry) {
  const list = map.get(key);
  if (list) list.push(e);
  else map.set(key, [e]);
}

/** The day of an entry, when it has a real one. */
const dayOf = (e: DiaryEntry): string | undefined => (isDay(e.viewing.date) ? e.viewing.date : undefined);

/** "6 watched · 1 didn't finish · 12 episodes", for a month or a day. */
export function countText(entries: DiaryEntry[]): string {
  const own = entries.filter((e) => !e.episodesOnly);
  const stopped = own.filter((e) => e.stopped).length;
  const watched = own.length - stopped;
  const episodes = entries.reduce((n, e) => n + e.episodes.length, 0);
  return (
    [watched ? `${watched} watched` : '', stopped ? `${stopped} didn’t finish` : '', episodes ? plural(episodes, 'episode') : '']
      .filter(Boolean)
      .join(' · ') || 'Nothing logged'
  );
}

/** The message after logging a viewing: "Logged “Paper Fox” on Dec 20, 2026." */
export function loggedMessage(title: string, date: string | undefined, now: string): string {
  const day = !date ? ', day not known' : date === now ? ' today' : date === addDays(now, -1) ? ' yesterday' : ` on ${formatDate(date)}`;
  return `Logged “${title}”${day}.`;
}

/** Entries by day (only those with one), each day in the order they were watched. */
export function entriesByDay(entries: DiaryEntry[]): Map<string, DiaryEntry[]> {
  const map = new Map<string, DiaryEntry[]>();
  for (const e of entries) {
    const d = dayOf(e);
    if (d) addTo(map, d, e);
  }
  return map;
}

export interface DiaryMonth {
  /** "2026-12"; '' for viewings without a day. */
  month: string;
  /** Newest first. */
  entries: DiaryEntry[];
}

/** Months newest first, each with its entries newest first; viewings without a day come last. */
export function entriesByMonth(entries: DiaryEntry[]): DiaryMonth[] {
  const map = new Map<string, DiaryEntry[]>();
  for (const e of entries) addTo(map, dayOf(e)?.slice(0, 7) ?? '', e);
  const newestFirst = (a: DiaryEntry, b: DiaryEntry) =>
    (dayOf(b) ?? '').localeCompare(dayOf(a) ?? '') ||
    b.viewing.createdAt.localeCompare(a.viewing.createdAt) ||
    b.viewing.id.localeCompare(a.viewing.id);
  return [...map]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : b.localeCompare(a)))
    .map(([month, list]) => ({ month, entries: [...list].sort(newestFirst) }));
}

// ---- logging on a day -------------------------------------------------------------------------

/** Whether what's typed is in a movie's title (any script), original title, its reading, or is its year. */
export function movieMatches(movie: Movie, query: string): boolean {
  const q = normalize(query);
  if (!q) return true;
  if (movie.year && String(movie.year) === q) return true;
  return [movie.title, movie.originalTitle, movie.titleReading].some((t) => typeof t === 'string' && normalize(t).includes(q));
}

/**
 * Movies to pick from when logging a viewing on a day: those matching what's typed; the watchlist
 * first (newest on it first), then the rest, most recently added first.
 */
export function pickMovies(movies: Movie[], statusOf: (id: string) => Status, query: string): Movie[] {
  const list = movies.filter((m) => !m.deleted && movieMatches(m, query));
  const want = (m: Movie) => statusOf(m.id) === 'want';
  return list.sort(
    (a, b) =>
      Number(want(b)) - Number(want(a)) ||
      (want(a) ? (b.watchlistAt ?? '').localeCompare(a.watchlistAt ?? '') : 0) ||
      b.createdAt.localeCompare(a.createdAt) ||
      a.id.localeCompare(b.id),
  );
}

export interface ShownMonth extends DiaryMonth {
  /** All of the month's entries (`entries` may be only its newest ones). */
  all: DiaryEntry[];
}

/** The newest `limit` entries, by month; the last month shown may be cut short. */
export function firstEntries(months: DiaryMonth[], limit: number): ShownMonth[] {
  const out: ShownMonth[] = [];
  let left = limit;
  for (const m of months) {
    if (left <= 0) break;
    out.push({ month: m.month, entries: m.entries.slice(0, left), all: m.entries });
    left -= m.entries.length;
  }
  return out;
}
