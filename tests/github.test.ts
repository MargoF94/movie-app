import { afterEach, describe, expect, it, vi } from 'vitest';
import { GitHubError, NO_CONNECTION, decodeBase64, encodeBase64, getFile, putFile } from '../src/lib/github';

const cfg = { owner: 'someone', repo: 'movie-data', token: 'made-up-token' };

/** Answers fetch calls in order, keeping what was asked. */
function answer(...responses: (Response | Error)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = responses.shift();
    if (!r) throw new Error('unexpected request ' + url);
    if (r instanceof Error) throw r;
    return r;
  });
  return calls;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

afterEach(() => vi.unstubAllGlobals());

describe('base64', () => {
  it('handles English, Japanese and Russian text', () => {
    const text = 'Paper Lanterns / 夏の終わりの駅 / Последний трамвай до рассвета';
    expect(decodeBase64(encodeBase64(text))).toBe(text);
  });
});

describe('getFile', () => {
  it('reads library.json and its sha, sending the token only to api.github.com', async () => {
    const calls = answer(json(200, { encoding: 'base64', content: encodeBase64('{"a":1}'), sha: 'abc' }));
    expect(await getFile(cfg)).toEqual({ text: '{"a":1}', sha: 'abc' });
    expect(calls[0].url).toBe('https://api.github.com/repos/someone/movie-data/contents/library.json');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer made-up-token');
  });

  it('fetches files over 1 MB again as raw text', async () => {
    const calls = answer(json(200, { encoding: 'none', content: '', sha: 'big' }), new Response('{"big":true}', { status: 200 }));
    expect(await getFile(cfg)).toEqual({ text: '{"big":true}', sha: 'big' });
    expect((calls[1].init.headers as Record<string, string>).Accept).toBe('application/vnd.github.raw+json');
  });

  it('returns null for a new, empty data repo', async () => {
    answer(json(404, { message: 'Not Found' }), json(200, { private: true, full_name: 'someone/movie-data', permissions: { push: true } }));
    expect(await getFile(cfg)).toBeNull();
  });

  it('says in plain words when the repo can’t be found', async () => {
    answer(json(404, {}), json(404, {}));
    await expect(getFile(cfg)).rejects.toThrow('can’t find the data repository');
  });

  it('explains a rejected token', async () => {
    answer(json(401, { message: 'Bad credentials' }));
    await expect(getFile(cfg)).rejects.toThrow('didn’t accept the token');
  });

  it('marks connection trouble and GitHub being busy as worth retrying', async () => {
    answer(new TypeError('Failed to fetch'));
    await expect(getFile(cfg)).rejects.toMatchObject({ message: NO_CONNECTION, transient: true, status: 0 });
    answer(json(503, {}));
    await expect(getFile(cfg)).rejects.toMatchObject({ transient: true, status: 503 });
    answer(json(403, {}, { 'x-ratelimit-remaining': '0' }));
    await expect(getFile(cfg)).rejects.toMatchObject({ transient: true });
  });
});

describe('putFile', () => {
  it('sends the content and the sha', async () => {
    const calls = answer(json(200, { content: { sha: 'new' } }));
    await putFile(cfg, 'text', 'old', 'Update library');
    const body = JSON.parse(calls[0].init.body as string);
    expect(body).toEqual({ message: 'Update library', content: encodeBase64('text'), sha: 'old' });
    expect(calls[0].init.method).toBe('PUT');
  });

  it('reports another device saving first as a 409', async () => {
    answer(json(409, { message: 'sha mismatch' }));
    await expect(putFile(cfg, 'text', 'old', 'Update library')).rejects.toEqual(expect.objectContaining({ status: 409 }));
    answer(json(422, { message: 'sha wasn’t supplied' }));
    const e = await putFile(cfg, 'text', undefined, 'Create library').catch((x) => x);
    expect(e).toBeInstanceOf(GitHubError);
    expect(e.status).toBe(409);
  });
});
