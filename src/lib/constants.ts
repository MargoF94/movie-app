import type { Place, Settings } from './types';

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

let regionNames: Intl.DisplayNames | undefined;

/** "JP" → "Japan" (the code itself if the browser doesn't know it). */
export function countryName(code: string): string {
  try {
    regionNames ??= new Intl.DisplayNames(['en'], { type: 'region' });
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}
