/**
 * The lines earlier pairing reels wrote, for this week's (the runner's,
 * with the production env; scripts/reels/run.sh pairing_lines):
 *
 *   tsx --conditions react-server scripts/reels/past-lines.mts <id> <out.json>
 *
 * Writes {place: {<place id>: [lines]}, play: {<park slug>: [lines]}} to
 * <out.json> (inside .reels), for Claude to read and reel:lines --past to
 * check. Prints only counts.
 */
import { writeFileSync } from "node:fs";
import { pastPairingLines } from "../../src/lib/reels/store";
import { mustBeInside, RENDERS } from "./paths";

const [id, outArg] = process.argv.slice(2);
if (!id || !/^\d{4}-\d{2}-\d{2}-pairing$/.test(id) || !outArg) {
  console.error("past-lines: usage: past-lines.mts <week>-pairing <out.json>");
  process.exit(1);
}
let out: string;
try {
  out = mustBeInside(RENDERS, outArg, "the earlier lines file");
} catch (e) {
  console.error(`past-lines: ${(e as Error).message}`);
  process.exit(1);
}
const past = await pastPairingLines(id);
writeFileSync(out, `${JSON.stringify(past, null, 2)}\n`);
const n = (r: Record<string, string[]>) =>
  Object.values(r).reduce((a, b) => a + b.length, 0);
console.log(
  `${n(past.place)} earlier place line(s), ${n(past.play)} play line(s)`,
);
process.exit(0);
