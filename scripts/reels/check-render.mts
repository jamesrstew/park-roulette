/**
 * Is this render finished, clean and this spec's, byte for byte? The
 * scheduled run asks after the polish step (scripts/reels/run.sh), and
 * puts the earlier render back if not. Needs no env and writes nothing.
 *
 *   tsx scripts/reels/check-render.mts .reels/<id> scripts/reels/specs/<id>.json [--since <spec before polish>]
 *
 * With --since, the facts from data must be what they were before polish:
 * every item's slug, kind, when, where and asListed, the item numbers, and
 * the sub and week (only the words Claude writes may change).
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

const args = process.argv.slice(2);
const at = args.indexOf("--since");
const sinceFile = at >= 0 ? args[at + 1] : undefined;
if (at >= 0 && !sinceFile) no("--since needs the spec from before polish");
const [outArg, specArg] =
  at >= 0 ? args.filter((_, i) => i !== at && i !== at + 1) : args;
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
if (sinceFile) {
  const before = parseSpec(JSON.parse(readFileSync(sinceFile, "utf8")));
  if (!before.ok) no("the spec from before polish doesn't parse");
  const facts = (s: typeof spec) =>
    JSON.stringify({
      id: s.id,
      kind: s.kind,
      sub: s.sub,
      week: s.week,
      items: s.items
        .map((i) => [
          i.n,
          i.slug,
          i.kind,
          i.when,
          i.where,
          i.asListed,
          i.town,
          i.venue,
          i.eventKind,
          i.days,
          i.rank,
        ])
        .sort((a, b) => Number(a[0]) - Number(b[0])),
    });
  if (facts(before.spec) !== facts(spec))
    no(
      "polish changed facts from data (a slug, time, place, name as listed, the sub or the week)",
    );
}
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
// A list reel goes out over B-roll from its own renderer (render-list.ts),
// whose summary says so; any other render of it is an old one.
if (
  spec.kind === "list" &&
  (summary as { kind?: string } | null)?.kind !== "list"
)
  no("that render isn't a list render (re-render it)");
console.log(`check-render: ${spec.id} is finished and clean`);
