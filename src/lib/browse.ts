// The Library's filters and sorting: which movies match, the choices each filter offers (with how
// many movies each would show), and the orders. Filters live in the address (?genre=…&year=…), so
// Back returns to the same view; nothing here is saved.
import { countryName, languageName, PLACE_LABEL } from './constants';
import type { Movie, Place, Viewing } from './types';
import { collator, ratingText } from './util';
import { isFinished, sortViewings } from './viewings';

export type FilterKey = 'year' | 'decade' | 'genre' | 'tag' | 'country' | 'language' | 'rating' | 'place' | 'service';

export const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'year', label: 'Year watched' },
  { key: 'decade', label: 'Decade' },
  { key: 'genre', label: 'Genre' },
  { key: 'tag', label: 'Tag' },
  { key: 'country', label: 'Country' },
  { key: 'language', label: 'Language' },
  { key: 'rating', label: 'Your rating' },
  { key: 'place', label: 'Where' },
  { key: 'service', label: 'Service or cinema' },
];

export type Filters = Partial<Record<FilterKey, string>>;

export type SortKey = 'watched' | 'added' | 'title' | 'year' | 'rating' | 'runtime';

/** Each order's usual direction comes first: newest, A to Z, highest, longest. */
export const SORTS: { value: SortKey; label: string; first: string; reversed: string }[] = [
  { value: 'watched', label: 'Date watched', first: 'Latest first', reversed: 'Earliest first' },
  { value: 'added', label: 'Date added', first: 'Newest first', reversed: 'Oldest first' },
  { value: 'title', label: 'Title', first: 'A to Z', reversed: 'Z to A' },
  { value: 'year', label: 'Release year', first: 'Newest first', reversed: 'Oldest first' },
  { value: 'rating', label: 'Your rating', first: 'Highest first', reversed: 'Lowest first' },
  { value: 'runtime', label: 'Running time', first: 'Longest first', reversed: 'Shortest first' },
];

/** What the filters need to know beyond the movie itself. */
export interface BrowseContext {
  viewingsOf(movieId: string): Viewing[];
  genreName(id: string): string | undefined;
  tagName(id: string): string | undefined;
}

const unique = <T>(list: T[]) => [...new Set(list)];

/** The values a movie has for a filter: several for genres, years watched, places… */
export function valuesOf(m: Movie, key: FilterKey, ctx: BrowseContext): string[] {
  const viewings = () => ctx.viewingsOf(m.id).filter((v) => !v.deleted);
  switch (key) {
    case 'year':
      return unique(
        viewings()
          .filter((v) => isFinished(v) && v.date)
          .map((v) => v.date!.slice(0, 4)),
      );
    case 'decade':
      return m.year ? [`${Math.floor(m.year / 10) * 10}s`] : [];
    case 'genre':
      return m.genreIds ?? [];
    case 'tag':
      return m.tagIds ?? [];
    case 'country':
      return m.countries ?? [];
    case 'language':
      return m.languages?.length ? m.languages : m.originalLanguage ? [m.originalLanguage] : [];
    case 'rating':
      return [m.rating ? String(m.rating) : 'none'];
    case 'place':
      return unique(viewings().flatMap((v) => (v.place ? [v.place] : [])));
    case 'service':
      return unique(viewings().flatMap((v) => [v.service, v.venue].filter((s): s is string => !!s?.trim()).map((s) => s.trim())));
  }
}

export function matches(m: Movie, filters: Filters, ctx: BrowseContext, except?: FilterKey): boolean {
  for (const { key } of FILTERS) {
    const want = filters[key];
    if (!want || key === except) continue;
    if (!valuesOf(m, key, ctx).some((v) => v.toLowerCase() === want.toLowerCase())) return false;
  }
  return true;
}

export function label(key: FilterKey, value: string, ctx: BrowseContext): string {
  switch (key) {
    case 'genre':
      return ctx.genreName(value) ?? 'Unknown genre';
    case 'tag':
      return ctx.tagName(value) ?? 'Unknown tag';
    case 'country':
      return countryName(value);
    case 'language':
      return languageName(value);
    case 'rating':
      return value === 'none' ? 'Not rated' : ratingText(Number(value));
    case 'place':
      return PLACE_LABEL[value as Place] ?? value;
    default:
      return value;
  }
}

export interface Choice {
  value: string;
  label: string;
  /** Movies it would show, with the other filters as they are. */
  count: number;
}

/** A filter's choices among the movies shown by the other filters, in a sensible order. */
export function choices(movies: Movie[], key: FilterKey, filters: Filters, ctx: BrowseContext): Choice[] {
  const counts = new Map<string, number>();
  for (const m of movies) {
    if (!matches(m, filters, ctx, key)) continue;
    for (const v of valuesOf(m, key, ctx)) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const list = [...counts].map(([value, count]) => ({ value, count, label: label(key, value, ctx) }));
  if (key === 'year' || key === 'decade') return list.sort((a, b) => b.value.localeCompare(a.value));
  if (key === 'rating') return list.sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0));
  return list.sort((a, b) => b.count - a.count || collator.compare(a.label, b.label));
}

/** "The", "A" and "An" don't count when sorting by title. */
const sortTitle = (t: string) => t.replace(/^(the|an?)\s+/i, '');

/** When it was last watched through: its day, then when it was logged ('' when never). */
function lastWatched(m: Movie, ctx: BrowseContext): string {
  const v = sortViewings(ctx.viewingsOf(m.id).filter((x) => !x.deleted && isFinished(x))).at(-1);
  return v ? `${v.date ?? ''}|${v.createdAt}` : '';
}

/** Sorted copy. Movies without the value (never watched, no rating…) come last either way. */
export function sortMovies(list: Movie[], sort: SortKey, reversed: boolean, ctx: BrowseContext): Movie[] {
  const key = (m: Movie): string | number | undefined => {
    switch (sort) {
      case 'watched':
        return lastWatched(m, ctx) || undefined;
      case 'added':
        return m.createdAt;
      case 'title':
        return sortTitle(m.title);
      case 'year':
        return m.year;
      case 'rating':
        return m.rating;
      case 'runtime':
        return m.runtimeMinutes;
    }
  };
  const keys = new Map(list.map((m) => [m.id, key(m)]));
  const dir = (sort === 'title' ? 1 : -1) * (reversed ? -1 : 1);
  return list.slice().sort((a, b) => {
    const ka = keys.get(a.id);
    const kb = keys.get(b.id);
    if (ka === undefined || kb === undefined) {
      if (ka !== kb) return ka === undefined ? 1 : -1;
      return collator.compare(sortTitle(a.title), sortTitle(b.title));
    }
    const c = typeof ka === 'number' && typeof kb === 'number' ? ka - kb : collator.compare(String(ka), String(kb));
    return c * dir || collator.compare(sortTitle(a.title), sortTitle(b.title));
  });
}
