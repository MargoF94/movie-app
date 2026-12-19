// TMDB (api.themoviedb.org/3), called straight from the browser with my own key from Settings.
// Searching and details come in the next build step; this part checks the key.

export const TMDB_API = 'https://api.themoviedb.org/3';

/** TMDB's required notice (their FAQ and API terms), shown with their logo in Settings. */
export const TMDB_NOTICE = 'This product uses the TMDB API but is not endorsed or certified by TMDB.';

/**
 * TMDB offers two kinds of key: the long "API Read Access Token" (sent as a Bearer token, which
 * this app prefers) and the shorter v3 "API Key" (32 letters and digits, sent in the address).
 */
export function isV3Key(key: string): boolean {
  return /^[0-9a-f]{32}$/i.test(key.trim());
}

/** Calls a TMDB endpoint with the key; `path` like "/search/movie?query=…". */
export function tmdbFetch(key: string, path: string, init: RequestInit = {}): Promise<Response> {
  const k = key.trim();
  const url = new URL(TMDB_API + path);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (isV3Key(k)) url.searchParams.set('api_key', k);
  else headers.Authorization = `Bearer ${k}`;
  return fetch(url, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } });
}

export type KeyCheck = { ok: true } | { ok: false; message: string };

/** Whether TMDB accepts the key, in plain words. */
export async function checkTmdbKey(key: string): Promise<KeyCheck> {
  if (!key.trim()) return { ok: false, message: 'Paste your TMDB key first.' };
  let res: Response;
  try {
    res = await tmdbFetch(key, '/configuration');
  } catch {
    return { ok: false, message: 'Couldn’t reach TMDB. Check the connection and try again.' };
  }
  if (res.ok) return { ok: true };
  if (res.status === 401) {
    return {
      ok: false,
      message: 'TMDB didn’t accept this key. Copy the “API Read Access Token” from TMDB’s API settings again and paste it whole.',
    };
  }
  if (res.status === 429) return { ok: false, message: 'TMDB is busy. Try again in a minute.' };
  return { ok: false, message: `TMDB answered with a problem (${res.status}). Try again later.` };
}
