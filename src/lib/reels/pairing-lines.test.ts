import { describe, expect, it } from "vitest";
import {
  anchorFacts,
  cleanLines,
  drinksLed,
  googleFacts,
  lineProblems,
  LINE_MAX,
  pastProblems,
  setProblems,
} from "./pairing-lines";
import type { PlaceTexts } from "@/lib/social/mashup";

/** A food place's line to check, from its Google texts. */
const place = (line: string, g: PlaceTexts, n = 1) => ({
  n,
  slot: "place" as const,
  line,
  facts: googleFacts(g),
  drinksLed: drinksLed(g),
});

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
    const why = (l: string) => lineProblems(place(l, LOT), 12).join("; ");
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
      lineProblems(
        place("Get chicken and waffles, then a heated bench", LOT),
        12,
      ),
    ).toEqual([]);
    expect(
      lineProblems(
        place("Worth it for the poke bowls on the shady side", MIDTOWN),
        12,
      ),
    ).toEqual([]);
    expect(
      lineProblems(
        place("Don't skip the pierogis at the tree-studded tables", PODSKI),
        12,
      ),
    ).toEqual([]);
  });

  it("refuses Google's generic words, our first person and drinks", () => {
    const why = (l: string) => lineProblems(place(l, LOT), 12).join("; ");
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
        place("Pick a truck with the staff's help first", MIDTOWN),
        12,
      ).join("; "),
    ).toMatch(/nothing on it is in Google's words/);
    expect(
      lineProblems(
        place("Split a plate of pierogis at the picnic tables", PODSKI),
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
      lineProblems(
        place("Score burgers by the heated benches", DRY_CANYON),
        12,
      ).join("; "),
    ).toMatch(/drinks-led place/);
  });

  it("reads unlike every other line in the reel, place or play", () => {
    const p = (n: number, line: string) => ({
      n,
      slot: "place" as const,
      line,
    });
    expect(
      setProblems([
        p(1, "Grab poke bowls on the shaded patio"),
        p(2, "Grab sushi under the covered benches"),
        p(3, "Order burgers under the covered benches"),
        p(4, "Worth it for sushi and burgers"),
        p(5, "Worth it for tacos and pierogis"),
        { n: 1, slot: "play", line: "Let the kids race to the shaded slide" },
      ]).map((x) => `${x.slot} ${x.n}: ${x.why}`),
    ).toEqual([
      `place 2: opens like pair 1's place line ("grab")`,
      `place 3: shares "covered" with pair 2's place line`,
      `place 4: shares "sushi" with pair 2's place line`,
      `place 4: shares "burgers" with pair 3's place line`,
      `place 5: opens like pair 4's place line ("worth it for")`,
      `place 5: an "X and Y" list again (pair 4's place line has one)`,
      `play 1: shares "shaded" with pair 1's place line`,
    ]);
  });

  it("keeps what passes, place lines first, and says why the rest dropped", () => {
    const { keep, dropped } = cleanLines(
      [
        place("Worth it for the poke bowls on the shady side", MIDTOWN, 1),
        place("Get the lively vibe", LOT, 2),
        place("Score burgers by the heated benches", DRY_CANYON, 3),
        place("Get chicken and waffles, then a heated bench", LOT, 4),
      ],
      12,
    );
    expect([...keep]).toEqual(["place:1", "place:4"]);
    expect(dropped.map((d) => d.n)).toEqual([2, 3]);
    expect(dropped[1].why).toMatch(/drinks-led/);
  });
});

describe("a park's play line (James, December 15, 2026)", () => {
  const HARMON = {
    kind: "park",
    parkSlug: "harmon-park-bend",
    trait: "A small river access gate behind the Boat House",
  };

  it("is written from our own park profile, its in-season traits only", () => {
    const facts = anchorFacts(HARMON, 12)!;
    expect(facts).toMatch(/Boat House/);
    expect(facts).toMatch(/shade trees/);
    const play = (line: string) =>
      lineProblems({ slot: "play", line, facts }, 12);
    expect(
      play("Let the kids find the river gate behind the Boat House"),
    ).toEqual([]);
    // A play line opens with what the kids do, never a food verb.
    expect(
      play("Order the river gate behind the Boat House").join("; "),
    ).toMatch(/not a recommendation/);
    // Not in the profile: not on the card.
    expect(
      play("Let the kids splash at the spray fountains").join("; "),
    ).toMatch(/our facts about the park/);
    // An event or an indoor place has no play line.
    expect(anchorFacts({ ...HARMON, kind: "indoor" }, 12)).toBeNull();
  });

  it("isn't too like the line its park or place had in an earlier reel", () => {
    expect(
      pastProblems("Let the kids find the river gate first", [
        "Send the kids to the river gate by the Boat House",
      ]),
    ).toMatch(/too like an earlier reel's line/);
    expect(
      pastProblems("Finish under the big shade trees", [
        "Send the kids to the river gate by the Boat House",
      ]),
    ).toBeNull();
  });
});
