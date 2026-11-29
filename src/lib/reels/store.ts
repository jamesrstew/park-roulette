import "server-only";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { reels } from "@/db/schema";
import { flagged, planRepublish, RepublishError, type Stored } from "./package";
import type { UpsertInput } from "./publish";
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
      postedAt: reels.postedAt,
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
 * Inserts or replaces a reel, under a row lock. Aborts if the version
 * moved since the publish read it; otherwise works out (on the locked row)
 * what carries over and refuses a posted reel or an unchanged flagged line
 * (lib/reels/package.ts planRepublish). Returns the files it replaced so
 * the caller can delete them.
 */
export async function upsertReel(
  o: UpsertInput,
): Promise<{ replaced: string[]; version: number; rewrote: number[] }> {
  return db.transaction(async (tx) => {
    const [old] = await tx
      .select({
        version: reels.version,
        status: reels.status,
        feedback: reels.feedback,
        spec: reels.spec,
        videoPath: reels.videoPath,
        coverPath: reels.coverPath,
      })
      .from(reels)
      .where(eq(reels.id, o.spec.id))
      .for("update");
    if ((old?.version ?? null) !== o.expectedVersion)
      throw new RepublishError(
        `${o.spec.id} changed while publishing (now version ${old?.version ?? "none"}): run it again`,
      );
    const plan = planRepublish(old ?? null, o.spec, o);
    const values = {
      week: o.week,
      topic: o.spec.topic ?? "",
      spec: o.spec,
      videoPath: o.videoPath,
      coverPath: o.coverPath,
      caption: o.spec.caption,
      version: plan.version,
      feedback: plan.feedback,
      rewrote: plan.rewrote,
      status: "ready" as const,
      postedAt: null,
      updatedAt: sql`now()`,
    };
    if (old) await tx.update(reels).set(values).where(eq(reels.id, o.spec.id));
    else await tx.insert(reels).values({ id: o.spec.id, ...values });
    const replaced = old
      ? [old.videoPath, old.coverPath].filter(
          (p) => p !== o.videoPath && p !== o.coverPath,
        )
      : [];
    return { replaced, version: plan.version, rewrote: plan.rewrote };
  });
}

/** What a re-publish starts from (it's checked again under a lock). */
export async function reelState(id: string): Promise<Stored | null> {
  const [row] = await db
    .select({
      version: reels.version,
      status: reels.status,
      feedback: reels.feedback,
      spec: reels.spec,
    })
    .from(reels)
    .where(eq(reels.id, id));
  return row ?? null;
}

export type FeedbackResult = "ok" | "missing" | "stale" | "no-line";

/**
 * Records James's verdict on lines of the version he was looking at.
 * "stale": a newer version has replaced it since (his verdict was on
 * lines that may have changed), "no-line": no such line in it.
 */
export async function setLineFeedback(
  id: string,
  version: number,
  verdicts: Record<number, { ok: boolean; note: string }>,
): Promise<FeedbackResult> {
  const row = await getReel(id);
  const spec = row && specOf(row);
  if (!row || !spec) return "missing";
  if (row.version !== version) return "stale";
  const ns = Object.keys(verdicts).map(Number);
  if (!ns.length || ns.some((n) => !spec.items.some((i) => i.n === n)))
    return "no-line";
  const patch = Object.fromEntries(
    Object.entries(verdicts).map(([n, v]) => [String(n), v]),
  );
  const done = await db
    .update(reels)
    .set({
      feedback: sql`${reels.feedback} || ${JSON.stringify(patch)}::jsonb`,
      updatedAt: sql`now()`,
    })
    .where(and(eq(reels.id, id), eq(reels.version, version)))
    .returning({ id: reels.id });
  return done.length ? "ok" : "stale";
}

export async function setPosted(id: string, posted: boolean): Promise<boolean> {
  const rows = await db
    .update(reels)
    .set({
      status: posted ? "posted" : "ready",
      // Marking it posted twice keeps the first time.
      postedAt: posted ? sql`coalesce(${reels.postedAt}, now())` : null,
      updatedAt: sql`now()`,
    })
    .where(eq(reels.id, id))
    .returning({ id: reels.id });
  return rows.length > 0;
}

/** Unposted reels with a line James flagged: the weekly run fixes these first. */
export async function pendingReels() {
  const rows = await db
    .select()
    .from(reels)
    .where(ne(reels.status, "posted"))
    .orderBy(desc(reels.week));
  return rows.flatMap((r) => {
    const spec = specOf(r);
    const lines = spec ? flagged(spec, r.feedback) : [];
    return lines.length
      ? [{ id: r.id, version: r.version, week: r.week, lines }]
      : [];
  });
}
