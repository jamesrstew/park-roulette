/**
 * Has this week's weekend reel (and top 5) been made? (scripts/reels/run.sh,
 * before drafting, so a retry never makes or emails one twice, and after
 * publishing; never Claude's.)
 *
 *   tsx scripts/reels/check-week.mts [--countdown-week YYYY-MM-DD]
 *     prints {"id","exists","version","countdown"}
 *
 * The id is the one the drafter gives the coming weekend's reel
 * (<Monday>-weekend), and it only counts if that reel really is a weekend
 * reel. "countdown" is whether a top 5 already exists for the given week.
 * Reads DATABASE_URL; writes nothing.
 */
import { comingWeekend, weekOfWeekend } from "../../src/lib/reels/events";
import { getReel, reelsOfWeek, specOf } from "../../src/lib/reels/store";

const id = `${weekOfWeekend(comingWeekend(new Date()).from)}-weekend`;
const row = await getReel(id);
const exists = !!row && specOf(row)?.kind === "weekend";
const i = process.argv.indexOf("--countdown-week");
const week = i >= 0 ? process.argv[i + 1] : undefined;
if (week !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(week)) {
  console.error("check-week: --countdown-week is YYYY-MM-DD");
  process.exit(1);
}
const countdown = week
  ? (await reelsOfWeek(week)).some((r) => {
      // A spec that doesn't parse isn't a top 5.
      const kind = specOf(r)?.kind;
      return kind !== undefined && kind !== "weekend";
    })
  : false;
console.log(
  JSON.stringify({ id, exists, version: row?.version ?? null, countdown }),
);
process.exit(0);
