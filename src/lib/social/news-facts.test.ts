import { describe, expect, it } from "vitest";
import {
  bannedTopic,
  changeWords,
  factsProblem,
  type FactsInput,
  hasSubstance,
  placeProblem,
  quotePrintsDate,
  quotePrintsWhen,
  topicNamed,
  yearHolds,
} from "./news-facts";

const SLOT = "2026-12-07";
const REG =
  "Registration opens at 6 a.m. on Dec. 8, including the virtual waiting room.";
const MAIN = `Registration opens Dec. 8 for winter and spring programs November 24, 2026. Bend Park and Recreation District is opening registration on Tuesday, Dec. 8. ${REG} An online Winter/Spring 2027 Playlist is available.`;

const item = (o: Partial<FactsInput> = {}): FactsInput => ({
  topic: "registration",
  town: "Bend",
  when: { kind: "on", from: "2026-12-08" },
  quotes: [REG],
  anyTown: false,
  ...o,
});
const page = (main = MAIN, title = "Registration opens Dec. 8") => ({
  main,
  title,
});

describe("dates and years", () => {
  it("needs a whole month word, never a word that starts like one", () => {
    expect(quotePrintsDate("opens Dec. 8 at 6", "2026-12-08")).toBe(true);
    expect(quotePrintsDate("December 21 Winter Break", "2026-12-21")).toBe(
      true,
    );
    expect(
      quotePrintsDate("the farmers market 7 days a week", "2026-03-07"),
    ).toBe(false);
    expect(quotePrintsDate("a decent 8 inches", "2026-12-08")).toBe(false);
    expect(quotePrintsDate("June 5 and July 4", "2026-06-05")).toBe(true);
  });
  it("refuses last year's date printed with its year", () => {
    expect(quotePrintsDate("Story time Dec. 22, 2025", "2026-12-22")).toBe(
      false,
    );
    expect(quotePrintsDate("Closed 12/8/2025", "2026-12-08")).toBe(false);
    expect(quotePrintsDate("Closed 12/8/26", "2026-12-08")).toBe(true);
    expect(quotePrintsDate("Story time Dec. 22, 2026", "2026-12-22")).toBe(
      true,
    );
  });
  it("refuses a date whose block shows only older years", () => {
    const old =
      "Holiday hours 2025. The library is closed Dec. 24 and Dec. 25 for the holiday.";
    expect(
      yearHolds("closed Dec. 24 and Dec. 25", "2026-12-24", old, SLOT),
    ).toBe(false);
    // A later year nearby is a season's name, not a stale page.
    expect(yearHolds(REG, "2026-12-08", MAIN, SLOT)).toBe(true);
  });
  it("lets a January date sit under a December heading (the year boundary)", () => {
    const cal =
      "December 2026 Monday, December 21 Winter Break - No School All Day Friday, January 1 Winter Break - No School All Day";
    expect(
      yearHolds(
        "Friday, January 1 Winter Break - No School All Day",
        "2027-01-01",
        cal,
        SLOT,
      ),
    ).toBe(true);
    // ...but a December date under last December is stale.
    const last =
      "December 2025 Monday, December 21 Winter Break - No School All Day";
    expect(
      yearHolds(
        "Monday, December 21 Winter Break - No School All Day",
        "2026-12-21",
        last,
        SLOT,
      ),
    ).toBe(false);
  });
  it("with no year near the quote, the page must show this year somewhere", () => {
    const pad = " x".repeat(200);
    expect(
      yearHolds(
        "Lego Club Dec. 15 at noon",
        "2026-12-15",
        `Lego Club Dec. 15 at noon.${pad} 2026`,
        SLOT,
      ),
    ).toBe(true);
    expect(
      yearHolds(
        "Lego Club Dec. 15 at noon",
        "2026-12-15",
        `Lego Club Dec. 15 at noon.${pad} 2024`,
        SLOT,
      ),
    ).toBe(false);
    expect(
      yearHolds(
        "Lego Club Dec. 15 at noon",
        "2026-12-15",
        "Lego Club Dec. 15 at noon.",
        SLOT,
      ),
    ).toBe(false);
  });
  it("an as_of story's quote prints a date or year", () => {
    expect(quotePrintsWhen("planned for summer 2027")).toBe(true);
    expect(
      quotePrintsWhen("beginning Monday, Oct. 26, the lot will be closed"),
    ).toBe(true);
    expect(quotePrintsWhen("The lot will be closed for construction.")).toBe(
      false,
    );
  });
});

describe("substance and topic", () => {
  it("needs a sentence of 40+ characters, not a menu line", () => {
    expect(
      hasSubstance(
        [
          "Juniper Swim & Fitness Center Larkspur Community Center The Pavilion",
        ],
        "closure",
      ),
    ).toBe(false);
    expect(
      hasSubstance(
        ["The parking lot will be closed for construction activity."],
        "closure",
      ),
    ).toBe(true);
    // A school calendar's own line counts for a school calendar story.
    expect(
      hasSubstance(
        ["Monday, December 21 Winter Break - No School All Day"],
        "school_calendar",
      ),
    ).toBe(true);
    expect(
      hasSubstance(
        ["Monday, December 21 Winter Break - No School All Day"],
        "closure",
      ),
    ).toBe(false);
  });
  it("needs a quote that names the topic", () => {
    expect(
      topicNamed(
        ["The parking lot will be closed for construction."],
        "closure",
      ),
    ).toBe(true);
    expect(
      topicNamed(
        ["The parking lot is busy on weekends with visitors."],
        "closure",
      ),
    ).toBe(false);
    expect(topicNamed([REG], "registration")).toBe(true);
    expect(topicNamed([REG], "free_day")).toBe(false);
  });
});

describe("statewide sources", () => {
  it("must name a Central Oregon place and no far-off city", () => {
    expect(
      placeProblem(["Chains are required on US 20 over Santiam Pass today."]),
    ).toBeNull();
    expect(
      placeProblem(["Chains are required on Highway 97 near Bend."]),
    ).toBeNull();
    expect(placeProblem(["Chains are required on I-5 near Salem."])).toMatch(
      /Salem/,
    );
    expect(
      placeProblem([
        "Chains are required on all mountain passes this weekend.",
      ]),
    ).toMatch(/no Central Oregon place/);
  });
});

describe("topics we never post", () => {
  it("covers crime, courts, politics, illness, tragedy and emergencies", () => {
    for (const t of [
      "a shooter near the school",
      "the judge's ruling on the lawsuit",
      "the school board approved the bond measure",
      "a measles outbreak at the school",
      "the suicide prevention line",
      "an overdose at the park",
      "a registered sex offender",
      "police are investigating",
      "the wildfire evacuation zone",
      "the school went into lockdown",
    ])
      expect(bannedTopic(t), t).not.toBeNull();
  });
  it("isn't fooled by courts, shooting lanes and hoops", () => {
    expect(bannedTopic("new pickleball courts open Saturday")).toBeNull();
    expect(
      bannedTopic("reservable shooting lanes next to the rink"),
    ).toBeNull();
  });
});

describe("factsProblem", () => {
  it("passes a quote in the main content that holds every rule", () => {
    expect(factsProblem(item(), page(), SLOT)).toBeNull();
  });
  it("refuses a quote found only outside the main content", () => {
    expect(
      factsProblem(
        item({
          quotes: [
            "Larkspur Community Center is closed for repairs until Dec. 20.",
          ],
          topic: "closure",
          when: { kind: "until", to: "2026-12-20" },
        }),
        page(),
        SLOT,
      ),
    ).toMatch(/main content/);
  });
  it("refuses an empty main content (a page that's all menus)", () => {
    expect(factsProblem(item(), page(""), SLOT)).toMatch(
      /main content couldn't be found/,
    );
  });
  it("refuses a banned topic in the page's headline or around the quote", () => {
    expect(
      factsProblem(item(), page(MAIN, "Arrest made near the rec center"), SLOT),
    ).toMatch(/crime/);
    expect(
      factsProblem(
        item(),
        page(`${MAIN} The district is investigating a theft.`),
        SLOT,
      ),
    ).toMatch(/crime/);
  });
  it("needs the topic, the date and the right year", () => {
    expect(factsProblem(item({ topic: "free_day" }), page(), SLOT)).toMatch(
      /free day/,
    );
    expect(
      factsProblem(
        item({ when: { kind: "on", from: "2026-12-09" } }),
        page(),
        SLOT,
      ),
    ).toMatch(/no quote prints 2026-12-09/);
  });
  it("an as_of story needs a quote with a date or year", () => {
    const undated =
      "Bend Park and Recreation District is opening registration for programs.";
    const main = `${undated} ${MAIN}`;
    expect(
      factsProblem(
        item({ when: { kind: "as_of" }, quotes: [undated] }),
        page(main),
        SLOT,
      ),
    ).toMatch(/as_of item needs a quote that prints a date or year/);
    expect(
      factsProblem(item({ when: { kind: "as_of" } }), page(main), SLOT),
    ).toBeNull();
  });
  it("needs a Central Oregon place for a statewide source", () => {
    expect(factsProblem(item({ anyTown: true }), page(), SLOT)).toMatch(
      /Central Oregon place/,
    );
  });
});

describe("change words", () => {
  it("finds postponed, canceled, rescheduled near the quotes", () => {
    expect(changeWords(`${REG} This event was postponed.`, [REG])).toEqual([
      "postponed",
    ]);
    expect(changeWords(MAIN, [REG])).toEqual([]);
  });
});
