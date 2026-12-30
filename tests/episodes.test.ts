import { describe, expect, it } from 'vitest';
import {
  allEpisodes,
  compareEp,
  isEpisode,
  isStale,
  markEpisodes,
  nextEpisode,
  sameSeasons,
  seasonCounts,
  seasonRows,
  seenKeys,
  unmarkEpisode,
  type EpisodeList,
  episodeRewatchIds,
  episodesText,
  namesOf,
} from '../src/lib/episodes';
import { movieStatus } from '../src/lib/viewings';
import type { Viewing } from '../src/lib/types';
import { movie, viewing } from './helpers';

const NOW = '2026-12-29T12:00:00.000Z';
const show = (fields = {}) => movie('s', { kind: 'show', title: 'Lantern Street', ...fields });

/** Two seasons: three episodes, then two. */
const LIST: EpisodeList = {
  tvmazeId: 900003,
  fetchedAt: NOW,
  ended: true,
  seasons: [{ number: 1, premiereDate: '2019-04-07' }, { number: 2 }],
  episodes: [
    { season: 1, number: 1, name: 'The Lamplighter', airdate: '2019-04-07' },
    { season: 1, number: 2, name: 'Paper Moons', airdate: '2019-04-14' },
    { season: 1, number: 3, name: 'Last Tram', airdate: '2019-04-21' },
    { season: 2, number: 1, name: 'Fog', airdate: '2020-04-05' },
    { season: 2, number: 2, name: 'Home', airdate: '2020-04-12' },
  ],
};
const LAST = { season: 2, episode: 2 };
const ep = (id: string, season: number, episode: number, fields: Partial<Viewing> = {}) => viewing(id, 's', { season, episode, ...fields });

describe('episodes', () => {
  it('are viewings with a season and an episode, put in order by both', () => {
    expect(isEpisode(ep('e', 1, 2))).toBe(true);
    expect(isEpisode(viewing('v', 's', { stoppedAtSeason: 1, stoppedAtEpisode: 2 }))).toBe(false);
    const sorted = [{ season: 2, episode: 1 }, { season: 1, episode: 10 }, { season: 1, episode: 2 }].sort(compareEp);
    expect(sorted).toEqual([{ season: 1, episode: 2 }, { season: 1, episode: 10 }, { season: 2, episode: 1 }]);
  });

  it('are fetched again after a day while the show runs, after a month once it has ended', () => {
    const at = (iso: string) => new Date(iso);
    expect(isStale({ ...LIST, ended: false }, at('2026-12-30T11:00:00Z'))).toBe(false);
    expect(isStale({ ...LIST, ended: false }, at('2026-12-30T13:00:00Z'))).toBe(true);
    expect(isStale(LIST, at('2027-01-20T12:00:00Z'))).toBe(false);
    expect(isStale(LIST, at('2027-02-01T12:00:00Z'))).toBe(true);
    // A clock set back, or a broken date, asks again.
    expect(isStale(LIST, at('2026-12-01T12:00:00Z'))).toBe(true);
    expect(isStale({ ...LIST, fetchedAt: 'soon' }, at(NOW))).toBe(true);
  });

  it('count each season’s episodes, which the show keeps', () => {
    expect(seasonCounts(LIST)).toEqual([{ number: 1, episodes: 3 }, { number: 2, episodes: 2 }]);
    expect(sameSeasons(seasonCounts(LIST), [{ number: 1, episodes: 3 }, { number: 2, episodes: 2 }])).toBe(true);
    expect(sameSeasons(seasonCounts(LIST), [{ number: 1, episodes: 3 }])).toBe(false);
    expect(sameSeasons(undefined, [])).toBe(true);
  });

  it('are numbered from those counts when the list isn’t on this device', () => {
    expect(allEpisodes(show(), LIST)).toBe(LIST.episodes);
    const counted = allEpisodes(show({ seasons: [{ number: 1, episodes: 2 }, { number: 3, episodes: 1 }] }));
    expect(counted).toEqual([{ season: 1, number: 1 }, { season: 1, number: 2 }, { season: 3, number: 1 }]);
    expect(allEpisodes(show())).toEqual([]);
  });

  it('show each season with how many of its episodes I’ve seen', () => {
    const seen = seenKeys([ep('a', 1, 1), ep('b', 1, 2), ep('c', 1, 2), ep('d', 2, 2, { deleted: true })]);
    const rows = seasonRows(LIST.episodes, seen, LIST);
    expect(rows.map((r) => [r.number, r.year, r.episodes.length, r.seen])).toEqual([
      [1, '2019', 3, 2],
      [2, '2020', 2, 0],
    ]);
  });

  it('give the next one: after how far I am, else the first, and none after the last', () => {
    const next = (season?: number, episode?: number) => {
      const e = nextEpisode(LIST.episodes, season ? { season, episode } : undefined);
      return e && [e.season, e.number];
    };
    expect(next()).toEqual([1, 1]);
    expect(next(1, 1)).toEqual([1, 2]);
    expect(next(1, 3)).toEqual([2, 1]);
    // "Up to season 2" without an episode: its first one.
    expect(next(2)).toEqual([2, 1]);
    expect(next(2, 2)).toBeUndefined();
    expect(nextEpisode([], undefined)).toBeUndefined();
  });
});

describe('ticking episodes', () => {
  const mark = (s: ReturnType<typeof show>, viewings: Viewing[], episodes: Viewing[], eps: { season: number; episode: number }[], o = {}) =>
    markEpisodes(s, viewings, episodes, eps, { date: '2026-12-29', last: LAST, ended: true, now: NOW, ...o });

  it('starts watching a show from the watchlist, as far as the furthest one ticked', () => {
    const s = show({ watchlistAt: '2026-12-01T00:00:00.000Z' });
    const c = mark(s, [], [], [{ season: 1, episode: 2 }, { season: 1, episode: 1 }]);
    expect(c.logged).toBe(2);
    expect(c.started).toBe(true);
    expect(c.finished).toBe(false);
    const episodes = c.upsert.filter(isEpisode);
    expect(episodes.map((v) => [v.season, v.episode, v.date, v.movieId])).toEqual([
      [1, 1, '2026-12-29', 's'],
      [1, 2, '2026-12-29', 's'],
    ]);
    // An episode is just watched: no outcome or how far of its own.
    expect(episodes[0]).not.toHaveProperty('outcome');
    const watching = c.upsert.find((v) => !isEpisode(v))!;
    expect(watching).toMatchObject({ outcome: 'watching', date: '2026-12-29', stoppedAtSeason: 1, stoppedAtEpisode: 2 });
    expect(c.movie).not.toHaveProperty('watchlistAt');
    expect(movieStatus(c.movie!, [watching])).toBe('watching');
  });

  it('moves how far I am on, never back', () => {
    const active = viewing('w', 's', { outcome: 'watching', date: '2026-12-01', stoppedAtSeason: 1, stoppedAtEpisode: 2 });
    const on = mark(show(), [active], [], [{ season: 1, episode: 3 }]);
    expect(on.started).toBe(false);
    expect(on.upsert.find((v) => v.id === 'w')).toMatchObject({ stoppedAtSeason: 1, stoppedAtEpisode: 3, date: '2026-12-01', updatedAt: NOW });
    // Catching up an earlier one leaves how far I am alone.
    const back = mark(show(), [active], [], [{ season: 1, episode: 1 }]);
    expect(back.upsert.map((v) => v.id)).not.toContain('w');
    expect(back.logged).toBe(1);
  });

  it('skips the ones already watched when marking several, and logs one again when asked', () => {
    const seen = [ep('a', 1, 1)];
    const active = viewing('w', 's', { outcome: 'watching', stoppedAtSeason: 1, stoppedAtEpisode: 1 });
    const several = mark(show(), [active], seen, [{ season: 1, episode: 1 }, { season: 1, episode: 2 }], { skipSeen: true });
    expect(several.upsert.filter(isEpisode).map((v) => v.episode)).toEqual([2]);
    expect(mark(show(), [active], seen, [{ season: 1, episode: 1 }], { skipSeen: true }).logged).toBe(0);
    expect(mark(show(), [active], seen, [{ season: 1, episode: 1 }]).logged).toBe(1);
  });

  it('finishes a show that has ended with its last episode, on that day', () => {
    const active = viewing('w', 's', { outcome: 'watching', date: '2026-12-01', stoppedAtSeason: 2, stoppedAtEpisode: 1 });
    const c = mark(show(), [active], [], [LAST], { date: '2026-12-29' });
    expect(c.finished).toBe(true);
    const done = c.upsert.find((v) => v.id === 'w')!;
    expect(done.outcome).toBeUndefined();
    expect(done).not.toHaveProperty('stoppedAtSeason');
    expect(done.date).toBe('2026-12-29');
    expect(movieStatus(show(), [done])).toBe('watched');
    // A show still running isn't finished by the last episode out so far.
    const running = mark(show(), [active], [], [LAST], { ended: false });
    expect(running.finished).toBe(false);
    expect(running.upsert.find((v) => v.id === 'w')).toMatchObject({ outcome: 'watching', stoppedAtSeason: 2, stoppedAtEpisode: 2 });
  });

  it('starts and finishes at once when every episode is marked, the day not known', () => {
    const all = LIST.episodes.map((e) => ({ season: e.season, episode: e.number }));
    const c = mark(show(), [], [], all, { date: undefined, skipSeen: true });
    expect([c.logged, c.started, c.finished]).toEqual([5, true, true]);
    const whole = c.upsert.filter((v) => !isEpisode(v));
    expect(whole).toHaveLength(1);
    expect(whole[0]).not.toHaveProperty('date');
    expect(whole[0].outcome).toBeUndefined();
    expect(c.upsert.filter(isEpisode).every((v) => !('date' in v))).toBe(true);
  });

  it('starts a show watched before (or given up) again', () => {
    const before = [viewing('old', 's', { date: '2025-01-01' }), viewing('gave-up', 's', { date: '2025-06-01', outcome: 'stopped' })];
    const c = mark(show(), before, [], [{ season: 1, episode: 1 }], { ended: false });
    expect(c.started).toBe(true);
    expect(c.upsert.find((v) => v.outcome === 'watching')).toBeTruthy();
  });

  it('unticks an episode, moving how far I am back to the one before it', () => {
    const active = viewing('w', 's', { outcome: 'watching', stoppedAtSeason: 1, stoppedAtEpisode: 3 });
    const episodes = [ep('a', 1, 1), ep('b', 1, 3), ep('c', 1, 3, { date: '2026-12-20' })];
    const c = unmarkEpisode([active], episodes, { season: 1, episode: 3 }, NOW);
    expect(c.remove.map((v) => v.id).sort()).toEqual(['b', 'c']);
    expect(c.upsert).toEqual([expect.objectContaining({ id: 'w', stoppedAtSeason: 1, stoppedAtEpisode: 1, updatedAt: NOW })]);
    // Another one leaves how far I am alone; the only one ticked clears it.
    expect(unmarkEpisode([active], episodes, { season: 1, episode: 1 }, NOW).upsert).toEqual([]);
    const only = unmarkEpisode([active], [ep('b', 1, 3)], { season: 1, episode: 3 }, NOW);
    expect(only.upsert[0]).not.toHaveProperty('stoppedAtSeason');
    expect(only.upsert[0].outcome).toBe('watching');
    // Nothing to untick: no change.
    expect(unmarkEpisode([active], episodes, { season: 2, episode: 1 }, NOW)).toEqual({ upsert: [], remove: [] });
  });
});

describe('episodes in words and titles', () => {
  it('says several episodes in order, as runs', () => {
    const eps = (...xs: [number, number][]) => xs.map(([season, episode]) => ({ season, episode }));
    expect(episodesText(eps([2, 5]))).toBe('Season 2, episode 5');
    expect(episodesText(eps([1, 2], [1, 1]))).toBe('Season 1, episodes 1, 2');
    expect(episodesText(eps([1, 4], [1, 1], [1, 2], [1, 3], [1, 6]))).toBe('Season 1, episodes 1–4, 6');
    expect(episodesText(eps([2, 1], [1, 8], [1, 7]))).toBe('Season 1, episodes 7, 8; season 2, episode 1');
    // The same one twice is said once.
    expect(episodesText(eps([1, 3], [1, 3]))).toBe('Season 1, episode 3');
  });

  it('knows which episodes were watched again', () => {
    const vs = [
      viewing('a', 's', { date: '2026-12-01', season: 1, episode: 1 }),
      viewing('b', 's', { date: '2026-12-05', season: 1, episode: 1 }),
      viewing('c', 's', { date: '2026-12-05', season: 1, episode: 2 }),
      viewing('d', 't', { date: '2026-12-06', season: 1, episode: 1 }), // another show
      viewing('e', 's', { season: 1, episode: 2 }), // no day: the earliest
      viewing('f', 's', { date: '2026-12-09', season: 1, episode: 1, deleted: true }),
      viewing('g', 's', { date: '2026-12-09' }), // the show's own viewing
    ];
    expect([...episodeRewatchIds(vs)].sort()).toEqual(['b', 'c']);
  });

  it('reads the titles of a kept list', () => {
    const names = namesOf({ tvmazeId: 1, fetchedAt: '', ended: true, seasons: [], episodes: [{ season: 1, number: 1, name: 'The Lamplighter' }, { season: 1, number: 2 }] });
    expect([...names]).toEqual([['1:1', 'The Lamplighter']]);
    expect(namesOf(undefined).size).toBe(0);
  });
});
