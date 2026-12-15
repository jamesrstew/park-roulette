import { describe, expect, it } from "vitest";
import {
  cleanLines,
  drinksLed,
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
const PODSKI = {
  editorial:
    "Tree-studded open-air food-cart pod with a lively vibe & an indoor bar serving local beers & ciders.",
  review:
    "People say this food cart pod offers flavorful crispy rolls, hearty burgers, and tasty pierogis. They also highlight the ample seating.",
};
const DRY_CANYON = {
  generative:
    "Community-focused taphouse featuring diverse craft beverages and a variety of local food trucks.",
  review:
    "People say this food truck park offers a wide variety of food trucks and tap beers. They also highlight the friendly and informative staff.",
};

describe("a pairing reel's place line (James, December 15, 2026)", () => {
  it("is evergreen, grounded twice, and at most 56 characters", () => {
    const why = (l: string) => lineProblems(l, LOT, 12).join("; ");
    expect(why("Claim a heated bench on a snowy night here")).toMatch(
      /"snowy" is the weather/,
    );
    // One fact and the rest made up isn't enough; boilerplate doesn't count.
    expect(why("Grab food, then let the kids run around")).toMatch(
      /nothing on it is in Google's words/,
    );
    expect(why("Get sushi before the kids race to the slides")).toMatch(
      /only one thing on it/,
    );
    // A curly apostrophe is no way around a never-word.
    expect(why("Don’t miss the sushi by the heated benches")).toMatch(
      /says nothing/,
    );
    const at56 = "Get chicken and waffles at the heated benches out back";
    expect(at56.length).toBeLessThanOrEqual(LINE_MAX);
    expect(why(at56)).not.toMatch(/longer than/);
    expect(why(`${at56} now`)).toMatch(/longer than/);
  });

  it("is a specific recommendation from Google's facts, in our voice", () => {
    expect(
      lineProblems("Get chicken and waffles, then a heated bench", LOT, 12),
    ).toEqual([]);
    expect(
      lineProblems(
        "Worth it for the poke bowls on the shady side",
        MIDTOWN,
        12,
      ),
    ).toEqual([]);
    expect(
      lineProblems(
        "Don't skip the pierogis at the tree-studded tables",
        PODSKI,
        12,
      ),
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
    expect(why("Get sushi, with plenty of seating")).toMatch(/", with" tail/);
    expect(why("Order sushi for a quick bite")).toMatch(/"quick" says nothing/);
    expect(why("Get something warm before heading over")).toMatch(
      /nothing on it is in Google's words/,
    );
    expect(why(`Get ${"sushi ".repeat(12)}`.trim())).toMatch(
      new RegExp(`longer than ${LINE_MAX}`),
    );
    // "Best" only for a seat or a table.
    expect(why("Claim the best heated bench by the burgers")).toMatch(
      /"best" says nothing/,
    );
  });

  it("isn't grounded by Google's boilerplate, and never copies an example", () => {
    // "staff", "trucks", "friendly": reviewers' boilerplate, not a fact.
    expect(
      lineProblems(
        "Pick a truck with the staff's help first",
        MIDTOWN,
        12,
      ).join("; "),
    ).toMatch(/nothing on it is in Google's words/);
    expect(
      lineProblems(
        "Split a plate of pierogis at the picnic tables",
        PODSKI,
        12,
      ).join("; "),
    ).toMatch(/copies the example/);
  });

  it("gives a drinks-led place no line, by Google's own name for it", () => {
    expect(drinksLed(DRY_CANYON)).toBe(true);
    expect(drinksLed(MIDTOWN)).toBe(false);
    expect(drinksLed(PODSKI)).toBe(false);
    expect(drinksLed(LOT)).toBe(false);
    expect(
      lineProblems("Score burgers by the heated benches", DRY_CANYON, 12).join(
        "; ",
      ),
    ).toMatch(/drinks-led place/);
  });

  it("reads unlike every other card's line", () => {
    expect(
      setProblems([
        { n: 1, line: "Grab poke bowls on the shaded patio" },
        { n: 2, line: "Grab sushi under the covered benches" },
        { n: 3, line: "Order burgers under the covered benches" },
        { n: 4, line: "Worth it for sushi and burgers" },
        { n: 5, line: "Worth it for tacos and pierogis" },
      ]).map((p) => `${p.n}: ${p.why}`),
    ).toEqual([
      `2: opens like pair 1's ("grab")`,
      `3: shares "covered" with pair 2's`,
      `4: shares "sushi" with pair 2's`,
      `4: shares "burgers" with pair 3's`,
      `5: opens like pair 4's ("worth it for")`,
      `5: an "X and Y" list again (pair 4's has one)`,
    ]);
  });

  it("keeps what passes, in pair order, and says why the rest dropped", () => {
    const { keep, dropped } = cleanLines(
      [
        {
          n: 1,
          line: "Worth it for the poke bowls on the shady side",
          google: MIDTOWN,
        },
        { n: 2, line: "Get the lively vibe", google: LOT },
        {
          n: 3,
          line: "Score burgers by the heated benches",
          google: DRY_CANYON,
        },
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
    expect(dropped[1].why).toMatch(/drinks-led/);
  });
});
