"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import {
  type ActionResult,
  fail,
  requireAdmin,
  UserError,
} from "./action-utils";
import { setLineFeedback, setPosted } from "./reels/store";

/**
 * /admin/reels/<id>: James's verdict on each line (a check, or a note on
 * what isn't true for us) and "Mark posted". Admins signed in with a code
 * only (requireAdmin), like every /admin switch.
 */

const Id = z.string().regex(/^[a-z0-9][a-z0-9-]{2,60}$/);

const Verdict = z.strictObject({
  id: Id,
  n: z.number().int().min(1).max(5),
  ok: z.boolean(),
  note: z.string().trim().max(500, "Keep the note under 500 characters"),
});

export async function saveReelLine(input: {
  id: string;
  n: number;
  ok: boolean;
  note: string;
}): Promise<ActionResult> {
  try {
    await requireAdmin();
    const v = Verdict.parse(input);
    if (!v.ok && !v.note)
      throw new UserError("Tell us what's not right, so we can fix it.");
    const done = await setLineFeedback(v.id, v.n, {
      ok: v.ok,
      note: v.ok ? "" : v.note,
    });
    if (!done) throw new UserError("That reel isn't here anymore.");
    refresh();
    return { ok: true };
  } catch (e) {
    return fail("saveReelLine", e);
  }
}

export async function markReelPosted(
  id: string,
  posted: boolean,
): Promise<ActionResult> {
  try {
    await requireAdmin();
    const done = await setPosted(Id.parse(id), z.boolean().parse(posted));
    if (!done) throw new UserError("That reel isn't here anymore.");
    refresh();
    return { ok: true };
  } catch (e) {
    return fail("markReelPosted", e);
  }
}
