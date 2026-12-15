import type { AudioTrack } from "@/lib/social/graph";
import { HOLIDAY_MUSIC, inWindow } from "@/lib/season";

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
  /**
   * Where it came from: the week's search, the allowlist, or Instagram's
   * trending list (picked on the Mac's run: `TrendingPick`).
   */
  from: "search" | "allowlist" | "trending";
};

/**
 * A trending song picked for a queued reel (James, December 15, 2026: "In
 * general on music I want trending music"): on the Mac's run, after the
 * reel is queued, Claude picks a family-friendly, upbeat one from
 * Instagram's trending list (GET /ig_audio with no search; songs
 * authorized for third-party use, though never ads-eligible, so the reel
 * can't be boosted), code checks it (`pickProblem`), and it's kept on the
 * post (report.pick). At its container the server uses it unless it's
 * been used lately; else the week's search, as before.
 */
export type TrendingPick = {
  id: string;
  title: string;
  artist: string;
  /** When the list was read (an ISO time): a stale pick isn't used. */
  at: string;
};

/** A pick older than this isn't used (the trending list turns over). */
export const PICK_DAYS = 3;

/**
 * Words in a trending song's title or artist that are never ours (a
 * family account): explicit tags and adult themes, whatever the song.
 */
const NEVER_TRENDING =
  /\b(explicit|clean version|sex\w*|s&m|nsfw|drunk|drink\w*|tipsy|drug\w*|weed|kush|high|stoned|cocaine|coke|molly|lean(?! on)|codeine|perc\w*|xan\w*|pills?|henn\w*|tequila|vodka|whiske?y|liquor|kill\w*|murder\w*|shoot\w*|shot|shots|gun\w*|glock\w*|blood\w*|money|cash|racks|bitch\w*|hoes?|whore\w*|slut\w*|thot\w*|pimp\w*|horny|dick\w*|cock\w*|tits?|thug\w*|gang\w*|\w*f(?:u|\*)ck\w*|fck\w*|shit\w*|damn|hell|devil|demon\w*|pussy|ass|wap|naked|nude|strip\w*|booty|twerk\w*|pound town|freak\w*|sad|cry\w*|dark|death|dead|die|lonely|heartbreak\w*|nigg\w*)\b/i;
/** A word with a star in it ("B*tch", "N*gga") is a censored one: never. */
const STARRED = /\w\*+\w|\w\*+(?=\s|$)/;

/**
 * The trending songs a pick may come from: music (not an original sound),
 * long enough for the reel and at most 4 minutes, no holiday song outside
 * its season, not used lately, and nothing in its title or artist that's
 * never ours. Vocals are fine here (that's what trending is). Pure.
 */
export function trendingCandidates(
  tracks: readonly AudioTrack[],
  o: { reelSeconds: number; day: string; recent: ReadonlySet<string> },
): AudioTrack[] {
  return tracks.filter(
    (t) =>
      (!t.audioType || t.audioType === "music") &&
      t.durationMs != null &&
      t.durationMs >= o.reelSeconds * 1000 &&
      t.durationMs <= MAX_TRACK_MS &&
      !o.recent.has(t.audioId) &&
      !NEVER_TRENDING.test(`${t.title} ${t.artist}`) &&
      !STARRED.test(`${t.title} ${t.artist}`) &&
      (holidaySeason(o.day) || !HOLIDAY.test(`${t.title} ${t.artist}`)),
  );
}

/**
 * A saved pick as the server reads it (report.pick is jsonb): its shape,
 * or null, never trusted as is.
 */
export function readPick(x: unknown): TrendingPick | null {
  if (!x || typeof x !== "object") return null;
  const p = x as Record<string, unknown>;
  const str = (v: unknown, max: number) =>
    typeof v === "string" && v.length > 0 && v.length <= max;
  if (
    !str(p.id, 25) ||
    !/^\d{5,25}$/.test(p.id as string) ||
    !str(p.title, 200) ||
    !str(p.artist, 200) ||
    !str(p.at, 40) ||
    !Number.isFinite(Date.parse(p.at as string))
  )
    return null;
  return {
    id: p.id as string,
    title: p.title as string,
    artist: p.artist as string,
    at: p.at as string,
  };
}

/** Why a pick can't be saved: it must be one of the candidates. */
export function pickProblem(
  pick: { id?: unknown },
  candidates: readonly AudioTrack[],
): string | null {
  if (typeof pick.id !== "string" || !/^\d{5,25}$/.test(pick.id))
    return "no audio id";
  return candidates.some((c) => c.audioId === pick.id)
    ? null
    : "not one of this list's candidates";
}

/** Is a saved pick still usable at its container (fresh, not used lately)? */
export function pickUsable(
  pick: TrendingPick | null | undefined,
  o: { now: Date; recent: ReadonlySet<string> },
): pick is TrendingPick {
  if (!pick) return false;
  const at = Date.parse(pick.at);
  return (
    Number.isFinite(at) &&
    o.now.getTime() - at <= PICK_DAYS * 86_400_000 &&
    !o.recent.has(pick.id)
  );
}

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
  return inWindow(day, HOLIDAY_MUSIC);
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
