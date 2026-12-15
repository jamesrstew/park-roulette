/**
 * Seasonal labels for fact surfaces (park page, park sheet, spin card,
 * filters, guides). The rule: never hide a fact. A feature that runs by
 * the calendar shows when it is back ("back in June") while it rests, muted
 * and after the rest; in season it shows as always. Pure, browser-safe.
 *
 * Months are facts: when a thing is there (a trait's season, else its
 * kind's default), never draw (when we'd recommend it).
 */

import { type DrawTrait, type MonthSet, SLEDDING, SPLASH } from "./season";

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

/** The months a trait kind is there, when the trait doesn't say (else all year). */
const KIND_MONTHS: Readonly<Record<string, MonthSet>> = {
  splash_pad: SPLASH,
  sledding: SLEDDING,
};

/**
 * Park features (lib/features keys) that run by the calendar, and the
 * trait kind whose season narrows them. Shade stays a fact all year (the
 * trees stay). Restrooms stay out until we have per-park closing data.
 */
const SEASONAL_FEATURES: Readonly<Record<string, string>> = {
  splash_pad: "splash_pad",
};

/** A trait's months: its season, else its kind's; null when it's there all year. Draw never counts. */
export function traitMonths(t: DrawTrait): number[] | null {
  const m = t.season ?? [...(KIND_MONTHS[t.kind] ?? [])];
  return m.length && m.length < 12 ? [...m].sort((a, b) => a - b) : null;
}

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
  for (const [key, kind] of Object.entries(SEASONAL_FEATURES)) {
    const own = traits.filter((t) => t.kind === kind);
    if (!own.length) continue;
    const months = new Set(own.flatMap((t) => traitMonths(t) ?? []));
    if (months.size) out[key] = [...months].sort((a, b) => a - b);
  }
  return out;
}

/** What a fact surface shows for something seasonal. */
export type SeasonLabel = {
  /** "June to September" (evergreen pages) */
  months: string;
  /** False: show it muted, after the in-season ones. */
  inSeason: boolean;
  /** The month it's back (its next month), as a number. */
  back: number;
};

type Seasons = Readonly<Record<string, readonly number[]>>;

/** The next month in a set after this one (wrapping the year). */
const nextIn = (months: readonly number[], month: number) => {
  for (let i = 1; i <= 12; i++) {
    const m = ((month - 1 + i) % 12) + 1;
    if (months.includes(m)) return m;
  }
  return month;
};

function label(months: readonly number[] | null, month: number) {
  const words = months && monthsLabel(months);
  return words
    ? {
        months: words,
        inSeason: months.includes(month),
        back: nextIn(months, month),
      }
    : null;
}

/** A seasonal feature's months at a park (its own, else its kind's), or null for a year-round one. */
function featureMonths(key: string, seasons: Seasons = {}) {
  const kind = SEASONAL_FEATURES[key];
  if (!kind) return null;
  return seasons[key]?.length
    ? seasons[key]
    : traitMonths({ kind, season: undefined });
}

/**
 * A park feature's season this month, or null when it holds all year
 * (show it as always). `seasons` is the park's own (parkSeasons).
 */
export const featureSeasonLabel = (
  key: string,
  month: number,
  seasons?: Seasons,
): SeasonLabel | null => label(featureMonths(key, seasons), month);

/** A feature's months in words, whatever the month (evergreen pages), or null all year. */
export const featureMonthsLabel = (key: string, seasons?: Seasons) =>
  monthsLabel(featureMonths(key, seasons) ?? []);

/** A trait's season this month (a sledding hill), or null when it's there all year. */
export const traitSeasonLabel = (
  t: DrawTrait,
  month: number,
): SeasonLabel | null => label(traitMonths(t), month);

/** "back in June" while it rests, else null (show it as always). */
const backWords = (s: SeasonLabel | null) =>
  s && !s.inSeason ? `back in ${MONTHS[s.back - 1]}` : null;

/** A feature's words while it rests ("back in June"), else null. */
export const offSeason = (key: string, month: number, seasons?: Seasons) =>
  backWords(featureSeasonLabel(key, month, seasons));

/** Feature keys with the resting ones moved last, otherwise in order. */
export function seasonSort(
  keys: readonly string[],
  month: number,
  seasons?: Seasons,
): string[] {
  const off = (k: string) => !!offSeason(k, month, seasons);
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

/** What a resting feature's filter line calls the lot. */
const PLURALS: Readonly<Record<string, string>> = {
  splash_pad: "Splash pads",
};

/**
 * Under a picked filter: "Splash pads rest till May", from the soonest
 * month any of these parks' (resting) ones is back. Null while any is
 * running, or with none.
 */
export function restingLine(
  key: string,
  month: number,
  parks: readonly { seasons?: Seasons }[],
): string | null {
  const labels = parks.map((p) => featureSeasonLabel(key, month, p.seasons));
  if (!labels.length || labels.some((s) => !s || s.inSeason)) return null;
  const ahead = (m: number) => (m - month + 12) % 12;
  const soonest = labels
    .map((s) => s!.back)
    .sort((a, b) => ahead(a) - ahead(b))[0];
  return `${PLURALS[key] ?? "They"} rest till ${MONTHS[soonest - 1]}`;
}

/** Trait kinds a park page shows as a sticker of their own (not a features key). */
const TRAIT_STICKERS: Readonly<Record<string, string>> = {
  sledding: "Sledding hill",
};

/**
 * A park's seasonal trait stickers (a sledding hill): its label, and
 * "back in December" while it rests. One per kind.
 */
export function traitStickers(
  traits: readonly DrawTrait[] = [],
  month: number,
): { kind: string; label: string; off: string | null }[] {
  const out: { kind: string; label: string; off: string | null }[] = [];
  for (const t of traits) {
    const name = TRAIT_STICKERS[t.kind];
    if (!name || out.some((x) => x.kind === t.kind)) continue;
    out.push({
      kind: t.kind,
      label: name,
      off: backWords(traitSeasonLabel(t, month)),
    });
  }
  return out;
}
