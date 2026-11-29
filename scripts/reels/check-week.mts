/**
 * Did the weekly run make this week's weekend reel? (scripts/reels/run.sh,
 * after publishing; never Claude's.)
 *
 *   tsx scripts/reels/check-week.mts   prints {"id","exists","version"}
 *
 * The id is the one the drafter gives the coming weekend's reel
 * (<Monday>-weekend), and it only counts if that reel really is a weekend
 * reel. Reads DATABASE_URL; writes nothing.
 */
import { comingWeekend, weekOfWeekend } from "../../src/lib/reels/events";
import { getReel, specOf } from "../../src/lib/reels/store";

const id = `${weekOfWeekend(comingWeekend(new Date()).from)}-weekend`;
const row = await getReel(id);
const exists = !!row && specOf(row)?.kind === "weekend";
console.log(JSON.stringify({ id, exists, version: row?.version ?? null }));
process.exit(0);
