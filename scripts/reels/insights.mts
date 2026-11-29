/**
 * Instagram numbers for posted reels (the insights loop, docs/reels.md):
 *
 *   pnpm reel:insights            match, then fetch and store
 *   pnpm reel:insights --dry-run  match and fetch, print, store nothing
 *   pnpm reel:insights --report   print the last posted reels' newest
 *                                 numbers from the database (no Meta)
 *
 * James posts each reel by hand, so a posted reel is first matched to its
 * Reel on our account (lib/reels/insights.ts matchReels: a Reel after the
 * reel was made, with a caption like ours) and the media id kept. Then
 * every matched reel from the last 90 days gets a fresh snapshot of its
 * lifetime numbers (reel_insights). Reads DATABASE_URL, IG_ACCESS_TOKEN,
 * IG_USER_ID (and IG_APP_SECRET); the daily reels run passes the
 * production env through its wrapper (scripts/reels/run.sh). Exit 2: the
 * Instagram env isn't here.
 */
import { graphOpts } from "../../src/lib/social/settings";
import { recentMedia, reelInsights } from "../../src/lib/social/graph";
import { matchReels, shownNumbers } from "../../src/lib/reels/insights";
import {
  matchedMedia,
  postedReels,
  reelsToMeasure,
  saveReelInsights,
  setReelMedia,
  unmatchedPosted,
} from "../../src/lib/reels/store";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");

if (!process.env.DATABASE_URL) {
  console.error("reel:insights: no DATABASE_URL (run it with the prod env).");
  process.exit(1);
}

if (args.includes("--report")) {
  const rows = await postedReels(
    Number(args[args.indexOf("--limit") + 1]) || 8,
  );
  if (!rows.length) console.log("No posted reels yet.");
  for (const r of rows) {
    const n = r.stats
      ? shownNumbers(r.stats.metrics)
          .map((s) => `${s.label} ${s.value}`)
          .join(" · ")
      : "no numbers yet (not matched, or not read yet)";
    console.log(
      `${r.week} ${r.kind} "${r.title}" (topic: ${r.topic})\n  ${n}` +
        (r.stats
          ? ` (as of ${r.stats.fetchedAt.toISOString().slice(0, 10)})`
          : ""),
    );
  }
  process.exit(0);
}

const go = graphOpts();
if (!go) {
  console.error(
    "reel:insights: no Instagram token here (IG_ACCESS_TOKEN, IG_USER_ID).",
  );
  process.exit(2);
}

// 1. Match posted reels to their Reels.
const waiting = await unmatchedPosted();
if (waiting.length) {
  const media = await recentMedia(go);
  const pairs = matchReels(waiting, media, await matchedMedia());
  for (const p of pairs) {
    const ok = dryRun
      ? true
      : await setReelMedia(p.reelId, p.media.id, p.media.permalink ?? null);
    console.log(
      `${ok ? "Matched" : "Already matched"} ${p.reelId} to ${p.media.permalink ?? p.media.id} (captions ${Math.round(p.score * 100)}% alike)${dryRun ? " [dry run]" : ""}`,
    );
  }
  for (const r of waiting.filter((w) => !pairs.some((p) => p.reelId === w.id)))
    console.log(`Not on Instagram yet (or its caption changed a lot): ${r.id}`);
}

// 2. A fresh snapshot for every matched reel still worth reading.
const toRead = await reelsToMeasure();
let failed = 0;
for (const r of toRead) {
  try {
    const { numbers, refused } = await reelInsights(go, r.igMediaId);
    if (!dryRun) await saveReelInsights(r.id, r.igMediaId, numbers);
    console.log(
      `${r.id}: ${shownNumbers(numbers)
        .map((s) => `${s.label} ${s.value}`)
        .join(
          " · ",
        )}${refused.length ? ` (Meta refused: ${refused.join(", ")})` : ""}${dryRun ? " [dry run]" : ""}`,
    );
  } catch (e) {
    failed++;
    console.error(
      `${r.id}: couldn't read its numbers (${(e as Error).message})`,
    );
  }
}
if (!toRead.length && !waiting.length) console.log("No posted reels to read.");
process.exit(failed && failed === toRead.length ? 1 : 0);
