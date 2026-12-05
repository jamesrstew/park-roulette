import {
  CLEARS_UP,
  composeMashup,
  fridayToSunday,
  type MashupRow,
  rowFacts,
  rowsOf,
} from "@/lib/social/compose";
import {
  mashupCopy,
  mashupParity,
  MASHUP_EPOCH,
  NO_DRINKS,
  PAIRS_MAX,
  PAIRS_MIN,
  THEME_ICON,
} from "@/lib/social/mashup";
import { COPY, type PostSpec, type SlideSpec } from "@/lib/social/model";
import { MENTION_LINE } from "@/lib/social/handles";
import { addDays, daysBetween } from "@/lib/news/time";
import {
  isoWeek,
  LIST_END,
  LIST_SEND,
  listDates,
  musicKeyword,
  WEEK_COLORS,
} from "./list-format";
import type { ReelItem, ReelPair, ReelSpec } from "./spec";

/**
 * The pairing reel (docs/reels.md, "The pairing reel"): every other
 * Wednesday, the park pairings carousel's pairs as a reel over B-roll, in
 * the carousel's slot and in its place. The server makes the pairs in the
 * morning as the carousel (lib/social/store.ts ensureMashup: Places, the
 * budget, the rules); the Mac drafts this reel from that queued carousel,
 * renders it and hands it in. If no reel is handed in, or it can't go,
 * the carousel goes out instead, as it always did.
 *
 * Every word on screen and in the caption is the carousel's, made by code
 * from its rows: the place's name, the anchor's name and line, our own
 * walk or drive chip, the theme's headline (mashupCopy) and the
 * carousel's caption with "Link in bio." (a reel has no keyword DMs).
 * The spec is finished as drafted, and anything that differs from what
 * its rows make is refused (pairingProblems). Pure.
 */

export const PAIRING = {
  /** The hook: the headline, the two doodles, the towns and the dates. */
  hookSeconds: 3,
  /** Each pair: the place, the chip, the anchor and its line. */
  pairSeconds: 5,
  /** The end card (people screenshot it). */
  endSeconds: 4.5,
  /** The crayon wipe out of each pair (its last seconds). */
  wipeSeconds: 0.35,
} as const;

/** The reel's length for this many pairs (3 to 5: 22.5 s to 32.5 s). */
export const pairingSeconds = (pairs: number) =>
  +(
    PAIRING.hookSeconds +
    pairs * PAIRING.pairSeconds +
    PAIRING.endSeconds
  ).toFixed(2);

export const PAIRING_END = LIST_END;
export const PAIRING_SEND = LIST_SEND;
export const PAIRING_FOLLOW = "New pairings every other Wednesday.";

/** The week's Wednesday (the carousel's day, and the reel's). */
export const pairingDay = (week: string) => addDays(week, 2);

/** The id the drafter gives a week's pairing reel. */
export const pairingId = (week: string) => `${week}-pairing`;

/** The cover's kicker for the weather that shaped the set (compose.ts mashupCover). */
export function pairingKicker(weather: ReelPairingMeta["weather"]): string {
  return weather === "wet"
    ? COPY.mashupWet
    : weather === "snow"
      ? COPY.mashupSnow
      : weather === "cold"
        ? COPY.mashupCold
        : COPY.mashupKicker;
}

export type ReelPairingMeta = NonNullable<ReelSpec["pairing"]>;

/**
 * The headline broken by hand for the hook card: greedy lines of at most
 * 16 characters (Gochi Hand at 100 px across the card), at most 3 lines;
 * a headline that needs more takes lines of 26 (the card shrinks it to
 * fit). "a", "an", "the" and "+" stay with the word after them, so no
 * line ends on one ("4 cafes near / a playground").
 */
export function hookLines(headline: string): string {
  const words: string[] = [];
  let glue = "";
  for (const w of headline.trim().split(/\s+/)) {
    if (/^(a|an|the|\+)$/i.test(w)) glue += `${w} `;
    else {
      words.push(`${glue}${w}`);
      glue = "";
    }
  }
  if (glue) words.push(glue.trim());
  const wrap = (max: number) => {
    const lines: string[] = [];
    for (const w of words) {
      const last = lines.at(-1);
      if (last !== undefined && `${last} ${w}`.length <= max)
        lines[lines.length - 1] = `${last} ${w}`;
      else lines.push(w);
    }
    return lines;
  };
  const tight = wrap(16);
  return (tight.length <= 3 ? tight : wrap(26)).join("\n");
}

/**
 * The week's music search (lib/reels/music.ts pickAudio): a cafe-morning
 * sound, turning over by pairing week; "holiday instrumental" from
 * December 1 to 24. Never the list reel's keyword the same week.
 */
const PAIRING_KEYWORDS = [
  "acoustic cafe",
  "ukulele happy",
  "playful acoustic",
  "whistle cheerful",
] as const;

export function pairingMusicKeyword(week: string): string {
  const wed = pairingDay(week);
  const [, m, d] = wed.split("-").map(Number);
  const list = musicKeyword(week);
  if (m === 12 && d <= 24)
    return list === "holiday instrumental"
      ? "holiday piano"
      : "holiday instrumental";
  const n = PAIRING_KEYWORDS.length;
  const k = Math.floor(daysBetween(MASHUP_EPOCH, week) / 14);
  const at = ((k % n) + n) % n;
  return PAIRING_KEYWORDS[at] === list
    ? PAIRING_KEYWORDS[(at + 1) % n]
    : PAIRING_KEYWORDS[at];
}

/** The rows, in order, from a pairing spec's items. */
export function pairingRows(spec: Pick<ReelSpec, "items">): MashupRow[] {
  return [...spec.items]
    .sort((a, b) => a.n - b.n)
    .flatMap((i) => (i.pair ? [i.pair as MashupRow] : []));
}

/** Everything a pairing reel says, made from its week, meta and rows. */
export function pairingFields(o: {
  week: string;
  pairing: ReelPairingMeta;
  rows: readonly ReelPair[];
}): Pick<
  ReelSpec,
  "title" | "sub" | "hook" | "end" | "caption" | "songMood" | "topic"
> & {
  items: ReelItem[];
  headline: string;
  highlight: string;
} {
  const wed = pairingDay(o.week);
  const month = Number(wed.slice(5, 7));
  const m = o.pairing;
  const rows = o.rows as readonly MashupRow[];
  const facts = rowFacts(rows, { weather: m.weather, shops: m.shops });
  const copy = mashupCopy(m.theme, facts, month, m.variant);
  const post = composeMashup(m.theme, rows, copy, {
    month,
    cycle: m.cycle,
    // A reel has no keyword DMs: "Link in bio."
    dms: false,
    tags: m.tags,
    variant: m.variant,
    weather: facts.weather,
    shops: m.shops,
    slotDate: wed,
    opener: m.opener,
  });
  return {
    title: pairingKicker(facts.weather),
    sub: listDates(fridayToSunday(wed)),
    hook: hookLines(copy.headline),
    end: PAIRING_END,
    caption: post.caption ?? "",
    songMood: pairingMusicKeyword(o.week),
    topic: m.theme,
    headline: copy.headline,
    highlight: copy.highlight,
    items: o.rows.map((r, i) => ({
      n: i + 1,
      kind: "place" as const,
      name: r.place,
      icon: THEME_ICON[m.theme],
      icon2: r.anchorIcon,
      say: r.trait,
      town: r.town,
      pair: r,
    })),
  };
}

/** The reel spec for a week, from its carousel's rows and meta. */
export function pairingSpec(o: {
  week: string;
  pairing: ReelPairingMeta;
  rows: readonly ReelPair[];
}): ReelSpec {
  const f = pairingFields(o);
  return {
    id: pairingId(o.week),
    kind: "pairing",
    theme: "crayon",
    week: o.week,
    topic: f.topic,
    source: "pairings",
    title: f.title,
    sub: f.sub,
    hook: f.hook,
    drum: "And #1 is...",
    end: f.end,
    items: f.items,
    caption: f.caption,
    songMood: f.songMood,
    songIdeas: [],
    pairing: o.pairing,
  };
}

/**
 * The carousel (a queued park pairings post) as a pairing reel's source:
 * its rows, theme, cycle, copy variant, weather, shops, opener and tags,
 * and when Google's names were read (its make). Null when it isn't one.
 */
export function pairingSource(post: {
  id: number;
  kind: string;
  createdAt: Date;
  spec: unknown;
}): { pairing: ReelPairingMeta; rows: ReelPair[] } | null {
  if (post.kind !== "mashup") return null;
  const spec = post.spec as PostSpec;
  const m = spec?.facts?.mashup;
  if (!m || !Array.isArray(spec.slides)) return null;
  const rows = rowsOf(spec);
  if (rows.length < PAIRS_MIN || rows.length > PAIRS_MAX) return null;
  return {
    rows: rows.map((r) => ({ ...r }) as ReelPair),
    pairing: {
      theme: m.theme as ReelPairingMeta["theme"],
      cycle: m.cycle,
      variant: m.variant ?? 0,
      weather: m.weather ?? null,
      shops: m.shops ?? null,
      opener: spec.opener ?? null,
      tags: (spec.tags ?? []).map((t) => ({
        domain: t.domain,
        handle: t.handle,
        igId: t.igId,
        role: t.role,
      })),
      source: { postId: post.id, namesAt: post.createdAt.toISOString() },
    },
  };
}

/** A pair as its identity: the place, the anchor, the event date it holds. */
const pairKey = (r: MashupRow | ReelPair) =>
  JSON.stringify([
    r.placeId,
    r.parkSlug,
    r.kind,
    r.event?.slug ?? null,
    r.event?.day ?? null,
    r.event?.start ?? null,
  ]);

/**
 * Is the carousel still the one the reel was made from (the same pairs,
 * in order, and theme)? Null when it is. The publisher asks right before
 * the reel's container: a carousel redrawn since (an event changed) or
 * made again means the reel's video is out of date.
 */
export function carouselMismatch(
  spec: Pick<ReelSpec, "items" | "pairing">,
  carousel: PostSpec,
): string | null {
  const theirs = rowsOf(carousel).map(pairKey);
  const ours = pairingRows(spec).map(pairKey);
  if (carousel.facts?.mashup?.theme !== spec.pairing?.theme)
    return "The carousel's theme changed since the reel was made.";
  if (theirs.join("|") !== ours.join("|"))
    return "The carousel's pairs changed since the reel was made (an event moved or a pair dropped).";
  return null;
}

/**
 * Everything that stops a pairing reel, in words: the week, its pairs,
 * and every word exactly as its rows make it (it's never edited by hand:
 * draft it again).
 */
export function pairingProblems(
  spec: ReelSpec,
  isIcon: (name: string) => boolean,
): string[] {
  const out: string[] = [];
  if (!spec.week || !mashupParity(spec.week))
    out.push(
      `a pairing reel's week is a park pairings week (every other Monday from ${MASHUP_EPOCH})`,
    );
  if (!spec.pairing)
    return [...out, "a pairing reel needs its pairing (draft it again)"];
  if (spec.week && spec.id !== pairingId(spec.week))
    out.push(`a pairing reel's id is ${pairingId(spec.week)}`);
  const items = [...spec.items].sort((a, b) => a.n - b.n);
  if (items.length < PAIRS_MIN || items.length > PAIRS_MAX)
    out.push(
      `a pairing reel has ${PAIRS_MIN} to ${PAIRS_MAX} pairs (this has ${items.length})`,
    );
  if (items.some((it, i) => it.n !== i + 1))
    out.push("pairs must be numbered 1, 2, 3... once each");
  if (items.some((it) => !it.pair))
    return [...out, "every pair needs its row (draft it again)"];
  if (spec.pages !== undefined || spec.teaser !== undefined)
    out.push("a pairing reel has no pages or teaser");
  if (spec.songIdeas.length) out.push("a pairing reel has no song ideas");
  if (!spec.week) return out;
  const want = pairingFields({
    week: spec.week,
    pairing: spec.pairing,
    rows: items.map((i) => i.pair!),
  });
  for (const k of ["title", "sub", "hook", "end", "songMood", "topic"] as const)
    if (spec[k] !== want[k])
      out.push(`${k} must be "${want[k]}" (made from its pairs, never typed)`);
  if (spec.source !== "pairings") out.push('source must be "pairings"');
  if (spec.caption !== want.caption)
    out.push(
      "the caption isn't the one its pairs make (lib/reels/pairing.ts): draft it again",
    );
  items.forEach((it, i) => {
    const w = want.items[i];
    const shown = (x: ReelItem) =>
      JSON.stringify([x.n, x.kind, x.name, x.icon, x.icon2, x.say, x.town]);
    if (shown(it) !== shown(w))
      out.push(`pair ${it.n}: its words aren't the ones its row makes`);
    const extra = (
      [
        "slug",
        "sayKid",
        "when",
        "where",
        "asListed",
        "facts",
        "days",
        "venue",
        "eventKind",
        "meta",
        "rank",
      ] as const
    ).filter((k) => it[k] !== undefined);
    if (extra.length)
      out.push(`pair ${it.n}: a pairing reel has no ${extra.join(", ")}`);
    for (const name of [it.icon, it.icon2 ?? ""])
      if (!isIcon(name))
        out.push(`pair ${it.n}: icon "${name}" isn't in the kit`);
  });
  // No drinks talk, ever, in anything shown or said (lib/social/mashup.ts).
  const shown = [
    spec.title,
    spec.hook,
    ...items.flatMap((i) => [
      i.name,
      i.say,
      i.pair!.park,
      i.pair!.label,
      i.pair!.town,
    ]),
    ...spec.caption.split("\n").filter((l) => !MENTION_LINE.test(l)),
  ];
  for (const s of shown)
    if (NO_DRINKS.test(s))
      out.push(`"${s.slice(0, 60)}" has a drinks word: never in a pairing`);
  return out;
}

const PAIR_COLORS = ["#e5432f", "#2f78d4", "#3aa35b", "#8a5cc6", "#f58a2c"];

/** The hook's second doodle: what the kids get (compose.ts's cover). */
function anchorDoodle(
  rows: readonly MashupRow[],
  weather: ReelPairingMeta["weather"],
): string {
  // No snowflake in the kit: the cloud stands in for snow too.
  if (weather === "wet" || weather === "snow") return "rain";
  if (weather === "cold") return "home";
  if (rows.every((r) => r.kind === "park")) return "playground";
  if (rows.every((r) => r.sheltered)) return "home";
  return "sparkles";
}

/** The theme's word on the cover, big. */
const COVER_WORD: Record<ReelPairingMeta["theme"], string> = {
  coffee: "Coffee",
  food_trucks: "Food trucks",
  breweries: "Breweries",
  treats: "Treats",
};

/**
 * What the template (scripts/reels/list.html, its pairing screens) draws,
 * all from the spec: the hook, one screen per pair, the end card and the
 * cover.
 */
export function pairingView(spec: ReelSpec) {
  const m = spec.pairing!;
  const week = spec.week ?? "2026-11-30";
  const rows = pairingRows(spec);
  const facts = rowFacts(rows, { weather: m.weather, shops: m.shops });
  const f = pairingFields({ week, pairing: m, rows });
  const towns = [...new Set(rows.map((r) => r.town))].sort(
    (a, b) => Number(b === "Bend") - Number(a === "Bend"),
  );
  const icon = THEME_ICON[m.theme];
  const wc = WEEK_COLORS[isoWeek(pairingDay(week)) % WEEK_COLORS.length];
  return {
    title: spec.title,
    dates: spec.sub,
    hook: spec.hook,
    highlight: f.highlight,
    towns: towns.join(" · "),
    icon,
    anchor: anchorDoodle(rows, facts.weather),
    pairs: rows.map((r, i) => ({
      n: i + 1,
      of: rows.length,
      place: r.place,
      town: r.town,
      apart: r.apart,
      walk: r.walk,
      park: r.park,
      // A bad weekend: a park that fills the set is for a dry spell.
      label: facts.weather && r.kind === "park" ? CLEARS_UP : r.label,
      trait: r.trait.replace(/[.\s]+$/, ""),
      anchorIcon: r.anchorIcon,
      color: PAIR_COLORS[i % PAIR_COLORS.length],
    })),
    end: spec.end.replace(" for ", "\nfor "),
    send: PAIRING_SEND.replace(" it to ", " it\nto "),
    follow: PAIRING_FOLLOW.replace(" every ", "\nevery "),
    // The list reel's crayon: the end card's corner is sized for it.
    endIcon: "crayon",
    cover: { color: wc, word: COVER_WORD[m.theme] },
  };
}
export type PairingView = ReturnType<typeof pairingView>;

/** One pair as a line ("Thump Coffee + Drake Park, Bend (6-minute walk)"). */
export function pairingLine(i: Pick<ReelItem, "n" | "pair">): string {
  const p = i.pair;
  if (!p) return `${i.n}.`;
  return `${i.n}. ${p.place} + ${p.park}, ${p.town} (${p.apart.toLowerCase()})`;
}

/**
 * A published pairing reel's pairs as the carousel's pair slides (its
 * pairing page is born from them: lib/pairing-pages-data.ts).
 */
export function pairSlides(spec: Pick<ReelSpec, "items" | "pairing">) {
  const rows = pairingRows(spec);
  const icon = spec.pairing ? THEME_ICON[spec.pairing.theme] : "cup";
  return rows.map((r, i): Extract<SlideSpec, { t: "pair" }> => ({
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
  }));
}
