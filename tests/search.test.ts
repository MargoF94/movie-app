// Search, with made-up movies, people and notes.
import { describe, expect, it } from 'vitest';
import { browseIndex, type BrowseContext } from '../src/lib/browse';
import { peopleIndex } from '../src/lib/people';
import { buildIndex, fold, plainMarkdown, search, snippet, type Hit } from '../src/lib/search';
import { seriesIndex } from '../src/lib/series';
import type { MovieCollection, MovieList, NamedRecord, Person } from '../src/lib/types';
import { movie, named, T0, viewing } from './helpers';

const person = (id: string, name: string, extra: Partial<Person> = {}): Person => ({ id, name, altNames: [], createdAt: T0, updatedAt: T0, ...extra });

const people = new Map(
  [
    person('p-hana', 'Hana Sato', { altNames: ['佐藤花'], note: 'Her early shorts are worth finding.' }),
    person('p-ivan', 'Ivan Orlov', { altNames: ['Иван Орлов'] }),
    person('p-lou', 'Lou Ferreira'),
    person('p-unused', 'Nobody Here'),
  ].map((p) => [p.id, p]),
);
const series: MovieCollection = { id: 'c-orbit', name: 'Orbit series', createdAt: T0, updatedAt: T0, notes: 'Watch them in order.' };
const genres = new Map<string, NamedRecord>([['g-drama', named('g-drama', 'Drama')], ['g-anim', named('g-anim', 'Animation')]]);
const tags = new Map<string, NamedRecord>([['t-rain', named('t-rain', 'Rainy day')], ['t-unused', named('t-unused', 'Unused tag')]]);

const movies = [
  movie('m-station', {
    title: 'The Station at Summer’s End',
    originalTitle: '夏の終わりの駅',
    titleReading: 'Natsu no Owari no Eki',
    year: 2021,
    directorIds: ['p-hana'],
    genreIds: ['g-drama'],
    review: 'A **quiet** film about a train station.\n\nThe ending: ||the station closes||.',
    updatedAt: '2026-03-08T20:00:00.000Z',
  }),
  movie('m-tram', {
    title: 'The Last Tram Before Dawn',
    originalTitle: 'Последний трамвай до рассвета',
    year: 2017,
    directorIds: ['p-ivan'],
    genreIds: ['g-drama'],
    review: 'Everything hinges on the conductor.',
    reviewSpoiler: true,
    updatedAt: '2026-04-19T20:00:00.000Z',
  }),
  movie('m-orbit1', { title: 'Orbit of Small Things', year: 2023, collectionId: 'c-orbit', cast: [{ personId: 'p-lou', character: 'Pilot' }], genreIds: ['g-anim'], tagIds: ['t-rain'] }),
  movie('m-orbit2', { title: 'Orbit of Small Things II', year: 2025, collectionId: 'c-orbit', notes: 'Saw the trailer at the Odeon.' }),
  movie('m-amelie', { title: 'Amélie’s Café', year: 2001 }),
  movie('m-gone', { title: 'Orbit Deleted', deleted: true, review: 'never found' }),
];
const viewings = [
  viewing('v1', 'm-station', { date: '2026-03-08', note: 'Watched it with Sam at the Rio.', updatedAt: '2026-03-09T10:00:00.000Z' }),
  viewing('v2', 'm-orbit1', { note: 'Second time: the score is even better.', updatedAt: '2026-06-28T10:00:00.000Z' }),
  viewing('v3', 'm-gone', { date: '2026-01-02', note: 'Station of a deleted movie' }),
  viewing('v4', 'm-tram', { date: '2026-04-19', note: 'Station scene', deleted: true }),
];
const lists: MovieList[] = [
  {
    id: 'l-best',
    name: 'Best of the year',
    description: 'My favourite trains and stations.',
    entries: [
      { movieId: 'm-station', note: 'The best station ever.' },
      { movieId: 'm-gone', note: 'Station, but deleted' },
      { movieId: 'm-orbit1' },
    ],
    createdAt: T0,
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
  { id: 'l-old', name: 'Orbit marathon', entries: [], createdAt: T0, updatedAt: T0, deleted: true },
];

function index() {
  const live = movies.filter((m) => !m.deleted);
  const watched = new Set(['m-station', 'm-tram', 'm-orbit1']);
  const ctx: BrowseContext = {
    viewingsOf: (id) => viewings.filter((v) => v.movieId === id && !v.deleted),
    genreName: (id) => genres.get(id)?.name,
    tagName: (id) => tags.get(id)?.name,
  };
  return buildIndex({
    movies: live,
    viewings: viewings.filter((v) => !v.deleted),
    people: peopleIndex(live, watched, people),
    series: seriesIndex(live, [series], watched),
    lists: lists.filter((l) => !l.deleted),
    genres: browseIndex(live, 'genre', ctx, watched),
    tags: browseIndex(live, 'tag', ctx, watched),
  });
}

/** A hit's marked text, as the screen shows it: [before]{match}[after]. */
const shown = (h: Hit, radius?: number) => {
  const s = snippet(h.source, h.at, h.length, radius);
  return `${s.before}[${s.match}]${s.after}`;
};

describe('folding text for matching', () => {
  it('ignores capitals, Latin accents, ё/е, katakana/hiragana, full-width letters, quotes and spaces', () => {
    expect(fold('Amélie’s CAFÉ')).toBe("amelie's cafe");
    expect(fold('Ёлка')).toBe('елка');
    expect(fold('йогурт')).toBe('йогурт'); // й stays й: in Russian it's its own letter
    expect(fold('ナツ')).toBe('なつ');
    expect(fold('ＡＢＣ１')).toBe('abc1');
    expect(fold('  The\n\n quiet   film  ')).toBe('the quiet film');
    expect(fold('Straße — Øresund')).toBe('strasse - oresund');
    expect(fold('e\u0301te\u0301')).toBe('ete'); // accents typed as separate marks
    expect(fold('が')).toBe('が'); // Japanese voiced marks stay
  });
});

describe('Markdown as plain words', () => {
  it('drops the marks and keeps the words', () => {
    expect(plainMarkdown('# A heading\n\n> quoted **bold** and _italic_ and *more*\n\n- item one\n1. [a link](https://example.org/x_(y)) `code`')).toBe(
      ' A heading\n\nquoted bold and italic and more\n\nitem one\na link code',
    );
    expect(plainMarkdown('snake_case_name stays, and 2 * 3 * 4 too')).toBe('snake_case_name stays, and 2 * 3 * 4 too');
    expect(plainMarkdown('![A poster](x.png) and <b>tags</b> and \\*stars\\*')).toBe('A poster and tags and *stars*');
  });
});

describe('searching', () => {
  const idx = index();

  it('finds movies by title, original title and its Latin letters, in any script', () => {
    expect(search(idx, 'station').movie.map((h) => h.movie.id)).toEqual(['m-station']);
    const jp = search(idx, '終わり').movie;
    expect(jp.map((h) => [h.movie.id, h.where])).toEqual([['m-station', 'Original title']]);
    expect(shown(jp[0])).toBe('夏の[終わり]の駅');
    expect(search(idx, 'owari no eki').movie[0].where).toBe('In Latin letters');
    expect(search(idx, 'ТРАМВАЙ').movie.map((h) => h.movie.id)).toEqual(['m-tram']);
    expect(shown(search(idx, "amelie's").movie[0])).toBe('[Amélie’s] Café');
    expect(search(idx, 'deleted').movie).toEqual([]);
  });

  it('puts the best matches first: all of it, its start, a word’s start, then anywhere', () => {
    const titles = search(idx, 'orbit of small things').movie.map((h) => h.movie.title);
    expect(titles).toEqual(['Orbit of Small Things', 'Orbit of Small Things II']);
    expect(search(idx, 'the').movie.map((h) => h.movie.id)).toEqual(['m-tram', 'm-station']); // both start with it: A to Z
    expect(search(idx, 'tram').movie.map((h) => h.tier)).toEqual([2]);
    expect(search(idx, 'rbit').movie.map((h) => h.tier)).toEqual([3, 3]);
    // The start of a word wins over an earlier match inside one.
    const hit = search(idx, 'end').movie[0];
    expect(hit.tier).toBe(2);
    expect(shown(hit)).toBe('The Station at Summer’s [End]');
  });

  it('finds people by any of their names, and only people in my movies', () => {
    const hana = search(idx, '佐藤').person;
    expect(hana.map((h) => [h.row.person.id, h.where, h.href])).toEqual([['p-hana', 'Also known as', '#/person/p-hana']]);
    expect(search(idx, 'иван').person.map((h) => h.row.person.id)).toEqual(['p-ivan']);
    expect(search(idx, 'lou').person[0].row.roles).toEqual(['cast']);
    expect(search(idx, 'nobody').person).toEqual([]);
  });

  it('finds series, lists, genres and tags by name, with where they lead', () => {
    expect(search(idx, 'orbit').series.map((h) => [h.row.collection.id, h.row.have, h.href])).toEqual([['c-orbit', 2, '#/series/c-orbit']]);
    const list = search(idx, 'best').list;
    expect(list.map((h) => [h.list.id, h.count, h.href])).toEqual([['l-best', 2, '#/list/l-best']]);
    expect(search(idx, 'marathon').list).toEqual([]); // deleted
    expect(search(idx, 'drama').tag.map((h) => [h.type, h.entry.movies, h.href])).toEqual([['genre', 2, '#/library?genre=g-drama']]);
    expect(search(idx, 'rainy').tag.map((h) => [h.type, h.href])).toEqual([['tag', '#/library?tag=t-rain']]);
    expect(search(idx, 'unused').tag).toEqual([]); // no movie has it
  });

  it('finds my words in reviews, notes, viewings and lists, newest first, with the text around them', () => {
    const notes = search(idx, 'station').note;
    expect(notes.map((h) => [h.key, h.where, h.title])).toEqual([
      ['list:l-best', 'List description', 'Best of the year'],
      ['entry:l-best:0', 'Note in “Best of the year”', 'The Station at Summer’s End'],
      ['review:m-station', 'Your review', 'The Station at Summer’s End'],
    ]);
    // Marks are gone and the spoiler stays hidden.
    expect(shown(notes[2])).toBe('A quiet film about a train [station]. The ending: (spoiler).');
    const viewingNote = search(idx, 'with sam').note[0];
    expect([viewingNote.where, viewingNote.href, shown(viewingNote)]).toEqual(['Viewing on Mar 8, 2026', '#/movie/m-station', 'Watched it [with Sam] at the Rio.']);
    expect(search(idx, 'score').note[0].where).toBe('Viewing, day not known');
    expect(search(idx, 'odeon').note.map((h) => h.where)).toEqual(['Your notes']);
    expect(search(idx, 'shorts').note.map((h) => [h.where, h.title, h.href])).toEqual([['Your note', 'Hana Sato', '#/person/p-hana']]);
    expect(search(idx, 'in order').note.map((h) => [h.where, h.href])).toEqual([['Series notes', '#/series/c-orbit']]);
    expect(search(idx, 'deleted').note).toEqual([]);
  });

  it('finds words in a spoiler without showing them', () => {
    const inline = search(idx, 'closes').note;
    expect(inline.map((h) => [h.key, h.hidden, h.source])).toEqual([['review:m-station', true, '']]);
    const whole = search(idx, 'conductor').note; // the whole review is marked as having spoilers
    expect(whole.map((h) => [h.key, h.hidden])).toEqual([['review:m-tram', true]]);
    expect(search(idx, 'spoiler').note).toEqual([]); // the stand-in word isn't found
  });

  it('finds nothing for an empty search', () => {
    const r = search(idx, '   ');
    expect(Object.values(r).every((list) => list.length === 0)).toBe(true);
  });
});

describe('the text around a match', () => {
  it('cuts long text between words, with … where it was cut', () => {
    const text = `${'word '.repeat(30)}the needle is here ${'more '.repeat(30)}`;
    const at = fold(text).indexOf('needle');
    const s = snippet(text, at, 'needle'.length, 20);
    expect(s.match).toBe('needle');
    expect(s.before.startsWith('…')).toBe(true);
    expect(s.before.endsWith('the ')).toBe(true);
    expect(s.after.endsWith('…')).toBe(true);
    expect(s.before.length).toBeLessThan(26);
    expect(s.after.length).toBeLessThan(26);
  });

  it('marks the right letters when folding changes the length', () => {
    const text = 'Die Straße nach Øresund';
    const s = snippet(text, fold(text).indexOf('oresund'), 'oresund'.length);
    expect(s).toEqual({ before: 'Die Straße nach ', match: 'Øresund', after: '' });
    const t = snippet(text, fold(text).indexOf('strasse'), 'strasse'.length);
    expect(t.match).toBe('Straße');
  });
});
