import { z } from "zod";
import raw from "../../../data/ig-suggesters.json";
import {
  IG_MAX_AGE_DAYS,
  type IgCandidate,
  igIneligible,
  type IgMedia,
} from "./igapi";
import type { Issue } from "./issue";
import type { Plan } from "./plan-types";
import type { Alert } from "@/lib/alerts";
import type { SuggestionStatus } from "./suggestions";
import { igImageUrl } from "@/components/news/InstagramCard";
import { blockedLink, MENTIONS } from "./validate";

/**
 * Parents' corner suggestions, the pure half (lib/news/suggestions.ts
 * talks to Meta and the database). James shares a post with
 * @park_roulette by Instagram DM; the post goes to the top of the plan's
 * Instagram list, marked suggested_by. A suggestion only raises priority:
 * the post still passes every rule a found post passes (likes showing and
 * over the floor, the page's own content, no other creator credited, no
 * politics or profanity, a still image or cover, not blocked, not taken
 * down, not dropped or flagged from the universe, its account not
 * featured in the last 8 weeks, no competitor newsletter named or
 * linked). It may bring in an account outside data/ig-universe.json (that
 * is the point), with no meme-page discount. The one difference in the
 * rules: it may be up to max_age_days old, not 7, because James shares
 * what he sees when he sees it (decision, November 2026). Suggestions
 * older than that expire.
 *
 * The allow-list pins each sender's page-scoped Instagram id (from.id on
 * the message, fixed for that account): a username can change hands, the
 * id can't. The username is for display only.
 */

const Config = z.strictObject({
  note: z.string().optional(),
  senders: z
    .array(
      z.strictObject({
        /** The sender's page-scoped id, as Meta puts it in from.id. */
        id: z.string().regex(/^\d{5,25}$/),
        /** Display only (reports, suggested_by). */
        username: z.string().regex(/^[a-z0-9._]{1,30}$/),
      }),
    )
    .min(1),
  max_age_days: z.number().int().min(1).max(90),
});
export const SUGGESTERS = Config.parse(raw);
/** Allow-listed sender ids to their display usernames. */
export const SUGGESTION_SENDERS: ReadonlyMap<string, string> = new Map(
  SUGGESTERS.senders.map((s) => [s.id, s.username]),
);
export const SUGGESTION_MAX_AGE_DAYS = SUGGESTERS.max_age_days;
/** At most this many open suggestions are looked up per plan (Meta calls). */
export const SUGGESTIONS_PER_PLAN = 8;

/**
 * The account in an Instagram post page's og:url
 * ("https://www.instagram.com/corporate.bro/reel/DgDE7QIBEMP/"), when it
 * is the post with this shortcode. Null otherwise.
 */
export function accountFromPostPage(
  html: string,
  shortcode: string,
): string | null {
  const tag = html.match(
    /<meta[^>]+property=["']og:url["'][^>]*content=["']([^"']+)["']/i,
  );
  if (!tag) return null;
  try {
    const u = new URL(tag[1]);
    if (u.protocol !== "https:" || !/^(www\.)?instagram\.com$/.test(u.hostname))
      return null;
    const m = u.pathname.match(
      /^\/([a-z0-9._]{1,30})\/(?:p|reels?|tv)\/([A-Za-z0-9_-]{5,40})\/?$/,
    );
    return m && m[2] === shortcode ? m[1] : null;
  } catch {
    return null;
  }
}

/** Is a suggestion past its time (sent more than max_age_days ago)? */
export function suggestionExpired(sentAt: Date, now: Date): boolean {
  return (
    now.getTime() - sentAt.getTime() > SUGGESTION_MAX_AGE_DAYS * 86_400_000
  );
}

/** Why a suggested post can't run, or null when it passes every check. */
export function suggestionIneligible(
  m: IgMedia,
  owner: string,
  now: Date,
  o: {
    blocked: ReadonlySet<string>;
    /** Accounts dropped or flagged from the universe (lowercase). */
    excluded: ReadonlySet<string>;
    cooling: ReadonlySet<string>;
    takenDown: (id: string) => boolean;
  },
): string | null {
  const who = owner.toLowerCase();
  if (o.blocked.has(who)) return "blocked account";
  if (o.excluded.has(who)) return "dropped or flagged from the universe";
  if (o.takenDown(m.id)) return "taken down";
  if (o.cooling.has(who)) return "account featured in the last 8 weeks";
  const rule = igIneligible(m, who, now, SUGGESTION_MAX_AGE_DAYS);
  if (rule) return rule;
  const caption = m.caption ?? "";
  if (MENTIONS.test(caption) || MENTIONS.test(who))
    return "names another newsletter";
  const links = caption.match(/https?:\/\/[^\s)]+/gi) ?? [];
  if (links.some((l) => blockedLink(l))) return "links another newsletter";
  return null;
}

/** A suggested post as one of the plan's Instagram candidates. */
export function suggestedCandidate(
  m: IgMedia,
  owner: string,
  avatar: string | null,
  baseline: number | null,
  s: { sender: string; sentAt: Date },
): IgCandidate {
  return {
    kind: "instagram",
    id: m.id,
    username: owner.toLowerCase(),
    avatar,
    permalink: m.permalink,
    mediaType: m.media_type,
    productType: m.media_product_type ?? null,
    imageUrl: igImageUrl(m)!,
    carouselCount: m.children?.data.length ?? null,
    likes: m.like_count!,
    timestamp: m.timestamp,
    caption: (m.caption ?? "").slice(0, 300),
    score: Math.round((m.like_count! / Math.max(baseline ?? 1, 1)) * 100) / 100,
    baseline,
    suggested_by: s.sender,
    suggested_at: s.sentAt.toISOString(),
  };
}

/** Suggested first (newest suggestion first), then the rest, no repeats. */
export function withSuggestionsFirst(
  suggested: IgCandidate[],
  found: IgCandidate[],
): IgCandidate[] {
  const ids = new Set(suggested.map((c) => c.id));
  return [
    ...[...suggested].sort((a, b) =>
      (b.suggested_at ?? "").localeCompare(a.suggested_at ?? ""),
    ),
    ...found.filter((c) => !ids.has(c.id)),
  ];
}

/**
 * How old an Instagram pick may be: a week, or SUGGESTION_MAX_AGE_DAYS
 * when the stored plan (code's, never the writer's) offered it as one of
 * James's DM suggestions, for that same account, and the suggestion
 * hasn't expired.
 */
export function igMaxAgeDays(
  plan: Plan | null,
  meme: NonNullable<Issue["meme"]>,
  now: Date,
): number {
  if (meme.platform !== "instagram" || !meme.account) return IG_MAX_AGE_DAYS;
  const c = plan?.parents_corner?.instagram?.find(
    (c) => c.id === meme.postId && c.username === meme.account,
  );
  return c?.suggested_by &&
    c.suggested_at &&
    !suggestionExpired(new Date(c.suggested_at), now)
    ? SUGGESTION_MAX_AGE_DAYS
    : IG_MAX_AGE_DAYS;
}

/** Daily alerts, a little under a day apart so the next day's run isn't held back. */
const ALERT_EVERY_MINUTES = 23 * 60;

/**
 * The emails for the DM reading, each naming the message ids and Meta's
 * words. Inbox-wide ones ("listing", "permissions", "stale") repeat at
 * most every 23 hours; per-message ones ("unreadable", "lost",
 * "unlisted") are sent once per message (the caller records it), so
 * their key only guards against a burst. Copy never promises a recovery
 * that won't come.
 */
export function dmAlert(
  kind:
    "listing" | "unreadable" | "lost" | "unlisted" | "permissions" | "stale",
  misses: readonly { messageId: string; why: string }[],
): Alert {
  const list = misses
    .slice(0, 10)
    .map((m) => `- ${m.messageId}: ${m.why || "no reason given"}`)
    .join("\n");
  const more = misses.length > 10 ? `\n(and ${misses.length - 10} more)` : "";
  const n = misses.length;
  const copy = {
    listing: {
      key: "news:suggestions:dm",
      subject: "Couldn't read your Instagram DMs",
      head: "The daily read of your DMs to @park_roulette couldn't list your thread, so no new suggestions came in today. It tries again tomorrow.",
      every: ALERT_EVERY_MINUTES,
    },
    unreadable: {
      key: "news:suggestions:dm-unreadable",
      subject: "Some of your DM'd posts can't be read",
      head: `Meta wouldn't show ${n} of your DMs to @park_roulette for 3 days in a row. They're tried daily for up to a week, then dropped, and you'll get one more email if that happens.`,
      every: 60,
    },
    lost: {
      key: "news:suggestions:dm-lost",
      subject: "Some of your DM'd posts couldn't be read",
      head: `${n} of your DMs to @park_roulette couldn't be read after a week, so they won't reach the newsletter. Meta only shows the most recent messages in a thread. Please re-send any you still want in the Parents' corner.`,
      every: 60,
    },
    unlisted: {
      key: "news:suggestions:dm-unlisted",
      subject: "Some of your DM'd posts were never read",
      head: `Meta stopped listing ${n} of your DMs to @park_roulette before they could be read, so they won't reach the newsletter. Please re-send any you still want in the Parents' corner.`,
      every: 60,
    },
    permissions: {
      key: "news:suggestions:dm-permissions",
      subject: "Meta refused every DM it was asked for",
      head: `Every DM the daily read tried (${n}) came back with an error. Check the Instagram app's permissions for the Page.`,
      every: ALERT_EVERY_MINUTES,
    },
    stale: {
      key: "news:suggestions:dm-stale",
      subject: "Instagram DM check didn't run before this issue",
      head: "The daily read of your DMs hasn't run in over a day, so posts you shared lately may be missing from this issue's plan. Check the /api/cron/suggestions cron in Vercel.",
      every: ALERT_EVERY_MINUTES,
    },
  }[kind];
  // A per-message email has its own key, so one never holds back another.
  const perMessage =
    (kind === "unreadable" || kind === "lost" || kind === "unlisted") &&
    misses.length === 1;
  return {
    key: perMessage ? `${copy.key}:${misses[0].messageId}` : copy.key,
    everyMinutes: copy.every,
    subject: copy.subject,
    text: `${copy.head}\n\n${list}${more}\n\nCheck the Vercel logs for [news] suggestion.`,
  };
}

/**
 * The email for a plan whose check of the stored suggestions timed out
 * or failed (null when it ran fine or has no Meta keys).
 */
export function suggestionTrouble(
  status: SuggestionStatus,
  where: "plan",
): Alert | null {
  if (status !== "timeout" && status !== "api_error") return null;
  const what =
    status === "timeout"
      ? "ran out of time"
      : "failed (Meta refused or didn't answer)";
  return {
    key: `news:suggestions:${where}`,
    everyMinutes: ALERT_EVERY_MINUTES,
    subject:
      "Your DM'd Instagram posts may be missing from the newsletter plan",
    text: `The Thursday plan's check of your DM'd posts ${what}, so some may be missing from this issue. They stay stored, and the next plan checks them again. Check the Vercel logs for [news] suggestion.`,
  };
}
