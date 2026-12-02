import { CRAYONS } from "@/lib/crayons";

/**
 * What /admin/reels says about an automatic reel (it posts itself, so its
 * state is its Instagram post's: a social_posts row of kind reel). Every
 * status the post can have, in plain words. Pure.
 */

export type Chip = { label: string; color: string };

export const AUTO_POST_STATUS: Record<string, Chip> = {
  queued: { label: "Posts Thursday", color: CRAYONS.blue },
  creating: { label: "Going up", color: CRAYONS.purple },
  publishing: { label: "Going up", color: CRAYONS.purple },
  published: { label: "Posted", color: CRAYONS.green },
  staged: { label: "Staged (not posted)", color: CRAYONS.orange },
  dry_run: { label: "Dry run", color: CRAYONS.orange },
  skipped: { label: "Skipped", color: CRAYONS.red },
  failed: { label: "Didn't post", color: CRAYONS.red },
};

/** An automatic reel's chip: posted once it's out, else its post's state. */
export function autoChip(reelStatus: string, postStatus: string | null): Chip {
  if (reelStatus === "posted") return AUTO_POST_STATUS.published;
  return (
    (postStatus ? AUTO_POST_STATUS[postStatus] : undefined) ?? {
      label: "No post yet",
      color: CRAYONS.orange,
    }
  );
}
