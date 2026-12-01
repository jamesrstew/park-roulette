/**
 * Instagram numbers for posted reels (the insights loop, docs/reels.md):
 *
 *   pnpm reel:insights            match, then fetch and store
 *   pnpm reel:insights --dry-run  match and fetch, print, store nothing
 *   ... --state <dir>             remember refused metrics there (the runner's)
 *
 * (pnpm reel:history prints every reel with its newest numbers.)
 *
 * James posts each reel by hand, so a reel (posted, or ready) is first matched to its
 * Reel on our account (lib/reels/insights.ts matchReels: a Reel after the
 * reel was made, with a caption like ours) and the media id kept. Then
 * every matched reel from the last 90 days gets a fresh snapshot of its
 * lifetime numbers (reel_insights). Reads DATABASE_URL, IG_ACCESS_TOKEN,
 * IG_USER_ID (and IG_APP_SECRET); the daily reels run passes the
 * production env through its wrapper (scripts/reels/run.sh). Exit 2: the
 * Instagram env isn't here.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { graphOpts } from "../../src/lib/social/settings";
import {
  objectGone,
  recentMedia,
  reelInsights,
} from "../../src/lib/social/graph";
import {
  matchReels,
  REEL_METRICS,
  shownNumbers,
} from "../../src/lib/reels/insights";
import {
  markMediaGone,
  matchedMedia,
  reelsToMeasure,
  saveReelInsights,
  setReelMedia,
  unmatchedReels,
} from "../../src/lib/reels/store";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const at = args.indexOf("--state");
const stateDir = at >= 0 ? args[at + 1] : null;

if (!process.env.DATABASE_URL) {
  console.error("reel:insights: no DATABASE_URL (run it with the prod env).");
  process.exit(1);
}

const go = graphOpts();
if (!go) {
  console.error(
    "reel:insights: no Instagram token here (IG_ACCESS_TOKEN, IG_USER_ID).",
  );
  process.exit(2);
}

// Metrics Meta refused lately for one of our Reels (with --state), by
// media id: not asked again for that Reel for 30 days. Only matched Reels
// are read, so a refusal is never a wrong kind of post's.
const REFUSED_DAYS = 30;
const refusedFile = stateDir ? join(stateDir, "refused-metrics.json") : null;
let refusedAt: Record<string, Record<string, string>> = {};
try {
  if (refusedFile && existsSync(refusedFile))
    refusedAt = JSON.parse(readFileSync(refusedFile, "utf8"));
} catch {
  refusedAt = {};
}
const fresh = (iso: string) =>
  Date.now() - Date.parse(iso) < REFUSED_DAYS * 86_400_000;
/** What to ask about this Reel: never an empty list (then, all of them). */
const metricsFor = (mediaId: string) => {
  const gone = refusedAt[mediaId] ?? {};
  const ask = REEL_METRICS.filter((m) => !(gone[m] && fresh(gone[m])));
  return ask.length ? ask : [...REEL_METRICS];
};

let problems = 0;

// 1. Match reels to their Reels (a failure here never stops the reading).
const waiting = await unmatchedReels();
if (waiting.length) {
  try {
    const media = await recentMedia(go);
    const { pairs, unsure } = matchReels(waiting, media, await matchedMedia());
    for (const p of pairs) {
      const ok = dryRun
        ? true
        : await setReelMedia(
            p.reelId,
            p.media.id,
            p.media.permalink ?? null,
            p.media.timestamp ? new Date(p.media.timestamp) : null,
          );
      console.log(
        `${ok === "taken" ? "Already another reel's" : ok ? "Matched" : "Already matched"}: ${p.reelId} to ${p.media.permalink ?? p.media.id} (captions ${Math.round(p.score * 100)}% alike)${dryRun ? " [dry run]" : ""}`,
      );
    }
    for (const id of unsure)
      console.log(
        `Two Reels look like ${id}: not matched (James can paste its link on its page)`,
      );
  } catch (e) {
    problems++;
    console.error(
      `couldn't list our Instagram media (${(e as Error).message})`,
    );
  }
}

// 2. A fresh snapshot for every matched reel still worth reading.
const toRead = await reelsToMeasure();
let failed = 0;
for (const r of toRead) {
  try {
    const { numbers, refused } = await reelInsights(
      go,
      r.igMediaId,
      metricsFor(r.igMediaId),
    );
    for (const m of refused)
      (refusedAt[r.igMediaId] ??= {})[m] = new Date().toISOString();
    // A snapshot with no number at all says nothing: never stored.
    if (Object.values(numbers).every((v) => v == null)) {
      console.log(`${r.id}: Meta gave no numbers this time`);
      continue;
    }
    if (!dryRun) await saveReelInsights(r.id, r.igMediaId, numbers);
    console.log(
      `${r.id}: ${shownNumbers(numbers)
        .map((s) => `${s.label} ${s.value}`)
        .join(
          " · ",
        )}${refused.length ? ` (Meta refused: ${refused.join(", ")})` : ""}${dryRun ? " [dry run]" : ""}`,
    );
  } catch (e) {
    if (objectGone(e)) {
      // Deleted or archived on Instagram: stop asking (James can re-link it).
      if (!dryRun) await markMediaGone(r.id);
      console.log(`${r.id}: its Reel is gone from Instagram; not read again`);
      continue;
    }
    failed++;
    console.error(
      `${r.id}: couldn't read its numbers (${(e as Error).message})`,
    );
  }
}
if (refusedFile && !dryRun)
  try {
    writeFileSync(refusedFile, JSON.stringify(refusedAt, null, 2) + "\n");
  } catch {
    // The cache is a nicety.
  }
if (!toRead.length && !waiting.length) console.log("No reels to read.");
process.exit(
  (failed && failed === toRead.length) || (problems && !toRead.length) ? 1 : 0,
);
