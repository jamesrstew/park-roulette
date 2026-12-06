import { describe, expect, it } from "vitest";
import {
  asOfAnchor,
  bannedTopic,
  changeCounts,
  claimProblems,
  factsProblem,
  type FactsInput,
  hasSubstance,
  moreChanges,
  placeProblem,
  quotePrintsDate,
  seriousChange,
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
  it("refuses a weekday that isn't the date's own that year", () => {
    expect(quotePrintsDate("on Tuesday, Dec. 8", "2026-12-08")).toBe(true);
    // Dec 8 was a Monday in 2025: a last-year page.
    expect(quotePrintsDate("on Monday, Dec. 8", "2026-12-08")).toBe(false);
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
  it("anchors an as_of story only on a recent date, never a bare year", () => {
    const main =
      "News December 1, 2026. The lot will close Dec. 3 for paving. Prior to 2020 it was gravel.";
    expect(
      asOfAnchor(["The lot will close Dec. 3 for paving."], main, SLOT),
    ).not.toBeNull();
    expect(asOfAnchor(["Prior to 2020 it was gravel."], main, SLOT)).toBeNull();
    const old = "News October 22, 2026. Skating begins Oct. 22 at the rink.";
    expect(
      asOfAnchor(["Skating begins Oct. 22 at the rink."], old, SLOT),
    ).toBeNull();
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
  it("needs a quote that names the topic, plurals too", () => {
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
    expect(
      topicNamed(
        ["Winter registrations are now online for every family."],
        "registration",
      ),
    ).toBe(true);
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
  it("refuses a banned topic in the headlines, the opening or around the quote", () => {
    expect(
      factsProblem(item(), page(MAIN, "Arrest made near the rec center"), SLOT),
    ).toMatch(/crime/);
    expect(
      factsProblem(
        item(),
        { ...page(), heads: ["News", "Arrest made near the rec center"] },
        SLOT,
      ),
    ).toMatch(/crime/);
    expect(
      factsProblem(item(), page(`Police ask for help. ${MAIN}`), SLOT),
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
  it("needs the topic in the quote that prints the date", () => {
    const q1 =
      "Bend Park and Recreation District is opening registration for winter programs.";
    const q2 =
      "The waiting room opens at 6 a.m. on Dec. 8 for everyone logged on.";
    const main = `News November 24, 2026. ${q1} ${q2}`;
    expect(factsProblem(item({ quotes: [q1, q2] }), page(main), SLOT)).toMatch(
      /put the topic and the date in one quote/,
    );
  });
  it("an as_of story must be current: a fresh page or a recent dated quote", () => {
    const undated =
      "Bend Park and Recreation District is opening registration for programs.";
    const main = `${undated} ${MAIN}`;
    const asOf = item({ when: { kind: "as_of" }, quotes: [undated] });
    expect(factsProblem(asOf, page(main), SLOT)).toMatch(
      /as_of story must be current/,
    );
    expect(
      factsProblem(asOf, { ...page(main), publishedDay: "2026-11-24" }, SLOT),
    ).toBeNull();
    expect(
      factsProblem(asOf, { ...page(main), publishedDay: "2026-10-01" }, SLOT),
    ).toMatch(/as_of story must be current/);
    expect(
      factsProblem(item({ when: { kind: "as_of" } }), page(main), SLOT),
    ).toBeNull();
  });
  it("refuses a page published 9 months before its date", () => {
    expect(
      factsProblem(item(), { ...page(), publishedDay: "2025-11-24" }, SLOT),
    ).toMatch(/last year's news/);
    expect(
      factsProblem(item(), { ...page(), publishedDay: "2026-11-24" }, SLOT),
    ).toBeNull();
  });
  it("refuses a page whose headline, opening or quotes' block says postponed", () => {
    expect(
      factsProblem(
        item(),
        { ...page(), heads: ["Registration postponed"] },
        SLOT,
      ),
    ).toMatch(/says "postponed"/);
    expect(
      factsProblem(
        item(),
        page(`Registration is on hold this week. ${MAIN}`),
        SLOT,
      ),
    ).toMatch(/says "on hold"/);
    expect(
      factsProblem(
        item(),
        page(`${MAIN} The Dec. 8 opening was canceled.`),
        SLOT,
      ),
    ).toMatch(/says "canceled"/);
  });
  it("needs a Central Oregon place for a statewide source", () => {
    expect(factsProblem(item({ anyTown: true }), page(), SLOT)).toMatch(
      /Central Oregon place/,
    );
  });
});

describe("change words", () => {
  it("finds serious changes in the headlines, the opening or near the quotes", () => {
    expect(
      seriousChange({ main: `${REG} This event was postponed.` }, [REG]),
    ).toBe("postponed");
    expect(
      seriousChange({ main: MAIN, heads: ["Rescheduled: sign-ups"] }, [REG]),
    ).toBe("rescheduled");
    expect(seriousChange({ main: MAIN }, [REG])).toBeNull();
  });
  it("counts edits, so a second update is new", () => {
    const before = changeCounts({ main: `${REG} Updated Nov 30.` }, [REG]);
    expect(before.updated).toBeGreaterThan(0);
    const now = changeCounts(
      { main: `${REG} Updated Nov 30. Updated Dec 6.` },
      [REG],
    );
    expect(moreChanges(before, now)).toEqual(["updated"]);
    expect(moreChanges(before, before)).toEqual([]);
  });
});

describe("our claims against the quotes", () => {
  const w = {
    when: { kind: "on" as const, from: "2026-12-08" },
    quotes: [REG],
  };
  it("passes what the quotes print", () => {
    expect(claimProblems("Sign-ups open Tuesday, Dec 8 at 6 am.", w)).toEqual(
      [],
    );
  });
  it("refuses dates, weekdays and times the quotes don't back", () => {
    const p = claimProblems("Sign-ups open Wednesday, Jan 6 at 8 am.", w).join(
      " ",
    );
    expect(p).toMatch(/"Jan 6"/);
    expect(p).toMatch(/"Wednesday"/);
    expect(p).toMatch(/"8 am"/);
  });
  it("needs a price and free for the same people as the quote", () => {
    const q = [
      "Youth (3-18) and Honored Citizen (80+) fee is $8.00. Children under 3 are free with paying adult. Skate rental is an additional $4.00.",
    ];
    const w2 = { when: { kind: "on" as const, from: "2026-12-08" }, quotes: q };
    expect(
      claimProblems("Youth pay $8, and kids under 3 are free.", w2),
    ).toEqual([]);
    expect(claimProblems("Skate rental is $8.", w2).join(" ")).toMatch(
      /"\$8" isn't in your quotes for rentals/,
    );
    expect(claimProblems("Adults are free.", w2).join(" ")).toMatch(
      /"free" isn't in your quotes for adults/,
    );
    expect(claimProblems("Kids skate for 3 dollars.", w2).join(" ")).toMatch(
      /3 dollars/,
    );
  });
  it("refuses spelled-out numbers", () => {
    expect(claimProblems("Sign-ups open in two days.", w).join(" ")).toMatch(
      /"two": write numbers as digits/,
    );
  });
});

describe("times come from the quote that dates the story", () => {
  it("refuses a time another quote prints (the sharpening desk's hours)", () => {
    const w = {
      when: { kind: "on" as const, from: "2026-12-08" },
      quotes: [REG, "Drop-offs are available 8 a.m. to 8 p.m., daily."],
    };
    expect(claimProblems("Doors open at 8 am.", w).join(" ")).toMatch(
      /"8 am" isn't printed in the quote that gives the story's date/,
    );
    expect(claimProblems("Sign-ups open at 6 am.", w)).toEqual([]);
  });
});
