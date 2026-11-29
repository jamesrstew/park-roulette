import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedbackResult } from "./reels/store";

const me = vi.hoisted(() => ({
  current: null as null | {
    isAdmin: boolean;
    trusted: boolean;
    isKid: boolean;
  },
}));
const store = vi.hoisted(() => ({
  setLineFeedback: vi.fn(async (): Promise<FeedbackResult> => "ok"),
  setPosted: vi.fn(async () => true),
  getReel: vi.fn(
    async (): Promise<{
      spec: unknown;
      feedback: Record<string, { ok: boolean; note: string }>;
    }> => ({
      spec: { items: [1, 2, 3, 4, 5].map((n) => ({ n })) },
      feedback: {},
    }),
  ),
  specOf: (r: { spec: unknown }) => r.spec,
}));

vi.mock("@/db", () => ({ db: {} }));
vi.mock("./alerts", () => ({ alertLater: vi.fn() }));
vi.mock("./data", () => ({ getMe: async () => me.current }));
vi.mock("./reels/store", () => store);
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

const { markAllTrue, markReelPosted, saveReelLine } =
  await import("./reels-actions");

const admin = { isAdmin: true, trusted: true, isKid: false };
const ID = "2026-11-favorites";
const line = (o: Partial<Parameters<typeof saveReelLine>[0]> = {}) =>
  saveReelLine({ id: ID, version: 2, n: 1, ok: true, note: "", ...o });

describe("reel feedback actions", () => {
  beforeEach(() => {
    store.setLineFeedback.mockClear();
    store.setPosted.mockClear();
  });

  it("are for admins signed in with a code, and no one else", async () => {
    for (const who of [
      null,
      { isAdmin: false, trusted: true, isKid: false },
      // An admin on a borrowed family link is not trusted.
      { isAdmin: true, trusted: false, isKid: false },
    ]) {
      me.current = who;
      expect((await line()).ok).toBe(false);
      expect((await markAllTrue({ id: ID, version: 2 })).ok).toBe(false);
      expect((await markReelPosted(ID, true)).ok).toBe(false);
    }
    expect(store.setLineFeedback).not.toHaveBeenCalled();
    expect(store.setPosted).not.toHaveBeenCalled();
  });

  it("saves a check, or a note on what isn't true, on the version seen", async () => {
    me.current = admin;
    expect(await line({ n: 3, note: "stale" })).toEqual({ ok: true });
    expect(store.setLineFeedback).toHaveBeenLastCalledWith(ID, 2, {
      3: { ok: true, note: "" },
    });
    await line({
      n: 2,
      ok: false,
      note: "  Not true, we actually go for the tree house  ",
    });
    expect(store.setLineFeedback).toHaveBeenLastCalledWith(ID, 2, {
      2: { ok: false, note: "Not true, we actually go for the tree house" },
    });
  });

  it("asks for a note when a line is flagged, and checks its input", async () => {
    me.current = admin;
    expect(await line({ ok: false, note: " " })).toEqual({
      ok: false,
      error: "Tell us what's not right, so we can fix it.",
    });
    expect((await line({ id: "../etc" })).ok).toBe(false);
    expect((await line({ n: 9 })).ok).toBe(false);
    expect((await line({ version: 0 })).ok).toBe(false);
    expect(store.setLineFeedback).not.toHaveBeenCalled();
  });

  it("says why a verdict didn't land", async () => {
    me.current = admin;
    const said: [FeedbackResult, string][] = [
      ["stale", "There's a newer version. Reload to see it."],
      ["missing", "That reel isn't here anymore."],
      ["no-line", "That line isn't in this reel."],
    ];
    for (const [r, error] of said) {
      store.setLineFeedback.mockResolvedValueOnce(r);
      expect(await line()).toEqual({ ok: false, error });
    }
  });

  it("They're all true! checks every line of that version at once", async () => {
    me.current = admin;
    expect(await markAllTrue({ id: ID, version: 2 })).toEqual({ ok: true });
    expect(store.setLineFeedback).toHaveBeenCalledWith(ID, 2, {
      1: { ok: true, note: "" },
      2: { ok: true, note: "" },
      3: { ok: true, note: "" },
      4: { ok: true, note: "" },
      5: { ok: true, note: "" },
    });
    store.setLineFeedback.mockResolvedValueOnce("stale");
    expect(await markAllTrue({ id: ID, version: 1 })).toEqual({
      ok: false,
      error: "There's a newer version. Reload to see it.",
    });
  });

  it("They're all true! won't wipe a note James left", async () => {
    me.current = admin;
    store.getReel.mockResolvedValueOnce({
      spec: { items: [1, 2, 3, 4, 5].map((n) => ({ n })) },
      feedback: { "2": { ok: false, note: "Tree house" } },
    });
    expect(await markAllTrue({ id: ID, version: 2 })).toEqual({
      ok: false,
      error: "One of the lines has your note on it. Change that one by itself.",
    });
    expect(store.setLineFeedback).not.toHaveBeenCalled();
  });

  it("marks a reel posted", async () => {
    me.current = admin;
    expect(await markReelPosted(ID, true)).toEqual({ ok: true });
    expect(store.setPosted).toHaveBeenCalledWith(ID, true);
  });
});
