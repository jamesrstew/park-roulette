import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { db } from "@/db";
import { socialPhotoChecks, socialPosts } from "@/db/schema";
import { CATALOG, photoUrls, socialPhoto } from "@/lib/news/catalog";
import { mediaInSeason } from "@/lib/season";
import { pacific } from "@/lib/news/time";
import {
  GRID_KINDS,
  type GridTile,
  gridTiles,
  pinNews,
  type PhotoVerdicts,
  type PublicRow,
  publicMedia,
  type StoredMedia,
  type VerdictRow,
  verdictsOf,
} from "./links";
import type { PostSpec } from "./model";
import { withPressTiles } from "./press";

/**
 * The public reads of our posts (/social, /social/<id>): cached, and
 * expired whenever a post's status changes or a photo verdict comes in
 * (store.ts calls expireSocial). What may be shown is decided in one pure
 * place, links.ts publicMedia.
 */

export const SOCIAL_TAG = "social-posts";

/** The grid holds this many posts (about three months of five a week). */
export const GRID_LIMIT = 60;

/** Expire the public pages' post cache now (a no-op outside a Next request). */
export function expireSocial() {
  try {
    revalidateTag(SOCIAL_TAG, { expire: 0 });
  } catch {
    // Scripts and tests: there's no cache to expire.
  }
}

const COLUMNS = {
  id: socialPosts.id,
  kind: socialPosts.kind,
  slotDate: socialPosts.slotDate,
  status: socialPosts.status,
  spec: socialPosts.spec,
  media: socialPosts.media,
  report: socialPosts.report,
  publishedAt: socialPosts.publishedAt,
  body: socialPosts.body,
};

/**
 * The people check's rows, newest first: every row, or the rows on these
 * photos at any size (a flag on the email's copy flags the full size).
 */
export async function verdictRows(srcs?: string[]): Promise<VerdictRow[]> {
  const all = srcs && [...new Set(srcs.flatMap(photoUrls))];
  if (all && !all.length) return [];
  return db
    .select({
      src: socialPhotoChecks.src,
      sha256: socialPhotoChecks.sha256,
      verdict: socialPhotoChecks.verdict,
      checkedAt: socialPhotoChecks.checkedAt,
      staleAt: socialPhotoChecks.staleAt,
      method: socialPhotoChecks.method,
    })
    .from(socialPhotoChecks)
    .where(all ? inArray(socialPhotoChecks.src, all) : undefined)
    .orderBy(desc(socialPhotoChecks.checkedAt));
}

/**
 * Each photo's season tag (social_photo_checks.season), by URL at either
 * size, from its newest look: null is any time. Empty when the column
 * isn't there yet (code ahead of its migration): every photo is any.
 */
export async function photoSeasons(
  srcs: string[],
): Promise<Map<string, string | null>> {
  const all = [...new Set(srcs.flatMap(photoUrls))];
  const out = new Map<string, string | null>();
  if (!all.length) return out;
  try {
    const rows = await db
      .select({
        src: socialPhotoChecks.src,
        season: socialPhotoChecks.season,
      })
      .from(socialPhotoChecks)
      .where(inArray(socialPhotoChecks.src, all))
      .orderBy(desc(socialPhotoChecks.checkedAt));
    for (const r of rows)
      for (const u of photoUrls(r.src)) if (!out.has(u)) out.set(u, r.season);
  } catch (e) {
    console.error("[social] photo seasons unreadable", (e as Error)?.name);
  }
  return out;
}

/**
 * The parks whose catalog photo Instagram can draw now, as Thursday's
 * teaser and Friday's Story would (store.ts checkedPhoto): a full-size
 * clear look on file for its bytes, never flagged at any size, and in
 * season for every one of `months`. The Wheel Pick leans toward these, so
 * the week's one park post shows the real park, not the crayon card.
 */
export async function photoReadyParks(
  months: readonly number[],
): Promise<Set<string>> {
  const rows = await verdictRows();
  const v = verdictsOf(rows, { draw: true });
  const cleared = new Set(
    rows.flatMap((r) => (v.clear.has(`${r.src} ${r.sha256}`) ? [r.src] : [])),
  );
  const ready = CATALOG.parks.flatMap((p) => {
    if (!p.photo) return [];
    const { src } = socialPhoto(p.photo);
    return cleared.has(src) && !v.flagged.has(src)
      ? [{ slug: p.slug, src }]
      : [];
  });
  const seasons = await photoSeasons(ready.map((r) => r.src));
  return new Set(
    ready
      .filter((r) => mediaInSeason(seasons.get(r.src), months))
      .map((r) => r.slug),
  );
}

/** Every photo verdict, as the public filter reads them (slides already out). */
export async function readVerdicts(): Promise<PhotoVerdicts> {
  return verdictsOf(await verdictRows());
}

/** Published feed posts, newest first (the filter runs after). */
export async function publishedRows(limit = GRID_LIMIT): Promise<PublicRow[]> {
  return db
    .select(COLUMNS)
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.status, "published"),
        inArray(socialPosts.kind, [...GRID_KINDS]),
      ),
    )
    .orderBy(desc(socialPosts.publishedAt), desc(socialPosts.slotDate))
    .limit(limit);
}

/** Our own posts' tiles, without press tiles (uncached; tests read this). */
export async function loadPostTiles(): Promise<GridTile[]> {
  const [rows, verdicts] = await Promise.all([publishedRows(), readVerdicts()]);
  return gridTiles(rows, verdicts);
}

/** The link-in-bio grid's tiles: our posts plus press tiles (uncached). */
export async function loadGrid(): Promise<GridTile[]> {
  // This week's Bend family news first: its "link in bio" lands here.
  return pinNews(
    withPressTiles(await loadPostTiles()),
    pacific(new Date()).date,
  );
}

/** The grid, cached until a post changes. */
export async function socialGrid(): Promise<GridTile[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(SOCIAL_TAG);
  return loadGrid();
}

export type PublicPost = {
  id: number;
  kind: string;
  slotDate: string;
  publishedAt: string | null;
  spec: PostSpec;
  /** The draft as handed in (Unpack: the item refs, for older posts). */
  body: unknown;
  media: StoredMedia[];
};

/** One post the public may see, or null (uncached). */
export async function loadPost(id: number): Promise<PublicPost | null> {
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const [[row], verdicts] = await Promise.all([
    db.select(COLUMNS).from(socialPosts).where(eq(socialPosts.id, id)),
    readVerdicts(),
  ]);
  if (!row) return null;
  const media = publicMedia(row, verdicts);
  if (!media) return null;
  return {
    id: row.id,
    kind: row.kind,
    slotDate: row.slotDate,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    spec: row.spec as PostSpec,
    body: row.body,
    media,
  };
}

/** The newest published post's id (0: none), cached until a post changes. */
export async function maxPublishedId(): Promise<number> {
  "use cache";
  cacheLife("hours");
  cacheTag(SOCIAL_TAG);
  const [r] = await db
    .select({ id: sql<number>`coalesce(max(${socialPosts.id}), 0)::int` })
    .from(socialPosts)
    .where(eq(socialPosts.status, "published"));
  return r?.id ?? 0;
}

async function cachedPost(id: number): Promise<PublicPost | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(SOCIAL_TAG);
  return loadPost(id);
}

/**
 * One post, cached until a post changes. An id past the newest published
 * one is null at once, so guessed ids never fill the cache.
 */
export async function socialPost(id: number): Promise<PublicPost | null> {
  if (!Number.isSafeInteger(id) || id < 1 || id > (await maxPublishedId()))
    return null;
  return cachedPost(id);
}
