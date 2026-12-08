import { describe, expect, it } from "vitest";
import { type Curatable, curate, grade, inSpanish, priceOf } from "./curate";

const e = (o: Partial<Curatable> & { title: string }): Curatable => ({
  venue: "The Pavilion",
  town: "Bend",
  kind: "one_off",
  day: "2026-12-12",
  at: "2026-12-1210:00",
  ...o,
});

describe("inSpanish", () => {
  it("finds the programs held in Spanish (titles from December 2026)", () => {
    for (const t of [
      "Club de LEGO en Español",
      "MakerSpace en Español",
      "Cuentacuentos en español",
      "Cuentitos familiares",
      "Modela y pinta tu gatito en español",
      "Makerspace (Spanish)",
      "Spanish Story Time",
    ])
      expect(inSpanish(t), t).toBe(true);
  });

  it("leaves English and bilingual programs alone", () => {
    for (const t of [
      "Family Story Time",
      "Bilingual Story Time (Spanish and English)",
      "Tumalo Creek Holiday Lights Paddle Parade",
      "Hydro Dipping Ornaments and Cards Playshop",
      "Day of the Dead Family Night",
      "La Pine Winter Fest",
      "Fiesta de Navidad Toy Drive",
    ])
      expect(inSpanish(t), t).toBe(false);
  });
});

describe("grade", () => {
  it("holidays, shows and annual dates are good; library regulars never are", () => {
    expect(
      grade(
        e({
          title: "Broadway in Bend",
          venue: "Tower Theatre",
          kind: "annual",
        }),
      ),
    ).toMatchObject({ special: true, good: true, score: 5 });
    expect(
      grade(
        e({
          title: "Winter Nights",
          venue: "High Desert Museum",
          kind: "series",
        }),
      ),
    ).toMatchObject({ special: true, regular: false, good: true });
    expect(
      grade(
        e({
          title: "Family Story Time",
          venue: "Central Library",
          kind: "series",
        }),
      ),
    ).toMatchObject({ library: true, regular: true, good: false, score: -4 });
    expect(
      grade(e({ title: "Art with Sarah", venue: "TEAL", kind: "series" })),
    ).toMatchObject({ regular: true, good: false });
    // The organizer counts too: a library program held in a park.
    expect(
      grade(
        e({
          title: "Nature Walk",
          venue: "Shevlin Park",
          organizer: "Deschutes Public Library",
        }),
      ).library,
    ).toBe(true);
    expect(grade(e({ title: "Holiday Show", demoted: true })).good).toBe(false);
  });

  it("the town's ring: Bend, next door, farther", () => {
    expect(grade(e({ title: "x", town: "Bend" })).area).toBe("bend");
    expect(grade(e({ title: "x", town: "Redmond" })).area).toBe("nearby");
    expect(grade(e({ title: "x", town: "Prineville" })).area).toBe("farther");
  });
});

describe("curate", () => {
  const pick = (items: Curatable[], max = 8, target = 6, min = 4) =>
    curate(items, (x) => x, { max, target, min }).picks.map((x) => x.title);

  it("one per program and at most 2 at a venue", () => {
    const got = pick([
      e({ title: "Holiday Show: Act 1", venue: "Tower Theatre" }),
      e({ title: "Holiday Show: Act 2", venue: "Tower Theatre" }),
      e({ title: "Nutcracker", venue: "Tower Theatre" }),
      e({ title: "Scrooge", venue: "Tower Theatre" }),
      e({ title: "Lights Parade", venue: "Drake Park" }),
      e({ title: "Winter Fair", venue: "The Pavilion" }),
    ]);
    expect(got.filter((t) => t.startsWith("Holiday Show"))).toHaveLength(1);
    expect(got).toHaveLength(4);
  });

  it("gives up the caps, then English, only to reach the minimum", () => {
    const lib = (title: string) =>
      e({ title, venue: "Central Library", kind: "series" });
    const got = pick([
      lib("Family Story Time"),
      lib("Baby Story Time"),
      lib("Crafternoon"),
      e({ title: "Club de LEGO en Español", venue: "Redmond Library" }),
    ]);
    expect(got).toHaveLength(4);
    expect(got.at(-1)).toBe("Club de LEGO en Español");
  });

  it("says why each one is out", () => {
    const r = curate(
      [
        e({ title: "Lights Parade" }),
        e({ title: "Tree Lighting", town: "Sisters" }),
        e({ title: "Cuentitos familiares", venue: "Madras Library" }),
        e({
          title: "Family Story Time",
          venue: "Central Library",
          kind: "series",
        }),
      ],
      (x) => x,
      { max: 8, target: 1, min: 1 },
    );
    expect(r.picks.map((x) => x.title)).toEqual(["Lights Parade"]);
    expect(r.left.map((x) => x.why)).toEqual([
      "Sisters (Bend first: 1 from Bend, 1 in all)",
      "in Spanish (English first)",
      "a library weekly regular (grade -4)",
    ]);
  });
});

describe("a parent's list, not a ticket office", () => {
  it("marks up known free; marks down pricey, late and paid classes", () => {
    const base = { title: "Lights Parade", kind: "annual" as const };
    const plain = grade(e(base)).score;
    expect(grade(e({ ...base, price: { free: true, min: null } })).score).toBe(
      plain + 1,
    );
    expect(grade(e({ ...base, price: { free: false, min: 52.5 } })).score).toBe(
      plain - 2,
    );
    // Monday 7 pm is a school night; Saturday 7 pm only a little late.
    expect(
      grade(e({ ...base, day: "2026-12-14", at: "2026-12-1419:00" })).score,
    ).toBe(plain - 3);
    expect(
      grade(e({ ...base, day: "2026-12-12", at: "2026-12-1219:00" })).score,
    ).toBe(plain - 1);
    expect(
      grade(
        e({
          title: "Hydro Dipping Ornaments Playshop",
          price: { free: false, min: 50 },
        }),
      ).good,
    ).toBe(false);
  });

  it("reads prices from the stored cost", () => {
    expect(priceOf(null)).toBeNull();
    expect(priceOf({ free: true, prices: [] })).toEqual({
      free: true,
      min: null,
    });
    expect(
      priceOf({ free: false, prices: [{ amount: 52.5 }, { amount: 91.5 }] }),
    ).toEqual({ free: false, min: 52.5 });
  });

  it("one Santa visit, one stage show and one bar venue a list; 2 from a host", () => {
    const got = curate(
      [
        e({
          title: "SantaLand",
          venue: "Old Mill District",
          organizer: "Old Mill",
        }),
        e({ title: "Pictures with Santa", venue: "On Tap" }),
        e({ title: "Broadway in Bend", venue: "Tower Theatre" }),
        e({
          title: "Big Bend Christmas Show",
          venue: "Cascades Theatrical Company",
        }),
        e({ title: "Kid's Movie Night", venue: "Ballers & Brews" }),
        e({ title: "Holiday Market", venue: "Bevel Brewing Lot" }),
        e({ title: "Carolers", venue: "The Plaza", organizer: "Old Mill" }),
        e({
          title: "Paddle Parade",
          venue: "The Creek",
          organizer: "Old Mill",
        }),
      ],
      (x) => x,
      { max: 8, target: 6, min: 4 },
    );
    const titles = got.picks.map((x) => x.title);
    expect(titles.filter((t) => /santa/i.test(t))).toHaveLength(1);
    expect(
      titles.filter((t) => /broadway|christmas show/i.test(t)),
    ).toHaveLength(1);
    expect(titles.filter((t) => /movie|market/i.test(t))).toHaveLength(1);
    expect(
      got.picks.filter((x) => x.organizer === "Old Mill").length,
    ).toBeLessThanOrEqual(2);
    expect(got.left.map((x) => x.why)).toContain("one Santa visit a list");
  });
});

describe("the review's edge cases", () => {
  it("a season doesn't make a library series an event; a venue's name says nothing", () => {
    for (const title of ["Winter Story Time", "Holiday Storytime"])
      expect(
        grade(e({ title, venue: "Central Library", kind: "series" })),
      ).toMatchObject({ regular: true, good: false });
    expect(
      grade(
        e({
          title: "Menorah Lighting",
          venue: "Central Library",
          kind: "series",
        }),
      ).regular,
    ).toBe(false);
    expect(
      grade(
        e({ title: "Kids Yoga", venue: "Market of Choice", kind: "series" }),
      ).special,
    ).toBe(false);
    expect(
      grade(
        e({ title: "Kids Yoga", venue: "Snow Creek Studio", kind: "series" }),
      ).special,
    ).toBe(false);
    expect(grade(e({ title: "Show and Tell" })).special).toBe(false);
    expect(
      grade(e({ title: "Kids Day", venue: "High Desert Museum" })).special,
    ).toBe(true);
  });

  it("Spanish: names everyone uses aren't, more titles and the summary are", () => {
    expect(inSpanish("Día de los Muertos Celebration")).toBe(false);
    expect(inSpanish("Taller de arte")).toBe(true);
    expect(inSpanish("Club de lectura")).toBe(true);
    expect(inSpanish("Bebés y libros")).toBe(true);
    expect(inSpanish("Story Time", "Stories and songs en español.")).toBe(true);
    expect(
      inSpanish("Story Time", "Bilingual stories, en español and English."),
    ).toBe(false);
  });

  it("one venue under two spellings is one venue", () => {
    const got = curate(
      [
        e({ title: "Holiday Fair", venue: "Downtown Bend Library" }),
        e({ title: "Lights Parade", venue: "Bend Downtown Library" }),
      ],
      (x) => x,
      { max: 8, target: 6, min: 1, venueCap: 1 },
    );
    expect(got.picks).toHaveLength(1);
  });
});
