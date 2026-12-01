import { gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { placesFamiliarityUsage } from "@/db/schema";
import { FamiliarityError } from "@/lib/familiarity";
import { pacific } from "@/lib/news/time";

/**
 * The familiarity budget (places_familiarity_usage), apart from
 * familiarity-data.ts so scripts/park-place-ids.mts --tiers can spend
 * from it too (no server-only import here).
 */

/**
 * Place Details Enterprise requests a Pacific day and a calendar month at
 * most. Google gives 1,000 Enterprise requests a month free, and the park
 * pairings' opening hours (social/places.ts placeHours) share that SKU,
 * so 800 leaves them room. A normal week needs a few dozen (a plan's
 * handful of places, a few full checks). Parks have ids now, so a busy
 * Thursday of checks can pass 40. Google allows about 100 Place Details
 * a day across the app, and the pairing name refresh (20) and opening
 * hours (about 15 a make) share it: 60 + 20 + 15 stays under.
 */
export const FAMILIARITY_PER_DAY = 60;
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
