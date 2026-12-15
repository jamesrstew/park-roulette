/**
 * A pairing reel's place lines (src/lib/reels/pairing-lines.ts), after
 * the Monday run's Claude step wrote them. Needs no env.
 *
 *   tsx scripts/reels/lines.mts scripts/reels/specs/<id>.json
 *     says what's wrong with each line (exit 1 if anything), for Claude
 *     to check its own lines;
 *   tsx scripts/reels/lines.mts scripts/reels/specs/<id>.json --clean --since <draft.json>
 *     the runner, before the render: a spec that changed anything but its
 *     lines goes back to the draft (no lines at all), and a line that
 *     breaks a rule is left off its card, never the reel. Writes the spec
 *     and prints what it dropped and why. Exits 0 unless the files can't
 *     be read.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  cleanLines,
  linesProblems,
  withoutLine,
} from "../../src/lib/reels/pairing-lines";
import { pairingDay } from "../../src/lib/reels/pairing";
import { parseSpec, type ReelSpec } from "../../src/lib/reels/spec";
import { mustBeInside, RENDERS, SPECS } from "./paths";

function no(why: string): never {
  console.error(`reel:lines: ${why}`);
  process.exit(2);
}

const args = process.argv.slice(2);
const clean = args.includes("--clean");
const at = args.indexOf("--since");
const sinceArg = at >= 0 ? args[at + 1] : undefined;
const specArg = args.find(
  (a, i) => !a.startsWith("--") && (at < 0 || i !== at + 1),
);
if (!specArg) no("usage: lines.mts scripts/reels/specs/<id>.json");
if (clean && !sinceArg) no("--clean needs --since <the drafted spec>");

let file: string;
let since: string | undefined;
try {
  file = mustBeInside(SPECS, specArg, "the spec");
  // The draft the runner kept, in the renders folder (.reels/brief): never
  // a file anywhere else.
  if (sinceArg) since = mustBeInside(RENDERS, sinceArg, "the draft");
} catch (e) {
  no((e as Error).message);
}

const read = (f: string): ReelSpec => {
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(f, "utf8"));
  } catch (e) {
    no(`can't read ${f}: ${(e as Error).message}`);
  }
  const p = parseSpec(json);
  if (!p.ok) no(`${f} doesn't parse: ${p.problems.join("; ")}`);
  return p.spec;
};

/** A spec without its place lines (what the draft made). */
const bare = (s: ReelSpec) =>
  JSON.stringify({
    ...s,
    items: s.items.map(withoutLine),
  });

const raw = (() => {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
})();

if (clean) {
  const draft = readFileSync(since!, "utf8");
  const before = read(since!);
  const parsed = raw ? parseSpec(raw) : null;
  if (!parsed?.ok || bare(parsed.spec) !== bare(before)) {
    writeFileSync(file, draft);
    console.log(
      "The spec changed more than its place lines (or doesn't parse): back to the draft, with no lines.",
    );
    process.exit(0);
  }
}

const spec = read(file);
if (spec.kind !== "pairing" || !spec.week) no("not a pairing reel's spec");
const month = Number(pairingDay(spec.week).slice(5, 7));
const lines = spec.items.flatMap((it) =>
  it.aboutLine === undefined
    ? []
    : [{ n: it.n, line: it.aboutLine, google: it.pair?.google }],
);

if (!clean) {
  const out = linesProblems(lines, month);
  for (const it of spec.items)
    if (it.aboutLine !== undefined && !it.pair?.google)
      out.push({ n: it.n, why: "no Google texts to write it from" });
  if (!out.length) {
    console.log(`${lines.length} place line(s), all clean.`);
    process.exit(0);
  }
  for (const p of out) console.log(`pair ${p.n}: ${p.why}`);
  process.exit(1);
}

const { keep, dropped } = cleanLines(
  lines.filter((l) => l.google),
  month,
);
for (const it of spec.items)
  if (it.aboutLine !== undefined && !it.pair?.google)
    dropped.push({ n: it.n, why: "no Google texts to write it from" });
// Only the dropped lines change, on the file as it was written.
const items = (raw!.items as Record<string, unknown>[]).map((i) =>
  typeof i.n === "number" && "aboutLine" in i && !keep.has(i.n)
    ? withoutLine(i)
    : i,
);
writeFileSync(file, `${JSON.stringify({ ...raw, items }, null, 2)}\n`);
// Why each went quotes Claude's words: those go beside the draft, never
// in the run's log (only pair numbers do).
if (dropped.length)
  writeFileSync(
    `${since!.replace(/\.json$/, "")}.lines.txt`,
    dropped.map((d) => `pair ${d.n}: ${d.why}`).join("\n") + "\n",
  );
console.log(
  `${keep.size} place line(s) kept${dropped.length ? `; left off: pair${dropped.length > 1 ? "s" : ""} ${dropped.map((d) => d.n).join(", ")} (reasons beside the draft)` : ""}.`,
);
process.exit(0);
