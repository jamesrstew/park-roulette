import { describe, expect, it } from "vitest";
import { suggestionShares } from "@/lib/social/graph";
import { dmAlert, suggestionTrouble } from "./suggest";

/**
 * Reading James's DMs when Meta is slow (December 2026): 2 to 13 seconds
 * a message in production, so the lookups run a few at a time and each
 * is handed over (stored) as soon as it's read.
 */
const JAMES = "1441606531378643";

/** n messages from James; each shares lookup takes `ms`. */
function slowGraph(
  n: number,
  ms: number,
  o: {
    failing?: Record<
      string,
      { status: number; code: number; subcode?: number }
    >;
    textOnly?: Set<string>;
  } = {},
) {
  let inFlight = 0;
  let most = 0;
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const u = new URL(String(input));
    const path = u.pathname.replace(/^\/v\d+\.\d+\//, "");
    // Each sender's thread, asked for by their id.
    if (path === "page1/conversations")
      return Response.json({
        data:
          u.searchParams.get("user_id") === JAMES
            ? [
                {
                  id: "c-james",
                  messages: {
                    data: Array.from({ length: n }, (_, i) => ({
                      id: `m${i}`,
                      created_time: "2026-11-23T21:19:17+0000",
                      from: { id: JAMES, username: "jamesrstewart" },
                    })),
                  },
                },
              ]
            : [],
      });
    inFlight++;
    most = Math.max(most, inFlight);
    await new Promise((r) => setTimeout(r, ms));
    inFlight--;
    const f = o.failing?.[path];
    if (f)
      return Response.json(
        { error: { code: f.code, error_subcode: f.subcode, message: "nope" } },
        { status: f.status },
      );
    if (o.textOnly?.has(path)) return Response.json({ id: path });
    return Response.json({
      shares: {
        data: [{ link: `https://www.instagram.com/reel/CODE${path}/` }],
      },
    });
  }) as typeof fetch;
  return { fetchImpl, most: () => most };
}

const senders = new Map([[JAMES, "jamesrstewart"]]);
const since = new Date("2026-10-01T00:00:00Z");
const base = { token: "tok", igUserId: "1789" };

describe("reading James's DMs when Meta is slow", () => {
  it("looks up shares a few at a time and hands each over as it's read", async () => {
    const g = slowGraph(12, 30);
    const handed: string[] = [];
    const t = Date.now();
    const out = await suggestionShares("page1", senders, since, new Set(), {
      ...base,
      fetchImpl: g.fetchImpl,
      concurrency: 4,
      onShare: async (s) => {
        handed.push(s.messageId);
      },
    });
    expect(out.shares).toHaveLength(12);
    expect([...handed].sort()).toEqual(
      out.shares.map((s) => s.messageId).sort(),
    );
    expect(g.most()).toBe(4);
    // 12 lookups of 30 ms, 4 at a time: about 90 ms, not 360.
    expect(Date.now() - t).toBeLessThan(300);
  });

  it("returns by the deadline with what it read; lookups in flight still land", async () => {
    const g = slowGraph(10, 60);
    const handed: string[] = [];
    const t = Date.now();
    const out = await suggestionShares("page1", senders, since, new Set(), {
      ...base,
      fetchImpl: g.fetchImpl,
      concurrency: 2,
      deadline: Date.now() + 150,
      onShare: async (s) => {
        handed.push(s.messageId);
      },
    });
    expect(Date.now() - t).toBeLessThan(250);
    expect(out.shares.length).toBeGreaterThan(0);
    expect(out.shares.length).toBeLessThan(10);
    expect(out.pending).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 150));
    expect(handed.length).toBeGreaterThan(out.shares.length);
    expect(handed.length).toBeLessThan(10);
  });

  it("reads a text-only message; any error on a message is a failure, never a read", async () => {
    const g = slowGraph(6, 1, {
      textOnly: new Set(["m0"]),
      failing: {
        m1: { status: 400, code: 100, subcode: 33 },
        m2: { status: 403, code: 4 },
        m3: { status: 400, code: 100 },
        m4: { status: 400, code: 190 },
      },
    });
    const handed: { id: string; links: string[] }[] = [];
    const out = await suggestionShares("page1", senders, since, new Set(), {
      ...base,
      fetchImpl: g.fetchImpl,
      onShare: async (s) => {
        handed.push({ id: s.messageId, links: s.links });
      },
    });
    expect(handed.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: "m0", links: [] },
      { id: "m5", links: ["https://www.instagram.com/reel/CODEm5/"] },
    ]);
    expect(out.failed.map((m) => m.messageId).sort()).toEqual([
      "m1",
      "m2",
      "m3",
      "m4",
    ]);
    expect(out.failed.find((m) => m.messageId === "m1")?.why).toMatch(
      /100\/33/,
    );
    expect(out.pending).toBe(0);
  });
});

describe("telling James when suggestions don't make it", () => {
  it("emails once a day on a timeout or a Meta failure, never on ok", () => {
    expect(suggestionTrouble("ok", "plan")).toBeNull();
    expect(suggestionTrouble("no_token", "plan")).toBeNull();
    const t = suggestionTrouble("timeout", "plan")!;
    expect(t.key).toBe("news:suggestions:plan");
    expect(t.everyMinutes).toBe(23 * 60);
    expect(t.text).toMatch(/ran out of time/);
    expect(suggestionTrouble("api_error", "plan")).not.toBeNull();
  });
});

describe("DM trouble emails name the messages", () => {
  it("names each message id and Meta's words, and never promises a recovery", () => {
    const misses = [{ messageId: "m9", why: "[code 190] Meta said 400" }];
    const all = (
      [
        "listing",
        "unreadable",
        "lost",
        "unlisted",
        "permissions",
        "stale",
      ] as const
    ).map((k) => dmAlert(k, misses));
    expect(new Set(all.map((a) => a.key)).size).toBe(6);
    // One fixed key per kind, every message listed.
    const many = dmAlert(
      "lost",
      Array.from({ length: 12 }, (_, i) => ({ messageId: `x${i}`, why: "" })),
    );
    expect(many.key).toBe("news:suggestions:dm-lost");
    expect(many.text).toContain("x11");
    for (const a of all)
      expect(a.text).toContain("m9: [code 190] Meta said 400");
    const [listing, unreadable, lost, unlisted, permissions, stale] = all;
    // Inbox-wide: at most every 23 hours. Per message: once (the caller
    // records it), so the window only guards against a burst.
    for (const a of [listing, permissions, stale])
      expect(a.everyMinutes).toBe(23 * 60);
    for (const a of [unreadable, lost, unlisted])
      expect(a.everyMinutes).toBe(60);
    expect(lost.text).toMatch(/won't reach the newsletter/);
    expect(lost.text).toMatch(/re-send/);
    expect(unlisted.text).toMatch(/re-send/);
    expect(permissions.text).toMatch(/permissions/);
    expect(stale.subject).toBe(
      "Instagram DM check didn't run before this issue",
    );
  });
});

describe("one thread per sender", () => {
  it("asks for each allow-listed sender's thread by id, never the first 50 conversations", async () => {
    const asked: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const u = new URL(String(input));
      asked.push(`${u.pathname} ${u.searchParams.get("user_id") ?? ""}`);
      return Response.json({ data: [] });
    }) as typeof fetch;
    const two = new Map([
      [JAMES, "jamesrstewart"],
      ["2222222222", "another.parent"],
    ]);
    const out = await suggestionShares("page1", two, since, new Set(), {
      ...base,
      fetchImpl,
    });
    expect(asked.map((a) => a.split(" ")[1]).sort()).toEqual(
      ["2222222222", JAMES].sort(),
    );
    expect(out).toEqual({
      shares: [],
      failed: [],
      pending: 0,
      threadErrors: [],
    });
  });

  it("a thread that can't be listed is reported, and the others are still read", async () => {
    const g = slowGraph(1, 1);
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = new URL(String(input));
      if (u.searchParams.get("user_id") === "2222222222")
        return Response.json(
          { error: { code: 10, message: "no permission" } },
          { status: 400 },
        );
      return g.fetchImpl(input, init);
    }) as typeof fetch;
    const two = new Map([
      ["2222222222", "another.parent"],
      [JAMES, "jamesrstewart"],
    ]);
    const out = await suggestionShares("page1", two, since, new Set(), {
      ...base,
      fetchImpl,
    });
    expect(out.threadErrors.map((t) => t.messageId)).toEqual([
      "thread:2222222222",
    ]);
    expect(out.shares.map((s) => s.messageId)).toEqual(["m0"]);
  });

  it("marks Meta's 'object gone' failures as gone", async () => {
    const g = slowGraph(1, 1, {
      failing: { m0: { status: 400, code: 100, subcode: 33 } },
    });
    const out = await suggestionShares("page1", senders, since, new Set(), {
      ...base,
      fetchImpl: g.fetchImpl,
    });
    expect(out.failed[0]).toMatchObject({ messageId: "m0", gone: true });
  });

  it("counts a thread not reached by the deadline as pending", async () => {
    const two = new Map([
      [JAMES, "jamesrstewart"],
      ["2222222222", "another.parent"],
    ]);
    const out = await suggestionShares("page1", two, since, new Set(), {
      ...base,
      fetchImpl: (async () => Response.json({ data: [] })) as typeof fetch,
      deadline: Date.now() - 1,
    });
    expect(out.pending).toBe(2);
  });

  it("a message that can't be stored is a failure, not a lost read", async () => {
    const g = slowGraph(2, 1);
    const out = await suggestionShares("page1", senders, since, new Set(), {
      ...base,
      fetchImpl: g.fetchImpl,
      onShare: async (s) => {
        if (s.messageId === "m1") throw new Error("database down");
      },
    });
    expect(out.shares.map((s) => s.messageId)).toEqual(["m0"]);
    expect(out.failed).toEqual([
      { messageId: "m1", why: "couldn't store it: database down" },
    ]);
  });
});
