import { describe, expect, it } from "vitest";
import { smartFiltersFor } from "./features";
import { PROFILES } from "./park-profiles";
import {
  featureMonthsLabel,
  featureSeasonLabel,
  isSeasonalFeature,
  monthsLabel,
  offSeason,
  parkSeasons,
  seasonSort,
  sharedMonths,
  traitSeasonLabel,
} from "./season-labels";
import { seasonMonth } from "./season-month";

describe("monthsLabel", () => {
  it("says a run in full month names", () => {
    expect(monthsLabel([6, 7, 8, 9])).toBe("June to September");
    expect(monthsLabel([5, 6, 7, 8, 9])).toBe("May to September");
  });
  it("keeps a run across the new year whole", () => {
    expect(monthsLabel([12, 1, 2, 3])).toBe("December to March");
    expect(monthsLabel([1, 2, 3, 12])).toBe("December to March");
  });
  it("says one month, and several runs", () => {
    expect(monthsLabel([7])).toBe("July");
    expect(monthsLabel([5, 7, 8, 9])).toBe("May and July to September");
    expect(monthsLabel([1, 4, 7])).toBe("January, April and July");
  });
  it("has nothing to say for every month or none", () => {
    expect(monthsLabel([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toBeNull();
    expect(monthsLabel([])).toBeNull();
    expect(monthsLabel([0, 13])).toBeNull();
  });
});

describe("featureSeasonLabel", () => {
  it("rests a splash pad in December, with its default months", () => {
    expect(featureSeasonLabel("splash_pad", 12)).toEqual({
      months: "May to September",
      inSeason: false,
    });
    expect(offSeason("splash_pad", 12)).toBe("May to September");
  });
  it("shows a splash pad as always in July", () => {
    expect(featureSeasonLabel("splash_pad", 7)?.inSeason).toBe(true);
    expect(offSeason("splash_pad", 7)).toBeNull();
  });
  it("reads the park's own months first (Stryker: June to September)", () => {
    const seasons = { splash_pad: [6, 7, 8, 9] };
    expect(offSeason("splash_pad", 5, seasons)).toBe("June to September");
    expect(offSeason("splash_pad", 6, seasons)).toBeNull();
    expect(featureMonthsLabel("splash_pad", seasons)).toBe("June to September");
  });
  it("leaves year-round features alone", () => {
    for (const k of ["shade", "restrooms", "swings", "nope"]) {
      expect(isSeasonalFeature(k)).toBe(false);
      expect(featureSeasonLabel(k, 12)).toBeNull();
      expect(featureMonthsLabel(k)).toBeNull();
    }
  });
});

describe("traitSeasonLabel", () => {
  it("says a sledding hill's months", () => {
    expect(traitSeasonLabel({ kind: "sledding" }, 7)).toEqual({
      months: "December to March",
      inSeason: false,
    });
    expect(traitSeasonLabel({ kind: "sledding" }, 1)?.inSeason).toBe(true);
  });
  it("reads a trait's own draw (a river beach)", () => {
    expect(traitSeasonLabel({ kind: "water", draw: [6, 7, 8, 9] }, 12)).toEqual(
      { months: "June to September", inSeason: false },
    );
  });
  it("is null for a trait worth it all year", () => {
    expect(traitSeasonLabel({ kind: "shade", draw: "all" }, 12)).toBeNull();
    expect(traitSeasonLabel({ kind: "playground" }, 12)).toBeNull();
  });
});

describe("parkSeasons", () => {
  it("carries a park's splash trait months", () => {
    const traits = (slug: string) => PROFILES.get(slug)?.traits;
    expect(parkSeasons(traits("stryker-park-prineville"))).toEqual({
      splash_pad: [6, 7, 8, 9],
    });
    expect(parkSeasons(traits("alpenglow-park-bend"))).toEqual({
      splash_pad: [5, 6, 7, 8, 9],
    });
  });
  it("is empty without a seasonal trait", () => {
    expect(parkSeasons([])).toEqual({});
    expect(parkSeasons([{ kind: "sledding" }])).toEqual({});
  });
});

describe("seasonSort", () => {
  it("moves a resting feature last and keeps the rest in order", () => {
    const keys = ["splash_pad", "swings", "shade", "slides"];
    expect(seasonSort(keys, 12)).toEqual([
      "swings",
      "shade",
      "slides",
      "splash_pad",
    ]);
    expect(seasonSort(keys, 7)).toEqual(keys);
  });
});

describe("sharedMonths", () => {
  it("says the months once when the parks agree", () => {
    expect(sharedMonths("splash_pad", [{}, { seasons: {} }])).toBe(
      "May to September",
    );
    expect(
      sharedMonths("splash_pad", [
        {},
        { seasons: { splash_pad: [6, 7, 8, 9] } },
      ]),
    ).toBeNull();
  });
});

describe("smartFiltersFor", () => {
  it("keeps the splash filter out of season, muted and last", () => {
    const dec = smartFiltersFor(12);
    expect(dec.at(-1)).toMatchObject({
      key: "splash",
      off: "May to September",
    });
    expect(dec.filter((f) => f.off)).toHaveLength(1);
    expect(dec).toHaveLength(smartFiltersFor(7).length);
  });
  it("shows it as always in season", () => {
    const jul = smartFiltersFor(7);
    expect(jul.every((f) => f.off === null)).toBe(true);
    expect(jul[1].key).toBe("splash");
  });
});

describe("seasonMonth", () => {
  it("reads Pacific time", () => {
    const prev = process.env.SEASON_MONTH;
    delete process.env.SEASON_MONTH;
    // 2026-12-01 05:00 UTC is still November 30 in Bend.
    expect(seasonMonth(new Date("2026-12-01T05:00:00Z"))).toBe(11);
    process.env.SEASON_MONTH = "7";
    expect(seasonMonth(new Date("2026-12-15T20:00:00Z"))).toBe(7);
    process.env.SEASON_MONTH = "13";
    expect(seasonMonth(new Date("2026-12-15T20:00:00Z"))).toBe(12);
    if (prev === undefined) delete process.env.SEASON_MONTH;
    else process.env.SEASON_MONTH = prev;
  });
});
