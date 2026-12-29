import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchFilmography,
  fetchMovie,
  fetchPersonInfo,
  fetchSeries,
  LOOKUP_UNREACHABLE,
  LookupError,
  lookupLink,
  parseLink,
  parseMovie,
  parseQuery,
  photoFromSummary,
  posterFromSummary,
  referencedIds,
  scriptLanguage,
  searchMovies,
  showDescription,
  WORK_FILTER,
} from '../src/lib/wikidata';
import {
  LANTERN_STREET,
  MIRA,
  MIRA_SUMMARY,
  MOONLIGHT_FERRY,
  namedMap,
  ORBIT,
  ORBIT_SUMMARY,
  PAPER_FOX,
  wikiAnswer,
  type FakeWiki,
} from './fixtures/wikidata';

// ---- a pretend Wikidata and Wikipedia, answering like the real ones ----

interface Fake extends FakeWiki {
  fail?: 'network' | 429;
}

function fake(f: Fake = {}) {
  const calls: URL[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    calls.push(url);
    if (f.fail === 'network') throw new TypeError('Failed to fetch');
    if (f.fail === 429) return new Response('You are making too many requests', { status: 429 });
    const { status, body } = wikiAnswer(url, f);
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---- what was typed ----

describe('parseQuery', () => {
  it('finds a year at the end, to put that year’s movie first', () => {
    expect(parseQuery('Orbit 1997')).toEqual({ text: 'Orbit', year: 1997 });
    expect(parseQuery('  Orbit  (1997) ')).toEqual({ text: 'Orbit', year: 1997 });
  });

  it('leaves titles that are numbers, or end in a far-off year, alone', () => {
    expect(parseQuery('1917')).toEqual({ text: '1917' });
    expect(parseQuery('Station 2149')).toEqual({ text: 'Station 2149' });
  });
});

describe('parseLink', () => {
  it('reads IMDb links and ids', () => {
    expect(parseLink('https://www.imdb.com/title/tt9000001/?ref_=nv_sr')).toEqual({ kind: 'imdb', id: 'tt9000001' });
    expect(parseLink('https://m.imdb.com/fr/title/tt9000001/')).toEqual({ kind: 'imdb', id: 'tt9000001' });
    expect(parseLink('TT9000001')).toEqual({ kind: 'imdb', id: 'tt9000001' });
  });

  it('reads TMDB movie and TV show links', () => {
    expect(parseLink('https://www.themoviedb.org/movie/900001-orbit-station?language=en')).toEqual({
      kind: 'tmdb',
      id: 900001,
      words: 'orbit station',
    });
    expect(parseLink('https://www.themoviedb.org/movie/900001')).toEqual({ kind: 'tmdb', id: 900001, words: undefined });
    expect(parseLink('https://www.themoviedb.org/tv/900003-lantern-street')).toEqual({ kind: 'tmdb-tv', id: 900003, words: 'lantern street' });
    expect(parseLink('https://www.tvmaze.com/shows/900003/lantern-street')).toEqual({ kind: 'tvmaze', id: 900003, words: 'lantern street' });
    expect(parseLink('tvmaze.com/shows/82')).toEqual({ kind: 'tvmaze', id: 82, words: undefined });
    expect(parseLink('https://www.themoviedb.org/ja-JP/tv/900003')).toEqual({ kind: 'tmdb-tv', id: 900003, words: undefined });
  });

  it('reads Letterboxd film links, also from someone’s diary', () => {
    const want = { kind: 'letterboxd', slug: 'orbit-1997', url: 'https://letterboxd.com/film/orbit-1997/' };
    expect(parseLink('https://letterboxd.com/film/orbit-1997/')).toEqual(want);
    expect(parseLink('letterboxd.com/someone/film/orbit-1997/1/')).toEqual(want);
    expect(parseLink('https://boxd.it/abcd')).toEqual({ kind: 'letterboxd-short' });
  });

  it('reads Wikipedia and Wikidata links', () => {
    expect(parseLink('https://en.wikipedia.org/wiki/Orbit_Station_(film)#Plot')).toMatchObject({
      kind: 'wikipedia',
      lang: 'en',
      title: 'Orbit Station (film)',
    });
    expect(parseLink('https://ja.m.wikipedia.org/wiki/%E7%B4%99%E3%81%AE%E7%8B%90')).toMatchObject({ kind: 'wikipedia', lang: 'ja', title: '紙の狐' });
    expect(parseLink('https://www.wikidata.org/wiki/Q900001')).toEqual({ kind: 'wikidata', id: 'Q900001' });
    expect(parseLink('q900001')).toEqual({ kind: 'wikidata', id: 'Q900001' });
  });

  it('leaves titles alone', () => {
    expect(parseLink('Orbit Station')).toBeUndefined();
    expect(parseLink('https://example.com/film/orbit')).toBeUndefined();
  });
});

describe('scriptLanguage', () => {
  it('tells the script typed', () => {
    expect(scriptLanguage('紙の狐')).toBe('ja');
    expect(scriptLanguage('Орбита')).toBe('ru');
    expect(scriptLanguage('궤도')).toBe('ko');
    expect(scriptLanguage('Orbit')).toBe('en');
  });
});

// ---- one movie ----

describe('parseMovie', () => {
  const d = parseMovie(ORBIT, namedMap(), 'GB');

  it('reads titles: English, the original in its own language, and others for searching', () => {
    expect(d.title).toBe('Orbit Station');
    expect(d.originalLanguage).toBe('ru');
    expect(d.originalTitle).toBe('Орбитальная станция');
    expect(d.altTitles).toEqual(['軌道ステーション']);
  });

  it('takes the year from the first release and the release date for my country', () => {
    expect(d.year).toBe(2019);
    expect(d.releaseDate).toBe('2020-06-01');
    expect(parseMovie(ORBIT, namedMap()).releaseDate).toBe('2019-09-05');
    expect(parseMovie(ORBIT, namedMap(), 'JP').releaseDate).toBe('2019-09-05');
  });

  it('skips deprecated values and turns the runtime into minutes', () => {
    expect(d.runtimeMinutes).toBe(116); // 6930 seconds, the preferred value
    expect(d.letterboxdUrl).toBe('https://letterboxd.com/film/orbit-station/');
    expect(d.cast.map((c) => c.person.name)).not.toContain('Q900204');
  });

  it('names people, with their name in the movie’s own language', () => {
    expect(d.directors).toEqual([{ wikidataId: 'Q900101', name: 'Mira Kalnins', altNames: ['Мира Калныньш'] }]);
    expect(d.writers.map((p) => p.name)).toEqual(['Mira Kalnins', 'Pavel Orlov']);
    expect(d.writers[1].altNames).toEqual(['Павел Орлов']);
  });

  it('lists the cast once each, with characters by name or by item', () => {
    expect(d.cast.map((c) => [c.person.name, c.character])).toEqual([
      ['Anna Vetrova', 'Commander Vega'],
      ['Lev Arkin', 'Dr. Ilse Moor'],
      ['Sasha Belaya', undefined],
    ]);
  });

  it('tidies genres and turns countries and languages into codes', () => {
    expect(d.genres.map((g) => g.name)).toEqual(['Science fiction', 'Drama']);
    expect(d.countries).toEqual(['RU', 'CN']);
    expect(d.languages).toEqual(['ru', 'zh']);
  });

  it('keeps real series and skips lists', () => {
    expect(d.collection).toEqual({ wikidataId: 'Q900702', name: 'Orbit Station series', number: 1 });
  });

  it('reads the other sites’ ids and the Wikipedia article', () => {
    expect(d.tmdbId).toBe(900001);
    expect(d.imdbId).toBe('tt9000001');
    expect(d.wikipediaUrl).toBe('https://en.wikipedia.org/wiki/Orbit_Station_(film)');
  });

  it('uses the voice cast for animation, and its own Wikipedia when there is no English one', () => {
    const fox = parseMovie(PAPER_FOX, namedMap());
    expect(fox.genres.map((g) => g.name).sort()).toEqual(['Animation', 'Fantasy']);
    expect(fox.cast).toEqual([{ person: { wikidataId: 'Q900206', name: 'Yuki Mori', altNames: ['森雪'] }, character: 'Kitsune' }]);
    expect(fox.year).toBe(2004);
    expect(fox.releaseDate).toBeUndefined(); // only the year is known
    expect(fox.runtimeMinutes).toBe(90);
    expect(fox.originalTitle).toBe('紙の狐');
    expect(fox.wikipediaUrl).toBe('https://ja.wikipedia.org/wiki/%E7%B4%99%E3%81%AE%E7%8B%90');
  });

  it('asks for the names of everything it points to, once', () => {
    const ids = referencedIds(ORBIT);
    expect(ids).toEqual(expect.arrayContaining(['Q900101', 'Q900102', 'Q900201', 'Q900301', 'Q900401', 'Q900501', 'Q900503', 'Q900601', 'Q900702']));
    expect(ids).not.toContain('Q900204'); // deprecated
    expect(ids).not.toContain('Q900205'); // voice cast, not used when there's a cast
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('TV shows', () => {
  const show = parseMovie(LANTERN_STREET, namedMap());

  it('knows a TV show by what Wikidata says it is', () => {
    expect(show.kind).toBe('show');
    expect(parseMovie(ORBIT, namedMap()).kind).toBeUndefined();
    expect(parseMovie(PAPER_FOX, namedMap()).kind).toBeUndefined();
    expect(parseMovie(MOONLIGHT_FERRY, namedMap()).kind).toBe('show');
  });

  it('knows one from its seasons, episodes or TMDB TV id when its kind isn’t one it knows', () => {
    const { P31: _, ...claims } = LANTERN_STREET.claims!;
    expect(parseMovie({ ...LANTERN_STREET, claims }, namedMap()).kind).toBe('show');
    // A TV film with a number of episodes (a two-part film) is still a film.
    const tvFilm = { ...LANTERN_STREET, claims: { ...claims, P31: [{ ...LANTERN_STREET.claims!.P31[0], mainsnak: { snaktype: 'value' as const, datavalue: { type: 'wikibase-entityid', value: { id: 'Q506240' } } } }] } };
    expect(parseMovie(tvFilm, namedMap()).kind).toBeUndefined();
  });

  it('reads its years, seasons, episodes, episode length and creators', () => {
    expect(show).toMatchObject({
      title: 'Lantern Street',
      originalTitle: 'ランタン通り',
      year: 2019,
      endYear: 2023,
      releaseDate: '2019-04-07',
      seasonCount: 3,
      episodeCount: 30,
      runtimeMinutes: 50,
      countries: ['JP'],
      tmdbTvId: 900003,
      tvmazeId: 900003,
      imdbId: 'tt9000003',
    });
    expect(show.creators.map((p) => [p.name, p.altNames])).toEqual([['Haru Sato', ['佐藤春']]]);
    expect(show.genres.map((g) => g.name)).toEqual(['Drama']);
    // Its TMDB number is a TV one, and Letterboxd has no shows.
    expect(show.tmdbId).toBeUndefined();
    expect(show.letterboxdUrl).toBeUndefined();
    // A movie has no creators or seasons.
    const movie = parseMovie(ORBIT, namedMap());
    expect([movie.creators, movie.seasonCount, movie.endYear, movie.tmdbTvId, movie.tvmazeId]).toEqual([[], undefined, undefined, undefined, undefined]);
  });

  it('asks for its creators’ names', () => {
    expect(referencedIds(LANTERN_STREET)).toContain('Q900103');
  });

  it('leaves the last year out while it’s running, and ends a miniseries the year it aired', () => {
    const { P582: _, ...running } = LANTERN_STREET.claims!;
    expect(parseMovie({ ...LANTERN_STREET, claims: running }, namedMap()).endYear).toBeUndefined();
    const ferry = parseMovie(MOONLIGHT_FERRY, namedMap());
    expect([ferry.year, ferry.endYear, ferry.episodeCount]).toEqual([2021, 2021, 4]);
  });

  it('starts at its start time when that comes before its first airing', () => {
    const early = { ...LANTERN_STREET, claims: { ...LANTERN_STREET.claims!, P580: [{ ...LANTERN_STREET.claims!.P580[0], mainsnak: { snaktype: 'value' as const, datavalue: { type: 'time', value: { time: '+2018-12-30T00:00:00Z', precision: 11 } } } }] } };
    expect(parseMovie(early, namedMap())).toMatchObject({ year: 2018, releaseDate: '2018-12-30', endYear: 2023 });
  });

  it('tells shows from films by their descriptions in search results', () => {
    for (const d of ['2019 Japanese television series', 'Japanese anime television series', 'American sitcom', '2021 British miniseries', 'российский телесериал', '日本のテレビドラマ']) {
      expect(showDescription(d), d).toBe(true);
    }
    for (const d of ['2019 film by Mira Kalnins', '1999 television film', 'film series', '2004 animated film by Haru Sato', undefined]) {
      expect(showDescription(d), String(d)).toBe(false);
    }
  });

  it('finds a TV show from its TMDB link, and keeps the TV id', async () => {
    const calls = fake({ search: (q) => (q.startsWith('haswbstatement:P4983=900003 ') ? ['Q900003'] : []) });
    const r = await lookupLink({ kind: 'tmdb-tv', id: 900003, words: 'lantern street' });
    expect(calls[0].searchParams.get('srsearch')).toBe(`haswbstatement:P4983=900003 ${WORK_FILTER}`);
    expect(r.results.map((c) => [c.wikidataId, c.kind])).toEqual([['Q900003', 'show']]);
    expect(r.keep).toEqual({ tmdbTvId: 900003 });
    // Not on Wikidata: a title search from the link's words, keeping the TV id.
    fake({ search: (q) => (q.startsWith('lantern street ') ? ['Q900003'] : []) });
    const words = await lookupLink({ kind: 'tmdb-tv', id: 999999, words: 'lantern street' });
    expect(words.searchedFor).toBe('lantern street');
    expect(words.keep).toEqual({ tmdbTvId: 999999 });
  });

  it('finds a TV show from its TVmaze link, and keeps the TVmaze number', async () => {
    const calls = fake({ search: (q) => (q.startsWith('haswbstatement:P8600=900003 ') ? ['Q900003'] : []) });
    const r = await lookupLink({ kind: 'tvmaze', id: 900003, words: 'lantern street' });
    expect(calls[0].searchParams.get('srsearch')).toBe(`haswbstatement:P8600=900003 ${WORK_FILTER}`);
    expect(r.results.map((c) => [c.wikidataId, c.kind])).toEqual([['Q900003', 'show']]);
    expect(r.keep).toEqual({ tvmazeId: 900003 });
    fake({ search: () => [] });
    const none = await lookupLink({ kind: 'tvmaze', id: 999999 });
    expect(none.results).toEqual([]);
    expect(none.message).toBe('Wikidata doesn’t know this TVmaze link yet. Search by title, or type the show in.');
  });

  it('searches TV shows with the films: TMDB TV ids and TV series classes', () => {
    expect(WORK_FILTER.startsWith('haswbstatement:P4947|P4983|')).toBe(true);
    for (const c of ['Q11424', 'Q5398426', 'Q63952888', 'Q1259759']) expect(WORK_FILTER).toContain(`P31=${c}`);
  });
});

describe('posterFromSummary', () => {
  it('uses small pictures as they are, without tracking parts', () => {
    expect(posterFromSummary(ORBIT_SUMMARY)).toBe('https://upload.wikimedia.org/wikipedia/en/a/ab/Orbit_Station_poster.jpg');
  });

  it('uses a 500 px copy of big pictures', () => {
    expect(
      posterFromSummary({
        originalimage: { source: 'https://upload.wikimedia.org/wikipedia/commons/1/12/Old.jpg', width: 2000, height: 3000 },
        thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Old.jpg/320px-Old.jpg', width: 320, height: 480 },
      }),
    ).toBe('https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Old.jpg/500px-Old.jpg');
  });

  it('skips pictures that aren’t upright like a poster', () => {
    expect(posterFromSummary({ originalimage: { source: 'https://upload.wikimedia.org/a.jpg', width: 400, height: 300 } })).toBeUndefined();
    expect(posterFromSummary({})).toBeUndefined();
  });
});

// ---- asking Wikidata ----

describe('searchMovies', () => {
  it('searches movies and TV shows only and describes the results, with small posters', async () => {
    const calls = fake({
      search: () => ['Q900011', 'Q900012'],
      thumbs: { 'Orbit (1997 film)': 'https://upload.wikimedia.org/wikipedia/en/thumb/x/xx/Orbit.jpg/120px-Orbit.jpg' },
    });
    const results = await searchMovies('Orbit');
    expect(calls[0].searchParams.get('srsearch')).toBe(`Orbit ${WORK_FILTER}`);
    expect(calls[0].searchParams.get('origin')).toBe('*');
    expect(results.map((r) => [r.wikidataId, r.title, r.year])).toEqual([
      ['Q900011', 'Orbit', 1997],
      ['Q900012', 'Orbit', 2012],
    ]);
    expect(results[0].thumbnail).toContain('120px-Orbit.jpg');
    expect(results[0].description).toBe('1997 film by Ada Holm');
    expect(calls).toHaveLength(3);
  });

  it('puts the year typed first, and shows the title in the script searched', async () => {
    fake({ search: () => ['Q900011', 'Q900012'] });
    expect((await searchMovies('Orbit 2012')).map((r) => r.wikidataId)).toEqual(['Q900012', 'Q900011']);
    const ru = await searchMovies('Орбита');
    expect(ru.find((r) => r.wikidataId === 'Q900012')?.otherTitle).toBe('Орбита');
  });

  it('searches again without the year when nothing matches with it', async () => {
    const calls = fake({ search: (q) => (q.startsWith('Orbit 1997') ? [] : ['Q900011']) });
    expect((await searchMovies('Orbit 1997')).map((r) => r.wikidataId)).toEqual(['Q900011']);
    expect(calls[1].searchParams.get('srsearch')).toBe(`Orbit ${WORK_FILTER}`);
  });

  it('falls back to matching the start of titles, keeping only films and shows (not songs or people)', async () => {
    const calls = fake({
      search: () => [],
      label: (q, lang) => (q === 'Orb' && lang === 'en' ? ['Q900013', 'Q900011', 'Q900101', 'Q900003'] : []),
      // A director, as Wikidata describes one: "film" in the line doesn't make her a film.
      entities: [{ id: 'Q900101', labels: { en: { language: 'en', value: 'Orb Mira' } }, descriptions: { en: { language: 'en', value: 'Latvian film director (born 1975)' } } }],
    });
    expect((await searchMovies('Orb')).map((r) => r.wikidataId)).toEqual(['Q900011', 'Q900003']);
    expect(calls.some((u) => u.searchParams.get('action') === 'wbsearchentities')).toBe(true);
  });

  it('says plainly when Wikidata can’t be reached or is busy', async () => {
    fake({ fail: 'network' });
    await expect(searchMovies('Orbit')).rejects.toThrow(LOOKUP_UNREACHABLE);
    fake({ fail: 429 });
    await expect(searchMovies('Orbit')).rejects.toThrow(LookupError);
    await expect(searchMovies('Orbit')).rejects.toThrow('busy');
  });
});

describe('lookupLink', () => {
  it('finds the exact movie from an IMDb, TMDB or Letterboxd id that Wikidata stores', async () => {
    const calls = fake({ search: (q) => (q.includes('=tt9000001') || q.includes('=900001') || q.includes('=orbit-station') ? ['Q900001'] : []) });
    const imdb = await lookupLink({ kind: 'imdb', id: 'tt9000001' });
    expect(calls[0].searchParams.get('srsearch')).toContain('haswbstatement:P345=tt9000001');
    expect(imdb.results.map((r) => r.wikidataId)).toEqual(['Q900001']);
    expect(imdb.keep).toEqual({ imdbId: 'tt9000001' });
    expect((await lookupLink({ kind: 'tmdb', id: 900001 })).results).toHaveLength(1);
    const lb = await lookupLink({ kind: 'letterboxd', slug: 'orbit-station', url: 'https://letterboxd.com/film/orbit-station/' });
    expect(lb.keep.letterboxdUrl).toBe('https://letterboxd.com/film/orbit-station/');
    expect(lb.searchedFor).toBeUndefined();
  });

  it('searches by the title in the link when Wikidata doesn’t know it, and keeps the link', async () => {
    fake({ search: (q) => (q.startsWith('orbit 1997') ? ['Q900011'] : []) });
    const lb = await lookupLink({ kind: 'letterboxd', slug: 'orbit-1997', url: 'https://letterboxd.com/film/orbit-1997/' });
    expect(lb.searchedFor).toBe('orbit 1997');
    expect(lb.results.map((r) => r.wikidataId)).toEqual(['Q900011']);
    expect(lb.keep.letterboxdUrl).toBe('https://letterboxd.com/film/orbit-1997/');
    expect(lb.message).toContain('match its title');
  });

  it('searches by the page’s own title, when the bookmark sent one', async () => {
    const calls = fake({ search: (q) => (q.startsWith('Orbit Station (2019)') ? ['Q900001'] : []) });
    const tmdb = await lookupLink({ kind: 'tmdb', id: 999999, words: 'orbit station' }, 'Orbit Station (2019)');
    expect(calls[0].searchParams.get('srsearch')).toContain('haswbstatement:P4947=999999');
    expect(tmdb.searchedFor).toBe('Orbit Station (2019)');
    expect(tmdb.results.map((r) => r.wikidataId)).toEqual(['Q900001']);
    expect(tmdb.keep).toEqual({ tmdbId: 999999 });
    // IMDb links have no words of their own: only the page's title can help.
    const imdb = await lookupLink({ kind: 'imdb', id: 'tt9999999' }, 'Orbit Station (2019)');
    expect(imdb.results.map((r) => r.wikidataId)).toEqual(['Q900001']);
    expect(imdb.keep).toEqual({ imdbId: 'tt9999999' });
  });

  it('finds a movie from its Wikipedia article', async () => {
    fake({ byTitle: { 'enwiki:Orbit Station (film)': 'Q900001' } });
    const r = await lookupLink({ kind: 'wikipedia', lang: 'en', title: 'Orbit Station (film)', url: '' });
    expect(r.results.map((c) => c.title)).toEqual(['Orbit Station']);
  });

  it('explains links it can’t use', async () => {
    fake();
    expect((await lookupLink({ kind: 'letterboxd-short' })).message).toContain('boxd.it');
    expect((await lookupLink({ kind: 'imdb', id: 'tt9999999' })).message).toContain('doesn’t know this IMDb link');
  });
});

describe('fetchMovie', () => {
  it('gets the movie, the names it points to and Wikipedia’s summary and poster', async () => {
    const calls = fake({ summaries: { 'en.wikipedia.org:Orbit_Station_(film)': ORBIT_SUMMARY } });
    const d = await fetchMovie('Q900001', 'GB');
    expect(d.title).toBe('Orbit Station');
    expect(d.releaseDate).toBe('2020-06-01');
    expect(d.directors[0].name).toBe('Mira Kalnins');
    expect(d.overview).toBe(ORBIT_SUMMARY.extract);
    expect(d.posterUrl).toBe('https://upload.wikimedia.org/wikipedia/en/a/ab/Orbit_Station_poster.jpg');
    expect(calls).toHaveLength(3);
    // Names are asked for in English, "mul" and the scripts people's other names are in.
    const langs = calls[1].searchParams.get('languages')!.split('|');
    expect(langs).toEqual(expect.arrayContaining(['en', 'mul', 'ru', 'ja']));
  });

  it('still gives the details when Wikipedia has nothing', async () => {
    fake();
    const d = await fetchMovie('Q900001');
    expect(d.title).toBe('Orbit Station');
    expect(d.overview).toBeUndefined();
    expect(d.posterUrl).toBeUndefined();
  });

  it('says so when the movie is gone from Wikidata', async () => {
    fake();
    await expect(fetchMovie('Q999999')).rejects.toThrow('doesn’t have this movie');
  });
});

describe('a person’s movies and bio', () => {
  // Mira Kalnins directed and wrote Orbit Station and Orbit (2012), and acted in Orbit (1997).
  const search = (q: string) =>
    q.startsWith('haswbstatement:P57=Q900101 ') ? ['Q900001', 'Q900012'] :
    q.startsWith('haswbstatement:P58=Q900101 ') ? ['Q900001'] :
    q.startsWith('haswbstatement:P170=Q900101 ') ? ['Q900003'] :
    q.startsWith('haswbstatement:P161=Q900101|P725=Q900101 ') ? ['Q900011'] : [];

  it('searches films and shows by role, and lists each once with its roles, newest first', async () => {
    const calls = fake({ search, thumbs: { 'Orbit (1997 film)': 'https://upload.wikimedia.org/x/120px-Orbit.jpg' } });
    const { credits, more } = await fetchFilmography('Q900101');
    expect(credits.map((c) => [c.wikidataId, c.year, c.roles, c.kind])).toEqual([
      // The same year: by title.
      ['Q900003', 2019, ['creator'], 'show'],
      ['Q900001', 2019, ['director', 'writer'], undefined],
      ['Q900012', 2012, ['director'], undefined],
      ['Q900011', 1997, ['cast'], undefined],
    ]);
    expect(credits[3].thumbnail).toBe('https://upload.wikimedia.org/x/120px-Orbit.jpg');
    expect(more).toBe(false);
    const searches = calls.filter((u) => u.searchParams.get('list') === 'search').map((u) => u.searchParams.get('srsearch'));
    expect(searches).toHaveLength(4);
    // Films and shows only, in each role.
    for (const q of searches) expect(q).toContain(WORK_FILTER);
    // Only Wikimedia, anonymously readable from a web page.
    for (const u of calls) expect(u.searchParams.get('origin') ?? '*').toBe('*');
  });

  it('says when Wikidata has more than it gave', async () => {
    fake({ search, total: (q) => (q.includes('P161=') ? 120 : 0) });
    expect((await fetchFilmography('Q900101')).more).toBe(true);
  });

  it('asks nothing for an id that isn’t a Wikidata item', async () => {
    const calls = fake({ search });
    expect(await fetchFilmography('wd-Q900101')).toEqual({ credits: [], more: false });
    expect(await fetchPersonInfo('Q1 OR 1')).toEqual({});
    expect(calls).toHaveLength(0);
  });

  it('gets the description, bio and photo, without tracking parts', async () => {
    fake({ entities: [MIRA], summaries: { 'en.wikipedia.org:Mira_Kalnins': MIRA_SUMMARY } });
    expect(await fetchPersonInfo('Q900101')).toEqual({
      description: 'Latvian film director (born 1975)',
      wikipediaUrl: 'https://en.wikipedia.org/wiki/Mira_Kalnins',
      extract: 'Mira Kalnins (born 1975) is a Latvian film director and screenwriter, known for Orbit Station.',
      photo: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/aa/Mira_Kalnins.jpg/320px-Mira_Kalnins.jpg',
    });
  });

  it('gives what it can when there’s no article, and says plainly when Wikidata is busy', async () => {
    fake({ entities: [{ ...MIRA, sitelinks: {} }] });
    expect(await fetchPersonInfo('Q900101')).toEqual({ description: 'Latvian film director (born 1975)' });
    fake({ fail: 429 });
    await expect(fetchFilmography('Q900101')).rejects.toThrow(LookupError);
  });

  it('only takes photos from Wikimedia', () => {
    expect(photoFromSummary({ thumbnail: { source: 'https://example.com/x.jpg', width: 1, height: 1 } })).toBeUndefined();
    expect(photoFromSummary({ thumbnail: { source: 'http://upload.wikimedia.org/x.jpg', width: 1, height: 1 } })).toBeUndefined();
    expect(photoFromSummary(undefined)).toBeUndefined();
  });
});

describe('a series’ movies', () => {
  it('finds the films that are part of it, oldest first, with small posters', async () => {
    const calls = fake({
      search: (q) => (q.startsWith('haswbstatement:P179=Q900500 ') ? ['Q900001', 'Q900011', 'Q900012'] : []),
      thumbs: { 'Orbit (1997 film)': 'https://upload.wikimedia.org/x/120px-Orbit.jpg' },
    });
    const { parts, more } = await fetchSeries('Q900500');
    expect(parts.map((c) => [c.wikidataId, c.year])).toEqual([
      ['Q900011', 1997],
      ['Q900012', 2012],
      ['Q900001', 2019],
    ]);
    expect(parts[0].thumbnail).toBe('https://upload.wikimedia.org/x/120px-Orbit.jpg');
    expect(more).toBe(false);
    const searches = calls.filter((u) => u.searchParams.get('list') === 'search').map((u) => u.searchParams.get('srsearch'));
    expect(searches).toEqual([`haswbstatement:P179=Q900500 ${WORK_FILTER}`]);
  });

  it('says when there are more, and asks nothing for an id that isn’t Wikidata’s', async () => {
    fake({ search: () => ['Q900001'], total: () => 80 });
    expect((await fetchSeries('Q900500')).more).toBe(true);
    const calls = fake();
    expect(await fetchSeries('c-orbit')).toEqual({ parts: [], more: false });
    expect(calls).toHaveLength(0);
  });
});
