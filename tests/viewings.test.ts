import { describe, expect, it } from 'vitest';
import { minutesWatched, rewatchIds, sortViewings, watchStatus } from '../src/lib/viewings';
import { movie, viewing } from './helpers';

describe('status from viewings', () => {
  it('is Watched once a viewing was finished, Stopped if all were stopped', () => {
    expect(watchStatus([])).toBe('unwatched');
    expect(watchStatus([viewing('a', 'm', { stoppedAtMinutes: 30 })])).toBe('stopped');
    expect(watchStatus([viewing('a', 'm', { stoppedAtMinutes: 30 }), viewing('b', 'm')])).toBe('watched');
    expect(watchStatus([viewing('a', 'm', { deleted: true })])).toBe('unwatched');
    expect(watchStatus([viewing('a', 'm', { stoppedAtMinutes: 0 })])).toBe('stopped');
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
  });
});
