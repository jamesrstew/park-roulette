import type { ForecastDay } from "./news/issue";
import type { Hazard, Tier } from "./news/tiers";
import { greetingSeason, RESTROOMS, WARM } from "./season";
import { isGsm7, septets, toGsmAscii } from "./texts";

/**
 * Weekend Pick, the Friday text: the generator and the send-window rules,
 * pure (code only, no model, no new facts). It reads like a friend who
 * already checked the forecast (docs/voice.md): a greeting, the plan with
 * the weather as its reason, what the park has, and at most
 * one honest nudge. It goes as MMS with the week's picture, so it can run
 * past one SMS segment (240 aimed for, 300 at most):
 *
 *   Park Roulette: Friday at last! Saturday's the dry one before Sunday's
 *   rain, so we'd head to Pine Nursery Park. It's got a toddler area and
 *   swings. https://parkroulette.quest/w/{code}
 *
 * No opt-out line: the confirmation (the welcome text) carries the full
 * opt-out words, and replying stop always works.
 *
 * The kinds of weekend, most with three openers that rotate by week (the
 * same week always gets the same words): two good days, a better day,
 * one good day, snow play, an Indoor pick when both days are disruptive,
 * and no good day at all. A day that's out says why only in words the
 * plan backs (its hazard, or its own wet sky word). Friday's fresh
 * forecast, when it flips a day into or out of disruptive, replaces the
 * issue's quietly (nobody saw Thursday's text). The link goes last:
 * iMessage builds a rich preview only for a link at the start or end.
 *
 * {code} is the issue date as YYMMDD in base 36 (always 4 characters);
 * /w/ sends it to /newsletter/{date}. Park codes from older texts are 1
 * to 3 characters and still work.
 */

export const SITE = "https://parkroulette.quest";
/** The most a text may be (an MMS body; as SMS it's two segments). */
export const MAX_CHARS = 300;
/** What a text aims for: features drop, then the long openers, past this. */
export const AIM_CHARS = 240;
/**
 * A text with an event may run longer (an MMS body; MAX_CHARS still caps
 * it).
 */
export const EVENT_AIM = 265;
export const BRAND = "Park Roulette:";
/**
 * At most this many Weekend Picks a number gets in a calendar month: the
 * "up to 5 a month" we promise. With one pick a Friday it can't bind
 * today (no month has six Fridays); it's here so a second kind of
 * program text would be counted against the promise too.
 */
export const MONTHLY_CAP = 5;
/**
 * Program sends: Friday, 3:30 pm to 5 pm Pacific (after pickup, when
 * families plan). 5 pm Pacific is 8 pm Eastern, so the window sits
 * inside 8 am to 8 pm local everywhere in the US, Hawaii included, with
 * no area-code guessing. Anything unsent by 5 pm is skipped for the week.
 */
export const START = { hour: 15, minute: 30 };
export const END = { hour: 17, minute: 0 };
/**
 * The backlog of held confirmations (yeses collected while confirmations
 * were off): any day, 8 am to 5 pm Pacific, and 8 am to 8 pm local. A
 * confirmation answering a fresh yes goes at once, at any hour.
 */
export const CONFIRM_WINDOW = { from: 8, to: 17 };
/** The recipient's local window: 8 am to 8 pm. */
export const LOCAL_WINDOW = { from: 8, to: 20 };
/** A send counts toward the guardrail above this STOP rate... */
export const STOP_RATE_LIMIT = 0.01;
/** ...with at least this many STOPs of its own. */
export const STOP_MIN = 3;

// --- Short links -------------------------------------------------------------

/** A park's short-link code, from older texts: its id in base 36 ("3f"). */
export function parkCode(id: number): string {
  return id.toString(36);
}

/**
 * The park id an old text's code names (1 to 3 characters), or null.
 * Four characters is always an issue date (dateFromCode).
 */
export function parkIdFromCode(code: string): number | null {
  if (!/^[0-9a-z]{1,3}$/.test(code)) return null;
  const id = parseInt(code, 36);
  return Number.isSafeInteger(id) && id > 0 && parkCode(id) === code
    ? id
    : null;
}

/** An issue date's code: YYMMDD in base 36 (2026-12-10 is "5lju"). */
export function dateCode(issueDate: string): string {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(issueDate))
    throw new Error(`Not an issue date: ${issueDate}`);
  const [y, m, d] = issueDate.split("-");
  const code = Number(`${y.slice(2)}${m}${d}`).toString(36);
  if (code.length !== 4)
    throw new Error(`No 4-character code for ${issueDate}`);
  return code;
}

/** The issue date a 4-character code names, or null. */
export function dateFromCode(code: string): string | null {
  if (!/^[0-9a-z]{4}$/.test(code)) return null;
  const n = parseInt(code, 36);
  if (n < 100_000 || n > 991_231) return null;
  const s = String(n);
  const date = `20${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4, 6)}`;
  const t = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== date)
    return null;
  return dateCode(date) === code ? date : null;
}

/** news_clicks' key for taps on old park links (/w/{park code}). */
export const WEEKEND_PICK_CLICK = "weekend-pick-text";
/** news_clicks' key for the issue page's beacon from a text (?src=text). */
export const WEEKEND_PICK_TAP = "weekend-pick-tap";

/** The text's link: /w/{date code}. */
export function issueLink(issueDate: string): string {
  return `${SITE}/w/${dateCode(issueDate)}`;
}

// --- The words ---------------------------------------------------------------

export type ParkFacts = {
  id: number;
  name: string;
  city: string;
  slug: string;
  features: readonly string[];
  status: string;
};

/**
 * One weekend day as the text says it: "Snow", 29. Friday's fresh days
 * also carry the card's condition, icon and low, for the text's picture.
 */
export type TextDay = {
  date: string;
  word: string;
  high: number;
  card?: { condition: string; icon: ForecastDay["icon"]; low: number | null };
};

/**
 * The text's weather word for a card condition: the card's own word,
 * shortened where a text reads better ("Mostly sunny" is "Sunny").
 */
export function weatherWord(condition: string): string {
  const c = condition.trim().toLowerCase();
  const map: Record<string, string> = {
    "mostly sunny": "Sunny",
    sunny: "Sunny",
    "partly sunny": "Partly sunny",
    "mostly cloudy": "Cloudy",
    cloudy: "Cloudy",
    "snow showers": "Snow",
    blizzard: "Snow",
    foggy: "Fog",
  };
  return map[c] ?? (c ? c[0].toUpperCase() + c.slice(1) : "");
}

/** Saturday and Sunday of the issue's card, skipping a missing day. */
export function textDays(
  days: readonly ForecastDay[] | undefined,
  issueDate: string,
): TextDay[] {
  const weekend = [addDays(issueDate, 2), addDays(issueDate, 3)];
  return weekend.flatMap((date) => {
    const d = days?.find((x) => x.date === date);
    if (!d || d.missing || d.high == null) return [];
    const word = weatherWord(d.condition);
    const card = { condition: d.condition, icon: d.icon, low: d.low };
    return word ? [{ date, word, high: d.high, card }] : [];
  });
}

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

function addDays(date: string, n: number): string {
  const t = new Date(`${date}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/**
 * "Sunny Sat and Sun, 47 and 49" or "Snow Sat, 29. Sunny Sun, 36"; short:
 * "Sat rain and snow 33, Sun partly sunny 41". Null with no days.
 */
export function weatherWords(
  days: readonly TextDay[],
  short = false,
): string | null {
  const [a, b] = days;
  if (!a) return null;
  const dayA = DAY_SHORT[weekday(a.date)];
  if (!b)
    return short
      ? `${dayA} ${a.word.toLowerCase()} ${a.high}`
      : `${a.word} ${dayA}, ${a.high}`;
  const dayB = DAY_SHORT[weekday(b.date)];
  if (a.word === b.word)
    return `${a.word} ${dayA} and ${dayB}, ${a.high} and ${b.high}`;
  return short
    ? `${dayA} ${a.word.toLowerCase()} ${a.high}, ${dayB} ${b.word.toLowerCase()} ${b.high}`
    : `${a.word} ${dayA}, ${a.high}. ${b.word} ${dayB}, ${b.high}`;
}

/**
 * Kid-fit words, as they read in "It has ...", the things kids care about
 * first. "A fenced toddler area" needs both; "great slides" says "slides"
 * already. Grown-up extras (courts, picnic tables, shade, restrooms, a
 * trail) only ever follow a kid thing: a park with none gets no line. A
 * splash pad and shade only count May to September, restrooms April to
 * October (many close for the winter).
 */
export function fitWords(
  features: readonly string[],
  month: number,
  /**
   * Season draws on: is this feature worth selling this weekend
   * (lib/season.ts featureDraw, with the park's own traits)? Absent: the
   * month rules above, as always.
   */
  draw?: (feature: string) => boolean,
): string[] {
  const f = new Set(draw ? features.filter(draw) : features);
  const summer = WARM.has(month);
  const kids: string[] = [];
  if (f.has("toddler_area") && f.has("fenced"))
    kids.push("a fenced toddler area");
  else if (f.has("toddler_area")) kids.push("a toddler area");
  const pick = (pairs: [string, string][]) =>
    pairs.flatMap(([key, words]) => {
      if (!f.has(key)) return [];
      if (key === "slides" && f.has("great_slides")) return [];
      if ((key === "splash_pad" || key === "shade") && !summer) return [];
      if (key === "restrooms" && !RESTROOMS.has(month)) return [];
      return [words];
    });
  kids.push(
    ...pick([
      ["splash_pad", "a splash pad"],
      ["baby_swings", "baby swings"],
      ["swings", "swings"],
      ["great_slides", "great slides"],
      ["slides", "slides"],
      ["zipline", "a zipline"],
      ["spinny", "spinny things"],
      ["climbing", "big kid climbing"],
      ["sandbox", "a sandbox"],
      ["accessible", "accessible play"],
    ]),
  );
  if (!kids.length) return [];
  return [
    ...kids,
    ...pick([
      ["shade", "shade"],
      ["restrooms", "restrooms"],
      ["sports_courts", "sports courts"],
      ["picnic", "picnic tables"],
      ["trail", "a walking trail"],
    ]),
  ];
}

// --- The plan ----------------------------------------------------------------

export type TextPlan =
  | {
      kind: "park";
      /** The date of the day to go (Saturday or Sunday). */
      date: string;
      name: string;
      city: string;
      fit: readonly string[];
    }
  | { kind: "indoor"; name: string; city: string };

const RANK: Record<Tier, number> = { fine: 0, plan_around: 1, disruptive: 2 };

/**
 * A day's tier when the issue's plan has none stored (issues from before
 * the tiers): rain, snow or storms at 40% or more and smoke count as
 * disruptive for picking the day only. Never opens the Indoor pick.
 */
export function roughTier(d: ForecastDay | undefined): Tier {
  if (!d || d.missing) return "fine";
  if (d.icon === "smoke") return "disruptive";
  if (["rain", "snow", "mixed", "storm"].includes(d.icon))
    return (d.precip ?? 0) >= 40 ? "disruptive" : "plan_around";
  if (["cloudy", "fog", "wind"].includes(d.icon)) return "plan_around";
  return "fine";
}

/**
 * The day to go: the better tier, then the dry day over a wet one (a
 * fine day can still say "Showers"), Saturday on a tie.
 */
export function betterDay(
  saturday: string,
  tiers: Partial<Record<string, Tier>>,
  days: readonly TextDay[] = [],
): string {
  const sunday = addDays(saturday, 1);
  // Never a day the forecast doesn't cover, when it covers the other.
  const has = (d: string) => days.some((x) => x.date === d);
  if (days.length && has(saturday) !== has(sunday))
    return has(saturday) ? saturday : sunday;
  const r = (d: string) => RANK[tiers[d] ?? "fine"];
  const w = (d: string) => {
    const x = days.find((y) => y.date === d);
    return x && wet(x) ? 1 : 0;
  };
  if (r(sunday) !== r(saturday))
    return r(sunday) < r(saturday) ? sunday : saturday;
  return w(sunday) < w(saturday) ? sunday : saturday;
}

/**
 * Did Friday's forecast flip a weekend day into or out of disruptive?
 * Only days both forecasts cover count (missing data never decides).
 */
export function tierFlipped(
  issue: Partial<Record<string, Tier>> | null,
  fresh: Partial<Record<string, Tier>> | null,
  dates: readonly string[],
): boolean {
  if (!issue || !fresh) return false;
  return dates.some((d) => {
    const a = issue[d];
    const b = fresh[d];
    return !!a && !!b && (a === "disruptive") !== (b === "disruptive");
  });
}

// --- The text ----------------------------------------------------------------

export type WeekInput = {
  /** The issue's Thursday. */
  issueDate: string;
  /** The issue's frozen forecast (weekend_ahead.days). */
  days: readonly ForecastDay[] | undefined;
  /** Bend's tiers by date from the issue's plan, or null (older issues). */
  tiers: Partial<Record<string, Tier>> | null;
  /** What made each disruptive day disruptive, from the same plan. */
  hazards?: Hazards | null;
  /** The featured park (approved), or null. */
  park: ParkFacts | null;
  /** The issue's outings that may ride along (at most one is used). */
  events?: readonly TextEvent[];
  /** The issue's Indoor pick venue, if it ran one. */
  indoor: { name: string; city: string } | null;
  /** Friday's fresh forecast for Bend, when it could be fetched. */
  fresh?: {
    days: readonly TextDay[];
    tiers: Partial<Record<string, Tier>>;
    hazards?: Hazards;
  } | null;
  /**
   * Season draws on: is a park feature worth selling on this day (the
   * text's day to go)? Absent: off, as always.
   */
  featureDraw?: (feature: string, day: string) => boolean;
};

/**
 * An event from the week's issue (the writer checked it; the sender drops
 * one whose date is canceled or whose page stopped confirming it).
 */
export type TextEvent = {
  name: string;
  /** YYYY-MM-DD, Saturday or Sunday. */
  day: string;
  /** As the issue prints it: "1:30 pm", "10 am to 4:30 pm". */
  time: string;
  town: string;
  free: boolean;
  /** The stored event says it's indoors (an indoor weekend needs this). */
  indoor?: boolean;
};

/** Each disruptive day's hazards, by date ("cold", "wind", "rain"...). */
export type Hazards = Partial<Record<string, readonly Hazard[]>>;

export type WeekText = {
  text: string;
  /** "Snow Sat, 29. Sunny Sun, 36" when Friday's forecast changed the plan. */
  update: string | null;
  /** The plan the text names (the page follows it on an Update week). */
  plan: { kind: "park"; date: string } | { kind: "indoor" };
  /** The weekend days the text names (Friday's, on an Update week). */
  days: TextDay[];
  /** The park or venue the text names, as the text says it. */
  place: { name: string; city: string };
  /** The text names no day to go: the picture marks none. */
  either: boolean;
};

/** A name for a text: ASCII, no parenthetical ("Gym (Bend)" is "Gym"). */
export function textName(name: string): string {
  return toGsmAscii(name)
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The week's text, or null when nothing fits (then skip and alert James;
 * the full-catalog test keeps that from happening with real names).
 */
export function weekendText(input: WeekInput): WeekText | null {
  const saturday = addDays(input.issueDate, 2);
  const weekend = [saturday, addDays(saturday, 1)];
  const update = tierFlipped(input.tiers, input.fresh?.tiers ?? null, weekend);
  const frozen = textDays(input.days, input.issueDate);
  // Friday's forecast wins where it has a day; the issue's fills the gaps.
  const days = update
    ? weekend.flatMap((d) => {
        const x =
          input.fresh?.days.find((f) => f.date === d) ??
          frozen.find((f) => f.date === d);
        return x ? [x] : [];
      })
    : frozen;
  const rough = Object.fromEntries(
    weekend.map((d) => [d, roughTier(input.days?.find((x) => x.date === d))]),
  );
  const tiers: Partial<Record<string, Tier>> = update
    ? { ...input.tiers, ...input.fresh!.tiers }
    : (input.tiers ?? rough);
  const hazards: Hazards = update
    ? { ...input.hazards, ...input.fresh!.hazards }
    : (input.hazards ?? {});
  // The Indoor pick needs real tiers: both days disruptive.
  const indoorWeek =
    !!input.indoor &&
    (update || !!input.tiers) &&
    weekend.every((d) => tiers[d] === "disruptive");
  const link = issueLink(input.issueDate);
  const done = (text: string | null, plan: TextPlan): WeekText | null =>
    text
      ? {
          text,
          update: update ? (weatherWords(days) ?? "") : null,
          days,
          place: { name: plan.name, city: plan.city },
          either: kindOf({ days, tiers, hazards, plan }).either ?? false,
          plan:
            plan.kind === "park"
              ? { kind: "park", date: plan.date }
              : { kind: "indoor" },
        }
      : null;
  if (indoorWeek && input.indoor) {
    const plan: TextPlan = {
      kind: "indoor",
      name: textName(input.indoor.name),
      city: textName(input.indoor.city),
    };
    const text = composeText({
      issueDate: input.issueDate,
      days,
      tiers,
      hazards,
      events: input.events,
      plan,
      link,
    });
    // An Indoor pick that can't fit falls back to the park.
    if (text) return done(text, plan);
  }
  if (
    !input.park ||
    input.park.status !== "active" ||
    !/^[a-z0-9-]+$/.test(input.park.slug)
  )
    return null;
  const date = betterDay(saturday, tiers, days);
  const plan: TextPlan = {
    kind: "park",
    date,
    name: textName(input.park.name),
    city: textName(input.park.city),
    fit: fitWords(
      input.park.features,
      Number(date.slice(5, 7)),
      input.featureDraw && ((f) => input.featureDraw!(f, date)),
    ),
  };
  return done(
    composeText({
      issueDate: input.issueDate,
      days,
      tiers,
      hazards,
      events: input.events,
      plan,
      link,
    }),
    plan,
  );
}

// --- The words of the text ---------------------------------------------------

/**
 * A weather word in a sentence. `adj` reads "51 and foggy"; a mix has no
 * adjective and reads "36 with rain and snow" (`adj` null).
 */
const FORMS: Record<string, { adj: string | null; noun: string }> = {
  Sunny: { adj: "sunny", noun: "sun" },
  "Partly sunny": { adj: "partly sunny", noun: "some sun" },
  Cloudy: { adj: "cloudy", noun: "clouds" },
  Fog: { adj: "foggy", noun: "fog" },
  Rain: { adj: "rainy", noun: "rain" },
  Showers: { adj: "showery", noun: "showers" },
  Drizzle: { adj: "drizzly", noun: "drizzle" },
  Snow: { adj: "snowy", noun: "snow" },
  Flurries: { adj: null, noun: "flurries" },
  Storms: { adj: "stormy", noun: "storms" },
  Windy: { adj: "windy", noun: "wind" },
  Smoky: { adj: "smoky", noun: "smoke" },
  Hazy: { adj: "hazy", noun: "haze" },
  "Rain and snow": { adj: null, noun: "rain and snow" },
  "Icy rain": { adj: null, noun: "icy rain" },
  Sleet: { adj: null, noun: "sleet" },
};
const noun = (d: TextDay) => FORMS[d.word]?.noun ?? d.word.toLowerCase();
/** "51 and foggy", "36 with rain and snow"; smoke or haze is no verdict of ours ("80 degrees"). */
const sky = (d: TextDay) => {
  if (/smok|haz/i.test(d.word)) return `${d.high} degrees`;
  const f = FORMS[d.word];
  return f && !f.adj
    ? `${d.high} with ${f.noun}`
    : `${d.high} and ${f?.adj ?? d.word.toLowerCase()}`;
};
const dayName = (date: string) => DAY_LONG[weekday(date)];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** Snow to play in: snow or flurries, not a rain mix or ice. */
const snowy = (d: TextDay) =>
  /^(snow|flurries|blizzard)/i.test(d.word) && !/rain|ice|sleet/i.test(d.word);
const wet = (d: TextDay) =>
  /rain|shower|drizzle|storm|sleet|snow|flurr|blizzard/i.test(d.word);

/**
 * Why a disruptive day is out, in words the data backs: the hazard the
 * plan found ("strong wind", "a high of 15"), else its own wet sky word.
 * Null when we can't say (smoke: the AQI category isn't in the text's
 * data, and "smoky" is a verdict we don't make).
 */
function reason(d: TextDay | undefined, hazards: readonly Hazard[]) {
  if (!d) return null;
  const h = hazards[0];
  if (h === "heat" || h === "cold")
    return { words: `a high of ${d.high}`, wet: false };
  if (h === "wind") return { words: "strong wind", wet: false };
  if (h === "smoke") return null;
  if (h === "thunder") return { words: "storms", wet: true };
  if (h === "ice") return { words: wet(d) ? noun(d) : "ice", wet: true };
  if (h === "rain" || h === "snow")
    return { words: wet(d) ? noun(d) : h, wet: true };
  // No hazard recorded (older issues): only a wet sky word says why.
  return wet(d) ? { words: noun(d), wet: true } : null;
}

/** Bend is home base: a place there needs no "in Bend". */
export const HOME_TOWN = "Bend";
const isHome = (town: string) =>
  town.trim().toLowerCase() === HOME_TOWN.toLowerCase();

/**
 * Does the name already say the town, as a whole word? "Sisters Community
 * Park" says Sisters; "Riverbend Park" doesn't say Bend.
 */
export function namesTown(name: string, town: string): boolean {
  const t = town.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return !!t && new RegExp(`\\b${t}\\b`, "i").test(name);
}

/** Which week of all weeks an issue is in: the openers rotate by it. */
export function weekIndex(issueDate: string): number {
  return Math.floor(Date.parse(`${issueDate}T12:00:00Z`) / (7 * 86_400_000));
}

/** "a, b, and c" */
function list(items: readonly string[]): string {
  if (items.length <= 2) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

/**
 * One way to say the weekend, after the greeting: `body` comes before
 * the park's features, `bye` is the kind's own sign-off ("Stay cozy."
 * indoors, "Boots and mittens!" on snow play).
 */
type Say = { body: string; bye?: string };
type Kind = {
  full: ((place: string) => Say)[];
  short: (place: string) => Say;
  bare: (place: string) => Say;
  fit: boolean;
  /**
   * The text names no day to go ("either day", or a hedge on a weekend
   * with no good day), so the card marks none.
   */
  either?: boolean;
  /** Snow play: the snow is the plan, so no event rides along. */
  snow?: boolean;
};

/**
 * Every text opens with a greeting (a friend never jumps straight in),
 * rotating by week, apart from the openers. No generic sign-off on top of it; indoor and snow
 * weeks close with their own ("Stay cozy.").
 */
// Seven, against openers in twos and threes, so the pairs keep changing;
// none says "weekend" (the openers do) or "morning" (we send at 3:30 pm).
const HELLO = [
  "Happy Friday!",
  "Friday at last!",
  "Hey there, it's Friday!",
  "Happy Friday, Central Oregon!",
  "Good afternoon, Central Oregon!",
  "Friday's here!",
  "", // the season's own line (SEASON), filled in below
];
/** One seasonal greeting in the rotation, by the Friday's month. */
const SEASON = {
  winter: "Hello from the high desert!",
  spring: "Spring Friday, finally!",
  summer: "Summer Friday!",
  fall: "Hello, fall!",
};

/** The nth weekday (0 = Sunday) of a month, as YYYY-MM-DD; n = -1 is the last. */
function nthWeekday(year: number, month: number, dow: number, n: number) {
  if (n > 0) {
    const first = new Date(Date.UTC(year, month - 1, 1, 12));
    const d = 1 + ((dow - first.getUTCDay() + 7) % 7) + (n - 1) * 7;
    return `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const last = new Date(Date.UTC(year, month, 0, 12));
  const d = last.getUTCDate() - ((last.getUTCDay() - dow + 7) % 7);
  return `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * A holiday or season greeting for the Friday a text goes out, or null.
 * The weekend is Friday to Sunday; a Monday holiday counts from the
 * Friday before.
 */
export function holidayHello(issueDate: string): string | null {
  const fri = addDays(issueDate, 1);
  const sun = addDays(issueDate, 3);
  const mon = addDays(issueDate, 4);
  const y = Number(fri.slice(0, 4));
  const md = (d: string) => d.slice(5);
  const within = (mmdd: string) => md(fri) <= mmdd && mmdd <= md(sun);
  if (md(fri) >= "12-27" || md(fri) <= "01-02") return "Happy New Year!";
  // December stays light: one "Ho ho ho!", one "Happy December!", then
  // "Happy holidays!" the week of the 25th ("Merry Christmas!" only on
  // the 24th or 25th itself).
  if (md(fri) === "12-24" || md(fri) === "12-25") return "Merry Christmas!";
  if (md(fri) >= "12-20" && md(fri) <= "12-26") return "Happy holidays!";
  if (md(fri) >= "12-01" && md(fri) <= "12-07") return "Happy December!";
  if (md(fri) >= "12-08" && md(fri) <= "12-14") return "Ho ho ho!";
  if (addDays(nthWeekday(y, 11, 4, 4), 1) === fri)
    return "Hope you had a great Thanksgiving!";
  if (within("02-14")) return "Happy Valentine's Day!";
  if (within("03-17")) return "Happy St. Patrick's Day!";
  if (md(fri) >= "03-20" && md(fri) <= "03-26")
    return "First Friday of spring!";
  // Memorial Day is for remembrance: the plain local hello, not "happy".
  if (nthWeekday(y, 5, 1, -1) === mon) return "Happy Friday, Central Oregon!";
  // The Fourth: Friday to Monday is its weekend; Tuesday to Thursday, the
  // Friday before looks ahead and the Friday after looks back.
  const toFourth =
    (Date.parse(`${y}-07-04T12:00:00Z`) - Date.parse(`${fri}T12:00:00Z`)) /
    86_400_000;
  if (toFourth >= 0 && toFourth <= 6) return "Happy Fourth of July!";
  if (toFourth >= -3 && toFourth <= -1) return "Hope you had a great Fourth!";
  if (nthWeekday(y, 9, 1, 1) === mon) return "Happy Labor Day!";
  if (md(fri) >= "09-22" && md(fri) <= "09-28") return "First Friday of fall!";
  if (md(fri) >= "10-25" && md(fri) <= "10-31") return "Happy Halloween!";
  return null;
}

/**
 * A holiday weekend, when indoor places often keep holiday hours:
 * Thanksgiving Friday, December 19 to January 2, and the Memorial Day,
 * Fourth of July and Labor Day weekends.
 */
export function holidayHours(issueDate: string): boolean {
  const fri = addDays(issueDate, 1);
  const mon = addDays(issueDate, 4);
  const y = Number(fri.slice(0, 4));
  const md = fri.slice(5);
  return (
    addDays(nthWeekday(y, 11, 4, 4), 1) === fri ||
    md >= "12-19" ||
    md <= "01-02" ||
    nthWeekday(y, 5, 1, -1) === mon ||
    ((d) => d >= 0 && d <= 3)(
      (Date.parse(`${y}-07-04T12:00:00Z`) - Date.parse(`${fri}T12:00:00Z`)) /
        86_400_000,
    ) ||
    nthWeekday(y, 9, 1, 1) === mon
  );
}

/** The week's greeting: a holiday's, else the rotation (one is the season's). */
export function greetingFor(issueDate: string): string {
  const week = weekIndex(issueDate);
  const holiday = holidayHello(issueDate);
  if (holiday) return holiday;
  const line = (slot: number) =>
    HELLO[((slot % HELLO.length) + HELLO.length) % HELLO.length] ||
    SEASON[greetingSeason(Number(addDays(issueDate, 1).slice(5, 7)))];
  // A holiday can borrow a rotation line (Memorial Day's "Happy Friday,
  // Central Oregon!"): the week next to it steps away from that line,
  // toward the holiday's side, so it never meets its other neighbor.
  if (line(week) === holidayHello(addDays(issueDate, -7)))
    return line(week - 1);
  if (line(week) === holidayHello(addDays(issueDate, 7))) return line(week + 1);
  return line(week);
}

/** "in the high 40s" for 47 and 49; "around 50" across a decade. */
export function highs(a: number, b?: number): string {
  const lo = Math.min(a, b ?? a);
  const hi = Math.max(a, b ?? a);
  const dec = (n: number) => Math.floor(n / 10) * 10;
  if (dec(lo) !== dec(hi) || lo < 10)
    return `around ${Math.round((lo + hi) / 2)}`;
  const mid = (lo + hi) / 2 - dec(lo);
  const part = mid < 4 ? "low" : mid < 7 ? "mid" : "high";
  return `in the ${part} ${dec(lo)}s`;
}

/** The words for each kind of weekend (docs/voice.md, the Friday text). */
function kindOf(x: {
  days: readonly TextDay[];
  tiers: Partial<Record<string, Tier>>;
  hazards?: Hazards;
  plan: TextPlan;
}): Kind {
  const { days, plan } = x;
  const hz = (d: TextDay | undefined) => (d ? (x.hazards?.[d.date] ?? []) : []);
  const why = (d: TextDay | undefined) => (d ? reason(d, hz(d)) : null);
  if (plan.kind === "indoor") {
    const [a, b] = days;
    const both = (h: string) => [a, b].every((d) => d && hz(d)[0] === h);
    const ra = why(a);
    const rb = why(b);
    const lead =
      a && b && both("heat")
        ? `Highs of ${a.high} and ${b.high}, so we'd stay cool inside this weekend.`
        : a && b && both("cold")
          ? `Highs of ${a.high} and ${b.high}, so we'd stay warm inside this weekend.`
          : ra && rb
            ? ra.words === rb.words
              ? `${cap(ra.words)} both days, so we're calling it an indoor weekend.`
              : `${cap(ra.words)} ${dayName(a!.date)} and ${rb.words} ${dayName(b!.date)}, so we're calling it an indoor weekend.`
            : "This one looks like an indoor weekend.";
    const bye = "Stay cozy.";
    // The short form keeps a reason, without day names.
    // (Heat and cold first: their reason is "a high of 98" per day.)
    const shortLead =
      a && b && (both("heat") || both("cold"))
        ? `Highs of ${a.high} and ${b.high}, so we're heading inside.`
        : ra && rb
          ? ra.words === rb.words
            ? `${cap(ra.words)} both days, so we're heading inside.`
            : `${cap(ra.words)} and ${rb.words} this weekend, so we're heading inside.`
          : "An indoor weekend for us.";
    return {
      full: [
        (p) => ({ body: `${lead} We'd try ${p}.`, bye }),
        (p) => ({
          body: `${lead} We'd try ${p}. The playgrounds will keep.`,
          bye,
        }),
        (p) => ({ body: `${lead} We're thinking ${p}.`, bye }),
      ],
      short: (p) => ({ body: `${lead} We'd try ${p}.`, bye }),
      bare: (p) => ({ body: `${shortLead} ${p} gets our vote.`, bye }),
      fit: false,
    };
  }
  const go = dayName(plan.date);
  const here = days.find((d) => d.date === plan.date);
  const other = days.find((d) => d.date !== plan.date);
  const otherName = other ? dayName(other.date) : "";
  // Both days disruptive and no Indoor pick to send instead.
  if (x.tiers[plan.date] === "disruptive") {
    const say = (p: string) => ({
      body: `Not much park weather this weekend. If you catch a window, we'd try ${p}.`,
      bye: "Stay cozy.",
    });
    return { full: [say], short: say, bare: say, fit: false, either: true };
  }
  // One good day: the other one is disruptive.
  if (other && x.tiers[other.date] === "disruptive") {
    const h = hz(other)[0];
    const bad = why(other);
    const dry = bad?.wet && here && !wet(here);
    const order = other.date > plan.date ? "before" : "after";
    // Why we'd skip the other day, in words the data backs.
    const skip =
      h === "cold"
        ? `${otherName} only gets to ${other.high}`
        : h === "heat"
          ? `${otherName} hits ${other.high}`
          : h === "wind"
            ? `${otherName} looks windy`
            : h === "thunder"
              ? `${otherName} has storms in the forecast`
              : null;
    const first = (p: string) =>
      dry
        ? `${go}'s the dry one ${order} ${otherName}'s ${bad!.words}, so we'd head to ${p}.`
        : skip
          ? other.date < plan.date
            ? `${skip}, so we'd wait for ${go} and head to ${p}.`
            : `${go}'s the better day, since ${skip}. We'd head to ${p}.`
          : bad
            ? `${go} looks better than ${otherName}'s ${bad.words}, so we'd head to ${p}.`
            : `${go} looks like the better day, so we'd head to ${p}.`;
    // "Sunday brings rain": only for a sky the other day really has.
    const second =
      here && !wet(here) && bad?.wet
        ? (p: string) =>
            `We'd save the park for ${go}. It's ${sky(here)}, and ${otherName} brings ${bad.words}. ${p} gets our vote.`
        : null;
    return {
      full: second
        ? [
            (p) => ({ body: first(p) }),
            (p) => ({ body: second(p) }),
            (p) => ({
              body: `${go}'s the dry day, with ${bad!.words} ${otherName}. We'd spend it at ${p}.`,
            }),
          ]
        : [(p) => ({ body: first(p) })],
      short: (p) => ({ body: first(p) }),
      bare: (p) => ({
        body: `${go} looks like the better day. We'd try ${p}.`,
      }),
      fit: true,
    };
  }
  // Snow play: neither day disruptive, and the day to go has snow or
  // comes right after a snow day (snow on the ground). Snow only after
  // the go-day is just a better-day weekend.
  const cold = (d: TextDay) => snowy(d) && d.high <= 36;
  const snowToPlay =
    !!here &&
    (cold(here) || (!!other && cold(other) && other.date < plan.date));
  if (snowToPlay) {
    // "Snow Saturday, then sun Sunday": only when the snow comes first.
    const sunAfterSnow =
      here &&
      other &&
      other.date < here.date &&
      !snowy(here) &&
      /sun/i.test(here.word) &&
      snowy(other);
    const lead = sunAfterSnow
      ? `Snow ${otherName}, then sun ${go}. That's snow-play weather.`
      : "Snow in the forecast means snow play.";
    const bye = "Boots and mittens!";
    return {
      full: [
        (p) => ({ body: `${lead} We'd go ${go} and try ${p}.`, bye }),
        (p) => ({ body: `${lead} We'd head to ${p} on ${go}.`, bye }),
        (p) => ({ body: `${lead} We'd hit ${p} on ${go}.`, bye }),
      ],
      short: (p) => ({ body: `${lead} We'd try ${p} on ${go}.`, bye }),
      bare: (p) => ({
        body: `Snow play this weekend. We'd try ${p} on ${go}.`,
        bye,
      }),
      fit: false,
      snow: true,
    };
  }
  const [a, b] = days;
  if (!a || !b) {
    const bare = (p: string) => ({ body: `We'd try ${p} on ${go}.` });
    return {
      full: [
        here
          ? (p) => ({
              body: `${go} looks good for the park, ${sky(here)}. We'd try ${p}.`,
            })
          : bare,
      ],
      short: bare,
      bare,
      fit: true,
    };
  }
  const sameSky =
    a.word === b.word && FORMS[a.word]?.adj && !/smok|haz/i.test(a.word);
  const warmth = `${sameSky ? `${FORMS[a.word]!.adj} and ` : ""}${highs(a.high, b.high)}`;
  // Two good days: both fine and dry, so either day will do.
  const fine = (d: TextDay) =>
    (x.tiers[d.date] ?? "fine") === "fine" && !wet(d);
  if (fine(a) && fine(b)) {
    const bare = (p: string) => ({
      body: `Two good park days ahead. ${p} works either day.`,
    });
    return {
      full: [
        (p) => ({
          body: `Two park days in a row, ${warmth}. ${p} works either day.`,
        }),
        (p) => ({
          body: `The whole weekend looks like park weather, ${warmth}. We'd head to ${p}.`,
        }),
        (p) => ({
          body: `Park weather both days, ${warmth}. We'd try ${p}, Saturday or Sunday.`,
        }),
      ],
      short: bare,
      bare,
      fit: true,
      either: true,
    };
  }
  // A park weekend with a better day, or two so-so days: "better" only
  // when it truly is.
  const rank = (d: TextDay) =>
    RANK[x.tiers[d.date] ?? "fine"] * 2 + (wet(d) ? 1 : 0);
  const best = !!here && !!other && rank(here) < rank(other);
  const bare = (p: string) => ({ body: `We'd try ${p} on ${go}.` });
  return {
    full: best
      ? [
          (p) => ({
            body: `${go} looks like the better bet, ${sky(here!)}, so we'd head to ${p}.`,
          }),
          (p) => ({
            body: `We'd aim for ${go}, when it's ${sky(here!)}, and try ${p}.`,
          }),
          (p) => ({
            body: `${go}'s the nicer day, ${sky(here!)}. We'd head to ${p}.`,
          }),
        ]
      : [
          (p) => ({
            body: `A so-so weekend for weather, ${highs(a.high, b.high)}. We'd try ${p} on ${go}.`,
          }),
        ],
    short: bare,
    bare,
    fit: true,
  };
}

const RUNNER = "Handy if you've got a runner.";

/**
 * One honest nudge a friend would add, at most: from the forecast or the
 * park's record, never a claim about the park we can't back.
 */
function nudgeFor(
  x: { days: readonly TextDay[]; plan: TextPlan },
  fit: readonly string[],
) {
  if (x.plan.kind !== "park") return null;
  const date = x.plan.date;
  const here = x.days.find((d) => d.date === date);
  if (here && here.high <= 32) return "Go after lunch, when it's warmest.";
  if (fit.includes("a fenced toddler area")) return RUNNER;
  if (fit.includes("sports courts")) return "Bring a ball for the courts.";
  return null;
}

/**
 * A time as the voice writes it ("10 am", "1:30 pm", "noon", "10 am to
 * 4 pm"), or "" when it isn't one (then only the day is said).
 */
export function textTime(t: string): string {
  const x = toGsmAscii(t)
    .toLowerCase()
    .replace(/\b([ap])\.?m\.?/g, "$1m")
    .replace(/(\d)(am|pm)\b/g, "$1 $2")
    .replace(/:00\b/g, "")
    .replace(/\s*-\s*/g, " to ")
    .replace(/\s+/g, " ")
    .trim();
  const h = "(1[0-2]|[1-9])(:[0-5]\\d)?";
  const one = `(noon|${h} (am|pm))`;
  // A range may leave the start's am/pm to its end: "10 to 11 am".
  const range = `(noon|${h}( (am|pm))?) to ${one}`;
  return new RegExp(`^(${one}|${range})$`).test(x) ? x : "";
}

/**
 * No second link, phone number or keyword can ride in on an event's
 * words: anything like a domain ("bit.ly/x", "bend.co"; "St. Patrick" is
 * fine), an @, a phone number or long digit run, or a texting keyword.
 */
const UNSAFE =
  /www\.|https?:|\b[a-z0-9-]+\.[a-z]{2,}\b|@|\d{3}[-. )]*\d{3}[-. ]*\d{4}|\d{5,}|\b(reply|text|txt)\s+[A-Za-z]{2,}\b/i;

/** An event's name as the text says it: no trailing "!", no " - ". */
const eventName = (n: string) =>
  textName(n)
    .replace(/\s+-\s+/g, ", ")
    .replace(/!+$/, "");

/**
 * At most one event from the week's issue, when it helps the plan: on an
 * indoor or no-good-day weekend, an indoor one as another idea; on a park
 * weekend, only one in the park's town on the day we'd go (either day on
 * a two-good-days weekend). Never on snow play (the plan is the snow).
 */
function eventLine(
  x: {
    events?: readonly TextEvent[];
    plan: TextPlan;
    days: readonly TextDay[];
  },
  kind: Kind,
): string | null {
  const events = (x.events ?? []).filter((e) => {
    const all = toGsmAscii(`${e.name} ${e.town} ${e.time}`);
    return isGsm7(all) && !UNSAFE.test(all) && !/cancel/i.test(e.name);
  });
  const same = (e: TextEvent) =>
    e.town.trim().toLowerCase() === x.plan.city.trim().toLowerCase();
  const at = (e: TextEvent) => {
    const t = textTime(e.time);
    return t ? (t.includes(" to ") ? `, ${t}` : ` at ${t}`) : "";
  };
  const free = (e: TextEvent) => (e.free ? ", and it's free" : "");
  const hedge = x.plan.kind === "park" && kind.either && !kind.fit;
  if (x.plan.kind === "indoor" || hedge) {
    // Another idea for a stay-inside weekend: indoors only.
    const e = events.find((e) => e.indoor);
    if (!e) return null;
    const where =
      same(e) || isHome(e.town) || namesTown(e.name, e.town)
        ? ""
        : ` in ${textName(e.town)}`;
    return `Or there's ${eventName(e.name)}${where}, ${dayName(e.day)}${at(e)}${free(e)}.`;
  }
  if (kind.snow) return null;
  const plan = x.plan;
  const e = events.find((e) => same(e) && (kind.either || e.day === plan.date));
  // Not at the park: say where and when it is, then what.
  return e
    ? `Also ${isHome(e.town) ? "" : `in ${textName(e.town)} `}on ${dayName(e.day)}, there's ${eventName(e.name)}${at(e)}${free(e)}.`
    : null;
}

/**
 * The text, or null when even the shortest won't do. The week's opener
 * with as many of the park's features as fit in 240, then the short
 * opener, then the bare one, then no town; the last resort is "We'd try
 * {Park} on Saturday." ("We'd try {Park}." when the text names no day,
 * as the card does), 300 at most.
 */
export function composeText(x: {
  issueDate: string;
  days: readonly TextDay[];
  tiers: Partial<Record<string, Tier>>;
  hazards?: Hazards;
  events?: readonly TextEvent[];
  plan: TextPlan;
  link: string;
}): string | null {
  const { plan } = x;
  const kind = kindOf(x);
  const week = weekIndex(x.issueDate);
  // Bend is home: "Drake Park", but "Ponderosa Park in La Pine".
  const inTown = (town: boolean) =>
    !town || isHome(plan.city) || namesTown(plan.name, plan.city)
      ? plan.name
      : `${plan.name} in ${plan.city}`;
  const fits = plan.kind === "park" && kind.fit ? plan.fit : [];
  const event = eventLine(x, kind);
  const build = (
    say: Say,
    fit: readonly string[],
    extras: { bye: boolean; nudge: boolean; event?: boolean },
  ) => {
    const hello = greetingFor(x.issueDate);
    // Holiday weekends: an indoor pick's hours may differ (no claim made).
    const hours =
      plan.kind === "indoor" && holidayHours(x.issueDate)
        ? "Check holiday hours."
        : "";
    const bye = say.bye && extras.bye ? say.bye : "";
    const nudge = extras.nudge ? nudgeFor(x, fit) : null;
    // The runner tip rides on the fenced toddler area, listed last.
    const runner = nudge === RUNNER;
    const fenced = "a fenced toddler area";
    const listed = runner ? [...fit.filter((f) => f !== fenced), fenced] : fit;
    const features = !fit.length
      ? ""
      : runner
        ? `It's got ${list(listed)}, handy if you've got a runner.`
        : `It's got ${list(listed)}.`;
    return [
      BRAND,
      hello,
      say.body,
      features,
      runner ? "" : (nudge ?? ""),
      hours,
      extras.event ? (event ?? "") : "",
      bye,
      x.link,
    ]
      .filter(Boolean)
      .join(" ");
  };
  const says = [
    // The opener changes every week (never the same two Fridays running).
    kind.full[week % kind.full.length](inTown(true)),
    kind.short(inTown(true)),
    kind.bare(inTown(true)),
    kind.bare(inTown(false)),
  ];
  // Drop the nudge, then the sign-off, then features from the end (never
  // a better feature for a shorter one), then the longer wordings.
  type Extras = { bye: boolean; nudge: boolean; event?: boolean };
  const fit = (say: Say, n: number, extras: Extras) => {
    const text = build(say, fits.slice(0, n), extras);
    const aim = extras.event && event ? EVENT_AIM : AIM_CHARS;
    return septets(text) <= aim && !textProblems(text) ? text : null;
  };
  // Never an event and a tip together (three asks is too many).
  const plain: Extras[] = [
    { bye: true, nudge: true },
    { bye: true, nudge: false },
    { bye: false, nudge: false },
  ];
  const withEvent: Extras[] = [
    { bye: true, nudge: false, event: true },
    { bye: false, nudge: false, event: true },
  ];
  const ladder = (lists: Extras[][], eventFirst: boolean) => {
    const order = eventFirst
      ? lists.flatMap((list) => says.map((say) => [say, list] as const))
      : says.flatMap((say) => lists.map((list) => [say, list] as const));
    for (const [say, list] of order)
      for (let n = fits.length; n >= 0; n--)
        for (const e of list) {
          // A park keeps its first feature ahead of an event.
          if (e.event && kind.fit && fits.length && n === 0) continue;
          const t = fit(say, n, e);
          if (t) return t;
        }
    return null;
  };
  // Shed in order: the sign-off, then features, then the event, then the
  // longer wording. Indoor and no-good-day weeks keep their event (the
  // other idea) over the longer wording.
  const found = event
    ? ladder([withEvent, plain], !kind.fit)
    : ladder([plain], false);
  if (found) return found;
  const last = build(
    {
      body:
        plan.kind === "indoor"
          ? `We'd try ${plan.name}.`
          : kind.either
            ? `We'd try ${plan.name}.`
            : `We'd try ${plan.name} on ${dayName(plan.date)}.`,
    },
    [],
    { bye: false, nudge: false },
  );
  return textProblems(last) ? null : last;
}

/**
 * The dry run's text: "[Dry run] " in front only when the whole still fits
 * in 300, so the link is never cut off.
 */
export function dryRunText(text: string): string {
  const marked = `[Dry run] ${text}`;
  return septets(marked) <= MAX_CHARS ? marked : text;
}

/**
 * Why a text can't go, or null: GSM-7, length in septets (300 at most),
 * the brand first, and exactly one link, our short link to an issue, at
 * the very end.
 */
export function textProblems(text: string): string | null {
  if (!isGsm7(text)) return "not GSM-7";
  if (septets(text) > MAX_CHARS) return `over ${MAX_CHARS} characters`;
  if (!text.startsWith(BRAND)) return "doesn't start with the brand";
  const urls = text.match(/https?:\/\/\S+/g) ?? [];
  if (
    urls.length !== 1 ||
    !/^https:\/\/parkroulette\.quest\/w\/[0-9a-z]{4}$/.test(urls[0])
  )
    return "needs exactly one link, our short link to the issue";
  if (!text.endsWith(` ${urls[0]}`)) return "the link must come last";
  return null;
}

// --- When a number may get its text ----------------------------------------

/**
 * Oregon, Washington, California and Nevada area codes. A few edges are on
 * Mountain time (Malheur County in 541/458, West Wendover in 775): an hour
 * later, still inside 8 am to 8 pm for 8 am to 5 pm Pacific.
 */
const PACIFIC_AREA_CODES = new Set([
  "503",
  "541",
  "458",
  "971",
  "206",
  "253",
  "360",
  "425",
  "509",
  "564",
  "209",
  "213",
  "279",
  "310",
  "323",
  "341",
  "350",
  "369",
  "408",
  "415",
  "424",
  "442",
  "510",
  "530",
  "559",
  "562",
  "619",
  "626",
  "628",
  "650",
  "657",
  "661",
  "669",
  "707",
  "714",
  "747",
  "760",
  "805",
  "818",
  "820",
  "831",
  "837",
  "840",
  "858",
  "909",
  "916",
  "925",
  "949",
  "951",
  "702",
  "725",
  "775",
]);

/** Every US time zone: a number we can't place must be inside all of them. */
export const US_ZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
];

/**
 * The zones a number may be in, for confirmations: Pacific for an Oregon,
 * Washington, California or Nevada area code; otherwise every US zone (so
 * the window holds wherever it is).
 */
export function zonesFor(phone: string): string[] {
  const area = phone.replace(/^\+1/, "").slice(0, 3);
  return PACIFIC_AREA_CODES.has(area) ? ["America/Los_Angeles"] : US_ZONES;
}

function local(now: Date, zone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      weekday: "short",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return {
    weekday: parts.weekday as string,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** Is it Friday, 3:30 pm to 5 pm Pacific (the program window)? */
export function windowOpen(now: Date): boolean {
  const pt = local(now, "America/Los_Angeles");
  return (
    pt.weekday === "Fri" &&
    pt.minutes >= START.hour * 60 + START.minute &&
    pt.minutes < END.hour * 60 + END.minute
  );
}

/** Past 5 pm Pacific Friday (or the weekend): the week's window is gone. */
export function windowMissed(now: Date): boolean {
  const pt = local(now, "America/Los_Angeles");
  return (
    (pt.weekday === "Fri" && pt.minutes >= END.hour * 60 + END.minute) ||
    pt.weekday === "Sat" ||
    pt.weekday === "Sun"
  );
}

/** Too early on Friday for the program window: nothing to do yet. */
export function beforeWindow(now: Date): boolean {
  const pt = local(now, "America/Los_Angeles");
  return pt.weekday === "Fri" && pt.minutes < START.hour * 60 + START.minute;
}

/**
 * May this number get its confirmation now? Any day, 8 am to 5 pm
 * Pacific, and 8 am to 8 pm in every zone the number may be in (a Hawaii
 * or East Coast number waits for its own morning).
 */
export function confirmWindowOpen(phone: string, now: Date): boolean {
  const pt = local(now, "America/Los_Angeles");
  if (pt.minutes < CONFIRM_WINDOW.from * 60) return false;
  if (pt.minutes >= CONFIRM_WINDOW.to * 60) return false;
  return zonesFor(phone).every((z) => {
    const l = local(now, z);
    return (
      l.minutes >= LOCAL_WINDOW.from * 60 && l.minutes < LOCAL_WINDOW.to * 60
    );
  });
}

/** A send's STOP rate: stops after it over the numbers it reached. */
export function stopRate(sent: number, stops: number): number {
  return sent ? stops / sent : 0;
}

/** One completed send: the numbers it reached and the STOPs after it. */
export type SendStops = { sent: number; stops: number };

/**
 * Pause after two sends in a row where each, on its own, had at least 3
 * STOPs AND more than 1%: on a small list one or two STOPs are already
 * over 1%, and that alone shouldn't stop the program.
 */
export function guardrailTrips(sends: readonly SendStops[]): boolean {
  const last = sends.slice(0, 2);
  return (
    last.length === 2 &&
    last.every(
      (s) => s.stops >= STOP_MIN && stopRate(s.sent, s.stops) > STOP_RATE_LIMIT,
    )
  );
}
