import { describe, expect, it } from "vitest";
import { suggestionShares } from "@/lib/social/graph";
import { suggestionTrouble } from "./suggest";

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
  o: { failing?: Record<string, number>; textOnly?: Set<string> } = {},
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
    const status = o.failing?.[path];
    if (status)
      return Response.json(
        { error: { code: status === 400 ? 100 : 4, message: "nope" } },
        { status },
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
    expect(out).toHaveLength(12);
    expect([...handed].sort()).toEqual(out.map((s) => s.messageId).sort());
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
    expect(out.length).toBeGreaterThan(0);
    expect(out.length).toBeLessThan(10);
    await new Promise((r) => setTimeout(r, 150));
    expect(handed.length).toBeGreaterThan(out.length);
    expect(handed.length).toBeLessThan(10);
  });

  it("marks a text-only or refused message read; a rate limit waits for next time", async () => {
    const g = slowGraph(4, 1, {
      textOnly: new Set(["m0"]),
      failing: { m1: 400, m2: 403 },
    });
    const handed: { id: string; links: string[] }[] = [];
    await expect(
      suggestionShares("page1", senders, since, new Set(), {
        ...base,
        fetchImpl: g.fetchImpl,
        onShare: async (s) => {
          handed.push({ id: s.messageId, links: s.links });
        },
      }),
    ).rejects.toThrow(/Meta said 403/);
    expect(handed.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: "m0", links: [] },
      { id: "m1", links: [] },
      { id: "m3", links: ["https://www.instagram.com/reel/CODEm3/"] },
    ]);
  });
});

describe("telling James when suggestions don't make it", () => {
  it("emails once a day on a timeout or a Meta failure, never on ok", () => {
    expect(suggestionTrouble("ok", "plan")).toBeNull();
    expect(suggestionTrouble("no_token", "plan")).toBeNull();
    const t = suggestionTrouble("timeout", "plan")!;
    expect(t.key).toBe("news:suggestions:plan");
    expect(t.everyMinutes).toBe(24 * 60);
    expect(t.text).toMatch(/ran out of time/);
    expect(suggestionTrouble("api_error", "sync")!.key).toBe(
      "news:suggestions:sync",
    );
  });
});
