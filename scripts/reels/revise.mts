/**
 * What James said about a reel's lines, for the rewrite:
 *
 *   pnpm reel:revise <id> [--json]
 *   pnpm reel:revise <id> --write-spec   (also restores the spec file)
 *
 * Loads the published spec and James's per-line feedback from the reels
 * row (DATABASE_URL) and prints each flagged line with his note and the
 * facts it was written from. Writes nothing. The weekly routine
 * (.claude/commands/reel-week.md) then rewrites those lines in
 * scripts/reels/specs/<id>.json, re-renders and re-publishes to the same
 * id (which replaces the files and emails "Updated").
 */
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { flagged } from "../../src/lib/reels/package";
import { REEL_ID } from "../../src/lib/reels/spec";
import { getReel, specOf } from "../../src/lib/reels/store";

const SPECS = join(dirname(fileURLToPath(import.meta.url)), "specs");
const [id] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!id || !REEL_ID.test(id)) {
  console.error("usage: pnpm reel:revise <id> [--json] [--write-spec]");
  process.exit(1);
}
const row = await getReel(id);
const spec = row && specOf(row);
if (!row || !spec) {
  console.error(`No published reel "${id}" (pnpm reel:publish it first).`);
  process.exit(1);
}
// The published spec is the durable copy: the scheduler's clone starts
// from main, so the file may not be on disk. --write-spec puts it back
// (never over a file that's there: that one may hold an edit in progress).
if (process.argv.includes("--write-spec")) {
  const file = join(SPECS, `${id}.json`);
  if (existsSync(file))
    console.error(`(${file} is already here; left as it is)`);
  else {
    writeFileSync(file, JSON.stringify(row.spec, null, 2) + "\n");
    console.error(`(wrote ${file} from the published version)`);
  }
}

const lines = flagged(spec, row.feedback);
const checked = spec.items
  .filter((i) => row.feedback[String(i.n)]?.ok)
  .map((i) => i.n);
const unseen = spec.items
  .filter((i) => !row.feedback[String(i.n)])
  .map((i) => i.n);

if (process.argv.includes("--json")) {
  console.log(
    JSON.stringify(
      {
        id,
        version: row.version,
        status: row.status,
        flagged: lines,
        checked,
        unseen,
      },
      null,
      2,
    ),
  );
} else {
  console.log(`${id} v${row.version} (${row.status})`);
  console.log(
    `Checked by James: ${checked.map((n) => `#${n}`).join(" ") || "none"}`,
  );
  console.log(
    `Not looked at yet: ${unseen.map((n) => `#${n}`).join(" ") || "none"}`,
  );
  if (!lines.length) console.log("\nNo lines flagged. Nothing to rewrite.");
  for (const l of lines) {
    console.log(`\n#${l.n} ${l.name}`);
    if (l.sayKid !== undefined)
      console.log(`  kid line: ${l.sayKid.replace(/\n/g, " / ")}`);
    console.log(`  line:     ${l.say.replace(/\n/g, " / ")}`);
    console.log(`  James:    ${l.note || "(flagged, no note)"}`);
    if (l.facts.length) console.log(`  facts:    ${l.facts.join(" | ")}`);
  }
  console.log(
    `\nRewrite the flagged lines in scripts/reels/specs/${id}.json, then:\n` +
      `  pnpm reel:render scripts/reels/specs/${id}.json\n` +
      `  then publish to the same id with the prod env (.claude/commands/reel-week.md, section 6)`,
  );
}
process.exit(0);
