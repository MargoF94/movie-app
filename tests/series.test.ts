import { describe, expect, it } from 'vitest';
import { placeInSeries, seriesIndex, seriesMovies } from '../src/lib/series';
import type { MovieCollection } from '../src/lib/types';
import { movie, T0 } from './helpers';

const ids = (ms: { id: string }[]) => ms.map((m) => m.id);

describe('seriesMovies', () => {
  it('orders by part numbers when every movie has one', () => {
    const ms = [
      movie('second', { collectionId: 'c', collectionNumber: 2, year: 1999 }),
      movie('prequel', { collectionId: 'c', collectionNumber: 0, year: 2010 }), // made later
      movie('first', { collectionId: 'c', collectionNumber: 1, year: 1995 }),
    ];
    expect(ids(seriesMovies(ms, 'c'))).toEqual(['prequel', 'first', 'second']);
  });

  it('orders by when they came out when some have no number, undated last', () => {
    const ms = [
      movie('later', { collectionId: 'c', year: 2004, collectionNumber: 3 }),
      movie('undated', { collectionId: 'c' }),
      movie('first', { collectionId: 'c', year: 1999 }),
      movie('late-2001', { collectionId: 'c', year: 2001, releaseDate: '2001-11-20' }),
      movie('early-2001', { collectionId: 'c', year: 2001, releaseDate: '2001-05-01' }),
      movie('from-date', { collectionId: 'c', releaseDate: '2002-03-01' }),
    ];
    expect(ids(seriesMovies(ms, 'c'))).toEqual(['first', 'early-2001', 'late-2001', 'from-date', 'later', 'undated']);
  });

  it('leaves out deleted movies, other series and movies in none', () => {
    const ms = [
      movie('a', { collectionId: 'c', year: 2001 }),
      movie('gone', { collectionId: 'c', year: 2002, deleted: true }),
      movie('other', { collectionId: 'd', year: 2003 }),
      movie('none', { year: 2004 }),
    ];
    expect(ids(seriesMovies(ms, 'c'))).toEqual(['a']);
  });
});

describe('placeInSeries', () => {
  const ms = [3, 1, 2].map((n) => movie(`part${n}`, { collectionId: 'c', collectionNumber: n }));

  it('finds the previous and next movies', () => {
    const middle = placeInSeries(ms, ms[2])!;
    expect(ids(middle.movies)).toEqual(['part1', 'part2', 'part3']);
    expect(middle.index).toBe(1);
    expect(middle.previous?.id).toBe('part1');
    expect(middle.next?.id).toBe('part3');
    expect(placeInSeries(ms, ms[1])!.previous).toBeUndefined();
    expect(placeInSeries(ms, ms[0])!.next).toBeUndefined();
  });

  it('gives nothing for a movie outside a series, or one that was deleted', () => {
    expect(placeInSeries(ms, movie('solo'))).toBeUndefined();
    expect(placeInSeries(ms, movie('gone', { collectionId: 'c', deleted: true }))).toBeUndefined();
  });
});

describe('seriesIndex', () => {
  const series = (id: string, name: string, extra: Partial<MovieCollection> = {}): MovieCollection => ({ id, name, createdAt: T0, updatedAt: T0, ...extra });
  it('lists series with movies in the library, A to Z, with counts and the total when it makes sense', () => {
    const rows = seriesIndex(
      [
        movie('a1', { collectionId: 'a' }),
        movie('a2', { collectionId: 'a' }),
        movie('b1', { collectionId: 'b' }),
        movie('gone', { collectionId: 'c', deleted: true }),
        movie('loose'),
      ],
      [series('b', 'Before trilogy', { totalCount: 3 }), series('a', 'Orbit Cycle', { totalCount: 1 }), series('c', 'Empty'), series('d', 'Deleted', { deleted: true })],
      new Set(['a1', 'b1']),
    );
    expect(rows.map((r) => [r.collection.id, r.have, r.watched, r.total])).toEqual([
      ['b', 1, 1, 3],
      ['a', 2, 1, undefined], // "1 in all" can't be right with 2 in the library
    ]);
    expect(rows[1].movies.map((m) => m.id)).toEqual(['a1', 'a2']);
  });
});
