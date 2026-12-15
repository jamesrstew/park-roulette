import { readPick } from "./music";
import { CRAYONS } from "@/lib/crayons";
import { addDays, pacific, pacificInstant } from "@/lib/news/time";
import {
  type AutoKind,
  hasReel,
  neverWentOut,
  reelReport,
  reelSlot,
} from "./autopost";

/**
 * What James sees about an automatic reel's Instagram post (/admin and
 * /admin/reels: the weekly list reel, and the pairing reel on park
 * pairings weeks): one chip for its state, in his words, and what he can
 * do about it from his phone. The stored mode "stage" is "Practice"
 * wherever a person reads it. Pure.
 */

import type { Chip, ReelAction, ReelsModeName } from "./mode-words";
export {
  type Chip,
  MODE_LABEL,
  MODE_LINE,
  type ReelAction,
  type ReelsModeName,
} from "./mode-words";

/** A reel post as the admin pages read it (social_posts, kind reel). */
export type ReelPostView = {
  id: number;
  status: string;
  reason: string | null;
  publishAt: Date;
  slotDate: string;
  body: unknown;
  report: unknown;
};

/** "Thu, Dec 10" (Pacific). */
const dayLabel = (d: Date) =>
  d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "America/Los_Angeles",
  });
/** "7:45 pm" (Pacific). */
const timeLabel = (d: Date) =>
  d
    .toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "America/Los_Angeles",
    })
    .replace(" AM", " am")
    .replace(" PM", " pm");

/** Its day's 6 pm Pacific, after which a missing post is worth a look. */
const checkTime = (slotDate: string) => pacificInstant(slotDate, 18, 0);

/**
 * The chip for a week's reel: posted, its post's state under the mode,
 * or no post yet (calm until Thursday 6 pm). Red only for a failure or
 * a skip because the events changed.
 */
export function reelChip(o: {
  /** The reels row's status (null: no reel this week, e.g. a quiet week). */
  reelStatus: string | null;
  post: ReelPostView | null;
  mode: ReelsModeName;
  /** The post's day, for "No post yet". */
  slotDate: string;
  now: Date;
  /** Which reel (default: the list reel). */
  kind?: AutoKind;
}): Chip {
  const { post } = o;
  if (o.reelStatus === "posted" || post?.status === "published")
    return { label: "Posted", color: CRAYONS.green };
  if (!post)
    return {
      label: "No post yet",
      color: o.now >= checkTime(o.slotDate) ? CRAYONS.orange : CRAYONS.blue,
    };
  const rep = reelReport(post.report);
  switch (post.status) {
    case "queued":
      if (o.mode === "off")
        return { label: "Won't post (reels off)", color: CRAYONS.orange };
      if (o.mode === "stage")
        return {
          label: `Practice run ${dayLabel(post.publishAt)}`,
          color: CRAYONS.blue,
        };
      return {
        label: `Posts ${dayLabel(post.publishAt)}, ${timeLabel(post.publishAt)}`,
        color: CRAYONS.blue,
      };
    case "creating":
    case "publishing":
      return { label: "Going up now", color: CRAYONS.purple };
    case "staged":
      return { label: "Practice worked", color: CRAYONS.blue };
    case "dry_run":
      return { label: "Dry run", color: CRAYONS.orange };
    case "skipped":
      if (!hasReel(post.body) || rep.why === "thin")
        return { label: "Quiet week, no reel", color: CRAYONS.green };
      // A pairing reel that gave way: the carousel went in its place.
      if (rep.why === "carousel")
        return { label: "The carousel went instead", color: CRAYONS.blue };
      if (rep.why === "facts" || /^The events changed/.test(post.reason ?? ""))
        return {
          label:
            o.kind === "pairing"
              ? "Skipped: the pairs changed"
              : "Skipped: events changed",
          color: CRAYONS.red,
        };
      if (rep.why === "james")
        return { label: "Stayed home", color: CRAYONS.blue };
      return { label: "Skipped", color: CRAYONS.orange };
    case "failed":
      return rep.unconfirmed
        ? { label: "Check Instagram", color: CRAYONS.red }
        : { label: "Didn't post", color: CRAYONS.red };
    default:
      return { label: post.status.replace("_", " "), color: CRAYONS.orange };
  }
}

/**
 * Queued: "Don't post this one". Going up: too late to stop. Didn't go
 * out (surely), with its reel, before the publisher's last run that
 * evening: "Try again" (never a pairing reel: its carousel goes). A publish that never answered: check Instagram, no button.
 * Any other miss: next week's will come.
 */
export function reelAction(
  post: ReelPostView | null,
  now: Date,
  kind: AutoKind = "list",
): ReelAction {
  if (!post) return { kind: "none" };
  if (post.status === "queued") return { kind: "stop" };
  if (post.status === "creating" || post.status === "publishing")
    return { kind: "too-late" };
  if (post.status === "failed" && reelReport(post.report).unconfirmed)
    return { kind: "check-instagram" };
  if (!["skipped", "failed", "dry_run"].includes(post.status))
    return { kind: "none" };
  if (!hasReel(post.body) || reelReport(post.report).why === "james")
    return { kind: "none" };
  // A pairing reel isn't sent again: when it can't go, its carousel goes
  // in its place (or nothing should).
  if (kind === "pairing") return { kind: "next-week" };
  // Until 30 minutes before the last run: the retry's container is made
  // at the next run and published at the one after.
  const lastRun = new Date(lastRunAfter(post.slotDate).getTime() - 30 * 60_000);
  return neverWentOut(post) && now < lastRun
    ? { kind: "retry" }
    : { kind: "next-week" };
}

/**
 * The publisher's last evening run after a day: the cron's evening window
 * ends at 05:45 UTC the next day (vercel.json): 9:45 pm Pacific in
 * winter, 10:45 pm in summer.
 */
export const lastRunAfter = (day: string) =>
  new Date(`${addDays(day, 1)}T05:45:00Z`);

/**
 * This week's Monday (Pacific): its reel goes Thursday and is about the
 * weekend, so through Sunday it's still "this week's".
 */
export function reelWeekOf(now: Date): string {
  const { date, weekday } = pacific(now);
  return addDays(date, weekday === 0 ? -6 : 1 - weekday);
}

/** A week's reel day (reelSlot), for the "No post yet" chip. */
export const slotDateOf = (week: string, kind: AutoKind = "list") =>
  reelSlot(week, kind).slotDate;

/** The post's song and container, for its details. */
export function reelDetails(post: ReelPostView | null): {
  song: string | null;
  containers: string[];
} {
  if (!post) return { song: null, containers: [] };
  const rep = reelReport(post.report);
  const containers = [
    ...new Set([
      ...(rep.previous ?? []),
      ...(rep.staged ? [rep.staged.containerId] : []),
    ]),
  ];
  // Before its container: the trending song picked on the Mac, if any
  // (so James sees what will play before it does).
  const pick = rep.audio === undefined ? readPick(rep.pick) : null;
  return {
    song: rep.audio
      ? `Song: ${rep.audio.title}${rep.audio.artist ? ` (${rep.audio.artist})` : ""}`
      : pick
        ? `Song (trending, picked; the week's search instead if it's stale by then): ${pick.title} (${pick.artist})`
        : rep.music
          ? "Song: none this time"
          : null,
    containers,
  };
}
