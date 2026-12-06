import { z } from "zod";
import { monthDay, shortDate } from "@/lib/events/model";
import { addDays, daysBetween } from "@/lib/news/time";
import {
  blockedLink,
  normalizeText,
  quoteHasPrice,
  quoteHasTime,
} from "@/lib/news/validate";
import {
  detailFits,
  detailSizes,
  sourceLine,
  teaserFit,
} from "@/components/social/news-fit";
import type { NewsFacts, NewsItem, NewsWhen } from "./bend-news-types";
import { sentencesOf, slideAlt, spanText } from "./compose";
import { PENDING_POST_LINK } from "./links";
import {
  COPY,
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
  changeWords,
  factsProblem,
  MONTH_WORDS,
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
 * Bend family news: Monday's news-desk carousel for @park_roulette (James,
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
/**
 * "Lead with Bend": a story is a Bend story, or a county- or region-wide
 * one that includes Bend ("Bend and nearby"). Another town's own news is
 * a follow-up (a "Bend and Redmond" masthead on one Redmond story reads
 * as a stretch).
 */
export const STORY_TOWNS = ["Bend", "Deschutes County", "Central Oregon"];
/** "Just in" when the page says it was published this recently (days, ~48 h). */
export const NEW_DAYS = 2;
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
  "bprd odot raprd sharc aqi tripcheck santa lego".split(" "),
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
  `log join see find call visit read save look ask apply book reserve carry leave bring pack arrive wear dress pick expect give keep make use watch wait stay skip come meet grab head go got get set rent buy pay print enter follow ride hike sled what what's how who where why designs a an the this that these those it its it's there here they their you your we our all any both each every some no not one two three four five six seven eight nine ten first last next new now more most less few many much and but or so if when while after before until since because as at by for from in into of on to with without about over under up down out off again also just only even still yet then than very too please plan plans bring check get go head take try walk bike drive park ride swim skate sign sign-ups sign-up registration register classes class lessons lesson camps camp kids kid families family parents youth teens little littles toddlers babies designs design building build work crews crew construction public drop-in drop rental rentals free admission tickets ticket doors hours hours. open opens opening closed closes closing reopens starts start begins begin runs run ends end winter spring summer fall autumn snow ice weather roads road trail trails paths path parking lot lots story stories music songs games art crafts books library school schools no-school break holidays holiday days day week weekend tonight today tomorrow morning afternoon evening programs program sessions session spots space seats signups enrollment applications`.split(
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

/** @deprecated name kept for tests: runs of two or more name-like words. */
export function personLike(text: string): string[] {
  return nameProblems(text).filter((r) => r.split(" ").length >= 2);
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
export function whenLabel(w: NewsWhen, slotDate: string): string {
  const at = (s: string) => ("time" in w && w.time ? `${s} · ${w.time}` : s);
  switch (w.kind) {
    case "on":
      return at(shortDate(w.from));
    case "starts":
      return at(
        w.from > slotDate
          ? `Starts ${shortDate(w.from)}`
          : w.from === slotDate
            ? "Starts today"
            : `Since ${monthDay(w.from)}`,
      );
    case "by":
      return at(`By ${shortDate(w.from)}`);
    case "until":
      return `Through ${shortDate(w.to)}`;
    case "range":
      return spanText(w.from, w.to);
    case "as_of":
      return "";
  }
}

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
    ...textProblems(ours, { month, label }),
    ...voiceProblems(ours, label),
    ...longSentences(it.what, `${label}.what`),
    ...it.details.flatMap((d, j) =>
      d.points.flatMap((p) => longSentences(p, `${label}.details[${j}]`)),
    ),
  ];
  if (sentencesOf(it.what).length > 2)
    out.push(`${label}.what: 1 or 2 short sentences.`);
  if (it.headline.trim().split(/\s+/).length > HEADLINE_WORDS_MAX)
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
  const banned = bannedTopic(`${ours} ${it.source.quotes.join(" ")}`);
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
      quoteHasTime(
        normalizeText(q),
        it.when.kind !== "as_of" && "time" in it.when ? it.when.time! : "",
      ),
    )
  )
    out.push(
      `${label}.when.time: no quote prints ${it.when.time}. Leave the time out, or quote it.`,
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

/** The headline repeats its own date chip ("Tuesday", "Dec 8"): a warning. */
function restatesDate(it: NewsItemDraft): boolean {
  const days = whenDays(it.when);
  if (!days.length) return false;
  const h = it.headline.toLowerCase();
  return days.some((d) => {
    const [, m, dd] = d.split("-").map(Number);
    const wd = shortDate(d).slice(0, 3).toLowerCase();
    return (
      new RegExp(`\\b${wd}[a-z]*\\b`).test(h) ||
      new RegExp(`\\b(${MONTH_WORDS[m - 1]})\\.?\\s+${dd}\\b`).test(h)
    );
  });
}

// --- Composing ---------------------------------------------------------------

const isBend = (t: string) => t === "Bend";

/**
 * The masthead: "Bend family news" for a Bend story; "Bend and nearby
 * family news" for one the county or the region shares with Bend.
 */
export function newsTitle(town: string): string {
  return isBend(town) ? "Bend family news" : "Bend and nearby family news";
}

/** The caption's first words: "Bend" or "Bend and nearby". */
const captionPlace = (town: string) =>
  isBend(town) ? "Bend" : "Bend and nearby";

/**
 * Code's words. The close is one block (`line`, `sub`, `cta`, `fine`), so
 * a later change of where the link goes is a copy swap.
 */
export const NEWS_COPY = {
  fine: "Checked with its source the morning it posts. Plans change, so check before you go.",
  captionClose:
    "Every Thursday we send the weekend forecast and one good plan. It's free.",
  captionLink: "Link in bio for the source.",
  close: {
    line: "Details and the source link: link in bio.",
    sub: "Free Thursday email: the weekend plan.",
    cta: COPY.bio,
    fine: "Checked with its source the morning it posts.",
  },
  justIn: "Just in",
} as const;

/**
 * The carousel: the teaser (slide 1), the 1 or 2 detail slides, the
 * close. `backups` ride along in the facts for the Monday re-check.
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
  const teaser: SlideSpec = {
    t: "newsteaser",
    title,
    headline: story.headline,
    topic: topic?.label ?? "News",
    icon: topic?.icon ?? "heads_up",
    when: story.whenLabel,
    town: story.town,
    isNew: story.isNew,
    size: teaserFit(title, story.headline).size,
  };
  const checked = story.whenLabel ? undefined : checkedLabel(slotDate);
  const copies = story.details.map((d) => ({
    title: d.title,
    points: d.points,
    when: story.whenLabel,
    town: story.town,
    source: sourceLine(story.source.name, checked),
  }));
  const sizes = detailSizes(copies);
  const details: SlideSpec[] = story.details.map((d, i) => ({
    t: "newsdetail",
    n: i + 1,
    of: story.details.length,
    title: d.title,
    points: d.points,
    when: story.whenLabel,
    town: story.town,
    source: story.source.name,
    ...(checked ? { checked } : {}),
    titleSize: sizes.title,
    body: sizes.body,
  }));
  const close: SlideSpec = {
    t: "cta",
    line: NEWS_COPY.close.line,
    cta: NEWS_COPY.close.cta,
    sub: NEWS_COPY.close.sub,
    fine: NEWS_COPY.close.fine,
    icon: "link",
  };
  const slides = [teaser, ...details, close];
  const lead = `${captionPlace(story.town)}${story.isNew ? `, ${NEWS_COPY.justIn.toLowerCase()}` : ""}: ${stop(story.headline)}`;
  const caption = [
    lead,
    stop(story.what),
    ...(story.whenLabel ? [`When: ${story.whenLabel}.`] : []),
    `Source: ${story.source.name}.`,
    NEWS_COPY.captionLink,
    "",
    NEWS_COPY.fine,
    NEWS_COPY.captionClose,
    "",
    hashtags.join(" "),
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
      NEWS_COPY.captionLink,
      `${COPY.fbDetails} ${PENDING_POST_LINK}`,
    ),
    headline: story.headline,
    modelText: ourWords(story),
    facts: { news: facts, parks: [], events: [], venues: [], issue: null },
  };
}

/**
 * How many of a post's slides its Story echo draws: a news post echoes
 * its cover only (seven news frames in a row is a lot of Story).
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
  /** The page's headline. */
  title: string;
  /** When the page says it was published (its own metadata), or null. */
  publishedDay?: string | null;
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

/** A page that can't be read at all, or null. */
function pageProblem(url: string, page: NewsPage | null): string | null {
  if (!page || page.status === 0)
    return `${url} didn't answer${page?.unreachable ? ` (${page.unreachable})` : ""}.`;
  if (page.status !== 200) return `${url} answered ${page.status}.`;
  if (page.blocked) return `${url} showed a bot check.`;
  return null;
}

/**
 * Is a stored item still true on today's page? Null when it holds. A page
 * whose main content is unchanged only needs its date still ahead; a
 * changed page is checked again in full (news-facts.ts factsProblem), and
 * any new "postponed", "canceled", "rescheduled", "moved to" or "updated"
 * near the quotes drops the item.
 */
export function recheckItem(
  it: Pick<NewsItem, "source" | "when" | "topic" | "town" | "page">,
  page: NewsPage | null,
  day: string,
  {
    slotDate = day,
    anyTown = false,
  }: { slotDate?: string; anyTown?: boolean } = {},
): string | null {
  const bad = pageProblem(it.source.url, page);
  if (bad) return bad;
  const p = page!;
  const when = whenProblem(it.when, day);
  if (when) return when;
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
  const before = new Set(it.page?.changes ?? []);
  const fresh = changeWords(p.main, it.source.quotes).filter(
    (w) => !before.has(w),
  );
  if (fresh.length)
    return `${it.source.url} changed: "${fresh.join('", "')}" is new next to the quotes.`;
  return null;
}

/** @deprecated the old name. */
export const itemHolds = (
  it: Pick<NewsItem, "source" | "when" | "topic" | "town" | "page">,
  page: NewsPage | null,
  day: string,
) => recheckItem(it, page, day);

/** What one candidate story came to: kept (resolved), or cut with why. */
type Checked =
  | { ok: true; item: NewsItem; errors: string[]; warnings: string[] }
  | { ok: false; cut: string; errors: string[]; warnings: string[] };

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
  if (restatesDate(it))
    warnings.push(
      `${label}.headline: the date chip already says when; spend the headline on what.`,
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
  if (!STORY_TOWNS.includes(it.town))
    return cut(
      `a ${it.town} story can't lead Bend family news yet (Bend, or a county- or region-wide story that includes Bend).`,
    );
  if (!source)
    return cut(
      `${hostOf(it.source.url) || it.source.url} isn't a primary source we accept (the agency, district or venue that runs it; see the plan's sources).`,
    );
  if (source.towns !== "any" && !source.towns.includes(it.town))
    return cut(`${source.name} doesn't speak for ${it.town}.`);
  // A source for several towns: the quotes must name this one.
  if (
    !REGION.includes(it.town) &&
    (source.towns === "any" || source.towns.length > 1) &&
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
      (sameUrl(r.url) === u && sameWhen(r.when, it.when)) ||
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
      whenLabel: whenLabel(it.when, slotDate),
      source: {
        name: source.name,
        url: it.source.url,
        quotes: it.source.quotes,
      },
      isNew,
      publishedDay: pub,
      page: {
        hash: mainHash(p.main),
        length: normalizeText(p.main).length,
        changes: changeWords(p.main, it.source.quotes),
      },
    },
  };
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

/** The drawn post's limits: every slide fits, the caption opens with Bend. */
export function specProblems(spec: PostSpec): string[] {
  const out: string[] = [];
  for (const s of spec.slides) {
    if (s.t === "newsteaser" && !teaserFit(s.title, s.headline).fits)
      out.push(`"${s.headline}": too long for the teaser; say it shorter.`);
    if (
      s.t === "newsdetail" &&
      !detailFits({
        title: s.title,
        points: s.points,
        when: s.when,
        town: s.town,
        source: sourceLine(s.source, s.checked),
      })
    )
      out.push(
        `Detail "${s.title}": too long to fit its slide; fewer or shorter points.`,
      );
  }
  if ((spec.caption ?? "").length > 2200)
    out.push("The caption is over 2,200 characters.");
  if (!/^Bend\b/.test(spec.caption ?? ""))
    out.push("The caption must open with Bend.");
  return out;
}

/** The rules in words, for the plan the routine reads (one source of truth). */
export function newsRules() {
  return {
    story: `Exactly one story a post: the week's best Bend family news (or a county- or region-wide story that includes Bend). Add up to ${BACKUPS_MAX} backups, best first: if the story no longer holds Monday morning, code posts the first backup that does.`,
    headline: `The teaser's hero, our words: ${HEADLINE_WORDS_MAX} words and ${HEADLINE_MAX} characters at most, no period, never "breaking", "just in" or "update". Don't restate the date chip's day or date.`,
    what: `What it means for a family, 1 or 2 sentences, ${WHAT_MAX} characters, ${SENTENCE_MAX_WORDS} words a sentence at most (the caption's facts).`,
    details: `${DETAILS_MIN} or ${DETAILS_MAX} detail slides: a heading (${DETAIL_TITLE_MAX} characters) and 1 to ${POINTS_MAX} points (${POINT_MAX} characters each): who it's for, what, when, where, how much, and what to do ("Sign-ups open at 6 am"). Every number, price and time is printed in your quotes.`,
    names:
      "Capitalize only place names. A capitalized word that isn't a place, town, month, weekday or the source's name reads as a person's name and is refused, even when the page uses it.",
    quotes:
      "1 to 3 quotes copied verbatim from the page's main content (never its menus, header, footer or sidebar), 20 to 300 characters each. At least one is a sentence of 40+ characters. One names the topic (closure: closed or closure; registration: registration or sign-up; and so on). Every date in `when` is printed (month and day) in a quote, and a year printed with it must be that year. An as_of story needs a quote that prints a date or year.",
    when: 'on | starts | by (from, and an optional time like "6 am" that a quote prints), until (to), range (from, to), or as_of (ongoing; the slides say "checked <Monday>").',
    just_in: `Code stamps "Just in" only when the page's own metadata (published time, datePublished, a "Posted on" line) says it was published within ${NEW_DAYS} days of the post.`,
    copying: `Never ${COPY_RUN} words in a row from a newsletter issue or the source page, never ${SUBJECT_RUN} in a row from an issue's subject line in a headline, and nothing whose word overlap with an issue reaches ${OVERLAP_LIMIT}.`,
    towns:
      "Name no other town in its words. A source for several towns (library, county, schools) must name the town in a quote. A statewide source (ODOT, TripCheck, State Parks, the forest) must name a Central Oregon place and no city outside it.",
    banned:
      "No crime, police, courts, deaths, accidents, politics (elections, levies, bonds, school board), illness outbreaks, threats, lockdowns, wildfires or evacuations: not in our words, the quotes, the page's headline, or around the quotes.",
    repeats: `Not in Bend family news in the last ${NEWS_REPEAT_WEEKS} weeks (same page and date, or the same headline), not in the last Thursday email, and not an event on our listing (Tuesday's roundup).`,
    recheck:
      "Every page is read again just before the post goes out. If its main content changed, every rule runs again, and a new postponed, canceled, rescheduled, moved to or updated near your quotes drops the story (then the first backup that holds is posted instead).",
  };
}

/** What the post's own page (/social/<id>) shows of its story, or null. */
export function newsView(spec: PostSpec, slotDate: string) {
  const it = spec.facts?.news?.items?.[0];
  if (!it) return null;
  return {
    title: spec.facts.news!.title,
    headline: it.headline,
    what: it.what,
    details: it.details ?? [],
    when: it.whenLabel,
    checked: it.whenLabel ? null : checkedLabel(slotDate),
    town: it.town,
    isNew: it.isNew,
    source: {
      name: it.source.name,
      url: it.source.url,
      label: `Read it on ${it.source.name}'s site`,
    },
  };
}
