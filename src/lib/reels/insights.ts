/**
 * The insights loop for reels: which Instagram Reel each posted reel
 * became, and its numbers. James posts by hand in the Instagram app, so
 * there's no media id from a publish: a reel is matched to a Reel on our
 * account that went up after the reel was made, in its week or soon
 * after, with a caption like the one we handed him (he may trim or add to
 * it). Pure: the Graph calls live in lib/social/graph.ts, the rows in
 * store.ts, the run in scripts/reels/insights.mts.
 */

/**
 * The Reel numbers we ask Meta for (Graph API v23, a Business account's
 * REELS media). Meta retired plays, clips_replays_count and
 * ig_reels_aggregated_all_plays_count for views in v22 (April 2025); a
 * metric it refuses is fetched alone or left null (lib/social/graph.ts
 * reelInsights), so a rename costs one number, never the rest.
 */
export const REEL_METRICS = [
  "views",
  "reach",
  "saved",
  "shares",
  "likes",
  "comments",
  "total_interactions",
  /** Milliseconds. */
  "ig_reels_avg_watch_time",
  /** Milliseconds. */
  "ig_reels_video_view_total_time",
] as const;
export type ReelMetric = (typeof REEL_METRICS)[number];
export type ReelNumbers = Partial<Record<ReelMetric, number | null>>;

/** One of our media items, as GET /{ig-user-id}/media lists it. */
export type IgMedia = {
  id: string;
  caption?: string;
  media_type?: string;
  media_product_type?: string;
  timestamp?: string;
  permalink?: string;
};

/** A posted reel waiting for its media id. */
export type Unmatched = {
  id: string;
  /** The Monday of its week (YYYY-MM-DD). */
  week: string;
  caption: string;
  /** When it was first handed to James. */
  createdAt: Date;
  postedAt: Date | null;
};

const DAY = 86_400_000;
/** A Reel this long after its reel was made can't be it. */
export const MATCH_DAYS = 21;
/** How alike the captions must be (0..1). */
export const MATCH_MIN = 0.5;

/** Caption words that carry meaning: no hashtags, links or tiny words. */
export function captionWords(caption: string): Set<string> {
  return new Set(
    caption
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/#[\p{L}\p{N}_]+|@[\w.]+|https?:\/\/\S+/gu, " ")
      .split(/[^\p{L}\p{N}']+/u)
      .map((w) => w.replace(/^'+|'+$/g, ""))
      .filter((w) => w.length >= 3),
  );
}

/**
 * How much of the shorter caption the other one has (0..1). James may
 * cut our caption or add a line, so it's overlap over the smaller set,
 * not over both.
 */
export function captionSimilarity(a: string, b: string): number {
  const x = captionWords(a);
  const y = captionWords(b);
  const small = Math.min(x.size, y.size);
  if (!small) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / small;
}

const isReel = (m: IgMedia) =>
  m.media_product_type === "REELS" ||
  (m.media_type === "VIDEO" && m.media_product_type === undefined);

/**
 * Pairs posted reels with our Reels on Instagram: a Reel posted after the
 * reel was first handed to James (an hour's grace for clocks) and within
 * MATCH_DAYS of it, whose caption is at least MATCH_MIN alike.
 * The best pairs win and each side is used once; a media id already
 * matched elsewhere (`taken`) is never reused.
 */
export function matchReels(
  reels: readonly Unmatched[],
  media: readonly IgMedia[],
  taken: ReadonlySet<string> = new Set(),
): { reelId: string; media: IgMedia; score: number }[] {
  const pairs: {
    reelId: string;
    media: IgMedia;
    score: number;
    gap: number;
  }[] = [];
  for (const r of reels)
    for (const m of media) {
      if (!isReel(m) || taken.has(m.id) || !m.timestamp) continue;
      const at = Date.parse(m.timestamp);
      if (Number.isNaN(at)) continue;
      // A reel is made the Thursday before its week, so its week's Monday
      // says nothing: when it was first handed to James does.
      const made = r.createdAt.getTime();
      if (at < made - 3_600_000 || at > made + MATCH_DAYS * DAY) continue;
      const score = captionSimilarity(r.caption, m.caption ?? "");
      if (score < MATCH_MIN) continue;
      const gap = Math.abs(at - (r.postedAt ?? r.createdAt).getTime());
      pairs.push({ reelId: r.id, media: m, score, gap });
    }
  pairs.sort((a, b) => b.score - a.score || a.gap - b.gap);
  const usedReels = new Set<string>();
  const usedMedia = new Set<string>();
  const out: { reelId: string; media: IgMedia; score: number }[] = [];
  for (const p of pairs) {
    if (usedReels.has(p.reelId) || usedMedia.has(p.media.id)) continue;
    usedReels.add(p.reelId);
    usedMedia.add(p.media.id);
    out.push({ reelId: p.reelId, media: p.media, score: p.score });
  }
  return out;
}

/** Stop reading a reel's numbers this long after it went up. */
export const INSIGHT_DAYS = 90;

/** "1,234", "12.3K", or "–" when Meta didn't say. */
export function fmtCount(n: number | null | undefined): string {
  if (n == null) return "–";
  if (n >= 10_000) return `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}K`;
  return n.toLocaleString("en-US");
}

/** Average watch time, Meta's milliseconds as "6.2 s" or "1 min 4 s". */
export function fmtWatch(ms: number | null | undefined): string {
  if (ms == null) return "–";
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(s < 10 ? 1 : 0)} s`;
  return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

/** The numbers James reads first, in order, with their labels. */
export const SHOWN: { key: ReelMetric; label: string; watch?: true }[] = [
  { key: "views", label: "Views" },
  { key: "reach", label: "Reached" },
  { key: "saved", label: "Saves" },
  { key: "shares", label: "Shares" },
  { key: "comments", label: "Comments" },
  { key: "ig_reels_avg_watch_time", label: "Avg watch", watch: true },
];

/** One reel's numbers as short "Label value" pairs (for pages and email). */
export function shownNumbers(n: ReelNumbers) {
  return SHOWN.map((s) => ({
    key: s.key,
    label: s.label,
    value: s.watch ? fmtWatch(n[s.key]) : fmtCount(n[s.key]),
  }));
}
