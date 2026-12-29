// Movie details from Wikidata (Wikipedia's free database of facts) and Wikipedia, asked straight
// from the browser: no key, no account.
//
//   Searching:  Wikidata full-text search limited to films (haswbstatement), then their names and
//               one-line descriptions (wbgetentities), then small posters from English Wikipedia
//               (pageimages). 3 requests.
//   A movie:    the movie (wbgetentities with claims), the names of what it points to (people,
//               genres, countries, languages, series) in one more request, and the Wikipedia
//               summary for the poster and the overview. 3 requests.
//   A person:   their films by role (one search each: directed, wrote, acted in), the films' names
//               and posters as for searching, and their description, bio and photo (wbgetentities,
//               Wikipedia summary). About 7 requests, once per person page opened.
//
// Wikimedia limits requests per internet address. A refused request reaches the browser as a
// failed connection (the refusal has no CORS header), so "couldn't reach" also says "busy".
// Statements marked deprecated (old or wrong values) are skipped; preferred ones come first.
import { countryCode, languageCode } from './constants';
import { genresFromLabel, type GenreDef } from './genres';
import { collator } from './util';
import type { MovieKind } from './types';

export const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';

export const LOOKUP_UNREACHABLE =
  'Couldn’t reach Wikidata. Check the connection and try again. If you’re online, Wikidata may be busy: try again in a minute.';
const LOOKUP_BUSY = 'Wikidata is busy right now. Try again in a minute.';
const LOOKUP_PROBLEM = 'Wikidata answered with a problem. Try again later, or type the movie in.';

/** Something went wrong asking Wikidata or Wikipedia; the message is for people. */
export class LookupError extends Error {}

// ---- the parts of Wikidata's answers this app reads ----------------------------------------

interface DataValue {
  type: string;
  value: unknown;
}
export interface Snak {
  snaktype: 'value' | 'somevalue' | 'novalue';
  property?: string;
  datavalue?: DataValue;
}
export interface Statement {
  mainsnak: Snak;
  rank: 'preferred' | 'normal' | 'deprecated';
  qualifiers?: Record<string, Snak[]>;
}
type Terms = Record<string, { language: string; value: string }>;
export interface Entity {
  id: string;
  missing?: unknown;
  labels?: Terms;
  descriptions?: Terms;
  claims?: Record<string, Statement[]>;
  sitelinks?: Record<string, { site: string; title: string }>;
}

async function getJson(url: URL | string, what = 'Wikidata'): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new LookupError(
      what === 'Wikidata' ? LOOKUP_UNREACHABLE : `Couldn’t reach ${what}. Check the connection and try again.`,
    );
  }
  if (res.status === 429) throw new LookupError(LOOKUP_BUSY);
  if (!res.ok) throw new LookupError(LOOKUP_PROBLEM);
  try {
    return await res.json();
  } catch {
    throw new LookupError(LOOKUP_PROBLEM);
  }
}

/** One call to Wikidata's API (anonymous, readable from any web page). */
async function wikidata(params: Record<string, string>): Promise<any> {
  const url = new URL(WIKIDATA_API);
  for (const [k, v] of Object.entries({ ...params, format: 'json', formatversion: '2', origin: '*' })) {
    url.searchParams.set(k, v);
  }
  const data = await getJson(url);
  if (data?.error) throw new LookupError(LOOKUP_PROBLEM);
  return data;
}

// ---- reading statements ------------------------------------------------------------------

/** A property's statements with a value, preferred ones first, deprecated ones left out. */
export function statements(entity: Entity, prop: string): Statement[] {
  const all = (entity.claims?.[prop] ?? []).filter((s) => s.rank !== 'deprecated' && s.mainsnak.snaktype === 'value');
  return [...all.filter((s) => s.rank === 'preferred'), ...all.filter((s) => s.rank !== 'preferred')];
}

/** For a property with one true value: the preferred statements if there are any, else all. */
function best(entity: Entity, prop: string): Statement[] {
  const all = statements(entity, prop);
  const preferred = all.filter((s) => s.rank === 'preferred');
  return preferred.length ? preferred : all;
}

const itemId = (snak: Snak | undefined): string | undefined => {
  const v = snak?.datavalue?.value as { id?: string } | undefined;
  return typeof v?.id === 'string' ? v.id : undefined;
};

const text = (snak: Snak | undefined): string | undefined => {
  const v = snak?.datavalue?.value;
  return typeof v === 'string' ? v : undefined;
};

/** A whole number from a quantity ("number of seasons": +3), when it's a sensible one. */
function count(entity: Entity, prop: string): number | undefined {
  for (const s of best(entity, prop)) {
    const n = Number((s.mainsnak.datavalue?.value as { amount?: string } | undefined)?.amount);
    if (Number.isInteger(n) && n > 0 && n < 100000) return n;
  }
  return undefined;
}

const qualifier = (s: Statement, prop: string): Snak[] =>
  (s.qualifiers?.[prop] ?? []).filter((q) => q.snaktype === 'value');

const unique = <T>(list: T[]): T[] => [...new Set(list)];

/** The first label found in these languages, else any label. */
export function labelOf(entity: Entity | undefined, langs: string[] = ['en', 'mul']): string | undefined {
  if (!entity?.labels) return undefined;
  for (const lang of langs) {
    const v = entity.labels[lang]?.value;
    if (v) return v;
  }
  return Object.values(entity.labels)[0]?.value;
}

// ---- what was typed or pasted ----------------------------------------------------------------

/** A year at the end of a search ("Brother 1997", "Brother (1997)"), used to put that year's movie first. */
export function parseQuery(q: string): { text: string; year?: number } {
  const trimmed = q.trim().replace(/\s+/g, ' ');
  const m = trimmed.match(/^(.+?)[\s,]+\(?((?:18|19|20)\d\d)\)?$/);
  if (m && Number(m[2]) <= new Date().getFullYear() + 5) return { text: m[1], year: Number(m[2]) };
  return { text: trimmed };
}

export type LinkRef =
  | { kind: 'wikidata'; id: string }
  | { kind: 'wikipedia'; lang: string; title: string; url: string }
  | { kind: 'imdb'; id: string }
  | { kind: 'tmdb'; id: number; words?: string }
  | { kind: 'tmdb-tv'; id: number; words?: string }
  | { kind: 'tvmaze'; id: number; words?: string }
  | { kind: 'letterboxd'; slug: string; url: string }
  | { kind: 'letterboxd-short' };

/** A link (or id) to a movie or TV show on Wikidata, Wikipedia, IMDb, TMDB, TVmaze or Letterboxd; undefined for anything else. */
export function parseLink(input: string): LinkRef | undefined {
  const s = input.trim();
  let m = s.match(/^(Q\d+)$/i) ?? s.match(/wikidata\.org\/(?:wiki|entity)\/(Q\d+)/i);
  if (m) return { kind: 'wikidata', id: m[1].toUpperCase() };
  m = s.match(/^(tt\d{7,9})$/i) ?? s.match(/imdb\.com\/(?:[a-z]{2}\/)?title\/(tt\d{7,9})/i);
  if (m) return { kind: 'imdb', id: m[1].toLowerCase() };
  m = s.match(/themoviedb\.org\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?(movie|tv)\/(\d+)(?:-([\w-]+))?/i);
  if (m) {
    const words = m[3]?.replace(/-/g, ' ');
    if (m[1].toLowerCase() === 'tv') return { kind: 'tmdb-tv', id: Number(m[2]), words };
    return { kind: 'tmdb', id: Number(m[2]), words };
  }
  m = s.match(/tvmaze\.com\/shows\/(\d+)(?:\/([\w-]+))?/i);
  if (m) return { kind: 'tvmaze', id: Number(m[1]), words: m[2]?.replace(/-/g, ' ') };
  if (/boxd\.it\//i.test(s)) return { kind: 'letterboxd-short' };
  m = s.match(/letterboxd\.com\/(?:[\w.-]+\/)?film\/([a-z0-9-]+)/i);
  if (m) {
    const slug = m[1].toLowerCase();
    return { kind: 'letterboxd', slug, url: `https://letterboxd.com/film/${slug}/` };
  }
  m = s.match(/([a-z-]{2,12})(?:\.m)?\.wikipedia\.org\/wiki\/([^?#]+)/i);
  if (m) {
    let title = m[2];
    try {
      title = decodeURIComponent(title);
    } catch {
      /* keep as is */
    }
    title = title.replace(/_/g, ' ');
    return { kind: 'wikipedia', lang: m[1].toLowerCase(), title, url: wikipediaUrl(m[1].toLowerCase(), title) };
  }
  return undefined;
}

/** "brother-1997" → "brother 1997": a Letterboxd film name as words to search for. */
export const slugWords = (slug: string): string => slug.replace(/-/g, ' ').trim();

export function wikipediaUrl(lang: string, title: string): string {
  return `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/')}`;
}

// ---- searching -----------------------------------------------------------------------------

/** One search result: enough to recognise the movie or TV show. */
export interface Candidate {
  wikidataId: string;
  title: string;
  /** 'show' when Wikidata's description says it's a TV show (a hint: the details tell for sure). */
  kind?: MovieKind;
  /** The title in the script that was searched (Japanese, Russian…), when it differs. */
  otherTitle?: string;
  /** Wikidata's one-line description, e.g. "2001 film by Hayao Miyazaki". */
  description?: string;
  year?: number;
  /** A small poster from English Wikipedia. */
  thumbnail?: string;
  enwikiTitle?: string;
}

/** "Instance of" film, feature, animated, anime, documentary, TV or short film. */
const FILM_CLASSES = ['Q11424', 'Q24869', 'Q202866', 'Q29168811', 'Q20650540', 'Q93204', 'Q506240', 'Q24862'];
/** "Instance of" television series, anime, animated (two items) or web series, miniseries. */
const SHOW_CLASSES = ['Q5398426', 'Q63952888', 'Q117467246', 'Q581714', 'Q526877', 'Q1259759'];
const MINISERIES = 'Q1259759';
/** Shows only: what else Wikidata calls a show ("television program"), not searched for (talk and news shows). */
const SHOW_KINDS = new Set([...SHOW_CLASSES, 'Q15416']);

/**
 * Movies and TV shows: a TMDB movie or TV id (P4947, P4983), or one of the classes above. Every
 * search and lookup adds it, so people, books or places never come up.
 */
export const WORK_FILTER = `haswbstatement:${['P4947', 'P4983', ...[...FILM_CLASSES, ...SHOW_CLASSES].map((c) => `P31=${c}`)].join('|')}`;

const FILM_WORDS = /\bfilm\b|\bmovie\b|фильм|мультфильм|映画|电影|電影|영화/i;
/** A description of a TV show: "American television series", "anime series", "сериал", "テレビドラマ". */
const SHOW_WORDS =
  /\btelevision\b|\btv\b|\bsitcom\b|\bmini-?series\b|\bweb series\b|\banime series\b|\banimated series\b|\bdrama series\b|\bcomedy series\b|\btelenovela\b|\bsoap opera\b|сериал|テレビ|ドラマ|电视剧|電視劇|드라마/i;
/** A description of a person ("Japanese film director", "American actor"), not of a film or show. */
const PERSON_WORDS = /\b(actor|actress|director|presenter|host|producer|singer|politician|screenwriter|animator|born)\b/i;

/** Whether Wikidata's one line describes a TV show (and not a TV film). */
export const showDescription = (d: string | undefined): boolean => !!d && SHOW_WORDS.test(d) && !FILM_WORDS.test(d);
/** Whether a label search result is described as a film or a TV show (and isn't a person). */
const workDescription = (d: string): boolean => (FILM_WORDS.test(d) || SHOW_WORDS.test(d) || /アニメ/.test(d)) && !PERSON_WORDS.test(d);

/** The language whose labels match the script typed: Japanese, Russian, Chinese, Korean, else English. */
export function scriptLanguage(q: string): string {
  if (/[\u3040-\u30ff]/.test(q)) return 'ja';
  if (/[\uac00-\ud7af]/.test(q)) return 'ko';
  if (/[\u4e00-\u9fff]/.test(q)) return 'ja';
  if (/[\u0400-\u04ff]/.test(q)) return 'ru';
  return 'en';
}

async function searchIds(query: string, limit = 12): Promise<string[]> {
  const data = await wikidata({
    action: 'query',
    list: 'search',
    srsearch: `${query} ${WORK_FILTER}`,
    srnamespace: '0',
    srlimit: String(limit),
    srprop: '',
  });
  return ((data.query?.search ?? []) as { title: string }[]).map((r) => r.title).filter((t) => /^Q\d+$/.test(t));
}

/** Label search (prefix matching in one language): finds titles the full-text search can miss, as Japanese ones. */
async function labelSearchIds(query: string, lang: string): Promise<string[]> {
  const data = await wikidata({
    action: 'wbsearchentities',
    search: query,
    language: lang,
    uselang: lang,
    type: 'item',
    limit: '20',
  });
  return ((data.search ?? []) as { id: string }[]).map((r) => r.id).filter((id) => /^Q\d+$/.test(id));
}

/** Entities by id, in the order asked (redirects followed). */
async function getEntities(ids: string[], props: string, extra: Record<string, string> = {}): Promise<Entity[]> {
  const out: Entity[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const data = await wikidata({ action: 'wbgetentities', ids: chunk.join('|'), props, ...extra });
    const found = Object.values((data.entities ?? {}) as Record<string, Entity>).filter((e) => e && e.missing === undefined);
    out.push(...found);
  }
  const order = new Map(ids.map((id, i) => [id, i]));
  return out.sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
}

const yearIn = (description?: string): number | undefined => {
  const m = description?.match(/\b(18[89]\d|19\d\d|20\d\d)\b/);
  return m ? Number(m[1]) : undefined;
};

/** Turns entities (labels, descriptions, English Wikipedia link) into search results. */
export function toCandidates(entities: Entity[], lang = 'en'): Candidate[] {
  return entities.map((e) => {
    const title = labelOf(e, ['en', 'mul', lang]) ?? e.id;
    const inScript = lang !== 'en' ? e.labels?.[lang]?.value : undefined;
    const description = e.descriptions?.en?.value ?? Object.values(e.descriptions ?? {})[0]?.value;
    return {
      wikidataId: e.id,
      title,
      kind: showDescription(description) ? 'show' : undefined,
      otherTitle: inScript && inScript !== title ? inScript : undefined,
      description,
      year: yearIn(e.descriptions?.en?.value),
      enwikiTitle: e.sitelinks?.enwiki?.title,
    };
  });
}

/** Small posters from English Wikipedia for these article titles (best effort: none on any trouble). */
async function thumbnails(titles: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  // Wikipedia takes up to 50 titles a request.
  for (let i = 0; i < titles.length; i += 50) {
    for (const [k, v] of await thumbnailsOf(titles.slice(i, i + 50))) map.set(k, v);
  }
  return map;
}

async function thumbnailsOf(titles: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!titles.length) return map;
  try {
    const url = new URL('https://en.wikipedia.org/w/api.php');
    const params = {
      action: 'query',
      prop: 'pageimages',
      piprop: 'thumbnail',
      pithumbsize: '120',
      pilicense: 'any',
      redirects: '1',
      titles: titles.join('|'),
      format: 'json',
      formatversion: '2',
      origin: '*',
    };
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const data = await getJson(url, 'Wikipedia');
    const rename = new Map<string, string>();
    for (const r of [...(data.query?.normalized ?? []), ...(data.query?.redirects ?? [])]) rename.set(r.from, r.to);
    const thumbs = new Map<string, string>();
    for (const p of data.query?.pages ?? []) if (p.thumbnail?.source) thumbs.set(p.title, p.thumbnail.source);
    for (const t of titles) {
      let key = t;
      for (let i = 0; i < 3 && rename.has(key); i++) key = rename.get(key)!;
      const src = thumbs.get(key);
      if (src) map.set(t, src);
    }
  } catch {
    /* posters are a nicety */
  }
  return map;
}

async function describe(ids: string[], lang: string): Promise<Candidate[]> {
  if (!ids.length) return [];
  const entities = await getEntities(ids, 'labels|descriptions|sitelinks', { sitefilter: 'enwiki' });
  const list = toCandidates(entities, lang);
  const thumbs = await thumbnails(list.map((c) => c.enwikiTitle).filter((t): t is string => !!t));
  for (const c of list) if (c.enwikiTitle) c.thumbnail = thumbs.get(c.enwikiTitle);
  return list;
}

/** Puts movies from the year asked for first, keeping Wikidata's order otherwise. */
export function rankByYear<T extends { year?: number }>(list: T[], year?: number): T[] {
  if (!year) return list;
  return [...list.filter((c) => c.year === year), ...list.filter((c) => c.year !== year)];
}

/** Searches for movies and TV shows by title, in any script. */
export async function searchMovies(query: string): Promise<Candidate[]> {
  const { text, year } = parseQuery(query);
  const lang = scriptLanguage(text);
  let ids = await searchIds(query.trim());
  if (!ids.length && year) ids = await searchIds(text);
  if (ids.length) return rankByYear(await describe(ids, lang), year);
  // Nothing: try matching the start of titles, keeping only what's described as a film or a show.
  const found = await describe(await labelSearchIds(text, lang), lang);
  return rankByYear(
    found.filter((c) => !c.description || workDescription(c.description)),
    year,
  );
}

/** What a pasted link found. `keep` holds what the link itself tells (kept on the movie added). */
export interface LinkResult {
  results: Candidate[];
  /** Set when the link couldn't be matched and a title search was done instead. */
  searchedFor?: string;
  message?: string;
  keep: { tmdbId?: number; tmdbTvId?: number; tvmazeId?: number; imdbId?: string; letterboxdUrl?: string };
}

/**
 * What a link points to. `title`, when known (the page's own title, sent by the bookmark), is what
 * to search for when Wikidata doesn't know the link; otherwise the words in the link are used.
 */
export async function lookupLink(ref: LinkRef, title?: string): Promise<LinkResult> {
  switch (ref.kind) {
    case 'tmdb-tv': {
      const ids = await searchIds(`haswbstatement:P4983=${ref.id}`, 5);
      if (ids.length) return { results: await describe(ids, 'en'), keep: { tmdbTvId: ref.id } };
      const words = title || ref.words;
      if (words) return { ...(await fallback(words)), keep: { tmdbTvId: ref.id } };
      return { results: [], keep: { tmdbTvId: ref.id }, message: 'Wikidata doesn’t know this TMDB link yet. Search by title, or type the show in.' };
    }
    case 'tvmaze': {
      // Wikidata keeps TVmaze's number for most shows (P8600).
      const ids = await searchIds(`haswbstatement:P8600=${ref.id}`, 5);
      if (ids.length) return { results: await describe(ids, 'en'), keep: { tvmazeId: ref.id } };
      const words = title || ref.words;
      if (words) return { ...(await fallback(words)), keep: { tvmazeId: ref.id } };
      return { results: [], keep: { tvmazeId: ref.id }, message: 'Wikidata doesn’t know this TVmaze link yet. Search by title, or type the show in.' };
    }
    case 'letterboxd-short':
      return {
        results: [],
        keep: {},
        message: 'Short Letterboxd links (boxd.it) can’t be read. Open it, then copy the full link from the address bar.',
      };
    case 'wikidata':
      return { results: await describe([ref.id], 'en'), keep: {} };
    case 'wikipedia': {
      const data = await wikidata({
        action: 'wbgetentities',
        sites: `${ref.lang}wiki`,
        titles: ref.title,
        props: 'info',
        redirects: 'yes',
        normalize: '1',
      });
      const ids = Object.values((data.entities ?? {}) as Record<string, Entity>)
        .filter((e) => e.missing === undefined && /^Q\d+$/.test(e.id))
        .map((e) => e.id);
      if (ids.length) return { results: await describe(ids, ref.lang), keep: {} };
      return { ...(await fallback(ref.title)), keep: {} };
    }
    case 'imdb': {
      const ids = await searchIds(`haswbstatement:P345=${ref.id}`, 5);
      if (ids.length) return { results: await describe(ids, 'en'), keep: { imdbId: ref.id } };
      if (title) return { ...(await fallback(title)), keep: { imdbId: ref.id } };
      return {
        results: [],
        keep: { imdbId: ref.id },
        message: 'Wikidata doesn’t know this IMDb link yet. Search by title, or type it in.',
      };
    }
    case 'tmdb': {
      const ids = await searchIds(`haswbstatement:P4947=${ref.id}`, 5);
      if (ids.length) return { results: await describe(ids, 'en'), keep: { tmdbId: ref.id } };
      const words = title || ref.words;
      if (words) return { ...(await fallback(words)), keep: { tmdbId: ref.id } };
      return { results: [], keep: { tmdbId: ref.id }, message: 'Wikidata doesn’t know this TMDB link yet. Search by title, or type the movie in.' };
    }
    case 'letterboxd': {
      const ids = await searchIds(`haswbstatement:P6127=${ref.slug}`, 5);
      if (ids.length) return { results: await describe(ids, 'en'), keep: { letterboxdUrl: ref.url } };
      return { ...(await fallback(title || slugWords(ref.slug))), keep: { letterboxdUrl: ref.url } };
    }
  }
}

async function fallback(words: string): Promise<Omit<LinkResult, 'keep'>> {
  const results = await searchMovies(words);
  return {
    results,
    searchedFor: words,
    message: results.length
      ? `Wikidata doesn’t know this link, so these match its title (“${words}”).`
      : `Wikidata doesn’t know this link, and nothing matches its title (“${words}”). Type it in instead.`,
  };
}

// ---- one movie in full -------------------------------------------------------------------------

export interface PersonRef {
  wikidataId: string;
  name: string;
  /** The name in the movie's own language, when it differs (宮崎駿). */
  altNames: string[];
}

export interface MovieDetails {
  wikidataId: string;
  /** 'show' for a TV show. */
  kind?: MovieKind;
  title: string;
  originalTitle?: string;
  altTitles: string[];
  description?: string;
  /** For a show: the year it started, the day it first aired, one episode's length. */
  year?: number;
  releaseDate?: string;
  runtimeMinutes?: number;
  /** A show's last year (unset while it's running), seasons and episodes. */
  endYear?: number;
  seasonCount?: number;
  episodeCount?: number;
  /** Who created a show. */
  creators: PersonRef[];
  directors: PersonRef[];
  writers: PersonRef[];
  cast: { person: PersonRef; character?: string }[];
  genres: GenreDef[];
  countries: string[];
  languages: string[];
  originalLanguage?: string;
  collection?: { wikidataId: string; name: string; number?: number };
  tmdbId?: number;
  tmdbTvId?: number;
  tvmazeId?: number;
  imdbId?: string;
  letterboxdUrl?: string;
  wikipediaUrl?: string;
  overview?: string;
  posterUrl?: string;
}

const ANIMATED = new Set(['Q202866', 'Q29168811', 'Q20650540', 'Q581714', 'Q63952888', 'Q117467246']);
const DOCUMENTARY = new Set(['Q93204']);
/** Scripts besides English whose labels are fetched for people (their names in the movie's own language). */
const NAME_LANGS = ['ja', 'ru', 'uk', 'be', 'bg', 'sr', 'ka', 'hy', 'el', 'zh', 'ko', 'th', 'hi', 'ar', 'fa', 'he'];

const MINUTES_PER_UNIT: Record<string, number> = {
  'http://www.wikidata.org/entity/Q7727': 1, // minute
  'http://www.wikidata.org/entity/Q11574': 1 / 60, // second
  'http://www.wikidata.org/entity/Q25235': 60, // hour
};

/** A Wikidata time as YYYY-MM-DD (day precision only) and its year. */
export function readTime(snak: Snak | undefined): { date?: string; year?: number; sortKey: string } | undefined {
  const v = snak?.datavalue?.value as { time?: string; precision?: number } | undefined;
  const m = v?.time?.match(/^\+(\d{4})-(\d\d)-(\d\d)/);
  if (!m) return undefined;
  const precision = v?.precision ?? 9;
  return {
    year: Number(m[1]),
    date: precision >= 11 && m[2] !== '00' && m[3] !== '00' ? `${m[1]}-${m[2]}-${m[3]}` : undefined,
    sortKey: `${m[1]}-${m[2]}-${m[3]}`,
  };
}

/** Every item a movie points to whose name is needed. */
export function referencedIds(movie: Entity): string[] {
  const ids: string[] = [];
  const add = (s: Statement[]) => s.forEach((x) => itemId(x.mainsnak) && ids.push(itemId(x.mainsnak)!));
  for (const prop of ['P57', 'P58', 'P170', 'P136', 'P495', 'P364', 'P407', 'P179']) add(statements(movie, prop));
  const cast = statements(movie, 'P161').length ? statements(movie, 'P161') : statements(movie, 'P725');
  for (const s of cast.slice(0, 10)) {
    const id = itemId(s.mainsnak);
    if (id) ids.push(id);
    for (const q of qualifier(s, 'P453')) if (itemId(q)) ids.push(itemId(q)!);
  }
  for (const s of statements(movie, 'P577')) for (const q of qualifier(s, 'P291')) if (itemId(q)) ids.push(itemId(q)!);
  return unique(ids);
}

/**
 * The movie's details from its Wikidata entity and the entities it points to (`named`: labels
 * and descriptions). `region` picks that country's release date when Wikidata has one.
 */
export function parseMovie(movie: Entity, named: Map<string, Entity>, region?: string): MovieDetails {
  const nameOf = (id: string | undefined) => (id ? labelOf(named.get(id)) : undefined);

  // Languages first: people's other names are in the movie's own language.
  const languageCodes = (prop: string) =>
    statements(movie, prop)
      .map((s) => nameOf(itemId(s.mainsnak)))
      .map((n) => (n ? languageCode(n) : undefined))
      .filter((c): c is string => !!c);
  const titleLanguages = best(movie, 'P1476').map((s) => (s.mainsnak.datavalue?.value as { language?: string })?.language);
  const originalLanguage = languageCodes('P364')[0] ?? titleLanguages.find((l): l is string => !!l && l !== 'mul');
  const languages = unique([...languageCodes('P364'), ...languageCodes('P407')]);

  const people = new Map<string, PersonRef>();
  const person = (id: string): PersonRef => {
    let p = people.get(id);
    if (!p) {
      const e = named.get(id);
      const name = labelOf(e, ['en', 'mul', originalLanguage ?? 'en']) ?? id;
      const own = originalLanguage ? e?.labels?.[originalLanguage]?.value : undefined;
      p = { wikidataId: id, name, altNames: own && own !== name ? [own] : [] };
      people.set(id, p);
    }
    return p;
  };
  const peopleFor = (prop: string, max = 10) =>
    unique(statements(movie, prop).map((s) => itemId(s.mainsnak)).filter((id): id is string => !!id))
      .slice(0, max)
      .map(person);

  // Titles: the English name, and the title in the movie's own language.
  const title = labelOf(movie, ['en', 'mul']) ?? labelOf(movie, [originalLanguage ?? 'en']) ?? movie.id;
  const titles = statements(movie, 'P1476').map((s) => s.mainsnak.datavalue?.value as { text: string; language: string });
  const original =
    titles.find((t) => t.language === originalLanguage)?.text ??
    (originalLanguage ? movie.labels?.[originalLanguage]?.value : undefined);
  const same = (a: string | undefined, b: string | undefined) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
  const originalTitle = original && !same(original, title) ? original : undefined;
  const altTitles: string[] = [];
  for (const t of [movie.labels?.ja?.value, movie.labels?.ru?.value, ...titles.map((x) => x.text)]) {
    if (t && !same(t, title) && !same(t, originalTitle) && !altTitles.some((a) => same(a, t))) altTitles.push(t);
  }

  // A TV show, from what kind of thing Wikidata says it is (a TV film is a film), or from the
  // seasons, episodes or TMDB TV id only shows have.
  const kinds = statements(movie, 'P31').map((s) => itemId(s.mainsnak));
  const isFilm = kinds.some((k) => !!k && FILM_CLASSES.includes(k));
  const show =
    kinds.some((k) => !!k && SHOW_KINDS.has(k)) ||
    (!isFilm && ['P4983', 'P2437', 'P1113'].some((p) => statements(movie, p).length > 0));

  // Release: the earliest date gives the year; my country's date, when known, the release date.
  const releases = statements(movie, 'P577')
    .map((s) => ({
      time: readTime(s.mainsnak),
      places: qualifier(s, 'P291')
        .map((q) => nameOf(itemId(q)))
        .map((n) => (n ? countryCode(n) : undefined)),
    }))
    .filter((r): r is { time: NonNullable<ReturnType<typeof readTime>>; places: (string | undefined)[] } => !!r.time)
    .sort((a, b) => (a.time.sortKey < b.time.sortKey ? -1 : 1));
  const local = region ? releases.find((r) => r.places.includes(region) && r.time.date) : undefined;
  let releaseDate = local?.time.date ?? releases.find((r) => r.time.date)?.time.date;
  let year = releases[0]?.time.year ?? (releaseDate ? Number(releaseDate.slice(0, 4)) : undefined);

  // A show runs from its start ("start time", or its first airing) to its end ("end time"); a
  // miniseries is over once aired. No end: still running.
  let endYear: number | undefined;
  if (show) {
    const start = best(movie, 'P580').map((s) => readTime(s.mainsnak)).find((t) => !!t);
    if (start && (!releases[0] || start.sortKey < releases[0].time.sortKey)) {
      year = start.year;
      releaseDate = start.date;
    } else releaseDate = releases.find((r) => r.time.date)?.time.date;
    endYear = best(movie, 'P582').map((s) => readTime(s.mainsnak)?.year).find((y) => !!y);
    if (!endYear && kinds.includes(MINISERIES)) endYear = releases.at(-1)?.time.year ?? year;
    if (endYear && year && endYear < year) endYear = undefined;
  }

  // Runtime in minutes, whatever unit it was given in.
  let runtimeMinutes: number | undefined;
  for (const s of best(movie, 'P2047')) {
    const v = s.mainsnak.datavalue?.value as { amount?: string; unit?: string } | undefined;
    const factor = v?.unit ? MINUTES_PER_UNIT[v.unit] : undefined;
    const amount = Number(v?.amount);
    if (factor && amount > 0) {
      runtimeMinutes = Math.round(amount * factor);
      break;
    }
  }

  // Cast: the first ten as Wikidata lists them (voice cast for animation without one).
  const castStatements = statements(movie, 'P161').length ? statements(movie, 'P161') : statements(movie, 'P725');
  const seen = new Set<string>();
  const cast: MovieDetails['cast'] = [];
  for (const s of castStatements) {
    const id = itemId(s.mainsnak);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const character = text(qualifier(s, 'P4633')[0]) ?? nameOf(itemId(qualifier(s, 'P453')[0]));
    cast.push({ person: person(id), character: character || undefined });
    if (cast.length === 10) break;
  }

  // Genres, tidied; animation and documentaries also from what kind of film it is.
  const genreLabels = statements(movie, 'P136').map((s) => named.get(itemId(s.mainsnak) ?? '')?.labels?.en?.value);
  if (kinds.some((k) => k && ANIMATED.has(k))) genreLabels.push('animated film');
  if (kinds.some((k) => k && DOCUMENTARY.has(k))) genreLabels.push('documentary film');
  const genres = unique(genreLabels.flatMap((l) => (l ? genresFromLabel(l) : [])));

  // Series: real series only (not "Wikimedia list article" lists such as "100 greatest films").
  let collection: MovieDetails['collection'];
  for (const s of statements(movie, 'P179')) {
    const id = itemId(s.mainsnak);
    const e = id ? named.get(id) : undefined;
    const description = e?.descriptions?.en?.value ?? '';
    if (!id || !e || /\blist\b/i.test(description)) continue;
    const n = Number(text(qualifier(s, 'P1545')[0]));
    collection = { wikidataId: id, name: labelOf(e) ?? id, number: Number.isFinite(n) && n > 0 ? n : undefined };
    break;
  }

  const tmdb = Number(text(best(movie, 'P4947')[0]?.mainsnak));
  const tmdbTv = Number(text(best(movie, 'P4983')[0]?.mainsnak));
  const tvmaze = Number(text(best(movie, 'P8600')[0]?.mainsnak));
  const imdbId = best(movie, 'P345')
    .map((s) => text(s.mainsnak))
    .find((v) => v && /^tt\d+$/.test(v));
  const slug = text(best(movie, 'P6127')[0]?.mainsnak);
  const enwiki = movie.sitelinks?.enwiki?.title;
  const ownWiki = originalLanguage ? movie.sitelinks?.[`${originalLanguage}wiki`]?.title : undefined;

  return {
    wikidataId: movie.id,
    kind: show ? 'show' : undefined,
    title,
    originalTitle,
    altTitles,
    description: movie.descriptions?.en?.value,
    year,
    releaseDate,
    runtimeMinutes,
    endYear,
    seasonCount: show ? count(movie, 'P2437') : undefined,
    episodeCount: show ? count(movie, 'P1113') : undefined,
    creators: show ? peopleFor('P170') : [],
    directors: peopleFor('P57'),
    writers: peopleFor('P58'),
    cast,
    genres,
    countries: unique(
      statements(movie, 'P495')
        .map((s) => nameOf(itemId(s.mainsnak)))
        .map((n) => (n ? countryCode(n) : undefined))
        .filter((c): c is string => !!c),
    ),
    languages,
    originalLanguage,
    collection,
    tmdbId: !show && Number.isInteger(tmdb) && tmdb > 0 ? tmdb : undefined,
    tmdbTvId: show && Number.isInteger(tmdbTv) && tmdbTv > 0 ? tmdbTv : undefined,
    tvmazeId: show && Number.isInteger(tvmaze) && tvmaze > 0 ? tvmaze : undefined,
    imdbId,
    letterboxdUrl: slug && !show ? `https://letterboxd.com/film/${slug}/` : undefined,
    wikipediaUrl: enwiki ? wikipediaUrl('en', enwiki) : ownWiki && originalLanguage ? wikipediaUrl(originalLanguage, ownWiki) : undefined,
  };
}

// ---- Wikipedia: the overview and the poster ------------------------------------------------------

interface WikiImage {
  source: string;
  width: number;
  height: number;
}
export interface WikiSummary {
  extract?: string;
  originalimage?: WikiImage;
  thumbnail?: WikiImage;
}

/**
 * The poster from a Wikipedia summary: the picture at the top of the article, when it's upright
 * like a poster. Small pictures are used as they are; big ones as a 500 px wide copy.
 */
export function posterFromSummary(summary: WikiSummary): string | undefined {
  const original = summary.originalimage;
  const thumb = summary.thumbnail;
  const shape = original ?? thumb;
  if (!shape || shape.height < shape.width * 1.2) return undefined; // a still or a logo, not a poster
  const clean = (src: string) => {
    try {
      const u = new URL(src);
      u.search = '';
      return u.toString();
    } catch {
      return src;
    }
  };
  if (original && original.width <= 600) return clean(original.source);
  if (thumb && /\/thumb\//.test(thumb.source)) return clean(thumb.source.replace(/\/\d+px-/, '/500px-'));
  return clean((thumb ?? original)!.source);
}

/** The first paragraph and the picture of a Wikipedia article. */
async function wikipediaSummary(articleUrl: string): Promise<WikiSummary | undefined> {
  const m = articleUrl.match(/^https:\/\/([a-z-]+)\.wikipedia\.org\/wiki\/(.+)$/);
  if (!m) return undefined;
  const title = decodeURIComponent(m[2]);
  const url = `https://${m[1]}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  return (await getJson(url, 'Wikipedia')) as WikiSummary;
}

/** Everything about one movie, ready to add. Wikipedia's part is best effort. */
export async function fetchMovie(qid: string, region?: string): Promise<MovieDetails> {
  const [movie] = await getEntities([qid], 'labels|descriptions|claims|sitelinks');
  if (!movie) throw new LookupError('Wikidata doesn’t have this movie any more. Search again, or type it in.');
  const titleLangs = statements(movie, 'P1476')
    .map((s) => (s.mainsnak.datavalue?.value as { language?: string })?.language)
    .filter((l): l is string => !!l);
  const langs = unique(['en', 'mul', ...NAME_LANGS, ...titleLangs]);
  const named = new Map(
    (await getEntities(referencedIds(movie), 'labels|descriptions', { languages: langs.join('|') })).map((e) => [e.id, e]),
  );
  const details = parseMovie(movie, named, region);
  if (details.wikipediaUrl) {
    const summary = await wikipediaSummary(details.wikipediaUrl).catch(() => undefined);
    if (summary?.extract?.trim()) details.overview = summary.extract.trim();
    if (summary) details.posterUrl = posterFromSummary(summary);
  }
  return details;
}

// ---- people ----------------------------------------------------------------------------------

/** What someone did on a film or show: directed, created, wrote, or acted in it (voice roles included). */
export type CreditRole = 'director' | 'creator' | 'writer' | 'cast';
export const CREDIT_ROLES: CreditRole[] = ['director', 'creator', 'writer', 'cast'];

/** Search terms for films and shows where this person had this role. */
const ROLE_TERMS: Record<CreditRole, (qid: string) => string> = {
  director: (q) => `haswbstatement:P57=${q}`,
  creator: (q) => `haswbstatement:P170=${q}`,
  writer: (q) => `haswbstatement:P58=${q}`,
  cast: (q) => `haswbstatement:P161=${q}|P725=${q}`,
};

export interface PersonCredit extends Candidate {
  roles: CreditRole[];
}

export interface Filmography {
  /** Newest first; undated ones last. */
  credits: PersonCredit[];
  /** True when a role had more films than were fetched (the best-known come first). */
  more: boolean;
}

/** Films matching some search terms, the best-known first (Wikidata search ranks by how much is linked to them). */
async function filmSearch(terms: string, limit: number): Promise<{ ids: string[]; total: number }> {
  const data = await wikidata({
    action: 'query',
    list: 'search',
    srsearch: `${terms} ${WORK_FILTER}`,
    srnamespace: '0',
    srlimit: String(limit),
    srprop: '',
    srinfo: 'totalhits',
  });
  const ids = ((data.query?.search ?? []) as { title: string }[]).map((r) => r.title).filter((t) => /^Q\d+$/.test(t));
  const total = Number(data.query?.searchinfo?.totalhits);
  return { ids, total: Number.isFinite(total) ? total : ids.length };
}

/** Newest first, then by title; films without a year go last. */
export function newestFirst<T extends { year?: number; title: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => (b.year ?? -1) - (a.year ?? -1) || collator.compare(a.title, b.title));
}

/** The films and shows a person directed, created, wrote or acted in, from Wikidata, with small posters. */
export async function fetchFilmography(qid: string, limit = 50): Promise<Filmography> {
  if (!/^Q\d+$/.test(qid)) return { credits: [], more: false };
  const found = await Promise.all(CREDIT_ROLES.map((role) => filmSearch(ROLE_TERMS[role](qid), limit)));
  const roles = new Map<string, CreditRole[]>();
  let more = false;
  found.forEach(({ ids, total }, i) => {
    if (total > ids.length) more = true;
    for (const id of ids) roles.set(id, [...(roles.get(id) ?? []), CREDIT_ROLES[i]]);
  });
  const credits = (await describe([...roles.keys()], 'en')).map((c) => ({ ...c, roles: roles.get(c.wikidataId) ?? [] }));
  return { credits: newestFirst(credits), more };
}

// ---- series ----------------------------------------------------------------------------------

export interface SeriesParts {
  /** Oldest first; undated ones last. */
  parts: Candidate[];
  /** True when the series has more films than were fetched. */
  more: boolean;
}

/** The films in a series ("part of the series", P179), from Wikidata, with small posters. */
export async function fetchSeries(qid: string, limit = 50): Promise<SeriesParts> {
  if (!/^Q\d+$/.test(qid)) return { parts: [], more: false };
  const { ids, total } = await filmSearch(`haswbstatement:P179=${qid}`, limit);
  const parts = await describe(ids, 'en');
  parts.sort((a, b) => (a.year ?? Infinity) - (b.year ?? Infinity) || collator.compare(a.title, b.title));
  return { parts, more: total > ids.length };
}

export interface PersonInfo {
  /** Wikidata's one line, such as "Japanese film director (born 1941)". */
  description?: string;
  wikipediaUrl?: string;
  /** The first paragraph of their English Wikipedia article (CC BY-SA: show the credit). */
  extract?: string;
  /** The picture at the top of that article. */
  photo?: string;
}

/** The picture at the top of a person's article: a Wikimedia link without tracking parameters. */
export function photoFromSummary(summary: WikiSummary | undefined): string | undefined {
  const src = summary?.thumbnail?.source ?? summary?.originalimage?.source;
  if (!src) return undefined;
  try {
    const u = new URL(src);
    if (u.protocol !== 'https:' || u.hostname !== 'upload.wikimedia.org') return undefined;
    u.search = '';
    return u.toString();
  } catch {
    return undefined;
  }
}

/** A short description, bio and photo of a person (best effort: what can't be had is left out). */
export async function fetchPersonInfo(qid: string): Promise<PersonInfo> {
  if (!/^Q\d+$/.test(qid)) return {};
  const [person] = await getEntities([qid], 'descriptions|sitelinks', { sitefilter: 'enwiki', languages: 'en' });
  if (!person) return {};
  const info: PersonInfo = { description: person.descriptions?.en?.value };
  const title = person.sitelinks?.enwiki?.title;
  if (title) {
    info.wikipediaUrl = wikipediaUrl('en', title);
    const summary = await wikipediaSummary(info.wikipediaUrl).catch(() => undefined);
    if (summary?.extract?.trim()) info.extract = summary.extract.trim();
    info.photo = photoFromSummary(summary);
  }
  return info;
}
