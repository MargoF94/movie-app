// What's worked out from viewings rather than stored: a movie's status, which viewings are
// rewatches, and how many minutes were watched.
import type { Movie, Viewing } from './types';

/** Watched once a viewing was finished; Stopped if every viewing was stopped part way. */
export type WatchStatus = 'watched' | 'stopped' | 'unwatched';

export const isStopped = (v: Viewing): boolean => v.stoppedAtMinutes !== undefined && v.stoppedAtMinutes !== null;

export function watchStatus(viewings: Viewing[]): WatchStatus {
  const live = viewings.filter((v) => !v.deleted);
  if (live.some((v) => !isStopped(v))) return 'watched';
  return live.length ? 'stopped' : 'unwatched';
}

export const onWatchlist = (movie: Movie): boolean => !!movie.watchlistAt;

/**
 * Oldest first. Viewings without a date count as the earliest (old ones logged later);
 * ties keep the order they were logged in.
 */
export function sortViewings(viewings: Viewing[]): Viewing[] {
  return [...viewings].sort(
    (a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

/** Ids of the viewings that are rewatches: a finished viewing of the same movie came before. */
export function rewatchIds(viewings: Viewing[]): Set<string> {
  const out = new Set<string>();
  const seen = new Set<string>();
  for (const v of sortViewings(viewings.filter((x) => !x.deleted))) {
    if (seen.has(v.movieId)) out.add(v.id);
    if (!isStopped(v)) seen.add(v.movieId);
  }
  return out;
}

/** Minutes watched in a viewing: the runtime, or only as far as I got when stopped. */
export function minutesWatched(v: Viewing, movie: Movie | undefined): number {
  const runtime = movie?.runtimeMinutes ?? 0;
  if (isStopped(v)) return Math.max(0, Math.min(v.stoppedAtMinutes!, runtime || v.stoppedAtMinutes!));
  return runtime;
}
