/**
 * Seasonal labels for fact surfaces (park page, park sheet, spin card,
 * filters, guides). The rule: never hide a fact. A feature that runs by
 * the calendar shows its months; out of season it shows muted, and in
 * season it sorts first. Pure, and safe in the browser.
 *
 * A feature's months are its park's own trait months (a splash pad's
 * sourced season, see parkSeasons), else the feature's default here.
 */

import { type DrawTrait, isDraw, type MonthSet, SPLASH } from "./season";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * Months as words, in runs: "June to September", "December to March",
 * "July", "May and July to September". Null for every month or none
 * (nothing seasonal to say).
 */
export function monthsLabel(months: Iterable<number>): string | null {
  const on = new Set([...months].filter((m) => m >= 1 && m <= 12));
  if (on.size === 0 || on.size === 12) return null;
  // Start each run at a month whose month before is off, so a run that
  // wraps the new year (December to March) stays whole.
  const runs: [number, number][] = [];
  for (let m = 1; m <= 12; m++) {
    if (!on.has(m) || on.has(((m + 10) % 12) + 1)) continue;
    let end = m;
    while (on.has((end % 12) + 1)) end = (end % 12) + 1;
    runs.push([m, end]);
  }
  const words = runs.map(([a, b]) =>
    a === b ? MONTHS[a - 1] : `${MONTHS[a - 1]} to ${MONTHS[b - 1]}`,
  );
  return words.length <= 2
    ? words.join(" and ")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/**
 * Park features (lib/features keys) that run by the calendar: the trait
 * kind that can narrow their months, and their default months. Shade and
 * restrooms are facts all year (the trees stay, and not every restroom
 * closes), so they aren't here.
 */
const SEASONAL_FEATURES: Readonly<
  Record<string, { kind: string; months: MonthSet }>
> = {
  splash_pad: { kind: "splash_pad", months: SPLASH },
};

export const isSeasonalFeature = (key: string) => key in SEASONAL_FEATURES;

/** A trait's months: those it's worth the trip (isDraw). */
export const traitMonths = (t: DrawTrait): number[] =>
  [...Array(12)].map((_, i) => i + 1).filter((m) => isDraw(t, m));

/**
 * A park's own months for its seasonal features, from its traits
 * (data/park-profiles.json): { splash_pad: [6, 7, 8, 9] } for Stryker.
 * Several traits of a kind add up. Built on the server and carried to
 * the browser with the park.
 */
export function parkSeasons(
  traits: readonly DrawTrait[] = [],
): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [key, { kind }] of Object.entries(SEASONAL_FEATURES)) {
    const own = traits.filter((t) => t.kind === kind);
    if (!own.length) continue;
    const months = new Set(own.flatMap(traitMonths));
    out[key] = [...months].sort((a, b) => a - b);
  }
  return out;
}

/** What a fact surface shows next to a seasonal feature. */
export type SeasonLabel = {
  /** "June to September" */
  months: string;
  /** False: show it muted, after the in-season ones. */
  inSeason: boolean;
};

type Seasons = Readonly<Record<string, readonly number[]>>;

/** A seasonal feature's months at a park (its own, else the default), or null for a year-round one. */
function featureMonths(key: string, seasons: Seasons = {}) {
  const f = SEASONAL_FEATURES[key];
  if (!f) return null;
  return seasons[key]?.length ? seasons[key] : [...f.months];
}

/**
 * A park feature's season this month, or null when it holds all year
 * (show it as always). `seasons` is the park's own (parkSeasons).
 */
export function featureSeasonLabel(
  key: string,
  month: number,
  seasons?: Seasons,
): SeasonLabel | null {
  const months = featureMonths(key, seasons);
  const words = months && monthsLabel(months);
  return words ? { months: words, inSeason: months.includes(month) } : null;
}

/** A feature's months in words, whatever the month (evergreen pages), or null all year. */
export const featureMonthsLabel = (key: string, seasons?: Seasons) =>
  monthsLabel(featureMonths(key, seasons) ?? []);

/** A trait's season this month (a sledding hill, a river beach), or null all year. */
export function traitSeasonLabel(
  t: DrawTrait,
  month: number,
): SeasonLabel | null {
  const months = traitMonths(t);
  const words = monthsLabel(months);
  return words ? { months: words, inSeason: months.includes(month) } : null;
}

/** Feature keys with the out-of-season ones moved last, otherwise in order. */
export function seasonSort(
  keys: readonly string[],
  month: number,
  seasons?: Seasons,
): string[] {
  const off = (k: string) =>
    featureSeasonLabel(k, month, seasons)?.inSeason === false;
  return [...keys.filter((k) => !off(k)), ...keys.filter(off)];
}

/**
 * The months a seasonal feature runs at these parks, said once when they
 * all agree ("May to September"), else null (say each park's own).
 * Evergreen: for cached guide pages.
 */
export function sharedMonths(
  key: string,
  parks: readonly { seasons?: Seasons }[],
): string | null {
  const labels = new Set(parks.map((p) => featureMonthsLabel(key, p.seasons)));
  return labels.size === 1 ? [...labels][0] : null;
}

/** A feature's months while it's out of season ("June to September"), else null (show it as always). */
export function offSeason(
  key: string,
  month: number,
  seasons?: Seasons,
): string | null {
  const s = featureSeasonLabel(key, month, seasons);
  return s && !s.inSeason ? s.months : null;
}
