// What's worked out from viewings rather than stored: a movie's status, which viewings are
// rewatches, and how many minutes were watched. Changing a status (transition) works out which
// viewings to add, change or remove, as Reading Log does with its read-throughs.
import type { Movie, Status, Viewing, ViewingOutcome } from './types';
import { newId } from './util';

/** Started and not finished yet. */
export const isWatching = (v: Viewing): boolean => v.outcome === 'watching';

/** Stopped part way for good. Before schema 3, a stopped viewing only had stoppedAtMinutes. */
export const isStopped = (v: Viewing): boolean =>
  v.outcome === 'stopped' || (!v.outcome && v.stoppedAtMinutes !== undefined && v.stoppedAtMinutes !== null);

export const isFinished = (v: Viewing): boolean => !isWatching(v) && !isStopped(v);

/**
 * A movie's status, following the latest thing that happened to it, as in Reading Log:
 * - Currently watching while a viewing is in progress (a rewatch too);
 * - Want to watch while it's on the watchlist, if it went there after the last viewing was
 *   logged (a watched movie can go back on it, to watch again; an older watchlist mark from
 *   another device doesn't hide a viewing logged since);
 * - otherwise from the latest viewing: Watched if I finished it, Didn't finish if I stopped
 *   part way (a rewatch I gave up on too; the earlier viewing still counts as watched);
 * - none of these for a movie added without a status.
 */
export function movieStatus(movie: Pick<Movie, 'watchlistAt'>, viewings: Viewing[]): Status {
  const live = sortViewings(viewings.filter((v) => !v.deleted));
  if (live.some(isWatching)) return 'watching';
  const lastLogged = live.reduce((latest, v) => (v.createdAt > latest ? v.createdAt : latest), '');
  if (movie.watchlistAt && movie.watchlistAt > lastLogged) return 'want';
  const last = live.at(-1);
  if (!last) return 'none';
  return isStopped(last) ? 'stopped' : 'watched';
}

/**
 * Oldest first. Viewings without a date count as the earliest (old ones logged later);
 * ties keep the order they were logged in.
 */
export function sortViewings(viewings: Viewing[]): Viewing[] {
  return [...viewings].sort(
    (a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

/** The viewing in progress, if there is one (the latest, should another device have started one too). */
export function activeViewing(viewings: Viewing[]): Viewing | undefined {
  return sortViewings(viewings.filter((v) => !v.deleted && isWatching(v))).at(-1);
}

/** Ids of the viewings that are rewatches: a finished viewing of the same movie came before. */
export function rewatchIds(viewings: Viewing[]): Set<string> {
  const out = new Set<string>();
  const seen = new Set<string>();
  for (const v of sortViewings(viewings.filter((x) => !x.deleted))) {
    if (seen.has(v.movieId)) out.add(v.id);
    if (isFinished(v)) seen.add(v.movieId);
  }
  return out;
}

/**
 * Minutes watched in a viewing: the runtime, or only as far as I got when stopped or still
 * watching (nothing when that isn't known).
 */
export function minutesWatched(v: Viewing, movie: Movie | undefined): number {
  const runtime = movie?.runtimeMinutes ?? 0;
  if (isFinished(v)) return runtime;
  const got = v.stoppedAtMinutes ?? 0;
  return Math.max(0, Math.min(got, runtime || got));
}

// ---- changing a status ---------------------------------------------------------

export interface StatusChange {
  /** The movie with its watchlist mark changed, when it changes. */
  movie?: Movie;
  upsert: Viewing[];
  remove: Viewing[];
}

export interface StatusDetails {
  /** The day (YYYY-MM-DD) it was watched, started or stopped; unset: don't remember. */
  date?: string;
  /** How far I got, for Didn't finish. */
  minutes?: number;
}

/**
 * What changes to reach `target`:
 * - Want to watch: on the watchlist; a viewing in progress is dropped (earlier ones stay, so a
 *   watched movie can wait there to be watched again);
 * - Currently watching: starts a viewing (a rewatch when watched before);
 * - Watched: finishes the viewing in progress, or logs a finished one (again, when watched before);
 * - Didn't finish: stops the viewing in progress, or logs a stopped one;
 * - none: off the watchlist, or the viewing in progress dropped. Finished and stopped viewings
 *   are only ever removed one by one, from the movie's page.
 * Watching, Watched and Didn't finish take the movie off the watchlist.
 */
export function transition(movie: Movie, viewings: Viewing[], target: Status, details: StatusDetails, now: string): StatusChange {
  const status = movieStatus(movie, viewings);
  const active = activeViewing(viewings);
  const offWatchlist = (): Movie | undefined => {
    if (!movie.watchlistAt) return undefined;
    const { watchlistAt: _, ...rest } = movie;
    return rest;
  };
  const create = (outcome?: ViewingOutcome, extra: Partial<Viewing> = {}): Viewing =>
    tidy({ id: newId(), createdAt: now, updatedAt: now, movieId: movie.id, date: details.date, outcome, ...extra });

  switch (target) {
    case 'want':
      if (status === 'want') return none();
      return { movie: { ...movie, watchlistAt: now }, upsert: [], remove: active ? [active] : [] };
    case 'watching':
      if (active) return none();
      return { movie: offWatchlist(), upsert: [create('watching')], remove: [] };
    case 'watched': {
      if (!active) return { movie: offWatchlist(), upsert: [create()], remove: [] };
      const { outcome: _o, stoppedAtMinutes: _m, ...rest } = active;
      return { movie: offWatchlist(), upsert: [tidy({ ...rest, date: details.date, updatedAt: now })], remove: [] };
    }
    case 'stopped': {
      const minutes = details.minutes ?? active?.stoppedAtMinutes;
      if (!active) return { movie: offWatchlist(), upsert: [create('stopped', { stoppedAtMinutes: minutes })], remove: [] };
      return {
        movie: offWatchlist(),
        upsert: [tidy({ ...active, outcome: 'stopped', date: details.date, stoppedAtMinutes: minutes, updatedAt: now })],
        remove: [],
      };
    }
    case 'none':
      if (status === 'want') return { movie: offWatchlist(), upsert: [], remove: [] };
      if (status === 'watching' && active) return { upsert: [], remove: [active] };
      return none();
  }
}

function none(): StatusChange {
  return { upsert: [], remove: [] };
}

/** Without empty fields, so library.json stays tidy. */
function tidy(v: Viewing): Viewing {
  const out: Record<string, unknown> = { ...v };
  for (const [k, value] of Object.entries(out)) if (value === undefined || value === '') delete out[k];
  return out as unknown as Viewing;
}
