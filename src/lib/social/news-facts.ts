import { addDays, daysBetween, weekdayOf } from "@/lib/news/time";
import { normalizeText, quoteHasPrice } from "@/lib/news/validate";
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
  // "Monday the 8th" with this date's day: a weekday that isn't the
  // date's own says the quote is about another year (or month).
  for (const x of q.matchAll(
    new RegExp(
      `\\b${ANY_WEEKDAY}\\.?,?\\s+the\\s+${d}(?:st|nd|rd|th)\\b`,
      "gi",
    ),
  ))
    if (weekdayIndex(x[1]) !== real) return [];
  const month = new RegExp(
    `(?:\\b${ANY_WEEKDAY}\\.?,?\\s+)?\\b${MONTH_WORDS[m - 1]}\\.?\\s+${d}(?:st|nd|rd|th)?(?!\\d)(?:,?\\s+(\\d{4})\\b)?(?:\\s*\\(\\s*${ANY_WEEKDAY}\\.?\\s*\\)|,\\s+${ANY_WEEKDAY}\\b)?`,
    "gi",
  );
  for (const x of q.matchAll(month)) {
    // A weekday before ("Tuesday, Dec. 8") or after ("Dec. 8 (Tuesday)").
    const wd = x[1] ?? x[3] ?? x[4];
    if (wd && weekdayIndex(wd) !== real) continue;
    out.push({ year: x[2] ? Number(x[2]) : null });
  }
  // The end of a range in its month: "Dec. 14-18, 2026" prints Dec 18.
  for (const x of q.matchAll(
    new RegExp(
      `\\b${MONTH_WORDS[m - 1]}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:[-–]|to|through|thru)\\s*${d}(?:st|nd|rd|th)?\\b(?!\\d|${HOUR_NEXT})(?:,?\\s+(\\d{4})\\b)?`,
      "gi",
    ),
  ))
    if (Number(x[1]) < d) out.push({ year: x[2] ? Number(x[2]) : null });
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

/** A page as the year check reads it. */
export type YearPage = {
  main: string;
  /** Where each heading starts in the main content (news-page.ts). */
  headAt?: readonly number[];
  publishedDay?: string | null;
};

/** The page's publish day vouches for a date's year: within 9 months before it. */
function pubVouches(pub: string | null | undefined, date: string): boolean {
  return (
    !!pub &&
    pub <= addDays(date, 30) &&
    daysBetween(pub, date) <= STALE_PAGE_DAYS
  );
}

/**
 * Is a date's year right? A year printed with it must match
 * (quotePrintsDate). With none printed with it, the year comes from the
 * quote itself ("the 2026-27 season ... Dec. 8"), else from its section:
 * the last year printed between the nearest heading and the quote ("2026-
 * 2027 No School Dates ... December 21"). A later year is fine there (a
 * "Winter/Spring 2027" list), an older one isn't (last year's page). With
 * no year in the quote or its section, the page's own publish day must
 * vouch for it (published within 9 months before). A January or February
 * date under the year before (a December-to-January calendar) needs that
 * publish day too. A year somewhere else on the page proves nothing.
 */
export function yearHolds(
  quote: string,
  date: string,
  page: string | YearPage,
  // Kept for callers; the year never comes from the post's own date.
  _slotDate?: string,
): boolean {
  void _slotDate;
  const p: YearPage = typeof page === "string" ? { main: page } : page;
  const y = Number(date.slice(0, 4));
  const q = normalizeText(quote);
  const hits = dateHits(q, date);
  if (!hits.length) return false;
  if (hits.some((h) => h.year === y)) return true;
  if (hits.every((h) => h.year != null)) return false;
  const t = normalizeText(p.main);
  const at = t.indexOf(q);
  if (at < 0) return false;
  let found = yearsIn(q).flatMap((x) => x.years);
  if (!found.length) {
    const head = Math.max(0, ...(p.headAt ?? []).filter((h) => h <= at));
    const mentions = yearsIn(t.slice(head, at));
    found = mentions.length ? mentions[mentions.length - 1].years : [];
  }
  const pub = pubVouches(p.publishedDay, date);
  if (!found.length) return pub;
  if (found.some((x) => x >= y)) return true;
  const month = Number(date.slice(5, 7));
  return month <= 2 && found.includes(y - 1) && pub;
}

/** The month-and-day dates a quote prints, as [month, day]. */
function printedDates(quote: string): [number, number][] {
  const q = normalizeText(quote);
  // Every day of every run: "Dec. 14-18" prints Dec 14 through Dec 18.
  // Every day of every run: "Dec. 14-18" prints Dec 14 through Dec 18,
  // except a day the page names after "except" ("except Dec. 16").
  const seqs = daySeqs(q);
  const except = new Set(
    seqs
      .filter((s) => /\bexcept(?:\s+(?:for|on))?\s*$/i.test(q.slice(0, s.at)))
      .flatMap((s) => s.days.map(dayKey)),
  );
  const out: [number, number][] = seqs
    .flatMap((s) => s.days)
    .filter((x) => !except.has(dayKey(x)));
  for (const x of q.matchAll(/(?:^|[^\d/])(\d{1,2})\/(\d{1,2})(?![\d])/g))
    out.push([Number(x[1]), Number(x[2])]);
  return out.filter(([m, d]) => m >= 1 && m <= 12 && d >= 1 && d <= 31);
}

/** Month names for messages ("Dec 19"). */
const MONTH_NAMES = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(
  " ",
);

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
  main: string | YearPage,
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
  page: YearPage,
  slotDate: string,
): string | null {
  const pub = page.publishedDay ?? null;
  if (pub && pub <= slotDate && pub >= addDays(slotDate, -AS_OF_BACK_DAYS))
    return null;
  if (asOfAnchor(quotes, page, slotDate)) return null;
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
    /\b(arrest\w*|police|sheriff'?s?|deput(y|ies)|suspects?|crimes?|criminal\w*|theft|thie(f|ves)|burglar\w*|robber(y|ies)|shooters?|shoot(ing|ings)\b(?!\s+(lanes?|stars?|range|practice|drills?|hoops?))|stabb\w*|assault\w*|homicides?|murder\w*|vandal\w*|jail\w*|indict\w*|under investigation|criminal investigation|investigators?|detectives?|sex offenders?|charged with)\b/i,
    "crime or police",
  ],
  [
    // Whole words only: "trial" alone is a free trial class.
    /\b(lawsuits?|sued|judges?|rulings?|courthouse|court (case|order|ruling|date|hearing)s?|in court|on trial|stand trial|trial date|jury)\b/i,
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
    /\b(lockdowns?|threat\w*|shelter in place|evacuat\w*|wildfires?|bomb\w*|weapons?|(?<!\b(?:water|nerf|glue|squirt|snow|radar|nail|spray|bubble|foam) )guns?)\b/i,
    "threats or emergencies",
  ],
  [
    /\b(measles|outbreaks?|illness\w*|epidemic|pandemic|norovirus|whooping cough|pertussis)\b/i,
    "illness outbreaks",
  ],
];

/**
 * What a topic may say that's banned elsewhere: a safety notice about
 * wildfire smoke or air quality is the news (not the fire itself).
 */
const TOPIC_OK: Record<string, RegExp> = {
  safety:
    /\b(wildfire smoke|smoke from (?:the |nearby |regional )?wildfires?|wildfire season smoke)\b/gi,
};

export function bannedTopic(text: string, topic?: string): string | null {
  const ok = topic ? TOPIC_OK[topic] : undefined;
  const t = ok ? text.replace(new RegExp(ok.source, "gi"), " ") : text;
  for (const [re, what] of BANNED_TOPICS) {
    const m = re.exec(t);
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
/**
 * Change words that are the story itself for a topic: a closure "until
 * further notice", a schedule "moved to" the gym, an opening "delayed".
 */
export const CHANGE_OK: Record<string, RegExp> = {
  closure: /^(closed until further notice|until further notice)$/,
  schedule: /^(moved to|delayed)$/,
  opening: /^delayed$/,
};
const changeOk = (w: string, topic?: string) =>
  !!topic && !!CHANGE_OK[topic]?.test(w.toLowerCase());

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
  topic?: string,
): string | null {
  for (const text of changePlaces(page, quotes))
    for (const m of text.matchAll(new RegExp(SERIOUS_CHANGE.source, "gi")))
      if (!changeOk(m[0], topic)) return m[0].toLowerCase();
  return null;
}

/** Every change or edit word in those places, counted (for the re-check). */
export function changeCounts(
  page: { main: string; heads?: readonly string[]; title?: string },
  quotes: readonly string[],
  topic?: string,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const text of changePlaces(page, quotes))
    for (const re of [SERIOUS_CHANGE, EDIT_WORDS])
      for (const m of text.matchAll(new RegExp(re.source, "gi"))) {
        const w = m[0].toLowerCase();
        if (changeOk(w, topic)) continue;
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
/**
 * A clock time in our words: "6 am", "6:45 p.m.", "noon", "18:00", "6 in
 * the morning", "6 o'clock". Each is checked to the minute (newsTimeIn).
 */
const TIME_TOKEN =
  /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)(?![a-z])|\bnoon\b|\bmidnight\b|\b\d{1,2}:\d{2}\b|\b\d{1,2}\s+(?:o'clock|in the (?:morning|afternoon|evening)|at night)\b/gi;

/** "a.m." or "pm" as 0 or 12 hours, or null. */
const meridiem = (s: string | undefined) =>
  !s
    ? null
    : /morning/i.test(s)
      ? 0
      : /afternoon|evening|night/i.test(s)
        ? 12
        : /^a/i.test(s)
          ? 0
          : /^p/i.test(s)
            ? 12
            : null;

/** A time as minutes after midnight: hour, minutes (":00" is none) and a.m./p.m. */
function minutesOf(h: number, m: number, mer: number | null): number | null {
  if (m > 59) return null;
  if (mer == null) return h <= 23 ? h * 60 + m : null;
  if (h < 1 || h > 12) return null;
  return ((h % 12) + mer) * 60 + m;
}

/**
 * Every clock time a text prints, as minutes after midnight. A range
 * shares its a.m./p.m. ("4:00-6:00 p.m." is 4 pm and 6 pm); a bare
 * "18:00" is 24-hour; a bare "6:00" with no a.m./p.m. is no time at all.
 */
/** Open on a day ("opens", "open until 2 p.m."). */
const OPEN_WORDS = /\b(?:re)?open(?:s|ed|ing)?\b/i;
/** Closed on a day ("closed", "closure", "closes for"); "closes at 2" is an hour. */
const CLOSED_WORDS =
  /\bclosed\b|\bclosures?\b|\bcloses? (?:for|on|all)\b|\bshut(?:s|ting)?\b|\bno (?:skating|swimming|swim|school|classes)\b|\bcancel(?:l)?ed\b/i;

/**
 * Open or closed at a point in a sentence: its own piece (split at ";",
 * ",", "and", "but") when that says exactly one; else the nearest open or
 * closed word before it. Null when nothing says.
 */
function polarityAt(c: string, at: number): "open" | "closed" | null {
  let start = 0;
  let end = c.length;
  for (const s of c.matchAll(/[;,]|\band\b|\bbut\b/gi)) {
    if (s.index < at) start = s.index + s[0].length;
    else {
      end = s.index;
      break;
    }
  }
  const piece = c.slice(start, end);
  const open = OPEN_WORDS.test(piece);
  const closed = CLOSED_WORDS.test(piece);
  if (open !== closed) return open ? "open" : "closed";
  if (open) return null;
  // Hours on that day ("Dec. 31: 5:30 a.m.-6 p.m."): it's open.
  if (new RegExp(TIME_TOKEN.source, "i").test(piece)) return "open";
  const last = (re: RegExp) =>
    Math.max(
      -1,
      ...[...c.slice(0, at).matchAll(new RegExp(re.source, "gi"))].map(
        (m) => m.index,
      ),
    );
  const o = last(OPEN_WORDS);
  const x = last(CLOSED_WORDS);
  return o < 0 && x < 0 ? null : o > x ? "open" : "closed";
}

/**
 * Words that make a number next to them an hour ("from 9", "9 to", "at 6",
 * "6 -", "opens 9"): with no a.m. or p.m. of its own, it's refused.
 */
const HOUR_WORDS = new Set(
  "from at until til till 'til to through thru by starts opens closes doors between - – up after before around about past @ ish".split(
    " ",
  ),
);
/** Joining words that make a number an hour when another hour is beside them ("6 & 8 pm", "6, 7 and 8 pm"). */
const HOUR_JOINS = new Set("and or & / ,".split(" "));
/** "half past 6", "quarter to 7": never a time we can check. */
const FRACTION_TIME = /\b(?:half|quarter)\s+(?:past|to|after|til|till|of)\b/i;
/**
 * A line's pieces: split at ";", ",", "and", "but", and before each new
 * date ("Dec. 24 from 9 a.m.-2 p.m. and Dec. 31 from 5:30 a.m.-6 p.m."
 * is two). A time range's two ends, and a time with what it's for, come
 * from one piece.
 */
function piecesOf(c: string): string[] {
  // A time range ("between 6 and 8 p.m.") stays whole.
  const masked = c.replace(TIME_RANGE, (m) =>
    m.replace(/[,;]|\band\b/gi, (x) => "~".repeat(x.length)),
  );
  const out: string[] = [];
  let from = 0;
  const cut = (to: number, next: number) => {
    const piece = c.slice(from, to);
    // A second date starts a new piece.
    const dates = [
      ...piece.matchAll(
        new RegExp(`\\b(?:${MONTH_WORDS.join("|")})\\.?\\s+\\d`, "gi"),
      ),
    ];
    let at = 0;
    for (const d of dates.slice(1)) {
      out.push(piece.slice(at, d.index));
      at = d.index;
    }
    out.push(piece.slice(at));
    from = next;
  };
  for (const m of masked.matchAll(/[;,]|\band\b|\bbut\b/gi))
    cut(m.index, m.index + m[0].length);
  cut(c.length, c.length);
  return out.filter((p) => p.trim());
}

/**
 * The words a time belongs to: its own piece, and the pieces before it
 * back to the last one with a time of its own ("Registration ... opens
 * Tuesday, Dec. 8 at 6 a.m." is one; "Doors at 6 p.m., show at 7 p.m."
 * is two).
 */
function timeRegion(pieces: readonly string[], k: number): string {
  let region = pieces[k];
  for (let j = k - 1; j >= 0; j--) {
    // A piece that's only a time is a list sibling ("at 6 a.m., 7 p.m.
    // and 8 p.m."): the words before it still count.
    const words = pieces[j]
      .replace(new RegExp(TIME_TOKEN.source, "gi"), " ")
      .replace(/\b(?:at|from|and|or)\b|[^\w]/gi, " ")
      .trim();
    if (timesIn(pieces[j]).length && words) break;
    region = `${pieces[j]} ${region}`;
  }
  return region;
}
/** What a time is for, by the words that name it: the page's piece names it too. */
const TIME_SUBJECTS = [
  /\bsign[- ]?ups?\b|\bregist\w*/i,
  /\bdoors?\b/i,
  /\bshows?\b|\bperformances?\b/i,
  /\bskat\w*/i,
  /\bswim\w*/i,
];

/**
 * A date, or a list of them ("Tuesday, Dec. 8", "Dec 6, 7 and 8"): its day
 * numbers are never hours. A number with a.m. or p.m. after it is a time,
 * not another day ("Dec. 2 and 4 p.m.").
 */
/** A time right after a number: it's an hour, not a day. */
const TIME_NEXT =
  "(?::\\d|\\b[ap]\\.?\\s?m\\b|noon|o'clock|in the (?:morning|afternoon|evening)|at night)";
/** A time after a number, right away or through a range word ("9 until 2 in the afternoon"): the number is an hour. */
const HOUR_NEXT = `\\s*(?:(?:[-–]|to|until|till|til|thru|through|and|or|&|\\/|up to)\\s*\\d{1,2}(?::\\d\\d)?\\s*)?${TIME_NEXT}`;
/** After a listed day: a range word or a time makes it an hour ("Dec 24, 9 until close"). */
const LIST_NEXT = `(?:\\s*(?:until|till|til|thru|through|from)\\b|${HOUR_NEXT})`;
const DATE_RUN = new RegExp(
  `(?:\\b(?:${WEEKDAY_WORDS.join("|")})\\.?,?\\s+)?\\b(?:${MONTH_WORDS.join("|")})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?:\\s*(?:[-–]|to|through|thru)\\s*\\d{1,2}(?:st|nd|rd|th)?\\b(?!\\s*${TIME_NEXT}))?(?:(?:\\s*,\\s*|\\s+and\\s+)\\d{1,2}(?:st|nd|rd|th)?\\b(?!${LIST_NEXT}))*`,
  "gi",
);

/**
 * Days that run on from a date: "Dec. 14-18", "Dec. 14 through Dec. 18",
 * "Dec 12 and 19", "Dec 6, 7 and 8". A number with a time right after it
 * (directly, or through "to 8 p.m.") is an hour, never another day.
 */
const MONTHS_RE = MONTH_WORDS.join("|");
const DAY_NUM = "\\d{1,2}(?:st|nd|rd|th)?\\b(?:,?\\s*20\\d{2}\\b)?";
/** Words between a run's days: a list ("and", ",") or a range ("-", "to", "until"). */
const LIST_SEP = "(?:,|&|\\band\\b)";
const RANGE_SEP =
  "(?:[-–]|\\bto\\b|\\bthrough\\b|\\bthru\\b|\\buntil\\b|\\btill?\\b)";
/** A later day's own weekday and month ("through Friday, Dec. 18"). */
const NEXT_DAY = `(?:(?:${WEEKDAY_WORDS.join("|")})\\.?,?\\s+)?(?:(?:${MONTHS_RE})\\.?\\s+)?`;
const DAY_SEQ = new RegExp(
  `\\b(${MONTHS_RE})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s*20\\d{2}\\b)?((?:\\s*${LIST_SEP}\\s*${NEXT_DAY}${DAY_NUM}(?!${LIST_NEXT})|\\s*${RANGE_SEP}\\s*${NEXT_DAY}${DAY_NUM}(?!${HOUR_NEXT}))*)`,
  "gi",
);

/** A month and day, and the days of a range between two of them. */
type MonthDay = [number, number];
const dayKey = ([m, d]: MonthDay) => m * 100 + d;

/** Every day from `a` to `b` (across a month end too). */
function daysBetweenMD(a: MonthDay, b: MonthDay): MonthDay[] {
  const y = b[0] < a[0] ? 2027 : 2026;
  const out: MonthDay[] = [];
  let t = Date.UTC(2026, a[0] - 1, a[1]);
  const end = Date.UTC(y, b[0] - 1, b[1]);
  for (let n = 0; t <= end && n < 400; n++, t += 86_400_000) {
    const x = new Date(t);
    out.push([x.getUTCMonth() + 1, x.getUTCDate()]);
  }
  return out;
}

/**
 * The dated runs in a text: each run's own words, every day it names
 * (a range's days in between too), and its ranges as [first, last].
 * "between Dec. 14 and Dec. 18" is a range, like "Dec. 14 until 18".
 */
export function daySeqs(text: string): {
  text: string;
  at: number;
  days: MonthDay[];
  ranges: [MonthDay, MonthDay][];
}[] {
  return [...text.matchAll(DAY_SEQ)].map((m) => {
    let prev: MonthDay = [monthIndex(m[1]), Number(m[2])];
    const days: MonthDay[] = [prev];
    const ranges: [MonthDay, MonthDay][] = [];
    let between = /\bbetween\s*$/i.test(text.slice(0, m.index));
    for (const it of m[3].matchAll(
      new RegExp(
        `\\s*(,|&|and|[-–]|to|through|thru|until|till?)\\s*(?:(?:${WEEKDAY_WORDS.join("|")})\\.?,?\\s+)?(?:(${MONTHS_RE})\\.?\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s*20\\d{2}\\b)?`,
        "gi",
      ),
    )) {
      const cur: MonthDay = [
        it[2] ? monthIndex(it[2]) : prev[0],
        Number(it[3]),
      ];
      if (
        /^(?:[-–]|to|through|thru|until|till?)$/i.test(it[1]) ||
        (between && /^and$/i.test(it[1]))
      ) {
        ranges.push([prev, cur]);
        days.push(...daysBetweenMD(prev, cur).slice(1));
      } else days.push(cur);
      between = false;
      prev = cur;
    }
    return { text: m[0], at: m.index, days, ranges };
  });
}

/** "6-8 p.m.", "6:00–8:00 pm", "6 and 8 pm", "6 to 8 in the evening": two times sharing one a.m./p.m. */
const TIME_RANGE =
  /\b(\d{1,2})(?::(\d{2}))?\s*(?:-|–|to|and|until|till|til|thru|through)\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?|in the (?:morning|afternoon|evening)|at night)(?![a-z])/gi;

/**
 * The time ranges a text prints, each as its two times, or null when it
 * crosses noon or midnight with one a.m./p.m. for both ("11-1 p.m.": which
 * 11?), which is never guessed.
 */
export function timeRanges(
  text: string,
): { text: string; times: [number, number] | null }[] {
  return [...text.matchAll(TIME_RANGE)].map((g) => {
    const mer = meridiem(g[5]);
    const [h1, h2] = [Number(g[1]), Number(g[3])];
    const a = minutesOf(h1, Number(g[2] ?? 0), mer);
    const b = minutesOf(h2, Number(g[4] ?? 0), mer);
    const crosses = h1 % 12 > h2 % 12;
    return {
      text: g[0],
      times: a == null || b == null || crosses ? null : [a, b],
    };
  });
}

export function timesIn(text: string): number[] {
  const out: number[] = [];
  // Dates first: "Dec. 1 until 3 p.m." is 3 p.m., never 1 to 3.
  const dateless = text.replace(DATE_RUN, " ");
  for (const r of timeRanges(dateless)) if (r.times) out.push(...r.times);
  const t = dateless.replace(TIME_RANGE, " ");
  for (const m of t.matchAll(
    /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)(?![a-z])|\b(noon)\b|\b(midnight)\b|\b(\d{1,2}):(\d{2})\b|\b(\d{1,2})\s+(?:(o'clock)|in the (morning)|in the (afternoon|evening)|at (night))\b/gi,
  )) {
    let x: number | null = null;
    if (m[1]) x = minutesOf(Number(m[1]), Number(m[2] ?? 0), meridiem(m[3]));
    else if (m[4]) x = 12 * 60;
    else if (m[5]) x = 0;
    else if (m[6] && Number(m[6]) >= 13)
      x = minutesOf(Number(m[6]), Number(m[7]), null);
    else if (m[8])
      x = m[10]
        ? minutesOf(Number(m[8]), 0, 0)
        : m[12] && Number(m[8]) === 12
          ? 0 // "12 at night" is midnight
          : m[11] || m[12]
            ? minutesOf(Number(m[8]), 0, 12)
            : null;
    if (x != null) out.push(x);
  }
  return out;
}

/**
 * Does a quote print this exact time: the same hour, minutes and
 * a.m./p.m. ("6 am" is "6:00 a.m.", never "6 p.m." or "6:45 a.m.")?
 * The newsletter's quoteHasTime is looser; this is Bend family news's.
 */
export function newsTimeIn(quote: string, time: string): boolean {
  const want = timesIn(time);
  if (want.length !== 1) return false;
  return timesIn(normalizeText(quote)).includes(want[0]);
}
const PRICE_TOKEN = /\$\s?(\d+(?:\.\d{2})?)|\b(\d+)\s+dollars?\b/gi;
const FREE_WORDS =
  /\b(free|no cost|no charge|at no charge|no fee|at no (additional )?(cost|fee|charge))\b/i;
/**
 * Spelled-out numbers (write digits, so they're checked). "One" as a
 * pronoun ("borrow one", "no one", "one of the pools") isn't a number.
 */
const SPELLED =
  /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|dozens?|half a dozen)\b|(?<!\b(?:no|any|every|each|this|that|the|which|borrow|bring|grab|get|pick|take|rent|buy|need|have|someone|anyone|everyone|only)\s)\bone\b(?!\s+(?:of|another|more|by|at a time)\b|-)/i;
/** Who or what a price or "free" is for: the same group must be its own. */
const PRICE_NOUNS: [string, RegExp][] = [
  [
    "kids",
    /\b(kids?|child(ren)?|youth|ages? \d|under \d|toddlers?|teens?|babies|infants?)\b/i,
  ],
  ["adults", /\b(adults?|grown-?ups?|parents?)\b/i],
  ["seniors", /\b(seniors?|older adults?|honored citizens?)\b/i],
  ["rentals", /\b(rentals?|rent|equipment)\b/i],
  [
    "admission",
    /\b(admission|entry|entrance|tickets?|day pass(es)?|drop-?in)\b/i,
  ],
  ["lessons", /\b(lessons?|class(es)?|camps?|programs?)\b/i],
  ["families", /\b(famil(y|ies)|household)\b/i],
  ["parking", /\b(parking)\b/i],
];
/** The ages a group is held to: "(3-18)", "under 3", "ages 5 to 12", "80+". */
const AGE_QUAL =
  /\(\s*(\d{1,2})\s*(?:\+|[-–]\s*(\d{1,2}))?\s*\)|\bunder\s+(\d{1,2})\b|\bages?\s+(\d{1,2})(?:\s*(?:[-–]|to|through)\s*(\d{1,2}))?|\b(\d{1,2})\s*(?:years?(?:\s+old)?\s*)?(?:and|&)\s+(?:under|younger|up|older)\b|\b(\d{1,2})\+/gi;
/** "with a paying adult": a condition, not who the price is for. */
/** Conditions on a price our words must carry when the page gives them. */
const PRICE_CONDITIONS = [
  /\bpa(?:id|ying|yed)\b|\baccompan\w*/i,
  /\bwith (?:an? )?adults?(?: skaters?)?\b/i,
  /\bdonations?\b/i,
  /\bpass ?holders?\b/i,
  /\bnon-?members?\b/i,
  /(?<!non-?)\bmembers?\b/i,
  /\bnon-?residents?\b|\bout-of-district\b/i,
  /(?<!non-?)\bresidents?\b|\bin-district\b/i,
];
const CONDITION =
  /\bwith (?:a |an |one |their |your )?(?:pay(?:ing|ed) [\w-]+|(?:adult|grown-?up|parent|guardian)s?\b)|\b(?:when|if) (?:an? )?(?:adult|parent|grown-?up)s? (?:accompan\w+|pays?)\b[^.;]*|\baccompanied by [^.;]*/gi;

/** Abbreviations a period doesn't end a sentence after. */
const ABBREV =
  /\b(?:st|mt|ave|blvd|rd|dr|mr|mrs|ms|no|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|u\.s|inc|ft|vs|etc|approx)\.$/i;
/** A listing item's head: "Juniper Swim & Fitness Center:", "December 24:". */
const ITEM_HEAD = new RegExp(
  `(?<!(?:^|\\s)(?:[A-Z][\\w'’.-]*|&|and|of|the|at))\\s+(?=(?:[A-Z][\\w'’.-]*(?:\\s+(?:[A-Z][\\w'’.-]*|&|and|of|the|at)){0,5}|(?:(?:${WEEKDAY_WORDS.join("|")})\\.?,?\\s+)?(?:${MONTH_WORDS.join("|")})\\.?\\s+\\d{1,2}(?:\\s*[-–]\\s*\\d{1,2})?):\\s)`,
  "g",
);

/**
 * A text's clauses: its sentences, "; " parts, and the items of a listing
 * ("District Office: ... 6:00 a.m. (Dec. 8 only) Juniper Swim & Fitness
 * Center: ... 5:30 a.m."). A fact belongs to the clause it's printed in.
 */
/** A day in a stretch of text: a month and a number, or a weekday. */
const HAS_DAY = new RegExp(
  `\\b(?:${MONTH_WORDS.join("|")})\\.?\\s+\\d|\\b(?:${WEEKDAY_WORDS.join("|")})\\b`,
  "i",
);
/** A weekday or month starting the text: a day that goes with the time before it. */
const DAY_AFTER = new RegExp(
  `^(?:${WEEKDAY_WORDS.join("|")}|${MONTH_WORDS.join("|")})\\b(?![^:.]{0,14}:)`,
  "i",
);

export function clausesOf(text: string): string[] {
  const t = normalizeText(text);
  const out: string[] = [];
  let from = 0;
  for (const m of t.matchAll(/([.;!?])\s+(?=[A-Z0-9"“$])/g)) {
    const end = m.index + 1;
    if (m[1] === "." && ABBREV.test(t.slice(from, end))) continue;
    // "at 11 a.m. Saturday, Dec. 12": a time and its day stay together,
    // unless the time already has a day of its own (an hours listing:
    // "Dec. 26: 1-4 p.m. Dec. 27: 10 a.m.-6 p.m." is two rows).
    if (
      /[ap]\.m\.$/i.test(t.slice(from, end)) &&
      DAY_AFTER.test(t.slice(m.index + m[0].length)) &&
      !HAS_DAY.test(t.slice(from, end))
    )
      continue;
    out.push(t.slice(from, end));
    from = end;
  }
  out.push(t.slice(from));
  return out
    .flatMap((c) => c.split(ITEM_HEAD))
    .map((c) => c.trim())
    .filter(Boolean);
}

/**
 * One group a price is for: the words that named it, the age limits it's
 * held to ("under 3", "5 and under": always part of the claim), and the
 * ages that define it ("Youth (3-18)": implied by the same word).
 */
type Group = {
  group: string;
  words: Set<string>;
  limits: number[];
  ranges: number[];
};

/** The groups named in a stretch of text, each with its ages. */
function groupsIn(text: string): Group[] {
  const t = text.replace(CONDITION, " ");
  const nouns: { group: string; word: string; at: number; end: number }[] = [];
  for (const [group, re] of PRICE_NOUNS)
    for (const m of t.matchAll(new RegExp(re.source, "gi")))
      nouns.push({
        group,
        word: m[0].toLowerCase().replace(/s$/, ""),
        at: m.index,
        end: m.index + m[0].length,
      });
  nouns.sort((a, b) => a.at - b.at);
  const out = new Map<string, Group>();
  for (const n of nouns) {
    const g = out.get(n.group) ?? {
      group: n.group,
      words: new Set<string>(),
      limits: [],
      ranges: [],
    };
    // "under 3" names an age, not a word for the group.
    if (/^[a-z-]+$/.test(n.word)) g.words.add(n.word);
    out.set(n.group, g);
  }
  for (const q of t.matchAll(AGE_QUAL)) {
    // An age belongs to the group named just before it ("Youth (3-18)",
    // "Children under 3"), or the one it names itself.
    const owner =
      [...nouns].reverse().find((n) => n.end <= q.index) ??
      nouns.find((n) => n.at === q.index);
    if (!owner) continue;
    const g = out.get(owner.group)!;
    const limit = [q[3], q[6]].filter(Boolean).map(Number);
    const range = [q[1], q[2], q[4], q[5], q[7]].filter(Boolean).map(Number);
    g.limits.push(...limit);
    g.ranges.push(...range);
  }
  // "Kids 3-12": the ages are part of the claim, even in the page's own word.
  const kids = out.get("kids");
  if (kids)
    for (const k of t.matchAll(
      /\b(?:kids?|children|youth|teens?)\s+(\d{1,2})\s*[-–]\s*(\d{1,2})\b/gi,
    ))
      kids.limits.push(Number(k[1]), Number(k[2]));
  return [...out.values()];
}

/** Numbers printed in a text (for an age limit our words must carry). */
const numbersIn = (t: string) =>
  new Set([...t.matchAll(/\d{1,3}/g)].map((m) => Number(m[0])));

/** Where prices and "free" sit in a clause, in order. */
function priceHits(c: string): { at: number; end: number; hit: string }[] {
  const out: { at: number; end: number; hit: string }[] = [];
  for (const re of [PRICE_TOKEN, FREE_WORDS])
    for (const m of c.matchAll(new RegExp(re.source, "gi")))
      out.push({ at: m.index, end: m.index + m[0].length, hit: m[0] });
  return out.sort((a, b) => a.at - b.at);
}

/** A piece of a price's words that only names groups and their ages ("adults", "seniors 65+"). */
function onlyGroups(p: string): boolean {
  let rest = p.replace(AGE_QUAL, " ");
  for (const [, re] of PRICE_NOUNS)
    rest = rest.replace(new RegExp(re.source, "gi"), " ");
  return (
    rest.replace(/\b(?:the|all|a|an|for|per|each)\b|[^\w]/gi, " ").trim() ===
      "" && p.trim() !== ""
  );
}

/**
 * A price's own words after it: the first piece (to a comma, semicolon,
 * "and" or "or"), then any that follow while they only name more groups
 * ("$5 for kids and adults", "$8 for adults or seniors 65+"). Before
 * another price, the last group-only piece is that price's label, never
 * this one's ("kids $5, adults $10"). An age ("12 and under") stays whole.
 */
function ownAfter(after: string, last: boolean): string {
  const masked = after.replace(AGE_QUAL, (m) =>
    m.replace(/\band\b|&|,/gi, (x) => "~".repeat(x.length)),
  );
  const cuts = [...masked.matchAll(/[,;]|\band\b|\bor\b/gi)];
  const pieces = [
    { start: 0, end: cuts[0]?.index ?? after.length },
    ...cuts.map((s, k) => ({
      start: s.index + s[0].length,
      end: cuts[k + 1]?.index ?? after.length,
    })),
  ];
  let end = pieces[0].end;
  for (const p of pieces.slice(1, last ? undefined : -1)) {
    if (!onlyGroups(after.slice(p.start, p.end))) break;
    end = p.end;
  }
  return after.slice(0, end);
}

/** The stretch of a clause a price speaks for: from the price before it to the next. */
function stretch(
  c: string,
  hits: { at: number; end: number }[],
  i: number,
  { ours = false }: { ours?: boolean } = {},
) {
  const last = i + 1 === hits.length;
  const after = c.slice(hits[i].end, last ? c.length : hits[i + 1].at);
  const own = ownAfter(after, last);
  // A quote's words before a price start after the previous price's own
  // ("$5 for kids, $10 for adults": kids belong to $5, never to $10).
  let from = i ? hits[i - 1].end : 0;
  if (i) from += ownAfter(c.slice(hits[i - 1].end, hits[i].at), false).length;
  return {
    before: c.slice(from, hits[i].at),
    // A quote's price speaks only for the words right after it ("$45 for
    // kids, and adults may watch": kids). Ours names every group it
    // claims, so our last price keeps the rest of its clause ("$5 for
    // adults and kids": both need it).
    after: ours && i + 1 === hits.length ? after : own,
  };
}

/**
 * Does a quote print this price (or "free") for this group, in one clause,
 * with no age our words leave out? For kids: an age limit ("Children under
 * 3 are free") must be in our words, so it never backs "Kids skate free";
 * the ages that define a group ("Youth (3-18)") must be too, unless we use
 * the page's own word for it ("Youth pay $8").
 */
function priceBacked(
  quotes: readonly string[],
  matches: (hit: string) => boolean,
  ours: Group | null,
  nums: Set<number>,
  ourAges: [number, number][] = [],
  ourText = "",
): boolean {
  for (const raw of quotes)
    for (const c of clausesOf(raw)) {
      const hits = priceHits(c);
      for (const [i, h] of hits.entries()) {
        if (!matches(h.hit)) continue;
        const { before, after } = stretch(c, hits, i);
        // A condition on the price ("with a paying adult", "for members",
        // "residents") is in our words too.
        const said = `${before} ${after}`;
        if (PRICE_CONDITIONS.some((re) => re.test(said) && !re.test(ourText)))
          continue;
        if (!ours) return true;
        const g = groupsIn(`${before} ${after}`).find(
          (x) => x.group === ours.group,
        );
        if (!g) continue;
        // Kids' ages, ours and that price's own ("Kids ages 3-12" never
        // sits inside "Children under 3 skate free").
        const theirs = ageRangesIn(`${before} ${after}`);
        // Our kids have ages and this price gives none: they'd be borrowed
        // from another line ("Kids skate free. Ages 13-17 pay $5.").
        if (ours.group === "kids" && ourAges.length && !theirs.length) continue;
        if (ours.group === "kids" && ourAges.length && theirs.length) {
          if (
            !ourAges.every(([lo, hi]) =>
              theirs.some(([a, b]) => a <= lo && hi <= b),
            )
          )
            continue;
        } else if (ours.group === "kids") {
          if (!g.limits.every((a) => nums.has(a))) continue;
          const sameWord = [...g.words].some((w) => ours.words.has(w));
          if (!sameWord && !g.ranges.every((a) => nums.has(a))) continue;
        }
        return true;
      }
    }
  return false;
}

/** Words that say something happens again and again. */
const RECURRING = new RegExp(
  `\\b(?:every|each)\\s+(day|week|weekend|month|morning|afternoon|evening|night|${WEEKDAY_WORDS.map((w) => w.replace(/^(\w+)/, "$1")).join("|")})\\b|\\b(weekly|daily|nightly|monthly)\\b|\\b(mon|tues|wednes|thurs|fri|satur|sun)days\\b`,
  "gi",
);

/** Does a quote say it recurs the same way? */
function recursIn(all: string, m: RegExpMatchArray): boolean {
  const word = (m[1] ?? m[2] ?? m[3] ?? "").toLowerCase();
  if (m[2]) return new RegExp(`\\b${word}\\b`, "i").test(all);
  const wd = weekdayIndex(word.replace(/days$/, "day"));
  const unit =
    wd >= 0
      ? `(?:${WEEKDAY_WORDS[wd]})`
      : word === "week"
        ? "week"
        : word.replace(/s$/, "");
  return new RegExp(
    `\\b(?:every|each)\\s+${unit}\\b|\\b${wd >= 0 ? `${WEEKDAY_WORDS[wd]}s` : unit === "week" ? "weekly" : unit === "day" ? "daily" : `${unit}ly`}\\b`,
    "i",
  ).test(all);
}

/** "12/9", "12/9/26": a date our words must write as "Dec 9". */
const NUMERIC_DATE = /\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/;
const NUMERIC_DATE_G = new RegExp(NUMERIC_DATE.source, "g");
/** Days relative to when it's read: the post stays up for a week. */
const RELATIVE = new RegExp(
  `\\b(?:today|tonight|tomorrow|yesterday|this (?:week|weekend|morning|afternoon|evening)|(?:next|last) (?:week|weekend|month|${WEEKDAY_WORDS.join("|")})|the \\d{1,2}(?:st|nd|rd|th))\\b`,
  "i",
);
/** Money words the quotes must print themselves. */
const MONEY_WORDS =
  /\bbucks?\b|\bhalf[- ](?:price|off)\b|\b\d+\s*(?:%|percent)\s*off\b|\bbogo\b|\bbuy one,? get one\b/gi;
/** A date with its range ("Dec 14 to 18"): checked as dates, not numbers. */
const MONTH_DAY_RANGE = new RegExp(
  `\\b(?:${MONTH_WORDS.join("|")})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:\\s*(?:-|–|to|through|and)\\s*(?:(?:${MONTH_WORDS.join("|")})\\.?\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\b(?!\\s*${TIME_NEXT}))?`,
  "gi",
);
/** School grades ("grades 1-5", "K-8"): never hours or ages. */
const GRADES =
  /\b(?:grades?\s+(?:k|\d{1,2})(?:\s*(?:-|–|to|through)\s*\d{1,2})?|k\s*[-–]\s*\d{1,2})\b/gi;
/** Ages in our words: "ages 2-4", "under 5", "6- to 12-year-olds", "kids 6-12". */
const AGE_OURS = new RegExp(
  [
    AGE_QUAL.source,
    "\\b(\\d{1,2})-?\\s*(?:to|-|–)\\s*(\\d{1,2})-?\\s*years?-?olds?\\b",
    "\\b(\\d{1,2})-?\\s*years?-?olds?\\b",
    "\\b(?:kids?|children|youth|teens?)\\s+(\\d{1,2})\\s*[-–]\\s*(\\d{1,2})\\b",
  ].join("|"),
  "gi",
);
/**
 * Every age range a text gives, as [youngest, oldest]: "ages 6-12" is
 * [6, 12], "under 3" [0, 2], "5 and up" and "80+" [5, 99] and [80, 99],
 * "7-year-olds" [7, 7].
 */
export function ageRangesIn(text: string): [number, number][] {
  return [...text.matchAll(AGE_OURS)].map((m): [number, number] => {
    const n = (i: number) => Number(m[i]);
    if (m[1])
      return m[2] ? [n(1), n(2)] : /\+/.test(m[0]) ? [n(1), 99] : [n(1), n(1)];
    if (m[3]) return [0, n(3) - 1];
    if (m[4]) return m[5] ? [n(4), n(5)] : [n(4), n(4)];
    if (m[6]) return /under|younger/i.test(m[0]) ? [0, n(6)] : [n(6), 99];
    if (m[7]) return [n(7), 99];
    if (m[8]) return [n(8), n(9)];
    if (m[10]) return [n(10), n(10)];
    return [n(11), n(12)];
  });
}
/** Words after a number that aren't what it counts ("2 per week"). */
const NUMBER_STOP = new Set(
  "a an the and or of to for in on at by per is are was be get gets got will can from with each every more less than about up all more".split(
    " ",
  ),
);

/** A named place in our words: "The Pavilion", "Larkspur Community Center". */
const PLACE_RUN =
  /\b((?:[A-Z][\w'’&-]*\s+){0,4}(?:Park|Center|Centre|Pavilion|Library|Pool|Rink|School|Hall|Office|Hub|Trail|Lodge|Arena|Field|Fields|Complex|Building|Plaza|Museum|Gym|Sno-park))\b/g;

/**
 * What our words claim that the quotes don't print. Each clause of ours
 * is checked against the quotes' clauses:
 * - a date that isn't the story's or a quote's, a weekday that isn't a
 *   story date's (or the date's own weekday, beside it);
 * - a clock time not printed in the clause that holds the story's date
 *   (an "as of" story: its dated clause);
 * - a price or "free" without the same, in one quote clause, for each
 *   group ours names (kids with the ages the quote holds them to);
 * - "every Tuesday", "weekly", "daily" the quotes don't say;
 * - a place named with a date the quotes never print together;
 * - spelled-out numbers.
 * Empty when it's all backed.
 */
export function claimProblems(
  ours: string,
  it: {
    when: NewsWhen;
    quotes: readonly string[];
    main?: string | YearPage;
    /** The page's headlines: a place they name is what the page is about. */
    heads?: readonly string[];
    slotDate?: string;
  },
): string[] {
  const out: string[] = [];
  const t = normalizeText(ours);
  const days = whenDays(it.when);
  const quotes = it.quotes.map(normalizeText);
  const all = quotes.join(" ");
  const qClauses = quotes.flatMap(clausesOf);
  const year = Number((days[0] ?? it.slotDate ?? "2026").slice(0, 4));
  // (1) Dates and weekdays.
  for (const m of t.matchAll(MONTH_DAY)) {
    const mo = monthIndex(m[1]);
    const d = Number(m[2]);
    const story = days.find(
      (x) => Number(x.slice(5, 7)) === mo && Number(x.slice(8, 10)) === d,
    );
    const quoted = printedDates(all).some(([a, b]) => a === mo && b === d);
    if (!story && !quoted)
      out.push(`"${m[0]}" isn't the story's date or one your quotes print`);
    // A weekday right beside it must be that date's own.
    const before = new RegExp(`\\b${ANY_WEEKDAY}\\.?,?\\s*$`, "i").exec(
      t.slice(Math.max(0, m.index - 12), m.index),
    );
    const after = new RegExp(`^\\s*\\(?\\s*${ANY_WEEKDAY}\\b`, "i").exec(
      t.slice(m.index + m[0].length, m.index + m[0].length + 14),
    );
    const wd = before?.[1] ?? after?.[1];
    const date = story ?? day(year, mo, d);
    if (wd && weekdayIndex(wd) !== weekdayOf(date))
      out.push(`"${wd} ${m[0]}": ${m[0]} isn't a ${wd}`);
  }
  // Every day of our runs ("Dec 12 and 19", "Dec 14-16"): a story day or
  // printed; and a range of ours is one the quotes print, first and last
  // day alike ("Dec 14-16" is never "Dec. 14 through Dec. 18").
  const printed = new Set(printedDates(all).map(dayKey));
  const storyDays = new Set(
    days.map((x) => Number(x.slice(5, 7)) * 100 + Number(x.slice(8, 10))),
  );
  const quotedRanges = quotes
    .flatMap((q) => daySeqs(q).flatMap((s) => s.ranges))
    .map(([a, b]) => `${dayKey(a)}-${dayKey(b)}`);
  for (const s of daySeqs(t)) {
    const listed = s.days.filter(
      (x) => !storyDays.has(dayKey(x)) && !printed.has(dayKey(x)),
    );
    if (listed.length && s.days.length > 1)
      out.push(
        `"${s.text}": ${listed.map(([m, d]) => `${MONTH_NAMES[m - 1]} ${d}`).join(", ")} isn't a story date or one your quotes print`,
      );
    for (const [a, b] of s.ranges)
      if (!quotedRanges.includes(`${dayKey(a)}-${dayKey(b)}`))
        out.push(
          `"${s.text}": your quotes don't print that range, from its first day to its last`,
        );
  }
  for (const m of t.matchAll(WEEKDAY_TOKEN)) {
    const wd = weekdayIndex(m[1]);
    const ok =
      days.some((x) => weekdayOf(x) === wd) ||
      new RegExp(`\\b${WEEKDAY_WORDS[wd]}\\b`, "i").test(all);
    if (!ok)
      out.push(`"${m[0]}" isn't the story's day or one your quotes print`);
  }
  // (2) Clock times: from the clause that dates the story.
  const anchors =
    it.when.kind === "as_of"
      ? qClauses.filter((c) =>
          it.main && it.slotDate
            ? asOfAnchor([c], it.main, it.slotDate) != null
            : printedDates(c).length > 0,
        )
      : qClauses.filter((c) => days.some((d) => dateHits(c, d).length));
  // Dates, prices, ages and grades out of the way: their numbers aren't
  // hours ("Dec 24 until 3 pm", "grades 1-5 at 8 pm").
  // Blanked to the same length, so a refusal quotes our own words.
  let timeText = t;
  for (const re of [
    // Dates, day ranges ("Dec 14 to 18") and date lists ("Dec 6, 7 and 8").
    DATE_RUN,
    new RegExp(PRICE_TOKEN.source, "gi"),
    AGE_OURS,
    GRADES,
    NUMERIC_DATE_G,
    /\b20\d{2}\b/g,
  ])
    timeText = timeText.replace(re, (m) => " ".repeat(m.length));
  const ourText = (at: number, len: number) =>
    t.slice(at, at + len).replace(/\.$/, "");
  // Every time we write: printed, to the minute and a.m. or p.m., on the
  // line that dates the story.
  // The dating lines' pieces (split at ";"): a range's two ends, and a
  // time with what it's for, come from one piece.
  const pieces = anchors.flatMap(piecesOf);
  const times = [...timeText.matchAll(TIME_TOKEN)];
  for (const [k, m] of times.entries()) {
    if (!anchors.some((c) => newsTimeIn(c, m[0]))) {
      out.push(
        `"${ourText(m.index, m[0].length)}" isn't printed in the quote that gives the story's date (the same sentence or listing line)`,
      );
      continue;
    }
    // "9 a.m. to 2 p.m.": both ends from one piece of one line.
    const next = times[k + 1];
    if (
      next &&
      /^\s*(?:-|–|to|until|till|til|through|thru)\s*$/i.test(
        timeText.slice(m.index + m[0].length, next.index),
      ) &&
      !pieces.some((p) => newsTimeIn(p, m[0]) && newsTimeIn(p, next[0]))
    )
      out.push(
        `"${ourText(m.index, next.index + next[0].length - m.index)}": its two ends aren't printed together on the line that dates the story`,
      );
    // A time for something we name (doors, the show, sign-ups, skating,
    // swimming): the piece that prints the time names it too.
    const ourPieces = piecesOf(t.slice(0, m.index + m[0].length));
    const own = timeRegion(ourPieces, ourPieces.length - 1);
    const subjects = TIME_SUBJECTS.filter((re) => re.test(own));
    if (
      subjects.length &&
      !anchors.some((c) => {
        const ps = piecesOf(c);
        return ps.some(
          (p, j) =>
            newsTimeIn(p, m[0]) &&
            subjects.some((re) => re.test(timeRegion(ps, j))),
        );
      })
    )
      out.push(
        `"${ourText(m.index, m[0].length)}": the page prints that time for something else, not what your words say it's for`,
      );
  }
  // Every hour we write carries its own a.m. or p.m. (or is noon or
  // midnight): a bare hour next to a time word ("from 9 to 2", "6 pm to
  // 10", "6 & 8 pm") is refused, never guessed.
  const timed = timeText.replace(TIME_TOKEN, (m) => "§".padEnd(m.length));
  const tokens = [
    ...timed.matchAll(/§|\d+(?::\d+)?|[A-Za-z']+|[^\sA-Za-z\d]/g),
  ];
  const isHour = (k: number) =>
    !!tokens[k] && (tokens[k][0] === "§" || /^\d+$/.test(tokens[k][0]));
  tokens.forEach((tok, k) => {
    if (!/^\d{1,2}$/.test(tok[0])) return;
    const n = Number(tok[0]);
    if (n < 1 || n > 12) return;
    const word = (j: number) => tokens[j]?.[0].toLowerCase() ?? "";
    const near = [word(k - 1), word(k + 1)];
    const bare =
      near.some((w) => HOUR_WORDS.has(w)) ||
      (HOUR_JOINS.has(word(k + 1)) && isHour(k + 2)) ||
      (HOUR_JOINS.has(word(k - 1)) && isHour(k - 2));
    if (bare)
      out.push(
        `"${ourText(tok.index, tok[0].length)}" in "${ourText(Math.max(0, tok.index - 12), 30).trim()}": say a.m. or p.m. (e.g. 9 a.m. to 2 p.m.)`,
      );
  });
  const fraction = FRACTION_TIME.exec(t);
  if (fraction)
    out.push(`"${fraction[0]}": write the time ("6:30 p.m."), so it's checked`);
  // (3) Prices and "free": each group ours names needs its own.
  for (const c of clausesOf(t)) {
    const hits = priceHits(c);
    for (const [i, h] of hits.entries()) {
      const { before, after } = stretch(c, hits, i, { ours: true });
      // Who it's for: named on either side ("Lessons cost $45 for adults":
      // lessons and adults, each needing its own).
      const groups = groupsIn(`${before} ${after}`);
      const nums = numbersIn(`${before} ${after}`);
      const free = FREE_WORDS.test(h.hit);
      const price = free ? "" : `$${/\d+(?:\.\d{2})?/.exec(h.hit)![0]}`;
      const matches = (hit: string) =>
        free
          ? FREE_WORDS.test(hit)
          : quoteHasPrice(hit.replace(/^(\d+)\s+dollars?$/i, "$$$1"), price);
      const missing = groups.length
        ? groups
            .filter(
              (g) =>
                !priceBacked(
                  quotes,
                  matches,
                  g,
                  nums,
                  ageRangesIn(`${before} ${after}`),
                  `${before} ${after}`,
                ),
            )
            .map((g) => g.group)
        : priceBacked(quotes, matches, null, nums, [], `${before} ${after}`)
          ? []
          : [""];
      if (missing.length)
        out.push(
          `"${h.hit}" isn't in your quotes${missing[0] ? ` for ${missing.join(" or ")}` : ""}${missing.includes("kids") ? " (with the ages the page gives)" : ""}`,
        );
    }
  }
  // (3b) Open or closed on a date: what the page says for that date. Each
  // date's own piece decides (split at ";", ",", "and", "but"), else the
  // nearest open or closed word before it.
  const quoteSays = (mo: number, d: number) =>
    qClauses.flatMap((q) =>
      daySeqs(q)
        .filter((s) => s.days.some(([a, b]) => a === mo && b === d))
        .map((s) => polarityAt(q, s.at))
        .filter((x): x is "open" | "closed" => !!x),
    );
  for (const c of clausesOf(t))
    for (const s of daySeqs(c)) {
      // "opens again after Dec 18", "closed until Dec 18": the day itself
      // is the other way round, so it isn't compared.
      if (
        /\b(?:after|before|until|till|through|thru|by|from|since)\s*$/i.test(
          c.slice(0, s.at),
        )
      )
        continue;
      const ours = polarityAt(c, s.at);
      if (!ours) continue;
      for (const [mo, d] of s.days) {
        const said = quoteSays(mo, d);
        if (said.length && !said.includes(ours)) {
          out.push(
            `"${s.text}" is ${ours} in your words, and the page says ${ours === "open" ? "closed" : "open"} that day`,
          );
          break;
        }
      }
    }
  // (4) Recurring: "every Tuesday", "weekly".
  for (const m of t.matchAll(RECURRING))
    if (!recursIn(all, m))
      out.push(
        `"${m[0]}" says it happens again and again, and your quotes don't`,
      );
  // (5) A place with a date: printed together in one quote clause.
  for (const c of clausesOf(t)) {
    const places = [...c.matchAll(PLACE_RUN)].map((m) =>
      m[1].replace(/^the\s+/i, "").toLowerCase(),
    );
    if (!places.length) continue;
    const dates = [...c.matchAll(MONTH_DAY)].map(
      (m) => [monthIndex(m[1]), Number(m[2])] as const,
    );
    const wds = [...c.matchAll(WEEKDAY_TOKEN)].map((m) => weekdayIndex(m[1]));
    if (!dates.length && !wds.length) continue;
    for (const place of places) {
      // The page is about it (its own headline names it): its dates are its.
      if ((it.heads ?? []).some((h) => h.toLowerCase().includes(place)))
        continue;
      const together = qClauses.some(
        (q) =>
          q.toLowerCase().includes(place) &&
          dates.every(([mo, d]) =>
            printedDates(q).some(([a, b]) => a === mo && b === d),
          ) &&
          wds.every((wd) =>
            new RegExp(`\\b${WEEKDAY_WORDS[wd]}\\b`, "i").test(q),
          ),
      );
      if (!together)
        out.push(
          `no quote puts ${place.replace(/\b\w/g, (x) => x.toUpperCase())} and that day together ("${c.slice(0, 60)}")`,
        );
    }
  }
  // (6a) Dates as words: never "12/9", "tomorrow" or "the 9th".
  const numeric = NUMERIC_DATE.exec(t);
  if (numeric)
    out.push(`"${numeric[0]}": write a date as "Dec 9", so it's checked`);
  const rel = RELATIVE.exec(t);
  if (rel)
    out.push(
      `"${rel[0]}": say the date ("Dec 9"), not a day relative to when it's read`,
    );
  // (6b) Ages: every age we give is one the quotes give.
  // As ranges: ours sits inside one range a quote gives ("ages 3-12" needs
  // "ages 3-12", or a wider one like "ages 3-18"; never "ages 3-5" and
  // "ages 10-12" stitched together).
  const quoteAges = quotes.flatMap(ageRangesIn);
  const quoteEnds = new Set(quoteAges.flat());
  for (const [lo, hi] of ageRangesIn(t))
    if (
      !quoteAges.some(([a, b]) => a <= lo && hi <= b) ||
      // Its ends are ends a quote prints ("ages 4-7" isn't in "ages 3-18").
      !quoteEnds.has(lo) ||
      !quoteEnds.has(hi)
    )
      out.push(
        `ages ${lo === hi ? lo : hi >= 99 ? `${lo}+` : `${lo} to ${hi}`} aren't within an age range your quotes give`,
      );
  // (6c) Money words the quotes don't print.
  for (const m of t.matchAll(MONEY_WORDS))
    if (!all.toLowerCase().includes(m[0].toLowerCase()))
      out.push(`"${m[0]}" isn't in your quotes`);
  // (6d) Every other number: printed in a quote sentence, with the same
  // thing it counts ("500 spots" needs "500" and "spots" in one).
  const rest = t
    .replace(MONTH_DAY_RANGE, " ")
    .replace(TIME_RANGE, " ")
    .replace(new RegExp(TIME_TOKEN.source, "gi"), " ")
    .replace(new RegExp(PRICE_TOKEN.source, "gi"), " ")
    .replace(AGE_OURS, " ")
    .replace(GRADES, " ")
    .replace(NUMERIC_DATE_G, " ")
    .replace(/\b20\d{2}(?:\s*[-–]\s*\d{2,4})?\b/g, " ");
  for (const m of rest.matchAll(/\b(\d+(?:\.\d+)?)(?:\s+([a-z][a-z-]*))?/gi)) {
    const n = m[1];
    const unit = m[2]?.toLowerCase();
    const counted =
      unit && !NUMBER_STOP.has(unit) ? unit.replace(/s$/, "") : null;
    const ok = qClauses.some(
      (c) =>
        new RegExp(`(^|[^\\d.])${n.replace(".", "\\.")}(?![\\d.]*\\d)`).test(
          c,
        ) &&
        (!counted || c.toLowerCase().includes(counted)),
    );
    if (!ok)
      out.push(
        `"${counted ? m[0] : n}" isn't printed in one quote sentence${counted ? ` with "${counted}"` : ""}`,
      );
  }
  // (6) Spelled-out numbers can't be checked.
  const sp = SPELLED.exec(t);
  if (sp)
    out.push(
      `"${sp[0]}": write numbers as digits (they're checked against your quotes)`,
    );
  return [...new Set(out)];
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
  headAt?: readonly number[];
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
export function headsBanned(page: FactsPage, topic?: string): string | null {
  return (
    [
      ...(page.heads ?? []),
      page.title,
      normalizeText(page.main).slice(0, BANNED_OPENING_CHARS),
    ]
      .map((x) => bannedTopic(x ?? "", topic))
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
      if (!by.some((q) => yearHolds(q, d, page, slotDate)))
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
    // A closure's range: its start and end printed in one sentence ("closed
    // Dec. 14 to Dec. 18"), never a start here and an end elsewhere.
    if (
      it.topic === "closure" &&
      it.when.kind === "range" &&
      !it.quotes
        .flatMap(clausesOf)
        .some((c) => dateHits(c, days[0]).length && dateHits(c, days[1]).length)
    )
      return `a closure's ${days[0]} to ${days[1]} isn't printed in one quote sentence (its start and its end together)`;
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
  const changed = seriousChange(page, it.quotes, it.topic);
  if (changed) return `the page says "${changed}"`;
  const banned =
    headsBanned(page, it.topic) ??
    it.quotes
      .map((q) => bannedTopic(blockAround(page.main, q) ?? "", it.topic))
      .find(Boolean) ??
    null;
  if (banned)
    return `${banned} is on the page next to it; never Bend family news`;
  return null;
}
