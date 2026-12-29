// Home's sections, worked out from the library. Pure, so they can be tested without a screen.
import { isDay, shiftMonth } from './diary';
import type { Movie, Viewing } from './types';
import { isFinished } from './viewings';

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
