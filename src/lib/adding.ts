// Turning movie and TV show details (from Wikidata, or typed in) into records, and spotting ones
// already in the library. Pure functions: the store saves what they return.
//
// Records made from Wikidata get ids from Wikidata's (people and series "wd-Q55400", genres
// "g-drama"), so two devices adding the same person, series or genre never make two records.
import { GENRES } from './genres';
import { isShow } from './shows';
import type { Collections, Movie, MovieCollection, NamedRecord, Person } from './types';
import { formatDate, newId, normalize, toDateString, today } from './util';
import type { StatusDetails } from './viewings';
import type { MovieDetails, PersonRef } from './wikidata';

/** “Added “Aftersun” as watched yesterday.”, and so on. */
export function addedMessage(title: string, status: 'want' | 'watching' | 'watched', when: StatusDetails): string {
  if (status === 'want') return `Added “${title}” to your watchlist.`;
  if (status === 'watching') return `Added “${title}” as currently watching.`;
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const day = !when.date
    ? ''
    : when.date === today()
      ? ' today'
      : when.date === toDateString(yesterday)
        ? ' yesterday'
        : ` on ${formatDate(when.date)}`;
  return `Added “${title}” as watched${day}.`;
}

export const wikidataRecordId = (wikidataId: string): string => `wd-${wikidataId}`;

/** Everything a new movie needs saved: the movie, and the people, genres, tags and series it points to. */
export interface NewRecords {
  movie: Movie;
  people: Person[];
  genres: NamedRecord[];
  /** Tags typed in Edit details that didn't exist yet. */
  tags?: NamedRecord[];
  collections: MovieCollection[];
}

type Existing = Pick<Collections, 'movies' | 'people' | 'genres' | 'collections'> & Partial<Pick<Collections, 'tags'>>;

/** Leaves out fields that are undefined or empty lists that aren't required, so library.json stays tidy. */
function tidy<T extends object>(record: T, keepLists: string[] = []): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (v === undefined || v === '') continue;
    if (Array.isArray(v) && v.length === 0 && !keepLists.includes(k)) continue;
    out[k] = v;
  }
  return out as T;
}

const MOVIE_LISTS = ['directorIds', 'writerIds', 'cast', 'genreIds', 'tagIds', 'countries', 'languages'];

/**
 * A movie or show already in the library that is the same as this one: same Wikidata, TMDB or IMDb
 * id, or the same kind (movie or show) with the same title and year.
 */
export function findDuplicate(movies: Movie[], m: Partial<Movie>): Movie | undefined {
  const live = movies.filter((x) => !x.deleted && x.id !== m.id);
  if (m.wikidataId) {
    const hit = live.find((x) => x.wikidataId === m.wikidataId);
    if (hit) return hit;
  }
  if (m.tmdbId) {
    const hit = live.find((x) => x.tmdbId === m.tmdbId);
    if (hit) return hit;
  }
  if (m.tmdbTvId) {
    const hit = live.find((x) => x.tmdbTvId === m.tmdbTvId);
    if (hit) return hit;
  }
  if (m.tvmazeId) {
    const hit = live.find((x) => x.tvmazeId === m.tvmazeId);
    if (hit) return hit;
  }
  if (m.imdbId) {
    const hit = live.find((x) => x.imdbId === m.imdbId);
    if (hit) return hit;
  }
  if (!m.title?.trim()) return undefined;
  const titles = new Set([m.title, m.originalTitle].filter((t): t is string => !!t?.trim()).map(normalize));
  return live.find(
    (x) =>
      // Two movies Wikidata tells apart are different, whatever their titles.
      !(m.wikidataId && x.wikidataId && m.wikidataId !== x.wikidataId) &&
      isShow(x) === isShow(m) &&
      (x.year ?? null) === (m.year ?? null) &&
      [x.title, x.originalTitle].some((t) => !!t && titles.has(normalize(t))),
  );
}

/** Finds a genre by its fixed id, then by name; otherwise makes it (or brings a deleted one back). */
function genreFor(def: { id: string; name: string }, existing: NamedRecord[], now: string): { id: string; record?: NamedRecord } {
  const live = existing.filter((g) => !g.deleted);
  const byId = live.find((g) => g.id === def.id);
  if (byId) return { id: byId.id };
  const byName = live.find((g) => normalize(g.name) === normalize(def.name));
  if (byName) return { id: byName.id };
  const old = existing.find((g) => g.id === def.id);
  return { id: def.id, record: tidy<NamedRecord>({ ...(old ?? {}), id: def.id, createdAt: old?.createdAt ?? now, updatedAt: now, name: def.name, deleted: undefined }) };
}

/** Finds a person from Wikidata by id; adds their other names if new. Returns the record to save, if any. */
function personFor(ref: PersonRef, existing: Person[], now: string): { id: string; record?: Person } {
  const id = wikidataRecordId(ref.wikidataId);
  const found = existing.find((p) => p.id === id) ?? existing.find((p) => !p.deleted && p.wikidataId === ref.wikidataId);
  if (found && !found.deleted) {
    const known = new Set([found.name, ...found.altNames]);
    const extra = ref.altNames.filter((n) => !known.has(n));
    return extra.length ? { id: found.id, record: { ...found, altNames: [...found.altNames, ...extra] } } : { id: found.id };
  }
  return {
    id,
    record: tidy<Person>(
      {
        ...(found ?? {}),
        id,
        createdAt: found?.createdAt ?? now,
        updatedAt: now,
        name: ref.name,
        altNames: ref.altNames,
        wikidataId: ref.wikidataId,
        deleted: undefined,
      },
      ['altNames'],
    ),
  };
}

export interface AddOptions {
  now: string;
  id?: string;
  /** Add it to the watchlist. */
  watchlist?: boolean;
  /** What a pasted link told (kept when Wikidata doesn't have it). */
  keep?: { tmdbId?: number; tmdbTvId?: number; tvmazeId?: number; imdbId?: string; letterboxdUrl?: string };
}

/** The records for a movie or TV show from Wikidata. */
export function recordsFromDetails(d: MovieDetails, existing: Existing, opts: AddOptions): NewRecords {
  const { now } = opts;
  const people = new Map<string, Person>();
  const idFor = (ref: PersonRef) => {
    const { id, record } = personFor(ref, [...people.values(), ...existing.people], now);
    if (record) people.set(record.id, record);
    return id;
  };
  const show = d.kind === 'show';
  const directorIds = d.directors.map(idFor);
  const creatorIds = d.creators.map(idFor);
  const writerIds = d.writers.map(idFor);
  const cast = d.cast.map((c) => tidy({ personId: idFor(c.person), character: c.character }));

  const genres: NamedRecord[] = [];
  const genreIds = d.genres.map((def) => {
    const { id, record } = genreFor(def, [...genres, ...existing.genres], now);
    if (record) genres.push(record);
    return id;
  });

  const collections: MovieCollection[] = [];
  let collectionId: string | undefined;
  if (d.collection) {
    const id = wikidataRecordId(d.collection.wikidataId);
    const found = existing.collections.find((c) => c.id === id && !c.deleted);
    collectionId = id;
    if (!found) {
      const old = existing.collections.find((c) => c.id === id);
      collections.push(
        tidy<MovieCollection>({
          ...(old ?? {}),
          id,
          createdAt: old?.createdAt ?? now,
          updatedAt: now,
          name: d.collection.name,
          wikidataId: d.collection.wikidataId,
          deleted: undefined,
        }),
      );
    }
  }

  const movie = tidy<Movie>(
    {
      id: opts.id ?? newId(),
      createdAt: now,
      updatedAt: now,
      kind: d.kind,
      title: d.title,
      originalTitle: d.originalTitle,
      altTitles: d.altTitles,
      year: d.year,
      releaseDate: d.releaseDate,
      runtimeMinutes: d.runtimeMinutes,
      endYear: d.endYear,
      seasonCount: d.seasonCount,
      episodeCount: d.episodeCount,
      creatorIds: creatorIds.length ? [...new Set(creatorIds)] : undefined,
      directorIds: [...new Set(directorIds)],
      writerIds: [...new Set(writerIds)],
      cast,
      genreIds: [...new Set(genreIds)],
      tagIds: [],
      countries: d.countries,
      languages: d.languages,
      originalLanguage: d.originalLanguage,
      overview: d.overview,
      overviewSource: d.overview ? 'wikipedia' : undefined,
      posterUrl: d.posterUrl,
      collectionId,
      collectionNumber: d.collection?.number,
      wikidataId: d.wikidataId,
      wikipediaUrl: d.wikipediaUrl,
      // What a link told goes with the kind it's for: TMDB's movie and TV numbers differ, and
      // Letterboxd has movies only.
      tmdbId: d.tmdbId ?? (show ? undefined : opts.keep?.tmdbId),
      tmdbTvId: d.tmdbTvId ?? (show ? opts.keep?.tmdbTvId : undefined),
      tvmazeId: d.tvmazeId ?? (show ? opts.keep?.tvmazeId : undefined),
      imdbId: d.imdbId ?? opts.keep?.imdbId,
      letterboxdUrl: d.letterboxdUrl ?? (show ? undefined : opts.keep?.letterboxdUrl),
      watchlistAt: opts.watchlist ? now : undefined,
    },
    MOVIE_LISTS,
  );
  return { movie, people: [...people.values()], genres, collections };
}

/** What the form for typing a movie or show in (or editing its details) collects. */
export interface MovieForm {
  kind: 'movie' | 'show';
  title: string;
  originalTitle: string;
  titleReading: string;
  /** For a show, the year it started. */
  year: string;
  /** For a show, its last year: empty while it's still running. */
  endYear: string;
  seasonCount: string;
  episodeCount: string;
  /** For a show, one episode's length. */
  runtimeMinutes: string;
  /** Names, separated by commas. */
  directors: string;
  /** A show's creators: names, separated by commas. */
  creators: string;
  genreIds: string[];
  /** Genres typed in that don't exist yet. */
  newGenres: string[];
  tagIds: string[];
  /** Tags typed in that don't exist yet. */
  newTags: string[];
  countries: string[];
  languages: string[];
  overview: string;
  posterUrl?: string;
}

/** People by name: an existing one with this name (or other name), else a new record. */
function peopleByName(names: string[], existing: Person[], now: string): { ids: string[]; records: Person[] } {
  const ids: string[] = [];
  const records: Person[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    const key = normalize(name);
    const found = [...records, ...existing].find(
      (p) => !p.deleted && [p.name, ...p.altNames].some((n) => normalize(n) === key),
    );
    if (found) {
      ids.push(found.id);
      continue;
    }
    const p: Person = { id: newId(), createdAt: now, updatedAt: now, name, altNames: [] };
    records.push(p);
    ids.push(p.id);
  }
  return { ids: [...new Set(ids)], records };
}

const toNumber = (s: string): number | undefined => {
  const n = Number(s.trim());
  return s.trim() && Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
};

/** Typed-in details, saved onto a new movie or over an existing one (everything else on it is kept). */
export function recordsFromForm(
  form: MovieForm,
  existing: Existing,
  opts: { now: string; base?: Movie; watchlist?: boolean; id?: string },
): NewRecords {
  const { now, base } = opts;
  const show = form.kind === 'show';
  const people = peopleByName(form.directors.split(','), existing.people, now);
  const creators = peopleByName(show ? form.creators.split(',') : [], [...people.records, ...existing.people], now);
  const genres: NamedRecord[] = [];
  const genreIds = [...form.genreIds];
  for (const raw of form.newGenres) {
    const name = raw.trim();
    if (!name) continue;
    const fixed = GENRES.find((g) => normalize(g.name) === normalize(name));
    const { id, record } = genreFor(fixed ?? { id: newId(), name }, [...genres, ...existing.genres], now);
    if (record) genres.push(record);
    genreIds.push(id);
  }
  const tags: NamedRecord[] = [];
  const tagIds = [...form.tagIds];
  for (const raw of form.newTags) {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (!name) continue;
    const found = [...tags, ...(existing.tags ?? [])].find((t) => !t.deleted && normalize(t.name) === normalize(name));
    if (found) {
      tagIds.push(found.id);
      continue;
    }
    const tag: NamedRecord = { id: newId(), createdAt: now, updatedAt: now, name };
    tags.push(tag);
    tagIds.push(tag.id);
  }
  const movie = tidy<Movie>(
    {
      ...(base ?? { id: opts.id ?? newId(), createdAt: now, tagIds: [], writerIds: [], cast: [] }),
      updatedAt: now,
      kind: show ? 'show' : undefined,
      title: form.title.trim(),
      originalTitle: form.originalTitle.trim() || undefined,
      titleReading: form.titleReading.trim() || undefined,
      year: toNumber(form.year),
      runtimeMinutes: toNumber(form.runtimeMinutes),
      // A show's own details; a movie has none (they go if a show is changed into a movie).
      endYear: show ? toNumber(form.endYear) : undefined,
      seasonCount: show ? toNumber(form.seasonCount) : undefined,
      episodeCount: show ? toNumber(form.episodeCount) : undefined,
      creatorIds: show && creators.ids.length ? creators.ids : undefined,
      directorIds: people.ids,
      genreIds: [...new Set(genreIds)],
      tagIds: [...new Set(tagIds)],
      countries: [...new Set(form.countries)],
      languages: [...new Set(form.languages)],
      overview: form.overview.trim() || undefined,
      // A typed overview isn't Wikipedia's; one left as it was keeps its credit.
      overviewSource: form.overview.trim() && form.overview.trim() === base?.overview?.trim() ? base?.overviewSource : undefined,
      posterUrl: form.posterUrl || undefined,
      watchlistAt: base ? base.watchlistAt : opts.watchlist ? now : undefined,
    } as Movie,
    MOVIE_LISTS,
  );
  return { movie, people: [...people.records, ...creators.records], genres, tags, collections: [] };
}

/** The form's starting values for a movie (empty for a new one). */
export function formFor(movie: Movie | undefined, people: Map<string, Person>): MovieForm {
  const names = (ids: string[] | undefined) =>
    (ids ?? [])
      .map((id) => people.get(id)?.name)
      .filter(Boolean)
      .join(', ');
  return {
    kind: isShow(movie) ? 'show' : 'movie',
    title: movie?.title ?? '',
    originalTitle: movie?.originalTitle ?? '',
    titleReading: movie?.titleReading ?? '',
    year: movie?.year ? String(movie.year) : '',
    endYear: movie?.endYear ? String(movie.endYear) : '',
    seasonCount: movie?.seasonCount ? String(movie.seasonCount) : '',
    episodeCount: movie?.episodeCount ? String(movie.episodeCount) : '',
    runtimeMinutes: movie?.runtimeMinutes ? String(movie.runtimeMinutes) : '',
    directors: names(movie?.directorIds),
    creators: names(movie?.creatorIds),
    genreIds: [...(movie?.genreIds ?? [])],
    newGenres: [],
    tagIds: [...(movie?.tagIds ?? [])],
    newTags: [],
    countries: [...(movie?.countries ?? [])],
    languages: [...(movie?.languages ?? [])],
    overview: movie?.overview ?? '',
    posterUrl: movie?.posterUrl,
  };
}
