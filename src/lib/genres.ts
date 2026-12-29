// Genres from Wikidata are many and fine-grained ("teen drama film", "isekai", "neo-noir"). They
// are tidied into a short, familiar list (like TMDB's and Letterboxd's), matched by their English
// name. Each genre gets a fixed id, so two devices adding the same genre never make two records.

export interface GenreDef {
  id: string;
  name: string;
  match: RegExp;
}

export const GENRES: GenreDef[] = [
  { id: 'g-action', name: 'Action', match: /\baction\b|martial arts|superhero|wuxia|kung fu|swashbuckler|chanbara/ },
  { id: 'g-adventure', name: 'Adventure', match: /adventure|swashbuckler/ },
  { id: 'g-animation', name: 'Animation', match: /animat|\banime\b|cartoon|stop[- ]motion/ },
  { id: 'g-comedy', name: 'Comedy', match: /comed|sitcom|satir|parod|mockumentar|farce/ },
  { id: 'g-crime', name: 'Crime', match: /crime|gangster|heist|noir|mafia|yakuza|detective|police procedural|caper/ },
  { id: 'g-documentary', name: 'Documentary', match: /documentar/ },
  { id: 'g-drama', name: 'Drama', match: /drama|coming[- ]of[- ]age|slice of life|soap opera|telenovela/ },
  { id: 'g-family', name: 'Family', match: /family|children|\bkids\b/ },
  { id: 'g-fantasy', name: 'Fantasy', match: /fantasy|supernatural|isekai|fairy ?tale|sword and sorcery/ },
  { id: 'g-history', name: 'History', match: /histor|biograph|biopic|\bperiod\b|jidaigeki/ },
  { id: 'g-horror', name: 'Horror', match: /horror|slasher|zombie|vampire|splatter|giallo/ },
  { id: 'g-music', name: 'Music', match: /musical|\bmusic\b|concert film|dance film/ },
  { id: 'g-mystery', name: 'Mystery', match: /mystery|whodunit/ },
  { id: 'g-romance', name: 'Romance', match: /romance|romantic|love story/ },
  { id: 'g-science-fiction', name: 'Science fiction', match: /science[- ]fiction|sci-fi|cyberpunk|dystopi|space opera|post-apocalyptic/ },
  { id: 'g-thriller', name: 'Thriller', match: /thriller|suspense/ },
  { id: 'g-war', name: 'War', match: /\bwar\b|anti-war/ },
  { id: 'g-western', name: 'Western', match: /\bwestern\b/ },
];

export const GENRE_BY_ID = new Map(GENRES.map((g) => [g.id, g]));

/** The tidy genres for a Wikidata genre's English name ("teen drama film" → Drama); often none. */
export function genresFromLabel(label: string): GenreDef[] {
  const text = label.toLowerCase();
  return GENRES.filter((g) => g.match.test(text));
}
