// Home's sections, with made-up movies.
import { describe, expect, it } from 'vitest';
import { watchedLately } from '../src/lib/home';
import { movie, viewing } from './helpers';

describe('watched in the last 12 months', () => {
  const movies = new Map(
    [movie('a', { title: 'Paper Fox' }), movie('b', { title: 'Lantern Street' }), movie('c', { title: 'Old Harbour' }), movie('gone', { deleted: true })].map(
      (m) => [m.id, m],
    ),
  );
  const movieOf = (id: string) => movies.get(id);
  const now = '2026-12-29';

  it('lists each movie once, on its latest viewing, newest first', () => {
    const got = watchedLately(
      [
        viewing('v1', 'a', { date: '2026-02-01' }),
        viewing('v2', 'a', { date: '2026-11-20' }),
        viewing('v3', 'b', { date: '2026-12-01' }),
        viewing('v4', 'c', { date: '2026-06-15' }),
      ],
      movieOf,
      now,
    );
    expect(got.map((w) => [w.movie.id, w.date])).toEqual([
      ['b', '2026-12-01'],
      ['a', '2026-11-20'],
      ['c', '2026-06-15'],
    ]);
  });

  it('keeps to the last 12 months, up to today', () => {
    const got = watchedLately(
      [
        viewing('v1', 'a', { date: '2025-12-29' }), // exactly a year ago: too old
        viewing('v2', 'b', { date: '2025-12-30' }),
        viewing('v3', 'c', { date: '2026-12-30' }), // a day to come
      ],
      movieOf,
      now,
    );
    expect(got.map((w) => w.movie.id)).toEqual(['b']);
    expect(watchedLately([viewing('v1', 'a', { date: '2026-03-01' })], movieOf, '2027-02-28').map((w) => w.movie.id)).toEqual(['a']);
  });

  it('leaves out viewings not finished, without a day, deleted, or of movies no longer there', () => {
    const got = watchedLately(
      [
        viewing('v1', 'a', { date: '2026-12-01', outcome: 'stopped', stoppedAtMinutes: 30 }),
        viewing('v2', 'a', { date: '2026-12-02', stoppedAtMinutes: 20 }), // stopped, as saved before schema 3
        viewing('v3', 'b', { date: '2026-12-03', outcome: 'watching' }),
        viewing('v4', 'b', {}),
        viewing('v5', 'c', { date: '2026-12-04', deleted: true }),
        viewing('v6', 'gone', { date: '2026-12-05' }),
        viewing('v7', 'nowhere', { date: '2026-12-06' }),
      ],
      movieOf,
      now,
    );
    expect(got).toEqual([]);
  });

  it('puts two on the same day in the order they were logged, latest first', () => {
    const got = watchedLately(
      [viewing('v1', 'a', { date: '2026-12-20', createdAt: '2026-12-20T18:00:00Z' }), viewing('v2', 'b', { date: '2026-12-20', createdAt: '2026-12-20T21:00:00Z' })],
      movieOf,
      now,
    );
    expect(got.map((w) => w.movie.id)).toEqual(['b', 'a']);
  });
});
