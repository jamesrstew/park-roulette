import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("the graded photo's receipt", () => {
  const saved = process.env.SOCIAL_TOKEN;
  beforeEach(() => {
    process.env.SOCIAL_TOKEN = "t".repeat(40);
  });
  afterEach(() => {
    process.env.SOCIAL_TOKEN = saved;
  });
  it("holds for those exact bytes for a day, and nothing else", async () => {
    const { gradedReceipt, receiptHolds } = await import("./graded-receipt");
    const src = "https://www.bendparksandrec.org/a.jpg";
    const sha = "a".repeat(64);
    const now = Date.UTC(2026, 11, 13, 22);
    const r = gradedReceipt(src, sha, now)!;
    expect(receiptHolds(r, src, sha, now + 60_000)).toBe(true);
    expect(receiptHolds(r, src, "b".repeat(64), now)).toBe(false);
    expect(receiptHolds(r, src + "?x", sha, now)).toBe(false);
    expect(receiptHolds(r, src, sha, now + 25 * 3600_000)).toBe(false);
    expect(receiptHolds(r, src, sha, now - 1)).toBe(false);
    const flipped = r.slice(0, -1) + (r.endsWith("0") ? "1" : "0");
    expect(receiptHolds(flipped, src, sha, now)).toBe(false);
    expect(receiptHolds(undefined, src, sha, now)).toBe(false);
    process.env.SOCIAL_TOKEN = "";
    expect(gradedReceipt(src, sha, now)).toBeNull();
    expect(receiptHolds(r, src, sha, now)).toBe(false);
  });
});
