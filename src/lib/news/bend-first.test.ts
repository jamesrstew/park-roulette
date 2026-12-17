import { describe, expect, it } from "vitest";
import parksJson from "../../../data/parks.json";
import { PROFILES } from "@/lib/park-profiles";
import type { Catalog } from "./catalog";
import { CATALOG } from "./catalog";
import {
  instagramParks,
  type PickPark,
  RING_REASONS,
  type SentIssue,
  skateLed,
  wheelPick,
} from "./cooldowns";
import type { Issue } from "./issue";
import { bendFirst, townArea, townRing } from "./rings";

/** James, December 2026: Bend first, real playgrounds, not skate parks. */

const park = (slug: string, city: string, extra: Partial<PickPark> = {}) => ({
  slug,
  name: slug,
  city,
  status: "active",
  play: "playground",
  approved: true,
  features: ["climbing"],
  ...extra,
});
const used = (slugs: string[], from = "2026-11-26"): SentIssue[] =>
  slugs.map((slug) => ({
    issueDate: from,
    body: {
      wheel_pick: { park: slug },
      passport: { challenge_id: "x" },
    } as unknown as Issue,
  }));
const noHints: Catalog["parks"] = [];
const DATES = Array.from({ length: 30 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 11, 3 + i * 7));
  return d.toISOString().slice(0, 10);
});

describe("towns by ring", () => {
  it("puts Bend first, the towns next door next, and unknown towns last", () => {
    expect(townRing("Bend")).toBe(0);
    expect(townRing(" bend ")).toBe(0);
    expect(townRing("Redmond")).toBe(1);
    expect(townRing("Sisters")).toBe(1);
    expect(townRing("La Pine")).toBe(2);
    expect(townRing("Culver")).toBe(3);
    expect(townRing("Madras")).toBe(3);
    expect(townRing("Somewhere New")).toBe(3);
    expect(townArea("Sunriver")).toBe("nearby");
    // Whole words, whatever the spelling around them.
    expect(townRing("Bend, OR")).toBe(0);
    expect(townRing("NW Bend")).toBe(0);
    expect(townRing("Bend OR 97701")).toBe(0);
    expect(townRing("Eagle Crest")).toBe(1);
    expect(townRing("Tumalo State Park")).toBe(1);
    expect(townRing("Black Butte")).toBe(1);
    expect(townRing("Sunriver Resort")).toBe(1);
    expect(townRing("Mt. Bachelor")).toBe(2);
    expect(townRing("Mount Bachelor")).toBe(2);
    expect(townRing("Bendigo")).toBe(3);
    // Bend only when it's the town itself.
    expect(townRing("La Pine (south of Bend)")).toBe(2);
    expect(townRing("Mt. Bachelor Village")).toBe(0);
    expect(townRing("Downtown Bend")).toBe(0);
    expect(townRing("Sisters or Bend")).toBe(1);
    expect(townRing("Old Mill District, Bend")).toBe(0);
    expect(townRing("Tetherow (Bend)")).toBe(0);
    expect(townRing("Bend Whitewater Park")).toBe(0);
    expect(townArea("Prineville")).toBe("farther");
  });

  it("orders events Bend first, keeping each ring's own order", () => {
    const ev = [
      { slug: "a", town: "Madras" },
      { slug: "b", town: "Redmond" },
      { slug: "c", town: "Bend" },
      { slug: "d", town: "La Pine" },
      { slug: "e", town: "Bend" },
    ];
    expect(bendFirst(ev).map((e) => [e.slug, e.area])).toEqual([
      ["c", "bend"],
      ["e", "bend"],
      ["b", "nearby"],
      ["d", "farther"],
      ["a", "farther"],
    ]);
  });

  it("puts this weekend's events first, then Bend first within each", () => {
    const ev = [
      { slug: "bend-next-week", town: "Bend", weekend: false },
      { slug: "redmond-sat", town: "Redmond", weekend: true },
      { slug: "bend-sun", town: "Bend", weekend: true },
      { slug: "sisters-next-week", town: "Sisters", weekend: false },
    ];
    expect(bendFirst(ev).map((e) => e.slug)).toEqual([
      "bend-sun",
      "redmond-sat",
      "bend-next-week",
      "sisters-next-week",
    ]);
  });
});

describe("the Wheel Pick, Bend first", () => {
  const parks = [
    park("one-bend", "Bend"),
    ...["a", "b", "c", "d", "e", "f"].map((x) =>
      park(`${x}-redmond`, "Redmond"),
    ),
    park("far-madras", "Madras"),
  ];

  it("picks Bend whenever any Bend park is eligible", () => {
    for (const date of DATES)
      expect(wheelPick(parks, [], date, [], noHints)?.park.slug).toBe(
        "one-bend",
      );
  });

  it("moves out a ring only when every Bend park is cooling", () => {
    const history = used(["one-bend"]);
    for (const date of DATES.slice(0, 5)) {
      const r = wheelPick(parks, history, date, [], noHints);
      expect(r?.park.city).toBe("Redmond");
      expect(r?.ring).toBe(1);
      // Says why, in plain words: no colon, no made-up drive time.
      expect(r?.reasons[0]).toBe(RING_REASONS[0]);
    }
    for (const why of RING_REASONS)
      expect(why).not.toMatch(/:|minute drive|short/);
    // Redmond used up too: then the far ring.
    const all = used([
      "one-bend",
      ...["a", "b", "c", "d", "e", "f"].map((x) => `${x}-redmond`),
    ]);
    expect(wheelPick(parks, all, "2026-12-03", [], noHints)?.park.slug).toBe(
      "far-madras",
    );
  });

  it("one park a week: skips a park Instagram just featured, but never leaves Bend for it", () => {
    const two = [park("a-bend", "Bend"), park("b-bend", "Bend")];
    for (const date of DATES) {
      const r = wheelPick(two, [], date, [], noHints, {
        onInstagram: new Set(["a-bend"]),
      });
      expect(r?.park.slug).toBe("b-bend");
    }
    // The only Bend park left was on Instagram: still Bend, not Redmond.
    const one = [park("a-bend", "Bend"), park("x-redmond", "Redmond")];
    expect(
      wheelPick(one, [], "2026-12-10", [], noHints, {
        onInstagram: new Set(["a-bend"]),
      })?.park.slug,
    ).toBe("a-bend");
    // What Instagram featured: a post's parks, a reel's park items.
    expect(
      [
        ...instagramParks([
          { kind: "mashup", spec: { facts: { parks: ["a-bend"] } } },
          {
            kind: "reel",
            spec: {
              items: [
                { kind: "park", slug: "b-bend" },
                { kind: "venue", slug: "museum" },
                { slug: "c-bend" },
              ],
            },
          },
          { kind: "at_home", spec: { facts: { parks: [] } } },
          { kind: "reel", spec: null },
          // The Monday pairing reel: its park anchors, not its places or
          // an indoor anchor.
          {
            kind: "reel",
            spec: {
              kind: "pairing",
              items: [
                { kind: "place", pair: { kind: "park", parkSlug: "d-bend" } },
                {
                  kind: "place",
                  pair: { kind: "indoor", parkSlug: "central-library-bend" },
                },
              ],
            },
          },
        ]),
      ].sort(),
    ).toEqual(["a-bend", "b-bend", "c-bend", "d-bend"]);
  });

  it("never leaves Bend for the weather", () => {
    const hot = [
      park("plain-bend", "Bend", { features: ["climbing"] }),
      park("shady-redmond", "Redmond", { features: ["shade"] }),
    ];
    const r = wheelPick(hot, [], "2027-07-01", ["hot"], noHints);
    expect(r?.park.slug).toBe("plain-bend");
    expect(r?.reasons).toEqual([]);
    // It still narrows within Bend when Bend has a fit.
    const both = [...hot, park("shady-bend", "Bend", { features: ["shade"] })];
    expect(wheelPick(both, [], "2027-07-01", ["hot"], noHints)?.park.slug).toBe(
      "shady-bend",
    );
  });

  it("picks only playgrounds: never nature-only, never a skate park first", () => {
    const skate = {
      traits: [{ text: "A new skate park and pump track", kind: "other" }],
      one_liner: "A new skate park and pump track",
    } as never;
    const ps = [
      park("woods-bend", "Bend", { play: "nature", features: [] }),
      park("skate-bend", "Bend", { features: ["sports_courts", "splash_pad"] }),
      park("swings-redmond", "Redmond"),
    ];
    const profiles = new Map([["skate-bend", skate]]);
    for (const date of DATES)
      expect(
        wheelPick(ps, [], date, [], noHints, { profiles })?.park.slug,
      ).toBe("swings-redmond");
    expect(
      wheelPick(ps.slice(0, 2), [], "2026-12-03", [], noHints, { profiles }),
    ).toBeNull();
  });

  it("is the same spin for the same date", () => {
    const many = ["a", "b", "c", "d", "e"].map((x) =>
      park(`${x}-bend`, "Bend"),
    );
    const picks = DATES.map(
      (d) => wheelPick(many, [], d, [], noHints)?.park.slug,
    );
    expect(
      DATES.map((d) => wheelPick(many, [], d, [], noHints)?.park.slug),
    ).toEqual(picks);
    expect(new Set(picks).size).toBeGreaterThan(1);
  });
});

describe("skate parks first, in our real data", () => {
  const real = parksJson as unknown as (PickPark & { slug: string })[];
  const get = (slug: string) => real.find((p) => p.slug === slug)!;
  it("needs a real play signal, not the word playground in a one-liner", () => {
    expect(
      skateLed({ features: ["picnic"] }, {
        one_liner: "A pump track next to the playground",
        traits: [{ text: "A pump track", kind: "other" }],
      } as never),
    ).toBe(true);
    expect(
      skateLed(
        { features: ["climbing"] },
        { one_liner: "A skate park", traits: [] },
      ),
    ).toBe(false);
  });
  it("knows Culver City Park is a skate park first", () => {
    expect(
      skateLed(
        get("culver-city-park-culver"),
        PROFILES.get("culver-city-park-culver"),
      ),
    ).toBe(true);
  });
  it("keeps parks with a skate spot and a playground", () => {
    for (const slug of [
      // Big Sky: a playground Bend Park & Rec confirms (PLAYGROUND_CONFIRMED).
      "big-sky-park-and-luke-damon-sports-complex-bend",
      "ponderosa-park-bend",
      "rockridge-park-bend",
      "stone-creek-park-bend",
      "northpointe-park-bend",
      "quartz-park-redmond",
    ])
      expect(skateLed(get(slug), PROFILES.get(slug))).toBe(false);
  });
  it("never picks Culver City Park, even with Bend and the ring next door used up", () => {
    const ps = real.map((p) => ({
      ...p,
      status: "active",
      approved: true,
    }));
    const notCulver = ps
      .filter((p) => p.slug !== "culver-city-park-culver")
      .map((p) => p.slug);
    expect(
      wheelPick(ps, used(notCulver), "2026-12-10", [], CATALOG.parks, {
        profiles: PROFILES,
      }),
    ).toBeNull();
  });
});

describe("the Wheel Pick leans toward a park Instagram can show", () => {
  const pool = [
    park("a-bend", "Bend"),
    park("b-bend", "Bend"),
    park("c-bend", "Bend"),
    park("r-redmond", "Redmond"),
  ];

  it("picks a park with a cleared photo whenever its ring has one", () => {
    for (const d of DATES) {
      const r = wheelPick(pool, [], d, [], noHints, {
        photoReady: new Set(["b-bend", "r-redmond"]),
      });
      expect(r?.park.slug).toBe("b-bend");
      // Internal: nothing for readers.
      expect(r?.reasons).toEqual([]);
    }
  });

  it("never leaves Bend or skips the weather for a photo", () => {
    const r = wheelPick(pool, [], DATES[0], [], noHints, {
      photoReady: new Set(["r-redmond"]),
    });
    expect(r?.park.city).toBe("Bend");
    const windy = [
      park("a-bend", "Bend", { features: ["shade"] }),
      park("b-bend", "Bend"),
    ];
    for (const d of DATES) {
      const w = wheelPick(windy, [], d, ["wind"], noHints, {
        photoReady: new Set(["b-bend"]),
      });
      expect(w?.park.slug).toBe("a-bend");
    }
  });

  it("spins as before with no photo ready, or no list at all", () => {
    for (const d of DATES.slice(0, 8))
      expect(
        wheelPick(pool, [], d, [], noHints, { photoReady: new Set() })?.park,
      ).toEqual(wheelPick(pool, [], d, [], noHints)?.park);
    // Ready parks that can't be picked anyway (cooling down) change nothing.
    const cool = used(["b-bend"], "2026-11-26");
    for (const d of DATES.slice(0, 4))
      expect(
        wheelPick(pool, cool, d, [], noHints, {
          photoReady: new Set(["b-bend"]),
        })?.park,
      ).toEqual(wheelPick(pool, cool, d, [], noHints)?.park);
  });
});
