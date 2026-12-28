// Changing several movies at once: tags, genres and series, each with an Undo that only takes back
// what the change did.
import { describe, expect, it } from 'vitest';
import { editIds, setSeries, tally } from '../src/lib/bulk';
import type { Movie } from '../src/lib/types';
import { movie } from './helpers';

const byId = (list: Movie[]) => (id: string) => list.find((m) => m.id === id);

describe('tags and genres', () => {
  const a = movie('a', { tagIds: ['t1', 't2'] });
  const b = movie('b', { tagIds: ['t2'] });
  const c = movie('c');

  it('counts how many have each', () => {
    expect([...tally([a, b, c], (m) => m.tagIds)]).toEqual([
      ['t2', 2],
      ['t1', 1],
    ]);
  });

  it('adds to the ones without it and takes off the ones with it, changing no one else', () => {
    const change = editIds([a, b, c], 'tagIds', ['t3'], ['t2']);
    expect(change.records.map((m) => [m.id, m.tagIds])).toEqual([
      ['a', ['t1', 't3']],
      ['b', ['t3']],
      ['c', ['t3']],
    ]);
    // Adding what they all have already changes nothing.
    expect(editIds([a, b], 'tagIds', ['t2'], []).records).toEqual([]);
  });

  it('undoes only what it did, keeping changes made in between', () => {
    const change = editIds([a, b, c], 'tagIds', ['t3'], ['t1']);
    // Meanwhile (another device): b got t4, and c was deleted.
    const now = change.records.map((m) => (m.id === 'b' ? { ...m, tagIds: [...m.tagIds, 't4'] } : m)).filter((m) => m.id !== 'c');
    const undone = change.undo(byId(now));
    expect(undone.map((m) => [m.id, m.tagIds])).toEqual([
      ['a', ['t1', 't2']], // t1 back in its old place
      ['b', ['t2', 't4']],
    ]);
  });

  it('works for genres too', () => {
    const change = editIds([movie('x', { genreIds: ['g-drama'] })], 'genreIds', ['g-comedy'], ['g-drama']);
    expect(change.records[0].genreIds).toEqual(['g-comedy']);
    expect(change.records[0].tagIds).toEqual([]);
  });
});

describe('series', () => {
  const a = movie('a', { collectionId: 's1', collectionNumber: 2 });
  const b = movie('b', { collectionId: 's2', collectionNumber: 1 });
  const c = movie('c');

  it('puts them in a series: a movie already in it keeps its number, the others start without one', () => {
    const change = setSeries([a, b, c], 's1');
    expect(change.records.map((m) => [m.id, m.collectionId, m.collectionNumber])).toEqual([
      ['b', 's1', undefined],
      ['c', 's1', undefined],
    ]);
    expect('collectionNumber' in change.records[0]).toBe(false);
  });

  it('takes them out of their series', () => {
    const change = setSeries([a, b, c], undefined);
    expect(change.records.map((m) => m.id)).toEqual(['a', 'b']);
    expect(change.records.every((m) => !('collectionId' in m) && !('collectionNumber' in m))).toBe(true);
  });

  it('undoes it, but not for a movie moved again since', () => {
    const change = setSeries([a, b, c], 's3');
    const now = change.records.map((m) => (m.id === 'c' ? { ...m, collectionId: 's9' } : m));
    const undone = change.undo(byId(now));
    expect(undone.map((m) => [m.id, m.collectionId, m.collectionNumber])).toEqual([
      ['a', 's1', 2],
      ['b', 's2', 1],
    ]);
  });

  it('puts back “not in a series”', () => {
    const change = setSeries([c], 's1');
    const [back] = change.undo(byId(change.records));
    expect('collectionId' in back).toBe(false);
  });
});
