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

/** A reel waiting for its media id (posted, or ready: James may not have tapped Posted). */
export type Unmatched = {
  id: string;
  /** countdown or weekend: a window ends at the next reel of its kind. */
  kind: string;
  caption: string;
  /** When it was first handed to James. */
  createdAt: Date;
  postedAt: Date | null;
  /** The next reel of the same kind, when there is one. */
  nextCreatedAt: Date | null;
  /** Media James said isn't this reel ("Not this one"): never again. */
  rejected: readonly string[];
};

const DAY = 86_400_000;
/** A Reel this long after its reel was made can't be it. */
export const MATCH_DAYS = 21;
/** With "Posted" tapped, the Reel went up within this of that tap. */
export const POSTED_SLACK_DAYS = 2;
/** How much of the shorter caption the other must have (0..1). */
export const MATCH_MIN = 0.6;
/** Meaningful words both captions must share, at the least. */
export const MATCH_WORDS = 8;
/** A caption with fewer meaningful words than this is never matched. */
export const MIN_CAPTION_WORDS = 10;
/** A runner-up this close to the best means we can't tell: no match. */
export const MATCH_MARGIN = 0.1;

/** Words that say nothing about which post it is. */
const STOP = new Set(
  "the and for you your with this that are was were what when where who how our ours out all any but not can has have had its it's we'll we're we'd they them their there here from into just than then too very will would about more most some such only also over these those each".split(
    " ",
  ),
);

/** Caption words that carry meaning: no hashtags, links, tiny or stop words. */
export function captionWords(caption: string): Set<string> {
  return new Set(
    caption
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/#[\p{L}\p{N}_]+|@[\w.]+|https?:\/\/\S+/gu, " ")
      .split(/[^\p{L}\p{N}']+/u)
      .map((w) => w.replace(/^'+|'+$/g, ""))
      .filter((w) => w.length >= 3 && !STOP.has(w)),
  );
}

/**
 * How alike two captions are: the share of the shorter one's meaningful
 * words the other has (James may cut ours or add a line), and how many
 * they share. Too short a caption is never alike anything.
 */
export function captionMatch(
  a: string,
  b: string,
): { score: number; shared: number } {
  const x = captionWords(a);
  const y = captionWords(b);
  const small = Math.min(x.size, y.size);
  if (small < MIN_CAPTION_WORDS) return { score: 0, shared: 0 };
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return { score: shared / small, shared };
}

/** captionMatch's score alone (0 when the captions are too short). */
export const captionSimilarity = (a: string, b: string) =>
  captionMatch(a, b).score;

const isReel = (m: IgMedia) =>
  m.media_product_type === "REELS" ||
  (m.media_type === "VIDEO" && m.media_product_type === undefined);

/** When a reel's Reel can have gone up: [from, to] in ms. */
export function matchWindow(r: Unmatched): [number, number] {
  const made = r.createdAt.getTime() - 3_600_000;
  const end = Math.min(
    r.createdAt.getTime() + MATCH_DAYS * DAY,
    r.nextCreatedAt?.getTime() ?? Infinity,
  );
  // With Posted tapped: the Reel went up before the tap (any time after
  // the reel was made: he may tap days late) or within two days after it.
  if (r.postedAt) return [made, r.postedAt.getTime() + POSTED_SLACK_DAYS * DAY];
  return [made, end];
}

/**
 * Pairs reels with our Reels on Instagram. A candidate is a REELS item in
 * the reel's window (from when it was made until two days after James
 * tapped Posted, or, untapped, until the next reel of its kind), never one he rejected for it or
 * one matched elsewhere (`taken`), with captions at least MATCH_MIN alike
 * and sharing MATCH_WORDS meaningful words. A reel whose best two
 * candidates are within MATCH_MARGIN isn't matched (`unsure`): a wrong
 * match would stick. The best pairs win, each side used once.
 */
export function matchReels(
  reels: readonly Unmatched[],
  media: readonly IgMedia[],
  taken: ReadonlySet<string> = new Set(),
): {
  pairs: { reelId: string; media: IgMedia; score: number }[];
  unsure: string[];
} {
  type P = { reelId: string; media: IgMedia; score: number; gap: number };
  const pairs: P[] = [];
  const unsure: string[] = [];
  for (const r of reels) {
    const [from, to] = matchWindow(r);
    const mine: P[] = [];
    for (const m of media) {
      if (!isReel(m) || taken.has(m.id) || r.rejected.includes(m.id)) continue;
      const at = m.timestamp ? Date.parse(m.timestamp) : NaN;
      if (Number.isNaN(at) || at < from || at > to) continue;
      const { score, shared } = captionMatch(r.caption, m.caption ?? "");
      if (score < MATCH_MIN || shared < MATCH_WORDS) continue;
      const gap = Math.abs(at - (r.postedAt ?? r.createdAt).getTime());
      mine.push({ reelId: r.id, media: m, score, gap });
    }
    mine.sort((a, b) => b.score - a.score || a.gap - b.gap);
    if (mine.length) pairs.push(...mine);
  }
  // Reels with the strongest best candidate choose first. Each choice
  // looks only at what's still free, so a reel that falls to its second
  // candidate is held to the same margin against its third.
  const byReel = new Map<string, P[]>();
  for (const p of pairs)
    byReel.set(p.reelId, [...(byReel.get(p.reelId) ?? []), p]);
  const order = [...byReel.values()].sort((a, b) => b[0].score - a[0].score);
  const usedMedia = new Set<string>();
  const out: { reelId: string; media: IgMedia; score: number }[] = [];
  for (const mine of order) {
    const free = mine.filter((p) => !usedMedia.has(p.media.id));
    if (!free.length) continue;
    if (free.length > 1 && free[0].score - free[1].score < MATCH_MARGIN) {
      unsure.push(free[0].reelId);
      continue;
    }
    usedMedia.add(free[0].media.id);
    out.push({
      reelId: free[0].reelId,
      media: free[0].media,
      score: free[0].score,
    });
  }
  return { pairs: out, unsure };
}

/** The shortcode in an Instagram post or reel link, or null. */
export function igShortcode(link: string): string | null {
  let u: URL;
  try {
    u = new URL(link.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !/^(www\.)?instagram\.com$/.test(u.hostname))
    return null;
  const m =
    /^\/(?:[A-Za-z0-9._]+\/)?(?:reel|reels|p)\/([A-Za-z0-9_-]{5,40})\/?$/.exec(
      u.pathname,
    );
  return m ? m[1] : null;
}

/**
 * Where a posted reel stands on Instagram: matched, still being looked for
 * (its first two days), needing James to paste its link, or gone.
 */
export function matchState(
  r: {
    status: string;
    postedAt: Date | null;
    igMediaId: string | null;
    igGoneAt: Date | null;
  },
  now: Date,
): "matched" | "looking" | "needs-link" | "gone" | "not-posted" {
  if (r.igMediaId && r.igGoneAt) return "gone";
  if (r.igMediaId) return "matched";
  if (r.status !== "posted") return "not-posted";
  // Posted with no time on record: nothing to wait for, so ask for it.
  if (!r.postedAt) return "needs-link";
  const waited = now.getTime() - r.postedAt.getTime() > 2 * 86_400_000;
  return waited ? "needs-link" : "looking";
}

/** How to get a Reel's link, said the same way everywhere. */
export const COPY_LINK_HOW =
  "In Instagram, tap the three dots on the reel, then Copy link.";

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

/** Saves and shares: what parents kept and sent (the numbers that matter). */
export const keepScore = (n: ReelNumbers) => (n.saved ?? 0) + (n.shares ?? 0);

/** Where a reel is, in seconds: "#3" starts at 13.2 s, "the end card"... */
export type BeatMark = { label: string | null; start: number };

/**
 * The reel page's hero, in words: who saw it and how far they watched,
 * through the reel's own beats ("1,290 people saw it. On average they
 * watched 8 of 37 seconds, until #4.").
 */
export function reelSentence(
  n: ReelNumbers,
  lengthSeconds: number,
  beats: readonly BeatMark[] = [],
  /** Our other reels' average watch, same kind (ms), for one comparison. */
  pastWatch: readonly number[] = [],
): string | null {
  const parts: string[] = [];
  if (n.reach != null)
    parts.push(
      `${fmtCount(n.reach)} ${n.reach === 1 ? "person" : "people"} saw it.`,
    );
  const avg = n.ig_reels_avg_watch_time;
  if (avg != null) {
    const s = avg / 1000;
    const at = [...beats].reverse().find((b) => b.start <= s);
    const secs = `${Math.max(1, Math.round(s))} of ${Math.round(lengthSeconds)} seconds`;
    // Where that is in the reel, then one comparison or one next step.
    if (at && !at.label)
      parts.push(
        `The average viewer stayed ${secs}, leaving during the opening, so a punchier first line could keep more of them.`,
      );
    else if (at?.label) {
      // Gone by the first card: most never saw the rest.
      const first = at === beats.find((b) => b.label);
      const rest = at.label.startsWith("#")
        ? ", so most never saw #4 to #1"
        : ", so most never saw the other events";
      parts.push(
        `The average viewer stayed ${secs}, until ${at.label}${first ? rest : ""}.`,
      );
    } else parts.push(`The average viewer stayed ${secs}.`);
    const others = [...pastWatch].sort((a, b) => a - b);
    if (others.length >= 2 && at?.label) {
      const mid = others[Math.floor(others.length / 2)];
      const pastFirst = at !== beats.find((b) => b.label);
      // "Longer" only means something once they got past the first card.
      if (avg >= mid * 1.2 && pastFirst)
        parts.push("Longer than usual for us.");
      else if (avg <= mid * 0.8) parts.push("Shorter than usual for us.");
    }
  }
  return parts.length ? parts.join(" ") : null;
}

/**
 * How a reel's saves and shares compare with our other reels of its kind,
 * at the same age (COMPARE_DAYS after posting): null until two others
 * have numbers that old.
 */
export function compareReels(
  mine: ReelNumbers,
  past: readonly ReelNumbers[],
): string | null {
  // Saves and shares Instagram didn't give can't be compared.
  const known = (n: ReelNumbers) => n.saved != null && n.shares != null;
  if (!known(mine)) return null;
  const scores = past
    .filter(known)
    .map(keepScore)
    .sort((a, b) => a - b);
  if (scores.length < 2) return null;
  const me = keepScore(mine);
  // Nobody saved or shared any of them: nothing to say yet.
  if (me === 0 && scores[scores.length - 1] === 0) return null;
  const mid = scores[Math.floor(scores.length / 2)];
  return me > scores[scores.length - 1]
    ? "Best first week yet!"
    : me >= mid * 1.25 && me > mid
      ? "A better first week than most of ours."
      : me <= mid * 0.75
        ? "A quieter first week than usual for us."
        : "About an average first week for us.";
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
