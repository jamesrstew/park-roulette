import { describe, expect, it, vi } from "vitest";
import {
  capLookups,
  FAMILIARITY,
  FAMILIARITY_FIELDS,
  FAMILIARITY_GUIDANCE,
  FamiliarityError,
  type FamiliarPlace,
  familiarityLookup,
  introPhrases,
  OUR_HEAVY_FAMILIES,
  placeNames,
  ratingCount,
  SOCIAL_FAMILIARITY_GUIDANCE,
  stapleIntroMessage,
  stapleIntroProblems,
  tellingPhrases,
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
  it("towns: Bend (and unknown), Redmond, the tourist towns, the rest", () => {
    expect(townSize("Bend")).toBe("bend");
    expect(townSize(null)).toBe("bend");
    expect(townSize("")).toBe("bend");
    expect(townSize("Redmond")).toBe("redmond");
    expect(townSize("Sisters")).toBe("tourist");
    expect(townSize("Sunriver")).toBe("tourist");
    for (const t of ["La Pine", "Prineville", "Madras", "Tumalo"])
      expect(townSize(t)).toBe("small");
  });

  it("the agreed thresholds (staple / discovery)", () => {
    const pairs = (k: keyof typeof FAMILIARITY) =>
      Object.fromEntries(
        Object.entries(FAMILIARITY[k]).map(([t, v]) => [
          t,
          [v.staple, v.discovery],
        ]),
      );
    expect(pairs("park")).toEqual({
      bend: [400, 75],
      redmond: [400, 50],
      tourist: [600, 100],
      small: [400, 40],
    });
    expect(pairs("venue")).toEqual({
      bend: [600, 150],
      redmond: [600, 100],
      tourist: [1000, 200],
      small: [600, 75],
    });
    expect(pairs("business")).toEqual({
      bend: [800, 100],
      redmond: [800, 100],
      tourist: [1200, 200],
      small: [800, 100],
    });
  });

  it("splits at the thresholds", () => {
    expect(tierFor(400, "park", "Bend")).toBe("staple");
    expect(tierFor(399, "park", "Bend")).toBe("known");
    expect(tierFor(75, "park", "Bend")).toBe("known");
    expect(tierFor(74, "park", "Bend")).toBe("discovery");
    expect(tierFor(0, "park", "Bend")).toBe("discovery");
  });

  it("staple is regional; tourist towns need more; discovery follows town size", () => {
    expect(tierFor(450, "park", "Prineville")).toBe("staple");
    expect(tierFor(450, "park", "Sisters")).toBe("known");
    expect(tierFor(60, "park", "Bend")).toBe("discovery");
    expect(tierFor(60, "park", "Redmond")).toBe("known");
    expect(tierFor(45, "park", "La Pine")).toBe("known");
    expect(tierFor(900, "venue", "Sunriver")).toBe("known");
    expect(tierFor(900, "venue", "Bend")).toBe("staple");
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

  it("our own call (the catalog's familiar) wins, with no request", async () => {
    const g = google(3);
    const l = familiarityLookup({ key: "k", fetchImpl: g.fetchImpl });
    expect(
      await l.tier(place({ kind: "venue", familiar: "staple", placeId: "x" })),
    ).toBe("staple");
    expect(await l.tier(place({ familiar: "staple", placeId: null }))).toBe(
      "staple",
    );
    expect(g.fetchImpl).not.toHaveBeenCalled();
  });

  it("caps only the places that cost a request", () => {
    const list = [
      place({ ref: "a", placeId: null }),
      place({ ref: "b" }),
      place({ ref: "c", familiar: "staple" }),
      place({ ref: "d" }),
      place({ ref: "e" }),
    ];
    expect(capLookups(list, 2).map((p) => p.ref)).toEqual(["a", "b", "c", "d"]);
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

describe("the deadline", () => {
  it("aborts a request still in flight at the deadline", async () => {
    const fetchImpl = ((_u: unknown, init?: RequestInit) =>
      new Promise((_, reject) =>
        init?.signal?.addEventListener("abort", () =>
          reject(new Error("aborted")),
        ),
      )) as unknown as typeof fetch;
    const started = Date.now();
    const l = familiarityLookup({
      key: "k",
      fetchImpl,
      deadline: Date.now() + 50,
    });
    expect(await l.tier(place())).toBeNull();
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(l.status()).toBe("api_error");
  });

  it("starts nothing once the deadline has passed", async () => {
    const g = google(10);
    const l = familiarityLookup({
      key: "k",
      fetchImpl: g.fetchImpl,
      deadline: Date.now() - 1,
    });
    expect(await l.tier(place())).toBeNull();
    expect(g.fetchImpl).not.toHaveBeenCalled();
  });
});

const PINE = [{ ref: "park:pine", name: "Pine Nursery Park" }];
const OTHERS = ["Larkspur Park", "Hidden Hills Park", "Juniper Park"];
const hits = (s: string, heading?: string) =>
  stapleIntroProblems(s, PINE, heading ?? null, OTHERS);

describe("introduction words next to a staple", () => {
  it("knows a park by its short name too", () => {
    expect(placeNames({ name: "Pine Nursery Park" })).toEqual([
      "Pine Nursery Park",
      "Pine Nursery",
    ]);
    expect(placeNames({ name: "Al Moody Park" })).toContain("Al Moody");
    // One word left is too loose to count as the name.
    expect(placeNames({ name: "Drake Park" })).toEqual(["Drake Park"]);
  });

  it.each([
    "Have you heard of Pine Nursery Park?",
    "You may not have heard of Pine Nursery, but it's big.",
    "Pine Nursery is tucked away off Purcell.",
    "Pine Nursery is tucked away.",
    "Pine Nursery Park is a little-known spot with a big playground.",
    "You might not know Pine Nursery has an all-abilities playground.",
    "Most families haven't tried Pine Nursery's back playground.",
    "Few families know Pine Nursery has a pond.",
    "Let us introduce you to Pine Nursery Park.",
    "Allow me to introduce Pine Nursery Park.",
    "Introducing Pine Nursery Park.",
    "Meet Pine Nursery Park, home of the giant slide.",
    "Discover Pine Nursery this weekend.",
    "Pine Nursery could be your new favorite.",
    "Pine Nursery could be your family's next favorite.",
    "Pine Nursery Park is worth finding.",
    "Pine Nursery is the east side's best-kept secret.",
    "Pine Nursery is a bit off the beaten path.",
    "Pine Nursery flies under-the-radar.",
    "If you haven't been yet, Pine Nursery is the one to try.",
    "If you've never visited Pine Nursery, Saturday's the day.",
    "Haven't been to Pine Nursery yet?",
    "Ever been to Pine Nursery on a snow day?",
    "Have you tried Pine Nursery's sledding hill?",
    "If you haven't made it out to Pine Nursery, go Saturday.",
    "Pine Nursery is the most underrated park on the east side.",
    "Pine Nursery is overlooked, but it's big.",
    "We stumbled on Pine Nursery's back field.",
    "Add it to your list: Pine Nursery.",
    "Pine Nursery is a hidden spot on the east side.",
    "Pine Nursery is often overlooked.",
    "Little-known Pine Nursery has a frisbee course.",
  ])("flags: %s", (s) => {
    expect(hits(s)).toHaveLength(1);
  });

  it.each([
    "Pine Nursery's big field is the snow-fort spot Saturday.",
    "Pine Nursery's back playground is the one to try this weekend.",
    "Everyone's heard about the new zipline at Pine Nursery.",
    "Meet Santa at Pine Nursery Park on Saturday.",
    "Kids discover fossils at the museum, then run off steam at Pine Nursery.",
    "Pine Nursery is worth the drive across town.",
    "Pine Nursery has a children's discovery garden.",
    "Meet up with friends at Pine Nursery after lunch.",
    "Most families know Pine Nursery for its big slides.",
    "Did you know Pine Nursery has a new zipline?",
    "Check out the new swings at Pine Nursery.",
    "New to Pine Nursery this year: a zipline.",
    "Most families don't know the Pine Nursery restrooms close November 1.",
    "Most families haven't seen Pine Nursery's new zipline yet.",
    "The tucked-away toddler area at Pine Nursery is fenced.",
    "At Pine Nursery the swings are tucked away from the wind.",
    "Here's a little secret about Pine Nursery: the north lot plows first.",
    "Pine Nursery is packed Saturday, so try little-known Larkspur Park instead.",
    "Pine Nursery, then a stop at Hidden Hills Park.",
    // Scrutinize round 2: these used to fail whole drafts.
    "If you've been to Pine Nursery, you know the sledding hill.",
    "If you've tried sledding at Pine Nursery, Saturday is the day.",
    "Have you tried the new zipline at Pine Nursery?",
    "Kids can hunt for hidden eggs at Pine Nursery Saturday.",
    "Pine Nursery's big slide is a kids' favorite.",
    "Saturday at Pine Nursery is your kids' favorite kind of snow day.",
    "Pine Nursery has an overlooked back field that stays dry.",
    "Little-known fact: Pine Nursery has a frisbee course.",
    // The words sit in another sentence, away from the staple.
    "Pine Nursery is the Saturday pick. Across town, a little-known pocket park waits.",
  ])("passes: %s", (s) => {
    expect(hits(s)).toEqual([]);
  });

  it("a different place in the sentence isn't the staple", () => {
    expect(hits("Have you heard of Larkspur Park?")).toEqual([]);
  });

  it("under the staple's own heading, every sentence is about it", () => {
    expect(hits("It's tucked away behind the fields.")).toEqual([]);
    expect(
      hits("It's tucked away behind the fields.", "park:pine"),
    ).toHaveLength(1);
    expect(introPhrases("Meet this park's pirate ship.", [], true)).toEqual([
      "Meet this park",
    ]);
    expect(introPhrases("Meet this park's pirate ship.", [], false)).toEqual(
      [],
    );
    // Not a ranger, and not a fact parents don't know.
    expect(hits("Kids can meet a park ranger at 10.", "park:pine")).toEqual([]);
    expect(
      hits(
        "Many parents don't know the restrooms stay open all winter.",
        "park:pine",
      ),
    ).toEqual([]);
    // Another place named under the heading: the phrase is about it.
    expect(
      hits("Or try little-known Larkspur Park nearby.", "park:pine"),
    ).toEqual([]);
  });

  it("curly apostrophes count the same", () => {
    expect(
      hits("If you haven’t been yet, Pine Nursery is close."),
    ).toHaveLength(1);
  });

  it("lists every phrase in the sentence", () => {
    expect(
      hits("Have you heard of Pine Nursery? It's a little-known gem.")[0]
        ?.phrases,
    ).toEqual(["Have you heard of"]);
    expect(
      hits("Little-known Pine Nursery is tucked away off Purcell.")[0]?.phrases,
    ).toEqual(["tucked away", "Little-known"]);
  });
});

describe("the writer's message", () => {
  it("names the unit and what happens, quotes the sentence, and gives the fix", () => {
    const [p] = hits(
      "If you haven't been yet, Pine Nursery is the one to try.",
    );
    const m = stapleIntroMessage("Weekend item 2", "fails the check", p);
    expect(m).toBe(
      `Weekend item 2 fails the check: "If you haven't been" sets up Pine Nursery Park as new. In: "If you haven't been yet, Pine Nursery is the one to try.". Drop the setup and lead with this week's reason or one detail from the plan, e.g. "Pine Nursery's big field is the snow-fort spot Saturday." Don't write "you know Pine Nursery."`,
    );
    expect(m).not.toMatch(/\d{3}|review|staple|already know|most readers/i);
  });
});

const NAMES = ["Pine Nursery Park", "Larkspur Park", "Juniper Park"];

describe("telling, at any tier (a nudge)", () => {
  it.each([
    ["You know Pine Nursery: big field, big hill.", "You know"],
    ["Pine Nursery needs no introduction.", "needs no introduction"],
    ["Everyone's been to Larkspur.", "Everyone's been"],
    ["Juniper Park is an old favorite.", "old favorite"],
  ])("%s", (s, phrase) => {
    expect(tellingPhrases(s, NAMES)).toEqual([phrase]);
  });
  it("leaves plain talk alone", () => {
    expect(tellingPhrases("You know the drill: mittens.", NAMES)).toEqual([]);
    expect(
      tellingPhrases("Do you know where your mittens are?", NAMES),
    ).toEqual([]);
    // "You know" before a word that isn't a place.
    expect(tellingPhrases("You know Saturday's the day.", NAMES)).toEqual([]);
    expect(tellingPhrases("You know Pine Nursery.", [])).toEqual([]);
  });
});

describe("the guidance", () => {
  it("never hands the writer a 'you know' template", () => {
    for (const g of [FAMILIARITY_GUIDANCE, SOCIAL_FAMILIARITY_GUIDANCE]) {
      expect(g.staple).toMatch(/no setup/i);
      expect(g.staple).not.toMatch(/"you know/i);
      expect(g.known).toMatch(/Name it plainly/);
    }
    expect(SOCIAL_FAMILIARITY_GUIDANCE.staple).toMatch(
      /trait that fits this season/,
    );
    for (const v of Object.values(SOCIAL_FAMILIARITY_GUIDANCE))
      expect(v).not.toMatch(/this weekend|what changed|worth the drive/);
    for (const v of [
      ...Object.values(FAMILIARITY_GUIDANCE),
      ...Object.values(SOCIAL_FAMILIARITY_GUIDANCE),
    ])
      expect(v).not.toMatch(/busy/);
  });
});
