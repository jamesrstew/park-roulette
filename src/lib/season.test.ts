import { describe, expect, it } from "vitest";
import { PROFILES, Trait } from "./park-profiles";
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
  outingMonth,
  RESTROOMS,
  SLEDDING,
  SPLASH,
  SPLASH_CATALOG,
  WARM,
} from "./season";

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

  it("recommends for the weekend's Saturday", () => {
    // Thursday, Sep 30, 2027: the weekend is October 2 and 3.
    expect(outingMonth("2027-09-30")).toBe(10);
    // Friday, Oct 29: still October (Saturday the 30th).
    expect(outingMonth("2027-10-29")).toBe(10);
    // Saturday and Sunday are their own weekend.
    expect(outingMonth("2027-10-30")).toBe(10);
    expect(outingMonth("2027-10-31")).toBe(10);
    // Monday, Nov 1 looks to the next weekend.
    expect(outingMonth("2027-11-01")).toBe(11);
    // Friday, Dec 31, 2027: Saturday is New Year's Day.
    expect(outingMonth("2027-12-31")).toBe(1);
    // A mid-month send stays in its month.
    expect(outingMonth("2027-07-15")).toBe(7);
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

  it("is set by hand on every water and shade trait", () => {
    const missing = [...PROFILES].flatMap(([slug, p]) =>
      p.traits
        .filter((x) => (x.kind === "water" || x.kind === "shade") && !x.draw)
        .map((x) => `${slug}: ${x.text}`),
    );
    expect(missing).toEqual([]);
  });
});
