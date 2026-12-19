// Keeps this device's library and library.json in the private data repo in step (the steps
// are in syncCore.ts). Syncs on opening the app, on coming back to it, 3 seconds after the
// last change, straight away when the app goes to the background with unsaved changes, when
// the device comes back online, and from the Sync button.
import { getMeta, setMeta } from './db';
import { GitHubError, getFile, putFile, type SyncConfig } from './github';
import { NewerLibraryError } from './merge';
import { syncPosters } from './posters';
import { library } from './store.svelte';
import { syncOnce } from './syncCore';
import { debounce, nowIso, sleep } from './util';

export type SyncState = 'off' | 'idle' | 'syncing' | 'error' | 'offline';

const CONFIG_KEY = 'sync-config';
const LAST_KEY = 'sync-last';
/** A sync started this long before latest() was asked counts as up to date. */
const JUST_STARTED_MS = 1500;
/** How long a screen waits for newer data from other devices before going ahead. */
export const FRESH_LIMIT_MS = 6000;

class Sync {
  config = $state<SyncConfig | null>(null);
  state = $state<SyncState>('off');
  /** What went wrong, in plain words, with what to do about it. */
  error = $state<string | null>(null);
  /** library.json was saved by a newer version of the app: this one waits for its update. */
  needsUpdate = $state(false);
  lastSyncedAt = $state<string | null>(null);
  /** Changes made on this device that aren't in the data repo yet. */
  pending = $state(false);
  /** The first sync since the app opened has finished (or there's nothing to wait for). */
  settled = $state(false);

  #changeCounter = 0;
  #running: Promise<void> | null = null;
  #startedAt = 0;
  #again = false;
  #retryTimer: ReturnType<typeof setTimeout> | undefined;
  #retries = 0;
  #isReady: () => void = () => {};
  #ready = new Promise<void>((resolve) => (this.#isReady = resolve)); // once init() is done

  async init(): Promise<void> {
    try {
      this.config = (await getMeta<SyncConfig>(CONFIG_KEY)) ?? null;
      this.lastSyncedAt = (await getMeta<string>(LAST_KEY)) ?? null;
      this.pending = (await getMeta<boolean>('sync-pending')) ?? false;
      this.state = this.config ? (navigator.onLine ? 'idle' : 'offline') : 'off';
      this.settled = !this.config;

      library.onChange(() => {
        this.#changeCounter++;
        this.#setPending(true);
        this.#schedule();
      });
      window.addEventListener('online', () => void this.run());
      window.addEventListener('offline', () => {
        if (this.config) this.state = 'offline';
      });
      document.addEventListener('visibilitychange', () => {
        // Coming back: fetch changes from other devices. Leaving: save now rather than
        // after the usual delay, in case the app is about to be closed.
        if (document.visibilityState === 'visible') void this.run();
        else if (this.pending) void this.run();
      });
      if (this.config) void this.run();
    } finally {
      this.#isReady();
    }
  }

  #setPending(value: boolean) {
    if (this.pending === value) return;
    this.pending = value;
    // Kept on the device, so "Changes waiting" survives closing the app offline.
    void setMeta('sync-pending', value);
  }

  #schedule = debounce(() => void this.run(), 3000);

  /**
   * Resolves once this device has what the other devices had saved by now: after a sync that
   * started now or later (or a moment before, like the one on coming back to the app).
   * At once when sync is off; when offline or failing, once that sync gives up.
   */
  async latest(): Promise<void> {
    await this.#ready;
    if (!this.config) return;
    if (this.#running && Date.now() - this.#startedAt < JUST_STARTED_MS) return this.#running;
    const joined = !!this.#running;
    await this.run();
    // Joined a sync that had started earlier: the one queued after it has the latest.
    if (joined && this.#running) await this.#running;
  }

  /**
   * For screens that could overwrite newer changes from another device (such as editing just
   * after opening the app): waits for the latest data, but no longer than `limit`.
   */
  async fresh(limit = FRESH_LIMIT_MS): Promise<void> {
    await Promise.race([this.latest(), sleep(limit)]);
  }

  async configure(cfg: SyncConfig | null): Promise<void> {
    this.config = cfg;
    await setMeta(CONFIG_KEY, cfg ? $state.snapshot(cfg) : null);
    this.error = null;
    this.needsUpdate = false;
    this.state = cfg ? 'idle' : 'off';
    if (cfg) await this.run();
    else this.settled = true;
  }

  /** Runs a sync now (queues one more if a sync is already running). */
  run(): Promise<void> {
    if (!this.config) return Promise.resolve();
    clearTimeout(this.#retryTimer);
    if (this.#running) {
      this.#again = true;
      return this.#running;
    }
    this.#startedAt = Date.now();
    this.#running = this.#sync().finally(() => {
      this.#running = null;
      this.settled = true;
      if (this.#again) {
        this.#again = false;
        void this.run();
      }
    });
    return this.#running;
  }

  async #sync(): Promise<void> {
    const cfg = this.config;
    if (!cfg) return;
    if (!navigator.onLine) {
      this.state = 'offline';
      return;
    }
    const startCounter = this.#changeCounter;
    this.state = 'syncing';
    try {
      await syncOnce({
        download: () => getFile(cfg),
        upload: (text, sha, message) => putFile(cfg, text, sha, message),
        local: () => library.data,
        applyRemote: (remote) => library.applyRemote(remote),
        now: nowIso,
      });
      await syncPosters(cfg);
      this.lastSyncedAt = nowIso();
      await setMeta(LAST_KEY, this.lastSyncedAt);
      this.error = null;
      this.needsUpdate = false;
      this.state = 'idle';
      this.#retries = 0;
      if (this.#changeCounter === startCounter) this.#setPending(false);
      else this.#again = true;
    } catch (e) {
      const transient = e instanceof GitHubError && e.transient;
      this.state = !navigator.onLine || (e instanceof GitHubError && e.status === 0) ? 'offline' : 'error';
      if (e instanceof NewerLibraryError) {
        this.needsUpdate = true;
        this.error = `${e.message} Everything on this device is kept, and nothing was uploaded. The app is updating itself; if this stays, open Settings → Check for updates.`;
      } else {
        this.error = e instanceof Error ? e.message : String(e);
      }
      // Connection trouble, GitHub busy: try again by itself, waiting longer each time.
      // (Fully offline, the "online" event starts the next sync instead.)
      if (transient && navigator.onLine) {
        const delay = Math.min(30_000 * 2 ** this.#retries, 5 * 60_000);
        this.#retries++;
        this.#retryTimer = setTimeout(() => void this.run(), delay);
      }
    }
  }
}

export const sync = new Sync();
