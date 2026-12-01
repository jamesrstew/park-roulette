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
import {
  FAMILIARITY_PER_DAY,
  FAMILIARITY_PER_MONTH,
  familiarityBudget,
} from "@/lib/familiarity-budget";
import { type Alert, alertLater } from "@/lib/alerts";
import { pacific } from "@/lib/news/time";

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
 * this request. A spent budget tells James (budgetAlert): plans, checks
 * and drafts quietly go without tiers until it's back.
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
    const budget = familiarityBudget(now);
    let spent = "";
    const lookup = familiarityLookup({
      key: "key" in opts ? opts.key : process.env.GOOGLE_PLACES_KEY,
      fetchImpl: opts.fetchImpl,
      spend: () =>
        budget().catch((e: unknown) => {
          spent = (e as Error).message;
          throw e;
        }),
      // Never holds up a plan: nothing runs past 10 s (about 150 ms
      // each, normally); one in flight then is aborted.
      deadline: Date.now() + 10_000,
    });
    const tiers = await tiersFor(withFamilies, lookup);
    const status = lookup.status();
    if (status === "budget") alertLater(budgetAlert(spent, now));
    return { tiers, status };
  } catch (e) {
    console.error("[familiarity] failed", (e as Error)?.message);
    return {
      tiers: new Map(places.map((p) => [p.ref, null])),
      status: "api_error",
    };
  }
}

const UNTIL =
  "Plans, checks and drafts go without staple tiers until then (the writers use neutral words).";

/**
 * One email per reason: a spent day once that day, a spent month once
 * that month, a budget that can't be read once a day (that one is a
 * real problem).
 */
export function budgetAlert(reason: string, now: Date): Alert {
  const day = pacific(now).date;
  if (reason === "Day spent")
    return {
      key: `familiarity:budget:day:${day}`,
      subject: "Familiarity lookups paused for today",
      text: `Used today's ${FAMILIARITY_PER_DAY} place-familiarity lookups; they're back at midnight Pacific. ${UNTIL}`,
      everyMinutes: 24 * 60,
    };
  if (reason === "Month spent")
    return {
      key: `familiarity:budget:month:${day.slice(0, 7)}`,
      subject: "Familiarity lookups paused for the month",
      text: `Used this month's ${FAMILIARITY_PER_MONTH} place-familiarity lookups; they're back on the 1st. ${UNTIL}`,
      // The window, not the key, throttles: a month's, so one email.
      everyMinutes: 31 * 24 * 60,
    };
  return {
    key: `familiarity:budget:unavailable:${day}`,
    subject: "Familiarity lookups: the usage table can't be read",
    text: `Couldn't read places_familiarity_usage (${reason || "budget"}), so no place-familiarity lookups ran. Check the database and that its migration has run. ${UNTIL}`,
    everyMinutes: 24 * 60,
  };
}
