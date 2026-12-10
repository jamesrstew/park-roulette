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
import { alertLater, sendAlert } from "@/lib/alerts";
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
  IG_CALL_MS,
  IgApiError,
  igFindByShortcode,
  igShortcode,
  RATE_LIMITED,
} from "./igapi";
import {
  accountFromPostPage,
  SUGGESTION_MAX_AGE_DAYS,
  SUGGESTION_SENDERS,
  suggestedCandidate,
  SUGGESTIONS_AT_ONCE,
  SUGGESTIONS_PER_PLAN,
  suggestionExpired,
  suggestionIneligible,
  dmAlert,
  suggestionTrouble,
} from "./suggest";
import { blockedAccounts, takenDown } from "./takedowns";
import { UA } from "./ua";

/**
 * Parents' corner suggestions, the server half (the rules are in
 * suggest.ts). Nothing here sends or changes anything on Instagram.
 *
 * Two parts, never mixed:
 *
 * 1. The daily /api/cron/suggestions run (syncSuggestionDms) is the only
 *    reader of the inbox. Meta reads a DM's shares one message at a time,
 *    2 to 13 seconds each, so it has minutes for it: each message is
 *    stored the moment it's read (a run cut short keeps its progress) and
 *    marked seen only once its shares were read (links or none). A
 *    message Meta won't give us (any error) isn't marked seen: it's
 *    logged in news_ig_dm_deferred and tried again each day, for up to
 *    a week (then given up: one email, then marked seen) or until Meta
 *    stops listing it (one email if James never heard). Then it finds each new suggestion's
 *    account (its post page's og:url) and media id (Business Discovery,
 *    two pages).
 *
 * 2. Each plan (suggestedCandidates) reads only what's stored: it marks
 *    suggestions a sent issue used, expires old ones, and re-checks each
 *    open one (one Business Discovery scan, matched by the stored media
 *    id or the shortcode, for today's numbers and the page's median;
 *    Meta has no direct read of another account's post by id), keeping
 *    those that pass every check. The least recently checked go first,
 *    SUGGESTIONS_AT_ONCE at a time, bounded by SUGGESTIONS_DEADLINE_MS
 *    and SUGGESTIONS_PER_PLAN; a suggestion that fails twice is retired.
 *
 * James hears, each email naming the message ids and Meta's words:
 *   - once per message: on its third unreadable run; when it's given up
 *     after a week (Meta details only the ~20 most recent messages in a
 *     thread, so older ones never come back: "please re-send"); or when
 *     Meta stops listing it before it was ever read;
 *   - at most every 23 hours: when listing a thread fails, when every
 *     message a run tried (2 or more, not counting ones he already heard
 *     about) errored (permissions?), when the plan times out or Meta
 *     fails it, and when a plan runs with the inbox unread for 26 hours.
 */

/**
 * The longest the plan waits for suggestions (partial results after). The
 * plan route allows 60 seconds; the plan gives less when the steps before
 * took long (plan.ts).
 */
export const SUGGESTIONS_DEADLINE_MS = 25_000;
/** A plan this soon after another is a rerun (same issue, same order). */
const RERUN_MS = 20 * 3_600_000;
/** The daily inbox sync's budget (its cron allows 300 seconds). */
export const DM_SYNC_DEADLINE_MS = 240_000;
/** A message unreadable this many daily runs emails James (once). */
export const DM_UNREADABLE_ALERT_TRIES = 3;
/**
 * After this many runs (or days) unreadable, a message is given up:
 * one last email names it, and it's marked seen. Meta details only the
 * ~20 most recent messages in a thread; older ones answer "object gone"
 * for good, so waiting longer recovers nothing.
 */
export const DM_GIVE_UP_TRIES = 7;
export const DM_GIVE_UP_DAYS = 7;
/** A log row untouched this long goes (its message isn't listed any more). */
export const DM_LOG_PRUNE_DAYS = 3;
/** A message that errored, with its log row. */
type LoggedMiss = DmMiss & {
  tries: number;
  firstAt: Date;
  /** Set when James was already told about it (before this run). */
  alertedAt: Date | null;
};
/** A plan whose inbox read is older than this emails James. */
export const DM_SYNC_STALE_MS = 26 * 3_600_000;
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
  /**
   * Shared links in allow-listed DMs that weren't an Instagram post. Only
   * the daily read sees them (it logs the count), so a plan reports 0.
   */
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
  /** For the log line: open rows, and how many this plan took up. */
  const progress = { open: 0, taken: 0 };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeUp = new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), budget);
  });
  // The work fills `out` as it goes; on time, the plan takes what's there.
  const work = collect(o, out, deadline, progress).then(
    () => "done" as const,
    (e) => {
      console.warn("[news] suggestions failed", (e as Error)?.message);
      out.status = "api_error";
      return "done" as const;
    },
  );
  const r = await Promise.race([work, timeUp]);
  clearTimeout(timer);
  // A copy: work still running (after the deadline, or after one check
  // failed) can't change what the plan stores.
  const result: SuggestionResult = {
    ...out,
    status: r === "late" ? "timeout" : out.status,
    candidates: [...out.candidates],
    report: [...out.report],
  };
  // Checked at once, so they finish in any order: newest suggestion first.
  result.candidates.sort((a, b) =>
    (b.suggested_at ?? "").localeCompare(a.suggested_at ?? ""),
  );
  result.report.sort((a, b) => b.sent_at.localeCompare(a.sent_at));
  console.log(
    "[news] suggestion plan",
    JSON.stringify({
      status: result.status,
      checked: result.report.length,
      candidates: result.candidates.length,
      skipped: result.report.filter((x) => x.status === "skipped").length,
      ...progress,
      meta: [
        ...new Set(
          result.report.flatMap((x) =>
            x.why?.startsWith("Meta error") ? [x.why] : [],
          ),
        ),
      ],
    }),
  );
  const alert = suggestionTrouble(result.status, "plan");
  if (alert) alertLater(alert);
  return result;
}

/** What one daily sync did (the cron logs it). */
export type DmSyncResult = {
  /** ok; timeout (the deadline left some unread); api_error (listing failed). */
  status: SuggestionStatus;
  /** Messages read and stored this run. */
  read: number;
  unparsed: number;
  /** Messages Meta wouldn't give us (or we couldn't store): tried again tomorrow. */
  failed: number;
  /** Messages given up on this run (unreadable for a week): James was told. */
  lost: number;
  /** Not reached by the deadline (messages, or whole threads): next run. */
  pending: number;
  /** New suggestions whose account and media id were found. */
  resolved: number;
};

/**
 * The daily inbox read (/api/cron/suggestions), the only one: new DMs
 * from allow-listed senders into news_ig_suggestions, stored one message
 * at a time, then each new suggestion's account and media id. James
 * hears once per message: on its third unreadable run, when it's given
 * up (a week), or when Meta stops listing it before it was ever read.
 */
export async function syncSuggestionDms(o: {
  now: Date;
  fetchImpl?: typeof fetch;
  deadlineMs?: number;
}): Promise<DmSyncResult> {
  const none = {
    read: 0,
    unparsed: 0,
    failed: 0,
    lost: 0,
    pending: 0,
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
    const why = (e as Error)?.message ?? "unknown error";
    console.warn("[news] suggestion DMs failed", why);
    alertLater(dmAlert("listing", [{ messageId: "inbox", why }]));
    return { status: "api_error", ...none };
  }
  // A thread that couldn't be listed: James hears; the others still count.
  if (r.threadErrors.length) {
    console.warn("[news] suggestion DM threads failed", r.threadErrors);
    alertLater(dmAlert("listing", r.threadErrors));
  }
  const listed = r.threadErrors.length < SUGGESTION_SENDERS.size;
  if (!listed) return { status: "api_error", ...none, pending: r.pending };
  // The inbox was listed: the plan checks this ran.
  await db
    .insert(newsIgDmSync)
    .values({ id: 1, okAt: o.now })
    .onConflictDoUpdate({ target: newsIgDmSync.id, set: { okAt: o.now } });

  const giveUpBy = o.now.getTime() - DM_GIVE_UP_DAYS * DAY;
  const lost = r.failed.filter(
    (m) => m.tries >= DM_GIVE_UP_TRIES || m.firstAt.getTime() <= giveUpBy,
  );
  const lostIds = new Set(lost.map((m) => m.messageId));
  // One email per kind per run, listing every message, sent before the
  // deadline; only once it's sent are its messages marked (told, given
  // up); otherwise they wait for the next run.
  const send = async (
    kind: "lost" | "unlisted" | "unreadable",
    misses: readonly DmMiss[],
  ) =>
    misses.length > 0 &&
    Date.now() <= deadline &&
    (await sendAlert(dmAlert(kind, misses))) === "sent";
  // Given up: the last email, then seen, and the row goes.
  const lostSent = (await send("lost", lost)) ? lost.length : 0;
  if (lostSent) for (const m of lost) await giveUp(m.messageId);
  // Unreadable on its third run (not "object gone": those only ever get
  // the lost email): one email, recorded on every listed row.
  const stuck = r.failed.filter(
    (m) =>
      !lostIds.has(m.messageId) &&
      !m.alertedAt &&
      !m.gone &&
      m.tries >= DM_UNREADABLE_ALERT_TRIES,
  );
  const toldNow = new Set<string>();
  if (await send("unreadable", stuck)) {
    for (const m of stuck) toldNow.add(m.messageId);
    await db
      .update(newsIgDmDeferred)
      .set({ alertedAt: o.now })
      .where(
        inArray(
          newsIgDmDeferred.messageId,
          stuck.map((m) => m.messageId),
        ),
      );
  }
  // Rows Meta stopped listing, never read: only after a run where every
  // thread was listed and read in time (a failing thread, token or deadline must never look like
  // "no longer listed"). One "unlisted" email for those James never
  // heard about, one "lost" for the rest; rows go once their email is.
  if (!r.threadErrors.length && !r.pending) {
    const unlisted = await db
      .select({
        messageId: newsIgDmDeferred.messageId,
        why: newsIgDmDeferred.lastError,
        alertedAt: newsIgDmDeferred.alertedAt,
      })
      .from(newsIgDmDeferred)
      .where(
        lt(
          newsIgDmDeferred.lastAt,
          new Date(o.now.getTime() - DM_LOG_PRUNE_DAYS * DAY),
        ),
      );
    const asMiss = (u: (typeof unlisted)[number]) => ({
      messageId: u.messageId,
      why: u.why ?? "",
    });
    for (const [kind, rows] of [
      ["unlisted", unlisted.filter((u) => !u.alertedAt)],
      ["lost", unlisted.filter((u) => u.alertedAt)],
    ] as const)
      if (await send(kind, rows.map(asMiss)))
        await db.delete(newsIgDmDeferred).where(
          inArray(
            newsIgDmDeferred.messageId,
            rows.map((u) => u.messageId),
          ),
        );
  }
  // Every message tried errored (2 or more): likely a permission. Not
  // counting messages James heard about (before or in this run), lost
  // ones, or "object gone" (old messages Meta no longer details).
  const fresh = r.failed.filter(
    (m) =>
      !m.alertedAt &&
      !toldNow.has(m.messageId) &&
      !lostIds.has(m.messageId) &&
      !m.gone,
  );
  const tried = r.shares.length + fresh.length;
  if (tried >= 2 && r.shares.length === 0)
    alertLater(dmAlert("permissions", fresh));
  const resolved = await resolveNew(o.now, graph, deadline);
  return {
    status: r.pending ? "timeout" : "ok",
    read: r.shares.length,
    unparsed: r.unparsed,
    failed: r.failed.length - lostSent,
    lost: lostSent,
    pending: r.pending,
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
    // Never tried first, then the longest ago, so a few that keep
    // missing can't crowd out the rest.
    .orderBy(
      sql`${newsIgSuggestions.resolveTriedAt} asc nulls first`,
      desc(newsIgSuggestions.sentAt),
    )
    .limit(RESOLVE_PER_SYNC);
  const since = new Date(now.getTime() - SUGGESTION_MAX_AGE_DAYS * DAY);
  let resolved = 0;
  for (const r of rows) {
    if (Date.now() > deadline) break;
    await db
      .update(newsIgSuggestions)
      .set({ resolveTriedAt: now })
      .where(eq(newsIgSuggestions.id, r.id));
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

/** A message given up on: seen (never asked about again), its row gone. */
async function giveUp(messageId: string) {
  await db.insert(newsIgDmSeen).values({ messageId }).onConflictDoNothing();
  await db
    .delete(newsIgDmDeferred)
    .where(eq(newsIgDmDeferred.messageId, messageId));
}

/** When the daily run last read the inbox, or null if it never has. */
async function lastSync(): Promise<Date | null> {
  const [row] = await db
    .select({ okAt: newsIgDmSync.okAt })
    .from(newsIgDmSync)
    .where(eq(newsIgDmSync.id, 1));
  return row?.okAt ?? null;
}

async function collect(
  o: Parameters<typeof suggestedCandidates>[0],
  out: SuggestionResult,
  deadline: number,
  progress: { open: number; taken: number },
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
  // The plan never reads the inbox (the daily run does). If that run
  // hasn't read it lately, James hears, and the plan goes on with what's
  // stored.
  const synced = await lastSync();
  if (!synced || o.now.getTime() - synced.getTime() > DM_SYNC_STALE_MS)
    alertLater(
      dmAlert("stale", [
        {
          messageId: "inbox",
          why: synced ? `last read ${synced.toISOString()}` : "never read",
        },
      ]),
    );

  const [{ open }] = await db
    .select({ open: sql<number>`count(*)::int` })
    .from(newsIgSuggestions)
    .where(eq(newsIgSuggestions.status, "open"));
  progress.open = open;
  // A rerun the same day checks what the first run did, in its order, so
  // it finds the same posts. Then never checked, then the longest since;
  // newest sent breaks ties. So every share gets its turn over the weeks.
  const today = new Date(o.now.getTime() - RERUN_MS);
  const rows = await db
    .select()
    .from(newsIgSuggestions)
    .where(eq(newsIgSuggestions.status, "open"))
    .orderBy(
      sql`(${newsIgSuggestions.checkedAt} > ${today.toISOString()}::timestamptz) is true desc`,
      sql`${newsIgSuggestions.checkedAt} asc nulls first`,
      desc(newsIgSuggestions.sentAt),
    )
    .limit(SUGGESTIONS_PER_PLAN);
  const blocked = blockedAccounts("instagram");
  const excluded = await universeExcluded();
  const since = new Date(o.now.getTime() - SUGGESTION_MAX_AGE_DAYS * DAY);
  const seen = new Set<string>();
  let next = 0;
  let stop = false;
  /** One suggestion's check: "stop" when time's up or Meta throttles. */
  const check = async (
    r: (typeof rows)[number],
  ): Promise<"stop" | undefined> => {
    if (suggestionExpired(r.sentAt, o.now)) return;
    // Its turn is spent, whatever happens: the next plan starts elsewhere.
    await db
      .update(newsIgSuggestions)
      .set({ checkedAt: o.now })
      .where(eq(newsIgSuggestions.id, r.id));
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
      return;
    }
    let found: Awaited<ReturnType<typeof igFindByShortcode>>;
    try {
      found = await igFindByShortcode(account, r.shortcode, {
        ...graph,
        since,
        deadline,
        mediaId: r.mediaId,
        callCapMs: IG_CALL_MS,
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
      // Out of time, or Meta wants us to slow down: no more calls.
      return why === "out of time" || why.startsWith(RATE_LIMITED)
        ? "stop"
        : undefined;
    }
    if (!found) {
      await fail(
        "not in the account's recent posts (a personal or private account, or gone)",
        account,
      );
      return;
    }
    const why = suggestionIneligible(found.media, account, o.now, {
      blocked,
      excluded,
      cooling: o.cooling,
      takenDown: (id) => takenDown("instagram", id),
    });
    if (why) {
      await fail(why, account, found.media.id);
      return;
    }
    await db
      .update(newsIgSuggestions)
      .set({ account, mediaId: found.media.id, note: null })
      .where(eq(newsIgSuggestions.id, r.id));
    // The same post shared twice runs once.
    if (seen.has(found.media.id)) {
      out.report.push({
        ...base,
        account,
        status: "skipped",
        why: "shared twice",
      });
      return;
    }
    seen.add(found.media.id);
    out.candidates.push(
      suggestedCandidate(found.media, account, found.avatar, found.baseline, {
        sender: r.sender,
        sentAt: r.sentAt,
      }),
    );
    out.report.push({ ...base, account, status: "candidate" });
  };
  const worker = async () => {
    while (!stop && next < rows.length && Date.now() <= deadline) {
      const r = rows[next++];
      progress.taken++;
      if ((await check(r)) === "stop") stop = true;
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(SUGGESTIONS_AT_ONCE, rows.length) }, worker),
  );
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
 * every read message id recorded (shares or not, text-only messages
 * included) so none is read twice. Each message is stored the moment
 * it's read, its rows before its seen id, so a run cut short keeps its
 * progress and never marks a message seen without its rows. A message
 * that errored is never marked seen here: it's logged in
 * news_ig_dm_deferred (first and last try, tries, Meta's last words,
 * whether James was told) and tried again next run. Rows Meta stopped
 * listing are pruned by syncSuggestionDms (only after a clean listing).
 */
async function syncDms(
  now: Date,
  g: NonNullable<ReturnType<typeof opts>> & { fetchImpl?: typeof fetch },
  deadline: number,
): Promise<{
  shares: DmShare[];
  failed: LoggedMiss[];
  pending: number;
  unparsed: number;
  threadErrors: DmMiss[];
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
  const failed: LoggedMiss[] = [];
  for (const m of r.failed) {
    console.warn("[news] suggestion DM unreadable", m.messageId, m.why);
    const lastError = m.why.slice(0, 200);
    const [row] = await db
      .insert(newsIgDmDeferred)
      .values({ messageId: m.messageId, lastError, firstAt: now, lastAt: now })
      .onConflictDoUpdate({
        target: newsIgDmDeferred.messageId,
        set: {
          lastError,
          lastAt: now,
          tries: sql`${newsIgDmDeferred.tries} + 1`,
        },
      })
      .returning({
        tries: newsIgDmDeferred.tries,
        firstAt: newsIgDmDeferred.firstAt,
        alertedAt: newsIgDmDeferred.alertedAt,
      });
    failed.push({
      ...m,
      tries: row?.tries ?? 1,
      firstAt: row?.firstAt ?? now,
      alertedAt: row?.alertedAt ?? null,
    });
  }
  return { ...r, failed, unparsed };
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
