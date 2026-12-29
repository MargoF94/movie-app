import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { goalFor, goalMeters, goalPace, goalYear, paceNote, parseTarget, yearTotals } from '../src/lib/goals';
import { computeStats, customPeriod, presetPeriod } from '../src/lib/stats';
import type { Goal, Movie, Viewing } from '../src/lib/types';
import { movie, T0, viewing } from './helpers';

const goal = (id: string, year: number, fields: Partial<Goal> = {}): Goal => ({ id, createdAt: T0, updatedAt: T0, year, ...fields });
const MOVIES: readonly [string, string] = ['movie', 'movies'];
const HOURS: readonly [string, string] = ['hour', 'hours'];

describe('a year’s goal', () => {
  it('is the record every device makes for that year, else the newest; never one taken away or empty', () => {
    const goals = [
      goal('goal-2026', 2026, { movies: 50 }),
      goal('x1', 2026, { movies: 30, updatedAt: '2026-06-01T00:00:00.000Z' }),
      goal('a', 2021, { movies: 5, updatedAt: '2021-02-01T00:00:00.000Z' }),
      goal('b', 2021, { movies: 6, updatedAt: '2021-03-01T00:00:00.000Z' }),
      goal('goal-2024', 2024, { movies: 10, deleted: true }),
      goal('goal-2023', 2023, {}),
      goal('goal-2022', 2022, { movies: 0, hours: 0 }),
    ];
    expect(goalFor(goals, 2026)?.id).toBe('goal-2026');
    expect(goalFor(goals.slice(1), 2026)?.id).toBe('x1');
    expect(goalFor(goals, 2021)?.id).toBe('b');
    expect(goalFor(goals, 2024)).toBeUndefined();
    expect(goalFor(goals, 2023)).toBeUndefined();
    expect(goalFor(goals, 2022)).toBeUndefined();
    expect(goalFor(goals, 2020)).toBeUndefined();
    // An hours goal alone counts.
    expect(goalFor([goal('goal-2026', 2026, { hours: 100 })], 2026)?.hours).toBe(100);
  });

  it('on Stats is the period’s year when it lies within one year, otherwise this year', () => {
    const now = '2026-12-29';
    expect(goalYear(presetPeriod('this-year', now), now)).toBe(2026);
    expect(goalYear(presetPeriod('last-year', now), now)).toBe(2025);
    expect(goalYear(presetPeriod('this-month', now), now)).toBe(2026);
    // Dec 30, 2025 to Dec 29, 2026.
    expect(goalYear(presetPeriod('last-12', now), now)).toBe(2026);
    expect(goalYear(presetPeriod('all', now), now)).toBe(2026);
    expect(goalYear(customPeriod('2024-03-01', '2024-06-30'), now)).toBe(2024);
    expect(goalYear(customPeriod('2023-11-01', '2024-02-01'), now)).toBe(2026);
  });
});

describe('what counts', () => {
  const sample = JSON.parse(readFileSync(new URL('./fixtures/sample-library.json', import.meta.url), 'utf8'));

  it('is what Stats counts for the year: movies watched to the end, each once, and every minute watched', () => {
    // The made-up library: 5 movies in 2026 (one twice), 703 minutes with 40 of a stopped viewing.
    expect(yearTotals(sample.movies, sample.viewings, 2026)).toEqual({ movies: 5, minutes: 703 });
    expect(yearTotals(sample.movies, sample.viewings, 2025)).toEqual({ movies: 0, minutes: 0 });
    const people = new Map(sample.people.map((p: { id: string }) => [p.id, p]));
    for (const year of [2025, 2026]) {
      const s = computeStats({ movies: sample.movies, viewings: sample.viewings, people: people as never, genreName: () => undefined }, customPeriod(`${year}-01-01`, `${year}-12-31`), '2026-12-29');
      expect(yearTotals(sample.movies, sample.viewings, year)).toEqual({ movies: s.movies, minutes: s.minutes });
    }
  });

  it('leaves out deleted movies and viewings, viewings without a day, and ones still in progress', () => {
    const movies: Movie[] = [movie('a', { runtimeMinutes: 100 }), movie('gone', { runtimeMinutes: 90, deleted: true })];
    const viewings: Viewing[] = [
      viewing('v1', 'a', { date: '2026-02-01' }),
      viewing('v2', 'a', { date: '2026-03-01', deleted: true }),
      viewing('v3', 'gone', { date: '2026-04-01' }),
      viewing('v4', 'a', {}),
      viewing('v5', 'a', { date: '2026-05-01', outcome: 'watching' }),
      viewing('v6', 'a', { date: '2026-06-01', outcome: 'stopped', stoppedAtMinutes: 30 }),
    ];
    expect(yearTotals(movies, viewings, 2026)).toEqual({ movies: 1, minutes: 130 });
  });
});

describe('pace', () => {
  it('is where an even pace through the year would be today', () => {
    // Jul 2 is day 183 of 365.
    expect(goalPace(50, 20, 2026, '2026-07-02').expected).toBeCloseTo((50 * 183) / 365);
    expect(goalPace(50, 20, 2025, '2026-07-02')).toEqual({ expected: 50, ahead: -30 });
    expect(goalPace(50, 2, 2027, '2026-07-02')).toEqual({ expected: 0, ahead: 2 });
    // 2028 has 366 days: on Dec 31 the whole goal is due.
    expect(goalPace(50, 49, 2028, '2028-12-31').expected).toBeCloseTo(50);
    expect(goalPace(50, 0, 2028, '2028-02-29').expected).toBeCloseTo((50 * 60) / 366);
  });

  it('says how it’s going in words', () => {
    const dec29 = '2026-12-29';
    expect(paceNote(50, 5, 2026, dec29, MOVIES)).toBe('45 movies behind pace');
    expect(paceNote(6, 5, 2026, dec29, MOVIES)).toBe('1 movie behind pace');
    expect(paceNote(10, 10, 2026, dec29, MOVIES)).toBe('Goal reached');
    expect(paceNote(10, 12, 2026, dec29, MOVIES)).toBe('Goal reached');
    // Mar 1 is day 60: 8.2 movies of 50 are due.
    expect(paceNote(50, 10, 2026, '2026-03-01', MOVIES)).toBe('2 movies ahead of pace');
    expect(paceNote(50, 9, 2026, '2026-03-01', MOVIES)).toBe('1 movie ahead of pace');
    expect(paceNote(50, 8, 2026, '2026-03-01', MOVIES)).toBe('On pace');
    // A year that's over, and one to come.
    expect(paceNote(50, 42, 2025, dec29, MOVIES)).toBe('8 movies short');
    expect(paceNote(50, 50, 2025, dec29, MOVIES)).toBe('Goal reached');
    expect(paceNote(50, 0, 2027, dec29, MOVIES)).toBe('Starts on Jan 1, 2027');
    // Hours: 53.2 of 100.
    expect(paceNote(100, 53.2, 2026, dec29, HOURS)).toBe('46 hours behind pace');
    expect(paceNote(100, 53.2, 2025, dec29, HOURS)).toBe('47 hours short');
    expect(paceNote(2, 0.5, 2026, dec29, HOURS)).toBe('1 hour behind pace');
    expect(paceNote(5000, 1, 2026, dec29, HOURS)).toBe('4,972 hours behind pace');
  });

  it('makes a bar for movies and one for hours, each only with a target', () => {
    const both = goalMeters(goal('goal-2026', 2026, { movies: 50, hours: 10 }), { movies: 5, minutes: 703 }, '2026-12-29');
    expect(both).toEqual([
      { key: 'movies', label: 'Movies', done: 5, doneText: '5', target: 50, targetText: '50', valueText: '5 of 50 movies', note: '45 movies behind pace', reached: false },
      expect.objectContaining({ key: 'hours', label: 'Hours', doneText: '11.7', target: 10, valueText: '11.7 of 10 hours', note: 'Goal reached', reached: true }),
    ]);
    expect(both[1].done).toBeCloseTo(703 / 60);
    const hours = goalMeters(goal('goal-2026', 2026, { hours: 1500 }), { movies: 5, minutes: 703 }, '2026-12-29');
    expect(hours.map((m) => [m.key, m.targetText])).toEqual([['hours', '1,500']]);
    expect(goalMeters(goal('goal-2026', 2026, {}), { movies: 5, minutes: 0 }, '2026-12-29')).toEqual([]);
  });
});

describe('typing a target', () => {
  it('takes whole numbers from 1 to 9,999, or nothing', () => {
    expect(parseTarget('')).toEqual({});
    expect(parseTarget('   ')).toEqual({});
    expect(parseTarget('50')).toEqual({ value: 50 });
    expect(parseTarget(' 1,000 ')).toEqual({ value: 1000 });
    expect(parseTarget('５０')).toEqual({ value: 50 });
    expect(parseTarget('9999')).toEqual({ value: 9999 });
    const problem = 'Type a whole number from 1 to 9,999, or leave it empty.';
    for (const bad of ['0', '2.5', 'abc', '-3', '10000', '1e3']) expect(parseTarget(bad)).toEqual({ problem });
  });
});
