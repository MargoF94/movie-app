// "Add to Movie Log": a bookmark that opens Movie Log's Add page for the movie page being looked at
// on TMDB (or IMDb, Letterboxd, Wikipedia). The bookmark sends only that page's address and title.
// The Add page looks the link up and shows the movie; adding always takes a tap there, because any
// site could open the same address.

/** Movie Log's own address, without the route: https://<user>.github.io/movie-app/ */
export function appAddress(loc: Pick<Location, 'origin' | 'pathname'> = location): string {
  return loc.origin + loc.pathname;
}

/**
 * The bookmark's address: one line of JavaScript with no spaces to lose and no "%" (browsers
 * percent-decode a javascript: address before running it). It opens Movie Log in a new tab, or in
 * the same tab when the browser blocks new ones.
 */
export function bookmarkletCode(app: string): string {
  const open = JSON.stringify(`${app}#/add?url=`);
  return (
    'javascript:(function(a,w){' +
    `a=${open}+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title);` +
    "w=window.open(a,'_blank');if(!w)location.href=a;})();"
  );
}

/** The link the bookmark sent, if it's a web address of sensible length. */
export function clipLink(raw: string | null | undefined): string | undefined {
  const s = (raw ?? '').trim();
  if (!s || s.length > 2000) return undefined;
  try {
    const url = new URL(s);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Invisible direction marks (Letterboxd starts its titles with one). */
const MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
/** A site's name after the title: " - IMDb", " - Wikipedia". */
const SITE = /\s+[-–—|•·]\s*(?:the movie database(?:\s*\(tmdb\))?|tmdb|imdb|letterboxd|wikipedia)\s*$/i;

/**
 * A page's title, as a title search: "Spirited Away (2001) — The Movie Database (TMDB)" →
 * "Spirited Away (2001)". Cuts at what sites put after the title (" — ", " | ", " • ", " ⭐",
 * "directed by"), never at a plain or en dash, which titles use ("Mission: Impossible – Fallout").
 */
export function titleFromPage(raw: string | null | undefined): string {
  let s = (raw ?? '').replace(MARKS, '').replace(/\s+/g, ' ').trim().slice(0, 300);
  s = s.split(/\s+(?:—|\||•|⭐)\s*/)[0];
  s = s.replace(/\s+directed by\s.*$/i, '');
  s = s.replace(SITE, '');
  return s.trim();
}

/** A page on TMDB (asked once its address isn't a movie's or a TV show's: a person, a list…). */
export const isTmdbPage = (url: string) => {
  try {
    return /(^|\.)themoviedb\.org$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
};
