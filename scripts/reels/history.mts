/**
 * The reels we've made, newest first, from the database (the durable
 * record: the scheduler's clone starts from main every run, so the spec
 * files of past weeks may not be on disk):
 *
 *   pnpm reel:history [--limit 12] [--json]
 *
 * Each reel's week, kind, topic and source (for the cadence rules in
 * .claude/commands/reel-week.md) and, once posted and read, its Instagram
 * numbers (saves and shares say what people kept and sent). Reads
 * DATABASE_URL; writes nothing.
 */
import { shownNumbers } from "../../src/lib/reels/insights";
import { latestInsights, listReels, specOf } from "../../src/lib/reels/store";

const args = process.argv.slice(2);
const at = args.indexOf("--limit");
const limit = at >= 0 ? Number(args[at + 1]) || 12 : 12;

const rows = await listReels(limit);
const stats = await latestInsights(rows.map((r) => r.id));
const out = rows.map((r) => {
  const spec = specOf(r);
  const s = stats.get(r.id) ?? null;
  return {
    id: r.id,
    week: r.week,
    kind: spec?.kind ?? null,
    topic: r.topic,
    source: spec?.source ?? null,
    status: r.status,
    title: spec ? spec.title.replace(/\*/g, "").replace(/\n/g, " ") : null,
    numbers: s?.metrics ?? null,
    numbersAsOf: s ? s.fetchedAt.toISOString().slice(0, 10) : null,
  };
});

if (args.includes("--json")) console.log(JSON.stringify(out, null, 2));
else if (!out.length) console.log("No reels yet.");
else
  for (const r of out)
    console.log(
      `${r.week} ${r.kind ?? "?"} ${r.id} (topic: ${r.topic}, source: ${r.source ?? "?"}, ${r.status})\n  ` +
        (r.numbers
          ? `${shownNumbers(r.numbers)
              .map((n) => `${n.label} ${n.value}`)
              .join(" · ")} (as of ${r.numbersAsOf})`
          : r.status === "posted"
            ? "no numbers yet (not matched on Instagram, or not read yet)"
            : "not posted"),
    );
process.exit(0);
