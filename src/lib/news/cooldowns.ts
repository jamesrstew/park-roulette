import { createHash } from "node:crypto";
import {
  type Catalog,
  type Venue,
  type WeatherLabel,
  WEEKDAYS,
} from "./catalog";
import { type Hazard, NEEDS_INDOOR, ROAD_HAZARDS } from "./tiers";
import type { Issue } from "./issue";
import { addDays, daysBetween } from "./time";
import { townRing } from "./rings";
import { CONTEXT_KINDS, inSeason, type ParkProfile } from "@/lib/park-profiles";
import {
  type Draws,
  drawHolds,
  featureDraw,
  SPLASH_CATALOG,
} from "@/lib/season";

/**
 * No repeats. History is the issues we actually sent (never a file the
 * writer edits), and every cooldown is counted in weeks between issue
 * dates: used on Dec 3 with a 4-week cooldown means free again Dec 31.
 */

export const COOLDOWN_WEEKS = {
  wheel: 10,
  featured: 6,
  /**
   * The Indoor pick: 8 weeks, relaxing to 6, then 4, only when nothing else
   * fits (weather-season spec, section 3). Counted only on issues where
   * the pick ran.
   */
  venue: [8, 6, 4],
  tip: 12,
  /** Dress for it / Good to know lines. */
  dress: 12,
  challenge: 12,
  series: 4,
  /** Library story times are an occasional pick (Family Loop covers them). */
  storyTime: 8,
} as const;

export type SentIssue = { issueDate: string; body: Issue };
export type CooldownKind =
  "wheel" | "featured" | "venue" | "tip" | "challenge" | "series" | "dress";

/** The ids one sent issue used, by kind. */
export function usedIn(body: Issue): Record<CooldownKind, string[]> {
  const weekendParks = (body.weekend ?? []).flatMap((w) => w.park ?? []);
  return {
    wheel: [body.wheel_pick.park],
    featured: [body.wheel_pick.park, ...weekendParks],
    venue: body.plan_b?.venue_id ? [body.plan_b.venue_id] : [],
    tip: body.plan_b?.tip_id ? [body.plan_b.tip_id] : [],
    challenge: [body.passport.challenge_id],
    series: (body.weekend ?? []).flatMap((w) => w.series_id ?? []),
    dress: body.dress?.tip_id ? [body.dress.tip_id] : [],
  };
}

/** When each id was last used (history is any order). */
export function lastUsed(
  history: readonly SentIssue[],
  kind: CooldownKind,
): Map<string, string> {
  const last = new Map<string, string>();
  for (const h of history)
    for (const id of usedIn(h.body)[kind])
      if ((last.get(id) ?? "") < h.issueDate) last.set(id, h.issueDate);
  return last;
}

/** Still cooling down on this issue date? */
export function cooling(
  last: string | undefined,
  issueDate: string,
  weeks: number,
): boolean {
  if (!last || last >= issueDate) return false;
  return daysBetween(last, issueDate) < weeks * 7;
}

/** Everything still cooling down, and when it's free again (for the plan). */
export function cooldownState(
  history: readonly SentIssue[],
  issueDate: string,
) {
  const kinds: [CooldownKind, number][] = [
    ["wheel", COOLDOWN_WEEKS.wheel],
    ["featured", COOLDOWN_WEEKS.featured],
    ["venue", COOLDOWN_WEEKS.venue[0]],
    ["tip", COOLDOWN_WEEKS.tip],
    ["challenge", COOLDOWN_WEEKS.challenge],
    ["series", COOLDOWN_WEEKS.series],
    ["dress", COOLDOWN_WEEKS.dress],
  ];
  return Object.fromEntries(
    kinds.map(([kind, weeks]) => [
      kind,
      [...lastUsed(history, kind)]
        .filter(([, last]) => cooling(last, issueDate, weeks))
        .map(([id, last]) => ({
          id,
          last_used: last,
          free_on: addDays(last, weeks * 7),
        })),
    ]),
  ) as Record<
    CooldownKind,
    { id: string; last_used: string; free_on: string }[]
  >;
}

/** The last sent issue's Indoor pick (venue and kind), if one ran. */
export function lastIndoorPick(
  history: readonly SentIssue[],
  catalog: Pick<Catalog, "venues">,
): Venue | null {
  const last = [...history]
    .sort((a, b) => b.issueDate.localeCompare(a.issueDate))
    .find((h) => h.body.plan_b?.kind === "venue");
  return (
    catalog.venues.find((v) => v.id === last?.body.plan_b?.venue_id) ?? null
  );
}

/** Did the last two sent issues both carry an Indoor pick? */
export function twoIndoorInARow(history: readonly SentIssue[]): boolean {
  const recent = [...history]
    .sort((a, b) => b.issueDate.localeCompare(a.issueDate))
    .slice(0, 2);
  return (
    recent.length === 2 && recent.every((h) => h.body.plan_b?.kind === "venue")
  );
}

const COST_ORDER = { free: 0, low: 1, paid: 2 } as const;

/**
 * Indoor pick venues for one day (spec sections 2 and 3):
 *   - verified, in season, open that weekday (open_days);
 *   - indoor (not covered) for smoke, wind, ice or extreme cold;
 *   - within 15 minutes of downtown Bend on snow or ice days, else 35;
 *   - never the last pick's venue or kind (pool, museum, climbing...);
 *   - cooldown 8 weeks, else 6, else 4; if nothing is free at 4, the
 *     oldest pick repeats rather than the section dropping;
 *   - free first, then low cost, then paid (on ice days the closest).
 */
export function indoorVenues(
  catalog: Pick<Catalog, "venues">,
  history: readonly SentIssue[],
  issueDate: string,
  forDay: string,
  hazards: readonly Hazard[],
): { weeks: number | null; repeat: boolean; eligible: Venue[] } {
  const month = Number(forDay.slice(5, 7));
  const [y, m, d] = forDay.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const indoorOnly = hazards.some((h) => NEEDS_INDOOR.includes(h));
  const roads = hazards.some((h) => ROAD_HAZARDS.includes(h));
  const ice = hazards.includes("ice");
  const lastPick = lastIndoorPick(history, catalog);
  const last = lastUsed(history, "venue");
  const fits = catalog.venues
    .filter(
      (v) =>
        v.verified &&
        v.months.includes(month) &&
        v.open_days.includes(weekday) &&
        (!indoorOnly || v.enclosure === "indoor") &&
        v.drive_minutes_from_downtown <= (roads ? 15 : 35) &&
        v.id !== lastPick?.id &&
        v.kind !== lastPick?.kind,
    )
    .sort(
      (a, b) =>
        COST_ORDER[a.cost] - COST_ORDER[b.cost] ||
        (ice
          ? a.drive_minutes_from_downtown - b.drive_minutes_from_downtown
          : 0) ||
        a.id.localeCompare(b.id),
    );
  for (const weeks of COOLDOWN_WEEKS.venue) {
    const eligible = fits.filter(
      (v) => !cooling(last.get(v.id), issueDate, weeks),
    );
    if (eligible.length) return { weeks, repeat: false, eligible };
  }
  // Nothing free at 4 weeks: the oldest pick again beats no help.
  const oldest = [...fits].sort((a, b) =>
    (last.get(a.id) ?? "").localeCompare(last.get(b.id) ?? ""),
  )[0];
  return oldest
    ? { weeks: null, repeat: true, eligible: [oldest] }
    : { weeks: null, repeat: false, eligible: [] };
}

/**
 * "Closer to home" on snow and ice days: one open catalog venue each in
 * Redmond, Sisters and La Pine (free first), so readers there don't drive
 * to Bend on the worst roads of the year.
 */
export function closerToHome(
  catalog: Pick<Catalog, "venues">,
  forDay: string,
): string[] {
  const month = Number(forDay.slice(5, 7));
  const [y, m, d] = forDay.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return ["Redmond", "Sisters", "La Pine"].flatMap((town) => {
    const v = catalog.venues
      .filter(
        (v) =>
          v.town === town &&
          v.verified &&
          v.enclosure === "indoor" &&
          v.months.includes(month) &&
          v.open_days.includes(weekday),
      )
      .sort((a, b) => COST_ORDER[a.cost] - COST_ORDER[b.cost])[0];
    return v ? [v.name] : [];
  });
}

/** Catalog items of one kind that are verified, in season and not cooling. */
export function freeItems<
  T extends { id: string; months: number[]; verified: boolean },
>(
  items: readonly T[],
  history: readonly SentIssue[],
  issueDate: string,
  kind: "tip" | "challenge" | "series" | "dress",
): T[] {
  const month = Number(issueDate.slice(5, 7));
  const last = lastUsed(history, kind);
  return items.filter(
    (i) =>
      i.verified &&
      i.months.includes(month) &&
      !cooling(last.get(i.id), issueDate, COOLDOWN_WEEKS[kind]),
  );
}

// --- The Wheel Pick ------------------------------------------------------

export type PickPark = {
  slug: string;
  name: string;
  city: string;
  status: string;
  play: string;
  approved: boolean;
  features: string[];
};

/** A number from the seed, the same every time for the same issue date. */
function seeded(seed: string, salt: string): number {
  return createHash("sha256")
    .update(`${seed}:${salt}`)
    .digest()
    .readUInt32BE(0);
}

/**
 * Why the pick left Bend, by ring (1, 2, 3+): plain words the writer may
 * use, with no drive time (the plan gives none).
 */
export const RING_REASONS = [
  "No Bend park is up this week, so this week's park is in a town next door.",
  "No park in Bend or the towns next door is up this week, so this week's park is farther out.",
  "No park within about 40 minutes is up this week, so this week's park is a longer drive.",
] as const;

/** Features that mean play equipment (data/parks.json). */
const PLAY_FEATURES = new Set([
  "climbing",
  "swings",
  "slides",
  "spinny",
  "toddler_area",
  "sandbox",
]);
/**
 * Parks with a playground an official page confirms, though their
 * features and traits don't show it (so skateLed would misread them).
 * A list here, not a trait, so park posts and reels read the same as
 * before. Big Sky: "The park has three covered picnic shelters, a
 * playground, an aggregate perimeter trail"
 * (https://www.bendparksandrec.org/park/big-sky-park/, December 2026).
 */
export const PLAYGROUND_CONFIRMED: ReadonlySet<string> = new Set([
  "big-sky-park-and-luke-damon-sports-complex-bend",
]);

/** Trait kinds that are a playground of some kind. */
const PLAY_TRAITS = new Set([
  "signature_structure",
  "nature_play",
  "toddler",
  "all_abilities",
]);
const SKATE = /\b(skate|pump track|bmx)/i;

/**
 * A skate park first (Culver City Park: "a new skate park and pump
 * track"): its profile talks skate, pump track or BMX, and it has no real
 * play signal, meaning no play equipment in its features (climbing,
 * swings, slides...) and no play trait (a signature structure, nature
 * play, a toddler area, all-abilities play). Words alone ("next to the
 * playground" in a one-liner) don't count. Most readers aren't
 * skateboarders (James), so it's never the Wheel Pick. A park with both
 * (Ponderosa, Rockridge, Stone Creek) stays in, and the writer leads with
 * the playground. PLAYGROUND_CONFIRMED lists parks whose playground an
 * official page confirms but whose data doesn't show it yet.
 */
export function skateLed(
  park: Pick<PickPark, "features"> & { slug?: string },
  profile: Pick<ParkProfile, "traits" | "one_liner"> | undefined,
): boolean {
  if (!profile || (park.slug && PLAYGROUND_CONFIRMED.has(park.slug)))
    return false;
  const words = [
    profile.one_liner ?? "",
    ...profile.traits.map((t) => t.text),
  ].join("\n");
  if (!SKATE.test(words)) return false;
  const play =
    park.features.some((f) => PLAY_FEATURES.has(f)) ||
    profile.traits.some((t) => PLAY_TRAITS.has(t.kind));
  return !play;
}

/**
 * The parks Instagram featured in these posts (social_posts rows): a
 * post's facts.parks, a reel's park items, or a pairing reel's park
 * anchors (each pair's parkSlug; lib/reels/pairing.ts). For the Wheel
 * Pick's one-park-a-week rule.
 */
export function instagramParks(
  rows: readonly { kind: string; spec: unknown }[],
): Set<string> {
  const out = new Set<string>();
  for (const r of rows) {
    const spec = (r.spec ?? {}) as {
      facts?: { parks?: unknown };
      items?: {
        kind?: unknown;
        slug?: unknown;
        pair?: { kind?: unknown; parkSlug?: unknown };
      }[];
    };
    if (r.kind === "reel") {
      for (const it of Array.isArray(spec.items) ? spec.items : []) {
        if ((it.kind ?? "park") === "park" && typeof it.slug === "string")
          out.add(it.slug);
        // A pairing reel's pair: its anchor, when that's a park.
        if (it.pair?.kind === "park" && typeof it.pair.parkSlug === "string")
          out.add(it.pair.parkSlug);
      }
    } else if (Array.isArray(spec.facts?.parks))
      for (const s of spec.facts.parks) if (typeof s === "string") out.add(s);
  }
  return out;
}

/**
 * Code spins the wheel. Eligible: open, approved parks with a playground
 * (not nature-only, not a skate park first: skateLed), not a Wheel Pick
 * in 10 weeks, not featured in 6, not on the no-pick list (or changed to
 * closed since the last issue).
 *
 * Bend first (James, December 2026): the pool is the eligible Bend
 * parks; only when none is left does it move out a ring (lib/news/
 * rings.ts: the towns next door, then the far ones). The weather narrows
 * within that ring when it can (shade or a splash pad when hot, cleared
 * paths when snowy, trees when windy); when nothing in the ring fits, the
 * ring stays un-narrowed rather than the pick leaving town for the
 * weather. One park a week (James, December 2026): a park already on
 * Instagram this past week (a park pairing, a reel) gives way to another
 * in the same ring, but never pushes the pick out of town. Then a seeded spin picks a town in the ring, weighted toward
 * bigger towns but not swamped by them (square root of park count), then
 * a park in it: the same pick every time for the same issue date.
 */
export function wheelPick(
  parks: readonly PickPark[],
  history: readonly SentIssue[],
  issueDate: string,
  labels: readonly WeatherLabel[],
  hints: Catalog["parks"],
  o: {
    exclude?: ReadonlySet<string>;
    /** Signature traits by slug (lib/park-profiles.ts PROFILES). */
    profiles?: ReadonlyMap<string, Pick<ParkProfile, "traits" | "one_liner">>;
    /** Parks on Instagram in the last 7 days (instagramParks): soft. */
    onInstagram?: ReadonlySet<string>;
    /** Season draws on: the outing's months (lib/season.ts). */
    draws?: Draws;
    /** The live profiles the plan shows (currentProfiles), for draws. */
    drawProfiles?: ReadonlyMap<string, Pick<ParkProfile, "traits">>;
    /**
     * Parks whose photo Instagram can draw for this weekend (social/
     * public.ts photoReadyParks): soft, last, so the teaser and Story
     * show the real park when one in the pool can.
     */
    photoReady?: ReadonlySet<string>;
  } = {},
): {
  park: PickPark;
  reasons: string[];
  eligible: number;
  ring: number;
} | null {
  const month = Number(issueDate.slice(5, 7));
  const wheelLast = lastUsed(history, "wheel");
  const featuredLast = lastUsed(history, "featured");
  const noPick = new Set(
    hints.filter((h) => h.no_pick || h.closed).map((h) => h.slug),
  );
  const snowOk = new Set(hints.filter((h) => h.snow_ok).map((h) => h.slug));
  const exclude = o.exclude ?? new Set<string>();
  const eligible = parks
    .filter(
      (p) =>
        p.status === "active" &&
        p.approved &&
        p.play === "playground" &&
        !skateLed(p, o.profiles?.get(p.slug)) &&
        !noPick.has(p.slug) &&
        !exclude.has(p.slug) &&
        !cooling(wheelLast.get(p.slug), issueDate, COOLDOWN_WEEKS.wheel) &&
        !cooling(featuredLast.get(p.slug), issueDate, COOLDOWN_WEEKS.featured),
    )
    .sort((a, b) => a.slug.localeCompare(b.slug));
  if (!eligible.length) return null;

  // The nearest ring with anything left (Bend unless Bend is used up).
  const ring = Math.min(...eligible.map((p) => townRing(p.city)));
  const reasons: string[] = [];
  if (ring > 0)
    reasons.push(RING_REASONS[Math.min(ring, RING_REASONS.length) - 1]);
  let pool = eligible.filter((p) => townRing(p.city) === ring);
  const fresh = pool.filter((p) => !o.onInstagram?.has(p.slug));
  if (fresh.length) pool = fresh;
  /** Keep the parks that pass, if any do; `why` (when given) tells readers. */
  const narrow = (why: string | null, test: (p: PickPark) => boolean) => {
    const fit = pool.filter(test);
    if (fit.length) {
      pool = fit;
      if (why) reasons.push(why);
    }
  };
  // Season draws on: a park whose traits are all out of season waits
  // (Harmon in December: a river gate and shade). Soft, and a park with
  // no traits stays in. Internal: no reason for readers.
  if (o.draws) {
    const draws = o.draws;
    const live = o.drawProfiles ?? o.profiles;
    narrow(null, (p) => {
      const ts = (live?.get(p.slug)?.traits ?? []).filter(
        (t) => !CONTEXT_KINDS.has(t.kind),
      );
      return (
        !ts.length || ts.some((t) => inSeason(t, month) && drawHolds(t, draws))
      );
    });
  }
  // A splash pad counts while it runs: with draws on, by the park's own
  // sourced season (Stryker June to September, Alpenglow May to
  // September), else SPLASH; with them off, the catalog's June to
  // September (SPLASH_CATALOG), as before.
  const splashOn = (p: PickPark) =>
    o.draws
      ? featureDraw(
          "splash_pad",
          o.draws,
          (o.drawProfiles ?? o.profiles)?.get(p.slug)?.traits,
        )
      : SPLASH_CATALOG.has(month);
  if (labels.includes("hot"))
    narrow("A hot week, so a park with shade or water", (p) =>
      p.features.some(
        (f) =>
          f === "shade" ||
          f === "water_view" ||
          (f === "splash_pad" && splashOn(p)),
      ),
    );
  if (labels.includes("snow"))
    narrow("A snowy week, so a park whose paths get cleared", (p) =>
      snowOk.has(p.slug),
    );
  if (labels.includes("wind"))
    narrow("A windy week, so a park with trees for a windbreak", (p) =>
      p.features.includes("shade"),
    );
  // Last and soft: a park whose photo Instagram can show (James,
  // December 2026: the real park, not the crayon card). Never moves the
  // pick out of its ring or past the weather. Internal: no reason.
  const ready = o.photoReady;
  if (ready) narrow(null, (p) => ready.has(p.slug));

  const towns = new Map<string, PickPark[]>();
  for (const p of pool) towns.set(p.city, [...(towns.get(p.city) ?? []), p]);
  const names = [...towns.keys()].sort();
  const weights = names.map((t) => Math.sqrt(towns.get(t)!.length));
  const total = weights.reduce((a, b) => a + b, 0);
  let spin = (seeded(issueDate, "town") / 2 ** 32) * total;
  let town = names[names.length - 1];
  for (let i = 0; i < names.length; i++) {
    spin -= weights[i];
    if (spin < 0) {
      town = names[i];
      break;
    }
  }
  const inTown = towns.get(town)!;
  const park = inTown[seeded(issueDate, "park") % inTown.length];
  return { park, reasons, eligible: eligible.length, ring };
}
