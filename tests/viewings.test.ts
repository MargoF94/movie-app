import { describe, expect, it } from 'vitest';
import type { Movie, Viewing } from '../src/lib/types';
import { activeViewing, minutesWatched, movieStatus, rewatchIds, sortViewings, transition } from '../src/lib/viewings';
import { movie, T0, viewing } from './helpers';

const LATER = '2026-06-01T10:00:00.000Z';
const NOW = '2026-12-22T10:00:00.000Z';

describe('status from viewings and the watchlist', () => {
  const m = movie('m');

  it('is Watched or Didn’t finish from the latest viewing', () => {
    expect(movieStatus(m, [])).toBe('none');
    expect(movieStatus(m, [viewing('a', 'm', { date: '2015-03-01' }), viewing('b', 'm', { date: '2026-12-01', outcome: 'stopped' })])).toBe('stopped');
    expect(movieStatus(m, [viewing('a', 'm', { date: '2026-12-01', outcome: 'stopped' }), viewing('b', 'm', { date: '2026-12-02' })])).toBe('watched');
    // Viewings without a date are older than dated ones.
    expect(movieStatus(m, [viewing('a', 'm', { date: '2026-12-01' }), viewing('b', 'm', { createdAt: LATER, outcome: 'stopped' })])).toBe('watched');
    expect(movieStatus(m, [viewing('a', 'm', { stoppedAtMinutes: 30 })])).toBe('stopped');
    expect(movieStatus(m, [viewing('a', 'm', { outcome: 'stopped' })])).toBe('stopped');
    expect(movieStatus(m, [viewing('a', 'm', { stoppedAtMinutes: 30 }), viewing('b', 'm')])).toBe('watched');
    expect(movieStatus(m, [viewing('a', 'm', { deleted: true })])).toBe('none');
    expect(movieStatus(m, [viewing('a', 'm', { stoppedAtMinutes: 0 })])).toBe('stopped');
  });

  it('is Currently watching while a viewing is in progress, even when watched before', () => {
    expect(movieStatus(m, [viewing('a', 'm', { outcome: 'watching', stoppedAtMinutes: 40 })])).toBe('watching');
    expect(movieStatus(m, [viewing('a', 'm'), viewing('b', 'm', { outcome: 'watching' })])).toBe('watching');
    expect(movieStatus({ watchlistAt: NOW }, [viewing('b', 'm', { outcome: 'watching' })])).toBe('watching');
  });

  it('is Want to watch when it went on the watchlist after the last viewing was logged', () => {
    expect(movieStatus({ watchlistAt: T0 }, [])).toBe('want');
    // Watched, then put back on the watchlist to watch again.
    expect(movieStatus({ watchlistAt: LATER }, [viewing('a', 'm')])).toBe('want');
    // A watchlist mark from before (another device's old copy) doesn't hide a viewing logged since.
    expect(movieStatus({ watchlistAt: T0 }, [viewing('a', 'm', { createdAt: LATER })])).toBe('watched');
  });
});

describe('changing a status', () => {
  const ids = (vs: Viewing[]) => vs.map((v) => v.id);
  const plain = (fields: Partial<Movie> = {}) => movie('m', fields);

  it('puts a movie on the watchlist, and takes it off', () => {
    const on = transition(plain(), [], 'want', {}, NOW);
    expect(on).toEqual({ movie: { ...plain(), watchlistAt: NOW }, upsert: [], remove: [] });
    expect(transition(plain({ watchlistAt: T0 }), [], 'want', {}, NOW)).toEqual({ upsert: [], remove: [] });
    const off = transition(plain({ watchlistAt: T0 }), [], 'none', {}, NOW);
    expect(off.movie).toEqual(plain());
    expect(off.movie).not.toHaveProperty('watchlistAt');
  });

  it('starts watching: a viewing in progress, dated, and off the watchlist', () => {
    const c = transition(plain({ watchlistAt: T0 }), [], 'watching', { date: '2026-12-22' }, NOW);
    expect(c.movie).not.toHaveProperty('watchlistAt');
    expect(c.upsert).toHaveLength(1);
    expect(c.upsert[0]).toMatchObject({ movieId: 'm', date: '2026-12-22', outcome: 'watching', createdAt: NOW });
    // Already watching: nothing to do.
    expect(transition(plain(), [viewing('a', 'm', { outcome: 'watching' })], 'watching', {}, NOW)).toEqual({ upsert: [], remove: [] });
  });

  it('finishes the viewing in progress, on the day given or with no date', () => {
    const active = viewing('a', 'm', { outcome: 'watching', date: '2026-12-20', stoppedAtMinutes: 40, note: 'Part one' });
    const c = transition(plain(), [active], 'watched', { date: '2026-12-22' }, NOW);
    expect(c.upsert).toEqual([{ id: 'a', movieId: 'm', createdAt: T0, updatedAt: NOW, date: '2026-12-22', note: 'Part one' }]);
    const unknown = transition(plain(), [active], 'watched', {}, NOW);
    expect(unknown.upsert[0]).not.toHaveProperty('date');
    expect(unknown.upsert[0]).not.toHaveProperty('outcome');
  });

  it('logs a finished viewing, also of a movie watched before', () => {
    const c = transition(plain({ watchlistAt: LATER }), [viewing('old', 'm')], 'watched', {}, NOW);
    expect(c.movie).not.toHaveProperty('watchlistAt');
    expect(c.upsert).toHaveLength(1);
    expect(c.upsert[0].id).not.toBe('old');
    expect(c.upsert[0]).toEqual({ id: c.upsert[0].id, movieId: 'm', createdAt: NOW, updatedAt: NOW });
  });

  it('stops the viewing in progress, keeping how far I got unless told', () => {
    const active = viewing('a', 'm', { outcome: 'watching', stoppedAtMinutes: 40 });
    expect(transition(plain(), [active], 'stopped', { date: '2026-12-22' }, NOW).upsert[0]).toMatchObject({
      id: 'a',
      outcome: 'stopped',
      stoppedAtMinutes: 40,
      date: '2026-12-22',
    });
    expect(transition(plain(), [active], 'stopped', { minutes: 55 }, NOW).upsert[0].stoppedAtMinutes).toBe(55);
    const fresh = transition(plain(), [], 'stopped', { date: '2026-12-22' }, NOW).upsert[0];
    expect(fresh).toMatchObject({ outcome: 'stopped', date: '2026-12-22' });
    expect(fresh).not.toHaveProperty('stoppedAtMinutes');
  });

  it('drops the viewing in progress for Want to watch or no status, and keeps finished ones', () => {
    const done = viewing('done', 'm');
    const active = viewing('a', 'm', { outcome: 'watching' });
    const want = transition(plain(), [done, active], 'want', {}, NOW);
    expect(ids(want.remove)).toEqual(['a']);
    expect(want.movie?.watchlistAt).toBe(NOW);
    expect(ids(transition(plain(), [done, active], 'none', {}, NOW).remove)).toEqual(['a']);
    // Watched: no status would mean deleting what I watched, so it does nothing.
    expect(transition(plain(), [done], 'none', {}, NOW)).toEqual({ upsert: [], remove: [] });
  });

  it('gets the status it was asked for, from every status', () => {
    const start: Record<string, [Movie, Viewing[]]> = {
      none: [plain(), []],
      want: [plain({ watchlistAt: T0 }), []],
      watching: [plain(), [viewing('a', 'm', { outcome: 'watching' })]],
      watched: [plain(), [viewing('a', 'm')]],
      stopped: [plain(), [viewing('a', 'm', { outcome: 'stopped' })]],
    };
    for (const [from, [m, vs]] of Object.entries(start)) {
      expect(movieStatus(m, vs)).toBe(from);
      for (const target of ['want', 'watching', 'watched', 'stopped'] as const) {
        const c = transition(m, vs, target, { date: '2026-12-22' }, NOW);
        const removed = new Set(ids(c.remove));
        const changed = new Map(c.upsert.map((v) => [v.id, v]));
        const after = [...vs.filter((v) => !removed.has(v.id) && !changed.has(v.id)), ...changed.values()];
        expect(movieStatus(c.movie ?? m, after), `${from} → ${target}`).toBe(target);
      }
    }
  });
});

describe('the viewing in progress', () => {
  it('is the latest one started', () => {
    const vs = [
      viewing('a', 'm', { outcome: 'watching', date: '2026-12-01' }),
      viewing('b', 'm', { outcome: 'watching', date: '2026-12-20' }),
      viewing('c', 'm', { date: '2026-12-21' }),
    ];
    expect(activeViewing(vs)?.id).toBe('b');
    expect(activeViewing([viewing('c', 'm')])).toBeUndefined();
  });
});

describe('rewatches', () => {
  it('are viewings after a finished one of the same movie', () => {
    const vs = [
      viewing('late', 'm', { date: '2026-11-29' }),
      viewing('first', 'm', { date: '2026-01-11' }),
      viewing('other', 'n', { date: '2026-02-01' }),
    ];
    expect([...rewatchIds(vs)]).toEqual(['late']);
  });

  it('count after a finished viewing only, also when in progress', () => {
    const vs = [
      viewing('first', 'm', { date: '2026-01-01' }),
      viewing('now', 'm', { date: '2026-12-20', outcome: 'watching' }),
      viewing('started', 'n', { date: '2026-01-01', outcome: 'watching' }),
      viewing('then', 'n', { date: '2026-02-01' }),
    ];
    expect([...rewatchIds(vs)].sort()).toEqual(['now']);
  });

  it('don’t count after a stopped viewing, and undated old viewings count as the earliest', () => {
    const vs = [
      viewing('stopped', 'm', { date: '2026-01-01', stoppedAtMinutes: 20 }),
      viewing('finished', 'm', { date: '2026-02-01' }),
      viewing('old', 'n'),
      viewing('dated', 'n', { date: '2026-10-14' }),
    ];
    expect([...rewatchIds(vs)].sort()).toEqual(['dated']);
    expect(sortViewings(vs).map((v) => v.id)[0]).toBe('old');
  });
});

describe('minutes watched', () => {
  it('is the runtime, or only as far as I got', () => {
    const m = movie('m', { runtimeMinutes: 95 });
    expect(minutesWatched(viewing('a', 'm'), m)).toBe(95);
    expect(minutesWatched(viewing('a', 'm', { stoppedAtMinutes: 40 }), m)).toBe(40);
    expect(minutesWatched(viewing('a', 'm', { stoppedAtMinutes: 400 }), m)).toBe(95);
    expect(minutesWatched(viewing('a', 'm', { stoppedAtMinutes: 40 }), movie('x'))).toBe(40);
    expect(minutesWatched(viewing('a', 'm'), undefined)).toBe(0);
    // Still watching: as far as I've got; stopped without saying where: nothing.
    expect(minutesWatched(viewing('a', 'm', { outcome: 'watching', stoppedAtMinutes: 30 }), m)).toBe(30);
    expect(minutesWatched(viewing('a', 'm', { outcome: 'stopped' }), m)).toBe(0);
  });
});
