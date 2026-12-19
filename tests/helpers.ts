// Small builders for made-up records in tests.
import type { Movie, NamedRecord, Viewing } from '../src/lib/types';

export const T0 = '2026-01-01T00:00:00.000Z';

export const named = (id: string, name: string, updatedAt = T0, extra: Partial<NamedRecord> = {}): NamedRecord => ({
  id,
  name,
  createdAt: T0,
  updatedAt,
  ...extra,
});

export const movie = (id: string, fields: Partial<Movie> = {}): Movie => ({
  id,
  createdAt: T0,
  updatedAt: T0,
  title: id,
  directorIds: [],
  writerIds: [],
  cast: [],
  genreIds: [],
  tagIds: [],
  countries: [],
  languages: [],
  ...fields,
});

export const viewing = (id: string, movieId: string, fields: Partial<Viewing> = {}): Viewing => ({
  id,
  createdAt: T0,
  updatedAt: T0,
  movieId,
  ...fields,
});
