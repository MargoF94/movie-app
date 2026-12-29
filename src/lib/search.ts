// One search across the library, on the device only, so it works offline: movies by their titles in
// any script, people by their names in any script, series, lists, genres and tags by name, then my
// own words (reviews, notes, viewings' notes, lists' descriptions and the notes in them), shown
// around the match. As Reading Log's search.
//
// Matching ignores capitals, accents on Latin and Greek letters (é is e, but й stays й), ё/е,
// katakana/hiragana, full-width letters, curly or straight quotes, dashes, and runs of spaces. Words
// in a spoiler are found but never shown: the result only says where they are.
import { libraryLink, type IndexEntry } from './browse';
import type { PersonRow } from './people';
import type { SeriesRow } from './series';
import type { Movie, MovieList, Viewing } from './types';
import { collator, formatDate } from './util';

/** Stands for a spoiler in the text that's shown. Never typed, so never matched. */
const HIDE = '\uE000';
const HIDES = /\uE000/g;
const SPOILER = /\|\|([\s\S]+?)\|\|/g;

const MARK = /\p{M}/u;
const ACCENTED = /^[\p{Script=Latin}\p{Script=Greek}]/u;
const MARKS = /\p{M}+/gu;
const KATAKANA = /[ァ-ヶ]/g;
const WORDY = /[\p{L}\p{N}]/u;
const BLANK = /\s/;
/** Letters and signs found as others (after lower-casing). */
const SAME: Record<string, string> = {
  ё: 'е',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ı: 'i',
  '‘': "'",
  '’': "'",
  ʼ: "'",
  '′': "'",
  '“': '"',
  '”': '"',
  '„': '"',
  '«': '"',
  '»': '"',
  '‐': '-',
  '‑': '-',
  '‒': '-',
  '–': '-',
  '—': '-',
  '−': '-',
};

/** One character, with the accents and other marks after it, as matching sees it. */
function foldOne(unit: string): string {
  let s = unit.normalize('NFKD');
  if (ACCENTED.test(s)) s = s.replace(MARKS, '');
  s = s.normalize('NFC').toLowerCase();
  return SAME[s] ?? s.replace(KATAKANA, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

interface Folded {
  text: string;
  /** For each character of `text`: where the character it came from starts and ends in the original. */
  from: number[];
  to: number[];
}

function run(source: string, map: boolean): Folded {
  let text = '';
  const from: number[] = [];
  const to: number[] = [];
  const n = source.length;
  let space = true; // at the start, or just after a space: no space is added
  for (let i = 0; i < n; ) {
    const c = source.charCodeAt(i);
    let j = i + (c >= 0xd800 && c < 0xdc00 && i + 1 < n ? 2 : 1);
    while (j < n && source.charCodeAt(j) >= 0x300 && MARK.test(source[j])) j++;
    let f: string;
    let blank: boolean;
    if (j === i + 1 && c < 0x80) {
      f = c >= 65 && c <= 90 ? String.fromCharCode(c + 32) : source[i];
      blank = c === 32 || (c >= 9 && c <= 13);
    } else {
      f = foldOne(source.slice(i, j));
      blank = f.trim() === '';
    }
    if (blank) {
      // Runs of spaces, tabs and line breaks count as one space.
      if (f && !space) {
        text += ' ';
        space = true;
        if (map) {
          from.push(i);
          to.push(j);
        }
      }
    } else {
      text += f;
      space = false;
      if (map) {
        for (let k = 0; k < f.length; k++) {
          from.push(i);
          to.push(j);
        }
      }
    }
    i = j;
  }
  if (space && text) {
    text = text.slice(0, -1);
    from.pop();
    to.pop();
  }
  return { text, from, to };
}

/** Text as matching sees it. */
export const fold = (text: string): string => run(text, false).text;

/** The words of some Markdown without its marks, to find and show them. */
export function plainMarkdown(md: string): string {
  return md
    .replace(/\r\n?/g, '\n')
    .replace(/^ {0,3}(?:`{3,}|~{3,}).*$/gm, '') // code fences
    .replace(/^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/gm, '') // lines across
    .replace(/^ {0,3}#{1,6}(?=[ \t]|$)/gm, '') // headings
    .replace(/^(?:[ \t]{0,3}>[ \t]?)+/gm, '') // quotes
    .replace(/^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/gm, '') // lists and tick boxes
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // pictures: their text
    .replace(/\[([^\]]*)\]\((?:[^()\s]|\([^)]*\))*(?:\s+"[^"]*")?\)/g, '$1') // links: their text
    .replace(/<((?:https?|mailto):[^>\s]+)>/gi, '$1')
    .replace(/<\/?[a-z][^>]*>/gi, '') // HTML tags
    .replace(/(\*\*|__)(?=\S)([^\n]*?\S)\1/g, '$2') // bold
    .replace(/~~(?=\S)([^\n]*?\S)~~/g, '$1') // struck out
    .replace(/(^|[^\w*\\])\*(?=[^\s*])([^*\n]*?[^\s*\\])\*(?!\*)/gm, '$1$2') // italics
    .replace(/(^|[^\w\\])_(?=[^\s_])([^_\n]*?[^\s_\\])_(?!\w)/gm, '$1$2')
    .replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, '$2') // code
    .replace(/\\([!-\/:-@[-`{-~])/g, '$1'); // escaped signs
}

export interface Snippet {
  before: string;
  match: string;
  after: string;
}

/**
 * The match in `source` (at `at` in its folded text, `length` long) and the text around it: all of
 * it, or about `radius` characters on each side, cut between words. Spoilers show as “(spoiler)”.
 */
export function snippet(source: string, at: number, length: number, radius = Infinity): Snippet {
  const { from, to } = run(source, true);
  const a = from[at] ?? 0;
  const b = length > 0 ? (to[at + length - 1] ?? a) : a;
  let start = 0;
  let end = source.length;
  if (a > radius) {
    start = a - radius;
    for (let i = start; i < a; i++) {
      if (BLANK.test(source[i])) {
        start = i + 1;
        break;
      }
    }
  }
  if (source.length - b > radius) {
    end = b + radius;
    for (let i = end; i > b; i--) {
      if (BLANK.test(source[i])) {
        end = i;
        break;
      }
    }
  }
  const tidy = (t: string) => t.replace(HIDES, '(spoiler)').replace(/\s+/g, ' ');
  return {
    before: (start > 0 ? '…' : '') + tidy(source.slice(start, a)).trimStart(),
    match: tidy(source.slice(a, b)),
    after: tidy(source.slice(b, end)).trimEnd() + (end < source.length ? '…' : ''),
  };
}

interface HitBase {
  /** Unique among the results. */
  key: string;
  /** Where the result leads. */
  href: string;
  /** The text that matched (a title, a name, a note), to mark the match in. Empty when it's in a spoiler. */
  source: string;
  /** Where the match is in the folded source, and how long it is. */
  at: number;
  length: number;
  /** What matched, when it isn't the title or the name: “Original title”, “Your review”… */
  where?: string;
  /** How well it matched: 0 all of it, 1 its start, 2 the start of a word, 3 anywhere. */
  tier: number;
}

export type Hit =
  | (HitBase & { kind: 'movie'; movie: Movie })
  | (HitBase & { kind: 'person'; row: PersonRow })
  | (HitBase & { kind: 'series'; row: SeriesRow })
  | (HitBase & { kind: 'list'; list: MovieList; count: number })
  | (HitBase & { kind: 'tag'; entry: IndexEntry; type: 'genre' | 'tag' })
  | (HitBase & { kind: 'note'; title: string; movie?: Movie; hidden: boolean });

export type HitKind = Hit['kind'];
export type Results = { [K in HitKind]: Extract<Hit, { kind: K }>[] };

/** The kinds of result, in the order they're shown. */
export const GROUPS: { kind: HitKind; label: string }[] = [
  { kind: 'movie', label: 'Movies' },
  { kind: 'person', label: 'People' },
  { kind: 'series', label: 'Series' },
  { kind: 'list', label: 'Lists' },
  { kind: 'tag', label: 'Genres and tags' },
  { kind: 'note', label: 'Reviews and notes' },
];

export interface SearchSource {
  /** The movies in the library. */
  movies: Movie[];
  viewings: Viewing[];
  /** As the People page has them (only people in my movies). */
  people: PersonRow[];
  /** As the Series page has them (only series with movies in the library). */
  series: SeriesRow[];
  lists: MovieList[];
  /** As the Genres and Tags pages have them, with their counts. */
  genres: IndexEntry[];
  tags: IndexEntry[];
}

interface Field {
  source: string;
  folded: string;
  where?: string;
}

interface Named<T> {
  item: T;
  fields: Field[];
}

interface Note {
  key: string;
  href: string;
  where: string;
  title: string;
  movie?: Movie;
  changed: string;
  /** The words, with HIDE where each spoiler was. */
  shown: string;
  folded: string;
  /** The words in its spoilers, folded. */
  hidden: string;
}

/** The library made ready to search: built once when the library changes, searched on every key. */
export interface SearchIndex {
  movies: Named<Movie>[];
  people: Named<PersonRow>[];
  series: Named<SeriesRow>[];
  lists: Named<{ list: MovieList; count: number }>[];
  tags: Named<{ entry: IndexEntry; type: 'genre' | 'tag' }>[];
  notes: Note[];
}

const fields = (source: unknown, where?: string): Field[] =>
  typeof source === 'string' && source.trim() ? [{ source, folded: fold(source), where }] : [];

export function buildIndex(src: SearchSource): SearchIndex {
  const byId = new Map(src.movies.filter((m) => !m.deleted).map((m) => [m.id, m]));
  const notes: Note[] = [];
  const note = (n: Omit<Note, 'shown' | 'folded' | 'hidden'>, text: unknown, allHidden = false) => {
    if (typeof text !== 'string' || !text.trim()) return;
    const plain = plainMarkdown(text);
    const hidden: string[] = allHidden ? [plain] : [];
    const shown = allHidden
      ? ''
      : plain.replace(SPOILER, (_, words: string) => {
          hidden.push(words);
          return HIDE;
        });
    notes.push({ ...n, shown, folded: fold(shown), hidden: hidden.map(fold).join(HIDE) });
  };

  const movies = [...byId.values()].map((m) => {
    const about = { href: `#/movie/${m.id}`, title: m.title, movie: m, changed: m.updatedAt };
    note({ ...about, key: `review:${m.id}`, where: 'Your review' }, m.review, !!m.reviewSpoiler);
    note({ ...about, key: `notes:${m.id}`, where: 'Your notes' }, m.notes);
    return {
      item: m,
      fields: [...fields(m.title), ...fields(m.originalTitle, 'Original title'), ...fields(m.titleReading, 'In Latin letters')],
    };
  });
  for (const v of src.viewings) {
    const m = v.deleted ? undefined : byId.get(v.movieId);
    if (!m) continue;
    const where = v.date ? `Viewing on ${formatDate(v.date)}` : 'Viewing, day not known';
    note({ key: `viewing:${v.id}`, href: `#/movie/${m.id}`, where, title: m.title, movie: m, changed: v.updatedAt }, v.note);
  }
  const people = src.people.map((row) => {
    const p = row.person;
    note({ key: `person:${p.id}`, href: `#/person/${p.id}`, where: 'Your note', title: p.name, changed: p.updatedAt }, p.note);
    return { item: row, fields: [...fields(p.name), ...(Array.isArray(p.altNames) ? p.altNames : []).flatMap((n) => fields(n, 'Also known as'))] };
  });
  const series = src.series.map((row) => {
    const c = row.collection;
    note({ key: `series:${c.id}`, href: `#/series/${c.id}`, where: 'Series notes', title: c.name, changed: c.updatedAt }, c.notes);
    return { item: row, fields: fields(c.name) };
  });
  const lists = src.lists
    .filter((l) => !l.deleted)
    .map((list) => {
      const href = `#/list/${list.id}`;
      note({ key: `list:${list.id}`, href, where: 'List description', title: list.name, changed: list.updatedAt }, list.description);
      const entries = (Array.isArray(list.entries) ? list.entries : []).filter((e) => byId.has(e?.movieId));
      entries.forEach((e, i) => {
        const m = byId.get(e.movieId)!;
        note({ key: `entry:${list.id}:${i}`, href, where: `Note in “${list.name}”`, title: m.title, movie: m, changed: list.updatedAt }, e.note);
      });
      return { item: { list, count: new Set(entries.map((e) => e.movieId)).size }, fields: fields(list.name) };
    });
  const tags = [
    ...src.genres.map((entry) => ({ item: { entry, type: 'genre' as const }, fields: fields(entry.label) })),
    ...src.tags.map((entry) => ({ item: { entry, type: 'tag' as const }, fields: fields(entry.label) })),
  ];
  // Notes newest first: the ones I wrote or changed lately are the likeliest to be looked for.
  // Sorting is stable, so a list's description stays before the notes in it.
  notes.sort((a, b) => (b.changed ?? '').localeCompare(a.changed ?? ''));
  return { movies, people, series, lists, tags, notes };
}

/** The best place of `needle` in `folded`: the very start, else the start of a word, else the first. */
function place(folded: string, needle: string): { at: number; tier: number } | undefined {
  const first = folded.indexOf(needle);
  if (first < 0) return undefined;
  if (first === 0) return { at: 0, tier: folded.length === needle.length ? 0 : 1 };
  for (let i = first; i >= 0; i = folded.indexOf(needle, i + 1)) {
    if (!WORDY.test(folded[i - 1])) return { at: i, tier: 2 };
  }
  return { at: first, tier: 3 };
}

/** The field that matches best (the first of equals). */
function best(list: Field[], needle: string): Pick<HitBase, 'source' | 'at' | 'length' | 'where' | 'tier'> | undefined {
  let found: Pick<HitBase, 'source' | 'at' | 'length' | 'where' | 'tier'> | undefined;
  for (const f of list) {
    const p = place(f.folded, needle);
    if (p && (!found || p.tier < found.tier)) found = { source: f.source, at: p.at, length: needle.length, where: f.where, tier: p.tier };
  }
  return found;
}

/** Everything matching `query`, by kind: best matches first (notes newest first). */
export function search(index: SearchIndex, query: string): Results {
  const out: Results = { movie: [], person: [], series: [], list: [], tag: [], note: [] };
  const needle = fold(query);
  if (!needle) return out;

  for (const { item: movie, fields: f } of index.movies) {
    const b = best(f, needle);
    if (b) out.movie.push({ kind: 'movie', key: movie.id, href: `#/movie/${movie.id}`, movie, ...b });
  }
  for (const { item: row, fields: f } of index.people) {
    const b = best(f, needle);
    if (b) out.person.push({ kind: 'person', key: row.person.id, href: `#/person/${row.person.id}`, row, ...b });
  }
  for (const { item: row, fields: f } of index.series) {
    const b = best(f, needle);
    if (b) out.series.push({ kind: 'series', key: row.collection.id, href: `#/series/${row.collection.id}`, row, ...b });
  }
  for (const { item, fields: f } of index.lists) {
    const b = best(f, needle);
    if (b) out.list.push({ kind: 'list', key: item.list.id, href: `#/list/${item.list.id}`, ...item, ...b });
  }
  for (const { item, fields: f } of index.tags) {
    const b = best(f, needle);
    if (b) out.tag.push({ kind: 'tag', key: `${item.type}:${item.entry.value}`, href: libraryLink(item.type, item.entry.value), ...item, ...b });
  }
  for (const n of index.notes) {
    const at = n.folded.indexOf(needle);
    const hidden = at < 0 && n.hidden.includes(needle);
    if (at < 0 && !hidden) continue;
    out.note.push({
      kind: 'note',
      key: n.key,
      href: n.href,
      source: hidden ? '' : n.shown,
      at: hidden ? 0 : at,
      length: hidden ? 0 : needle.length,
      where: n.where,
      tier: 3,
      title: n.title,
      movie: n.movie,
      hidden,
    });
  }

  // Best matches first; then as each page lists them (people most watched first, the rest A to Z).
  // Sorting is stable, so equals keep that order.
  out.movie.sort((a, b) => a.tier - b.tier || collator.compare(a.movie.title, b.movie.title) || (a.movie.year ?? 0) - (b.movie.year ?? 0));
  out.person.sort((a, b) => a.tier - b.tier);
  out.series.sort((a, b) => a.tier - b.tier);
  out.list.sort((a, b) => a.tier - b.tier);
  out.tag.sort((a, b) => a.tier - b.tier || collator.compare(a.entry.label, b.entry.label));
  return out;
}
