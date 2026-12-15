import {
  CONTEXT_KINDS,
  type ParkProfile,
  postTraits,
  type TraitKind,
} from "@/lib/park-profiles";
import type { Tier } from "@/lib/familiarity";
import type { Draws } from "@/lib/season";
import { sendLine, type WeekendEvent } from "./events";
import { captionLine, type ReelItem, type ReelSpecInput } from "./spec";

export type { WeekendEvent };

/**
 * The reel drafter's choices (scripts/reels/draft.mts): which places, in
 * what order, and the verified facts a writer works from. Data decides,
 * quietly (docs/reels.md): James's favorites lead, then places that fit
 * the topic, then the ones Bend parents know (or the ones they don't,
 * for a "never stopped" topic). Nothing here writes a line: every `say`
 * comes out empty for the weekly routine to write. Pure.
 */

export const SOURCES = ["parks", "indoor", "pairings", "events"] as const;
export type Source = (typeof SOURCES)[number];

/** A place the drafter may pick, with only what our data says about it. */
export type Candidate = {
  kind: "park" | "venue";
  slug: string;
  name: string;
  town: string;
  placeId: string | null;
  /** Our verified facts, in our words (park traits, a venue's line). */
  facts: string[];
  /** Kinds of those facts (parks), for matching a topic. */
  kinds: TraitKind[];
  /** Restrooms, per our data (features or Google's facts). */
  restroom: boolean;
  icon: string;
};

/** What a topic asks for, read from its words. */
export type Topic = {
  text: string;
  kinds: TraitKind[];
  /** "Driven past and never stopped": the lesser-known first. */
  discovery: boolean;
  restroom: boolean;
  /** "Worth leaving Bend for": outside Bend; otherwise Bend only. */
  outsideBend: boolean;
  /** "Central Oregon": any town. Otherwise a topic stays in Bend. */
  anywhere: boolean;
};

const TOPIC_WORDS: [RegExp, TraitKind[]][] = [
  [/sled|snow/, ["sledding"]],
  [/splash|water|creek|river|pond|swim/, ["water", "splash_pad"]],
  [/shade|hot|july|heat/, ["shade"]],
  [/toddler|little ones|littles|baby/, ["toddler"]],
  [/nature|forest|wild|fort|explore/, ["nature_play", "nature"]],
  [/accessib|all.abilit|wheelchair|inclusive/, ["all_abilities"]],
  [/view|mountain|cascade|sunset/, ["view"]],
  [/loop|stroller|bike|scooter|trail|walk/, ["paved_loop", "trail"]],
  [/climb|tower|ship|train|zip/, ["signature_structure"]],
];

export function readTopic(text: string): Topic {
  const t = text.toLowerCase();
  return {
    text,
    kinds: [
      ...new Set(TOPIC_WORDS.flatMap(([re, k]) => (re.test(t) ? k : []))),
    ],
    discovery:
      /driven past|never stopped|hidden|secret|discover|never been/.test(t),
    restroom: /bathroom|restroom|potty/.test(t),
    outsideBend: /leaving bend|leave bend|road trip|worth the drive/.test(t),
    anywhere: /central oregon|around bend|nearby towns/.test(t),
  };
}

/** A name people would know: not a "Park Site", not a placeholder. */
export function realName(name: string): boolean {
  const n = name.trim();
  return (
    n.length >= 3 &&
    !/\b(site|unnamed|untitled|tbd)\b/i.test(n) &&
    !/^(park|playground)$/i.test(n)
  );
}

const KIND_ICONS: Partial<Record<TraitKind, string>> = {
  signature_structure: "climbing",
  all_abilities: "accessible",
  water: "water_view",
  splash_pad: "splash_pad",
  shade: "shade",
  paved_loop: "stroller_friendly",
  trail: "trail",
  view: "mountains",
  toddler: "toddler_area",
  nature_play: "nature",
  nature: "tree",
  fenced: "fenced",
};
const VENUE_ICONS: Record<string, string> = {
  library: "book",
  pool: "swim_ring",
  play_gym: "climbing",
};

export type ParkRow = {
  slug: string;
  name: string;
  city: string;
  play: string;
  confidence: string;
  features: string[];
};

/** Parks with a playground, a real name and at least one verified fact. */
export function parkCandidates(
  parks: readonly ParkRow[],
  profiles: ReadonlyMap<string, ParkProfile>,
  month: number,
  /** Season draws on: only what's worth it this month (and its icon). */
  draws?: Draws,
): Candidate[] {
  const out: Candidate[] = [];
  for (const p of parks) {
    const prof = profiles.get(p.slug);
    const traits = postTraits(prof, month, draws);
    if (
      p.play === "none" ||
      p.confidence === "unverified" ||
      !realName(p.name) ||
      !traits.length
    )
      continue;
    const lead = traits.find((t) => !CONTEXT_KINDS.has(t.kind)) ?? traits[0];
    out.push({
      kind: "park",
      slug: p.slug,
      name: p.name,
      town: p.city,
      placeId: prof?.place_id ?? null,
      facts: traits.map((t) => t.text),
      kinds: traits.map((t) => t.kind),
      restroom:
        p.features.includes("restrooms") || prof?.facts.restroom === true,
      icon: KIND_ICONS[lead.kind] ?? "playground",
    });
  }
  return out;
}

export type IndoorRow = {
  slug: string;
  name: string;
  town: string;
  type: string;
  place_id?: string | null;
  line: string;
};

/** Indoor places (data/indoor-places.json): each has one verified line. */
export function indoorCandidates(places: readonly IndoorRow[]): Candidate[] {
  return places
    .filter((p) => realName(p.name) && p.line?.trim())
    .map((p) => ({
      kind: "venue" as const,
      slug: p.slug,
      name: p.name,
      town: p.town,
      placeId: p.place_id ?? null,
      facts: [p.line],
      kinds: [],
      restroom: false,
      icon: VENUE_ICONS[p.type] ?? "home",
    }));
}

const matches = (c: Candidate, topic: Topic) =>
  c.kinds.filter((k) => topic.kinds.includes(k)).length;

/** Does this place belong in a reel on this topic at all? */
export function fits(c: Candidate, topic: Topic): boolean {
  const bend = c.town.toLowerCase() === "bend";
  if (topic.outsideBend ? bend : !bend && !topic.anywhere) return false;
  if (topic.kinds.length && c.kind === "park" && !matches(c, topic))
    return false;
  if (topic.restroom && !c.restroom) return false;
  return true;
}

const TIER_ORDER: Record<string, number> = {
  staple: 0,
  known: 1,
  null: 2,
  discovery: 3,
};

/**
 * The picks, best first (#1 first). Favorites that fit lead, in the
 * favorites file's order; then the best fit for the topic; then (for an
 * ordinary topic) the ones Bend parents already know, so they recognize
 * the list, or (for a discovery topic) the ones they don't; then the
 * places we know most about.
 */
export function rank(
  cands: readonly Candidate[],
  o: {
    topic: Topic;
    favorites: readonly string[];
    tiers?: ReadonlyMap<string, Tier | null>;
    count: number;
  },
): Candidate[] {
  const ok = cands.filter((c) => fits(c, o.topic));
  const fav = o.favorites
    .map((slug) => ok.find((c) => c.slug === slug))
    .filter((c): c is Candidate => !!c);
  const tierOf = (c: Candidate) => {
    const t = o.tiers?.get(c.slug) ?? null;
    const r = TIER_ORDER[String(t)];
    return o.topic.discovery ? 3 - r : r;
  };
  const rest = ok
    .filter((c) => !fav.includes(c))
    .sort(
      (a, b) =>
        matches(b, o.topic) - matches(a, o.topic) ||
        tierOf(a) - tierOf(b) ||
        new Set(b.kinds).size - new Set(a.kinds).size ||
        b.facts.length - a.facts.length ||
        a.name.localeCompare(b.name),
    );
  return [...fav, ...rest].slice(0, o.count);
}

/**
 * A draft spec: the picks and their facts, every line left to the writer.
 * No familiarity tier goes in it (it comes from Google's review counts,
 * which are never stored: lib/familiarity.ts).
 */
export function draftSpec(o: {
  id: string;
  week: string;
  topic: string;
  source: Source;
  kind: "countdown" | "weekend";
  /** The hook card's sub, when it comes from data (the weekend's dates). */
  sub?: string;
  picks: readonly Candidate[] | readonly WeekendEvent[];
}): ReelSpecInput {
  const items: ReelItem[] = o.picks.map((p, i) => {
    const base = {
      n: i + 1,
      slug: p.slug,
      name: p.name,
      icon: p.icon,
      say: "",
      facts: p.facts,
    };
    if ("when" in p)
      return {
        ...base,
        kind: "event",
        when: p.when,
        where: p.where,
        asListed: p.asListed,
      };
    return { ...base, kind: p.kind };
  });
  return {
    id: o.id,
    kind: o.kind,
    theme: "crayon",
    week: o.week,
    topic: o.topic,
    source: o.source,
    title: "",
    sub: o.sub ?? "",
    hook: "",
    ...(o.kind === "countdown" ? { drum: "And #1 is..." } : {}),
    // A weekend caption starts as its event list, made from the chips: the
    // writer adds the hook above and the question and hashtags below.
    // The weekend's send names its day, from the events (lib/reels/events.ts).
    end:
      o.kind === "weekend" ? sendLine(o.picks as readonly WeekendEvent[]) : "",
    items,
    caption: o.kind === "weekend" ? items.map(captionLine).join("\n") : "",
    songMood: "",
    songIdeas: [],
  };
}
