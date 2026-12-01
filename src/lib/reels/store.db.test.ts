import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { testDbOn } from "@/lib/local-db";
import type { UpsertInput } from "./publish";
import { parseSpec, type ReelSpec } from "./spec";

/**
 * The reels table against a real (local) Postgres. Opt-in: set
 * TEST_DATABASE_URL to a throwaway local database with the migrations
 * applied (see news/sender.db.test.ts). It wipes the reels table.
 */
const URL_ = process.env.TEST_DATABASE_URL ?? "";
const local = testDbOn(URL_);

const parsed = parseSpec(
  JSON.parse(
    readFileSync(
      join(__dirname, "../../../scripts/reels/specs/2026-11-favorites.json"),
      "utf8",
    ),
  ),
);
if (!parsed.ok) throw new Error("approved spec doesn't parse");
const SPEC = parsed.spec;
const ID = SPEC.id;

describe.skipIf(!local)("reels, against Postgres", () => {
  let store: typeof import("./store");
  let q: (s: string) => Promise<Record<string, unknown>[]>;

  const input = (o: Partial<UpsertInput> = {}): UpsertInput => ({
    spec: SPEC,
    week: "2026-11-30",
    videoPath: "reels/x/v1.mp4",
    coverPath: "reels/x/c1.png",
    expectedVersion: null,
    keepFlagged: false,
    forcePosted: false,
    ...o,
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = URL_;
    store = await import("./store");
    const { db } = await import("@/db");
    const { sql } = await import("drizzle-orm");
    q = (s) =>
      db.execute(sql.raw(s)) as unknown as Promise<Record<string, unknown>[]>;
  });
  beforeEach(async () => {
    await q("truncate reels cascade");
  });

  it("inserts version 1, then replaces it under a lock as version 2", async () => {
    expect(await store.upsertReel(input())).toEqual({
      replaced: [],
      version: 1,
      rewrote: [],
    });
    // A publish that read nothing, racing one that already wrote: aborts.
    await expect(store.upsertReel(input())).rejects.toThrow(
      /changed while publishing/,
    );
    const r = await store.upsertReel(
      input({
        expectedVersion: 1,
        videoPath: "reels/x/v2.mp4",
        coverPath: "reels/x/c2.png",
      }),
    );
    expect(r).toEqual({
      replaced: ["reels/x/v1.mp4", "reels/x/c1.png"],
      version: 2,
      rewrote: [],
    });
    const row = await store.getReel(ID);
    expect(row).toMatchObject({
      version: 2,
      status: "ready",
      week: "2026-11-30",
    });
    // Publishing version 1's view again is stale.
    await expect(
      store.upsertReel(input({ expectedVersion: 1 })),
    ).rejects.toThrow(/now version 2/);
  });

  it("feedback is on the version James saw", async () => {
    await store.upsertReel(input());
    expect(
      await store.setLineFeedback(ID, 1, {
        2: { ok: false, note: "Tree house" },
      }),
    ).toBe("ok");
    expect(
      await store.setLineFeedback(ID, 1, { 1: { ok: true, note: "" } }),
    ).toBe("ok");
    expect(
      await store.setLineFeedback(ID, 1, { 9: { ok: true, note: "" } }),
    ).toBe("no-line");
    expect(
      await store.setLineFeedback("no-such-reel", 1, {
        1: { ok: true, note: "" },
      }),
    ).toBe("missing");
    expect((await store.getReel(ID))?.feedback).toEqual({
      "1": { ok: true, note: "" },
      "2": { ok: false, note: "Tree house" },
    });
    expect(await store.pendingReels()).toEqual([
      expect.objectContaining({
        id: ID,
        version: 1,
        lines: [expect.objectContaining({ n: 2, note: "Tree house" })],
      }),
    ]);

    // An unchanged flagged line can't go out again...
    await expect(
      store.upsertReel(input({ expectedVersion: 1 })),
    ).rejects.toThrow(/James flagged #2/);
    // ...a rewritten one can: #1's check stays, #2 is marked rewritten.
    const fixed: ReelSpec = structuredClone(SPEC);
    fixed.items.find((i) => i.n === 2)!.say = "The tree house\nfirst. Always.";
    const r = await store.upsertReel(
      input({ spec: fixed, expectedVersion: 1 }),
    );
    expect(r).toMatchObject({ version: 2, rewrote: [2] });
    const row = await store.getReel(ID);
    expect(row).toMatchObject({
      version: 2,
      rewrote: [2],
      feedback: { "1": { ok: true, note: "" } },
    });
    // A verdict on version 1, after version 2 replaced it: stale.
    expect(
      await store.setLineFeedback(ID, 1, { 3: { ok: true, note: "" } }),
    ).toBe("stale");
    expect(await store.pendingReels()).toEqual([]);
  });

  it("a posted reel stays posted unless it's forced", async () => {
    await store.upsertReel(input());
    expect(await store.setPosted(ID, true)).toBe(true);
    const first = (await store.getReel(ID))?.postedAt;
    expect(first).toBeInstanceOf(Date);
    await q("select pg_sleep(0.05)");
    // Marking it posted again keeps the first time.
    expect(await store.setPosted(ID, true)).toBe(true);
    expect((await store.getReel(ID))?.postedAt).toEqual(first);
    expect(await store.pendingReels()).toEqual([]);
    await expect(
      store.upsertReel(input({ expectedVersion: 1 })),
    ).rejects.toThrow(/already posted/);
    await store.upsertReel(input({ expectedVersion: 1, forcePosted: true }));
    expect(await store.getReel(ID)).toMatchObject({
      version: 2,
      status: "ready",
      postedAt: null,
    });
  });

  it("a reel whose email failed is sent again, once per version", async () => {
    await store.upsertReel(input());
    expect((await store.unemailedReels()).map((r) => r.id)).toEqual([ID]);
    await store.markEmailed(ID, 1);
    expect(await store.unemailedReels()).toEqual([]);
    // A new version needs its own email; marking the old one doesn't count.
    await store.upsertReel(input({ expectedVersion: 1 }));
    await store.markEmailed(ID, 1);
    expect((await store.unemailedReels()).map((r) => r.version)).toEqual([2]);
    await store.markEmailed(ID, 2);
    // Posted reels never get one.
    await store.upsertReel(input({ expectedVersion: 2 }));
    await store.setPosted(ID, true);
    expect(await store.unemailedReels()).toEqual([]);
  });

  it("matches a reel once, then keeps a snapshot per read", async () => {
    await store.upsertReel(input());
    // Ready (Posted not tapped) reels are matched too, with no posted time.
    expect(await store.unmatchedReels()).toMatchObject([
      { id: ID, kind: "countdown", postedAt: null, rejected: [] },
    ]);
    await store.setPosted(ID, true);
    expect((await store.unmatchedReels()).map((r) => r.id)).toEqual([ID]);
    expect(await store.setReelMedia(ID, "1789", "https://ig.test/r/1")).toBe(
      true,
    );
    // A second run never re-matches it.
    expect(await store.setReelMedia(ID, "999", null)).toBe(false);
    expect(await store.unmatchedReels()).toEqual([]);
    expect(await store.matchedMedia()).toEqual(new Set(["1789"]));
    expect(await store.reelsToMeasure()).toEqual([
      { id: ID, igMediaId: "1789" },
    ]);
    // Past 90 days, it's no longer read.
    expect(
      await store.reelsToMeasure(new Date(Date.now() + 91 * 86_400_000)),
    ).toEqual([]);

    await store.saveReelInsights(ID, "1789", { views: 10, saved: 1 });
    await q("select pg_sleep(0.02)");
    await store.saveReelInsights(ID, "1789", { views: 25, saved: 3 });
    const latest = await store.latestInsights([ID, "nope"]);
    expect(latest.get(ID)?.metrics).toEqual({ views: 25, saved: 3 });
    expect(latest.has("nope")).toBe(false);
    const [posted] = await store.postedReels();
    expect(posted).toMatchObject({
      id: ID,
      kind: "countdown",
      permalink: "https://ig.test/r/1",
      stats: { metrics: { views: 25, saved: 3 } },
    });
  });

  it("Not this one forgets the match and its numbers, for good", async () => {
    await store.upsertReel(input());
    await store.setReelMedia(ID, "1789", "https://ig.test/r/1");
    await store.saveReelInsights(ID, "1789", { views: 10 });
    expect(await store.unmatchReel(ID)).toBe(true);
    expect(await store.unmatchReel(ID)).toBe(false);
    expect((await store.latestInsights([ID])).has(ID)).toBe(false);
    expect(await store.unmatchedReels()).toMatchObject([
      { id: ID, rejected: ["1789"] },
    ]);
  });

  it("a media id is one reel's, and a gone Reel isn't read again", async () => {
    await store.upsertReel(input());
    await store.upsertReel(
      input({ spec: { ...SPEC, id: "2026-12-07-other" } }),
    );
    expect(await store.setReelMedia(ID, "1789", null)).toBe(true);
    expect(await store.setReelMedia("2026-12-07-other", "1789", null)).toBe(
      "taken",
    );
    await store.markMediaGone(ID);
    expect(await store.reelsToMeasure()).toEqual([]);
    // Gone from Instagram: James can link it again, and it's read again.
    expect(await store.setReelMedia(ID, "2001", "https://ig.test/r/2")).toBe(
      true,
    );
    expect(await store.reelsToMeasure()).toEqual([
      { id: ID, igMediaId: "2001" },
    ]);
    // While matched and not gone, it can't be overwritten.
    expect(await store.setReelMedia(ID, "3001", null)).toBe(false);
  });

  it("reads each reel's numbers a week after its Reel went up", async () => {
    await store.upsertReel(input());
    await store.setPosted(ID, true);
    // The Reel went up 10 days ago (James tapped Posted later: ignored).
    await store.setReelMedia(
      ID,
      "m",
      null,
      new Date(Date.now() - 10 * 86_400_000),
    );
    const snap = (media: string, daysAgo: number, views: number) =>
      q(
        `insert into reel_insights (reel_id, ig_media_id, metrics, fetched_at)
         values ('${ID}', '${media}', '{"views": ${views}}', now() - interval '${daysAgo} days')`,
      );
    await snap("m", 9.5, 100);
    await snap("wrong", 3.5, 555);
    await snap("m", 3, 700);
    await snap("m", 0.5, 900);
    // Day 7 is three days ago: the first snapshot of its own Reel from then.
    expect((await store.numbersAtAge([ID])).get(ID)).toEqual({ views: 700 });
    // Read only on day 9.5 (outside days 7 to 9): not the same age.
    await q(
      `delete from reel_insights where reel_id = '${ID}' and metrics->>'views' = '700'`,
    );
    expect((await store.numbersAtAge([ID])).has(ID)).toBe(false);
    // Too young for day 14.
    expect((await store.numbersAtAge([ID], 14)).has(ID)).toBe(false);
    // The newest numbers are its own Reel's too.
    expect((await store.latestInsights([ID])).get(ID)?.metrics).toEqual({
      views: 900,
    });
  });
});
