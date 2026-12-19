import { describe, expect, it } from 'vitest';
import { emptyCollections } from '../src/lib/merge';
import type { Movie } from '../src/lib/types';
import { upgradeCollections, upgradeRecord, upgrades } from '../src/lib/upgrade';
import { movie, T0 } from './helpers';

describe('upgrading old records', () => {
  // As a hand-made or very old record might look: no list fields, and a field this version doesn't know.
  const old = { id: 'm', createdAt: T0, updatedAt: T0, title: 'Saltwater Hymns', moodColour: 'teal' } as unknown as Movie;

  it('adds missing list fields, keeping every other field and updatedAt', () => {
    const up = upgradeRecord('movies', old) as Movie & { moodColour: string };
    expect(up).toMatchObject({ title: 'Saltwater Hymns', moodColour: 'teal', updatedAt: T0, genreIds: [], cast: [], countries: [] });
  });

  it('is safe to run twice', () => {
    const once = upgradeRecord('movies', old)!;
    expect(upgradeRecord('movies', once)).toBeUndefined();
    expect(upgradeRecord('movies', movie('fine'))).toBeUndefined();
  });

  it('leaves deletion markers and kinds without steps alone', () => {
    expect(upgradeRecord('movies', { ...old, deleted: true })).toBeUndefined();
    expect(upgradeRecord('goals', { id: 'goal-2026', createdAt: T0, updatedAt: T0 })).toBeUndefined();
  });

  it('upgrades only what needs it', () => {
    const c = { ...emptyCollections(), movies: [old, movie('fine')], people: [{ id: 'p', createdAt: T0, updatedAt: T0, name: 'Ada' } as never] };
    const up = upgrades(c);
    expect(up.movies?.map((m) => m.id)).toEqual(['m']);
    expect(up.people?.[0]).toMatchObject({ altNames: [] });
    const all = upgradeCollections(c);
    expect(all.movies[1]).toBe(c.movies[1]);
  });
});
