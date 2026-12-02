import type { EventRow } from "@/lib/events/model";
import { addDays, pacificInstant } from "@/lib/news/time";
import { weekendDataProblems } from "./events";
import { listProblems } from "./list-format";
import type { ReelAudio } from "./music";
import { parseSpec } from "./spec";

/**
 * The weekly list reel as an Instagram post (docs/reels.md, "Posting"):
 * a social_posts row of kind "reel" that the social publisher
 * (lib/social/store.ts runSocial) creates 30 minutes ahead and publishes
 * on Thursday at 7:45 pm Pacific. The Mac writes it
 * (`reel:publish --auto`), the server posts it. Pure.
 */

/** Thursday, 7:45 pm Pacific: the evening before the weekend. */
export const REEL_SLOT = { hh: 19, mm: 45 } as const;

/** A week's (its Monday's) reel post: its Thursday and the instant. */
export function reelSlot(week: string): { slotDate: string; publishAt: Date } {
  const slotDate = addDays(week, 3);
  return {
    slotDate,
    publishAt: pacificInstant(slotDate, REEL_SLOT.hh, REEL_SLOT.mm),
  };
}

/**
 * A reel post's body: its reels row, that version's private Blob files
 * (pathnames; links are made when the container is), the spec's hash
 * (the 2:37 pm re-draft compares it) and the reel's length (the music
 * must be at least as long). A thin week's row has only `skip`.
 */
export type ReelPostBody =
  | {
      reelId: string;
      version: number;
      video: string;
      cover: string;
      specHash: string;
      seconds: number;
    }
  | { skip: true; week: string };

export const hasReel = (
  body: unknown,
): body is Extract<ReelPostBody, { reelId: string }> =>
  !!body &&
  typeof (body as { reelId?: unknown }).reelId === "string" &&
  typeof (body as { video?: unknown }).video === "string" &&
  typeof (body as { cover?: unknown }).cover === "string";

/**
 * What the publisher learned while posting (report): the song it chose
 * (null: none), what it noted about the music, and every song tried on
 * this post (so "not used in the last 8 reels" counts failed and skipped
 * attempts too).
 */
export type ReelReport = {
  errors: string[];
  warnings: string[];
  audio?: ReelAudio | null;
  music?: string | null;
  tried?: string[];
  /** The container ERRORed with music, so it was made again without. */
  droppedAudio?: boolean;
  /** Stage mode: the container that reached FINISHED (never published). */
  staged?: { containerId: string; at: string };
  /**
   * Every container this post has had, oldest first: kept through a
   * retry, a resend and a new render, so before another is made each is
   * asked whether it went out (a lost answer must never post twice).
   */
  previous?: string[];
  /**
   * A publish that never answered, and whose container's state couldn't
   * be read: it may be up. Never resent (check @park_roulette).
   */
  unconfirmed?: boolean;
  /** Why it was skipped (the admin's chip). */
  why?: SkipWhy;
};

/** Why a reel post was skipped. */
export type SkipWhy = "facts" | "late" | "quota" | "off" | "james" | "thin";

export const reelReport = (r: unknown): ReelReport => ({
  errors: [],
  warnings: [],
  ...(r && typeof r === "object" ? (r as Partial<ReelReport>) : {}),
});

/**
 * May `reel:publish --auto` put a new render in this post's place? Only
 * while it waits (queued), or when it's a thin week's skip with no reel;
 * with --at now, also one that never went out (skipped, failed, a dry run
 * or staged). Never once it's being created, published or out.
 */
export function canReplace(
  post: { status: string; body: unknown; report?: unknown } | null,
  o: { now: boolean },
): boolean {
  if (!post) return true;
  if (post.status === "queued") return true;
  if (post.status === "skipped" && !hasReel(post.body)) return true;
  return o.now && neverWentOut(post);
}

/**
 * A post that surely never went out: skipped, failed, a dry run or
 * staged, and not a publish that never answered (that one may be up).
 */
export const neverWentOut = (post: { status: string; report?: unknown }) =>
  ["skipped", "failed", "dry_run", "staged"].includes(post.status) &&
  !reelReport(post.report).unconfirmed;

/** May `--skip` record a thin week over what's there (none, or queued)? */
export const canSkip = (post: { status: string } | null) =>
  !post || post.status === "queued";

/**
 * May `--at now` (with no new render) send this post again? One that
 * never went out and still has its reel.
 */
export const canReschedule = (post: {
  status: string;
  body: unknown;
  report?: unknown;
}) => neverWentOut(post) && hasReel(post.body);

/**
 * The re-check right before the container is made (the social
 * publisher's factsHold for a reel): the stored spec must still be
 * exactly what its events make (listProblems, doodles aside: the server
 * has no icon kit), and every item's raw values exactly what the stored
 * events say now (weekendDataProblems, the list branch). A changed time,
 * a moved place or a canceled date skips the post. Null: it holds.
 */
export function reelFactsProblem(
  specJson: unknown,
  rows: readonly EventRow[],
  o: { now: Date; parkNames: ReadonlyMap<string, string> },
): string | null {
  const parsed = parseSpec(specJson);
  if (!parsed.ok)
    return `Its spec doesn't parse (${parsed.problems.slice(0, 2).join("; ")}).`;
  const spec = parsed.spec;
  if (spec.kind !== "list") return "It isn't a list reel.";
  const bad = [
    ...listProblems(spec, () => true),
    ...weekendDataProblems(spec, rows, o),
  ];
  if (!bad.length) return null;
  const more = bad.length > 3 ? ` (and ${bad.length - 3} more)` : "";
  return `The events changed since it was made: ${bad.slice(0, 3).join("; ")}${more}.`;
}
