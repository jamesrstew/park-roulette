/**
 * Is this render finished, clean and this spec's, byte for byte? The
 * scheduled run asks after the polish step (scripts/reels/run.sh), and
 * puts the earlier render back if not. Needs no env and writes nothing.
 *
 *   tsx scripts/reels/check-render.mts .reels/<id> scripts/reels/specs/<id>.json
 *
 * Exits 0 when it can go out, else 1 with the reason.
 */
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { isIconName } from "../../src/components/icons/index";
import { renderProblem, type RenderSummary } from "../../src/lib/reels/publish";
import { parseSpec, renderProblems } from "../../src/lib/reels/spec";
import { mustBeInside, RENDERS, SPECS } from "./paths";

function no(why: string): never {
  console.error(`check-render: ${why}`);
  process.exit(1);
}

const [outArg, specArg] = process.argv.slice(2);
if (!outArg || !specArg)
  no("usage: check-render.mts .reels/<id> scripts/reels/specs/<id>.json");
let outDir: string;
let specFile: string;
try {
  outDir = mustBeInside(RENDERS, outArg, "the render folder");
  specFile = mustBeInside(SPECS, specArg, "the spec");
} catch (e) {
  no((e as Error).message);
}
const read = (p: string) => {
  try {
    return readFileSync(p);
  } catch {
    return null;
  }
};
const parsed = parseSpec(
  JSON.parse(read(specFile)?.toString("utf8") ?? "null"),
);
if (!parsed.ok) no(parsed.problems.join("; "));
const spec = parsed.spec;
if (spec.id !== basename(specFile, ".json") || spec.id !== basename(outDir))
  no("the spec's id must match its file and its render folder");
const problems = renderProblems(spec, isIconName);
if (problems.length) no(problems.join("; "));
const raw = read(join(outDir, "render.json"));
const summary = raw
  ? (JSON.parse(raw.toString("utf8")) as RenderSummary)
  : null;
const video = read(join(outDir, "reel.mp4"));
const cover = read(join(outDir, "cover.png"));
const why = renderProblem(
  spec,
  summary,
  outDir,
  video && cover ? { video, cover } : undefined,
);
if (why) no(why);
if (!video || !cover) no("reel.mp4 or cover.png is missing");
console.log(`check-render: ${spec.id} is finished and clean`);
