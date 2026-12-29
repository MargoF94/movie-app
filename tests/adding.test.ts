import { describe, expect, it } from 'vitest';
import { findDuplicate, formFor, recordsFromDetails, recordsFromForm, type MovieForm } from '../src/lib/adding';
import { countryCode, countryName, languageCode } from '../src/lib/constants';
import { genresFromLabel } from '../src/lib/genres';
import { emptyCollections } from '../src/lib/merge';
import { placeholderColour, titleScale } from '../src/lib/placeholder';
import type { Person } from '../src/lib/types';
import { parseMovie } from '../src/lib/wikidata';
import { LANTERN_STREET, namedMap, ORBIT } from './fixtures/wikidata';
import { movie, named, T0 } from './helpers';

const NOW = '2026-12-22T10:00:00.000Z';
const details = () => ({ ...parseMovie(ORBIT, namedMap(), 'GB'), overview: 'A station drifts.', posterUrl: 'https://upload.wikimedia.org/p.jpg' });
const person = (id: string, name: string, extra: Partial<Person> = {}): Person => ({ id, name, altNames: [], createdAt: T0, updatedAt: T0, ...extra });

describe('recordsFromDetails', () => {
  it('makes the movie with people, genres and series that have ids from Wikidata’s', () => {
    const r = recordsFromDetails(details(), emptyCollections(), { now: NOW, id: 'm1' });
    expect(r.movie).toMatchObject({
      id: 'm1',
      title: 'Orbit Station',
      originalTitle: 'Орбитальная станция',
      year: 2019,
      runtimeMinutes: 116,
      directorIds: ['wd-Q900101'],
      writerIds: ['wd-Q900101', 'wd-Q900102'],
      cast: [
        { personId: 'wd-Q900201', character: 'Commander Vega' },
        { personId: 'wd-Q900202', character: 'Dr. Ilse Moor' },
        { personId: 'wd-Q900203' },
      ],
      genreIds: ['g-science-fiction', 'g-drama'],
      tagIds: [],
      countries: ['RU', 'CN'],
      collectionId: 'wd-Q900702',
      collectionNumber: 1,
      wikidataId: 'Q900001',
      overview: 'A station drifts.',
      overviewSource: 'wikipedia',
      createdAt: NOW,
    });
    expect(r.movie.watchlistAt).toBeUndefined();
    expect(r.people.map((p) => p.id).sort()).toEqual(['wd-Q900101', 'wd-Q900102', 'wd-Q900201', 'wd-Q900202', 'wd-Q900203']);
    expect(r.people.find((p) => p.id === 'wd-Q900101')).toMatchObject({ name: 'Mira Kalnins', altNames: ['Мира Калныньш'], wikidataId: 'Q900101' });
    expect(r.genres.map((g) => [g.id, g.name])).toEqual([
      ['g-science-fiction', 'Science fiction'],
      ['g-drama', 'Drama'],
    ]);
    expect(r.collections).toEqual([
      { id: 'wd-Q900702', name: 'Orbit Station series', wikidataId: 'Q900702', createdAt: NOW, updatedAt: NOW },
    ]);
  });

  it('leaves out empty values, so library.json stays tidy', () => {
    const r = recordsFromDetails({ ...details(), overview: undefined, posterUrl: undefined }, emptyCollections(), { now: NOW });
    const keys = Object.keys(r.movie);
    expect(keys).not.toContain('overview');
    expect(keys).not.toContain('overviewSource');
    expect(keys).not.toContain('watchlistAt');
    expect(Object.values(r.movie)).not.toContain(undefined);
  });

  it('puts it on the watchlist, and keeps what a pasted link told', () => {
    const d = { ...details(), letterboxdUrl: undefined };
    const r = recordsFromDetails(d, emptyCollections(), {
      now: NOW,
      watchlist: true,
      keep: { letterboxdUrl: 'https://letterboxd.com/film/orbit/', imdbId: 'tt1' },
    });
    expect(r.movie.watchlistAt).toBe(NOW);
    expect(r.movie.letterboxdUrl).toBe('https://letterboxd.com/film/orbit/');
    expect(r.movie.imdbId).toBe('tt9000001'); // Wikidata's wins
  });

  it('reuses what’s already there: people (adding new other names), renamed genres, series', () => {
    const existing = {
      ...emptyCollections(),
      people: [person('wd-Q900101', 'Mira K.', { wikidataId: 'Q900101' }), person('wd-Q900201', 'Anna Vetrova', { altNames: ['Анна Ветрова'] })],
      genres: [named('g-drama', 'Драма'), named('mine', 'Science fiction')],
      collections: [{ id: 'wd-Q900702', name: 'My name for it', createdAt: T0, updatedAt: T0 }],
    };
    const r = recordsFromDetails(details(), existing, { now: NOW });
    expect(r.movie.genreIds).toEqual(['mine', 'g-drama']);
    expect(r.genres).toEqual([]);
    expect(r.collections).toEqual([]);
    // Mira's name stays as I wrote it; her Russian name is added. Anna has nothing new.
    expect(r.people.find((p) => p.id === 'wd-Q900101')).toMatchObject({ name: 'Mira K.', altNames: ['Мира Калныньш'] });
    expect(r.people.find((p) => p.id === 'wd-Q900201')).toBeUndefined();
  });

  it('brings back a deleted genre rather than making a second one', () => {
    const existing = { ...emptyCollections(), genres: [named('g-drama', 'Drama', T0, { deleted: true })] };
    const r = recordsFromDetails(details(), existing, { now: NOW });
    const drama = r.genres.find((g) => g.id === 'g-drama')!;
    expect(drama.deleted).toBeUndefined();
    expect(drama.createdAt).toBe(T0);
  });
});

describe('a TV show from Wikidata', () => {
  const show = () => parseMovie(LANTERN_STREET, namedMap());

  it('is a movie record of the kind show, with its years, seasons, episodes and creators', () => {
    const r = recordsFromDetails(show(), emptyCollections(), { now: NOW, id: 's1' });
    expect(r.movie).toMatchObject({
      id: 's1',
      kind: 'show',
      title: 'Lantern Street',
      year: 2019,
      endYear: 2023,
      seasonCount: 3,
      episodeCount: 30,
      runtimeMinutes: 50,
      creatorIds: ['wd-Q900103'],
      tmdbTvId: 900003,
      tvmazeId: 900003,
      wikidataId: 'Q900003',
    });
    expect(r.people.find((p) => p.id === 'wd-Q900103')).toMatchObject({ name: 'Haru Sato', altNames: ['佐藤春'] });
    expect(r.movie).not.toHaveProperty('tmdbId');
  });

  it('keeps a pasted TMDB TV id, never as a movie’s, and no Letterboxd link', () => {
    const { tmdbTvId: _, ...d } = show();
    const r = recordsFromDetails(d as never, emptyCollections(), {
      now: NOW,
      keep: { tmdbTvId: 777, tmdbId: 888, letterboxdUrl: 'https://letterboxd.com/film/lantern/' },
    });
    expect(r.movie.tmdbTvId).toBe(777);
    expect(r.movie).not.toHaveProperty('tmdbId');
    expect(r.movie).not.toHaveProperty('letterboxdUrl');
    // A movie never takes a TV id.
    const m = recordsFromDetails(details(), emptyCollections(), { now: NOW, keep: { tmdbTvId: 777 } });
    expect(m.movie).not.toHaveProperty('tmdbTvId');
    expect(m.movie).not.toHaveProperty('kind');
    // A pasted TVmaze link's number goes with a show only, too.
    const { tvmazeId: _t, ...d2 } = show();
    expect(recordsFromDetails(d2 as never, emptyCollections(), { now: NOW, keep: { tvmazeId: 82 } }).movie.tvmazeId).toBe(82);
    expect(recordsFromDetails(details(), emptyCollections(), { now: NOW, keep: { tvmazeId: 82 } }).movie).not.toHaveProperty('tvmazeId');
  });
});

describe('findDuplicate', () => {
  const movies = [
    movie('a', { title: 'Orbit Station', originalTitle: 'Орбитальная станция', year: 2019, wikidataId: 'Q900001' }),
    movie('b', { title: 'Paper Fox', year: 2004, tmdbId: 900002 }),
    movie('c', { title: 'Lantern', year: 1990, imdbId: 'tt9000003' }),
    movie('d', { title: 'Gone', year: 2001, deleted: true }),
  ];

  it('matches by Wikidata, TMDB or IMDb id', () => {
    expect(findDuplicate(movies, { wikidataId: 'Q900001' })?.id).toBe('a');
    expect(findDuplicate(movies, { tmdbId: 900002, title: 'Other' })?.id).toBe('b');
    expect(findDuplicate(movies, { imdbId: 'tt9000003' })?.id).toBe('c');
  });

  it('matches by title (or original title, any capitals) and year', () => {
    expect(findDuplicate(movies, { title: 'orbit station', year: 2019 })?.id).toBe('a');
    expect(findDuplicate(movies, { title: 'Station', originalTitle: 'ОРБИТАЛЬНАЯ СТАНЦИЯ', year: 2019 })?.id).toBe('a');
    expect(findDuplicate(movies, { title: 'Orbit Station', year: 2020 })).toBeUndefined();
  });

  it('tells a show from a movie of the same name and year, and matches shows by TMDB TV id', () => {
    const list = [...movies, movie('s', { kind: 'show', title: 'Paper Fox', year: 2004, tmdbTvId: 900002 })];
    expect(findDuplicate(list, { kind: 'show', title: 'Paper Fox', year: 2004 })?.id).toBe('s');
    expect(findDuplicate(list, { title: 'Paper Fox', year: 2004 })?.id).toBe('b');
    expect(findDuplicate(movies, { kind: 'show', title: 'Paper Fox', year: 2004 })).toBeUndefined();
    // TMDB numbers movies and shows apart: a TV id only matches a TV id.
    expect(findDuplicate(list, { kind: 'show', tmdbTvId: 900002, title: 'Other' })?.id).toBe('s');
    expect(findDuplicate(movies, { kind: 'show', tmdbTvId: 900002, title: 'Other' })).toBeUndefined();
    // …and by TVmaze number.
    const listed = [...movies, movie('t', { kind: 'show', title: 'Paper Fox', year: 2004, tvmazeId: 82 })];
    expect(findDuplicate(listed, { kind: 'show', tvmazeId: 82, title: 'Other' })?.id).toBe('t');
  });

  it('never matches deleted movies, the movie itself, or a different Wikidata movie', () => {
    expect(findDuplicate(movies, { title: 'Gone', year: 2001 })).toBeUndefined();
    expect(findDuplicate(movies, { id: 'a', title: 'Orbit Station', year: 2019 })).toBeUndefined();
    expect(findDuplicate(movies, { wikidataId: 'Q900099', title: 'Orbit Station', year: 2019 })).toBeUndefined();
  });
});

describe('recordsFromForm', () => {
  const form = (fields: Partial<MovieForm> = {}): MovieForm => ({ ...formFor(undefined, new Map()), title: 'Kitchen Light', ...fields });

  it('makes a typed-in movie, reusing people by name or other name', () => {
    const existing = { ...emptyCollections(), people: [person('p1', 'Haru Sato', { altNames: ['佐藤春'] })] };
    const r = recordsFromForm(
      form({ directors: '佐藤春, Ada Holm , ', year: '2011', runtimeMinutes: '95', countries: ['JP'], languages: ['ja'] }),
      existing,
      { now: NOW, id: 'm9', watchlist: true },
    );
    expect(r.movie).toMatchObject({ id: 'm9', title: 'Kitchen Light', year: 2011, runtimeMinutes: 95, countries: ['JP'], languages: ['ja'], watchlistAt: NOW });
    expect(r.movie.directorIds[0]).toBe('p1');
    expect(r.people).toHaveLength(1);
    expect(r.people[0].name).toBe('Ada Holm');
    expect(r.movie.directorIds[1]).toBe(r.people[0].id);
  });

  it('keeps the movie’s tags, and makes typed ones that don’t exist yet', () => {
    const existing = { ...emptyCollections(), tags: [named('t1', 'Rainy day')] };
    const base = { ...recordsFromForm(form(), emptyCollections(), { now: NOW, id: 'm1' }).movie, tagIds: ['t0'] };
    const r = recordsFromForm(form({ tagIds: ['t0'], newTags: ['rainy  DAY', ' festival ', 'Festival'] }), existing, { now: NOW, base });
    expect(r.tags?.map((t) => t.name)).toEqual(['festival']);
    expect(r.movie.tagIds).toEqual(['t0', 't1', r.tags![0].id]);
    expect(formFor(r.movie, new Map()).tagIds).toEqual(r.movie.tagIds);
  });

  it('makes new genres: the usual ones with their fixed id', () => {
    const r = recordsFromForm(form({ newGenres: ['drama', 'Tokusatsu'] }), emptyCollections(), { now: NOW });
    expect(r.genres.map((g) => g.name)).toEqual(['Drama', 'Tokusatsu']);
    expect(r.genres[0].id).toBe('g-drama');
    expect(r.movie.genreIds).toEqual(r.genres.map((g) => g.id));
  });

  it('makes a typed-in TV show with its years, seasons, episodes and creators', () => {
    const existing = { ...emptyCollections(), people: [person('p1', 'Haru Sato')] };
    const r = recordsFromForm(
      form({ kind: 'show', title: 'Lantern Street', year: '2019', endYear: '', seasonCount: '3', episodeCount: '30', runtimeMinutes: '50', creators: 'Haru Sato, Mira Kalnins' }),
      existing,
      { now: NOW, id: 's1' },
    );
    expect(r.movie).toMatchObject({ id: 's1', kind: 'show', year: 2019, seasonCount: 3, episodeCount: 30, runtimeMinutes: 50 });
    expect(r.movie).not.toHaveProperty('endYear');
    expect(r.movie.creatorIds?.[0]).toBe('p1');
    expect(r.people.map((p) => p.name)).toEqual(['Mira Kalnins']);
    // And back in the form, to edit.
    const people = new Map([...existing.people, ...r.people].map((p) => [p.id, p]));
    expect(formFor(r.movie, people)).toMatchObject({ kind: 'show', year: '2019', endYear: '', seasonCount: '3', creators: 'Haru Sato, Mira Kalnins' });
  });

  it('drops a show’s own details when it’s changed into a movie', () => {
    const base = movie('s1', { kind: 'show', title: 'Lantern Street', year: 2019, endYear: 2023, seasonCount: 3, episodeCount: 30, creatorIds: ['p1'] });
    const start = formFor(base, new Map([['p1', person('p1', 'Haru Sato')]]));
    const r = recordsFromForm({ ...start, kind: 'movie' }, emptyCollections(), { now: NOW, base });
    for (const gone of ['kind', 'endYear', 'seasonCount', 'episodeCount', 'creatorIds']) expect(r.movie).not.toHaveProperty(gone);
    expect(r.movie.year).toBe(2019);
  });

  it('changes only the fields in the form, keeping the rest of the movie', () => {
    const base = movie('m1', {
      title: 'Orbit Station',
      wikidataId: 'Q900001',
      cast: [{ personId: 'wd-Q900201' }],
      overview: 'From Wikipedia.',
      overviewSource: 'wikipedia',
      watchlistAt: T0,
      originalTitle: 'Орбитальная станция',
    });
    const people = new Map([['wd-Q900101', person('wd-Q900101', 'Mira Kalnins')]]);
    const start = formFor({ ...base, directorIds: ['wd-Q900101'] }, people);
    expect(start.directors).toBe('Mira Kalnins');
    const same = recordsFromForm({ ...start, originalTitle: '' }, { ...emptyCollections(), people: [...people.values()] }, { now: NOW, base });
    expect(same.movie).toMatchObject({ id: 'm1', wikidataId: 'Q900001', cast: [{ personId: 'wd-Q900201' }], overviewSource: 'wikipedia', watchlistAt: T0 });
    expect(same.movie.directorIds).toEqual(['wd-Q900101']);
    expect(same.movie.originalTitle).toBeUndefined();
    expect(same.people).toEqual([]);
    // A summary of my own drops Wikipedia's credit.
    const mine = recordsFromForm({ ...start, overview: 'My own words.' }, emptyCollections(), { now: NOW, base });
    expect(mine.movie.overviewSource).toBeUndefined();
  });
});

describe('codes from Wikidata’s names', () => {
  it('turns country names into codes, old countries too', () => {
    expect(countryCode('Japan')).toBe('JP');
    expect(countryCode("People's Republic of China")).toBe('CN');
    expect(countryCode('United States of America')).toBe('US');
    expect(countryCode('Soviet Union')).toBe('SU');
    expect(countryCode('West Germany')).toBe('DE');
    expect(countryCode('Atlantis')).toBeUndefined();
    expect(countryName('SU')).toBe('Soviet Union');
    expect(countryName('HK')).toBe('Hong Kong');
  });

  it('turns language names into codes', () => {
    expect(languageCode('Japanese')).toBe('ja');
    expect(languageCode('Russian')).toBe('ru');
    expect(languageCode('Mandarin Chinese')).toBe('zh');
    expect(languageCode('Cantonese')).toBe('yue');
    expect(languageCode('Hebrew')).toBe('he');
    expect(languageCode('Klingon')).toBeUndefined();
  });

  it('tidies genres', () => {
    expect(genresFromLabel('teen drama film').map((g) => g.name)).toEqual(['Drama']);
    expect(genresFromLabel('black comedy film').map((g) => g.name)).toEqual(['Comedy']);
    expect(genresFromLabel('isekai').map((g) => g.name)).toEqual(['Fantasy']);
    expect(genresFromLabel('mockumentary').map((g) => g.name)).toEqual(['Comedy']);
    expect(genresFromLabel('neo-noir').map((g) => g.name)).toEqual(['Crime']);
    expect(genresFromLabel('black-and-white film')).toEqual([]);
    // TV's own names.
    expect(genresFromLabel('sitcom').map((g) => g.name)).toEqual(['Comedy']);
    expect(genresFromLabel('telenovela').map((g) => g.name)).toEqual(['Drama']);
    expect(genresFromLabel('soap opera').map((g) => g.name)).toEqual(['Drama']);
    expect(genresFromLabel('drama television series').map((g) => g.name)).toEqual(['Drama']);
    expect(genresFromLabel('reality television')).toEqual([]);
  });
});

describe('placeholderColour', () => {
  it('gives a title always the same dark colour', () => {
    expect(placeholderColour('Paper Fox')).toBe(placeholderColour(' paper fox '));
    expect(placeholderColour('Paper Fox')).toMatch(/^hsl\(\d+ 24% 27%\)$/);
  });

  it('writes titles with long words smaller, but not Chinese or Japanese ones', () => {
    expect(titleScale('Paper Fox')).toBe(1);
    expect(titleScale('The Cartographer’s Dog')).toBeCloseTo(10 / 14);
    expect(titleScale('Supercalifragilisticexpialidocious')).toBe(0.6);
    expect(titleScale('千と千尋の神隠しの物語と記憶と夢')).toBe(1);
  });
});
