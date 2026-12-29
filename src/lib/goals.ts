// Yearly goals, pure: a year's goal, what counts towards it (the same as Stats counts for that year)
// and how it's going. As Reading Log's GoalsCard and goalPace, with one goal for movies and, if
// wanted, one for hours.
import { hoursText, inPeriod, type Period } from './stats';
import type { Goal, Movie, Viewing } from './types';
import { formatDate, formatNumber } from './util';
import { isFinished, isStopped, minutesWatched } from './viewings';

/** The id every device gives a year's goal, so two devices setting one make the same record. */
export const goalId = (year: number) => `goal-${year}`;

/** The biggest number the goal sheet takes. */
export const GOAL_MAX = 9999;

const isTarget = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 1;

/** The year's goals that are set (not taken away, with a target). */
export function goalsOfYear(goals: Goal[], year: number): Goal[] {
  return goals.filter((g) => !g.deleted && g.year === year && (isTarget(g.movies) || isTarget(g.hours)));
}

/** A year's goal: the record every device makes (`goal-<year>`), else the newest one for that year. */
export function goalFor(goals: Goal[], year: number): Goal | undefined {
  const set = goalsOfYear(goals, year);
  return set.find((g) => g.id === goalId(year)) ?? [...set].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0];
}

/** The year whose goal Stats shows: the period's, when it lies within one year; otherwise this year. */
export function goalYear(period: Period, today: string): number {
  const from = period.from?.slice(0, 4);
  return from && from === period.to?.slice(0, 4) ? +from : +today.slice(0, 4);
}

/**
 * What counts towards a year's goal, counted as Stats counts it: the movies watched to the end that
 * year, each once, and the minutes watched (rewatches, and the part of a viewing I stopped, included).
 */
export function yearTotals(movies: Movie[], viewings: Viewing[], year: number): { movies: number; minutes: number } {
  const byId = new Map(movies.filter((m) => !m.deleted).map((m) => [m.id, m]));
  const period = { from: `${year}-01-01`, to: `${year}-12-31` };
  const inYear = viewings.filter((v) => !v.deleted && byId.has(v.movieId) && inPeriod(v.date, period));
  const finished = inYear.filter(isFinished);
  const minutes = [...finished, ...inYear.filter(isStopped)].reduce((sum, v) => sum + minutesWatched(v, byId.get(v.movieId)), 0);
  return { movies: new Set(finished.map((v) => v.movieId)).size, minutes };
}

/** Where an even pace through the year would be today, and how far ahead of it (Reading Log's goalPace). */
export function goalPace(goal: number, done: number, year: number, today: string): { expected: number; ahead: number } {
  const y = Number(today.slice(0, 4));
  if (year < y) return { expected: goal, ahead: done - goal };
  if (year > y) return { expected: 0, ahead: done };
  const start = Date.UTC(year, 0, 1);
  const days = (Date.UTC(year + 1, 0, 1) - start) / 86_400_000;
  const dayOfYear = (Date.parse(today) - start) / 86_400_000 + 1;
  const expected = (goal * dayOfYear) / days;
  return { expected, ahead: done - expected };
}

/** "3 movies ahead of pace", "On pace", "Goal reached", "8 movies short" (a year that's over). */
export function paceNote(target: number, done: number, year: number, today: string, [one, many]: readonly [string, string]): string {
  const count = (n: number) => `${formatNumber(n)} ${n === 1 ? one : many}`;
  const y = Number(today.slice(0, 4));
  if (done >= target) return 'Goal reached';
  if (year > y) return `Starts on ${formatDate(`${year}-01-01`)}`;
  if (year < y) return `${count(Math.ceil(target - done))} short`;
  const ahead = Math.round(goalPace(target, done, year, today).ahead);
  if (ahead === 0) return 'On pace';
  return ahead > 0 ? `${count(ahead)} ahead of pace` : `${count(-ahead)} behind pace`;
}

/** One bar of a goal: movies, or hours. */
export interface GoalMeter {
  key: 'movies' | 'hours';
  label: string;
  /** Movies, or hours with a fraction. */
  done: number;
  doneText: string;
  target: number;
  targetText: string;
  /** "5 of 50 movies", for screen readers. */
  valueText: string;
  note: string;
  reached: boolean;
}

const UNITS = { movies: ['movie', 'movies'], hours: ['hour', 'hours'] } as const;

/** A goal's bars: movies, then hours, each only when it has a target. */
export function goalMeters(goal: Goal, totals: { movies: number; minutes: number }, today: string): GoalMeter[] {
  const meter = (key: GoalMeter['key'], label: string, done: number, doneText: string, target: number): GoalMeter => {
    const targetText = formatNumber(target);
    return {
      key,
      label,
      done,
      doneText,
      target,
      targetText,
      valueText: `${doneText} of ${targetText} ${UNITS[key][1]}`,
      note: paceNote(target, done, goal.year, today, UNITS[key]),
      reached: done >= target,
    };
  };
  const out: GoalMeter[] = [];
  if (isTarget(goal.movies)) out.push(meter('movies', 'Movies', totals.movies, formatNumber(totals.movies), Math.round(goal.movies)));
  if (isTarget(goal.hours)) out.push(meter('hours', 'Hours', totals.minutes / 60, hoursText(totals.minutes), Math.round(goal.hours)));
  return out;
}

/** A target typed in the goal sheet: empty is none; otherwise a whole number from 1 to GOAL_MAX. */
export function parseTarget(text: string): { value?: number; problem?: string } {
  // Full-width digits (a Japanese keyboard) and thousands separators are fine.
  const t = text.normalize('NFKC').replace(/[\s,]/g, '');
  if (!t) return {};
  const n = Number(t);
  if (!/^\d+$/.test(t) || n < 1 || n > GOAL_MAX) return { problem: `Type a whole number from 1 to ${formatNumber(GOAL_MAX)}, or leave it empty.` };
  return { value: n };
}
