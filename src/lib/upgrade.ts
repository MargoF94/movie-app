// Records saved by older versions of the app (or typed into a file by hand), brought up to date
// when the library loads and when a copy comes in from sync or a backup.
//
// Rules for every step:
//  - return the upgraded record, or undefined when the record is already up to date, so
//    running a step twice changes nothing;
//  - copy the record ({ ...r, … }) and only touch the fields the step is about: fields this
//    version of the app doesn't know must survive;
//  - leave updatedAt alone (the store stamps it when the upgraded record is saved).
import type { BaseRecord, CollectionName, Collections } from './types';
import { COLLECTION_NAMES } from './types';

type Step = (record: BaseRecord) => BaseRecord | undefined;

/** Fields that are lists, by kind of record; a record without one gets an empty list. */
const LIST_FIELDS: Partial<Record<CollectionName, string[]>> = {
  movies: ['directorIds', 'writerIds', 'cast', 'genreIds', 'tagIds', 'countries', 'languages'],
  people: ['altNames'],
  lists: ['entries'],
};

/** Every list field present, so screens can rely on them (a hand-made or very old record may lack some). */
function withLists(fields: string[]): Step {
  return (r) => {
    const rec = r as unknown as Record<string, unknown>;
    const missing = fields.filter((f) => !Array.isArray(rec[f]));
    if (!missing.length) return undefined;
    return { ...r, ...Object.fromEntries(missing.map((f) => [f, []])) } as BaseRecord;
  };
}

/** The steps for each kind of record, oldest first. Add new steps at the end. */
const STEPS: Partial<Record<CollectionName, Step[]>> = Object.fromEntries(
  Object.entries(LIST_FIELDS).map(([name, fields]) => [name, [withLists(fields!)]]),
);

/** One record through every step for its kind; undefined when nothing changed. */
export function upgradeRecord(name: CollectionName, record: BaseRecord): BaseRecord | undefined {
  if (record.deleted) return undefined; // deletion markers stay as they are
  let current = record;
  let changed = false;
  for (const step of STEPS[name] ?? []) {
    const next = step(current);
    if (next) {
      current = next;
      changed = true;
    }
  }
  return changed ? current : undefined;
}

/** Just the records that need upgrading, upgraded, by kind. */
export function upgrades(c: Collections): Partial<Record<CollectionName, BaseRecord[]>> {
  const out: Partial<Record<CollectionName, BaseRecord[]>> = {};
  for (const name of COLLECTION_NAMES) {
    const up = (c[name] as BaseRecord[]).map((r) => upgradeRecord(name, r)).filter((r): r is BaseRecord => !!r);
    if (up.length) out[name] = up;
  }
  return out;
}

/** The collections with every old record upgraded (each keeps its updatedAt). */
export function upgradeCollections(c: Collections): Collections {
  const out = { ...c };
  for (const name of COLLECTION_NAMES) {
    (out as unknown as Record<string, BaseRecord[]>)[name] = (c[name] as BaseRecord[]).map(
      (r) => upgradeRecord(name, r) ?? r,
    );
  }
  return out;
}
