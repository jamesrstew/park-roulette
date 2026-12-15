/**
 * The season model: every named month set, defined once, and the tests
 * that read them. Months are 1 to 12. Pure.
 *
 * Facts about a park stay true all year (lib/park-profiles inSeason);
 * isDraw is the stricter test for what we recommend: worth selling in
 * the outing's month.
 */

import { pacific } from "./news/time";

export type MonthSet = ReadonlySet<number>;

const span = (from: number, to: number): MonthSet => {
  const out: number[] = [];
  for (let m = from; ; m = (m % 12) + 1) {
    out.push(m);
    if (m === to) break;
  }
  return new Set(out);
};

/** Every month. */
export const ALL_YEAR = span(1, 12);

/** Cold months: short outings, warm cups, no shade draw (November to March). */
export const COLD = span(11, 3);

/** Warm months: ice cream, patios, a splash pad or shade worth a mention (May to September). */
export const WARM = span(5, 9);

/** Park restrooms are open (April to October); many close for the winter. */
export const RESTROOMS = span(4, 10);

/**
 * Splash pads run (May to September): the kind's default, and the social
 * checker's. The widest real season: Alpenglow "will re-open early May"
 * (BPRD). A park's own trait season narrows it (Stryker runs June to
 * September, per ccprd.org; Sahalee's season is unverified).
 */
export const SPLASH = span(5, 9);

/**
 * Splash pads run, as the catalog's seasonal_defaults says ("off from
 * October to May"): June to September. The Wheel Pick's hot-week nudge
 * reads this one. It differs from SPLASH because the catalog matches the
 * shortest season we know (Stryker's) and SPLASH the longest
 * (Alpenglow's); step 1b decides whether the nudge reads park seasons.
 */
export const SPLASH_CATALOG = span(6, 9);

/** Sledding season, as our sledding traits have it (December to March). */
export const SLEDDING = span(12, 3);

/** River beaches and wading spots (June to September), as their traits' draws. */
export const WADING = span(6, 9);

/** Fishing ponds and canals run (April to October), as their traits' draws. */
export const FISHING = span(4, 10);

// --- Media seasons ----------------------------------------------------------------

/**
 * When a photo or a B-roll clip looks right: "any" (or no tag), "summer"
 * (full green, a running splash pad: WARM, May to September), "winter"
 * (snow on the ground: COLD, November to March), or its own months
 * ([12, 1] in a manifest; "12,1" as stored text).
 */
export const MEDIA_SEASONS = {
  any: ALL_YEAR,
  summer: WARM,
  winter: COLD,
} as const;
export type MediaSeasonName = keyof typeof MEDIA_SEASONS;

/** A tag's months: null or "any" is all year; anything unreadable, none. */
export function mediaMonths(tag: unknown): MonthSet {
  if (tag == null || tag === "") return ALL_YEAR;
  if (typeof tag === "string" && tag in MEDIA_SEASONS)
    return MEDIA_SEASONS[tag as MediaSeasonName];
  const list =
    typeof tag === "string"
      ? tag.split(",").map((x) => Number(x.trim()))
      : Array.isArray(tag)
        ? tag.map(Number)
        : [];
  const ok = list.filter((m) => Number.isInteger(m) && m >= 1 && m <= 12);
  return ok.length && ok.length === list.length ? new Set(ok) : new Set();
}

/** Does a tag look right in every one of these months? */
export const mediaInSeason = (tag: unknown, months: readonly number[]) =>
  months.every((m) => mediaMonths(tag).has(m));

/** An evergreen tag: no tag, or "any". */
export const mediaEvergreen = (tag: unknown) =>
  tag == null || tag === "" || tag === "any";

/** A tag as social_photo_checks.season stores it (null: any), or undefined if unreadable. */
export function mediaSeasonText(
  tag: MediaSeasonName | readonly number[] | null | undefined,
): string | null | undefined {
  if (tag == null || tag === "any") return null;
  if (typeof tag === "string") return tag in MEDIA_SEASONS ? tag : undefined;
  return mediaMonths(tag).size ? [...new Set(tag)].join(",") : undefined;
}

// --- Greetings ------------------------------------------------------------------

/**
 * Greeting seasons, by the calendar: March is "spring" in a hello even
 * though it's still COLD for what we recommend.
 */
export type GreetingSeason = "winter" | "spring" | "summer" | "fall";

export const GREETING_SEASONS: Readonly<Record<GreetingSeason, MonthSet>> = {
  winter: span(12, 2),
  spring: span(3, 5),
  summer: span(6, 8),
  fall: span(9, 11),
};

export function greetingSeason(month: number): GreetingSeason {
  for (const [k, v] of Object.entries(GREETING_SEASONS))
    if (v.has(month)) return k as GreetingSeason;
  throw new Error(`No such month: ${month}`);
}

// --- Day windows ---------------------------------------------------------------

/** Month-days ("11-25"), inclusive; a `to` before `from` wraps the new year. */
export type DayWindow = { readonly from: string; readonly to: string };

/** The holiday guide's season: November 1 to New Year's Day. */
export const HOLIDAY_GUIDE: DayWindow = { from: "11-01", to: "01-01" };

/** Holiday songs on reels: November 25 to December 31. */
export const HOLIDAY_MUSIC: DayWindow = { from: "11-25", to: "12-31" };

/** Is a day (YYYY-MM-DD) inside a window? */
export function inWindow(day: string, w: DayWindow): boolean {
  const md = day.slice(5, 10);
  return w.from <= w.to
    ? md >= w.from && md <= w.to
    : md >= w.from || md <= w.to;
}

// --- Which month -----------------------------------------------------------------

/** A day's month ("2027-03-04" is 3). */
export const monthOf = (day: string) => Number(day.slice(5, 7));

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The months a weekend recommendation is for: those of the weekend's
 * days still ahead, not of the send day. A Thursday, September 30 issue
 * recommends for October; a weekend of Saturday, October 30 and Sunday,
 * October 31 is October; Saturday, July 31 and Sunday, August 1 is both.
 * A Saturday send covers Saturday and Sunday; a Sunday send only Sunday.
 * Takes a Pacific day (YYYY-MM-DD) or an instant (read in Pacific time).
 */
export function outingMonths(when: string | Date): number[] {
  const day = typeof when === "string" ? when : pacific(when).date;
  const d = new Date(`${day}T12:00:00Z`);
  if (
    !DAY.test(day) ||
    Number.isNaN(d.getTime()) ||
    d.toISOString().slice(0, 10) !== day
  )
    throw new Error(`Not a day (YYYY-MM-DD): "${day}"`);
  const dow = d.getUTCDay();
  const ahead = dow === 0 ? [0] : [6 - dow, 7 - dow];
  const months = ahead.map((n) => {
    const x = new Date(d);
    x.setUTCDate(x.getUTCDate() + n);
    return x.getUTCMonth() + 1;
  });
  return [...new Set(months)];
}

// --- Draws -------------------------------------------------------------------------

/** What isDraw reads from a trait (park-profiles Trait has it all). */
export type DrawTrait = {
  kind: string;
  season?: readonly number[];
  draw?: readonly number[] | "all";
};

/** The only kinds whose draw is the same at every park. */
const KIND_DRAW: Readonly<Record<string, MonthSet>> = {
  splash_pad: SPLASH,
  sledding: SLEDDING,
};

/** The months a trait is worth selling, before its own season. */
export function drawMonths(t: Pick<DrawTrait, "kind" | "draw">): MonthSet {
  if (t.draw === "all") return ALL_YEAR;
  if (t.draw) return new Set(t.draw);
  return KIND_DRAW[t.kind] ?? ALL_YEAR;
}

/**
 * Is a trait worth recommending this month? It must be there (its
 * season) and worth the trip (its draw, else its kind's). For posts,
 * reels, the email and the Friday text only: park pages keep inSeason.
 */
export function isDraw(t: DrawTrait, month: number): boolean {
  if (t.season && !t.season.includes(month)) return false;
  return drawMonths(t).has(month);
}

// --- Season draws on recommending surfaces (step 1b) --------------------------

/**
 * The months a recommendation must hold in while season draws are on
 * (/admin; news_settings.season_draws_on), or undefined while they're off.
 * Every surface that takes it does exactly what it did before when it's
 * undefined.
 */
export type Draws = readonly number[] | undefined;

/** Every month of the year, as Draws: an evergreen card's test. */
export const EVERGREEN: readonly number[] = [...ALL_YEAR];

/** Is a trait a draw in every one of these months? (Off: always.) */
export const drawHolds = (t: DrawTrait, draws: Draws) =>
  !draws || draws.every((m) => isDraw(t, m));

/** Is a trait a draw all year (an evergreen card may say it)? */
export const allYearDraw = (t: DrawTrait) => drawHolds(t, EVERGREEN);

/**
 * Is a park feature (data/parks.json features) worth selling in these
 * months? A splash pad by the park's own splash trait (its sourced
 * season), else SPLASH; shade by the park's shade trait's draw, else
 * WARM; restrooms April to October. Everything else holds all year.
 */
export function featureDraw(
  feature: string,
  draws: Draws,
  traits: readonly DrawTrait[] = [],
): boolean {
  if (!draws) return true;
  const own = (kind: string, fallback: MonthSet) => {
    const t = traits.filter((x) => x.kind === kind);
    return t.length
      ? draws.every((m) => t.some((x) => isDraw(x, m)))
      : draws.every((m) => fallback.has(m));
  };
  if (feature === "splash_pad") return own("splash_pad", SPLASH);
  if (feature === "shade") return own("shade", WARM);
  if (feature === "restrooms") return draws.every((m) => RESTROOMS.has(m));
  return true;
}
