import "server-only";
import { reelsState, type ReelsState } from "@/lib/social/settings";
import { type AutoKind, hasReel } from "./autopost";
import {
  type Chip,
  reelAction,
  type ReelAction,
  reelChip,
  reelDetails,
  type ReelPostView,
  reelWeekOf,
  slotDateOf,
} from "./post-status";
import { getReel, pairingCarousel, reelPost } from "./store";

/**
 * The automatic reels' control panel (/admin and /admin/reels): the mode
 * (stored, from Vercel and in effect) and this week's posts (the list
 * reel, and on a park pairings week the pairing reel), each as a chip, a
 * link to its reel and what James can do about it.
 */
export type ThisWeekReel = {
  week: string;
  kind: AutoKind;
  post: { id: number; status: string } | null;
  reelId: string | null;
  chip: Chip;
  action: ReelAction;
  song: string | null;
  containers: string[];
  reason: string | null;
};

export type ReelsPanel = {
  state: ReelsState;
  thisWeek: ThisWeekReel;
  /** The pairing reel, on a park pairings week (its carousel or its post). */
  pairing: ThisWeekReel | null;
};

/** One post's view for its page: its chip, action and details. */
export function postPanel(o: {
  post: ReelPostView | null;
  reelStatus: string | null;
  week: string;
  mode: ReelsState["effective"];
  now: Date;
  kind?: AutoKind;
}) {
  const details = reelDetails(o.post);
  return {
    chip: reelChip({
      reelStatus: o.reelStatus,
      post: o.post,
      mode: o.mode,
      slotDate: slotDateOf(o.week, o.kind),
      now: o.now,
      kind: o.kind,
    }),
    action:
      o.reelStatus === "posted"
        ? ({ kind: "none" } as const)
        : reelAction(o.post, o.now, o.kind),
    ...details,
  };
}

async function weekReel(
  week: string,
  kind: AutoKind,
  state: ReelsState,
  now: Date,
): Promise<ThisWeekReel | null> {
  const post = await reelPost(week, kind);
  // A pairing reel only on a week that has its carousel (or its post).
  if (kind === "pairing" && !post && !(await pairingCarousel(week)))
    return null;
  const reelId = post && hasReel(post.body) ? post.body.reelId : null;
  const reel = reelId ? await getReel(reelId) : null;
  const p = postPanel({
    post,
    reelStatus: reel?.status ?? null,
    week,
    mode: state.effective,
    now,
    kind,
  });
  return {
    week,
    kind,
    post: post ? { id: post.id, status: post.status } : null,
    reelId: reel ? reel.id : null,
    ...p,
    reason: post?.reason ?? null,
  };
}

export async function reelsPanel(now = new Date()): Promise<ReelsPanel> {
  const week = reelWeekOf(now);
  const state = await reelsState();
  const [list, pairing] = await Promise.all([
    weekReel(week, "list", state, now),
    weekReel(week, "pairing", state, now),
  ]);
  return { state, thisWeek: list!, pairing };
}
