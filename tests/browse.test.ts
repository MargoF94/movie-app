// The Library's filters and sorting, with made-up movies.
import { describe, expect, it } from 'vitest';
import { browseIndex, choices, label, libraryLink, matches, sortMovies, valuesOf, type BrowseContext } from '../src/lib/browse';
import type { Viewing } from '../src/lib/types';
import { movie, viewing } from './helpers';

const viewings: Viewing[] = [
  viewing('v1', 'a', { date: '2026-03-01', place: 'cinema', venue: 'Rio Cinema' }),
  viewing('v2', 'a', { date: '2025-07-10', place: 'streaming', service: 'MUBI ' }),
  viewing('v3', 'b', { date: '2026-11-20', place: 'streaming', service: 'Netflix' }),
  // Stopped part way: not "watched" in 2026.
  viewing('v4', 'c', { date: '2026-05-05', place: 'tv', outcome: 'stopped' }),
  viewing('v5', 'b', { date: '2024-01-01', deleted: true }),
];
const ctx: BrowseContext = {
  viewingsOf: (id) => viewings.filter((v) => v.movieId === id),
  genreName: (id) => ({ 'g-drama': 'Drama', 'g-comedy': 'Comedy' })[id],
  tagName: (id) => ({ t1: 'rainy day' })[id],
};

const a = movie('a', { title: 'The Quiet Engine', year: 2023, genreIds: ['g-drama'], tagIds: ['t1'], countries: ['JP'], originalLanguage: 'ja', rating: 4.5, runtimeMinutes: 118, createdAt: '2026-01-05T00:00:00Z' });
const b = movie('b', { title: 'Another Spring', year: 1987, genreIds: ['g-drama', 'g-comedy'], countries: ['RU'], languages: ['ru'], rating: 3, runtimeMinutes: 95, createdAt: '2026-02-01T00:00:00Z' });
const c = movie('c', { title: 'Cedar', year: 2019, genreIds: ['g-comedy'], createdAt: '2026-03-01T00:00:00Z' });
const d = movie('d', { title: 'a Map of Small Things', createdAt: '2026-04-01T00:00:00Z' });
const all = [a, b, c, d];

describe('filters', () => {
  it('knows the values a movie has for each filter', () => {
    expect(valuesOf(a, 'year', ctx)).toEqual(['2026', '2025']);
    expect(valuesOf(c, 'year', ctx)).toEqual([]); // stopped viewings don't count as watched
    expect(valuesOf(b, 'year', ctx)).toEqual(['2026']); // deleted viewings don't count
    expect(valuesOf(b, 'decade', ctx)).toEqual(['1980s']);
    expect(valuesOf(d, 'decade', ctx)).toEqual([]);
    expect(valuesOf(a, 'language', ctx)).toEqual(['ja']); // the original language when no others
    expect(valuesOf(d, 'rating', ctx)).toEqual(['none']);
    expect(valuesOf(a, 'place', ctx)).toEqual(['cinema', 'streaming']);
    expect(valuesOf(a, 'service', ctx)).toEqual(['Rio Cinema', 'MUBI']);
    expect(valuesOf(c, 'place', ctx)).toEqual(['tv']);
  });

  it('shows a movie only when it matches every filter on', () => {
    expect(matches(a, { genre: 'g-drama', year: '2026' }, ctx)).toBe(true);
    expect(matches(a, { genre: 'g-drama', year: '2024' }, ctx)).toBe(false);
    expect(matches(a, { service: 'mubi' }, ctx)).toBe(true); // any capitals
    expect(matches(d, { rating: 'none' }, ctx)).toBe(true);
    // Leaving one filter out, to count its own choices.
    expect(matches(a, { genre: 'g-comedy', year: '2026' }, ctx, 'genre')).toBe(true);
  });

  it('offers each filter’s choices with counts, given the other filters', () => {
    expect(choices(all, 'genre', {}, ctx)).toEqual([
      { value: 'g-comedy', label: 'Comedy', count: 2 },
      { value: 'g-drama', label: 'Drama', count: 2 },
    ]);
    // With "watched in 2026" on, only a and b count; a genre's own filter doesn't narrow its choices.
    expect(choices(all, 'genre', { year: '2026', genre: 'g-comedy' }, ctx)).toEqual([
      { value: 'g-drama', label: 'Drama', count: 2 },
      { value: 'g-comedy', label: 'Comedy', count: 1 },
    ]);
    expect(choices(all, 'year', {}, ctx).map((o) => o.value)).toEqual(['2026', '2025']);
    expect(choices(all, 'rating', {}, ctx).map((o) => o.label)).toEqual(['4½ stars', '3 stars', 'Not rated']);
    expect(choices(all, 'decade', {}, ctx).map((o) => o.value)).toEqual(['2020s', '2010s', '1980s']);
  });

  it('names the values in plain words', () => {
    expect(label('country', 'JP', ctx)).toBe('Japan');
    expect(label('language', 'ru', ctx)).toBe('Russian');
    expect(label('place', 'cinema', ctx)).toBe('Cinema');
    expect(label('tag', 't1', ctx)).toBe('rainy day');
    expect(label('tag', 'gone', ctx)).toBe('Unknown tag');
  });
});

describe('sorting', () => {
  const titles = (list: typeof all) => list.map((m) => m.title);

  it('sorts by title without “The”, “A” or “An”', () => {
    expect(titles(sortMovies(all, 'title', false, ctx))).toEqual(['Another Spring', 'Cedar', 'a Map of Small Things', 'The Quiet Engine']);
    expect(titles(sortMovies(all, 'title', true, ctx))).toEqual(['The Quiet Engine', 'a Map of Small Things', 'Cedar', 'Another Spring']);
  });

  it('puts movies without the value last, whichever way round', () => {
    expect(titles(sortMovies(all, 'watched', false, ctx))).toEqual(['Another Spring', 'The Quiet Engine', 'Cedar', 'a Map of Small Things']);
    expect(titles(sortMovies(all, 'watched', true, ctx))).toEqual(['The Quiet Engine', 'Another Spring', 'Cedar', 'a Map of Small Things']);
    expect(titles(sortMovies(all, 'rating', false, ctx))).toEqual(['The Quiet Engine', 'Another Spring', 'Cedar', 'a Map of Small Things']);
    expect(titles(sortMovies(all, 'year', true, ctx))).toEqual(['Another Spring', 'Cedar', 'The Quiet Engine', 'a Map of Small Things']);
  });

  it('sorts by date added and running time', () => {
    expect(titles(sortMovies(all, 'added', false, ctx))).toEqual(['a Map of Small Things', 'Cedar', 'Another Spring', 'The Quiet Engine']);
    expect(titles(sortMovies(all, 'runtime', false, ctx))).toEqual(['The Quiet Engine', 'Another Spring', 'Cedar', 'a Map of Small Things']);
  });

  it('doesn’t change the list it was given', () => {
    const list = [...all];
    sortMovies(list, 'title', false, ctx);
    expect(list).toEqual(all);
  });
});

describe('a show’s episodes', () => {
  const show = movie('s', { title: 'Lantern Street', kind: 'show', createdAt: '2026-01-01T00:00:00Z' });
  const own: Viewing[] = [viewing('sv', 's', { date: '2024-05-01', outcome: 'watching' })];
  const eps: Viewing[] = [
    viewing('e1', 's', { date: '2025-06-01', season: 1, episode: 1 }),
    viewing('e2', 's', { date: '2026-12-20', season: 1, episode: 2 }),
    viewing('e3', 's', { date: '2027-01-01', season: 1, episode: 3, deleted: true }),
  ];
  const withEpisodes: BrowseContext = {
    ...ctx,
    viewingsOf: (id) => [...viewings, ...own].filter((v) => v.movieId === id),
    episodesOf: (id) => eps.filter((v) => v.movieId === id),
  };

  it('counts the days its episodes were watched as days it was watched', () => {
    expect(valuesOf(show, 'year', withEpisodes)).toEqual(['2025', '2026']);
    expect(valuesOf(show, 'year', ctx)).toEqual([]);
    // Date watched: its latest episode, Dec 20, comes before Another Spring's Nov 20.
    expect(sortMovies([a, b, show], 'watched', false, withEpisodes).map((m) => m.id)).toEqual(['s', 'b', 'a']);
  });
});

describe('browsing', () => {
  const watched = new Set(['a', 'b']);
  it('counts the movies and watched ones for each value, A to Z', () => {
    expect(browseIndex(all, 'genre', ctx, watched)).toEqual([
      { value: 'g-comedy', label: 'Comedy', movies: 2, watched: 1 },
      { value: 'g-drama', label: 'Drama', movies: 2, watched: 2 },
    ]);
    expect(browseIndex(all, 'language', ctx, watched).map((e) => [e.label, e.movies])).toEqual([
      ['Japanese', 1], // the original language when none is listed
      ['Russian', 1],
    ]);
    expect(browseIndex(all, 'country', ctx, watched).map((e) => e.value)).toEqual(['JP', 'RU']);
  });

  it('puts decades newest first, and leaves out genres and tags that are gone', () => {
    expect(browseIndex(all, 'decade', ctx, watched).map((e) => [e.value, e.movies])).toEqual([
      ['2020s', 1],
      ['2010s', 1],
      ['1980s', 1],
    ]);
    const gone = movie('e', { genreIds: ['g-gone'], tagIds: ['t-gone', 't1'] });
    expect(browseIndex([...all, gone], 'genre', ctx, watched).map((e) => e.value)).toEqual(['g-comedy', 'g-drama']);
    expect(browseIndex([...all, gone], 'tag', ctx, watched)).toEqual([{ value: 't1', label: 'rainy day', movies: 2, watched: 1 }]);
  });

  it('opens the Library filtered by the value', () => {
    expect(libraryLink('decade', '1990s')).toBe('#/library?decade=1990s');
    expect(libraryLink('genre', 'g-sci fi&x')).toBe('#/library?genre=g-sci%20fi%26x');
  });
});
