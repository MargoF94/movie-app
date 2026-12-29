import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, loadAll, saveRecords } from '../src/lib/db';
import { library } from '../src/lib/store.svelte';
import { editLists } from '../src/lib/lists';
import { emptyCollections } from '../src/lib/merge';
import type { Goal, Movie } from '../src/lib/types';
import { movie, named, T0, viewing } from './helpers';

beforeEach(async () => {
  for (const t of db.tables) await t.clear();
  await library.load();
});

describe('library.put', () => {
  it('stamps updatedAt, saves on the device and tells sync', async () => {
    let changes = 0;
    const stop = library.onChange(() => changes++);
    await library.put('movies', [movie('m1', { title: 'Paper Lanterns at Dusk' })]);
    stop();
    expect(changes).toBe(1);
    const saved = (await loadAll()).movies[0];
    expect(saved.title).toBe('Paper Lanterns at Dusk');
    expect(saved.updatedAt > T0).toBe(true);
    expect(saved.createdAt).toBe(T0);
    expect(library.movie('m1')?.title).toBe('Paper Lanterns at Dusk');
  });

  it('keeps fields this version of the app doesn’t know', async () => {
    await library.put('movies', [{ ...movie('m1'), soundtrack: 'yes' } as Movie]);
    expect((await loadAll()).movies[0]).toMatchObject({ soundtrack: 'yes' });
  });

  it('deletes by leaving a marker', async () => {
    await library.put('movies', [movie('m1')]);
    await library.remove('movies', [library.movie('m1')!]);
    expect(library.movie('m1')).toBeUndefined();
    expect((await loadAll()).movies[0].deleted).toBe(true);
  });
});

describe('library.applyRemote', () => {
  it('saves only records newer than this device’s, without counting as a change here', async () => {
    await library.put('tags', [named('t1', 'mine')]);
    const mine = library.data.tags[0];
    let changes = 0;
    const stop = library.onChange(() => changes++);
    const n = await library.applyRemote({
      ...emptyCollections(),
      tags: [named('t1', 'older', '2020-01-01T00:00:00.000Z'), named('t2', 'theirs')],
    });
    stop();
    expect(n).toBe(1);
    expect(changes).toBe(0);
    expect(library.data.tags.find((t) => t.id === 't1')).toEqual(mine);
    expect((await loadAll()).tags.map((t) => t.name).sort()).toEqual(['mine', 'theirs']);
  });

  it('brings records from older versions up to date', async () => {
    await library.applyRemote({ ...emptyCollections(), movies: [{ id: 'old', createdAt: T0, updatedAt: T0, title: 'Old' } as Movie] });
    expect(library.movie('old')?.genreIds).toEqual([]);
  });
});

describe('upgrades on load', () => {
  it('upgrade old records once and sync them', async () => {
    await saveRecords('movies', [{ id: 'old', createdAt: T0, updatedAt: T0, title: 'Old' } as Movie]);
    let changes = 0;
    const stop = library.onChange(() => changes++);
    await library.load();
    stop();
    expect(changes).toBe(1);
    expect((await loadAll()).movies[0]).toMatchObject({ genreIds: [], tagIds: [], title: 'Old' });
  });
});

describe('genres and tags', () => {
  beforeEach(async () => {
    await library.put('tags', [named('rainy', 'rainy day'), named('rain', 'Rain')]);
    await library.put('movies', [movie('a', { tagIds: ['rainy'] }), movie('b', { tagIds: ['rain', 'rainy'] })]);
  });

  it('finds names with any capitals', () => {
    expect(library.findNamed('tags', 'RAINY DAY')?.id).toBe('rainy');
  });

  it('delete a tag from every movie, with Undo', async () => {
    const undo = await library.deleteNamed('tags', library.findNamed('tags', 'rainy day')!);
    expect(library.named('tags').map((t) => t.name)).toEqual(['Rain']);
    expect(library.movie('b')?.tagIds).toEqual(['rain']);
    await undo();
    expect(library.named('tags').map((t) => t.name)).toEqual(['Rain', 'rainy day']);
    expect(library.movie('b')?.tagIds).toEqual(['rain', 'rainy']);
    expect(library.usageCount('tags', 'rainy')).toBe(2);
  });

  it('merge one tag into another, with Undo', async () => {
    const undo = await library.mergeNamed('tags', library.findNamed('tags', 'rain')!, library.findNamed('tags', 'rainy day')!);
    expect(library.movie('b')?.tagIds).toEqual(['rainy']);
    expect(library.findNamed('tags', 'rain')).toBeUndefined();
    await undo();
    expect(library.movie('b')?.tagIds).toEqual(['rain', 'rainy']);
    expect(library.findNamed('tags', 'rain')).toBeDefined();
  });
});

describe('settings', () => {
  it('are one record that keeps what isn’t changed', async () => {
    await library.saveSettings({ theme: 'dark' });
    await library.saveSettings({ region: 'JP' });
    expect(library.settings).toMatchObject({ id: 'settings', theme: 'dark', region: 'JP', place: 'streaming' });
    expect((await loadAll()).settings).toHaveLength(1);
  });
});

describe('adding and deleting movies', () => {
  it('saves a movie with its people and genres, and deletes it with an Undo', async () => {
    await library.addRecords({
      movie: movie('m1', { title: 'Orbit Station', directorIds: ['wd-Q1'], genreIds: ['g-drama'] }),
      people: [{ id: 'wd-Q1', name: 'Mira Kalnins', altNames: [], createdAt: T0, updatedAt: T0 }],
      genres: [named('g-drama', 'Drama')],
      collections: [],
    });
    expect(library.peopleById.get('wd-Q1')?.name).toBe('Mira Kalnins');
    expect(library.genresById.get('g-drama')?.name).toBe('Drama');
    await library.put('viewings', [{ id: 'v1', movieId: 'm1', createdAt: T0, updatedAt: T0, date: '2026-12-01' }]);
    expect(library.viewings).toHaveLength(1);

    const undo = await library.deleteMovie(library.movie('m1')!);
    expect(library.movie('m1')).toBeUndefined();
    expect(library.viewings).toHaveLength(0);
    const saved = await loadAll();
    expect(saved.movies[0].deleted).toBe(true);
    expect(saved.viewings[0].deleted).toBe(true);

    await undo();
    expect(library.movie('m1')?.title).toBe('Orbit Station');
    expect(library.viewings).toHaveLength(1);
  });

  it('puts a movie on the watchlist and takes it off', async () => {
    await library.put('movies', [movie('m1')]);
    expect(library.status('m1')).toBe('none');
    await library.setStatus(library.movie('m1')!, 'want');
    expect(library.movie('m1')?.watchlistAt).toBeTruthy();
    expect(library.status('m1')).toBe('want');
    await library.setStatus(library.movie('m1')!, 'none');
    expect(library.movie('m1')).not.toHaveProperty('watchlistAt');
    expect(library.status('m1')).toBe('none');
  });
});

describe('statuses', () => {
  it('logs and finishes viewings, and Undo puts back exactly what was there', async () => {
    await library.put('movies', [movie('m1', { watchlistAt: T0 })]);
    expect(library.status('m1')).toBe('want');

    const undoStart = await library.setStatus(library.movie('m1')!, 'watching', { date: '2026-12-20' });
    expect(library.status('m1')).toBe('watching');
    expect(library.movie('m1')).not.toHaveProperty('watchlistAt');
    expect(library.viewingsOf('m1')).toMatchObject([{ date: '2026-12-20', outcome: 'watching' }]);

    const undoFinish = await library.setStatus(library.movie('m1')!, 'watched', { date: '2026-12-22' });
    expect(library.status('m1')).toBe('watched');
    expect(library.viewingsOf('m1')).toHaveLength(1);
    expect(library.viewingsOf('m1')[0]).not.toHaveProperty('outcome');

    await undoFinish!.undo();
    expect(library.status('m1')).toBe('watching');
    expect(library.viewingsOf('m1')[0].date).toBe('2026-12-20');
    await undoStart!.undo();
    expect(library.status('m1')).toBe('want');
    expect(library.viewingsOf('m1')).toHaveLength(0);
    // The started viewing stays as a deletion marker, so the Undo reaches other devices.
    expect((await loadAll()).viewings[0].deleted).toBe(true);

    expect(await library.setStatus(library.movie('m1')!, 'want')).toBeNull();
  });

  it('edits and deletes single viewings, with Undo', async () => {
    await library.put('movies', [movie('m1')]);
    await library.setStatus(library.movie('m1')!, 'watched', {});
    const v = library.viewingsOf('m1')[0];
    expect(v).not.toHaveProperty('date');
    const undoEdit = await library.saveViewing({ ...v, date: '2020-05-01' });
    expect(library.viewingsOf('m1')[0].date).toBe('2020-05-01');
    await undoEdit();
    expect(library.viewingsOf('m1')[0]).not.toHaveProperty('date');
    const undoDelete = await library.deleteViewing(library.viewingsOf('m1')[0]);
    expect(library.status('m1')).toBe('none');
    await undoDelete();
    expect(library.status('m1')).toBe('watched');
  });
});

describe('logging and rating', () => {
  it('logs a viewing in one tap, at the usual place, with Undo', async () => {
    await library.saveSettings({ place: 'cinema' });
    await library.put('movies', [movie('m1', { watchlistAt: T0 })]);
    const done = await library.logToday(library.movie('m1')!);
    expect(done!.viewing).toMatchObject({ movieId: 'm1', place: 'cinema' });
    expect(library.status('m1')).toBe('watched');
    await done!.undo();
    expect(library.status('m1')).toBe('want');
  });

  it('finishing a movie in progress keeps where it was watched', async () => {
    await library.saveSettings({ place: 'cinema' });
    await library.put('movies', [movie('m1')]);
    await library.put('viewings', [viewing('a', 'm1', { outcome: 'watching', place: 'tv' })]);
    const done = await library.logToday(library.movie('m1')!);
    expect(done!.viewing).toMatchObject({ id: 'a', place: 'tv' });
    expect(done!.viewing).not.toHaveProperty('outcome');
  });

  it('a new rating on the latest viewing rates the movie, and Undo puts both back', async () => {
    await library.put('movies', [movie('m1', { rating: 3 })]);
    await library.put('viewings', [viewing('a', 'm1', { date: '2026-12-01' })]);
    const undo = await library.saveViewing({ ...library.viewingsOf('m1')[0], rating: 4.5 });
    expect(library.movie('m1')!.rating).toBe(4.5);
    await undo();
    expect(library.movie('m1')!.rating).toBe(3);
    expect(library.viewingsOf('m1')[0]).not.toHaveProperty('rating');
  });

  it('changes and clears a movie’s own fields, with Undo', async () => {
    await library.put('movies', [movie('m1', { rating: 3, favorite: true, review: 'Good', reviewSpoiler: true })]);
    const undo = await library.updateMovie(library.movie('m1')!, { rating: undefined, favorite: false, review: '', reviewSpoiler: false, notes: 'Seen with Anna' });
    const m = library.movie('m1')!;
    for (const gone of ['rating', 'favorite', 'review', 'reviewSpoiler']) expect(m).not.toHaveProperty(gone);
    expect(m.notes).toBe('Seen with Anna');
    await undo();
    expect(library.movie('m1')).toMatchObject({ rating: 3, favorite: true, review: 'Good', reviewSpoiler: true });
    expect(library.movie('m1')).not.toHaveProperty('notes');
  });
});

describe('lists', () => {
  it('makes a list, shows only movies still in the library, and finds the lists a movie is on', async () => {
    await library.put('movies', [movie('m1'), movie('m2'), movie('m3')]);
    const best = await library.createList('Best of 2026', { ranked: true }, ['m1', 'm2']);
    await library.createList('Another', {}, ['m2']);
    expect(library.lists.map((l) => l.name)).toEqual(['Another', 'Best of 2026']);
    expect(library.listsOf('m2').map((l) => l.name)).toEqual(['Another', 'Best of 2026']);
    expect((await loadAll()).lists).toHaveLength(2);

    const undoDelete = await library.deleteMovie(library.movie('m1')!);
    expect(library.listEntries(library.list(best.id)!).map((e) => e.movieId)).toEqual(['m2']);
    await undoDelete();
    expect(library.listEntries(library.list(best.id)!).map((e) => e.movieId)).toEqual(['m1', 'm2']);
  });

  it('adds and takes off movies with an Undo that keeps a move made since', async () => {
    await library.put('movies', [movie('m1'), movie('m2'), movie('m3')]);
    const l = await library.createList('Watch with Sam', {}, ['m1', 'm2', 'm3']);
    const undo = await library.changeLists(editLists([{ list: library.list(l.id)!, remove: ['m2'] }]));
    expect(library.list(l.id)!.entries.map((e) => e.movieId)).toEqual(['m1', 'm3']);
    await library.saveList({ ...library.list(l.id)!, entries: [{ movieId: 'm3' }, { movieId: 'm1' }] });
    await undo();
    expect(library.list(l.id)!.entries.map((e) => e.movieId)).toEqual(['m3', 'm2', 'm1']);
  });

  it('deletes a list with an Undo; its movies stay', async () => {
    await library.put('movies', [movie('m1')]);
    const l = await library.createList('Old list', {}, ['m1']);
    const undo = await library.deleteList(l);
    expect(library.list(l.id)).toBeUndefined();
    expect((await loadAll()).lists[0].deleted).toBe(true);
    expect(library.movie('m1')).toBeTruthy();
    await undo();
    expect(library.list(l.id)?.entries).toEqual([{ movieId: 'm1' }]);
  });
});

describe('series', () => {
  it('changes a series with an Undo, and an empty value takes the field away', async () => {
    await library.put('collections', [{ id: 'c1', name: 'Orbit Cycle', createdAt: T0, updatedAt: T0, totalCount: 3, notes: 'Old notes', wikidataId: 'Q1' }]);
    const undo = await library.updateSeries(library.collectionsById.get('c1')!, { name: 'The Orbit Cycle', totalCount: undefined, notes: '' });
    expect(library.collectionsById.get('c1')).toMatchObject({ name: 'The Orbit Cycle', wikidataId: 'Q1' });
    expect(library.collectionsById.get('c1')).not.toHaveProperty('totalCount');
    expect(library.collectionsById.get('c1')).not.toHaveProperty('notes');
    await undo();
    expect(library.collectionsById.get('c1')).toMatchObject({ name: 'Orbit Cycle', totalCount: 3, notes: 'Old notes' });
  });

  it('knows which movies were watched through', async () => {
    await library.put('movies', [movie('m1'), movie('m2'), movie('m3')]);
    await library.put('viewings', [viewing('v1', 'm1'), viewing('v2', 'm2', { outcome: 'stopped' }), viewing('v3', 'm3', { deleted: true })]);
    expect([...library.watchedIds]).toEqual(['m1']);
  });
});

describe('goals', () => {
  it('sets a year’s goal under the id every device uses, and edits it with an Undo', async () => {
    const undoSet = await library.saveGoal(2026, { movies: 50 });
    expect(library.goal(2026)).toMatchObject({ id: 'goal-2026', year: 2026, movies: 50 });
    expect(library.goal(2026)?.hours).toBeUndefined();
    // Fields from a newer version of the app survive an edit.
    await library.put('goals', [{ ...library.goal(2026)!, colour: 'blue' } as Goal]);
    const undoEdit = await library.saveGoal(2026, { movies: 40, hours: 100 });
    expect(library.goal(2026)).toMatchObject({ movies: 40, hours: 100, colour: 'blue' });
    await undoEdit();
    expect(library.goal(2026)).toMatchObject({ movies: 50, colour: 'blue' });
    expect(library.goal(2026)?.hours).toBeUndefined();
    await undoSet();
    expect(library.goal(2026)).toBeUndefined();
    expect((await loadAll()).goals).toEqual([expect.objectContaining({ id: 'goal-2026', deleted: true })]);
  });

  it('takes a goal away with an Undo; setting one again brings back the same record', async () => {
    await library.saveGoal(2026, { movies: 50, hours: 100 });
    const undo = await library.saveGoal(2026, {});
    expect(library.goal(2026)).toBeUndefined();
    expect(library.data.goals.find((g) => g.id === 'goal-2026')?.deleted).toBe(true);
    await undo();
    expect(library.goal(2026)).toMatchObject({ movies: 50, hours: 100 });
    await library.saveGoal(2026, {});
    await library.saveGoal(2026, { movies: 12 });
    const again = library.goal(2026)!;
    expect(again).toMatchObject({ id: 'goal-2026', movies: 12 });
    expect(again.deleted).toBeUndefined();
    expect(again.hours).toBeUndefined();
    expect(library.data.goals).toHaveLength(1);
    expect(library.goal(2025)).toBeUndefined();
  });

  it('shows the shared record when a backup brought another goal for the year, and takes both away', async () => {
    await library.put('goals', [
      { id: 'goal-2026', createdAt: T0, updatedAt: T0, year: 2026, movies: 50 },
      { id: 'other', createdAt: T0, updatedAt: T0, year: 2026, movies: 30 },
    ]);
    expect(library.goal(2026)?.movies).toBe(50);
    const undo = await library.saveGoal(2026, {});
    expect(library.goal(2026)).toBeUndefined();
    expect(library.data.goals.every((g) => g.deleted)).toBe(true);
    await undo();
    expect(library.data.goals.filter((g) => !g.deleted).map((g) => g.id).sort()).toEqual(['goal-2026', 'other']);
  });
});

describe('pinned', () => {
  it('lists pinned movies, the newest pin first; unpinning has an Undo', async () => {
    await library.put('movies', [
      movie('a', { pinnedAt: '2026-12-01T10:00:00.000Z' }),
      movie('b', { pinnedAt: '2026-12-20T10:00:00.000Z' }),
      movie('c'),
      movie('d', { pinnedAt: '2026-12-25T10:00:00.000Z', deleted: true }),
    ]);
    expect(library.pinned.map((m) => m.id)).toEqual(['b', 'a']);
    const undo = await library.updateMovie(library.movie('b')!, { pinnedAt: undefined });
    expect(library.pinned.map((m) => m.id)).toEqual(['a']);
    expect('pinnedAt' in library.movie('b')!).toBe(false);
    await undo();
    expect(library.pinned.map((m) => m.id)).toEqual(['b', 'a']);
  });
});

describe('TV shows in the library', () => {
  it('sit with the movies, and are left out of what counts movies only (Stats and the goal)', async () => {
    await library.put('movies', [movie('m'), movie('s', { kind: 'show', title: 'Lantern Street' })]);
    await library.put('viewings', [viewing('vm', 'm', { date: '2026-12-01' }), viewing('vs', 's', { date: '2026-12-02', outcome: 'watching' })]);
    expect(library.movies.map((m) => m.id).sort()).toEqual(['m', 's']);
    expect(library.hasShows).toBe(true);
    expect(library.films.map((m) => m.id)).toEqual(['m']);
    expect(library.filmViewings.map((v) => v.id)).toEqual(['vm']);
    expect(library.status('s')).toBe('watching');
    await library.remove('movies', [library.movie('s')!]);
    expect(library.hasShows).toBe(false);
  });

  it('keep how far I am when I start watching one', async () => {
    const show = movie('s', { kind: 'show', title: 'Lantern Street' });
    await library.put('movies', [show]);
    await library.setStatus(show, 'watching', { date: '2026-12-01', season: 2, episode: 5 });
    expect(library.viewingsOf('s')[0]).toMatchObject({ outcome: 'watching', stoppedAtSeason: 2, stoppedAtEpisode: 5 });
  });
});

describe('a TV show’s episodes', () => {
  const show = movie('s', { kind: 'show', title: 'Lantern Street', year: 2019, endYear: 2023, seasons: [{ number: 1, episodes: 2 }, { number: 2, episodes: 1 }] });

  it('are kept apart from viewings, so they don’t make the show Watched or reach the diary', async () => {
    await library.put('movies', [show]);
    await library.put('viewings', [viewing('e1', 's', { season: 1, episode: 1, date: '2026-12-01' })]);
    expect(library.viewings).toEqual([]);
    expect(library.viewingsOf('s')).toEqual([]);
    expect(library.episodesOf('s').map((v) => v.id)).toEqual(['e1']);
    expect(library.episodeViewings.map((v) => v.id)).toEqual(['e1']);
    expect(library.status('s')).toBe('none');
  });

  it('are ticked with one Undo for everything that changed', async () => {
    await library.put('movies', [{ ...show, watchlistAt: '2026-12-01T00:00:00.000Z' }]);
    const r = await library.markEpisodes(show, [{ season: 1, episode: 1 }], { date: '2026-12-29' });
    expect(r).toMatchObject({ logged: 1, started: true, finished: false });
    expect(library.status('s')).toBe('watching');
    expect(library.viewingsOf('s')[0]).toMatchObject({ stoppedAtSeason: 1, stoppedAtEpisode: 1 });
    expect(library.movie('s')?.watchlistAt).toBeUndefined();
    await r!.undo();
    expect(library.episodesOf('s')).toEqual([]);
    expect(library.viewingsOf('s')).toEqual([]);
    expect(library.status('s')).toBe('want');
  });

  it('finish a show that has ended with its last episode, by the counts it keeps', async () => {
    await library.put('movies', [show]);
    const r = await library.markEpisodes(show, [{ season: 1, episode: 1 }, { season: 1, episode: 2 }, { season: 2, episode: 1 }], { skipSeen: true });
    expect(r).toMatchObject({ logged: 3, started: true, finished: true });
    expect(library.status('s')).toBe('watched');
    // Nothing left to mark: no change.
    expect(await library.markEpisodes(show, [{ season: 1, episode: 1 }], { skipSeen: true })).toBeNull();
  });

  it('are unticked with Undo', async () => {
    await library.put('movies', [show]);
    await library.markEpisodes(show, [{ season: 1, episode: 1 }, { season: 1, episode: 2 }], { date: '2026-12-29' });
    const undo = await library.unmarkEpisode(show, { season: 1, episode: 2 });
    expect(library.episodesOf('s').map((v) => v.episode)).toEqual([1]);
    expect(library.viewingsOf('s')[0]).toMatchObject({ stoppedAtSeason: 1, stoppedAtEpisode: 1 });
    await undo!();
    expect(library.episodesOf('s').map((v) => v.episode).sort()).toEqual([1, 2]);
    expect(library.viewingsOf('s')[0]).toMatchObject({ stoppedAtSeason: 1, stoppedAtEpisode: 2 });
    expect(await library.unmarkEpisode(show, { season: 2, episode: 1 })).toBeNull();
  });

  it('go when the show is deleted, and come back with Undo', async () => {
    await library.put('movies', [show]);
    await library.markEpisodes(show, [{ season: 1, episode: 1 }]);
    const undo = await library.deleteMovie(library.movie('s')!);
    expect(library.episodeViewings).toEqual([]);
    expect((await db.records('viewings').toArray()).every((v) => v.deleted)).toBe(true);
    await undo();
    expect(library.episodesOf('s')).toHaveLength(1);
  });

  it('keep TVmaze’s number and season counts with the show, saved only when they change', async () => {
    const plain = movie('s', { kind: 'show', title: 'Lantern Street' });
    await library.put('movies', [plain]);
    const list = {
      tvmazeId: 900003,
      fetchedAt: '2026-12-29T12:00:00.000Z',
      ended: false,
      seasons: [{ number: 1 }],
      episodes: [{ season: 1, number: 1 }, { season: 1, number: 2 }],
    };
    await library.saveSeasons(plain, list);
    const saved = library.movie('s')!;
    expect(saved).toMatchObject({ tvmazeId: 900003, seasons: [{ number: 1, episodes: 2 }] });
    await library.saveSeasons(saved, list);
    expect(library.movie('s')!.updatedAt).toBe(saved.updatedAt);
  });
});
