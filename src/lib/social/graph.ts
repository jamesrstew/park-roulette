import { appSecretProof, IG_GRAPH } from "@/lib/news/igapi";
import { type IgMedia, REEL_METRICS } from "@/lib/reels/insights";

/**
 * The Instagram Graph API calls the publisher and the keyword DMs make
 * (Instagram API with Facebook Login, the existing long-lived Page token).
 * Pure: the token, ids and fetch come in, so every test mocks Meta. Same
 * conventions as lib/news/igapi.ts: the token goes in the Authorization
 * header, never the URL; appsecret_proof rides along when the app secret
 * is set.
 *
 * Publishing is two steps, in two cron runs: create a container (one per
 * carousel slide, then the carousel), and once its status_code is
 * FINISHED, publish it with media_publish. A container publishes once:
 * Meta refuses a second media_publish of the same creation_id.
 */

export type GraphOpts = {
  token: string;
  igUserId: string;
  appSecret?: string;
  fetchImpl?: typeof fetch;
};

/**
 * Meta's codes that mean "try again later": rate limits (4, 17, 32, 613),
 * temporary errors (1, 2), and the Instagram subcodes for a media fetch
 * that timed out or failed on their side.
 */
const RETRY_CODES = new Set([1, 2, 4, 17, 32, 613]);
const RETRY_SUBCODES = new Set([
  2207001, 2207003, 2207008, 2207020, 2207032, 2207052, 2207053,
]);

export class GraphError extends Error {
  constructor(
    message: string,
    /** HTTP status; 0 for a network error or timeout. */
    readonly status: number,
    /** Meta's error code, when it said one. */
    readonly code: number | null,
    /**
     * True when we can't tell whether Meta acted (a timeout, a 5xx): a
     * publish is then settled from the container's status, never retried
     * blindly.
     */
    readonly ambiguous: boolean,
    /** True when trying again later may work (rate limits, fetch hiccups). */
    readonly retryable: boolean = ambiguous,
    readonly subcode: number | null = null,
    /** Meta's fbtrace_id: what Meta's support asks for. */
    readonly fbtraceId: string | null = null,
  ) {
    super(message);
  }
}

/**
 * Meta's answer for an object it can't give us: "(#100) Unsupported get
 * request. Object with ID ... does not exist, cannot be loaded due to
 * missing permissions, or does not support this operation" (code 100,
 * subcode 33). For a post's media that is usually a post deleted or
 * archived on Instagram, but Meta can't say which, so callers still tell
 * James once.
 */
export function objectGone(e: unknown): boolean {
  return (
    e instanceof GraphError &&
    e.status === 400 &&
    e.code === 100 &&
    (e.subcode === 33 || /does not exist/i.test(e.message))
  );
}

/**
 * A media_publish error worth another try when the container still reads
 * FINISHED: a retryable one, or Meta's "The requested resource does not
 * exist" for a container it just said was ready, a passing error on its
 * side (December 12, 2026: frame 4 of a 6-Story echo). A container
 * publishes once, ever, so asking again never sends it twice.
 */
export function publishRetryable(e: unknown): boolean {
  return (
    e instanceof GraphError &&
    (e.retryable ||
      (e.status === 400 &&
        /^Meta said 400: The requested resource does not exist/i.test(
          e.message,
        ) &&
        !/permission/i.test(e.message)))
  );
}

/** A Meta error with its code, subcode and trace, for a note or a reason. */
export function graphWhy(e: unknown): string {
  const msg = (e as Error)?.message ?? String(e);
  if (!(e instanceof GraphError)) return msg;
  const code = [e.code, e.subcode].filter((x) => x != null).join("/");
  const bits = [code && `code ${code}`, e.fbtraceId && `trace ${e.fbtraceId}`];
  const tail = bits.filter(Boolean).join(", ");
  // The code first: a stored reason is cut at 200 characters.
  return tail ? `[${tail}] ${msg}` : msg;
}

/** Is this Meta error worth another try (until the post is 2 hours late)? */
export function retryableError(e: {
  code?: number | null;
  error_subcode?: number | null;
  is_transient?: boolean;
}): boolean {
  return (
    !!e.is_transient ||
    (e.code != null && RETRY_CODES.has(e.code)) ||
    (e.error_subcode != null && RETRY_SUBCODES.has(e.error_subcode))
  );
}

type Params = Record<string, string | number | boolean | undefined>;

async function call<T>(
  method: "GET" | "POST",
  path: string,
  params: Params,
  o: Pick<GraphOpts, "token" | "appSecret" | "fetchImpl">,
): Promise<T> {
  const q = new URLSearchParams();
  if (o.appSecret)
    q.set("appsecret_proof", appSecretProof(o.token, o.appSecret));
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== undefined) (method === "GET" ? q : body).set(k, String(v));
  const url = `${IG_GRAPH}/${path}${q.size ? `?${q}` : ""}`;
  let res: Response;
  try {
    res = await (o.fetchImpl ?? fetch)(url, {
      method,
      headers: {
        authorization: `Bearer ${o.token}`,
        ...(method === "POST"
          ? { "content-type": "application/x-www-form-urlencoded" }
          : {}),
      },
      body: method === "POST" ? body.toString() : undefined,
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch (e) {
    throw new GraphError(
      `Meta didn't answer (${(e as Error)?.name ?? "error"})`,
      0,
      null,
      true,
    );
  }
  const json = (await res.json().catch(() => null)) as
    | (T & {
        error?: {
          message?: string;
          code?: number;
          error_subcode?: number;
          is_transient?: boolean;
          fbtrace_id?: string;
        };
      })
    | null;
  if (!res.ok || !json || json.error) {
    const err = json?.error ?? {};
    const ambiguous = res.status >= 500 || res.status === 0;
    throw new GraphError(
      `Meta said ${res.status}: ${(err.message ?? `HTTP ${res.status}`).slice(0, 200)}`,
      res.status,
      err.code ?? null,
      ambiguous,
      ambiguous || retryableError(err),
      err.error_subcode ?? null,
      typeof err.fbtrace_id === "string" ? err.fbtrace_id.slice(0, 64) : null,
    );
  }
  return json;
}

// --- Publishing ---------------------------------------------------------------

/** How many posts the account published through the API in the last 24 hours. */
export async function publishingQuota(o: GraphOpts): Promise<number | null> {
  const r = await call<{ data?: { quota_usage?: number }[] }>(
    "GET",
    `${o.igUserId}/content_publishing_limit`,
    { fields: "quota_usage,config" },
    o,
  );
  return r.data?.[0]?.quota_usage ?? null;
}

export type ContainerInput =
  | { kind: "image"; imageUrl: string; caption: string; altText: string }
  | { kind: "carousel_item"; imageUrl: string; altText: string }
  | { kind: "carousel"; children: string[]; caption: string }
  | { kind: "story"; imageUrl: string }
  | {
      kind: "reel";
      videoUrl: string;
      coverUrl: string;
      caption: string;
      /** Instagram's music (its Audio API), or none: the video's own track. */
      audioId: string | null;
    };

/**
 * A reel's music at full volume over our video's silent track (the
 * 2026-12-02 stage test: audio_volume 100, video_volume 1). The video
 * must carry an audio stream, or Meta ERRORs the container (2207082).
 */
export const reelAudio = (audioId: string) =>
  JSON.stringify({ audio_id: audioId, audio_volume: 100, video_volume: 1 });

/** The parameters for one container, as Meta wants them (spec section 5). */
export function containerParams(c: ContainerInput): Params {
  switch (c.kind) {
    case "image":
      return { image_url: c.imageUrl, caption: c.caption, alt_text: c.altText };
    case "carousel_item":
      return {
        image_url: c.imageUrl,
        is_carousel_item: true,
        alt_text: c.altText,
      };
    case "carousel":
      return {
        media_type: "CAROUSEL",
        children: c.children.join(","),
        caption: c.caption,
      };
    case "story":
      // Stories take no caption and no alt_text.
      return { media_type: "STORIES", image_url: c.imageUrl };
    case "reel":
      return {
        media_type: "REELS",
        video_url: c.videoUrl,
        cover_url: c.coverUrl,
        caption: c.caption,
        share_to_feed: true,
        audio_configuration: c.audioId ? reelAudio(c.audioId) : undefined,
      };
  }
}

/** Create a container; returns its id. */
export async function createContainer(
  c: ContainerInput,
  o: GraphOpts,
): Promise<string> {
  const r = await call<{ id?: string }>(
    "POST",
    `${o.igUserId}/media`,
    containerParams(c),
    o,
  );
  if (!r.id)
    throw new GraphError("Meta gave no container id", 200, null, false);
  return r.id;
}

export type ContainerStatus =
  "EXPIRED" | "ERROR" | "FINISHED" | "IN_PROGRESS" | "PUBLISHED";

export async function containerStatus(
  id: string,
  o: GraphOpts,
): Promise<{ code: ContainerStatus; detail: string | null }> {
  const r = await call<{ status_code?: ContainerStatus; status?: string }>(
    "GET",
    id,
    { fields: "status_code,status" },
    o,
  );
  return { code: r.status_code ?? "IN_PROGRESS", detail: r.status ?? null };
}

/** Publish a FINISHED container; returns the new media id. */
export async function publishContainer(
  creationId: string,
  o: GraphOpts,
): Promise<string> {
  const r = await call<{ id?: string }>(
    "POST",
    `${o.igUserId}/media_publish`,
    { creation_id: creationId },
    o,
  );
  if (!r.id) throw new GraphError("Meta gave no media id", 200, null, true);
  return r.id;
}

/** A published post's link and time (null when Meta doesn't say). */
export async function mediaLink(
  mediaId: string,
  o: GraphOpts,
): Promise<{ permalink: string | null; timestamp: string | null }> {
  const r = await call<{ permalink?: string; timestamp?: string }>(
    "GET",
    mediaId,
    { fields: "permalink,timestamp" },
    o,
  );
  return { permalink: r.permalink ?? null, timestamp: r.timestamp ?? null };
}

/** One track from Instagram's Audio API, as its search gives it. */
export type AudioTrack = {
  audioId: string;
  title: string;
  artist: string;
  durationMs: number | null;
  /** Missing on production-library tracks; false on licensed pop. */
  adsEligible: boolean | null;
  audioType: string | null;
};

/**
 * Instagram's music search (GET /ig_audio, audio_type=music). The answer's
 * list is under `audio`, not `data`.
 */
export async function searchAudio(
  /** None: Instagram's trending list. */
  query: string | undefined,
  o: GraphOpts,
): Promise<AudioTrack[]> {
  const r = await call<{
    audio?: {
      audio_id?: unknown;
      title?: unknown;
      display_artist?: unknown;
      duration_in_ms?: unknown;
      is_ads_eligible?: unknown;
      audio_type?: unknown;
    }[];
  }>(
    "GET",
    "ig_audio",
    { audio_type: "music", user_id: o.igUserId, search_query: query },
    o,
  );
  return (r.audio ?? []).flatMap((a) =>
    (typeof a.audio_id === "string" || typeof a.audio_id === "number") &&
    /^\d{5,25}$/.test(String(a.audio_id))
      ? [
          {
            audioId: String(a.audio_id),
            title: typeof a.title === "string" ? a.title : "",
            artist:
              typeof a.display_artist === "string" ? a.display_artist : "",
            durationMs:
              typeof a.duration_in_ms === "number" ? a.duration_in_ms : null,
            adsEligible:
              typeof a.is_ads_eligible === "boolean" ? a.is_ads_eligible : null,
            audioType: typeof a.audio_type === "string" ? a.audio_type : null,
          },
        ]
      : [],
  );
}

// --- Business Discovery (host tags) -----------------------------------------

/** A business or creator account, as Business Discovery describes it. */
export type DiscoveredAccount = {
  id: string;
  username: string;
  name: string | null;
  website: string | null;
  biography: string | null;
  followers: number | null;
  mediaCount: number | null;
};

/**
 * Look up another account by its username (Business Discovery). Meta
 * answers only for business and creator accounts; a personal account or a
 * handle that doesn't exist is an error. The handle goes in the field
 * expansion, so it must be a plain Instagram username.
 */
export async function businessDiscovery(
  handle: string,
  o: GraphOpts,
): Promise<DiscoveredAccount> {
  if (!/^[A-Za-z0-9._]{1,30}$/.test(handle))
    throw new GraphError("Not an Instagram username", 400, null, false);
  const r = await call<{
    business_discovery?: {
      id?: string;
      username?: string;
      name?: string;
      website?: string;
      biography?: string;
      followers_count?: number;
      media_count?: number;
    };
  }>(
    "GET",
    o.igUserId,
    {
      fields: `business_discovery.username(${handle}){id,username,name,website,biography,followers_count,media_count}`,
    },
    o,
  );
  const b = r.business_discovery;
  if (!b?.id || !b.username)
    throw new GraphError(
      "Business Discovery gave no account",
      200,
      null,
      false,
    );
  return {
    id: String(b.id),
    username: b.username,
    name: b.name ?? null,
    website: b.website ?? null,
    biography: b.biography ?? null,
    followers: b.followers_count ?? null,
    mediaCount: b.media_count ?? null,
  };
}

// --- The token -------------------------------------------------------------

/**
 * Is the token still good? A plain read of our own account, with the
 * token in the header as always. (debug_token would need the token in the
 * URL, so it isn't used; the expiry date isn't known, only validity.)
 */
export async function tokenValid(
  o: GraphOpts,
): Promise<{ valid: boolean; why: string | null }> {
  try {
    await call<{ id?: string }>("GET", o.igUserId, { fields: "id" }, o);
    return { valid: true, why: null };
  } catch (e) {
    const err = e as GraphError;
    // 190 is Meta's "invalid or expired token".
    if (err.code === 190 || err.status === 401)
      return { valid: false, why: err.message };
    throw e;
  }
}

// --- Comments and messages (keyword DMs) -----------------------------------

export type IgComment = {
  id: string;
  text?: string;
  timestamp?: string;
  from?: { id?: string };
};

/** At most this many pages of comments per post per poll. */
export const COMMENT_PAGES = 5;

/** A post's comments, newest first, paged (up to 5 pages of 50). */
export async function mediaComments(
  mediaId: string,
  o: GraphOpts,
): Promise<IgComment[]> {
  const out: IgComment[] = [];
  let after: string | undefined;
  for (let page = 0; page < COMMENT_PAGES; page++) {
    const r = await call<{
      data?: IgComment[];
      paging?: { cursors?: { after?: string }; next?: string };
    }>(
      "GET",
      `${mediaId}/comments`,
      { fields: "id,text,timestamp,from", limit: 50, after },
      o,
    );
    out.push(...(r.data ?? []));
    after = r.paging?.next ? r.paging.cursors?.after : undefined;
    if (!after) break;
  }
  return out;
}

/** What Meta says back for a sent DM: ids only (spec: recipient_id, message_id). */
export type SentDm = { recipientId: string | null; messageId: string | null };

/**
 * A private reply to a comment: one DM to the commenter, keyed by the
 * comment (Meta allows one, within 7 days of the comment). Meta's current
 * Instagram Platform doc (Instagram API with Facebook Login, a Page token
 * on graph.facebook.com) sends it to the Instagram professional account's
 * own id, POST /{ig-user-id}/messages, with recipient.comment_id and
 * message.text; no messaging_type. Meta answers { recipient_id,
 * message_id }; both are returned so the send can be traced later.
 * https://developers.facebook.com/docs/instagram-platform/private-replies/
 */
export async function privateReply(
  commentId: string,
  text: string,
  o: GraphOpts,
): Promise<SentDm> {
  const r = await call<{ recipient_id?: string; message_id?: string }>(
    "POST",
    `${o.igUserId}/messages`,
    {
      recipient: JSON.stringify({ comment_id: commentId }),
      message: JSON.stringify({ text }),
    },
    o,
  );
  return sentDm(r);
}

function sentDm(r: { recipient_id?: unknown; message_id?: unknown }): SentDm {
  const s = (v: unknown) =>
    typeof v === "string" && v.length > 0 && v.length <= 200 ? v : null;
  return { recipientId: s(r.recipient_id), messageId: s(r.message_id) };
}

export type IgMessage = {
  id: string;
  message?: string;
  created_time?: string;
  from?: { id?: string };
  /** Set when the message is a reply to one of our Stories. */
  story?: { reply_to?: { id?: string } };
};

/** Recent Instagram conversations' latest messages (for Story replies). */
export async function recentMessages(
  page: string,
  o: GraphOpts,
): Promise<IgMessage[]> {
  const r = await call<{
    data?: { messages?: { data?: IgMessage[] } }[];
  }>(
    "GET",
    `${page}/conversations`,
    {
      platform: "instagram",
      fields: "messages.limit(5){id,message,created_time,from,story}",
      limit: 25,
    },
    o,
  );
  return (r.data ?? []).flatMap((c) => c.messages?.data ?? []);
}

/** One DM from an allow-listed sender (no words kept). */
export type DmShare = {
  messageId: string;
  /** The sender's page-scoped id (the allow-list's key). */
  senderId: string;
  /** The sender's username from the allow-list (display only). */
  sender: string;
  sentAt: string;
  /** The shared links, as Meta returns them (shares{link}); may be empty. */
  links: string[];
};

/** How many per-message share lookups run at once (each takes 2 to 13 s). */
export const SHARE_LOOKUPS_AT_ONCE = 5;

/** A message whose shares couldn't be read this time, and why. */
export type DmMiss = {
  messageId: string;
  why: string;
  /**
   * Meta's "object gone" (100/33): what it answers for a message older
   * than the ~20 it details in a thread. Expected, so never read as a
   * permission problem.
   */
  gone?: boolean;
};

/** What one read of the inbox got (see suggestionShares). */
export type DmRead = {
  /** Read (links or none): handed to `onShare`, then never read again. */
  shares: DmShare[];
  /**
   * Meta wouldn't give us these (any error: a rate limit, a timeout, a
   * refusal, "object gone"). Never marked read: tried again next time.
   */
  failed: DmMiss[];
  /** Not read by the deadline (never started, or still in flight). */
  pending: number;
  /** Senders whose thread couldn't be listed (`thread:<id>`), and why. */
  threadErrors: DmMiss[];
};

/**
 * Messages allow-listed people sent us by DM, with any posts they shared
 * (Parents' corner suggestions, lib/news/suggestions.ts). Read only. A
 * message counts only when its own from.id is an allow-listed id (a
 * page-scoped id is fixed for an account; a username can change hands),
 * so nobody else in a thread, and no renamed account, ever counts.
 * Messages already handled (`seen`) and those before `since` aren't
 * fetched again. Meta's message node returns a share's link only (no
 * author or caption).
 *
 * Meta is slow here (2 to 13 seconds a message), so the per-message
 * lookups run SHARE_LOOKUPS_AT_ONCE at a time, and each one is handed to
 * `onShare` as soon as it's read (the caller stores it), so a run cut
 * short keeps what it read. Nothing starts after `deadline` (ms since
 * epoch), and the call returns by then with what it has; a lookup still
 * in flight is still handed to `onShare` when it lands.
 *
 * Each sender's thread is asked for directly (conversations?user_id=),
 * so a busy inbox never pushes it out of a "first 50" list. Meta gives
 * a message's details only for the most recent ~20 in a thread; older
 * ones answer "object gone" (100/33), which the caller handles.
 *
 * One message's trouble never sinks the rest: any error on a message
 * (Meta's, or `onShare` failing to store it) puts it in `failed` with
 * the reason, never in `shares`, so it's never marked read by mistake.
 * A thread not reached by the deadline counts as one `pending`. A thread
 * that can't be listed goes in `threadErrors`, and the other senders'
 * threads are still read.
 */
export async function suggestionShares(
  page: string,
  senders: ReadonlyMap<string, string>,
  since: Date,
  seen: ReadonlySet<string>,
  o: GraphOpts & {
    deadline?: number;
    onShare?: (s: DmShare) => Promise<void>;
    concurrency?: number;
  },
): Promise<DmRead> {
  const late = () => o.deadline != null && Date.now() > o.deadline;
  type Todo = Omit<DmShare, "links">;
  const todo: Todo[] = [];
  let threadsLeft = 0;
  const threadErrors: DmMiss[] = [];
  type Thread = {
    data?: {
      id: string;
      messages?: {
        data?: {
          id: string;
          created_time?: string;
          from?: { id?: string; username?: string };
        }[];
      };
    }[];
  };
  for (const senderIdWanted of senders.keys()) {
    if (late()) {
      threadsLeft++;
      continue;
    }
    let r: Thread;
    try {
      r = await call<Thread>(
        "GET",
        `${page}/conversations`,
        {
          platform: "instagram",
          user_id: senderIdWanted,
          fields: "id,messages.limit(50){id,created_time,from}",
        },
        o,
      );
    } catch (e) {
      threadErrors.push({
        messageId: `thread:${senderIdWanted}`,
        why: graphWhy(e),
      });
      continue;
    }
    for (const c of r.data ?? [])
      for (const m of c.messages?.data ?? []) {
        // Only the allow-listed person's own messages, by id.
        const senderId = m.from?.id ?? "";
        const sender = senders.get(senderId);
        const at = Date.parse(m.created_time ?? "");
        if (!sender || seen.has(m.id)) continue;
        if (!Number.isFinite(at) || at < since.getTime()) continue;
        todo.push({
          messageId: m.id,
          senderId,
          sender,
          sentAt: new Date(at).toISOString(),
        });
      }
  }

  const out: DmRead = {
    shares: [],
    failed: [],
    pending: 0,
    threadErrors,
  };
  const one = async (t: Todo) => {
    let links: string[];
    try {
      // Asking for shares alone: Meta refuses bigger field sets here.
      const d = await call<{ shares?: { data?: { link?: string }[] } }>(
        "GET",
        t.messageId,
        { fields: "shares" },
        o,
      );
      links = (d.shares?.data ?? [])
        .map((x) => x.link)
        .filter((l): l is string => !!l);
    } catch (e) {
      out.failed.push({
        messageId: t.messageId,
        why: graphWhy(e),
        ...(e instanceof GraphError && e.code === 100 && e.subcode === 33
          ? { gone: true }
          : {}),
      });
      return;
    }
    const s = { ...t, links };
    try {
      if (o.onShare) await o.onShare(s);
    } catch (e) {
      out.failed.push({
        messageId: t.messageId,
        why: `couldn't store it: ${(e as Error)?.message ?? e}`.slice(0, 200),
      });
      return;
    }
    out.shares.push(s);
  };
  let next = 0;
  const worker = async () => {
    while (next < todo.length && !late()) await one(todo[next++]);
  };
  const workers = Promise.all(
    Array.from(
      { length: Math.min(o.concurrency ?? SHARE_LOOKUPS_AT_ONCE, todo.length) },
      worker,
    ),
  );
  const snapshot = (): DmRead => ({
    shares: [...out.shares],
    failed: [...out.failed],
    pending: threadsLeft + todo.length - out.shares.length - out.failed.length,
    threadErrors: [...threadErrors],
  });
  if (o.deadline == null) {
    await workers;
    return snapshot();
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      workers,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, Math.max(0, o.deadline! - Date.now()));
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  // A copy: lookups still landing after the deadline can't change it.
  return snapshot();
}

/** A reply inside the 24-hour window that a person's own message opened. */
export async function sendMessage(
  page: string,
  recipientId: string,
  text: string,
  o: GraphOpts,
): Promise<SentDm> {
  const r = await call<{ recipient_id?: string; message_id?: string }>(
    "POST",
    `${page}/messages`,
    {
      recipient: JSON.stringify({ id: recipientId }),
      message: JSON.stringify({ text }),
      messaging_type: "RESPONSE",
    },
    o,
  );
  return sentDm(r);
}

// --- The DM diagnostic (/api/social/dm-debug, read only) --------------------

/** One comment as Meta has it, with who wrote it (never stored). */
export type CommentDetail = {
  id: string;
  text?: string;
  timestamp?: string;
  username?: string;
  from?: { id?: string; username?: string };
  media?: { id?: string };
  hidden?: boolean;
};

export async function commentDetail(
  commentId: string,
  o: GraphOpts,
): Promise<CommentDetail> {
  return call<CommentDetail>(
    "GET",
    commentId,
    { fields: "id,text,timestamp,username,from,media{id},hidden" },
    o,
  );
}

export type ConversationDetail = {
  id: string;
  updated_time?: string;
  messages?: {
    data?: {
      id: string;
      created_time?: string;
      message?: string;
      from?: { id?: string; username?: string };
      to?: { data?: { id?: string; username?: string }[] };
    }[];
  };
};

/**
 * Our Instagram conversation with one person (their Instagram-scoped id),
 * with its latest messages, from the Page's inbox. Empty when there is none.
 */
export async function conversationWith(
  page: string,
  igsid: string,
  o: GraphOpts,
): Promise<ConversationDetail[]> {
  const r = await call<{ data?: ConversationDetail[] }>(
    "GET",
    `${page}/conversations`,
    {
      platform: "instagram",
      user_id: igsid,
      fields:
        "id,updated_time,messages.limit(10){id,created_time,message,from,to}",
    },
    o,
  );
  return r.data ?? [];
}

/**
 * One message by its id: the message_id a send returned, or (`story`) a
 * Story reply we received, with the Story it answered.
 */
export async function messageDetail(
  messageId: string,
  o: GraphOpts,
  { story = false }: { story?: boolean } = {},
): Promise<Record<string, unknown>> {
  return call<Record<string, unknown>>(
    "GET",
    messageId,
    { fields: `id,created_time,message,from,to${story ? ",story" : ""}` },
    o,
  );
}

// --- Facebook Page cross-posts (behind SOCIAL_FACEBOOK, off) ----------------

/**
 * The same images on the Page (FB_PAGE_ID), with the live link in the
 * caption. Needs pages_manage_posts and pages_read_engagement, which James
 * adds before the flag goes on. Photos are uploaded unpublished, then one
 * feed post attaches them all.
 */
export async function facebookPost(
  page: string,
  post: { imageUrls: string[]; caption: string },
  o: Pick<GraphOpts, "token" | "appSecret" | "fetchImpl">,
): Promise<string> {
  const ids: string[] = [];
  for (const url of post.imageUrls) {
    const r = await call<{ id?: string }>(
      "POST",
      `${page}/photos`,
      { url, published: false },
      o,
    );
    if (!r.id) throw new GraphError("No Facebook photo id", 200, null, false);
    ids.push(r.id);
  }
  const params: Params = { message: post.caption };
  ids.forEach((id, i) => {
    params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id });
  });
  const r = await call<{ id?: string }>("POST", `${page}/feed`, params, o);
  if (!r.id) throw new GraphError("No Facebook post id", 200, null, true);
  return r.id;
}

// --- Insights (the Monday growth digest, read-only) ---------------------------

/** Followers right now (Meta keeps no history under 100 followers). */
export async function accountFollowers(o: GraphOpts): Promise<number | null> {
  const r = await call<{ followers_count?: number }>(
    "GET",
    o.igUserId,
    { fields: "followers_count" },
    o,
  );
  return typeof r.followers_count === "number" ? r.followers_count : null;
}

/** The account-level totals the digest reads for a window (Meta's names). */
export const ACCOUNT_METRICS = [
  "reach",
  "views",
  "profile_views",
  "website_clicks",
  "profile_links_taps",
  "accounts_engaged",
  "total_interactions",
  "saves",
  "shares",
] as const;
export type AccountMetric = (typeof ACCOUNT_METRICS)[number];

/**
 * Account totals over [since, until) (instagram_manage_insights). One call
 * per metric, so a metric Meta refuses (a new account, a renamed metric)
 * comes back null instead of failing the rest.
 */
export async function accountInsights(
  o: GraphOpts,
  since: Date,
  until: Date,
): Promise<Record<AccountMetric, number | null>> {
  const s = String(Math.floor(since.getTime() / 1000));
  const u = String(Math.floor(until.getTime() / 1000));
  const out = {} as Record<AccountMetric, number | null>;
  await Promise.all(
    ACCOUNT_METRICS.map(async (m) => {
      try {
        const r = await call<{
          data?: { total_value?: { value?: number } }[];
        }>(
          "GET",
          `${o.igUserId}/insights`,
          {
            metric: m,
            period: "day",
            metric_type: "total_value",
            since: s,
            until: u,
          },
          o,
        );
        const v = r.data?.[0]?.total_value?.value;
        out[m] = typeof v === "number" ? v : null;
      } catch {
        out[m] = null;
      }
    }),
  );
  return out;
}

export type PostInsights = {
  reach: number | null;
  views: number | null;
  saved: number | null;
  shares: number | null;
  likes: number | null;
  comments: number | null;
  total_interactions: number | null;
};

/**
 * One post's lifetime numbers. Null when Meta won't say (a Story with too
 * few viewers answers code 10: "Not enough viewers").
 */
export async function postInsights(
  o: GraphOpts,
  mediaId: string,
): Promise<PostInsights | null> {
  try {
    const r = await call<{
      data?: { name?: string; values?: { value?: number }[] }[];
    }>(
      "GET",
      `${mediaId}/insights`,
      { metric: "reach,views,saved,shares,likes,comments,total_interactions" },
      o,
    );
    const get = (n: string) => {
      const v = r.data?.find((d) => d.name === n)?.values?.[0]?.value;
      return typeof v === "number" ? v : null;
    };
    return {
      reach: get("reach"),
      views: get("views"),
      saved: get("saved"),
      shares: get("shares"),
      likes: get("likes"),
      comments: get("comments"),
      total_interactions: get("total_interactions"),
    };
  } catch {
    return null;
  }
}

/** Our recent media, newest first (one page; enough to match a week's reel). */
export async function recentMedia(
  o: GraphOpts,
  limit = 50,
): Promise<IgMedia[]> {
  const r = await call<{ data?: IgMedia[] }>(
    "GET",
    `${o.igUserId}/media`,
    {
      fields: "id,caption,media_type,media_product_type,timestamp,permalink",
      limit,
    },
    o,
  );
  return (r.data ?? []).filter((m) => typeof m?.id === "string");
}

/**
 * One Reel's lifetime numbers so far (lib/reels/insights.ts REEL_METRICS).
 * All in one call; if Meta refuses the set (a metric renamed or retired:
 * code 100), each metric is asked alone and the refused ones come back
 * null. Other errors (a bad token, a deleted Reel) throw.
 */
export async function reelInsights(
  o: GraphOpts,
  mediaId: string,
  metrics: readonly string[] = REEL_METRICS,
): Promise<{ numbers: Record<string, number | null>; refused: string[] }> {
  type R = { data?: { name?: string; values?: { value?: number }[] }[] };
  const read = (r: R, n: string) => {
    const v = r.data?.find((d) => d.name === n)?.values?.[0]?.value;
    return typeof v === "number" ? v : null;
  };
  try {
    const r = await call<R>(
      "GET",
      `${mediaId}/insights`,
      { metric: metrics.join(",") },
      o,
    );
    return {
      numbers: Object.fromEntries(metrics.map((m) => [m, read(r, m)])),
      refused: [],
    };
  } catch (e) {
    if (!(e instanceof GraphError) || e.code !== 100 || objectGone(e)) throw e;
  }
  const numbers: Record<string, number | null> = {};
  const refused: string[] = [];
  for (const m of metrics) {
    try {
      numbers[m] = read(
        await call<R>("GET", `${mediaId}/insights`, { metric: m }, o),
        m,
      );
    } catch (e) {
      if (!(e instanceof GraphError) || e.code !== 100 || objectGone(e))
        throw e;
      numbers[m] = null;
      refused.push(m);
    }
  }
  return { numbers, refused };
}

/** The Facebook Page's followers (a plain field: no extra permission). */
export async function pageFollowers(
  page: string,
  o: Pick<GraphOpts, "token" | "appSecret" | "fetchImpl">,
): Promise<number | null> {
  const r = await call<{ followers_count?: number }>(
    "GET",
    page,
    { fields: "followers_count" },
    o,
  );
  return typeof r.followers_count === "number" ? r.followers_count : null;
}
