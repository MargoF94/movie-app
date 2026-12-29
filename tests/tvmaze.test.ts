import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EpisodeList } from '../src/lib/episodes';
import { findTvmazeId, loadEpisodes, toEpisodeList, type TvmazeShow } from '../src/lib/tvmaze';

const NOW = '2026-12-29T12:00:00.000Z';

/** A made-up show, shaped like TVmaze's answer to /shows/{id}?embed[]=seasons&embed[]=episodes. */
const LANTERN: TvmazeShow = {
  id: 900003,
  name: 'Lantern Street',
  premiered: '2019-04-07',
  status: 'Ended',
  _embedded: {
    seasons: [
      { number: 1, name: '', premiereDate: '2019-04-07', endDate: '2019-04-21' },
      { number: 2, name: 'The Fog', premiereDate: '2020-04-05', endDate: null },
      { number: 3, name: '', premiereDate: null, endDate: null },
    ],
    episodes: [
      { season: 1, number: 2, name: ' Paper Moons ', type: 'regular', airdate: '2019-04-14', runtime: 50 },
      { season: 1, number: 1, name: 'The Lamplighter', type: 'regular', airdate: '2019-04-07', runtime: 50 },
      { season: 1, number: null, name: 'Behind the scenes', type: 'significant_special', airdate: '2019-05-01', runtime: 30 },
      { season: 1, number: 2, name: 'Paper Moons (again)', type: 'regular', airdate: '2019-04-14', runtime: 50 },
      { season: 2, number: 1, name: 'Fog', type: 'regular', airdate: '', runtime: null },
    ],
  },
};

type Answer = { status: number; body?: unknown };

/** Answers TVmaze's calls from `answers` (by path and query), recording them. */
function fakeFetch(answers: Record<string, Answer>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const a = answers[url.replace('https://api.tvmaze.com', '')] ?? { status: 404 };
      return new Response(a.body === undefined ? 'null' : JSON.stringify(a.body), { status: a.status, headers: { 'content-type': 'application/json' } });
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TVmaze episode lists', () => {
  it('keep regular episodes in order, once each, and the seasons that have some', () => {
    const list = toEpisodeList(LANTERN, NOW);
    expect(list).toEqual({
      tvmazeId: 900003,
      fetchedAt: NOW,
      ended: true,
      seasons: [{ number: 1, premiereDate: '2019-04-07', endDate: '2019-04-21' }, { number: 2, name: 'The Fog', premiereDate: '2020-04-05' }],
      episodes: [
        { season: 1, number: 1, name: 'The Lamplighter', airdate: '2019-04-07', runtime: 50 },
        { season: 1, number: 2, name: 'Paper Moons', airdate: '2019-04-14', runtime: 50 },
        { season: 2, number: 1, name: 'Fog' },
      ],
    });
    expect(toEpisodeList({ ...LANTERN, status: 'Running' }, NOW).ended).toBe(false);
    expect(toEpisodeList({ id: 1, name: 'Empty' }, NOW).episodes).toEqual([]);
  });

  it('find a show by its own TVmaze number without asking', async () => {
    const calls = fakeFetch({});
    expect(await findTvmazeId({ tvmazeId: 82, title: 'Lantern Street' })).toBe(82);
    expect(calls).toEqual([]);
  });

  it('find a show by its IMDb number, sending nothing else', async () => {
    const calls = fakeFetch({ '/lookup/shows?imdb=tt9000003': { status: 200, body: LANTERN } });
    expect(await findTvmazeId({ imdbId: 'tt9000003', title: 'Lantern Street', year: 2019 })).toBe(900003);
    expect(calls.map((c) => c.url)).toEqual(['https://api.tvmaze.com/lookup/shows?imdb=tt9000003']);
    expect(calls[0].init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
  });

  it('find a show by its exact title and first year only when one show matches', async () => {
    const hit = (name: string, premiered: string, id: number) => ({ score: 1, show: { id, name, premiered } });
    fakeFetch({
      '/lookup/shows?imdb=tt9000003': { status: 404 },
      '/search/shows?q=Lantern%20Street': {
        status: 200,
        body: [hit('Lantern Street', '2019-04-07', 900003), hit('Lantern Street', '1988-01-01', 77), hit('Lantern Streets', '2019-01-01', 78)],
      },
    });
    expect(await findTvmazeId({ imdbId: 'tt9000003', title: 'Lantern Street', year: 2019 })).toBe(900003);
    // Without a year two shows match, so none is taken.
    expect(await findTvmazeId({ title: 'Lantern Street' })).toBeUndefined();
    // Its original title counts, whatever the capitals.
    fakeFetch({ '/search/shows?q=Lantern%20Street': { status: 200, body: [hit('ランタン通り', '2019-04-07', 5)] } });
    expect(await findTvmazeId({ title: 'Lantern Street', originalTitle: 'ランタン通り', year: 2019 })).toBe(5);
  });

  const table = () => {
    const kept = new Map<number, EpisodeList>();
    return {
      kept,
      read: async (id: number) => kept.get(id),
      keep: async (list: EpisodeList) => kept.set(list.tvmazeId, list),
    };
  };

  it('use the list kept on the device while it’s fresh, and fetch it when it isn’t', async () => {
    const t = table();
    const calls = fakeFetch({ '/shows/900003?embed[]=seasons&embed[]=episodes': { status: 200, body: LANTERN } });
    const show = { tvmazeId: 900003, title: 'Lantern Street' };
    const first = await loadEpisodes(show, { ...t, online: true, now: new Date(NOW) });
    expect(first.state).toBe('ready');
    expect(t.kept.get(900003)?.episodes).toHaveLength(3);
    expect(calls).toHaveLength(1);
    // Fresh: no call.
    expect((await loadEpisodes(show, { ...t, online: true, now: new Date('2027-01-05T00:00:00Z') })).state).toBe('ready');
    expect(calls).toHaveLength(1);
    // Asked to: fetched again.
    await loadEpisodes(show, { ...t, online: true, now: new Date(NOW), force: true });
    expect(calls).toHaveLength(2);
  });

  it('say so when offline, busy or missing, keeping an old list to show', async () => {
    const t = table();
    const old = { ...toEpisodeList(LANTERN, '2026-01-01T00:00:00.000Z') };
    await t.keep(old);
    const show = { tvmazeId: 900003, title: 'Lantern Street' };
    const offline = await loadEpisodes(show, { ...t, online: false, now: new Date(NOW) });
    expect(offline).toEqual({ state: 'failed', message: 'You’re offline. The episode list appears when you’re back online.', list: old });

    fakeFetch({ '/shows/900003?embed[]=seasons&embed[]=episodes': { status: 429 } });
    expect(await loadEpisodes(show, { ...t, online: true, now: new Date(NOW) })).toEqual({
      state: 'failed',
      message: 'TVmaze is busy right now. Try again in a minute.',
      list: old,
    });

    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    const unreachable = await loadEpisodes(show, { ...t, online: true, now: new Date(NOW) });
    expect(unreachable.state === 'failed' && unreachable.message).toBe('Couldn’t reach TVmaze for the episode list. Check the connection and try again.');

    fakeFetch({});
    expect(await loadEpisodes({ title: 'Nowhere' }, { ...t, online: true, now: new Date(NOW) })).toEqual({ state: 'missing' });
    expect(await loadEpisodes({ tvmazeId: 1, title: 'Gone' }, { ...t, online: true, now: new Date(NOW) })).toEqual({ state: 'missing' });
  });
});
