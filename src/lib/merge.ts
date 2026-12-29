// Merging two copies of the library (this device and library.json, or a backup), and the
// library.json format itself.
import { COLLECTION_NAMES, type BaseRecord, type Collections, type LibraryFile } from './types';

/**
 * The library.json format version. Raise it whenever a kind of record is added or changed,
 * and note why below; an older app that meets a newer file refuses it instead of dropping
 * what it doesn't know.
 *   1: movies, viewings, people, collections, genres, tags, lists, goals, settings.
 *   2: details from Wikidata: movies get wikidataId, wikipediaUrl, overviewSource and altTitles;
 *      people and collections get wikidataId.
 *   3: statuses: a viewing can be in progress (outcome 'watching', Currently watching) or stopped
 *      without knowing where (outcome 'stopped'). An older app would count both as finished.
 *   4: TV shows: a movie record can be a show (kind 'show', with endYear, seasonCount,
 *      episodeCount, creatorIds and tmdbTvId), and a show's viewing says how far I got by season
 *      and episode. An older app would count shows as movies in Stats and the goal.
 *   5: episodes: a show's viewing can be one episode watched (season and episode), and a show
 *      keeps its TVmaze number and each season's number of episodes (tvmazeId, seasons). An
 *      older app would take each episode for a whole viewing of the show.
 */
export const LIBRARY_SCHEMA = 5;

export const NEWER_LIBRARY = 'This library was saved by a newer version of the app.';

/** library.json (or a backup) was saved by a newer version of the app. */
export class NewerLibraryError extends Error {
  constructor() {
    super(NEWER_LIBRARY);
  }
}

export function emptyCollections(): Collections {
  return {
    movies: [],
    viewings: [],
    people: [],
    collections: [],
    genres: [],
    tags: [],
    lists: [],
    goals: [],
    settings: [],
  };
}

/**
 * Which of two versions of the same record wins: the newest `updatedAt`. On an exact tie
 * (practically never), a deletion wins, then the larger content, so every device picks
 * the same one whichever order they merge in.
 */
export function newer<T extends BaseRecord>(a: T, b: T): T {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  if (!!a.deleted !== !!b.deleted) return a.deleted ? a : b;
  return stableStringify(a) >= stableStringify(b) ? a : b;
}

/** Merges two versions of a collection record by record. Whole records win, with every field they have. */
export function mergeRecords<T extends BaseRecord>(a: T[], b: T[]): T[] {
  const byId = new Map<string, T>();
  for (const rec of [...a, ...b]) {
    const existing = byId.get(rec.id);
    byId.set(rec.id, existing ? newer(existing, rec) : rec);
  }
  return [...byId.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
}

export function mergeCollections(a: Collections, b: Collections): Collections {
  const out = emptyCollections();
  for (const name of COLLECTION_NAMES) {
    (out as unknown as Record<string, BaseRecord[]>)[name] = mergeRecords(
      (a[name] ?? []) as BaseRecord[],
      (b[name] ?? []) as BaseRecord[],
    );
  }
  return out;
}

/** JSON with sorted keys and 2-space indents, so each sync is a readable commit. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value), null, 2) + '\n';
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = sortKeys(v);
    }
    return out;
  }
  return value;
}

export function toLibraryFile(c: Collections, savedAt: string): LibraryFile {
  const sorted = mergeCollections(c, emptyCollections());
  return { app: 'movie-app', schema: LIBRARY_SCHEMA, savedAt, ...sorted };
}

/** The parts of a library file besides its records. */
export interface LibraryInfo {
  schema: number;
  savedAt?: string;
}

/** Accepts library.json (or a backup) and returns its records. Throws NewerLibraryError for newer files. */
export function parseLibraryFile(text: string): Collections {
  return readLibraryFile(text).collections;
}

export function readLibraryFile(text: string): { collections: Collections; info: LibraryInfo } {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not a Movie Log library (it isn’t valid JSON).');
  }
  if (!data || typeof data !== 'object' || data.app !== 'movie-app') {
    throw new Error('This file is not a Movie Log library.');
  }
  const schema = typeof data.schema === 'number' ? data.schema : 0;
  if (schema > LIBRARY_SCHEMA) throw new NewerLibraryError();
  const out = emptyCollections();
  for (const name of COLLECTION_NAMES) {
    const records = data[name];
    if (Array.isArray(records)) {
      (out as unknown as Record<string, unknown>)[name] = records.filter(
        (r) => r && typeof r === 'object' && typeof r.id === 'string' && typeof r.updatedAt === 'string',
      );
    }
  }
  return { collections: out, info: { schema, savedAt: typeof data.savedAt === 'string' ? data.savedAt : undefined } };
}

/** Content comparison that ignores savedAt. */
export function sameContent(a: Collections, b: Collections): boolean {
  const pick = (c: Collections) =>
    stableStringify(Object.fromEntries(COLLECTION_NAMES.map((n) => [n, mergeRecords(c[n] as BaseRecord[], [])])));
  return pick(a) === pick(b);
}

/** How many records of `incoming` would change `local` (new, or newer than this device's). */
export function countChanges(local: Collections, incoming: Collections): Record<keyof Collections, number> {
  const out = {} as Record<keyof Collections, number>;
  for (const name of COLLECTION_NAMES) {
    const mine = new Map((local[name] as BaseRecord[]).map((r) => [r.id, r]));
    out[name] = (incoming[name] as BaseRecord[]).filter((r) => {
      const m = mine.get(r.id);
      return !m || (newer(m, r) === r && stableStringify(m) !== stableStringify(r));
    }).length;
  }
  return out;
}
