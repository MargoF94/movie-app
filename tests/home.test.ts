// Home's sections, with made-up movies.
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOME,
  didntFinish,
  homeLayout,
  isDefaultHome,
  moveSection,
  savedLayout,
  showSection,
  stoppedLine,
  watchlistPicks,
  watchedLately,
} from '../src/lib/home';
import type { Status, Viewing } from '../src/lib/types';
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

describe('the sections I choose', () => {
  const ids = (l: { id: string; hidden?: boolean }[]) => l.map((s) => (s.hidden ? `(${s.id})` : s.id));

  it('start in the planned order, all shown', () => {
    expect(ids(homeLayout(undefined))).toEqual(['pinned', 'watching', 'goal', 'lately', 'stopped', 'watchlist', 'recent', 'library']);
    expect(isDefaultHome(homeLayout(undefined))).toBe(true);
    expect(isDefaultHome(homeLayout([]))).toBe(true);
  });

  it('follow the saved order; ones the app gained since go where they’d be by default', () => {
    // Saved before Didn't finish and the watchlist picks existed, with the goal moved first and Recently added hidden.
    const saved = [{ id: 'goal' }, { id: 'pinned' }, { id: 'watching' }, { id: 'lately' }, { id: 'recent', hidden: true }, { id: 'library' }];
    expect(ids(homeLayout(saved))).toEqual(['goal', 'pinned', 'watching', 'lately', 'stopped', 'watchlist', '(recent)', 'library']);
    // Unknown ids and repeats are left out; nonsense doesn't break Home.
    expect(ids(homeLayout([{ id: 'calendar' }, { id: 'library' }, { id: 'library', hidden: true }]))).toEqual(ids(DEFAULT_HOME));
    expect(ids(homeLayout('nonsense' as never))).toEqual(ids(DEFAULT_HOME));
    expect(ids(homeLayout([null, { id: 3 }] as never))).toEqual(ids(DEFAULT_HOME));
  });

  it('move up and down, and show or hide', () => {
    const l = homeLayout(undefined);
    expect(ids(moveSection(l, 'goal', -1)).slice(0, 3)).toEqual(['pinned', 'goal', 'watching']);
    expect(moveSection(l, 'pinned', -1)).toBe(l);
    expect(moveSection(l, 'library', 1)).toBe(l);
    const hidden = showSection(l, 'watchlist', false);
    expect(ids(hidden)[5]).toBe('(watchlist)');
    expect(isDefaultHome(hidden)).toBe(false);
    expect(isDefaultHome(showSection(hidden, 'watchlist', true))).toBe(true);
  });

  it('save keeping what a newer version of the app added', () => {
    // A newer version added a "calendar" section after Pinned, and a field on Recently added.
    const saved = [{ id: 'pinned' }, { id: 'calendar', hidden: true, size: 2 }, { id: 'watching' }, { id: 'recent', rows: 2 }];
    const next = moveSection(showSection(homeLayout(saved), 'recent', false), 'watching', -1);
    expect(savedLayout(saved, next)).toEqual([
      { id: 'watching' },
      { id: 'pinned' },
      { id: 'calendar', hidden: true, size: 2 },
      { id: 'goal' },
      { id: 'lately' },
      { id: 'stopped' },
      { id: 'watchlist' },
      { id: 'recent', rows: 2, hidden: true },
      { id: 'library' },
    ]);
    // Read back, the layout is the one chosen.
    expect(homeLayout(savedLayout(saved, next))).toEqual(next);
    // Nothing saved before: just the layout.
    expect(savedLayout(undefined, next)).toEqual(next);
  });
});

describe('didn’t finish', () => {
  const movies = [
    movie('a', { title: 'Paper Fox', runtimeMinutes: 108 }),
    movie('b', { title: 'Lantern Street' }),
    movie('c', { title: 'Old Harbour' }),
    movie('d', { title: 'Glass Orchard' }),
  ];
  const viewings: Record<string, Viewing[]> = {
    a: [viewing('a1', 'a', { date: '2026-08-02', outcome: 'stopped', stoppedAtMinutes: 40 })],
    // Stopped, then watched to the end: not in the list.
    b: [viewing('b1', 'b', { date: '2026-03-01', outcome: 'stopped' }), viewing('b2', 'b', { date: '2026-04-01' })],
    c: [viewing('c1', 'c', { outcome: 'stopped', stoppedAtMinutes: 15 })],
    d: [viewing('d1', 'd', { date: '2026-11-20', outcome: 'stopped' })],
  };
  const statuses: Record<string, Status> = { a: 'stopped', b: 'watched', c: 'stopped', d: 'stopped' };

  it('lists movies stopped part way, the most recent first; those without a day last', () => {
    const list = didntFinish(movies, (id) => viewings[id] ?? [], (id) => statuses[id] ?? 'none');
    expect(list.map((x) => x.movie.id)).toEqual(['d', 'a', 'c']);
    expect(list.map((x) => stoppedLine(x.movie, x.viewing))).toEqual(['Stopped Nov 20, 2026', 'Stopped Aug 2, 2026, at 40 of 108 min', 'Stopped at 15 min']);
    expect(stoppedLine(movie('e'), viewing('e1', 'e', { outcome: 'stopped' }))).toBe('Stopped part way');
  });
});

describe('from your watchlist', () => {
  const list = Array.from({ length: 20 }, (_, i) => movie(`w${i}`, { watchlistAt: '2026-05-01T00:00:00.000Z' }));
  const wanted = (m: { watchlistAt?: string }) => !!m.watchlistAt;
  const all = [...list, movie('seen'), movie('gone', { watchlistAt: '2026-05-01T00:00:00.000Z', deleted: true })];

  it('picks six, the same all day, a new set the next day', () => {
    const today = watchlistPicks(all, wanted, '2026-12-29').map((m) => m.id);
    expect(today).toHaveLength(6);
    expect(new Set(today).size).toBe(6);
    expect(today.every((id) => id.startsWith('w'))).toBe(true);
    expect(watchlistPicks([...all].reverse(), wanted, '2026-12-29').map((m) => m.id)).toEqual(today);
    const tomorrow = watchlistPicks(all, wanted, '2026-12-30').map((m) => m.id);
    expect(tomorrow).not.toEqual(today);
    // Over a month, most of the watchlist comes up.
    const seen = new Set<string>();
    for (let d = 1; d <= 30; d++) for (const m of watchlistPicks(all, wanted, `2027-01-${String(d).padStart(2, '0')}`)) seen.add(m.id);
    expect(seen.size).toBeGreaterThanOrEqual(18);
  });

  it('shows the whole of a short watchlist', () => {
    expect(watchlistPicks(list.slice(0, 3), wanted, '2026-12-29').map((m) => m.id).sort()).toEqual(['w0', 'w1', 'w2']);
    expect(watchlistPicks([], wanted, '2026-12-29')).toEqual([]);
  });
});
