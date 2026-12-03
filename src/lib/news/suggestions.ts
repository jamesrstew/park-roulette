import "server-only";
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import { alertLater } from "@/lib/alerts";
import {
  newsIgDmDeferred,
  newsIgDmSeen,
  newsIgDmSync,
  newsIgSuggestions,
  xAuthorStats,
} from "@/db/schema";
import {
  type DmShare,
  type DmMiss,
  suggestionShares,
} from "@/lib/social/graph";
import type { SentIssue } from "./cooldowns";
import {
  type IgCandidate,
  IgApiError,
  igFindByShortcode,
  igShortcode,
} from "./igapi";
import {
  accountFromPostPage,
  SUGGESTION_MAX_AGE_DAYS,
  SUGGESTION_SENDERS,
  suggestedCandidate,
  SUGGESTIONS_PER_PLAN,
  suggestionExpired,
  suggestionIneligible,
  dmMissAlert,
  suggestionTrouble,
} from "./suggest";
import { blockedAccounts, takenDown } from "./takedowns";
import { UA } from "./ua";

/**
 * Parents' corner suggestions, the server half (the rules are in
 * suggest.ts). Each plan, after the regular Instagram discovery: mark
 * suggestions a sent issue used, expire old ones, read new DMs from
 * allow-listed senders (by pinned id), then look up each open suggestion
 * and keep those that pass every check. Meta's message API gives a
 * share's link only, so the account comes from the post page's public
 * og:url, then Business Discovery reads the post itself (the same call
 * found posts use). Nothing here sends or changes anything on Instagram.
 *
 * Bounded: the whole pass has a deadline (SUGGESTIONS_DEADLINE_MS) and
 * returns what it has by then; at most SUGGESTIONS_PER_PLAN lookups; a
 * suggestion that fails twice (lookup or check) is retired.
 *
 * Meta reads a DM's shares one message at a time, 2 to 13 seconds each,
 * so reading the inbox happens outside the plan: the daily
 * /api/cron/suggestions run (syncSuggestionDms) has minutes for it, every
 * message is stored as soon as it's read (a run cut short keeps its
 * progress), and it finds each new suggestion's account (its post page)
 * and media id (Business Discovery, two pages). The plan then reads
 * what's stored: no post page for a known account, and one Business
 * Discovery scan per suggestion, matched by the stored media id (or the
 * shortcode), for today's numbers and the page's median. Meta has no
 * direct read of another account's post by id. The plan tops up the
 * inbox itself, with half its budget, only when the daily sync hasn't
 * run cleanly in the last day.
 *
 * Messages Meta won't give us wait in news_ig_dm_deferred: busy or slow
 * (deferred), refused, or "gone" (marked read only when it says so two
 * runs in a row: it's also what a missing permission looks like). James
 * hears (at most daily, each with the message ids and Meta's words) when
 * a message is newly refused, when one the run tried has waited 3 days,
 * when every message (or more than 3) came back gone, when the sync read
 * nothing, and when the plan times out or Meta fails it. Rows untouched
 * for 3 days (their message no longer listed) are pruned.
 */

/** The longest the plan waits for suggestions (partial results after). */
export const SUGGESTIONS_DEADLINE_MS = 15_000;
/** The daily inbox sync's budget (its cron allows 300 seconds). */
export const DM_SYNC_DEADLINE_MS = 240_000;
/** A message Meta keeps deferring this long emails James. */
export const DM_DEFERRED_ALERT_DAYS = 3;
/** A waiting row untouched this long is dropped (its message is gone from the list). */
export const DM_DEFERRED_PRUNE_DAYS = 3;
/** More "gone" messages than this in one run emails James. */
const DM_GONE_ALERT = 3;
type MissKind = "deferred" | "refused" | "gone";
/** A miss, with how many runs in a row it's been that kind. */
type TriedMiss = DmMiss & { tries: number };
/** The plan skips its own inbox top-up after a clean sync this recent. */
export const DM_SYNC_FRESH_MS = 24 * 3_600_000;
/** New suggestions the daily sync looks up (account, media id) per run. */
const RESOLVE_PER_SYNC = 20;
/** A suggestion that fails this many plans is retired. */
export const SUGGESTION_MAX_FAILURES = 2;
/** The post page fetch: at most this many bytes read. */
const PAGE_MAX_BYTES = 1_000_000;

/** One suggestion as the plan reports it to the writer. */
export type SuggestionReport = {
  permalink: string;
  sender: string;
  sent_at: string;
  account: string | null;
  /** candidate: in instagram[] (first); skipped: failed, with why. */
  status: "candidate" | "skipped";
  why?: string;
};

/**
 * ok; no_token (Meta keys missing); api_error (Meta refused or failed,
 * a rate limit included); timeout (the deadline cut the pass short).
 */
export type SuggestionStatus = "ok" | "no_token" | "api_error" | "timeout";

export type SuggestionResult = {
  candidates: IgCandidate[];
  report: SuggestionReport[];
  status: SuggestionStatus;
  /** Shared links in allow-listed DMs that weren't an Instagram post. */
  unparsed: number;
};

const DAY = 86_400_000;

function opts() {
  const token = process.env.IG_ACCESS_TOKEN;
  const igUserId = process.env.IG_USER_ID;
  const page = process.env.FB_PAGE_ID;
  if (!token || !igUserId || !page) return null;
  return {
    token,
    igUserId,
    page,
    appSecret: process.env.IG_APP_SECRET || undefined,
  };
}

/**
 * The suggested posts that pass every check, newest suggestion first.
 * Never takes longer than the deadline: on time, it returns what it has.
 */
export async function suggestedCandidates(o: {
  now: Date;
  history: readonly SentIssue[];
  /** Accounts featured in the last 8 weeks (lowercase handles). */
  cooling: ReadonlySet<string>;
  /** Tests: Meta and the post pages. */
  fetchImpl?: typeof fetch;
  deadlineMs?: number;
}): Promise<SuggestionResult> {
  const out: SuggestionResult = {
    candidates: [],
    report: [],
    status: "ok",
    unparsed: 0,
  };
  const budget = o.deadlineMs ?? SUGGESTIONS_DEADLINE_MS;
  const deadline = Date.now() + budget;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeUp = new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), budget);
  });
  // The work fills `out` as it goes; on time, the plan takes what's there.
  const work = collect(o, out, deadline).then(
    () => "done" as const,
    (e) => {
      console.warn("[news] suggestions failed", (e as Error)?.message);
      out.status = "api_error";
      return "done" as const;
    },
  );
  const r = await Promise.race([work, timeUp]);
  clearTimeout(timer);
  // A copy: work still running can't change what the plan stores.
  const result: SuggestionResult =
    r === "late"
      ? {
          ...out,
          status: "timeout",
          candidates: [...out.candidates],
          report: [...out.report],
        }
      : out;
  const alert = suggestionTrouble(result.status, "plan");
  if (alert) alertLater(alert);
  return result;
}

/** What one daily sync did (the cron logs it). */
export type DmSyncResult = {
  status: SuggestionStatus;
  /** Messages read and stored this run. */
  read: number;
  unparsed: number;
  /** Meta was busy or slow for these: next run tries again. */
  deferred: number;
  /** Meta refused these: left unread, and James hears. */
  refused: number;
  /** Meta called these gone (read for good on the second run in a row). */
  gone: number;
  /** New suggestions whose account and media id were found. */
  resolved: number;
};

/**
 * The daily inbox read (/api/cron/suggestions): new DMs from allow-listed
 * senders into news_ig_suggestions, stored one message at a time, then
 * each new suggestion's account and media id (so the plan only re-checks
 * the post). Emails James when nothing could be read, when Meta refuses
 * a message, or when one has been deferred for DM_DEFERRED_ALERT_DAYS.
 */
export async function syncSuggestionDms(o: {
  now: Date;
  fetchImpl?: typeof fetch;
  deadlineMs?: number;
}): Promise<DmSyncResult> {
  const none = {
    read: 0,
    unparsed: 0,
    deferred: 0,
    refused: 0,
    gone: 0,
    resolved: 0,
  };
  const meta = opts();
  if (!meta) return { status: "no_token", ...none };
  const deadline = Date.now() + (o.deadlineMs ?? DM_SYNC_DEADLINE_MS);
  const graph = { ...meta, fetchImpl: o.fetchImpl };
  let r: Awaited<ReturnType<typeof syncDms>>;
  try {
    r = await syncDms(o.now, graph, deadline);
  } catch (e) {
    console.warn("[news] suggestion DMs failed", (e as Error)?.message);
    alertLater(suggestionTrouble("api_error", "sync")!);
    return { status: "api_error", ...none };
  }
  // Waiting 3+ days, among the messages this run tried (a row this run
  // didn't touch is an orphan, pruned, never an alert).
  const waiting = await db
    .select({
      messageId: newsIgDmDeferred.messageId,
      why: newsIgDmDeferred.why,
    })
    .from(newsIgDmDeferred)
    .where(
      and(
        lt(
          newsIgDmDeferred.firstAt,
          new Date(o.now.getTime() - DM_DEFERRED_ALERT_DAYS * DAY),
        ),
        gte(newsIgDmDeferred.lastAt, o.now),
      ),
    );
  // A refusal is news once; after that the waiting alert covers it.
  const newlyRefused = r.refused.filter((m) => m.tries === 1);
  const tried =
    r.shares.length + r.deferred.length + r.refused.length + r.gone.length;
  const status: SuggestionStatus = r.refused.length
    ? "api_error"
    : r.pending || r.deferred.length
      ? "timeout"
      : "ok";
  if (newlyRefused.length) alertLater(dmMissAlert("refused", newlyRefused));
  if (waiting.length)
    alertLater(
      dmMissAlert(
        "waiting",
        waiting.map((w) => ({ messageId: w.messageId, why: w.why ?? "" })),
      ),
    );
  if (
    r.gone.length &&
    (r.gone.length === tried || r.gone.length > DM_GONE_ALERT)
  )
    alertLater(dmMissAlert("gone", r.gone));
  if (r.shares.length === 0 && r.deferred.length + r.pending > 0)
    alertLater(suggestionTrouble("timeout", "sync")!);
  // Clean enough for the plan to skip its top-up: everything listed was
  // read, or is a refusal James already heard about, or is "gone".
  if (!r.deferred.length && !r.pending && !newlyRefused.length)
    await db
      .insert(newsIgDmSync)
      .values({ id: 1, okAt: o.now })
      .onConflictDoUpdate({ target: newsIgDmSync.id, set: { okAt: o.now } });
  const resolved = await resolveNew(o.now, graph, deadline);
  return {
    status,
    read: r.shares.length,
    unparsed: r.unparsed,
    deferred: r.deferred.length,
    refused: r.refused.length,
    gone: r.gone.length,
    resolved,
  };
}

/**
 * Open suggestions with no account yet: find the account (the post
 * page) and the media id (Business Discovery), and store them. Only
 * successes are stored; a miss is the plan's to strike, under its rules.
 */
async function resolveNew(
  now: Date,
  g: NonNullable<ReturnType<typeof opts>> & { fetchImpl?: typeof fetch },
  deadline: number,
): Promise<number> {
  const rows = await db
    .select()
    .from(newsIgSuggestions)
    .where(
      and(
        eq(newsIgSuggestions.status, "open"),
        isNull(newsIgSuggestions.mediaId),
        // A plan already struck it: that's the plan's to retry, so these
        // never crowd out new ones.
        eq(newsIgSuggestions.failures, 0),
        isNull(newsIgSuggestions.note),
      ),
    )
    .orderBy(desc(newsIgSuggestions.sentAt))
    .limit(RESOLVE_PER_SYNC);
  const since = new Date(now.getTime() - SUGGESTION_MAX_AGE_DAYS * DAY);
  let resolved = 0;
  for (const r of rows) {
    if (Date.now() > deadline) break;
    const account =
      r.account ?? (await accountFor(r.permalink, r.shortcode, g.fetchImpl));
    if (!account) continue;
    // Two pages: a share is usually recent, and the plan scans further.
    const found = await igFindByShortcode(account, r.shortcode, {
      ...g,
      since,
      deadline,
      maxPages: 2,
    }).catch(() => null);
    await db
      .update(newsIgSuggestions)
      .set({ account, ...(found ? { mediaId: found.media.id } : {}) })
      .where(eq(newsIgSuggestions.id, r.id));
    if (found) resolved++;
  }
  return resolved;
}

/** Did the daily sync read the whole inbox cleanly in the last day? */
async function syncedRecently(now: Date): Promise<boolean> {
  const [row] = await db
    .select({ okAt: newsIgDmSync.okAt })
    .from(newsIgDmSync)
    .where(eq(newsIgDmSync.id, 1));
  return !!row?.okAt && now.getTime() - row.okAt.getTime() < DM_SYNC_FRESH_MS;
}

async function collect(
  o: Parameters<typeof suggestedCandidates>[0],
  out: SuggestionResult,
  deadline: number,
): Promise<void> {
  const meta = opts();
  await markUsed(o.history);
  await db
    .update(newsIgSuggestions)
    .set({ status: "expired" })
    .where(
      and(
        eq(newsIgSuggestions.status, "open"),
        lt(
          newsIgSuggestions.sentAt,
          new Date(o.now.getTime() - SUGGESTION_MAX_AGE_DAYS * DAY),
        ),
      ),
    );
  if (!meta) {
    out.status = "no_token";
    return;
  }
  const graph = { ...meta, fetchImpl: o.fetchImpl };
  try {
    // A top-up only, when the daily sync hasn't read the inbox cleanly in
    // the last day: half of what's left, so the lookups below still get
    // their turn.
    if (!(await syncedRecently(o.now))) {
      const r = await syncDms(
        o.now,
        graph,
        Date.now() + Math.max(0, deadline - Date.now()) / 2,
      );
      out.unparsed = r.unparsed;
    }
  } catch (e) {
    console.warn("[news] suggestion DMs failed", (e as Error)?.message);
    out.status = "api_error";
  }

  const rows = await db
    .select()
    .from(newsIgSuggestions)
    .where(eq(newsIgSuggestions.status, "open"))
    .orderBy(desc(newsIgSuggestions.sentAt))
    .limit(SUGGESTIONS_PER_PLAN);
  const blocked = blockedAccounts("instagram");
  const excluded = await universeExcluded();
  const since = new Date(o.now.getTime() - SUGGESTION_MAX_AGE_DAYS * DAY);
  const seen = new Set<string>();
  for (const r of rows) {
    if (Date.now() > deadline) return;
    if (suggestionExpired(r.sentAt, o.now)) continue;
    const base = {
      permalink: r.permalink,
      sender: r.sender,
      sent_at: r.sentAt.toISOString(),
    };
    /** A failed lookup or check: two of them retire the suggestion. */
    const fail = async (
      why: string,
      account: string | null,
      mediaId?: string,
    ) => {
      out.report.push({ ...base, account, status: "skipped", why });
      const failures = r.failures + 1;
      await db
        .update(newsIgSuggestions)
        .set({
          note: why,
          account,
          ...(mediaId ? { mediaId } : {}),
          failures,
          ...(failures >= SUGGESTION_MAX_FAILURES ? { status: "retired" } : {}),
        })
        .where(eq(newsIgSuggestions.id, r.id));
    };
    const account =
      r.account ?? (await accountFor(r.permalink, r.shortcode, o.fetchImpl));
    if (!account) {
      await fail("couldn't tell whose post it is", null);
      continue;
    }
    let found: Awaited<ReturnType<typeof igFindByShortcode>>;
    try {
      found = await igFindByShortcode(account, r.shortcode, {
        ...graph,
        since,
        deadline,
        mediaId: r.mediaId,
      });
    } catch (e) {
      // Meta refused or failed (a rate limit): not this post's fault, so
      // no strike, and the next plan tries again.
      const why = e instanceof IgApiError ? e.message : "Meta failed";
      out.status = "api_error";
      out.report.push({
        ...base,
        account,
        status: "skipped",
        why: `Meta error: ${why}`,
      });
      await db
        .update(newsIgSuggestions)
        .set({ account, note: `Meta error: ${why}` })
        .where(eq(newsIgSuggestions.id, r.id));
      if (why === "out of time") return;
      continue;
    }
    if (!found) {
      await fail(
        "not in the account's recent posts (a personal or private account, or gone)",
        account,
      );
      continue;
    }
    const why = suggestionIneligible(found.media, account, o.now, {
      blocked,
      excluded,
      cooling: o.cooling,
      takenDown: (id) => takenDown("instagram", id),
    });
    if (why) {
      await fail(why, account, found.media.id);
      continue;
    }
    await db
      .update(newsIgSuggestions)
      .set({ account, mediaId: found.media.id, note: null })
      .where(eq(newsIgSuggestions.id, r.id));
    // The same post shared twice runs once.
    if (seen.has(found.media.id)) continue;
    seen.add(found.media.id);
    out.candidates.push(
      suggestedCandidate(found.media, account, found.avatar, found.baseline, {
        sender: r.sender,
        sentAt: r.sentAt,
      }),
    );
    out.report.push({ ...base, account, status: "candidate" });
  }
}

/**
 * Accounts dropped (political, commercial, adult) or flagged (looks taken
 * over) from the universe: a suggestion never brings them back. The drop
 * and flag store is the universe's (x_author_stats), matched by handle.
 */
async function universeExcluded(): Promise<Set<string>> {
  const rows = await db
    .select({ username: xAuthorStats.username })
    .from(xAuthorStats)
    .where(
      or(
        isNotNull(xAuthorStats.droppedReason),
        isNotNull(xAuthorStats.flaggedReason),
      ),
    );
  return new Set(rows.map((r) => r.username.toLowerCase()));
}

/**
 * New DMs from allow-listed senders: one row per shared post link, and
 * every handled message id recorded (shares or not, text-only messages
 * included) so none is read twice. Each message is stored the moment
 * it's read, its rows before its seen id, so a run cut short keeps its
 * progress and never marks a message seen without its rows. Messages
 * Meta wouldn't give us are recorded in news_ig_dm_deferred (when that
 * started, how often, why) until a later run reads them.
 */
async function syncDms(
  now: Date,
  g: NonNullable<ReturnType<typeof opts>> & { fetchImpl?: typeof fetch },
  deadline: number,
): Promise<{
  shares: DmShare[];
  deferred: DmMiss[];
  refused: TriedMiss[];
  gone: TriedMiss[];
  pending: number;
  unparsed: number;
}> {
  const since = new Date(now.getTime() - SUGGESTION_MAX_AGE_DAYS * DAY);
  // Ids seen since the window opened (older messages are skipped by date).
  const known = await db
    .select({ id: newsIgDmSeen.messageId })
    .from(newsIgDmSeen)
    .where(gte(newsIgDmSeen.seenAt, new Date(since.getTime() - DAY)));
  let unparsed = 0;
  const store = async (s: DmShare) => {
    const rows = s.links.flatMap((link) => {
      const shortcode = igShortcode(link);
      if (!shortcode) {
        unparsed++;
        return [];
      }
      return [
        {
          messageId: s.messageId,
          sender: s.sender,
          senderId: s.senderId,
          permalink: link,
          shortcode,
          sentAt: new Date(s.sentAt),
        },
      ];
    });
    if (rows.length)
      await db.insert(newsIgSuggestions).values(rows).onConflictDoNothing();
    await db
      .insert(newsIgDmSeen)
      .values({ messageId: s.messageId })
      .onConflictDoNothing();
    await db
      .delete(newsIgDmDeferred)
      .where(eq(newsIgDmDeferred.messageId, s.messageId));
  };
  const r = await suggestionShares(
    g.page,
    SUGGESTION_SENDERS,
    since,
    new Set(known.map((k) => k.id)),
    { ...g, deadline, onShare: store },
  );
  // Each miss, with how many runs in a row it's been this kind.
  const record = async (m: DmMiss, kind: MissKind): Promise<TriedMiss> => {
    console.warn(`[news] suggestion DM ${kind}`, m.why);
    const why = m.why.slice(0, 200);
    const [row] = await db
      .insert(newsIgDmDeferred)
      .values({ messageId: m.messageId, kind, why, firstAt: now, lastAt: now })
      .onConflictDoUpdate({
        target: newsIgDmDeferred.messageId,
        set: {
          kind,
          why,
          lastAt: now,
          tries: sql`case when ${newsIgDmDeferred.kind} = ${kind} then ${newsIgDmDeferred.tries} + 1 else 1 end`,
        },
      })
      .returning({ tries: newsIgDmDeferred.tries });
    return { ...m, tries: row?.tries ?? 1 };
  };
  for (const m of r.deferred) await record(m, "deferred");
  const refused: TriedMiss[] = [];
  for (const m of r.refused) refused.push(await record(m, "refused"));
  const gone: TriedMiss[] = [];
  for (const m of r.gone) {
    const t = await record(m, "gone");
    gone.push(t);
    // Gone twice in a row: really gone (not a passing permission hiccup).
    if (t.tries >= 2) {
      await db
        .insert(newsIgDmSeen)
        .values({ messageId: m.messageId })
        .onConflictDoNothing();
      await db
        .delete(newsIgDmDeferred)
        .where(eq(newsIgDmDeferred.messageId, m.messageId));
    }
  }
  // A row nobody touched in DM_DEFERRED_PRUNE_DAYS: its message isn't
  // listed any more (or is read), so it can't be acted on. It goes.
  await db
    .delete(newsIgDmDeferred)
    .where(
      lt(
        newsIgDmDeferred.lastAt,
        new Date(now.getTime() - DM_DEFERRED_PRUNE_DAYS * DAY),
      ),
    );
  return { ...r, refused, gone, unparsed };
}

/** A sent issue's Instagram post was a suggestion: it's used, for good. */
async function markUsed(history: readonly SentIssue[]) {
  for (const h of history) {
    const s = h.body.meme?.snapshot;
    if (s?.kind !== "instagram") continue;
    const code = igShortcode(s.permalink);
    await db
      .update(newsIgSuggestions)
      .set({ status: "used", usedIssueDate: h.issueDate })
      .where(
        and(
          inArray(newsIgSuggestions.status, ["open", "expired", "retired"]),
          code
            ? sql`(${newsIgSuggestions.mediaId} = ${s.id} or ${newsIgSuggestions.shortcode} = ${code})`
            : eq(newsIgSuggestions.mediaId, s.id),
        ),
      );
  }
}

/**
 * The account behind a shared post, from its public page's og:url (what
 * link previews read). Our own User-Agent, one GET to a URL we build from
 * the shortcode, instagram.com only, no redirects followed (any 3xx is
 * null), at most PAGE_MAX_BYTES read. Null when the page doesn't say.
 */
async function accountFor(
  permalink: string,
  shortcode: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const kind = /\/(reels?|tv)\//.test(new URL(permalink).pathname)
    ? "reel"
    : "p";
  try {
    const res = await fetchImpl(
      `https://www.instagram.com/${kind}/${shortcode}/`,
      {
        headers: { "user-agent": UA, accept: "text/html" },
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      },
    );
    if (res.status !== 200 || !res.body) {
      await res.body?.cancel();
      return null;
    }
    return accountFromPostPage(await readCapped(res.body), shortcode);
  } catch {
    return null;
  }
}

/** A response body as text, at most PAGE_MAX_BYTES of it. */
async function readCapped(body: ReadableStream<Uint8Array>): Promise<string> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  while (n < PAGE_MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    n += value.length;
  }
  await reader.cancel().catch(() => {});
  const all = new Uint8Array(Math.min(n, PAGE_MAX_BYTES));
  let at = 0;
  for (const c of chunks) {
    const take = Math.min(c.length, all.length - at);
    all.set(c.subarray(0, take), at);
    at += take;
  }
  return new TextDecoder().decode(all);
}
