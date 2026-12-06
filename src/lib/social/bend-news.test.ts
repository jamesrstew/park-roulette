import { describe, expect, it } from "vitest";
import { coverHeight, newsFits } from "@/components/social/news-fit";
import { CONTENT } from "@/components/social/fit";
import {
  BendNewsDraft,
  bannedTopic,
  composeBendNews,
  HEADLINE_MAX,
  itemHolds,
  NEWS_MAX,
  type NewsDeps,
  type NewsPage,
  newsTitle,
  personLike,
  quotePrintsDate,
  sharedRun,
  specProblems,
  sourceFor,
  townsNamed,
  validateBendNews,
  WHAT_MAX,
  whenLabel,
  whenProblem,
} from "./bend-news";
import type { NewsItem } from "./bend-news-types";
import { slotFor } from "./model";

const SLOT = "2026-12-07";
const { publishAt } = slotFor("bend_news", SLOT);
const at = { slotDate: SLOT, publishAt, checkDay: "2026-12-06" };

const REG_URL =
  "https://www.bendparksandrec.org/registration-opens-dec-8-for-winter-and-spring-recreation-programs/";
const BOAT_URL =
  "https://www.bendparksandrec.org/work-begins-to-replace-boat-at-harmon-park/";
const SKATE_URL =
  "https://www.bendparksandrec.org/ice-season-opens-at-the-pavilion/";
const LIB_URL = "https://www.deschuteslibrary.org/kids/programs";

/** The pages as our fetcher would read them (text only). */
const PAGES: Record<string, string> = {
  [REG_URL]:
    "Registration opens Dec. 8 for winter and spring recreation programs December 5, 2026 Bend Park and Recreation District is opening registration for winter and spring recreation programs and sports leagues on Tuesday, Dec. 8. Registration opens at 6 a.m. on Dec. 8, including the virtual waiting room. This includes no-school day camps (including spring break), art, crafts, ice skating, technology, fitness, outdoors, cooking and more. Said Pat Example, recreation manager.",
  [BOAT_URL]:
    "Bend Park and Recreation District is taking steps to add a new boat-themed piece of playground equipment at Harmon Park. Design concepts are expected to be available for community review and feedback by the end of 2026, with installation tentatively planned for summer 2027.",
  [SKATE_URL]:
    "The ice sheet is ready for the 2026-27 season at The Pavilion. All public skate sessions are drop-in with rental skates available and no reservation needed. Youth (3-18) fee is $8.00. Children under 3 are free with paying adult.",
  [LIB_URL]:
    "Dec 22 Story Time Music, Movement & Stories 10:30 AM - 11:00 AM La Pine Library - Community Room. Dec 15 Lego Club at the Redmond Library for kids 6 to 11.",
};

const page = (text: string, status = 200): NewsPage => ({ status, text });

function deps(over: Partial<NewsDeps> = {}): NewsDeps {
  return {
    // Query strings and fragments reach the same page (distinct URLs per item).
    fetch: async (url) => {
      const bare = url.replace(/[?#].*$/, "");
      return PAGES[bare] ? page(PAGES[bare]) : page("", 404);
    },
    venues: [],
    recent: [],
    tips: [],
    issueUrls: new Set(),
    eventUrls: new Set(),
    ...over,
  };
}

const reg = {
  topic: "registration",
  town: "Bend",
  headline: "Winter and spring sign-ups open Tuesday",
  what: "Swim lessons, skating and no-school day camps for January to June. Sign-ups open at 6 am.",
  when: { kind: "on", from: "2026-12-08" },
  source: {
    url: REG_URL,
    quotes: [
      "Registration opens at 6 a.m. on Dec. 8, including the virtual waiting room",
      "This includes no-school day camps (including spring break), art, crafts, ice skating",
    ],
  },
};
const boat = {
  topic: "park_project",
  town: "Bend",
  headline: "Harmon Park is getting a new boat",
  what: "Designs for a new boat play structure go up for families to rank by year's end. Building is planned for summer 2027.",
  when: { kind: "as_of" },
  source: {
    url: BOAT_URL,
    quotes: [
      "taking steps to add a new boat-themed piece of playground equipment at Harmon Park.",
    ],
  },
};
const skate = {
  topic: "opening",
  town: "Bend",
  headline: "Drop-in skating is on at The Pavilion",
  what: "Public skate sessions need no reservation, and rental skates are there. Youth pay $8.",
  when: { kind: "as_of" },
  source: {
    url: SKATE_URL,
    quotes: [
      "All public skate sessions are drop-in with rental skates available and no reservation needed.",
      "The ice sheet is ready for the 2026-27 season at The Pavilion",
    ],
  },
};

const draft = (items: unknown[], extra: Record<string, unknown> = {}) =>
  BendNewsDraft.parse({
    type: "bend_news",
    week_of: SLOT,
    items,
    ...extra,
  });

const check = (items: unknown[], d: Partial<NewsDeps> = {}) =>
  validateBendNews(draft(items), at, deps(d));

describe("primary sources", () => {
  it("accepts the agencies and districts, and only them", () => {
    expect(sourceFor(REG_URL)?.name).toBe("Bend Park & Recreation District");
    expect(sourceFor("https://www.blschools.org/x")?.name).toBe(
      "Bend-La Pine Schools",
    );
    expect(sourceFor("https://www.oregon.gov/odot/pages/x.aspx")?.name).toBe(
      "Oregon Department of Transportation",
    );
    // A state site's other agencies, the newsletters, news sites: no.
    expect(sourceFor("https://www.oregon.gov/oha/x")).toBeNull();
    expect(sourceFor("https://bendbuzz.com/events/x")).toBeNull();
    expect(sourceFor("https://bendfamilyloop.beehiiv.com/p/x")).toBeNull();
    expect(sourceFor("https://www.bendbulletin.com/x")).toBeNull();
    expect(sourceFor("http://www.bendparksandrec.org/x")).toBeNull();
  });
  it("accepts a catalog venue's own site, for its own town", () => {
    const v = [
      {
        hosts: new Set(["highdesertmuseum.org"]),
        name: "High Desert Museum",
        town: "Bend",
      },
    ];
    expect(sourceFor("https://highdesertmuseum.org/x", v)).toMatchObject({
      name: "High Desert Museum",
      towns: ["Bend"],
    });
  });
});

describe("the words", () => {
  it("finds banned topics", () => {
    expect(bannedTopic("Police closed the trail after a crash")).toMatch(
      /crime/,
    );
    expect(bannedTopic("A hiker died near the lake")).toMatch(/death/);
    expect(bannedTopic("Vote yes on the parks levy")).toMatch(/politics/);
    expect(bannedTopic("New pickleball courts open Saturday")).toBeNull();
  });
  it("spots a person's name, not a place", () => {
    expect(personLike("Ken Lehto built it in 1974")).toEqual(["Ken Lehto"]);
    expect(personLike("Harmon Park and The Pavilion")).toEqual([]);
    expect(personLike("Juniper Swim & Fitness Center opens")).toEqual([]);
    expect(personLike("Bend-La Pine Schools is off Dec 21")).toEqual([]);
    expect(personLike("On Tuesday, Dec 8 at 6 am")).toEqual([]);
  });
  it("reads towns, but not the district's name", () => {
    expect(townsNamed("Bend-La Pine Schools is off")).toEqual([]);
    expect(townsNamed("New in Redmond and Bend")).toEqual(["Bend", "Redmond"]);
  });
  it("finds a shared run of words", () => {
    expect(
      sharedRun(
        "Sign-ups for winter and spring recreation programs open Tuesday",
        PAGES[REG_URL],
      ),
    ).toBe("for winter and spring recreation programs");
    expect(sharedRun(reg.what, PAGES[REG_URL])).toBeNull();
  });
  it("needs the month and day for a date", () => {
    expect(quotePrintsDate("opens at 6 a.m. on Dec. 8", "2026-12-08")).toBe(
      true,
    );
    expect(
      quotePrintsDate("Monday, December 21 Winter Break", "2026-12-21"),
    ).toBe(true);
    expect(quotePrintsDate("12/8 at the library", "2026-12-08")).toBe(true);
    // A weekday alone never proves a date.
    expect(quotePrintsDate("opens Tuesday", "2026-12-08")).toBe(false);
    expect(quotePrintsDate("Dec. 18 only", "2026-12-08")).toBe(false);
  });
});

describe("dates", () => {
  it("labels them", () => {
    expect(whenLabel({ kind: "on", from: "2026-12-08" }, SLOT)).toBe(
      "Tue, Dec 8",
    );
    expect(
      whenLabel({ kind: "range", from: "2026-12-21", to: "2027-01-01" }, SLOT),
    ).toBe("Dec 21 to Jan 1");
    expect(whenLabel({ kind: "as_of" }, SLOT)).toBe("As of Dec 7");
    expect(whenLabel({ kind: "starts", from: "2026-12-01" }, SLOT)).toBe(
      "Since Dec 1",
    );
    expect(whenLabel({ kind: "by", from: "2026-12-11" }, SLOT)).toBe(
      "By Fri, Dec 11",
    );
  });
  it("refuses stale and far-off dates", () => {
    expect(whenProblem({ kind: "on", from: "2026-12-04" }, SLOT)).toMatch(
      /passed/,
    );
    expect(whenProblem({ kind: "until", to: "2026-12-06" }, SLOT)).toMatch(
      /passed/,
    );
    expect(whenProblem({ kind: "starts", from: "2026-11-01" }, SLOT)).toMatch(
      /as_of/,
    );
    expect(whenProblem({ kind: "on", from: "2027-06-01" }, SLOT)).toMatch(
      /90 days/,
    );
    expect(whenProblem({ kind: "as_of" }, SLOT)).toBeNull();
  });
});

describe("validateBendNews", () => {
  it("passes three Bend items checked on their pages", async () => {
    const r = await check([reg, boat, skate]);
    expect(r.errors).toEqual([]);
    expect(r.cut).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.spec?.caption).toMatch(
      /^Bend family news for the week of Dec 7\./,
    );
    expect(r.spec?.caption).toContain(
      "Source: Bend Park & Recreation District.",
    );
    expect(r.spec?.facts.news?.items[0].source.quotes).toEqual(
      reg.source.quotes,
    );
    // Never "breaking", and nothing is "Just in" without proof.
    expect(r.spec?.caption).not.toMatch(/breaking/i);
    expect(r.items?.every((x) => !x.isNew)).toBe(true);
  });

  it("cuts an item with no primary source", async () => {
    const r = await check([
      reg,
      boat,
      skate,
      {
        ...reg,
        headline: "Sign-ups for a new class open Tuesday",
        source: { ...reg.source, url: "https://bendbuzz.com/events/sign-ups" },
      },
    ]);
    expect(r.cut.join(" ")).toMatch(/bendbuzz\.com isn't a primary source/);
    expect(r.ok).toBe(true);
  });

  it("cuts an item whose quote isn't on the page", async () => {
    const r = await check(
      [
        reg,
        boat,
        skate,
        {
          ...boat,
          headline: "The boat is coming back to the park",
          source: {
            url: BOAT_URL.replace("harmon", "harmon-2"),
            quotes: boat.source.quotes,
          },
        },
        {
          ...skate,
          headline: "Skating lessons have openings this week",
          source: {
            url: SKATE_URL + "?x=1",
            quotes: ["Skate lessons have open spots this week for kids."],
          },
        },
      ].slice(0, 5),
    );
    expect(r.cut).toHaveLength(2);
    expect(r.cut[0]).toMatch(/answered 404/);
    expect(r.cut[1]).toMatch(/isn't on .* any more/);
  });

  it("needs every date printed in a quote", async () => {
    const r = await check([
      {
        ...reg,
        source: {
          ...reg.source,
          quotes: [
            "This includes no-school day camps (including spring break)",
          ],
        },
      },
      boat,
      skate,
    ]);
    expect(r.cut.join(" ")).toMatch(/no quote prints 2026-12-08/);
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/Only 2 items held up/);
  });

  it("refuses banned topics, names and dashes", async () => {
    const r = await check([
      {
        ...reg,
        what: "Pat Example says sign-ups open at 6 am, so log in early.",
      },
      { ...boat, headline: "Police reopen Harmon Park" },
      { ...skate, what: "Drop in any day — rental skates are there for kids." },
    ]);
    const all = r.errors.join(" ");
    expect(all).toMatch(/"Pat Example" reads like a person's name/);
    expect(all).toMatch(/crime or courts/);
    expect(all).toMatch(/no dashes/);
    expect(r.ok).toBe(false);
  });

  it("never calls another town's news Bend", async () => {
    // A Bend item names only Bend.
    const r = await check([
      reg,
      {
        ...boat,
        what: "A new boat play structure, like the one in Redmond, is planned for summer 2027.",
      },
      skate,
    ]);
    expect(r.errors.join(" ")).toMatch(/names Redmond, but it's a Bend item/);
    const r2 = await check([
      reg,
      boat,
      skate,
      {
        topic: "library",
        town: "Redmond",
        headline: "Lego Club meets at the Redmond Library",
        what: "Kids 6 to 11 build together at the library in Bend.",
        when: { kind: "on", from: "2026-12-15" },
        source: {
          url: LIB_URL,
          quotes: ["Dec 15 Lego Club at the Redmond Library for kids 6 to 11."],
        },
      },
    ]);
    expect(r2.errors.join(" ")).toMatch(/says Bend, but it's a Redmond item/);
  });

  it("cuts a town its source doesn't speak for or its quotes don't name", async () => {
    const r = await check([
      reg,
      boat,
      skate,
      {
        ...skate,
        town: "Redmond",
        headline: "Drop-in skating at a rink",
        what: "Public skate sessions need no reservation.",
        source: { ...skate.source, url: SKATE_URL + "?r" },
      },
      {
        topic: "library",
        town: "Sisters",
        headline: "Story time with music and movement",
        what: "Stories, songs and moving around for ages 3 to 5.",
        when: { kind: "on", from: "2026-12-22" },
        source: {
          url: LIB_URL,
          quotes: [
            "Dec 22 Story Time Music, Movement & Stories 10:30 AM - 11:00 AM La Pine Library",
          ],
        },
      },
    ]);
    expect(r.cut.join(" ")).toMatch(/doesn't speak for Redmond/);
    expect(r.cut.join(" ")).toMatch(/don't name Sisters/);
  });

  it("refuses words lifted from a newsletter or the source page", async () => {
    const r = await check([reg, boat, skate], {
      tips: [
        {
          ref: "issue:1",
          text: "Heads up! Swim lessons, skating and no-school day camps for January to June go on sale Tuesday.",
        },
      ],
    });
    expect(r.errors.join(" ")).toMatch(/too close to a newsletter's words/);
    const r2 = await check([
      { ...reg, what: "Registration opens at 6 a.m. on Dec. 8, so be ready." },
      boat,
      skate,
    ]);
    expect(r2.errors.join(" ")).toMatch(/the source's own wording/);
  });

  it("needs three items and two in Bend", async () => {
    const lib = {
      topic: "library",
      town: "La Pine",
      headline: "Music and stories for little kids",
      what: "Songs, moving around and stories for ages 3 to 5.",
      when: { kind: "on", from: "2026-12-22" },
      source: {
        url: LIB_URL,
        quotes: [
          "Dec 22 Story Time Music, Movement & Stories 10:30 AM - 11:00 AM La Pine Library",
        ],
      },
    };
    const lego = {
      topic: "library",
      town: "Redmond",
      headline: "Lego Club meets at the library",
      what: "Kids 6 to 11 build together.",
      when: { kind: "on", from: "2026-12-15" },
      source: {
        url: LIB_URL + "?2",
        quotes: ["Dec 15 Lego Club at the Redmond Library for kids 6 to 11."],
      },
    };
    const r = await check([reg, lib, lego], {
      fetch: async (u) => page(PAGES[u.replace("?2", "")] ?? ""),
    });
    expect(r.errors.join(" ")).toMatch(/Only 1 Bend item/);
    // Bend first on the cover, and the masthead names the towns honestly.
    const r2 = await check([lib, reg, boat], {});
    expect(r2.ok).toBe(true);
    expect(r2.spec?.slides[0]).toMatchObject({
      t: "newscover",
      title: "Bend and La Pine family news",
    });
    expect(r2.items?.map((x) => x.town)).toEqual(["La Pine", "Bend", "Bend"]);
    expect(r2.spec?.facts.news?.items.map((x) => x.town)).toEqual([
      "Bend",
      "Bend",
      "La Pine",
    ]);
  });

  it('stamps "Just in" only with a fresh, proven publish date', async () => {
    const fresh = {
      ...reg,
      published: {
        day: "2026-12-05",
        quote:
          "Registration opens Dec. 8 for winter and spring recreation programs December 5, 2026",
      },
    };
    const r = await check([fresh, boat, skate]);
    expect(r.items?.[0].isNew).toBe(true);
    expect(r.spec?.caption).toContain("1. Just in: Winter and spring");
    // A date the page doesn't print: no stamp, a warning.
    const r2 = await check([
      {
        ...fresh,
        published: { day: "2026-12-06", quote: fresh.published.quote },
      },
      boat,
      skate,
    ]);
    expect(r2.items?.[0].isNew).toBe(false);
    expect(r2.warnings.join(" ")).toMatch(/no "Just in"/);
    // Proven but a week old: no stamp.
    const old = PAGES[REG_URL].replace("December 5", "November 24");
    const r3 = await check(
      [
        {
          ...reg,
          published: {
            day: "2026-11-24",
            quote:
              "Registration opens Dec. 8 for winter and spring recreation programs November 24, 2026",
          },
        },
        boat,
        skate,
      ],
      { fetch: async (u) => page(u === REG_URL ? old : PAGES[u]) },
    );
    expect(r3.items?.[0].isNew).toBe(false);
    // The model can't write "breaking" or "just in" itself.
    const r4 = await check([
      { ...reg, headline: "Breaking: sign-ups open Tuesday" },
      boat,
      skate,
    ]);
    expect(r4.errors.join(" ")).toMatch(/never "breaking"/);
  });

  it("cuts repeats: our recent news, the Thursday email, the events roundup", async () => {
    const r = await check(
      [
        reg,
        boat,
        skate,
        {
          ...skate,
          headline: "Rental skates wait at the rink",
          source: { ...skate.source, url: SKATE_URL + "#x" },
        },
      ],
      {
        recent: [
          {
            slotDate: "2026-11-30",
            url: REG_URL,
            when: reg.when as never,
            headline: "Sign-ups open soon",
          },
        ],
        issueUrls: new Set([
          "bendparksandrec.org/work-begins-to-replace-boat-at-harmon-park",
        ]),
        eventUrls: new Set([
          "bendparksandrec.org/ice-season-opens-at-the-pavilion",
        ]),
      },
    );
    const cuts = r.cut.join(" ");
    expect(cuts).toMatch(/already in Bend family news on 2026-11-30/);
    expect(cuts).toMatch(/last Thursday email/);
    expect(cuts).toMatch(/Tuesday's roundup/);
    expect(r.errors.join(" ")).toMatch(/the same page as items\[2\]/);
  });

  it("checks week_of and the hashtags", async () => {
    const r = await validateBendNews(
      draft([reg, boat, skate], {
        week_of: "2026-12-14",
        hashtags: ["#BendBuzz"],
      }),
      at,
      deps(),
    );
    expect(r.errors.join(" ")).toMatch(/week_of must be/);
    expect(r.errors.join(" ")).toMatch(/#BendBuzz isn't on the list/);
  });
});

describe("the re-check before posting", () => {
  const it0: Pick<NewsItem, "source" | "when"> = {
    source: { name: "BPRD", url: REG_URL, quotes: reg.source.quotes },
    when: { kind: "on", from: "2026-12-08" },
  };
  it("holds while the page still prints the quotes", () => {
    expect(itemHolds(it0, page(PAGES[REG_URL]), SLOT)).toBeNull();
  });
  it("drops an item whose page changed, vanished or walled us out", () => {
    expect(itemHolds(it0, page("Registration is postponed."), SLOT)).toMatch(
      /isn't on/,
    );
    expect(itemHolds(it0, page("", 404), SLOT)).toMatch(/404/);
    expect(
      itemHolds(it0, { ...page(PAGES[REG_URL]), blocked: "cloudflare" }, SLOT),
    ).toMatch(/bot check/);
    expect(itemHolds(it0, null, SLOT)).toMatch(/didn't answer/);
  });
  it("drops an item whose date has passed", () => {
    expect(itemHolds(it0, page(PAGES[REG_URL]), "2026-12-09")).toMatch(
      /passed/,
    );
  });
});

describe("composing", () => {
  it("leads with Bend and names the other towns honestly", () => {
    expect(newsTitle(["Bend", "Bend"])).toBe("Bend family news");
    expect(newsTitle(["Bend", "Redmond", "Bend"])).toBe(
      "Bend and Redmond family news",
    );
    expect(newsTitle(["Bend", "Redmond", "Sisters"])).toBe(
      "Bend and nearby family news",
    );
    expect(newsTitle(["Bend", "Deschutes County"])).toBe(
      "Bend and nearby family news",
    );
  });

  const longest = (i: number): NewsItem => ({
    topic: "schedule",
    town: i % 2 ? "Bend" : "Deschutes County",
    headline:
      "W".repeat(1) +
      "ide words make a long headline here"
        .padEnd(HEADLINE_MAX - 1, "m")
        .slice(0, HEADLINE_MAX - 1),
    what: "Mmmm mmmm mmmm mmmm mmmm mmmm mmmm mmmm mmmm mmmm mmmm mmmm. Mmmm mmmm mmmm mmmm mmmm mmmm mmmm mmmm mmmm mmm.".slice(
      0,
      WHAT_MAX,
    ),
    when: { kind: "range", from: "2026-12-21", to: "2027-01-01" },
    whenLabel: "Dec 21 to Jan 1",
    source: {
      name: "Redmond Area Park and Recreation District",
      url: "https://raprd.org/x",
      quotes: [],
    },
    isNew: true,
  });

  it("fits the longest allowed copy on every story slide", () => {
    const items = Array.from({ length: NEWS_MAX }, (_, i) => longest(i));
    const spec = composeBendNews(items, { slotDate: SLOT });
    for (const s of spec.slides)
      if (s.t === "news") expect(newsFits(s)).toBe(true);
    expect(spec.slides).toHaveLength(NEWS_MAX + 2);
    expect(spec.caption!.length).toBeLessThan(2200);
    expect(spec.caption).toMatch(/^Bend and nearby family news/);
    expect(spec.alts.every((a) => a.length > 10)).toBe(true);
    // Five worst-case headlines can't all fit the cover: refused, never drawn over.
    expect(specProblems(spec).join(" ")).toMatch(/don't all fit the cover/);
  });

  it("fits five real-length headlines on a mixed-town cover", () => {
    const heads = [
      "Winter and spring sign-ups open Tuesday",
      "Harmon Park is getting a new boat",
      "The Hub pool closes for repairs next week",
      "Chains may be needed on the way to Mt. Bachelor",
      "Story time moves to the community room",
    ];
    const items = heads.map((h, i) => ({
      ...longest(i),
      headline: h,
      town: i < 2 ? "Bend" : "Deschutes County",
      isNew: i === 0,
    }));
    const spec = composeBendNews(items, { slotDate: SLOT });
    const cover = spec.slides[0];
    if (cover.t !== "newscover") throw new Error("no cover");
    expect(cover.size).toBeGreaterThanOrEqual(44);
    expect(
      coverHeight(cover.title, cover.index, cover.size!, true),
    ).toBeLessThanOrEqual(CONTENT.height);
    expect(specProblems(spec)).toEqual([]);
  });
});
