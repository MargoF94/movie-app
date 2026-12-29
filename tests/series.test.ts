import { describe, expect, it } from 'vitest';
import { placeInSeries, seriesMovies } from '../src/lib/series';
import { movie } from './helpers';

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
