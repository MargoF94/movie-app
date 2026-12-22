import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, loadAll, saveRecords } from '../src/lib/db';
import { library } from '../src/lib/store.svelte';
import { emptyCollections } from '../src/lib/merge';
import type { Movie } from '../src/lib/types';
import { movie, named, T0 } from './helpers';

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

    await undoFinish!();
    expect(library.status('m1')).toBe('watching');
    expect(library.viewingsOf('m1')[0].date).toBe('2026-12-20');
    await undoStart!();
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
