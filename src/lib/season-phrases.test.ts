import { describe, expect, it } from "vitest";
import parksJson from "../../data/parks.json";
import listRows from "./reels/__fixtures__/list-2026-12-04-rows.json";
import { CATALOG } from "./news/catalog";
import { ALL_YEAR } from "./season";
import { maskNames, seasonPhraseFindings } from "./season-phrases";
import { INDOOR } from "./social/indoor";

const PARK_NAMES = (parksJson as { name: string; city: string }[]).map(
  (p) => p.name,
);
const TOWNS = [
  ...new Set((parksJson as { city: string }[]).map((p) => p.city)),
  "Crooked River Ranch",
  "Mirror Pond",
];
const EVENT_TITLES = [
  ...CATALOG.event_series.map((e) => e.name),
  ...(listRows as { data: { title: string } }[]).map((r) => r.data.title),
  "Sledding at Wanoga",
];
const NAMES = [
  ...PARK_NAMES,
  ...TOWNS,
  ...EVENT_TITLES,
  ...CATALOG.venues.map((v) => v.name),
  ...INDOOR.map((p) => p.name),
];
const MONTHS = [...ALL_YEAR];
const check = (text: string, months: number[], names = NAMES) =>
  seasonPhraseFindings(text, { months, names, label: "test" });

describe("the season phrase check", () => {
  it("never trips on a park name, in any month", () => {
    for (const name of PARK_NAMES)
      for (const m of MONTHS)
        expect(check(`Head to ${name} this weekend.`, [m]), name).toEqual([]);
  });

  it("never trips on a town, a venue or an indoor place", () => {
    for (const name of [
      ...TOWNS,
      ...CATALOG.venues.map((v) => v.name),
      ...INDOOR.map((p) => p.name),
    ])
      for (const m of MONTHS) expect(check(name, [m]), name).toEqual([]);
  });

  it("never trips on a real event title", () => {
    for (const title of EVENT_TITLES)
      for (const m of MONTHS)
        expect(check(`Don't miss ${title}.`, [m]), title).toEqual([]);
  });

  it("would trip on those names without the mask (the mask is doing the work)", () => {
    expect(check("Annual Fishing Derby", [12], [])).toHaveLength(1);
    expect(check("Sledding at Wanoga", [7], [])).toHaveLength(1);
  });

  it("masks names on word boundaries, longest first", () => {
    expect(
      maskNames("Stone Creek and Stone Creek Park", [
        "Stone Creek",
        "Stone Creek Park",
      ]),
    ).toBe("  and  ");
    expect(maskNames("Riverbend Park's river beach", ["Riverbend Park"])).toBe(
      " 's river beach",
    );
  });

  it("warns on off-season phrases, and not on the same phrases in season", () => {
    const cases: [string, number, number][] = [
      ["Cool off at the splash pad", 12, 7],
      ["The sprayground is the big draw", 4, 6],
      ["Bring sleds for the sledding hill", 7, 1],
      ["Kids can wade at the river beach", 5, 7],
      ["Pack poles for fishing at the pond", 1, 6],
      ["Big shade trees for a hot afternoon", 12, 8],
    ];
    for (const [text, off, on] of cases) {
      const f = check(text, [off]);
      expect(f.length, `${text} in ${off}`).toBeGreaterThan(0);
      expect(f[0].message).toMatch(/isn't in season/);
      expect(check(text, [on]), `${text} in ${on}`).toEqual([]);
    }
  });

  it("needs the phrase in season on every outing day", () => {
    // Saturday, Sep 30 and Sunday, Oct 1: the river beach ends in September.
    expect(check("A river beach morning", [9, 10])).toHaveLength(1);
    expect(check("A river beach morning", [9])).toEqual([]);
  });

  it("never warns on weather words", () => {
    for (const text of [
      "First snow!",
      "Snow play this weekend",
      "Rain Saturday, sun Sunday",
      "A hot one: bring water",
      "Cold and windy, so bundle up",
      "Snowy paths, so boots and mittens",
    ])
      for (const m of MONTHS) expect(check(text, [m]), text).toEqual([]);
  });

  it("says sledding is fine in an early-snow November", () => {
    expect(check("Sledding if the snow sticks", [11])).toEqual([]);
    expect(check("Sledding if the snow sticks", [10])).toHaveLength(1);
  });
});
