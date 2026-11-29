import type { FamiliarPlace, FamiliarityStatus, Tier } from "@/lib/familiarity";
import { capLookups, FAMILIARITY_GUIDANCE } from "@/lib/familiarity";
import { parkPlaceId, parkRecord, venuePlaceId } from "@/lib/place-ids";
import type { Catalog, Venue } from "./catalog";
import type { Issue } from "./issue";
import type { Plan } from "./plan-types";
import { venueKey } from "@/lib/events/model";

/**
 * Which places the Thursday plan offers and an issue names, for their
 * familiarity (lib/familiarity.ts). Pure: the tiers come from the caller.
 */

/** Places a plan asks Google about at most (each one a billed request). */
export const PLAN_PLACES_MAX = 8;
/** Places a check asks Google about at most. */
export const ISSUE_PLACES_MAX = 6;
/** Indoor pick venues a plan asks about (best first). */
const PLAN_VENUES_MAX = 3;

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** The name without its parenthetical ("Central Library"). */
const bare = (name: string) => name.replace(/\s*\([^)]*\)\s*/g, " ").trim();

export function parkPlace(
  slug: string,
  known?: { name: string; city: string } | null,
): FamiliarPlace | null {
  const p = known ?? parkRecord(slug);
  if (!p) return null;
  return {
    ref: `park:${slug}`,
    name: p.name,
    town: p.city,
    kind: "park",
    placeId: parkPlaceId(slug),
  };
}

export function venuePlace(v: Venue): FamiliarPlace {
  const aliases = [...new Set([v.short_name, bare(v.name)])].filter(
    (n) => n !== v.name,
  );
  return {
    ref: `venue:${v.id}`,
    name: v.name,
    aliases,
    town: v.town,
    kind: "venue",
    placeId: venuePlaceId(v),
    // Our own call for a civic staple Google under-reviews.
    familiar: v.familiar ?? null,
  };
}

/** An event's venue as a catalog venue (aliases too), if it is one. */
export function eventVenue(
  venue: { name: string; town: string },
  catalog: Pick<Catalog, "venues">,
): Venue | null {
  const id = venueKey(venue);
  return catalog.venues.find((v) => v.id === id) ?? null;
}

/** The catalog venue a place's words name ("Juniper Swim & Fitness"), if any. */
export function venueNamed(
  text: string,
  catalog: Pick<Catalog, "venues">,
): Venue | null {
  const t = ` ${norm(text)} `;
  return (
    catalog.venues.find((v) =>
      [v.name, v.short_name, bare(v.name)].some(
        (n) => norm(n).length >= 4 && t.includes(` ${norm(n)} `),
      ),
    ) ?? null
  );
}

function add(out: FamiliarPlace[], p: FamiliarPlace | null) {
  if (p && !out.some((o) => o.ref === p.ref)) out.push(p);
}

/**
 * The handful of places a plan offers, most important first: the Wheel
 * Pick, the weekend's events at a park or catalog venue, then the first
 * Indoor pick venues. Places with no id are listed too (tier null, no
 * request), and so are venues with our own tier.
 */
export function planPlaces(
  plan: Plan,
  catalog: Pick<Catalog, "venues">,
): FamiliarPlace[] {
  const out: FamiliarPlace[] = [];
  const wp = plan.wheel_pick;
  if (wp) add(out, parkPlace(wp.slug, { name: wp.name, city: wp.city }));
  for (const e of plan.events ?? []) {
    if (!e.weekend) continue;
    if (e.park) add(out, parkPlace(e.park));
    else {
      const v = eventVenue({ name: e.venue, town: e.town }, catalog);
      if (v) add(out, venuePlace(v));
    }
  }
  if (plan.indoor?.open)
    for (const pv of plan.indoor.venues.slice(0, PLAN_VENUES_MAX)) {
      const v = catalog.venues.find((c) => c.id === pv.id);
      if (v) add(out, venuePlace(v));
    }
  // The cap counts only places that cost a request.
  return capLookups(out, PLAN_PLACES_MAX);
}

/**
 * The plan without its live-only parts: lessons, and familiarity (worked
 * out from Google review counts, which Google's terms don't let us keep).
 */
export function storablePlan(plan: Plan): Plan {
  const rest = { ...plan };
  delete rest.familiarity;
  delete rest.lessons;
  return rest;
}

/** What the plan response carries (live, never stored with the plan). */
export type PlanFamiliarity = NonNullable<Plan["familiarity"]>;

export function planFamiliarity(
  places: readonly FamiliarPlace[],
  tiers: ReadonlyMap<string, Tier | null>,
  status: FamiliarityStatus,
): PlanFamiliarity {
  return {
    status,
    places: places.map((p) => ({
      ref: p.ref,
      name: p.name,
      town: p.town,
      kind: p.kind,
      tier: tiers.get(p.ref) ?? null,
    })),
    guidance: FAMILIARITY_GUIDANCE,
  };
}

/**
 * The places an issue names that we can look up, and which unit sits
 * under each one's own heading (code prints the name above it): the
 * Wheel Pick's park, the Indoor pick's venue, each outing's park or venue.
 */
export function issuePlaces(
  issue: Issue,
  ctx: {
    catalog: Pick<Catalog, "venues">;
    parks: ReadonlyMap<string, { name: string; city: string }>;
    eventData?: ReadonlyMap<
      string,
      { data: { venue: { name: string; town: string; park?: string } } }
    >;
  },
): { places: FamiliarPlace[]; headings: Map<string, string> } {
  const places: FamiliarPlace[] = [];
  const headings = new Map<string, string>();
  const put = (unit: string, p: FamiliarPlace | null) => {
    if (!p) return;
    add(places, p);
    headings.set(unit, p.ref);
  };
  const wp = issue.wheel_pick.park;
  put("wheel_pick", parkPlace(wp, ctx.parks.get(wp) ?? null));
  if (issue.plan_b?.kind === "venue" && issue.plan_b.venue_id) {
    const v = ctx.catalog.venues.find((c) => c.id === issue.plan_b?.venue_id);
    if (v) put("plan_b", venuePlace(v));
  }
  (issue.weekend ?? []).forEach((w, i) => {
    const unit = `weekend.${i}`;
    const ev = w.event ? ctx.eventData?.get(w.event)?.data : undefined;
    const park = w.park ?? ev?.venue.park ?? null;
    if (park) return put(unit, parkPlace(park, ctx.parks.get(park) ?? null));
    const v =
      (ev ? eventVenue(ev.venue, ctx.catalog) : null) ??
      venueNamed(`${w.place} ${w.name}`, ctx.catalog);
    if (v) put(unit, venuePlace(v));
  });
  return { places: capLookups(places, ISSUE_PLACES_MAX), headings };
}

/** Every place name copy might use besides these (for the nearest-name rule). */
export function otherPlaceNames(
  catalog: Pick<Catalog, "venues">,
  parks: ReadonlyMap<string, { name: string }>,
): string[] {
  const out = new Set<string>();
  for (const p of parks.values()) out.add(p.name);
  for (const v of catalog.venues)
    for (const n of [v.name, v.short_name, bare(v.name)]) out.add(n);
  return [...out].filter((n) => n.trim().length >= 4);
}
