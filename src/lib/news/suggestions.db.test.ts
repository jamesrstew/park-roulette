import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { testDbOn } from "@/lib/local-db";
import type { SentIssue } from "./cooldowns";

/**
 * Parents' corner suggestions against a real (local) Postgres, with Meta
 * and Instagram's post pages mocked. Opt-in: TEST_DATABASE_URL on
 * localhost, migrated (see sender.db.test.ts).
 */
const URL_ = process.env.TEST_DATABASE_URL ?? "";
const local = testDbOn(URL_);
const NOW = new Date("2026-12-03T12:00:00Z");
const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
const JAMES = "1441606531378643";

describe.skipIf(!local)("Parents' corner suggestions, against Postgres", () => {
  let mods: {
    db: typeof import("@/db").db;
    sql: typeof import("drizzle-orm").sql;
    s: typeof import("./suggestions");
  };
  const q = (text: string) => mods.db.execute(mods.sql.raw(text));
  const calls: string[] = [];
  /** Shared by DM, per message id. */
  let shares: Record<string, string[]>;
  let messages: {
    id: string;
    created_time: string;
    from: { id: string; username: string };
  }[];
  /** The media each account's Business Discovery returns. */
  let pages: Record<string, object[]>;
  /** Business Discovery answers this status (a rate limit is 403). */
  let discoveryStatus: number;
  /** Milliseconds Business Discovery takes to answer. */
  let discoveryDelay: number;
  /** Milliseconds each message's shares lookup takes. */
  let shareDelay: number;
  /** What listing the inbox answers. */
  let listingStatus: number;
  /** Meta's error for a message's shares lookup, by message id. */
  let messageErr: Record<
    string,
    { status: number; code: number; subcode?: number }
  >;

  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(input));
    calls.push(`${init?.method ?? "GET"} ${u.hostname}${u.pathname}`);
    if (u.hostname === "www.instagram.com") {
      expect(init?.redirect).toBe("manual");
      const code = u.pathname.split("/")[2];
      if (code === "REDIRECT01")
        return new Response(null, {
          status: 302,
          headers: { location: "https://www.instagram.com/accounts/login/" },
        });
      const owner =
        code === "DgDE7QIBEMP"
          ? "corporate.bro"
          : code === "DROPPED001"
            ? "dropped.acct"
            : "lukedonkin";
      return new Response(
        `<meta property="og:url" content="https://www.instagram.com/${owner}/reel/${code}/" />`,
        { headers: { "content-type": "text/html" } },
      );
    }
    const path = u.pathname.replace(/^\/v\d+\.\d+\//, "");
    if (path === "page1/conversations" && listingStatus !== 200)
      return Response.json(
        { error: { code: 2, message: "Service temporarily unavailable" } },
        { status: listingStatus },
      );
    // Each sender's own thread, by their id.
    if (path === "page1/conversations")
      return Response.json({
        data:
          u.searchParams.get("user_id") === JAMES
            ? [{ id: "conv1", messages: { data: messages } }]
            : [],
      });
    if (messageErr[path])
      return Response.json(
        {
          error: {
            code: messageErr[path].code,
            error_subcode: messageErr[path].subcode,
            message: "nope",
          },
        },
        { status: messageErr[path].status },
      );
    if (shares[path] && shareDelay)
      await new Promise((r) => setTimeout(r, shareDelay));
    if (shares[path])
      return Response.json({
        shares: { data: shares[path].map((link) => ({ link })) },
      });
    if (path === "17890000") {
      if (discoveryDelay)
        await new Promise((r) => setTimeout(r, discoveryDelay));
      if (discoveryStatus !== 200)
        return Response.json(
          { error: { code: 4, message: "Application request limit reached" } },
          { status: discoveryStatus },
        );
      const f = u.searchParams.get("fields") ?? "";
      const user = f.match(/username\(([^)]+)\)/)?.[1] ?? "";
      return Response.json({
        business_discovery: {
          username: user,
          profile_picture_url: null,
          media: { data: pages[user] ?? [] },
        },
      });
    }
    return new Response("nope", { status: 404 });
  }) as typeof fetch;

  const reel = (code: string, id: string, extra: object = {}) => ({
    id,
    caption: "Good talk see ya next year",
    media_type: "VIDEO",
    media_product_type: "REELS",
    media_url: "https://scontent.cdninstagram.com/v.mp4",
    thumbnail_url: "https://scontent.cdninstagram.com/t.jpg",
    permalink: `https://www.instagram.com/reel/${code}/`,
    timestamp: ago(12).toISOString(),
    like_count: 49_000,
    ...extra,
  });
  const from = (id = JAMES) => ({ id, username: "jamesrstewart" });

  beforeAll(async () => {
    process.env.DATABASE_URL = URL_;
    process.env.IG_ACCESS_TOKEN = "tok";
    process.env.IG_USER_ID = "17890000";
    process.env.FB_PAGE_ID = "page1";
    delete process.env.IG_APP_SECRET;
    const [{ db }, { sql }, s] = await Promise.all([
      import("@/db"),
      import("drizzle-orm"),
      import("./suggestions"),
    ]);
    mods = { db, sql, s };
  });

  afterAll(() => {
    delete process.env.IG_ACCESS_TOKEN;
    delete process.env.IG_USER_ID;
    delete process.env.FB_PAGE_ID;
  });

  beforeEach(async () => {
    calls.length = 0;
    discoveryStatus = 200;
    discoveryDelay = 0;
    shareDelay = 0;
    listingStatus = 200;
    messageErr = {};
    await q(
      `truncate news_ig_suggestions, news_ig_dm_seen, news_ig_dm_deferred, news_ig_dm_sync, x_author_stats, alert_log restart identity`,
    );
    messages = [
      { id: "m1", created_time: ago(10).toISOString(), from: from() },
      { id: "m2", created_time: ago(9).toISOString(), from: from() },
      // Just words, no share: recorded as seen all the same.
      { id: "m4", created_time: ago(8).toISOString(), from: from() },
      // The right username with another id: never counts.
      { id: "m5", created_time: ago(8).toISOString(), from: from("999") },
      {
        id: "m3",
        created_time: ago(9).toISOString(),
        from: { id: "1", username: "park_roulette" },
      },
    ];
    shares = {
      m1: ["https://www.instagram.com/reel/DgDE7QIBEMP/"],
      m2: [
        "https://www.instagram.com/reel/DfT1HFTRyiv/",
        "https://example.com/not-a-post",
      ],
      m4: [],
      m5: ["https://www.instagram.com/reel/IMPOSTER01/"],
      m3: ["https://www.instagram.com/reel/NOTJAMES01/"],
    };
    pages = {
      "corporate.bro": [reel("DgDE7QIBEMP", "111")],
      // Credits another creator: fails a check, so it's skipped.
      lukedonkin: [reel("DfT1HFTRyiv", "222", { caption: "via @someone" })],
      "dropped.acct": [reel("DROPPED001", "333")],
    };
  });

  /** The daily read of the inbox (the only one). */
  const sync = (deadlineMs?: number) =>
    mods.s.syncSuggestionDms({ now: NOW, fetchImpl, deadlineMs });
  /** A plan's check of what's stored (never the inbox). */
  const plan = (
    history: SentIssue[] = [],
    cooling = new Set<string>(),
    deadlineMs?: number,
  ) =>
    mods.s.suggestedCandidates({
      now: NOW,
      history,
      cooling,
      fetchImpl,
      deadlineMs,
    });
  /** The daily read, then a plan. */
  const run = async (
    history: SentIssue[] = [],
    cooling = new Set<string>(),
    deadlineMs?: number,
  ) => {
    await sync();
    return plan(history, cooling, deadlineMs);
  };
  const alerts = async (key: string) => {
    // alertLater sends after the call returns (outside a request: now).
    await new Promise((res) => setTimeout(res, 50));
    // A per-message email's key ends in ":<message id>".
    return q(
      `select key from alert_log where key = '${key}' or key like '${key}:%'`,
    );
  };

  it("turns James's shared posts into candidates that passed every check", async () => {
    const r = await run();
    expect(r.status).toBe("ok");
    // Links that weren't a post are the daily read's to count, not the plan's.
    expect(r.unparsed).toBe(0);
    expect(r.candidates.map((c) => [c.id, c.username, c.suggested_by])).toEqual(
      [["111", "corporate.bro", "jamesrstewart"]],
    );
    expect(r.report).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          account: "lukedonkin",
          status: "skipped",
          why: "credits another creator",
        }),
        expect.objectContaining({
          account: "corporate.bro",
          status: "candidate",
        }),
      ]),
    );
    // Only James's own messages, by id; nothing is written to Meta.
    const rows = await q(
      `select shortcode, sender_id from news_ig_suggestions order by shortcode`,
    );
    expect(rows).toEqual([
      { shortcode: "DfT1HFTRyiv", sender_id: JAMES },
      { shortcode: "DgDE7QIBEMP", sender_id: JAMES },
    ]);
    expect(calls.some((c) => c.endsWith("/m5"))).toBe(false);
    expect(calls.every((c) => c.startsWith("GET "))).toBe(true);
    // Every handled message is recorded, a share or not.
    const seen = await q(
      `select message_id from news_ig_dm_seen order by message_id`,
    );
    expect(seen.map((x) => x.message_id)).toEqual(["m1", "m2", "m4"]);
  });

  it("doesn't read a handled message twice", async () => {
    await run();
    calls.length = 0;
    await run();
    expect(calls.some((c) => /\/m[124]$/.test(c))).toBe(false);
  });

  it("retires a suggestion after 2 failures", async () => {
    await run();
    await run();
    const [row] = await q(
      `select status, failures from news_ig_suggestions where shortcode = 'DfT1HFTRyiv'`,
    );
    expect(row).toEqual({ status: "retired", failures: 2 });
    calls.length = 0;
    const r = await run();
    expect(r.report.some((x) => x.account === "lukedonkin")).toBe(false);
  });

  it("reports a Meta rate limit as api_error, with no strike", async () => {
    discoveryStatus = 403;
    const r = await run();
    expect(r.status).toBe("api_error");
    expect(r.candidates).toEqual([]);
    expect(r.report.every((x) => x.why?.startsWith("Meta error"))).toBe(true);
    const rows = await q(`select failures, status from news_ig_suggestions`);
    expect(rows.every((x) => x.failures === 0 && x.status === "open")).toBe(
      true,
    );
  });

  it("returns on time with what it has", async () => {
    await sync();
    discoveryDelay = 400;
    const t = Date.now();
    const r = await plan([], new Set(), 250);
    expect(Date.now() - t).toBeLessThan(380);
    expect(r.status).toBe("timeout");
    // The checks still in flight land before the next test's rows exist.
    await new Promise((res) => setTimeout(res, 500));
  });

  it("never brings back an account dropped or flagged from the universe", async () => {
    await q(`insert into x_author_stats (author_id, username, dropped_reason)
      values ('9', 'Dropped.Acct', 'political')`);
    messages = [{ id: "m7", created_time: ago(5).toISOString(), from: from() }];
    shares = { m7: ["https://www.instagram.com/reel/DROPPED001/"] };
    const r = await run();
    expect(r.candidates).toEqual([]);
    expect(r.report[0]).toMatchObject({
      account: "dropped.acct",
      why: "dropped or flagged from the universe",
    });
  });

  it("keeps an account featured in the last 8 weeks out", async () => {
    const r = await run([], new Set(["corporate.bro"]));
    expect(r.candidates).toEqual([]);
  });

  it("follows no redirect on the post page", async () => {
    messages = [{ id: "m8", created_time: ago(5).toISOString(), from: from() }];
    shares = { m8: ["https://www.instagram.com/reel/REDIRECT01/"] };
    const r = await run();
    expect(r.report[0]).toMatchObject({
      account: null,
      why: "couldn't tell whose post it is",
    });
    expect(calls.some((c) => c.includes("/accounts/login"))).toBe(false);
  });

  it("marks a suggestion used once an issue ran it, and never offers it again", async () => {
    await run();
    const history = [
      {
        issueDate: "2026-11-26",
        body: {
          meme: {
            snapshot: {
              kind: "instagram",
              id: "111",
              permalink: "https://www.instagram.com/reel/DgDE7QIBEMP/",
            },
          },
        },
      },
    ] as unknown as SentIssue[];
    const r = await run(history);
    expect(r.candidates).toEqual([]);
    const [row] = await q(
      `select status, used_issue_date::text as d from news_ig_suggestions where shortcode = 'DgDE7QIBEMP'`,
    );
    expect(row).toEqual({ status: "used", d: "2026-11-26" });
  });

  it("expires suggestions older than 60 days", async () => {
    await q(`insert into news_ig_suggestions (message_id, sender, sender_id, permalink, shortcode, sent_at)
      values ('old', 'jamesrstewart', '${JAMES}', 'https://www.instagram.com/reel/OLDCODE01/', 'OLDCODE01', '${ago(61).toISOString()}')`);
    await run();
    const [row] = await q(
      `select status from news_ig_suggestions where message_id = 'old'`,
    );
    expect(row.status).toBe("expired");
  });

  it("the daily sync stores James's shares and finds their accounts; the plan never reads the inbox", async () => {
    const r = await sync();
    expect(r).toEqual({
      status: "ok",
      read: 3,
      unparsed: 1,
      failed: 0,
      lost: 0,
      pending: 0,
      resolved: 2,
    });
    const rows = await q(
      `select shortcode, status, account, media_id from news_ig_suggestions order by shortcode`,
    );
    expect(rows).toEqual([
      {
        shortcode: "DfT1HFTRyiv",
        status: "open",
        account: "lukedonkin",
        media_id: "222",
      },
      {
        shortcode: "DgDE7QIBEMP",
        status: "open",
        account: "corporate.bro",
        media_id: "111",
      },
    ]);
    const seen = await q(
      `select message_id from news_ig_dm_seen order by message_id`,
    );
    expect(seen.map((x) => x.message_id)).toEqual(["m1", "m2", "m4"]);
    calls.length = 0;
    const p = await plan();
    expect(p.candidates.map((c) => c.id)).toEqual(["111"]);
    expect(calls.some((c) => c.includes("conversations"))).toBe(false);
    expect(calls.some((c) => /\/(conv1|m\d+)$/.test(c))).toBe(false);
    expect(calls.some((c) => c.includes("www.instagram.com"))).toBe(false);
    expect(calls.some((c) => c.includes("17890000"))).toBe(true);
  });

  it("a plan never reads the inbox, even with nothing stored", async () => {
    const p = await plan();
    expect(p.candidates).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("a plan emails when the daily read didn't run lately, and goes on with what's stored", async () => {
    await q(`insert into news_ig_suggestions (message_id, sender, sender_id, permalink, shortcode, sent_at, account, media_id)
      values ('mz', 'jamesrstewart', '${JAMES}', 'https://www.instagram.com/reel/DgDE7QIBEMP/', 'DgDE7QIBEMP', '${ago(3).toISOString()}', 'corporate.bro', '111')`);
    // Never ran.
    const p = await plan();
    expect(p.candidates.map((c) => c.id)).toEqual(["111"]);
    expect(await alerts("news:suggestions:dm-stale")).toHaveLength(1);
    // Ran 2 days ago: still stale. (The alert's 23-hour window holds it.)
    await q(`truncate alert_log`);
    await q(
      `insert into news_ig_dm_sync (id, ok_at) values (1, '${ago(2).toISOString()}')`,
    );
    await plan();
    expect(await alerts("news:suggestions:dm-stale")).toHaveLength(1);
    // Ran this morning: quiet.
    await q(`truncate alert_log`);
    await q(`update news_ig_dm_sync set ok_at = '${NOW.toISOString()}'`);
    await plan();
    expect(await alerts("news:suggestions:dm-stale")).toHaveLength(0);
  });

  it("never marks a message seen because of an error: it's tried again every day", async () => {
    messageErr = {
      // "Object gone", which a missing permission also looks like.
      m1: { status: 400, code: 100, subcode: 33 },
      m2: { status: 400, code: 190 },
    };
    const first = await sync();
    // Some failed, the inbox was listed: not an error for the cron.
    expect(first).toMatchObject({ status: "ok", read: 1, failed: 2 });
    await sync();
    const seen = await q(`select message_id from news_ig_dm_seen`);
    expect(seen.map((x) => x.message_id)).toEqual(["m4"]);
    const log = await q(
      `select message_id, tries, last_error from news_ig_dm_deferred order by message_id`,
    );
    expect(log.map((x) => [x.message_id, x.tries])).toEqual([
      ["m1", 2],
      ["m2", 2],
    ]);
    expect(String(log[0].last_error)).toMatch(/100\/33/);
    // Readable again: read, and its log row goes.
    messageErr = {};
    await sync();
    expect(
      (
        await q(`select message_id from news_ig_dm_seen order by message_id`)
      ).map((x) => x.message_id),
    ).toEqual(["m1", "m2", "m4"]);
    expect(await q(`select message_id from news_ig_dm_deferred`)).toEqual([]);
  });

  it("emails once when a message is unreadable on its third run, never again", async () => {
    messages = [messages[0]];
    messageErr = { m1: { status: 500, code: 2 } };
    await sync();
    await sync();
    // Two runs: not yet.
    expect(await alerts("news:suggestions:dm-unreadable")).toHaveLength(0);
    await sync();
    expect(await alerts("news:suggestions:dm-unreadable")).toHaveLength(1);
    const [row] = await q(`select tries, alerted_at from news_ig_dm_deferred`);
    expect(row.tries).toBe(3);
    expect(row.alerted_at).not.toBeNull();
    // A fourth run, past the alert's window: no second email for m1.
    await q(`truncate alert_log`);
    await sync();
    expect(await alerts("news:suggestions:dm-unreadable")).toHaveLength(0);
  });

  it("a row under 3 runs doesn't alert", async () => {
    await q(`insert into news_ig_dm_deferred (message_id, first_at, last_at, tries, last_error)
      values ('m1', '${ago(1).toISOString()}', '${ago(1).toISOString()}', 1, 'Meta said 500')`);
    messageErr = { m1: { status: 500, code: 2 } };
    await sync();
    expect(
      await q(
        `select key from alert_log where key like 'news:suggestions:dm%'`,
      ),
    ).toEqual([]);
  });

  it("gives up after a week: one last email, then the message is seen", async () => {
    await q(`insert into news_ig_dm_deferred (message_id, first_at, last_at, tries, last_error, alerted_at)
      values ('m1', '${ago(7).toISOString()}', '${ago(1).toISOString()}', 6, 'Meta said 400', '${ago(4).toISOString()}')`);
    messageErr = { m1: { status: 400, code: 100, subcode: 33 } };
    const r = await sync();
    expect(r.lost).toBe(1);
    expect(await alerts("news:suggestions:dm-lost")).toHaveLength(1);
    expect(
      (await q(`select message_id from news_ig_dm_seen`)).map(
        (x) => x.message_id,
      ),
    ).toContain("m1");
    expect(
      await q(
        `select message_id from news_ig_dm_deferred where message_id = 'm1'`,
      ),
    ).toEqual([]);
  });

  it("a row Meta stopped listing that James never heard about gets one email, then goes", async () => {
    // First failed 5 days ago, last tried 4 days ago: not in today's list.
    await q(`insert into news_ig_dm_deferred (message_id, first_at, last_at, tries, last_error)
      values ('m-old', '${ago(5).toISOString()}', '${ago(4).toISOString()}', 2, 'Meta said 500')`);
    await sync();
    expect(await q(`select message_id from news_ig_dm_deferred`)).toEqual([]);
    expect(await alerts("news:suggestions:dm-unlisted")).toHaveLength(1);
  });

  it("a row Meta stopped listing that James already heard about gets the lost email, then goes", async () => {
    await q(`insert into news_ig_dm_deferred (message_id, first_at, last_at, tries, last_error, alerted_at)
      values ('m-old', '${ago(10).toISOString()}', '${ago(5).toISOString()}', 5, 'Meta said 500', '${ago(7).toISOString()}')`);
    await sync();
    expect(await q(`select message_id from news_ig_dm_deferred`)).toEqual([]);
    expect(await alerts("news:suggestions:dm-lost")).toEqual([
      { key: "news:suggestions:dm-lost" },
    ]);
  });

  it("keeps a given-up message for next run when its email didn't go out", async () => {
    await q(`insert into news_ig_dm_deferred (message_id, first_at, last_at, tries, last_error, alerted_at)
      values ('m1', '${ago(7).toISOString()}', '${ago(1).toISOString()}', 6, 'Meta said 400', '${ago(4).toISOString()}')`);
    // Its email was just sent (say, by another run): this one is held back.
    await q(
      `insert into alert_log (key, sent_at, suppressed) values ('news:suggestions:dm-lost', now(), 0)`,
    );
    messageErr = { m1: { status: 400, code: 100, subcode: 33 } };
    const r = await sync();
    expect(r.lost).toBe(0);
    expect(
      await q(
        `select message_id from news_ig_dm_deferred where message_id = 'm1'`,
      ),
    ).toEqual([{ message_id: "m1" }]);
    expect(
      (await q(`select message_id from news_ig_dm_seen`)).map(
        (x) => x.message_id,
      ),
    ).not.toContain("m1");
  });

  it("never prunes or emails about unlisted rows when listing the inbox failed", async () => {
    await q(`insert into news_ig_dm_deferred (message_id, first_at, last_at, tries, last_error, alerted_at)
      values ('m-a', '${ago(6).toISOString()}', '${ago(4).toISOString()}', 3, 'Meta said 500', '${ago(4).toISOString()}'),
             ('m-b', '${ago(5).toISOString()}', '${ago(4).toISOString()}', 2, 'Meta said 500', null)`);
    // An expired token: every thread fails, for days.
    listingStatus = 500;
    await sync();
    expect(
      (
        await q(
          `select message_id from news_ig_dm_deferred order by message_id`,
        )
      ).map((x) => x.message_id),
    ).toEqual(["m-a", "m-b"]);
    expect(await alerts("news:suggestions:dm-lost")).toHaveLength(0);
    expect(await alerts("news:suggestions:dm-unlisted")).toHaveLength(0);
  });

  it("sends one email per kind per run, listing every message", async () => {
    for (const id of ["m1", "m2"])
      await q(`insert into news_ig_dm_deferred (message_id, first_at, last_at, tries, last_error)
        values ('${id}', '${ago(2).toISOString()}', '${ago(1).toISOString()}', 2, 'Meta said 500')`);
    messageErr = {
      m1: { status: 500, code: 2 },
      m2: { status: 500, code: 2 },
    };
    await sync();
    const rows = await q(
      `select key from alert_log where key like 'news:suggestions:dm-unreadable%'`,
    );
    expect(rows).toEqual([{ key: "news:suggestions:dm-unreadable" }]);
    const told = await q(
      `select message_id from news_ig_dm_deferred where alerted_at is not null order by message_id`,
    );
    expect(told.map((x) => x.message_id)).toEqual(["m1", "m2"]);
  });

  it("never sends the unreadable email for messages Meta calls gone", async () => {
    await q(`insert into news_ig_dm_deferred (message_id, first_at, last_at, tries, last_error)
      values ('m1', '${ago(2).toISOString()}', '${ago(1).toISOString()}', 2, 'Meta said 400')`);
    messageErr = { m1: { status: 400, code: 100, subcode: 33 } };
    await sync();
    expect(await alerts("news:suggestions:dm-unreadable")).toHaveLength(0);
    const [row] = await q(`select tries, alerted_at from news_ig_dm_deferred`);
    expect(row).toEqual({ tries: 3, alerted_at: null });
  });

  it("old messages Meta calls gone don't count toward the permissions email", async () => {
    messageErr = {
      m1: { status: 400, code: 100, subcode: 33 },
      m2: { status: 400, code: 100, subcode: 33 },
      m4: { status: 400, code: 100, subcode: 33 },
    };
    await sync();
    expect(await alerts("news:suggestions:dm-permissions")).toHaveLength(0);
  });

  it("a row not tried this run isn't in the unreadable email", async () => {
    // Last tried 2 days ago (not listed today), first 5 days ago.
    await q(`insert into news_ig_dm_deferred (message_id, first_at, last_at, tries, last_error)
      values ('m-gone', '${ago(5).toISOString()}', '${ago(2).toISOString()}', 4, 'Meta said 500')`);
    await sync();
    expect(await alerts("news:suggestions:dm-unreadable")).toHaveLength(0);
    // Still logged (pruned only after 3 days untouched).
    expect(await q(`select message_id from news_ig_dm_deferred`)).toEqual([
      { message_id: "m-gone" },
    ]);
  });

  it("emails about permissions when every message tried (2 or more) errored", async () => {
    messageErr = {
      m1: { status: 400, code: 10 },
      m2: { status: 400, code: 10 },
      m4: { status: 400, code: 10 },
    };
    await sync();
    expect(await alerts("news:suggestions:dm-permissions")).toHaveLength(1);
    // Just one message tried, and it errored: not enough to say.
    await q(`truncate alert_log, news_ig_dm_deferred`);
    messages = [messages[0]];
    messageErr = { m1: { status: 400, code: 10 } };
    await sync();
    expect(await alerts("news:suggestions:dm-permissions")).toHaveLength(0);
  });

  it("messages James already heard about don't count toward the permissions email", async () => {
    for (const id of ["m1", "m2"])
      await q(`insert into news_ig_dm_deferred (message_id, first_at, last_at, tries, last_error, alerted_at)
        values ('${id}', '${ago(4).toISOString()}', '${ago(1).toISOString()}', 3, 'Meta said 400', '${ago(1).toISOString()}')`);
    messages = messages.filter((m) => m.id === "m1" || m.id === "m2");
    messageErr = {
      m1: { status: 400, code: 10 },
      m2: { status: 400, code: 10 },
    };
    await sync();
    expect(await alerts("news:suggestions:dm-permissions")).toHaveLength(0);
  });

  it("emails when listing the inbox fails, and doesn't count it as a read", async () => {
    listingStatus = 500;
    const r = await sync();
    expect(r.status).toBe("api_error");
    expect(await alerts("news:suggestions:dm")).toHaveLength(1);
    expect(await q(`select ok_at from news_ig_dm_sync`)).toEqual([]);
  });

  it("the daily sync tries the longest-untried suggestions first", async () => {
    messages = [];
    for (let i = 0; i < 21; i++)
      await q(`insert into news_ig_suggestions (message_id, sender, sender_id, permalink, shortcode, sent_at, resolve_tried_at)
        values ('s${i}', 'jamesrstewart', '${JAMES}', 'https://www.instagram.com/reel/MISS${String(i).padStart(5, "0")}/', 'MISS${String(i).padStart(5, "0")}', '${ago(1).toISOString()}', '${ago(1).toISOString()}')`);
    await q(`insert into news_ig_suggestions (message_id, sender, sender_id, permalink, shortcode, sent_at)
      values ('fresh', 'jamesrstewart', '${JAMES}', 'https://www.instagram.com/reel/DgDE7QIBEMP/', 'DgDE7QIBEMP', '${ago(30).toISOString()}')`);
    const r = await sync();
    // The never-tried (and older) one still gets its turn.
    expect(r.resolved).toBe(1);
    const [row] = await q(
      `select media_id from news_ig_suggestions where message_id = 'fresh'`,
    );
    expect(row.media_id).toBe("111");
  });

  it("the daily sync leaves suggestions a plan already struck to the plan", async () => {
    await q(`insert into news_ig_suggestions (message_id, sender, sender_id, permalink, shortcode, sent_at, failures, note)
      values ('mx', 'jamesrstewart', '${JAMES}', 'https://www.instagram.com/reel/DgDE7QIBEMP/', 'DgDE7QIBEMP', '${ago(3).toISOString()}', 1, 'not in the account''s recent posts')`);
    messages = [];
    const r = await sync();
    expect(r.resolved).toBe(0);
    expect(calls.some((c) => c.includes("www.instagram.com"))).toBe(false);
  });

  it("the plan finds a post by its stored media id, even when the link's code doesn't match", async () => {
    await q(
      `insert into news_ig_dm_sync (id, ok_at) values (1, '${NOW.toISOString()}')`,
    );
    await q(`insert into news_ig_suggestions (message_id, sender, sender_id, permalink, shortcode, sent_at, account, media_id)
      values ('my', 'jamesrstewart', '${JAMES}', 'https://www.instagram.com/reel/SHAREDALIAS/', 'SHAREDALIAS', '${ago(3).toISOString()}', 'corporate.bro', '111')`);
    const r = await plan();
    expect(r.candidates.map((c) => c.id)).toEqual(["111"]);
    expect(calls.some((c) => c.includes("www.instagram.com"))).toBe(false);
  });

  it("the plan checks at once: two shares that take 200 ms each land in 350", async () => {
    await q(
      `insert into news_ig_dm_sync (id, ok_at) values (1, '${NOW.toISOString()}')`,
    );
    await q(`insert into news_ig_suggestions (message_id, sender, sender_id, permalink, shortcode, sent_at, account, media_id)
      values ('a', 'jamesrstewart', '${JAMES}', 'https://www.instagram.com/reel/DfT1HFTRyiv/', 'DfT1HFTRyiv', '${ago(1).toISOString()}', 'lukedonkin', '222'),
             ('b', 'jamesrstewart', '${JAMES}', 'https://www.instagram.com/reel/DgDE7QIBEMP/', 'DgDE7QIBEMP', '${ago(20).toISOString()}', 'corporate.bro', '111')`);
    discoveryDelay = 200;
    // One at a time would take 400 and run out.
    const r = await plan([], new Set(), 350);
    expect(r.status).toBe("ok");
    expect(r.report.map((x) => x.account)).toEqual([
      "lukedonkin",
      "corporate.bro",
    ]);
    const rows = await q(
      `select checked_at from news_ig_suggestions where checked_at is null`,
    );
    expect(rows).toEqual([]);
  });

  it("the plan takes the least recently checked first, so older shares get their turn", async () => {
    await q(
      `insert into news_ig_dm_sync (id, ok_at) values (1, '${NOW.toISOString()}')`,
    );
    // The newest share, checked last week; five older ones never checked.
    await q(`insert into news_ig_suggestions (message_id, sender, sender_id, permalink, shortcode, sent_at, account, media_id, checked_at)
      values ('checked', 'jamesrstewart', '${JAMES}', 'https://www.instagram.com/reel/DgDE7QIBEMP/', 'DgDE7QIBEMP', '${ago(1).toISOString()}', 'corporate.bro', '111', '${ago(7).toISOString()}')`);
    for (let i = 0; i < 5; i++)
      await q(`insert into news_ig_suggestions (message_id, sender, sender_id, permalink, shortcode, sent_at, account, media_id)
        values ('n${i}', 'jamesrstewart', '${JAMES}', 'https://www.instagram.com/reel/DgDE7QIBEMP/', 'DgDE7QIBEMP', '${ago(2 + i).toISOString()}', 'corporate.bro', '111')`);
    // Each check outlasts the plan: only the first 4 ever start.
    discoveryDelay = 600;
    const r = await plan([], new Set(), 300);
    expect(r.status).toBe("timeout");
    await new Promise((res) => setTimeout(res, 900));
    const rows = await q(
      `select message_id from news_ig_suggestions where checked_at > '${ago(1).toISOString()}' order by message_id`,
    );
    expect(rows.map((x) => x.message_id)).toEqual(["n0", "n1", "n2", "n3"]);
  });

  it("a rerun the same day checks what the first run did, first", async () => {
    await q(
      `insert into news_ig_dm_sync (id, ok_at) values (1, '${NOW.toISOString()}')`,
    );
    // Checked this morning (a candidate then), and one never checked.
    await q(`insert into news_ig_suggestions (message_id, sender, sender_id, permalink, shortcode, sent_at, account, media_id, checked_at)
      values ('first', 'jamesrstewart', '${JAMES}', 'https://www.instagram.com/reel/DgDE7QIBEMP/', 'DgDE7QIBEMP', '${ago(9).toISOString()}', 'corporate.bro', '111', '${new Date(NOW.getTime() - 3_600_000).toISOString()}')`);
    for (let i = 0; i < 4; i++)
      await q(`insert into news_ig_suggestions (message_id, sender, sender_id, permalink, shortcode, sent_at, account, media_id)
        values ('new${i}', 'jamesrstewart', '${JAMES}', 'https://www.instagram.com/reel/DfT1HFTRyiv/', 'DfT1HFTRyiv', '${ago(1).toISOString()}', 'lukedonkin', '222')`);
    discoveryDelay = 600;
    await plan([], new Set(), 300);
    await new Promise((res) => setTimeout(res, 900));
    const [row] = await q(
      `select checked_at from news_ig_suggestions where message_id = 'first'`,
    );
    expect(new Date(String(row.checked_at)).getTime()).toBe(NOW.getTime());
  });

  it("a rate limit Meta sends as a 400 is no strike, and stops the plan's calls", async () => {
    await sync();
    discoveryStatus = 400;
    calls.length = 0;
    const r = await plan();
    expect(r.status).toBe("api_error");
    expect(r.report.some((x) => x.why?.includes("Meta rate limit"))).toBe(true);
    const rows = await q(`select failures, status from news_ig_suggestions`);
    expect(rows.every((x) => x.failures === 0 && x.status === "open")).toBe(
      true,
    );
  });

  it("keeps what it read when the deadline cuts it short", async () => {
    shareDelay = 120;
    const r = await sync(40);
    expect(r.status).toBe("timeout");
    // The lookups in flight still store themselves when they land.
    await new Promise((res) => setTimeout(res, 250));
    const seen = await q(
      `select message_id from news_ig_dm_seen order by message_id`,
    );
    expect(seen.map((x) => x.message_id)).toEqual(["m1", "m2", "m4"]);
    const [n] = await q(`select count(*)::int as n from news_ig_suggestions`);
    expect(n.n).toBe(2);
  });

  it("does nothing without Meta keys", async () => {
    delete process.env.FB_PAGE_ID;
    try {
      const r = await run();
      expect(r).toEqual({
        candidates: [],
        report: [],
        status: "no_token",
        unparsed: 0,
      });
      expect(calls).toEqual([]);
    } finally {
      process.env.FB_PAGE_ID = "page1";
    }
  });
});
