/**
 * Has this week's weekend reel (or list reel, and top 5) been made?
 * (scripts/reels/run.sh, before drafting, so a retry never makes or
 * emails one twice, and after publishing; never Claude's.)
 *
 *   tsx scripts/reels/check-week.mts [--kind weekend|list] [--countdown-week YYYY-MM-DD]
 *     prints {"id","exists","version","countdown"}
 *
 * The id is the one the drafter gives the coming weekend's reel
 * (<Monday>-weekend, or <Monday>-list with --kind list), and it only
 * counts if that reel really is of that kind. "countdown" is whether a
 * top 5 already exists for the given week (lib/reels/spec.ts weekCheck).
 * Reads DATABASE_URL; writes nothing.
 */
import { comingWeekend, weekOfWeekend } from "../../src/lib/reels/events";
import { weekCheck } from "../../src/lib/reels/spec";
import { getReel, reelsOfWeek, specOf } from "../../src/lib/reels/store";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const kind = arg("kind") ?? "weekend";
if (kind !== "weekend" && kind !== "list") {
  console.error("check-week: --kind is weekend or list");
  process.exit(1);
}
const week = arg("countdown-week");
if (week !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(week)) {
  console.error("check-week: --countdown-week is YYYY-MM-DD");
  process.exit(1);
}
const monday = weekOfWeekend(comingWeekend(new Date()).from);
const row = await getReel(`${monday}-${kind}`);
console.log(
  JSON.stringify(
    weekCheck({
      week: monday,
      kind,
      row: row ? { kind: specOf(row)?.kind, version: row.version } : null,
      countdownWeek: week
        ? (await reelsOfWeek(week)).map((r) => specOf(r)?.kind)
        : null,
    }),
  ),
);
process.exit(0);
