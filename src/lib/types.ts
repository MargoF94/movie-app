// Data model. Everything here is stored in IndexedDB and synced to library.json in the
// private data repo, so changes must stay backwards compatible: add optional fields,
// never rename or drop one. A new kind of record raises LIBRARY_SCHEMA (see merge.ts).

/** Every synced record. A `deleted` record stays as a marker, so the deletion reaches other devices. */
export interface BaseRecord {
  id: string;
  createdAt: string; // ISO timestamp (UTC)
  updatedAt: string; // ISO timestamp (UTC); the newest version of a record wins when devices merge
  deleted?: boolean;
}

/** Where a viewing happened. */
export type Place = 'cinema' | 'streaming' | 'tv' | 'disc' | 'download' | 'other';

export interface CastMember {
  personId: string;
  character?: string;
}

/** A movie watched, or wanted. Its status is worked out from its viewings (see viewings.ts). */
/** What a record in `movies` is: unset for a movie, 'show' for a TV show (see shows.ts). */
export type MovieKind = 'show';

/**
 * A movie or a TV show (kind 'show'). Shows sit in the same collection as movies, as Reading Log
 * keeps books and fics together, so lists, tags, pins, search and the Library work for both.
 */
export interface Movie extends BaseRecord {
  /** Unset: a movie. 'show': a TV show. */
  kind?: MovieKind;
  title: string;
  originalTitle?: string;
  /** Romanisation of the original title (e.g. Japanese in Latin letters). */
  titleReading?: string;
  /** The title in other languages (Japanese, Russian…), for searching. */
  altTitles?: string[];
  /** For a TV show, the year it started. */
  year?: number;
  /** For a TV show, the day it first aired. */
  releaseDate?: string; // YYYY-MM-DD
  /** For a TV show, one episode's length. */
  runtimeMinutes?: number;
  /** A TV show's last year; unset while it's still running. */
  endYear?: number;
  /** A TV show's number of seasons and of episodes, as Wikidata (or I) gave them. */
  seasonCount?: number;
  episodeCount?: number;
  /**
   * A TV show's seasons with how many episodes each has, as TVmaze listed them (see episodes.ts).
   * The episodes themselves are kept on the device only (db.episodeLists).
   */
  seasons?: SeasonCount[];
  /** TVmaze's number for a TV show, where its episode list comes from. */
  tvmazeId?: number;
  /** Who created a TV show. */
  creatorIds?: string[];
  directorIds: string[];
  writerIds: string[];
  /** The first ten of the cast, in billing order. */
  cast: CastMember[];
  genreIds: string[];
  tagIds: string[];
  /** ISO 3166-1 codes, e.g. "JP". */
  countries: string[];
  /** ISO 639-1 codes, e.g. "ja". */
  languages: string[];
  originalLanguage?: string;
  /** Markdown. */
  overview?: string;
  /** Where the overview came from: 'wikipedia' shows a "From Wikipedia" credit (its licence asks for one). */
  overviewSource?: 'wikipedia';
  /** A link to a picture (Wikipedia's poster on upload.wikimedia.org), or a picture kept in the data repo ("repo:posters/…"). */
  posterUrl?: string;
  backdropUrl?: string;
  collectionId?: string;
  collectionNumber?: number;
  /** Wikidata's id for the movie, e.g. "Q155653"; details come from there. */
  wikidataId?: string;
  /** The movie's Wikipedia article. */
  wikipediaUrl?: string;
  /** TMDB's movie id (TMDB numbers its TV shows apart: tmdbTvId). */
  tmdbId?: number;
  /** TMDB's id for a TV show. */
  tmdbTvId?: number;
  imdbId?: string; // "tt0000000"
  letterboxdUrl?: string;
  /** When it went on the watchlist; unset = not on the watchlist. */
  watchlistAt?: string;
  /** My current opinion, 0.5 to 5 in half stars. */
  rating?: number;
  /** Markdown; ||text|| is a spoiler hidden until tapped. */
  review?: string;
  /** The whole review is a spoiler. */
  reviewSpoiler?: boolean;
  favorite?: boolean;
  notes?: string;
  /** Pinned to Home, the most recently pinned first. */
  pinnedAt?: string;
}

/** One time a movie was watched (or started). A rewatch is another viewing of the same movie. */
export interface Viewing extends BaseRecord {
  movieId: string;
  /** YYYY-MM-DD, a plain local date; may be unknown for old viewings. */
  date?: string;
  place?: Place;
  /** A streaming service, such as Netflix. */
  service?: string;
  /** The cinema. */
  venue?: string;
  /** Who with (free text). */
  with?: string;
  /** Such as IMAX, 3D, dubbed, subtitled. */
  format?: string;
  /** What I thought that day (the movie's own rating is my current opinion). */
  rating?: number;
  /** Markdown. */
  note?: string;
  /**
   * Unset: I finished it. 'watching': started and not finished yet (Currently watching).
   * 'stopped': stopped part way for good (Didn't finish). Viewings saved before schema 3 only
   * have stoppedAtMinutes when stopped (see isStopped in viewings.ts).
   */
  outcome?: ViewingOutcome;
  /** How far I got, in minutes: where I'm up to while watching, or where I stopped. */
  stoppedAtMinutes?: number;
  /** For a TV show, how far I got: the season and episode I'm up to, or where I stopped. */
  stoppedAtSeason?: number;
  stoppedAtEpisode?: number;
  /**
   * One episode of a TV show watched: its season and episode number (both set; see isEpisode in
   * episodes.ts). These stay out of the show's status, which its other viewings give.
   */
  season?: number;
  episode?: number;
}

/** One season of a TV show and how many episodes it has. */
export interface SeasonCount {
  number: number;
  episodes: number;
}

export type ViewingOutcome = 'watching' | 'stopped';

/**
 * A movie's status, shown everywhere and never stored: worked out from its viewings and the
 * watchlist (movieStatus in viewings.ts), as Reading Log does from read-throughs.
 */
export type Status = 'want' | 'watching' | 'watched' | 'stopped' | 'none';

/** A director, actor or writer. Their roles come from the movies. */
export interface Person extends BaseRecord {
  name: string;
  /** The name in other scripts. */
  altNames: string[];
  wikidataId?: string;
  tmdbId?: number;
  photoUrl?: string;
  note?: string;
}

/** A franchise or series. */
export interface MovieCollection extends BaseRecord {
  name: string;
  wikidataId?: string;
  tmdbCollectionId?: number;
  /** How many movies it has, to show the ones not seen yet. */
  totalCount?: number;
  notes?: string;
}

/** Genres and tags: a name to sort by. */
export interface NamedRecord extends BaseRecord {
  name: string;
}

export interface ListEntry {
  movieId: string;
  note?: string;
}

export interface MovieList extends BaseRecord {
  name: string;
  description?: string;
  /** In order. */
  entries: ListEntry[];
  /** Show ranking numbers. */
  ranked?: boolean;
}

/** One year's target. */
export interface Goal extends BaseRecord {
  year: number;
  movies?: number;
  hours?: number;
}

export type Theme = 'system' | 'light' | 'dark';

/** Preferences that follow me to every device (one record). */
export interface Settings extends BaseRecord {
  id: 'settings';
  theme: Theme;
  /** No longer used (details come from Wikidata since phase 2); kept so it's never dropped. */
  tmdbKey?: string;
  /** ISO 3166-1 country for release dates, e.g. "US". */
  region?: string;
  /** The usual place, used when logging a viewing in one tap. */
  place?: Place;
  /** First day of the week in calendars: 0 Sunday, 1 Monday, 6 Saturday. */
  weekStart?: 0 | 1 | 6;
  /** Home's sections in order, some maybe hidden (unset: the default). */
  homeSections?: { id: string; hidden?: boolean }[];
}

export interface Collections {
  movies: Movie[];
  viewings: Viewing[];
  people: Person[];
  collections: MovieCollection[];
  genres: NamedRecord[];
  tags: NamedRecord[];
  lists: MovieList[];
  goals: Goal[];
  settings: Settings[];
}

export type CollectionName = keyof Collections;

/** Every kind of record, in the order they appear in library.json. */
export const COLLECTION_NAMES: CollectionName[] = [
  'movies',
  'viewings',
  'people',
  'collections',
  'genres',
  'tags',
  'lists',
  'goals',
  'settings',
];

/** Shape of library.json (and of a backup file). */
export interface LibraryFile extends Collections {
  app: 'movie-app';
  /** Goes up whenever a kind of record is added or changed; see LIBRARY_SCHEMA in merge.ts. */
  schema: number;
  savedAt: string;
}
