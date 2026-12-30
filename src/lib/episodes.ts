// Seasons and episodes of a TV show (phase 6 step 2).
//
// Each episode watched is a viewing of the show with its `season` and `episode` (isEpisode). Those
// stay out of the show's status, its viewings list, the diary, Home and Stats (library.viewings
// leaves them out), so a show is Watched only when I finish it. How far I am is the viewing in
// progress's season and episode, as in step 1; ticking episodes moves it on (markEpisodes).
//
// The episode list comes from TVmaze (tvmaze.ts) and is kept on this device only (db.episodeLists);
// the show keeps how many episodes each season has (`seasons`), so "5 of 10" works offline and on
// every device, and the episodes can be numbered without their titles.
import type { Progress } from './shows';
import type { Movie, SeasonCount, Viewing } from './types';
import { newId } from './util';
import { activeViewing, sortViewings, tidy, transition } from './viewings';

/** One episode as TVmaze lists it. */
export interface EpisodeInfo {
  season: number;
  number: number;
  name?: string;
  /** YYYY-MM-DD, the day it first aired. */
  airdate?: string;
  runtime?: number;
}

export interface SeasonInfo {
  number: number;
  name?: string;
  premiereDate?: string;
  endDate?: string;
}

/** A show's episode list, kept on the device (db.episodeLists), keyed by TVmaze's number. */
export interface EpisodeList {
  tvmazeId: number;
  /** When it was fetched (ISO), to fetch it again when it's old (isStale). */
  fetchedAt: string;
  /** TVmaze says the show has ended: its last episode finishes it. */
  ended: boolean;
  seasons: SeasonInfo[];
  /** Regular episodes only, in order (specials have no number). */
  episodes: EpisodeInfo[];
}

/** An episode's place: season and episode number. */
export interface Ep {
  season: number;
  episode: number;
}

export const isEpisode = (v: Pick<Viewing, 'season' | 'episode'>): boolean => v.season != null && v.episode != null;
export const epOf = (v: Viewing): Ep => ({ season: v.season!, episode: v.episode! });
export const epOfInfo = (e: EpisodeInfo): Ep => ({ season: e.season, episode: e.number });
export const epKey = (e: Ep): string => `${e.season}:${e.episode}`;
export const compareEp = (a: Ep, b: Ep): number => a.season - b.season || a.episode - b.episode;
export const sameEp = (a: Ep, b: Ep): boolean => a.season === b.season && a.episode === b.episode;

/** A list is fetched again after a day while the show runs, after a month once it has ended. */
export function isStale(list: EpisodeList, now: Date): boolean {
  const age = now.getTime() - new Date(list.fetchedAt).getTime();
  return !(age >= 0) || age > (list.ended ? 30 : 1) * 24 * 60 * 60 * 1000;
}

/** How many episodes each season has, from a list. */
export function seasonCounts(list: EpisodeList): SeasonCount[] {
  const counts = new Map<number, number>();
  for (const e of list.episodes) counts.set(e.season, (counts.get(e.season) ?? 0) + 1);
  return [...counts].sort((a, b) => a[0] - b[0]).map(([number, episodes]) => ({ number, episodes }));
}

export function sameSeasons(a: SeasonCount[] | undefined, b: SeasonCount[] | undefined): boolean {
  if (!a?.length || !b?.length) return !a?.length && !b?.length;
  return a.length === b.length && a.every((s, i) => s.number === b[i].number && s.episodes === b[i].episodes);
}

/**
 * Every episode in order: the list's, else numbered from the counts saved with the show (no
 * titles), so ticking works before the list has arrived on this device.
 */
export function allEpisodes(show: Pick<Movie, 'seasons'>, list?: EpisodeList): EpisodeInfo[] {
  if (list?.episodes.length) return list.episodes;
  const out: EpisodeInfo[] = [];
  for (const s of show.seasons ?? []) for (let n = 1; n <= s.episodes; n++) out.push({ season: s.number, number: n });
  return out;
}

/** The episodes I've watched at least once, by epKey. */
export function seenKeys(episodeViewings: Viewing[]): Set<string> {
  return new Set(episodeViewings.filter((v) => !v.deleted && isEpisode(v)).map((v) => epKey(epOf(v))));
}

export interface SeasonRow {
  number: number;
  name?: string;
  /** The year it began, when known. */
  year?: string;
  episodes: EpisodeInfo[];
  /** How many of its episodes I've watched. */
  seen: number;
}

/** The seasons, each with its episodes and how many I've seen ("Season 2: 5 of 10"). */
export function seasonRows(episodes: EpisodeInfo[], seen: Set<string>, list?: EpisodeList): SeasonRow[] {
  const rows = new Map<number, SeasonRow>();
  for (const e of episodes) {
    let row = rows.get(e.season);
    if (!row) {
      const info = list?.seasons.find((s) => s.number === e.season);
      row = { number: e.season, name: info?.name, year: (info?.premiereDate ?? e.airdate)?.slice(0, 4), episodes: [], seen: 0 };
      rows.set(e.season, row);
    }
    row.episodes.push(e);
    if (seen.has(epKey(epOfInfo(e)))) row.seen++;
  }
  return [...rows.values()].sort((a, b) => a.number - b.number);
}

/**
 * The next episode to watch: the one after how far I am (a season alone means its first episode),
 * else the first. Undefined after the last one listed.
 */
export function nextEpisode(episodes: EpisodeInfo[], far: Progress | undefined): EpisodeInfo | undefined {
  if (!far?.season) return episodes[0];
  const at: Ep = { season: far.season, episode: far.episode ?? 0 };
  return episodes.find((e) => compareEp(epOfInfo(e), at) > 0);
}

export interface EpisodeChange {
  upsert: Viewing[];
  remove: Viewing[];
  /** The show, when it came off the watchlist. */
  movie?: Movie;
  /** How many episodes were logged. */
  logged: number;
  /** It wasn't being watched, and now is. */
  started: boolean;
  /** That was the last episode of a show that has ended: it's Watched. */
  finished: boolean;
}

export interface MarkOptions {
  /** The day (YYYY-MM-DD) I watched them; unset: don't remember. */
  date?: string;
  /** Leave out the episodes already watched (marking several); one episode is logged again. */
  skipSeen?: boolean;
  /** The show's last episode, and whether the show has ended (then the last episode finishes it). */
  last?: Ep;
  ended: boolean;
  now: string;
}

/**
 * Logs these episodes as watched, each a viewing of the show with its season and episode. A show I'm
 * not watching starts (Currently watching, off the watchlist), from that day; how far I am moves on
 * to the furthest episode logged; the last episode of a show that has ended finishes it (Watched,
 * that day). `viewings` are the show's own viewings, `episodeViewings` its episodes.
 */
export function markEpisodes(show: Movie, viewings: Viewing[], episodeViewings: Viewing[], eps: Ep[], o: MarkOptions): EpisodeChange {
  const seen = seenKeys(episodeViewings);
  const unique = new Map<string, Ep>();
  for (const e of eps) if (!(o.skipSeen && seen.has(epKey(e)))) unique.set(epKey(e), e);
  const todo = [...unique.values()].sort(compareEp);
  const out: EpisodeChange = { upsert: [], remove: [], logged: 0, started: false, finished: false };
  if (!todo.length) return out;

  out.upsert = todo.map((e) =>
    tidy({ id: newId(), createdAt: o.now, updatedAt: o.now, movieId: show.id, date: o.date, season: e.season, episode: e.episode }),
  );
  out.logged = todo.length;

  let movie = show;
  let vs = viewings.filter((v) => !v.deleted);
  const furthest = todo[todo.length - 1];
  let active = activeViewing(vs);
  if (!active) {
    const start = transition(movie, vs, 'watching', { date: o.date, season: furthest.season, episode: furthest.episode }, o.now);
    active = start.upsert[0];
    if (start.movie) movie = out.movie = start.movie;
    vs = [...vs, active];
    out.started = true;
  } else {
    const at: Ep = { season: active.stoppedAtSeason ?? 0, episode: active.stoppedAtEpisode ?? 0 };
    if (!active.stoppedAtSeason || compareEp(furthest, at) > 0) {
      const moved: Viewing = tidy({ ...active, stoppedAtSeason: furthest.season, stoppedAtEpisode: furthest.episode, updatedAt: o.now });
      vs = vs.map((v) => (v.id === moved.id ? moved : v));
      active = moved;
    } else {
      active = undefined; // unchanged
    }
  }

  if (o.ended && o.last && todo.some((e) => sameEp(e, o.last!))) {
    const finish = transition(movie, vs, 'watched', { date: o.date }, o.now);
    if (finish.upsert[0]) {
      active = finish.upsert[0];
      if (finish.movie) movie = out.movie = finish.movie;
      out.finished = true;
    }
  }
  if (active) out.upsert.push(active);
  return out;
}

/**
 * Unticks an episode: every viewing of it goes. When how far I am pointed at it, that moves back to
 * the furthest episode still ticked before it (or is cleared). The show's status doesn't change.
 */
export function unmarkEpisode(viewings: Viewing[], episodeViewings: Viewing[], ep: Ep, now: string): { upsert: Viewing[]; remove: Viewing[] } {
  const live = episodeViewings.filter((v) => !v.deleted && isEpisode(v));
  const remove = live.filter((v) => sameEp(epOf(v), ep));
  if (!remove.length) return { upsert: [], remove: [] };
  const active = activeViewing(viewings.filter((v) => !v.deleted));
  if (!active || active.stoppedAtSeason !== ep.season || active.stoppedAtEpisode !== ep.episode) return { upsert: [], remove };
  const before = live
    .map(epOf)
    .filter((e) => compareEp(e, ep) < 0)
    .sort(compareEp)
    .at(-1);
  const moved = tidy({ ...active, stoppedAtSeason: before?.season, stoppedAtEpisode: before?.episode, updatedAt: now });
  return { upsert: [moved], remove };
}

/** "season 2, episode 5", for messages and labels. */
export const epText = (e: Ep): string => `season ${e.season}, episode ${e.episode}`;

/**
 * Said when Watched did nothing because, once the latest came from GitHub, the episode was no longer
 * up next (another device moved the show on).
 */
export function changedElsewhere(title: string, next?: EpisodeInfo): string {
  const then = next ? ` Up next is now ${epText({ season: next.season, episode: next.number })}.` : '';
  return `Nothing was marked, because “${title}” changed on another device.${then}`;
}

/**
 * Several episodes in words, in order: "Season 2, episode 5", "Season 1, episodes 1–4, 6",
 * "Season 1, episodes 7, 8; season 2, episode 1". The same episode twice is said once.
 */
export function episodesText(eps: Ep[]): string {
  const bySeason = new Map<number, number[]>();
  for (const e of [...eps].sort(compareEp)) {
    const list = bySeason.get(e.season) ?? [];
    if (list.at(-1) !== e.episode) list.push(e.episode);
    bySeason.set(e.season, list);
  }
  const parts = [...bySeason].map(([season, list]) => {
    const runs: string[] = [];
    for (let i = 0; i < list.length; ) {
      let j = i;
      while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
      runs.push(j === i ? String(list[i]) : j === i + 1 ? `${list[i]}, ${list[j]}` : `${list[i]}–${list[j]}`);
      i = j + 1;
    }
    return `season ${season}, ${list.length === 1 ? 'episode' : 'episodes'} ${runs.join(', ')}`;
  });
  const text = parts.join('; ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Episode viewings that watch an episode again: one of the same show, season and episode came
 * before (by day, then when logged). Episodes count apart from the show's own viewings.
 */
export function episodeRewatchIds(episodeViewings: Viewing[]): Set<string> {
  const out = new Set<string>();
  const seen = new Set<string>();
  for (const v of sortViewings(episodeViewings.filter((x) => !x.deleted && isEpisode(x)))) {
    const key = `${v.movieId} ${epKey(epOf(v))}`;
    if (seen.has(key)) out.add(v.id);
    seen.add(key);
  }
  return out;
}

/** The titles in a kept episode list, by "season:episode" (only the episodes that have one). */
export function namesOf(list: EpisodeList | undefined): Map<string, string> {
  return new Map((list?.episodes ?? []).filter((e) => e.name).map((e) => [epKey(epOfInfo(e)), e.name!]));
}

/** " today", " yesterday", " on Dec 3, 2026", or nothing when the day isn't known (after "watched"). */
export function dayWords(date: string | undefined, todayIs: string, yesterdayIs: string, format: (d: string) => string): string {
  if (!date) return '';
  if (date === todayIs) return ' today';
  if (date === yesterdayIs) return ' yesterday';
  return ` on ${format(date)}`;
}

/**
 * The message after ticking episodes: what was marked ("Marked season 1, episode 2 as watched
 * today"), then what that did to the show.
 */
export function markedMessage(what: string, title: string, r: { started: boolean; finished: boolean }): string {
  if (r.finished) return `${what}. That was the last episode, so “${title}” is marked as watched.`;
  if (r.started) return `${what}, and “${title}” as currently watching.`;
  return `${what}.`;
}
