// Minimal GitHub REST client for the private data repo: library.json and posters.
// The token is sent only to api.github.com.

export interface SyncConfig {
  owner: string;
  repo: string;
  token: string;
}

export const DATA_PATH = 'library.json';

/** A failed request, with a message in plain words. `transient`: worth trying again later by itself. */
export class GitHubError extends Error {
  constructor(
    message: string,
    public status: number,
    public transient = false,
  ) {
    super(message);
  }
}

export const NO_CONNECTION = 'Couldn’t reach GitHub. Your changes are saved on this device and sync when the connection is back.';

async function request(cfg: SyncConfig, path: string, init: RequestInit = {}, accept = 'application/vnd.github+json') {
  try {
    return await fetch(`https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: accept,
        Authorization: `Bearer ${cfg.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    // The request never got an answer: offline, or the connection dropped.
    throw new GitHubError(NO_CONNECTION, 0, true);
  }
}

/** Throws the error for a failed request; `messages` replaces the usual ones by status. */
async function fail(res: Response, context: string, messages: Record<number, string> = {}): Promise<never> {
  let detail = '';
  try {
    detail = (await res.json()).message ?? '';
  } catch {
    /* ignore */
  }
  const limited = (res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0';
  if (limited || res.status === 429) {
    throw new GitHubError('GitHub asked the app to slow down. It tries again in a few minutes by itself.', res.status, true);
  }
  if (res.status >= 500) {
    throw new GitHubError(
      'GitHub is having trouble right now. Your changes are saved on this device; the app tries again by itself.',
      res.status,
      true,
    );
  }
  messages = {
    401: 'GitHub didn’t accept the token. It may be mistyped or expired: create a new one and paste it in Settings → Sync.',
    403: 'The token isn’t allowed to do this. In GitHub, give it “Contents: Read and write” for your data repository.',
    404: 'GitHub can’t find the data repository. Check the user name and repository name in Settings → Sync, and that the token includes this repository.',
    ...messages,
  };
  throw new GitHubError(messages[res.status] ?? `${context} didn’t work (GitHub said: ${detail || res.status}).`, res.status);
}

export interface RepoInfo {
  private: boolean;
  fullName: string;
}

export async function checkRepo(cfg: SyncConfig): Promise<RepoInfo> {
  const res = await request(cfg, '');
  if (!res.ok) await fail(res, 'Checking the repository');
  const data = await res.json();
  if (data.permissions && !data.permissions.push) {
    throw new GitHubError(
      'The token can read the repository but not save to it. In GitHub, give it “Contents: Read and write”.',
      403,
    );
  }
  return { private: !!data.private, fullName: data.full_name };
}

export interface RemoteFile {
  text: string;
  sha: string;
}

/** Downloads library.json; null if it doesn't exist yet (a new, empty data repo). */
export async function getFile(cfg: SyncConfig): Promise<RemoteFile | null> {
  const res = await request(cfg, `/contents/${DATA_PATH}`);
  if (res.status === 404) {
    // 404 means either "no file yet" or "no access"; tell them apart.
    await checkRepo(cfg);
    return null;
  }
  if (!res.ok) await fail(res, 'Downloading the library');
  const meta = await res.json();
  if (meta.encoding === 'base64' && meta.content) {
    return { text: decodeBase64(meta.content), sha: meta.sha };
  }
  // Files over 1 MB come without their content inline: fetch the raw bytes.
  const raw = await request(cfg, `/contents/${DATA_PATH}`, {}, 'application/vnd.github.raw+json');
  if (!raw.ok) await fail(raw, 'Downloading the library');
  return { text: await raw.text(), sha: meta.sha };
}

/** Writes library.json. Throws GitHubError 409 when another device saved first. */
export async function putFile(cfg: SyncConfig, text: string, sha: string | undefined, message: string): Promise<void> {
  const res = await request(cfg, `/contents/${DATA_PATH}`, {
    method: 'PUT',
    body: JSON.stringify({ message, content: encodeBase64(text), ...(sha ? { sha } : {}) }),
  });
  // 409: the file changed since it was downloaded. 422 without a sha: another device created it meanwhile.
  if (res.status === 409 || (res.status === 422 && !sha)) {
    throw new GitHubError('The library changed on another device while saving.', 409);
  }
  if (!res.ok) await fail(res, 'Uploading the library');
}

/** Downloads any file in the data repo; null if it doesn't exist. */
export async function getBlob(cfg: SyncConfig, path: string): Promise<Blob | null> {
  const res = await request(cfg, `/contents/${encodePath(path)}`, {}, 'application/vnd.github.raw+json');
  if (res.status === 404) return null;
  if (!res.ok) await fail(res, 'Downloading a picture');
  return res.blob();
}

/** Creates a file from bytes. A file already there (uploaded earlier) is left as it is. */
export async function putBlob(cfg: SyncConfig, path: string, blob: Blob, message: string): Promise<void> {
  const res = await request(cfg, `/contents/${encodePath(path)}`, {
    method: 'PUT',
    body: JSON.stringify({ message, content: bytesToBase64(new Uint8Array(await blob.arrayBuffer())) }),
  });
  if (!res.ok && res.status !== 422) await fail(res, 'Uploading a picture');
}

export async function deletePath(cfg: SyncConfig, path: string, message: string): Promise<void> {
  // Only the sha is needed: ask for the object without its content.
  const meta = await request(cfg, `/contents/${encodePath(path)}`, {}, 'application/vnd.github.object+json');
  if (meta.status === 404) return;
  if (!meta.ok) await fail(meta, 'Removing a picture');
  const { sha } = await meta.json();
  const res = await request(cfg, `/contents/${encodePath(path)}`, { method: 'DELETE', body: JSON.stringify({ message, sha }) });
  if (!res.ok && res.status !== 404) await fail(res, 'Removing a picture');
}

/** Each path segment URL-encoded (file names may contain spaces or Japanese). */
function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

export function encodeBase64(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text));
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function decodeBase64(b64: string): string {
  const binary = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
