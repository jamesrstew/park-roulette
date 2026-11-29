import "server-only";
import { and, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { parks, visits } from "@/db/schema";
import {
  type FamiliarityStatus,
  type FamiliarPlace,
  familiarityLookup,
  type Tier,
  tiersFor,
} from "@/lib/familiarity";
import { familiarityBudget } from "@/lib/familiarity-budget";

export {
  FAMILIARITY_PER_DAY,
  FAMILIARITY_PER_MONTH,
  familiarityBudget,
} from "@/lib/familiarity-budget";

/**
 * The server half of place familiarity (lib/familiarity.ts): the budget
 * and our own stamps. Nothing here stores a review count or a tier; the
 * only thing written is how many requests were made
 * (places_familiarity_usage, its own table so older code that writes
 * places_usage never sees it).
 */

/** Families with a stamp at each park in the last year (ours; may fail: empty). */
export async function familiesByPark(
  slugs: readonly string[],
  now: Date,
): Promise<Map<string, number>> {
  if (!slugs.length) return new Map();
  try {
    const since = new Date(now.getTime() - 365 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const rows = await db
      .select({
        slug: parks.slug,
        n: sql<number>`count(distinct ${visits.crewId})::int`,
      })
      .from(visits)
      .innerJoin(parks, sql`${parks.id} = ${visits.parkId}`)
      .where(and(inArray(parks.slug, [...slugs]), gte(visits.visitedOn, since)))
      .groupBy(parks.slug);
    return new Map(rows.map((r) => [r.slug, r.n]));
  } catch (e) {
    console.error("[familiarity] stamps failed", (e as Error)?.message);
    return new Map();
  }
}

export type Familiarity = {
  tiers: Map<string, Tier | null>;
  status: FamiliarityStatus;
};

/**
 * Tiers for these places, now: our stamps, then one counted Place Details
 * read per place id (each read once). Never throws: anything that goes
 * wrong is a null tier and a status saying why. Keep the result only for
 * this request.
 */
export async function familiarityFor(
  places: readonly FamiliarPlace[],
  now: Date,
  opts: { fetchImpl?: typeof fetch; key?: string | undefined } = {},
): Promise<Familiarity> {
  try {
    const slugs = places
      .filter((p) => p.kind === "park" && p.placeId)
      .map((p) => p.ref.replace(/^park:/, ""));
    const fam = await familiesByPark(slugs, now);
    const withFamilies = places.map((p) =>
      p.kind === "park"
        ? { ...p, families: fam.get(p.ref.replace(/^park:/, "")) ?? 0 }
        : p,
    );
    const lookup = familiarityLookup({
      key: "key" in opts ? opts.key : process.env.GOOGLE_PLACES_KEY,
      fetchImpl: opts.fetchImpl,
      spend: familiarityBudget(now),
      // Never holds up a plan: nothing runs past 10 s (about 150 ms
      // each, normally); one in flight then is aborted.
      deadline: Date.now() + 10_000,
    });
    const tiers = await tiersFor(withFamilies, lookup);
    return { tiers, status: lookup.status() };
  } catch (e) {
    console.error("[familiarity] failed", (e as Error)?.message);
    return {
      tiers: new Map(places.map((p) => [p.ref, null])),
      status: "api_error",
    };
  }
}
