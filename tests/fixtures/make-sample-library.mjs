// Builds tests/fixtures/sample-library.json: made-up movies, people and viewings (none of them real).
import { writeFileSync } from 'node:fs';
const t = (d) => `${d}T12:00:00.000Z`;
const rec = (id, created, fields) => ({ id, createdAt: t(created), updatedAt: t(created), ...fields });
const person = (id, name, altNames = []) => rec(id, '2026-01-02', { name, altNames });
const named = (id, name) => rec(id, '2026-01-02', { name });
const movie = (id, f) =>
  rec(id, f.added ?? '2026-01-05', {
    directorIds: [], writerIds: [], cast: [], genreIds: [], tagIds: [], countries: [], languages: [],
    ...Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'added')),
  });
const viewing = (id, movieId, date, f = {}) => rec(id, date ?? '2026-01-06', { movieId, ...(date ? { date } : {}), ...f });

const people = [
  person('p-okonkwo', 'Mira Okonkwo-Hale'),
  person('p-takamura', 'Sumiko Takamura', ['高村 澄子']),
  person('p-melnikov', 'Arkady Melnikov', ['Аркадий Мельников']),
  person('p-vance', 'Theo Vance'),
  person('p-lind', 'Ada Lindqvist'),
  person('p-ruiz', 'Paloma Ruiz'),
];
const genres = [named('g-drama', 'Drama'), named('g-scifi', 'Science Fiction'), named('g-comedy', 'Comedy'), named('g-mystery', 'Mystery'), named('g-doc', 'Documentary')];
const tags = [named('t-comfort', 'comfort watch'), named('t-rainy', 'rainy day'), named('t-friends', 'with friends')];
const collections = [rec('c-orbit', '2026-01-03', { name: 'The Orbit Cycle', totalCount: 3 })];
const movies = [
  movie('m-lanterns', { title: 'Paper Lanterns at Dusk', year: 2019, runtimeMinutes: 112, directorIds: ['p-okonkwo'], cast: [{ personId: 'p-lind', character: 'June' }], genreIds: ['g-drama'], tagIds: ['t-comfort', 't-rainy'], countries: ['GB'], languages: ['en'], originalLanguage: 'en', rating: 4.5, review: 'Quiet and warm. ||The ending at the river|| got me.', favorite: true }),
  movie('m-station', { title: 'The Station at Summer’s End', originalTitle: '夏の終わりの駅', titleReading: 'Natsu no Owari no Eki', year: 2021, runtimeMinutes: 124, directorIds: ['p-takamura'], genreIds: ['g-drama'], countries: ['JP'], languages: ['ja'], originalLanguage: 'ja', rating: 5 }),
  movie('m-tram', { title: 'The Last Tram Before Dawn', originalTitle: 'Последний трамвай до рассвета', year: 2017, runtimeMinutes: 98, directorIds: ['p-melnikov'], genreIds: ['g-drama', 'g-mystery'], countries: ['RU'], languages: ['ru'], originalLanguage: 'ru', rating: 3.5 }),
  movie('m-orbit1', { title: 'Orbit of Small Things', year: 2023, runtimeMinutes: 131, directorIds: ['p-vance'], cast: [{ personId: 'p-ruiz', character: 'Commander Ilse' }], genreIds: ['g-scifi'], tagIds: ['t-friends'], countries: ['US'], languages: ['en'], collectionId: 'c-orbit', collectionNumber: 1, rating: 4 }),
  movie('m-orbit2', { title: 'Orbit of Small Things II: Driftwork', year: 2025, runtimeMinutes: 140, directorIds: ['p-vance'], genreIds: ['g-scifi'], countries: ['US'], languages: ['en'], collectionId: 'c-orbit', collectionNumber: 2, watchlistAt: t('2026-02-01') }),
  movie('m-dog', { title: 'The Cartographer’s Dog', year: 2015, runtimeMinutes: 95, directorIds: ['p-okonkwo'], genreIds: ['g-comedy'], countries: ['IE'], languages: ['en'] }),
  movie('m-market', { title: 'Night Market Detectives', year: 2024, runtimeMinutes: 108, genreIds: ['g-mystery', 'g-comedy'], countries: ['TW'], languages: ['zh'], watchlistAt: t('2026-03-10') }),
  movie('m-hymns', { title: 'Saltwater Hymns', year: 2012, runtimeMinutes: 86, directorIds: ['p-lind'], genreIds: ['g-doc'], tagIds: ['t-rainy'], countries: ['NO'], languages: ['no'], rating: 4 }),
];
const viewings = [
  viewing('v1', 'm-lanterns', '2026-01-11', { place: 'streaming', service: 'Netflix', rating: 4 }),
  viewing('v2', 'm-lanterns', '2026-11-29', { place: 'tv', with: 'Sam', rating: 4.5, note: 'Better the second time.' }),
  viewing('v3', 'm-station', '2026-03-08', { place: 'cinema', venue: 'Rio Cinema', format: 'subtitled', rating: 5 }),
  viewing('v4', 'm-tram', '2026-04-19', { place: 'streaming', service: 'MUBI', rating: 3.5 }),
  viewing('v5', 'm-orbit1', '2026-06-27', { place: 'cinema', venue: 'Odeon Riverside', format: 'IMAX', with: 'Sam, Lou', rating: 4 }),
  viewing('v6', 'm-dog', '2026-08-02', { place: 'streaming', service: 'Prime Video', stoppedAtMinutes: 40, note: 'Not in the mood.' }),
  viewing('v7', 'm-hymns', undefined, { place: 'disc' }),
  viewing('v8', 'm-hymns', '2026-10-14', { place: 'download', rating: 4 }),
];
const lists = [rec('l-best', '2026-02-02', { name: 'Best of 2026', description: 'So far.', ranked: true, entries: [{ movieId: 'm-station', note: 'Easily first.' }, { movieId: 'm-lanterns' }] })];
const goals = [rec('goal-2026', '2026-01-01', { year: 2026, movies: 50 })];
const file = { app: 'movie-app', schema: 1, savedAt: t('2026-12-01'), movies, viewings, people, collections, genres, tags, lists, goals, settings: [] };
writeFileSync(new URL("./sample-library.json", import.meta.url), JSON.stringify(file, null, 2) + '\n');
