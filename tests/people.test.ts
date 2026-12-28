import { describe, expect, it } from 'vitest';
import { creditsByRole, personStats } from '../src/lib/people';
import { movie, viewing } from './helpers';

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
    expect(creditsByRole('nobody', movies)).toEqual({ director: [], writer: [], cast: [] });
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
