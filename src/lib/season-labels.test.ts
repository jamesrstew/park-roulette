import { afterEach, describe, expect, it, vi } from "vitest";
import { filterNote, smartFiltersFor } from "./features";
import { PROFILES } from "./park-profiles";
import {
  featureMonthsLabel,
  featureSeasonLabel,
  monthsLabel,
  offSeason,
  parkSeasons,
  restingLine,
  seasonSort,
  sharedMonths,
  traitMonths,
  traitSeasonLabel,
  traitStickers,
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

describe("traitMonths (facts, never draw)", () => {
  it("reads the season, not the draw", () => {
    const t = { kind: "splash_pad", season: [5, 6, 7, 8, 9], draw: [6, 7, 8] };
    expect(traitMonths(t)).toEqual([5, 6, 7, 8, 9]);
    expect(traitSeasonLabel(t, 1)?.months).toBe("May to September");
    expect(parkSeasons([t])).toEqual({ splash_pad: [5, 6, 7, 8, 9] });
  });
  it("keeps a draw-all trait seasonal by its kind", () => {
    const t = { kind: "splash_pad", draw: "all" as const };
    expect(traitMonths(t)).toEqual([5, 6, 7, 8, 9]);
    expect(traitSeasonLabel({ kind: "sledding", draw: "all" }, 7)?.months).toBe(
      "December to March",
    );
  });
  it("is null for a trait there all year, whatever its draw", () => {
    expect(traitMonths({ kind: "water", draw: [6, 7, 8, 9] })).toBeNull();
    expect(traitMonths({ kind: "shade", draw: [5, 6, 7, 8, 9] })).toBeNull();
    expect(traitSeasonLabel({ kind: "playground" }, 12)).toBeNull();
  });
});

describe("featureSeasonLabel and offSeason", () => {
  it("rests a splash pad in December: back in May (the default)", () => {
    expect(featureSeasonLabel("splash_pad", 12)).toEqual({
      months: "May to September",
      inSeason: false,
      back: 5,
    });
    expect(offSeason("splash_pad", 12)).toBe("back in May");
  });
  it("shows a splash pad as always in July", () => {
    expect(featureSeasonLabel("splash_pad", 7)?.inSeason).toBe(true);
    expect(offSeason("splash_pad", 7)).toBeNull();
  });
  it("reads the park's own months first (Stryker: back in June)", () => {
    const seasons = { splash_pad: [6, 7, 8, 9] };
    expect(offSeason("splash_pad", 5, seasons)).toBe("back in June");
    expect(offSeason("splash_pad", 10, seasons)).toBe("back in June");
    expect(offSeason("splash_pad", 6, seasons)).toBeNull();
    expect(featureMonthsLabel("splash_pad", seasons)).toBe("June to September");
  });
  it("leaves year-round features alone (shade and restrooms too)", () => {
    for (const k of ["shade", "restrooms", "swings", "nope"]) {
      expect(featureSeasonLabel(k, 12)).toBeNull();
      expect(featureMonthsLabel(k)).toBeNull();
    }
  });
});

describe("traitStickers", () => {
  it("rests a sledding hill in July: back in December", () => {
    expect(
      traitStickers([{ kind: "sledding", season: [12, 1, 2, 3] }], 7),
    ).toEqual([
      { kind: "sledding", label: "Sledding hill", off: "back in December" },
    ]);
  });
  it("shows it as always in January, once per kind, and skips other kinds", () => {
    expect(
      traitStickers(
        [
          { kind: "sledding", season: [12, 1, 2, 3] },
          { kind: "sledding" },
          { kind: "splash_pad" },
        ],
        1,
      ),
    ).toEqual([{ kind: "sledding", label: "Sledding hill", off: null }]);
  });
  it("finds Ponderosa's sledding hill in the profiles", () => {
    const t = PROFILES.get("ponderosa-park-bend")?.traits;
    expect(traitStickers(t, 8)).toContainEqual(
      expect.objectContaining({ kind: "sledding", off: "back in December" }),
    );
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
  it("is empty without a seasonal feature trait", () => {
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

describe("restingLine", () => {
  const stryker = { seasons: { splash_pad: [6, 7, 8, 9] } };
  it("says the soonest month any of them is back", () => {
    expect(restingLine("splash_pad", 12, [stryker, {}])).toBe(
      "Splash pads rest till May",
    );
    expect(restingLine("splash_pad", 12, [stryker])).toBe(
      "Splash pads rest till June",
    );
  });
  it("is null while any runs, or with none", () => {
    expect(restingLine("splash_pad", 5, [stryker, {}])).toBeNull();
    expect(restingLine("splash_pad", 12, [])).toBeNull();
  });
});

describe("smartFiltersFor and filterNote", () => {
  const park = (seasons = {}) => ({
    features: ["splash_pad"],
    reports: {},
    seasons,
  });
  it("keeps the splash filter, in full color and last, while it rests", () => {
    const dec = smartFiltersFor(12);
    expect(dec.at(-1)).toMatchObject({ key: "splash", resting: true });
    expect(dec.filter((f) => f.resting)).toHaveLength(1);
    expect(dec[0]).not.toHaveProperty("off");
  });
  it("leaves it in place in season", () => {
    const jul = smartFiltersFor(7);
    expect(jul.every((f) => !f.resting)).toBe(true);
    expect(jul[1].key).toBe("splash");
  });
  it("adds a line only once the resting filter is picked", () => {
    const parks = [park({ splash_pad: [6, 7, 8, 9] }), park()];
    expect(filterNote(["splash"], 12, parks)).toBe("Splash pads rest till May");
    expect(filterNote([], 12, parks)).toBeNull();
    expect(filterNote(["splash"], 7, parks)).toBeNull();
    expect(filterNote(["splash"], 12, [])).toBeNull();
  });
});

describe("seasonMonth", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("reads Pacific time", () => {
    vi.stubEnv("SEASON_MONTH", "");
    vi.stubEnv("VERCEL", "");
    // 2026-12-01 05:00 UTC is still November 30 in Bend.
    expect(seasonMonth(new Date("2026-12-01T05:00:00Z"))).toBe(11);
  });
  it("lets local dev pin the month, but only to a real month", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("SEASON_MONTH", "7");
    expect(seasonMonth(new Date("2026-12-15T20:00:00Z"))).toBe(7);
    vi.stubEnv("SEASON_MONTH", "13");
    expect(seasonMonth(new Date("2026-12-15T20:00:00Z"))).toBe(12);
  });
  it("ignores SEASON_MONTH on Vercel", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("SEASON_MONTH", "7");
    expect(seasonMonth(new Date("2026-12-15T20:00:00Z"))).toBe(12);
  });
});
