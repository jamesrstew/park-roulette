import { beforeEach, describe, expect, it, vi } from "vitest";

const me = vi.hoisted(() => ({
  current: null as null | { isAdmin: boolean; trusted: boolean },
  fail: false,
}));
const getReel = vi.hoisted(() =>
  vi.fn(async (id: string) =>
    id === "2026-11-favorites"
      ? {
          id,
          videoPath:
            "reels/2026-11-favorites/park-roulette-2026-11-favorites-v1.mp4",
          coverPath:
            "reels/2026-11-favorites/park-roulette-2026-11-favorites-cover-v1.png",
        }
      : null,
  ),
);
const privateLink = vi.hoisted(() =>
  vi.fn(
    async (p: string) =>
      `https://store.private.blob.vercel-storage.com/${p}?sig=1`,
  ),
);

vi.mock("@/lib/data", () => ({
  getMe: async () => {
    if (me.fail) throw new Error("db down");
    return me.current;
  },
}));
vi.mock("@/lib/reels/store", () => ({ getReel }));
vi.mock("@/lib/photos", () => ({ privateLink }));

const { GET } = await import("./[id]/[file]/route");
const get = (id: string, file: string) =>
  GET(new Request(`http://x/admin/reels/${id}/${file}`), {
    params: Promise.resolve({ id, file }),
  });

describe("/admin/reels/<id>/<file>", () => {
  beforeEach(() => {
    me.fail = false;
    privateLink.mockClear();
    getReel.mockClear();
  });

  it("is not found for anyone but a trusted admin", async () => {
    for (const who of [
      null,
      { isAdmin: false, trusted: true },
      { isAdmin: true, trusted: false },
    ]) {
      me.current = who;
      const r = await get("2026-11-favorites", "video");
      expect(r.status).toBe(404);
      expect(r.headers.get("cache-control")).toBe("private, no-store");
    }
    expect(getReel).not.toHaveBeenCalled();
    expect(privateLink).not.toHaveBeenCalled();
  });

  it("sends an admin to a short-lived signed link, never the Blob URL itself", async () => {
    me.current = { isAdmin: true, trusted: true };
    const v = await get("2026-11-favorites", "video");
    expect(v.status).toBe(302);
    expect(v.headers.get("location")).toMatch(/-v1\.mp4\?sig=1$/);
    expect(v.headers.get("cache-control")).toBe("private, max-age=600");
    const c = await get("2026-11-favorites", "cover");
    expect(c.headers.get("location")).toMatch(/-cover-v1\.png\?sig=1$/);
  });

  it("is not found for an unknown reel or file", async () => {
    me.current = { isAdmin: true, trusted: true };
    expect((await get("nope-reel", "video")).status).toBe(404);
    expect((await get("2026-11-favorites", "spec")).status).toBe(404);
    expect((await get("../../etc", "video")).status).toBe(404);
  });

  it("a failure is a 503 that nothing caches", async () => {
    me.fail = true;
    const r = await get("2026-11-favorites", "video");
    expect(r.status).toBe(503);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
  });
});
