import { describe, expect, it } from 'vitest';
import { GitHubError, type RemoteFile } from '../src/lib/github';
import { LIBRARY_SCHEMA, emptyCollections, mergeCollections, parseLibraryFile, stableStringify, toLibraryFile } from '../src/lib/merge';
import { syncOnce, type SyncDeps } from '../src/lib/syncCore';
import type { Collections } from '../src/lib/types';
import { movie, named } from './helpers';

/** A pretend data repo and device, with a log of what happened. */
function setup(local: Collections, remote: Collections | null, opts: { conflicts?: number; text?: string } = {}) {
  let file: RemoteFile | null = opts.text
    ? { text: opts.text, sha: 'sha0' }
    : remote
      ? { text: stableStringify(toLibraryFile(remote, 'then')), sha: 'sha0' }
      : null;
  let device = local;
  let conflicts = opts.conflicts ?? 0;
  const log = { downloads: 0, uploads: 0, applied: 0, shas: [] as (string | undefined)[], messages: [] as string[] };
  const deps: SyncDeps = {
    async download() {
      log.downloads++;
      return file;
    },
    async upload(text, sha, message) {
      log.shas.push(sha);
      if (conflicts > 0) {
        conflicts--;
        // Another device saves first: the repo moves on.
        file = { text: file!.text, sha: 'other-' + conflicts };
        throw new GitHubError('The library changed on another device while saving.', 409);
      }
      log.uploads++;
      log.messages.push(message);
      file = { text, sha: 'sha' + log.uploads };
    },
    local: () => device,
    async applyRemote(r) {
      log.applied++;
      const before = stableStringify(device);
      device = mergeCollections(device, r);
      return before === stableStringify(device) ? 0 : 1;
    },
    now: () => '2026-12-19T00:00:00.000Z',
  };
  return { deps, log, file: () => file, device: () => device };
}

const lib = (fields: Partial<Collections>): Collections => ({ ...emptyCollections(), ...fields });

describe('syncOnce', () => {
  it('creates library.json in an empty data repo', async () => {
    const s = setup(lib({ movies: [movie('m1')] }), null);
    const r = await syncOnce(s.deps);
    expect(r).toMatchObject({ uploaded: true, attempts: 1 });
    expect(s.log.shas).toEqual([undefined]);
    expect(s.log.messages).toEqual(['Create library']);
    expect(parseLibraryFile(s.file()!.text).movies.map((m) => m.id)).toEqual(['m1']);
  });

  it('uploads nothing when nothing changed', async () => {
    const both = lib({ tags: [named('t', 'rainy day')] });
    const s = setup(both, both);
    const r = await syncOnce(s.deps);
    expect(r.uploaded).toBe(false);
    expect(s.log.uploads).toBe(0);
  });

  it('brings in other devices’ changes and sends this device’s, record by record', async () => {
    const s = setup(
      lib({ movies: [movie('mine'), movie('both', { title: 'Old title', updatedAt: '2026-01-01' })] }),
      lib({ movies: [movie('theirs'), movie('both', { title: 'New title', updatedAt: '2026-02-01' })] }),
    );
    const r = await syncOnce(s.deps);
    expect(r).toMatchObject({ uploaded: true, received: 1 });
    expect(s.log.shas).toEqual(['sha0']); // the sha of the file it downloaded
    const saved = parseLibraryFile(s.file()!.text);
    expect(saved.movies.map((m) => m.id)).toEqual(['both', 'mine', 'theirs']);
    expect(saved.movies[0].title).toBe('New title');
    expect(s.device().movies.map((m) => m.id)).toEqual(['both', 'mine', 'theirs']);
  });

  it('carries deletions to the other devices', async () => {
    const s = setup(lib({ movies: [movie('m', { deleted: true, updatedAt: '2026-03-01' })] }), lib({ movies: [movie('m')] }));
    await syncOnce(s.deps);
    expect(parseLibraryFile(s.file()!.text).movies[0].deleted).toBe(true);
  });

  it('starts again when another device saved first', async () => {
    const s = setup(lib({ movies: [movie('m1')] }), lib({}), { conflicts: 2 });
    const r = await syncOnce(s.deps);
    expect(r).toMatchObject({ uploaded: true, attempts: 3 });
    expect(s.log.downloads).toBe(3);
  });

  it('gives up after 3 retries', async () => {
    const s = setup(lib({ movies: [movie('m1')] }), lib({}), { conflicts: 10 });
    await expect(syncOnce(s.deps)).rejects.toMatchObject({ status: 409 });
    expect(s.log.downloads).toBe(4);
  });

  it('leaves everything alone when the file is from a newer version of the app', async () => {
    const text = JSON.stringify({ app: 'movie-app', schema: LIBRARY_SCHEMA + 1, movies: [movie('new')] });
    const s = setup(lib({ movies: [movie('m1')] }), null, { text });
    await expect(syncOnce(s.deps)).rejects.toThrow('newer version of the app');
    expect(s.log.applied).toBe(0);
    expect(s.log.uploads).toBe(0);
    expect(s.device().movies.map((m) => m.id)).toEqual(['m1']);
    expect(s.file()!.text).toBe(text);
  });
});
