// Changing several movies at once (the Library's Select): tags, genres, series and lists. As in Reading
// Log, each change comes with its undo, which only takes back what the change did, so edits made
// in between (on another device, or to other fields) are kept.
import type { Movie } from './types';
import { plural } from './util';

/** What the Library's Select can change together (lists: lists.ts editLists). */
export type BulkKind = 'tags' | 'genres' | 'series' | 'lists';

/** The fields that hold a list of ids. */
export type IdField = 'genreIds' | 'tagIds';

/** A change to some records, and how to take it back. */
export interface Change<T> {
  /** The records that change, as they are after it. */
  records: T[];
  /** What to save to take it back, given how each record is by then. */
  undo: (now: (id: string) => T | undefined) => T[];
}

const present = <T>(x: T | undefined): x is T => x !== undefined;

/** How many of the movies have each value, most common first (ties keep their first-seen order). */
export function tally(movies: Movie[], values: (m: Movie) => string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const m of movies) for (const v of new Set(values(m))) counts.set(v, (counts.get(v) ?? 0) + 1);
  return new Map([...counts].sort((a, b) => b[1] - a[1]));
}

/**
 * Adds some ids to each movie that doesn't have them, and takes others off each movie that has
 * them. Undo takes off what was added and puts back what was removed, in its old place.
 */
export function editIds(movies: Movie[], field: IdField, add: string[], remove: string[]): Change<Movie> {
  const done = new Map<string, { added: string[]; removed: [string, number][] }>();
  const records: Movie[] = [];
  for (const m of movies) {
    const before = m[field] ?? [];
    const removed = remove.filter((id) => before.includes(id)).map((id): [string, number] => [id, before.indexOf(id)]);
    const kept = before.filter((id) => !remove.includes(id));
    const added = add.filter((id) => !kept.includes(id) && !remove.includes(id));
    if (!added.length && !removed.length) continue;
    done.set(m.id, { added, removed });
    records.push({ ...m, [field]: [...kept, ...added] });
  }
  return {
    records,
    undo: (now) =>
      [...done]
        .map(([id, { added, removed }]) => {
          const m = now(id);
          if (!m) return undefined;
          const values = (m[field] ?? []).filter((v) => !added.includes(v));
          for (const [v, index] of removed.sort((a, b) => a[1] - b[1])) {
            if (!values.includes(v)) values.splice(Math.min(index, values.length), 0, v);
          }
          const same = values.length === (m[field] ?? []).length && values.every((v, i) => v === m[field][i]);
          return same ? undefined : { ...m, [field]: values };
        })
        .filter(present),
  };
}

/**
 * Puts each movie in a series (or takes it out of its series, with `undefined`). A movie moving
 * to another series loses its number there; one already in it keeps it.
 */
export function setSeries(movies: Movie[], collectionId: string | undefined): Change<Movie> {
  const was = new Map<string, Pick<Movie, 'collectionId' | 'collectionNumber'>>();
  const records = movies
    .filter((m) => m.collectionId !== collectionId)
    .map((m) => {
      was.set(m.id, { collectionId: m.collectionId, collectionNumber: m.collectionNumber });
      const next: Movie = { ...m, collectionId };
      delete next.collectionNumber;
      if (collectionId === undefined) delete next.collectionId;
      return next;
    });
  return {
    records,
    undo: (now) =>
      [...was]
        .map(([id, old]) => {
          const m = now(id);
          // Only if it's still where this change put it.
          if (!m || m.collectionId !== collectionId) return undefined;
          const back: Movie = { ...m, ...old };
          if (old.collectionId === undefined) delete back.collectionId;
          if (old.collectionNumber === undefined) delete back.collectionNumber;
          return back;
        })
        .filter(present),
  };
}

/** "3 movies", for messages. */
export const moviesLabel = (n: number) => plural(n, 'movie');
