import { describe, expect, it } from "vitest";
import { type Curatable, curate, grade, inSpanish } from "./curate";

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
      "Sisters (Bend first; Bend had enough)",
      "in Spanish (English first)",
      "a library weekly regular (grade -4)",
    ]);
  });
});
