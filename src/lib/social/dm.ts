import "server-only";
import { and, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { newsSettings, socialDmReplies, socialPosts } from "@/db/schema";
import { alertLater } from "@/lib/alerts";
import {
  GraphError,
  commentDetail,
  graphWhy,
  conversationWith,
  type IgComment,
  mediaComments,
  messageDetail,
  objectGone,
  privateReply,
  recentMessages,
  type SentDm,
  sendMessage,
  tokenValid,
} from "./graph";
import { dmLink } from "./links";
import { COPY, dmText } from "./model";
import { wantsLink, wantsPick } from "./dm-rules";
import {
  dmsOn,
  envKilled,
  storyDmsOn,
  getSocialSettings,
  graphOpts,
  pageIdEnv,
} from "./settings";

/**
 * "Comment PARK and we'll DM you every link" (Unpack only) and "Reply PICK" on the Story.
 *
 * Polled, not a webhook: comment and message webhooks need the app's
 * webhook subscription set up in Meta's dashboard (and Advanced Access
 * through app review for anyone without a role on the app). Reading our
 * own posts' comments and our own inbox works with the token's
 * instagram_manage_comments and instagram_manage_messages as it is.
 *
 * One code-written DM per comment or Story reply, claimed in
 * social_dm_replies before it goes, so nobody ever gets two. We keep only
 * Meta's ids: never a username, a name or the words. A comment can get a
 * private reply within 7 days; a Story reply opens a 24-hour window.
 */

/** Claim an id; false if someone already answered it. */
async function claim(
  kind: "comment" | "story_reply",
  extId: string,
  postId: number | null,
  status: "sending" | "dry_run",
  recipientId: string | null = null,
): Promise<boolean> {
  const got = await db
    .insert(socialDmReplies)
    .values({ kind, extId, postId, status, recipientId })
    .onConflictDoNothing()
    .returning({ id: socialDmReplies.id });
  return got.length > 0;
}

async function settle(
  extId: string,
  status: "sent" | "failed",
  reason?: string,
  sent?: SentDm,
) {
  await db
    .update(socialDmReplies)
    .set({
      status,
      reason: reason?.slice(0, 200) ?? null,
      messageId: sent?.messageId ?? null,
      // Meta's recipient id when it gave one; else the one claimed with
      // (a Story reply's sender), kept on a failure too.
      ...(sent?.recipientId ? { recipientId: sent.recipientId } : {}),
    })
    .where(eq(socialDmReplies.extId, extId));
}

const COMMENT_DAYS = 7;

export type DmResult = {
  action: "paused" | "off" | "ran";
  comments: number;
  replies: number;
  notes: string[];
};

/**
 * One poll (every 15 minutes): published posts from the last 7 days,
 * their comments, and the inbox for Story replies. Dry run records what
 * it would have sent and sends nothing; off production nothing is sent.
 */
export async function runKeywordDms(
  now = new Date(),
  { fetchImpl }: { fetchImpl?: typeof fetch } = {},
): Promise<DmResult> {
  const settings = await getSocialSettings();
  const empty = { comments: 0, replies: 0, notes: [] as string[] };
  if (envKilled() || !settings.enabled) return { action: "paused", ...empty };
  const o = graphOpts(fetchImpl);
  // Off by default (decision 13), and FB_PAGE_ID is required: the DM goes
  // from the Page, and we never guess which one.
  const page = pageIdEnv();
  if (!dmsOn() || !o || !page) return { action: "off", ...empty };
  const story = storyDmsOn();
  const live = !settings.dryRun && process.env.VERCEL_ENV === "production";
  const notes: string[] = [];
  let comments = 0;
  let replies = 0;

  const posts = await db
    .select({
      id: socialPosts.id,
      mediaId: socialPosts.igMediaId,
      kind: socialPosts.kind,
      slotDate: socialPosts.slotDate,
      spec: socialPosts.spec,
    })
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.status, "published"),
        isNotNull(socialPosts.igMediaId),
        sql`${socialPosts.kind} not in ('story', 'reel')`,
        gte(
          socialPosts.publishedAt,
          new Date(now.getTime() - COMMENT_DAYS * 86_400_000),
        ),
      ),
    )
    .orderBy(desc(socialPosts.publishedAt));
  for (const p of posts) {
    let list: IgComment[];
    try {
      list = await mediaComments(p.mediaId!, o);
    } catch (e) {
      // Meta's 100/33: the media can't be read. Usually the post was
      // deleted (or archived) on Instagram, but Meta says the same for
      // missing permissions, so it isn't silent: James hears once per
      // post (not every poll), and the poll goes on with the rest.
      if (objectGone(e)) {
        console.info(
          `[social] dms: post ${p.id}'s media can't be read, skipped`,
        );
        alertLater({
          key: `social:dm-gone:${p.id}`,
          subject: "An Instagram post can't be read",
          text: `Instagram says post ${p.id}'s media (${p.mediaId}) can't be read: deleted or archived on Instagram, or we lost access to it (${graphWhy(e)}). Keyword DMs skip it. If the post is still up on Instagram, check the token's instagram_manage_comments permission.`,
          // Longer than the 7 days a post is polled: once per post.
          everyMinutes: 8 * 24 * 60,
        });
        continue;
      }
      notes.push(`comments ${p.id}: ${graphWhy(e)}`);
      continue;
    }
    comments += list.length;
    for (const c of list.filter((c) => wantsLink(c, o.igUserId))) {
      if (!(await claim("comment", c.id, p.id, live ? "sending" : "dry_run")))
        continue;
      if (!live) {
        replies++;
        continue;
      }
      let sent: SentDm;
      try {
        // The comment's media is this post: the DM links to where it leads.
        sent = await privateReply(c.id, dmText(dmLink(p)), o);
      } catch (e) {
        // Never retried: a second try could send a second DM.
        await settle(c.id, "failed", graphWhy(e));
        notes.push(`reply ${c.id}: ${graphWhy(e)}`);
        continue;
      }
      // Meta said yes (settled outside the try: a database hiccup here
      // must never read as a failed DM). A missing message_id is a note.
      await settle(
        c.id,
        "sent",
        sent.messageId ? undefined : "Meta gave no message_id",
        sent,
      );
      replies++;
    }
  }

  // The Story's PICK has its own switch (settings.ts storyDmsOn).
  if (story)
    try {
      const pid = page;
      const msgs = await recentMessages(pid, o);
      const own = new Set([o.igUserId, pid]);
      for (const m of msgs.filter((m) => wantsPick(m, own, now))) {
        // The sender's Instagram-scoped id is kept from the claim on, so a
        // failed answer can still be traced (/api/social/dm-debug).
        if (
          !(await claim(
            "story_reply",
            m.id,
            null,
            live ? "sending" : "dry_run",
            m.from!.id!,
          ))
        )
          continue;
        if (!live) {
          replies++;
          continue;
        }
        let sent: SentDm;
        try {
          sent = await sendMessage(pid, m.from!.id!, COPY.dm, o);
        } catch (e) {
          // How old the reply was when we answered (always under the 24
          // hours wantsPick allows): with Meta's code, it shows whether a
          // window error came hours in or minutes in. First, so the
          // 200-character reason never cuts it off.
          const age = Math.round(
            (now.getTime() - Date.parse(m.created_time!)) / 60_000,
          );
          const why = `reply ${age} min old, ${graphWhy(e)}`;
          await settle(m.id, "failed", why);
          notes.push(`dm ${m.id}: ${why}`);
          continue;
        }
        await settle(
          m.id,
          "sent",
          sent.messageId ? undefined : "Meta gave no message_id",
          sent,
        );
        replies++;
      }
    } catch (e) {
      notes.push(`inbox: ${graphWhy(e)}`);
    }

  if (notes.length) {
    // Ids and Meta's words only (never a name or a message).
    console.warn(`[social] dms trouble: ${notes.join(" | ").slice(0, 2000)}`);
    const more = notes.length > 3 ? ` (and ${notes.length - 3} more)` : "";
    alertLater({
      key: "social:dm-errors",
      subject: "Instagram keyword DMs had trouble",
      text: `Some comments or Story replies couldn't be read or answered (each is tried once, so anyone who didn't get the DM needs an answer by hand in Instagram). ${notes.length} problem${notes.length === 1 ? "" : "s"}: ${notes.slice(0, 3).join(" | ")}${more}`,
      everyMinutes: 6 * 60,
    });
  }
  return { action: "ran", comments, replies, notes };
}

/**
 * Once a day: is the token still good (and not about to lapse), and a
 * short digest for James: how many comments and DMs came in, so he can
 * hide anything that names or shows a child. Counts only, no words.
 */
export async function dailySocialCheck(
  now = new Date(),
  { fetchImpl }: { fetchImpl?: typeof fetch } = {},
): Promise<string> {
  const claimed = await db
    .update(newsSettings)
    .set({ socialDailyAt: now })
    .where(
      and(
        eq(newsSettings.id, 1),
        sql`(${newsSettings.socialDailyAt} is null or ${newsSettings.socialDailyAt} < ${new Date(now.getTime() - 20 * 3_600_000).toISOString()})`,
      ),
    )
    .returning({ id: newsSettings.id });
  if (!claimed.length) return "done today";
  const o = graphOpts(fetchImpl);
  if (!o) return "no token";
  try {
    const t = await tokenValid(o);
    if (!t.valid)
      alertLater({
        key: "social:token",
        subject: "The Instagram token needs a refresh",
        text: `Meta says IG_ACCESS_TOKEN is no longer valid (${t.why}). Posts and keyword DMs stop until a new long-lived Page token is set in Vercel.`,
        everyMinutes: 24 * 60,
      });
  } catch (e) {
    if (e instanceof GraphError && !e.ambiguous)
      alertLater({
        key: "social:token",
        subject: "The Instagram token check failed",
        text: `Meta refused the token check: ${e.message}`,
        everyMinutes: 24 * 60,
      });
  }
  const since = new Date(now.getTime() - 86_400_000);
  const [d] = await db.execute<{ replies: number; failed: number }>(sql`
    select count(*) filter (where status = 'sent')::int as replies,
           count(*) filter (where status = 'failed')::int as failed
    from ${socialDmReplies} where created_at > ${since.toISOString()}`);
  let comments = 0;
  const posts = await db
    .select({ mediaId: socialPosts.igMediaId })
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.status, "published"),
        isNotNull(socialPosts.igMediaId),
        // Stories have no comments (and are gone after a day).
        sql`${socialPosts.kind} <> 'story'`,
        gte(socialPosts.publishedAt, new Date(now.getTime() - 7 * 86_400_000)),
      ),
    );
  for (const p of posts) {
    try {
      const list = await mediaComments(p.mediaId!, o);
      comments += list.filter(
        (c) => c.timestamp && Date.parse(c.timestamp) > since.getTime(),
      ).length;
    } catch {
      // Counted as zero.
    }
  }
  if (comments || Number(d?.replies) || Number(d?.failed))
    alertLater({
      key: `social:digest:${now.toISOString().slice(0, 10)}`,
      subject: "Instagram: today's comments and DMs",
      text: `In the last 24 hours: ${comments} new comments on our posts, ${Number(d?.replies)} keyword DMs sent, ${Number(d?.failed)} failed. Open Instagram and hide anything that names or shows a child. Nothing from comments or DMs is ever posted.`,
      everyMinutes: 20 * 60,
    });
  return "checked";
}

/**
 * The read-only DM diagnostic (/api/social/dm-debug): our latest
 * social_dm_replies rows and what Meta says about each right now: the
 * comment (who wrote it, the words, when, on which media) and our
 * Instagram conversation with that person, latest messages first. Read
 * from Meta for the answer only: nothing here is stored or logged.
 */
export async function dmDebug(
  limit = 5,
  { fetchImpl }: { fetchImpl?: typeof fetch } = {},
) {
  const o = graphOpts(fetchImpl);
  const page = pageIdEnv();
  const rows = await db
    .select()
    .from(socialDmReplies)
    .orderBy(desc(socialDmReplies.id))
    .limit(Math.min(Math.max(1, limit), 20));
  const env = {
    dmsOn: dmsOn(),
    pageId: page,
    igUserId: o?.igUserId ?? null,
    hasToken: !!o,
    hasAppSecret: !!o?.appSecret,
    vercelEnv: process.env.VERCEL_ENV ?? null,
  };
  if (!o) return { env, rows, note: "No IG_ACCESS_TOKEN or IG_USER_ID." };
  const err = (e: unknown) => graphWhy(e);
  const out = [];
  for (const row of rows) {
    const item: Record<string, unknown> = { row };
    let igsid = row.recipientId;
    if (row.kind === "comment") {
      try {
        const c = await commentDetail(row.extId, o);
        item.comment = c;
        igsid ??= c.from?.id ?? null;
      } catch (e) {
        item.comment = { error: err(e) };
      }
    }
    if (row.kind === "story_reply") {
      // The Story reply as Meta has it now: who, when, which Story.
      try {
        const m = await messageDetail(row.extId, o, { story: true });
        item.storyReply = m;
        const from = (m.from as { id?: unknown } | undefined)?.id;
        if (typeof from === "string") igsid ??= from;
      } catch (e) {
        item.storyReply = { error: err(e) };
      }
    }
    if (row.messageId) {
      try {
        item.sentMessage = await messageDetail(row.messageId, o);
      } catch (e) {
        item.sentMessage = { error: err(e) };
      }
    }
    if (page && igsid) {
      try {
        item.conversation = await conversationWith(page, igsid, o);
      } catch (e) {
        item.conversation = { error: err(e) };
      }
    } else {
      item.conversation = {
        error: page ? "No recipient id to look up" : "No FB_PAGE_ID",
      };
    }
    out.push(item);
  }
  return { env, items: out };
}
