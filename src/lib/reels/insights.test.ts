import { describe, expect, it } from "vitest";
import { GraphError, reelInsights } from "@/lib/social/graph";
import {
  captionSimilarity,
  fmtCount,
  fmtWatch,
  type IgMedia,
  matchReels,
  REEL_METRICS,
  shownNumbers,
  type Unmatched,
} from "./insights";

const FAV =
  "#1 is one you've probably never been to.\n\nOur family's favorite parks in Bend, the ones we actually go back to:\n\n5. Juniper Park\n4. Pine Nursery\n3. Larkspur Park\n2. Al Moody Park\n1. Quail Park\n\nWhat's your family's #1? Tell us and we'll go try it.\n\n#bendoregon #bendparents #centraloregon #bendkids #playground";
const WEEKEND =
  "4 things we'd do with the kids in Bend this weekend.\n\nSticker Creation 101: Fri, Dec 4, Central Library\nTree Lighting: Sat, Dec 5, Brandis Square\n\nWhat's your family doing this weekend?\n\n#bendoregon #bendkids";

const reel = (o: Partial<Unmatched> = {}): Unmatched => ({
  id: "2026-11-30-favorites",
  week: "2026-11-30",
  caption: FAV,
  createdAt: new Date("2026-11-26T17:00:00Z"),
  postedAt: new Date("2026-11-27T03:00:00Z"),
  ...o,
});
const media = (o: Partial<IgMedia> = {}): IgMedia => ({
  id: "1789",
  caption: FAV,
  media_type: "VIDEO",
  media_product_type: "REELS",
  timestamp: "2026-11-27T02:41:00+0000",
  permalink: "https://www.instagram.com/reel/abc/",
  ...o,
});

describe("matching a posted reel to its Instagram Reel", () => {
  it("captions: overlap of the shorter, ignoring hashtags and tiny words", () => {
    expect(captionSimilarity(FAV, FAV)).toBe(1);
    // James trimmed the caption to its first lines: still the same post.
    expect(
      captionSimilarity(FAV, FAV.split("\n\n").slice(0, 3).join("\n\n")),
    ).toBe(1);
    // He added his own line on top.
    expect(
      captionSimilarity(
        FAV,
        `Took us all fall to agree on this one.\n\n${FAV}`,
      ),
    ).toBeGreaterThan(0.9);
    expect(captionSimilarity(FAV, WEEKEND)).toBeLessThan(0.3);
    expect(captionSimilarity("#bend #kids", "#bend #kids")).toBe(0);
    expect(captionSimilarity(FAV, "")).toBe(0);
  });

  it("matches a Reel with our caption, posted after the reel was made", () => {
    const got = matchReels([reel()], [media()]);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ reelId: "2026-11-30-favorites", score: 1 });
    expect(got[0].media.id).toBe("1789");
  });

  it("skips posts that aren't Reels, came before the reel, or long after", () => {
    expect(
      matchReels(
        [reel()],
        [
          media({ id: "a", media_product_type: "FEED", media_type: "IMAGE" }),
          media({ id: "b", media_product_type: "STORY" }),
          media({ id: "c", timestamp: "2026-11-20T18:00:00+0000" }),
          media({ id: "d", timestamp: "2026-12-30T18:00:00+0000" }),
          media({ id: "e", timestamp: undefined }),
          media({ id: "f", caption: WEEKEND }),
        ],
      ),
    ).toEqual([]);
  });

  it("never reuses a media id, and pairs each reel with its best match", () => {
    const weekend = reel({
      id: "2026-11-30-weekend",
      caption: WEEKEND,
      createdAt: new Date("2026-12-03T16:00:00Z"),
      postedAt: null,
    });
    const got = matchReels(
      [reel(), weekend],
      [
        media({ id: "fav" }),
        media({
          id: "wk",
          caption: WEEKEND,
          timestamp: "2026-12-04T01:00:00+0000",
        }),
        media({ id: "old-fav", timestamp: "2026-11-28T02:00:00+0000" }),
      ],
      new Set(["fav"]),
    );
    expect(Object.fromEntries(got.map((g) => [g.reelId, g.media.id]))).toEqual({
      "2026-11-30-favorites": "old-fav",
      "2026-11-30-weekend": "wk",
    });
  });

  it("prefers the Reel nearest the time James marked it posted", () => {
    const got = matchReels(
      [reel()],
      [
        media({ id: "later", timestamp: "2026-12-05T18:00:00+0000" }),
        media({ id: "near", timestamp: "2026-11-27T02:50:00+0000" }),
      ],
    );
    expect(got.map((g) => g.media.id)).toEqual(["near"]);
  });
});

describe("reading a Reel's numbers", () => {
  const ok = (names: readonly string[]) =>
    new Response(
      JSON.stringify({
        data: names.map((name, i) => ({ name, values: [{ value: i * 10 }] })),
      }),
      { status: 200 },
    );
  const refusal = () =>
    new Response(
      JSON.stringify({
        error: {
          message: "(#100) metric[0] must be one of the following values",
          code: 100,
        },
      }),
      { status: 400 },
    );

  it("asks for every metric in one call", async () => {
    const urls: string[] = [];
    const fetchImpl = (async (u: string) => {
      urls.push(u);
      return ok(REEL_METRICS);
    }) as unknown as typeof fetch;
    const r = await reelInsights(
      { token: "t", igUserId: "17841400000000000", fetchImpl },
      "1789",
    );
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("/v23.0/1789/insights?");
    expect(urls[0]).not.toContain("access_token");
    expect(r.numbers.views).toBe(0);
    expect(r.numbers.reach).toBe(10);
    expect(r.refused).toEqual([]);
  });

  it("a retired metric costs one number, not the rest", async () => {
    const fetchImpl = (async (u: string) => {
      const metric = new URL(u).searchParams.get("metric")!;
      if (metric.includes(",") || metric === "ig_reels_avg_watch_time")
        return refusal();
      return ok([metric]);
    }) as unknown as typeof fetch;
    const r = await reelInsights(
      { token: "t", igUserId: "17841400000000000", fetchImpl },
      "1789",
    );
    expect(r.refused).toEqual(["ig_reels_avg_watch_time"]);
    expect(r.numbers.ig_reels_avg_watch_time).toBeNull();
    expect(r.numbers.views).toBe(0);
  });

  it("a bad token still fails loudly", async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({ error: { message: "expired", code: 190 } }),
        { status: 401 },
      )) as unknown as typeof fetch;
    await expect(
      reelInsights(
        { token: "t", igUserId: "17841400000000000", fetchImpl },
        "1789",
      ),
    ).rejects.toBeInstanceOf(GraphError);
  });
});

describe("numbers for people", () => {
  it("counts, watch time and the order James reads them", () => {
    expect(fmtCount(null)).toBe("–");
    expect(fmtCount(1234)).toBe("1,234");
    expect(fmtCount(12_345)).toBe("12.3K");
    expect(fmtCount(123_456)).toBe("123K");
    expect(fmtWatch(6240)).toBe("6.2 s");
    expect(fmtWatch(14_600)).toBe("15 s");
    expect(fmtWatch(64_000)).toBe("1 min 4 s");
    expect(
      shownNumbers({ views: 900, saved: 12, ig_reels_avg_watch_time: 5000 }),
    ).toEqual([
      { key: "views", label: "Views", value: "900" },
      { key: "reach", label: "Reached", value: "–" },
      { key: "saved", label: "Saves", value: "12" },
      { key: "shares", label: "Shares", value: "–" },
      { key: "comments", label: "Comments", value: "–" },
      { key: "ig_reels_avg_watch_time", label: "Avg watch", value: "5.0 s" },
    ]);
  });
});
