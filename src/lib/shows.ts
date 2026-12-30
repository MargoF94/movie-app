// TV shows are records in `movies` with kind 'show' (see types.ts), so everything made for movies
// works for them too. What differs is worked out here: a show's years ("2019–2023", "2021–" while
// it's running), its size ("3 seasons, 30 episodes") and how far a viewing got ("season 2,
// episode 5" for a show, "40 min" for a movie).
import type { Movie, MovieKind, Viewing } from './types';
import { plural } from './util';

export const isShow = (m: { kind?: MovieKind } | undefined): boolean => m?.kind === 'show';

/** "movie" or "TV show", for messages and buttons. */
export const kindWord = (m: { kind?: MovieKind } | undefined): string => (isShow(m) ? 'TV show' : 'movie');

/** The choices for "Movies, TV shows or both" (the Library's ?type=). */
export type KindFilter = 'movie' | 'show';
export const KIND_FILTERS: { value: KindFilter; label: string }[] = [
  { value: 'movie', label: 'Movies' },
  { value: 'show', label: 'TV shows' },
];
export const isKindFilter = (v: string | null | undefined): v is KindFilter => v === 'movie' || v === 'show';
export const ofKind = (m: { kind?: MovieKind }, k: KindFilter | undefined): boolean => !k || (k === 'show') === isShow(m);

/**
 * When it came out: a movie's year; a show's years, "2019–2023", or "2021–" while it's still running
 * (no last year), or "2019" when it began and ended the same year. Empty when the year isn't known.
 */
export function yearsText(m: Pick<Movie, 'kind' | 'year' | 'endYear'>): string {
  if (!m.year) return '';
  if (!isShow(m)) return String(m.year);
  if (!m.endYear) return `${m.year}–`;
  return m.endYear > m.year ? `${m.year}–${m.endYear}` : String(m.year);
}

/**
 * A show's size: "3 seasons, 30 episodes", "1 season", "12 episodes"; empty when not known. The
 * episode list's counts (`seasons`, from TVmaze) come first: they're the more recent.
 */
export function sizeText(m: Pick<Movie, 'seasonCount' | 'episodeCount' | 'seasons'>): string {
  const listed = m.seasons?.filter((s) => s.episodes > 0) ?? [];
  const seasons = listed.length || m.seasonCount;
  const episodes = listed.length ? listed.reduce((n, s) => n + s.episodes, 0) : m.episodeCount;
  return [seasons ? plural(seasons, 'season') : '', episodes ? plural(episodes, 'episode') : ''].filter(Boolean).join(', ');
}

/** How far a viewing got: minutes into a movie, or a show's season and episode. */
export interface Progress {
  minutes?: number;
  season?: number;
  episode?: number;
}

export const progressOf = (v: Viewing): Progress => ({
  minutes: v.stoppedAtMinutes ?? undefined,
  season: v.stoppedAtSeason ?? undefined,
  episode: v.stoppedAtEpisode ?? undefined,
});

/**
 * How far, in words: "season 2, episode 5" (or one of them) for a show; "40 min", or "40 of 95 min"
 * given the runtime, for a movie. Undefined when it isn't known.
 */
export function progressWords(p: Progress, show: boolean, runtime?: number): string | undefined {
  if (show) {
    const parts = [p.season ? `season ${p.season}` : '', p.episode ? `episode ${p.episode}` : ''].filter(Boolean);
    return parts.length ? parts.join(', ') : undefined;
  }
  if (p.minutes === undefined) return undefined;
  return `${p.minutes}${runtime ? ` of ${runtime}` : ''} min`;
}

/** How far this viewing of this movie or show got, in words (see progressWords). */
export function progressText(v: Viewing, movie: Movie | undefined, withRuntime = false): string | undefined {
  return progressWords(progressOf(v), isShow(movie), withRuntime ? movie?.runtimeMinutes : undefined);
}

/** "12 movies", "3 TV shows", or both: "12 movies, 3 TV shows". An empty list says which was looked for. */
export function countText(list: { kind?: MovieKind }[], looking?: KindFilter): string {
  const shows = list.filter(isShow).length;
  const movies = list.length - shows;
  if (!shows && !movies && looking === 'show') return plural(0, 'TV show');
  return countWords(movies, shows);
}

/** "12 movies", "3 TV shows", or "12 movies, 3 TV shows", from how many of each ("0 movies" when none). */
export function countWords(movies: number, shows: number): string {
  if (!shows) return plural(movies, 'movie');
  if (!movies) return plural(shows, 'TV show');
  return `${plural(movies, 'movie')}, ${plural(shows, 'TV show')}`;
}
