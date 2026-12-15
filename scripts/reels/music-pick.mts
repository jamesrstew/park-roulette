/**
 * A trending song for this week's queued reel (src/lib/reels/music.ts
 * TrendingPick; docs/reels.md "Trending music"). The runner's, with the
 * production env (scripts/reels/run.sh pick_music):
 *
 *   tsx --conditions react-server scripts/reels/music-pick.mts --list <list|pairing> <out.json>
 *     reads Instagram's trending list (GET /ig_audio, no search) and
 *     writes the songs this week's queued reel may use to <out.json>
 *     (inside .reels): id, title, artist and seconds. Exit 3: no queued
 *     reel post this week, or no candidates.
 *   tsx --conditions react-server scripts/reels/music-pick.mts --set <list|pairing> <candidates.json> <pick.json>
 *     keeps Claude's pick ({"id": "..."} in scripts/reels/specs) on the
 *     queued post, only if it's one of the candidates and the post is
 *     still queued with no song. Exit 3: nothing kept (the week's search
 *     goes instead).
 *
 * Prints counts and ids, and once a pick is kept, the song's title and
 * artist as Instagram's list has them (never Claude's words), for the
 * runner's result.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { weekOfWeekend, comingWeekend } from "../../src/lib/reels/events";
import {
  pickProblem,
  type TrendingPick,
  trendingCandidates,
} from "../../src/lib/reels/music";
import { reelPost, setReelPick } from "../../src/lib/reels/store";
import { graphOpts } from "../../src/lib/social/settings";
import { searchAudio } from "../../src/lib/social/graph";
import { recentReelAudio } from "../../src/lib/social/store";
import { mustBeInside, RENDERS, SPECS } from "./paths";

function no(why: string, code = 1): never {
  console.error(`music-pick: ${why}`);
  process.exit(code);
}

const [mode, kind, a, b] = process.argv.slice(2);
if (mode !== "--list" && mode !== "--set") no("--list or --set");
if (kind !== "list" && kind !== "pairing") no("kind is list or pairing");

// This week's reel (as check-week reads it): the coming weekend's week.
const week = weekOfWeekend(comingWeekend(new Date()).from);
const post = await reelPost(week, kind);
if (!post || post.status !== "queued") {
  console.log(`no queued ${kind} reel post this week`);
  process.exit(3);
}

type Candidate = { id: string; title: string; artist: string; seconds: number };

if (mode === "--list") {
  let out: string;
  try {
    out = mustBeInside(RENDERS, a ?? "", "the candidates file");
  } catch (e) {
    no((e as Error).message);
  }
  const o = graphOpts();
  if (!o) no("no Instagram token in the env");
  const tracks = await searchAudio(undefined, o);
  const seconds = (post.body as { seconds?: number }).seconds ?? 30;
  const candidates: Candidate[] = trendingCandidates(tracks, {
    reelSeconds: seconds,
    day: post.slotDate,
    recent: await recentReelAudio(post.id),
  }).map((t) => ({
    id: t.audioId,
    title: t.title,
    artist: t.artist,
    seconds: Math.round((t.durationMs ?? 0) / 1000),
  }));
  writeFileSync(
    out,
    `${JSON.stringify(
      {
        week,
        kind,
        postId: post.id,
        reelId: (post.body as { reelId?: string }).reelId ?? null,
        at: new Date().toISOString(),
        candidates,
      },
      null,
      2,
    )}\n`,
  );
  console.log(`${candidates.length} of ${tracks.length} trending songs may go`);
  process.exit(candidates.length ? 0 : 3);
}

let candidatesFile: string;
let pickFile: string;
try {
  candidatesFile = mustBeInside(RENDERS, a ?? "", "the candidates file");
  pickFile = mustBeInside(SPECS, b ?? "", "the pick");
} catch (e) {
  no((e as Error).message);
}
const list = JSON.parse(readFileSync(candidatesFile, "utf8")) as {
  week: string;
  kind: string;
  postId: number;
  reelId: string | null;
  at: string;
  candidates: Candidate[];
};
if (list.week !== week || list.kind !== kind)
  no("the candidates are another week's", 3);
// The same post and render the list was read for (a re-publish while
// Claude ran resets the post: its song is picked again next run).
if (
  list.postId !== post.id ||
  list.reelId !== ((post.body as { reelId?: string }).reelId ?? null)
)
  no("the post changed since the list was read", 3);
let pick: { id?: unknown };
try {
  pick = JSON.parse(readFileSync(pickFile, "utf8")) as { id?: unknown };
} catch {
  console.log("no pick");
  process.exit(3);
}
const tracks = list.candidates.map((c) => ({
  audioId: c.id,
  title: c.title,
  artist: c.artist,
  durationMs: c.seconds * 1000,
  adsEligible: false,
  audioType: "music",
}));
const why = pickProblem(pick, tracks);
if (why) {
  console.log(`pick not kept: ${why}`);
  process.exit(3);
}
const c = list.candidates.find((x) => x.id === pick.id)!;
const kept: TrendingPick = {
  id: c.id,
  title: c.title,
  artist: c.artist,
  at: list.at,
};
if (
  !(await setReelPick(week, kind, kept, {
    postId: list.postId,
    reelId: list.reelId,
  }))
) {
  console.log("pick not kept: the post moved on or has a song");
  process.exit(3);
}
console.log(`kept trending pick ${c.id}`);
// The runner names the song in its result (James sees what will play).
console.log(`SONG=${c.title} (${c.artist})`.replace(/[\r\n]/g, " "));
process.exit(0);
