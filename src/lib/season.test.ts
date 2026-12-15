import { describe, expect, it } from "vitest";
import { holidaySeason } from "./guides";
import { CATALOG } from "./news/catalog";
import { type PickPark, wheelPick } from "./news/cooldowns";
import { bestSlot, type DayTier } from "./news/tiers";
import {
  oneLinerIn,
  type ParkProfile,
  postTraitsIn,
  PROFILES,
  Trait,
} from "./park-profiles";
import { holidaySeason as musicHoliday } from "./reels/music";
import { planMonths, restroomRule, venueHolds } from "./social/plan-months";
import { featureChips } from "./social/validate";
import {
  ALL_YEAR,
  COLD,
  drawMonths,
  GREETING_SEASONS,
  greetingSeason,
  HOLIDAY_GUIDE,
  HOLIDAY_MUSIC,
  inWindow,
  isDraw,
  monthOf,
  outingMonths,
  RESTROOMS,
  SLEDDING,
  SPLASH,
  SPLASH_CATALOG,
  WARM,
} from "./season";

const trait = (
  over: Partial<Trait> & { text: string; keys: string[] },
): Trait => ({
  kind: "signature_structure",
  source: "official",
  evidence: [
    {
      url: "https://www.bendparksandrec.org/park/x/",
      quote: "a quote that is long enough to count",
    },
  ],
  verified_on: "2026-11-21",
  ...over,
});

const list = (s: ReadonlySet<number>) => [...s];

describe("month sets", () => {
  it("keeps each set's months, in season order", () => {
    expect(list(ALL_YEAR)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(list(COLD)).toEqual([11, 12, 1, 2, 3]);
    expect(list(WARM)).toEqual([5, 6, 7, 8, 9]);
    expect(list(RESTROOMS)).toEqual([4, 5, 6, 7, 8, 9, 10]);
    expect(list(SPLASH)).toEqual([5, 6, 7, 8, 9]);
    expect(list(SPLASH_CATALOG)).toEqual([6, 7, 8, 9]);
    expect(list(SLEDDING)).toEqual([12, 1, 2, 3]);
  });

  it("closes restrooms exactly in the cold months", () => {
    for (const m of ALL_YEAR) expect(RESTROOMS.has(m)).toBe(!COLD.has(m));
  });

  it("gives every month one greeting season, March as spring", () => {
    const all = Object.values(GREETING_SEASONS).flatMap(list);
    expect(all.sort((a, b) => a - b)).toEqual(list(ALL_YEAR));
    expect(greetingSeason(12)).toBe("winter");
    expect(greetingSeason(2)).toBe("winter");
    expect(greetingSeason(3)).toBe("spring");
    expect(greetingSeason(6)).toBe("summer");
    expect(greetingSeason(11)).toBe("fall");
    expect(() => greetingSeason(13)).toThrow();
  });
});

describe("day windows", () => {
  it("runs the holiday guide November 1 through New Year's Day", () => {
    expect(inWindow("2026-10-31", HOLIDAY_GUIDE)).toBe(false);
    expect(inWindow("2026-11-01", HOLIDAY_GUIDE)).toBe(true);
    expect(inWindow("2026-12-31", HOLIDAY_GUIDE)).toBe(true);
    expect(inWindow("2027-01-01", HOLIDAY_GUIDE)).toBe(true);
    expect(inWindow("2027-01-02", HOLIDAY_GUIDE)).toBe(false);
  });

  it("plays holiday songs November 25 to December 31", () => {
    expect(inWindow("2026-11-24", HOLIDAY_MUSIC)).toBe(false);
    expect(inWindow("2026-11-25", HOLIDAY_MUSIC)).toBe(true);
    expect(inWindow("2026-12-31", HOLIDAY_MUSIC)).toBe(true);
    expect(inWindow("2027-01-01", HOLIDAY_MUSIC)).toBe(false);
  });
});

describe("which month", () => {
  it("reads a day's month", () => {
    expect(monthOf("2027-03-04")).toBe(3);
    expect(monthOf("2027-12-31")).toBe(12);
  });

  it("recommends for the weekend's days still ahead", () => {
    // Thursday, Sep 30, 2027: the weekend is October 2 and 3.
    expect(outingMonths("2027-09-30")).toEqual([10]);
    // A mid-month send stays in its month.
    expect(outingMonths("2027-07-15")).toEqual([7]);
    // Saturday covers its Sunday too.
    expect(outingMonths("2027-10-30")).toEqual([10]);
    // Monday, Nov 1 looks to the next weekend.
    expect(outingMonths("2027-11-01")).toEqual([11]);
  });

  it("gives both months when the weekend spans two", () => {
    // Saturday, July 31 and Sunday, August 1, 2027.
    expect(outingMonths("2027-07-29")).toEqual([7, 8]);
    expect(outingMonths("2027-07-31")).toEqual([7, 8]);
  });

  it("gives only Sunday's month on a Sunday", () => {
    expect(outingMonths("2027-08-01")).toEqual([8]);
    expect(outingMonths("2027-10-31")).toEqual([10]);
  });

  it("crosses the year", () => {
    // Saturday, Dec 31, 2022 and Sunday, Jan 1, 2023.
    expect(outingMonths("2022-12-29")).toEqual([12, 1]);
    // Friday, Dec 31, 2027: the weekend is all January.
    expect(outingMonths("2027-12-31")).toEqual([1]);
  });

  it("reads an instant in Pacific time", () => {
    // 2 am UTC Sunday, Aug 1 is 7 pm Saturday, July 31 in Bend.
    expect(outingMonths(new Date("2027-08-01T02:00:00Z"))).toEqual([7, 8]);
    // 7 pm UTC is noon in Bend, the same day.
    expect(outingMonths(new Date("2027-08-01T19:00:00Z"))).toEqual([8]);
  });

  it("refuses anything that isn't a day", () => {
    for (const bad of ["2027-02-30", "2027-13-01", "2027-7-4", "", "soon"])
      expect(() => outingMonths(bad), bad).toThrow(/Not a day/);
    expect(() => outingMonths(new Date("nope"))).toThrow();
  });
});

describe("a plan for several months", () => {
  // A one-liner naming a June-to-July sprayground.
  const p = {
    place_id: null,
    traits: [
      trait({ text: "A pirate ship to climb", keys: ["pirate ship"] }),
      trait({
        text: "A sprayground",
        keys: ["sprayground"],
        kind: "splash_pad",
        season: [6, 7],
      }),
    ],
    one_liner: "A pirate ship to climb, and a sprayground",
    glance: null,
    glance_source: null,
    glance_on: null,
    facts: {},
  } satisfies ParkProfile;

  it("keeps only traits there in every month", () => {
    expect(postTraitsIn(p, [6, 7]).map((t) => t.text)).toEqual([
      "A pirate ship to climb",
      "A sprayground",
    ]);
    expect(postTraitsIn(p, [5, 6]).map((t) => t.text)).toEqual([
      "A pirate ship to climb",
    ]);
    expect(postTraitsIn(null, [6])).toEqual([]);
  });

  it("shows the one-liner only when it shows in every month", () => {
    expect(oneLinerIn(p, [6, 7])).toBe(p.one_liner);
    expect(oneLinerIn(p, [7, 8])).toBeNull();
    expect(oneLinerIn(p, [8, 9])).toBeNull();
    expect(oneLinerIn(p, [])).toBeNull();
  });
});

describe("the Instagram plan's months (each post's own slot)", () => {
  it("covers Wednesday and the holiday Sunday when they straddle two months", () => {
    // Week of Mon Mar 30, 2026: holiday Sunday Mar 29, Wednesday Apr 1,
    // at home Saturday Apr 4.
    expect(
      planMonths("2026-03-30", { mashupWeek: false, sundayOk: true }),
    ).toEqual({ unpack: [4, 3], posts: [4, 3] });
    // A pairings week: only the Sunday Unpack, in March; at home in April.
    expect(
      planMonths("2026-03-30", { mashupWeek: true, sundayOk: true }),
    ).toEqual({ unpack: [3], posts: [3, 4] });
    // No Sunday: Wednesday's month, never the Monday's.
    expect(
      planMonths("2026-03-30", { mashupWeek: false, sundayOk: false }),
    ).toEqual({ unpack: [4], posts: [4] });
  });

  it("keeps restroom claims out while any post's month is closed", () => {
    expect(restroomRule([4, 3])).toMatch(/^No restroom claims/);
    expect(restroomRule([3, 4])).toMatch(/^No restroom claims/);
    expect(restroomRule([4])).toMatch(/^Restroom claims only/);
    expect(restroomRule([10, 11])).toMatch(/^No restroom claims/);
  });

  it("offers a venue only when it's open in every Unpack month", () => {
    // The Bowman Museum is closed in January (catalog months 2 to 12).
    const bowman = CATALOG.venues.find((v) => v.id === "venue-bowman-museum")!;
    // Week of Mon Feb 1, 2027: holiday Sunday Jan 31, Wednesday Feb 3.
    const { unpack } = planMonths("2027-02-01", {
      mashupWeek: false,
      sundayOk: true,
    });
    expect(unpack).toEqual([2, 1]);
    expect(venueHolds(bowman, unpack)).toBe(false);
    expect(venueHolds(bowman, [2])).toBe(true);
  });
});

describe("each set where it's read (a swapped set fails here)", () => {
  const park = (slug: string, features: string[]): PickPark => ({
    slug,
    name: slug,
    city: "Bend",
    status: "active",
    play: "playground",
    approved: true,
    features,
  });
  const parks = [
    park("a-park-bend", ["swings"]),
    park("s-park-bend", ["splash_pad"]),
  ];

  it("nudges a hot week's Wheel Pick to a splash pad June to September (SPLASH_CATALOG)", () => {
    const hot = (day: string) =>
      wheelPick(parks, [], day, ["hot"], [])!.reasons.some((r) =>
        /hot week/i.test(r),
      );
    expect(hot("2027-05-27")).toBe(false);
    expect(hot("2027-06-03")).toBe(true);
    expect(hot("2027-09-30")).toBe(true);
    expect(hot("2027-10-07")).toBe(false);
  });

  it("shows a splash pad chip May to September (SPLASH)", () => {
    expect(featureChips(["splash_pad"], 4)).toEqual([]);
    expect(featureChips(["splash_pad"], 5)).toEqual(["Splash pad"]);
    expect(featureChips(["splash_pad"], 9)).toEqual(["Splash pad"]);
    expect(featureChips(["splash_pad"], 10)).toEqual([]);
  });

  it("gives the best slot a winter window November to March (COLD)", () => {
    const days = [{ day: "Saturday", tier: "fine", high: 40 }] as DayTier[];
    expect(bestSlot(days, 3)).toBe("Saturday, 11 am to 2 pm");
    expect(bestSlot(days, 4)).toBe("Saturday, 10 am to 1 pm");
    expect(bestSlot(days, 10)).toBe("Saturday, 10 am to 1 pm");
    expect(bestSlot(days, 11)).toBe("Saturday, 11 am to 2 pm");
  });

  it("runs the holiday guide and holiday songs on their own windows", () => {
    expect(holidaySeason("2026-11-01").inSeason).toBe(true);
    expect(holidaySeason("2027-01-01").inSeason).toBe(true);
    expect(holidaySeason("2027-01-02").inSeason).toBe(false);
    expect(musicHoliday("2026-11-01")).toBe(false);
    expect(musicHoliday("2026-11-25")).toBe(true);
    expect(musicHoliday("2026-12-31")).toBe(true);
    expect(musicHoliday("2027-01-01")).toBe(false);
  });
});

describe("isDraw", () => {
  const t = (over: Partial<Trait>) => ({ kind: "water" as const, ...over });

  it("uses the trait's draw when it has one", () => {
    const beach = t({ draw: [6, 7, 8, 9] });
    expect(isDraw(beach, 7)).toBe(true);
    expect(isDraw(beach, 12)).toBe(false);
    expect(isDraw(t({ draw: "all" }), 1)).toBe(true);
    expect(list(drawMonths(t({ draw: "all" })))).toEqual(list(ALL_YEAR));
  });

  it("falls back to the kind's draw only for splash pads and sledding", () => {
    expect(isDraw({ kind: "splash_pad" }, 7)).toBe(true);
    expect(isDraw({ kind: "splash_pad" }, 4)).toBe(false);
    expect(isDraw({ kind: "sledding" }, 1)).toBe(true);
    expect(isDraw({ kind: "sledding" }, 7)).toBe(false);
    // Water and shade have no blanket default: all year unless tagged.
    expect(isDraw({ kind: "water" }, 1)).toBe(true);
    expect(isDraw({ kind: "shade" }, 1)).toBe(true);
    expect(isDraw({ kind: "signature_structure" }, 1)).toBe(true);
  });

  it("lets a trait's own draw beat its kind's", () => {
    expect(isDraw({ kind: "splash_pad", draw: [7] }, 6)).toBe(false);
    expect(isDraw({ kind: "splash_pad", draw: [7] }, 7)).toBe(true);
  });

  it("needs the trait there too (its season)", () => {
    const ski = { kind: "other", season: [12, 1, 2, 3] };
    expect(isDraw(ski, 1)).toBe(true);
    expect(isDraw(ski, 7)).toBe(false);
    expect(isDraw({ ...ski, draw: "all" as const }, 7)).toBe(false);
    expect(isDraw({ kind: "splash_pad", season: [5, 6, 7, 8, 9] }, 5)).toBe(
      true,
    );
  });
});

describe("the draw field", () => {
  const base = {
    text: "A small river beach for play",
    keys: ["river beach"],
    kind: "water",
    source: "official",
    evidence: [
      {
        url: "https://www.bendparksandrec.org/park/x/",
        quote: "a small beach area for play and relaxation",
      },
    ],
    verified_on: "2026-11-21",
  };

  it("is optional, takes months or all, and refuses anything else", () => {
    expect(Trait.safeParse(base).success).toBe(true);
    expect(Trait.safeParse({ ...base, draw: [6, 7, 8, 9] }).success).toBe(true);
    expect(Trait.safeParse({ ...base, draw: "all" }).success).toBe(true);
    expect(
      Trait.safeParse({
        ...base,
        draw: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      }).success,
    ).toBe(true);
    expect(Trait.safeParse({ ...base, draw: [] }).success).toBe(false);
    expect(Trait.safeParse({ ...base, draw: [13] }).success).toBe(false);
    expect(Trait.safeParse({ ...base, draw: "summer" }).success).toBe(false);
  });

  it("lists each month once and sits inside the trait's season", () => {
    expect(Trait.safeParse({ ...base, draw: [6, 6] }).success).toBe(false);
    const summer = { ...base, season: [5, 6, 7, 8, 9] };
    expect(Trait.safeParse({ ...summer, draw: [6, 7, 8] }).success).toBe(true);
    expect(Trait.safeParse({ ...summer, draw: [4, 5] }).success).toBe(false);
    expect(Trait.safeParse({ ...summer, draw: "all" }).success).toBe(false);
  });

  it("is set by hand on every water and shade trait", () => {
    const missing = [...PROFILES].flatMap(([slug, p]) =>
      p.traits
        .filter((x) => (x.kind === "water" || x.kind === "shade") && !x.draw)
        .map((x) => `${slug}: ${x.text}`),
    );
    expect(missing).toEqual([]);
  });
});
