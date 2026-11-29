import { describe, expect, it } from "vitest";
import parks from "../../data/parks.json";
import { CATALOG } from "./news/catalog";
import type { ForecastDay } from "./news/issue";
import type { Hazard, Tier } from "./news/tiers";
import { isGsm7, septets } from "./texts";
import {
  AIM_CHARS,
  EVENT_AIM,
  HOME_TOWN,
  namesTown,
  type Hazards,
  MAX_CHARS,
  type TextEvent,
  textProblems,
  greetingFor,
  holidayHours,
  weekendText,
  type WeekInput,
} from "./weekend-pick";

/**
 * No real name may silence a week, and no week may say what the data
 * doesn't: every park in data/parks.json and every catalog venue makes a
 * text in every kind of weekend (two good days, a better day, one good
 * day for each hazard, snow play, an Indoor pick, no good day), four
 * weeks from Thanksgiving to New Year (every opener; the longest
 * greetings; holiday hours on the Indoor picks), at most 300
 * characters and within the 240 aimed for (with a first pick's reminder,
 * still within 300), with the widest highs the card can say.
 */
const THU = "2026-12-10";
const SAT = "2026-12-12";
const SUN = "2026-12-13";

type Sky = [condition: string, icon: ForecastDay["icon"], high: number];
type Scenario = {
  name: string;
  sat: Sky;
  sun: Sky;
  tiers: [Tier, Tier];
  hazards?: [Hazard[], Hazard[]];
  /** Send the venue (both days disruptive). */
  indoor?: boolean;
};

/** The sky a hazard comes with, for the bad day. */
const HAZARD_SKY: Record<Hazard, Sky> = {
  cold: ["Sunny", "sun", -10],
  heat: ["Sunny", "sun", 105],
  wind: ["Windy", "wind", 50],
  smoke: ["Smoky", "smoke", 105],
  thunder: ["Storms", "storm", 80],
  ice: ["Icy rain", "mixed", 30],
  rain: ["Rain", "rain", 40],
  snow: ["Snow showers", "snow", -10],
};
const HAZARDS = Object.keys(HAZARD_SKY) as Hazard[];

const PARK_WEEKS: Scenario[] = [
  {
    name: "two good days",
    sat: ["Sunny", "sun", 105],
    sun: ["Mostly sunny", "sun", -10],
    tiers: ["fine", "fine"],
  },
  {
    name: "a better day (rain, not disruptive)",
    sat: ["Partly sunny", "partly", 105],
    sun: ["Rain", "rain", -10],
    tiers: ["fine", "plan_around"],
  },
  {
    name: "showers both days",
    sat: ["Showers", "rain", 105],
    sun: ["Showers", "rain", -10],
    tiers: ["plan_around", "plan_around"],
  },
  {
    name: "a rain and snow mix, not disruptive",
    sat: ["Rain and snow", "mixed", -10],
    sun: ["Partly sunny", "partly", 105],
    tiers: ["plan_around", "fine"],
  },
  {
    name: "snow play",
    sat: ["Snow", "snow", -10],
    sun: ["Partly sunny", "partly", 105],
    tiers: ["fine", "fine"],
  },
  // One good day, for each hazard, with a dry and a wet day to go.
  ...HAZARDS.flatMap((h): Scenario[] => [
    {
      name: `${h} Saturday, dry Sunday`,
      sat: HAZARD_SKY[h],
      sun: ["Partly sunny", "partly", 105],
      tiers: ["disruptive", "fine"],
      hazards: [[h], []],
    },
    {
      name: `${h} Saturday, a mix Sunday`,
      sat: HAZARD_SKY[h],
      sun: ["Rain and snow", "mixed", -10],
      tiers: ["disruptive", "plan_around"],
      hazards: [[h], []],
    },
  ]),
  {
    name: "no good day, no venue",
    sat: ["Rain and snow", "mixed", -10],
    sun: HAZARD_SKY.thunder,
    tiers: ["disruptive", "disruptive"],
    hazards: [["snow"], ["thunder"]],
  },
];

const INDOOR_WEEKS: Scenario[] = (
  [
    ["rain", "snow"],
    ["heat", "heat"],
    ["cold", "cold"],
    ["smoke", "smoke"],
    ["wind", "thunder"],
    ["ice", "rain"],
  ] as [Hazard, Hazard][]
).map(([a, b]) => ({
  name: `${a} and ${b}, indoors`,
  sat: HAZARD_SKY[a],
  sun: HAZARD_SKY[b],
  tiers: ["disruptive", "disruptive"],
  hazards: [[a], [b]],
  indoor: true,
}));

const ALL_FEATURES = [
  "toddler_area",
  "fenced",
  "baby_swings",
  "swings",
  "slides",
  "great_slides",
  "zipline",
  "spinny",
  "climbing",
  "accessible",
  "splash_pad",
  "sports_courts",
  "picnic",
  "shade",
  "restrooms",
  "trail",
];

const add = (date: string, n: number) => {
  const t = new Date(`${date}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/** The scenario as a week `weeks` after THU. */
function weekOf(
  s: Scenario,
  weeks: number,
  park: WeekInput["park"],
  indoor: WeekInput["indoor"],
): WeekInput {
  const thu = add(THU, 7 * weeks);
  const [sat, sun] = [add(thu, 2), add(thu, 3)];
  const day = (date: string, label: string, [condition, icon, high]: Sky) => ({
    date,
    label,
    condition,
    icon,
    high,
    low: high - 10,
    precip: 0,
  });
  const hazards: Hazards = s.hazards
    ? { [sat]: s.hazards[0], [sun]: s.hazards[1] }
    : {};
  return {
    issueDate: thu,
    days: [
      day(add(thu, 1), "Friday", ["Sunny", "sun", 50]),
      day(sat, "Saturday", s.sat),
      day(sun, "Sunday", s.sun),
    ],
    tiers: { [sat]: s.tiers[0], [sun]: s.tiers[1] },
    hazards,
    park,
    indoor: s.indoor ? indoor : null,
  };
}

/** Words that give a reason, and the hazard each needs behind it. */
function honest(text: string, s: Scenario, place: string) {
  // The reasons are checked in the words around the name, never the name.
  const t = text.split(place).join("<place>");
  const hz = new Set(s.hazards?.flat() ?? []);
  const who = `${s.name}: ${text}`;
  // A reason is a wet sky or a hazard, never a fair sky: no "with sun",
  // "after clouds", "brings fog".
  expect(t, who).not.toMatch(
    /\b(with|after|brings) (sun|some sun|clouds|fog|haze|smoke|wind)\b/,
  );
  if (!hz.has("wind")) expect(t, who).not.toMatch(/looks windy|strong wind/);
  // A temperature as the reason: "only gets to 12", "hits 105", "Highs
  // of 98 and 99, so"; a forecast's "in the high 40s" isn't one.
  if (!hz.has("cold")) expect(t, who).not.toMatch(/only gets to|stay warm/);
  if (!hz.has("heat")) expect(t, who).not.toMatch(/\bhits -?\d|stay cool/);
  if (!hz.has("heat") && !hz.has("cold"))
    expect(t, who).not.toMatch(/Highs of -?\d+ and -?\d+, so/);
  if (!hz.has("thunder") && !/storm/i.test(`${s.sat[0]} ${s.sun[0]}`))
    expect(t, who).not.toMatch(/storms/);
  // Smoke: we don't have the AQI words, so we don't say.
  if (hz.has("smoke") && hz.size === 1)
    expect(t, who).not.toMatch(/smok|haze|\bair\b/i);
  // "The dry one" only against a wet reason.
  if (/\bdry\b/.test(t))
    expect(
      ["rain", "snow", "ice", "thunder"].some((h) => hz.has(h as Hazard)),
      who,
    ).toBe(true);
  // Snow play only on real snow, never a rain mix, never a bad day.
  if (/snow play|snow-play|Boots and mittens/i.test(t))
    expect(s.name, who).toBe("snow play");
  // "Either day" only when both days are fine and dry.
  if (/either day/.test(t)) expect(s.name, who).toBe("two good days");
  // Never the old SaaS frame.
  expect(t, who).not.toMatch(/The forecast says|Our pick:|\(/);
}

/** A kind's own sign-off, and which kinds may have it. */
const OWN_BYE: Record<string, RegExp> = {
  "Stay cozy.": /indoors|no good day/,
  "Boots and mittens!": /^snow play$/,
};

function wellFormed(
  text: string,
  who: string,
  issueDate: string,
  scenario: string,
) {
  expect(text.startsWith("Park Roulette: "), who).toBe(true);
  expect(text, who).toMatch(/ https:\/\/parkroulette\.quest\/w\/[0-9a-z]{4}$/);
  expect(isGsm7(text), who).toBe(true);
  expect(septets(text), who).toBeLessThanOrEqual(MAX_CHARS);
  expect(septets(text), `${who}: ${text}`).toBeLessThanOrEqual(AIM_CHARS);
  expect(text, who).not.toContain("  ");
  expect(text, who).not.toContain("Update");
  // Bend is home base: never "in Bend".
  expect(text, who).not.toMatch(/ in Bend\b/i);
  // No opt-out wording in any Friday text (the welcome text has it).
  expect(text, who).not.toMatch(/stop|opt out|opt-out/i);
  expect(textProblems(text), who).toBeNull();
  // Every text opens with the week's greeting, never straight into it.
  const hello = greetingFor(issueDate);
  expect(text.startsWith(`Park Roulette: ${hello} `), who).toBe(true);
  // No generic sign-off; a kind's own only on that kind.
  expect(text, who).not.toMatch(/Have fun out there|Enjoy!|Have a great one/);
  for (const [bye, kinds] of Object.entries(OWN_BYE))
    if (text.includes(` ${bye} https://`)) expect(scenario, who).toMatch(kinds);
  // Two "!" at most: the greeting and a kind's own sign-off.
  expect((text.match(/!/g) ?? []).length, who).toBeLessThanOrEqual(2);
  // Holiday weeks' Indoor picks say to check the hours.
  if (/indoors/.test(scenario))
    expect(text.includes("Check holiday hours."), who).toBe(
      holidayHours(issueDate),
    );
  else expect(text, who).not.toContain("holiday hours");
}

describe("every real name, every kind of weekend", () => {
  const all = parks as { slug: string; name: string; city: string }[];
  it("every park in data/parks.json", () => {
    expect(all.length).toBeGreaterThan(100);
    let away = 0;
    const dropped: string[] = [];
    for (const p of all)
      for (const s of PARK_WEEKS)
        for (const weeks of [-2, -1, 0, 1, 2, 3]) {
          const w = weekendText(
            weekOf(
              s,
              weeks,
              {
                id: 1,
                name: p.name,
                city: p.city,
                slug: p.slug,
                features: ALL_FEATURES,
                status: "active",
              },
              null,
            ),
          );
          const who = `${p.name}, ${s.name}, week ${weeks}`;
          expect(w, who).not.toBeNull();
          wellFormed(w!.text, who, add(THU, 7 * weeks), s.name);
          expect(w!.plan.kind, who).toBe("park");
          honest(w!.text, s, w!.place.name);
          // Away from Bend, the town is said (unless the name says it).
          if (
            p.city.toLowerCase() !== HOME_TOWN.toLowerCase() &&
            !namesTown(w!.place.name, p.city)
          ) {
            away++;
            if (!w!.text.includes(` in ${p.city}`)) dropped.push(who);
          }
          // The picture marks no day only when the text names none: either
          // day, or the hedge on a weekend with no good day.
          expect(w!.either, who).toBe(
            /either day|whole weekend|Saturday or Sunday|Not much park weather/.test(
              w!.text,
            ),
          );
        }
    // Only the last-resort forms for the very longest names drop it.
    expect(away).toBeGreaterThan(0);
    expect(dropped.length / away, dropped.slice(0, 5).join("\n")).toBeLessThan(
      0.02,
    );
    // Thousands of texts: about 6 s on CI (the 5 s default failed main).
  }, 30_000);
  it("every catalog venue, as an Indoor pick", () => {
    for (const v of CATALOG.venues)
      for (const s of INDOOR_WEEKS)
        for (const weeks of [-2, -1, 0, 1, 2, 3]) {
          const w = weekendText(
            weekOf(s, weeks, null, { name: v.short_name, city: v.town }),
          );
          const who = `${v.short_name}, ${s.name}, week ${weeks}`;
          expect(w, who).not.toBeNull();
          wellFormed(w!.text, who, add(THU, 7 * weeks), s.name);
          expect(w!.plan.kind, who).toBe("indoor");
          expect(w!.text, who).toContain(` ${v.short_name}`);
          honest(w!.text, s, w!.place.name);
        }
  });
  it("uses Friday's forecast, quietly, for every park", () => {
    for (const p of all) {
      const base = weekOf(
        PARK_WEEKS[0],
        0,
        {
          id: 1,
          name: p.name,
          city: p.city,
          slug: p.slug,
          features: ALL_FEATURES,
          status: "active",
        },
        null,
      );
      // Friday: Saturday turns to a rain and snow mix, disruptive.
      const w = weekendText({
        ...base,
        fresh: {
          days: [
            { date: SAT, word: "Rain and snow", high: -10 },
            { date: SUN, word: "Partly sunny", high: 105 },
          ],
          tiers: { [SAT]: "disruptive", [SUN]: "fine" },
          hazards: { [SAT]: ["snow"] },
        },
      });
      const who = `${p.name}, Friday update`;
      expect(w, who).not.toBeNull();
      wellFormed(w!.text, who, THU, "Friday update");
      expect(w!.update, who).not.toBeNull();
      expect(w!.plan, who).toEqual({ kind: "park", date: SUN });
      expect(w!.either, who).toBe(false);
    }
  });
  it("with the longest event the writer could pick, every name still fits", () => {
    const LONG =
      "Central Oregon Family Gingerbread Village Open House and Cookie Party";
    const events = (town: string, thu: string): TextEvent[] =>
      [2, 3].map((n) => ({
        name: LONG,
        day: add(thu, n),
        time: "10 am to 4:30 pm",
        town,
        free: true,
        indoor: true,
      }));
    const check = (w: ReturnType<typeof weekendText>, who: string) => {
      expect(w, who).not.toBeNull();
      const t = w!.text;
      const has = t.includes(LONG);
      expect(septets(t), `${who}: ${t}`).toBeLessThanOrEqual(
        has ? EVENT_AIM : AIM_CHARS,
      );
      expect(septets(t), `${who}: ${t}`).toBeLessThanOrEqual(MAX_CHARS);
      expect(t, who).not.toMatch(/stop|opt out|opt-out/i);
      expect(textProblems(t), who).toBeNull();
      // One event line at most.
      expect(t.split(LONG).length - 1, who).toBeLessThanOrEqual(1);
      return has;
    };
    let named = 0;
    for (const p of all)
      for (const s of PARK_WEEKS)
        for (const weeks of [-2, 0]) {
          const base = weekOf(
            s,
            weeks,
            {
              id: 1,
              name: p.name,
              city: p.city,
              slug: p.slug,
              features: ALL_FEATURES,
              status: "active",
            },
            null,
          );
          const w = weekendText({
            ...base,
            events: events(p.city, base.issueDate),
          });
          const who = `${p.name}, ${s.name}, week ${weeks}, event`;
          const has = check(w, who);
          honest(w!.text.split(LONG).join("<event>"), s, w!.place.name);
          // Never on snow play.
          if (s.name === "snow play") expect(has, who).toBe(false);
          // A park with features keeps at least its first one beside an event.
          if (has && !/no good day/.test(s.name))
            expect(w!.text, who).toMatch(/It's got /);
          if (has) named++;
        }
    for (const v of CATALOG.venues)
      for (const s of INDOOR_WEEKS)
        for (const weeks of [-2, 0]) {
          const base = weekOf(s, weeks, null, {
            name: v.short_name,
            city: v.town,
          });
          const w = weekendText({
            ...base,
            events: events("Redmond", base.issueDate),
          });
          const who = `${v.short_name}, ${s.name}, week ${weeks}, event`;
          if (check(w, who)) named++;
        }
    // The event does make it into texts, not just never.
    expect(named).toBeGreaterThan(0);
  });
  it("an Indoor pick that can't fit falls back to the park", () => {
    const base = weekOf(
      INDOOR_WEEKS[0],
      0,
      {
        id: 1,
        name: "Pine Park",
        city: "Bend",
        slug: "pine",
        features: [],
        status: "active",
      },
      { name: "X".repeat(260), city: "Bend" },
    );
    const w = weekendText(base)!;
    expect(w.plan).toEqual({ kind: "park", date: SAT });
    expect(w.text).toContain("Pine Park");
    expect(w.text).not.toContain("XXX");
  });
  it("drops a parenthetical from a name", () => {
    const w = weekendText({
      issueDate: THU,
      days: undefined,
      tiers: null,
      park: {
        id: 1,
        name: "The Circuit (Bend)",
        city: "Bend",
        slug: "c",
        features: [],
        status: "active",
      },
      indoor: null,
    })!;
    expect(w.text).toContain("The Circuit");
    expect(w.text).not.toContain("in Bend");
    expect(w.text).not.toContain("(");
  });
});
