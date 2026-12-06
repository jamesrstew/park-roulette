import { z } from "zod";
import { monthDay, shortDate } from "@/lib/events/model";
import { addDays, daysBetween } from "@/lib/news/time";
import { blockedLink, normalizeText } from "@/lib/news/validate";
import {
  newsCoverFit,
  newsFits,
  newsSizes,
} from "@/components/social/news-fit";
import type { NewsFacts, NewsItem, NewsWhen } from "./bend-news-types";
import { sentencesOf, slideAlt, spanText } from "./compose";
import { PENDING_POST_LINK } from "./links";
import {
  COPY,
  HASHTAGS,
  MAX_HASHTAGS,
  OVERLAP_LIMIT,
  type PostSpec,
  type SlideSpec,
  SENTENCE_MAX_WORDS,
} from "./model";
import {
  exclamationProblem,
  longSentences,
  overlap,
  strayNames,
  textProblems,
  voiceProblems,
} from "./validate";

/**
 * Bend family news: Monday's news-desk carousel for @park_roulette (James,
 * December 2026). The Bend Buzz and Bend Family Loop issues in our inbox
 * are a tip sheet, never a source: the Sunday news routine
 * (.claude/commands/bend-news.md) reads them, finds each story on its
 * primary source (the city, the parks district, the schools, the county,
 * the library, ODOT, the venue's own site), and hands in our own words
 * with verbatim quotes from that page. This module holds the rules, the
 * pure checks and the composer; bend-news-store.ts fetches the pages,
 * stores the post and re-checks every item before it goes out.
 *
 * Pure: no database or network (the fetcher comes in through `deps`).
 */

// --- The shape --------------------------------------------------------------

/** Items in a post: fewer, and the week is skipped; more is a newspaper. */
export const NEWS_MIN = 3;
export const NEWS_MAX = 5;
/** "Lead with Bend": at least this many Bend items, always first. */
export const NEWS_BEND_MIN = 2;
/** "Just in" only when the source published it this recently (days, ~48 h). */
export const NEW_DAYS = 2;
/** A news item isn't repeated for this many weeks (same page and date). */
export const NEWS_REPEAT_WEEKS = 4;
/** Words we may share in a row with a tip issue or the source page. */
export const COPY_RUN = 6;
/** Dates may be this far out (days). */
export const NEWS_AHEAD_DAYS = 90;
/** A "starts" date may be this far back ("Since Dec 1"). */
export const STARTED_BACK_DAYS = 14;
/** Tip issues compared for copying (days back). */
export const TIP_DAYS = 14;

export const HEADLINE_MAX = 48;
export const WHAT_MAX = 130;

/** The family topics we cover, with the slide's label and icon. */
export const NEWS_TOPICS = {
  registration: { label: "Sign-ups", icon: "pencil" },
  opening: { label: "Now open", icon: "sparkles" },
  closure: { label: "Closed", icon: "closed" },
  schedule: { label: "Schedule change", icon: "calendar" },
  school_calendar: { label: "School calendar", icon: "book" },
  snow: { label: "Snow day", icon: "snow" },
  new_playground: { label: "New playground", icon: "playground" },
  park_project: { label: "Park project", icon: "wrench" },
  free_day: { label: "Free day", icon: "ticket" },
  library: { label: "Library", icon: "book" },
  safety: { label: "Heads up", icon: "heads_up" },
} as const;
export type NewsTopic = keyof typeof NEWS_TOPICS;
const TOPIC_IDS = Object.keys(NEWS_TOPICS) as [NewsTopic, ...NewsTopic[]];

/** Where an item happens: a town, or the county or region as a whole. */
export const NEWS_TOWNS = [
  "Bend",
  "Redmond",
  "Sisters",
  "La Pine",
  "Sunriver",
  "Terrebonne",
  "Prineville",
  "Madras",
  "Deschutes County",
  "Central Oregon",
] as const;
export type NewsTown = (typeof NEWS_TOWNS)[number];
const REGION: readonly NewsTown[] = ["Deschutes County", "Central Oregon"];
/** The towns a word list can name (a region isn't a town). */
const PLACE_TOWNS = NEWS_TOWNS.filter((t) => !REGION.includes(t));

// --- Primary sources ---------------------------------------------------------

export type NewsSource = {
  host: string;
  /** Only pages under these paths (a state site's one agency). */
  paths?: readonly string[];
  name: string;
  /** The towns it speaks for ("any": a state or forest agency). */
  towns: readonly NewsTown[] | "any";
};

const COUNTY_TOWNS: readonly NewsTown[] = [
  "Bend",
  "Redmond",
  "Sisters",
  "La Pine",
  "Sunriver",
  "Terrebonne",
  "Deschutes County",
];

/**
 * The primary sources an item may stand on: public agencies and districts
 * that run the thing (or a venue's own site, from the catalog). Never a
 * newsletter, a news site, a listings site or a social account.
 */
export const NEWS_SOURCES: readonly NewsSource[] = [
  {
    host: "bendparksandrec.org",
    name: "Bend Park & Recreation District",
    towns: ["Bend"],
  },
  { host: "bendoregon.gov", name: "City of Bend", towns: ["Bend"] },
  {
    host: "blschools.org",
    name: "Bend-La Pine Schools",
    towns: ["Bend", "La Pine", "Sunriver"],
  },
  {
    host: "bend.k12.or.us",
    name: "Bend-La Pine Schools",
    towns: ["Bend", "La Pine", "Sunriver"],
  },
  { host: "deschutes.org", name: "Deschutes County", towns: COUNTY_TOWNS },
  {
    host: "deschuteslibrary.org",
    name: "Deschutes Public Library",
    towns: COUNTY_TOWNS,
  },
  {
    host: "oregon.gov",
    paths: ["/odot"],
    name: "Oregon Department of Transportation",
    towns: "any",
  },
  { host: "tripcheck.com", name: "ODOT TripCheck", towns: "any" },
  {
    host: "stateparks.oregon.gov",
    name: "Oregon State Parks",
    towns: "any",
  },
  {
    host: "fs.usda.gov",
    paths: ["/r06/deschutes", "/deschutes"],
    name: "Deschutes National Forest",
    towns: "any",
  },
  { host: "redmondoregon.gov", name: "City of Redmond", towns: ["Redmond"] },
  {
    host: "raprd.org",
    name: "Redmond Area Park and Recreation District",
    towns: ["Redmond", "Terrebonne"],
  },
  {
    host: "redmondschools.org",
    name: "Redmond School District",
    towns: ["Redmond", "Terrebonne"],
  },
  { host: "ci.sisters.or.us", name: "City of Sisters", towns: ["Sisters"] },
  { host: "ssd6.org", name: "Sisters School District", towns: ["Sisters"] },
  {
    host: "sunriverowners.org",
    name: "Sunriver Owners Association",
    towns: ["Sunriver"],
  },
  {
    host: "ccprd.org",
    name: "Crook County Parks & Recreation",
    towns: ["Prineville"],
  },
  {
    host: "macrecdistrict.com",
    name: "Madras Aquatic Center Recreation District",
    towns: ["Madras"],
  },
];

/** A catalog venue's own site (its name and town). */
export type VenueSite = {
  hosts: ReadonlySet<string>;
  name: string;
  town: string;
};

export const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** The primary source a page belongs to, or null (not one we accept). */
export function sourceFor(
  url: string,
  venues: readonly VenueSite[] = [],
): NewsSource | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || blockedLink(url)) return null;
  const host = hostOf(url);
  const path = u.pathname.toLowerCase();
  const hit = NEWS_SOURCES.find(
    (s) =>
      s.host === host &&
      (!s.paths || s.paths.some((p) => path === p || path.startsWith(`${p}/`))),
  );
  if (hit) return hit;
  const v = venues.find((x) => x.hosts.has(host));
  if (v && (NEWS_TOWNS as readonly string[]).includes(v.town))
    return { host, name: v.name, towns: [v.town as NewsTown] };
  return null;
}

// --- What the routine hands in ----------------------------------------------

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const Https = z.url({ protocol: /^https$/, error: "Use an https link" });
const Words = (max: number, min = 1) => z.string().trim().min(min).max(max);

export const NewsWhenSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.enum(["on", "starts", "by"]), from: Day }),
  z.strictObject({ kind: z.literal("until"), to: Day }),
  z.strictObject({ kind: z.literal("range"), from: Day, to: Day }),
  z.strictObject({ kind: z.literal("as_of") }),
]);

export const NewsItemDraft = z.strictObject({
  topic: z.enum(TOPIC_IDS),
  town: z.enum(NEWS_TOWNS),
  /** Our words: what happened, as a short headline. */
  headline: Words(HEADLINE_MAX, 12),
  /** Our words: what it means for families, 1 or 2 short sentences. */
  what: Words(WHAT_MAX, 20),
  when: NewsWhenSchema,
  source: z.strictObject({
    /** The primary page (NEWS_SOURCES or a catalog venue's own site). */
    url: Https,
    /** Verbatim from that page: the facts, and every date `when` names. */
    quotes: z.array(Words(300, 20)).min(1).max(3),
  }),
  /** When the source published it (only for "Just in"): the day, proven. */
  published: z.strictObject({ day: Day, quote: Words(300, 8) }).optional(),
  /** The inbox issue that tipped us off ("issue:<id>"). Never shown. */
  tip: z
    .string()
    .regex(/^issue:\d+$/)
    .optional(),
});
export type NewsItemDraft = z.infer<typeof NewsItemDraft>;

export const BendNewsDraft = z.strictObject({
  type: z.literal("bend_news"),
  /** The Monday the post goes out. */
  week_of: Day,
  items: z.array(NewsItemDraft).min(NEWS_MIN).max(NEWS_MAX),
  hashtags: z
    .array(z.string())
    .max(MAX_HASHTAGS, `At most ${MAX_HASHTAGS} hashtags`)
    .default([...HASHTAGS]),
});
export type BendNewsDraft = z.infer<typeof BendNewsDraft>;

// --- Words ---------------------------------------------------------------------

/** Topics we never post, in our words or in the quotes we stand on. */
export const BANNED_TOPICS: [RegExp, string][] = [
  [
    /\b(arrest\w*|police|sheriff'?s?|deput(y|ies)|suspects?|crimes?|criminal\w*|theft|thie(f|ves)|burglar\w*|robber(y|ies)|shootings?|stabb\w*|assault\w*|homicides?|murder\w*|vandal\w*|jail\w*|indict\w*|lawsuits?|sued|charged with)\b/i,
    "crime or courts",
  ],
  [
    /\b(died|dies|death\w*|dead|killed|fatal\w*|tragic\w*|traged(y|ies)|drown\w*|obituar\w*|memorial service|funerals?|missing (child|children|person|boy|girl|teen|hiker))\b/i,
    "death or tragedy",
  ],
  [
    /\b(crash\w*|collisions?|wreck\w*|injur\w*|accidents?|hospitali[sz]ed|rescued?)\b/i,
    "accidents",
  ],
  [
    /\b(elections?|ballots?|vot(e|es|ed|ing|ers?)|candidates?|campaign\w*|recall|protest\w*|rally|rallies|republican\w*|democrat\w*|partisan|levy|bond measure|measure \d+)\b/i,
    "politics",
  ],
  [
    /\b(lockdowns?|threat\w*|shelter in place|evacuat\w*|bomb\w*|weapons?|guns?)\b/i,
    "threats or emergencies",
  ],
];

export function bannedTopic(text: string): string | null {
  for (const [re, what] of BANNED_TOPICS) {
    const m = re.exec(text);
    if (m) return `${what} ("${m[0]}")`;
  }
  return null;
}

/** Words that make a capitalized run a place or organization, not a person. */
const PLACE_WORDS = new Set(
  `park parks library libraries school schools center centre pavilion trail trails street st road rd avenue ave way lane drive dr district county city museum pool rink hill butte lake river creek elementary middle high academy department recreation rec mountain mt mount forest national state oregon bridge field fields plaza square hall garden gardens community fitness aquatic aquatics swim stadium campus ranch resort nature highway hwy odot us sno-park nordic lodge loop the and of at la public central downtown east west north south snow skate`.split(
    " ",
  ),
);
const MONTHS =
  /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?$/i;
const WEEKDAYS = /^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\.?$/i;

/**
 * A run of capitalized words that reads like a person's name ("Ken
 * Lehto"): two or more of its words aren't place, town, month or weekday
 * words. Our news never names private people.
 */
export function personLike(text: string): string[] {
  const out: string[] = [];
  const townWords = new Set(
    PLACE_TOWNS.flatMap((t) => t.toLowerCase().split(/[\s-]+/)),
  );
  const words = text.replace(/[‘’]/g, "'").split(/\s+/);
  let run: string[] = [];
  const flush = () => {
    const named = run.filter((w) => {
      const l = w.toLowerCase().replace(/[^a-z-]/g, "");
      return (
        l &&
        !PLACE_WORDS.has(l) &&
        !townWords.has(l) &&
        !l.split("-").every((p) => townWords.has(p) || PLACE_WORDS.has(p)) &&
        !MONTHS.test(w) &&
        !WEEKDAYS.test(w)
      );
    });
    if (named.length >= 2) out.push(run.join(" "));
    run = [];
  };
  for (const raw of words) {
    const w = raw.replace(/^[^A-Za-z&]+|[^A-Za-z.]+$/g, "").replace(/'s$/, "");
    if (w === "&") {
      if (run.length) run.push(w);
      continue;
    }
    if (/^[A-Z]/.test(w)) {
      run.push(w);
      // A comma, period or colon after the word ends the run.
      if (/[,.:;!?)]$/.test(raw) && !/^(Mt|St|Dr)\.$/.test(raw)) flush();
    } else flush();
  }
  flush();
  return out.filter((r) => r.split(" ").length >= 2);
}

/** The district's name has two towns in it; it's not a claim about them. */
const DISTRICT_NAMES = /\bBend-La Pine( Schools)?\b/gi;

/** Towns our words name (the district's own name doesn't count). */
export function townsNamed(text: string): NewsTown[] {
  const t = text.replace(DISTRICT_NAMES, " ");
  return PLACE_TOWNS.filter((town) =>
    new RegExp(`\\b${town.replace(" ", "\\s+")}\\b`, "i").test(t),
  );
}

const lowerWords = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^a-z0-9' ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/** A run of `n` words `ours` shares with `theirs`, or null. */
export function sharedRun(
  ours: string,
  theirs: string,
  n: number = COPY_RUN,
): string | null {
  const a = lowerWords(ours);
  if (a.length < n) return null;
  const b = lowerWords(theirs);
  const grams = new Set<string>();
  for (let i = 0; i + n <= b.length; i++)
    grams.add(b.slice(i, i + n).join(" "));
  for (let i = 0; i + n <= a.length; i++) {
    const g = a.slice(i, i + n).join(" ");
    if (grams.has(g)) return g;
  }
  return null;
}

const MONTH_RE = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

/**
 * Does a quote print this date: its month and day ("Dec. 8", "December
 * 21", "12/8", "2026-12-08")? A weekday alone isn't enough.
 */
export function quotePrintsDate(quote: string, date: string): boolean {
  const q = normalizeText(quote).toLowerCase();
  const [, m, d] = date.split("-").map(Number);
  if (new RegExp(`\\b${MONTH_RE[m - 1]}[a-z]*\\.?\\s+${d}(?!\\d)`).test(q))
    return true;
  if (new RegExp(`(^|[^\\d/])${m}/${d}(?![\\d])`).test(q)) return true;
  return q.includes(date);
}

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

/** The date chip: "Tue, Dec 8", "Dec 21 to Jan 1", "As of Dec 7". */
export function whenLabel(w: NewsWhen, slotDate: string): string {
  switch (w.kind) {
    case "on":
      return shortDate(w.from);
    case "starts":
      return w.from > slotDate
        ? `Starts ${shortDate(w.from)}`
        : w.from === slotDate
          ? "Starts today"
          : `Since ${monthDay(w.from)}`;
    case "by":
      return `By ${shortDate(w.from)}`;
    case "until":
      return `Through ${shortDate(w.to)}`;
    case "range":
      return spanText(w.from, w.to);
    case "as_of":
      return `As of ${monthDay(slotDate)}`;
  }
}

/** Is the date still worth posting on `day` (null) or why not? */
export function whenProblem(w: NewsWhen, day: string): string | null {
  const ahead = addDays(day, NEWS_AHEAD_DAYS);
  for (const d of whenDays(w))
    if (d > ahead) return `${d} is more than ${NEWS_AHEAD_DAYS} days out.`;
  switch (w.kind) {
    case "on":
    case "by":
      return w.from < day ? `${w.from} has passed.` : null;
    case "starts":
      return daysBetween(w.from, day) > STARTED_BACK_DAYS
        ? `it started ${w.from}, more than ${STARTED_BACK_DAYS} days ago (use as_of for something ongoing).`
        : null;
    case "until":
      return w.to < day ? `${w.to} has passed.` : null;
    case "range":
      if (w.to < w.from) return "the range ends before it starts.";
      return w.to < day ? `${w.to} has passed.` : null;
    case "as_of":
      return null;
  }
}

/**
 * Problems with the words of one item (the routine fixes these; the post
 * isn't stored while any is left). `quotes` and `sourceName` ground the
 * capitalized words.
 */
export function itemWordProblems(
  it: NewsItemDraft,
  i: number,
  { month, sourceName }: { month: number; sourceName: string | null },
): string[] {
  const label = `items[${i}]`;
  const ours = `${it.headline}. ${it.what}`;
  const out: string[] = [
    ...textProblems(ours, { month, label }),
    ...voiceProblems(ours, label),
    ...longSentences(it.what, `${label}.what`),
  ];
  if (sentencesOf(it.what).length > 2)
    out.push(`${label}.what: 1 or 2 short sentences.`);
  if (/[—–]|--/.test(ours))
    out.push(`${label}: no dashes; use a period or a comma.`);
  if (/[.!?]$/.test(it.headline.trim()) && !/\b(Mt|St)\.$/.test(it.headline))
    out.push(`${label}.headline: no period at the end (it's a headline).`);
  if (/\bbreaking\b/i.test(ours))
    out.push(
      `${label}: never "breaking". Code marks a truly new item "Just in".`,
    );
  if (/\b(just in|just announced)\b/i.test(ours))
    out.push(`${label}: code adds "Just in" when the source proves it's new.`);
  const banned = bannedTopic(`${ours} ${it.source.quotes.join(" ")}`);
  if (banned)
    out.push(
      `${label}: ${banned} is never Bend family news (no crime, tragedy, accidents, politics or threats).`,
    );
  for (const p of personLike(ours))
    out.push(
      `${label}: "${p}" reads like a person's name. Never name people; name the place or the organization.`,
    );
  // Every capitalized word: in the quotes, the source's name, a town, a
  // month or a weekday (the facts come from the page, not from memory).
  const allowed = new Set(
    lowerWords(
      `${it.source.quotes.join(" ")} ${sourceName ?? ""} ${NEWS_TOWNS.join(" ")} monday tuesday wednesday thursday friday saturday sunday mon tue wed thu fri sat sun ${MONTH_RE.join(" ")} sept`,
    ),
  );
  for (const w of strayNames(ours, allowed))
    out.push(`${label}: "${w}" isn't in your quotes from the source.`);
  // Towns: our words name only the item's own town.
  for (const t of townsNamed(ours))
    if (t !== it.town)
      out.push(
        it.town === "Bend" || t !== "Bend"
          ? `${label}: names ${t}, but it's a ${it.town} item. One town per item, and the chip says it.`
          : `${label}: says Bend, but it's a ${it.town} item. Never call another town's news Bend.`,
      );
  if (it.when.kind === "range" && it.when.to <= it.when.from)
    out.push(`${label}.when: a range ends after it starts (one day: "on").`);
  return out;
}

// --- Composing ---------------------------------------------------------------

const isBend = (t: string) => t === "Bend";

/** The masthead: "Bend family news", or the towns it really covers. */
export function newsTitle(towns: readonly string[]): string {
  const others = [...new Set(towns.filter((t) => !isBend(t)))];
  if (!others.length) return "Bend family news";
  if (others.length === 1 && !REGION.includes(others[0] as NewsTown))
    return `Bend and ${others[0]} family news`;
  return "Bend and nearby family news";
}

/** Bend items first, the rest in the routine's order. */
export function bendFirst<T extends { town: string }>(
  items: readonly T[],
): T[] {
  return [
    ...items.filter((x) => isBend(x.town)),
    ...items.filter((x) => !isBend(x.town)),
  ];
}

export const NEWS_COPY = {
  ticker: "Checked with each source",
  fine: "We check every item with its source the morning it posts. Plans change, so check with them before you go.",
  close:
    "Every Thursday we send the weekend forecast and one good plan. It's free.",
  ctaLine: "Bend family news, every Monday",
  cta: COPY.bio,
  justIn: "Just in",
} as const;

const endStop = (s: string) =>
  /[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`;

/** The carousel: the news cover, one slide per item, the close. */
export function composeBendNews(
  items: readonly NewsItem[],
  {
    slotDate,
    hashtags = [...HASHTAGS],
  }: { slotDate: string; hashtags?: readonly string[] },
): PostSpec {
  const list = bendFirst(items);
  const title = newsTitle(list.map((x) => x.town));
  const dateline = `Week of ${monthDay(slotDate)}`;
  const towns = list.some((x) => !isBend(x.town));
  const index = list.map((x) => ({
    headline: x.headline,
    town: x.town,
    isNew: x.isNew,
  }));
  const cover: SlideSpec = {
    t: "newscover",
    title,
    dateline,
    index,
    ticker: NEWS_COPY.ticker,
    size: newsCoverFit(title, index, towns).size,
  };
  const sizes = newsSizes(
    list.map((x) => ({
      headline: x.headline,
      what: x.what,
      when: x.whenLabel,
      town: x.town,
      source: x.source.name,
    })),
  );
  const n = list.length;
  const stories: SlideSpec[] = list.map((x, i) => ({
    t: "news",
    n: i + 1,
    of: n,
    topic: NEWS_TOPICS[x.topic as NewsTopic]?.label ?? "News",
    icon: NEWS_TOPICS[x.topic as NewsTopic]?.icon ?? "heads_up",
    town: x.town,
    headline: x.headline,
    what: x.what,
    when: x.whenLabel,
    source: x.source.name,
    isNew: x.isNew,
    headSize: sizes.head,
    body: sizes.body,
  }));
  const close: SlideSpec = {
    t: "cta",
    line: NEWS_COPY.ctaLine,
    cta: NEWS_COPY.cta,
    // The caption carries the Thursday email; the slide keeps the promise.
    sub: null,
    fine: NEWS_COPY.fine,
    icon: "calendar",
  };
  const slides = [cover, ...stories, close];
  const caption = [
    `${title.replace(/^./, (c) => c.toUpperCase())} for the week of ${monthDay(slotDate)}.`,
    "",
    ...list.flatMap((x, i) => [
      `${i + 1}. ${x.isNew ? `${NEWS_COPY.justIn}: ` : ""}${x.headline}${towns ? ` (${x.town})` : ""}`,
      `${endStop(x.what)} ${x.whenLabel}. Source: ${x.source.name}.`,
      "",
    ]),
    NEWS_COPY.fine,
    NEWS_COPY.close,
    NEWS_COPY.cta,
    "",
    hashtags.join(" "),
  ].join("\n");
  const facts: NewsFacts = { title, items: list.map((x) => ({ ...x })) };
  return {
    kind: "bend_news",
    size: "feed",
    slides,
    alts: slides.map(slideAlt),
    caption,
    // Facebook has no bio link: the grid (bend_news has no page of its own).
    fbCaption: caption.replace(
      NEWS_COPY.cta,
      `${COPY.fbDetails} ${PENDING_POST_LINK}`,
    ),
    headline: title,
    modelText: list.map((x) => `${x.headline}. ${x.what}`).join("\n"),
    facts: { news: facts, parks: [], events: [], venues: [], issue: null },
  };
}

// --- Validating (with the network through deps) ----------------------------------

export type NewsPage = {
  status: number;
  text: string;
  blocked?: string;
  unreachable?: string;
};

export type RecentNews = {
  slotDate: string;
  url: string;
  when: NewsWhen;
  headline: string;
};

export type NewsDeps = {
  /** Fetch a page on its own host only (lib/news/fetcher.ts). */
  fetch: (url: string) => Promise<NewsPage>;
  /** Catalog venues' own sites. */
  venues: readonly VenueSite[];
  /** News items posted in the last NEWS_REPEAT_WEEKS (other slots). */
  recent: readonly RecentNews[];
  /** The tip issues' text (inbox, last TIP_DAYS days). */
  tips: readonly { ref: string; text: string }[];
  /** Pages the last sent Thursday issue linked or quoted. */
  issueUrls: ReadonlySet<string>;
  /** Kids' events' own pages in the next 10 days (the Tuesday roundup's). */
  eventUrls: ReadonlySet<string>;
};

export type NewsReport = {
  type: "bend_news";
  slotDate: string;
  publishAt: string;
  ok: boolean;
  errors: string[];
  warnings: string[];
  cut: string[];
  spec?: PostSpec;
  items?: NewsItem[];
};

/** A URL for comparing: no hash, no trailing slash, no www, lowercase host. */
export function sameUrl(u: string): string {
  try {
    const x = new URL(u);
    x.hash = "";
    for (const k of [...x.searchParams.keys()])
      if (/^utm_|^fbclid$|^gclid$/i.test(k)) x.searchParams.delete(k);
    return `${x.hostname.toLowerCase().replace(/^www\./, "")}${x.pathname.replace(/\/+$/, "")}${x.search}`;
  } catch {
    return u;
  }
}

const sameWhen = (a: NewsWhen, b: NewsWhen) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Is a stored item still true on its page? Null when it holds, else why
 * not: the page gone or walled, a quote no longer on it, a date passed.
 */
export function itemHolds(
  it: Pick<NewsItem, "source" | "when">,
  page: NewsPage | null,
  day: string,
): string | null {
  if (!page || page.status === 0)
    return `${it.source.url} didn't answer${page?.unreachable ? ` (${page.unreachable})` : ""}.`;
  if (page.status !== 200) return `${it.source.url} answered ${page.status}.`;
  if (page.blocked) return `${it.source.url} showed a bot check.`;
  const text = normalizeText(page.text);
  for (const q of it.source.quotes)
    if (!text.includes(normalizeText(q)))
      return `"${q.slice(0, 60)}..." isn't on ${it.source.url} any more.`;
  return whenProblem(it.when, day);
}

/**
 * Check a hand-in: every item's words, its primary source (fetched now),
 * its dates and its repeats. Word problems are errors (fix and hand in
 * again); an item whose facts don't hold is cut; the post needs
 * NEWS_MIN items and NEWS_BEND_MIN Bend items after cuts.
 */
export async function validateBendNews(
  draft: BendNewsDraft,
  {
    slotDate,
    publishAt,
    checkDay,
  }: { slotDate: string; publishAt: Date; checkDay: string },
  deps: NewsDeps,
): Promise<NewsReport> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const cut: string[] = [];
  const month = Number(slotDate.slice(5, 7));
  const report = (extra: Partial<NewsReport> = {}): NewsReport => ({
    type: "bend_news",
    slotDate,
    publishAt: publishAt.toISOString(),
    ok: errors.length === 0 && !!extra.spec,
    errors,
    warnings,
    cut,
    ...extra,
  });
  if (draft.week_of !== slotDate)
    errors.push(`week_of must be the Monday the post goes out (${slotDate}).`);
  for (const t of draft.hashtags)
    if (!(HASHTAGS as readonly string[]).includes(t))
      errors.push(`Hashtag ${t} isn't on the list (${HASHTAGS.join(" ")}).`);
  const urls = draft.items.map((x) => sameUrl(x.source.url));
  urls.forEach((u, i) => {
    if (urls.indexOf(u) !== i)
      errors.push(
        `items[${i}]: the same page as items[${urls.indexOf(u)}]; one item per page.`,
      );
  });
  const ex = exclamationProblem(
    draft.items.flatMap((x) => [x.headline, x.what]),
  );
  if (ex) errors.push(ex);

  const kept: NewsItem[] = [];
  for (const [i, it] of draft.items.entries()) {
    const label = `items[${i}]`;
    const source = sourceFor(it.source.url, deps.venues);
    errors.push(
      ...itemWordProblems(it, i, { month, sourceName: source?.name ?? null }),
    );
    const ours = `${it.headline}. ${it.what}`;
    // Our own words: never a run lifted from a tip issue.
    for (const tip of deps.tips) {
      const run = sharedRun(ours, tip.text);
      if (run || overlap(ours, tip.text) >= OVERLAP_LIMIT) {
        errors.push(
          `${label}: too close to a newsletter's words${run ? ` ("${run}")` : ""}. Their issues are a tip sheet: write it fresh, in our words.`,
        );
        break;
      }
    }
    if (!source) {
      cut.push(
        `${label}: ${hostOf(it.source.url) || it.source.url} isn't a primary source we accept (the agency, district or venue that runs it; see the plan's sources).`,
      );
      continue;
    }
    if (source.towns !== "any" && !source.towns.includes(it.town)) {
      cut.push(`${label}: ${source.name} doesn't speak for ${it.town}.`);
      continue;
    }
    // A source for several towns: the quotes must name this one.
    const quotes = it.source.quotes.join(" ");
    if (
      !REGION.includes(it.town) &&
      (source.towns === "any" || source.towns.length > 1) &&
      !townsNamed(quotes).includes(it.town)
    ) {
      cut.push(
        `${label}: the quotes from ${source.name} don't name ${it.town}, so it can't be called ${it.town} news.`,
      );
      continue;
    }
    const wp = whenProblem(it.when, slotDate);
    if (wp) {
      cut.push(`${label}: ${wp}`);
      continue;
    }
    const missing = whenDays(it.when).filter(
      (d) => !it.source.quotes.some((q) => quotePrintsDate(q, d)),
    );
    if (missing.length) {
      cut.push(
        `${label}: no quote prints ${missing.join(" and ")} (month and day). Every date needs the source's own words.`,
      );
      continue;
    }
    // Repeats: our recent news, the Thursday email, the events roundup.
    const u = sameUrl(it.source.url);
    const again = deps.recent.find(
      (r) =>
        (sameUrl(r.url) === u && sameWhen(r.when, it.when)) ||
        overlap(it.headline, r.headline) >= 0.5,
    );
    if (again) {
      cut.push(`${label}: already in Bend family news on ${again.slotDate}.`);
      continue;
    }
    if (deps.issueUrls.has(u)) {
      cut.push(`${label}: the last Thursday email already told it.`);
      continue;
    }
    if (deps.eventUrls.has(u)) {
      cut.push(
        `${label}: it's an event on our listing (Tuesday's roundup has it), not news.`,
      );
      continue;
    }
    const page = await deps.fetch(it.source.url).catch(() => null);
    const holds = itemHolds(
      { source: { ...it.source, name: source.name }, when: it.when },
      page,
      slotDate,
    );
    if (holds) {
      cut.push(`${label}: ${holds}`);
      continue;
    }
    const run = sharedRun(ours, page!.text);
    if (run) {
      errors.push(
        `${label}: "${run}" is the source's own wording. Say it in our words (the quotes carry theirs).`,
      );
      continue;
    }
    let isNew = false;
    if (it.published) {
      const onPage = normalizeText(page!.text).includes(
        normalizeText(it.published.quote),
      );
      const proven =
        onPage && quotePrintsDate(it.published.quote, it.published.day);
      const fresh =
        it.published.day <= checkDay &&
        it.published.day >= addDays(slotDate, -NEW_DAYS);
      if (!proven)
        warnings.push(
          `${label}: published.quote isn't on the page with that date, so no "Just in".`,
        );
      isNew = proven && fresh;
    }
    kept.push({
      topic: it.topic,
      town: it.town,
      headline: it.headline,
      what: it.what,
      when: it.when,
      whenLabel: whenLabel(it.when, slotDate),
      source: {
        name: source.name,
        url: it.source.url,
        quotes: it.source.quotes,
      },
      isNew,
      ...(it.published ? { published: it.published } : {}),
    });
  }
  const shortBy = postProblem(kept);
  if (shortBy) errors.push(shortBy);
  if (errors.length) return report({ items: kept });
  const spec = composeBendNews(kept, { slotDate, hashtags: draft.hashtags });
  errors.push(...specProblems(spec));
  return report({ spec, items: kept });
}

/** Too few items, or too few Bend ones, after cuts: null when it's fine. */
export function postProblem(items: readonly { town: string }[]): string | null {
  if (items.length < NEWS_MIN)
    return `Only ${items.length} item${items.length === 1 ? "" : "s"} held up; Bend family news needs ${NEWS_MIN} or more.`;
  const bend = items.filter((x) => isBend(x.town)).length;
  if (bend < NEWS_BEND_MIN)
    return `Only ${bend} Bend item${bend === 1 ? "" : "s"}; it leads with Bend, so it needs ${NEWS_BEND_MIN} or more.`;
  return null;
}

/** The drawn post's limits: every slide fits, the caption's length. */
export function specProblems(spec: PostSpec): string[] {
  const out: string[] = [];
  for (const s of spec.slides) {
    if (s.t === "news" && !newsFits(s))
      out.push(`"${s.headline}": too long to fit its slide; say it shorter.`);
  }
  const cover = spec.slides[0];
  if (
    cover?.t === "newscover" &&
    !newsCoverFit(
      cover.title,
      cover.index,
      cover.index.some((x) => !isBend(x.town)),
    ).fits
  )
    out.push("The headlines don't all fit the cover; shorten the longest.");
  if ((spec.caption ?? "").length > 2200)
    out.push("The caption is over 2,200 characters; shorten the items.");
  if (!/^Bend\b/.test(spec.caption ?? ""))
    out.push("The caption must open with Bend.");
  return out;
}

/** The rules in words, for the plan the routine reads (one source of truth). */
export function newsRules() {
  return {
    items: `${NEWS_MIN} to ${NEWS_MAX} items, at least ${NEWS_BEND_MIN} in Bend (code puts Bend first).`,
    headline: `Our words, ${HEADLINE_MAX} characters at most, no period, no "breaking".`,
    what: `What it means for a family, 1 or 2 sentences, ${WHAT_MAX} characters, ${SENTENCE_MAX_WORDS} words a sentence at most.`,
    quotes:
      "1 to 3 quotes copied verbatim from the source page (20 to 300 characters each). Every date in `when` must be printed (month and day) in a quote.",
    when: "on | starts | by (from), until (to), range (from, to), or as_of (ongoing; code prints today's date).",
    published: `Only to earn "Just in": the day the source published it and a quote from the page printing that day. Within ${NEW_DAYS} days of the post.`,
    copying: `Never ${COPY_RUN} words in a row from a newsletter issue or from the source page, and nothing close to a newsletter's wording.`,
    towns:
      "One town per item. Name no other town in its words. A source for several towns (library, county, schools) must name the town in a quote. Never call another town's news Bend.",
    banned:
      "No crime, courts, police, deaths, accidents, politics, threats or emergencies. No people's names.",
    repeats: `Not in Bend family news in the last ${NEWS_REPEAT_WEEKS} weeks (same page and date), not in the last Thursday email, and not an event on our listing (Tuesday's roundup).`,
  };
}
