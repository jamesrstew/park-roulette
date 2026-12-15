import { monthDay, shortDate } from "@/lib/events/model";
import type { ForecastDay, Issue } from "@/lib/news/issue";
import { addDays, weekdayOf } from "@/lib/news/time";
import {
  commonBody,
  eventFit,
  ideaFit,
  itemFit,
  pairFit,
} from "@/components/social/fit";
import { ideaText } from "./at-home";
import { withOpener } from "./greeting";
import {
  dedupeTags,
  mentionLines,
  noAt,
  parkTag,
  siteDomain,
  tagFor,
  type Tag,
  usedTags,
  withoutMentions,
} from "./handles";
import { eventsWeekPath, fbLink, PENDING_POST_LINK } from "./links";
import {
  apartChip,
  cleanName,
  type CopyFacts,
  type MashupCopy,
  type MashupTheme,
  isSummer,
  mashupKicker,
  mashupPayoff,
  type Pairing,
  pairsLine,
  comboWord,
  payoffLine,
  townLead,
  THEME_ICON,
  traitClause,
  type PlaceTexts,
} from "./mashup";
import {
  type AtHomeDraft,
  COPY,
  ctaLine,
  HASHTAGS,
  type ItemIcon,
  type PhotoRef,
  type PostFacts,
  type PostSpec,
  type SlideSpec,
  storyCta,
  type UnpackDraft,
} from "./model";

/**
 * Turning a post into slides and a caption. Pure. The model's words go in
 * as written (after the validator grounded them); every fact (name, day,
 * ages, cost, town, address, weather) comes from code, and every call to
 * action is fixed copy.
 */

export type ParkInfo = {
  slug: string;
  name: string;
  city: string;
  address: string | null;
  status: string;
  approved: boolean;
  play: string;
  features: string[];
};

/** One Unpack item as code resolved it from its ID. */
export type ResolvedItem = {
  ref: string;
  name: string;
  what: string;
  icon: ItemIcon;
  /** The item's facts as chips (missing ones left out). */
  facts: string[];
  /** An event's venue line ("At Central Library, Bend"). */
  place?: string;
  /** An event's organizer, when it isn't the venue. */
  host?: string | null;
  /** The venue as a chip, used when the venue line doesn't fit. */
  venueChip?: string;
  /** A venue's open weekdays ("sat", "sun"), for the cover's claim. */
  open?: readonly string[];
  /** Its town (a school-break carousel keeps to the district's towns). */
  town?: string;
};

// --- The cover's context line -------------------------------------------------

/**
 * What the cover says the list is, and when: the context line ("This
 * weekend") and its date chip ("Nov 28 to 29"), with the days it names.
 * Code's words, from the items' own dates, so it's always right.
 */
export type Cover = {
  kicker: string;
  date?: string;
  span?: { from: string; to: string };
};

/** A catalog school break, as the holiday cover names it. */
export type BreakSpan = {
  id?: string;
  label: string;
  district?: string;
  from: string;
  to: string;
};

/**
 * "Sat, Nov 28", "Nov 28 to 29", "Nov 30 to Dec 2": "to", as the roundup
 * says it (Gochi Hand draws a dash as long as a word, or into the digits).
 */
export function spanText(from: string, to: string): string {
  if (from === to) return shortDate(from);
  if (from.slice(0, 7) === to.slice(0, 7))
    return `${monthDay(from)} to ${Number(to.slice(8, 10))}`;
  return `${monthDay(from)} to ${monthDay(to)}`;
}

/** A cover's chip for these days, with the span itself. */
function dated(kicker: string, from: string, to: string): Cover {
  return { kicker, date: spanText(from, to), span: { from, to } };
}

/** The school districts, as a cover names them (from the break's label). */
const DISTRICTS: [RegExp, string][] = [
  [/bend-la pine/i, "Bend-La Pine"],
  [/redmond/i, "Redmond"],
  [/sisters/i, "Sisters"],
  [/crook county/i, "Crook County"],
  [/jefferson county/i, "Jefferson County"],
];

/** The district a break is for, as the cover prints it, or null. */
export function breakDistrict(b: Pick<BreakSpan, "label" | "district">) {
  const text = `${b.district ?? ""} ${b.label}`;
  return DISTRICTS.find(([re]) => re.test(text))?.[1] ?? null;
}

/**
 * A break's name on the cover, with its district, so it never claims a
 * day off the whole region doesn't have: "Bend-La Pine: winter break",
 * "Redmond: Thanksgiving break", "Redmond: no school".
 */
export function breakName(b: Pick<BreakSpan, "label" | "district">): string {
  const m = /\b(winter|spring|fall|summer|thanksgiving|november) break\b/i.exec(
    b.label,
  );
  const kind = m
    ? `${/thanksgiving|november/i.test(m[1]) ? `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()}` : m[1].toLowerCase()} break`
    : "no school";
  const district = breakDistrict(b);
  return district
    ? `${district}: ${kind}`
    : `${kind[0].toUpperCase()}${kind.slice(1)}`;
}

/** The Sunday on or after a day. */
export function sundayFrom(day: string): string {
  return addDays(day, (7 - weekdayOf(day)) % 7);
}

/**
 * The days a school-break carousel covers: from the break's first day (or
 * the day after the post, if later) through the Sunday after its last
 * day, so the weekend that ends it is in. A summer row has no end: null.
 */
export function breakWindow(
  brk: BreakSpan,
  slotDate: string,
): { from: string; to: string } | null {
  if (isSummer(brk)) return null;
  const next = addDays(slotDate, 1);
  return { from: brk.from > next ? brk.from : next, to: sundayFrom(brk.to) };
}

/** The days of an Unpack's event items (refs "event:<slug>@<day>"). */
export function itemDays(items: readonly { ref: string }[]): string[] {
  return items
    .filter((i) => i.ref.startsWith("event:"))
    .map((i) => i.ref.slice(i.ref.lastIndexOf("@") + 1))
    .sort();
}

/**
 * The Unpack's cover. A school-break carousel names the break with its
 * district, and its window (breakWindow; a summer row has no chip).
 * Otherwise, with dated items (events), when they fall:
 *
 * - "Events this weekend" / "This weekend": every event Friday to Sunday
 *   after the post (and every venue opens on the weekend). All events:
 *   their own span; with places too: the whole Friday to Sunday.
 * - "This week": every event by that Sunday. All events: their span; with
 *   places: from the day after the post to the last event.
 * - "Next week": every event after that Sunday (their span).
 * - "This weekend and beyond": from Friday on, to the last event (from
 *   Friday with places); "This week and beyond" when one is before
 *   Friday (from the day after the post, with places).
 *
 * No dated items: "Places to go with kids", with no chip (places keep no
 * dates).
 */
export function unpackCover(
  items: readonly { ref: string; open?: readonly string[] }[],
  slotDate: string,
  brk: BreakSpan | null,
): Cover {
  if (brk) {
    const w = breakWindow(brk, slotDate);
    const kicker = breakName(brk);
    return w ? dated(kicker, w.from, w.to) : { kicker };
  }
  const days = itemDays(items);
  if (!days.length) return { kicker: COPY.coverPlaces };
  const mixed = !items.every((i) => i.ref.startsWith("event:"));
  const [from, to] = [days[0], days[days.length - 1]];
  const weekend = fridayToSunday(slotDate);
  const venuesOpen = items.every(
    (i) =>
      !i.ref.startsWith("venue:") ||
      (i.open ?? []).some((d) => /^(sat|sun)/i.test(d)),
  );
  if (from >= weekend.from && to <= weekend.to && venuesOpen)
    return mixed
      ? dated(COPY.coverWeekend, weekend.from, weekend.to)
      : dated(COPY.coverWeekendEvents, from, to);
  if (to <= weekend.to)
    return dated(COPY.coverWeek, mixed ? addDays(slotDate, 1) : from, to);
  if (from > weekend.to) return dated(COPY.coverNextWeek, from, to);
  // Starting before Friday, it's the week's, not the weekend's.
  if (from < weekend.from)
    return dated(
      COPY.coverWeekAndBeyond,
      mixed ? addDays(slotDate, 1) : from,
      to,
    );
  return dated(COPY.coverWeekendAndBeyond, mixed ? weekend.from : from, to);
}

/** The first Friday to Sunday after a day (a Wednesday: two days on). */
export function fridayToSunday(day: string): { from: string; to: string } {
  const fri = addDays(day, (5 - weekdayOf(day) + 7) % 7 || 7);
  return { from: fri, to: addDays(fri, 2) };
}

/** Saturday's "at home" cover: that Saturday and Sunday. */
export function atHomeCover(slotDate: string): Cover {
  return dated(COPY.atHomeKicker, slotDate, addDays(slotDate, 1));
}

/** The weather that shaped a park pairings set, as its cover says it. */
export type MashupWeather = "wet" | "snow" | "cold" | null | undefined;

/**
 * The park pairings cover: what the set is, with Bend in it when it's
 * true (mashup.ts mashupKicker: "Bend park combos"), and Friday to
 * Sunday after it.
 */
export function mashupCover(
  slotDate: string,
  weather: MashupWeather,
  towns: readonly string[] = [],
): Cover {
  const w = fridayToSunday(slotDate);
  return dated(mashupKicker(comboWord(slotDate), weather, towns), w.from, w.to);
}

const strip = (s: string) => s.trim().replace(/[\s.:;,!-]+$/u, "");

const sentence = (s: string) => {
  const t = s.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
};

/**
 * The Facebook caption: the same words without the Instagram tag lines,
 * with the post's own link in place of "Link in bio." (a Page has no bio
 * link). `path` is where the post
 * leads (lib/social/links.ts): the park, the issue, the week's events, or
 * the pending link that storing the post turns into its own page.
 */
function forFacebook(
  caption: string,
  ctaText: string,
  path: string | null,
): string {
  const link = path ? fbLink(path) : PENDING_POST_LINK;
  // Instagram handles mean nothing on Facebook: the tag lines stay off it.
  return withoutMentions(caption).replace(ctaText, `${COPY.fbDetails} ${link}`);
}

/**
 * A text's sentences, never split after an abbreviation or an initial
 * ("Dr. Seuss", "St. Francis"). Pure; the validator counts them.
 */
export function sentencesOf(text: string): string[] {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return [];
  const out: string[] = [];
  let start = 0;
  for (const m of t.matchAll(/[.!?]+(?=\s+["'‘“(]?[A-Z0-9])/g)) {
    const head = t.slice(start, m.index + m[0].length);
    if (
      /(?:\b(?:Dr|Mr|Mrs|Ms|St|Mt|Ft|No|vs|Jr|Sr|Ave|Rd|Blvd)|(?:^|\s)[A-Z])\.$/.test(
        head,
      )
    )
      continue;
    out.push(head.trim());
    start = m.index + m[0].length;
  }
  const rest = t.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

/** "a, b and c" (no serial comma, as the rest of our copy). */
export function andList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const hashtagLine = (tags: readonly string[]) => tags.join(" ");

// --- B. Unpack carousel (Wednesday) ---------------------------------------

export function composeUnpack(
  d: UnpackDraft,
  items: ResolvedItem[],
  facts: PostFacts,
  o: {
    dms: boolean;
    /** The post's own day (slotFor): the cover's "this weekend". */
    slotDate: string;
    /** The school break a Sunday carousel is for (its cover names it). */
    brk?: BreakSpan | null;
    /** The items' verified hosts, places and park operators, in item order. */
    tags?: readonly Tag[];
    /** The week's warm first line (greeting.ts openerFor), or none. */
    opener?: string | null;
  },
): PostSpec {
  const { dms } = o;
  const tags = o.tags ?? [];
  const cta = ctaLine(dms, "unpack");
  // Names, places, hosts and chips come from event pages and the catalog:
  // no "@" in them (the model's own words were checked for one).
  items = items.map((it) => ({
    ...it,
    name: noAt(it.name),
    facts: it.facts.map((f) => noAt(f)),
    ...(it.place ? { place: noAt(it.place) } : {}),
    ...(it.host ? { host: noAt(it.host) } : {}),
    ...(it.venueChip ? { venueChip: noAt(it.venueChip) } : {}),
  }));
  const headline = d.headline.trim();
  const slides: SlideSpec[] = [
    {
      t: "headline",
      words: headline,
      highlight: d.highlight.trim(),
      ...unpackCover(items, o.slotDate, o.brk ?? null),
      swipe: true,
      sub: [COPY.region],
    },
    ...items.map((it, i): SlideSpec => {
      const base = {
        name: it.name,
        what: it.what.trim(),
        facts: it.facts,
      };
      const where = itemWhere(base, it.place, it.host ?? null);
      return {
        t: "item",
        n: i + 1,
        of: items.length,
        icon: it.icon,
        ref: it.ref,
        ...base,
        // No room for the venue line: the venue goes back in as a chip.
        ...(it.place && !where.place && it.venueChip
          ? { facts: [...base.facts, it.venueChip] }
          : {}),
        ...(where.place
          ? { place: where.place, host: where.host ?? null }
          : {}),
      };
    }),
    {
      t: "cta",
      line: COPY.thursday,
      cta: ctaLine(dms, "unpack", { slide: true }),
      sub: COPY.free,
    },
  ];
  const intro = d.intro?.replace(/\s+/g, " ").trim();
  const caption = withOpener(o.opener, [
    headline,
    "",
    ...(intro ? [intro, ""] : []),
    ...items.flatMap((it, i) => [
      `${i + 1}. ${it.name}`,
      sentence(it.what),
      ...(it.place
        ? [`${it.place}${it.host ? `. Hosted by ${it.host}` : ""}.`]
        : []),
      it.facts.join(" · "),
      "",
    ]),
    ...mentionLines("unpack", tags),
    COPY.captionClose.unpack,
    cta,
    "",
    hashtagLine(d.hashtags),
  ]).join("\n");
  return {
    kind: "unpack",
    size: "feed",
    slides,
    alts: slides.map(slideAlt),
    caption,
    fbCaption: forFacebook(caption, cta, null),
    headline,
    modelText: [
      headline,
      ...(intro ? [intro] : []),
      ...items.map((i) => i.what),
    ].join("\n"),
    facts,
    ...tagsField("unpack", tags),
    ...openerField(caption, o.opener),
  };
}

/** The spec's tags: the ones its caption prints (none: no field). */
function tagsField(kind: PostSpec["kind"], tags: readonly Tag[]) {
  const used = usedTags(kind, tags);
  return used.length ? { tags: used } : {};
}

/**
 * The opener the caption printed (none: no field), kept so a redraw opens
 * the same way and the next post never repeats it.
 */
function openerField(caption: string, opener: string | null | undefined) {
  // "!" may have been calmed to "." (greeting.ts calmOpener).
  const bare = (t: string) => t.replace(/[!.]/g, "");
  return opener && bare(caption).startsWith(bare(opener)) ? { opener } : {};
}

// --- E. At home (Saturday) -------------------------------------------------

/** "Ages 2 to 6" ("ages 2 to 6" in the caption). */
export function agesLabel(a: { from: number; to: number }): string {
  return a.from === 0 ? `Under ${a.to + 1}` : `Ages ${a.from} to ${a.to}`;
}

const WATER =
  /\b(water|tub|bathtub|sprinklers?|hose|kiddie pool|wading pool|puddles?|buckets? of water|splash\w*)\b/i;

/** Code's safety line for an idea: water play with kids under 6. */
export function ideaSafety(i: AtHomeDraft["ideas"][number]): string | null {
  const text = [i.title, ...i.need, ...i.steps, i.payoff].join(" ");
  return i.ages.from < 6 && WATER.test(text) ? COPY.waterSafety : null;
}

export function composeAtHome(
  d: AtHomeDraft,
  o: {
    dms: boolean;
    /** The Saturday it goes out (slotFor): the cover's dates. */
    slotDate: string;
    /** The week's warm first line (greeting.ts openerFor), or none. */
    opener?: string | null;
  },
): PostSpec {
  const { dms } = o;
  const cta = ctaLine(dms, "at_home");
  const headline = d.headline.trim();
  const ideas = d.ideas.map((i) => ({
    ...i,
    title: i.title.trim(),
    need: i.need.map((n) => n.trim()),
    steps: i.steps.map(sentence),
    payoff: sentence(i.payoff),
  }));
  const ideaBody = commonBody(
    ideas.map((i) =>
      ideaFit({
        title: i.title,
        need: i.need.join(", "),
        steps: i.steps,
        payoff: i.payoff,
        safety: ideaSafety(i),
      }),
    ),
  );
  const slides: SlideSpec[] = [
    {
      t: "headline",
      words: headline,
      highlight: d.highlight.trim(),
      ...atHomeCover(o.slotDate),
      swipe: true,
      sub: [COPY.region],
      icon: "home",
    },
    ...ideas.map((i, n): SlideSpec => ({
      t: "idea",
      n: n + 1,
      of: ideas.length,
      icon: i.icon ?? "home",
      title: i.title,
      ages: agesLabel(i.ages),
      need: i.need.join(", "),
      steps: i.steps,
      payoff: i.payoff,
      body: ideaBody,
      safety: ideaSafety(i),
    })),
    { t: "cta", line: COPY.thursday, cta, sub: COPY.free },
  ];
  const intro = d.intro?.replace(/\s+/g, " ").trim();
  const caption = withOpener(o.opener, [
    headline,
    "",
    ...(intro ? [intro, ""] : []),
    ...ideas.flatMap((i, n) => [
      `${n + 1}. ${i.title} (${agesLabel(i.ages).toLowerCase()})`,
      `You need ${andList(i.need)}.`,
      ...i.steps.map((s) => `- ${s}`),
      `${COPY.payoffLabel}: ${i.payoff}`,
      ...(ideaSafety(i) ? [ideaSafety(i)!] : []),
      "",
    ]),
    COPY.save,
    COPY.captionClose.at_home,
    cta,
    "",
    hashtagLine(d.hashtags),
  ]).join("\n");
  return {
    kind: "at_home",
    size: "feed",
    slides,
    alts: slides.map(slideAlt),
    caption,
    fbCaption: forFacebook(caption, cta, null),
    headline,
    modelText: [
      headline,
      ...(intro ? [intro] : []),
      ...ideas.flatMap((i) => [
        i.title,
        i.need.join(", "),
        ...i.steps,
        i.payoff,
      ]),
    ].join("\n"),
    facts: {
      parks: [],
      events: [],
      venues: [],
      issue: null,
      ideas: ideas.map((i) => i.title),
      ideaTexts: ideas.map(ideaText),
    },
    ...openerField(caption, o.opener),
  };
}

// --- F. Family events this week (Tuesday, code only) -----------------------

/**
 * A title as the slide prints it: a spaced dash between two parts reads
 * as a colon ("Pop-Up Exhibits - Sisters" → "Pop-Up Exhibits: Sisters"),
 * or a space after a period ("B.U.R.S.T. - Wonderful Winter!" →
 * "B.U.R.S.T. Wonderful Winter!"), so it never hangs alone at a line's end.
 */
export function slideTitle(title: string): string {
  return title.replace(/\s+[-–—]\s+/, (_m, offset: number) =>
    // Already punctuated ("B.U.R.S.T." or "Story Time:"): a space will do.
    /[.:!?]$/.test(title.slice(0, offset)) ? " " : ": ",
  );
}

/**
 * Where an event is, with its town: "At Fir Street Park, Sisters", or
 * "At Redmond Library" when the venue's name already says the town.
 */
/**
 * An Unpack event item's where and who, when they fit: the host line gives
 * way first, then the venue line, so nothing ever overflows the card.
 */
export function itemWhere(
  base: { name: string; what: string; facts: readonly string[] },
  place: string | undefined,
  host: string | null,
): { place?: string; host?: string | null } {
  if (!place) return {};
  if (itemFit({ ...base, place, host }).fits) return { place, host };
  if (host && itemFit({ ...base, place, host: null }).fits)
    return { place, host: null };
  return {};
}

/**
 * Who runs an event, when that's worth saying: the organizer's name unless
 * it is (or names) the venue itself, or the venue names it ("Central
 * Library" hosted by "Deschutes Public Library" is said; "The Pavilion"
 * hosted by "The Pavilion" isn't). The caller has screened the name
 * (newsletters never get here: validate.ts eventTextProblem).
 */
export function hostOf(
  venue: string,
  organizer: { name: string } | undefined,
): string | null {
  // Trailing punctuation goes: the caption adds its own period ("Foo Inc."
  // must not print "Foo Inc..").
  const host = organizer?.name
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\s.,;:!]+$/, "");
  if (!host) return null;
  const a = host.toLowerCase();
  const b = venue.toLowerCase().trim();
  return a === b || b.includes(a) || a.includes(b) ? null : host;
}

export function placeLine(venue: string, town: string): string {
  const named = new RegExp(
    `\\b${town.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
    "i",
  );
  return named.test(venue) ? `At ${venue}` : `At ${venue}, ${town}`;
}

/** One roundup event, resolved from kid_events by code. */
export type WeekEvent = {
  slug: string;
  day: string;
  start: string;
  title: string;
  weekday: string;
  date: string;
  time: string;
  venue: string;
  town: string;
  ages: string[];
  /** What kids do there, from the stored `what` (null: no clean short line). */
  desc: string | null;
  /** The printed cost's chip ("Free", "$8 kids"); null when none is printed. */
  cost: string | null;
  host: string | null;
  also: string | null;
  /**
   * The host's verified Instagram account (handles.ts), from its organizer
   * domain; tagged in the Instagram caption only.
   */
  tag?: Tag | null;
};

const NUMBER_WORDS = [
  "No",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];
const count = (n: number) => NUMBER_WORDS[n] ?? String(n);

const WEEKDAYS: Record<string, string> = {
  Sun: "Sunday",
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
};

/**
 * The events' printed ages as one clause: "for ages 5 and up" when some
 * chip is open-ended, else the overall range ("for ages 2 to 10"), and
 * nothing when any event is for all ages or a chip doesn't read.
 */
function agesClause(events: Pick<WeekEvent, "ages">[]): string {
  let lo = Infinity;
  let hi = -Infinity;
  let open = false;
  for (const e of events) {
    // An event with no printed ages: no range can speak for the list.
    if (!e.ages.length) return "";
    for (const chip of e.ages) {
      const m = /^Ages? (\d+)(?: to (\d+)| (and up))?$/.exec(chip);
      if (!m) return "";
      lo = Math.min(lo, Number(m[1]));
      if (m[3]) open = true;
      else hi = Math.max(hi, Number(m[2] ?? m[1]));
    }
  }
  if (!Number.isFinite(lo)) return "";
  if (open) return `, for ages ${lo} and up`;
  return lo === hi ? `, for age ${lo}` : `, for ages ${lo} to ${hi}`;
}

/**
 * The roundup caption's opening, from the events alone: how many, where
 * (one venue, one town, or the towns, Bend first), the printed ages and
 * how many are free. "Four events, all at TEAL Tea + Art Lounge in Bend,
 * for ages 5 and up." No prices beyond "free": the chips carry them, and
 * an event with no printed cost never reads as free.
 */
export function eventsIntro(
  events: Pick<WeekEvent, "venue" | "town" | "cost" | "ages">[],
): string {
  const n = events.length;
  const venues = [...new Set(events.map((e) => e.venue))];
  const towns = [...new Set(events.map((e) => e.town))].sort(
    (a, b) => Number(b === "Bend") - Number(a === "Bend"),
  );
  // "at Redmond Library" when the venue names its town, else "at X in Bend".
  const at = (v: string, t: string) =>
    placeLine(v, t) === `At ${v}` ? `at ${v}` : `at ${v} in ${t}`;
  const where =
    venues.length === 1 && towns.length === 1 && n > 1
      ? `, all ${at(venues[0], towns[0])}`
      : towns.length === 1
        ? `, all in ${towns[0]}`
        : ` in ${andList(towns)}`;
  const ages = agesClause(events);
  const free = events.filter((e) => e.cost === "Free").length;
  // "One is free" reads as "the rest cost money" (most just print no
  // price): a count only when it says something good.
  const freeLine =
    free === 0 || (free === 1 && n > 1)
      ? ""
      : free === n
        ? n === 2
          ? " Both are free."
          : " All are free."
        : ` ${count(free)} ${free === 1 ? "is" : "are"} free.`;
  return `${count(n)} event${n === 1 ? "" : "s"}${where}${ages}.${freeLine}`;
}

/**
 * The roundup's events under day headings ("Wednesday, Dec 2"), one line
 * each: title, time, where (only when the venues differ), what kids do,
 * ages, price, host and repeats. Ends with a blank line.
 */
export function eventsByDay(events: WeekEvent[]): string[] {
  const oneVenue =
    events.length > 1 &&
    new Set(events.map((e) => `${e.venue}|${e.town}`)).size === 1;
  const out: string[] = [];
  let day = "";
  for (const e of events) {
    if (e.day !== day) {
      if (day) out.push("");
      out.push(`${WEEKDAYS[e.weekday] ?? e.weekday}, ${e.date}`);
      day = e.day;
    }
    const where = oneVenue
      ? ""
      : ` ${placeLine(e.venue, e.town).replace(/^At /, "at ")}`;
    out.push(
      [
        `${e.title}, ${e.time.replace(/^Starts /, "starts ")}${where}.`,
        ...(e.desc ? [`${e.desc}.`] : []),
        // Only what the page prints: no ages or cost, no words for them.
        ...(e.ages.length ? [`${e.ages.join(", ")}.`] : []),
        ...(e.cost ? [`${e.cost}.`] : []),
        ...(e.host ? [`Hosted by ${e.host}.`] : []),
        ...(e.also ? [`${e.also}.`] : []),
      ].join(" "),
    );
  }
  if (out.length) out.push("");
  return out;
}

export function composeEventsWeek(
  events: WeekEvent[],
  range: { label: string; caption: string; firstDay: string },
  dms: boolean,
  /** The warm first line (greeting.ts openerFor), or none. */
  opener: string | null = null,
): PostSpec {
  events = events.map((e) => ({
    ...e,
    title: noAt(e.title),
    desc: noAt(e.desc),
    venue: noAt(e.venue),
    town: noAt(e.town),
    host: noAt(e.host),
    also: noAt(e.also),
  }));
  // The hosts' verified handles, in event order, once each (at most 10).
  const tags = events.map((e) => e.tag ?? null).filter((t): t is Tag => !!t);
  const mentions = mentionLines("events_week", tags);
  const cta = ctaLine(dms, "events_week");
  const allBend = events.every((e) => e.town === "Bend");
  const days = [...new Set(events.map((e) => e.day))];
  const headline = allBend ? COPY.eventsHeadline : COPY.eventsHeadlineAround;
  // One body and one title size for the whole carousel, so its slides
  // read as a set: the largest that fit every slide.
  const copies = events.map((e) => ({
    title: slideTitle(e.title),
    desc: e.desc,
    place: placeLine(e.venue, e.town),
    chips: [...e.ages, ...(e.cost ? [e.cost] : [])],
    host: e.host,
    also: e.also,
  }));
  const eventBody = commonBody(copies.map((c) => eventFit(c)));
  const eventTitle =
    eventBody === undefined
      ? undefined
      : Math.min(...copies.map((c) => eventFit(c, [eventBody]).title));
  const towns = [...new Set(events.map((e) => e.town))].sort(
    (a, b) => Number(b === "Bend") - Number(a === "Bend"),
  );
  const slides: SlideSpec[] = [
    {
      t: "headline",
      words: headline,
      highlight: COPY.eventsHighlight,
      kicker: range.label,
      swipe: true,
      icon: "calendar",
      // "Bend" under "in Bend" says nothing twice.
      sub: allBend ? [] : towns,
    },
    ...events.map((e, i): SlideSpec => ({
      t: "event",
      n: i + 1,
      of: events.length,
      weekday: e.weekday,
      date: e.date,
      time: e.time,
      title: slideTitle(e.title),
      desc: e.desc,
      body: eventBody,
      titleSize: eventTitle,
      venue: e.venue,
      town: e.town,
      ages: e.ages,
      cost: e.cost,
      host: e.host,
      also: e.also,
      tone: days.indexOf(e.day) + 1,
    })),
    {
      t: "cta",
      line: COPY.eventsDetailsLine,
      url: COPY.eventsUrl,
      sub: COPY.captionClose.events_week,
      fine: COPY.eventsFine,
      cta: COPY.eventsBio,
      icon: "calendar",
    },
  ];
  const caption = withOpener(opener, [
    `${headline} (${range.caption})`,
    "",
    `${eventsIntro(events)} ${COPY.saveWeek}`,
    "",
    ...eventsByDay(events),
    COPY.eventsFineCaption,
    "",
    ...(mentions.length ? [...mentions, ""] : []),
    COPY.captionClose.events_week,
    cta,
    "",
    hashtagLine(HASHTAGS),
  ]).join("\n");
  return {
    kind: "events_week",
    size: "feed",
    slides,
    alts: slides.map(slideAlt),
    caption,
    fbCaption: forFacebook(caption, cta, eventsWeekPath(range.firstDay)),
    headline,
    modelText: "",
    facts: {
      parks: [],
      events: events.map((e) => ({
        slug: e.slug,
        day: e.day,
        start: e.start,
        ages: e.ages,
        cost: e.cost,
      })),
      venues: [],
      issue: null,
    },
    ...tagsField("events_week", tags),
    ...openerField(caption, opener),
  };
}

// --- G. Park pairings (Monday, every other week, code only) -----------------

/**
 * The park pairings carousel (mashup.ts): a cover with the theme's
 * headline and the towns, one slide per pair, and the usual close. Every
 * word is code's: the names, our own distance, the park's own trait, and
 * the theme's copy variant. Google only found and chose the places: of its
 * content, nothing is printed but each business's own public name, so no
 * Google attribution is owed (and none is drawn). `sites`: each place's
 * verified site (data/ig-handles.json, our data) by place id, for the
 * post page's link. `tags`: the verified accounts, in pair order.
 */
/** One pair as the post keeps it: our words and ids only. */
export type MashupRow = {
  place: string;
  park: string;
  town: string;
  apart: string;
  walk: boolean;
  trait: string;
  placeId: string;
  parkSlug: string;
  site: string | null;
  kind: "park" | "indoor" | "event";
  label: string;
  sheltered: boolean;
  href: string;
  anchorIcon: string;
  /** Season draws on: the evergreen reel card's line, fixed at make time. */
  cardLine?: string;
  /** Google's texts about the place (model.ts pair slide `google`). */
  google?: PlaceTexts;
  event?: {
    slug: string;
    day: string;
    start: string;
    /** What the slide printed of it (a change redraws the post). */
    venue?: string | null;
    title?: string;
    /** Its host's domain (for its verified tag). */
    host?: string | null;
  };
};

/** The pairs as rows: Google's place only lends its id and its name. */
export function mashupRows(
  pairs: readonly Pairing[],
  sites?: ReadonlyMap<string, string>,
): MashupRow[] {
  return pairs.map((p) => ({
    place: noAt(cleanName(p.place.name)),
    park: noAt(p.park.name),
    town: noAt(p.place.town ?? p.park.city),
    apart: apartChip(p.apart),
    walk: p.apart.walk,
    trait: noAt(p.park.trait),
    placeId: p.place.placeId,
    parkSlug: p.park.slug,
    site: sites?.get(p.place.placeId) ?? null,
    kind: p.park.kind,
    label: p.park.label,
    sheltered: p.park.sheltered,
    href: p.park.href,
    anchorIcon: p.park.icon,
    ...(p.park.cardLine !== undefined ? { cardLine: p.park.cardLine } : {}),
    ...(p.place.google ? { google: p.place.google } : {}),
    ...(p.park.event
      ? {
          event: {
            slug: p.park.event.slug,
            day: p.park.event.day,
            start: p.park.event.start,
            venue: p.park.event.venue ?? null,
            title: p.park.name,
            host: p.park.event.host,
          },
        }
      : {}),
  }));
}

/** What the cover and intro may say, from rows (a redraw at publish). */
export function rowFacts(
  rows: readonly MashupRow[],
  m: { weather?: CopyFacts["weather"]; shops?: string | null },
): CopyFacts {
  const k = rows.length;
  const sheltered = rows.filter((r) => r.sheltered).length;
  return {
    count: k,
    walks: rows.filter((r) => r.walk).length,
    allParks: rows.every((r) => r.kind === "park"),
    allSheltered: sheltered === k,
    anyEvent: rows.some((r) => r.kind === "event"),
    // The weather still frames it only while indoor anchors lead and are half.
    weather:
      m.weather && rows[0]?.sheltered && sheltered * 2 >= k ? m.weather : null,
    shops: m.shops ?? null,
  };
}

/** The verified tags of rows (a redraw): places, parks, indoor sites, event hosts. */
export function rowTags(rows: readonly MashupRow[]): Tag[] {
  return dedupeTags([
    ...rows.map((r) => tagFor(siteDomain(r.site), "place")),
    ...rows.map((r) =>
      r.kind === "park"
        ? parkTag(r.parkSlug)
        : r.kind === "indoor"
          ? tagFor(siteDomain(r.href), "place")
          : tagFor(r.event?.host ?? null, "host"),
    ),
  ]);
}

/** The rows back from a stored post's slides and facts (a redraw at publish). */
export function rowsOf(spec: PostSpec): MashupRow[] {
  const pairs = spec.facts.mashup?.pairs ?? [];
  return spec.slides.flatMap((s, i) => {
    if (s.t !== "pair") return [];
    const f = pairs[s.n - 1] ?? pairs[i - 1];
    return [
      {
        place: s.place,
        park: s.park,
        town: s.town,
        apart: s.apart,
        walk: s.walk,
        trait: s.trait,
        placeId: s.placeId,
        parkSlug: s.parkSlug,
        site: s.site ?? null,
        kind: s.kind ?? "park",
        label: s.label ?? "At the park",
        sheltered: s.sheltered ?? false,
        href: s.href ?? `/parks/${s.parkSlug}`,
        anchorIcon: s.anchorIcon ?? "playground",
        ...(f?.cardLine !== undefined ? { cardLine: f.cardLine } : {}),
        ...(s.google ? { google: s.google } : {}),
        ...(f?.event ? { event: f.event } : {}),
      },
    ];
  });
}

/**
 * The park pairings carousel (mashup.ts): a cover with the theme's
 * headline and the towns, one slide per pair, and the usual close. Every
 * word is code's: the names, our own distance, the anchor's own line, and
 * the theme's copy variant. Google only found and chose the places: of its
 * content, nothing is printed but each business's own public name, so no
 * Google attribution is owed (and none is drawn). Anchors' names are our
 * own data. `tags`: the verified accounts, in pair order.
 */
/** A park's label in a bad-weather set (the cover leans indoors). */
export const CLEARS_UP = "If it clears up";

export function composeMashup(
  theme: MashupTheme,
  rows: readonly MashupRow[],
  copy: MashupCopy,
  o: {
    month: number;
    cycle: number;
    dms: boolean;
    tags?: readonly Tag[];
    variant?: number;
    weather?: "wet" | "snow" | "cold" | null;
    shops?: string | null;
    /** The Wednesday it goes out: the cover's weekend dates. */
    slotDate: string;
    /** The warm first line (greeting.ts openerFor), or none. */
    opener?: string | null;
    /** Made with season draws on: stamped, so its reel keeps that rule. */
    seasonDraws?: boolean;
  },
): PostSpec {
  const tags = o.tags ?? [];
  const cta = ctaLine(o.dms, "mashup");
  const icon = THEME_ICON[theme];
  const fitOf = (r: MashupRow) => ({
    place: r.place,
    park: r.park,
    chips: [r.apart],
    trait: r.trait,
  });
  // One name size and one trait size for every pair slide: the largest
  // that fits them all, so the set reads as one.
  const body = commonBody(rows.map((r) => pairFit(fitOf(r))));
  const nameSize =
    body === undefined
      ? undefined
      : Math.min(
          ...rows.map((r) => pairFit(fitOf(r), { bodies: [body] }).name),
        );
  const towns = [...new Set(rows.map((r) => r.town))].sort(
    (a, b) => Number(b === "Bend") - Number(a === "Bend"),
  );
  const allParks = rows.every((r) => r.kind === "park");
  const allIn = rows.every((r) => r.sheltered);
  // A bad weekend: the weather is the kicker and the icon, and a park
  // that fills the set says it's for a dry spell.
  rows = rows.map((r) =>
    o.weather && r.kind === "park" ? { ...r, label: CLEARS_UP } : r,
  );
  const slides: SlideSpec[] = [
    {
      t: "headline",
      words: copy.headline,
      highlight: copy.highlight,
      ...mashupCover(
        o.slotDate,
        o.weather,
        rows.map((r) => r.town),
      ),
      swipe: true,
      icon,
      pairIcon: true,
      pairIcon2:
        o.weather === "wet"
          ? "rain"
          : o.weather === "snow"
            ? "snow"
            : o.weather === "cold"
              ? "home"
              : allParks
                ? "playground"
                : allIn
                  ? "home"
                  : "sparkles",
      sub: towns,
    },
    ...rows.map((r, i): SlideSpec => ({
      t: "pair",
      n: i + 1,
      of: rows.length,
      icon,
      place: r.place,
      park: r.park,
      town: r.town,
      apart: r.apart,
      walk: r.walk,
      trait: r.trait,
      placeId: r.placeId,
      parkSlug: r.parkSlug,
      site: r.site,
      kind: r.kind,
      label: r.label,
      sheltered: r.sheltered,
      href: r.href,
      anchorIcon: r.anchorIcon,
      ...(r.google ? { google: r.google } : {}),
      nameSize,
      body,
    })),
    {
      t: "cta",
      line: COPY.thursday,
      cta: ctaLine(o.dms, "mashup", { slide: true }),
      sub: COPY.free,
    },
  ];
  // The first line says who it's for, Bend first, and the payoff; the
  // second what the set is (the headline's job, said once). No opener: a
  // greeting would push Bend to the second line.
  const lead = payoffLine(
    townLead(rows.map((r) => r.town)),
    mashupPayoff(
      theme,
      {
        allParks,
        allSheltered: allIn,
        anyEvent: rows.some((r) => r.kind === "event"),
      },
      o.month,
    ),
  );
  const setFacts = rowFacts(rows, { weather: o.weather, shops: o.shops });
  // A bad weekend: the intro's first sentence says why ("Rain is in the
  // forecast, so these are all indoors.").
  const weatherLine =
    o.weather && /\. /.test(copy.intro)
      ? copy.intro.slice(0, copy.intro.indexOf(". ") + 1)
      : null;
  const caption = [
    lead,
    pairsLine(theme, setFacts),
    ...(weatherLine ? [weatherLine] : []),
    "",
    ...rows.flatMap((r, i) => [
      `${i + 1}. ${r.place} + ${r.park}, ${r.town} (${r.apart.toLowerCase()})`,
      `${r.label}: ${traitClause(r.trait.replace(/[.\s]+$/, ""))}.`,
      "",
    ]),
    COPY.mashupHours,
    ...mentionLines("mashup", tags),
    COPY.captionClose.mashup,
    cta,
    "",
    hashtagLine(HASHTAGS),
  ].join("\n");
  return {
    kind: "mashup",
    size: "feed",
    slides,
    alts: slides.map(slideAlt),
    caption,
    fbCaption: forFacebook(caption, cta, null),
    headline: copy.headline,
    // Code's words, for the overlap check (a theme's copy repeats less
    // than a list of names would suggest).
    modelText: [copy.headline, copy.intro].join("\n"),
    facts: {
      // Parks are re-checked before publishing as for any post; events
      // are re-checked per slide (store.ts pruneMashup), not here.
      parks: rows.filter((r) => r.kind === "park").map((r) => r.parkSlug),
      events: [],
      venues: [],
      issue: null,
      mashup: {
        theme,
        cycle: o.cycle,
        variant: o.variant ?? 0,
        weather: o.weather ?? null,
        shops: o.shops ?? null,
        ...(o.seasonDraws ? { seasonDraws: true as const } : {}),
        pairs: rows.map((r) => ({
          placeId: r.placeId,
          park: r.parkSlug,
          kind: r.kind,
          ...(r.cardLine !== undefined ? { cardLine: r.cardLine } : {}),
          ...(r.event ? { event: r.event } : {}),
        })),
      },
    },
    ...tagsField("mashup", tags),
    ...openerField(caption, o.opener),
  };
}

// --- C. Issue teaser (Thursday) and D. Weekend Pick Story (Friday) --------

/** One word or two for the weekend, from the issue's own forecast icon. */
export function weatherWord(icon: string | undefined): string | null {
  const words: Record<string, string> = {
    sun: "Sunshine",
    partly: "Sun and clouds",
    cloudy: "Clouds",
    rain: "Rain",
    snow: "Snow",
    mixed: "Rain and snow",
    storm: "Storms",
    fog: "Fog",
    wind: "Wind",
    smoke: "Smoke",
  };
  return icon ? (words[icon] ?? null) : null;
}

/** The issue's Saturday (else Sunday), with a real forecast. */
function weekendDay(issue: Issue): ForecastDay | null {
  const days = (issue.weekend_ahead?.days ?? []).filter(
    (d) => !d.missing && d.high != null,
  );
  return (
    days.find((d) => d.label === "Saturday") ??
    days.find((d) => d.label === "Sunday") ??
    null
  );
}

const usable = (issue: Issue) =>
  (issue.weekend_ahead?.days ?? []).filter((d) => !d.missing && d.high != null)
    .length >= 2;

/**
 * The teaser and the Story are the week's one park feature (James,
 * December 2026: one park a week). They draw the Wheel Pick's catalog
 * photo when the people check said clear on its exact bytes (store.ts
 * clearedFor; the render and the publisher check those bytes again),
 * else the crayon park card.
 */
export function composeTeaser(
  issue: Issue,
  park: ParkInfo,
  dms: boolean,
  /** The featured park's operator, when its handle is verified. */
  tags: readonly Tag[] = [],
  /** The warm first line (greeting.ts openerFor), or none. */
  opener: string | null = null,
  /** The park's checked photo, or null for the crayon card. */
  photo: PhotoRef | null = null,
): PostSpec {
  const cta = ctaLine(dms, "teaser");
  // The sent issue's words and the park's record: no "@" in them.
  park = { ...park, name: noAt(park.name), city: noAt(park.city) };
  photo = photo && { ...photo, credit: noAt(photo.credit) };
  issue = {
    ...issue,
    preview: noAt(issue.preview),
    wheel_pick: {
      ...issue.wheel_pick,
      why_now: noAt(issue.wheel_pick.why_now),
    },
  };
  const word = weatherWord(weekendDay(issue)?.icon);
  const headline = word
    ? `This weekend: ${word} + ${park.name}`
    : `This weekend: ${park.name}`;
  const slides: SlideSpec[] = [
    {
      t: "headline",
      words: headline,
      highlight: word ?? park.name.split(" ")[0],
      kicker: "Bend Playground Passport",
      swipe: true,
    },
    ...(usable(issue)
      ? [
          {
            t: "weather",
            title: "The weekend ahead",
            days: issue.weekend_ahead!.days!.map((d) => ({ ...d })),
          } satisfies SlideSpec,
        ]
      : []),
    {
      t: "park",
      park: park.name,
      town: park.city,
      why: issue.wheel_pick.why_now,
      photo,
    },
    { t: "cta", line: COPY.readFree, cta, sub: COPY.thursday },
  ];
  const caption = withOpener(opener, [
    headline,
    "",
    issue.preview,
    "",
    `This week's pick is ${park.name} in ${park.city}. ${issue.wheel_pick.why_now}`,
    // The credit stays plain words (a crayon redraw takes it out).
    ...(photo?.credit ? ["", photo.credit] : []),
    ...mentionLines("teaser", tags),
    "",
    COPY.teaserClose,
    cta,
    "",
    hashtagLine(["#BendOregon", "#CentralOregon", "#BendKids"]),
  ]).join("\n");
  return {
    kind: "teaser",
    size: "feed",
    slides,
    alts: slides.map(slideAlt),
    caption,
    fbCaption: forFacebook(caption, cta, `/newsletter/${issue.issue_date}`),
    headline,
    modelText: headline,
    facts: {
      parks: [park.slug],
      events: [],
      venues: [],
      issue: issue.issue_date,
    },
    ...tagsField("teaser", tags),
    ...openerField(caption, opener),
  };
}

export function composeStory(
  issue: Issue,
  park: ParkInfo,
  dms: boolean,
  /** The park's checked photo, or null for the crayon card. */
  photo: PhotoRef | null = null,
): PostSpec {
  const days = (issue.weekend_ahead?.days ?? [])
    .filter((d) => d.label === "Saturday" || d.label === "Sunday")
    .map((d) => ({ ...d }));
  return {
    kind: "story",
    size: "story",
    slides: [
      {
        t: "story",
        park: park.name,
        town: park.city,
        days,
        photo: photo && { ...photo, credit: noAt(photo.credit) },
        cta: storyCta(dms),
      },
    ],
    alts: [],
    caption: null,
    fbCaption: null,
    headline: `${COPY.storyKicker}: ${park.name}`,
    modelText: "",
    facts: {
      parks: [park.slug],
      events: [],
      venues: [],
      issue: issue.issue_date,
    },
  };
}

// --- Alt text ---------------------------------------------------------------

function dayWords(d: {
  label: string;
  condition: string;
  high: number | null;
  low: number | null;
  missing?: boolean;
}): string {
  if (d.missing || d.high == null) return `${d.label}: no forecast yet`;
  return `${d.label}: ${d.condition}, high ${d.high}${d.low != null ? `, low ${d.low}` : ""}`;
}

/** Each slide's words, as its alt text. */
export function slideAlt(s: SlideSpec): string {
  switch (s.t) {
    case "newsteaser":
      return `${s.title}. ${s.isNew ? "Just in. " : ""}${s.topic}: ${s.headline}.${s.when ? ` ${s.when}.` : ""} Swipe for more.`;
    case "newsdetail":
      return `${s.sections.map((x) => `${x.title}. ${x.points.map(strip).join(". ")}.`).join(" ")}${s.chips ? `${s.when ? ` ${s.when}.` : ""} ${s.town}. Source: ${s.source}${s.checked ? `, ${s.checked}` : ""}.` : ""}`;
    case "newsclose":
      return `${s.line}. ${s.tap}. ${s.plus}`;
    case "headline":
      return `${s.kicker}${s.date ? `, ${s.date}` : ""}: ${s.words}.${s.sub?.length ? ` ${s.sub.join(", ")}.` : ""}${s.swipe ? " Swipe for more." : ""}`;
    case "item":
      return `${s.n} of ${s.of}: ${s.name}. ${strip(s.what)}.${s.place ? ` ${s.place}.` : ""}${s.place && s.host ? ` Hosted by ${s.host}.` : ""} ${s.facts.join(", ")}.`;
    case "idea":
      return `${s.n} of ${s.of}: ${s.title}. ${s.ages}. You need: ${s.need}. ${s.steps.map((x, i) => `${i + 1}. ${x}`).join(" ")}${s.payoff ? ` ${COPY.payoffLabel}: ${s.payoff}` : ""}${s.safety ? ` ${s.safety}` : ""}`;
    case "event":
      return `${s.n} of ${s.of}: ${s.title}.${s.desc ? ` ${s.desc}.` : ""} ${s.weekday}, ${s.date}, ${s.time}. At ${s.venue}, ${s.town}.${s.ages.length ? ` ${s.ages.join(", ")}.` : ""}${s.cost ? ` ${s.cost}.` : ""}${s.host ? ` Hosted by ${s.host}.` : ""}${s.also ? ` ${s.also}.` : ""}`;
    case "pair":
      return `${s.n} of ${s.of}: ${s.place} plus ${s.park}, ${s.town}. ${s.walk ? `A ${s.apart.toLowerCase()}` : "A short drive"} apart. ${s.label ?? "At the park"}: ${strip(s.trait)}.`;
    case "cta":
      return [s.url ? `${s.line} ${s.url}.` : s.line, s.sub, s.fine, s.cta]
        .filter(Boolean)
        .join(" ");
    case "parkcard":
      return s.photo
        ? `${s.park}, ${s.town}, Oregon, on a taped crayon label over a photo of the park.${s.photo.credit ? ` ${s.photo.credit}.` : ""}`
        : `${s.park}, ${s.town}, Oregon, on a taped crayon label over a crayon drawing of a playground.`;
    case "weather":
      return `${s.title}. ${s.days.map(dayWords).join(". ")}.`;
    case "park":
      return `This week's pick: ${s.park}, ${s.town}. ${strip(s.why)}.${s.photo?.credit ? ` ${s.photo.credit}.` : ""}`;
    case "story":
      return `${COPY.storyKicker}: ${s.park}, ${s.town}. ${s.days.map(dayWords).join(". ")}. ${COPY.story} ${s.cta}.`;
  }
}
