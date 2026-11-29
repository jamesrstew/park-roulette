import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { reels } from "@/db/schema";
import type { Feedback } from "./package";
import { parseSpec, type ReelSpec } from "./spec";

/**
 * The reels table (our own marketing videos; no one's data). Read by
 * /admin/reels, written by scripts/reels/publish.mts and James's
 * per-line feedback (lib/reels-actions.ts).
 */

export type ReelRow = typeof reels.$inferSelect;

export async function getReel(id: string): Promise<ReelRow | null> {
  const [row] = await db.select().from(reels).where(eq(reels.id, id));
  return row ?? null;
}

export async function listReels(limit = 30) {
  return db
    .select({
      id: reels.id,
      week: reels.week,
      topic: reels.topic,
      status: reels.status,
      version: reels.version,
      feedback: reels.feedback,
      spec: reels.spec,
      updatedAt: reels.updatedAt,
    })
    .from(reels)
    .orderBy(desc(reels.week), desc(reels.createdAt))
    .limit(limit);
}

/** The stored spec, or null if it no longer parses. */
export function specOf(row: Pick<ReelRow, "spec">): ReelSpec | null {
  const r = parseSpec(row.spec);
  return r.ok ? r.spec : null;
}

/**
 * Inserts or replaces a reel. A re-publish bumps the version, keeps James's
 * feedback on lines that didn't change (and clears it on lines that did),
 * and returns the files it replaced so the caller can delete them.
 */
export async function upsertReel(o: {
  spec: ReelSpec;
  week: string;
  videoPath: string;
  coverPath: string;
  version: number;
  feedback: Feedback;
}): Promise<{ replaced: string[] }> {
  return db.transaction(async (tx) => {
    const [old] = await tx
      .select({ videoPath: reels.videoPath, coverPath: reels.coverPath })
      .from(reels)
      .where(eq(reels.id, o.spec.id))
      .for("update");
    const values = {
      week: o.week,
      topic: o.spec.topic ?? "",
      spec: o.spec,
      videoPath: o.videoPath,
      coverPath: o.coverPath,
      caption: o.spec.caption,
      version: o.version,
      feedback: o.feedback,
      status: "ready" as const,
      postedAt: null,
      updatedAt: sql`now()`,
    };
    await tx
      .insert(reels)
      .values({ id: o.spec.id, ...values })
      .onConflictDoUpdate({ target: reels.id, set: values });
    const replaced = old
      ? [old.videoPath, old.coverPath].filter(
          (p) => p !== o.videoPath && p !== o.coverPath,
        )
      : [];
    return { replaced };
  });
}

/** The current version and feedback (a re-publish starts from them). */
export async function reelState(id: string) {
  const [row] = await db
    .select({
      version: reels.version,
      feedback: reels.feedback,
      spec: reels.spec,
    })
    .from(reels)
    .where(eq(reels.id, id));
  return row ?? null;
}

/** Records James's verdict on one line. False if there's no such reel or line. */
export async function setLineFeedback(
  id: string,
  n: number,
  verdict: { ok: boolean; note: string },
): Promise<boolean> {
  const row = await getReel(id);
  const spec = row && specOf(row);
  if (!spec || !spec.items.some((i) => i.n === n)) return false;
  await db
    .update(reels)
    .set({
      feedback: sql`${reels.feedback} || ${JSON.stringify({ [String(n)]: verdict })}::jsonb`,
      updatedAt: sql`now()`,
    })
    .where(eq(reels.id, id));
  return true;
}

export async function setPosted(id: string, posted: boolean): Promise<boolean> {
  const rows = await db
    .update(reels)
    .set({
      status: posted ? "posted" : "ready",
      postedAt: posted ? sql`now()` : null,
      updatedAt: sql`now()`,
    })
    .where(eq(reels.id, id))
    .returning({ id: reels.id });
  return rows.length > 0;
}
