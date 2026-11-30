import { describe, expect, it } from "vitest";
import { GraphError, reelInsights } from "@/lib/social/graph";
import {
  captionMatch,
  captionSimilarity,
  igShortcode,
  MATCH_WORDS,
  matchState,
  fmtCount,
  fmtWatch,
  type IgMedia,
  matchReels,
  REEL_METRICS,
  compareReels,
  reelSentence,
  shownNumbers,
  type Unmatched,
} from "./insights";

const FAV =
  "#1 is one you've probably never been to.\n\nOur family's favorite parks in Bend, the ones we actually go back to:\n\n5. Juniper Park\n4. Pine Nursery\n3. Larkspur Park\n2. Al Moody Park\n1. Quail Park\n\nWhat's your family's #1? Tell us and we'll go try it.\n\n#bendoregon #bendparents #centraloregon #bendkids #playground";
const WEEKEND =
  "4 things we'd do with the kids in Bend this weekend.\n\nSticker Creation 101: Fri, Dec 4, Central Library\nTree Lighting: Sat, Dec 5, Brandis Square\n\nWhat's your family doing this weekend?\n\n#bendoregon #bendkids";

const match = (...a: Parameters<typeof matchReels>) => matchReels(...a).pairs;
const reel = (o: Partial<Unmatched> = {}): Unmatched => ({
  id: "2026-11-30-favorites",
  kind: "countdown",
  caption: FAV,
  createdAt: new Date("2026-11-26T17:00:00Z"),
  postedAt: new Date("2026-11-27T03:00:00Z"),
  nextCreatedAt: null,
  rejected: [],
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

describe("matching a reel to its Instagram Reel", () => {
  it("captions: overlap of the shorter, ignoring hashtags, tiny and stop words", () => {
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
    // Too short to tell anything apart.
    expect(
      captionSimilarity(
        "Our favorite parks in Bend",
        "Our favorite parks in Bend",
      ),
    ).toBe(0);
    expect(captionMatch(FAV, FAV).shared).toBeGreaterThanOrEqual(MATCH_WORDS);
    expect(captionSimilarity(FAV, "")).toBe(0);
  });

  it("matches a Reel with our caption, posted near when James tapped Posted", () => {
    const got = match([reel()], [media()]);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ reelId: "2026-11-30-favorites", score: 1 });
    expect(got[0].media.id).toBe("1789");
  });

  it("skips posts that aren't Reels, came before the reel, or long after", () => {
    expect(
      match(
        [reel()],
        [
          media({ id: "a", media_product_type: "FEED", media_type: "IMAGE" }),
          media({ id: "b", media_product_type: "STORY" }),
          media({ id: "c", timestamp: "2026-11-20T18:00:00+0000" }),
          // Three days after he tapped Posted: outside the window.
          media({ id: "d", timestamp: "2026-11-30T18:00:00+0000" }),
          media({ id: "e", timestamp: undefined }),
          media({ id: "f", caption: WEEKEND }),
        ],
      ),
    ).toEqual([]);
  });

  it("a ready reel (Posted not tapped) waits only until the next reel of its kind", () => {
    const ready = reel({
      postedAt: null,
      nextCreatedAt: new Date("2026-12-03T16:00:00Z"),
    });
    expect(
      match([ready], [media({ timestamp: "2026-12-02T18:00:00+0000" })]),
    ).toHaveLength(1);
    expect(
      match([ready], [media({ timestamp: "2026-12-04T18:00:00+0000" })]),
    ).toEqual([]);
  });

  it("never reuses a media id, or one James said isn't this reel", () => {
    const weekend = reel({
      id: "2026-11-30-weekend",
      kind: "weekend",
      caption: WEEKEND,
      createdAt: new Date("2026-12-03T16:00:00Z"),
      postedAt: null,
    });
    const got = match(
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
    expect(match([reel({ rejected: ["1789"] })], [media()])).toEqual([]);
  });

  it("a late Posted tap still finds a Reel posted days before it", () => {
    const late = reel({ postedAt: new Date("2026-12-04T03:00:00Z") });
    expect(match([late], [media()]).map((p) => p.media.id)).toEqual(["1789"]);
  });

  it("a reel that falls to its second candidate is held to the same margin", () => {
    const a = reel({ id: "a" });
    const b = reel({ id: "b" });
    // "x" is the exact caption; "y" and "z" are the same partial match.
    const near = FAV.replace(
      "5. Juniper Park\n4. Pine Nursery\n3. Larkspur Park",
      "5. Riverbend Meadow\n4. Sawyer Canyon\n3. Hollinshead Orchard",
    );
    expect(captionSimilarity(FAV, near)).toBeGreaterThan(0.7);
    const got = matchReels(
      [a, b],
      [
        media({ id: "x" }),
        media({
          id: "y",
          caption: near,
          timestamp: "2026-11-27T02:50:00+0000",
        }),
        media({
          id: "z",
          caption: near,
          timestamp: "2026-11-27T03:10:00+0000",
        }),
      ],
    );
    // "a" takes "x"; "b" falls to "y" and "z", which it can't tell apart.
    expect(got.pairs.map((p) => [p.reelId, p.media.id])).toEqual([["a", "x"]]);
    expect(got.unsure).toEqual(["b"]);
  });

  it("two Reels that look alike: no match (a wrong one would stick)", () => {
    const got = match(
      [reel()],
      [
        media({ id: "near", timestamp: "2026-11-27T02:50:00+0000" }),
        media({ id: "twin", timestamp: "2026-11-27T05:00:00+0000" }),
      ],
    );
    expect(got).toEqual([]);
    expect(
      matchReels(
        [reel()],
        [
          media({ id: "near" }),
          media({ id: "twin", timestamp: "2026-11-27T05:00:00+0000" }),
        ],
      ).unsure,
    ).toEqual(["2026-11-30-favorites"]);
  });

  it("reads a pasted Instagram link", () => {
    expect(igShortcode("https://www.instagram.com/reel/DAbc123xyz/")).toBe(
      "DAbc123xyz",
    );
    expect(igShortcode("https://instagram.com/p/DAbc123xyz")).toBe(
      "DAbc123xyz",
    );
    expect(
      igShortcode("https://www.instagram.com/park_roulette/reel/DAbc123xyz/"),
    ).toBe("DAbc123xyz");
    expect(igShortcode("https://evil.test/reel/DAbc123xyz/")).toBeNull();
    expect(igShortcode("http://www.instagram.com/reel/DAbc123xyz/")).toBeNull();
    expect(igShortcode("not a link")).toBeNull();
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

describe("the reel page's hero", () => {
  const n = {
    reach: 1290,
    views: 1834,
    saved: 27,
    shares: 14,
    ig_reels_avg_watch_time: 8420,
  };
  // A countdown's beats: the hook, then #5 at 2.6 s, #4 at 8.4 s...
  const beats = [
    { label: null, start: 0 },
    { label: "#5", start: 2.6 },
    { label: "#4", start: 8.4 },
    { label: "#3", start: 14.2 },
    { label: "the end card", start: 34 },
  ];
  it("says who saw it and how far they watched, in the reel's own beats", () => {
    expect(reelSentence(n, 37.4, beats)).toBe(
      "1,290 people saw it. The average viewer stayed 8 of 37 seconds, until #4.",
    );
    expect(reelSentence({ ig_reels_avg_watch_time: 1500 }, 37.4, beats)).toBe(
      "The average viewer stayed 2 of 37 seconds, leaving during the opening, so a punchier first line could keep more of them.",
    );
    expect(reelSentence({ ig_reels_avg_watch_time: 35000 }, 37.4, beats)).toBe(
      "The average viewer stayed 35 of 37 seconds, until the end card.",
    );
    // One comparison with our other reels of its kind.
    expect(reelSentence(n, 37.4, beats, [5000, 6000, 6500])).toMatch(
      /Longer than usual for us\.$/,
    );
    expect(reelSentence(n, 37.4, beats, [12000, 14000])).toMatch(
      /Shorter than usual for us\.$/,
    );
    // Gone by the first card: most never saw the rest, and "longer than
    // usual" isn't said.
    expect(
      reelSentence(
        { ig_reels_avg_watch_time: 5000 },
        37.4,
        beats,
        [2000, 2500, 3000],
      ),
    ).toBe(
      "The average viewer stayed 5 of 37 seconds, until #5, so most never saw #4 to #1.",
    );
    expect(
      reelSentence({ ig_reels_avg_watch_time: 5000 }, 26, [
        { label: null, start: 0 },
        { label: "the first event", start: 2.6 },
        { label: "the second event", start: 7.2 },
      ]),
    ).toBe(
      "The average viewer stayed 5 of 26 seconds, until the first event, so most never saw the other events.",
    );
    expect(reelSentence({ views: 9 }, 24)).toBeNull();
  });
  it("compares saves and shares with our other reels (two or more)", () => {
    const past = (...s: number[]) => s.map((saved) => ({ saved, shares: 0 }));
    expect(compareReels(n, past(10))).toBeNull();
    expect(compareReels(n, past(10, 20, 30))).toBe("Best first week yet!");
    expect(compareReels(n, past(10, 20, 60))).toBe(
      "A better first week than most of ours.",
    );
    expect(compareReels(n, past(30, 40, 60))).toBe(
      "About an average first week for us.",
    );
    expect(compareReels(n, past(60, 80, 90))).toBe(
      "A quieter first week than usual for us.",
    );
  });
  it("says nothing when nobody saved or shared, or Instagram didn't say", () => {
    const zero = { saved: 0, shares: 0 };
    expect(compareReels(zero, [zero, zero, zero])).toBeNull();
    expect(compareReels({ saved: 5 }, [zero, zero])).toBeNull();
    // Reels whose saves Instagram didn't give don't count toward the two.
    expect(compareReels(n, [{ saved: 1 }, { shares: 2 }, zero])).toBeNull();
  });
});

describe("where a posted reel stands on Instagram", () => {
  const now = new Date("2026-11-29T12:00:00Z");
  const r = (o: Partial<Parameters<typeof matchState>[0]>) => ({
    status: "posted",
    postedAt: new Date("2026-11-28T12:00:00Z"),
    igMediaId: null,
    igGoneAt: null,
    ...o,
  });
  it("looks for two days, then asks for its link; matched or gone says so", () => {
    expect(matchState(r({}), now)).toBe("looking");
    expect(
      matchState(r({ postedAt: new Date("2026-11-26T11:00:00Z") }), now),
    ).toBe("needs-link");
    expect(matchState(r({ igMediaId: "1" }), now)).toBe("matched");
    expect(matchState(r({ igMediaId: "1", igGoneAt: now }), now)).toBe("gone");
    expect(matchState(r({ status: "ready" }), now)).toBe("not-posted");
    expect(matchState(r({ postedAt: null }), now)).toBe("needs-link");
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
