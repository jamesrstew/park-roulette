import { addDays, daysBetween, weekdayOf } from "@/lib/news/time";
import {
  normalizeText,
  quoteHasPrice,
  quoteHasTime,
} from "@/lib/news/validate";
import type { NewsWhen } from "./bend-news-types";

/**
 * Bend family news: what a page must show for a story to stand on it.
 * The quotes are found in the page's main content (news-page.ts); at
 * least one says something (a sentence, or a calendar line for a school
 * day off); the one that prints the date also names the topic; the dates
 * are printed with the right year and weekday; an "as of" story is fresh;
 * a state agency's story names a Central Oregon place; nothing in the
 * page's headlines, its opening or around the quotes is crime, tragedy or
 * politics, or says the thing was postponed or canceled. Our own words
 * claim nothing the quotes don't print (claimProblems). The same checks
 * run at hand-in and again before the post goes out on a changed page.
 * Pure.
 */

// --- Dates -------------------------------------------------------------------

/** Whole month words and abbreviations ("Dec.", "December"; never "market"). */
export const MONTH_WORDS = [
  "jan(?:uary)?",
  "feb(?:ruary)?",
  "mar(?:ch)?",
  "apr(?:il)?",
  "may",
  "june?",
  "july?",
  "aug(?:ust)?",
  "sep(?:t(?:ember)?)?",
  "oct(?:ober)?",
  "nov(?:ember)?",
  "dec(?:ember)?",
];
const WEEKDAY_WORDS = [
  "sun(?:day)?",
  "mon(?:day)?",
  "tue(?:s(?:day)?)?",
  "wed(?:nesday)?",
  "thu(?:r(?:s(?:day)?)?)?",
  "fri(?:day)?",
  "sat(?:urday)?",
];
const ANY_WEEKDAY = `(${WEEKDAY_WORDS.join("|")})`;
const weekdayIndex = (w: string) =>
  WEEKDAY_WORDS.findIndex((re) => new RegExp(`^${re}$`, "i").test(w));

/**
 * Where a quote prints this date (month and day), with any year after it.
 * A weekday printed right before it ("Tuesday, Dec. 8") must be the
 * date's own in that year, or the hit doesn't count (a last-year page).
 */
function dateHits(q: string, date: string): { year: number | null }[] {
  const [y, m, d] = date.split("-").map(Number);
  const real = weekdayOf(date);
  const out: { year: number | null }[] = [];
  const month = new RegExp(
    `(?:\\b${ANY_WEEKDAY}\\.?,?\\s+)?\\b${MONTH_WORDS[m - 1]}\\.?\\s+${d}(?:st|nd|rd|th)?(?!\\d)(?:,?\\s+(\\d{4})\\b)?`,
    "gi",
  );
  for (const x of q.matchAll(month)) {
    if (x[1] && weekdayIndex(x[1]) !== real) continue;
    out.push({ year: x[2] ? Number(x[2]) : null });
  }
  const num = new RegExp(
    `(^|[^\\d/])${m}/${d}(?:/(\\d{4}|\\d{2}))?(?![\\d/])`,
    "g",
  );
  for (const x of q.matchAll(num))
    out.push({
      year: x[2]
        ? x[2].length === 2
          ? 2000 + Number(x[2])
          : Number(x[2])
        : null,
    });
  if (q.includes(date)) out.push({ year: y });
  return out;
}

/**
 * Does a quote print this date: its whole month word and day ("Dec. 8",
 * "December 21", "12/8", "2026-12-08")? A weekday alone never does. A
 * year printed with it must be the date's own, and so must a weekday.
 */
export function quotePrintsDate(quote: string, date: string): boolean {
  const y = Number(date.slice(0, 4));
  const hits = dateHits(normalizeText(quote), date);
  return hits.some((h) => h.year == null || h.year === y);
}

/** Years printed in a text, with where: "2026-27" counts as both. */
function yearsIn(text: string): { at: number; years: number[] }[] {
  const out: { at: number; years: number[] }[] = [];
  for (const m of text.matchAll(
    /\b(20\d{2})(?:\s*[-–/]\s*(\d{4}|\d{2}))?\b/g,
  )) {
    const a = Number(m[1]);
    const b = m[2]
      ? m[2].length === 2
        ? Math.floor(a / 100) * 100 + Number(m[2])
        : Number(m[2])
      : null;
    out.push({ at: m.index, years: b === a + 1 ? [a, b] : [a] });
  }
  return out;
}

/** The text around a quote in the main content (its paragraph, roughly). */
export const BLOCK = 250;

export function blockAround(
  main: string,
  quote: string,
  span = BLOCK,
): string | null {
  const t = normalizeText(main);
  const at = t.indexOf(normalizeText(quote));
  if (at < 0) return null;
  return t.slice(
    Math.max(0, at - span),
    at + normalizeText(quote).length + span,
  );
}

/**
 * Is a date's year right? A year printed with it in the quote must match
 * (quotePrintsDate). With none printed, the block around the quote must
 * not show only older years (last year's page: "Dec. 22" under "2025");
 * a later year is fine (a "Winter/Spring 2027" program list), and for a
 * January or February date the year before is too (a December-to-January
 * calendar). With no year in the block, the main content must show the
 * post's year or a later one somewhere.
 */
export function yearHolds(
  quote: string,
  date: string,
  main: string,
  slotDate: string,
): boolean {
  const y = Number(date.slice(0, 4));
  const hits = dateHits(normalizeText(quote), date);
  if (!hits.length) return false;
  if (hits.some((h) => h.year === y)) return true;
  if (hits.every((h) => h.year != null)) return false;
  const t = normalizeText(main);
  const q = normalizeText(quote);
  const at = t.indexOf(q);
  if (at < 0) return false;
  const block = t.slice(Math.max(0, at - BLOCK), at + q.length + BLOCK);
  const found = yearsIn(block).flatMap((x) => x.years);
  const month = Number(date.slice(5, 7));
  const oldest = month <= 2 ? y - 1 : y;
  if (found.length) return found.some((x) => x >= oldest);
  const slotYear = Number(slotDate.slice(0, 4));
  return yearsIn(t)
    .flatMap((x) => x.years)
    .some((x) => x >= slotYear);
}

/** The month-and-day dates a quote prints, as [month, day]. */
function printedDates(quote: string): [number, number][] {
  const q = normalizeText(quote);
  const out: [number, number][] = [];
  MONTH_WORDS.forEach((mw, i) => {
    for (const x of q.matchAll(
      new RegExp(`\\b${mw}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)`, "gi"),
    ))
      out.push([i + 1, Number(x[1])]);
  });
  for (const x of q.matchAll(/(?:^|[^\d/])(\d{1,2})\/(\d{1,2})(?![\d])/g))
    out.push([Number(x[1]), Number(x[2])]);
  return out.filter(([m, d]) => m >= 1 && m <= 12 && d >= 1 && d <= 31);
}

const day = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** An "as of" story is about now: how far back and ahead its anchor may be. */
export const AS_OF_BACK_DAYS = 45;
export const AS_OF_AHEAD_DAYS = 90;
/** A page published this long before its date is somebody else's year. */
export const STALE_PAGE_DAYS = 270;

/**
 * The quote that anchors an "as of" story in time, or null: one printing
 * a month and day whose year holds (yearHolds) and falls from 45 days
 * before the post to 90 after. A bare year ("Prior to 2020") never does.
 */
export function asOfAnchor(
  quotes: readonly string[],
  main: string,
  slotDate: string,
): string | null {
  const sy = Number(slotDate.slice(0, 4));
  const lo = addDays(slotDate, -AS_OF_BACK_DAYS);
  const hi = addDays(slotDate, AS_OF_AHEAD_DAYS);
  for (const q of quotes)
    for (const [m, d] of printedDates(q))
      for (const y of [sy - 1, sy, sy + 1]) {
        const dt = day(y, m, d);
        if (dt >= lo && dt <= hi && yearHolds(q, dt, main, slotDate)) return q;
      }
  return null;
}

/** Is an "as of" story fresh (null) or why not? */
export function asOfProblem(
  quotes: readonly string[],
  page: { main: string; publishedDay?: string | null },
  slotDate: string,
): string | null {
  const pub = page.publishedDay ?? null;
  if (pub && pub <= slotDate && pub >= addDays(slotDate, -AS_OF_BACK_DAYS))
    return null;
  if (asOfAnchor(quotes, page.main, slotDate)) return null;
  return `an as_of story must be current: the page published in the last ${AS_OF_BACK_DAYS} days, or a quote printing a date from ${AS_OF_BACK_DAYS} days before the post to ${AS_OF_AHEAD_DAYS} after (a year alone doesn't count)`;
}

// --- Substance and topic -----------------------------------------------------

/** A verb, roughly: enough to tell a sentence from a menu line. */
const VERB =
  /\b(is|are|was|were|will|would|can|could|may|must|has|have|had|be|been|being|opens?|opened|opening|closes?|closed|closing|begins?|began|starts?|started|runs?|ran|remains?|remained|returns?|returned|offers?|offered|includes?|included|moves?|moved|reopens?|reopened|requires?|required|needs?|needed|plans?|planned|expects?|expected|adds?|added|takes?|holds?|held|meets?|gets?|goes|ends?|ended|continues?|continued|changes?|changed|registers?|registered)\b/i;

/** At least one quote is a real sentence of 40+ characters. */
export function hasSubstance(
  quotes: readonly string[],
  topic: string,
): boolean {
  return quotes.some((q) => {
    const t = normalizeText(q);
    if (t.length < 40) return false;
    if (VERB.test(t)) return true;
    // A school calendar's line isn't a sentence: "December 21 Winter
    // Break - No School All Day" is the district's own entry.
    return (
      topic === "school_calendar" &&
      /\b(no school|school closed|no classes|late start|early release|winter break|spring break|break)\b/i.test(
        t,
      )
    );
  });
}

/** Words one of the quotes must use for each topic (plurals too). */
export const TOPIC_WORDS: Record<string, RegExp> = {
  registration:
    /\b(registrations?|register\w*|sign[- ]?ups?|signing up|enroll\w*|reserv\w*|apply|applications?)\b/i,
  opening:
    /\b(open\w*|reopen\w*|seasons?|begin\w*|began|start\w*|launch\w*|available|ready)\b/i,
  closure:
    /\b(clos(e|ed|es|ing|ure|ures)|shut\w*|unavailable|not available|detours?\w*|off[- ]limits)\b/i,
  schedule:
    /\b(hours?|schedul\w*|times?|chang\w*|moved?|delay\w*|late starts?|early releases?|now (open|close)s?)\b/i,
  school_calendar:
    /\b(no school|schools?|breaks?|late starts?|early releases?|non-student|days? off|classes)\b/i,
  snow: /\b(snow\w*|winter weather|ice|icy|delay\w*|clos\w*|cancel\w*)\b/i,
  new_playground:
    /\b(playgrounds?|play (areas?|structures?|equipment|features?)|play)\b/i,
  park_project:
    /\b(projects?|construction|improv\w*|renovat\w*|install\w*|design\w*|replac\w*|build\w*|work)\b/i,
  free_day: /\b(free|no (cost|charge|fee)|admission)\b/i,
  library: /\b(librar(y|ies))\b/i,
  safety:
    /\b(air quality|smoke|clos(e|ed|ure|ures)|advisor(y|ies)|caution|warnings?|alerts?|hazard\w*|unsafe|avoid)\b/i,
};

export function topicNamed(quotes: readonly string[], topic: string): boolean {
  const re = TOPIC_WORDS[topic];
  return !!re && quotes.some((q) => re.test(normalizeText(q)));
}

// --- Places for state and forest agencies --------------------------------------

/** Central Oregon places a statewide agency's quote must name. */
export const LOCAL_PLACES =
  /\b(bend|redmond|sisters|la pine|sunriver|terrebonne|prineville|madras|culver|tumalo|deschutes|crook county|jefferson county|central oregon|(us|u\.s\.|hwy|highway|or|oregon|route)[ -]?(97|20|126|26|242|372|46)\b|santiam pass|mt\.? bachelor|mount bachelor|cascade lakes|smith rock|newberry|paulina|ochoco|crooked river|lava (butte|lands)|black butte|suttle lake|hoodoo|tumalo|pilot butte|shevlin)\b/i;

/** Oregon and Northwest cities outside Central Oregon. */
export const FAR_PLACES =
  /\b(portland|salem|eugene|medford|corvallis|albany|ashland|grants pass|roseburg|klamath falls|hood river|the dalles|pendleton|astoria|seaside|cannon beach|newport|lincoln city|coos bay|florence|tillamook|beaverton|gresham|hillsboro|vancouver|seattle|boise|willamette valley|oregon coast)\b/i;

/** A statewide source's item: it must be about here, and only here. */
export function placeProblem(quotes: readonly string[]): string | null {
  const q = quotes.map(normalizeText).join(" ");
  const far = FAR_PLACES.exec(q);
  if (far) return `its quotes are about ${far[0]}, not Central Oregon`;
  if (!LOCAL_PLACES.test(q))
    return "its quotes name no Central Oregon place (a town, a county, a highway or a landmark here)";
  return null;
}

// --- Topics we never post ----------------------------------------------------

/** Never Bend family news, in our words, the quotes, or around them. */
export const BANNED_TOPICS: [RegExp, string][] = [
  [
    /\b(arrest\w*|police|sheriff'?s?|deput(y|ies)|suspects?|crimes?|criminal\w*|theft|thie(f|ves)|burglar\w*|robber(y|ies)|shooters?|shoot(ing|ings)\b(?!\s+(lanes?|stars?|range|practice|drills?|hoops?))|stabb\w*|assault\w*|homicides?|murder\w*|vandal\w*|jail\w*|indict\w*|investigat\w*|sex offenders?|charged with)/i,
    "crime or police",
  ],
  [
    /\b(lawsuits?|sued|judges?|rulings?|courthouse|court (case|order|ruling|date|hearing)s?|in court|trial)\b/i,
    "courts",
  ],
  [
    /\b(died|dies|death\w*|dead|killed|fatal\w*|tragic\w*|traged(y|ies)|drown\w*|obituar\w*|memorial service|funerals?|suicid\w*|overdos\w*|missing (child|children|person|boy|girl|teen|hiker))\b/i,
    "death or tragedy",
  ],
  [
    /\b(crash\w*|collisions?|wreck\w*|injur\w*|accidents?|hospitali[sz]ed|rescued?)\b/i,
    "accidents",
  ],
  [
    /\b(elections?|ballots?|vot(e|es|ed|ing|ers?)|candidates?|campaign\w*|recall|protest\w*|rally|rallies|republican\w*|democrat\w*|partisan|levy|levies|bonds? measures?|bond (vote|election|proposal)|measure \d+|school board)\b/i,
    "politics",
  ],
  [
    /\b(lockdowns?|threat\w*|shelter in place|evacuat\w*|wildfires?|bomb\w*|weapons?|guns?)\b/i,
    "threats or emergencies",
  ],
  [
    /\b(measles|outbreaks?|illness\w*|epidemic|pandemic|norovirus|whooping cough|pertussis)\b/i,
    "illness outbreaks",
  ],
];

export function bannedTopic(text: string): string | null {
  for (const [re, what] of BANNED_TOPICS) {
    const m = re.exec(text);
    if (m) return `${what} ("${m[0]}")`;
  }
  return null;
}

// --- Changes ------------------------------------------------------------------

/** Words that say the thing itself changed: the story doesn't stand. */
export const SERIOUS_CHANGE =
  /\b(postponed|cancel(?:l)?ed|cancel(?:l)?ations?|rescheduled|moved to|delayed|closed until further notice|until further notice|on hold|suspended|called off)\b/gi;
/** Words that say the page was edited (harmless alone; counted). */
export const EDIT_WORDS = /\b(updated?|revised|correction)\b/gi;

/** How much of the main content counts as the page's opening. */
export const OPENING_CHARS = 600;
/** How much of it the banned-topic scan reads (with the headlines). */
export const BANNED_OPENING_CHARS = 300;

/** The places a change would show: the headlines, the opening, near the quotes. */
function changePlaces(
  page: { main: string; heads?: readonly string[]; title?: string },
  quotes: readonly string[],
): string[] {
  const main = normalizeText(page.main);
  return [
    ...(page.heads ?? (page.title ? [page.title] : [])),
    main.slice(0, OPENING_CHARS),
    ...quotes.map((q) => blockAround(main, q) ?? ""),
  ];
}

/**
 * Does the page say the thing was postponed, canceled, rescheduled or
 * moved? In its headlines, its first 600 characters, or near a quote.
 * Then the story doesn't stand, at hand-in or later.
 */
export function seriousChange(
  page: { main: string; heads?: readonly string[]; title?: string },
  quotes: readonly string[],
): string | null {
  for (const text of changePlaces(page, quotes)) {
    const m = new RegExp(SERIOUS_CHANGE.source, "i").exec(text);
    if (m) return m[0].toLowerCase();
  }
  return null;
}

/** Every change or edit word in those places, counted (for the re-check). */
export function changeCounts(
  page: { main: string; heads?: readonly string[]; title?: string },
  quotes: readonly string[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const text of changePlaces(page, quotes))
    for (const re of [SERIOUS_CHANGE, EDIT_WORDS])
      for (const m of text.matchAll(new RegExp(re.source, "gi"))) {
        const w = m[0].toLowerCase();
        out[w] = (out[w] ?? 0) + 1;
      }
  return out;
}

/** Words whose count went up since the stored counts (or are new). */
export function moreChanges(
  before: Record<string, number> | readonly string[] | undefined,
  now: Record<string, number>,
): string[] {
  const was: Record<string, number> = Array.isArray(before)
    ? Object.fromEntries(before.map((w) => [w, 1]))
    : ((before as Record<string, number>) ?? {});
  return Object.entries(now)
    .filter(([w, n]) => n > (was[w] ?? 0))
    .map(([w]) => w);
}

// --- Our words against the quotes --------------------------------------------

const MONTH_DAY = new RegExp(
  `\\b(${MONTH_WORDS.join("|")})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)`,
  "gi",
);
const monthIndex = (w: string) =>
  MONTH_WORDS.findIndex((re) => new RegExp(`^${re}$`, "i").test(w)) + 1;
const WEEKDAY_TOKEN = new RegExp(`\\b${ANY_WEEKDAY}\\b(?!\\.?\\s*\\d)`, "gi");
const TIME_TOKEN =
  /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?![a-z])|\bnoon\b|\bmidnight\b/gi;
const PRICE_TOKEN = /\$\s?(\d+(?:\.\d{2})?)|\b(\d+)\s+dollars?\b/gi;
const FREE_WORDS =
  /\b(free|no cost|no charge|at no charge|no fee|at no (additional )?(cost|fee|charge))\b/i;
const SPELLED =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|dozens?|half a dozen)\b/i;
/** Who or what a price or "free" is for: the same group must be near it. */
const PRICE_NOUNS: [string, RegExp][] = [
  ["kids", /\b(kids?|child(ren)?|youth|ages? \d|under \d|toddlers?|teens?)\b/i],
  ["adults", /\b(adults?|grown-?ups?|parents?)\b/i],
  ["seniors", /\b(seniors?|older adults?|honored citizens?)\b/i],
  ["rentals", /\b(rentals?|rent|skates?|equipment)\b/i],
  [
    "admission",
    /\b(admission|entry|entrance|tickets?|day pass(es)?|drop-?in)\b/i,
  ],
  ["lessons", /\b(lessons?|class(es)?|camps?|programs?)\b/i],
  ["families", /\b(famil(y|ies)|household)\b/i],
  ["parking", /\b(parking)\b/i],
];
/** How close a price and its noun sit, in our words and in a quote. */
export const NOUN_SPAN = 40;
export const QUOTE_NOUN_SPAN = 60;

function nounsNear(text: string, at: number, len: number, span: number) {
  const w = text.slice(Math.max(0, at - span), at + len + span);
  return PRICE_NOUNS.filter(([, re]) => re.test(w)).map(([k]) => k);
}

/** Does some quote print `found` (a regex or test) with one of `nouns` near it? */
function quoteNear(
  quotes: readonly string[],
  find: RegExp,
  test: (hit: string) => boolean,
  nouns: string[],
): boolean {
  for (const raw of quotes)
    // Within one clause of the quote (sentences and "; " parts): a price
    // belongs to the people named next to it, not the next sentence's.
    for (const q of normalizeText(raw).split(/(?<=[.;!?])\s+(?=\S)/)) {
      for (const m of q.matchAll(new RegExp(find.source, "gi"))) {
        if (!test(m[0])) continue;
        if (!nouns.length) return true;
        // Who it's for comes before it in the clause ("Youth ... fee is $8").
        const near = nounsNear(
          q.slice(0, m.index),
          m.index,
          0,
          QUOTE_NOUN_SPAN,
        );
        if (nouns.some((n) => near.includes(n))) return true;
      }
    }
  return false;
}

/**
 * What our words claim that the quotes don't print: a date that isn't
 * the story's or a quote's; a weekday that isn't a story date's; a clock
 * time the quote with the story's date doesn't print (an "as of" story:
 * its anchoring quote); a price or "free" without the same price (or
 * "free") for the same people or thing in a quote; and spelled-out
 * numbers (write digits, so they're checked). Empty when it's all backed.
 */
export function claimProblems(
  ours: string,
  it: {
    when: NewsWhen;
    quotes: readonly string[];
    main?: string;
    slotDate?: string;
  },
): string[] {
  const out: string[] = [];
  const t = normalizeText(ours);
  const days = whenDays(it.when);
  const quotes = it.quotes.map(normalizeText);
  const all = quotes.join(" ");
  // (1) Dates and weekdays.
  for (const m of t.matchAll(MONTH_DAY)) {
    const mo = monthIndex(m[1]);
    const d = Number(m[2]);
    const ours = days.some(
      (x) => Number(x.slice(5, 7)) === mo && Number(x.slice(8, 10)) === d,
    );
    const quoted = printedDates(all).some(([a, b]) => a === mo && b === d);
    if (!ours && !quoted)
      out.push(`"${m[0]}" isn't the story's date or one your quotes print`);
  }
  for (const m of t.matchAll(WEEKDAY_TOKEN)) {
    const wd = weekdayIndex(m[1]);
    const ok =
      days.some((x) => weekdayOf(x) === wd) ||
      new RegExp(`\\b${WEEKDAY_WORDS[wd]}\\b`, "i").test(all);
    if (!ok)
      out.push(`"${m[0]}" isn't the story's day or one your quotes print`);
  }
  // (2) Clock times: from the quote that dates the story.
  const anchors =
    it.when.kind === "as_of"
      ? quotes.filter((q) =>
          it.main && it.slotDate
            ? asOfAnchor([q], it.main, it.slotDate) != null
            : printedDates(q).length > 0,
        )
      : quotes.filter((q) => days.some((d) => dateHits(q, d).length));
  for (const m of t.matchAll(TIME_TOKEN)) {
    const time = m[0].toLowerCase().replace(/\./g, "").replace(/\s+/g, " ");
    if (!anchors.some((q) => quoteHasTime(q.toLowerCase(), time)))
      out.push(
        `"${m[0].replace(/\.$/, "")}" isn't printed in the quote that gives the story's date`,
      );
  }
  // (3) Prices, for the same people or thing.
  for (const m of t.matchAll(PRICE_TOKEN)) {
    const price = `$${m[1] ?? m[2]}`;
    const nouns = nounsNear(t, m.index, m[0].length, NOUN_SPAN);
    if (
      !quoteNear(
        quotes,
        /\$\s?\d+(?:\.\d{2})?/,
        (hit) => quoteHasPrice(hit, price),
        nouns,
      )
    )
      out.push(
        `"${m[0]}" isn't in your quotes${nouns.length ? ` for ${nouns.join(" or ")}` : ""}`,
      );
  }
  // (4) Free, for the same people or thing.
  const free = new RegExp(FREE_WORDS.source, "gi");
  for (const m of t.matchAll(free)) {
    const nouns = nounsNear(t, m.index, m[0].length, NOUN_SPAN);
    if (!quoteNear(quotes, FREE_WORDS, () => true, nouns))
      out.push(
        `"${m[0]}" isn't in your quotes${nouns.length ? ` for ${nouns.join(" or ")}` : ""}`,
      );
  }
  // (6) Spelled-out numbers can't be checked.
  const sp = SPELLED.exec(t);
  if (sp)
    out.push(
      `"${sp[0]}": write numbers as digits (they're checked against your quotes)`,
    );
  return out;
}

// --- All of it, for one item --------------------------------------------------

export type FactsInput = {
  topic: string;
  town: string;
  when: NewsWhen;
  quotes: readonly string[];
  /** The source speaks for every town (a state or forest agency). */
  anyTown: boolean;
};

export type FactsPage = {
  main: string;
  title: string;
  heads?: readonly string[];
  publishedDay?: string | null;
};

/** The days `when` names. */
export function whenDays(w: NewsWhen): string[] {
  switch (w.kind) {
    case "on":
    case "starts":
    case "by":
      return [w.from];
    case "until":
      return [w.to];
    case "range":
      return [w.from, w.to];
    case "as_of":
      return [];
  }
}

/** The page's headlines and opening: never a banned topic there. */
export function headsBanned(page: FactsPage): string | null {
  return (
    [
      ...(page.heads ?? []),
      page.title,
      normalizeText(page.main).slice(0, BANNED_OPENING_CHARS),
    ]
      .map((x) => bannedTopic(x ?? ""))
      .find(Boolean) ?? null
  );
}

/**
 * What the page's main content must show for this story, or null when it
 * does: every quote in it, a sentence, the topic in the quote that prints
 * the story's date, every date with its year and weekday, an "as of"
 * story anchored in the last 45 days, a page not published 9 months
 * before its date, a Central Oregon place for a statewide source, no
 * "postponed" or "canceled" (headlines, opening, near the quotes), and no
 * banned topic in the headlines, the opening or around the quotes.
 */
export function factsProblem(
  it: FactsInput,
  page: FactsPage,
  slotDate: string,
): string | null {
  const main = normalizeText(page.main);
  if (main.length < 40)
    return "the page's main content couldn't be found (menus and footers don't count)";
  for (const q of it.quotes)
    if (!main.includes(normalizeText(q)))
      return `"${q.slice(0, 60)}..." isn't in the page's main content (menus, headers, footers and related stories don't count)`;
  if (!hasSubstance(it.quotes, it.topic))
    return "no quote is a sentence of 40 characters or more (a list of names or a menu line proves nothing)";
  if (!topicNamed(it.quotes, it.topic))
    return `no quote says what a ${it.topic.replace("_", " ")} item is about`;
  const days = whenDays(it.when);
  if (it.when.kind === "as_of") {
    const p = asOfProblem(it.quotes, page, slotDate);
    if (p) return p;
  } else {
    for (const d of days) {
      const by = it.quotes.filter((q) => dateHits(normalizeText(q), d).length);
      if (!by.length)
        return `no quote prints ${d} (month and day, with the right weekday if it names one). Every date needs the source's own words`;
      if (!by.some((q) => yearHolds(q, d, page.main, slotDate)))
        return `the quote for ${d} is from another year (the year printed with it, or near it, isn't ${d.slice(0, 4)})`;
    }
    // The quote that prints the story's date says what it is.
    const re = TOPIC_WORDS[it.topic];
    if (
      re &&
      !it.quotes.some(
        (q) =>
          dateHits(normalizeText(q), days[0]).length &&
          re.test(normalizeText(q)),
      )
    )
      return `the quote that prints ${days[0]} doesn't say what a ${it.topic.replace("_", " ")} item is about (put the topic and the date in one quote)`;
  }
  // A page from long before its date is last year's page.
  const pub = page.publishedDay ?? null;
  const ref = days[0] ?? slotDate;
  if (pub && daysBetween(pub, ref) > STALE_PAGE_DAYS)
    return `the page was published ${pub}, more than 9 months before ${ref}: last year's news`;
  if (it.anyTown) {
    const p = placeProblem(it.quotes);
    if (p) return p;
  }
  const changed = seriousChange(page, it.quotes);
  if (changed) return `the page says "${changed}"`;
  const banned =
    headsBanned(page) ??
    it.quotes
      .map((q) => bannedTopic(blockAround(page.main, q) ?? ""))
      .find(Boolean) ??
    null;
  if (banned)
    return `${banned} is on the page next to it; never Bend family news`;
  return null;
}
