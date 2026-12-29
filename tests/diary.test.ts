// The diary's logic, with made-up movies.
import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  countText,
  dayTitle,
  diaryEntries,
  entriesByDay,
  entriesByMonth,
  firstEntries,
  isDay,
  loggedMessage,
  monthGrid,
  monthTitle,
  movieMatches,
  pickMovies,
  shiftMonth,
  shortDay,
  weekday,
  weekdayNames,
} from '../src/lib/diary';
import type { Status } from '../src/lib/types';
import { whereLine } from '../src/lib/viewings';
import { movie, viewing } from './helpers';

describe('days and months', () => {
  it('knows a real day', () => {
    expect(isDay('2026-12-29')).toBe(true);
    expect(isDay('2024-02-29')).toBe(true);
    expect(isDay('2026-02-29')).toBe(false);
    expect(isDay('2026-2-1')).toBe(false);
    expect(isDay('0050-01-01')).toBe(false); // not a year the calendar can show
    expect(isDay('')).toBe(false);
    expect(isDay(null)).toBe(false);
  });

  it('counts days and months across the ends of months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-03', -14)).toBe('2025-01');
    expect(weekday('2026-12-29')).toBe(2); // a Tuesday
  });

  it('moves to the same day in another month, or its last day', () => {
    expect(shiftMonth('2026-12-29', 1)).toBe('2027-01-29');
    expect(shiftMonth('2027-01-31', 1)).toBe('2027-02-28');
    expect(shiftMonth('2024-03-31', -1)).toBe('2024-02-29');
    expect(shiftMonth('2026-05-31', -12)).toBe('2025-05-31');
  });

  it('lays a month out in weeks starting on the day chosen in Settings', () => {
    // December 2026 starts on a Tuesday.
    const monday = monthGrid('2026-12', 1);
    expect(monday).toHaveLength(5);
    expect(monday[0][0]).toBe('2026-11-30');
    expect(monday.at(-1)!.at(-1)).toBe('2027-01-03');
    expect(monthGrid('2026-12', 0)[0][0]).toBe('2026-11-29');
    expect(monthGrid('2026-12', 6)[0][0]).toBe('2026-11-28');
    expect(monthGrid('2026-12', 6).at(-1)!.at(-1)).toBe('2027-01-01');
    for (const week of monday) expect(week).toHaveLength(7);
    // Four weeks when it fits exactly; six when it needs them.
    expect(monthGrid('2021-02', 1)).toHaveLength(4);
    expect(monthGrid('2026-08', 1)).toHaveLength(6);
  });

  it('names days and months in plain words', () => {
    expect(weekdayNames(1)[0]).toBe('Monday');
    expect(weekdayNames(0)).toEqual(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
    expect(weekdayNames(6).slice(0, 2)).toEqual(['Saturday', 'Sunday']);
    expect(monthTitle('2026-12')).toBe('December 2026');
    expect(dayTitle('2026-12-20')).toBe('Sunday, December 20');
    expect(dayTitle('2025-12-20', true)).toBe('Saturday, December 20, 2025');
    expect(shortDay('2026-12-05')).toBe('Sat 5');
  });
});

describe('what the diary shows', () => {
  const movies = new Map([movie('a', { title: 'Paper Fox' }), movie('b', { title: 'Lantern Street' }), movie('gone', { title: 'Gone', deleted: true })].map((m) => [m.id, m]));
  const movieOf = (id: string) => movies.get(id);
  const viewings = [
    viewing('v1', 'a', { date: '2026-11-02', createdAt: '2026-11-02T20:00:00Z' }),
    viewing('v2', 'a', { date: '2026-12-20', createdAt: '2026-12-20T21:00:00Z' }), // a rewatch
    viewing('v3', 'b', { date: '2026-12-20', createdAt: '2026-12-20T18:00:00Z', outcome: 'stopped', stoppedAtMinutes: 40 }),
    viewing('v4', 'b', { date: '2026-12-28', outcome: 'watching' }), // still watching: not yet
    viewing('v5', 'b', {}), // an old one without a day
    viewing('v6', 'b', { date: '2026-12-01', deleted: true }),
    viewing('v7', 'gone', { date: '2026-12-03' }),
    viewing('v8', 'b', { date: '2026-12-31', createdAt: '2027-01-01T09:00:00Z' }),
  ];
  const entries = diaryEntries(viewings, movieOf);

  it('has finished and stopped viewings of movies in the library, with rewatches marked', () => {
    expect(entries.map((e) => e.viewing.id)).toEqual(['v5', 'v1', 'v3', 'v2', 'v8']);
    expect(entries.find((e) => e.viewing.id === 'v2')!.rewatch).toBe(true);
    expect(entries.find((e) => e.viewing.id === 'v1')!.rewatch).toBe(false);
    expect(entries.find((e) => e.viewing.id === 'v3')!.stopped).toBe(true);
    // v5 (no day) counts as the earliest; v8 comes after it was finished, so it's a rewatch.
    expect(entries.find((e) => e.viewing.id === 'v8')!.rewatch).toBe(true);
  });

  it('counts what was watched and what wasn’t finished', () => {
    expect(countText(entries)).toBe('4 watched · 1 didn’t finish');
    expect(countText(entries.filter((e) => !e.stopped))).toBe('4 watched');
    expect(countText(entries.filter((e) => e.stopped))).toBe('1 didn’t finish');
    expect(countText([])).toBe('Nothing logged');
  });

  it('says when a viewing was logged', () => {
    expect(loggedMessage('Paper Fox', '2026-12-29', '2026-12-29')).toBe('Logged “Paper Fox” today.');
    expect(loggedMessage('Paper Fox', '2026-12-28', '2026-12-29')).toBe('Logged “Paper Fox” yesterday.');
    expect(loggedMessage('Paper Fox', '2026-12-20', '2026-12-29')).toBe('Logged “Paper Fox” on Dec 20, 2026.');
    expect(loggedMessage('Paper Fox', undefined, '2026-12-29')).toBe('Logged “Paper Fox”, day not known.');
  });

  it('groups by day, in the order they were watched', () => {
    const days = entriesByDay(entries);
    expect([...days.keys()]).toEqual(['2026-11-02', '2026-12-20', '2026-12-31']);
    expect(days.get('2026-12-20')!.map((e) => e.viewing.id)).toEqual(['v3', 'v2']);
  });

  it('groups by month, newest first, with viewings without a day last', () => {
    const months = entriesByMonth(entries);
    expect(months.map((m) => [m.month, m.entries.map((e) => e.viewing.id)])).toEqual([
      ['2026-12', ['v8', 'v2', 'v3']],
      ['2026-11', ['v1']],
      ['', ['v5']],
    ]);
    expect(entriesByMonth([])).toEqual([]);
  });

  it('shows the newest few, cutting the last month short', () => {
    const months = entriesByMonth(entries);
    const two = firstEntries(months, 2);
    expect(two.map((m) => [m.month, m.entries.length, m.all.length])).toEqual([['2026-12', 2, 3]]);
    expect(firstEntries(months, 4).map((m) => [m.month, m.entries.length])).toEqual([
      ['2026-12', 3],
      ['2026-11', 1],
    ]);
    expect(firstEntries(months, 100).flatMap((m) => m.entries)).toHaveLength(5);
  });

  it('says where and how in a few words, as the movie page does', () => {
    expect(whereLine(viewing('x', 'a', { place: 'cinema', venue: ' Rio Cinema ', format: 'IMAX', with: 'Anna' }))).toBe('Cinema: Rio Cinema · with Anna · IMAX');
    expect(whereLine(viewing('x', 'a', { place: 'streaming', service: 'MUBI' }))).toBe('Streaming: MUBI');
    // A cinema's name only goes with the cinema.
    expect(whereLine(viewing('x', 'a', { place: 'disc', venue: 'Rio Cinema' }))).toBe('Disc');
    expect(whereLine(viewing('x', 'a'))).toBe('');
  });
});

describe('picking a movie to log on a day', () => {
  const list = [
    movie('old', { title: 'Old Favourite', year: 1999, createdAt: '2026-01-01T00:00:00Z' }),
    movie('new', { title: 'New Arrival', createdAt: '2026-12-01T00:00:00Z' }),
    movie('w1', { title: 'Watchlist First', watchlistAt: '2026-11-01T00:00:00Z', createdAt: '2026-02-01T00:00:00Z' }),
    movie('w2', { title: 'Watchlist Newer', watchlistAt: '2026-12-10T00:00:00Z', createdAt: '2026-03-01T00:00:00Z' }),
    movie('ru', { title: 'Another Spring', originalTitle: 'Ещё одна весна', createdAt: '2026-04-01T00:00:00Z' }),
    movie('ja', { title: 'Distant Sea', originalTitle: '遠い海', titleReading: 'Tōi umi', createdAt: '2026-05-01T00:00:00Z' }),
    movie('gone', { title: 'Gone', deleted: true }),
  ];
  const statusOf = (id: string): Status => (id.startsWith('w') ? 'want' : 'watched');

  it('puts the watchlist first, newest on it first, then the most recently added', () => {
    expect(pickMovies(list, statusOf, '').map((m) => m.id)).toEqual(['w2', 'w1', 'new', 'ja', 'ru', 'old']);
  });

  it('finds a title in any script, an original title, its reading or its year', () => {
    expect(pickMovies(list, statusOf, 'ЕЩЁ').map((m) => m.id)).toEqual(['ru']);
    expect(pickMovies(list, statusOf, '遠い').map((m) => m.id)).toEqual(['ja']);
    expect(movieMatches(list[5], 'tōi')).toBe(true);
    expect(pickMovies(list, statusOf, '1999').map((m) => m.id)).toEqual(['old']);
    expect(pickMovies(list, statusOf, 'watchlist').map((m) => m.id)).toEqual(['w2', 'w1']);
    expect(pickMovies(list, statusOf, 'nothing like it')).toEqual([]);
  });
});
