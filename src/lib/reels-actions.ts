"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import {
  type ActionResult,
  fail,
  requireAdmin,
  UserError,
} from "./action-utils";
import {
  type FeedbackResult,
  getReel,
  setLineFeedback,
  setReelMedia,
  unmatchReel,
  setPosted,
  specOf,
  ReelPostError,
  retryReelPost,
  stopReelPost,
} from "./reels/store";
import { igShortcode } from "./reels/insights";
import { feedbackAllowed } from "./reels/package";
import { recentMedia } from "./social/graph";
import { graphOpts } from "./social/settings";

/**
 * /admin/reels/<id>: James's verdict on each line (True, or a note on
 * what isn't true for us), "They're all true!" and "We posted it!".
 * Admins signed in with a code only (requireAdmin), like every /admin
 * switch. A verdict is on the version James was looking at: if a newer
 * one replaced it, he's asked to reload instead.
 */

const Id = z.string().regex(/^[a-z0-9][a-z0-9-]{2,60}$/);
const Version = z.number().int().min(1);

const Verdict = z.strictObject({
  id: Id,
  version: Version,
  n: z.number().int().min(1).max(5),
  ok: z.boolean(),
  note: z.string().trim().max(500, "Keep the note under 500 characters"),
});

const SAID: Record<Exclude<FeedbackResult, "ok">, string> = {
  missing: "That reel isn't here anymore.",
  stale: "There's a newer version. Reload to see it.",
  "no-line": "That line isn't in this reel.",
};

function check(r: FeedbackResult) {
  if (r !== "ok") throw new UserError(SAID[r]);
}

/** A list reel has no lines to check: every word is from data. */
async function lineReel(id: string) {
  const row = await getReel(id);
  const spec = row && specOf(row);
  if (!row || !spec) throw new UserError(SAID.missing);
  if (!feedbackAllowed(spec))
    throw new UserError(
      "This reel is made from the events data: there are no lines to check.",
    );
  return { row, spec };
}

export async function saveReelLine(input: {
  id: string;
  version: number;
  n: number;
  ok: boolean;
  note: string;
}): Promise<ActionResult> {
  try {
    await requireAdmin();
    const v = Verdict.parse(input);
    if (!v.ok && !v.note)
      throw new UserError("Tell us what's not right, so we can fix it.");
    await lineReel(v.id);
    check(
      await setLineFeedback(v.id, v.version, {
        [v.n]: { ok: v.ok, note: v.ok ? "" : v.note },
      }),
    );
    refresh();
    return { ok: true };
  } catch (e) {
    return fail("saveReelLine", e);
  }
}

/** "They're all true!": every line of this version, at once. */
export async function markAllTrue(input: {
  id: string;
  version: number;
}): Promise<ActionResult> {
  try {
    await requireAdmin();
    const { id, version } = z
      .strictObject({ id: Id, version: Version })
      .parse(input);
    const { row, spec } = await lineReel(id);
    // It would wipe a note James left: those lines are changed one at a time.
    if (Object.values(row.feedback).some((f) => !f.ok))
      throw new UserError(
        "One of the lines has your note on it. Change that one by itself.",
      );
    check(
      await setLineFeedback(
        id,
        version,
        Object.fromEntries(
          spec.items.map((i) => [i.n, { ok: true, note: "" }]),
        ),
      ),
    );
    refresh();
    return { ok: true };
  } catch (e) {
    return fail("markAllTrue", e);
  }
}

export async function markReelPosted(
  id: string,
  posted: boolean,
): Promise<ActionResult> {
  try {
    await requireAdmin();
    const done = await setPosted(Id.parse(id), z.boolean().parse(posted));
    if (!done) throw new UserError(SAID.missing);
    refresh();
    return { ok: true };
  } catch (e) {
    return fail("markReelPosted", e);
  }
}

/**
 * "Not this one": the matched Instagram Reel isn't this reel. Its numbers
 * go, and that Reel is never matched to this reel again.
 */
export async function notThisReel(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    if (!(await unmatchReel(Id.parse(id))))
      throw new UserError("It isn't matched to anything right now.");
    refresh();
    return { ok: true };
  } catch (e) {
    return fail("notThisReel", e);
  }
}

/**
 * "Paste its link": James links a reel to its Instagram post himself,
 * when the matcher couldn't find it. The link must be one of our own
 * recent posts (looked up in our media list, never fetched).
 */
export async function linkReel(input: {
  id: string;
  link: string;
}): Promise<ActionResult> {
  try {
    await requireAdmin();
    const { id, link } = z
      .strictObject({ id: Id, link: z.string().trim().max(300) })
      .parse(input);
    const code = igShortcode(link);
    if (!code)
      throw new UserError(
        "That doesn't look like an Instagram post link. Copy it from the post's Share menu.",
      );
    const row = await getReel(id);
    if (!row) throw new UserError(SAID.missing);
    if (row.igMediaId && !row.igGoneAt)
      throw new UserError(
        "This reel is already matched. Tap Not this one first.",
      );
    const go = graphOpts();
    if (!go) throw new UserError("Instagram isn't connected here.");
    const media = await recentMedia(go, 100);
    const hit = media.find(
      (m) =>
        m.permalink?.includes(`/${code}/`) && m.media_product_type === "REELS",
    );
    if (!hit)
      throw new UserError(
        "We couldn't find that reel in our last 100 posts. Is it a reel from @bendplaypassport?",
      );
    const at = hit.timestamp ? new Date(hit.timestamp) : null;
    const done = await setReelMedia(
      id,
      hit.id,
      hit.permalink ?? null,
      at && !Number.isNaN(at.getTime()) ? at : null,
    );
    if (done === "taken")
      throw new UserError("That post is already linked to another reel.");
    if (!done) throw new UserError("This reel was just matched. Reload.");
    refresh();
    return { ok: true };
  } catch (e) {
    return fail("linkReel", e);
  }
}

const PostId = z.number().int().positive();

/**
 * "Don't post this one": this week's reel post stays home, only while
 * it's still queued (the publisher hasn't started on it).
 */
export async function stopReelPostAction(
  postId: number,
): Promise<ActionResult> {
  try {
    await requireAdmin();
    if (!(await stopReelPost(PostId.parse(postId))))
      throw new UserError("It's already going up. Too late to stop it.");
    refresh();
    return { ok: true };
  } catch (e) {
    return fail("stopReelPost", e);
  }
}

/**
 * "Try again": the runbook's --at now, from James's phone. Only a post
 * that surely never went out, with its reel; the publisher's next run
 * checks its events again first.
 */
export async function retryReelPostAction(
  postId: number,
): Promise<ActionResult> {
  try {
    await requireAdmin();
    await retryReelPost(PostId.parse(postId)).catch((e: Error) => {
      if (e instanceof ReelPostError) throw new UserError(retryWords(e));
      throw e;
    });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail("retryReelPost", e);
  }
}

const retryWords = (e: Error) =>
  /may already be up/.test(e.message)
    ? "Check @bendplaypassport first. It may already be up."
    : "This one can't go again. Next week's will.";
