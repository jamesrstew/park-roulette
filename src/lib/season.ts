/**
 * The season model: every named month set, defined once, and the tests
 * that read them. Months are 1 to 12. Pure: no imports.
 *
 * Facts about a park stay true all year (lib/park-profiles inSeason);
 * isDraw is the stricter test for what we recommend: worth selling in
 * the outing's month.
 */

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

/** Splash pads run, as our traits and the social checker say (May to September). */
export const SPLASH = span(5, 9);

/**
 * Splash pads run, as the catalog's seasonal_defaults says ("off from
 * October to May"): June to September. The Wheel Pick's hot-week nudge
 * reads this one. Two sets until we settle on one.
 */
export const SPLASH_CATALOG = span(6, 9);

/** Sledding season, as our sledding traits have it (December to March). */
export const SLEDDING = span(12, 3);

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

/**
 * The month a weekend recommendation is for: the month of the coming
 * weekend's Saturday (on or after the send day), not of the send day. A
 * Thursday, September 30 issue recommends for October. A send on the
 * weekend itself is for that weekend.
 */
export function outingMonth(sendDay: string): number {
  const d = new Date(`${sendDay.slice(0, 10)}T12:00:00Z`);
  // Sunday looks back a day to its own weekend's Saturday.
  const toSat = d.getUTCDay() === 0 ? -1 : 6 - d.getUTCDay();
  d.setUTCDate(d.getUTCDate() + toSat);
  return d.getUTCMonth() + 1;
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
