import { describe, expect, it } from "vitest";
import { suggestionShares } from "@/lib/social/graph";
import { dmMissAlert, suggestionTrouble } from "./suggest";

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
    const path = new URL(String(input)).pathname.replace(/^\/v\d+\.\d+\//, "");
    if (path === "page1/conversations")
      return Response.json({
        data: [
          {
            id: "c-james",
            participants: { data: [{ id: JAMES, username: "jamesrstewart" }] },
          },
        ],
      });
    if (path === "c-james")
      return Response.json({
        messages: {
          data: Array.from({ length: n }, (_, i) => ({
            id: `m${i}`,
            created_time: "2026-11-23T21:19:17+0000",
            from: { id: JAMES, username: "jamesrstewart" },
          })),
        },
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

  it("reads a text-only message; reports gone, deferred and refused ones, never throwing", async () => {
    const g = slowGraph(6, 1, {
      textOnly: new Set(["m0"]),
      failing: {
        // Gone for good: code 100, subcode 33.
        m1: { status: 400, code: 100, subcode: 33 },
        // A rate limit: try again next run.
        m2: { status: 403, code: 4 },
        // Code 100 without subcode 33, and a token problem: refused.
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
    // Gone is the caller's call (read only on the second run in a row).
    expect(out.gone.map((m) => m.messageId)).toEqual(["m1"]);
    expect(out.deferred.map((m) => m.messageId)).toEqual(["m2"]);
    expect(out.refused.map((m) => m.messageId).sort()).toEqual(["m3", "m4"]);
    expect(out.refused[0].why).toMatch(/code/);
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
    expect(suggestionTrouble("api_error", "sync")!.key).toBe(
      "news:suggestions:sync",
    );
  });
});

describe("DM trouble emails name the messages", () => {
  it("has its own key per kind, with each message id and Meta's words", () => {
    const misses = [{ messageId: "m9", why: "[code 190] Meta said 400" }];
    const refused = dmMissAlert("refused", misses);
    const waiting = dmMissAlert("waiting", misses);
    const gone = dmMissAlert("gone", misses);
    expect(new Set([refused.key, waiting.key, gone.key]).size).toBe(3);
    for (const a of [refused, waiting, gone]) {
      expect(a.text).toContain("m9: [code 190] Meta said 400");
      expect(a.everyMinutes).toBe(23 * 60);
    }
  });
});
