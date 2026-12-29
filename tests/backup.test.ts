import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { backupJson, moviesCsv, previewBackup, viewingsCsv } from '../src/lib/backup';
import { csvObjects, parseCsv, toCsv } from '../src/lib/csv';
import { emptyCollections, parseLibraryFile, sameContent } from '../src/lib/merge';
import { movie } from './helpers';

const sample = readFileSync(new URL('./fixtures/sample-library.json', import.meta.url), 'utf8');
const lib = parseLibraryFile(sample);

describe('CSV', () => {
  it('quotes commas, quotes and line breaks, and starts with a byte-order mark', () => {
    const text = toCsv(['A', 'B'], [['Hello, "you"', 'two\nlines'], [1, undefined]]);
    expect(text.startsWith('\ufeff')).toBe(true);
    expect(parseCsv(text)).toEqual([['A', 'B'], ['Hello, "you"', 'two\nlines'], ['1', '']]);
  });

  it('keeps formulas as text, but not Markdown lists', () => {
    const [, row] = parseCsv(toCsv(['a', 'b', 'c'], [['=HYPERLINK("x")', '- a list item', '-2+3+cmd|x']]));
    expect(row).toEqual(["'=HYPERLINK(\"x\")", '- a list item', "'-2+3+cmd|x"]);
  });
});

describe('movies.csv and viewings.csv', () => {
  it('lists movies with names instead of ids', () => {
    const rows = csvObjects(moviesCsv(lib));
    const station = rows.find((r) => r['Original title'] === '夏の終わりの駅')!;
    expect(station).toMatchObject({ Title: 'The Station at Summer’s End', Directors: 'Sumiko Takamura', Genres: 'Drama', Status: 'Watched', 'Times watched': '1', Rating: '5' });
    const lanterns = rows.find((r) => r.Title === 'Paper Lanterns at Dusk')!;
    expect(lanterns).toMatchObject({ Tags: 'comfort watch; rainy day', 'Times watched': '2', 'Last watched': '2026-11-29', Favorite: 'yes' });
    expect(rows.find((r) => r.Title === 'The Cartographer’s Dog')!.Status).toBe('Didn’t finish');
    expect(rows.find((r) => r.Title === 'Night Market Detectives')!['On watchlist since']).toBe('2026-03-10');
    expect(rows).toHaveLength(8);
    expect(new Set(rows.map((r) => r.Type))).toEqual(new Set(['Movie']));
  });

  it('marks TV shows, with their years, seasons, episodes and creators', () => {
    const c = parseLibraryFile(sample);
    c.people.push({ id: 'p-cr', name: 'Haru Sato', altNames: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });
    c.movies.push(movie('s1', { kind: 'show', title: 'Lantern Street', year: 2019, endYear: 2023, seasonCount: 3, episodeCount: 30, runtimeMinutes: 50, creatorIds: ['p-cr'], tmdbTvId: 900003 }));
    c.viewings.push({ id: 'vs', movieId: 's1', outcome: 'watching', stoppedAtSeason: 2, stoppedAtEpisode: 5, date: '2026-12-01', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' });
    const show = csvObjects(moviesCsv(c)).find((r) => r.Title === 'Lantern Street')!;
    expect(show).toMatchObject({ Type: 'TV show', Year: '2019', 'Last year': '2023', Seasons: '3', Episodes: '30', 'Created by': 'Haru Sato', 'TMDB TV id': '900003', Status: 'Currently watching' });
    const v = csvObjects(viewingsCsv(c)).find((r) => r.Title === 'Lantern Street')!;
    expect(v).toMatchObject({ Finished: 'Still watching', 'Got to (season)': '2', 'Got to (episode)': '5', 'Minutes watched': '' });
  });

  it('counts a show’s episodes apart: in their own rows, never as times the show was watched', () => {
    const c = parseLibraryFile(sample);
    c.movies.push(movie('s1', { kind: 'show', title: 'Lantern Street', year: 2019 }));
    const at = (id: string, date: string, season: number, episode: number) =>
      ({ id, movieId: 's1', date, season, episode, createdAt: `${date}T20:00:00.000Z`, updatedAt: `${date}T20:00:00.000Z` });
    c.viewings.push(at('e1', '2026-12-01', 1, 1), at('e2', '2026-12-02', 1, 2), at('e3', '2026-12-03', 1, 1));
    const show = csvObjects(moviesCsv(c)).find((r) => r.Title === 'Lantern Street')!;
    expect(show).toMatchObject({ Status: '', 'Times watched': '0', 'Last watched': '', 'Episodes watched': '2' });
    const rows = csvObjects(viewingsCsv(c)).filter((r) => r.Title === 'Lantern Street');
    expect(rows.map((r) => [r.Date, r.Season, r.Episode, r.Rewatch])).toEqual([
      ['2026-12-01', '1', '1', ''],
      ['2026-12-02', '1', '2', ''],
      ['2026-12-03', '1', '1', 'yes'],
    ]);
  });

  it('lists viewings oldest first, with rewatches and minutes watched', () => {
    const rows = csvObjects(viewingsCsv(lib));
    expect(rows[0]).toMatchObject({ Date: '', Title: 'Saltwater Hymns', Where: 'Disc' });
    const second = rows.filter((r) => r.Title === 'Paper Lanterns at Dusk');
    expect(second.map((r) => r.Rewatch)).toEqual(['', 'yes']);
    expect(rows.find((r) => r.Title === 'The Cartographer’s Dog')).toMatchObject({ Finished: 'Didn’t finish', 'Got to (min)': '40', 'Minutes watched': '40' });
    expect(rows[0].Finished).toBe('Finished');
    expect(rows.find((r) => r.Where === 'Cinema' && r.Format === 'IMAX')).toMatchObject({ Cinema: 'Odeon Riverside', With: 'Sam, Lou' });
  });
});

describe('backup files', () => {
  it('round-trip the whole library', () => {
    expect(sameContent(parseLibraryFile(backupJson(lib, '2026-12-19T00:00:00Z')), lib)).toBe(true);
  });

  it('are previewed before importing: what they hold and what would change', () => {
    const local = { ...emptyCollections(), movies: [lib.movies[0]] };
    const p = previewBackup(sample, local);
    expect(p.counts).toMatchObject({ movies: 8, viewings: 8, people: 6, genres: 5, tags: 3, lists: 1, goals: 1 });
    expect(p.changes.movies).toBe(7);
    expect(p.totalChanges).toBe(7 + 8 + 6 + 1 + 5 + 3 + 1 + 1);
    expect(p.deletes).toEqual({ movies: 0, viewings: 0 });
    expect(p.info.savedAt).toBe('2026-12-01T12:00:00.000Z');
  });

  it('say when importing would delete movies that are here', () => {
    const here = movie('m-dog');
    const file = JSON.stringify({ app: 'movie-app', schema: 1, movies: [{ ...here, deleted: true, updatedAt: '2026-06-01T00:00:00Z' }] });
    expect(previewBackup(file, { ...emptyCollections(), movies: [here] }).deletes.movies).toBe(1);
  });
});
