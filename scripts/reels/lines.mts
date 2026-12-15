/**
 * A pairing reel's place lines (src/lib/reels/pairing-lines.ts), after
 * the Monday run's Claude step wrote them. Needs no env.
 *
 *   tsx scripts/reels/lines.mts scripts/reels/specs/<id>.json [--past <earlier.json>]
 *     says what's wrong with each line (exit 1 if anything), for Claude
 *     to check its own lines (place and play lines);
 *   tsx scripts/reels/lines.mts scripts/reels/specs/<id>.json --clean --since <draft.json> [--past <earlier.json>]
 *     the runner, before the render: a spec that changed anything but its
 *     lines goes back to the draft (no lines at all), and a line that
 *     breaks a rule is left off its card, never the reel. Writes the spec
 *     and prints what it dropped and why. Exits 0 unless the files can't
 *     be read.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  cleanLines,
  type LineIn,
  lineKey,
  lineName,
  linesProblems,
  pastProblems,
  withoutLine,
} from "../../src/lib/reels/pairing-lines";
import { pairingDay, specLines } from "../../src/lib/reels/pairing";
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
const pastAt = args.indexOf("--past");
const specArg = args.find(
  (a, i) =>
    !a.startsWith("--") &&
    (at < 0 || i !== at + 1) &&
    (pastAt < 0 || i !== pastAt + 1),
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

/** A spec without its written lines (what the draft made). */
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
const { lines, orphans } = specLines(spec);

// Earlier reels' lines for the same places and parks (past-lines.mts):
// a line too like one of them drops, so a place that comes back gets
// something new.
const pastFile = (() => {
  const at2 = args.indexOf("--past");
  if (at2 < 0) return undefined;
  try {
    return mustBeInside(RENDERS, args[at2 + 1] ?? "", "the earlier lines");
  } catch (e) {
    no((e as Error).message);
  }
})();
// An unreadable file is no earlier lines (a repeat, never a lost reel).
const pastLines = (() => {
  if (!pastFile) return null;
  try {
    return JSON.parse(readFileSync(pastFile, "utf8")) as {
      place?: Record<string, string[]>;
      play?: Record<string, string[]>;
    };
  } catch {
    console.log("The earlier lines don't read: no repeat check.");
    return null;
  }
})();
const rows = new Map(spec.items.map((it) => [it.n, it.pair]));
const past = (l: LineIn): readonly string[] => {
  const row = rows.get(l.n);
  if (!pastLines || !row) return [];
  return l.slot === "place"
    ? (pastLines.place?.[row.placeId] ?? [])
    : (pastLines.play?.[row.parkSlug] ?? []);
};

if (!clean) {
  const out: { n: number; slot: "place" | "play"; why: string }[] = [
    ...linesProblems(lines, month),
    ...orphans.map((o) => ({ ...o, why: "no facts to write it from" })),
  ];
  for (const l of lines) {
    const old = pastProblems(l.line, past(l));
    if (old) out.push({ n: l.n, slot: l.slot, why: old });
  }
  if (!out.length) {
    console.log(`${lines.length} line(s), all clean.`);
    process.exit(0);
  }
  for (const p of out) console.log(`${lineName(p)}: ${p.why}`);
  process.exit(1);
}

const { keep, dropped } = cleanLines(lines, month, past);
for (const o of orphans)
  dropped.push({ ...o, why: "no facts to write it from" });
// Only the dropped lines change, on the file as it was written.
const items = (raw!.items as Record<string, unknown>[]).map((i) => {
  if (typeof i.n !== "number") return i;
  const out = { ...i };
  if ("aboutLine" in out && !keep.has(lineKey({ n: i.n, slot: "place" })))
    delete out.aboutLine;
  if ("playLine" in out && !keep.has(lineKey({ n: i.n, slot: "play" })))
    delete out.playLine;
  return out;
});
writeFileSync(file, `${JSON.stringify({ ...raw, items }, null, 2)}\n`);
// Why each went quotes Claude's words: those go beside the draft, never
// in the run's log (only which lines do).
if (dropped.length)
  writeFileSync(
    `${since!.replace(/\.json$/, "")}.lines.txt`,
    dropped.map((d) => `${lineName(d)}: ${d.why}`).join("\n") + "\n",
  );
console.log(
  `${keep.size} line(s) kept${dropped.length ? `; left off: ${dropped.map((d) => `${d.slot} ${d.n}`).join(", ")} (reasons beside the draft)` : ""}.`,
);
process.exit(0);
