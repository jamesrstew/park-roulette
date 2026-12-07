import { describe, expect, it } from "vitest";
import {
  asOfAnchor,
  bannedTopic,
  changeCounts,
  claimProblems,
  clausesOf,
  factsProblem,
  type FactsInput,
  hasSubstance,
  ageRangesIn,
  moreChanges,
  timesIn,
  newsTimeIn,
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
  it("lets a January date sit under a December heading only with a publish day", () => {
    const cal =
      "December 2026 Monday, December 21 Winter Break - No School All Day Friday, January 1 Winter Break - No School All Day";
    const jan = "Friday, January 1 Winter Break - No School All Day";
    // No publish day: the year boundary proves nothing.
    expect(yearHolds(jan, "2027-01-01", cal, SLOT)).toBe(false);
    expect(
      yearHolds(
        jan,
        "2027-01-01",
        { main: cal, publishedDay: "2026-11-30" },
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
  it("takes the year from the quote or its own section, else the publish day", () => {
    const lego = "Lego Club Dec. 15 at noon";
    // A year somewhere else on the page proves nothing.
    expect(yearHolds(lego, "2026-12-15", `${lego}. More in 2026`, SLOT)).toBe(
      false,
    );
    // Its section's year (the last one between its heading and it).
    const main = `Programs 2025 Story time Dec. 15 2026-27 Programs ${lego}.`;
    expect(yearHolds(lego, "2026-12-15", main, SLOT)).toBe(true);
    // A heading starts a new section: the year above it doesn't carry.
    const old = `Programs 2026 Story time. Teen corner ${lego}.`;
    expect(
      yearHolds(
        lego,
        "2026-12-15",
        { main: old, headAt: [0, old.indexOf("Teen corner")] },
        SLOT,
      ),
    ).toBe(false);
    // The quote's own year.
    expect(
      yearHolds(
        "The 2026-27 season: Lego Club Dec. 15",
        "2026-12-15",
        "The 2026-27 season: Lego Club Dec. 15",
        SLOT,
      ),
    ).toBe(true);
    // Last year's section.
    expect(yearHolds(lego, "2026-12-15", `Programs 2025 ${lego}.`, SLOT)).toBe(
      false,
    );
    // No year at all: the publish day vouches (9 months back at most).
    expect(
      yearHolds(
        lego,
        "2026-12-15",
        { main: `${lego}.`, publishedDay: "2026-11-20" },
        SLOT,
      ),
    ).toBe(true);
    expect(
      yearHolds(
        lego,
        "2026-12-15",
        { main: `${lego}.`, publishedDay: "2016-10-08" },
        SLOT,
      ),
    ).toBe(false);
    expect(yearHolds(lego, "2026-12-15", `${lego}.`, SLOT)).toBe(false);
  });
  it("catches a weekday after the date, or before the day alone", () => {
    expect(quotePrintsDate("Dec. 8 (Tuesday)", "2026-12-08")).toBe(true);
    expect(quotePrintsDate("Dec. 8 (Monday)", "2026-12-08")).toBe(false);
    expect(
      quotePrintsDate("Opens Dec. 8, on Monday the 8th", "2026-12-08"),
    ).toBe(false);
    expect(
      quotePrintsDate("Opens Dec. 8, on Tuesday the 8th", "2026-12-08"),
    ).toBe(true);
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
      claimProblems(
        "Youth pay $8, and kids under 3 are free with a paying adult.",
        w2,
      ),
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

describe("words that are the story for its topic (round 4)", () => {
  const pg = (main: string) => ({ main, title: "News", heads: [] });
  it("lets a closure say until further notice, a schedule moved to, an opening delayed", () => {
    const closed =
      "The splash pad at Pine Nursery Park is closed until further notice for repairs.";
    expect(seriousChange(pg(closed), [closed], "closure")).toBeNull();
    expect(seriousChange(pg(closed), [closed], "registration")).toBe(
      "closed until further notice",
    );
    const moved =
      "Story time is moved to the community room on Dec. 15 while the lobby is painted.";
    expect(seriousChange(pg(moved), [moved], "schedule")).toBeNull();
    expect(seriousChange(pg(moved), [moved], "library")).toBe("moved to");
    const late = "The rink's opening is delayed to Dec. 12 while the ice sets.";
    expect(seriousChange(pg(late), [late], "opening")).toBeNull();
    expect(seriousChange(pg(late), [late], "closure")).toBe("delayed");
    // Canceled is never the story.
    const off = "Story time is canceled on Dec. 15.";
    expect(seriousChange(pg(off), [off], "schedule")).toBe("canceled");
    // And allowed words aren't counted at the re-check.
    expect(changeCounts(pg(closed), [closed], "closure")).toEqual({});
  });
  it("lets a safety notice name wildfire smoke, never a wildfire", () => {
    expect(
      bannedTopic(
        "Wildfire smoke is moving in: check the air quality.",
        "safety",
      ),
    ).toBeNull();
    expect(bannedTopic("Wildfire smoke is moving in.", "closure")).toMatch(
      /threats/,
    );
    expect(bannedTopic("A wildfire near Sisters.", "safety")).toMatch(
      /threats/,
    );
  });
  it("never reads a banned word inside an ordinary one", () => {
    expect(bannedTopic("Try a free trial class at the rink.")).toBeNull();
    expect(
      bannedTopic("Kids investigate pond life with a naturalist."),
    ).toBeNull();
    expect(bannedTopic("Bring water guns for the splash day.")).toBeNull();
    expect(bannedTopic("New pickleball courts open at the park.")).toBeNull();
    expect(bannedTopic("The case is under investigation.")).toMatch(/crime/);
    expect(bannedTopic("He will stand trial in March.")).toMatch(/courts/);
    expect(bannedTopic("No guns in the park.")).toMatch(/threats/);
  });
  it("reads one as a pronoun, not a number", () => {
    const w = { when: { kind: "as_of" as const }, quotes: [REG] };
    expect(claimProblems("Helmets are there: borrow one.", w)).toEqual([]);
    expect(claimProblems("No one needs a reservation.", w)).toEqual([]);
    expect(claimProblems("It's one of the best rinks.", w)).toEqual([]);
    expect(claimProblems("Skate for one hour.", w).join(" ")).toMatch(
      /"one": write numbers as digits/,
    );
  });
  it("splits a listing into its lines", () => {
    expect(
      clausesOf(
        "District Office: 799 SW Columbia St. - open at 6:00 a.m. (Dec. 8 only) Juniper Swim & Fitness Center: 800 NE 6th St. - open at 5:30 a.m.",
      ),
    ).toEqual([
      "District Office: 799 SW Columbia St. - open at 6:00 a.m. (Dec. 8 only)",
      "Juniper Swim & Fitness Center: 800 NE 6th St. - open at 5:30 a.m.",
    ]);
    expect(
      clausesOf("December 24: Closed at 5:30 p.m. December 25: Closed"),
    ).toEqual(["December 24: Closed at 5:30 p.m.", "December 25: Closed"]);
    // "6 a.m. on Dec. 8" stays one sentence.
    expect(clausesOf(REG)).toEqual([REG]);
  });
  it("needs each group's own price, and a weekday beside a date to be its own", () => {
    const q = [
      "The fee for an Adult (19-64) is $10.00; and Youth (3-18) fee is $8.00. Children under 3 are free with paying adult.",
    ];
    const w2 = { when: { kind: "as_of" as const }, quotes: q };
    expect(claimProblems("Adults pay $10.", w2)).toEqual([]);
    expect(claimProblems("Kids and adults pay $10.", w2).join(" ")).toMatch(
      /"\$10" isn't in your quotes for kids/,
    );
    expect(
      claimProblems("Kids under 3 skate free with a paying adult.", w2),
    ).toEqual([]);
    expect(claimProblems("Kids skate free.", w2).join(" ")).toMatch(
      /"free" isn't in your quotes for kids/,
    );
    expect(claimProblems("Ages 3 to 18 pay $8.", w2)).toEqual([]);
    const w = {
      when: { kind: "on" as const, from: "2026-12-08" },
      quotes: [REG],
    };
    expect(claimProblems("Sign-ups open Monday, Dec 8.", w).join(" ")).toMatch(
      /Dec 8 isn't a Monday/,
    );
    expect(claimProblems("Sign-ups open Dec 8 (Tuesday).", w)).toEqual([]);
  });
});

describe("the final review's probes (round 5)", () => {
  const q = [
    "Registration for winter swim lessons opens Tuesday, December 8 at 6:00 a.m. for ages 6-12. Lessons cost $45 per child.",
  ];
  const w = { when: { kind: "on" as const, from: "2026-12-08" }, quotes: q };
  const p = (s: string) => claimProblems(s, w).join(" ");
  it("a time matches to the hour, minute and a.m./p.m.", () => {
    expect(p("Sign-ups open Dec 8 at 6 pm.")).toMatch(/"6 pm" isn't printed/);
    expect(p("Sign-ups open at 6:45 am.")).toMatch(/"6:45 am" isn't printed/);
    expect(p("Sign-ups open at 18:00.")).toMatch(/"18:00" isn't printed/);
    expect(p("Sign-ups open at 6 am.")).toBe("");
    expect(p("Sign-ups open at 6:00 AM.")).toBe("");
    expect(p("Sign-ups open at 6 in the morning.")).toBe("");
    expect(newsTimeIn("Open 4:00-6:00 p.m. daily", "6 pm")).toBe(true);
    expect(newsTimeIn("Open 4:00-6:00 p.m. daily", "4 am")).toBe(false);
    expect(newsTimeIn("Open at noon", "12 pm")).toBe(true);
    expect(newsTimeIn("Doors at 18:00", "6 pm")).toBe(true);
  });
  it("a price's group on either side of it", () => {
    expect(p("Lessons cost $45 for adults.")).toMatch(
      /"\$45" isn't in your quotes for adults/,
    );
    expect(p("Lessons cost $45 per child.")).toBe("");
  });
  it("dates as words, never numbers or days relative to now", () => {
    expect(p("Sign-ups open 12/9 at 6 am.")).toMatch(/"12\/9": write a date/);
    expect(p("Sign-ups open the 9th at 6 am.")).toMatch(/"the 9th"/);
    expect(p("Sign-ups open tomorrow at 6 am.")).toMatch(/"tomorrow"/);
    expect(p("It starts next Tuesday.")).toMatch(/"next Tuesday"/);
    expect(p("Come this weekend.")).toMatch(/"this weekend"/);
  });
  it("ages, counts and money words, as the quotes print them", () => {
    expect(p("Lessons for ages 2-4.")).toMatch(
      /ages 2 to 4 aren't within an age range/,
    );
    expect(p("For 6- to 12-year-olds.")).toBe("");
    expect(p("For kids under 5.")).toMatch(/ages 0 to 4 aren't within/);
    expect(p("Lessons are 45 bucks per kid.")).toMatch(
      /"bucks" isn't in your quotes/,
    );
    expect(p("Classes are half price.")).toMatch(/"half price"/);
    expect(p("There are 500 spots.")).toMatch(/"500 spots" isn't printed/);
    expect(p("Lessons cost $45 per child, 2 per week.")).toMatch(
      /"2" isn't printed in one quote sentence/,
    );
  });
});

describe("round 5: what our words may count", () => {
  it("each price keeps to its own group, past a comma or an and", () => {
    const q = [
      "The fee for an Adult (19-64) is $10.00; and Youth (3-18) fee is $8.00.",
    ];
    const w = { when: { kind: "as_of" as const }, quotes: q };
    expect(claimProblems("Youth pay $8, and adults pay $10.", w)).toEqual([]);
  });
  it("a number with what it counts, in one sentence", () => {
    const q = ["About 500 people came last year. Only 20 spots are left."];
    const w = { when: { kind: "as_of" as const }, quotes: q };
    expect(claimProblems("There are 500 spots.", w).join(" ")).toMatch(
      /"500 spots" isn't printed in one quote sentence with "spot"/,
    );
    expect(claimProblems("There are 20 spots left.", w)).toEqual([]);
  });
});

describe("round 6: ranges, both ends checked", () => {
  const w = (q: string) => ({
    when: { kind: "on" as const, from: "2026-12-08" },
    quotes: [q],
  });
  it("a time range in our words needs both ends with their a.m./p.m.", () => {
    const am = w("Open Dec. 8, 2026, from 6 a.m. to 8 p.m. for open swim.");
    // Round 9: every hour we write carries its own a.m. or p.m.
    expect(claimProblems("Open Dec 8 from 6-8 pm.", am).join(" ")).toMatch(
      /"6" in .*: say a\.m\. or p\.m\./,
    );
    const pm = w("Open Dec. 8, 2026, from 6:00-8:00 p.m. for open swim.");
    expect(claimProblems("Open Dec 8 from 6-8 pm.", pm).join(" ")).toMatch(
      /say a\.m\. or p\.m\./,
    );
    expect(claimProblems("Open Dec 8 from 6 pm to 8 pm.", pm)).toEqual([]);
    expect(
      claimProblems("Open Dec 8 from 6 pm to 8 pm.", am).join(" "),
    ).toMatch(/"6 pm" isn't printed/);
  });
  it("never guesses a range that crosses noon, and 12 at night is midnight", () => {
    const q = w("Open Dec. 8, 2026, 11 a.m. to 1 p.m.");
    expect(claimProblems("Open Dec 8, 11-1 pm.", q).join(" ")).toMatch(
      /"11" in .*: say a\.m\. or p\.m\./,
    );
    expect(claimProblems("Open Dec 8, 11 am to 1 pm.", q)).toEqual([]);
    expect(timesIn("open 11-1 p.m.")).toEqual([]);
    expect(timesIn("until 12 at night")).toEqual([0]);
  });
  it("the last price keeps the rest of its clause", () => {
    const q = {
      when: { kind: "as_of" as const },
      quotes: ["Admission is $5 for adults; kids are $3."],
    };
    expect(claimProblems("It's $5 for adults and kids.", q).join(" ")).toMatch(
      /"\$5" isn't in your quotes for kids/,
    );
    expect(claimProblems("It's $5 for adults.", q)).toEqual([]);
  });
  it("ages as ranges: ours inside one the quotes give", () => {
    const q = {
      when: { kind: "as_of" as const },
      quotes: ["Camps for ages 3-5 and ages 10-12 open in June."],
    };
    expect(claimProblems("Camps for ages 3-12.", q).join(" ")).toMatch(
      /ages 3 to 12 aren't within/,
    );
    expect(claimProblems("Camps for ages 3-5.", q)).toEqual([]);
    expect(claimProblems("Camps for ages 4 to 5.", q).join(" ")).toMatch(
      /ages 4 to 5/,
    );
    expect(ageRangesIn("Youth (3-18) and Honored Citizen (80+)")).toEqual([
      [3, 18],
      [80, 99],
    ]);
  });
});

describe("round 7: the final review's cases", () => {
  const asOf = (q: string) => ({
    when: { kind: "as_of" as const },
    quotes: [q],
  });
  it("a quote's price never reaches a group named after it", () => {
    for (const [q, ours] of [
      [
        "Lessons are $45 for kids, and adults may watch from the stands.",
        "Lessons are $45 for adults.",
      ],
      [
        "Admission is $5 for kids and adults get in by donation.",
        "Adults pay $5.",
      ],
      [
        "Swim lessons cost $60 per child; adults must stay on deck.",
        "Adults pay $60.",
      ],
      [
        "Children ages 3-12 pay $8, adults pay what they can.",
        "Adults pay $8.",
      ],
    ])
      expect(claimProblems(ours, asOf(q)).join(" "), ours).toMatch(
        /isn't in your quotes for adults/,
      );
  });
  it("a time range however it's joined", () => {
    const w = {
      when: { kind: "on" as const, from: "2026-12-08" },
      quotes: ["Open Dec. 8, 2026, from 6 a.m. to 8 p.m."],
    };
    for (const ours of [
      "Open Dec 8 between 6 and 8 pm.",
      "Open Dec 8, 6 and 8 pm.",
      "Open Dec 8 from 6 to 8 in the evening.",
      "Open Dec 8 from 6 to 8 at night.",
      "Open Dec 8 from 6 on, until 8 pm.",
      "Open Dec 8 from 6 - until 8 pm.",
      "Open Dec 8 from 6 (to 8 pm).",
      "Open Dec 8 from 6-ish to 8 pm.",
    ])
      expect(claimProblems(ours, w).length, ours).toBeGreaterThan(0);
    expect(claimProblems("Open Dec 8 from 6 am to 8 pm.", w)).toEqual([]);
    // A page's own range, however it's joined, backs ours.
    for (const q of [
      "Open Dec. 8, 2026, between 6 and 8 p.m.",
      "Open Dec. 8, 2026, from 6 until 8 p.m.",
      "Open Dec. 8, 2026, from 6 to 8 in the evening.",
    ])
      expect(
        claimProblems("Open Dec 8 from 6 pm to 8 pm.", { ...w, quotes: [q] }),
        q,
      ).toEqual([]);
    expect(
      claimProblems("Open Dec 8, 2 sessions at 8 pm.", w).join(" "),
    ).not.toMatch(/say a\.m\./);
  });
  it("kids' ages for a price come from that price's own words", () => {
    const q = asOf("Kids ages 3-12 pay $5. Children under 3 skate free.");
    expect(claimProblems("Kids ages 3-12 skate free.", q).join(" ")).toMatch(
      /"free" isn't in your quotes for kids/,
    );
    expect(claimProblems("Kids ages 3-5 skate free.", q).join(" ")).toMatch(
      /"free" isn't in your quotes for kids/,
    );
    expect(claimProblems("Kids under 3 skate free.", q)).toEqual([]);
    expect(claimProblems("Kids ages 3-12 pay $5.", q)).toEqual([]);
  });
  it("an age range's ends are ones the quote prints", () => {
    const q = asOf("Camps for ages 3-18 open in June.");
    expect(claimProblems("Camps for ages 4-7.", q).join(" ")).toMatch(
      /ages 4 to 7 aren't within/,
    );
    expect(claimProblems("Camps for ages 3-18.", q)).toEqual([]);
  });
});

describe("round 8: the final review's cases", () => {
  const on = (q: string) => ({
    when: { kind: "on" as const, from: "2026-12-08" },
    quotes: [q],
  });
  const asOf = (q: string) => ({
    when: { kind: "as_of" as const },
    quotes: [q],
  });
  it("any bare hour joined to a time takes its a.m. or p.m.", () => {
    const w = on("Open Dec. 8, 2026, from 6 a.m. to 8 p.m.");
    for (const ours of [
      "Open Dec 8, 6 & 8 pm.",
      "Open Dec 8, 6&8 pm.",
      "Open Dec 8 from 6 up to 8 pm.",
      "Open Dec 8 from 6 'til 8 pm.",
      "Open Dec 8 at 6 / 8 pm.",
    ])
      expect(claimProblems(ours, w).length, ours).toBeGreaterThan(0);
    const list = on("Swim Dec. 8, 2026, at 6 a.m., 7 p.m. and 8 p.m.");
    expect(
      claimProblems("Swim Dec 8 at 6, 7 and 8 pm.", list).length,
    ).toBeGreaterThan(0);
    expect(claimProblems("Swim Dec 8 at 7 and 8 pm.", list).join(" ")).toMatch(
      /say a\.m\./,
    );
    expect(claimProblems("Swim Dec 8 at 7 pm and 8 pm.", list)).toEqual([]);
    // "10 to noon" is a bare hour; "10 a.m. to noon" says it.
    const noon = on("Open Dec. 8, 2026, from 10 a.m. to noon.");
    expect(
      claimProblems("Open Dec 8 from 10 to noon.", noon).join(" "),
    ).toMatch(/say a\.m\./);
    expect(claimProblems("Open Dec 8 from 10 am to noon.", noon)).toEqual([]);
    // Grades and dates aren't hours.
    expect(
      claimProblems(
        "Grades 1-5 on Dec 8 at 8 pm.",
        on("Grades 1-5 meet Dec. 8, 2026, at 8 p.m."),
      ),
    ).toEqual([]);
    expect(
      claimProblems(
        "Open Dec 8 for grades 1-5, 8 pm.",
        on("Open Dec. 8, 2026, for grades 1-5, 8 p.m."),
      ),
    ).toEqual([]);
    // A list of days before a time: still days.
    expect(
      claimProblems("Closed Dec 6, 7 and 8; 9 am on Dec 9.", {
        when: { kind: "on" as const, from: "2026-12-09" },
        quotes: ["Closed Dec. 6, 7 and 8, 2026; open Dec. 9 at 9 a.m."],
      }),
    ).toEqual([]);
  });
  it("a date's day is never an hour", () => {
    expect(timesIn("Open Dec. 1 until 3 p.m.")).toEqual([15 * 60]);
    expect(timesIn("Story time Dec. 2 and 4 p.m.")).toEqual([16 * 60]);
    expect(timesIn("Open Dec. 1 to 3 p.m.")).toEqual([15 * 60]);
    expect(timesIn("Closed Dec 6, 7 and 8; open 9 a.m.")).toEqual([9 * 60]);
    const eve = {
      when: { kind: "on" as const, from: "2026-12-24" },
      quotes: ["Open Dec. 24, 2026, until 2 p.m."],
    };
    expect(claimProblems("Closes at 2 pm on Dec 24.", eve)).toEqual([]);
    expect(timesIn("Open Dec. 31 through 5 p.m.")).toEqual([17 * 60]);
    // Ours: a date before "until 3 pm" isn't a range start.
    expect(claimProblems("Open Dec 24 until 2 pm.", eve).join(" ")).not.toMatch(
      /crosses|time range/,
    );
  });
  it("kids' ages are never borrowed from another price", () => {
    expect(
      claimProblems(
        "Kids ages 13-17 skate free.",
        asOf("Kids skate free. Ages 13-17 pay $5."),
      ).join(" "),
    ).toMatch(/"free" isn't in your quotes for kids/);
    expect(
      claimProblems(
        "Kids 6 and up swim free.",
        asOf("Kids swim free. Kids 6 and up need a swim test."),
      ).join(" "),
    ).toMatch(/"free" isn't in your quotes for kids/);
    expect(
      claimProblems(
        "Kids ages 3-12 pay $5.",
        asOf("Youth (3-12): $5 a session."),
      ),
    ).toEqual([]);
  });
  it("a quote's price list keeps its groups, and stops at the first other word", () => {
    expect(
      claimProblems(
        "It's $5 for kids and adults.",
        asOf("Admission is $5 for kids and adults."),
      ),
    ).toEqual([]);
    expect(
      claimProblems("Seniors pay $8.", asOf("It's $8 for adults or seniors.")),
    ).toEqual([]);
    expect(
      claimProblems(
        "Adults pay $5.",
        asOf("Admission is $5 for kids and adults get in by donation."),
      ).join(" "),
    ).toMatch(/for adults/);
  });
});

describe("round 9: the final review's cases", () => {
  const asOf = (q: string) => ({
    when: { kind: "as_of" as const },
    quotes: [q],
  });
  const on = (from: string, q: string) => ({
    when: { kind: "on" as const, from },
    quotes: [q],
  });
  it("the group before the next price is that price's label", () => {
    for (const [q, ours, who] of [
      ["Tickets: kids $5, adults $10.", "Adults pay $5.", "adults"],
      ["Tickets: adults $10, kids $5.", "Kids pay $10.", "kids"],
      [
        "Admission is $5 for kids, adults $10.",
        "Adults get in for $5.",
        "adults",
      ],
      ["Drop-in: youth $6, adults $9, seniors $7.", "Adults pay $6.", "adults"],
      ["Kids $5; adults $10.", "Adults pay $5.", "adults"],
      ["Kids $5, families $20.", "Families pay $5.", "families"],
      ["Kids swim for $3 or adults $6.", "Adults swim for $3.", "adults"],
      ["Skating is $5 for kids, $10 for adults.", "Kids pay $10.", "kids"],
    ])
      expect(claimProblems(ours, asOf(q)).join(" "), q).toMatch(
        new RegExp(`isn't in your quotes for ${who}`),
      );
    expect(
      claimProblems(
        "It's $5 for kids and adults.",
        asOf("Admission is $5 for kids and adults."),
      ),
    ).toEqual([]);
    expect(
      claimProblems("Seniors pay $8.", asOf("It's $8 for adults or seniors.")),
    ).toEqual([]);
    expect(
      claimProblems("Adults pay $45.", asOf("Lessons cost $45 for adults.")),
    ).toEqual([]);
    expect(
      claimProblems(
        "Kids 12 and under pay $6.",
        asOf("It's $6 for kids 12 and under."),
      ),
    ).toEqual([]);
  });
  it("a number that could be a day or an hour is an hour", () => {
    for (const [from, q, ours] of [
      [
        "2026-12-24",
        "Open Dec. 24, 2026, 6 a.m. until 2 p.m.",
        "Open Dec 24, 9 in the morning until 2 pm.",
      ],
      [
        "2026-12-24",
        "Skate Dec. 24, 2026, 7 p.m. to 8 p.m.",
        "Skate Dec 24, 6 to 8 in the evening.",
      ],
      [
        "2026-12-12",
        "Doors open Dec. 12, 2026, at 6 o'clock.",
        "Doors open Dec 12, 5 o'clock.",
      ],
      [
        "2026-12-12",
        "Santa visits Saturday, Dec. 12, 2026, at 11 a.m.",
        "Santa visits Saturday, Dec 12, 10 in the morning.",
      ],
      [
        "2026-12-24",
        "Open Dec. 24, 2026, 9 a.m. until 2 p.m.",
        "Open Dec 24, 9 until 2 in the afternoon.",
      ],
    ])
      expect(claimProblems(ours, on(from, q)).length, ours).toBeGreaterThan(0);
  });
  it("every hour we write carries its own a.m. or p.m.", () => {
    const w = on(
      "2026-12-24",
      "Open Dec. 24, 2026, 9 a.m. to 2 p.m.; skate 6 p.m. to 10 p.m.",
    );
    for (const ours of [
      "Open Dec 24 from 9 to 2.",
      "Open Dec 24 from noon to 4.",
      "Skate Dec 24, 6 pm to 10.",
      "Skate Dec 24 from 6 until about 8 pm.",
      "Skate Dec 24 from 6 at The Pavilion to 8 pm.",
      "Open Dec 24, 9 until close at 2 pm.",
    ])
      expect(claimProblems(ours, w).join(" "), ours).toMatch(
        /say a\.m\. or p\.m\./,
      );
    expect(claimProblems("Open Dec 24, 9 a.m. to 2 p.m.", w)).toEqual([]);
    expect(
      claimProblems(
        "Open Dec 24, noon to 3 p.m.",
        on("2026-12-24", "Open Dec. 24, 2026, noon to 3 p.m."),
      ),
    ).toEqual([]);
    expect(
      claimProblems(
        "Open Dec 24, 10 a.m. to noon.",
        on("2026-12-24", "Open Dec. 24, 2026, 10 a.m. to noon."),
      ),
    ).toEqual([]);
    // "6:10" is one time, not a 10.
    expect(
      claimProblems(
        "Doors Dec 24 at 6:10 pm.",
        on("2026-12-24", "Doors open Dec. 24, 2026, at 6:10 p.m."),
      ),
    ).toEqual([]);
    expect(
      claimProblems(
        "Open Dec 24, 9 pm to midnight.",
        on("2026-12-24", "Open Dec. 24, 2026, 9 p.m. to midnight."),
      ),
    ).toEqual([]);
  });
  it("a day range before a time keeps its days", () => {
    expect(
      claimProblems("Open Dec 6-8, 10 am to 2 pm.", {
        when: { kind: "range" as const, from: "2026-12-06", to: "2026-12-08" },
        quotes: ["Open Dec. 6-8, 2026, 10 a.m. to 2 p.m."],
      }),
    ).toEqual([]);
  });
  it("open on a day the page says it's closed, or closed when it's open", () => {
    expect(
      claimProblems(
        "The rink opens Dec 24.",
        on("2026-12-24", "The rink is closed Dec. 24, 2026."),
      ).join(" "),
    ).toMatch(/"Dec 24" is open in your words, and the page says closed/);
    expect(
      claimProblems(
        "The rink is closed Dec 24.",
        on("2026-12-24", "Open Dec. 24, 2026, until 2 p.m."),
      ).join(" "),
    ).toMatch(/"Dec 24" is closed in your words, and the page says open/);
    expect(
      claimProblems(
        "It closes at 2 pm on Dec 24.",
        on("2026-12-24", "Open Dec. 24, 2026, until 2 p.m."),
      ),
    ).toEqual([]);
    // "after Dec 18" is the other side of the day.
    expect(
      claimProblems(
        "It opens again after Dec 18.",
        on(
          "2026-12-18",
          "The playground will be closed through Dec. 18, 2026.",
        ),
      ),
    ).toEqual([]);
  });
  it("a closure's start and end are printed together", () => {
    const item = (q: string[]): FactsInput => ({
      topic: "closure",
      town: "Bend",
      when: { kind: "range", from: "2026-12-14", to: "2026-12-18" },
      quotes: q,
      anyTown: false,
    });
    const apart = [
      "The parking lot will be closed starting Dec. 14, 2026, for paving.",
      "Crews expect paving to wrap up by Dec. 18, 2026, weather permitting.",
    ];
    expect(factsProblem(item(apart), page(apart.join(" ")), SLOT)).toMatch(
      /isn't printed in one quote sentence/,
    );
    const together = [
      "The parking lot will be closed Dec. 14 through Dec. 18, 2026, for paving.",
    ];
    expect(
      factsProblem(item(together), page(together.join(" ")), SLOT),
    ).toBeNull();
  });
});

describe("round 10: the final review's cases", () => {
  const on = (from: string, q: string) => ({
    when: { kind: "on" as const, from },
    quotes: [q],
  });
  const asOf = (q: string) => ({
    when: { kind: "as_of" as const },
    quotes: [q],
  });
  it("every day we name is printed, and a range is the page's own", () => {
    const closed = {
      when: { kind: "range" as const, from: "2026-12-14", to: "2026-12-18" },
      quotes: ["The lot is closed Dec. 14 through Dec. 18, 2026, for paving."],
    };
    expect(claimProblems("Closed Dec 14-16.", closed).join(" ")).toMatch(
      /don't print that range/,
    );
    expect(claimProblems("Closed Dec 14 to 19.", closed).join(" ")).toMatch(
      /Dec 19 isn't a story date/,
    );
    expect(
      claimProblems("Closed Dec 14 through 22.", closed).join(" "),
    ).toMatch(/Dec 22 isn't a story date/);
    expect(claimProblems("Closed Dec 14 to 18.", closed)).toEqual([]);
    expect(
      claimProblems(
        "Camp: Dec 21-24.",
        on("2026-12-21", "Camp runs Dec. 21, 2026, at the center."),
      ).join(" "),
    ).toMatch(/Dec 22, Dec 23, Dec 24 isn't a story date/);
    expect(
      claimProblems(
        "Skate Dec 12 and 19.",
        on("2026-12-12", "Skate night is Dec. 12, 2026."),
      ).join(" "),
    ).toMatch(/Dec 19 isn't a story date/);
    // The page's own range prints every day in it, and its last day.
    expect(quotePrintsDate("Closed Dec. 14-18, 2026", "2026-12-18")).toBe(true);
    expect(
      claimProblems(
        "Still closed Dec 16.",
        asOf("Closed Dec. 14-18, 2026, for paving."),
      ),
    ).toEqual([]);
  });
  it("open or closed, date by date", () => {
    const eve = on(
      "2026-12-24",
      "Open Dec. 24, 2026, 6 a.m. to 2 p.m.; closed Dec. 25.",
    );
    expect(claimProblems("Open Dec 25.", eve).join(" ")).toMatch(
      /"Dec 25" is open in your words, and the page says closed/,
    );
    expect(claimProblems("Closed Dec 25.", eve)).toEqual([]);
    expect(claimProblems("Open Dec 24.", eve)).toEqual([]);
    const re = on(
      "2026-12-25",
      "The rink is closed Dec. 25, 2026, and reopens Dec. 26 at noon.",
    );
    expect(claimProblems("The rink is closed Dec 26.", re).join(" ")).toMatch(
      /"Dec 26" is closed in your words/,
    );
    expect(claimProblems("It reopens Dec 26.", re)).toEqual([]);
    expect(
      claimProblems(
        "Closed Dec 25, open Dec 26.",
        on("2026-12-25", "Open Dec. 25, 2026; closed Dec. 26."),
      ).length,
    ).toBe(2);
    expect(
      claimProblems(
        "No skating Dec 24.",
        on("2026-12-24", "Open skate Dec. 24, 2026, until 2 p.m."),
      ).join(" "),
    ).toMatch(/is closed in your words/);
  });
  it("a range's ends, and a time's subject, from one piece", () => {
    const swim = on(
      "2026-12-08",
      "Open Dec. 8, 2026: lap swim 6 a.m. to 9 a.m.; family swim noon to 2 p.m.",
    );
    expect(
      claimProblems("Open Dec 8, 6 a.m. to 2 p.m.", swim).join(" "),
    ).toMatch(/two ends aren't printed together/);
    expect(claimProblems("Lap swim Dec 8, 6 a.m. to 9 a.m.", swim)).toEqual([]);
    const show = on(
      "2026-12-08",
      "On Dec. 8, 2026, doors open at 5 p.m.; the show starts at 6 p.m.",
    );
    expect(
      claimProblems("The show starts at 5 pm on Dec 8.", show).join(" "),
    ).toMatch(/prints that time for something else/);
    expect(claimProblems("Doors open at 5 pm on Dec 8.", show)).toEqual([]);
  });
  it("more hour words, and no half past", () => {
    const w = on("2026-12-08", "Open Dec. 8, 2026, at 6 p.m.");
    for (const ours of [
      "Open Dec 8 after 6.",
      "Open Dec 8 around 6.",
      "Open Dec 8 @ 6.",
      "Open Dec 8 at 6ish.",
      "Open Dec 8, half past 6 pm.",
    ])
      expect(claimProblems(ours, w).length, ours).toBeGreaterThan(0);
  });
  it("a price's condition is in our words too", () => {
    expect(
      claimProblems(
        "Kids skate free.",
        asOf("Kids skate free with a paying adult."),
      ).join(" "),
    ).toMatch(/"free" isn't in your quotes/);
    expect(
      claimProblems(
        "Kids skate free with a paying adult.",
        asOf("Kids skate free with a paying adult."),
      ),
    ).toEqual([]);
    expect(
      claimProblems("Swim for $5.", asOf("Swim is $5 for members.")).join(" "),
    ).toMatch(/"\$5" isn't in your quotes/);
    expect(
      claimProblems("Members swim for $5.", asOf("Swim is $5 for members.")),
    ).toEqual([]);
  });
  it("a time and its day stay one sentence", () => {
    expect(
      clausesOf("Santa steps off at 11 a.m. Saturday, Dec. 12, at the park."),
    ).toHaveLength(1);
    expect(
      claimProblems(
        "Santa arrives at 11 am on Dec 12.",
        on(
          "2026-12-12",
          "Santa steps off at 11 a.m. Saturday, Dec. 12, 2026, at the park.",
        ),
      ),
    ).toEqual([]);
  });
  it("kids' ages in the page's own words, and two days at one time", () => {
    expect(
      claimProblems("Kids pay $5.", asOf("Kids 3-12 pay $5.")).join(" "),
    ).toMatch(/for kids/);
    expect(
      claimProblems("Kids 3-12 pay $5.", asOf("Kids 3-12 pay $5.")),
    ).toEqual([]);
    expect(
      claimProblems(
        "Story time Dec 5 and 6 at 6 p.m.",
        on("2026-12-05", "Story time is Dec. 5 and 6, 2026, at 6 p.m."),
      ),
    ).toEqual([]);
  });
});

describe("round 11: the final review's cases", () => {
  const on = (from: string, q: string) => ({
    when: { kind: "on" as const, from },
    quotes: [q],
  });
  const asOf = (q: string) => ({
    when: { kind: "as_of" as const },
    quotes: [q],
  });
  it("an hours listing's rows never lend each other a time", () => {
    for (const [from, q, ours] of [
      [
        "2026-12-26",
        "Juniper Swim & Fitness Center holiday hours: Dec. 26: 1-4 p.m. Dec. 27: 10 a.m.-6 p.m.",
        "Juniper is open Dec 26, 10:00 a.m. to 4:00 p.m.",
      ],
      [
        "2026-12-24",
        "Juniper holiday hours: Thursday, Dec. 24: 8 a.m.-2 p.m. Thursday, Dec. 31: 5:30 a.m.-6 p.m.",
        "Juniper opens at 5:30 a.m. on Thursday, Dec 24.",
      ],
      [
        "2026-12-24",
        "The Pavilion: Dec. 24, 10 a.m.-2 p.m. Dec. 31, 10 a.m.-6 p.m. Jan. 1, closed.",
        "The Pavilion closes at 6:00 p.m. on Dec 24.",
      ],
      [
        "2026-12-24",
        "Public skating at The Pavilion: Dec. 24, 1 p.m.-4 p.m. Dec. 26, 10 a.m.-4 p.m.",
        "Public skating starts at 10:00 a.m. on Dec 24.",
      ],
    ])
      expect(claimProblems(ours, on(from, q)).length, ours).toBeGreaterThan(0);
    expect(
      claimProblems(
        "Santa arrives at 11 am on Dec 12.",
        on(
          "2026-12-12",
          "Santa steps off at 11 a.m. Saturday, Dec. 12, 2026, at the park.",
        ),
      ),
    ).toEqual([]);
    expect(
      claimProblems(
        "Juniper is open 5:30 a.m. to 2:00 p.m. on Dec 24.",
        on(
          "2026-12-24",
          "Juniper holiday hours: Dec. 24: 5:30 a.m.-2 p.m. Dec. 25: Closed.",
        ),
      ),
    ).toEqual([]);
  });
  it("one piece: a time with its own subject, a range with both ends", () => {
    expect(
      claimProblems(
        "On Dec 8, doors open at 7:00 p.m. and the show starts at 6:00 p.m.",
        on(
          "2026-12-08",
          "On Dec. 8, 2026, doors open at 6 p.m., show at 7 p.m.",
        ),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      claimProblems(
        "Sign-ups open at 8:00 a.m. on Dec 8.",
        on(
          "2026-12-08",
          "On Dec. 8, 2026, doors open at 8 a.m., and online registration opens at 6 a.m.",
        ),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      claimProblems(
        "Juniper is open Dec 24 from 9:00 a.m. to 6:00 p.m.",
        on(
          "2026-12-24",
          "Juniper is open Dec. 24 from 9 a.m.-2 p.m. and Dec. 31 from 5:30 a.m.-6 p.m.",
        ),
      ).length,
    ).toBeGreaterThan(0);
  });
  it("a second date starts its own piece, and a listed day keeps its year", () => {
    expect(
      claimProblems(
        "Juniper is open Dec 24 from 9:00 a.m. to 6:00 p.m.",
        on(
          "2026-12-24",
          "Juniper is open Dec. 24 from 9 a.m. to 2 p.m. or Dec. 31 from 5:30 a.m. to 6 p.m.",
        ),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      claimProblems("Closed Dec 14-18.", {
        when: { kind: "range" as const, from: "2026-12-14", to: "2026-12-18" },
        quotes: ["The lot is closed Dec. 7 and Dec. 14, 2026 - Dec. 18."],
      }),
    ).toEqual([]);
  });
  it("more conditions on a price", () => {
    expect(
      claimProblems(
        "Santa photos are free.",
        asOf("Santa photos are free with paid admission."),
      ).join(" "),
    ).toMatch(/"free" isn't in your quotes/);
    expect(
      claimProblems(
        "Kids skate free.",
        asOf("Kids skate free with an adult skater."),
      ).join(" "),
    ).toMatch(/"free" isn't in your quotes/);
    expect(
      claimProblems(
        "Entry is free.",
        asOf("Entry is free with a donation."),
      ).join(" "),
    ).toMatch(/"free" isn't in your quotes/);
    expect(
      claimProblems(
        "Admission is $10 for adults and $5 for kids.",
        asOf("Admission is $10 for adults and $5 for kids."),
      ),
    ).toEqual([]);
  });
  it("a day with hours is open", () => {
    expect(
      claimProblems(
        "Juniper is closed Dec 31.",
        on("2026-12-31", "Holiday hours: Dec. 31: 5:30 a.m.-6 p.m."),
      ).join(" "),
    ).toMatch(/"Dec 31" is closed in your words, and the page says open/);
  });
  it("until and between are ranges, and an except day isn't in one", () => {
    const gap = {
      when: { kind: "range" as const, from: "2026-12-14", to: "2026-12-18" },
      quotes: ["The lot is closed Dec. 14-16, 2026, and Dec. 18 for paving."],
    };
    expect(
      claimProblems("Closed from Dec 14 until Dec 18.", gap).join(" "),
    ).toMatch(/Dec 17 isn't a story date|don't print that range/);
    expect(
      claimProblems("Closed between Dec 14 and Dec 18.", gap).join(" "),
    ).toMatch(/Dec 17 isn't a story date|don't print that range/);
    expect(
      claimProblems(
        "Still closed Dec 16.",
        asOf("Closed Dec. 14-18, 2026, except Dec. 16."),
      ).join(" "),
    ).toMatch(/Dec 16|isn't the story's date/);
  });
  it("a range's days with their weekdays and years", () => {
    expect(
      claimProblems("Closed Dec 14-18.", {
        when: { kind: "range" as const, from: "2026-12-14", to: "2026-12-18" },
        quotes: [
          "The lot is closed Monday, Dec. 14 through Friday, Dec. 18, for paving.",
        ],
      }),
    ).toEqual([]);
    expect(
      claimProblems("No school Dec 21 to Jan 1.", {
        when: { kind: "range" as const, from: "2026-12-21", to: "2027-01-01" },
        quotes: ["Winter break: Dec. 21, 2026 - Jan. 1, 2027, no school."],
      }),
    ).toEqual([]);
    expect(
      claimProblems("Closed Dec 28 to Jan 3.", {
        when: { kind: "range" as const, from: "2026-12-28", to: "2027-01-03" },
        quotes: ["The rink is closed Dec. 28, 2026 through Jan. 3, 2027."],
      }),
    ).toEqual([]);
  });
  it("open or closed: the nearest word, and both in one piece is skipped", () => {
    // No open or closed word in the date's piece: the nearest before it.
    expect(
      claimProblems(
        "Open on Dec 24, at the rink.",
        on("2026-12-24", "Closed for the holiday: Dec. 24."),
      ).join(" "),
    ).toMatch(/is open in your words, and the page says closed/);
    // Both words in the date's own piece: not compared.
    expect(
      claimProblems(
        "Open Dec 24.",
        on("2026-12-24", "Closed mornings but open Dec. 24 afternoons."),
      ),
    ).toEqual([]);
  });
});
