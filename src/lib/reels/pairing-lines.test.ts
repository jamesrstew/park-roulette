import { describe, expect, it } from "vitest";
import {
  cleanLines,
  lineProblems,
  LINE_MAX,
  setProblems,
} from "./pairing-lines";

// Monday, December 14, 2026's places, as Google had them.
const LOT = {
  editorial:
    "Chill outdoor hub with food carts, lots of draft beer & covered seating, plus regular entertainment.",
  generative:
    "Vibrant food truck park featuring a craft taproom and covered, heated outdoor seating.",
  review:
    "People say this food cart court offers chicken and waffles, sushi, and burgers. They also highlight the spacious outdoor eating area with heated benches and covered seating.",
};
const MIDTOWN = {
  generative:
    "Lively food cart pod and tap house featuring a diverse range of food trucks.",
  review:
    "People say this food truck complex offers poke bowls, tacos, and burritos. They also highlight the shaded outdoor seating and quick service.",
};

describe("a pairing reel's place line (James, December 15, 2026)", () => {
  it("is a specific recommendation from Google's facts, in our voice", () => {
    expect(
      lineProblems("Get chicken and waffles, then a heated bench", LOT, 12),
    ).toEqual([]);
    expect(
      lineProblems("Order poke bowls and tacos to share", MIDTOWN, 12),
    ).toEqual([]);
  });

  it("refuses Google's generic words, our first person and drinks", () => {
    const why = (l: string) => lineProblems(l, LOT, 12).join("; ");
    expect(why("Grab dinner at this lively food cart pod")).toMatch(
      /"lively" says nothing/,
    );
    expect(why("Get the sushi, we always do")).toMatch(/first person/);
    expect(why("Grab sushi and a cider by the heaters")).toMatch(/drinks word/);
    expect(why("Chicken and waffles by the heaters")).toMatch(
      /not a recommendation/,
    );
    expect(why("Get the sushi.")).toMatch(/end punctuation/);
    expect(why("Get something warm before heading over")).toMatch(
      /nothing on it is in Google's words/,
    );
    expect(why(`Get ${"sushi ".repeat(12)}`.trim())).toMatch(
      new RegExp(`longer than ${LINE_MAX}`),
    );
  });

  it("reads unlike every other card's line", () => {
    expect(
      setProblems([
        { n: 1, line: "Grab poke bowls on the shaded patio" },
        { n: 2, line: "Grab sushi under the covered benches" },
        { n: 3, line: "Order burgers under the covered benches" },
      ]).map((p) => `${p.n}: ${p.why}`),
    ).toEqual([
      `2: opens like pair 1's ("grab")`,
      `3: shares "covered" with pair 2's`,
    ]);
  });

  it("keeps what passes, in pair order, and says why the rest dropped", () => {
    const { keep, dropped } = cleanLines(
      [
        { n: 1, line: "Order poke bowls and tacos to share", google: MIDTOWN },
        { n: 2, line: "Get the lively vibe", google: LOT },
        { n: 3, line: "Order sushi on a heated bench", google: LOT },
        {
          n: 4,
          line: "Get chicken and waffles, then a heated bench",
          google: LOT,
        },
      ],
      12,
    );
    expect([...keep]).toEqual([1, 4]);
    expect(dropped.map((d) => d.n)).toEqual([2, 3]);
    expect(dropped[1].why).toMatch(/opens like pair 1's/);
  });
});
