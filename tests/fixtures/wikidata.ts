// Made-up Wikidata answers, shaped like the real ones (checked against real movies on Dec 22,
// 2026): statements with ranks and qualifiers, labels in several languages, "mul" labels for
// names, runtimes in seconds, release dates by country, and series that are really lists.
import type { Entity, Snak, Statement } from '../../src/lib/wikidata';

const item = (id: string): Snak => ({ snaktype: 'value', datavalue: { type: 'wikibase-entityid', value: { id } } });
const str = (value: string): Snak => ({ snaktype: 'value', datavalue: { type: 'string', value } });
const time = (t: string, precision = 11): Snak => ({ snaktype: 'value', datavalue: { type: 'time', value: { time: `+${t}T00:00:00Z`, precision } } });
const qty = (amount: number, unit: string): Snak => ({
  snaktype: 'value',
  datavalue: { type: 'quantity', value: { amount: `+${amount}`, unit: `http://www.wikidata.org/entity/${unit}` } },
});
/** A plain number ("number of seasons": no unit). */
const num = (amount: number): Snak => ({ snaktype: 'value', datavalue: { type: 'quantity', value: { amount: `+${amount}`, unit: '1' } } });
const mono = (text: string, language: string): Snak => ({ snaktype: 'value', datavalue: { type: 'monolingualtext', value: { text, language } } });

type Rank = Statement['rank'];
const st = (mainsnak: Snak, qualifiers: Record<string, Snak[]> = {}, rank: Rank = 'normal'): Statement => ({ mainsnak, rank, qualifiers });

const terms = (t: Record<string, string>) => Object.fromEntries(Object.entries(t).map(([language, value]) => [language, { language, value }]));

/** A live-action movie with everything: deprecated values, a runtime in seconds, a list "series". */
export const ORBIT: Entity = {
  id: 'Q900001',
  labels: terms({ en: 'Orbit Station', ja: '軌道ステーション', ru: 'Орбитальная станция', fr: 'Station orbitale' }),
  descriptions: terms({ en: '2019 film by Mira Kalnins' }),
  sitelinks: {
    enwiki: { site: 'enwiki', title: 'Orbit Station (film)' },
    ruwiki: { site: 'ruwiki', title: 'Орбитальная станция (фильм)' },
  },
  claims: {
    P31: [st(item('Q11424'))],
    P1476: [st(mono('Орбитальная станция', 'ru'), {}, 'preferred'), st(mono('Orbit Station', 'en'))],
    P57: [st(item('Q900101'))],
    P58: [st(item('Q900101')), st(item('Q900102'))],
    P161: [
      st(item('Q900201'), { P4633: [str('Commander Vega')] }),
      st(item('Q900202'), { P453: [item('Q900301')] }),
      st(item('Q900203')),
      st(item('Q900201'), { P4633: [str('Vega (young)')] }),
      st(item('Q900204'), {}, 'deprecated'),
    ],
    P725: [st(item('Q900205'))],
    P136: [st(item('Q900401')), st(item('Q900402')), st(item('Q900403'))],
    P495: [st(item('Q900501')), st(item('Q900502'))],
    P364: [st(item('Q900601'))],
    P407: [st(item('Q900602'))],
    P577: [
      st(time('2019-09-05'), { P291: [item('Q900503')] }),
      st(time('2020-03-12'), { P291: [item('Q900501')] }),
      st(time('2020-06-01'), { P291: [item('Q900504')] }),
      st(time('2018-01-01'), {}, 'deprecated'),
    ],
    P2047: [st(qty(110, 'Q7727'), {}, 'deprecated'), st(qty(6930, 'Q11574'), {}, 'preferred'), st(qty(116, 'Q7727'))],
    P179: [st(item('Q900701'), { P1545: [str('7')] }), st(item('Q900702'), { P1545: [str('1')] })],
    P4947: [st(str('900001'))],
    P345: [st(str('tt9000001'))],
    P6127: [st(str('orbit-station-old'), {}, 'deprecated'), st(str('orbit-station'))],
  },
};

/** An animated Japanese movie: a voice cast only, no English Wikipedia article. */
export const PAPER_FOX: Entity = {
  id: 'Q900002',
  labels: terms({ en: 'Paper Fox', ja: '紙の狐' }),
  descriptions: terms({ en: '2004 animated film by Haru Sato' }),
  sitelinks: { jawiki: { site: 'jawiki', title: '紙の狐' } },
  claims: {
    P31: [st(item('Q202866'))],
    P1476: [st(mono('紙の狐', 'ja'))],
    P57: [st(item('Q900103'))],
    P725: [st(item('Q900206'), { P453: [item('Q900302')] })],
    P136: [st(item('Q900404'))],
    P364: [st(item('Q900603'))],
    P577: [st(time('2004-00-00', 9))],
    P2047: [st(qty(1.5, 'Q25235'))],
  },
};

/**
 * A TV series, shaped as Wikidata has real ones: "instance of" television series, start and end
 * times besides the first airing, numbers of seasons and episodes, creators, an episode's length,
 * a TMDB TV id. A few episodes' directors are on the series too.
 */
export const LANTERN_STREET: Entity = {
  id: 'Q900003',
  labels: terms({ en: 'Lantern Street', ja: 'ランタン通り' }),
  descriptions: terms({ en: '2019 Japanese television series' }),
  sitelinks: { enwiki: { site: 'enwiki', title: 'Lantern Street (TV series)' } },
  claims: {
    P31: [st(item('Q5398426'))],
    P1476: [st(mono('ランタン通り', 'ja'))],
    P170: [st(item('Q900103'))],
    P57: [st(item('Q900101'))],
    P161: [st(item('Q900206'), { P453: [item('Q900302')] }), st(item('Q900203'))],
    P136: [st(item('Q900405'))],
    P495: [st(item('Q900505'))],
    P364: [st(item('Q900603'))],
    P577: [st(time('2019-04-07'))],
    P580: [st(time('2019-04-07'))],
    P582: [st(time('2023-03-26'))],
    P2437: [st(num(3))],
    P1113: [st(num(30))],
    P2047: [st(qty(50, 'Q7727'))],
    P4983: [st(str('900003'))],
    P8600: [st(str('900003'))],
    P345: [st(str('tt9000003'))],
  },
};

/** A miniseries: aired in one go, so it's over though Wikidata gives no end. */
export const MOONLIGHT_FERRY: Entity = {
  id: 'Q900004',
  labels: terms({ en: 'Moonlight Ferry' }),
  descriptions: terms({ en: '2021 British miniseries' }),
  claims: {
    P31: [st(item('Q1259759'))],
    P577: [st(time('2021-10-01'))],
    P1113: [st(num(4))],
  },
};

/** The names of what the movies point to, as wbgetentities gives them (labels and descriptions). */
export const NAMED: Entity[] = [
  { id: 'Q900101', labels: terms({ en: 'Mira Kalnins', ru: 'Мира Калныньш' }) },
  { id: 'Q900102', labels: terms({ mul: 'Pavel Orlov', ru: 'Павел Орлов' }) },
  { id: 'Q900103', labels: terms({ en: 'Haru Sato', ja: '佐藤春' }) },
  { id: 'Q900201', labels: terms({ en: 'Anna Vetrova', ru: 'Анна Ветрова' }) },
  { id: 'Q900202', labels: terms({ en: 'Lev Arkin' }) },
  { id: 'Q900203', labels: terms({ en: 'Sasha Belaya', ru: 'Саша Белая' }) },
  { id: 'Q900206', labels: terms({ mul: 'Yuki Mori', ja: '森雪' }) },
  { id: 'Q900301', labels: terms({ en: 'Dr. Ilse Moor' }) },
  { id: 'Q900302', labels: terms({ en: 'Kitsune' }) },
  { id: 'Q900401', labels: terms({ en: 'science fiction film' }) },
  { id: 'Q900402', labels: terms({ en: 'psychological drama film' }) },
  { id: 'Q900403', labels: terms({ en: 'black-and-white film' }) },
  { id: 'Q900404', labels: terms({ en: 'fantasy film' }) },
  { id: 'Q900405', labels: terms({ en: 'drama television series' }) },
  { id: 'Q900501', labels: terms({ en: 'Russia' }) },
  { id: 'Q900502', labels: terms({ en: "People's Republic of China" }) },
  { id: 'Q900503', labels: terms({ en: 'Italy' }) },
  { id: 'Q900504', labels: terms({ en: 'United Kingdom' }) },
  { id: 'Q900505', labels: terms({ en: 'Japan' }) },
  { id: 'Q900601', labels: terms({ en: 'Russian' }) },
  { id: 'Q900602', labels: terms({ en: 'Mandarin Chinese' }) },
  { id: 'Q900603', labels: terms({ en: 'Japanese' }) },
  { id: 'Q900701', labels: terms({ en: 'Best Space Films' }), descriptions: terms({ en: 'Wikimedia list article' }) },
  { id: 'Q900702', labels: terms({ en: 'Orbit Station series' }), descriptions: terms({ en: 'film series' }) },
];

export const namedMap = (): Map<string, Entity> => new Map(NAMED.map((e) => [e.id, e]));

/** English Wikipedia's summary of "Orbit Station (film)". */
export const ORBIT_SUMMARY = {
  extract: 'Orbit Station is a 2019 science fiction drama film directed by Mira Kalnins.',
  originalimage: {
    source: 'https://upload.wikimedia.org/wikipedia/en/a/ab/Orbit_Station_poster.jpg?utm_source=en.wikipedia.org&utm_campaign=api',
    width: 260,
    height: 385,
  },
  thumbnail: {
    source: 'https://upload.wikimedia.org/wikipedia/en/a/ab/Orbit_Station_poster.jpg?utm_source=en.wikipedia.org',
    width: 260,
    height: 385,
  },
};

/** More search results: two other movies called Orbit, and a song that isn't a movie. */
export const SEARCH_HITS: Entity[] = [
  {
    id: 'Q900011',
    labels: terms({ en: 'Orbit' }),
    descriptions: terms({ en: '1997 film by Ada Holm' }),
    sitelinks: { enwiki: { site: 'enwiki', title: 'Orbit (1997 film)' } },
  },
  { id: 'Q900012', labels: terms({ en: 'Orbit', ru: 'Орбита' }), descriptions: terms({ en: '2012 Russian film' }) },
  { id: 'Q900013', labels: terms({ mul: 'Orbit' }), descriptions: terms({ en: 'song by The Lanterns' }) },
];

/** A director on Wikidata, with an English Wikipedia article (her filmography is in the tests). */
export const MIRA: Entity = {
  id: 'Q900101',
  labels: terms({ en: 'Mira Kalnins', ru: 'Мира Калныньш' }),
  descriptions: terms({ en: 'Latvian film director (born 1975)' }),
  sitelinks: { enwiki: { site: 'enwiki', title: 'Mira Kalnins' } },
};

/** English Wikipedia's summary of "Mira Kalnins": a bio and a portrait. */
export const MIRA_SUMMARY = {
  extract: 'Mira Kalnins (born 1975) is a Latvian film director and screenwriter, known for Orbit Station.',
  thumbnail: {
    source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/aa/Mira_Kalnins.jpg/320px-Mira_Kalnins.jpg?utm_source=en.wikipedia.org',
    width: 320,
    height: 427,
  },
};

export interface FakeWiki {
  /** Ids found by the full-text search, given what was searched for (with the film filter). */
  search?: (srsearch: string) => string[];
  /** How many there are in all, when more than were found (Wikidata gives the first 50). */
  total?: (srsearch: string) => number;
  /** Entities to add, or to use in place of the made-up ones above. */
  entities?: Entity[];
  /** Ids found by the label search, given the text and language. */
  label?: (search: string, lang: string) => string[];
  /** "enwiki:Title" → id, for Wikipedia links. */
  byTitle?: Record<string, string>;
  /** Wikipedia title → small poster, for search results. */
  thumbs?: Record<string, string>;
  /** "en.wikipedia.org:Title_with_underscores" → page summary. */
  summaries?: Record<string, unknown>;
  /** TVmaze's answers: path and query (as the app asks, "/shows/1?embed[]=…") → body. Others are 404. */
  tvmaze?: Record<string, unknown>;
}

/**
 * Answers a request to Wikidata or Wikipedia the way they would, from the made-up movies above.
 * Used by the unit tests (as fetch) and by the browser checks (as a route).
 */
export function wikiAnswer(url: URL, f: FakeWiki = {}): { status: number; body: unknown } {
  const all = new Map<string, Entity>(
    [...NAMED, ORBIT, PAPER_FOX, LANTERN_STREET, MOONLIGHT_FERRY, ...SEARCH_HITS, ...(f.entities ?? [])].map((e) => [e.id, e]),
  );
  const p = url.searchParams;
  if (url.hostname === 'www.wikidata.org' && url.pathname === '/w/api.php') {
    const action = p.get('action');
    if (action === 'query') {
      const q = p.get('srsearch')!;
      const found = f.search?.(q) ?? [];
      const totalhits = Math.max(found.length, f.total?.(q) ?? 0);
      return { status: 200, body: { query: { searchinfo: { totalhits }, search: found.map((title) => ({ ns: 0, title })) } } };
    }
    if (action === 'wbsearchentities') return { status: 200, body: { search: (f.label?.(p.get('search')!, p.get('language')!) ?? []).map((id) => ({ id })) } };
    if (action === 'wbgetentities') {
      if (p.get('sites')) {
        const id = f.byTitle?.[`${p.get('sites')}:${p.get('titles')}`];
        return { status: 200, body: { entities: id ? { [id]: all.get(id) ?? { id } } : { '-1': { site: p.get('sites'), title: p.get('titles'), missing: true } } } };
      }
      const ids = p.get('ids')!.split('|');
      return { status: 200, body: { entities: Object.fromEntries(ids.map((id) => [id, all.get(id) ?? { id, missing: true }])) } };
    }
  }
  if (url.hostname === 'en.wikipedia.org' && url.pathname === '/w/api.php') {
    const titles = (p.get('titles') ?? '').split('|');
    return { status: 200, body: { query: { pages: titles.map((title) => ({ title, ...(f.thumbs?.[title] ? { thumbnail: { source: f.thumbs[title] } } : {}) })) } } };
  }
  const m = url.pathname.match(/^\/api\/rest_v1\/page\/summary\/(.+)$/);
  if (m) {
    const s = f.summaries?.[`${url.hostname}:${decodeURIComponent(m[1])}`];
    return s ? { status: 200, body: s } : { status: 404, body: {} };
  }
  return { status: 404, body: {} };
}
