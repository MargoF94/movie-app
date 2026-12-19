// Pictures I add (my own poster or a photo). Resized on this device, kept in the posterFiles
// table, and uploaded to the data repo as posters/<movie id>-<stamp>.webp with the next sync.
// Records point to them as "repo:posters/…". TMDB posters are stored as TMDB's own image
// path instead (see posterSrc), and the service worker keeps the ones seen for offline use.
import { db, getMeta, setMeta } from './db';
import { deletePath, getBlob, putBlob, type SyncConfig } from './github';

export const REPO_PREFIX = 'repo:';
const DELETE_KEY = 'poster-deletes';

export function isRepoPicture(url: string | undefined): url is string {
  return !!url?.startsWith(REPO_PREFIX);
}

/** A TMDB image path such as "/abc123.jpg". */
export function isTmdbPath(url: string | undefined): boolean {
  return !!url && /^\/[\w-]+\.(jpe?g|png|webp|svg)$/i.test(url);
}

/** The address of a TMDB image at a given width (w92, w154, w185, w342, w500, w780, original). */
export function tmdbImage(path: string, size = 'w342'): string {
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

/**
 * Scales a picture down to fit maxW × maxH and re-encodes it as WebP (JPEG where the
 * browser can't make WebP, as older Safari).
 */
export async function resizeImage(file: Blob, maxW = 500, maxH = 750): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxW / bitmap.width, maxH / bitmap.height);
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const encode = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.82));
  const webp = await encode('image/webp');
  if (webp && webp.type === 'image/webp') return webp;
  const jpeg = await encode('image/jpeg');
  if (!jpeg) throw new Error('Couldn’t read this picture. Try another one, or a screenshot of it.');
  return jpeg;
}

/** Where a new picture for a movie goes in the data repo. */
export function posterPath(movieId: string, type: string, stamp = Date.now().toString(36)): string {
  const ext = type === 'image/webp' ? 'webp' : 'jpg';
  return `posters/${movieId}-${stamp}${Math.random().toString(36).slice(2, 5)}.${ext}`;
}

/** Keeps a picture on this device and queues it for upload; returns the value for posterUrl. */
export async function savePoster(movieId: string, blob: Blob): Promise<string> {
  const path = posterPath(movieId, blob.type);
  await db.posterFiles.put({ path, blob, pending: true });
  return REPO_PREFIX + path;
}

/** Forgets a picture no longer used; it's removed from the data repo on a later sync. */
export async function discardPoster(url: string | undefined): Promise<void> {
  if (!isRepoPicture(url)) return;
  const path = url.slice(REPO_PREFIX.length);
  const local = await db.posterFiles.get(path);
  await db.posterFiles.delete(path);
  srcCache.delete(path);
  if (local?.pending) return; // never uploaded
  const queue = (await getMeta<string[]>(DELETE_KEY)) ?? [];
  await setMeta(DELETE_KEY, [...new Set([...queue, path])]);
}

const srcCache = new Map<string, Promise<string | null>>();

/** A displayable address for any poster value (an object URL for pictures kept in the data repo). */
export function posterSrc(url: string, size = 'w342'): Promise<string | null> {
  if (isTmdbPath(url)) return Promise.resolve(tmdbImage(url, size));
  if (!url.startsWith(REPO_PREFIX)) return Promise.resolve(/^https?:\/\//.test(url) ? url : null);
  const path = url.slice(REPO_PREFIX.length);
  let p = srcCache.get(path);
  if (!p) {
    p = loadBlob(path)
      .then((b) => (b ? URL.createObjectURL(b) : null))
      .catch(() => null)
      .then((src) => {
        if (!src) srcCache.delete(path); // try again later (e.g. when back online)
        return src;
      });
    srcCache.set(path, p);
  }
  return p;
}

async function loadBlob(path: string): Promise<Blob | null> {
  const local = await db.posterFiles.get(path);
  if (local) return local.blob;
  const cfg = await getMeta<SyncConfig>('sync-config');
  if (!cfg || !navigator.onLine) return null;
  const blob = await getBlob(cfg, path);
  if (blob) await db.posterFiles.put({ path, blob, pending: false });
  return blob;
}

/** Uploads new pictures and removes replaced ones. Called by sync after library.json is saved. */
export async function syncPosters(cfg: SyncConfig): Promise<void> {
  const pending = await db.posterFiles.filter((c) => c.pending).toArray();
  for (const c of pending) {
    await putBlob(cfg, c.path, c.blob, 'Add poster');
    await db.posterFiles.update(c.path, { pending: false });
  }
  const queue = (await getMeta<string[]>(DELETE_KEY)) ?? [];
  for (const path of queue) {
    await deletePath(cfg, path, 'Remove poster');
    const rest = ((await getMeta<string[]>(DELETE_KEY)) ?? []).filter((p) => p !== path);
    await setMeta(DELETE_KEY, rest);
  }
}
