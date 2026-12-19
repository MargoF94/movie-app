import { describe, expect, it } from 'vitest';
import {
  LIBRARY_SCHEMA,
  NewerLibraryError,
  countChanges,
  emptyCollections,
  mergeCollections,
  mergeRecords,
  newer,
  parseLibraryFile,
  readLibraryFile,
  sameContent,
  stableStringify,
  toLibraryFile,
} from '../src/lib/merge';
import { movie, named } from './helpers';

describe('mergeRecords', () => {
  it('keeps the newest version of each record', () => {
    const local = [named('a', 'Local A', '2026-02-01'), named('b', 'Only local', '2026-01-01')];
    const remote = [named('a', 'Remote A', '2026-01-15'), named('c', 'Only remote', '2026-01-01')];
    expect(mergeRecords(local, remote).map((r) => r.name)).toEqual(['Local A', 'Only local', 'Only remote']);
  });

  it('lets a newer deletion win over an older edit, and a newer edit over an older deletion', () => {
    expect(mergeRecords([named('a', 'Edited', '2026-01-02')], [named('a', 'Edited', '2026-01-03', { deleted: true })])[0].deleted).toBe(true);
    expect(mergeRecords([named('a', 'Back', '2026-01-04')], [named('a', 'x', '2026-01-03', { deleted: true })])[0].deleted).toBeUndefined();
  });

  it('gives the same result whichever copy comes first, even on a tie', () => {
    const a = [named('x', '1', '2026-01-01'), named('y', '2', '2026-03-01'), named('z', 'tie A', '2026-05-05')];
    const b = [named('x', '3', '2026-02-01'), named('y', '4', '2026-01-01'), named('z', 'tie B', '2026-05-05')];
    expect(mergeRecords(a, b)).toEqual(mergeRecords(b, a));
    expect(newer(named('t', 'a', T), named('t', 'b', T, { deleted: true })).deleted).toBe(true);
  });

  it('keeps fields this version of the app doesn’t know', () => {
    const fromNewerApp = { ...movie('m', { updatedAt: '2026-06-01' }), soundtrackIds: ['s1'], mood: 'calm' };
    const merged = mergeRecords([movie('m')], [fromNewerApp]);
    expect(merged[0]).toMatchObject({ soundtrackIds: ['s1'], mood: 'calm' });
  });
});
const T = '2026-05-05T00:00:00.000Z';

describe('library.json', () => {
  it('round-trips with sorted keys and 2-space indents', () => {
    const c = emptyCollections();
    c.genres = [named('g1', 'Drama')];
    c.movies = [movie('m1', { title: '夏の終わりの駅', year: 2021 })];
    const text = stableStringify(toLibraryFile(c, '2026-12-01T00:00:00.000Z'));
    expect(text.startsWith('{\n  "app": "movie-app",\n')).toBe(true);
    expect(text).toContain(`"schema": ${LIBRARY_SCHEMA}`);
    expect(text.indexOf('"genres"')).toBeLessThan(text.indexOf('"movies"'));
    expect(text.endsWith('\n')).toBe(true);
    expect(sameContent(parseLibraryFile(text), c)).toBe(true);
  });

  it('is the same text for the same content, so a sync with no changes makes no commit', () => {
    const a = emptyCollections();
    a.tags = [named('b', 'B'), named('a', 'A')];
    const b = emptyCollections();
    b.tags = [named('a', 'A'), named('b', 'B')];
    expect(stableStringify(toLibraryFile(a, 's'))).toBe(stableStringify(toLibraryFile(b, 's')));
  });

  it('refuses a file saved by a newer version, instead of dropping what it doesn’t know', () => {
    const text = JSON.stringify({ app: 'movie-app', schema: LIBRARY_SCHEMA + 1, movies: [], shows: [{ id: 's' }] });
    expect(() => parseLibraryFile(text)).toThrow(NewerLibraryError);
    expect(() => parseLibraryFile(text)).toThrow('This library was saved by a newer version of the app.');
  });

  it('rejects files that aren’t a Movie Log library', () => {
    expect(() => parseLibraryFile('{"app": "reading-app", "schema": 1}')).toThrow('not a Movie Log library');
    expect(() => parseLibraryFile('not json')).toThrow('not a Movie Log library');
  });

  it('reads the save date and skips records without an id', () => {
    const { collections, info } = readLibraryFile(
      JSON.stringify({ app: 'movie-app', schema: 1, savedAt: '2026-12-01T00:00:00Z', tags: [named('t', 'x'), { name: 'no id' }] }),
    );
    expect(info.savedAt).toBe('2026-12-01T00:00:00Z');
    expect(collections.tags.map((t) => t.id)).toEqual(['t']);
    expect(collections.movies).toEqual([]);
  });

  it('detects content differences', () => {
    const a = emptyCollections();
    const b = mergeCollections(a, { ...emptyCollections(), tags: [named('t', 'x')] });
    expect(sameContent(a, b)).toBe(false);
  });
});

describe('countChanges', () => {
  it('counts records that are new or newer than this device’s', () => {
    const local = { ...emptyCollections(), tags: [named('a', 'A', '2026-02-01'), named('b', 'B')] };
    const incoming = { ...emptyCollections(), tags: [named('a', 'A old', '2026-01-01'), named('b', 'B'), named('c', 'C')] };
    expect(countChanges(local, incoming).tags).toBe(1); // only c: a is older, b is the same
  });
});
