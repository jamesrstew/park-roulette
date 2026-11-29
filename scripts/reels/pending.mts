/**
 * Reels waiting on a fix: not posted yet, with a line James flagged.
 *
 *   pnpm reel:pending [--json]
 *
 * The weekly routine (.claude/commands/reel-week.md) runs this first and
 * rewrites these before making anything new. Reads DATABASE_URL; writes
 * nothing.
 */
import { pendingReels } from "../../src/lib/reels/store";

const rows = await pendingReels();
if (process.argv.includes("--json")) console.log(JSON.stringify(rows, null, 2));
else if (!rows.length) console.log("No reels waiting on a fix.");
else
  for (const r of rows) {
    console.log(`${r.id} v${r.version} (week of ${r.week})`);
    for (const l of r.lines)
      console.log(
        `  #${l.n} ${l.name}: "${l.say.replace(/\n/g, " ")}"\n     James: ${l.note}`,
      );
  }
process.exit(0);
