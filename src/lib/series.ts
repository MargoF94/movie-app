// A series (franchise) as far as it's in the library: its movies in order, and a movie's
// neighbours, for "Previous" and "Next" on the movie page.
import type { Movie, MovieCollection } from './types';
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

export interface SeriesRow {
  collection: MovieCollection;
  /** Its movies in the library, in order. */
  movies: Movie[];
  /** How many those are. */
  have: number;
  /** Of those, watched all the way through. */
  watched: number;
  /** How many there are in all, when known (and not fewer than I have). */
  total?: number;
}

/** Every series with movies in the library, A to Z. */
export function seriesIndex(movies: Movie[], collections: Iterable<MovieCollection>, watched: Set<string>): SeriesRow[] {
  const groups = new Map<string, Movie[]>();
  for (const m of movies) {
    if (m.deleted || !m.collectionId) continue;
    groups.set(m.collectionId, [...(groups.get(m.collectionId) ?? []), m]);
  }
  const rows: SeriesRow[] = [];
  for (const c of collections) {
    const list = groups.get(c.id);
    if (c.deleted || !list?.length) continue;
    const total = typeof c.totalCount === 'number' && c.totalCount >= list.length ? c.totalCount : undefined;
    rows.push({ collection: c, movies: seriesMovies(list, c.id), have: list.length, watched: list.filter((m) => watched.has(m.id)).length, total });
  }
  return rows.sort((a, b) => collator.compare(a.collection.name, b.collection.name));
}
