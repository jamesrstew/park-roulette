import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { newsSettings, socialPosts } from "@/db/schema";
import type { GraphOpts } from "./graph";

/**
 * Instagram's switches and environment, and the /admin read. No rendering
 * here (sharp and next/og stay out of every page that imports this).
 */

export type SocialSettings = {
  enabled: boolean;
  dryRun: boolean;
};

export async function getSocialSettings(): Promise<SocialSettings> {
  // Only the id: an insert through the schema names every column, so code
  // deployed before a column's migration would fail here (raw SQL doesn't).
  await db.execute(
    sql`insert into news_settings (id) values (1) on conflict do nothing`,
  );
  const [s] = await db
    .select({
      enabled: newsSettings.socialEnabled,
      dryRun: newsSettings.socialDryRun,
    })
    .from(newsSettings)
    .where(eq(newsSettings.id, 1));
  return s;
}

export async function setSocialSettings(
  patch: Partial<SocialSettings>,
): Promise<void> {
  await getSocialSettings();
  await db
    .update(newsSettings)
    .set({
      ...(patch.enabled !== undefined ? { socialEnabled: patch.enabled } : {}),
      ...(patch.dryRun !== undefined ? { socialDryRun: patch.dryRun } : {}),
      updatedAt: sql`now()`,
    })
    .where(eq(newsSettings.id, 1));
}

export const REELS_MODES = ["off", "stage", "live"] as const;
export type ReelsMode = (typeof REELS_MODES)[number];

/** REELS_MODE in the environment, when it's one of the three (it wins). */
export function reelsModeEnv(): ReelsMode | null {
  const v = (process.env.REELS_MODE ?? "").toLowerCase();
  return (REELS_MODES as readonly string[]).includes(v)
    ? (v as ReelsMode)
    : null;
}

/** /admin's stored mode (stage when it can't be read). */
async function storedReelsMode(): Promise<ReelsMode> {
  try {
    await getSocialSettings();
    const [s] = await db
      .select({ mode: newsSettings.reelsMode })
      .from(newsSettings)
      .where(eq(newsSettings.id, 1));
    return (REELS_MODES as readonly string[]).includes(s?.mode ?? "")
      ? (s.mode as ReelsMode)
      : "stage";
  } catch {
    // Code that runs before its migration (no reels_mode column yet) must
    // never break the rest of the publisher: practice, the safe default.
    return "stage";
  }
}

export type ReelsState = {
  /** What /admin says. */
  stored: ReelsMode;
  /** REELS_MODE in Vercel, which wins (null: not set). */
  env: ReelsMode | null;
  /** The Instagram dry run is on: a reel goes no further than stage. */
  dryRun: boolean;
  /** What the publisher does. */
  effective: ReelsMode;
};

/** The effective mode: REELS_MODE over /admin, and dry run caps it at stage. */
export function effectiveReelsMode(o: {
  stored: ReelsMode;
  env: ReelsMode | null;
  dryRun: boolean;
}): ReelsMode {
  const m = o.env ?? o.stored;
  return o.dryRun && m === "live" ? "stage" : m;
}

/**
 * The weekly reel's mode (docs/reels.md, "Posting"): off leaves reel
 * posts alone, stage ("Practice" on /admin) makes the real container
 * (with its music) and stops before media_publish, live posts.
 * REELS_MODE overrides /admin, and the Instagram dry run caps it at stage.
 */
export async function reelsState(dryRun?: boolean): Promise<ReelsState> {
  const [stored, dry] = await Promise.all([
    storedReelsMode(),
    dryRun ?? getSocialSettings().then((s) => s.dryRun),
  ]);
  const env = reelsModeEnv();
  return {
    stored,
    env,
    dryRun: dry,
    effective: effectiveReelsMode({ stored, env, dryRun: dry }),
  };
}

/**
 * Bend family news (lib/social/bend-news.ts) has its own switch on /admin,
 * off until James turns it on. Off: the routine's drafts are refused and a
 * queued news post is skipped. "unknown" when it can't be read (a database
 * hiccup, or code running before migration 0041): callers fail closed for
 * that run only (nothing stored, nothing posted, nothing marked skipped)
 * and the next run reads it again.
 */
export async function bendNewsState(): Promise<"on" | "off" | "unknown"> {
  try {
    await getSocialSettings();
    const [s] = await db
      .select({ on: newsSettings.bendNewsOn })
      .from(newsSettings)
      .where(eq(newsSettings.id, 1));
    return s?.on === true ? "on" : "off";
  } catch {
    return "unknown";
  }
}

/** Is Bend family news on right now? (Unknown counts as no.) */
export async function getBendNewsOn(): Promise<boolean> {
  return (await bendNewsState()) === "on";
}

export async function setBendNewsOn(on: boolean): Promise<void> {
  await getSocialSettings();
  await db
    .update(newsSettings)
    .set({ bendNewsOn: on, updatedAt: sql`now()` })
    .where(eq(newsSettings.id, 1));
}

/**
 * Season draws (lib/season.ts isDraw) on what we recommend: posts, reels,
 * the email and the Friday text sell only what's worth the trip in the
 * outing's month. Off until James turns it on in /admin; off (or
 * unreadable, as before migration 0043) means today's behavior exactly.
 */
export async function seasonDrawsState(): Promise<"on" | "off" | "unknown"> {
  try {
    // A plain read (no insert): no settings row yet means off.
    const [s] = await db
      .select({ on: newsSettings.seasonDrawsOn })
      .from(newsSettings)
      .where(eq(newsSettings.id, 1));
    return s?.on === true ? "on" : "off";
  } catch (e) {
    // The column itself missing (code deployed before migration 0043)
    // means it was never turned on: off, never a skipped make.
    if ((e as { code?: string })?.code === "42703") return "off";
    return "unknown";
  }
}

/** Are season draws on? (Unknown counts as off: today's behavior.) */
export async function getSeasonDrawsOn(): Promise<boolean> {
  return (await seasonDrawsState()) === "on";
}

/** Turning it either way also starts the weekly preview over (3 more). */
export async function setSeasonDrawsOn(on: boolean): Promise<void> {
  await getSocialSettings();
  await db
    .update(newsSettings)
    .set({
      seasonDrawsOn: on,
      seasonDigestUntil: null,
      updatedAt: sql`now()`,
    })
    .where(eq(newsSettings.id, 1));
}

/** The weekly preview's last day (null: not started since the switch moved). */
export async function getSeasonDigestUntil(): Promise<string | null> {
  const [s] = await db
    .select({ until: newsSettings.seasonDigestUntil })
    .from(newsSettings)
    .where(eq(newsSettings.id, 1));
  return s?.until ?? null;
}

export async function setSeasonDigestUntil(day: string): Promise<void> {
  await getSocialSettings();
  await db
    .update(newsSettings)
    .set({ seasonDigestUntil: day })
    .where(eq(newsSettings.id, 1));
}

/** The mode the publisher uses now. */
export async function getReelsMode(dryRun?: boolean): Promise<ReelsMode> {
  return (await reelsState(dryRun)).effective;
}

export async function setReelsMode(mode: ReelsMode): Promise<void> {
  await getSocialSettings();
  await db
    .update(newsSettings)
    .set({ reelsMode: mode, updatedAt: sql`now()` })
    .where(eq(newsSettings.id, 1));
}

/** SOCIAL_PUBLISH=off in the environment stops everything, whatever /admin says. */
export function envKilled(): boolean {
  return (process.env.SOCIAL_PUBLISH ?? "").toLowerCase() === "off";
}

/**
 * Keyword DMs (and the "Comment PARK" call to action) ship OFF (decision
 * 13): every CTA reads "Link in bio" until SOCIAL_KEYWORD_DMS=on, which
 * waits for a non-role test account to receive a private reply.
 */
export function dmsOn(): boolean {
  return (process.env.SOCIAL_KEYWORD_DMS ?? "").toLowerCase() === "on";
}

/**
 * The Story's "Reply PICK" (and answering it) has its own switch on top:
 * SOCIAL_STORY_DMS=on. The first PICK answer (Nov 27) failed with Meta's
 * "(#10) outside of allowed window" minutes after the reply, cause not
 * yet known, and each reply is answered once, so until a PICK answer to
 * an account without a role on the app is seen arriving, the Story says
 * "Link in bio" and nobody spends their one DM on a failure.
 */
export function storyDmsOn(): boolean {
  return dmsOn() && (process.env.SOCIAL_STORY_DMS ?? "").toLowerCase() === "on";
}

/** Facebook cross-posts: off until James adds pages_manage_posts. */
export function facebookOn(): boolean {
  return (process.env.SOCIAL_FACEBOOK ?? "").toLowerCase() === "on";
}

/** The Facebook Page id, required for DMs and Facebook (never guessed). */
export function pageIdEnv(): string | null {
  const id = process.env.FB_PAGE_ID;
  return id && /^\d{5,25}$/.test(id) ? id : null;
}

export function graphOpts(fetchImpl?: typeof fetch): GraphOpts | null {
  const token = process.env.IG_ACCESS_TOKEN;
  const igUserId = process.env.IG_USER_ID;
  if (!token || !igUserId || !/^\d{5,25}$/.test(igUserId)) return null;
  return { token, igUserId, appSecret: process.env.IG_APP_SECRET, fetchImpl };
}

/**
 * The Sunday routine's own bearer, SOCIAL_TOKEN (decision 13), for
 * /api/social/* only. NEWS_INGEST_TOKEN is refused there.
 */
export { socialOk } from "@/lib/news/http";

/** /admin: the switches, recent posts and the week's signups from Instagram. */
export async function socialAdmin() {
  const [settings, reels, bendNews, seasonDraws, posts, signups] =
    await Promise.all([
      getSocialSettings(),
      reelsState(),
      getBendNewsOn(),
      getSeasonDrawsOn(),
      db
        .select({
          id: socialPosts.id,
          kind: socialPosts.kind,
          slotDate: socialPosts.slotDate,
          status: socialPosts.status,
          reason: socialPosts.reason,
          publishAt: socialPosts.publishAt,
          body: socialPosts.body,
          report: socialPosts.report,
          // A reel's own kind (list or pairing), for its chip.
          reelKind: sql<string | null>`${socialPosts.spec} ->> 'kind'`,
          // A news post's candidates, for James's veto on each.
          newsItems: sql<
            { key: string | null; headline: string; refused: boolean }[] | null
          >`(select jsonb_agg(jsonb_build_object('key', x ->> 'key', 'headline', x ->> 'headline', 'refused', coalesce((x ->> 'refused')::boolean, false))) from jsonb_array_elements(case when jsonb_typeof(${socialPosts.spec} -> 'facts' -> 'news' -> 'items') = 'array' then ${socialPosts.spec} -> 'facts' -> 'news' -> 'items' else '[]'::jsonb end) as x)`,
        })
        .from(socialPosts)
        .where(sql`${socialPosts.status} <> 'replaced'`)
        .orderBy(desc(socialPosts.publishAt))
        .limit(10),
      db.execute<{ source: string; n: number }>(sql`
      select source, count(*)::int as n from (
        select source from email_subscribers
          where source in ('ig_bio', 'ig_dm', 'fb') and status = 'confirmed'
            and created_at > now() - interval '7 days'
        union all
        select source from contact_consents
          where channel = 'sms' and action = 'opt_in'
            and source in ('ig_bio', 'ig_dm', 'fb')
            and created_at > now() - interval '7 days'
      ) s group by source`),
    ]);
  return {
    ...settings,
    envOff: envKilled(),
    reels,
    bendNews,
    seasonDraws,
    canPreflight: !!graphOpts(),
    posts,
    signups: Object.fromEntries(
      [...signups].map((r) => [r.source, Number(r.n)]),
    ) as Record<string, number>,
  };
}
