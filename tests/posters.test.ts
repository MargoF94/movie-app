import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, getMeta, setMeta } from '../src/lib/db';
import { discardPoster, isTmdbPath, posterPath, posterSrc, savePoster, syncPosters } from '../src/lib/posters';

const cfg = { owner: 'someone', repo: 'movie-data', token: 'made-up-token' };

beforeEach(async () => {
  for (const t of db.tables) await t.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('pictures added on the device', () => {
  it('are named after the movie', () => {
    expect(posterPath('m1', 'image/webp', 'abc')).toMatch(/^posters\/m1-abc\w{0,3}\.webp$/);
    expect(posterPath('m1', 'image/jpeg', 'abc')).toMatch(/\.jpg$/);
  });

  it('wait for the next sync, then upload; replaced ones are removed on a later sync', async () => {
    const url = await savePoster('m1', new Blob(['pixels'], { type: 'image/webp' }));
    expect(url).toMatch(/^repo:posters\/m1-/);
    const path = url.slice(5);
    expect((await db.posterFiles.get(path))?.pending).toBe(true);

    const calls: { url: string; method?: string }[] = [];
    vi.stubGlobal('fetch', async (u: string, init: RequestInit) => {
      calls.push({ url: u, method: init.method });
      if (init.method === 'PUT') return new Response('{}', { status: 201 });
      if (init.method === 'DELETE') return new Response('{}', { status: 200 });
      return new Response(JSON.stringify({ sha: 'x' }), { status: 200 });
    });
    await syncPosters(cfg);
    expect(calls).toEqual([{ url: `https://api.github.com/repos/someone/movie-data/contents/${path}`, method: 'PUT' }]);
    expect((await db.posterFiles.get(path))?.pending).toBe(false);

    await discardPoster(url);
    expect(await db.posterFiles.get(path)).toBeUndefined();
    expect(await getMeta('poster-deletes')).toEqual([path]);
    calls.length = 0;
    await syncPosters(cfg);
    expect(calls.map((c) => c.method ?? 'GET')).toEqual(['GET', 'DELETE']);
    expect(await getMeta('poster-deletes')).toEqual([]);
  });

  it('that were never uploaded are just forgotten', async () => {
    const url = await savePoster('m1', new Blob(['pixels'], { type: 'image/jpeg' }));
    await discardPoster(url);
    expect(await getMeta('poster-deletes')).toBeUndefined();
    await setMeta('poster-deletes', []);
  });
});

describe('poster addresses', () => {
  it('turn TMDB paths into TMDB image links, and keep plain links', async () => {
    expect(isTmdbPath('/kqjL17yufvn9OVLyXYpvtyrFfak.jpg')).toBe(true);
    expect(isTmdbPath('https://example.com/a.jpg')).toBe(false);
    expect(await posterSrc('/abc.jpg', 'w185')).toBe('https://image.tmdb.org/t/p/w185/abc.jpg');
    expect(await posterSrc('https://example.com/a.jpg')).toBe('https://example.com/a.jpg');
    expect(await posterSrc('javascript:alert(1)')).toBeNull();
  });
});
