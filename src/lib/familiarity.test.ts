import { describe, expect, it, vi } from "vitest";
import {
  FAMILIARITY,
  FAMILIARITY_FIELDS,
  FamiliarityError,
  type FamiliarPlace,
  familiarityLookup,
  introPhrases,
  OUR_HEAVY_FAMILIES,
  placeNames,
  ratingCount,
  stapleIntroProblems,
  tierFor,
  tiersFor,
  townSize,
} from "./familiarity";

const place = (over: Partial<FamiliarPlace> = {}): FamiliarPlace => ({
  ref: "park:pine-nursery-park-bend",
  name: "Pine Nursery Park",
  town: "Bend",
  kind: "park",
  placeId: "ChIJpine",
  ...over,
});

/** A fetch that answers with this review count, and records each call. */
function google(count: number | undefined, status = 200, extra = {}) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
    calls.push({
      url: String(url),
      headers: init?.headers as Record<string, string>,
    });
    return new Response(
      JSON.stringify(
        status === 200
          ? { id: "x", userRatingCount: count, ...extra }
          : { error: { status: "INTERNAL" } },
      ),
      { status },
    );
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

describe("tiers", () => {
  it("towns: Bend is big, Redmond middling, the rest small", () => {
    expect(townSize("Bend")).toBe("bend");
    expect(townSize("Redmond")).toBe("mid");
    for (const t of [
      "Sisters",
      "La Pine",
      "Prineville",
      "Madras",
      "Sunriver",
      "Tumalo",
    ])
      expect(townSize(t)).toBe("small");
    expect(townSize(null)).toBe("mid");
  });

  it("splits at the thresholds, by kind and town", () => {
    const b = FAMILIARITY.park.bend;
    expect(tierFor(b.staple, "park", "Bend")).toBe("staple");
    expect(tierFor(b.staple - 1, "park", "Bend")).toBe("known");
    expect(tierFor(b.discovery, "park", "Bend")).toBe("known");
    expect(tierFor(b.discovery - 1, "park", "Bend")).toBe("discovery");
    expect(tierFor(0, "park", "Bend")).toBe("discovery");
  });

  it("the same count means more in a small town", () => {
    expect(tierFor(200, "park", "Bend")).toBe("known");
    expect(tierFor(200, "park", "Sisters")).toBe("staple");
    expect(tierFor(60, "park", "Redmond")).toBe("known");
    expect(tierFor(60, "park", "Bend")).toBe("discovery");
  });

  it("venues need more reviews than parks to be a staple", () => {
    expect(tierFor(800, "park", "Bend")).toBe("staple");
    expect(tierFor(800, "venue", "Bend")).toBe("known");
    expect(tierFor(5000, "venue", "Bend")).toBe("staple");
    for (const size of ["bend", "mid", "small"] as const) {
      expect(FAMILIARITY.venue[size].staple).toBeGreaterThan(
        FAMILIARITY.park[size].staple,
      );
      for (const kind of ["park", "venue", "business"] as const)
        expect(FAMILIARITY[kind][size].discovery).toBeLessThan(
          FAMILIARITY[kind][size].staple,
        );
    }
  });

  it("our own stamps lean toward staple, one step", () => {
    const heavy = OUR_HEAVY_FAMILIES;
    expect(tierFor(300, "park", "Bend", heavy)).toBe("staple");
    expect(tierFor(10, "park", "Bend", heavy)).toBe("known");
    expect(tierFor(10, "park", "Bend", heavy - 1)).toBe("discovery");
  });

  it("no count is unknown, whatever our stamps say", () => {
    expect(tierFor(null, "park", "Bend")).toBeNull();
    expect(tierFor(undefined, "park", "Bend", 500)).toBeNull();
    expect(tierFor(Number.NaN, "venue", "Bend")).toBeNull();
  });
});

describe("the Place Details read", () => {
  it("asks for exactly id, userRatingCount and businessStatus, by place id", async () => {
    const g = google(1234);
    expect(
      await ratingCount("ChIJ/abc", { key: "k", fetchImpl: g.fetchImpl }),
    ).toBe(1234);
    expect(g.calls).toHaveLength(1);
    expect(g.calls[0].url).toBe(
      "https://places.googleapis.com/v1/places/ChIJ%2Fabc",
    );
    expect(g.calls[0].headers["x-goog-fieldmask"]).toBe(
      "id,userRatingCount,businessStatus",
    );
    expect([...FAMILIARITY_FIELDS]).not.toContain("rating");
    expect(g.calls[0].headers["x-goog-api-key"]).toBe("k");
  });

  it("no reviews yet is a count of 0; closed for good is unknown", async () => {
    expect(
      await ratingCount("a", {
        key: "k",
        fetchImpl: google(undefined).fetchImpl,
      }),
    ).toBe(0);
    expect(
      await ratingCount("a", {
        key: "k",
        fetchImpl: google(900, 200, { businessStatus: "CLOSED_PERMANENTLY" })
          .fetchImpl,
      }),
    ).toBeNull();
  });

  it("spends from the budget before every request", async () => {
    const g = google(10);
    const spend = vi.fn(async () => {});
    await ratingCount("a", { key: "k", fetchImpl: g.fetchImpl, spend });
    expect(spend).toHaveBeenCalledTimes(1);
  });
});

describe("the lookup never fails a plan (null is unknown)", () => {
  it("no key: unknown, and nothing is fetched or spent", async () => {
    const g = google(5000);
    const spend = vi.fn(async () => {});
    const l = familiarityLookup({
      key: undefined,
      fetchImpl: g.fetchImpl,
      spend,
    });
    expect(await l.tier(place())).toBeNull();
    expect(g.fetchImpl).not.toHaveBeenCalled();
    expect(spend).not.toHaveBeenCalled();
    expect(l.status()).toBe("no_key");
  });

  it("a spent budget: unknown, nothing fetched, and the rest aren't tried", async () => {
    const g = google(5000);
    const spend = vi.fn(async () => {
      throw new FamiliarityError("Day spent", true, "budget");
    });
    const l = familiarityLookup({ key: "k", fetchImpl: g.fetchImpl, spend });
    const tiers = await tiersFor(
      [place(), place({ ref: "park:b", placeId: "ChIJb" })],
      l,
    );
    expect([...tiers.values()]).toEqual([null, null]);
    expect(g.fetchImpl).not.toHaveBeenCalled();
    expect(spend).toHaveBeenCalledTimes(1);
    expect(l.status()).toBe("budget");
  });

  it("an API error: unknown, with the status saying so", async () => {
    const l = familiarityLookup({
      key: "k",
      fetchImpl: google(0, 500).fetchImpl,
    });
    expect(await l.tier(place())).toBeNull();
    expect(l.status()).toBe("api_error");
  });

  it("a fetch that throws (a timeout): unknown", async () => {
    const fetchImpl = (async () => {
      throw new Error("The operation timed out.");
    }) as unknown as typeof fetch;
    const l = familiarityLookup({ key: "k", fetchImpl });
    expect(await l.tier(place())).toBeNull();
    expect(l.status()).toBe("api_error");
  });

  it("no place id: unknown, with no request", async () => {
    const g = google(5000);
    const l = familiarityLookup({ key: "k", fetchImpl: g.fetchImpl });
    expect(await l.tier(place({ placeId: null }))).toBeNull();
    expect(g.fetchImpl).not.toHaveBeenCalled();
    expect(l.status()).toBe("ok");
  });

  it("reads each place id once per lookup, and tiers it", async () => {
    const g = google(2000);
    const l = familiarityLookup({ key: "k", fetchImpl: g.fetchImpl });
    expect(await l.tier(place())).toBe("staple");
    expect(await l.tier(place({ ref: "park:again" }))).toBe("staple");
    expect(g.fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("keeps nothing: a new lookup reads again, and returns only tiers", async () => {
    const g = google(2000);
    const first = await tiersFor(
      [place()],
      familiarityLookup({ key: "k", fetchImpl: g.fetchImpl }),
    );
    await tiersFor(
      [place()],
      familiarityLookup({ key: "k", fetchImpl: g.fetchImpl }),
    );
    expect(g.fetchImpl).toHaveBeenCalledTimes(2);
    // Only the tier leaves the lookup: never the count.
    expect(JSON.stringify([...first])).not.toContain("2000");
  });
});

describe("introduction words next to a staple", () => {
  const names = placeNames({ name: "Pine Nursery Park" });

  it("knows a park by its short name too", () => {
    expect(names).toEqual(["Pine Nursery Park", "Pine Nursery"]);
    expect(placeNames({ name: "Al Moody Park" })).toContain("Al Moody");
    // One word left is too loose to count as the name.
    expect(placeNames({ name: "Drake Park" })).toEqual(["Drake Park"]);
  });

  it.each([
    "Have you heard of Pine Nursery Park?",
    "You may not have heard of Pine Nursery, but it's big.",
    "Pine Nursery is tucked away off Purcell.",
    "Pine Nursery Park is a little-known spot with a big playground.",
    "You might not know Pine Nursery has an all-abilities playground.",
    "Most families haven't tried Pine Nursery's back playground.",
    "Few families know Pine Nursery has a pond.",
    "Let us introduce you to Pine Nursery Park.",
    "Introducing Pine Nursery Park.",
    "Meet Pine Nursery Park, home of the giant slide.",
    "Discover Pine Nursery this weekend.",
    "Pine Nursery could be your new favorite.",
    "Pine Nursery Park is worth finding.",
    "Pine Nursery is the east side's best-kept secret.",
    "Pine Nursery is a bit off the beaten path.",
    "If you haven't been yet, Pine Nursery is the one to try.",
  ])("flags: %s", (s) => {
    expect(
      stapleIntroProblems(s, [{ ref: "p", name: "Pine Nursery Park" }]),
    ).toHaveLength(1);
  });

  it.each([
    "You know Pine Nursery: the big field is perfect for snow forts.",
    "Pine Nursery's back playground is the one to try this weekend.",
    "Everyone's heard about the new zipline at Pine Nursery.",
    "Meet Santa at Pine Nursery Park on Saturday.",
    "Kids discover fossils at the museum, then run off steam at Pine Nursery.",
    "Pine Nursery is worth the drive across town.",
    "Pine Nursery has a children's discovery garden.",
    "Meet up with friends at Pine Nursery after lunch.",
    "Most families know Pine Nursery for its big slides.",
    // The words sit in another sentence, away from the staple.
    "Pine Nursery is the Saturday pick. Across town, a little-known pocket park waits.",
  ])("passes: %s", (s) => {
    expect(
      stapleIntroProblems(s, [{ ref: "p", name: "Pine Nursery Park" }]),
    ).toEqual([]);
  });

  it("a different place in the sentence isn't the staple", () => {
    expect(
      stapleIntroProblems("Have you heard of Larkspur Park?", [
        { ref: "p", name: "Pine Nursery Park" },
      ]),
    ).toEqual([]);
  });

  it("under the staple's own heading, every sentence is about it", () => {
    const staple = [{ ref: "park:pine", name: "Pine Nursery Park" }];
    expect(
      stapleIntroProblems("It's tucked away behind the fields.", staple),
    ).toEqual([]);
    expect(
      stapleIntroProblems(
        "It's tucked away behind the fields.",
        staple,
        "park:pine",
      ),
    ).toHaveLength(1);
    expect(introPhrases("Meet this park's pirate ship.", [], true)).toEqual([
      "Meet this park",
    ]);
    expect(introPhrases("Meet this park's pirate ship.", [], false)).toEqual(
      [],
    );
  });

  it("curly apostrophes count the same", () => {
    expect(
      stapleIntroProblems("If you haven’t been yet, Pine Nursery is close.", [
        { ref: "p", name: "Pine Nursery Park" },
      ]),
    ).toHaveLength(1);
  });
});
