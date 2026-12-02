import "server-only";
import { reelsState, type ReelsState } from "@/lib/social/settings";
import { hasReel } from "./autopost";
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
import { getReel, reelPost } from "./store";

/**
 * The weekly reel's control panel (/admin and /admin/reels): the mode
 * (stored, from Vercel and in effect) and this week's post, as a chip, a
 * link to its reel and what James can do about it.
 */
export type ReelsPanel = {
  state: ReelsState;
  thisWeek: {
    week: string;
    post: { id: number; status: string } | null;
    reelId: string | null;
    chip: Chip;
    action: ReelAction;
    song: string | null;
    containers: string[];
    reason: string | null;
  };
};

/** One post's view for its page: its chip, action and details. */
export function postPanel(o: {
  post: ReelPostView | null;
  reelStatus: string | null;
  week: string;
  mode: ReelsState["effective"];
  now: Date;
}) {
  const details = reelDetails(o.post);
  return {
    chip: reelChip({
      reelStatus: o.reelStatus,
      post: o.post,
      mode: o.mode,
      slotDate: slotDateOf(o.week),
      now: o.now,
    }),
    action:
      o.reelStatus === "posted"
        ? ({ kind: "none" } as const)
        : reelAction(o.post, o.now),
    ...details,
  };
}

export async function reelsPanel(now = new Date()): Promise<ReelsPanel> {
  const week = reelWeekOf(now);
  const [state, post] = await Promise.all([reelsState(), reelPost(week)]);
  const reelId = post && hasReel(post.body) ? post.body.reelId : null;
  const reel = reelId ? await getReel(reelId) : null;
  const p = postPanel({
    post,
    reelStatus: reel?.status ?? null,
    week,
    mode: state.effective,
    now,
  });
  return {
    state,
    thisWeek: {
      week,
      post: post ? { id: post.id, status: post.status } : null,
      reelId: reel ? reel.id : null,
      ...p,
      reason: post?.reason ?? null,
    },
  };
}
