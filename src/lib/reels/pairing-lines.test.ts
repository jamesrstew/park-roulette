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
  const DEC = new Date("2026-12-14T12:00:00Z");
  const JUL = new Date("2027-07-12T12:00:00Z");
  const park = (parkSlug: string, trait: string) => ({
    kind: "park",
    parkSlug,
    trait,
  });
  const AL_MOODY = park(
    "al-moody-park-bend",
    "Tree-house play garden and a train engine for preschoolers",
  );
  const HARMON = park(
    "harmon-park-bend",
    "A small river access gate behind the Boat House",
  );

  it("is written from our own profile: all-year traits that back a claim, never shade or water in the cold", () => {
    const dec = anchorFacts(HARMON, 12, DEC)!;
    const jul = anchorFacts(HARMON, 7, JUL)!;
    // Shade is no draw in December (as the card's own line).
    expect(dec).not.toMatch(/shade trees/);
    expect(jul).toMatch(/shade trees/);
    // A seasonal trait (Alpenglow's summer sprayground) never: the reel
    // is evergreen.
    expect(anchorFacts(park("alpenglow-park-bend", "x"), 7, JUL)).not.toMatch(
      /sprayground/,
    );
    // "nearby" and "history" never back a claim.
    expect(
      anchorFacts(
        park("big-sky-park-and-luke-damon-sports-complex-bend", "x"),
        12,
        DEC,
      ),
    ).not.toMatch(/Bike Park/);
    // An event or an indoor place has no play line.
    expect(anchorFacts({ ...HARMON, kind: "indoor" }, 12, DEC)).toBeNull();
  });

  it("recommends what the kids do, from those facts, and is never unsafe", () => {
    const facts = anchorFacts(AL_MOODY, 12, DEC)!;
    const play = (line: string, f = facts, month = 12) =>
      lineProblems({ slot: "play", line, facts: f }, month).join("; ");
    expect(
      play("Climb the tree-house garden, then find the train engine"),
    ).toBe("");
    expect(play("Order the train engine and the tree-house")).toMatch(
      /not a recommendation/,
    );
    expect(play("Let the kids splash at the spray fountains")).toMatch(
      /our facts about the park/,
    );
    // The scrutinize review's unsafe lines (December 15, 2026).
    const harmon = anchorFacts(HARMON, 12, DEC)!;
    expect(play("Let the kids swim off the small river beach", harmon)).toMatch(
      /water-activity claim/,
    );
    expect(play("Climb through the fence gate to the river", harmon)).toMatch(
      /fence claim/,
    );
    expect(
      play("Let the kids find the river gate behind the Boat House", harmon),
    ).toMatch(/water \(never on a play line\)/);
    expect(play("Let the kids roam the train engine alone")).toMatch(
      /kids on their own/,
    );
    expect(
      play("Send the kids to the train engine and the tree-house"),
    ).toMatch(/not a recommendation/);
  });

  it("never says water, any month, compounds too; a food line keeps its everyday words", () => {
    const harmonJul = anchorFacts(HARMON, 7, JUL)!;
    // The river gate is a water trait: never a play line's fact, even in July.
    expect(harmonJul).not.toMatch(/Boat House.*Boat House/);
    for (const [line, month] of [
      ["Let the kids find the river gate behind the Boat House", 7],
      ["Race to the river gate behind the Boat House", 7],
      ["Head down the short trail to the riverbank", 12],
      ["Walk the riverside path to the playground", 1],
    ] as const)
      expect(
        lineProblems({ slot: "play", line, facts: harmonJul }, month).join(
          "; ",
        ),
        line,
      ).toMatch(/water \(never on a play line\)/);
    const g = {
      review:
        "People love the gluten-free pastries baked daily, the open kitchen, the dairy-free scones and the quiet patio garden.",
    };
    for (const line of [
      "Grab the gluten-free pastries baked daily",
      "Try the dairy-free scones by the open kitchen",
      "Claim a seat on the quiet patio garden",
    ])
      expect(
        lineProblems({ slot: "place", line, facts: googleFacts(g) }, 12),
        line,
      ).toEqual([]);
    expect(
      lineProblems(
        {
          slot: "place",
          line: "Grab pastries for $5 at the kitchen",
          facts: googleFacts(g),
        },
        12,
      ).join("; "),
    ).toMatch(/price claim/);
  });

  it("drops a stale Google trait, and a play line never says anything seasonal", () => {
    const stale = anchorFacts(AL_MOODY, 12, new Date("2040-01-01T12:00:00Z"))!;
    const fresh = anchorFacts(AL_MOODY, 12, DEC)!;
    expect(stale.length).toBeLessThanOrEqual(fresh.length);
    expect(
      lineProblems(
        {
          slot: "play",
          line: "Let the kids sled down the tree-house hill",
          facts: fresh,
        },
        12,
      ).join("; "),
    ).toMatch(/seasonal/);
  });

  it("isn't too like an earlier reel's line for its place, and \"kids\" isn't a shared word", () => {
    expect(
      pastProblems("Climb the tree-house garden first", [
        "Explore the tree-house garden by the train",
      ]),
    ).toMatch(/too like an earlier reel's line/);
    expect(
      pastProblems("Let the kids find the train engine", [
        "Let the kids climb the tree-house",
      ]),
    ).toBeNull();
  });

  it("keeps place lines first: a play line that clashes with its card's place line drops, and so does a repeat", () => {
    const g = {
      review: "People say the poke bowls and shaded tables are great.",
    };
    const facts = anchorFacts(AL_MOODY, 12, DEC)!;
    const { keep, dropped } = cleanLines(
      [
        {
          n: 1,
          slot: "play",
          line: "Climb the tree-house garden by the train engine",
          facts,
        },
        {
          n: 1,
          slot: "place",
          line: "Grab poke bowls at the shaded tables",
          facts: googleFacts(g),
        },
        {
          n: 2,
          slot: "play",
          line: "Explore the train engine with the preschoolers",
          facts,
        },
      ],
      12,
      (l) =>
        l.n === 1 && l.slot === "play"
          ? ["Explore the tree-house garden first"]
          : [],
    );
    expect([...keep].sort()).toEqual(["place:1", "play:2"]);
    expect(dropped).toEqual([
      expect.objectContaining({
        n: 1,
        slot: "play",
        why: expect.stringMatching(/earlier reel/),
      }),
    ]);
  });
});
