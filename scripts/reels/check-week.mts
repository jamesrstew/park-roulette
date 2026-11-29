/**
 * Did the weekly run make this week's weekend reel? (scripts/reels/run.sh,
 * after Claude finishes; never on Claude's allowlist.)
 *
 *   tsx scripts/reels/check-week.mts   prints {"id","exists","version"}
 *
 * The id is the one the drafter gives the coming weekend's reel
 * (<Monday>-weekend). Reads DATABASE_URL; writes nothing.
 */
import { comingWeekend, weekOfWeekend } from "../../src/lib/reels/events";
import { getReel } from "../../src/lib/reels/store";

const id = `${weekOfWeekend(comingWeekend(new Date()).from)}-weekend`;
const row = await getReel(id);
console.log(
  JSON.stringify({ id, exists: !!row, version: row?.version ?? null }),
);
process.exit(0);
