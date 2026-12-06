import { normalizeText } from "@/lib/news/validate";
import type { NewsWhen } from "./bend-news-types";

/**
 * Bend family news: what a page must show for an item to stand on it.
 * The quotes are found in the page's main content (news-page.ts); at
 * least one says something (a sentence, or a calendar line for a school
 * day off); one names the item's topic; the dates are printed with the
 * right year; a state agency's item names a Central Oregon place; and
 * nothing around the quotes (or the page's headline) is crime, tragedy or
 * politics. The same checks run at hand-in and again before the post goes
 * out on a page that changed. Pure.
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

/** Where a quote prints this date (month and day), with any year after it. */
function dateHits(q: string, date: string): { year: number | null }[] {
  const [y, m, d] = date.split("-").map(Number);
  const out: { year: number | null }[] = [];
  const month = new RegExp(
    `\\b${MONTH_WORDS[m - 1]}\\.?\\s+${d}(?:st|nd|rd|th)?(?!\\d)(?:,?\\s+(\\d{4})\\b)?`,
    "gi",
  );
  for (const x of q.matchAll(month))
    out.push({ year: x[1] ? Number(x[1]) : null });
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
 * year printed with it must be the date's own.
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

export function blockAround(main: string, quote: string): string | null {
  const t = normalizeText(main);
  const at = t.indexOf(normalizeText(quote));
  if (at < 0) return null;
  return t.slice(
    Math.max(0, at - BLOCK),
    at + normalizeText(quote).length + BLOCK,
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

/** Does a quote print some date or year (an "as of" item's anchor)? */
export function quotePrintsWhen(quote: string): boolean {
  const q = normalizeText(quote);
  return (
    /\b20\d{2}\b/.test(q) ||
    new RegExp(
      `\\b(${MONTH_WORDS.join("|")})\\.?\\s+\\d{1,2}(?!\\d)`,
      "i",
    ).test(q) ||
    /(^|[^\d/])\d{1,2}\/\d{1,2}(?![\d])/.test(q)
  );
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

/** Words one of the quotes must use for each topic. */
export const TOPIC_WORDS: Record<string, RegExp> = {
  registration:
    /\b(registration|register\w*|sign[- ]?ups?|signing up|enroll\w*|reserv\w*|apply|application)\b/i,
  opening:
    /\b(open\w*|reopen\w*|season|begin\w*|began|start\w*|launch\w*|available|ready)\b/i,
  closure:
    /\b(clos(e|ed|es|ing|ure|ures)|shut\w*|unavailable|not available|detour\w*|off[- ]limits)\b/i,
  schedule:
    /\b(hours?|schedul\w*|times?|chang\w*|moved?|delay\w*|late start|early release|now (open|close)s?)\b/i,
  school_calendar:
    /\b(no school|school|break|late start|early release|non-student|day off|classes)\b/i,
  snow: /\b(snow\w*|winter weather|ice|icy|delay\w*|clos\w*|cancel\w*)\b/i,
  new_playground:
    /\b(playground|play (area|structure|equipment|feature)|play)\b/i,
  park_project:
    /\b(project|construction|improv\w*|renovat\w*|install\w*|design\w*|replac\w*|build\w*|work)\b/i,
  free_day: /\b(free|no (cost|charge|fee)|admission)\b/i,
  library: /\b(librar(y|ies))\b/i,
  safety:
    /\b(air quality|smoke|clos(e|ed|ure)|advisory|caution|warning|alert|hazard\w*|unsafe|avoid)\b/i,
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

/** Words that say an item changed (a page edited after we checked it). */
export const CHANGE_WORDS =
  /\b(postponed|cancel(?:l)?ed|cancel(?:l)?ation|rescheduled|moved to|updated?|delayed)\b/gi;

/** The change words in the blocks around the quotes, lowercased and unique. */
export function changeWords(main: string, quotes: readonly string[]): string[] {
  const out = new Set<string>();
  for (const q of quotes) {
    const b = blockAround(main, q);
    if (!b) continue;
    for (const m of b.matchAll(CHANGE_WORDS)) out.add(m[0].toLowerCase());
  }
  return [...out].sort();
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

/**
 * What the page's main content must show for this item, or null when it
 * does: every quote in it, a sentence, the topic, every date with its
 * year (an "as of" item a date or year), a Central Oregon place for a
 * statewide source, and no banned topic in the headline or around the
 * quotes.
 */
export function factsProblem(
  it: FactsInput,
  page: { main: string; title: string },
  slotDate: string,
): string | null {
  const main = normalizeText(page.main);
  if (main.length < 40)
    return "the page's main content couldn't be found (menus and footers don't count)";
  for (const q of it.quotes)
    if (!main.includes(normalizeText(q)))
      return `"${q.slice(0, 60)}..." isn't in the page's main content (menus, headers and footers don't count)`;
  if (!hasSubstance(it.quotes, it.topic))
    return "no quote is a sentence of 40 characters or more (a list of names or a menu line proves nothing)";
  if (!topicNamed(it.quotes, it.topic))
    return `no quote says what a ${it.topic.replace("_", " ")} item is about`;
  if (it.when.kind === "as_of") {
    if (!it.quotes.some(quotePrintsWhen))
      return "an as_of item needs a quote that prints a date or year";
  } else
    for (const d of whenDays(it.when)) {
      const by = it.quotes.filter((q) => dateHits(normalizeText(q), d).length);
      if (!by.length)
        return `no quote prints ${d} (month and day). Every date needs the source's own words`;
      if (!by.some((q) => yearHolds(q, d, page.main, slotDate)))
        return `the quote for ${d} is from another year (the year printed with it, or nearest it, isn't ${d.slice(0, 4)})`;
    }
  if (it.anyTown) {
    const p = placeProblem(it.quotes);
    if (p) return p;
  }
  const banned =
    bannedTopic(page.title) ??
    it.quotes
      .map((q) => bannedTopic(blockAround(page.main, q) ?? ""))
      .find(Boolean) ??
    null;
  if (banned)
    return `${banned} is on the page next to it; never Bend family news`;
  return null;
}
