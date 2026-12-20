import type { TrendingPick } from "./music";
import "server-only";
import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import { reelInsights, reels, socialPosts } from "@/db/schema";
import {
  type AutoKind,
  canReplace,
  canReschedule,
  canSkip,
  hasReel,
  isAutoKind,
  neverWentOut,
  reelReport,
  reelSlot,
  type ReelPostBody,
  type SkipWhy,
} from "./autopost";
import { INSIGHT_DAYS, type ReelNumbers, type Unmatched } from "./insights";
import { flagged, planRepublish, RepublishError, type Stored } from "./package";
import type { ReelPostView } from "./post-status";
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

/** Every reel row for a week (the scheduled run's "already made?" check). */
export async function reelsOfWeek(week: string): Promise<ReelRow[]> {
  return db.select().from(reels).where(eq(reels.week, week));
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
      igMediaId: reels.igMediaId,
      igGoneAt: reels.igGoneAt,
      auto: reels.auto,
    })
    .from(reels)
    .orderBy(desc(reels.week), desc(reels.createdAt))
    .limit(limit);
}

/**
 * The lines earlier pairing reels wrote (all but `exceptId`'s): place
 * lines by Google place id, play lines by park slug, newest first. The
 * Monday run's Claude reads them and reel:lines drops a line too like
 * one (lib/reels/pairing-lines.ts pastProblems).
 */
export async function pastPairingLines(exceptId: string): Promise<{
  place: Record<string, string[]>;
  play: Record<string, string[]>;
}> {
  const rows = await db
    .select({ id: reels.id, spec: reels.spec })
    .from(reels)
    // Only the reels people saw (one skipped for its carousel never
    // went out), from the last year.
    .where(
      sql`${reels.id} like '%-pairing' and ${reels.id} <> ${exceptId}
        and ${reels.postedAt} is not null
        and ${reels.postedAt} > now() - interval '365 days'`,
    )
    .orderBy(desc(reels.week));
  const out = {
    place: {} as Record<string, string[]>,
    play: {} as Record<string, string[]>,
  };
  for (const r of rows) {
    const spec = specOf(r);
    for (const it of spec?.items ?? []) {
      if (!it.pair) continue;
      if (it.aboutLine) (out.place[it.pair.placeId] ??= []).push(it.aboutLine);
      if (it.playLine) (out.play[it.pair.parkSlug] ??= []).push(it.playLine);
    }
  }
  return out;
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
  return db.transaction((tx) => writeReel(tx, o, false));
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The reels row's insert-or-replace (the caller holds the transaction). */
async function writeReel(
  tx: Tx,
  o: UpsertInput,
  auto: boolean,
): Promise<{ replaced: string[]; version: number; rewrote: number[] }> {
  const [old] = await tx
    .select({
      version: reels.version,
      status: reels.status,
      feedback: reels.feedback,
      spec: reels.spec,
      videoPath: reels.videoPath,
      coverPath: reels.coverPath,
      auto: reels.auto,
    })
    .from(reels)
    .where(eq(reels.id, o.spec.id))
    .for("update");
  if ((old?.version ?? null) !== o.expectedVersion)
    throw new RepublishError(
      `${o.spec.id} changed while publishing (now version ${old?.version ?? "none"}): run it again`,
    );
  if (old && old.auto !== auto)
    throw new RepublishError(
      auto
        ? `${o.spec.id} is a reel James posts by hand: it can't become an automatic one`
        : `${o.spec.id} posts by itself (reel:publish --auto): it can't be emailed to James`,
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
    auto,
    // Set once James's email for this version goes out (markEmailed). An
    // automatic reel is never emailed, so it's marked as it's written.
    emailedAt: auto ? sql`now()` : null,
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
}

// --- The automatic reels' Instagram posts (lib/reels/autopost.ts) ----------

/**
 * A week's reel post of a kind (never a replaced one), locked inside a
 * transaction: the list reel's Thursday, the pairing reel's Monday.
 */
async function reelPostRow(
  tx: Tx | typeof db,
  week: string,
  lock: boolean,
  kind: AutoKind = "list",
) {
  const q = tx
    .select()
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.kind, "reel"),
        eq(socialPosts.slotDate, reelSlot(week, kind).slotDate),
        ne(socialPosts.status, "replaced"),
      ),
    );
  const [row] = await (lock ? q.for("update") : q);
  return row ?? null;
}

const postView = (row: typeof socialPosts.$inferSelect): ReelPostView => ({
  id: row.id,
  status: row.status,
  reason: row.reason,
  publishAt: row.publishAt,
  slotDate: row.slotDate,
  body: row.body as ReelPostBody,
  report: row.report,
});

/** A week's reel post, as check-week, the runbook and /admin read it. */
export async function reelPost(
  week: string,
  kind: AutoKind = "list",
): Promise<(ReelPostView & { body: ReelPostBody }) | null> {
  const row = await reelPostRow(db, week, false, kind);
  return row ? (postView(row) as ReelPostView & { body: ReelPostBody }) : null;
}

/**
 * Keeps a trending song picked on the Mac (music.ts TrendingPick) on this
 * week's reel post, only while it's still queued and has no song yet.
 * True when it was kept.
 */
export async function setReelPick(
  week: string,
  kind: AutoKind,
  pick: TrendingPick,
  /** The post and render the list was read for (a re-publish isn't it). */
  expect?: { postId: number; reelId: string | null },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const row = await reelPostRow(tx, week, true, kind);
    if (!row || row.status !== "queued") return false;
    if (
      expect &&
      (row.id !== expect.postId ||
        ((row.body as { reelId?: string }).reelId ?? null) !== expect.reelId)
    )
      return false;
    const report = (row.report ?? {}) as { audio?: unknown };
    if (report.audio !== undefined) return false;
    await tx
      .update(socialPosts)
      .set({
        report: sql`coalesce(${socialPosts.report}, '{}'::jsonb) || ${JSON.stringify({ pick })}::jsonb`,
        updatedAt: new Date(),
      })
      .where(eq(socialPosts.id, row.id));
    return true;
  });
}

/** Each automatic reel's Instagram post (/admin/reels): by reel id. */
export async function reelPostsById(
  ids: readonly string[],
): Promise<Map<string, ReelPostView>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select()
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.kind, "reel"),
        ne(socialPosts.status, "replaced"),
        inArray(sql`${socialPosts.body} ->> 'reelId'`, [...ids]),
      ),
    );
  return new Map(
    rows.map((r) => [(r.body as { reelId: string }).reelId, postView(r)]),
  );
}

export class ReelPostError extends Error {
  override name = "ReelPostError";
}

/**
 * `reel:publish --auto`: the reels row (auto, never emailed) and its
 * Instagram post, in one transaction. The post is new, or this week's
 * post replaced in place while it's still queued (or a thin week's skip;
 * with --at now, one that never went out). Anything further along is
 * refused before the reels row is touched.
 */
export async function upsertAutoReel(
  o: UpsertInput & {
    specHash: string;
    seconds: number;
    /** --at now: goes at the next cron run, not Thursday at 7:45 pm. */
    publishAt?: Date;
  },
): Promise<{
  replaced: string[];
  version: number;
  rewrote: number[];
  postId: number;
}> {
  const kind = o.spec.kind;
  if (!isAutoKind(kind))
    throw new Error("Only a list or pairing reel posts by itself (--auto)");
  // A pairing reel replaces only a queued one, and never goes "now": a
  // fresh render can't bring back one that gave way to its carousel.
  if (kind === "pairing" && o.publishAt) noPairingResend(kind);
  return db.transaction(async (tx) => {
    const post = await reelPostRow(tx, o.week, true, kind);
    if (kind === "pairing" && post && post.status !== "queued")
      throw new ReelPostError(
        `this week's pairing reel post (${post.id}) is ${post.status}: a pairing reel is replaced only while it's queued (its carousel goes in its place)`,
      );
    if (!canReplace(post, { now: !!o.publishAt }))
      throw new ReelPostError(
        reelReport(post!.report).unconfirmed
          ? `this week's reel post (${post!.id}) may already be up (its publish never answered): check @bendplaypassport first. Don't resend.`
          : `this week's reel post (${post!.id}) is ${post!.status}, so it can't be replaced${neverWentOut(post!) ? " (add --at now to send a new one)" : ""}`,
      );
    const r = await writeReel(tx, o, true);
    const slot = reelSlot(o.week, kind);
    const body: ReelPostBody = {
      reelId: o.spec.id,
      version: r.version,
      video: o.videoPath,
      cover: o.coverPath,
      specHash: o.specHash,
      seconds: o.seconds,
    };
    const values = {
      publishAt: o.publishAt ?? slot.publishAt,
      status: "queued",
      body,
      spec: o.spec,
      media: [],
      caption: o.spec.caption,
      // Songs tried before stay counted (never one twice in 8 reels), and
      // every container it had is kept (each is asked before a new one).
      report: {
        errors: [],
        warnings: [],
        tried: reelReport(post?.report).tried ?? [],
        previous: previousOf(post),
      },
      childIds: null,
      containerId: null,
      igMediaId: null,
      reason: null,
      publishedAt: null,
      updatedAt: sql`now()`,
    };
    if (post) {
      await tx
        .update(socialPosts)
        .set(values)
        .where(eq(socialPosts.id, post.id));
      return { ...r, postId: post.id };
    }
    const [row] = await tx
      .insert(socialPosts)
      .values({
        kind: "reel",
        slotDate: slot.slotDate,
        origin: "mac",
        ...values,
      })
      .returning({ id: socialPosts.id });
    return { ...r, postId: row.id };
  });
}

/**
 * `reel:publish --auto --skip "<reason>"`: no reel this week (a thin
 * week), recorded as a skipped reel post, so the server's Thursday check
 * knows the week was decided. Over nothing, or over a queued post.
 */
export async function skipReelWeek(
  week: string,
  reason: string,
  why: SkipWhy = "thin",
  kind: AutoKind = "list",
): Promise<number> {
  return db.transaction(async (tx) => {
    const post = await reelPostRow(tx, week, true, kind);
    if (!canSkip(post))
      throw new ReelPostError(
        `this week's reel post (${post!.id}) is ${post!.status}, so it can't be skipped now`,
      );
    const text = reason.trim().slice(0, 300) || "No reel this week.";
    if (post) {
      await tx
        .update(socialPosts)
        .set({
          status: "skipped",
          reason: text,
          report: { ...reelReport(post.report), why },
          updatedAt: sql`now()`,
        })
        .where(eq(socialPosts.id, post.id));
      return post.id;
    }
    const slot = reelSlot(week, kind);
    const body: ReelPostBody = { skip: true, week };
    const [row] = await tx
      .insert(socialPosts)
      .values({
        kind: "reel",
        slotDate: slot.slotDate,
        publishAt: slot.publishAt,
        origin: "mac",
        status: "skipped",
        reason: text,
        body,
        spec: {},
        report: { errors: [], warnings: [], why },
      })
      .returning({ id: socialPosts.id });
    return row.id;
  });
}

/**
 * `reel:publish --auto --at now` (the runbook): this week's reel post that
 * never went out (skipped, failed, a dry run or staged) goes at the next
 * cron run, as it is. Its facts are checked again before it's made.
 */
export async function rescheduleReel(
  week: string,
  now = new Date(),
  kind: AutoKind = "list",
): Promise<number> {
  noPairingResend(kind);
  return db.transaction(async (tx) => {
    const post = await reelPostRow(tx, week, true, kind);
    if (!post) throw new ReelPostError("there's no reel post this week");
    if (!canReschedule(post))
      throw new ReelPostError(
        reelReport(post.report).unconfirmed
          ? `this week's reel post (${post.id}) may already be up (its publish never answered): check @bendplaypassport first. Don't resend.`
          : `this week's reel post (${post.id}) is ${post.status}${hasReel(post.body) ? "" : " with no reel"}: only one that never went out, with its reel, can go again`,
      );
    const rep = reelReport(post.report);
    await tx
      .update(socialPosts)
      .set({
        status: "queued",
        publishAt: now,
        containerId: null,
        childIds: null,
        reason: null,
        // Its old containers stay on record: each is asked before a new one.
        report: {
          ...rep,
          previous: previousOf(post),
          staged: undefined,
          why: undefined,
        },
        updatedAt: sql`now()`,
      })
      .where(eq(socialPosts.id, post.id));
    return post.id;
  });
}

/** A post's containers so far (its report's, and the current one). */
function previousOf(
  post: { containerId: string | null; report: unknown } | null,
): string[] {
  if (!post) return [];
  const ids = reelReport(post.report).previous ?? [];
  return [
    ...new Set([...ids, ...(post.containerId ? [post.containerId] : [])]),
  ];
}

/**
 * /admin/reels "Don't post this one": this week's post, only while it's
 * still queued (in one statement, so it can't race the server's claim).
 * False: it's no longer queued (going up, or out).
 */
export async function stopReelPost(postId: number): Promise<boolean> {
  const rows = await db
    .update(socialPosts)
    .set({
      status: "skipped",
      reason: "James said not this one.",
      report: sql`coalesce(${socialPosts.report}, '{}'::jsonb) || '{"why":"james"}'::jsonb`,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(socialPosts.id, postId),
        eq(socialPosts.kind, "reel"),
        eq(socialPosts.status, "queued"),
      ),
    )
    .returning({ id: socialPosts.id });
  return rows.length > 0;
}

/**
 * /admin/reels "Try again": the runbook's --at now from James's phone,
 * for this post (only one that surely never went out, with its reel).
 */
export async function retryReelPost(postId: number, now = new Date()) {
  const [row] = await db
    .select({ body: socialPosts.body, kind: socialPosts.kind })
    .from(socialPosts)
    .where(eq(socialPosts.id, postId));
  const week = row?.kind === "reel" && hasReel(row.body) ? row.body : null;
  if (!week) throw new ReelPostError("that isn't a reel post with a reel");
  const reel = await getReel(week.reelId);
  if (!reel) throw new ReelPostError("its reel is gone");
  const kind = specOf(reel)?.kind;
  return rescheduleReel(reel.week, now, isAutoKind(kind) ? kind : "list");
}

/** A pairing reel is never sent again: its carousel goes in its place. */
function noPairingResend(kind: AutoKind) {
  if (kind === "pairing")
    throw new ReelPostError(
      "a pairing reel isn't sent again: when it can't go, its carousel goes in its place",
    );
}

/**
 * The week's park pairings carousel (social_posts, kind mashup, on its
 * Monday; never a replaced one): what a pairing reel is drafted from
 * (lib/reels/pairing.ts pairingSource), and whether it's still queued.
 */
export async function pairingCarousel(week: string) {
  const [row] = await db
    .select({
      id: socialPosts.id,
      kind: socialPosts.kind,
      status: socialPosts.status,
      spec: socialPosts.spec,
      createdAt: socialPosts.createdAt,
      slotDate: socialPosts.slotDate,
    })
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.kind, "mashup"),
        eq(socialPosts.slotDate, reelSlot(week, "pairing").slotDate),
        ne(socialPosts.status, "replaced"),
      ),
    );
  return row ?? null;
}

/** James's email for this version went out. */
export async function markEmailed(id: string, version: number) {
  await db
    .update(reels)
    .set({ emailedAt: sql`now()` })
    .where(and(eq(reels.id, id), eq(reels.version, version)));
}

/**
 * Reels saved but never emailed (the email failed after the save), not
 * yet posted: the scheduled run sends them again (scripts/reels/emails.mts).
 */
export async function unemailedReels() {
  return db
    .select({
      id: reels.id,
      spec: reels.spec,
      version: reels.version,
      rewrote: reels.rewrote,
    })
    .from(reels)
    .where(
      and(
        eq(reels.status, "ready"),
        isNull(reels.emailedAt),
        // An automatic reel is never emailed (it isn't James's to post).
        eq(reels.auto, false),
      ),
    );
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

/**
 * James's "We posted it!". Never on an automatic reel: the publisher marks
 * it posted when its Instagram post goes out (markAutoPosted).
 */
export async function setPosted(id: string, posted: boolean): Promise<boolean> {
  const rows = await db
    .update(reels)
    .set({
      status: posted ? "posted" : "ready",
      // Marking it posted twice keeps the first time.
      postedAt: posted ? sql`coalesce(${reels.postedAt}, now())` : null,
      updatedAt: sql`now()`,
    })
    .where(and(eq(reels.id, id), eq(reels.auto, false)))
    .returning({ id: reels.id });
  return rows.length > 0;
}

/**
 * An automatic reel's Instagram post went out (lib/social/store.ts): the
 * reels row is posted, with its media id, link and time when Meta gave
 * them (null media id: Meta's answer was lost, and the caption matcher
 * may still find it). "taken": that media is already another reel's.
 */
export async function markAutoPosted(
  id: string,
  m: { mediaId: string | null; permalink: string | null; at: Date | null },
): Promise<boolean | "taken"> {
  try {
    const rows = await db
      .update(reels)
      .set({
        status: "posted",
        postedAt: sql`coalesce(${reels.postedAt}, now())`,
        ...(m.mediaId
          ? {
              igMediaId: m.mediaId,
              igPermalink: m.permalink,
              igPostedAt: m.at,
              igGoneAt: null,
            }
          : {}),
        updatedAt: sql`now()`,
      })
      .where(and(eq(reels.id, id), eq(reels.auto, true)))
      .returning({ id: reels.id });
    return rows.length > 0;
  } catch (e) {
    if (uniqueViolation(e)) return "taken";
    throw e;
  }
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

// --- Instagram insights (scripts/reels/insights.mts) -------------------------

/**
 * Reels not yet matched to their Instagram media: posted ones, and ready
 * ones too (James may post without tapping Posted; a match never changes
 * the status). Each knows the next reel of its kind, which ends its window.
 */
export async function unmatchedReels(): Promise<Unmatched[]> {
  const rows = await db
    .select({
      id: reels.id,
      spec: reels.spec,
      caption: reels.caption,
      createdAt: reels.createdAt,
      postedAt: reels.postedAt,
      status: reels.status,
      igMediaId: reels.igMediaId,
      igRejected: reels.igRejected,
      auto: reels.auto,
    })
    .from(reels)
    .orderBy(reels.createdAt);
  const kindOf = (r: (typeof rows)[number]) => specOf(r)?.kind ?? "countdown";
  return rows.flatMap((r, i) => {
    if (r.igMediaId || r.status === "draft") return [];
    // An automatic reel knows its media from the post itself; only one
    // that went out with Meta's answer lost is matched by its caption.
    if (r.auto && r.status !== "posted") return [];
    const next = rows.slice(i + 1).find((x) => kindOf(x) === kindOf(r));
    return [
      {
        id: r.id,
        kind: kindOf(r),
        caption: r.caption,
        createdAt: r.createdAt,
        postedAt: r.status === "posted" ? r.postedAt : null,
        nextCreatedAt: next?.createdAt ?? null,
        rejected: r.igRejected,
      },
    ];
  });
}

/** Media ids already matched to a reel (never matched twice). */
export async function matchedMedia(): Promise<Set<string>> {
  const rows = await db
    .select({ m: reels.igMediaId })
    .from(reels)
    .where(isNotNull(reels.igMediaId));
  return new Set(rows.map((r) => r.m!));
}

const uniqueViolation = (e: unknown) =>
  (e as { code?: string; cause?: { code?: string } })?.code === "23505" ||
  (e as { cause?: { code?: string } })?.cause?.code === "23505";

/**
 * Records a match, only while the reel has none (a second run is a no-op).
 * "taken": that media is already another reel's.
 */
export async function setReelMedia(
  id: string,
  mediaId: string,
  permalink: string | null,
  /** When the Reel went up on Instagram (its timestamp), when known. */
  postedOnIg: Date | null = null,
): Promise<boolean | "taken"> {
  try {
    const done = await db
      .update(reels)
      .set({
        igMediaId: mediaId,
        igPermalink: permalink,
        igPostedAt: postedOnIg,
        igGoneAt: null,
      })
      // A match only while there is none, or the matched Reel is gone (a
      // relink); in one statement, so two runs can't both win.
      .where(
        and(
          eq(reels.id, id),
          or(isNull(reels.igMediaId), isNotNull(reels.igGoneAt)),
        ),
      )
      .returning({ id: reels.id });
    return done.length > 0;
  } catch (e) {
    if (uniqueViolation(e)) return "taken";
    throw e;
  }
}

/**
 * "Not this one": forgets a reel's match and its numbers, and never
 * matches that media to it again.
 */
export async function unmatchReel(id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ m: reels.igMediaId })
      .from(reels)
      .where(eq(reels.id, id))
      .for("update");
    if (!row?.m) return false;
    await tx
      .delete(reelInsights)
      .where(
        and(eq(reelInsights.reelId, id), eq(reelInsights.igMediaId, row.m)),
      );
    await tx
      .update(reels)
      .set({
        igMediaId: null,
        igPermalink: null,
        igPostedAt: null,
        igGoneAt: null,
        igRejected: sql`${reels.igRejected} || ${JSON.stringify([row.m])}::jsonb`,
      })
      .where(eq(reels.id, id));
    return true;
  });
}

/** Meta says the matched Reel is gone: stop reading it. */
export async function markMediaGone(id: string): Promise<void> {
  await db
    .update(reels)
    .set({ igGoneAt: sql`now()` })
    .where(eq(reels.id, id));
}

/** Matched reels still worth reading (within INSIGHT_DAYS, not gone). */
export async function reelsToMeasure(now = new Date()) {
  const since = new Date(now.getTime() - INSIGHT_DAYS * 86_400_000);
  return db
    .select({ id: reels.id, igMediaId: reels.igMediaId })
    .from(reels)
    .where(
      and(
        isNotNull(reels.igMediaId),
        isNull(reels.igGoneAt),
        sql`coalesce(${reels.igPostedAt}, ${reels.postedAt}, ${reels.createdAt}) >= ${since.toISOString()}::timestamptz`,
      ),
    ) as Promise<{ id: string; igMediaId: string }[]>;
}

export async function saveReelInsights(
  reelId: string,
  igMediaId: string,
  metrics: ReelNumbers,
): Promise<void> {
  await db.insert(reelInsights).values({ reelId, igMediaId, metrics });
}

export type ReelStats = { metrics: ReelNumbers; fetchedAt: Date };

/** Each reel's newest snapshot. */
export async function latestInsights(
  ids: readonly string[],
): Promise<Map<string, ReelStats>> {
  if (!ids.length) return new Map();
  const rows = await db
    .selectDistinctOn([reelInsights.reelId], {
      reelId: reelInsights.reelId,
      metrics: reelInsights.metrics,
      fetchedAt: reelInsights.fetchedAt,
    })
    .from(reelInsights)
    // Only the reel's current Reel (not one it was matched to by mistake).
    .innerJoin(
      reels,
      and(
        eq(reels.id, reelInsights.reelId),
        eq(reels.igMediaId, reelInsights.igMediaId),
      ),
    )
    .where(inArray(reelInsights.reelId, [...ids]))
    .orderBy(reelInsights.reelId, desc(reelInsights.fetchedAt));
  return new Map(
    rows.map((r) => [
      r.reelId,
      { metrics: r.metrics as ReelNumbers, fetchedAt: r.fetchedAt },
    ]),
  );
}

/** Reels are compared at the same age: their numbers a week after posting. */
export const COMPARE_DAYS = 7;

/**
 * Each reel's numbers as of `days` after its Reel went up (its Instagram
 * time, else when James tapped Posted): its first snapshot between day
 * `days` and two days later, of its current Reel. None when it's younger,
 * or wasn't read in that window (a late reading isn't the same age).
 */
export async function numbersAtAge(
  ids: readonly string[],
  days = COMPARE_DAYS,
): Promise<Map<string, ReelNumbers>> {
  if (!ids.length) return new Map();
  const rows = await db
    .selectDistinctOn([reelInsights.reelId], {
      reelId: reelInsights.reelId,
      metrics: reelInsights.metrics,
    })
    .from(reelInsights)
    .innerJoin(
      reels,
      and(
        eq(reels.id, reelInsights.reelId),
        eq(reels.igMediaId, reelInsights.igMediaId),
      ),
    )
    .where(
      and(
        inArray(reelInsights.reelId, [...ids]),
        sql`${reelInsights.fetchedAt} >= coalesce(${reels.igPostedAt}, ${reels.postedAt}, ${reels.createdAt}) + make_interval(days => ${days})`,
        sql`${reelInsights.fetchedAt} < coalesce(${reels.igPostedAt}, ${reels.postedAt}, ${reels.createdAt}) + make_interval(days => ${days + 2})`,
      ),
    )
    .orderBy(reelInsights.reelId, reelInsights.fetchedAt);
  return new Map(rows.map((r) => [r.reelId, r.metrics as ReelNumbers]));
}

export type PostedReel = {
  id: string;
  week: string;
  topic: string;
  kind: string;
  title: string;
  /** When it went up: Instagram's time once matched, else when James said. */
  postedAt: Date | null;
  permalink: string | null;
  stats: ReelStats | null;
};

/**
 * The last posted reels with their newest numbers, newest first: the
 * growth digest's Reels section and the weekly run's topic check.
 */
export async function postedReels(limit = 8): Promise<PostedReel[]> {
  const rows = await db
    .select({
      id: reels.id,
      week: reels.week,
      topic: reels.topic,
      spec: reels.spec,
      postedAt: reels.postedAt,
      igPostedAt: reels.igPostedAt,
      permalink: reels.igPermalink,
    })
    .from(reels)
    .where(eq(reels.status, "posted"))
    .orderBy(desc(reels.week), desc(reels.postedAt))
    .limit(limit);
  const stats = await latestInsights(rows.map((r) => r.id));
  return rows.map((r) => {
    const spec = specOf(r);
    return {
      id: r.id,
      week: r.week,
      topic: r.topic,
      kind: spec?.kind ?? "countdown",
      title: spec ? spec.title.replace(/\*/g, "").replace(/\n/g, " ") : r.topic,
      postedAt: r.igPostedAt ?? r.postedAt,
      permalink: r.permalink,
      stats: stats.get(r.id) ?? null,
    };
  });
}
