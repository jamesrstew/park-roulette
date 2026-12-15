/**
 * Has this week's weekend reel (or list reel, and top 5) been made?
 * (scripts/reels/run.sh, before drafting, so a retry never makes one
 * twice, and after publishing; never Claude's.)
 *
 *   tsx scripts/reels/check-week.mts [--kind weekend|list] [--countdown-week YYYY-MM-DD]
 *     prints {"id","exists","version","countdown"}
 *   tsx scripts/reels/check-week.mts --kind list|pairing [--spec scripts/reels/specs/<id>.json]
 *     adds the week's reel post (lib/reels/autopost.ts): "post" (its
 *     status, or null), "hasReel" (false for a thin week's skip) and,
 *     with --spec, "same" (the queued post is that spec, byte for byte);
 *     with --kind pairing, "carousel" too: the week's park pairings
 *     carousel's status (null: none), the pairing reel's source
 *
 * The id is the one the drafter gives the coming weekend's reel
 * (<Monday>-weekend, or <Monday>-list with --kind list), and it only
 * counts if that reel really is of that kind. "countdown" is whether a
 * top 5 already exists for the given week (lib/reels/spec.ts weekCheck).
 * Reads DATABASE_URL; writes nothing.
 */
import { readFileSync } from "node:fs";
import { hasReel } from "../../src/lib/reels/autopost";
import { comingWeekend, weekOfWeekend } from "../../src/lib/reels/events";
import { specHash } from "../../src/lib/reels/publish";
import { parseSpec, type ReelSpec, weekCheck } from "../../src/lib/reels/spec";
import {
  getReel,
  pairingCarousel,
  reelPost,
  reelsOfWeek,
  specOf,
} from "../../src/lib/reels/store";
import { withoutLine } from "../../src/lib/reels/pairing-lines";
import { mustBeInside, SPECS } from "./paths";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const kind = arg("kind") ?? "weekend";
if (kind !== "weekend" && kind !== "list" && kind !== "pairing") {
  console.error("check-week: --kind is weekend, list or pairing");
  process.exit(1);
}
const week = arg("countdown-week");
if (week !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(week)) {
  console.error("check-week: --countdown-week is YYYY-MM-DD");
  process.exit(1);
}
const specArg = arg("spec");
if (specArg !== undefined && kind === "weekend") {
  console.error("check-week: --spec goes with --kind list or pairing");
  process.exit(1);
}
const monday = weekOfWeekend(comingWeekend(new Date()).from);
const row = await getReel(`${monday}-${kind}`);
const out: Record<string, unknown> = weekCheck({
  week: monday,
  kind,
  row: row ? { kind: specOf(row)?.kind, version: row.version } : null,
  countdownWeek: week
    ? (await reelsOfWeek(week)).map((r) => specOf(r)?.kind)
    : null,
});
if (kind === "pairing") {
  const carousel = await pairingCarousel(monday);
  out.carousel = carousel?.status ?? null;
}
if (kind === "list" || kind === "pairing") {
  const post = await reelPost(monday, kind);
  out.post = post?.status ?? null;
  out.hasReel = !!post && hasReel(post.body);
  if (specArg !== undefined) {
    let file: string;
    try {
      file = mustBeInside(SPECS, specArg, "the spec");
    } catch (e) {
      console.error(`check-week: ${(e as Error).message}`);
      process.exit(1);
    }
    const parsed = parseSpec(JSON.parse(readFileSync(file, "utf8")));
    if (!parsed.ok) {
      console.error(`check-week: ${parsed.problems.join("; ")}`);
      process.exit(1);
    }
    // A pairing reel's place lines are Claude's, written after the draft:
    // a queued reel with the same draft is the same, whatever its lines.
    const bare = (s: ReelSpec) =>
      JSON.stringify({
        ...s,
        items: s.items.map(withoutLine),
      });
    const queued = row ? specOf(row) : null;
    out.same =
      !!post &&
      hasReel(post.body) &&
      (post.body.specHash === specHash(parsed.spec) ||
        (kind === "pairing" &&
          !!queued &&
          post.body.specHash === specHash(queued) &&
          bare(queued) === bare(parsed.spec)));
  }
}
console.log(JSON.stringify(out));
process.exit(0);
