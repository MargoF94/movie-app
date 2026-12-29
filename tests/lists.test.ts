import { describe, expect, it } from 'vitest';
import { arrange, cleanName, editLists, hasMovie, moved, newList, setNote, shownEntries } from '../src/lib/lists';
import type { MovieList } from '../src/lib/types';
import { T0 } from './helpers';

const list = (id: string, movieIds: string[], fields: Partial<MovieList> = {}): MovieList => ({
  id,
  createdAt: T0,
  updatedAt: T0,
  name: id,
  entries: movieIds.map((movieId) => ({ movieId })),
  ...fields,
});
const ids = (l: MovieList | undefined) => l?.entries.map((e) => e.movieId);
/** Looks lists up by id among these (as the store does for an undo). */
const lookup = (...lists: MovieList[]) => (id: string) => lists.find((l) => l.id === id);

describe('newList', () => {
  it('cleans the name, keeps a description and ranking only when given, and adds movies once', () => {
    const l = newList('  Best   of 2026 ', { description: '  ', ranked: false }, ['a', 'b', 'a']);
    expect(l.name).toBe('Best of 2026');
    expect(l).not.toHaveProperty('description');
    expect(l).not.toHaveProperty('ranked');
    expect(ids(l)).toEqual(['a', 'b']);
    expect(l.id).toBeTruthy();
    const r = newList('Top', { description: ' Mine ', ranked: true });
    expect(r.description).toBe('Mine');
    expect(r.ranked).toBe(true);
    expect(cleanName(' a  b ')).toBe('a b');
  });
});

describe('shownEntries', () => {
  it('shows movies still in the library, each once, and skips broken entries', () => {
    const l = list('l', ['a', 'gone', 'b', 'a']);
    l.entries.push({} as never);
    const inLibrary = (id: string) => id !== 'gone';
    expect(shownEntries(l, inLibrary).map((e) => e.movieId)).toEqual(['a', 'b']);
    expect(hasMovie(l, 'gone')).toBe(true);
    expect(hasMovie(l, 'c')).toBe(false);
  });
});

describe('editLists', () => {
  it('adds movies at the end, once, and takes others off', () => {
    const one = list('one', ['a', 'b']);
    const two = list('two', ['c']);
    const change = editLists([
      { list: one, add: ['c', 'a', 'c'], remove: ['b'] },
      { list: two, add: ['c'] }, // already there: no change
    ]);
    expect(change.records.map((l) => l.id)).toEqual(['one']);
    expect(ids(change.records[0])).toEqual(['a', 'c']);
  });

  it('undoes only what it did, keeping changes made since', () => {
    const before = list('l', ['a', 'b', 'c', 'd']);
    before.entries[1].note = 'see in a cinema';
    const change = editLists([{ list: before, add: ['e'], remove: ['b'] }]);
    const after = change.records[0];
    expect(ids(after)).toEqual(['a', 'c', 'd', 'e']);
    // Meanwhile: "d" moved to the top, and "c" taken off by another change.
    const since = arrange(after, ['d', 'a', 'e']);
    const later = { ...since, entries: since.entries.filter((e) => e.movieId !== 'c') };
    const [undone] = change.undo(lookup(later));
    expect(ids(undone)).toEqual(['d', 'b', 'a']);
    expect(undone.entries[1].note).toBe('see in a cinema');
  });

  it('has nothing to undo when it was already undone, or the list was deleted', () => {
    const before = list('l', ['a']);
    const change = editLists([{ list: before, add: ['b'] }]);
    expect(change.undo(lookup(before))).toEqual([]);
    expect(change.undo(lookup({ ...change.records[0], deleted: true }))).toEqual([]);
    expect(change.undo(() => undefined)).toEqual([]);
  });
});

describe('ordering', () => {
  it('moves a movie up or down, not past either end', () => {
    expect(moved(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(moved(['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c']);
    expect(moved(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a']);
    expect(moved(['a', 'b', 'c'], 'a', -1)).toBeUndefined();
    expect(moved(['a', 'b', 'c'], 'c', 1)).toBeUndefined();
    expect(moved(['a', 'b', 'c'], 'x', 1)).toBeUndefined();
  });

  it('reorders the shown movies; a deleted movie keeps its place, with its note', () => {
    const l = list('l', ['a', 'gone', 'b', 'c']);
    l.entries[0].note = 'first';
    const next = arrange(l, ['c', 'a', 'b']);
    expect(ids(next)).toEqual(['c', 'gone', 'a', 'b']);
    expect(next.entries[2].note).toBe('first');
    expect(ids(l)).toEqual(['a', 'gone', 'b', 'c']); // the list given is left as it was
  });

  it('keeps a repeated entry where it is', () => {
    const l = list('l', ['a', 'b', 'a']);
    expect(ids(arrange(l, ['b', 'a']))).toEqual(['b', 'a', 'a']);
  });
});

describe('setNote', () => {
  it('sets, changes and takes away a note, keeping other fields', () => {
    const l = list('l', ['a', 'b']);
    (l.entries[1] as unknown as Record<string, unknown>).fromNewerApp = 1;
    const noted = setNote(l, 'b', '  A rewatch every winter ');
    expect(noted.entries[1]).toEqual({ movieId: 'b', note: 'A rewatch every winter', fromNewerApp: 1 });
    const cleared = setNote(noted, 'b', '   ');
    expect(cleared.entries[1]).toEqual({ movieId: 'b', fromNewerApp: 1 });
    expect(l.entries[1]).not.toHaveProperty('note');
  });
});
