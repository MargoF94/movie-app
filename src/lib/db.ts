// The database on this device (IndexedDB through Dexie). One table per kind of record, each
// keyed by `id`, plus device-only tables (meta, posterFiles, episodeLists). Each new table is a
// new Dexie version below: never change or remove an earlier version's line.
import Dexie, { type Table } from 'dexie';
import type { EpisodeList } from './episodes';
import { emptyCollections } from './merge';
import { COLLECTION_NAMES, type BaseRecord, type CollectionName, type Collections } from './types';

/** Device-only values that never sync: sync settings (with the token), last sync time, screen choices. */
export interface MetaRow {
  key: string;
  value: unknown;
}

/** A picture added on this device (or downloaded from the data repo). */
export interface PosterFile {
  path: string; // e.g. posters/<movie id>-<stamp>.webp
  blob: Blob;
  pending: boolean; // still has to be uploaded to the data repo
}

class MovieDb extends Dexie {
  meta!: Table<MetaRow, string>;
  posterFiles!: Table<PosterFile, string>;
  /** TV shows' episode lists from TVmaze, kept for offline use (device-only, like a cache). */
  episodeLists!: Table<EpisodeList, number>;

  constructor() {
    super('movie-app');
    const records: Record<string, string> = {};
    for (const name of COLLECTION_NAMES) records[name] = 'id';
    this.version(1).stores({ ...records, meta: 'key', posterFiles: 'path' });
    this.version(2).stores({ episodeLists: 'tvmazeId' });
  }

  records(name: CollectionName): Table<BaseRecord, string> {
    return this.table(name);
  }
}

export const db = new MovieDb();

export async function loadAll(): Promise<Collections> {
  const out = emptyCollections();
  for (const name of COLLECTION_NAMES) {
    (out as unknown as Record<string, BaseRecord[]>)[name] = await db.records(name).toArray();
  }
  return out;
}

export async function saveRecords(name: CollectionName, records: BaseRecord[]): Promise<void> {
  await db.records(name).bulkPut(records);
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}
