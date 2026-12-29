// TV shows' seasons and episodes from TVmaze (api.tvmaze.com): free, no key, no account, readable from
// any web page. Its data is CC BY-SA, so the show page and Settings credit it and link back. Only a
// show's TVmaze number, IMDb number or title is ever sent; no cookies, no referrer. TVmaze allows about
// 20 calls in 10 seconds: a show page makes at most three, and only when its list is missing or old
// (isStale in episodes.ts).
import { isStale, type EpisodeInfo, type EpisodeList, type SeasonInfo } from './episodes';
import type { Movie } from './types';
import { normalize } from './util';

export const TVMAZE_API = 'https://api.tvmaze.com';
/** The show's page on TVmaze, for the credit. */
export const tvmazeUrl = (id: number): string => `https://www.tvmaze.com/shows/${id}`;

/** Something went wrong asking TVmaze; the message is for people. */
export class TvmazeError extends Error {}
const UNREACHABLE = 'Couldn’t reach TVmaze for the episode list. Check the connection and try again.';
const BUSY = 'TVmaze is busy right now. Try again in a minute.';
const PROBLEM = 'TVmaze answered with a problem. Try again later.';

/** The parts of TVmaze's answers this app reads. */
export interface TvmazeShow {
  id: number;
  name: string;
  premiered?: string | null;
  status?: string;
  _embedded?: { seasons?: TvmazeSeason[]; episodes?: TvmazeEpisode[] };
}
interface TvmazeSeason {
  number: number;
  name?: string | null;
  premiereDate?: string | null;
  endDate?: string | null;
}
interface TvmazeEpisode {
  season: number;
  number: number | null;
  name?: string | null;
  type?: string;
  airdate?: string | null;
  runtime?: number | null;
}

/** One call. Undefined when TVmaze doesn't have it (404). */
async function get(path: string): Promise<any> {
  let res: Response;
  try {
    res = await fetch(TVMAZE_API + path, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch {
    throw new TvmazeError(UNREACHABLE);
  }
  if (res.status === 404) return undefined;
  if (res.status === 429) throw new TvmazeError(BUSY);
  if (!res.ok) throw new TvmazeError(PROBLEM);
  try {
    return await res.json();
  } catch {
    throw new TvmazeError(PROBLEM);
  }
}

/**
 * The show's number on TVmaze: its own (from Wikidata, or found before), else found by its IMDb
 * number, else by its exact title and first year (only when one show matches both). Undefined when
 * TVmaze doesn't seem to have it.
 */
export async function findTvmazeId(show: Pick<Movie, 'tvmazeId' | 'imdbId' | 'title' | 'originalTitle' | 'year'>): Promise<number | undefined> {
  if (show.tvmazeId) return show.tvmazeId;
  if (show.imdbId && /^tt\d+$/.test(show.imdbId)) {
    const found: TvmazeShow | undefined = await get(`/lookup/shows?imdb=${show.imdbId}`);
    if (found?.id) return found.id;
  }
  const title = show.title?.trim();
  if (!title) return undefined;
  const names = new Set([title, show.originalTitle].filter((t): t is string => !!t?.trim()).map(normalize));
  const hits: { show: TvmazeShow }[] = (await get(`/search/shows?q=${encodeURIComponent(title)}`)) ?? [];
  const same = (Array.isArray(hits) ? hits : [])
    .map((h) => h?.show)
    .filter((s) => s?.id && names.has(normalize(s.name ?? '')) && (!show.year || s.premiered?.slice(0, 4) === String(show.year)));
  return same.length === 1 ? same[0].id : undefined;
}

const text = (s: string | null | undefined): string | undefined => s?.trim() || undefined;
const date = (s: string | null | undefined): string | undefined => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);

/** What's kept of a TVmaze show: regular episodes in order (specials have no number), and their seasons. */
export function toEpisodeList(s: TvmazeShow, now: string): EpisodeList {
  const byKey = new Map<string, EpisodeInfo>();
  for (const e of s._embedded?.episodes ?? []) {
    if (!Number.isInteger(e?.season) || !Number.isInteger(e?.number) || (e.number as number) < 1) continue;
    if (e.type && e.type !== 'regular') continue;
    const key = `${e.season}:${e.number}`;
    if (byKey.has(key)) continue;
    const info: EpisodeInfo = { season: e.season, number: e.number as number };
    const name = text(e.name);
    if (name) info.name = name;
    const aired = date(e.airdate);
    if (aired) info.airdate = aired;
    if (Number.isInteger(e.runtime) && (e.runtime as number) > 0) info.runtime = e.runtime as number;
    byKey.set(key, info);
  }
  const episodes = [...byKey.values()].sort((a, b) => a.season - b.season || a.number - b.number);
  const withEpisodes = new Set(episodes.map((e) => e.season));
  const seasons: SeasonInfo[] = [];
  for (const x of s._embedded?.seasons ?? []) {
    if (!Number.isInteger(x?.number) || !withEpisodes.has(x.number) || seasons.some((y) => y.number === x.number)) continue;
    const info: SeasonInfo = { number: x.number };
    const name = text(x.name);
    if (name) info.name = name;
    const from = date(x.premiereDate);
    if (from) info.premiereDate = from;
    const to = date(x.endDate);
    if (to) info.endDate = to;
    seasons.push(info);
  }
  seasons.sort((a, b) => a.number - b.number);
  return { tvmazeId: s.id, fetchedAt: now, ended: s.status === 'Ended', seasons, episodes };
}

/** A show's episode list. Undefined when TVmaze doesn't have the show. */
export async function fetchEpisodeList(tvmazeId: number, now: string): Promise<EpisodeList | undefined> {
  const s: TvmazeShow | undefined = await get(`/shows/${tvmazeId}?embed[]=seasons&embed[]=episodes`);
  return s?.id ? toEpisodeList(s, now) : undefined;
}

export type EpisodeLoad =
  | { state: 'ready'; list: EpisodeList }
  /** TVmaze doesn't seem to have it. */
  | { state: 'missing' }
  | { state: 'failed'; message: string; list?: EpisodeList };

/**
 * The show's episode list: the one kept on the device while it's fresh, else asked for again
 * (keeping the old one if that fails). `read` and `keep` are the device's table; `online` is false
 * when the device is offline, so nothing is asked.
 */
export async function loadEpisodes(
  show: Pick<Movie, 'tvmazeId' | 'imdbId' | 'title' | 'originalTitle' | 'year'>,
  io: { read: (id: number) => Promise<EpisodeList | undefined>; keep: (list: EpisodeList) => Promise<unknown>; online: boolean; now: Date; force?: boolean },
): Promise<EpisodeLoad> {
  const kept = show.tvmazeId ? await io.read(show.tvmazeId) : undefined;
  if (kept && !io.force && !isStale(kept, io.now)) return { state: 'ready', list: kept };
  if (!io.online) return { state: 'failed', message: 'You’re offline. The episode list appears when you’re back online.', list: kept };
  try {
    const id = await findTvmazeId(show);
    if (!id) return { state: 'missing' };
    const list = await fetchEpisodeList(id, io.now.toISOString());
    if (!list || !list.episodes.length) return { state: 'missing' };
    await io.keep(list);
    return { state: 'ready', list };
  } catch (e) {
    const message = e instanceof TvmazeError ? e.message : 'Couldn’t get the episode list. Try again later.';
    return { state: 'failed', message, list: kept };
  }
}
