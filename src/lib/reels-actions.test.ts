import { beforeEach, describe, expect, it, vi } from "vitest";

const me = vi.hoisted(() => ({
  current: null as null | {
    isAdmin: boolean;
    trusted: boolean;
    isKid: boolean;
  },
}));
const store = vi.hoisted(() => ({
  setLineFeedback: vi.fn(async () => true),
  setPosted: vi.fn(async () => true),
}));

vi.mock("@/db", () => ({ db: {} }));
vi.mock("./alerts", () => ({ alertLater: vi.fn() }));
vi.mock("./data", () => ({ getMe: async () => me.current }));
vi.mock("./reels/store", () => store);
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

const { markReelPosted, saveReelLine } = await import("./reels-actions");

const admin = { isAdmin: true, trusted: true, isKid: false };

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
      const a = await saveReelLine({
        id: "2026-11-favorites",
        n: 1,
        ok: true,
        note: "",
      });
      const b = await markReelPosted("2026-11-favorites", true);
      expect(a.ok).toBe(false);
      expect(b.ok).toBe(false);
    }
    expect(store.setLineFeedback).not.toHaveBeenCalled();
    expect(store.setPosted).not.toHaveBeenCalled();
  });

  it("saves a check, or a note on what isn't true", async () => {
    me.current = admin;
    expect(
      await saveReelLine({
        id: "2026-11-favorites",
        n: 3,
        ok: true,
        note: "stale",
      }),
    ).toEqual({
      ok: true,
    });
    expect(store.setLineFeedback).toHaveBeenLastCalledWith(
      "2026-11-favorites",
      3,
      {
        ok: true,
        note: "",
      },
    );
    await saveReelLine({
      id: "2026-11-favorites",
      n: 2,
      ok: false,
      note: "  Not true, we actually go for the tree house  ",
    });
    expect(store.setLineFeedback).toHaveBeenLastCalledWith(
      "2026-11-favorites",
      2,
      {
        ok: false,
        note: "Not true, we actually go for the tree house",
      },
    );
  });

  it("asks for a note when a line is flagged, and checks its input", async () => {
    me.current = admin;
    const empty = await saveReelLine({
      id: "2026-11-favorites",
      n: 2,
      ok: false,
      note: " ",
    });
    expect(empty).toEqual({
      ok: false,
      error: "Tell us what's not right, so we can fix it.",
    });
    const bad = await saveReelLine({ id: "../etc", n: 9, ok: true, note: "" });
    expect(bad.ok).toBe(false);
    expect(store.setLineFeedback).not.toHaveBeenCalled();
  });

  it("a reel or line that isn't there says so", async () => {
    me.current = admin;
    store.setLineFeedback.mockResolvedValueOnce(false);
    expect(
      await saveReelLine({ id: "gone-reel", n: 1, ok: true, note: "" }),
    ).toEqual({
      ok: false,
      error: "That reel isn't here anymore.",
    });
  });

  it("marks a reel posted", async () => {
    me.current = admin;
    expect(await markReelPosted("2026-11-favorites", true)).toEqual({
      ok: true,
    });
    expect(store.setPosted).toHaveBeenCalledWith("2026-11-favorites", true);
  });
});
