import type { AudioTrack } from "@/lib/social/graph";

/**
 * The list reel's music, picked when its Instagram container is made
 * (docs/reels.md, "Posting"): the week's search (list-format.ts
 * musicKeyword, the spec's songMood), then the first track that passes
 * every rule below, else a known-good track from the allowlist, else no
 * music (the reel still goes, with its silent track). Pure.
 */

/** A track a reel used, kept on its post (report.audio). */
export type ReelAudio = {
  id: string;
  title: string;
  artist: string;
  /** Where it came from: the week's search, or the allowlist. */
  from: "search" | "allowlist";
};

/** Words that mean a vocal, a cover or the wrong mood (too sad or sleepy). */
const NOT_OUR_SOUND =
  /\b(feat|featuring|ft|remix|remixed|vocal|vocals|explicit|lyric|lyrics|sad|dark|epic|calm|chill|lo-?fi|sleep|sleepy|relax|relaxing|lullaby|peaceful|meditation|ambient)\b/i;
/** Holiday words: only from November 25 to December 31. */
const HOLIDAY =
  /\b(christmas|xmas|santa|jingle|jingles|sleigh|holiday|holidays|herald|noel)\b/i;
/** A track longer than this isn't a reel's song. */
export const MAX_TRACK_MS = 240_000;
/** A track isn't used again within this many reel posts. */
export const AUDIO_REPEAT_POSTS = 8;

/**
 * Production-library tracks the 2026-12-02 stage test proved reach
 * FINISHED on our account. The holiday one only in its season.
 *
 * TODO(after launch): add "Sunny Days", "Good Day" and "Bright" (Giulio
 * Cercato; all in the 2026-12-02 probe's results) by their audio ids,
 * read from a real ig_audio search. Never a guessed id.
 */
export const AUDIO_ALLOWLIST: (ReelAudio & { holiday: boolean })[] = [
  {
    id: "1912542116107236",
    title: "Happy Time",
    artist: "Giulio Cercato",
    from: "allowlist",
    holiday: false,
  },
  {
    id: "558304531804241",
    title: "Hark the Herald Angels Sing",
    artist: "Brian Withycombe",
    from: "allowlist",
    holiday: true,
  },
];

/** Is a Pacific day (YYYY-MM-DD) in the holiday season (Nov 25 to Dec 31)? */
export function holidaySeason(day: string): boolean {
  const [, m, d] = day.split("-").map(Number);
  return (m === 11 && d >= 25) || m === 12;
}

/** Why a search result can't be this reel's song (null: it can). */
export function trackProblem(
  t: AudioTrack,
  o: { reelSeconds: number; day: string; recent: ReadonlySet<string> },
): string | null {
  const words = `${t.title} ${t.artist}`;
  if (t.audioType && t.audioType !== "music") return "not music";
  if (NOT_OUR_SOUND.test(words)) return "a vocal, remix or the wrong mood";
  if (!holidaySeason(o.day) && HOLIDAY.test(words)) return "out of season";
  if (t.adsEligible === false) return "licensed (not ads-eligible)";
  if (t.durationMs == null) return "no length";
  if (t.durationMs < o.reelSeconds * 1000) return "shorter than the reel";
  if (t.durationMs > MAX_TRACK_MS) return "longer than 4 minutes";
  if (o.recent.has(t.audioId)) return "used lately";
  return null;
}

/**
 * The song: the first search result that passes, else the first allowed
 * allowlist track not used lately, else null (no music).
 */
export function pickAudio(
  tracks: readonly AudioTrack[],
  o: { reelSeconds: number; day: string; recent: ReadonlySet<string> },
): ReelAudio | null {
  const hit = tracks.find((t) => trackProblem(t, o) === null);
  if (hit)
    return {
      id: hit.audioId,
      title: hit.title,
      artist: hit.artist,
      from: "search",
    };
  const fall = AUDIO_ALLOWLIST.find(
    (a) => (!a.holiday || holidaySeason(o.day)) && !o.recent.has(a.id),
  );
  return fall
    ? { id: fall.id, title: fall.title, artist: fall.artist, from: fall.from }
    : null;
}
