import { createHash } from "node:crypto";
import { z } from "zod";
import { monthDay, shortDate } from "@/lib/events/model";
import { addDays, daysBetween } from "@/lib/news/time";
import { blockedLink, normalizeText, quoteHasPrice } from "@/lib/news/validate";
import {
  DETAIL,
  detailFits,
  detailSizes,
  detailStep,
  isStatement,
  ONE_SLIDE_BODY,
  sourceLine,
  statementFit,
  statementLabel,
  teaserFit,
} from "@/components/social/news-fit";
import type { NewsFacts, NewsItem, NewsWhen } from "./bend-news-types";
import { sentencesOf, slideAlt, spanText } from "./compose";
import { PENDING_POST_LINK } from "./links";
import {
  HASHTAGS,
  MAX_HASHTAGS,
  OVERLAP_LIMIT,
  type PostKind,
  type PostSpec,
  type SlideSpec,
  SENTENCE_MAX_WORDS,
} from "./model";
import {
  bannedTopic,
  changeCounts,
  claimProblems,
  factsProblem,
  headsBanned,
  newsTimeIn,
  MONTH_WORDS,
  moreChanges,
  seriousChange,
  whenDays,
} from "./news-facts";
import { mainHash } from "./news-page";
import {
  exclamationProblem,
  longSentences,
  overlap,
  textProblems,
  trigrams,
  voiceProblems,
} from "./validate";

export { bannedTopic, quotePrintsDate, whenDays } from "./news-facts";

/**
 * Bend family news: Monday's news-desk carousel for @bendplaypassport (James,
 * December 2026). The Bend Buzz and Bend Family Loop issues in our inbox
 * are a tip sheet, never a source: the Sunday news routine
 * (.claude/commands/bend-news.md) reads them, finds each story on its
 * primary source (the city, the parks district, the schools, the county,
 * the library, ODOT, the venue's own site), and hands in our own words
 * with verbatim quotes from that page's main content. This module holds
 * the rules, the checks and the composer (news-facts.ts holds what a
 * page must show, news-page.ts reads a page); bend-news-store.ts fetches
 * the pages, stores the post and re-checks every item before it goes out.
 *
 * Pure: no database or network (the fetcher comes in through `deps`).
 */

// --- The shape --------------------------------------------------------------

/**
 * One story a post (James, December 2026: "1 story at a time, first slide
 * being a teaser and 1-2 more slides with more details"), plus up to 3
 * backups the publisher tries, in order, if the story no longer holds on
 * Monday morning.
 */
export const BACKUPS_MAX = 3;
/** Detail slides after the teaser. */
export const DETAILS_MIN = 1;
export const DETAILS_MAX = 2;
/** A detail slide: its heading, and 1 to 3 points. */
export const DETAIL_TITLE_MAX = 36;
export const POINT_MAX = 80;
/** A detail slide's points together (so 3 long ones still read big). */
export const POINTS_TOTAL = 180;
export const POINTS_MAX = 3;
/** The hero headline: a scroll-stopper, 8 words at most. */
export const HEADLINE_WORDS_MAX = 8;
/** Days a headline can't name: it stays pinned on /social for a week. */
export const RELATIVE_DAY =
  /\b(today|tonight|tomorrow|yesterday|this (?:week|weekend|morning|afternoon|evening)|next (?:week|weekend|month)|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i;
/** A month and day ("Dec 8", "12/8") in a headline: the chip's job. */
const HEADLINE_DATE = new RegExp(
  `\\b(?:${MONTH_WORDS.join("|")})\\.?\\s+\\d{1,2}\\b|\\b\\d{1,2}/\\d{1,2}\\b`,
  "i",
);
/** A headline's words, with a date ("Dec 8") and a time ("6 am") one each. */
export const headlineWords = (h: string) =>
  h
    .trim()
    .replace(
      new RegExp(`\\b(${MONTH_WORDS.join("|")})\\.? (\\d)`, "gi"),
      "$1~$2",
    )
    .replace(/\b(\d{1,2}(?::\d\d)?) ([ap]m)\b/gi, "$1~$2")
    .split(/\s+/).length;
/**
 * "Lead with Bend": the towns a story leads with first, a Bend story or a
 * county- or region-wide one that includes Bend. Another single town's
 * story (Redmond, Sisters) is only a fallback, after all of these
 * (orderProblems), under the "Bend-area family news" masthead.
 */
export const STORY_TOWNS = ["Bend", "Deschutes County", "Central Oregon"];
/** "Just in" when the page says it was published this recently (days, ~48 h). */
export const NEW_DAYS = 2;
/**
 * James's veto: the Sunday preview email must reach him by 6 am Monday
 * (90 minutes before the 7:30 slot). A preview that went out later holds
 * the post until he's had it an hour; one that never went out holds it
 * until it's too late, and the week is skipped.
 */
export const PREVIEW_BY_MIN = 90;
export const PREVIEW_LEAD_MIN = 60;

/** A stable id for one candidate: its page and its headline. */
export const itemKey = (url: string, headline: string) =>
  createHash("sha256").update(`${url}|${headline}`).digest("hex").slice(0, 12);

/** Could James have vetoed this candidate (his preview reached him in time)? */
export function previewSeen(
  it: Pick<NewsItem, "previewedAt">,
  publishAt: Date,
  now: Date,
): boolean {
  if (!it.previewedAt) return false;
  const t = Date.parse(it.previewedAt);
  if (!Number.isFinite(t)) return false;
  return (
    t <= publishAt.getTime() - PREVIEW_BY_MIN * 60_000 ||
    now.getTime() - t >= PREVIEW_LEAD_MIN * 60_000
  );
}
/** A news item isn't repeated for this many weeks (same page and date). */
export const NEWS_REPEAT_WEEKS = 4;
/** Words we may share in a row with a tip issue or the source page. */
export const COPY_RUN = 6;
/** Words a short headline may share in a row with a tip's subject line. */
export const SUBJECT_RUN = 4;
/** Dates may be this far out (days). */
export const NEWS_AHEAD_DAYS = 90;
/** A "starts" date may be this far back ("Since Dec 1"). */
export const STARTED_BACK_DAYS = 14;
/** Tip issues compared for copying (days back). */
export const TIP_DAYS = 14;
/** Headlines this alike (trigram overlap, or word sets when short) repeat. */
export const HEADLINE_REPEAT = 0.5;
export const HEADLINE_WORDS_REPEAT = 0.6;

export const HEADLINE_MAX = 48;
export const WHAT_MAX = 130;

/** The family topics we cover, with the slide's label and icon. */
export const NEWS_TOPICS = {
  registration: { label: "Sign-ups", icon: "pencil" },
  opening: { label: "Now open", icon: "sparkles" },
  closure: { label: "Closed", icon: "closed" },
  schedule: { label: "Schedule change", icon: "calendar" },
  school_calendar: { label: "School calendar", icon: "book" },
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
  // The county moved to deschutescounty.gov (December 2026); old links
  // on deschutes.org redirect there.
  {
    host: "deschutescounty.gov",
    name: "Deschutes County",
    towns: COUNTY_TOWNS,
  },
  { host: "deschutes.org", name: "Deschutes County", towns: COUNTY_TOWNS },
  {
    host: "deschuteslibrary.org",
    name: "Deschutes Public Library",
    towns: COUNTY_TOWNS,
  },
  // ODOT's news page is gone (404) and TripCheck is a script app with no
  // text to quote (December 2026): neither is a source until they read.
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
  // The district's pages moved to district.ssd6.org; both are its own.
  {
    host: "district.ssd6.org",
    name: "Sisters School District",
    towns: ["Sisters"],
  },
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
/** A clock time as the chip prints it: "6 am", "10:30 am", "noon". */
const Time = z
  .string()
  .regex(/^(noon|(1[0-2]|[1-9])(:[0-5]\d)? (am|pm))$/, 'Like "6 am" or "noon"');

export const NewsWhenSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.enum(["on", "starts", "by"]),
    from: Day,
    /** Printed in a quote; the chip says "Tue, Dec 8 · 6 am". */
    time: Time.optional(),
  }),
  z.strictObject({ kind: z.literal("until"), to: Day }),
  z.strictObject({ kind: z.literal("range"), from: Day, to: Day }),
  z.strictObject({ kind: z.literal("as_of") }),
]);

export const NewsItemDraft = z.strictObject({
  topic: z.enum(TOPIC_IDS),
  town: z.enum(NEWS_TOWNS),
  /** Our words: the teaser's hero headline, 8 words at most. */
  headline: Words(HEADLINE_MAX, 12),
  /** Our words: what it means for families (the caption's facts). */
  what: Words(WHAT_MAX, 20),
  /** The 1 or 2 detail slides, in our words, every fact from the quotes. */
  details: z
    .array(
      z.strictObject({
        title: Words(DETAIL_TITLE_MAX, 6),
        points: z
          .array(Words(POINT_MAX, 8))
          .min(1)
          .max(POINTS_MAX)
          .refine(
            (p) => p.join("").length <= POINTS_TOTAL,
            `${POINTS_TOTAL} characters at most, all points together`,
          ),
      }),
    )
    .min(DETAILS_MIN)
    .max(DETAILS_MAX),
  when: NewsWhenSchema,
  source: z.strictObject({
    /** The primary page (NEWS_SOURCES or a catalog venue's own site). */
    url: Https,
    /** Verbatim from the page's main content: the facts and every date. */
    quotes: z.array(Words(300, 20)).min(1).max(3),
  }),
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
  /** The week's one story. */
  story: NewsItemDraft,
  /** Up to 3 more, in order: tried if the story no longer holds Monday. */
  backups: z.array(NewsItemDraft).max(BACKUPS_MAX).default([]),
  hashtags: z
    .array(z.string())
    .max(MAX_HASHTAGS, `At most ${MAX_HASHTAGS} hashtags`)
    .default([...HASHTAGS]),
});
export type BendNewsDraft = z.infer<typeof BendNewsDraft>;

// --- Words ---------------------------------------------------------------------

/** Words that make a capitalized run a place or organization, not a person. */
const PLACE_WORDS = new Set(
  `park parks library libraries school schools center centre pavilion trail trails street st road rd avenue ave way lane drive dr district county city museum pool rink hill butte lake river creek elementary middle high academy department recreation rec mountain mt mount forest national state oregon bridge field fields plaza square hall garden gardens community fitness aquatic aquatics swim stadium campus ranch resort nature highway hwy us sno-park nordic lodge loop the and of at la public central downtown east west north south snow skate hub club league team program programs pass sports`.split(
    " ",
  ),
);
/** Names our news may use that no place word explains. */
const NAME_ALLOW = new Set(
  "bprd odot raprd sharc aqi tripcheck santa lego year years christmas thanksgiving halloween hanukkah kwanzaa eve juneteenth veterans memorial labor presidents mlk day".split(
    " ",
  ),
);
const MONTH_WORD = new RegExp(`^(${MONTH_WORDS.join("|")})\\.?$`, "i");
const WEEKDAY_WORD =
  /^(mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday|sun|sunday)\.?$/i;

/**
 * Everyday words that may open a sentence (capitalized there, but not a
 * name). A sentence's first word must be one of these, a word the quotes
 * or our words also use in lowercase, or a place, town, month or weekday.
 */
const COMMON = new Set(
  `good great know note heads log join see find call visit read save look ask apply book reserve carry leave bring pack arrive wear dress pick expect give keep make use watch wait stay skip come meet grab head go got get set rent buy pay print enter follow ride hike sled what what's how who where why designs a an the this that these those it its it's there here they their you your we our all any both each every some no not one two three four five six seven eight nine ten first last next new now more most less few many much and but or so if when while after before until since because as at by for from in into of on to with without about over under up down out off again also just only even still yet then than very too please plan plans bring check get go head take try walk bike drive park ride swim skate sign sign-ups sign-up registration register classes class lessons lesson camps camp kids kid families family parents youth teens little littles toddlers babies designs design building build work crews crew construction public drop-in drop rental rentals free admission tickets ticket doors hours hours. open opens opening closed closes closing reopens starts start begins begin runs run ends end winter spring summer fall autumn snow ice weather roads road trail trails paths path parking lot lots story stories music songs games art crafts books library school schools no-school break holidays holiday days day week weekend tonight today tomorrow morning afternoon evening programs program sessions session spots space seats signups enrollment applications staff adults adult grown-ups grown-up grownups seniors teens`.split(
    " ",
  ),
);

const cleanWord = (raw: string) =>
  raw
    .replace(/[‘’]/g, "'")
    .replace(/^[^A-Za-z&]+|[^A-Za-z.]+$/g, "")
    .replace(/'s$/, "");

function townWordSet(): Set<string> {
  return new Set(PLACE_TOWNS.flatMap((t) => t.toLowerCase().split(/[\s-]+/)));
}

/** A word that explains itself: a place word, a town, a month or weekday, an allowed name. */
function knownWord(w: string, extra: ReadonlySet<string>): boolean {
  const l = w.toLowerCase().replace(/\.$/, "");
  const towns = townWordSet();
  return (
    PLACE_WORDS.has(l) ||
    towns.has(l) ||
    l.split("-").every((p) => towns.has(p) || PLACE_WORDS.has(p)) ||
    MONTH_WORD.test(w) ||
    WEEKDAY_WORD.test(w) ||
    NAME_ALLOW.has(l) ||
    extra.has(l)
  );
}

/**
 * Words that read like a person's name. Every run of capitalized words
 * must hold a place or organization word ("Harmon Park", "The Pavilion"),
 * or be only towns, months, weekdays, the source's own name and a few
 * known names. A sentence's first word must also be an everyday word, or
 * one the quotes use in lowercase ("Kebler cuts the ribbon" is refused,
 * even when the page names Kebler).
 */
export function nameProblems(
  ours: string,
  {
    sourceName = "",
    quotes = [],
  }: { sourceName?: string; quotes?: readonly string[] } = {},
): string[] {
  const out: string[] = [];
  const own = new Set(
    sourceName
      .toLowerCase()
      .split(/[\s&-]+/)
      .filter(Boolean),
  );
  const lower = new Set(
    `${quotes.join(" ")} ${ours}`
      .split(/\s+/)
      .map(cleanWord)
      .filter((w) => /^[a-z]/.test(w))
      .map((w) => w.toLowerCase()),
  );
  for (const sentence of sentencesOf(ours)) {
    const words = sentence.split(/\s+/);
    let run: string[] = [];
    const flush = () => {
      if (!run.length) return;
      const named = run.filter((w) => w !== "&" && !knownWord(w, own));
      const hasPlace = run.some((w) =>
        PLACE_WORDS.has(w.toLowerCase().replace(/\.$/, "")),
      );
      if (named.length && !(hasPlace && named.length < 2))
        out.push(run.join(" ").replace(/\.$/, ""));
      run = [];
    };
    words.forEach((raw, i) => {
      const w = cleanWord(raw);
      if (w === "&") {
        if (run.length) run.push(w);
        return;
      }
      if (!/^[A-Z]/.test(w)) return flush();
      if (i === 0) {
        // The sentence's first word: an everyday word stands alone.
        const l = w.toLowerCase();
        // Everyday word shapes too: "Getting", "Planned", "Usually".
        if (
          COMMON.has(l) ||
          lower.has(l) ||
          /(ing|ed|ly|tion|ment|ness)$/.test(l)
        )
          return;
      }
      run.push(w);
      if (/[,.:;!?)]$/.test(raw) && !/^(Mt|St|Dr)\.$/.test(raw)) flush();
    });
    flush();
  }
  return [...new Set(out)];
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

const STOP = new Set(
  "a an the is are at on in of to for and or with its it by from".split(" "),
);

/**
 * Are two headlines the same news? Trigram overlap, or for short ones
 * (fewer than 3 trigrams) their content words.
 */
export function sameHeadline(a: string, b: string): boolean {
  if (trigrams(a).size >= 3 && trigrams(b).size >= 3)
    return overlap(a, b) >= HEADLINE_REPEAT;
  const set = (s: string) => new Set(lowerWords(s).filter((w) => !STOP.has(w)));
  const x = set(a);
  const y = set(b);
  if (!x.size || !y.size) return false;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / (x.size + y.size - shared) >= HEADLINE_WORDS_REPEAT;
}

/** The date chip: "Tue, Dec 8 · 6 am", "Dec 21 to Jan 1"; "" for "as of". */
export function whenLabel(
  w: NewsWhen,
  slotDate: string,
  topic?: string,
  /** Slide 1's chip: a short verb keeps it big ("Opens Tue, Dec 8"). */
  short = false,
): string {
  const at = (s: string) => ("time" in w && w.time ? `${s} · ${w.time}` : s);
  // The chip says what happens on the day: "Sign-ups open Tue, Dec 8".
  const verb = topic
    ? ((short ? CHIP_SHORT[topic]?.[w.kind] : undefined) ??
      CHIP_VERBS[topic]?.[w.kind])
    : undefined;
  const v = (fallback: string, d: string) =>
    verb ? `${verb} ${d}` : `${fallback}${fallback ? " " : ""}${d}`;
  switch (w.kind) {
    case "on":
      return at(v("", shortDate(w.from)));
    case "starts":
      return at(
        w.from > slotDate
          ? v("Starts", shortDate(w.from))
          : w.from === slotDate
            ? verb
              ? `${verb} today`
              : "Starts today"
            : `Since ${monthDay(w.from)}`,
      );
    case "by":
      return at(v("By", shortDate(w.from)));
    case "until":
      return v("Through", shortDate(w.to));
    case "range":
      return v("", spanText(w.from, w.to));
    case "as_of":
      return "";
  }
}

/** The chip's verb by topic and kind of date (none: the plain date). */
const CHIP_VERBS: Record<string, Partial<Record<NewsWhen["kind"], string>>> = {
  registration: {
    on: "Sign-ups open",
    starts: "Sign-ups open",
    by: "Sign up by",
    until: "Sign-ups through",
  },
  opening: { on: "Opens", starts: "Opens", until: "Open through" },
  closure: {
    on: "Closed",
    starts: "Closes",
    until: "Closed through",
    range: "Closed",
  },
  schedule: { on: "Changes", starts: "Changes" },
  school_calendar: { on: "No school", range: "No school" },
  free_day: { on: "Free" },
  new_playground: { on: "Opens", starts: "Opens" },
};

/** Slide 1's shorter verbs, where the full one crowds the chip. */
const CHIP_SHORT: Record<string, Partial<Record<NewsWhen["kind"], string>>> = {
  registration: { on: "Opens", starts: "Opens", by: "By", until: "Through" },
};

/** "checked Dec 7": an "as of" item's date, on its source line. */
export const checkedLabel = (slotDate: string) =>
  `checked ${monthDay(slotDate)}`;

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
 * Ice skating at an indoor rink (The Pavilion) is a family outing, not
 * kids on frozen water: with a rink named and no pond, lake or river, the
 * ice rule (validate.ts) reads it without "ice skating" and "on the ice".
 */
export function rinkSafe(ours: string, quotes: readonly string[]): string {
  const rink = /\b(pavilion|rink|arena|ice center)\b/i.test(
    `${ours} ${quotes.join(" ")}`,
  );
  const wild = /\b(pond|lake|river|creek|reservoir|canal|frozen)\b/i.test(ours);
  return rink && !wild
    ? ours
        .replace(/\bice (skat\w*)/gi, "$1")
        .replace(/\bon the ice\b/gi, "at the rink")
    : ours;
}

/**
 * Problems with the words of one item (the routine fixes these; the post
 * isn't stored while any is left).
 */
export function itemWordProblems(
  it: NewsItemDraft,
  i: number,
  { month, sourceName }: { month: number; sourceName: string | null },
): string[] {
  const label = i === 0 ? "story" : `backups[${i - 1}]`;
  const ours = ourWords(it);
  const out: string[] = [
    ...textProblems(rinkSafe(ours, it.source.quotes), { month, label }),
    ...voiceProblems(ours, label),
    ...longSentences(it.what, `${label}.what`),
    ...it.details.flatMap((d, j) =>
      d.points.flatMap((p) => longSentences(p, `${label}.details[${j}]`)),
    ),
  ];
  if (sentencesOf(it.what).length > 2)
    out.push(`${label}.what: 1 or 2 short sentences.`);
  // The post is pinned for a week: "Tuesday" and "next week" go stale.
  const relative = RELATIVE_DAY.exec(it.headline);
  if (relative)
    out.push(
      `${label}.headline: "${relative[0]}" goes stale while the post is pinned for a week. Leave the day to the date chip.`,
    );
  // The date chip carries the date and time on slide 1: never twice.
  if (it.when.kind !== "as_of") {
    const date = HEADLINE_DATE.exec(it.headline);
    if (date)
      out.push(
        `${label}.headline: "${date[0]}" is on the date chip right under it. Say the thing and the action ("BPRD winter sign-ups open"); the chip says when.`,
      );
    const time =
      "time" in it.when && it.when.time
        ? /\b\d{1,2}(?::\d\d)?\s*(?:a\.?m\.?|p\.?m\.?)|\bnoon\b/i.exec(
            it.headline,
          )
        : null;
    if (time)
      out.push(
        `${label}.headline: "${time[0]}" is on the date chip right under it. Leave the time to the chip.`,
      );
  }
  // Another town's story says whose it is, up front.
  if (
    isTownFallback(it.town) &&
    !new RegExp(`\\b${it.town.replace(" ", "\\s+")}\\b`, "i").test(it.headline)
  )
    out.push(
      `${label}.headline: a ${it.town} story names ${it.town} in its headline ("${it.town}'s Hub pool closes for repairs").`,
    );
  if (headlineWords(it.headline) > HEADLINE_WORDS_MAX)
    out.push(
      `${label}.headline: ${HEADLINE_WORDS_MAX} words at most (it's the teaser's hero).`,
    );
  for (const n of ungroundedNumbers(ours, it.source.quotes))
    out.push(
      `${label}: "${n}" isn't in your quotes. Every number, price and time comes from the source's own words.`,
    );
  if (/[—–]|--/.test(ours))
    out.push(`${label}: no dashes; use a period or a comma.`);
  if (/[.!?]$/.test(it.headline.trim()) && !/\b(Mt|St)\.$/.test(it.headline))
    out.push(`${label}.headline: no period at the end (it's a headline).`);
  if (/\bbreaking\b/i.test(ours))
    out.push(
      `${label}: never "breaking". Code marks a truly new item "Just in".`,
    );
  if (/\b(just in|just announced)\b/i.test(ours))
    out.push(`${label}: code adds "Just in" when the page says it's new.`);
  if (/\bupdate[sd]?\b/i.test(ours))
    out.push(`${label}: no "update" (say what changed).`);
  const banned = bannedTopic(`${ours} ${it.source.quotes.join(" ")}`, it.topic);
  if (banned)
    out.push(
      `${label}: ${banned} is never Bend family news (no crime, courts, tragedy, accidents, politics, illness or threats).`,
    );
  for (const p of nameProblems(ours, {
    sourceName: sourceName ?? "",
    quotes: it.source.quotes,
  }))
    out.push(
      `${label}: "${p}" reads like a person's name. Never name people; name the place or the organization (capitalize only place names).`,
    );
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
  if (
    "time" in it.when &&
    it.when.time &&
    !it.source.quotes.some((q) =>
      newsTimeIn(
        q,
        it.when.kind !== "as_of" && "time" in it.when ? it.when.time! : "",
      ),
    )
  )
    out.push(
      `${label}.when.time: no quote prints ${it.when.time} (the same hour, minutes and a.m. or p.m.). Leave the time out, or quote it.`,
    );
  return out;
}

const stop = (s: string) =>
  /[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`;

/** Every word of ours in a story: headline, what, detail titles and points. */
export function ourWords(it: {
  headline: string;
  what: string;
  details: readonly { title: string; points: readonly string[] }[];
}): string {
  return [
    stop(it.headline),
    stop(it.what),
    ...it.details.flatMap((d) => [stop(d.title), ...d.points.map(stop)]),
  ].join(" ");
}

/**
 * Numbers in our words the quotes don't print: prices ("$8" against
 * "$8.00"), clock times and plain numbers. Every number comes from the
 * source.
 */
export function ungroundedNumbers(
  ours: string,
  quotes: readonly string[],
): string[] {
  const q = normalizeText(quotes.join(" ")).toLowerCase();
  const out = new Set<string>();
  for (const m of ours.matchAll(/\$\s?\d+(?:\.\d{2})?|\d+(?::\d{2})?/g)) {
    const tok = m[0];
    if (tok.startsWith("$")) {
      if (!quoteHasPrice(q, tok)) out.add(tok);
    } else if (tok.includes(":")) {
      if (!q.includes(tok)) out.add(tok);
    } else if (!new RegExp(`(^|[^\\d])${Number(tok)}(?!\\d)`).test(q))
      out.add(tok);
  }
  return [...out];
}

// --- Composing ---------------------------------------------------------------

const isBend = (t: string) => t === "Bend";
const isRegion = (t: string) => REGION.includes(t as NewsTown);
/** A story in one town that isn't Bend (only ever a fallback). */
export const isTownFallback = (t: string) => !isBend(t) && !isRegion(t);

/**
 * The masthead, one line: "Bend family news" for a Bend story;
 * "Bend-area family news" for a county- or region-wide story, or another
 * town's (its headline and town chip name the town). Never another
 * town's own masthead.
 */
export function newsTitle(town: string): string {
  return isBend(town) ? "Bend family news" : "Bend-area family news";
}

/** The caption's first words: "Bend", "Bend and nearby", "Heads up, Redmond". */
export function captionLead(town: string): string {
  if (isBend(town)) return "Bend";
  if (isRegion(town)) return "Bend and nearby";
  return `Heads up, ${town}`;
}

/**
 * The caption's first line. Another town's story reads on after its lead
 * in lowercase ("Heads up, Redmond: the Hub pool closes Dec 14 to 18."),
 * with its town's name taken off the front ("Redmond's Hub pool").
 */
export function captionFirst(
  story: Pick<NewsItem, "town" | "headline" | "isNew"> & {
    when?: NewsWhen;
  },
) {
  // A caption has no chip: its first line carries the date the slide's
  // chip shows ("Bend: BPRD winter sign-ups open Dec 8 at 6 am.").
  const date = story.when ? captionDate(story.when) : "";
  const headline = date ? `${story.headline} ${date}` : story.headline;
  if (!isTownFallback(story.town))
    return `${captionLead(story.town)}${story.isNew ? `, ${NEWS_COPY.justIn.toLowerCase()}` : ""}: ${stop(headline)}`;
  const h = headline
    .replace(new RegExp(`^${story.town}(?:'s|’s)\\s+`, "i"), "the ")
    .replace(new RegExp(`^(?:in|at)\\s+${story.town},?\\s+`, "i"), "");
  // Lowercase after the colon, unless it opens with a name ("Hub", "BPRD").
  const first = h.split(/\s+/)[0] ?? "";
  const keep =
    /^[A-Z]{2,}$/.test(first) ||
    (knownWord(first, new Set()) && !COMMON.has(first.toLowerCase()));
  return `${captionLead(story.town)}: ${stop(keep ? h : h.replace(/^./, (c) => c.toLowerCase()))}`;
}

/** The date words a caption adds after the headline: "Dec 8 at 6 am", "Dec 14 to 18". */
export function captionDate(w: NewsWhen): string {
  const t = "time" in w && w.time ? ` at ${w.time}` : "";
  switch (w.kind) {
    case "on":
      return `${monthDay(w.from)}${t}`;
    case "starts":
      return `starting ${monthDay(w.from)}${t}`;
    case "by":
      return `by ${monthDay(w.from)}${t}`;
    case "until":
      return `through ${monthDay(w.to)}`;
    case "range":
      return spanText(w.from, w.to);
    case "as_of":
      return "";
  }
}

/** A town's own hashtag for its fallback story: "#RedmondOregon". */
export const townTag = (town: string) =>
  `#${town.replace(/[^A-Za-z]/g, "")}Oregon`;

/**
 * A source's short name, for the close, the caption and the page's
 * button. An acronym ("BPRD") is spelled out beside it on the detail
 * slide's source line, so no slide uses one unexplained.
 */
const SHORT: Record<string, string> = {
  "Bend Park & Recreation District": "BPRD",
  "Bend-La Pine Schools": "school district",
  "Deschutes County": "county",
  "Deschutes Public Library": "library",
  "Deschutes National Forest": "Forest Service",
  "Redmond Area Park and Recreation District": "RAPRD",
  "Redmond School District": "school district",
  "Sisters School District": "school district",
  "Crook County Parks & Recreation": "Crook County Parks",
};
export const shortSource = (name: string) => SHORT[name] ?? name;
/** The detail slide's source: "Bend Park & Recreation District (BPRD)". */
export const sourceName = (name: string) =>
  /^[A-Z]{2,}$/.test(SHORT[name] ?? "") ? `${name} (${SHORT[name]})` : name;

/** What the source's page is, by topic ("sign-up page"). */
const PAGE_NOUN: Record<string, string> = {
  registration: "sign-up page",
  closure: "closure notice",
  school_calendar: "school calendar",
  park_project: "project page",
  new_playground: "project page",
  schedule: "schedule",
  safety: "notice",
  library: "library page",
  free_day: "page",
  opening: "page",
};
export const pageNoun = (topic: string) => PAGE_NOUN[topic] ?? "page";
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

/**
 * Code's words. The close is built from the story's source and topic
 * ("The BPRD sign-up page is in our bio"), never a fake button.
 */
export const NEWS_COPY = {
  /** Not for sign-ups: there's nowhere to go. */
  fine: "Plans change, so check before you go.",
  captionClose:
    "Every Thursday we send the weekend forecast and one good plan. It's free.",
  tap: "Tap @bendplaypassport",
  plus: "Plus: free weekend picks every Thursday.",
  justIn: "Just in",
} as const;

/** The close slide's line: "The BPRD sign-up page is in our bio". */
export const closeLine = (source: string, topic: string) =>
  `The ${shortSource(source)} ${pageNoun(topic)} is in our bio`;

/** "Open the BPRD sign-up page": the post page's button. */
export const sourceButton = (source: string, topic: string) =>
  `Open the ${shortSource(source)} ${pageNoun(topic)}`;

/** Detail slides hold this many points together before splitting in two. */
export const ONE_SLIDE_POINTS = 5;

/** "Checked on BPRD's site this morning." (it's re-read just before it posts). */
export const checkedLine = (source: string) => {
  const s = shortSource(source);
  return `Checked on ${/^[A-Z]{2,}$/.test(s) ? s : `the ${s}`}'s site this morning.`;
};

const ABBR_DAY =
  /\b(sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|nesday|rsday|urday)?\b/g;
const chipWords = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(ABBR_DAY, "$1")
      .replace(/[^a-z0-9 -]+/g, " ")
      .split(/\s+/)
      .filter((w) => w && !STOP.has(w)),
  );

/**
 * Does a point only say what the date chip already says ("Sign-ups open
 * at 6 am on Tuesday, Dec 8" under "Sign-ups open Tue, Dec 8 · 6 am")?
 */
export function repeatsChip(point: string, chip: string): boolean {
  if (!chip) return false;
  const c = chipWords(chip);
  return [...chipWords(point)].filter((w) => !c.has(w)).length === 0;
}

/**
 * The caption's tip: the first point that says something the date chip
 * doesn't ("Log in before 6 am to join the online waiting room."). Every
 * point is checked against the quotes, so it's never unbacked.
 */
export function captionTip(story: Pick<NewsItem, "details" | "whenLabel">) {
  for (const d of story.details)
    for (const p of d.points)
      if (
        TIP.test(p.trim()) &&
        !repeatsChip(p, story.whenLabel) &&
        !MONTH_DAY_ANY.test(p)
      )
        return stop(p);
  return null;
}
/** A point that tells a family what to do ("Log in before 6 am ..."). */
const TIP =
  /^(log in|sign up|register|bring|book|reserve|arrive|call|wear|park|walk|bike|use|pack|come|look for|enter|apply|pick up|drop off|grab|head|ask|set an alarm|have)\b/i;
const MONTH_DAY_ANY = new RegExp(
  `\\b(${MONTH_WORDS.join("|")})\\.?\\s+\\d{1,2}\\b`,
  "i",
);

/**
 * Each detail slide's type: as big as its own copy allows (a split slide
 * with two short points isn't held to its fuller neighbor's size), but
 * one post keeps one voice: a list slide is at most one ladder step
 * bigger than a list beside it, and a statement's point at most 1.2x the
 * heading (or point) beside it. The room a cap leaves goes under the
 * points (NewsSlides.tsx). A statement's `body` is its point's size, its
 * `titleSize` its label's.
 */
export function detailTypes(
  copies: readonly Parameters<typeof detailSizes>[0][number][],
): { title: number; body: number }[] {
  const own = copies.map((c) =>
    isStatement(c)
      ? { statement: true, step: 0, size: statementFit(c).size }
      : { statement: false, step: detailStep(c), size: 0 },
  );
  // Twice: a cap can pass along a row of three.
  for (let pass = 0; pass < 2; pass++)
    own.forEach((o, i) => {
      for (const n of [own[i - 1], own[i + 1]]) {
        if (!n) continue;
        if (!o.statement && !n.statement) o.step = Math.max(o.step, n.step - 1);
        if (o.statement) {
          const near = n.statement ? n.size : DETAIL.title[n.step];
          o.size = Math.min(
            o.size,
            statementFit(copies[i], Math.round(near * 1.2)).size,
          );
        }
      }
    });
  return own.map((o) =>
    o.statement
      ? { title: statementLabel(o.size), body: o.size }
      : { title: DETAIL.title[o.step], body: DETAIL.body[o.step] },
  );
}

/**
 * The carousel: the teaser (slide 1), the detail slide (two when the
 * points don't fit one), the close. `backups` ride along in the facts
 * for the Monday re-check.
 */
export function composeBendNews(
  story: NewsItem,
  {
    slotDate,
    hashtags = [...HASHTAGS],
    backups = [],
  }: {
    slotDate: string;
    hashtags?: readonly string[];
    backups?: readonly NewsItem[];
  },
): PostSpec {
  const title = newsTitle(story.town);
  const topic = NEWS_TOPICS[story.topic as NewsTopic];
  // A short verb keeps slide 1's chip big ("Opens Tue, Dec 8 · 6 am").
  const when = whenLabel(story.when, slotDate, story.topic, true);
  const teaser: SlideSpec = {
    t: "newsteaser",
    title,
    headline: story.headline,
    topic: topic?.label ?? "News",
    icon: topic?.icon ?? "heads_up",
    when,
    town: story.town,
    isNew: story.isNew,
    size: teaserFit(title, story.headline, when).size,
  };
  const checked = story.whenLabel ? undefined : checkedLabel(slotDate);
  const named = sourceName(story.source.name);
  const source = sourceLine(named, checked);
  // A point that only says what the date chip says is left off (unless
  // it's all a section has).
  const shown = story.details.map((d) => {
    const left = d.points.filter((p) => !repeatsChip(p, story.whenLabel));
    return { title: d.title, points: left.length ? left : [...d.points] };
  });
  const copy = (sections: NewsItem["details"], chips: boolean) => ({
    sections,
    when: story.whenLabel,
    town: story.town,
    source,
    chips,
  });
  // One detail slide when the points fit it in big enough type; else one
  // per section (split at the heading), with the chips and the source
  // once, on the last.
  const total = shown.reduce((n, d) => n + d.points.length, 0);
  const together = copy(shown, true);
  const groups =
    shown.length > 1 &&
    (total > ONE_SLIDE_POINTS ||
      !detailFits(together) ||
      detailSizes([together]).body < ONE_SLIDE_BODY)
      ? shown.map((d) => [d])
      : [shown];
  const copies = groups.map((g, i) => copy(g, i === groups.length - 1));
  const sizes = detailTypes(copies);
  const details: SlideSpec[] = groups.map((g, i) => ({
    t: "newsdetail",
    n: i + 1,
    of: groups.length,
    sections: g.map((d) => ({ title: d.title, points: [...d.points] })),
    chips: i === groups.length - 1,
    when: story.whenLabel,
    town: story.town,
    source: named,
    ...(checked ? { checked } : {}),
    titleSize: sizes[i].title,
    body: sizes[i].body,
    icon: topic?.icon ?? "heads_up",
  }));
  const close: SlideSpec = {
    t: "newsclose",
    line: closeLine(story.source.name, story.topic),
    tap: NEWS_COPY.tap,
    plus: NEWS_COPY.plus,
  };
  const slides = [teaser, ...details, close];
  // Plain lines: the headline, what it means, the most useful tip (never
  // the date a third time), where the page is, and when we checked it.
  const tip = captionTip({ details: shown, whenLabel: story.whenLabel });
  const tags = isTownFallback(story.town)
    ? [
        townTag(story.town),
        ...hashtags.filter((h) => h !== townTag(story.town)),
      ]
    : [...hashtags];
  const caption = [
    captionFirst(story),
    stop(story.what),
    ...(tip ? [tip] : []),
    `${cap(pageNoun(story.topic))}: link in bio.`,
    checkedLine(story.source.name),
    "",
    ...(story.topic === "registration" ? [] : [NEWS_COPY.fine]),
    NEWS_COPY.captionClose,
    "",
    tags.slice(0, MAX_HASHTAGS).join(" "),
  ].join("\n");
  const facts: NewsFacts = {
    title,
    items: [story, ...backups].map((x) => ({ ...x })),
  };
  return {
    kind: "bend_news",
    size: "feed",
    slides,
    alts: slides.map(slideAlt),
    caption,
    // Facebook has no bio link: its caption links the post's own page
    // (links.ts fills the pending link with /social/<id>).
    fbCaption: caption.replace(
      `${cap(pageNoun(story.topic))}: link in bio.`,
      `${cap(pageNoun(story.topic))}: ${PENDING_POST_LINK}`,
    ),
    headline: story.headline,
    modelText: ourWords(story),
    facts: { news: facts, parks: [], events: [], venues: [], issue: null },
  };
}

/**
 * How many of a post's slides its Story echo draws: a news post echoes
 * its teaser only.
 */
export function echoSlides(kind: PostKind | string, slides: number): number {
  return kind === "bend_news" ? Math.min(1, slides) : slides;
}

// --- Validating (with the network through deps) ----------------------------------

/** A primary page as the news checks read it (news-page.ts). */
export type NewsPage = {
  status: number;
  /** Where redirects ended (the source rule holds for it too). */
  finalUrl?: string;
  /** The main content only: never menus, headers, footers or sidebars. */
  main: string;
  /** The page's headline (h1, else og:title, else <title>). */
  title: string;
  /** Every headline the page gives (og:title, <title>, h1). */
  heads?: string[];
  /** When the page says it was published (its own metadata), or null. */
  publishedDay?: string | null;
  /** Where each heading starts in `main` (a date's year comes from its section). */
  headAt?: number[];
  /** The whole page's text length (menus too): a script app has none. */
  textLength?: number;
  /** A redirect sent it to another site (permanent: "moved off its site"). */
  movedOff?: boolean;
  /** The page was over the size we read (4 MB): nothing to quote. */
  tooBig?: boolean;
  /** application/pdf and the like: never a source. */
  contentType?: string;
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
  /** The tip issues' subject and text (inbox, last TIP_DAYS days). */
  tips: readonly { ref: string; text: string; subject?: string }[];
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

/**
 * Query parameters kept in a refusal's page key (pageKey): the ones that
 * can say which page it is, on our sources or the CMSs they run (CivicPlus
 * `?AID=`, `?EID=`, `?CID=`; State Parks `?do=…&articleId=`; WordPress
 * `?p=`, `?page_id=`; The Events Calendar `?tribe_events=`, `?event=`; and
 * the usual ids). Every other parameter is dropped there: a refusal errs
 * toward blocking a whole page.
 */
const PAGE_PARAMS = new Set(
  "id p page_id pageid nid aid eid cid recid parkid adid newsid itemid eventid articleid do tribe_events event".split(
    " ",
  ),
);

/** Parameters that only say how someone arrived (dropped by sameUrl). */
const ARRIVAL_PARAMS = /^(utm_.*|fbclid|gclid|ref|mc_.*|sort)$/i;

/** One host for a source that moved (old links redirect to the new site). */
const HOST_ALIASES: Record<string, string> = {
  "deschutes.org": "deschutescounty.gov",
  "ssd6.org": "district.ssd6.org",
};

/** The parts every URL key shares: host, port, a path without its index page. */
function urlParts(u: string) {
  const x = new URL(u);
  const host = x.hostname.toLowerCase().replace(/^www\./, "");
  const path = x.pathname
    .replace(/\/index\.(?:html?|php)$/i, "")
    .replace(/\/+$/, "");
  return { x, host, port: x.port ? `:${x.port}` : "", path };
}

/**
 * The same page, conservatively (repeats, the Thursday email, the events
 * listing, one story a page): lowercase host without "www.", no default
 * port, no trailing slash or "/index.html", no fragment, and no arrival
 * parameters (utm_*, fbclid, gclid, ref, mc_*, sort). The path's case and
 * every other parameter stay.
 */
export function sameUrl(u: string): string {
  try {
    const { x, host, port, path } = urlParts(u);
    const query = [...x.searchParams]
      .filter(([k]) => !ARRIVAL_PARAMS.test(k))
      .map(([k, v]) => `${k}=${v}`)
      .sort()
      .join("&");
    return `${host}${port}${path}${query ? `?${query}` : ""}`;
  } catch {
    return u;
  }
}

/**
 * The page a refusal blocks, aggressively: sameUrl's rules plus the path
 * in lowercase, only the parameters that can name a page (PAGE_PARAMS),
 * a moved source's new host (HOST_ALIASES), and CivicPlus's two links to
 * one story (/m/newsflash/home/detail/N is /CivicAlerts.aspx?AID=N).
 */
export function pageKey(u: string): string {
  try {
    const { x, host, port, path } = urlParts(u);
    const h = HOST_ALIASES[host] ?? host;
    const flash = /^\/m\/newsflash\/home\/detail\/(\d+)$/i.exec(path);
    if (flash) return `${h}${port}/civicalerts.aspx?aid=${flash[1]}`;
    const query = [...x.searchParams]
      .filter(([k]) => PAGE_PARAMS.has(k.toLowerCase()))
      .map(([k, v]) => `${k.toLowerCase()}=${v}`)
      .sort()
      .join("&");
    return `${h}${port}${path.toLowerCase()}${query ? `?${query}` : ""}`;
  } catch {
    return u;
  }
}

const sameWhen = (a: NewsWhen, b: NewsWhen) =>
  JSON.stringify(a) === JSON.stringify(b);

/** How a source's front page read on Sunday (the plan's source health). */
export type SourceHealth =
  "ok" | "walled" | "moved" | "empty" | "too_big" | "unreachable" | "error";

/** Main content shorter than this is a script app or a shell: nothing to quote. */
export const HEALTHY_MAIN = 200;

/**
 * One source's health from its front page, read the way a story's page
 * is: a bot check (walled), a redirect to another site (moved), a page
 * with no main content to quote (empty: TripCheck's script app), over the
 * 4 MB we read (too big), no answer, or another status. The plan marks
 * anything but "ok" unusable, so the routine doesn't spend tries on it.
 */
export function sourceHealth(page: NewsPage | null): {
  state: SourceHealth;
  note: string;
} {
  if (!page || (page.status === 0 && !page.movedOff))
    return {
      state: "unreachable",
      note: `didn't answer${page?.unreachable ? ` (${page.unreachable})` : ""}`,
    };
  if (page.movedOff)
    return {
      state: "moved",
      note: `redirects to ${hostOf(page.finalUrl ?? "") || "another site"}`,
    };
  if (page.blocked) return { state: "walled", note: "shows a bot check" };
  if (page.tooBig) return { state: "too_big", note: "over 4 MB" };
  if (page.status !== 200)
    return { state: "error", note: `answered ${page.status}` };
  if (
    Math.max(normalizeText(page.main).length, page.textLength ?? 0) <
    HEALTHY_MAIN
  )
    return {
      state: "empty",
      note: "no main content to quote (a script app or an empty shell)",
    };
  return { state: "ok", note: "reads" };
}

/** Where a source's health is read: its front page (or its agency's path). */
export const healthUrl = (s: NewsSource) =>
  `https://${s.host}${s.paths?.[0] ?? "/"}`;
/**
 * A page that didn't answer for now (a reset, a timeout, a 5xx, a 429, a
 * bot check): try again next run, never a reason to give up on a story.
 */
export function transientPage(page: NewsPage | null): string | null {
  // Sent to another site: that's an answer, not a hiccup.
  if (page?.movedOff) return null;
  if (!page || page.status === 0)
    return `didn't answer${page?.unreachable ? ` (${page.unreachable})` : ""}`;
  if (page.status === 429 || page.status >= 500)
    return `answered ${page.status}`;
  if (page.blocked) return "showed a bot check";
  return null;
}

/** A page that can't be read at all, or null. */
function pageProblem(url: string, page: NewsPage | null): string | null {
  if (page?.movedOff)
    return `${url} moved off its site (to ${hostOf(page.finalUrl ?? "") || "another site"}).`;
  const t = transientPage(page);
  if (t) return `${url} ${t}.`;
  if (page!.status !== 200) return `${url} answered ${page!.status}.`;
  if (/pdf/i.test(page!.contentType ?? ""))
    return `${url} is a PDF; use the source's HTML page.`;
  if (page!.tooBig)
    return `${url} is over 4 MB, too big to read; use a smaller page on the source.`;
  return null;
}

const isPdf = (url: string) => /\.pdf(?:$|[?#])/i.test(url);

/**
 * Is a stored story still true on today's page? Null when it holds.
 * Every time: the date still ahead, the redirect still on the source,
 * and the headlines and opening free of banned topics and of
 * "postponed" or "canceled". A page whose main content is unchanged needs
 * nothing more; a changed one is checked again in full
 * (news-facts.ts factsProblem), and any change or edit word that wasn't
 * there before (counted) near the quotes, in the headlines or the
 * opening drops the story.
 */
export function recheckItem(
  it: Pick<NewsItem, "source" | "when" | "topic" | "town" | "page">,
  page: NewsPage | null,
  day: string,
  {
    slotDate = day,
    anyTown = false,
    sameSource,
  }: {
    slotDate?: string;
    anyTown?: boolean;
    /** Is this (final) URL still the story's source? */
    sameSource?: (url: string) => boolean;
  } = {},
): string | null {
  const bad = pageProblem(it.source.url, page);
  if (bad) return bad;
  const p = page!;
  const when = whenProblem(it.when, day);
  if (when) return when;
  if (p.finalUrl && sameSource && !sameSource(p.finalUrl))
    return `${it.source.url} now redirects off its source (${p.finalUrl}).`;
  const banned = headsBanned(p, it.topic);
  if (banned) return `${it.source.url} now shows ${banned}.`;
  const changed = seriousChange(p, it.source.quotes, it.topic);
  if (changed) return `${it.source.url} now says "${changed}".`;
  if (it.page && mainHash(p.main) === it.page.hash) return null;
  const facts = factsProblem(
    {
      topic: it.topic,
      town: it.town,
      when: it.when,
      quotes: it.source.quotes,
      anyTown,
    },
    p,
    slotDate,
  );
  if (facts) return `${it.source.url} changed: ${facts}.`;
  const fresh = moreChanges(
    it.page?.changes,
    changeCounts(p, it.source.quotes, it.topic),
  );
  if (fresh.length)
    return `${it.source.url} changed: "${fresh.join('", "')}" is new on the page.`;
  return null;
}

/** What one candidate story came to: kept (resolved), or cut with why. */
type Checked =
  | { ok: true; item: NewsItem; errors: string[]; warnings: string[] }
  | { ok: false; cut: string; errors: string[]; warnings: string[] };

/** Does a Bend-La Pine Schools page speak for Bend? Its calendar, or a quote naming the district. */
const districtSpeaksForBend = (url: string, quotes: readonly string[]) =>
  /\/calendar/i.test(url) || quotes.some((q) => /\bBend-La Pine\b/i.test(q));

/**
 * One candidate (the story, or a backup): its words, its primary source
 * (fetched now, read in its main content), its dates and its repeats.
 * `errors` are word problems the routine must fix; `cut` is a fact that
 * doesn't hold.
 */
export async function checkStory(
  it: NewsItemDraft,
  i: number,
  { slotDate, checkDay }: { slotDate: string; checkDay: string },
  deps: NewsDeps,
): Promise<Checked> {
  const label = i === 0 ? "story" : `backups[${i - 1}]`;
  const month = Number(slotDate.slice(5, 7));
  const errors: string[] = [];
  const warnings: string[] = [];
  const cut = (why: string): Checked => ({
    ok: false,
    cut: `${label}: ${why}`,
    errors,
    warnings,
  });
  const source = sourceFor(it.source.url, deps.venues);
  errors.push(
    ...itemWordProblems(it, i, { month, sourceName: source?.name ?? null }),
  );
  const ours = ourWords(it);
  // Our own words: never a run lifted from a tip issue.
  for (const tip of deps.tips) {
    const run =
      sharedRun(ours, tip.text) ??
      (tip.subject ? sharedRun(it.headline, tip.subject, SUBJECT_RUN) : null);
    if (run || overlap(ours, tip.text) >= OVERLAP_LIMIT) {
      errors.push(
        `${label}: too close to a newsletter's words${run ? ` ("${run}")` : ""}. Their issues are a tip sheet: write it fresh, in our words.`,
      );
      break;
    }
  }
  if (!source)
    return cut(
      `${hostOf(it.source.url) || it.source.url} isn't a primary source we accept (the agency, district or venue that runs it; see the plan's sources).`,
    );
  if (isPdf(it.source.url))
    return cut("it's a PDF; use the source's HTML page.");
  if (source.towns !== "any" && !source.towns.includes(it.town))
    return cut(`${source.name} doesn't speak for ${it.town}.`);
  // A source for several towns: the quotes must name this one (the
  // school district's own calendar, or a quote naming the district,
  // speaks for Bend).
  const district =
    source.name === "Bend-La Pine Schools" &&
    isBend(it.town) &&
    districtSpeaksForBend(it.source.url, it.source.quotes);
  if (
    !isRegion(it.town) &&
    (source.towns === "any" || source.towns.length > 1) &&
    !district &&
    !townsNamed(it.source.quotes.join(" ")).includes(it.town)
  )
    return cut(
      `the quotes from ${source.name} don't name ${it.town}, so it can't be called ${it.town} news.`,
    );
  const wp = whenProblem(it.when, slotDate);
  if (wp) return cut(wp);
  // Repeats: our recent news, the Thursday email, the events roundup.
  const u = sameUrl(it.source.url);
  const again = deps.recent.find(
    (r) =>
      // The aggressive page key: a repeat is the cheap mistake to avoid.
      (pageKey(r.url) === pageKey(it.source.url) &&
        sameWhen(r.when, it.when)) ||
      sameHeadline(it.headline, r.headline),
  );
  if (again) return cut(`already in Bend family news on ${again.slotDate}.`);
  if (deps.issueUrls.has(u))
    return cut("the last Thursday email already told it.");
  if (deps.eventUrls.has(u))
    return cut(
      "it's an event on our listing (Tuesday's roundup has it), not news.",
    );
  const page = await deps.fetch(it.source.url).catch(() => null);
  const bad = pageProblem(it.source.url, page);
  if (bad) return cut(bad);
  const p = page!;
  // Redirects end on the same source (a state site's agency path too).
  if (p.finalUrl && sourceFor(p.finalUrl, deps.venues)?.name !== source.name)
    return cut(
      `${it.source.url} redirects to ${hostOf(p.finalUrl)}${new URL(p.finalUrl).pathname}, which isn't ${source.name}.`,
    );
  const facts = factsProblem(
    {
      topic: it.topic,
      town: it.town,
      when: it.when,
      quotes: it.source.quotes,
      anyTown: source.towns === "any",
    },
    p,
    slotDate,
  );
  if (facts) return cut(`${facts}.`);
  // Every date, time, price and "free" in our words, from the quotes.
  for (const c of claimProblems(ours, {
    when: it.when,
    quotes: it.source.quotes,
    main: p,
    heads: p.heads ?? (p.title ? [p.title] : []),
    slotDate,
  }))
    errors.push(`${label}: ${c}.`);
  const run = sharedRun(ours, p.main);
  if (run)
    errors.push(
      `${label}: "${run}" is the source's own wording. Say it in our words (the quotes carry theirs).`,
    );
  // "Just in" only from the page's own publish date.
  const pub = p.publishedDay ?? null;
  const isNew = !!pub && pub <= checkDay && pub >= addDays(slotDate, -NEW_DAYS);
  return {
    ok: true,
    errors,
    warnings,
    item: {
      topic: it.topic,
      town: it.town,
      headline: it.headline,
      what: it.what,
      details: it.details.map((d) => ({
        title: d.title,
        points: [...d.points],
      })),
      when: it.when,
      whenLabel: whenLabel(it.when, slotDate, it.topic),
      source: {
        name: source.name,
        url: it.source.url,
        quotes: it.source.quotes,
      },
      isNew,
      key: itemKey(it.source.url, it.headline),
      ...(p.finalUrl && p.finalUrl !== it.source.url
        ? { finalUrl: p.finalUrl }
        : {}),
      publishedDay: pub,
      page: {
        hash: mainHash(p.main),
        length: normalizeText(p.main).length,
        changes: changeCounts(p, it.source.quotes, it.topic),
      },
    },
  };
}

/**
 * The fallback rule (James): a story in another single town (Redmond,
 * Sisters) only when no Bend or region-wide story is handed in, and as a
 * backup only after all of them. Problems, or [].
 */
export function orderProblems(towns: readonly string[]): string[] {
  const out: string[] = [];
  const lead = (t: string) => !isTownFallback(t);
  if (isTownFallback(towns[0]) && towns.some(lead))
    out.push(
      `story: a ${towns[0]} story can lead only when no Bend or region-wide story is handed in. Make it a backup, after them.`,
    );
  const firstTown = towns.findIndex(isTownFallback);
  if (firstTown >= 0 && towns.slice(firstTown).some(lead))
    out.push(
      "backups: a story in another single town comes after every Bend and region-wide story.",
    );
  return out;
}

/**
 * Check a hand-in: the story must hold now (its words, its source, its
 * dates, its repeats); each backup is checked the same way, and a backup
 * that doesn't hold is dropped with a warning (the post still goes).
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
  const all = [draft.story, ...draft.backups];
  errors.push(...orderProblems(all.map((x) => x.town)));
  const urls = all.map((x) => sameUrl(x.source.url));
  urls.forEach((u, i) => {
    if (urls.indexOf(u) !== i)
      errors.push(
        `${i ? `backups[${i - 1}]` : "story"}: the same page as another candidate; one story per page.`,
      );
  });
  const ex = exclamationProblem([
    draft.story.headline,
    draft.story.what,
    ...draft.story.details.flatMap((d) => [d.title, ...d.points]),
  ]);
  if (ex) errors.push(ex);
  const at = { slotDate, checkDay };
  const story = await checkStory(draft.story, 0, at, deps);
  errors.push(...story.errors);
  warnings.push(...story.warnings);
  if (!story.ok) {
    cut.push(story.cut);
    errors.push(
      "The story doesn't hold up (see cut). Fix it, or make your best backup the story.",
    );
    return report();
  }
  const backups: NewsItem[] = [];
  for (const [j, b] of draft.backups.entries()) {
    const r = await checkStory(b, j + 1, at, deps);
    if (r.ok && !r.errors.length) backups.push(r.item);
    else
      warnings.push(
        `backups[${j}] dropped: ${r.ok ? r.errors.join(" ") : r.cut}`,
      );
  }
  if (errors.length) return report({ items: [story.item, ...backups] });
  const spec = composeBendNews(story.item, {
    slotDate,
    hashtags: draft.hashtags,
    backups,
  });
  errors.push(...specProblems(spec));
  return report({ spec, items: [story.item, ...backups] });
}

/** The drawn post's limits: every slide fits, the caption leads truthfully. */
export function specProblems(spec: PostSpec): string[] {
  const out: string[] = [];
  for (const s of spec.slides) {
    if (s.t === "newsteaser" && !teaserFit(s.title, s.headline, s.when).fits)
      out.push(`"${s.headline}": too long for the teaser; say it shorter.`);
    if (
      s.t === "newsdetail" &&
      !detailFits({
        sections: s.sections,
        when: s.when,
        town: s.town,
        source: sourceLine(s.source, s.checked),
        chips: s.chips,
      })
    )
      out.push(
        `Detail "${s.sections[0]?.title}": too long to fit its slide; fewer or shorter points.`,
      );
  }
  if ((spec.caption ?? "").length > 2200)
    out.push("The caption is over 2,200 characters.");
  const town = spec.facts.news?.items[0]?.town ?? "Bend";
  if (!(spec.caption ?? "").startsWith(captionLead(town)))
    out.push(`The caption must open with "${captionLead(town)}".`);
  return out;
}

/** The rules in words, for the plan the routine reads (one source of truth). */
export function newsRules() {
  return {
    story: `Exactly one story a post: the week's best Bend family news, or a county- or region-wide story that includes Bend. A story in another single town (Redmond, Sisters...) only when no Bend or region-wide story holds: then it may lead (under the "Bend-area family news" masthead), and as a backup it always comes after every Bend and region-wide one. Add up to ${BACKUPS_MAX} backups, best first: if the story no longer holds Monday morning, code posts the first backup that does.`,
    headline: `The teaser's hero, our words: the thing and what to do or what's at stake, ${HEADLINE_WORDS_MAX} words and ${HEADLINE_MAX} characters at most ("BPRD winter sign-ups open", with the chip "Opens Tue, Dec 8 · 6 am" under it). No period, never "breaking", "just in" or "update", at most one "!" in the post. No date, day or time: the date chip right under it carries those (and the caption adds them). Never "Tuesday" or "next week" either (the post is pinned for a week). Another town's story names the town ("Redmond's Hub pool closes for repairs"). Every day, time and number in it must be backed by your quotes.`,
    what: `What it means for a family, 1 or 2 sentences, ${WHAT_MAX} characters, ${SENTENCE_MAX_WORDS} words a sentence at most (the caption's second line).`,
    details: `1 or 2 sections, each a heading (${DETAIL_TITLE_MAX} characters) and 1 to ${POINTS_MAX} points (${POINT_MAX} characters each): who it's for, what, when, where, how much, what to do ("Sign-ups open at 6 am on Tuesday, Dec 8"). Two sections share one slide only when their points (${ONE_SLIDE_POINTS} at most) still set at ${ONE_SLIDE_BODY} px or more; otherwise each gets its own slide. A heading is a full label ("What to know", never "Know"): a section with one point shows its heading as the label over one big statement.`,
    claims:
      'Every date or weekday in your words is the story\'s or printed in a quote, and a weekday beside a date is that date\'s own. Dates are words ("Dec 9"), never "12/9", "tomorrow", "this weekend", "next Tuesday" or "the 9th". Every clock time is printed, to the minute and a.m. or p.m., in the sentence or listing line that gives the story\'s date (an as_of story: its dated line). Every hour you write carries its own a.m. or p.m., or is noon or midnight ("9 a.m. to 2 p.m.", "10 a.m. to noon"; never "9 to 2", "6-8 pm" or "6 pm to 10"). Every day in a run of yours ("Dec 12 and 19", "Dec 14-16") is printed, and a range of yours is a range the page prints, first and last day alike. A time range\'s two ends, and a time with what it\'s for (doors, the show, sign-ups, skating, swimming), come from one piece of the dated line. Open or closed on a date is what the page says for that date, and a closure\'s start and end are printed in one quote sentence. A price\'s condition ("with a paying adult", "with paid admission", members, residents, pass holders, a donation) is in your words too. A day the page lists with hours is open. A price or "free" is printed in one quote sentence for the same people or thing named on either side of it (kids, adults, rentals, admission, lessons), each group its own, and kids with the ages the page gives ("Children under 3 are free" backs "Kids under 3 skate free", never "Kids skate free"). Every age you give ("ages 6-12", "under 3") is an age a quote gives. Every other number is printed in one quote sentence with the thing it counts ("500 spots"). "Bucks", "half price" and "percent off" only when printed. "Every Tuesday", "weekly" and "daily" only when a quote says so. A place you name with a date is printed with that date in one quote sentence. Numbers are digits, never words.',
    names:
      "Capitalize only place names. A capitalized word that isn't a place, town, month, weekday or the source's name reads as a person's name and is refused, even when the page uses it.",
    quotes:
      "1 to 3 quotes copied verbatim from the page's main content (never its menus, header, footer, sidebar or related stories), 20 to 300 characters each. One is a sentence of 40+ characters. The quote that prints the story's date also names the topic (closure: closed; registration: registration or sign-ups). Every date is printed (month and day, with the right weekday if one is printed, and the right year). HTML pages only, never a PDF.",
    when: 'on | starts | by (from, and an optional time like "6 am" that a quote prints), until (to), range (from, to), or as_of: something ongoing, only when the page was published in the last 45 days or a quote prints a date from 45 days back to 90 ahead.',
    just_in: `Code stamps "Just in" only when the page's own article:published_time (or its JSON-LD datePublished) says it was published within ${NEW_DAYS} days of the post.`,
    stale:
      'A page that says postponed, canceled, rescheduled, moved to, delayed or on hold (headline, opening, or near a quote) is never a story, except the words that are the story itself: a closure "until further notice", a schedule "moved to" or "delayed", an opening "delayed". A date\'s year comes from the quote or its own section of the page, else the page\'s publish day (within 9 months before). A page published more than 9 months before the story\'s date is last year\'s.',
    copying: `Never ${COPY_RUN} words in a row from a newsletter issue or the source page, never ${SUBJECT_RUN} in a row from an issue's subject line in a headline, and nothing whose word overlap with an issue reaches ${OVERLAP_LIMIT}.`,
    towns:
      "Name no other town in its words. A source for several towns (library, county, schools) must name the town in a quote (Bend-La Pine Schools' calendar, or a quote naming the district, counts for Bend). A statewide source (State Parks, the forest) must name a Central Oregon place and no city outside it.",
    banned:
      "No crime, police, courts, deaths, accidents, politics (elections, levies, bonds, school board), illness outbreaks, threats, lockdowns, wildfires or evacuations (a safety notice may say wildfire smoke): not in our words, the quotes, the page's headlines, its opening, or around the quotes.",
    repeats: `Not in Bend family news in the last ${NEWS_REPEAT_WEEKS} weeks (same page and date, or the same headline), not in the last Thursday email, and not an event on our listing (Tuesday's roundup).`,
    recheck:
      "Monday morning the page is read again. Every time: the date, the redirect, and the headlines and opening (no banned topic, no postponed or canceled). If the main content changed, every rule runs again, and a change or edit word that wasn't there before drops the story; the first backup that holds goes instead. A page that doesn't answer is tried again next run; one that moved to another site is final. James gets a preview of every candidate Sunday, with a veto on each; a candidate his preview didn't reach by 6 am waits until he's had it an hour.",
  };
}

/**
 * Why a pinned story came off the pin when its day simply passed: no
 * email and no "Plans changed" on its page. Any other reason gets both.
 */
export const DATE_PASSED = "date passed";

/** Days a post page keeps its "Just in" stamp. */
export const JUST_IN_PAGE_DAYS = 7;

/** What the post's own page (/social/<id>) shows of its story, or null. */
export function newsView(spec: PostSpec, slotDate: string, today?: string) {
  const it = spec.facts?.news?.items?.[0];
  if (!it) return null;
  return {
    title: spec.facts.news!.title,
    headline: it.headline,
    what: it.what,
    // As the slides show them: a point that only repeats the date chip is off.
    details: (it.details ?? []).map((d) => {
      const left = d.points.filter((p) => !repeatsChip(p, it.whenLabel));
      return { title: d.title, points: left.length ? left : d.points };
    }),
    // The daily re-check found it no longer holds (not just its day passing).
    plansChanged:
      !!spec.facts.news?.unpinned && spec.facts.news.unpinned !== DATE_PASSED,
    // Sign-ups have nowhere to "go".
    goNote: it.topic !== "registration",
    when: it.whenLabel,
    checked: it.whenLabel ? null : checkedLabel(slotDate),
    town: it.town,
    // A week later it isn't news "just in" any more.
    isNew:
      it.isNew && (!today || daysBetween(slotDate, today) < JUST_IN_PAGE_DAYS),
    source: {
      name: sourceName(it.source.name),
      url: it.source.url,
      label: sourceButton(it.source.name, it.topic),
    },
  };
}
