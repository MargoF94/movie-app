// A person's movies and TV shows in the library: by role, with counts and my average rating. Roles
// come from the movies and shows (directorIds, creatorIds, writerIds, cast), never stored on the person.
import { isShow } from './shows';
import type { Movie, Person, Viewing } from './types';
import { collator, normalize } from './util';
import { isFinished } from './viewings';

export type Role = 'director' | 'creator' | 'writer' | 'cast';
export const ROLES: Role[] = ['director', 'creator', 'writer', 'cast'];
export const ROLE_HEADING: Record<Role, string> = { director: 'Directed', creator: 'Created', writer: 'Wrote', cast: 'Acted in' };
/** For one film: "Director, writer". */
export const ROLE_WORD: Record<Role, string> = { director: 'director', creator: 'creator', writer: 'writer', cast: 'actor' };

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
  const out: Record<Role, LibraryCredit[]> = { director: [], creator: [], writer: [], cast: [] };
  for (const m of movies) {
    if (m.deleted) continue;
    if (m.directorIds?.includes(personId)) out.director.push({ movie: m });
    if (m.creatorIds?.includes(personId)) out.creator.push({ movie: m });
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
  return { movies: movies.length, watched: watched.size, ...ratingsOf(movies) };
}

/** How many of these movies I rated, and my average rating of them to one decimal. */
export function ratingsOf(movies: Movie[]): { rated: number; average?: number } {
  const ratings = movies.map((m) => m.rating).filter((r): r is number => typeof r === 'number' && r > 0);
  const average = ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : undefined;
  return { rated: ratings.length, average };
}

export interface PersonRow extends PersonStats {
  person: Person;
  /** Their roles in my movies, in the usual order. */
  roles: Role[];
  /** Of their `movies`, how many are TV shows. */
  shows: number;
}

/**
 * Everyone in my movies, with their roles, counts and my average rating: most watched first, then
 * most movies, then by name.
 */
export function peopleIndex(movies: Movie[], watched: Set<string>, people: Map<string, Person>): PersonRow[] {
  const found = new Map<string, { roles: Set<Role>; movies: Map<string, Movie> }>();
  const note = (personId: unknown, role: Role, m: Movie) => {
    if (typeof personId !== 'string') return;
    const f = found.get(personId) ?? { roles: new Set<Role>(), movies: new Map<string, Movie>() };
    f.roles.add(role);
    f.movies.set(m.id, m);
    found.set(personId, f);
  };
  for (const m of movies) {
    if (m.deleted) continue;
    for (const id of m.directorIds ?? []) note(id, 'director', m);
    for (const id of m.creatorIds ?? []) note(id, 'creator', m);
    for (const id of m.writerIds ?? []) note(id, 'writer', m);
    for (const c of m.cast ?? []) note(c?.personId, 'cast', m);
  }
  const rows: PersonRow[] = [];
  for (const [id, f] of found) {
    const person = people.get(id);
    if (!person || person.deleted) continue;
    const list = [...f.movies.values()];
    rows.push({
      person,
      roles: ROLES.filter((r) => f.roles.has(r)),
      movies: list.length,
      shows: list.filter(isShow).length,
      watched: list.filter((m) => watched.has(m.id)).length,
      ...ratingsOf(list),
    });
  }
  return rows.sort((a, b) => b.watched - a.watched || b.movies - a.movies || collator.compare(a.person.name, b.person.name));
}

/** Whether a name, in any script it's known in, has this text in it. */
export function nameMatches(person: Person, query: string): boolean {
  const q = normalize(query);
  return !q || [person.name, ...(person.altNames ?? [])].some((n) => typeof n === 'string' && normalize(n).includes(q));
}
