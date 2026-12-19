// One sync, step by step, without the browser around it (so it can be tested):
//  1. download library.json, keeping its sha;
//  2. merge it with this device's copy, record by record (newest updatedAt wins);
//  3. save the merged result on this device;
//  4. upload only if something changed, sending the sha. If another device saved first
//     (409), start again, up to 3 times.
import { GitHubError, type RemoteFile } from './github';
import { emptyCollections, mergeCollections, parseLibraryFile, sameContent, stableStringify, toLibraryFile } from './merge';
import type { Collections } from './types';

export const MAX_RETRIES = 3;

export interface SyncDeps {
  download(): Promise<RemoteFile | null>;
  /** Throws GitHubError 409 when the sha is out of date. */
  upload(text: string, sha: string | undefined, message: string): Promise<void>;
  /** This device's records right now. */
  local(): Collections;
  /** Saves records from the other copy that are newer than this device's; returns how many. */
  applyRemote(remote: Collections): Promise<number>;
  now(): string;
}

export interface SyncResult {
  /** Records that came in from other devices. */
  received: number;
  uploaded: boolean;
  /** Downloads it took (more than 1 when another device saved at the same time). */
  attempts: number;
}

export async function syncOnce(deps: SyncDeps): Promise<SyncResult> {
  let received = 0;
  for (let attempt = 0; ; attempt++) {
    const remote = await deps.download();
    // A file saved by a newer version of the app throws here, before anything is saved or uploaded.
    const remoteData = remote ? parseLibraryFile(remote.text) : emptyCollections();
    received += await deps.applyRemote(remoteData);
    const merged = mergeCollections(deps.local(), remoteData);
    if (remote && sameContent(merged, remoteData)) return { received, uploaded: false, attempts: attempt + 1 };
    try {
      const text = stableStringify(toLibraryFile(merged, deps.now()));
      await deps.upload(text, remote?.sha, remote ? 'Update library' : 'Create library');
      return { received, uploaded: true, attempts: attempt + 1 };
    } catch (e) {
      if (e instanceof GitHubError && e.status === 409 && attempt < MAX_RETRIES) continue;
      throw e;
    }
  }
}
