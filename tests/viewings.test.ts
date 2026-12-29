import { describe, expect, it } from 'vitest';
import type { Movie, Viewing } from '../src/lib/types';
import {
  activeViewing,
  companions,
  joinPeople,
  splitPeople,
  detailsOf,
  editViewing,
  minutesWatched,
  movieStatus,
  ratingAfter,
  rewatchIds,
  joinFormat,
  sortViewings,
  splitFormat,
  suggestions,
  transition,
  withDetails,
} from '../src/lib/viewings';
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
    expect(c.upsert[0]).not.toHaveProperty('stoppedAtMinutes');
    // How far I already am, when I say.
    expect(transition(plain(), [], 'watching', { minutes: 30 }, NOW).upsert[0].stoppedAtMinutes).toBe(30);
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

  it('keeps how far I got in a show by season and episode, and clears it on finishing', () => {
    const show = movie('m', { kind: 'show' });
    const started = transition(show, [], 'watching', { date: '2026-12-01', season: 2, episode: 5 }, NOW).upsert[0];
    expect(started).toMatchObject({ outcome: 'watching', stoppedAtSeason: 2, stoppedAtEpisode: 5 });
    expect(started).not.toHaveProperty('stoppedAtMinutes');
    // Stopping keeps it unless told; a new season and episode replace it.
    const kept = transition(show, [started], 'stopped', {}, NOW).upsert[0];
    expect(kept).toMatchObject({ id: started.id, outcome: 'stopped', stoppedAtSeason: 2, stoppedAtEpisode: 5 });
    const later = transition(show, [started], 'stopped', { season: 3, episode: 1 }, NOW).upsert[0];
    expect(later).toMatchObject({ stoppedAtSeason: 3, stoppedAtEpisode: 1 });
    // Finishing the show: nothing is left part way.
    const done = transition(show, [started], 'watched', { date: '2026-12-20' }, NOW).upsert[0];
    for (const gone of ['outcome', 'stoppedAtSeason', 'stoppedAtEpisode', 'stoppedAtMinutes']) expect(done).not.toHaveProperty(gone);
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

describe('a viewing’s details', () => {
  const v = viewing('a', 'm', { date: '2026-12-20', place: 'cinema', venue: 'Odeon', with: 'Anna', format: 'IMAX', rating: 4, note: 'Loud', extra: 'kept' } as never);

  it('are read, replaced and cleared, keeping fields this version doesn’t know', () => {
    expect(detailsOf(v)).toEqual({ place: 'cinema', venue: 'Odeon', with: 'Anna', format: 'IMAX', rating: 4, note: 'Loud' });
    const next = withDetails(v, { place: 'streaming', service: 'Netflix', rating: 3.5 });
    expect(next).toMatchObject({ id: 'a', date: '2026-12-20', place: 'streaming', service: 'Netflix', rating: 3.5, extra: 'kept' });
    for (const gone of ['venue', 'with', 'format', 'note']) expect(next).not.toHaveProperty(gone);
  });

  it('change with an edit, a show’s season and episode only when not finished', () => {
    const watching = editViewing(v, { outcome: 'watching', date: '2026-12-01', season: 2, episode: 5, details: {} });
    expect(watching).toMatchObject({ outcome: 'watching', stoppedAtSeason: 2, stoppedAtEpisode: 5, extra: 'kept' });
    const cleared = editViewing(watching, { outcome: 'watching', date: '2026-12-01', details: {} });
    expect(cleared).not.toHaveProperty('stoppedAtSeason');
    const finished = editViewing(watching, { date: '2026-12-21', season: 2, episode: 5, details: {} });
    expect(finished).not.toHaveProperty('stoppedAtSeason');
    expect(finished).not.toHaveProperty('stoppedAtEpisode');
  });

  it('change with an edit, minutes only when not finished', () => {
    const stopped = editViewing(v, { outcome: 'stopped', date: undefined, minutes: 50, details: { rating: 2 } });
    expect(stopped).toMatchObject({ outcome: 'stopped', stoppedAtMinutes: 50, rating: 2, extra: 'kept' });
    expect(stopped).not.toHaveProperty('date');
    expect(stopped).not.toHaveProperty('place');
    const finished = editViewing({ ...stopped }, { date: '2026-12-21', minutes: 50, details: {} });
    expect(finished).not.toHaveProperty('outcome');
    expect(finished).not.toHaveProperty('stoppedAtMinutes');
    expect(finished.date).toBe('2026-12-21');
  });
});

describe('the movie’s rating', () => {
  const older = viewing('old', 'm', { date: '2025-01-01', rating: 3 });
  const latest = viewing('new', 'm', { date: '2026-12-01', rating: 4 });
  const m = movie('m', { rating: 4.5 });

  it('follows a rating newly given to the latest viewing', () => {
    expect(ratingAfter(m, [older, latest], { ...latest, rating: 2.5 }, latest)).toBe(2.5);
    const fresh = viewing('today', 'm', { date: '2026-12-22', rating: 5 });
    expect(ratingAfter(m, [older, latest], fresh)).toBe(5);
  });

  it('stays when an older viewing is rated, a rating is unchanged or cleared', () => {
    expect(ratingAfter(m, [older, latest], { ...older, rating: 1 }, older)).toBe(4.5);
    // Changing the movie's rating later isn't undone by editing the viewing for something else.
    expect(ratingAfter(m, [older, latest], { ...latest, note: 'x' }, latest)).toBe(4.5);
    const { rating: _, ...unrated } = latest;
    expect(ratingAfter(m, [older, latest], unrated as never, latest)).toBe(4.5);
  });

  it('is set when logging with a rating, and the details go on the viewing', () => {
    const c = transition(movie('m', { watchlistAt: T0 }), [], 'watched', { date: '2026-12-22', fields: { place: 'cinema', venue: 'Odeon', rating: 4 } }, NOW);
    expect(c.upsert[0]).toMatchObject({ date: '2026-12-22', place: 'cinema', venue: 'Odeon', rating: 4 });
    expect(c.movie).toMatchObject({ rating: 4 });
    expect(c.movie).not.toHaveProperty('watchlistAt');
    // A day before the latest viewing: the movie keeps its rating.
    const past = transition(m, [latest], 'watched', { date: '2020-05-01', fields: { rating: 1 } }, NOW);
    expect(past.movie).toBeUndefined();
    expect(past.upsert[0].rating).toBe(1);
  });

  it('finishing keeps the viewing’s details unless new ones are given', () => {
    const active = viewing('a', 'm', { outcome: 'watching', place: 'tv', with: 'Ivan' });
    expect(transition(movie('m'), [active], 'watched', { date: '2026-12-22' }, NOW).upsert[0]).toMatchObject({ place: 'tv', with: 'Ivan' });
    const replaced = transition(movie('m'), [active], 'watched', { date: '2026-12-22', fields: { place: 'disc' } }, NOW).upsert[0];
    expect(replaced.place).toBe('disc');
    expect(replaced).not.toHaveProperty('with');
  });
});

describe('filling in the viewing sheet', () => {
  it('suggests earlier answers once each, the most recently used first', () => {
    const vs = [
      viewing('a', 'm', { service: 'Netflix', updatedAt: '2026-01-01T00:00:00.000Z' }),
      viewing('b', 'm', { service: 'MUBI', updatedAt: '2026-03-01T00:00:00.000Z' }),
      viewing('c', 'm', { service: ' netflix ', updatedAt: '2026-02-01T00:00:00.000Z' }),
      viewing('d', 'm', { service: 'Gone', updatedAt: '2026-04-01T00:00:00.000Z', deleted: true }),
    ];
    expect(suggestions(vs, 'service')).toEqual(['MUBI', 'netflix']);
    expect(suggestions(vs, 'with')).toEqual([]);
  });

  it('keeps streaming services and TV channels apart', () => {
    const vs = [
      viewing('a', 'm', { place: 'streaming', service: 'Netflix' }),
      viewing('b', 'm', { place: 'tv', service: 'BBC Four' }),
    ];
    expect(suggestions(vs, 'service', 'streaming')).toEqual(['Netflix']);
    expect(suggestions(vs, 'service', 'tv')).toEqual(['BBC Four']);
  });

  it('offers people one by one, the most recently seen first', () => {
    const vs = [
      viewing('a', 'm', { with: 'Sam, Lou', updatedAt: '2026-01-01T00:00:00.000Z' }),
      viewing('b', 'm', { with: 'anna,  sam ', updatedAt: '2026-02-01T00:00:00.000Z' }),
    ];
    expect(companions(vs)).toEqual(['anna', 'sam', 'Lou']);
    expect(splitPeople(' Sam ,, Lou,sam')).toEqual(['Sam', 'Lou']);
    expect(joinPeople(['Sam', ' ', 'Lou'])).toBe('Sam, Lou');
    expect(joinPeople([])).toBeUndefined();
  });

  it('splits a format into buttons and other text, and joins it back', () => {
    expect(splitFormat('subtitled, IMAX, 70 mm')).toEqual({ chosen: ['IMAX', 'Subtitled'], other: '70 mm' });
    expect(splitFormat(undefined)).toEqual({ chosen: [], other: '' });
    expect(joinFormat(['Subtitled', 'IMAX'], ' 70 mm, ')).toBe('IMAX, Subtitled, 70 mm');
    expect(joinFormat([], '  ')).toBeUndefined();
  });
});
