/**
 * Drafts a reel spec from our data (docs/reels.md, "Data decides,
 * quietly"):
 *
 *   pnpm reel:draft --topic "<topic>" [--source parks|indoor|pairings]
 *     [--count 5] [--id <id>] [--week YYYY-MM-DD] [--force]
 *   pnpm reel:draft --source events [--count 3|4] [--weekend YYYY-MM-DD]
 *     [--events-file <rows.json>] [--id <id>] [--force]
 *   pnpm reel:draft --source events --kind list [--weekend YYYY-MM-DD]
 *     [--events-file <rows.json>] [--now <ISO time>] [--id <id>] [--force]
 *   pnpm reel:draft --kind pairing [--week YYYY-MM-DD]
 *     [--carousel-file <post.json>] [--now <ISO time>] [--force]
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
 *
 * --source events drafts the weekend reel (kind "weekend"): 3 or 4 of the
 * coming weekend's kids' events (the Friday on or after today, or
 * --weekend <Friday>), picked by lib/reels/events.ts from the stored
 * events (DATABASE_URL, read-only; the weekly run passes the production
 * env through its wrapper) or, for a test, a JSON array of kid_events
 * rows (--events-file). Each card's when and where come from the data,
 * never from a writer, and the end card points to Thursday's email.
 *
 * --kind list drafts the list reel ("This weekend with kids",
 * docs/reels.md "The list reel"): 6 to 15 of the weekend's events, fitted
 * to pages in Chrome with the reel's own fonts (list.html), and every
 * word made from data (lib/reels/list.ts): the spec it writes is
 * finished and renders with no edits. --now stands in for the clock (a
 * test, or a past weekend's rows).
 *
 * --kind pairing drafts the pairing reel (docs/reels.md, "The pairing
 * reel") from this week's park pairings carousel, which the server made
 * that morning (DATABASE_URL, read-only) or, for a test or a sample, a
 * social_posts row as JSON (--carousel-file: id, kind, status,
 * createdAt, spec). Every word is the carousel's (lib/reels/pairing.ts):
 * the spec it writes is finished and renders with no edits. No queued
 * carousel this week (an Unpack week, a holiday Unpack, no 3 good pairs,
 * or not made yet) is exit 3: no reel, and nothing is wrong.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Tier } from "../../src/lib/familiarity";
import type { EventRow } from "../../src/lib/events/model";
import { PROFILES } from "../../src/lib/park-profiles";
import { monthOf } from "../../src/lib/season";
import {
  comingWeekend,
  weekendPicks,
  weekendLabel,
  weekOfWeekend,
} from "../../src/lib/reels/events";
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
import { isIconName } from "../../src/components/icons/index";
import { draftList, listPicks } from "../../src/lib/reels/list";
import { LIST, listSeconds } from "../../src/lib/reels/list-format";
import {
  LIMITS,
  parseSpec,
  REEL_ID,
  renderProblems,
} from "../../src/lib/reels/spec";
import { mashupParity } from "../../src/lib/social/mashup";
import { pairingSource, pairingSpec } from "../../src/lib/reels/pairing";
import { chromeMeasure } from "./list-chrome";
import { mustBeInside } from "./paths";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const json = <T,>(p: string): T =>
  JSON.parse(readFileSync(join(ROOT, p), "utf8")) as T;

/**
 * The exit code for "not enough of the weekend's events for a reel": the
 * one failure the scheduled run (run.sh) turns into a .skip. Any other
 * failure fails the run.
 */
const NOT_ENOUGH_EVENTS = 3;

function fail(msg: string, code = 1): never {
  console.error(`\nreel:draft: ${msg}`);
  process.exit(code);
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

/** Stored events: a test file of kid_events rows, or the database. */
async function eventRows(): Promise<EventRow[]> {
  const file = arg("events-file");
  if (file) {
    let path: string;
    try {
      path = mustBeInside(ROOT, file, "--events-file");
    } catch (e) {
      fail((e as Error).message);
    }
    const raw = JSON.parse(readFileSync(path, "utf8")) as Record<
      string,
      unknown
    >[];
    const date = (v: unknown) => (v ? new Date(String(v)) : null);
    return raw.map((r) => ({
      id: Number(r.id),
      slug: String(r.slug),
      kind: r.kind as EventRow["kind"],
      data: r.data as EventRow["data"],
      status: r.status as EventRow["status"],
      confirm: r.confirm as EventRow["confirm"],
      lastSeenAt: date(r.last_seen_at ?? r.lastSeenAt),
      factsChangedAt:
        date(r.facts_changed_at ?? r.factsChangedAt) ?? new Date(),
      stateChangedAt: date(r.state_changed_at ?? r.stateChangedAt),
    }));
  }
  if (!process.env.DATABASE_URL)
    fail(
      "--source events reads the stored events: run it with the prod env (.claude/commands/reel-week.md) or pass --events-file <rows.json>.",
    );
  const { storedEvents } = await import("../../src/lib/reels/events-data");
  return storedEvents();
}

const plusDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** The clock: now, or --now for a test or a past weekend's rows. */
function clockNow(): Date {
  const at = arg("now");
  if (at === undefined) return new Date();
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) fail(`--now isn't a time (got "${at}")`);
  return d;
}

/** The weekend asked for (--weekend <Friday>), or the coming one. */
function weekendArg(now: Date): { from: string; to: string } {
  const fri = arg("weekend");
  if (fri !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(fri))
    fail("--weekend is the Friday, YYYY-MM-DD");
  const weekend = fri
    ? { from: fri, to: plusDays(fri, 2) }
    : comingWeekend(now);
  if (new Date(`${weekend.from}T12:00:00Z`).getUTCDay() !== 5)
    fail(`--weekend ${weekend.from} isn't a Friday`);
  return weekend;
}

async function draftListReel() {
  const now = clockNow();
  const weekend = weekendArg(now);
  const week = weekOfWeekend(weekend.from);
  const id = arg("id") ?? `${week}-list`;
  if (!REEL_ID.test(id))
    fail(`--id is lowercase letters, digits and dashes (got "${id}")`);
  const out = join(HERE, "specs", `${id}.json`);
  if (existsSync(out) && !process.argv.includes("--force"))
    fail(`${out} already exists (--force to replace it)`);

  const parks = json<ParkRow[]>("data/parks.json");
  const { events, pool, left } = listPicks(await eventRows(), {
    now,
    weekend,
    parkNames: new Map(parks.map((p) => [p.slug, p.name])),
  });
  for (const why of left) console.log(`Left out ${why}`);
  const thin = (n: number) =>
    fail(
      `only ${n} of the weekend's events (${weekend.from} to ${weekend.to}) can go in a list reel (${pool} in the newsletter's pool; it needs ${LIST.minEvents}). No reel this week.`,
      NOT_ENOUGH_EVENTS,
    );
  if (events.length < LIST.minEvents) thin(events.length);
  let measure;
  try {
    measure = await chromeMeasure(events);
  } catch (e) {
    fail(`couldn't measure in Chrome: ${(e as Error).message}`);
  }
  const r = draftList({ id, weekend, events, measure });
  if (!r) return thin(LIST.minEvents - 1);
  for (const d of r.dropped) console.log(`Left out ${d.slug}: ${d.why}`);
  const parsed = parseSpec(r.spec);
  if (!parsed.ok) fail(`the draft isn't a spec: ${parsed.problems.join("; ")}`);
  const problems = renderProblems(parsed.spec, isIconName);
  if (problems.length)
    fail(`the draft isn't finished:\n  ${problems.join("\n  ")}`);
  writeFileSync(out, JSON.stringify(r.spec, null, 2) + "\n");
  // For the scheduled runner: which spec this made.
  console.log(`SPEC_ID=${id}`);
  const pages = parsed.spec.pages ?? [];
  const sizes = pages.map((p) => p.items.length);
  console.log(
    `Drafted ${out}\n(${weekend.from} to ${weekend.to}: ${r.spec.items.length} of ${pool} weekend events, ${pages.length} pages of ${sizes.join(" + ")}, ${listSeconds(sizes)} s)\n`,
  );
  console.log(
    `Hook: ${parsed.spec.hook.replace("\n", " ")} / ${parsed.spec.teaser}\n`,
  );
  for (const p of pages) {
    console.log(p.day);
    for (const n of p.items) {
      const it = parsed.spec.items.find((i) => i.n === n)!;
      console.log(
        `  ${n}. ${it.name} (${it.icon}, rank ${it.rank})  [${(it.meta ?? "").replace("\n", " / ")}]` +
          (it.name !== it.asListed ? `\n     listed as: ${it.asListed}` : ""),
      );
    }
  }
  console.log(`\nNext: pnpm reel:render ${out}`);
  process.exit(0);
}

/**
 * Season draws (/admin), read from the database when there is one;
 * --season-draws turns them on for a run without it. Off otherwise.
 */
async function seasonDrawsOn(): Promise<boolean> {
  if (process.argv.includes("--season-draws")) return true;
  if (!process.env.DATABASE_URL) return false;
  const { getSeasonDrawsOn } = await import("../../src/lib/social/settings");
  return getSeasonDrawsOn();
}

/** This week's carousel: a test file (a social_posts row), or the database. */
async function carouselRow(week: string) {
  const file = arg("carousel-file");
  if (file) {
    let path: string;
    try {
      path = mustBeInside(ROOT, file, "--carousel-file");
    } catch (e) {
      fail((e as Error).message);
    }
    const r = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    return {
      id: Number(r.id),
      kind: String(r.kind),
      status: String(r.status),
      createdAt: new Date(String(r.createdAt ?? r.created_at)),
      spec: r.spec,
    };
  }
  if (!process.env.DATABASE_URL)
    fail(
      "--kind pairing reads this week's carousel: run it with the prod env or pass --carousel-file <post.json>.",
    );
  const { pairingCarousel } = await import("../../src/lib/reels/store");
  return pairingCarousel(week);
}

async function draftPairingReel() {
  const now = clockNow();
  const w = arg("week");
  if (w !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(w))
    fail("--week is the Monday, YYYY-MM-DD");
  const week = w ?? weekOfWeekend(comingWeekend(now).from);
  const id = `${week}-pairing`;
  if (!REEL_ID.test(id)) fail(`not a reel id: "${id}"`);
  const out = join(HERE, "specs", `${id}.json`);
  if (existsSync(out) && !process.argv.includes("--force"))
    fail(`${out} already exists (--force to replace it)`);
  if (!mashupParity(week))
    fail(
      `the week of ${week} is an Unpack week: no park pairings, no pairing reel.`,
      NOT_ENOUGH_EVENTS,
    );
  const row = await carouselRow(week);
  if (!row || row.status !== "queued")
    fail(
      row
        ? `this week's park pairings carousel (post ${row.id}) is ${row.status}: no pairing reel this week.`
        : `there's no park pairings carousel for the week of ${week} yet (the server makes it Monday morning): no pairing reel now.`,
      NOT_ENOUGH_EVENTS,
    );
  const src = pairingSource(row);
  if (!src)
    fail(
      `post ${row.id} isn't a park pairings carousel with 3 to 5 pairs: no pairing reel this week.`,
      NOT_ENOUGH_EVENTS,
    );
  const spec = pairingSpec({ week, ...src });
  const parsed = parseSpec(spec);
  if (!parsed.ok) fail(`the draft isn't a spec: ${parsed.problems.join("; ")}`);
  const problems = renderProblems(parsed.spec, isIconName);
  if (problems.length)
    fail(`the draft isn't finished:\n  ${problems.join("\n  ")}`);
  writeFileSync(out, JSON.stringify(spec, null, 2) + "\n");
  // For the scheduled runner: which spec this made.
  console.log(`SPEC_ID=${id}`);
  console.log(
    `Drafted ${out}\n(from carousel post ${row.id}: ${spec.pairing!.theme}, ${spec.items.length} pairs)\n`,
  );
  console.log(`Hook: ${spec.hook.replace(/\n/g, " / ")}\n`);
  for (const i of spec.items)
    console.log(
      `  ${i.n}. ${i.pair!.place} + ${i.pair!.park}, ${i.pair!.town} (${i.pair!.apart})\n     ${i.pair!.label}: ${i.pair!.trait}`,
    );
  console.log(`\nNext: pnpm reel:render ${out}`);
  process.exit(0);
}

async function draftWeekend(source: Source) {
  const count = Number(arg("count") ?? 4);
  if (count !== 3 && count !== 4)
    fail(`--count is 3 or 4 for a weekend reel (got "${arg("count")}")`);
  const now = clockNow();
  const fri = arg("weekend");
  if (fri !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(fri))
    fail("--weekend is the Friday, YYYY-MM-DD");
  const weekend = fri
    ? { from: fri, to: plusDays(fri, 2) }
    : comingWeekend(now);
  if (new Date(`${weekend.from}T12:00:00Z`).getUTCDay() !== 5)
    fail(`--weekend ${weekend.from} isn't a Friday`);
  const week = weekOfWeekend(weekend.from);
  const id = arg("id") ?? `${week}-weekend`;
  if (!REEL_ID.test(id))
    fail(`--id is lowercase letters, digits and dashes (got "${id}")`);
  const out = join(HERE, "specs", `${id}.json`);
  if (existsSync(out) && !process.argv.includes("--force"))
    fail(`${out} already exists (--force to replace it)`);

  const parks = json<ParkRow[]>("data/parks.json");
  const { picks, pool, left } = weekendPicks(await eventRows(), {
    now,
    weekend,
    count,
    parkNames: new Map(parks.map((p) => [p.slug, p.name])),
  });
  for (const why of left) console.log(`Left out ${why}`);
  if (picks.length < 3)
    fail(
      `only ${picks.length} of the weekend's events (${weekend.from} to ${weekend.to}) can go in a reel (${pool} in the newsletter's pool). No weekend reel this week: say so in the report, and never make one by hand.`,
      NOT_ENOUGH_EVENTS,
    );
  const spec = draftSpec({
    id,
    week,
    topic: "weekend",
    source,
    kind: "weekend",
    sub: weekendLabel(weekend),
    picks,
  });
  writeFileSync(out, JSON.stringify(spec, null, 2) + "\n");
  // For the scheduled runner: which spec this made.
  console.log(`SPEC_ID=${id}`);
  console.log(
    `Drafted ${out}\n(${weekend.from} to ${weekend.to}: ${picks.length} of ${pool} weekend events)\n`,
  );
  for (const [i, p] of picks.entries())
    console.log(
      `${i + 1}. ${p.name} (${p.icon})  [${p.when} · ${p.where}]` +
        (p.name !== p.asListed ? `\n   listed as: ${p.asListed}` : "") +
        `\n   - ${p.facts.join("\n   - ")}`,
    );
  console.log(
    `\nNext: write title, hook, end (a send), songMood, songIdeas and every "say"; add the hook above the caption's event list and the question and hashtags below it (when, where, the sub and the caption's list lines come from data: leave them). ` +
      `A name over ${LIMITS.nameChars} characters must be cut, keeping only its listed words. Then pnpm reel:render ${out}`,
  );
  process.exit(0);
}

async function main() {
  const source = (arg("source") ?? "parks") as Source;
  if (!SOURCES.includes(source))
    fail(`--source is one of ${SOURCES.join(", ")}`);
  const kind = arg("kind");
  if (kind !== undefined && kind !== "list" && kind !== "pairing")
    fail(`--kind is "list" or "pairing" (or leave it off) (got "${kind}")`);
  if (kind === "pairing") return draftPairingReel();
  if (kind === "list") {
    if (source !== "events") fail("--kind list drafts from --source events");
    return draftListReel();
  }
  if (source === "events") return draftWeekend(source);
  const topic = arg("topic");
  if (!topic)
    fail('usage: pnpm reel:draft --topic "<topic>" [--source parks|indoor]');
  if (source === "pairings")
    fail(
      "--source pairings isn't built yet (TODO: park + cafe pairs from src/lib/pairing-pages-data.ts). Draft with --source parks and pick the pairs by hand for now.",
    );

  const count = Number(arg("count") ?? 5);
  // A countdown is always 5 (a weekend reel is --source events).
  if (count !== 5)
    fail(`--count must be 5 for a countdown (got "${arg("count")}")`);
  const now = new Date();
  const week = arg("week") ?? nextMonday(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week))
    fail(`--week is the Monday, YYYY-MM-DD (got "${week}")`);
  // The month it airs, never the machine's clock. A countdown isn't
  // about a weekend and goes up the week of its Monday, so the Monday's
  // month stands for it (a week that crosses a month keeps the Monday's).
  const month = monthOf(week);
  const id = arg("id") ?? `${week}-${slugify(topic)}`;
  if (!REEL_ID.test(id))
    fail(`--id is lowercase letters, digits and dashes (got "${id}")`);
  const out = join(HERE, "specs", `${id}.json`);
  if (existsSync(out) && !process.argv.includes("--force"))
    fail(`${out} already exists (--force to replace it)`);

  const favorites = json<Record<string, string[]>>("data/reels-favorites.json");
  const cands =
    source === "indoor"
      ? indoorCandidates(json<IndoorRow[]>("data/indoor-places.json"))
      : parkCandidates(
          json<ParkRow[]>("data/parks.json"),
          PROFILES,
          month,
          (await seasonDrawsOn()) ? [month] : undefined,
        );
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
  // For the scheduled runner: which spec this made.
  console.log(`SPEC_ID=${id}`);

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
