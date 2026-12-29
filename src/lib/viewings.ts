// What's worked out from viewings rather than stored: a movie's status, which viewings are
// rewatches, and how many minutes were watched. Changing a status (transition) works out which
// viewings to add, change or remove, as Reading Log does with its read-throughs.
import { PLACE_LABEL, STATUS_LABEL } from './constants';
import { isShow, progressText } from './shows';
import type { Movie, Place, Status, Viewing, ViewingOutcome } from './types';
import { formatDate, newId } from './util';

/** Started and not finished yet. */
export const isWatching = (v: Viewing): boolean => v.outcome === 'watching';

/** Stopped part way for good. Before schema 3, a stopped viewing only had stoppedAtMinutes. */
export const isStopped = (v: Viewing): boolean =>
  v.outcome === 'stopped' || (!v.outcome && v.stoppedAtMinutes !== undefined && v.stoppedAtMinutes !== null);

export const isFinished = (v: Viewing): boolean => !isWatching(v) && !isStopped(v);

/**
 * A movie's status, following the latest thing that happened to it, as in Reading Log:
 * - Currently watching while a viewing is in progress (a rewatch too);
 * - Want to watch while it's on the watchlist, if it went there after the last viewing was
 *   logged (a watched movie can go back on it, to watch again; an older watchlist mark from
 *   another device doesn't hide a viewing logged since);
 * - otherwise from the latest viewing: Watched if I finished it, Didn't finish if I stopped
 *   part way (a rewatch I gave up on too; the earlier viewing still counts as watched);
 * - none of these for a movie added without a status.
 */
export function movieStatus(movie: Pick<Movie, 'watchlistAt'>, viewings: Viewing[]): Status {
  const live = sortViewings(viewings.filter((v) => !v.deleted));
  if (live.some(isWatching)) return 'watching';
  const lastLogged = live.reduce((latest, v) => (v.createdAt > latest ? v.createdAt : latest), '');
  if (movie.watchlistAt && movie.watchlistAt > lastLogged) return 'want';
  const last = live.at(-1);
  if (!last) return 'none';
  return isStopped(last) ? 'stopped' : 'watched';
}

/**
 * Oldest first. Viewings without a date count as the earliest (old ones logged later);
 * ties keep the order they were logged in.
 */
export function sortViewings(viewings: Viewing[]): Viewing[] {
  return [...viewings].sort(
    (a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

/** The viewing in progress, if there is one (the latest, should another device have started one too). */
export function activeViewing(viewings: Viewing[]): Viewing | undefined {
  return sortViewings(viewings.filter((v) => !v.deleted && isWatching(v))).at(-1);
}

/** Ids of the viewings that are rewatches: a finished viewing of the same movie came before. */
export function rewatchIds(viewings: Viewing[]): Set<string> {
  const out = new Set<string>();
  const seen = new Set<string>();
  for (const v of sortViewings(viewings.filter((x) => !x.deleted))) {
    if (seen.has(v.movieId)) out.add(v.id);
    if (isFinished(v)) seen.add(v.movieId);
  }
  return out;
}

/**
 * Minutes watched in a viewing: the runtime, or only as far as I got when stopped or still
 * watching (nothing when that isn't known).
 */
export function minutesWatched(v: Viewing, movie: Movie | undefined): number {
  const runtime = movie?.runtimeMinutes ?? 0;
  if (isFinished(v)) return runtime;
  const got = v.stoppedAtMinutes ?? 0;
  return Math.max(0, Math.min(got, runtime || got));
}

// ---- a viewing's details ------------------------------------------------------

/** What a viewing can say besides its day and how it went. */
export const DETAIL_KEYS = ['place', 'service', 'venue', 'with', 'format', 'rating', 'note'] as const;
export type ViewingDetails = Pick<Viewing, (typeof DETAIL_KEYS)[number]>;

/** Where, who with, format, the rating that day and the note of a viewing. */
export function detailsOf(v: Viewing): ViewingDetails {
  const out: Record<string, unknown> = {};
  for (const k of DETAIL_KEYS) if (v[k] !== undefined && v[k] !== '') out[k] = v[k];
  return out as ViewingDetails;
}

/** The viewing with these details in place of its own (any not given are cleared). */
export function withDetails(v: Viewing, details: ViewingDetails): Viewing {
  const out: Record<string, unknown> = { ...v };
  for (const k of DETAIL_KEYS) delete out[k];
  return tidy({ ...(out as unknown as Viewing), ...details });
}

/** What the viewing sheet gives back when editing one viewing. */
export interface ViewingEdit {
  /** Unset: finished. */
  outcome?: ViewingOutcome;
  /** Unset: don't remember. */
  date?: string;
  /** How far I got; kept only when not finished. Minutes for a movie, season and episode for a show. */
  minutes?: number;
  season?: number;
  episode?: number;
  details: ViewingDetails;
}

/** The viewing without how far it got (once finished). */
function withoutProgress(v: Viewing): Viewing {
  const { stoppedAtMinutes: _m, stoppedAtSeason: _s, stoppedAtEpisode: _e, ...rest } = v;
  return rest as Viewing;
}

/** One viewing after editing it in the sheet. Fields this version doesn't know stay. */
export function editViewing(v: Viewing, e: ViewingEdit): Viewing {
  const { outcome: _o, date: _d, ...rest } = withoutProgress(v);
  const far = e.outcome ? { stoppedAtMinutes: e.minutes, stoppedAtSeason: e.season, stoppedAtEpisode: e.episode } : {};
  const next = tidy({ ...(rest as Viewing), date: e.date, outcome: e.outcome, ...far });
  return withDetails(next, e.details);
}

/**
 * The movie's rating once a viewing is saved. The movie's rating is my opinion now; a viewing
 * keeps what I thought that day. So a rating newly given to the latest viewing becomes the
 * movie's, while an older viewing, an unchanged rating or none leave the movie's as it is.
 */
export function ratingAfter(movie: Movie, viewings: Viewing[], saved: Viewing, before?: Viewing): number | undefined {
  if (saved.rating === undefined || saved.rating === before?.rating) return movie.rating;
  const others = viewings.filter((v) => !v.deleted && v.id !== saved.id);
  return sortViewings([...others, saved]).at(-1)?.id === saved.id ? saved.rating : movie.rating;
}

// ---- changing a status ---------------------------------------------------------

export interface StatusChange {
  /** The movie with its watchlist mark or rating changed, when they change. */
  movie?: Movie;
  upsert: Viewing[];
  remove: Viewing[];
}

export interface StatusDetails {
  /** The day (YYYY-MM-DD) it was watched, started or stopped; unset: don't remember. */
  date?: string;
  /** How far I got, for Didn't finish: minutes into a movie, or a show's season and episode. */
  minutes?: number;
  season?: number;
  episode?: number;
  /** Where, who with, format, rating that day, note. When given, they replace the in-progress viewing's. */
  fields?: ViewingDetails;
}

/**
 * What changes to reach `target`:
 * - Want to watch: on the watchlist; a viewing in progress is dropped (earlier ones stay, so a
 *   watched movie can wait there to be watched again);
 * - Currently watching: starts a viewing (a rewatch when watched before);
 * - Watched: finishes the viewing in progress, or logs a finished one (again, when watched before);
 * - Didn't finish: stops the viewing in progress, or logs a stopped one;
 * - none: off the watchlist, or the viewing in progress dropped. Finished and stopped viewings
 *   are only ever removed one by one, from the movie's page.
 * Watching, Watched and Didn't finish take the movie off the watchlist, and a rating given that
 * day becomes the movie's (see ratingAfter).
 */
export function transition(movie: Movie, viewings: Viewing[], target: Status, details: StatusDetails, now: string): StatusChange {
  const status = movieStatus(movie, viewings);
  const active = activeViewing(viewings);
  const offWatchlist = (): Movie | undefined => {
    if (!movie.watchlistAt) return undefined;
    const { watchlistAt: _, ...rest } = movie;
    return rest;
  };
  const create = (outcome?: ViewingOutcome, extra: Partial<Viewing> = {}): Viewing =>
    withDetails(
      tidy({ id: newId(), createdAt: now, updatedAt: now, movieId: movie.id, date: details.date, outcome, ...extra }),
      details.fields ?? {},
    );
  const update = (v: Viewing, changes: Partial<Viewing>): Viewing => {
    const next = tidy({ ...v, ...changes, updatedAt: now });
    return details.fields ? withDetails(next, details.fields) : next;
  };
  /** A viewing logged, finished or stopped: off the watchlist, and the rating that day followed. */
  const logged = (v: Viewing, before?: Viewing): StatusChange => {
    let changed = offWatchlist();
    const rating = ratingAfter(movie, viewings, v, before);
    if (rating !== movie.rating) changed = { ...(changed ?? movie), rating };
    return { movie: changed, upsert: [v], remove: [] };
  };

  switch (target) {
    case 'want':
      if (status === 'want') return none();
      return { movie: { ...movie, watchlistAt: now }, upsert: [], remove: active ? [active] : [] };
    case 'watching':
      if (active) return none();
      // How far I already am, when I said: minutes into a movie, or a show's season and episode.
      return logged(
        create('watching', { stoppedAtMinutes: details.minutes, stoppedAtSeason: details.season, stoppedAtEpisode: details.episode }),
      );
    case 'watched': {
      if (!active) return logged(create());
      const { outcome: _o, ...rest } = withoutProgress(active);
      return logged(update(rest as Viewing, { date: details.date }), active);
    }
    case 'stopped': {
      // Where I stopped: as given, else as far as the viewing in progress had got.
      const far = {
        stoppedAtMinutes: details.minutes ?? active?.stoppedAtMinutes,
        stoppedAtSeason: details.season ?? active?.stoppedAtSeason,
        stoppedAtEpisode: details.episode ?? active?.stoppedAtEpisode,
      };
      if (!active) return logged(create('stopped', far));
      return logged(update(active, { outcome: 'stopped', date: details.date, ...far }), active);
    }
    case 'none':
      if (status === 'want') return { movie: offWatchlist(), upsert: [], remove: [] };
      if (status === 'watching' && active) return { upsert: [], remove: [active] };
      return none();
  }
}

function none(): StatusChange {
  return { upsert: [], remove: [] };
}

/** Without empty fields, so library.json stays tidy. */
export function tidy(v: Viewing): Viewing {
  const out: Record<string, unknown> = { ...v };
  for (const [k, value] of Object.entries(out)) if (value === undefined || value === '') delete out[k];
  return out as unknown as Viewing;
}

// ---- helping to fill in the viewing sheet ---------------------------------------

/** Same name, whatever the capitals and spaces around it. */
export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Newest change first: the order in which earlier answers are offered. */
const recentFirst = (viewings: Viewing[]) =>
  viewings.filter((v) => !v.deleted).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

/** Once each, keeping the first spelling met. */
function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, string>();
  for (const n of names) {
    const name = n.trim();
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  }
  return [...seen.values()];
}

/**
 * Earlier answers for a field, the most recently used first. With `place`, only from viewings
 * there: streaming services and TV channels share the `service` field but are offered apart.
 */
export function suggestions(viewings: Viewing[], key: 'service' | 'venue' | 'with', place?: Place): string[] {
  return uniqueNames(
    recentFirst(viewings)
      .filter((v) => !place || v.place === place)
      .map((v) => v[key] ?? ''),
  );
}

/** "Sam, Lou" → ["Sam", "Lou"]. */
export function splitPeople(text: string | undefined): string[] {
  return uniqueNames((text ?? '').split(','));
}

export function joinPeople(names: string[]): string | undefined {
  const list = uniqueNames(names);
  return list.length ? list.join(', ') : undefined;
}

/** Everyone watched with before, one by one, the most recently seen first. */
export function companions(viewings: Viewing[]): string[] {
  return uniqueNames(recentFirst(viewings).flatMap((v) => splitPeople(v.with)));
}

/** Offered for streaming besides the ones used before. */
export const STREAMING_SERVICES = [
  'Netflix',
  'Prime Video',
  'Disney+',
  'Apple TV+',
  'Max',
  'Paramount+',
  'MUBI',
  'Criterion Channel',
  'Crunchyroll',
  'YouTube',
];

/** The formats offered as buttons; others are kept as typed. Stored together: "IMAX, Subtitled". */
export const FORMATS = ['IMAX', '3D', 'Dubbed', 'Subtitled'];

export function splitFormat(format: string | undefined): { chosen: string[]; other: string } {
  const parts = (format ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  const known = (p: string) => FORMATS.find((f) => f.toLowerCase() === p.toLowerCase());
  return {
    chosen: FORMATS.filter((f) => parts.some((p) => known(p) === f)),
    other: parts.filter((p) => !known(p)).join(', '),
  };
}

export function joinFormat(chosen: string[], other: string): string | undefined {
  const all = [...FORMATS.filter((f) => chosen.includes(f)), ...other.split(',').map((p) => p.trim()).filter(Boolean)];
  return all.length ? all.join(', ') : undefined;
}

/**
 * A movie's status in a few words, for rows in the Library and on lists: when it was last watched,
 * started or added to the watchlist.
 */
export function statusLine(movie: Movie, viewings: Viewing[], status: Status): string {
  const vs = viewings.filter((v) => !v.deleted);
  if (status === 'watching') {
    const v = activeViewing(vs);
    // A show: how far I am says more than the day I started.
    const far = v && isShow(movie) ? progressText(v, movie) : undefined;
    if (far) return `Up to ${far}`;
    return v?.date ? `Started ${formatDate(v.date)}` : 'Currently watching';
  }
  if (status === 'want') return `Added ${formatDate((movie.watchlistAt ?? movie.createdAt).slice(0, 10))}`;
  const last = sortViewings(vs.filter(isFinished)).at(-1);
  if (last) return last.date ? `Watched ${formatDate(last.date)}` : 'Watched';
  return STATUS_LABEL[status];
}

/** The movies watched all the way through at least once. */
export function watchedMovieIds(viewings: Viewing[]): Set<string> {
  return new Set(viewings.filter((v) => !v.deleted && isFinished(v)).map((v) => v.movieId));
}

/** Where and how, in a few words: "Cinema: Odeon · with Anna · IMAX". */
export function whereLine(v: Viewing): string {
  const name = v.place === 'cinema' ? v.venue?.trim() : v.place === 'streaming' || v.place === 'tv' ? v.service?.trim() : undefined;
  const where = v.place ? `${PLACE_LABEL[v.place] ?? v.place}${name ? `: ${name}` : ''}` : '';
  return [where, v.with?.trim() ? `with ${v.with.trim()}` : '', v.format?.trim() ?? ''].filter(Boolean).join(' · ');
}
