// A series (franchise) as far as it's in the library: its movies in order, and a movie's
// neighbours, for "Previous" and "Next" on the movie page.
import type { Movie } from './types';
import { collator } from './util';

/** Missing values last; otherwise smaller first. */
const byOptional = (a: number | undefined, b: number | undefined) =>
  a === undefined ? (b === undefined ? 0 : 1) : b === undefined ? -1 : a - b;
const byOptionalText = (a: string | undefined, b: string | undefined) =>
  a === undefined ? (b === undefined ? 0 : 1) : b === undefined ? -1 : a.localeCompare(b);

const yearOf = (m: Movie) => m.year ?? (m.releaseDate ? Number(m.releaseDate.slice(0, 4)) || undefined : undefined);

/**
 * The library's movies in a series, in order: by their part numbers when every one has a number,
 * otherwise by when they came out (a part number alone can't place the ones without).
 */
export function seriesMovies(movies: Movie[], collectionId: string): Movie[] {
  const list = movies.filter((m) => !m.deleted && m.collectionId === collectionId);
  const numbered = list.every((m) => m.collectionNumber !== undefined);
  return list.sort(
    (a, b) =>
      (numbered ? a.collectionNumber! - b.collectionNumber! : 0) ||
      byOptional(yearOf(a), yearOf(b)) ||
      byOptionalText(a.releaseDate, b.releaseDate) ||
      byOptional(a.collectionNumber, b.collectionNumber) ||
      collator.compare(a.title, b.title) ||
      a.id.localeCompare(b.id),
  );
}

export interface SeriesPlace {
  /** The series' movies in the library, in order. */
  movies: Movie[];
  /** Where this movie is among them (0 for the first). */
  index: number;
  previous?: Movie;
  next?: Movie;
}

/** Where a movie stands in its series, among the library's movies; undefined when it isn't in one. */
export function placeInSeries(movies: Movie[], movie: Movie): SeriesPlace | undefined {
  if (!movie.collectionId) return undefined;
  const list = seriesMovies(movies, movie.collectionId);
  const index = list.findIndex((m) => m.id === movie.id);
  if (index < 0) return undefined;
  return { movies: list, index, previous: list[index - 1], next: list[index + 1] };
}
