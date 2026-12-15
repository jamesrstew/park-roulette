import { describe, expect, it } from "vitest";
import parksJson from "../../data/parks.json";
import listRows from "./reels/__fixtures__/list-2026-12-04-rows.json";
import { CATALOG } from "./news/catalog";
import { ALL_YEAR } from "./season";
import {
  maskNames,
  SEASON_PHRASES,
  seasonNameList,
  seasonPhraseFindings,
} from "./season-phrases";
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

  it("masks every name that holds a season phrase (the mask does the work)", () => {
    const seasonal = [
      ...EVENT_TITLES,
      ...CATALOG.venues.map((v) => v.name),
      ...INDOOR.map((p) => p.name),
      // Names that start or end with punctuation.
      "Splash Pad Zone (indoor)!",
      "Sledding Fest!",
    ].filter((n) => SEASON_PHRASES.some((p) => p.re.test(n)));
    expect(seasonal).toEqual(
      expect.arrayContaining([
        "Annual Fishing Derby",
        "Sledding at Wanoga",
        "Splash Pad Zone (indoor)!",
      ]),
    );
    const names = [...NAMES, "Splash Pad Zone (indoor)!", "Sledding Fest!"];
    for (const name of seasonal) {
      // Unmasked, each would trip in some month.
      expect(
        MONTHS.some((m) => check(`Try ${name} today.`, [m], []).length),
        name,
      ).toBe(true);
      for (const m of MONTHS)
        expect(check(`Try ${name} today.`, [m], names), name).toEqual([]);
    }
  });

  it("names the shared mask list: parks, venues, indoor places, events, towns", () => {
    const list = seasonNameList({
      parks: ["Pine Nursery Park"],
      venues: ["The Pavilion"],
      events: ["Annual Fishing Derby"],
    });
    expect(list).toEqual(
      expect.arrayContaining([
        "Pine Nursery Park",
        "The Pavilion",
        "Annual Fishing Derby",
        "Crooked River Ranch",
        INDOOR[0].name,
      ]),
    );
  });

  it("never trips on winter's own versions, or on at-home games", () => {
    for (const text of [
      "Snow tubing at the sno-park this weekend",
      "Snow-tubing hills open Saturday",
      "Ice fishing is for grown-ups: stay off the ice",
      "Play a magnet fishing game with paper clips",
      "A magnetic fishing game for the littles",
      "No fishing for compliments: the slide is just fun",
      "Wade through the snow to the fort",
      "Kids wade into the leaf pile",
      "Build a snow fort, then warm up with cocoa",
      "Paint snowflakes and hang them in a window",
      "A cozy morning of puppets and a blanket fort",
      'Find the "Splash Zone" room at the library',
    ])
      for (const m of MONTHS)
        expect(check(text, [m]), `${text} (${m})`).toEqual([]);
  });

  it("masks names never inside a word, longest first, punctuation and all", () => {
    expect(maskNames("Go to Kids Fest! today", ["Kids Fest!"])).toBe(
      "Go to   today",
    );
    expect(maskNames("Gym (Bend) has a pool", ["Gym (Bend)"])).toBe(
      "  has a pool",
    );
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
