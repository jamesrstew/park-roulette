import { describe, expect, it } from "vitest";
import type { ForecastDay } from "./news/issue";
import type { Hazard, Tier } from "./news/tiers";
import { isGsm7, septets } from "./texts";
import {
  AIM_CHARS,
  beforeWindow,
  betterDay,
  composeText,
  confirmWindowOpen,
  dateCode,
  dateFromCode,
  EVENT_AIM,
  greetingFor,
  HOME_TOWN,
  holidayHello,
  holidayHours,
  dryRunText,
  fitWords,
  guardrailTrips,
  type Hazards,
  issueLink,
  highs,
  MAX_CHARS,
  namesTown,
  parkCode,
  parkIdFromCode,
  SITE,
  type TextDay,
  type TextEvent,
  textTime,
  textDays,
  textProblems,
  tierFlipped,
  US_ZONES,
  weatherWords,
  weekIndex,
  weekendText,
  type WeekInput,
  windowMissed,
  windowOpen,
  zonesFor,
} from "./weekend-pick";

const park = (over: Partial<NonNullable<WeekInput["park"]>> = {}) => ({
  id: 1234,
  name: "Wildflower Park",
  city: "Bend",
  slug: "wildflower-park-bend",
  features: ["toddler_area", "fenced", "swings"],
  status: "active",
  ...over,
});

/** The card's three days: Friday to Sunday after the issue's Thursday. */
function card(
  thursday: string,
  sat: [string, ForecastDay["icon"], number, number?],
  sun: [string, ForecastDay["icon"], number, number?],
): ForecastDay[] {
  const d = (n: number) => {
    const t = new Date(`${thursday}T12:00:00Z`);
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  };
  return [
    {
      date: d(1),
      label: "Friday",
      condition: "Sunny",
      icon: "sun",
      high: 50,
      low: 30,
      precip: 0,
    },
    {
      date: d(2),
      label: "Saturday",
      condition: sat[0],
      icon: sat[1],
      high: sat[2],
      low: 20,
      precip: sat[3] ?? 0,
    },
    {
      date: d(3),
      label: "Sunday",
      condition: sun[0],
      icon: sun[1],
      high: sun[2],
      low: 20,
      precip: sun[3] ?? 0,
    },
  ];
}

/**
 * What every Weekend Pick must be, whatever its words: the brand first,
 * the STOP line, our short link last, GSM-7, at most 300 (240 aimed for),
 * no dashes for punctuation, no "Update:".
 */
/** The only sign-offs: a kind's own (indoor, no good day, snow). */
const BYES = ["Stay cozy.", "Boots and mittens!"];
/** The issue date a text's short link names. */
const issueOf = (t: string) => dateFromCode(t.split("/").pop()!)!;
/** Does the text open with its week's greeting? */
const greets = (t: string) =>
  t.startsWith(`Park Roulette: ${greetingFor(issueOf(t))} `);
/** The words after the greeting, up to the first period: the opener. */
const opener = (t: string) =>
  t.slice(`Park Roulette: ${greetingFor(issueOf(t))} `.length).split(".")[0];
const signsOff = (t: string) => BYES.some((b) => t.includes(` ${b} https://`));

/**
 * What every Weekend Pick must be, whatever its words: the brand and a
 * greeting first, our short link last, GSM-7, at most 300 (240 aimed
 * for), no opt-out line (only a number's first pick gets one, in the
 * sender), no generic sign-off, no SaaS frame ("The forecast says", "Our
 * pick:"), no dashes, no "Update:", two "!" at most.
 */
function wellFormed(t: string, link: string, aim = true) {
  expect(dateFromCode(link.split("/").pop()!), link).toBeTruthy();
  expect(t.startsWith("Park Roulette: "), t).toBe(true);
  expect(greets(t), t).toBe(true);
  expect(t.endsWith(` ${link}`), t).toBe(true);
  expect(isGsm7(t), t).toBe(true);
  expect(septets(t), t).toBeLessThanOrEqual(MAX_CHARS);
  if (aim) expect(septets(t), t).toBeLessThanOrEqual(AIM_CHARS);
  expect(t, t).not.toMatch(/--|\u2014|\u2013/);
  expect(t, t).not.toContain("Update");
  expect(t, t).not.toContain("  ");
  // Bend is home base: never "in Bend".
  expect(t, t).not.toMatch(/ in Bend\b/i);
  // No opt-out wording in any Friday text (the welcome text has it).
  expect(t, t).not.toMatch(/stop|opt out|opt-out/i);
  expect(t, t).not.toMatch(/The forecast says|Our pick:|\(/);
  expect(t, t).not.toMatch(/Have fun out there|Enjoy!|Have a great one/);
  expect(bangs(t), t).toBeLessThanOrEqual(2);
  expect(textProblems(t), t).toBeNull();
}

const add = (date: string, n: number) => {
  const t = new Date(`${date}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/** The "!" count. */
const bangs = (t: string) => (t.match(/!/g) ?? []).length;

describe("the Weekend Pick text (voice samples)", () => {
  it("1. snow Saturday: names the better day, the park and the town", () => {
    const w = weekendText({
      issueDate: "2026-12-10",
      days: card(
        "2026-12-10",
        ["Snow", "snow", 29, 80],
        ["Mostly sunny", "sun", 36],
      ),
      tiers: { "2026-12-12": "disruptive", "2026-12-13": "plan_around" },
      park: park({
        name: "Pine Nursery Park",
        slug: "pine-nursery-park-bend",
        // Restrooms are left out in December (many close for the winter).
        features: ["restrooms"],
      }),
      indoor: { name: "High Desert Museum", city: "Bend" },
    })!;
    wellFormed(w.text, "https://parkroulette.quest/w/5lju");
    expect(w.plan).toEqual({ kind: "park", date: "2026-12-13" });
    expect(w.text).toContain("Sunday");
    expect(w.text).toContain("Pine Nursery Park");
    expect(w.text).not.toMatch(/restrooms/i);
    expect(w.text).not.toContain("High Desert Museum");
    expect(w.update).toBeNull();
  });
  it("2. sunny both days: Saturday on a tie, the park's features", () => {
    const w = weekendText({
      issueDate: "2026-12-03",
      days: card(
        "2026-12-03",
        ["Sunny", "sun", 47],
        ["Mostly sunny", "sun", 49],
      ),
      tiers: { "2026-12-05": "fine", "2026-12-06": "fine" },
      park: park(),
      indoor: null,
    })!;
    wellFormed(w.text, "https://parkroulette.quest/w/5ljn");
    expect(w.plan).toEqual({ kind: "park", date: "2026-12-05" });
    expect(w.text).toContain("Wildflower Park");
    // Highs said the way a friend would: "in the high 40s".
    expect(w.text).toContain("in the high 40s");
    expect(w.text).toMatch(/either day/);
    expect(w.either).toBe(true);
    // The fenced toddler area goes last, with why it matters.
    expect(w.text).toContain(
      "It's got swings and a fenced toddler area, handy if you've got a runner.",
    );
    expect(bangs(w.text)).toBeLessThanOrEqual(1);
  });
  it("3. smoky both days: the Indoor pick, no park features", () => {
    const w = weekendText({
      issueDate: "2027-09-09",
      days: card("2027-09-09", ["Smoky", "smoke", 81], ["Smoky", "smoke", 84]),
      tiers: { "2027-09-11": "disruptive", "2027-09-12": "disruptive" },
      park: park(),
      indoor: { name: "High Desert Museum", city: "Bend" },
    })!;
    wellFormed(w.text, "https://parkroulette.quest/w/5t19");
    expect(w.plan).toEqual({ kind: "indoor" });
    expect(w.text).toContain("High Desert Museum");
    expect(w.text).not.toContain("Wildflower");
    expect(w.text).not.toMatch(/toddler|swings|smok/i);
    // A greeting, and the indoor kind's own sign-off.
    expect(w.text).toContain("Stay cozy.");
    expect(bangs(w.text)).toBe(1);
  });
  it("4. no park and no Indoor pick: no text", () => {
    const base = {
      issueDate: "2026-12-03",
      days: card("2026-12-03", ["Sunny", "sun", 47], ["Sunny", "sun", 49]),
      tiers: null,
      indoor: null,
    };
    expect(weekendText({ ...base, park: null })).toBeNull();
    expect(
      weekendText({ ...base, park: park({ status: "closed" }) }),
    ).toBeNull();
  });
});

describe("the text's parts", () => {
  it("says the weather long, or short when it has to", () => {
    const days = textDays(
      card(
        "2026-12-10",
        ["Rain and snow", "mixed", 33, 60],
        ["Partly sunny", "partly", 41],
      ),
      "2026-12-10",
    );
    expect(weatherWords(days)).toBe(
      "Rain and snow Sat, 33. Partly sunny Sun, 41",
    );
    expect(weatherWords(days, true)).toBe(
      "Sat rain and snow 33, Sun partly sunny 41",
    );
    // A missing day is left out; no days, no weather.
    const one = card("2026-12-10", ["Snow", "snow", 29], ["Sunny", "sun", 36]);
    one[2] = { ...one[2], missing: true, high: null };
    expect(weatherWords(textDays(one, "2026-12-10"))).toBe("Snow Sat, 29");
    expect(weatherWords([])).toBeNull();
  });
  it("shortens as names grow: features first, then the temperatures, then the last resort; else nothing", () => {
    const days = textDays(
      card(
        "2026-12-10",
        ["Rain and snow", "mixed", 33, 60],
        ["Partly sunny", "partly", 41],
      ),
      "2026-12-10",
    );
    const link = issueLink("2026-12-10");
    const fit = ["swings", "slides", "a sandbox"];
    const at = (name: string) =>
      composeText({
        issueDate: "2026-12-10",
        days,
        tiers: { "2026-12-12": "disruptive" },
        plan: { kind: "park", date: "2026-12-13", name, city: "La Pine", fit },
        link,
      });
    const has = (t: string) => fit.filter((w) => t.includes(w)).length;
    const a = at("Big")!;
    wellFormed(a, link);
    expect(a).toContain("Big in La Pine");
    expect(a).toContain("41");
    expect(has(a)).toBe(3);
    // Longer names never get more features than the shortest, and the
    // features kept are always the first ones, in order.
    for (const n of [20, 40, 60, 80]) {
      const t = at("A".repeat(n))!;
      wellFormed(t, link);
      expect(has(t)).toBeLessThanOrEqual(has(a));
      for (const w of fit.slice(0, has(t))) expect(t).toContain(w);
    }
    // A very long name: no temperatures, still the plan.
    const c = at("A".repeat(100))!;
    wellFormed(c, link);
    expect(c).not.toMatch(/\b(33|41)\b/);
    expect(c).toContain("Sunday");
    // The last resort may run past 240, never past 300.
    const d = at("A".repeat(180))!;
    wellFormed(d, link, false);
    expect(septets(d)).toBeGreaterThan(AIM_CHARS);
    expect(d).toContain("A".repeat(180));
    expect(d).toContain("Sunday");
    expect(at("A".repeat(240))).toBeNull();
  });
  it("rotates openers by week, the same words for the same issue", () => {
    const say = (issueDate: string) => {
      const sat = new Date(`${issueDate}T12:00:00Z`);
      sat.setUTCDate(sat.getUTCDate() + 2);
      const s = sat.toISOString().slice(0, 10);
      sat.setUTCDate(sat.getUTCDate() + 1);
      const u = sat.toISOString().slice(0, 10);
      return composeText({
        issueDate,
        days: [
          { date: s, word: "Sunny", high: 47 },
          { date: u, word: "Sunny", high: 49 },
        ],
        tiers: {},
        plan: {
          kind: "park",
          date: s,
          name: "Wildflower Park",
          city: "Bend",
          fit: [],
        },
        link: issueLink(issueDate),
      })!;
    };
    const weeks = ["2026-11-26", "2026-12-03", "2026-12-10", "2026-12-17"];
    const texts = weeks.map(say);
    for (const [i, t] of texts.entries()) wellFormed(t, issueLink(weeks[i]));
    // The words before the park differ from one week to the next...
    const opener = (t: string) => t.slice(0, t.indexOf("Wildflower"));
    for (let i = 1; i < weeks.length; i++)
      expect(opener(texts[i])).not.toBe(opener(texts[i - 1]));
    // The opener follows the week alone: every day of the same week
    // (Thursday's issue, Friday's resend) is the same week.
    expect(weekIndex("2026-12-10") - weekIndex("2026-12-03")).toBe(1);
    for (const d of ["2026-12-04", "2026-12-05", "2026-12-06"])
      expect(weekIndex(d)).toBe(weekIndex("2026-12-03"));
  });
  it("drops the town when the park's name already says it", () => {
    const t = composeText({
      issueDate: "2026-11-26",
      days: [
        { date: "2026-11-28", word: "Fog", high: 51 },
        { date: "2026-11-29", word: "Rain", high: 51 },
      ],
      tiers: { "2026-11-29": "disruptive" },
      plan: {
        kind: "park",
        date: "2026-11-28",
        name: "Sisters Community Park",
        city: "Sisters",
        fit: fitWords(["restrooms", "picnic", "sports_courts", "parking"], 11),
      },
      link: issueLink("2026-11-26"),
    })!;
    wellFormed(t, issueLink("2026-11-26"));
    expect(t).toMatch(/Sisters Community Park[ .]/);
    expect(t).not.toContain("Sisters Community Park in Sisters");
    expect(t).toContain("Saturday");
    // A town not in the name stays.
    const bend = composeText({
      issueDate: "2026-11-26",
      days: [],
      tiers: {},
      plan: {
        kind: "park",
        date: "2026-11-28",
        name: "Wildflower Park",
        city: "Bend",
        fit: [],
      },
      link: issueLink("2026-11-26"),
    })!;
    // Bend is home base: no town at all.
    expect(bend).toContain("Wildflower Park");
    // Any other town stays, unless the name already says it.
    for (const town of ["La Pine", "Redmond", "Sisters", "Madras"]) {
      const t = composeText({
        issueDate: "2026-11-26",
        days: [],
        tiers: {},
        plan: {
          kind: "park",
          date: "2026-11-28",
          name: "Wildflower Park",
          city: town,
          fit: [],
        },
        link: issueLink("2026-11-26"),
      })!;
      expect(t, t).toContain(`Wildflower Park in ${town}`);
    }
  });
  it("uses two exclamation points at most (the greeting and a kind's own sign-off), and no dashes", () => {
    const texts: string[] = [];
    for (const issueDate of ["2026-11-26", "2026-12-03", "2026-12-10"]) {
      const d = (n: number) => {
        const t = new Date(`${issueDate}T12:00:00Z`);
        t.setUTCDate(t.getUTCDate() + n);
        return t.toISOString().slice(0, 10);
      };
      const [sat, sun] = [d(2), d(3)];
      const link = issueLink(issueDate);
      const p = (date: string) =>
        ({
          kind: "park",
          date,
          name: "Wildflower Park",
          city: "Bend",
          fit: ["a fenced toddler area"],
        }) as const;
      const kinds = {
        good: composeText({
          issueDate,
          days: [
            { date: sat, word: "Sunny", high: 47 },
            { date: sun, word: "Cloudy", high: 44 },
          ],
          tiers: {},
          plan: p(sat),
          link,
        })!,
        oneDay: composeText({
          issueDate,
          days: [
            { date: sat, word: "Rain", high: 40 },
            { date: sun, word: "Sunny", high: 44 },
          ],
          tiers: { [sat]: "disruptive" },
          plan: p(sun),
          link,
        })!,
        snow: composeText({
          issueDate,
          days: [
            { date: sat, word: "Snow", high: 29 },
            { date: sun, word: "Sunny", high: 36 },
          ],
          tiers: {},
          plan: p(sun),
          link,
        })!,
        indoor: composeText({
          issueDate,
          days: [
            { date: sat, word: "Rain", high: 40 },
            { date: sun, word: "Snow", high: 31 },
          ],
          tiers: { [sat]: "disruptive", [sun]: "disruptive" },
          plan: {
            kind: "indoor",
            name: "Juniper Swim & Fitness Center",
            city: "Bend",
          },
          link,
        })!,
      };
      for (const t of Object.values(kinds)) {
        expect(bangs(t), t).toBeLessThanOrEqual(2);
        wellFormed(t, link);
        texts.push(t);
      }
    }
    expect(texts).toHaveLength(12);
  });
  it("picks the better day by tier, Saturday on a tie", () => {
    expect(betterDay("2026-12-12", {})).toBe("2026-12-12");
    expect(betterDay("2026-12-12", { "2026-12-12": "plan_around" })).toBe(
      "2026-12-13",
    );
    expect(
      betterDay("2026-12-12", {
        "2026-12-12": "disruptive",
        "2026-12-13": "disruptive",
      }),
    ).toBe("2026-12-12");
  });
  it("uses Friday's forecast quietly (no 'Update:') when it flips a day into or out of disruptive", () => {
    const days = ["2026-12-12", "2026-12-13"];
    expect(
      tierFlipped(
        { "2026-12-12": "fine" },
        { "2026-12-12": "plan_around" },
        days,
      ),
    ).toBe(false);
    expect(
      tierFlipped(
        { "2026-12-12": "fine" },
        { "2026-12-12": "disruptive" },
        days,
      ),
    ).toBe(true);
    expect(
      tierFlipped(
        { "2026-12-13": "disruptive" },
        { "2026-12-13": "fine" },
        days,
      ),
    ).toBe(true);
    // Missing data never decides.
    expect(tierFlipped({ "2026-12-12": "fine" }, {}, days)).toBe(false);
    expect(tierFlipped(null, { "2026-12-12": "disruptive" }, days)).toBe(false);
    const w = weekendText({
      issueDate: "2026-12-10",
      days: card("2026-12-10", ["Sunny", "sun", 40], ["Sunny", "sun", 41]),
      tiers: { "2026-12-12": "fine", "2026-12-13": "fine" },
      park: park({ features: [] }),
      indoor: null,
      fresh: {
        days: [
          { date: "2026-12-12", word: "Snow", high: 29 },
          { date: "2026-12-13", word: "Sunny", high: 36 },
        ],
        tiers: { "2026-12-12": "disruptive", "2026-12-13": "fine" },
      },
    })!;
    wellFormed(w.text, "https://parkroulette.quest/w/5lju");
    // Friday's forecast decides: Sunday, with Friday's numbers.
    expect(w.plan).toEqual({ kind: "park", date: "2026-12-13" });
    expect(w.text).toContain("36");
    expect(w.text).not.toContain("40");
    // The page's "Friday update" line, and the days the picture draws.
    expect(w.update).toBe("Snow Sat, 29. Sunny Sun, 36");
    expect(w.days.map((d) => [d.word, d.high])).toEqual([
      ["Snow", 29],
      ["Sunny", 36],
    ]);
  });
  it("never opens the Indoor pick on rough tiers (an issue with no stored tiers)", () => {
    const w = weekendText({
      issueDate: "2026-12-10",
      days: card(
        "2026-12-10",
        ["Snow", "snow", 29, 90],
        ["Rain", "rain", 36, 90],
      ),
      tiers: null,
      park: park({ features: [] }),
      indoor: { name: "High Desert Museum", city: "Bend" },
    })!;
    // Rough tiers make both days bad, but never open the Indoor pick:
    // the park, with no promise of a good day.
    expect(w.plan).toEqual({ kind: "park", date: "2026-12-12" });
    expect(w.text).toContain("Wildflower Park");
    expect(w.text).toMatch(/Not much park weather/);
    expect(w.text).not.toContain("High Desert Museum");
    // A hedge, not a pick: the card marks no day.
    expect(w.either).toBe(true);
  });
  it("says the park's features in a sentence, by season", () => {
    const all = (m: number) =>
      fitWords(
        [
          "toddler_area",
          "fenced",
          "swings",
          "slides",
          "great_slides",
          "splash_pad",
          "shade",
          "restrooms",
          "sports_courts",
        ],
        m,
      );
    for (let m = 1; m <= 12; m++) {
      const words = all(m);
      // Sentence words: lowercase, no duplicates.
      for (const w of words) expect(w, w).toBe(w.toLowerCase());
      expect(new Set(words).size).toBe(words.length);
      // Restrooms April to October; a splash pad and shade May to September.
      expect(words.includes("restrooms"), `${m}`).toBe(m >= 4 && m <= 10);
      expect(
        words.some((w) => /splash pad/.test(w)),
        `${m}`,
      ).toBe(m >= 5 && m <= 9);
      expect(words.includes("shade"), `${m}`).toBe(m >= 5 && m <= 9);
      // Great slides already says slides.
      expect(words.filter((w) => /slides/.test(w))).toEqual(["great slides"]);
      expect(words.some((w) => /fenced toddler area/.test(w))).toBe(true);
    }
    // Only grown-up things (courts, tables, shade, restrooms, a trail):
    // nothing to say to a kid, so nothing at all.
    expect(
      fitWords(["sports_courts", "picnic", "shade", "restrooms", "trail"], 7),
    ).toEqual([]);
    // Kid things come first.
    const mixed = fitWords(["restrooms", "trail", "swings"], 7);
    expect(mixed[0]).toBe("swings");
    // "Fenced" means the toddler area; alone it says nothing.
    expect(fitWords(["fenced"], 12)).toEqual([]);
    expect(fitWords(["toddler_area"], 12).join()).toMatch(/toddler area/);
    expect(fitWords(["toddler_area"], 12).join()).not.toMatch(/fenced/);
  });
  it("maps curly quotes and dashes in names to ASCII", () => {
    const w = weekendText({
      issueDate: "2026-12-03",
      days: undefined,
      tiers: null,
      park: park({ name: "Kids’ Corner – North", features: ["swings"] }),
      indoor: null,
    })!;
    // No forecast at all still reads cleanly.
    wellFormed(w.text, "https://parkroulette.quest/w/5ljn");
    expect(w.text).toContain("Kids' Corner - North");
    expect(isGsm7(w.text)).toBe(true);
    expect(textProblems(w.text)).toBeNull();
  });
});

describe("the reviewer's cases: only reasons the data backs", () => {
  const W = "2026-12-10";
  const S = "2026-12-12";
  const U = "2026-12-13";
  const link = issueLink(W);
  const at = (date: string, name = "Wildflower Park", city = "Bend") => ({
    kind: "park" as const,
    date,
    name,
    city,
    fit: ["swings"],
  });
  const say = (
    days: TextDay[],
    tiers: Partial<Record<string, Tier>>,
    hazards: Hazards,
    plan: Parameters<typeof composeText>[0]["plan"],
  ) => {
    const t = composeText({ issueDate: W, days, tiers, hazards, plan, link })!;
    wellFormed(t, link);
    return t;
  };
  const day = (date: string, word: string, high: number): TextDay => ({
    date,
    word,
    high,
  });

  it("a cold Saturday says its high, not 'sun', and isn't 'the dry day'", () => {
    const t = say(
      [day(S, "Sunny", 12), day(U, "Sunny", 30)],
      { [S]: "disruptive" },
      { [S]: ["cold"] },
      at(U),
    );
    expect(t).toContain("Saturday only gets to 12");
    expect(t).toContain("Sunday");
    expect(t).not.toMatch(/dry|with sun|after sun/);
    expect(t).toMatch(/wait for Sunday/);
  });
  it("a hot weekend indoors says both highs", () => {
    const t = say(
      [day(S, "Sunny", 98), day(U, "Sunny", 99)],
      { [S]: "disruptive", [U]: "disruptive" },
      { [S]: ["heat"], [U]: ["heat"] },
      { kind: "indoor", name: "Juniper Swim & Fitness Center", city: "Bend" },
    );
    expect(t).toContain("Highs of 98 and 99, so we'd stay cool inside");
    expect(t).toContain("Juniper Swim & Fitness Center");
    expect(t).not.toMatch(/sun/i);
  });
  it("a windy day says strong wind, and the other day is the better one", () => {
    const t = say(
      [day(S, "Windy", 50), day(U, "Sunny", 52)],
      { [S]: "disruptive" },
      { [S]: ["wind"] },
      at(U),
    );
    expect(t).toContain("Saturday looks windy");
    expect(t).toMatch(/wait for Sunday/);
    expect(t).not.toMatch(/dry/);
    expect(t).not.toMatch(/dry day/);
  });
  it("smoke gives no reason at all (no AQI words in the text's data)", () => {
    for (const word of ["Smoky", "Sunny"]) {
      const t = say(
        [day(S, word, 80), day(U, "Sunny", 82)],
        { [S]: "disruptive" },
        { [S]: ["smoke"] },
        at(U),
      );
      expect(t, t).not.toMatch(/smok|haze|air|Saturday/i);
      expect(t).toMatch(/Sunday looks like the better day/);
    }
  });
  it("both days bad and no venue: no promise, just a window", () => {
    const t = say(
      [day(S, "Rain", 40), day(U, "Snow", 31)],
      { [S]: "disruptive", [U]: "disruptive" },
      { [S]: ["rain"], [U]: ["snow"] },
      at(S),
    );
    expect(t).toContain(
      "Not much park weather this weekend. If you catch a window, we'd try Wildflower Park.",
    );
    expect(t).not.toMatch(/either|best|dry day|It has/);
  });
  it("sun and a rainy (not disruptive) day: the sunny day, never 'either day'", () => {
    const input: WeekInput = {
      issueDate: W,
      days: card(W, ["Sunny", "sun", 50], ["Rain", "rain", 48, 50]),
      tiers: { [S]: "fine", [U]: "plan_around" },
      park: park(),
      indoor: null,
    };
    const w = weekendText(input)!;
    wellFormed(w.text, link);
    expect(w.either).toBe(false);
    expect(w.plan).toEqual({ kind: "park", date: S });
    expect(w.text).not.toMatch(/either day|Two good park days|whole weekend/);
    expect(w.text).toMatch(/Saturday/);
    expect(w.text).not.toMatch(/Sunday/);
  });
  it("showers both days: a pick for a day, never 'either day'", () => {
    const t = say(
      [day(S, "Showers", 50), day(U, "Showers", 48)],
      { [S]: "plan_around", [U]: "plan_around" },
      {},
      at(S),
    );
    expect(t).not.toMatch(/either day|Two good park days|whole weekend/);
    // No better day to name: a so-so weekend, a day to try.
    expect(t).toContain("A so-so weekend for weather");
    expect(t).toContain("on Saturday");
    expect(t).not.toMatch(/better|looks best/);
  });
  it("a rain and snow mix reads 'with', and is never snow play", () => {
    // Not disruptive: a park weekend with a better day.
    const fine = say(
      [day(S, "Rain and snow", 36), day(U, "Sunny", 40)],
      { [S]: "plan_around" },
      {},
      at(U),
    );
    // The mix is the worse day: Sunday, never snow play.
    expect(fine).toMatch(/Sunday/);
    expect(fine).not.toMatch(/36 and rain|snow play|snow-play|Boots|mittens/);
    // Disruptive: the other day is the dry one, after the mix.
    const bad = say(
      [day(S, "Rain and snow", 36), day(U, "Sunny", 40)],
      { [S]: "disruptive" },
      { [S]: ["snow"] },
      at(U),
    );
    expect(bad).toMatch(/rain and snow/);
    expect(bad).toMatch(/Sunday/);
    expect(bad).not.toMatch(/snow play|snow-play|Boots|mittens/);
    // On the day to go, a mix reads "with": "33 with icy rain".
    for (const word of ["Rain and snow", "Icy rain", "Sleet"]) {
      const t = say(
        [day(S, word, 33), day(U, "Rain", 40)],
        { [S]: "fine", [U]: "plan_around" },
        {},
        at(S),
      );
      expect(t, t).toContain(`33 with ${word.toLowerCase()}`);
      expect(t, t).not.toMatch(/snow play|snow-play/);
    }
  });
  it("the town is a whole word, and Bend is home base: never 'in Bend'", () => {
    expect(namesTown("Riverbend Park", "Bend")).toBe(false);
    expect(namesTown("Sisters Community Park", "Sisters")).toBe(true);
    expect(namesTown("La Pine Community Park", "La Pine")).toBe(true);
    expect(namesTown("Redmond's Sam Johnson Park", "Redmond")).toBe(true);
    const t = say(
      [day(S, "Sunny", 50), day(U, "Sunny", 52)],
      {},
      {},
      at(S, "Riverbend Park"),
    );
    expect(t).toContain("Riverbend Park");
    expect(HOME_TOWN).toBe("Bend");
    // Any case of Bend counts as home.
    const lower = say(
      [day(S, "Sunny", 50), day(U, "Sunny", 52)],
      {},
      {},
      at(S, "Big Park", "bend"),
    );
    expect(lower).not.toMatch(/ in bend/i);
  });
});

describe("a friend's text: the frame, the highs, the features, the nudge", () => {
  const sunny = (
    issueDate: string,
    fit: string[],
    name = "Wildflower Park",
  ) => {
    const sat = add(issueDate, 2);
    return composeText({
      issueDate,
      days: [
        { date: sat, word: "Sunny", high: 47 },
        { date: add(issueDate, 3), word: "Sunny", high: 49 },
      ],
      tiers: {},
      plan: { kind: "park", date: sat, name, city: "Bend", fit },
      link: issueLink(issueDate),
    })!;
  };
  const weeks = Array.from({ length: 12 }, (_, i) => add("2026-11-26", 7 * i));
  it("always opens with the week's greeting, and never adds a generic sign-off", () => {
    for (const w of weeks) {
      const t = sunny(w, []);
      wellFormed(t, issueLink(w));
      expect(t.startsWith(`Park Roulette: ${greetingFor(w)} `), t).toBe(true);
      expect(signsOff(t), t).toBe(false);
    }
  });
  it("kinds with their own sign-off still greet: two '!' at most, and the first pick's reminder replaces the sign-off", () => {
    for (const w of weeks) {
      const [sat, sun] = [add(w, 2), add(w, 3)];
      const link = issueLink(w);
      const indoor = composeText({
        issueDate: w,
        days: [
          { date: sat, word: "Rain", high: 40 },
          { date: sun, word: "Rain", high: 41 },
        ],
        tiers: { [sat]: "disruptive", [sun]: "disruptive" },
        hazards: { [sat]: ["rain"], [sun]: ["rain"] },
        plan: {
          kind: "indoor",
          name: "Juniper Swim & Fitness Center",
          city: "Bend",
        },
        link,
      })!;
      const snow = composeText({
        issueDate: w,
        days: [
          { date: sat, word: "Snow", high: 29 },
          { date: sun, word: "Sunny", high: 36 },
        ],
        tiers: {},
        plan: {
          kind: "park",
          date: sun,
          name: "Wildflower Park",
          city: "Bend",
          fit: [],
        },
        link,
      })!;
      for (const t of [indoor, snow]) {
        wellFormed(t, link);
        expect(greets(t), t).toBe(true);
        expect(bangs(t), t).toBeLessThanOrEqual(2);
      }
      expect(snow).toMatch(/snow/i);
      // The snow lead itself ends in a period, not a third "!".
      expect(snow).toMatch(/snow-play weather\.|means snow play\./);
      // Their own sign-off.
      expect(indoor).toContain("Stay cozy.");
      expect(bangs(indoor), indoor).toBe(1);
      expect(bangs(snow), snow).toBe(2);
      expect(snow).toContain("Boots and mittens!");
    }
  });
  it("says highs the way a friend would", () => {
    expect(highs(47, 49)).toBe("in the high 40s");
    expect(highs(41, 42)).toBe("in the low 40s");
    expect(highs(44, 45)).toBe("in the mid 40s");
    expect(highs(70)).toBe("in the low 70s");
    expect(highs(76)).toBe("in the mid 70s");
    expect(highs(77)).toBe("in the high 70s");
    // Across a decade, or single digits: "around".
    expect(highs(48, 52)).toBe("around 50");
    expect(highs(39, 41)).toBe("around 40");
    expect(highs(5, 8)).toBe("around 7");
    expect(highs(-10, -4)).toMatch(/^around -?\d+$/);
  });
  it("keeps features in order and drops them from the end, never skipping one for a shorter one", () => {
    const fit = [
      "a fenced toddler area",
      "baby swings",
      "great slides",
      "a zipline",
      "a sandbox",
    ];
    for (let n = 1; n <= 160; n += 7) {
      const t = sunny("2026-12-10", fit, "P".repeat(n));
      wellFormed(t, issueLink("2026-12-10"), false);
      const got = /It's got (.*?)\./.exec(t)?.[1] ?? "";
      const kept = fit.filter((f) => got.includes(f));
      // A prefix of the list, in order.
      expect(kept, t).toEqual(fit.slice(0, kept.length));
      if (kept.length)
        expect(got.indexOf(kept.at(-1)!), t).toBeGreaterThanOrEqual(
          got.indexOf(kept[0]),
        );
    }
  });
  it("adds one honest nudge at most, and only what the data backs", () => {
    const w = "2026-12-10";
    const [sat, sun] = [add(w, 2), add(w, 3)];
    const say = (high: number, fit: string[]) =>
      composeText({
        issueDate: w,
        days: [
          { date: sat, word: "Sunny", high },
          { date: sun, word: "Sunny", high: high + 2 },
        ],
        tiers: {},
        plan: { kind: "park", date: sat, name: "Big", city: "Bend", fit },
        link: issueLink(w),
      })!;
    const NUDGES = [
      "Go after lunch, when it's warmest.",
      "handy if you've got a runner.",
      "Bring a ball for the courts.",
    ];
    const count = (t: string) => NUDGES.filter((n) => t.includes(n)).length;
    expect(say(30, [])).toContain("Go after lunch, when it's warmest.");
    expect(say(33, [])).not.toContain("after lunch");
    expect(say(50, ["a fenced toddler area"])).toContain(
      "It's got a fenced toddler area, handy if you've got a runner.",
    );
    // Fenced goes last in the list, the reason riding along.
    expect(say(50, ["a fenced toddler area", "swings", "slides"])).toContain(
      "It's got swings, slides, and a fenced toddler area, handy if you've got a runner.",
    );
    expect(say(50, ["sports courts"])).toContain(
      "Bring a ball for the courts.",
    );
    expect(say(50, ["swings"])).not.toMatch(/runner|ball|after lunch/);
    // Several apply: one at most (the cold one first), and it goes
    // before any feature when the text runs long.
    const both = say(30, ["a fenced toddler area"]);
    expect(count(both), both).toBeLessThanOrEqual(1);
    expect(both).not.toContain("runner");
    expect(
      count(say(30, ["a fenced toddler area", "sports courts"])),
    ).toBeLessThanOrEqual(1);
    // Never a nudge about a feature the text didn't name.
    for (const t of [say(50, []), say(50, ["swings", "slides"])])
      expect(t).not.toMatch(/runner|ball/);
  });
});

describe("greetings: holidays, the season, and a rotation", () => {
  // Three years of Thursdays.
  const thursdays = Array.from({ length: 157 }, (_, i) =>
    add("2026-01-01", 7 * i),
  );
  it("knows the holidays by the Friday the text goes out", () => {
    const table: [string, string | RegExp | null][] = [
      // Thanksgiving 2026 is November 26: the issue's Friday after it.
      ["2026-11-26", "Hope you had a great Thanksgiving!"],
      ["2027-11-25", "Hope you had a great Thanksgiving!"],
      ["2026-11-19", null],
      // Memorial Day 2027 is May 31: Friday, May 28, a plain hello.
      ["2027-05-27", "Happy Friday, Central Oregon!"],
      ["2027-05-20", null],
      // Labor Day 2027 is September 6: Friday, September 3.
      ["2027-09-02", "Happy Labor Day!"],
      ["2027-09-09", null],
      // December, by the Friday.
      ["2026-12-03", "Happy December!"], // the 4th
      ["2027-12-02", "Happy December!"], // the 3rd
      ["2026-12-10", "Ho ho ho!"], // the 11th
      ["2027-12-09", "Ho ho ho!"], // the 10th
      ["2026-12-17", null], // the 18th: the rotation
      ["2027-12-16", null], // the 17th
      ["2025-12-18", null], // the 19th: the rotation (one "Happy holidays!" a year)
      ["2027-12-23", "Merry Christmas!"], // the 24th
      ["2026-12-24", "Merry Christmas!"], // the 25th
      ["2025-12-25", "Happy holidays!"], // the 26th
      ["2024-12-26", "Happy New Year!"], // the 27th
      ["2026-12-31", "Happy New Year!"], // January 1
      ["2026-01-01", "Happy New Year!"], // January 2
      ["2025-01-02", null], // January 3
      // A Friday-to-Sunday with the day in it.
      ["2027-02-11", "Happy Valentine's Day!"], // Sunday the 14th
      ["2026-02-12", "Happy Valentine's Day!"], // Saturday the 14th
      ["2027-02-18", null],
      ["2028-03-16", "Happy St. Patrick's Day!"], // Friday the 17th
      ["2026-03-19", "First Friday of spring!"], // Friday the 20th
      ["2027-03-25", "First Friday of spring!"], // Friday the 26th
      ["2027-07-01", "Happy Fourth of July!"], // Friday the 2nd
      ["2027-09-23", "First Friday of fall!"], // Friday the 24th
      ["2027-10-28", "Happy Halloween!"], // Friday the 29th
      // Plain weeks.
      ["2027-04-15", null],
      ["2027-06-10", null],
      ["2027-08-12", null],
    ];
    for (const [thu, want] of table) {
      const got = holidayHello(thu);
      if (want instanceof RegExp) expect(got, thu).toMatch(want);
      else expect(got, thu).toBe(want);
      if (got) expect(greetingFor(thu), thu).toBe(got);
    }
    // Retired lines stay retired.
    for (const t of thursdays)
      expect(greetingFor(t), t).not.toMatch(/'Tis the season|Memorial/);
  });
  it("rotates plain weeks through friendly lines, one of them the season's", () => {
    const SEASON: Record<string, number[]> = {
      "Hello from the high desert!": [12, 1, 2],
      "Spring Friday, finally!": [3, 4, 5],
      "Summer Friday!": [6, 7, 8],
      "Hello, fall!": [9, 10, 11],
    };
    const plain = thursdays.filter((t) => !holidayHello(t));
    const lines = new Set(plain.map(greetingFor));
    // Six everyday lines, plus the season's line in each season.
    for (const t of plain) {
      const g = greetingFor(t);
      if (g in SEASON)
        expect(SEASON[g], `${t}: ${g}`).toContain(
          Number(add(t, 1).slice(5, 7)),
        );
    }
    const seasonal = [...lines].filter((g) => g in SEASON);
    expect(new Set(seasonal)).toEqual(new Set(Object.keys(SEASON)));
    expect(lines.size - seasonal.length).toBe(6);
  });
  it("says the Fourth before it and after it, and holiday hours only on its own weekend", () => {
    // [issue Thursday, the Friday's greeting, holiday hours]
    const table: [string, string | null, boolean][] = [
      ["2026-06-25", null, false], // Friday 6/26: the 4th is 8 days out
      ["2026-07-02", "Happy Fourth of July!", true], // Fri 7/3, the 4th Sat
      ["2026-07-09", null, false], // Fri 7/10: 6 days after
      ["2027-07-01", "Happy Fourth of July!", true], // Fri 7/2, the 4th Sun
      ["2027-07-08", null, false],
      ["2028-06-29", "Happy Fourth of July!", false], // Fri 6/30, the 4th Tue
      ["2028-07-06", "Hope you had a great Fourth!", false], // Fri 7/7
      ["2029-06-28", "Happy Fourth of July!", false], // Fri 6/29, the 4th Wed
      ["2029-07-05", "Hope you had a great Fourth!", false], // Fri 7/6
      ["2030-06-27", "Happy Fourth of July!", false], // Fri 6/28, the 4th Thu
      ["2030-07-04", "Hope you had a great Fourth!", false], // Fri 7/5
      ["2031-07-03", "Happy Fourth of July!", true], // Fri 7/4 itself
      ["2033-06-30", "Happy Fourth of July!", true], // Fri 7/1, the 4th Mon
    ];
    for (const [thu, hello, hours] of table) {
      expect(holidayHello(thu), thu).toBe(hello);
      expect(holidayHours(thu), thu).toBe(hours);
      if (hello) expect(greetingFor(thu), thu).toBe(hello);
    }
  });
  it("says check holiday hours on holiday weeks' Indoor picks", () => {
    const table: [string, boolean][] = [
      ["2026-11-26", true], // Thanksgiving Friday
      ["2026-11-19", false],
      ["2025-12-18", true], // Friday the 19th
      ["2026-12-17", false], // Friday the 18th
      ["2026-12-31", true], // January 1
      ["2026-01-01", true], // January 2
      ["2025-01-02", false], // January 3
      ["2027-05-27", true], // Memorial Day weekend
      ["2027-09-02", true], // Labor Day weekend
      ["2027-07-01", true], // the Fourth
      ["2027-07-08", false],
      ["2027-04-15", false],
    ];
    for (const [thu, want] of table) expect(holidayHours(thu), thu).toBe(want);
    for (const w of thursdays) {
      const [sat, sun] = [add(w, 2), add(w, 3)];
      const link = issueLink(w);
      const t = composeText({
        issueDate: w,
        days: [
          { date: sat, word: "Rain", high: 40 },
          { date: sun, word: "Rain", high: 41 },
        ],
        tiers: { [sat]: "disruptive", [sun]: "disruptive" },
        hazards: { [sat]: ["rain"], [sun]: ["rain"] },
        plan: {
          kind: "indoor",
          name: "Juniper Swim & Fitness Center",
          city: "Bend",
        },
        link,
      })!;
      wellFormed(t, link);
      expect(t.includes("Check holiday hours."), t).toBe(holidayHours(w));
      if (holidayHours(w)) {
        // Right before the sign-off.
        expect(t, t).toMatch(/Check holiday hours\.( Stay cozy\.)? https:/);
      }
    }
  });
  it("greets like a friend on a Friday afternoon: no 'weekend' or 'morning', always a '!'", () => {
    for (const t of thursdays) {
      const g = greetingFor(t);
      expect(g, t).not.toMatch(/weekend|morning/i);
      expect(g.endsWith("!"), t).toBe(true);
      expect(isGsm7(g), t).toBe(true);
      expect(g, t).not.toMatch(/--|\u2014/);
    }
  });
  it("never repeats both the greeting and the opener in back-to-back weeks, for any kind", () => {
    const kinds = (w: string) => {
      const [sat, sun] = [add(w, 2), add(w, 3)];
      const link = issueLink(w);
      const p = (date: string) =>
        ({
          kind: "park",
          date,
          name: "Wildflower Park",
          city: "Bend",
          fit: [],
        }) as const;
      const c = (
        days: TextDay[],
        tiers: Partial<Record<string, Tier>>,
        hazards: Hazards,
        plan: Parameters<typeof composeText>[0]["plan"],
      ) => composeText({ issueDate: w, days, tiers, hazards, plan, link })!;
      return {
        twoGood: c(
          [
            { date: sat, word: "Sunny", high: 47 },
            { date: sun, word: "Sunny", high: 49 },
          ],
          {},
          {},
          p(sat),
        ),
        oneGood: c(
          [
            { date: sat, word: "Sunny", high: 47 },
            { date: sun, word: "Rain", high: 44 },
          ],
          { [sun]: "disruptive" },
          { [sun]: ["rain"] },
          p(sat),
        ),
        soSo: c(
          [
            { date: sat, word: "Cloudy", high: 40 },
            { date: sun, word: "Cloudy", high: 42 },
          ],
          { [sat]: "plan_around", [sun]: "plan_around" },
          {},
          p(sat),
        ),
        snow: c(
          [
            { date: sat, word: "Snow", high: 29 },
            { date: sun, word: "Sunny", high: 36 },
          ],
          {},
          {},
          p(sun),
        ),
        indoor: c(
          [
            { date: sat, word: "Rain", high: 40 },
            { date: sun, word: "Rain", high: 41 },
          ],
          { [sat]: "disruptive", [sun]: "disruptive" },
          { [sat]: ["rain"], [sun]: ["rain"] },
          {
            kind: "indoor",
            name: "Juniper Swim & Fitness Center",
            city: "Bend",
          },
        ),
        noGood: c(
          [
            { date: sat, word: "Rain", high: 40 },
            { date: sun, word: "Rain", high: 41 },
          ],
          { [sat]: "disruptive", [sun]: "disruptive" },
          { [sat]: ["rain"], [sun]: ["rain"] },
          p(sat),
        ),
      };
    };
    const repeats: string[] = [];
    let prev: ReturnType<typeof kinds> | null = null;
    for (const w of thursdays) {
      const now = kinds(w);
      for (const [k, t] of Object.entries(now)) {
        wellFormed(t, issueLink(w));
        const before = prev?.[k as keyof typeof now];
        if (
          before &&
          greetingFor(issueOf(before)) === greetingFor(w) &&
          opener(before) === opener(t)
        )
          repeats.push(`${k} ${w}: ${t}`);
      }
      prev = now;
    }
    expect(repeats).toEqual([]);
  });
});

describe("an Indoor pick with a long name keeps its reason, without day names", () => {
  const W = "2027-04-15";
  const [S, U] = [add(W, 2), add(W, 3)];
  const at = (
    n: number,
    words: [string, string],
    highs: [number, number],
    hz: [Hazard, Hazard],
  ) =>
    composeText({
      issueDate: W,
      days: [
        { date: S, word: words[0], high: highs[0] },
        { date: U, word: words[1], high: highs[1] },
      ],
      tiers: { [S]: "disruptive", [U]: "disruptive" },
      hazards: { [S]: [hz[0]], [U]: [hz[1]] },
      plan: { kind: "indoor", name: "V".repeat(n), city: "Bend" },
      link: issueLink(W),
    })!;
  it("rain, a mix, heat and smoke each say why (or don't, for smoke)", () => {
    const cases = [
      [
        ["Rain", "Rain"],
        [45, 46],
        ["rain", "rain"],
        /Rain both days, so we're heading inside\./,
      ],
      [
        ["Rain", "Snow"],
        [45, 30],
        ["rain", "snow"],
        /Rain and snow this weekend, so we're heading inside\./,
      ],
      [
        ["Sunny", "Sunny"],
        [98, 99],
        ["heat", "heat"],
        /Highs of 98 and 99, so we're heading inside\./,
      ],
      [
        ["Sunny", "Sunny"],
        [5, 8],
        ["cold", "cold"],
        /Highs of 5 and 8, so we're heading inside\./,
      ],
      [
        ["Smoky", "Smoky"],
        [80, 82],
        ["smoke", "smoke"],
        /An indoor weekend for us\./,
      ],
    ] as const;
    for (const [words, highs, hz, want] of cases) {
      // The longest name that still gets the short form, somewhere in 80-130.
      const texts = Array.from({ length: 51 }, (_, i) =>
        at(
          80 + i,
          [...words] as [string, string],
          [...highs] as [number, number],
          [...hz] as [Hazard, Hazard],
        ),
      );
      const bare = texts.filter((t) => / gets our vote\./.test(t));
      expect(bare.length, `${hz}`).toBeGreaterThan(0);
      for (const t of bare) {
        expect(t, t).toMatch(want);
        expect(t, t).not.toMatch(/Saturday|Sunday/);
        wellFormed(t, issueLink(W));
      }
      for (const t of texts) wellFormed(t, issueLink(W), false);
    }
  });
});

describe("events: one honest extra idea at most", () => {
  const W = "2027-04-15"; // a plain week, no holiday hours
  const [S, U] = [add(W, 2), add(W, 3)];
  const link = issueLink(W);
  const ev = (o: Partial<TextEvent> = {}): TextEvent => ({
    name: "Story Time at the Library",
    day: S,
    time: "10:30 am",
    town: "Bend",
    free: false,
    indoor: true,
    ...o,
  });
  const park = (date: string, city = "Bend") =>
    ({
      kind: "park",
      date,
      name: "Wildflower Park",
      city,
      // No features, so the event has room (features come first).
      fit: [] as string[],
    }) as const;
  const compose = (
    days: TextDay[],
    tiers: Partial<Record<string, Tier>>,
    plan: Parameters<typeof composeText>[0]["plan"],
    events: TextEvent[],
    hazards: Hazards = {},
    issueDate = W,
  ) =>
    composeText({
      issueDate,
      days,
      tiers,
      hazards,
      plan,
      link: issueLink(issueDate),
      events,
    })!;
  const nice = [
    { date: S, word: "Sunny", high: 60 },
    { date: U, word: "Rain", high: 52 },
  ];
  const niceTiers = { [U]: "disruptive" } as const;
  const rainy = [
    { date: S, word: "Rain", high: 45 },
    { date: U, word: "Rain", high: 46 },
  ];
  const rainyTiers = { [S]: "disruptive", [U]: "disruptive" } as const;
  const rainHz = { [S]: ["rain"], [U]: ["rain"] } as Hazards;
  const indoor = {
    kind: "indoor",
    name: "Juniper Swim & Fitness Center",
    city: "Bend",
  } as const;
  /** How many of these events the text names. */
  const named = (t: string, es: TextEvent[]) =>
    es.filter((e) => t.includes(e.name)).length;
  /** Shape checks for any text with an event (up to 265). */
  const ok = (t: string, l = link) => {
    wellFormed(t, l, false);
    expect(septets(t), t).toBeLessThanOrEqual(EVENT_AIM);
    expect(septets(t), t).toBeLessThanOrEqual(MAX_CHARS);
    // Only our one link, whatever the event said.
    expect(t.match(/https?:|www\./g)?.length, t).toBe(1);
  };

  it("an Indoor pick names the first indoor event, and only one", () => {
    const es = [
      ev({ name: "Snowshoe Walk", indoor: false }),
      ev({ name: "Puppet Show", town: "Redmond" }),
      ev({ name: "Lego Club" }),
    ];
    const t = compose(rainy, rainyTiers, indoor, es, rainHz);
    ok(t);
    expect(named(t, es), t).toBe(1);
    expect(t).toContain(
      "Or there's Puppet Show in Redmond, Saturday at 10:30 am.",
    );
    // An outdoor event is never the indoor plan B.
    const out = compose(rainy, rainyTiers, indoor, [es[0]], rainHz);
    wellFormed(out, link);
    expect(out).not.toContain("Snowshoe Walk");
    // The pick's own town isn't repeated.
    const here = compose(rainy, rainyTiers, indoor, [ev()], rainHz);
    ok(here);
    expect(here).toContain(
      "Or there's Story Time at the Library, Saturday at 10:30 am.",
    );
    // No events: no line.
    const none = compose(rainy, rainyTiers, indoor, [], rainHz);
    wellFormed(none, link);
    expect(none).not.toMatch(/Or there's/);
  });
  it("on a holiday week, holiday hours come before the event", () => {
    const thu = "2026-11-26"; // Thanksgiving
    const [s, u] = [add(thu, 2), add(thu, 3)];
    const t = compose(
      [
        { date: s, word: "Rain", high: 45 },
        { date: u, word: "Rain", high: 46 },
      ],
      { [s]: "disruptive", [u]: "disruptive" },
      indoor,
      [ev({ day: s, name: "Lego Club" })],
      { [s]: ["rain"], [u]: ["rain"] },
      thu,
    );
    ok(t, issueLink(thu));
    expect(t.indexOf("Check holiday hours."), t).toBeGreaterThan(0);
    expect(t.indexOf("Check holiday hours."), t).toBeLessThan(
      t.indexOf("Lego Club"),
    );
  });
  it("a park week names an event only in the park's town, on the day we'd go", () => {
    const same = compose(nice, niceTiers, park(S), [ev()]);
    ok(same);
    expect(same).toContain(
      "Also on Saturday, there's Story Time at the Library at 10:30 am.",
    );
    // Away from home base, the event says its town.
    const redmond = compose(nice, niceTiers, park(S, "Redmond"), [
      ev({ town: "Redmond" }),
    ]);
    ok(redmond);
    expect(redmond).toContain("Wildflower Park in Redmond");
    expect(redmond).toContain(
      "Also in Redmond on Saturday, there's Story Time at the Library",
    );
    // Outdoor events count on park weeks.
    expect(
      named(compose(nice, niceTiers, park(S), [ev({ indoor: false })]), [ev()]),
    ).toBe(1);
    // Another town, or the other day: nothing.
    for (const e of [ev({ town: "Redmond" }), ev({ day: U })]) {
      const t = compose(nice, niceTiers, park(S), [e]);
      wellFormed(t, link);
      expect(named(t, [e]), t).toBe(0);
    }
    // Several in town that day: still one.
    const two = [ev({ name: "Lego Club" }), ev({ name: "Puppet Show" })];
    const t2 = compose(nice, niceTiers, park(S), two);
    ok(t2);
    expect(named(t2, two), t2).toBe(1);
  });
  it("a two-good-days week takes an in-town event on either day", () => {
    const both = [
      { date: S, word: "Sunny", high: 60 },
      { date: U, word: "Sunny", high: 62 },
    ];
    const e = ev({ day: U });
    const t = compose(both, {}, park(S), [e]);
    ok(t);
    expect(named(t, [e]), t).toBe(1);
    expect(t).toContain("on Sunday, there's");
    const away = ev({ day: U, town: "Sisters" });
    expect(named(compose(both, {}, park(S), [away]), [away])).toBe(0);
  });
  it("never on a snow-play week", () => {
    const snow = [
      { date: S, word: "Snow", high: 29 },
      { date: U, word: "Sunny", high: 36 },
    ];
    const es = [ev({ day: U }), ev({ name: "Lego Club", day: S })];
    const t = compose(snow, {}, park(U), es);
    wellFormed(t, link);
    expect(named(t, es), t).toBe(0);
  });
  it("says the start time or the hours, and that it's free only when it is", () => {
    const at = compose(nice, niceTiers, park(S), [ev()]);
    ok(at);
    expect(at).toMatch(/there's Story Time at the Library at 10:30 am\./);
    const open = compose(nice, niceTiers, park(S), [ev({ time: "10am-4pm" })]);
    ok(open);
    expect(open).toMatch(/there's Story Time at the Library, 10 am to 4 pm\./);
    const free = compose(nice, niceTiers, park(S), [ev({ free: true })]);
    ok(free);
    expect(free).toMatch(/at 10:30 am, and it's free\./);
    const paid = compose(nice, niceTiers, park(S), [ev()]);
    expect(paid).not.toMatch(/free/i);
    // A time we can't say cleanly is left out; the event still goes.
    const vague = compose(nice, niceTiers, park(S), [
      ev({ time: "Doors at 6, show at 7 pm" }),
    ]);
    ok(vague);
    expect(vague).toMatch(/there's Story Time at the Library\./);
    expect(vague).not.toMatch(/Doors|show at/);
  });
  it("normalizes times, and says nothing for a time it can't read", () => {
    for (const [given, want] of [
      ["Noon", "noon"],
      ["10:30 a.m.", "10:30 am"],
      ["7pm", "7 pm"],
      ["10am\u20134pm", "10 am to 4 pm"],
      ["10-11 am", "10 to 11 am"],
      ["1:30 PM", "1:30 pm"],
      ["10:00 AM", "10 am"],
      ["10:00 am to 4:00 pm", "10 am to 4 pm"],
      ["99 pm", ""],
      ["0 am", ""],
      ["13 pm", ""],
      ["10 to 11", ""],
      ["Starts at 10 am", ""],
      ["Doors at 6, show at 7 pm", ""],
      ["All day", ""],
      ["", ""],
    ] as const)
      expect(textTime(given), given).toBe(want);
  });
  it("drops events with anything a phone could make a link or a number out of", () => {
    for (const name of [
      "Story Time, info at bit.ly/x1",
      "Story Time at Bend.co",
      "Story Time @ the Library",
      "Call 541-555-0100 for Story Time",
      "Story Time (541) 555 0100",
      "Story Time 12345",
      "Story Time: text JOIN to 12345",
      "Story Time, Txt STOP to quit",
      "Story Time, reply YES",
    ]) {
      const e = ev({ name });
      const t = compose(nice, niceTiers, park(S), [e]);
      wellFormed(t, link);
      expect(t, t).not.toMatch(/there's/);
    }
    // A period inside a proper name is fine.
    const pat = ev({ name: "St. Patrick's Parade" });
    const t = compose(nice, niceTiers, park(S), [pat]);
    ok(t);
    expect(t).toContain("there's St. Patrick's Parade");
  });
  it("an Indoor pick's event skips a town it doesn't need", () => {
    const redmond = { ...indoor, name: "Redmond Rec Center", city: "Redmond" };
    // Event in Bend (home base): never "in Bend".
    const t = compose(
      rainy,
      rainyTiers,
      redmond,
      [ev({ name: "Lego Club" })],
      rainHz,
    );
    ok(t);
    expect(t).toContain("Or there's Lego Club, Saturday");
    // Event name already says the town: no double town.
    const sisters = compose(
      rainy,
      rainyTiers,
      indoor,
      [ev({ name: "Sisters Library Lego Club", town: "Sisters" })],
      rainHz,
    );
    ok(sisters);
    expect(sisters).toContain("Or there's Sisters Library Lego Club, Saturday");
    expect(sisters).not.toContain("in Sisters");
    // Another town the name doesn't say: named.
    const away = compose(
      rainy,
      rainyTiers,
      indoor,
      [ev({ name: "Lego Club", town: "Sisters" })],
      rainHz,
    );
    expect(away).toContain("Or there's Lego Club in Sisters, Saturday");
  });
  it("drops events whose words could carry a link or a keyword, and tidies names", () => {
    const bad = [
      ev({ name: "Visit www.fun.org for Story Time" }),
      ev({ name: "Story Time at fun.com" }),
      ev({ name: "Story Time https://x.y" }),
      ev({ name: "Story Time, text START to join" }),
      ev({ name: "Reply STOP for Story Time" }),
      ev({ name: "Story Time", town: "bend.gov" }),
      ev({ name: "Story Time", time: "10 am, see example.org" }),
      ev({ name: "Story Time \u{1F389}" }),
    ];
    for (const e of bad) {
      const t = compose(nice, niceTiers, park(S), [e]);
      wellFormed(t, link);
      expect(t, t).not.toMatch(/there's/);
    }
    const tidy = compose(nice, niceTiers, park(S), [
      ev({ name: "Winter Fest - Kids Day!" }),
    ]);
    ok(tidy);
    expect(tidy).toContain("there's Winter Fest, Kids Day at 10:30 am.");
  });
  it("never puts an event and a nudge in the same text", () => {
    const fenced = { ...park(S), fit: ["a fenced toddler area"] };
    const cold = [
      { date: S, word: "Sunny", high: 28 },
      { date: U, word: "Rain", high: 30 },
    ];
    for (const [days, plan] of [
      [nice, fenced],
      [cold, park(S)],
      [cold, fenced],
    ] as const) {
      const t = compose([...days], niceTiers, plan, [ev()]);
      wellFormed(t, link, false);
      const nudged =
        /handy if you've got a runner|after lunch|Bring a ball/.test(t);
      expect(nudged && t.includes(ev().name), t).toBe(false);
    }
  });
  it("keeps at least the park's first feature with an event, sheds the rest from the end, and stays within 265", () => {
    const fit = [
      "a fenced toddler area",
      "baby swings",
      "great slides",
      "a zipline",
    ];
    for (const name of [
      "Story Time at the Downtown Library",
      "Central Oregon Family Gingerbread Village Open House",
    ]) {
      const e = ev({ name, free: true });
      const t = compose(nice, niceTiers, { ...park(S), fit }, [e]);
      wellFormed(t, link, false);
      expect(septets(t), t).toBeLessThanOrEqual(
        t.includes(name) ? EVENT_AIM : AIM_CHARS,
      );
      const got = /It's got (.*?)\./.exec(t)?.[1] ?? "";
      const kept = fit.filter((f) => got.includes(f));
      expect(kept, t).toEqual(fit.slice(0, kept.length));
      expect(kept.length, t).toBeGreaterThanOrEqual(1);
    }
    // An event too long for any form: the park's text, within 240.
    const huge = ev({ name: "E".repeat(150) });
    const h = compose(nice, niceTiers, { ...park(S), fit }, [huge]);
    wellFormed(h, link);
    expect(h).not.toContain(huge.name);
  });
});

describe("short links", () => {
  it("codes the issue date as YYMMDD in base 36, always 4 characters", () => {
    expect(dateCode("2026-12-10")).toBe("5lju");
    expect(dateCode("2026-12-03")).toBe("5ljn");
    expect(dateCode("2027-09-09")).toBe("5t19");
    expect(dateCode("2010-01-01")).toHaveLength(4);
    expect(dateCode("2099-12-31")).toHaveLength(4);
    for (const d of ["2026-01-01", "2026-02-28", "2028-02-29", "2040-07-04"])
      expect(dateFromCode(dateCode(d))).toBe(d);
    for (const bad of ["", "5lj", "5ljuu", "5LJU", "zzzz", "1000", "../x"])
      expect(dateFromCode(bad), bad).toBeNull();
    for (const bad of ["", "2026-1-1", "26-12-10", "x2026-12-10", "1999-12-10"])
      expect(() => dateCode(bad), bad).toThrow();
    // Not a real day: February 30.
    expect(dateFromCode(Number("260230").toString(36))).toBeNull();
    expect(issueLink("2026-12-10")).toBe("https://parkroulette.quest/w/5lju");
  });
  it("keeps old park codes at 1 to 3 characters", () => {
    expect(parkCode(1234)).toBe("ya");
    expect(parkIdFromCode("ya")).toBe(1234);
    expect(parkIdFromCode("zzz")).toBe(46655);
    for (const bad of ["", "0", "00a", "YA", "5lju", "abcd", "a-b", "../x"])
      expect(parkIdFromCode(bad), bad).toBeNull();
  });
  it("checks the text: our issue link last, no STOP wording needed", () => {
    const ok = `Park Roulette: We'd try X on Saturday. ${SITE}/w/5lju`;
    expect(textProblems(ok)).toBeNull();
    // No week needs the reminder (only a number's first pick, in the sender).
    const first = `Park Roulette: We'd try X on Saturday. ${SITE}/w/5ljn`;
    expect(textProblems(first)).toBeNull();
    expect(
      textProblems(`Park Roulette: We'd try X. ${SITE}/w/5lju Enjoy!`),
    ).toMatch(/last/);
    // Old park links and long links no longer pass.
    expect(textProblems(`Park Roulette: X. ${SITE}/w/ya`)).toMatch(
      /short link/,
    );
    expect(textProblems(`Park Roulette: X. ${SITE}/parks/x`)).toMatch(
      /short link/,
    );
    // 300 characters, but "[" takes two septets: 301.
    const t = `Park Roulette: [ ${"x".repeat(249)} ${SITE}/w/5lju`;
    expect(t.length).toBe(300);
    expect(textProblems(t)).toBe("over 300 characters");
    expect(textProblems(t.replace("[", "x"))).toBeNull();
  });
  it("never says opt-out words; a place that's named 'Stop' keeps its name", () => {
    const t = composeText({
      issueDate: "2027-04-15",
      days: [],
      tiers: {},
      plan: {
        kind: "park",
        date: "2027-04-17",
        name: "Bus Stop Park",
        city: "Bend",
        fit: [],
      },
      link: issueLink("2027-04-15"),
    })!;
    expect(t).toContain("Bus Stop Park");
    expect(t).not.toMatch(/(reply|text) stop|opt out|opt-out|unsubscribe/i);
    expect(textProblems(t)).toBeNull();
  });
  it("marks a dry run only when the whole still fits", () => {
    const short = `Park Roulette: We'd try X on Saturday. ${SITE}/w/5lju`;
    expect(dryRunText(short)).toBe(`[Dry run] ${short}`);
    const long = `Park Roulette: ${"x".repeat(250)}. ${SITE}/w/5lju`;
    expect(dryRunText(long)).toBe(long);
  });
});

describe("when a number gets its text", () => {
  const OR = "+15415550123";
  const NY = "+12125550123";
  it("places Pacific area codes, and keeps unknown ones inside every US zone", () => {
    expect(zonesFor(OR)).toEqual(["America/Los_Angeles"]);
    expect(zonesFor(NY).length).toBeGreaterThan(1);
  });
  it("sends Fridays from 3:30 to 5 pm Pacific, in PST and PDT (M2)", () => {
    // Friday, December 4, 2026 (PST is UTC-8).
    expect(windowOpen(new Date("2026-12-04T23:00:00Z"))).toBe(false); // 3:00 pm
    expect(beforeWindow(new Date("2026-12-04T23:00:00Z"))).toBe(true);
    expect(windowOpen(new Date("2026-12-04T23:30:00Z"))).toBe(true); // 3:30 pm
    expect(windowOpen(new Date("2026-12-05T00:59:00Z"))).toBe(true); // 4:59 pm
    expect(windowOpen(new Date("2026-12-05T01:00:00Z"))).toBe(false); // 5 pm
    expect(windowMissed(new Date("2026-12-05T01:00:00Z"))).toBe(true);
    // Friday, June 4, 2027 (PDT is UTC-7).
    expect(windowOpen(new Date("2027-06-04T22:29:00Z"))).toBe(false); // 3:29 pm
    expect(windowOpen(new Date("2027-06-04T22:30:00Z"))).toBe(true); // 3:30 pm
    expect(windowOpen(new Date("2027-06-04T23:59:00Z"))).toBe(true); // 4:59 pm
    expect(windowMissed(new Date("2027-06-05T00:00:00Z"))).toBe(true); // 5 pm
    // Not Friday.
    expect(windowOpen(new Date("2026-12-03T23:30:00Z"))).toBe(false);
  });
  it("keeps the program window inside 8 am to 8 pm in every US zone, Hawaii included", () => {
    // The window's edges, both seasons: 3:30 pm and 4:59 pm Pacific.
    for (const t of [
      "2026-12-04T23:30:00Z",
      "2026-12-05T00:59:00Z",
      "2027-06-04T22:30:00Z",
      "2027-06-04T23:59:00Z",
    ])
      for (const zone of US_ZONES) {
        const h = Number(
          new Intl.DateTimeFormat("en-US", {
            timeZone: zone,
            hour: "numeric",
            hourCycle: "h23",
          }).format(new Date(t)),
        );
        expect(h >= 8 && h < 20, `${zone} at ${t}`).toBe(true);
      }
  });
  it("sends confirmations 8 am to 5 pm Pacific, and in the number's own morning (H3)", () => {
    // Thursday, December 3, 2026, PST.
    expect(confirmWindowOpen(OR, new Date("2026-12-03T15:59:00Z"))).toBe(false); // 7:59 am
    expect(confirmWindowOpen(OR, new Date("2026-12-03T16:00:00Z"))).toBe(true); // 8 am
    expect(confirmWindowOpen(OR, new Date("2026-12-04T00:59:00Z"))).toBe(true); // 4:59 pm
    expect(confirmWindowOpen(OR, new Date("2026-12-04T01:00:00Z"))).toBe(false); // 5 pm
    expect(confirmWindowOpen(OR, new Date("2026-12-03T11:17:00Z"))).toBe(false); // 3:17 am
    // A Hawaii number (808): 8 am Pacific is 6 am there.
    const HI = "+18085550123";
    expect(confirmWindowOpen(HI, new Date("2026-12-03T16:00:00Z"))).toBe(false);
    expect(confirmWindowOpen(HI, new Date("2026-12-03T18:17:00Z"))).toBe(true); // 8:17 am HST
    // PDT: 8 am Pacific is 5 am in Hawaii; 18:17 UTC is 8:17 am there.
    expect(confirmWindowOpen(HI, new Date("2027-06-03T15:00:00Z"))).toBe(false);
    expect(confirmWindowOpen(HI, new Date("2027-06-03T18:17:00Z"))).toBe(true);
    expect(confirmWindowOpen(OR, new Date("2027-06-03T15:00:00Z"))).toBe(true); // 8 am PDT
  });
  it("pauses only after two sends that EACH had at least 3 STOPs and over 1%", () => {
    expect(
      guardrailTrips([
        { sent: 100, stops: 3 },
        { sent: 200, stops: 3 },
      ]),
    ).toBe(true);
    // 3 STOPs but exactly 1%: not over.
    expect(
      guardrailTrips([
        { sent: 300, stops: 3 },
        { sent: 100, stops: 5 },
      ]),
    ).toBe(false);
    // Over 1%, but only 2 STOPs in one send (a small list).
    expect(
      guardrailTrips([
        { sent: 50, stops: 2 },
        { sent: 50, stops: 9 },
      ]),
    ).toBe(false);
    expect(guardrailTrips([{ sent: 100, stops: 9 }])).toBe(false);
  });
});

describe("the day to go, when the tiers tie", () => {
  const sat = "2026-12-05";
  const sun = "2026-12-06";
  const compose = (days: TextDay[], tiers: Partial<Record<string, Tier>>) =>
    composeText({
      issueDate: "2026-12-03",
      days,
      tiers,
      plan: {
        kind: "park",
        date: betterDay(sat, tiers, days),
        name: "Wildflower Park",
        city: "Bend",
        fit: [],
      },
      link: "https://parkroulette.quest/w/5ljn",
    })!;
  it("picks the dry day over a showery one at the same tier", () => {
    const days = [
      { date: sat, word: "Showers", high: 50 },
      { date: sun, word: "Sunny", high: 52 },
    ];
    expect(betterDay(sat, { [sat]: "fine", [sun]: "fine" }, days)).toBe(sun);
    const t = compose(days, { [sat]: "fine", [sun]: "fine" });
    expect(t).toMatch(/Sunday/);
    expect(t).not.toMatch(/Saturday looks best/);
  });
  it("never says 'looks best' when the days are no different", () => {
    const days = [
      { date: sat, word: "Cloudy", high: 40 },
      { date: sun, word: "Cloudy", high: 42 },
    ];
    const tiers = { [sat]: "plan_around", [sun]: "plan_around" } as const;
    const t = compose(days, tiers);
    expect(t).not.toMatch(/looks best/);
    expect(t).not.toMatch(/better/);
    expect(t).toMatch(/Wildflower Park on Saturday/);
  });
});

describe("snow play needs snow on the day you go", () => {
  it("snow only after the go-day is a better-day weekend, not snow play", () => {
    const t = composeText({
      issueDate: "2026-12-10",
      days: [
        { date: "2026-12-12", word: "Sunny", high: 40 },
        { date: "2026-12-13", word: "Flurries", high: 33 },
      ],
      tiers: { "2026-12-12": "fine", "2026-12-13": "fine" },
      plan: {
        kind: "park",
        date: "2026-12-12",
        name: "Wildflower Park",
        city: "Bend",
        fit: [],
      },
      link: "https://parkroulette.quest/w/5ljo",
    })!;
    expect(t).not.toMatch(/snow play|snow-play|mittens/i);
    expect(t).toMatch(/Saturday/);
  });
});

describe("the final review's cases", () => {
  const S = "2026-12-12";
  const U = "2026-12-13";
  const compose = (
    days: TextDay[],
    tiers: Partial<Record<string, Tier>>,
    hazards: Hazards,
    date: string,
  ) =>
    composeText({
      issueDate: "2026-12-10",
      days,
      tiers,
      hazards,
      plan: {
        kind: "park",
        date,
        name: "Wildflower Park",
        city: "Bend",
        fit: [],
      },
      link: "https://parkroulette.quest/w/5ljo",
    })!;
  it("never waits for a day that comes first", () => {
    for (const h of ["cold", "heat", "wind"] as const) {
      const t = compose(
        [
          { date: S, word: "Sunny", high: 40 },
          { date: U, word: "Sunny", high: h === "heat" ? 101 : 12 },
        ],
        { [U]: "disruptive" },
        { [U]: [h] },
        S,
      );
      expect(t, t).not.toMatch(/wait for Saturday/);
      expect(t, t).toMatch(/^Park Roulette: (\S+ )*Saturday/);
    }
  });
  it("never picks a day the forecast doesn't cover", () => {
    const days = [{ date: U, word: "Rain", high: 45 }];
    expect(betterDay(S, {}, days)).toBe(U);
  });
  it("never calls a day smoky or hazy", () => {
    for (const word of ["Smoky", "Hazy"]) {
      const t = compose(
        [
          { date: S, word, high: 80 },
          { date: U, word, high: 82 },
        ],
        { [S]: "plan_around", [U]: "fine" },
        {},
        U,
      );
      expect(t, t).not.toMatch(/smok|haz/i);
    }
  });
});

describe("the sign-up page's sample", () => {
  it("is exactly what the generator writes for that week", async () => {
    const { SAMPLE_TEXT } = await import("./texts");
    const t = composeText({
      issueDate: "2026-12-03",
      days: [
        { date: "2026-12-05", word: "Sunny", high: 47 },
        { date: "2026-12-06", word: "Sunny", high: 49 },
      ],
      tiers: {},
      plan: {
        kind: "park",
        date: "2026-12-05",
        name: "Wildflower Park",
        city: "Bend",
        fit: fitWords(["toddler_area", "fenced", "swings"], 12),
      },
      link: "https://parkroulette.quest/w/5ljn",
    })!;
    expect(t).toBe(SAMPLE_TEXT);
    expect(SAMPLE_TEXT).not.toMatch(/stop|opt out|in Bend/i);
  });
});
