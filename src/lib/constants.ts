import type { Place, Settings, Status } from './types';

/** The statuses to choose from, in the order shown (each with an icon and a line saying what it means). */
export const STATUSES: { value: Exclude<Status, 'none'>; label: string; hint: string; icon: string }[] = [
  { value: 'want', label: 'Want to watch', hint: 'On your watchlist', icon: 'bookmark' },
  { value: 'watching', label: 'Currently watching', hint: 'Started, not finished yet', icon: 'play' },
  { value: 'watched', label: 'Watched', hint: 'Seen all the way through', icon: 'checkCircle' },
  { value: 'stopped', label: 'Didn’t finish', hint: 'Stopped part way, for good', icon: 'stop' },
];

export const STATUS_LABEL = {
  ...Object.fromEntries(STATUSES.map((s) => [s.value, s.label])),
  none: 'No status',
} as Record<Status, string>;

export const STATUS_ICON = {
  ...Object.fromEntries(STATUSES.map((s) => [s.value, s.icon])),
  none: 'film',
} as Record<Status, string>;

export const PLACES: { value: Place; label: string }[] = [
  { value: 'cinema', label: 'Cinema' },
  { value: 'streaming', label: 'Streaming' },
  { value: 'tv', label: 'TV' },
  { value: 'disc', label: 'Disc' },
  { value: 'download', label: 'Download' },
  { value: 'other', label: 'Other' },
];

export const PLACE_LABEL = Object.fromEntries(PLACES.map((p) => [p.value, p.label])) as Record<Place, string>;

export const WEEK_STARTS: { value: 0 | 1 | 6; label: string }[] = [
  { value: 1, label: 'Monday' },
  { value: 0, label: 'Sunday' },
  { value: 6, label: 'Saturday' },
];

export function defaultSettings(now: string): Settings {
  return { id: 'settings', createdAt: now, updatedAt: now, theme: 'system', place: 'streaming', weekStart: 1 };
}

/** ISO 3166-1 alpha-2 codes; names come from the browser (Intl.DisplayNames). */
export const COUNTRY_CODES = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO ' +
  'JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR ' +
  'MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO ' +
  'RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV ' +
  'TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

/** Countries that no longer exist (their codes are kept for old movies), and clearer names for a few. */
const COUNTRY_NAME: Record<string, string> = {
  SU: 'Soviet Union',
  DD: 'East Germany',
  YU: 'Yugoslavia',
  CS: 'Czechoslovakia',
  HK: 'Hong Kong',
  MO: 'Macao',
  PS: 'Palestine',
  MM: 'Myanmar',
};

let regionNames: Intl.DisplayNames | undefined;
let languageNames: Intl.DisplayNames | undefined;

/** "JP" → "Japan" (the code itself if the browser doesn't know it). */
export function countryName(code: string): string {
  const own = COUNTRY_NAME[code];
  if (own) return own;
  try {
    regionNames ??= new Intl.DisplayNames(['en'], { type: 'region' });
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

/** "ja" → "Japanese" (the code itself if the browser doesn't know it). */
export function languageName(code: string): string {
  try {
    languageNames ??= new Intl.DisplayNames(['en'], { type: 'language' });
    return languageNames.of(code) ?? code;
  } catch {
    return code;
  }
}

const nameKey = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+language$/, '')
    .replace(/^the\s+/, '')
    .trim();

/** Other English names for countries, as Wikidata writes them. */
const COUNTRY_ALIASES: Record<string, string> = {
  "people's republic of china": 'CN',
  'republic of china': 'TW',
  'united states of america': 'US',
  'kingdom of the netherlands': 'NL',
  'kingdom of denmark': 'DK',
  'czech republic': 'CZ',
  turkey: 'TR',
  'ivory coast': 'CI',
  'east timor': 'TL',
  'state of palestine': 'PS',
  'soviet union': 'SU',
  'union of soviet socialist republics': 'SU',
  'russian soviet federative socialist republic': 'RU',
  'russian empire': 'RU',
  'ukrainian soviet socialist republic': 'UA',
  'georgian soviet socialist republic': 'GE',
  'west germany': 'DE',
  'federal republic of germany': 'DE',
  'east germany': 'DD',
  'german democratic republic': 'DD',
  'nazi germany': 'DE',
  'weimar republic': 'DE',
  'german reich': 'DE',
  yugoslavia: 'YU',
  'socialist federal republic of yugoslavia': 'YU',
  'kingdom of yugoslavia': 'YU',
  'federal republic of yugoslavia': 'YU',
  czechoslovakia: 'CS',
  'british hong kong': 'HK',
  'portuguese macau': 'MO',
  macau: 'MO',
};

let countryIndex: Map<string, string> | undefined;

/** "Japan" → "JP", "People's Republic of China" → "CN"; undefined when it isn't a country the app knows. */
export function countryCode(name: string): string | undefined {
  if (!countryIndex) {
    countryIndex = new Map();
    for (const code of COUNTRY_CODES) countryIndex.set(nameKey(countryName(code)), code);
    // The browser's own names too, where ours differ ("Hong Kong SAR China").
    for (const code of Object.keys(COUNTRY_NAME)) {
      try {
        const other = new Intl.DisplayNames(['en'], { type: 'region' }).of(code);
        if (other && !COUNTRY_NAME[other] && COUNTRY_CODES.includes(code)) countryIndex.set(nameKey(other), code);
      } catch {
        /* older browsers */
      }
    }
    for (const [alias, code] of Object.entries(COUNTRY_ALIASES)) countryIndex.set(alias, code);
  }
  return countryIndex.get(nameKey(name));
}

/** Other English names for languages, as Wikidata writes them. */
const LANGUAGE_ALIASES: Record<string, string> = {
  'mandarin chinese': 'zh',
  mandarin: 'zh',
  'standard chinese': 'zh',
  'standard mandarin': 'zh',
  'american english': 'en',
  'british english': 'en',
  'australian english': 'en',
  'brazilian portuguese': 'pt',
  'european portuguese': 'pt',
  'standard german': 'de',
  'modern greek': 'el',
  'modern hebrew': 'he',
  'standard arabic': 'ar',
  'modern standard arabic': 'ar',
  'egyptian arabic': 'ar',
  cantonese: 'yue',
  'yue chinese': 'yue',
  filipino: 'fil',
  tagalog: 'fil',
  'norwegian bokmal': 'nb',
  'serbo-croatian': 'sh',
  hindustani: 'hi',
  'mexican spanish': 'es',
  'latin american spanish': 'es',
  'quebec french': 'fr',
  'canadian french': 'fr',
};

let languageIndex: Map<string, string> | undefined;

/** "Japanese" → "ja"; undefined when the app doesn't know the language. */
export function languageCode(name: string): string | undefined {
  if (!languageIndex) {
    languageIndex = new Map();
    try {
      const names = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
      for (let a = 97; a < 123; a++) {
        for (let b = 97; b < 123; b++) {
          const code = String.fromCharCode(a, b);
          // Skip old codes the browser still knows ("iw" for Hebrew, "ji" for Yiddish).
          if (Intl.getCanonicalLocales(code)[0] !== code) continue;
          const n = names.of(code);
          if (n && !languageIndex.has(nameKey(n))) languageIndex.set(nameKey(n), code);
        }
      }
    } catch {
      /* older browsers: aliases only */
    }
    for (const [alias, code] of Object.entries(LANGUAGE_ALIASES)) languageIndex.set(alias, code);
  }
  return languageIndex.get(nameKey(name));
}

let languageList: string[] | undefined;

/** Every two-letter language code the browser can name (plus Cantonese and Filipino), by name. */
export function allLanguageCodes(): string[] {
  if (!languageList) {
    const codes = new Set<string>(['yue', 'fil']);
    try {
      const names = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
      for (let a = 97; a < 123; a++) {
        for (let b = 97; b < 123; b++) {
          const code = String.fromCharCode(a, b);
          if (Intl.getCanonicalLocales(code)[0] === code && names.of(code) && code !== 'tl') codes.add(code);
        }
      }
    } catch {
      ['en', 'ja', 'ru', 'fr', 'de', 'es', 'it', 'ko', 'zh'].forEach((c) => codes.add(c));
    }
    languageList = [...codes].sort((a, b) => languageName(a).localeCompare(languageName(b)));
  }
  return languageList;
}
