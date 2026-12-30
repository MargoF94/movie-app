import { describe, expect, it } from 'vitest';
import { watchedLately } from '../src/lib/home';
import {
  calendarYear,
  computeStats,
  customPeriod,
  hoursText,
  inPeriod,
  makeBuckets,
  periodText,
  presetPeriod,
  starLabel,
  type Period,
  type StatsInput,
} from '../src/lib/stats';
import { ratingText } from '../src/lib/util';
import type { Movie, Person, Viewing } from '../src/lib/types';
import { movie, viewing } from './helpers';

const TODAY = '2026-12-29';
const YEAR: Period = { from: '2026-01-01', to: '2026-12-31' };
const ALL: Period = {};

const person = (id: string, name: string, extra: Partial<Person> = {}): Person => ({
  id,
  name,
  altNames: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...extra,
});

const GENRES: Record<string, string> = { g1: 'Drama', g2: 'Comedy' };

function input(movies: Movie[], viewings: Viewing[], people: Person[] = []): StatsInput {
  return { movies, viewings, people: new Map(people.map((p) => [p.id, p])), genreName: (id) => GENRES[id] };
}

describe('periods', () => {
  it('works out each preset from today', () => {
    expect(presetPeriod('this-year', TODAY)).toEqual(YEAR);
    expect(presetPeriod('last-year', TODAY)).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    expect(presetPeriod('this-month', TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(presetPeriod('this-month', '2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(presetPeriod('last-12', TODAY)).toEqual({ from: '2025-12-30', to: TODAY });
    expect(presetPeriod('last-12', '2027-03-31')).toEqual({ from: '2026-04-01', to: '2027-03-31' });
    expect(presetPeriod('all', TODAY)).toEqual({});
  });

  it('keeps chosen dates in order and leaves out ones that aren’t days', () => {
    expect(customPeriod('2026-05-01', '2026-02-01')).toEqual({ from: '2026-02-01', to: '2026-05-01' });
    expect(customPeriod('2026-02-31', '2026-03-01')).toEqual({ from: undefined, to: '2026-03-01' });
    expect(customPeriod(null, 'soon')).toEqual({ from: undefined, to: undefined });
  });

  it('counts a viewing without a day only in All time', () => {
    expect(inPeriod(undefined, ALL)).toBe(true);
    expect(inPeriod(undefined, YEAR)).toBe(false);
    expect(inPeriod('2026-13-01', YEAR)).toBe(false);
    expect(inPeriod('2026-01-01', YEAR)).toBe(true);
    expect(inPeriod('2026-12-31', YEAR)).toBe(true);
    expect(inPeriod('2027-01-01', YEAR)).toBe(false);
    expect(inPeriod('1999-04-02', { to: '2000-01-01' })).toBe(true);
  });

  it('says the period in words, up to today', () => {
    expect(periodText(YEAR, TODAY)).toBe('Jan 1 – Dec 29, 2026');
    expect(periodText(presetPeriod('this-month', TODAY), TODAY)).toBe('Dec 1 – 29, 2026');
    expect(periodText(presetPeriod('last-12', TODAY), TODAY)).toBe('Dec 30, 2025 – Dec 29, 2026');
    expect(periodText({ from: '2025-01-01', to: '2025-12-31' }, TODAY)).toBe('Jan 1 – Dec 31, 2025');
    expect(periodText({ from: '2026-12-29', to: '2026-12-31' }, TODAY)).toBe('Dec 29, 2026');
    expect(periodText({ from: '2027-02-01', to: '2027-03-01' }, TODAY)).toBe('Feb 1 – Mar 1, 2027');
    expect(periodText({ to: '2020-06-30' }, TODAY)).toBe('Up to Jun 30, 2020');
    expect(periodText(ALL, TODAY)).toBe('All time');
  });

  it('knows when a period is one whole year', () => {
    expect(calendarYear(YEAR)).toBe(2026);
    expect(calendarYear(presetPeriod('last-12', TODAY))).toBeUndefined();
    expect(calendarYear({ from: '2026-01-01', to: '2027-12-31' })).toBeUndefined();
    expect(calendarYear(ALL)).toBeUndefined();
  });
});

describe('columns', () => {
  it('uses days for up to 62 days, months for up to two years, then years', () => {
    const days = makeBuckets('2026-12-01', '2026-12-31');
    expect(days.unit).toBe('day');
    expect(days.buckets).toHaveLength(31);
    expect(days.buckets[4]).toMatchObject({ key: '2026-12-05', label: '5', long: 'Dec 5, 2026' });

    const year = makeBuckets('2026-01-01', '2026-12-31');
    expect(year.unit).toBe('month');
    expect(year.buckets.map((b) => b.label)).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    expect(year.buckets[11]).toMatchObject({ key: '2026-12', long: 'December 2026', tiny: 'D' });

    // Over 12 months, the first month and each January say their year.
    const rolling = makeBuckets('2025-12-30', '2026-12-29');
    expect(rolling.buckets.map((b) => b.label).slice(0, 3)).toEqual(['Dec ’25', 'Jan ’26', 'Feb']);
    expect(rolling.buckets).toHaveLength(13);
    // The short labels for narrow screens: one letter, and each January's year.
    expect(rolling.buckets.map((b) => b.tiny).join(' ')).toBe('D ’26 F M A M J J A S O N D');
    expect(year.buckets.map((b) => b.tiny).join(' ')).toBe('J F M A M J J A S O N D');

    const long = makeBuckets('2019-06-01', '2026-12-29');
    expect(long.unit).toBe('year');
    expect(long.buckets.map((b) => b.key)).toEqual(['2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026']);
    expect(long.buckets[0].tiny).toBe('’19');
  });
});

describe('computeStats', () => {
  const movies = [
    movie('a', { title: 'Alpha', runtimeMinutes: 100, rating: 3, directorIds: ['p1'], cast: [{ personId: 'p2' }, { personId: 'p3' }], genreIds: ['g1'], countries: ['JP'], languages: ['ja'], year: 1994 }),
    movie('b', { title: 'Beta', runtimeMinutes: 90, directorIds: ['p1'], cast: [{ personId: 'p3' }], genreIds: ['g1', 'g2', 'gone'], countries: ['GB'], languages: ['en'], year: 2021 }),
    movie('c', { title: 'Gamma', rating: 4.5, directorIds: ['p4'], genreIds: ['g2'], originalLanguage: 'ru', year: 2023 }),
    movie('d', { title: 'Delta', runtimeMinutes: 120, directorIds: ['missing'] }),
    movie('e', { title: 'Epsilon', runtimeMinutes: 80, deleted: true }),
  ];
  const people = [person('p1', 'Ida Ito'), person('p2', 'Bo Berg'), person('p3', 'Aki Aoki'), person('p4', 'Old Name', { deleted: true })];
  const viewings = [
    viewing('v0', 'a', { place: 'disc' }), // no day: counts only in All time, and makes later ones rewatches
    viewing('v1', 'a', { date: '2026-01-10', place: 'streaming', service: 'Netflix', rating: 4 }),
    viewing('v2', 'a', { date: '2026-03-02', place: 'streaming', service: 'netflix ', rating: 2.5 }),
    viewing('v3', 'b', { date: '2026-03-20', place: 'cinema', venue: 'Rio' }),
    viewing('v4', 'b', { date: '2026-05-05', place: 'streaming', service: 'MUBI' }),
    viewing('v5', 'c', { date: '2026-07-07', place: 'tv', service: 'BBC Four' }),
    viewing('v6', 'd', { date: '2026-08-08', outcome: 'stopped', stoppedAtMinutes: 30, place: 'streaming', service: 'Netflix' }),
    viewing('v7', 'd', { date: '2026-09-01', outcome: 'watching', stoppedAtMinutes: 50 }),
    viewing('v8', 'b', { date: '2025-12-31', place: 'cinema', venue: 'Rio' }),
    viewing('v9', 'a', { date: '2026-04-01', deleted: true }),
    viewing('v10', 'e', { date: '2026-04-01' }),
  ];
  const data = input(movies, viewings, people);

  it('counts movies and times watched in the period, new and rewatches from every viewing', () => {
    const s = computeStats(data, YEAR, TODAY);
    expect(s.movies).toBe(3); // a, b, c; d was stopped and is still in progress, e is deleted
    expect(s.times).toBe(5); // v1 v2 v3 v4 v5
    // a: v0 (no day) first, so v1 and v2 are rewatches; b: v8 (Dec 2025) first, so v3 and v4 are; c: v5 is new.
    expect({ fresh: s.fresh, rewatches: s.rewatches }).toEqual({ fresh: 1, rewatches: 4 });
  });

  it('counts viewings without a day only in All time', () => {
    const year = computeStats(data, YEAR, TODAY);
    expect(year.undated).toBe(1); // v0
    const all = computeStats(data, ALL, TODAY);
    expect(all.undated).toBe(0);
    expect(all.times).toBe(7); // v0 v1 v2 v3 v4 v5 v8
    expect({ fresh: all.fresh, rewatches: all.rewatches }).toEqual({ fresh: 3, rewatches: 4 });
    expect(all.unbucketed).toBe(1); // no column for v0
  });

  it('treats a day that doesn’t exist as no day, and counts viewings that don’t say where', () => {
    const odd = input([movie('x', { runtimeMinutes: 60 })], [viewing('1', 'x', { date: '2026-02-30' }), viewing('2', 'x', { date: '2026-03-01', place: 'cinema' })]);
    const year = computeStats(odd, YEAR, TODAY);
    expect({ times: year.times, undated: year.undated, unplaced: year.unplaced }).toEqual({ times: 1, undated: 1, unplaced: 0 });
    const all = computeStats(odd, ALL, TODAY);
    expect({ times: all.times, unplaced: all.unplaced, unbucketed: all.unbucketed }).toEqual({ times: 2, unplaced: 1, unbucketed: 1 });
  });

  it('adds up hours: running times, and minutes watched of a viewing I stopped', () => {
    const s = computeStats(data, YEAR, TODAY);
    // a twice (200), b twice (180), c has no running time, d stopped at 30; d in progress isn't counted.
    expect(s.minutes).toBe(410);
    expect(s.noRuntime).toBe(1);
    expect(s.stopped).toBe(1);
  });

  it('rates each movie by the latest rating that day, else my rating now', () => {
    const s = computeStats(data, YEAR, TODAY);
    // a: v2 said 2.5 (later than v1's 4); b: no rating anywhere; c: 4.5 now.
    expect(s.rated).toBe(2);
    expect(s.average).toBe(3.5);
    expect(s.ratings.find((r) => r.value === 2.5)?.count).toBe(1);
    expect(s.ratings.find((r) => r.value === 4.5)?.count).toBe(1);
    expect(s.ratings).toHaveLength(10);
    expect(s.ratings.map((r) => starLabel(r.value))).toEqual(['½', '1', '1½', '2', '2½', '3', '3½', '4', '4½', '5']);
  });

  it('leaves out ratings that aren’t ½ to 5 stars', () => {
    const odd = input([movie('x', { rating: 7 }), movie('y', { rating: 3.8 })], [viewing('1', 'x', { date: '2026-02-02' }), viewing('2', 'y', { date: '2026-02-03', rating: Number.NaN })]);
    const s = computeStats(odd, YEAR, TODAY);
    expect(s.rated).toBe(1);
    expect(s.average).toBe(4); // 3.8 shows as 4 stars
  });

  it('puts each time watched in its month, new and rewatches apart', () => {
    const s = computeStats(data, YEAR, TODAY);
    expect(s.unit).toBe('month');
    const at = (key: string) => s.buckets.find((b) => b.key === key);
    expect(at('2026-01')).toMatchObject({ fresh: 0, rewatch: 1 });
    expect(at('2026-03')).toMatchObject({ fresh: 0, rewatch: 2 });
    expect(at('2026-07')).toMatchObject({ fresh: 1, rewatch: 0 });
    expect(at('2026-08')).toMatchObject({ fresh: 0, rewatch: 0 }); // stopped
    expect(s.buckets.reduce((n, b) => n + b.fresh + b.rewatch, 0)).toBe(s.times);
  });

  it('for All time, has a column from the first day logged to today', () => {
    const s = computeStats(data, ALL, TODAY);
    expect(s.unit).toBe('month');
    expect(s.buckets[0].key).toBe('2025-12');
    expect(s.buckets.at(-1)!.key).toBe('2026-12');
    const empty = computeStats(input([], []), ALL, TODAY);
    expect(empty.buckets.map((b) => b.key)).toEqual([TODAY]);
    expect(empty.times).toBe(0);
  });

  it('lists the most watched people, each movie once, known people only', () => {
    const s = computeStats(data, YEAR, TODAY);
    expect(s.directors.map((c) => [c.label, c.count])).toEqual([['Ida Ito', 2]]); // p4 deleted, "missing" unknown
    // Aki Aoki is in a and b; Bo Berg only in a. Ties are A to Z.
    expect(s.actors.map((c) => [c.label, c.count])).toEqual([
      ['Aki Aoki', 2],
      ['Bo Berg', 1],
    ]);
    expect(s.directors[0].href).toBe('#/person/p1');
  });

  it('lists genres, countries, languages and decades, linking to those movies in the Library', () => {
    const s = computeStats(data, YEAR, TODAY);
    expect(s.genres.map((c) => [c.label, c.count])).toEqual([
      ['Comedy', 2],
      ['Drama', 2],
    ]);
    expect(s.genres[1].href).toBe('#/library?genre=g1&year=2026');
    expect(s.countries.map((c) => c.label)).toEqual(['Japan', 'United Kingdom']);
    expect(s.countries[0].href).toBe('#/library?country=JP&year=2026');
    expect(s.languages.map((c) => c.label)).toEqual(['English', 'Japanese', 'Russian']); // c has only an original language
    expect(s.decades.map((c) => [c.label, c.count])).toEqual([
      ['2020s', 2],
      ['1990s', 1],
    ]);
    // Not one whole year: the Library's Watched tab instead of a year.
    const last12 = computeStats(data, presetPeriod('last-12', TODAY), TODAY);
    expect(last12.genres[0].href).toMatch(/&show=watched$/);
  });

  it('keeps ten of each, the most watched first', () => {
    const many = Array.from({ length: 14 }, (_, i) => movie(`m${i}`, { directorIds: [`d${i}`, 'dAll'] }));
    const s = computeStats(
      input(many, many.map((m, i) => viewing(`v${i}`, m.id, { date: '2026-06-01' })), [person('dAll', 'Zed Zane'), ...many.map((_, i) => person(`d${i}`, `Director ${String(i).padStart(2, '0')}`))]),
      YEAR,
      TODAY,
    );
    expect(s.directors).toHaveLength(10);
    expect(s.directors[0]).toMatchObject({ label: 'Zed Zane', count: 14 });
    expect(s.directors[1].label).toBe('Director 00');
  });

  it('counts where I watched, with the same service written differently as one', () => {
    const s = computeStats(data, YEAR, TODAY);
    expect(s.places.map((c) => [c.key, c.count])).toEqual([
      ['streaming', 3],
      ['cinema', 1],
      ['tv', 1],
    ]);
    expect(s.places[0]).toMatchObject({ label: 'Streaming', href: '#/library?place=streaming&year=2026' });
    // "Netflix" and "netflix " are one; the stopped viewing on Netflix doesn't count.
    expect(s.services.map((c) => [c.label, c.count])).toEqual([
      ['Netflix', 2],
      ['MUBI', 1],
    ]);
    expect(s.services[0].href).toBe('#/library?service=Netflix&year=2026');
    expect(s.channels.map((c) => c.label)).toEqual(['BBC Four']);
    expect(s.cinemas.map((c) => [c.label, c.count])).toEqual([['Rio', 1]]);
    expect(s.unplaced).toBe(0);
  });

  it('counts the same movies as Home’s “Watched in the last 12 months”', () => {
    const vs = [
      viewing('1', 'a', { date: '2025-12-29' }), // a year ago today: out
      viewing('2', 'b', { date: '2025-12-30' }),
      viewing('3', 'c', { date: TODAY }),
      viewing('4', 'd', { date: '2026-06-01', outcome: 'stopped' }),
      viewing('5', 'a', { date: '2026-12-30' }), // tomorrow: out
    ];
    const lately = watchedLately(vs, (id) => movies.find((m) => m.id === id), TODAY).map((w) => w.movie.id);
    const s = computeStats(input(movies, vs, people), presetPeriod('last-12', TODAY), TODAY);
    expect(s.movies).toBe(lately.length);
    expect(lately.sort()).toEqual(['b', 'c']);
  });
});

describe('TV shows in stats', () => {
  const people = [person('p1', 'Haru Sato'), person('p2', 'Mia Ito'), person('p3', 'Ken Mori')];
  const movies = [
    movie('film', { title: 'Paper Fox', runtimeMinutes: 100, rating: 4, genreIds: ['g1'], directorIds: ['p3'], cast: [{ personId: 'p2' }] }),
    movie('show', { title: 'Lantern Street', kind: 'show', runtimeMinutes: 50, rating: 3.5, genreIds: ['g1'], creatorIds: ['p1'], cast: [{ personId: 'p2' }] }),
    movie('done', { title: 'Moonlight Ferry', kind: 'show', runtimeMinutes: 45, genreIds: ['g2'] }), // finished, no episodes ticked
    movie('nolen', { title: 'Glass Harbour', kind: 'show' }), // episodes, but no episode length
  ];
  const viewings = [
    viewing('f1', 'film', { date: '2026-03-01' }),
    viewing('s1', 'show', { date: '2026-03-02', outcome: 'watching', stoppedAtSeason: 1, stoppedAtEpisode: 3 }),
    viewing('d1', 'done', { date: '2026-04-10', rating: 4.5 }),
    viewing('n1', 'nolen', { date: '2026-05-01', outcome: 'watching' }),
  ];
  const episodes = [
    viewing('e1', 'show', { date: '2026-03-02', season: 1, episode: 1 }),
    viewing('e2', 'show', { date: '2026-03-02', season: 1, episode: 2 }),
    viewing('e3', 'show', { date: '2026-04-05', season: 1, episode: 3 }),
    viewing('e4', 'show', { date: '2026-04-06', season: 1, episode: 1 }), // again
    viewing('e5', 'show', { season: 1, episode: 4 }), // no day
    viewing('e6', 'nolen', { date: '2026-05-01', season: 1, episode: 1 }),
    viewing('e7', 'show', { date: '2025-12-30', season: 1, episode: 9 }), // last year
    viewing('e8', 'show', { date: '2026-04-07', season: 1, episode: 5, deleted: true }),
  ];
  const tv = (kind?: 'movie' | 'show', period: Period = YEAR) =>
    computeStats({ ...input(movies, viewings, people), episodes }, period, TODAY, kind);

  it('counts episodes, shows finished and hours from episodes', () => {
    const s = tv();
    expect([s.movies, s.times, s.showsFinished, s.episodes, s.episodeRewatches, s.episodeShows]).toEqual([1, 1, 1, 5, 1, 2]);
    // 100 for the movie, 4 × 50 for Lantern Street's episodes; Glass Harbour has no length.
    expect(s.minutes).toBe(300);
    expect([s.noEpisodeLength, s.noEpisodes, s.undatedEpisodes]).toEqual([1, 1, 1]);
    // In All time the episode without a day counts, but no column can show it.
    const all = tv(undefined, ALL);
    expect([all.episodes, all.unbucketedEpisodes, all.undatedEpisodes]).toEqual([7, 1, 0]);
  });

  it('shows one kind, or both', () => {
    const films = tv('movie');
    expect([films.movies, films.showsFinished, films.episodes, films.minutes]).toEqual([1, 0, 0, 100]);
    const shows = tv('show');
    expect([shows.movies, shows.showsFinished, shows.episodes, shows.minutes]).toEqual([0, 1, 5, 200]);
    // Links to the Library keep the kind.
    // (a tie: A to Z, so Comedy first)
    expect(shows.genres.map((g) => g.href)).toEqual(['#/library?genre=g2&year=2026&type=show', '#/library?genre=g1&year=2026&type=show']);
  });

  it('puts episodes in their months, new and again apart', () => {
    const s = tv();
    const col = (key: string) => s.buckets.find((b) => b.key === key)!;
    expect([col('2026-03').epFresh, col('2026-03').fresh]).toEqual([2, 1]);
    expect([col('2026-04').epFresh, col('2026-04').epRewatch]).toEqual([1, 1]);
    expect([col('2026-05').epFresh, col('2026-05').epRewatch]).toEqual([1, 0]);
  });

  it('rates and lists the shows watched in the period, finished or not', () => {
    const s = tv();
    // Paper Fox 4, Lantern Street 3.5 (my rating now), Moonlight Ferry 4.5 (given when finished); Glass Harbour not rated.
    expect([s.rated, s.ratedShows, s.average]).toEqual([3, 2, 4]);
    expect(s.actors.map((a) => [a.label, a.count])).toEqual([['Mia Ito', 2]]);
    expect(s.creators.map((a) => [a.label, a.count])).toEqual([['Haru Sato', 1]]);
    expect(s.directors.map((a) => [a.label, a.count])).toEqual([['Ken Mori', 1]]);
    expect(s.genres.map((g) => [g.label, g.count])).toEqual([['Drama', 2], ['Comedy', 1]]);
  });

  it('counts a library of movies alone as before', () => {
    const s = computeStats(input(movies.slice(0, 1), viewings.slice(0, 1), people), YEAR, TODAY);
    expect([s.movies, s.showsFinished, s.episodes, s.minutes, s.creators.length]).toEqual([1, 0, 0, 100, 0]);
  });
});

describe('words', () => {
  it('writes hours with one decimal under a hundred', () => {
    expect(hoursText(0)).toBe('0');
    expect(hoursText(30)).toBe('0.5');
    expect(hoursText(120)).toBe('2');
    expect(hoursText(703)).toBe('11.7');
    expect(hoursText(590)).toBe('9.8');
    expect(hoursText(6000)).toBe('100');
    expect(hoursText(60 * 1234 + 20)).toBe('1,234');
  });
});

describe('rating labels', () => {
  it('names each half star, for the ratings chart and its table', () => {
    expect([0.5, 1, 1.5, 4, 4.5, 5].map(starLabel)).toEqual(['½', '1', '1½', '4', '4½', '5']);
    expect([0.5, 1, 1.5, 4.5].map(ratingText)).toEqual(['½ star', '1 star', '1½ stars', '4½ stars']);
  });
});
