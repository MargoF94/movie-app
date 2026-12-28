import { describe, expect, it, vi } from 'vitest';
import { appAddress, bookmarkletCode, clipLink, isTmdbPage, titleFromPage } from '../src/lib/bookmarklet';

const APP = 'https://example.github.io/movie-app/';

/** Runs the bookmark as a browser would on a page, with what it can reach replaced. */
function run(code: string, page: { href: string; title: string }, opened: object | null = {}) {
  const location = { href: page.href };
  const open = vi.fn(() => opened);
  // A javascript: address is percent-decoded, then run.
  const source = decodeURIComponent(code.slice('javascript:'.length));
  new Function('location', 'document', 'window', source)(location, { title: page.title }, { open });
  return { open, location };
}

describe('the bookmark', () => {
  it('is one line of JavaScript, with nothing a browser would change', () => {
    const code = bookmarkletCode(APP);
    expect(code.startsWith('javascript:')).toBe(true);
    expect(code).not.toMatch(/[\s%]/);
    expect(code).toContain(APP);
  });

  it('opens Movie Log’s Add page with the page’s address and title, in a new tab', () => {
    const page = { href: 'https://www.themoviedb.org/movie/900001-orbit-station?language=en-US', title: 'Orbit Station (2019) — The Movie Database (TMDB)' };
    const { open, location } = run(bookmarkletCode(APP), page);
    const [address, target] = open.mock.calls[0] as unknown as [string, string];
    expect(target).toBe('_blank');
    const url = new URL(address);
    expect(url.origin + url.pathname).toBe(APP);
    const query = new URLSearchParams(url.hash.slice('#/add?'.length));
    expect(url.hash.startsWith('#/add?')).toBe(true);
    expect(query.get('url')).toBe(page.href);
    expect(query.get('title')).toBe(page.title);
    expect(location.href).toBe(page.href);
  });

  it('opens it in the same tab when new ones are blocked', () => {
    const { location } = run(bookmarkletCode(APP), { href: 'https://www.imdb.com/title/tt9000001/', title: 'Orbit Station (2019) - IMDb' }, null);
    expect(location.href.startsWith(`${APP}#/add?url=`)).toBe(true);
  });

  it('is made from the app’s own address', () => {
    expect(appAddress({ origin: 'https://example.github.io', pathname: '/movie-app/' })).toBe(APP);
  });
});

describe('what the bookmark sends', () => {
  it('takes only web addresses of sensible length', () => {
    expect(clipLink(' https://www.themoviedb.org/movie/129 ')).toBe('https://www.themoviedb.org/movie/129');
    expect(clipLink('javascript:alert(1)')).toBeUndefined();
    expect(clipLink('data:text/html,hi')).toBeUndefined();
    expect(clipLink('not a link')).toBeUndefined();
    expect(clipLink(`https://example.com/${'a'.repeat(2000)}`)).toBeUndefined();
    expect(clipLink(null)).toBeUndefined();
  });

  it('turns a page’s title into a title search', () => {
    expect(titleFromPage('Orbit Station (2019) — The Movie Database (TMDB)')).toBe('Orbit Station (2019)');
    expect(titleFromPage('Orbit Station (2019) - IMDb')).toBe('Orbit Station (2019)');
    expect(titleFromPage('Orbit Station (2019) ⭐ 7.1 | Drama, Sci-Fi')).toBe('Orbit Station (2019)');
    expect(titleFromPage('\u200eOrbit Station (2019) directed by Mira Kalnins • Reviews, film + cast • Letterboxd')).toBe('Orbit Station (2019)');
    expect(titleFromPage('Orbit Station - Wikipedia')).toBe('Orbit Station');
    // Dashes inside titles stay.
    expect(titleFromPage('Paper Lanterns – Part Two (2021) — The Movie Database (TMDB)')).toBe('Paper Lanterns – Part Two (2021)');
    expect(titleFromPage('Orbit - The Return (2024) - IMDb')).toBe('Orbit - The Return (2024)');
    expect(titleFromPage('千と千尋の神隠し (2001) — The Movie Database (TMDB)')).toBe('千と千尋の神隠し (2001)');
    expect(titleFromPage(null)).toBe('');
  });

  it('knows a TMDB page from other sites', () => {
    expect(isTmdbPage('https://www.themoviedb.org/person/900101-mira-kalnins')).toBe(true);
    expect(isTmdbPage('https://themoviedb.org/')).toBe(true);
    expect(isTmdbPage('https://themoviedb.org.example.com/movie/1')).toBe(false);
    expect(isTmdbPage('https://www.imdb.com/title/tt9000001/')).toBe(false);
  });
});
