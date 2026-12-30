import { describe, expect, it } from 'vitest';
import { creditsByRole, nameMatches, peopleIndex, personStats } from '../src/lib/people';
import type { Person } from '../src/lib/types';
import { movie, T0, viewing } from './helpers';

const movies = [
  movie('old', { title: 'Old One', year: 1999, directorIds: ['p'], rating: 3 }),
  movie('new', { title: 'New One', year: 2024, directorIds: ['p'], writerIds: ['p'], rating: 4.5 }),
  movie('acted', { title: 'Acted', year: 2010, cast: [{ personId: 'p', character: 'Vega' }, { personId: 'p', character: 'Vega (young)' }, { personId: 'x' }] }),
  movie('gone', { title: 'Gone', year: 2020, directorIds: ['p'], deleted: true }),
  movie('other', { title: 'Other', year: 2015, directorIds: ['x'] }),
];

describe('a person’s movies in the library', () => {
  it('are listed by role, newest first, with who they played', () => {
    const c = creditsByRole('p', movies);
    expect(c.director.map((x) => x.movie.id)).toEqual(['new', 'old']);
    expect(c.writer.map((x) => x.movie.id)).toEqual(['new']);
    expect(c.cast).toEqual([{ movie: movies[2], character: 'Vega, Vega (young)' }]);
    expect(c.creator).toEqual([]);
    expect(creditsByRole('nobody', movies)).toEqual({ director: [], creator: [], writer: [], cast: [] });
  });

  it('list the TV shows they created', () => {
    const list = [...movies, movie('show', { title: 'Lantern Street', kind: 'show', year: 2019, creatorIds: ['p'], cast: [{ personId: 'x' }] })];
    const c = creditsByRole('p', list);
    expect(c.creator.map((x) => x.movie.id)).toEqual(['show']);
    expect(creditsByRole('x', list).cast.map((x) => x.movie.id)).toEqual(['show', 'acted']);
    // In the list of everyone, as a creator.
    const people = new Map<string, Person>([['p', { id: 'p', name: 'Mira', altNames: [], createdAt: T0, updatedAt: T0 }]]);
    expect(peopleIndex(list, new Set(), people).find((r) => r.person.id === 'p')?.roles).toEqual(['director', 'creator', 'writer', 'cast']);
  });

  it('are counted once each, with how many I watched and my average rating', () => {
    const viewings = [
      viewing('v1', 'new'),
      viewing('v2', 'new'),
      viewing('v3', 'old', { outcome: 'stopped' }),
      viewing('v4', 'acted', { outcome: 'watching' }),
      viewing('v5', 'acted', { deleted: true }),
    ];
    expect(personStats(creditsByRole('p', movies), viewings)).toEqual({ movies: 3, watched: 1, rated: 2, average: 3.8 });
    expect(personStats(creditsByRole('nobody', movies), viewings)).toEqual({ movies: 0, watched: 0, rated: 0, average: undefined });
  });
});

describe('everyone in the library', () => {
  const person = (id: string, name: string, altNames: string[] = [], extra: Partial<Person> = {}): Person => ({ id, name, altNames, createdAt: T0, updatedAt: T0, ...extra });
  const people = new Map(
    [
      person('p', 'Mira Kalnins'),
      person('x', 'Ōta Hiroshi', ['太田 博']),
      person('y', 'Anna Petrova', ['Анна Петрова']),
      person('z', 'Gone Person', [], { deleted: true }),
    ].map((r) => [r.id, r]),
  );
  const list = [
    ...movies,
    movie('two', { title: 'Two', directorIds: ['y'], cast: [{ personId: 'y' }, { personId: 'z' }, { personId: 'unknown' }], rating: 5 }),
    movie('three', { title: 'Three', writerIds: ['y'] }),
  ];

  it('lists each person once with their roles, most watched first, then most movies, then name', () => {
    const rows = peopleIndex(list, new Set(['new', 'other', 'two']), people);
    expect(rows.map((r) => [r.person.id, r.roles, r.movies, r.watched, r.average])).toEqual([
      ['p', ['director', 'writer', 'cast'], 3, 1, 3.8],
      ['y', ['director', 'writer', 'cast'], 2, 1, 5],
      ['x', ['director', 'cast'], 2, 1, undefined],
    ]);
    // More watched comes first, whatever the counts.
    expect(peopleIndex(list, new Set(['acted', 'other']), people)[0].person.id).toBe('x');
  });

  it('counts their TV shows among their movies', () => {
    const withShow = [...list, movie('series', { title: 'Lantern Street', kind: 'show', cast: [{ personId: 'y' }] })];
    const y = peopleIndex(withShow, new Set(), people).find((r) => r.person.id === 'y')!;
    expect([y.movies, y.shows]).toEqual([3, 1]);
    expect(peopleIndex(list, new Set(), people).every((r) => r.shows === 0)).toBe(true);
  });

  it('finds a name in any of its scripts, whatever the capitals', () => {
    expect(nameMatches(people.get('y')!, 'петро')).toBe(true);
    expect(nameMatches(people.get('y')!, 'PETROVA')).toBe(true);
    expect(nameMatches(people.get('x')!, '太田')).toBe(true);
    expect(nameMatches(people.get('x')!, 'kalnins')).toBe(false);
    expect(nameMatches(people.get('x')!, '  ')).toBe(true);
  });
});
