// The library in memory, backed by IndexedDB. Screens read `library.*`; every change goes
// through library.put() (or the helpers below, which call it), so it is stamped, saved on
// this device and synced.
import { defaultSettings } from './constants';
import { isShow } from './shows';
import * as db from './db';
import { emptyCollections, mergeCollections, newer } from './merge';
import { COLLECTION_NAMES } from './types';
import type { BaseRecord, CollectionName, Collections, Goal, ListEntry, Movie, MovieCollection, MovieList, NamedRecord, Settings, Status, Viewing } from './types';
import type { NewRecords } from './adding';
import type { Change } from './bulk';
import { allEpisodes, isEpisode, markEpisodes, sameSeasons, seasonCounts, unmarkEpisode, type Ep, type EpisodeList } from './episodes';
import { goalFor, goalId, goalsOfYear } from './goals';
import { hasMovie, newList, shownEntries } from './lists';
import { upgradeCollections, upgrades } from './upgrade';
import { collator, newId, normalize, nowIso, today } from './util';
import { activeViewing, detailsOf, movieStatus, ratingAfter, sortViewings, transition, watchedMovieIds, type StatusDetails } from './viewings';

type Listener = () => void;

/** Puts back what a change replaced. */
export type Undo = () => Promise<void>;

/** A status change: its Undo, and the viewing it logged or changed (to add details to). */
export interface StatusResult {
  undo: Undo;
  viewing?: Viewing;
}

/** Episodes ticked: their Undo, how many, and whether that started or finished the show. */
export interface EpisodeResult {
  undo: Undo;
  logged: number;
  started: boolean;
  finished: boolean;
}

export type NamedCollection = 'genres' | 'tags';

class Library {
  data = $state.raw<Collections>(emptyCollections());
  loaded = $state(false);

  movies = $derived(this.data.movies.filter((m) => !m.deleted));
  moviesById = $derived(new Map(this.movies.map((m) => [m.id, m])));
  /**
   * Viewings of movies and whole shows. Episodes watched are apart (episodeViewings): a show's
   * status, its viewings list, the diary, Home and Stats don't count them (see episodes.ts).
   */
  viewings = $derived(sortViewings(this.data.viewings.filter((v) => !v.deleted && !isEpisode(v) && this.moviesById.has(v.movieId))));
  /** Each episode of a TV show watched, oldest first. */
  episodeViewings = $derived(sortViewings(this.data.viewings.filter((v) => !v.deleted && isEpisode(v) && this.moviesById.has(v.movieId))));
  /** The movies watched all the way through at least once. */
  watchedIds = $derived(watchedMovieIds(this.viewings));
  /** Movies without TV shows, and their viewings: what Stats and the yearly goal count for now. */
  films = $derived(this.movies.filter((m) => !isShow(m)));
  filmViewings = $derived(this.viewings.filter((v) => !isShow(this.moviesById.get(v.movieId))));
  /** Whether the library has a TV show (screens that count movies only then say so). */
  hasShows = $derived(this.movies.some(isShow));

  viewingsByMovie = $derived.by(() => {
    const map = new Map<string, Viewing[]>();
    for (const v of this.viewings) {
      const list = map.get(v.movieId);
      if (list) list.push(v);
      else map.set(v.movieId, [v]);
    }
    return map;
  });

  episodesByShow = $derived.by(() => {
    const map = new Map<string, Viewing[]>();
    for (const v of this.episodeViewings) {
      const list = map.get(v.movieId);
      if (list) list.push(v);
      else map.set(v.movieId, [v]);
    }
    return map;
  });

  /** Every movie's status, worked out from its viewings and the watchlist. */
  /** Pinned to the top of Home, the most recently pinned first. */
  pinned = $derived(this.movies.filter((m) => m.pinnedAt).sort((a, b) => b.pinnedAt!.localeCompare(a.pinnedAt!) || a.id.localeCompare(b.id)));
  statusById = $derived(new Map(this.movies.map((m) => [m.id, movieStatus(m, this.viewingsByMovie.get(m.id) ?? [])])));

  peopleById = $derived(new Map(this.data.people.filter((p) => !p.deleted).map((p) => [p.id, p])));
  genresById = $derived(new Map(this.data.genres.filter((g) => !g.deleted).map((g) => [g.id, g])));
  collectionsById = $derived(new Map(this.data.collections.filter((c) => !c.deleted).map((c) => [c.id, c])));
  /** My lists, A to Z. */
  lists = $derived(this.data.lists.filter((l) => !l.deleted).sort((a, b) => collator.compare(a.name, b.name)));

  settings = $derived<Settings>(
    this.data.settings.find((s) => s.id === 'settings' && !s.deleted) ?? defaultSettings(''),
  );

  #listeners = new Set<Listener>();

  // Other open tabs of the app share their changes here, so every tab's copy stays current.
  #channel: BroadcastChannel | null =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('movie-app-library') : null;

  constructor() {
    this.#channel?.addEventListener('message', (e: MessageEvent) => {
      const { name, records, local } = e.data as { name: CollectionName; records: BaseRecord[]; local: boolean };
      if (!this.loaded || !COLLECTION_NAMES.includes(name)) return;
      // Already saved to IndexedDB by the other tab: only update memory.
      this.data = mergeCollections(this.data, { ...emptyCollections(), [name]: records });
      if (local) this.#emit();
    });
  }

  #broadcast(name: CollectionName, records: BaseRecord[], local: boolean) {
    try {
      this.#channel?.postMessage({ name, records, local });
    } catch {
      /* ignore: another tab catches up when it next loads */
    }
  }

  async load(): Promise<void> {
    this.data = await db.loadAll();
    this.loaded = true;
    // Records saved by an older version of the app: brought up to date once, and synced.
    for (const [name, records] of Object.entries(upgrades(this.data))) {
      await this.put(name as CollectionName, records as never);
    }
  }

  /** Called after every change made on this device (sync uses it). */
  onChange(fn: Listener): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  #emit() {
    for (const fn of this.#listeners) fn();
  }

  /** Inserts or updates records: stamps updatedAt, saves them on this device and tells sync. */
  async put<K extends CollectionName>(name: K, records: Collections[K][number][]): Promise<void> {
    if (records.length === 0) return;
    const now = nowIso();
    // Snapshot: records may be reactive proxies, which IndexedDB can't store.
    const stamped = records.map((r) => ({ ...$state.snapshot(r), createdAt: r.createdAt || now, updatedAt: now }));
    const ids = new Set(stamped.map((r) => r.id));
    const next = [...(this.data[name] as BaseRecord[]).filter((r) => !ids.has(r.id)), ...stamped];
    this.data = { ...this.data, [name]: next };
    await db.saveRecords(name, stamped as BaseRecord[]);
    this.#broadcast(name, stamped as BaseRecord[], true);
    this.#emit();
  }

  /** Deletes records: they stay as deletion markers, so the deletion reaches other devices. */
  async remove<K extends CollectionName>(name: K, records: BaseRecord[]): Promise<void> {
    await this.put(name, records.map((r) => ({ ...r, deleted: true })) as Collections[K][number][]);
  }

  /** The current version of records, to put back with an Undo. */
  #current<K extends CollectionName>(name: K, ids: string[]): Collections[K][number][] {
    const want = new Set(ids);
    return (this.data[name] as BaseRecord[]).filter((r) => want.has(r.id)) as Collections[K][number][];
  }

  /**
   * An Undo for changing these records: puts back the ones there now as they are (with a new
   * stamp, so that wins everywhere), and deletes the ones that are new.
   */
  #undoFor(parts: [CollectionName, BaseRecord[]][]): Undo {
    const before = parts.map(([name, recs]) => {
      const current = this.#current(name, recs.map((r) => r.id));
      const there = new Set(current.map((r) => r.id));
      return [name, current, recs.filter((r) => !there.has(r.id))] as const;
    });
    return async () => {
      for (const [name, recs, created] of before) {
        await this.put(name, recs as never);
        await this.remove(name, created);
      }
    };
  }

  /**
   * Merges records from another copy of the library (sync or a backup). Only records newer
   * than this device's are saved. Doesn't count as a change here (nothing new to upload).
   * Returns how many records changed.
   */
  async applyRemote(incoming: Collections): Promise<number> {
    // A copy saved by an older version of the app may still have old records.
    const remote = upgradeCollections(incoming);
    const changed: Partial<Record<CollectionName, BaseRecord[]>> = {};
    let count = 0;
    for (const name of COLLECTION_NAMES) {
      const local = new Map((this.data[name] as BaseRecord[]).map((r) => [r.id, r]));
      const incomingNewer = (remote[name] as BaseRecord[]).filter((r) => {
        const mine = local.get(r.id);
        return !mine || (mine !== r && newer(mine, r) === r && JSON.stringify(mine) !== JSON.stringify(r));
      });
      if (incomingNewer.length) {
        changed[name] = incomingNewer;
        count += incomingNewer.length;
      }
    }
    if (count === 0) return 0;
    this.data = mergeCollections(this.data, remote);
    for (const [name, records] of Object.entries(changed)) {
      // Plain copies: IndexedDB can't store reactive proxies (a caller may pass screen state).
      await db.saveRecords(name as CollectionName, $state.snapshot(records) as BaseRecord[]);
      this.#broadcast(name as CollectionName, records, false);
    }
    return count;
  }

  // ---- movies and viewings ---------------------------------------------------

  movie(id: string): Movie | undefined {
    return this.moviesById.get(id);
  }

  viewingsOf(movieId: string): Viewing[] {
    return this.viewingsByMovie.get(movieId) ?? [];
  }

  /** The episodes of this show watched, oldest first. */
  episodesOf(showId: string): Viewing[] {
    return this.episodesByShow.get(showId) ?? [];
  }

  /** Saves a movie with the people, genres and series it points to (those first). */
  async addRecords(r: NewRecords): Promise<void> {
    await this.put('people', r.people);
    await this.put('genres', r.genres);
    await this.put('tags', r.tags ?? []);
    await this.put('collections', r.collections);
    await this.put('movies', [r.movie]);
  }

  status(movieId: string): Status {
    return this.statusById.get(movieId) ?? 'none';
  }

  /**
   * Changes a movie's status by adding, changing or removing its viewings and watchlist mark
   * (see transition in viewings.ts). `details.date` defaults to today. Returns an Undo and the
   * viewing logged or changed, or null when nothing changed.
   */
  async setStatus(movie: Movie, target: Status, details: StatusDetails = { date: today() }): Promise<StatusResult | null> {
    const fresh = this.movie(movie.id) ?? movie;
    const change = transition(fresh, this.viewingsOf(movie.id), target, details, nowIso());
    if (!change.movie && !change.upsert.length && !change.remove.length) return null;
    const undo = this.#undoFor([
      ['viewings', [...change.upsert, ...change.remove]],
      ['movies', change.movie ? [change.movie] : []],
    ]);
    await this.put('viewings', change.upsert);
    await this.remove('viewings', change.remove);
    if (change.movie) await this.put('movies', [change.movie]);
    return { undo, viewing: change.upsert[0] };
  }

  /**
   * One tap on Log a viewing: watched today, at the usual place from Settings. A viewing in
   * progress is finished, keeping what it already says.
   */
  async logToday(movie: Movie): Promise<StatusResult | null> {
    const active = activeViewing(this.viewingsOf(movie.id));
    const fields = active ? detailsOf(active) : {};
    const place = fields.place ?? this.settings.place;
    return this.setStatus(movie, 'watched', { date: today(), fields: place ? { ...fields, place } : fields });
  }

  /**
   * Saves a changed viewing. A rating newly given to the latest viewing becomes the movie's too
   * (ratingAfter). Returns an Undo for both.
   */
  async saveViewing(viewing: Viewing): Promise<Undo> {
    const movie = this.movie(viewing.movieId);
    const before = this.data.viewings.find((v) => v.id === viewing.id);
    const rating = movie ? ratingAfter(movie, this.viewingsOf(movie.id), viewing, before) : undefined;
    const changed = movie && rating !== movie.rating ? [{ ...movie, rating }] : [];
    const undo = this.#undoFor([['viewings', [viewing]], ['movies', changed]]);
    await this.put('viewings', [viewing]);
    if (changed.length) await this.put('movies', changed);
    return undo;
  }

  /**
   * Changes a movie's own fields, such as its rating, review, favourite or notes. A field set to
   * undefined, '' or false is removed. Returns an Undo.
   */
  async updateMovie(movie: Movie, patch: Partial<Movie>): Promise<Undo> {
    const next: Record<string, unknown> = { ...(this.movie(movie.id) ?? movie), ...patch };
    for (const [k, v] of Object.entries(patch)) if (v === undefined || v === '' || v === false) delete next[k];
    const record = next as unknown as Movie;
    const undo = this.#undoFor([['movies', [record]]]);
    await this.put('movies', [record]);
    return undo;
  }

  /** Changes a series (name, how many there are, notes). An empty value takes the field away. Returns an Undo. */
  async updateSeries(series: MovieCollection, patch: Partial<MovieCollection>): Promise<Undo> {
    const next: Record<string, unknown> = { ...(this.collectionsById.get(series.id) ?? series), ...patch };
    for (const [k, v] of Object.entries(patch)) if (v === undefined || v === '') delete next[k];
    const record = next as unknown as MovieCollection;
    const undo = this.#undoFor([['collections', [record]]]);
    await this.put('collections', [record]);
    return undo;
  }

  // ---- a TV show's episodes ------------------------------------------------------

  /**
   * Ticks episodes of a show as watched on `date` (unset: don't remember); see markEpisodes in
   * episodes.ts for how that starts or finishes the show. `list` is its episode list, when known
   * (it says which episode is the last, and whether the show has ended). Null when nothing changed.
   */
  async markEpisodes(show: Movie, eps: Ep[], opts: { date?: string; skipSeen?: boolean; list?: EpisodeList } = {}): Promise<EpisodeResult | null> {
    const fresh = this.movie(show.id) ?? show;
    const last = allEpisodes(fresh, opts.list).at(-1);
    const change = markEpisodes(fresh, this.viewingsOf(fresh.id), this.episodesOf(fresh.id), eps, {
      date: opts.date,
      skipSeen: opts.skipSeen,
      last: last && { season: last.season, episode: last.number },
      ended: opts.list ? opts.list.ended : !!fresh.endYear,
      now: nowIso(),
    });
    if (!change.logged) return null;
    const undo = this.#undoFor([
      ['viewings', change.upsert],
      ['movies', change.movie ? [change.movie] : []],
    ]);
    await this.put('viewings', change.upsert);
    if (change.movie) await this.put('movies', [change.movie]);
    return { undo, logged: change.logged, started: change.started, finished: change.finished };
  }

  /** Unticks an episode (how far I am moves back when it pointed there). Returns an Undo, or null. */
  async unmarkEpisode(show: Movie, ep: Ep): Promise<Undo | null> {
    const change = unmarkEpisode(this.viewingsOf(show.id), this.episodesOf(show.id), ep, nowIso());
    if (!change.remove.length) return null;
    const undo = this.#undoFor([['viewings', [...change.upsert, ...change.remove]]]);
    await this.put('viewings', change.upsert);
    await this.remove('viewings', change.remove);
    return undo;
  }

  /**
   * Keeps what TVmaze told about a show with it: its number and how many episodes each season has,
   * so other devices and offline pages have them. Saves only when that changed.
   */
  async saveSeasons(show: Movie, list: EpisodeList): Promise<void> {
    const fresh = this.movie(show.id);
    if (!fresh) return;
    const seasons = seasonCounts(list);
    if (fresh.tvmazeId === list.tvmazeId && sameSeasons(fresh.seasons, seasons)) return;
    await this.put('movies', [{ ...fresh, tvmazeId: list.tvmazeId, seasons }]);
  }

  /** Deletes one viewing (it stays as a deletion marker). Returns an Undo. */
  async deleteViewing(viewing: Viewing): Promise<Undo> {
    const undo = this.#undoFor([['viewings', [viewing]]]);
    await this.remove('viewings', [viewing]);
    return undo;
  }

  /** Deletes a movie and its viewings (they stay as deletion markers, so this reaches other devices). */
  async deleteMovie(movie: Movie): Promise<Undo> {
    const viewings = this.data.viewings.filter((v) => v.movieId === movie.id && !v.deleted);
    const undo = this.#undoFor([['movies', [movie]], ['viewings', viewings]]);
    await this.remove('viewings', viewings);
    await this.remove('movies', [movie]);
    return undo;
  }

  // ---- lists ---------------------------------------------------------------------

  list(id: string): MovieList | undefined {
    return this.lists.find((l) => l.id === id);
  }

  /** A list's movies as shown, in order: those still in the library, each once. */
  listEntries(list: MovieList): ListEntry[] {
    return shownEntries(list, (id) => this.moviesById.has(id));
  }

  /** The lists a movie is on. */
  listsOf(movieId: string): MovieList[] {
    return this.lists.filter((l) => hasMovie(l, movieId));
  }

  async createList(name: string, fields: { description?: string; ranked?: boolean } = {}, movieIds: string[] = []): Promise<MovieList> {
    const list = newList(name, fields, movieIds);
    await this.put('lists', [list]);
    return list;
  }

  /** Saves a list as given (a new order, a note, its name…). */
  async saveList(list: MovieList): Promise<void> {
    await this.put('lists', [list]);
  }

  /** Saves movies added to or taken off lists (lists.ts editLists). Returns an Undo. */
  async changeLists(change: Change<MovieList>): Promise<Undo> {
    await this.put('lists', change.records);
    return async () => {
      await this.put('lists', change.undo((id) => this.data.lists.find((l) => l.id === id)));
    };
  }

  /** Deletes a list; its movies stay in the library. Returns an Undo. */
  async deleteList(list: MovieList): Promise<Undo> {
    const undo = this.#undoFor([['lists', [list]]]);
    await this.remove('lists', [list]);
    return undo;
  }

  // ---- genres and tags ---------------------------------------------------------

  named(collection: NamedCollection): NamedRecord[] {
    return this.data[collection].filter((r) => !r.deleted).sort((a, b) => collator.compare(a.name, b.name));
  }

  /** A genre or tag with this name (any capitals), if there is one. */
  findNamed(collection: NamedCollection, name: string): NamedRecord | undefined {
    const key = normalize(name);
    return this.data[collection].find((r) => !r.deleted && normalize(r.name) === key);
  }

  /** How many movies use a genre or tag. */
  usageCount(collection: NamedCollection, id: string): number {
    const field = collection === 'genres' ? 'genreIds' : 'tagIds';
    return this.movies.filter((m) => m[field].includes(id)).length;
  }

  /** Finds a genre or tag by name (any capitals) or creates it; returns its id. */
  async ensureNamed(collection: NamedCollection, name: string, id = newId()): Promise<string> {
    const trimmed = name.trim();
    const existing = this.findNamed(collection, trimmed);
    if (existing) return existing.id;
    const now = nowIso();
    await this.put(collection, [{ id, createdAt: now, updatedAt: now, name: trimmed }]);
    return id;
  }

  async renameNamed(collection: NamedCollection, record: NamedRecord, name: string): Promise<Undo> {
    const undo = this.#undoFor([[collection, [record]]]);
    await this.put(collection, [{ ...record, name: name.trim() }]);
    return undo;
  }

  /** Moves every movie from one genre or tag to another, and deletes the first. */
  async mergeNamed(collection: NamedCollection, from: NamedRecord, into: NamedRecord): Promise<Undo> {
    const field = collection === 'genres' ? 'genreIds' : 'tagIds';
    const changed = this.movies
      .filter((m) => m[field].includes(from.id))
      .map((m) => ({ ...m, [field]: [...new Set(m[field].map((x) => (x === from.id ? into.id : x)))] }));
    const undo = this.#undoFor([['movies', changed], [collection, [from]]]);
    await this.put('movies', changed);
    await this.remove(collection, [from]);
    return undo;
  }

  /** Deletes a genre or tag and takes it off every movie. */
  async deleteNamed(collection: NamedCollection, record: NamedRecord): Promise<Undo> {
    const field = collection === 'genres' ? 'genreIds' : 'tagIds';
    const changed = this.movies
      .filter((m) => m[field].includes(record.id))
      .map((m) => ({ ...m, [field]: m[field].filter((x) => x !== record.id) }));
    const undo = this.#undoFor([['movies', changed], [collection, [record]]]);
    await this.put('movies', changed);
    await this.remove(collection, [record]);
    return undo;
  }

  // ---- goals --------------------------------------------------------------------

  /** A year's goal, if one is set. */
  goal(year: number): Goal | undefined {
    return goalFor(this.data.goals, year);
  }

  /**
   * Sets a year's goal: movies, and hours if wanted. With neither, the year's goal is taken away (it
   * stays as a deletion marker, so that reaches other devices). Every device gives a year's goal the
   * same id, so goals set on two devices merge into one. Returns an Undo.
   */
  async saveGoal(year: number, target: { movies?: number; hours?: number }): Promise<Undo> {
    if (!target.movies && !target.hours) {
      const set = goalsOfYear(this.data.goals, year);
      const undo = this.#undoFor([['goals', set]]);
      await this.remove('goals', set);
      return undo;
    }
    const current = this.goal(year);
    const id = current?.id ?? goalId(year);
    // A goal taken away earlier comes back as the same record.
    const base = current ?? this.data.goals.find((g) => g.id === id);
    const next: Record<string, unknown> = { ...(base ?? { id, createdAt: '' }), year, movies: target.movies, hours: target.hours };
    for (const k of ['movies', 'hours']) if (next[k] === undefined) delete next[k];
    delete next.deleted;
    const record = next as unknown as Goal;
    const undo = this.#undoFor([['goals', [record]]]);
    await this.put('goals', [record]);
    return undo;
  }

  // ---- settings -----------------------------------------------------------------

  async saveSettings(patch: Partial<Omit<Settings, 'id'>>): Promise<void> {
    const current = this.data.settings.find((s) => s.id === 'settings' && !s.deleted) ?? defaultSettings(nowIso());
    await this.put('settings', [{ ...current, ...patch, id: 'settings' }]);
  }
}

export const library = new Library();
