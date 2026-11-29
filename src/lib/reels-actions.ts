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
  setPosted,
  specOf,
} from "./reels/store";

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
    const row = await getReel(id);
    const spec = row && specOf(row);
    if (!row || !spec) throw new UserError(SAID.missing);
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
