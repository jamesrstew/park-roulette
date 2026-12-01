/**
 * Drafts a reel spec from our data (docs/reels.md, "Data decides,
 * quietly"):
 *
 *   pnpm reel:draft --topic "<topic>" [--source parks|indoor|pairings|events]
 *     [--count 5] [--id <id>] [--week YYYY-MM-DD] [--force]
 *
 * Picks the places (lib/reels/draft.ts): James's favorites
 * (data/reels-favorites.json) lead, then the best fits from
 * data/parks.json + data/park-profiles.json (or data/indoor-places.json),
 * ordered with the familiarity tiers when they can be had (a Places key
 * and the database; otherwise every tier is null and nothing fails).
 * Writes scripts/reels/specs/<id>.json with each item's verified facts and
 * every line empty: the weekly routine writes them
 * (.claude/commands/reel-week.md), and the renderer refuses an empty one.
 * The tiers are only for ordering and are never printed or kept beyond
 * the draft (Google's terms; lib/familiarity.ts).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Tier } from "../../src/lib/familiarity";
import { PROFILES } from "../../src/lib/park-profiles";
import {
  type Candidate,
  draftSpec,
  indoorCandidates,
  type IndoorRow,
  parkCandidates,
  type ParkRow,
  rank,
  readTopic,
  SOURCES,
  type Source,
} from "../../src/lib/reels/draft";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const json = <T,>(p: string): T =>
  JSON.parse(readFileSync(join(ROOT, p), "utf8")) as T;

function fail(msg: string): never {
  console.error(`\nreel:draft: ${msg}`);
  process.exit(1);
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** The Monday on or after today (the week the reel is for). */
function nextMonday(now: Date): string {
  const d = new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()),
  );
  d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7));
  return d.toISOString().slice(0, 10);
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

/** Tiers for ordering only; null for all when they can't be had. */
async function tiers(cands: Candidate[]): Promise<Map<string, Tier | null>> {
  const none = new Map(cands.map((c) => [c.slug, null]));
  if (!process.env.GOOGLE_PLACES_KEY || !process.env.DATABASE_URL) {
    console.info(
      "(familiarity: no Places key or database here; every tier is null)",
    );
    return none;
  }
  try {
    const { familiarityFor } = await import("../../src/lib/familiarity-data");
    const ref = (c: Candidate) => `${c.kind}:${c.slug}`;
    const got = await familiarityFor(
      cands.map((c) => ({
        ref: ref(c),
        name: c.name,
        town: c.town,
        kind: c.kind,
        placeId: c.placeId,
      })),
      new Date(),
    );
    console.info(`(familiarity: ${got.status})`);
    return new Map(cands.map((c) => [c.slug, got.tiers.get(ref(c)) ?? null]));
  } catch (e) {
    console.info(
      `(familiarity unavailable: ${(e as Error).message}; every tier is null)`,
    );
    return none;
  }
}

async function main() {
  const topic = arg("topic");
  if (!topic)
    fail('usage: pnpm reel:draft --topic "<topic>" [--source parks|indoor]');
  const source = (arg("source") ?? "parks") as Source;
  if (!SOURCES.includes(source))
    fail(`--source is one of ${SOURCES.join(", ")}`);
  if (source === "pairings")
    fail(
      "--source pairings isn't built yet (TODO: park + cafe pairs from src/lib/pairing-pages-data.ts). Draft with --source parks and pick the pairs by hand for now.",
    );
  if (source === "events")
    fail(
      "--source events isn't built yet (TODO: this weekend's picks from kid_events and the Thursday plan, src/lib/news/plan.ts, as WeekendEvent in src/lib/reels/draft.ts, with when/where formatted from data). Until then there is no weekend reel: never type a time or place by hand.",
    );

  const count = Number(arg("count") ?? 5);
  // A countdown is always 5; a weekend reel (3 or 4) waits on --source events.
  if (count !== 5)
    fail(`--count must be 5 for a countdown (got "${arg("count")}")`);
  const now = new Date();
  const month = now.getMonth() + 1;
  const week = arg("week") ?? nextMonday(now);
  const id = arg("id") ?? `${week}-${slugify(topic)}`;
  const out = join(HERE, "specs", `${id}.json`);
  if (existsSync(out) && !process.argv.includes("--force"))
    fail(`${out} already exists (--force to replace it)`);

  const favorites = json<Record<string, string[]>>("data/reels-favorites.json");
  const cands =
    source === "indoor"
      ? indoorCandidates(json<IndoorRow[]>("data/indoor-places.json"))
      : parkCandidates(json<ParkRow[]>("data/parks.json"), PROFILES, month);
  const o = { topic: readTopic(topic), favorites: favorites[source] ?? [] };
  // Tiers only break ties, so at most 20 lookups a draft: the best fits
  // past the favorites (who lead anyway). The rest stay unknown.
  const t = await tiers(
    rank(cands, { ...o, count: 20 + o.favorites.length }).filter(
      (c) => !o.favorites.includes(c.slug),
    ),
  );
  const picks = rank(cands, { ...o, tiers: t, count });
  if (picks.length < count)
    fail(
      `only ${picks.length} places fit "${topic}" (${picks.map((p) => p.name).join(", ") || "none"}). Try a broader topic or another source.`,
    );

  const spec = draftSpec({ id, week, topic, source, kind: "countdown", picks });
  writeFileSync(out, JSON.stringify(spec, null, 2) + "\n");

  const backlog = json<{ topic: string; hook?: string }[]>(
    "data/reels-backlog.json",
  );
  const idea = backlog.find(
    (b) => b.topic.toLowerCase() === topic.toLowerCase(),
  )?.hook;
  console.log(`Drafted ${out}\n`);
  for (const p of picks)
    console.log(
      `#${picks.indexOf(p) + 1} ${p.name} (${p.icon})\n   - ${p.facts.join("\n   - ")}`,
    );
  console.log(
    `\nNext: write title, sub, hook, end, caption, songMood, songIdeas and every "say"` +
      (idea ? ` (hook idea: "${idea}")` : "") +
      `, then pnpm reel:render ${out}`,
  );
}

await main();
