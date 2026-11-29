import "server-only";
import { and, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { parks, placesFamiliarityUsage, visits } from "@/db/schema";
import {
  FamiliarityError,
  type FamiliarityStatus,
  type FamiliarPlace,
  familiarityLookup,
  type Tier,
  tiersFor,
} from "@/lib/familiarity";
import { pacific } from "@/lib/news/time";

/**
 * The server half of place familiarity (lib/familiarity.ts): the budget
 * and our own stamps. Nothing here stores a review count or a tier; the
 * only thing written is how many requests were made
 * (places_familiarity_usage, its own table so older code that writes
 * places_usage never sees it).
 */

/**
 * Place Details Enterprise requests a Pacific day and a calendar month at
 * most. Google gives 1,000 Enterprise requests a month free, and the park
 * pairings' opening hours (social/places.ts placeHours) share that SKU,
 * so 800 leaves them room. A normal week needs a few dozen (a plan's
 * handful of places, a few full checks).
 */
export const FAMILIARITY_PER_DAY = 40;
export const FAMILIARITY_PER_MONTH = 800;

/**
 * One request from the day's and the month's caps (counted atomically per
 * day; the month is checked first, so runs at once can overshoot it by a
 * request or two at most). Spent, or the table can't be reached (say, its
 * migration hasn't run yet): a fatal FamiliarityError, so the lookup
 * stops and every tier left is null.
 */
export function familiarityBudget(
  now: Date,
  caps: { day: number; month: number } = {
    day: FAMILIARITY_PER_DAY,
    month: FAMILIARITY_PER_MONTH,
  },
) {
  const day = pacific(now).date;
  const monthStart = `${day.slice(0, 7)}-01`;
  const t = placesFamiliarityUsage;
  return async () => {
    try {
      const [m] = await db
        .select({ n: sql<number>`coalesce(sum(${t.requests}), 0)::int` })
        .from(t)
        .where(gte(t.day, monthStart));
      if ((m?.n ?? 0) >= caps.month)
        throw new FamiliarityError("Month spent", true, "budget");
      const got = await db
        .insert(t)
        .values({ day, requests: 1 })
        .onConflictDoUpdate({
          target: t.day,
          set: { requests: sql`${t.requests} + 1` },
          setWhere: sql`${t.requests} < ${caps.day}`,
        })
        .returning({ n: t.requests });
      if (!got.length) throw new FamiliarityError("Day spent", true, "budget");
    } catch (e) {
      if (e instanceof FamiliarityError) throw e;
      console.error("[familiarity] budget failed", (e as Error)?.message);
      throw new FamiliarityError("Budget unavailable", true, "budget");
    }
  };
}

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
