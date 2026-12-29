// My lists: their movies in order, each with an optional note. As in bulk.ts, a change that adds or
// takes off movies comes with an undo that only takes back what it did, so a move, a note or a
// change from another device made in between is kept. Pure: the store saves what these return.
import type { Change } from './bulk';
import type { ListEntry, MovieList } from './types';
import { newId, nowIso } from './util';

const present = <T>(x: T | undefined): x is T => x !== undefined;

/** A list name as it's saved: trimmed, single spaces. */
export const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ');

/** A new list (not saved yet), with these movies in this order. */
export function newList(name: string, fields: { description?: string; ranked?: boolean } = {}, movieIds: string[] = []): MovieList {
  const now = nowIso();
  const list: MovieList = { id: newId(), createdAt: now, updatedAt: now, name: cleanName(name), entries: [...new Set(movieIds)].map((movieId) => ({ movieId })) };
  const description = fields.description?.trim();
  if (description) list.description = description;
  if (fields.ranked) list.ranked = true;
  return list;
}

/**
 * The entries to show: movies still in the library, each once. Entries of deleted movies stay in
 * the list (undoing the deletion puts them back in place); a backup file could hold anything.
 */
export function shownEntries(list: MovieList, inLibrary: (movieId: string) => boolean): ListEntry[] {
  const seen = new Set<string>();
  const out: ListEntry[] = [];
  for (const e of list.entries) {
    if (typeof e?.movieId !== 'string' || seen.has(e.movieId) || !inLibrary(e.movieId)) continue;
    seen.add(e.movieId);
    out.push(e);
  }
  return out;
}

/** Whether a movie is on a list. */
export const hasMovie = (list: MovieList, movieId: string) => list.entries.some((e) => e?.movieId === movieId);

export interface ListEdit {
  list: MovieList;
  /** Movies to add at the end (those not on it already). */
  add?: string[];
  /** Movies to take off. */
  remove?: string[];
}

/**
 * Adds movies to the end of lists and takes others off. Undo takes off what was added and puts
 * back what was taken off, with its note, in its old place.
 */
export function editLists(edits: ListEdit[]): Change<MovieList> {
  const done = new Map<string, { added: string[]; removed: [ListEntry, number][] }>();
  const records: MovieList[] = [];
  for (const { list, add = [], remove = [] } of edits) {
    const removed: [ListEntry, number][] = [];
    list.entries.forEach((e, i) => {
      if (remove.includes(e.movieId)) removed.push([e, i]);
    });
    const kept = list.entries.filter((e) => !remove.includes(e.movieId));
    const have = new Set(kept.map((e) => e.movieId));
    const added = [...new Set(add)].filter((id) => !have.has(id) && !remove.includes(id));
    if (!added.length && !removed.length) continue;
    done.set(list.id, { added, removed });
    records.push({ ...list, entries: [...kept, ...added.map((movieId) => ({ movieId }))] });
  }
  return {
    records,
    undo: (now) =>
      [...done]
        .map(([id, { added, removed }]) => {
          const list = now(id);
          if (!list || list.deleted) return undefined;
          const entries = list.entries.filter((e) => !added.includes(e.movieId));
          for (const [entry, index] of removed) {
            if (!entries.some((e) => e.movieId === entry.movieId)) entries.splice(Math.min(index, entries.length), 0, entry);
          }
          const same = entries.length === list.entries.length && entries.every((e, i) => e === list.entries[i]);
          return same ? undefined : { ...list, entries };
        })
        .filter(present),
  };
}

/**
 * Puts the shown movies in a new order (`order`: their ids, each once). Entries not shown (movies
 * deleted from the library) keep their places.
 */
export function arrange(list: MovieList, order: string[]): MovieList {
  const first = new Map<string, ListEntry>();
  for (const e of list.entries) if (!first.has(e.movieId)) first.set(e.movieId, e);
  const queue = [...new Set(order)].map((id) => first.get(id)).filter(present);
  const moving = new Set(queue);
  let k = 0;
  return { ...list, entries: list.entries.map((e) => (moving.has(e) ? queue[k++] : e)) };
}

/** The shown order with one movie moved `step` places (−1 up, +1 down); undefined at either end. */
export function moved(order: string[], movieId: string, step: number): string[] | undefined {
  const from = order.indexOf(movieId);
  const to = from + step;
  if (from < 0 || to < 0 || to >= order.length) return undefined;
  const next = [...order];
  next.splice(from, 1);
  next.splice(to, 0, movieId);
  return next;
}

/** Sets a movie's note on a list; an empty one is taken away. */
export function setNote(list: MovieList, movieId: string, note: string): MovieList {
  const text = note.trim();
  let done = false;
  const entries = list.entries.map((e) => {
    if (done || e.movieId !== movieId) return e;
    done = true;
    const next: ListEntry = { ...e, note: text };
    if (!text) delete next.note;
    return next;
  });
  return { ...list, entries };
}
