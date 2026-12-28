// A person's movies in the library: by role, with counts and my average rating. Roles come from
// the movies (directorIds, writerIds, cast), never stored on the person.
import type { Movie, Viewing } from './types';
import { collator } from './util';
import { isFinished } from './viewings';

export type Role = 'director' | 'writer' | 'cast';
export const ROLES: Role[] = ['director', 'writer', 'cast'];
export const ROLE_HEADING: Record<Role, string> = { director: 'Directed', writer: 'Wrote', cast: 'Acted in' };
/** For one film: "Director, writer". */
export const ROLE_WORD: Record<Role, string> = { director: 'director', writer: 'writer', cast: 'actor' };

export interface LibraryCredit {
  movie: Movie;
  /** Who they played, when known. */
  character?: string;
}

const yearOf = (m: Movie) => m.year ?? (m.releaseDate ? Number(m.releaseDate.slice(0, 4)) : undefined);

/** Newest first, then by title; movies without a year go last. */
function byNewest(a: LibraryCredit, b: LibraryCredit): number {
  return (yearOf(b.movie) ?? -1) - (yearOf(a.movie) ?? -1) || collator.compare(a.movie.title, b.movie.title);
}

/** A person's movies in the library, by role, newest first. A movie can be in several roles. */
export function creditsByRole(personId: string, movies: Movie[]): Record<Role, LibraryCredit[]> {
  const out: Record<Role, LibraryCredit[]> = { director: [], writer: [], cast: [] };
  for (const m of movies) {
    if (m.deleted) continue;
    if (m.directorIds?.includes(personId)) out.director.push({ movie: m });
    if (m.writerIds?.includes(personId)) out.writer.push({ movie: m });
    const parts = (m.cast ?? []).filter((c) => c.personId === personId);
    if (parts.length) {
      const characters = [...new Set(parts.map((c) => c.character?.trim()).filter((c): c is string => !!c))];
      out.cast.push({ movie: m, character: characters.join(', ') || undefined });
    }
  }
  for (const r of ROLES) out[r].sort(byNewest);
  return out;
}

export interface PersonStats {
  /** Movies in the library, each once. */
  movies: number;
  /** Of those, watched all the way through at least once. */
  watched: number;
  /** Of those, rated by me. */
  rated: number;
  /** My average rating of them, to one decimal; unset when none is rated. */
  average?: number;
}

export function personStats(credits: Record<Role, LibraryCredit[]>, viewings: Viewing[]): PersonStats {
  const movies = [...new Map(ROLES.flatMap((r) => credits[r]).map((c) => [c.movie.id, c.movie])).values()];
  const ids = new Set(movies.map((m) => m.id));
  const watched = new Set(viewings.filter((v) => !v.deleted && ids.has(v.movieId) && isFinished(v)).map((v) => v.movieId));
  const ratings = movies.map((m) => m.rating).filter((r): r is number => typeof r === 'number' && r > 0);
  const average = ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : undefined;
  return { movies: movies.length, watched: watched.size, rated: ratings.length, average };
}
