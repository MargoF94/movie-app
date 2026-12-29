// Backups: the whole library as one JSON file (the same format as library.json), imported back
// by merging; and movies and viewings as CSV for spreadsheets.
import { PLACE_LABEL, STATUS_LABEL } from './constants';
import { isShow } from './shows';
import { epKey, epOf, isEpisode } from './episodes';
import { toCsv } from './csv';
import { countChanges, newer, readLibraryFile, stableStringify, toLibraryFile, type LibraryInfo } from './merge';
import type { BaseRecord, Collections, NamedRecord, Person } from './types';
import { COLLECTION_NAMES } from './types';
import { isFinished, isStopped, isWatching, minutesWatched, movieStatus, rewatchIds, sortViewings } from './viewings';

export function backupJson(c: Collections, now: string): string {
  return stableStringify(toLibraryFile(c, now));
}

/** What a backup file holds, and what importing it would change, to show before importing. */
export interface BackupPreview {
  collections: Collections;
  info: LibraryInfo;
  /** Records in the file (deletion markers not counted), by kind. */
  counts: Record<keyof Collections, number>;
  /** Records that would be added or updated here, by kind. */
  changes: Record<keyof Collections, number>;
  totalChanges: number;
  /** Movies and viewings here that the file deletes (it has a newer deletion of them). */
  deletes: { movies: number; viewings: number };
}

export function previewBackup(text: string, local: Collections): BackupPreview {
  const { collections, info } = readLibraryFile(text);
  const counts = Object.fromEntries(
    COLLECTION_NAMES.map((n) => [n, (collections[n] as { deleted?: boolean }[]).filter((r) => !r.deleted).length]),
  ) as Record<keyof Collections, number>;
  const changes = countChanges(local, collections);
  const totalChanges = Object.values(changes).reduce((a, b) => a + b, 0);
  const deletes = { movies: deletedHere(local.movies, collections.movies), viewings: deletedHere(local.viewings, collections.viewings) };
  return { collections, info, counts, changes, totalChanges, deletes };
}

/** Records alive here that the incoming copy has a newer deletion of. */
function deletedHere<T extends BaseRecord>(local: T[], incoming: T[]): number {
  const mine = new Map(local.map((r) => [r.id, r]));
  return incoming.filter((r) => {
    const m = mine.get(r.id);
    return r.deleted && m && !m.deleted && newer(m, r) === r;
  }).length;
}

const live = <T extends { deleted?: boolean }>(records: T[]) => records.filter((r) => !r.deleted);

function namesOf(records: (NamedRecord | Person)[]) {
  const map = new Map(records.map((r) => [r.id, r.name]));
  return (ids: string[] | undefined) => (ids ?? []).map((id) => map.get(id)).filter(Boolean).join('; ');
}

export function moviesCsv(c: Collections): string {
  const people = namesOf(c.people);
  const genres = namesOf(c.genres);
  const tags = namesOf(c.tags);
  const collections = new Map(c.collections.map((x) => [x.id, x.name]));
  // A show's episodes don't make it Watched or count as times watched: they're counted apart.
  const viewings = live(c.viewings).filter((v) => !isEpisode(v));
  const byMovie = new Map<string, typeof viewings>();
  for (const v of viewings) byMovie.set(v.movieId, [...(byMovie.get(v.movieId) ?? []), v]);
  const episodesSeen = new Map<string, Set<string>>();
  for (const v of live(c.viewings)) {
    if (!isEpisode(v)) continue;
    const seen = episodesSeen.get(v.movieId) ?? new Set<string>();
    seen.add(epKey(epOf(v)));
    episodesSeen.set(v.movieId, seen);
  }
  const rows = live(c.movies)
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((m) => {
      const vs = sortViewings(byMovie.get(m.id) ?? []);
      const finished = vs.filter(isFinished);
      const lastDated = [...vs].reverse().find((v) => v.date);
      return [
        m.title,
        m.originalTitle,
        m.titleReading,
        isShow(m) ? 'TV show' : 'Movie',
        m.year,
        m.endYear,
        m.releaseDate,
        m.runtimeMinutes,
        m.seasonCount,
        m.episodeCount,
        people(m.directorIds),
        people(m.creatorIds),
        people(m.writerIds),
        people(m.cast?.map((x) => x.personId)),
        genres(m.genreIds),
        tags(m.tagIds),
        m.countries?.join('; '),
        m.languages?.join('; '),
        m.originalLanguage,
        m.collectionId ? collections.get(m.collectionId) : '',
        m.collectionNumber,
        movieStatus(m, vs) === 'none' ? '' : STATUS_LABEL[movieStatus(m, vs)],
        m.watchlistAt?.slice(0, 10),
        finished.length,
        lastDated?.date,
        m.rating,
        m.favorite ? 'yes' : '',
        m.review,
        m.reviewSpoiler ? 'yes' : '',
        m.notes,
        m.tmdbId,
        m.tmdbTvId,
        m.imdbId,
        m.letterboxdUrl,
        m.createdAt.slice(0, 10),
        episodesSeen.get(m.id)?.size,
      ];
    });
  return toCsv(
    [
      'Title',
      'Original title',
      'Title reading',
      'Type',
      'Year',
      'Last year',
      'Release date',
      'Runtime (min)',
      'Seasons',
      'Episodes',
      'Directors',
      'Created by',
      'Writers',
      'Cast',
      'Genres',
      'Tags',
      'Countries',
      'Languages',
      'Original language',
      'Collection',
      'Number in collection',
      'Status',
      'On watchlist since',
      'Times watched',
      'Last watched',
      'Rating',
      'Favorite',
      'Review',
      'Review is a spoiler',
      'Notes',
      'TMDB id',
      'TMDB TV id',
      'IMDb id',
      'Letterboxd',
      'Added',
      'Episodes watched',
    ],
    rows,
  );
}

export function viewingsCsv(c: Collections): string {
  const movies = new Map(live(c.movies).map((m) => [m.id, m]));
  const viewings = sortViewings(live(c.viewings).filter((v) => movies.has(v.movieId)));
  // Episodes count apart: watching one again is a rewatch of that episode, not of the show.
  const rewatches = rewatchIds(viewings.filter((v) => !isEpisode(v)));
  const seenEpisodes = new Set<string>();
  for (const v of viewings) {
    if (!isEpisode(v)) continue;
    const key = `${v.movieId} ${epKey(epOf(v))}`;
    if (seenEpisodes.has(key)) rewatches.add(v.id);
    seenEpisodes.add(key);
  }
  const rows = viewings.map((v) => {
    const m = movies.get(v.movieId)!;
    return [
      v.date,
      m.title,
      m.year,
      v.place ? PLACE_LABEL[v.place] : '',
      v.service,
      v.venue,
      v.with,
      v.format,
      v.rating,
      rewatches.has(v.id) ? 'yes' : '',
      isWatching(v) ? 'Still watching' : isStopped(v) ? 'Didn’t finish' : 'Finished',
      v.stoppedAtMinutes,
      v.stoppedAtSeason,
      v.stoppedAtEpisode,
      // A show's runtime is one episode's: its minutes are counted once episodes are logged.
      isShow(m) ? '' : minutesWatched(v, m) || '',
      v.season,
      v.episode,
      v.note,
    ];
  });
  return toCsv(
    [
      'Date',
      'Title',
      'Year',
      'Where',
      'Service',
      'Cinema',
      'With',
      'Format',
      'Rating',
      'Rewatch',
      'Finished',
      'Got to (min)',
      'Got to (season)',
      'Got to (episode)',
      'Minutes watched',
      'Season',
      'Episode',
      'Note',
    ],
    rows,
  );
}
