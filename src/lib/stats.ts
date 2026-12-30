// Stats: what I watched in a period. Pure functions over the library, so they can be tested.
// What counts, the same on Stats, for the goal and on Home:
// - a viewing counts on its day; viewings without a day count only in All time;
// - a viewing still in progress counts once it ends;
// - movies watched: different movies watched to the end; times watched: every viewing watched to
//   the end, rewatches included. New: the first time I watched that movie to the end; rewatch: I
//   had before (rewatchIds, as the diary marks them);
// - hours: each movie's running time; a viewing I stopped counts only the minutes I watched;
// - ratings: the rating I gave that day, or my current one when I didn't rate it that day.
// TV shows (Movies, TV shows or both): a show counts as watched in a period when I watched an episode
// of it then or finished it then; finished: its own viewing ended then. Its hours are its episodes'
// (each the show's episode length); a show's own viewings add none. An episode watched again is a
// rewatch of that episode.
import { label as filterLabel, valuesOf, type BrowseContext, type FilterKey } from './browse';
import { PLACE_LABEL, PLACES } from './constants';
import { addDays, addMonths, isDay, monthTitle, shiftMonth } from './diary';
import { episodeRewatchIds, isEpisode } from './episodes';
import { isShow, ofKind, type KindFilter } from './shows';
import type { Movie, Person, Place, Viewing } from './types';
import { collator, formatDate } from './util';
import { isFinished, isStopped, minutesWatched, rewatchIds, sortViewings } from './viewings';

// ---- periods ----------------------------------------------------------------------------------

/** Days, both included; unset: no bound. No bounds at all: All time. */
export interface Period {
  from?: string;
  to?: string;
}

export type PresetId = 'this-year' | 'last-year' | 'last-12' | 'this-month' | 'all';

export const PRESETS: { id: PresetId; label: string }[] = [
  { id: 'this-year', label: 'This year' },
  { id: 'last-year', label: 'Last year' },
  { id: 'last-12', label: 'Last 12 months' },
  { id: 'this-month', label: 'This month' },
  { id: 'all', label: 'All time' },
];

/** A preset's days. Last 12 months is the same as Home's "Watched in the last 12 months": up to today. */
export function presetPeriod(id: PresetId, today: string): Period {
  const y = +today.slice(0, 4);
  const month = today.slice(0, 7);
  switch (id) {
    case 'this-year':
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    case 'last-year':
      return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
    case 'this-month':
      return { from: `${month}-01`, to: addDays(`${addMonths(month, 1)}-01`, -1) };
    case 'last-12':
      return { from: addDays(shiftMonth(today, -12), 1), to: today };
    case 'all':
      return {};
  }
}

/** Dates I chose: anything that isn't a real day is left out, and the two are put in order. */
export function customPeriod(from: string | null | undefined, to: string | null | undefined): Period {
  const f = isDay(from) ? from : undefined;
  const t = isDay(to) ? to : undefined;
  return f && t && f > t ? { from: t, to: f } : { from: f, to: t };
}

export const isAllTime = (p: Period): boolean => !p.from && !p.to;

/** Whether a viewing's day is in the period. A viewing without a day is only in All time. */
export function inPeriod(date: string | undefined, p: Period): boolean {
  if (!isDay(date)) return isAllTime(p);
  return (!p.from || date >= p.from) && (!p.to || date <= p.to);
}

/** The period in words: "Jan 1 – Dec 29, 2026", "Dec 1 – 29, 2026", "Dec 30, 2025 – Dec 29, 2026". Days after today aren't shown. */
export function periodText(p: Period, today: string): string {
  if (isAllTime(p)) return 'All time';
  // Up to today, unless the whole period is still to come.
  const to = p.from && p.from > today ? p.to : p.to && p.to < today ? p.to : today;
  if (!p.from) return `Up to ${formatDate(to)}`;
  if (!to) return `From ${formatDate(p.from)}`;
  if (p.from === to) return formatDate(to);
  const [fy, fm] = p.from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const short = (day: string) => formatDate(day).replace(/, \d+$/, '');
  if (fy === ty && fm === tm) return `${short(p.from)} – ${td}, ${ty}`;
  if (fy === ty) return `${short(p.from)} – ${short(to)}, ${ty}`;
  return `${formatDate(p.from)} – ${formatDate(to)}`;
}

/** The whole of one year (This year, Last year, or those dates chosen), which the Library can filter by. */
export function calendarYear(p: Period): number | undefined {
  if (!p.from || !p.to) return undefined;
  const y = p.from.slice(0, 4);
  return p.from === `${y}-01-01` && p.to === `${y}-12-31` ? +y : undefined;
}

// ---- the numbers ------------------------------------------------------------------------------

export type Unit = 'day' | 'month' | 'year';

/** One column of "Watched each month" (or day, or year). */
export interface Bucket {
  key: string; // YYYY-MM-DD, YYYY-MM or YYYY
  /** Under the column: "5", "Jan", "Jan ’26", "2024". */
  label: string;
  /** When the labels don't fit side by side: "J", "’24". */
  tiny: string;
  /** In the table and the tooltip: "Dec 5, 2026", "January 2026", "2024". */
  long: string;
  /** Movies watched to the end: the first time, and again. */
  fresh: number;
  rewatch: number;
  /** Episodes watched: the first time, and again. */
  epFresh: number;
  epRewatch: number;
}

/** A row of a top list. */
export interface Count {
  key: string;
  label: string;
  count: number;
  /** A person's page, or the Library showing those movies. */
  href: string;
}

export interface Stats {
  /** Different movies watched to the end (TV shows count apart). */
  movies: number;
  /** Viewings watched to the end, rewatches included. */
  times: number;
  /** Of those, the first time I watched that movie to the end. */
  fresh: number;
  rewatches: number;
  /** Running times, and the minutes watched of viewings I stopped. */
  minutes: number;
  /** Movies watched with no running time: they add no hours. */
  noRuntime: number;
  /** Movies and TV shows I stopped part way. */
  stopped: number;
  /** TV shows finished: their own viewing ended in the period. */
  showsFinished: number;
  /** Episodes watched, an episode watched again included. */
  episodes: number;
  /** Of those, watching an episode again. */
  episodeRewatches: number;
  /** TV shows I watched episodes of. */
  episodeShows: number;
  /** TV shows I watched episodes of that have no episode length: they add no hours. */
  noEpisodeLength: number;
  /** TV shows finished with no episodes ticked: they add no hours. */
  noEpisodes: number;
  /** Episodes without a day: they count only in All time. */
  undatedEpisodes: number;
  /** In All time: episodes without a day, which no column can show. */
  unbucketedEpisodes: number;
  /** Viewings watched to the end that have no day: they count only in All time. */
  undated: number;
  /** In All time: viewings without a day, which no column can show. */
  unbucketed: number;
  /** Movies and TV shows watched that I rated (`ratedShows` of them shows). */
  rated: number;
  ratedShows: number;
  average?: number;
  /** ½ to 5 stars, how many movies and TV shows at each. */
  ratings: { value: number; count: number }[];
  unit: Unit;
  buckets: Bucket[];
  directors: Count[];
  creators: Count[];
  actors: Count[];
  genres: Count[];
  countries: Count[];
  languages: Count[];
  decades: Count[];
  places: Count[];
  services: Count[];
  channels: Count[];
  cinemas: Count[];
  /** Viewings watched to the end that don't say where. */
  unplaced: number;
}

export interface StatsInput {
  /** Movies and TV shows. */
  movies: Movie[];
  /** Their own viewings (episodes are left out here: they come in `episodes`). */
  viewings: Viewing[];
  /** TV shows' episodes watched. */
  episodes?: Viewing[];
  people: Map<string, Person>;
  genreName: (id: string) => string | undefined;
}

const TOP = 10;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const dayCount = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

/** Columns from one day to another: days for up to 62 days, months for up to two years, then years. */
export function makeBuckets(from: string, to: string): { unit: Unit; buckets: Bucket[] } {
  const empty = { fresh: 0, rewatch: 0, epFresh: 0, epRewatch: 0 };
  if (dayCount(from, to) <= 62) {
    const buckets: Bucket[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const label = String(+d.slice(8));
      buckets.push({ key: d, label, tiny: label, long: formatDate(d), ...empty });
    }
    return { unit: 'day', buckets };
  }
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  const months = (ty - fy) * 12 + (tm - fm) + 1;
  if (months <= 24) {
    const buckets: Bucket[] = [];
    for (let i = 0; i < months; i++) {
      const key = addMonths(from.slice(0, 7), i);
      const m = +key.slice(5, 7);
      const label = months > 12 && (m === 1 || i === 0) ? `${MONTHS[m - 1]} ’${key.slice(2, 4)}` : MONTHS[m - 1];
      // Over more than a year, the short labels mark each January with its year: "D ’26 F M…".
      const tiny = months > 12 && m === 1 ? `’${key.slice(2, 4)}` : MONTHS[m - 1][0];
      buckets.push({ key, label, tiny, long: monthTitle(key), ...empty });
    }
    return { unit: 'month', buckets };
  }
  const buckets: Bucket[] = [];
  for (let y = fy; y <= ty; y++) buckets.push({ key: String(y), label: String(y), tiny: `’${String(y).slice(2)}`, long: String(y), ...empty });
  return { unit: 'year', buckets };
}

/** A rating as the stars have it (½ to 5 in halves), or nothing. */
function stars(r: number | undefined): number | undefined {
  if (typeof r !== 'number' || !Number.isFinite(r)) return undefined;
  const v = Math.round(r * 2) / 2;
  return v >= 0.5 && v <= 5 ? v : undefined;
}

/** The most counted first, ties A to Z; ten of them. */
function top(counts: Map<string, { label: string; count: number; href: string }>, n = TOP): Count[] {
  return [...counts]
    .map(([key, c]) => ({ key, ...c }))
    .sort((a, b) => b.count - a.count || collator.compare(a.label, b.label))
    .slice(0, n);
}

/** Stats for a period: movies and TV shows, or one kind (`kind`). */
export function computeStats(input: StatsInput, period: Period, today: string, kind?: KindFilter): Stats {
  const movieById = new Map(input.movies.filter((m) => !m.deleted && ofKind(m, kind)).map((m) => [m.id, m]));
  const show = (v: Viewing) => isShow(movieById.get(v.movieId));
  const live = input.viewings.filter((v) => !v.deleted && !isEpisode(v) && movieById.has(v.movieId));
  const liveEpisodes = (input.episodes ?? []).filter((v) => !v.deleted && isEpisode(v) && show(v));
  const rewatch = rewatchIds(live);
  const again = episodeRewatchIds(liveEpisodes);
  const all = isAllTime(period);
  const inP = live.filter((v) => inPeriod(v.date, period));
  const finished = inP.filter(isFinished);
  const stoppedViewings = inP.filter(isStopped);
  const films = finished.filter((v) => !show(v));
  const episodes = liveEpisodes.filter((v) => inPeriod(v.date, period));
  const unique = (list: Viewing[]) => [...new Set(list.map((v) => v.movieId))].map((id) => movieById.get(id)!);
  const finishedShows = unique(finished.filter(show));
  const episodeShows = unique(episodes);
  // What was watched in the period: movies watched to the end, shows finished or with episodes watched.
  const watched = [...unique(films), ...new Set([...finishedShows, ...episodeShows])];

  const rewatches = films.filter((v) => rewatch.has(v.id)).length;
  const episodeRewatches = episodes.filter((v) => again.has(v.id)).length;
  const runtime = (m: Movie | undefined) => (m?.runtimeMinutes && m.runtimeMinutes > 0 ? m.runtimeMinutes : 0);
  const minutes =
    [...films, ...stoppedViewings.filter((v) => !show(v))].reduce((sum, v) => sum + minutesWatched(v, movieById.get(v.movieId)), 0) +
    episodes.reduce((sum, v) => sum + runtime(movieById.get(v.movieId)), 0);
  const ticked = new Set(liveEpisodes.map((v) => v.movieId));

  // One rating a movie: the latest given that day in the period, else my rating now.
  const latestRated = new Map<string, number>();
  for (const v of sortViewings(finished)) {
    const r = stars(v.rating);
    if (r !== undefined) latestRated.set(v.movieId, r);
  }
  const ratingCounts = new Map<number, number>();
  let ratingSum = 0;
  let rated = 0;
  let ratedShows = 0;
  for (const m of watched) {
    const r = latestRated.get(m.id) ?? stars(m.rating);
    if (r === undefined) continue;
    ratingCounts.set(r, (ratingCounts.get(r) ?? 0) + 1);
    ratingSum += r;
    rated++;
    if (isShow(m)) ratedShows++;
  }

  // Columns: the period's days, or for All time from the first day logged to today.
  const days = [...films, ...episodes].map((v) => v.date).filter(isDay);
  const first = days.reduce((a, b) => (b < a ? b : a), today);
  const last = days.reduce((a, b) => (b > a ? b : a), today);
  const { unit, buckets } = makeBuckets(period.from ?? first, period.to ?? last);
  const byKey = new Map(buckets.map((b) => [b.key, b]));
  const keyOf = (d: string) => (unit === 'day' ? d : unit === 'month' ? d.slice(0, 7) : d.slice(0, 4));
  let unbucketed = 0;
  for (const v of films) {
    const b = isDay(v.date) ? byKey.get(keyOf(v.date)) : undefined;
    if (!b) unbucketed++;
    else if (rewatch.has(v.id)) b.rewatch++;
    else b.fresh++;
  }
  let unbucketedEpisodes = 0;
  for (const v of episodes) {
    const b = isDay(v.date) ? byKey.get(keyOf(v.date)) : undefined;
    if (!b) unbucketedEpisodes++;
    else if (again.has(v.id)) b.epRewatch++;
    else b.epFresh++;
  }

  // Top lists: how many of the movies watched in the period have each.
  const year = calendarYear(period);
  const narrow = (year ? `&year=${year}` : '&show=watched') + (kind ? `&type=${kind}` : '');
  const libraryHref = (key: FilterKey, value: string) => `#/library?${key}=${encodeURIComponent(value)}${narrow}`;
  const ctx: BrowseContext = { viewingsOf: () => [], genreName: input.genreName, tagName: () => undefined };
  const people = (pick: (m: Movie) => string[]) => {
    const counts = new Map<string, { label: string; count: number; href: string }>();
    for (const m of watched) {
      for (const id of new Set(pick(m))) {
        const p = input.people.get(id);
        if (!p || p.deleted) continue;
        const c = counts.get(id) ?? { label: p.name, count: 0, href: `#/person/${encodeURIComponent(id)}` };
        c.count++;
        counts.set(id, c);
      }
    }
    return top(counts);
  };
  const values = (key: 'genre' | 'country' | 'language' | 'decade') => {
    const counts = new Map<string, { label: string; count: number; href: string }>();
    for (const m of watched) {
      for (const value of new Set(valuesOf(m, key, ctx))) {
        if (!value || (key === 'genre' && input.genreName(value) === undefined)) continue;
        const c = counts.get(value) ?? { label: filterLabel(key, value, ctx), count: 0, href: libraryHref(key, value) };
        c.count++;
        counts.set(value, c);
      }
    }
    return top(counts);
  };

  // Where: each viewing watched to the end, by its place, then by service, channel or cinema.
  const placeCounts = new Map<string, { label: string; count: number; href: string }>();
  let unplaced = 0;
  for (const v of finished) {
    if (!v.place || !(v.place in PLACE_LABEL)) {
      unplaced++;
      continue;
    }
    const c = placeCounts.get(v.place) ?? { label: PLACE_LABEL[v.place], count: 0, href: libraryHref('place', v.place) };
    c.count++;
    placeCounts.set(v.place, c);
  }
  const order = (p: string) => PLACES.findIndex((x) => x.value === p);
  const places = [...placeCounts]
    .map(([key, c]) => ({ key, ...c }))
    .sort((a, b) => b.count - a.count || order(a.key) - order(b.key));
  const named = (place: Place, field: 'service' | 'venue') => {
    // The same name written differently ("netflix", "Netflix ") counts as one, shown as most often
    // written (as sameName matches them, and as the Library's filter does).
    const groups = new Map<string, { names: Map<string, number>; count: number }>();
    for (const v of finished) {
      const name = v.place === place ? v[field]?.trim() : undefined;
      if (!name) continue;
      const g = groups.get(name.toLowerCase()) ?? { names: new Map<string, number>(), count: 0 };
      g.names.set(name, (g.names.get(name) ?? 0) + 1);
      g.count++;
      groups.set(name.toLowerCase(), g);
    }
    const counts = new Map<string, { label: string; count: number; href: string }>();
    for (const [key, g] of groups) {
      const name = [...g.names].sort((a, b) => b[1] - a[1])[0][0];
      counts.set(key, { label: name, count: g.count, href: libraryHref('service', name) });
    }
    return top(counts);
  };

  return {
    movies: unique(films).length,
    times: films.length,
    fresh: films.length - rewatches,
    rewatches,
    minutes,
    noRuntime: unique(films).filter((m) => !runtime(m)).length,
    stopped: new Set(stoppedViewings.map((v) => v.movieId)).size,
    showsFinished: finishedShows.length,
    episodes: episodes.length,
    episodeRewatches,
    episodeShows: episodeShows.length,
    noEpisodeLength: episodeShows.filter((m) => !runtime(m)).length,
    noEpisodes: finishedShows.filter((m) => !ticked.has(m.id)).length,
    undatedEpisodes: all ? 0 : liveEpisodes.filter((v) => !isDay(v.date)).length,
    unbucketedEpisodes,
    undated: all ? 0 : live.filter((v) => isFinished(v) && !isDay(v.date)).length,
    unbucketed,
    rated,
    ratedShows,
    average: rated ? ratingSum / rated : undefined,
    ratings: Array.from({ length: 10 }, (_, i) => ({ value: (i + 1) / 2, count: ratingCounts.get((i + 1) / 2) ?? 0 })),
    unit,
    buckets,
    directors: people((m) => m.directorIds ?? []),
    creators: people((m) => m.creatorIds ?? []),
    actors: people((m) => (m.cast ?? []).map((c) => c.personId)),
    genres: values('genre'),
    countries: values('country'),
    languages: values('language'),
    decades: values('decade'),
    places,
    services: named('streaming', 'service'),
    channels: named('tv', 'service'),
    cinemas: named('cinema', 'venue'),
    unplaced,
  };
}

// ---- words ------------------------------------------------------------------------------------

/** "11.7", "137": one decimal under a hundred hours. */
export function hoursText(minutes: number): string {
  if (minutes <= 0) return '0';
  const h = minutes / 60;
  return h < 99.95 ? h.toFixed(1).replace(/\.0$/, '') : Math.round(h).toLocaleString('en-US');
}

/** "½", "1", "4½": a column of the ratings chart. */
export const starLabel = (v: number): string => `${Math.floor(v) || ''}${v % 1 ? '½' : ''}`;
