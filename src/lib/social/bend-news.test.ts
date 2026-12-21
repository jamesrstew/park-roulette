import { describe, expect, it } from "vitest";
import {
  detailFits,
  sourceLine,
  mastheadFits,
  teaserFit,
  TEASER,
  teaserChipSize,
} from "@/components/social/news-fit";
import {
  BendNewsDraft,
  captionLead,
  composeBendNews,
  DATE_PASSED,
  headlineWords,
  itemWordProblems,
  previewSeen,
  repeatsChip,
  rinkSafe,
  sourceHealth,
  townTag,
  HEADLINE_MAX,
  nameProblems,
  type NewsDeps,
  type NewsPage,
  newsTitle,
  newsView,
  orderProblems,
  POINT_MAX,
  POINTS_TOTAL,
  recheckItem,
  sameHeadline,
  pageKey,
  sameUrl,
  sharedRun,
  sourceFor,
  specProblems,
  townsNamed,
  transientPage,
  ungroundedNumbers,
  validateBendNews,
  WHAT_MAX,
  whenLabel,
  whenProblem,
} from "./bend-news";
import type { NewsItem } from "./bend-news-types";
import type { SlideSpec } from "./model";
import { slotFor } from "./model";
import { mainHash } from "./news-page";
import { type GridTile, pinNews } from "./links";

const SLOT = "2026-12-07";
const { publishAt } = slotFor("bend_news", SLOT);
const at = { slotDate: SLOT, publishAt, checkDay: "2026-12-06" };

const BPRD = "https://www.bendparksandrec.org";
const REG_URL = `${BPRD}/registration-opens-dec-8/`;
const BOAT_URL = `${BPRD}/work-begins-to-replace-boat-at-harmon-park/`;
const SKATE_URL = `${BPRD}/ice-season-opens-at-the-pavilion/`;
const PARKS_URL = "https://stateparks.oregon.gov/news/tumalo-day-use/";

const REG_Q = [
  "Registration opens at 6 a.m. on Dec. 8, including the virtual waiting room that will create a randomly selected queue for patrons logged on before 6 a.m.",
  "This includes no-school day camps (including spring break), art, crafts, ice skating, technology, fitness, outdoors, cooking and more.",
];

/** The pages' main content, as news-page.ts reads it. */
const MAIN: Record<string, string> = {
  [REG_URL]: `Registration opens Dec. 8 for winter and spring recreation programs November 24, 2026. Bend Park and Recreation District is opening registration for winter and spring recreation programs and sports leagues on Tuesday, Dec. 8. ${REG_Q[0]} ${REG_Q[1]} Said Pat Example, recreation manager.`,
  [BOAT_URL]:
    "Bend Park and Recreation District is taking steps to add a new boat-themed piece of playground equipment at Harmon Park. Design concepts are expected to be available for community review and feedback by the end of 2026, with installation tentatively planned for summer 2027.",
  [SKATE_URL]:
    "The ice sheet is ready for the 2026-27 season at The Pavilion. All public skate sessions are drop-in with rental skates available and no reservation needed. Youth (3-18) fee is $8.00. Children under 3 are free with paying adult.",
  [PARKS_URL]:
    "The day-use area at Tumalo State Park near Bend will be closed through Dec. 12, 2026, while crews repave the parking lot.",
};

const page = (main: string, extra: Partial<NewsPage> = {}): NewsPage => ({
  status: 200,
  main,
  title: "News",
  // Fresh pages (an as_of story needs one), unless a test says otherwise.
  publishedDay: "2026-11-24",
  ...extra,
});

function deps(over: Partial<NewsDeps> = {}): NewsDeps {
  return {
    // Query strings and fragments reach the same page.
    fetch: async (url) => {
      const bare = url.replace(/[?#].*$/, "");
      return MAIN[bare]
        ? page(MAIN[bare])
        : { status: 404, main: "", title: "" };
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
  headline: "Winter and spring classes open for sign-ups",
  what: "No-school day camps, skating, art and more, for the new season.",
  details: [
    {
      title: "How to get a spot",
      points: [
        "Sign-ups open at 6 am on Tuesday, Dec 8",
        "Log in before 6 am to join the online waiting room",
      ],
    },
  ],
  when: { kind: "on", from: "2026-12-08", time: "6 am" },
  source: { url: REG_URL, quotes: REG_Q },
};
const boat = {
  topic: "park_project",
  town: "Bend",
  headline: "Harmon Park is getting a new boat",
  what: "A new boat play structure is planned for the park.",
  details: [
    {
      title: "What's next",
      points: [
        "Design ideas go up by the end of 2026",
        "Building is planned for summer 2027",
      ],
    },
  ],
  when: { kind: "as_of" },
  source: {
    url: BOAT_URL,
    quotes: [
      "Design concepts are expected to be available for community review and feedback by the end of 2026, with installation tentatively planned for summer 2027.",
    ],
  },
};
const skate = {
  topic: "opening",
  town: "Bend",
  headline: "Drop-in skating is on at The Pavilion",
  what: "Public skate sessions need no reservation, and rental skates are there.",
  details: [
    {
      title: "Before you go",
      points: [
        "Youth pay $8",
        "Kids under 3 skate free with a paying grown-up",
      ],
    },
  ],
  when: { kind: "as_of" },
  source: {
    url: SKATE_URL,
    quotes: [
      "The ice sheet is ready for the 2026-27 season at The Pavilion.",
      "All public skate sessions are drop-in with rental skates available and no reservation needed.",
      "Youth (3-18) fee is $8.00. Children under 3 are free with paying adult.",
    ],
  },
};

const draft = (story: unknown, backups: unknown[] = [], extra = {}) =>
  BendNewsDraft.parse({
    type: "bend_news",
    week_of: SLOT,
    story,
    backups,
    ...extra,
  });

const check = (
  story: unknown,
  backups: unknown[] = [],
  d: Partial<NewsDeps> = {},
) => validateBendNews(draft(story, backups), at, deps(d));

describe("primary sources", () => {
  it("accepts the agencies and districts, and only them", () => {
    expect(sourceFor(REG_URL)?.name).toBe("Bend Park & Recreation District");
    expect(sourceFor("https://www.blschools.org/x")?.name).toBe(
      "Bend-La Pine Schools",
    );
    // The county's new site and the Sisters district's, beside the old.
    expect(sourceFor("https://www.deschutescounty.gov/news/x")?.name).toBe(
      "Deschutes County",
    );
    expect(sourceFor("https://www.deschutes.org/news/x")?.name).toBe(
      "Deschutes County",
    );
    expect(sourceFor("https://district.ssd6.org/x")?.name).toBe(
      "Sisters School District",
    );
    // Pruned: ODOT's news page is gone, TripCheck is a script app.
    expect(sourceFor("https://www.oregon.gov/odot/pages/x.aspx")).toBeNull();
    expect(sourceFor("https://www.tripcheck.com/x")).toBeNull();
    expect(sourceFor("https://www.oregon.gov/oha/x")).toBeNull();
    expect(sourceFor("https://bendbuzz.com/events/x")).toBeNull();
    expect(sourceFor("https://bendfamilyloop.beehiiv.com/p/x")).toBeNull();
    expect(sourceFor("https://www.bendbulletin.com/x")).toBeNull();
    expect(sourceFor("http://www.bendparksandrec.org/x")).toBeNull();
  });
});

describe("our words", () => {
  it("refuses a name, even one the page prints", () => {
    const q = ["Kebler cuts the ribbon at the new park on Saturday."];
    expect(
      nameProblems("Kebler cuts the ribbon Saturday.", { quotes: q }),
    ).toEqual(["Kebler"]);
    expect(
      nameProblems("The ribbon is cut by Pat Kebler.", { quotes: q }),
    ).toEqual(["Pat Kebler"]);
    expect(nameProblems("Santa visits The Pavilion on Saturday.")).toEqual([]);
    expect(
      nameProblems("Harmon Park and Juniper Swim & Fitness Center open."),
    ).toEqual([]);
    expect(
      nameProblems("Getting there is easy from Bend-La Pine Schools."),
    ).toEqual([]);
    expect(
      nameProblems("Sign-ups open at the Bend Park & Recreation District.", {
        sourceName: "Bend Park & Recreation District",
      }),
    ).toEqual([]);
  });
  it("needs every number from the quotes", () => {
    expect(
      ungroundedNumbers(
        "Youth pay $8 and kids under 3 are free",
        skate.source.quotes,
      ),
    ).toEqual([]);
    expect(ungroundedNumbers("Youth pay $9", skate.source.quotes)).toEqual([
      "$9",
    ]);
    expect(ungroundedNumbers("Opens at 7 am", REG_Q)).toEqual(["7"]);
  });
  it("reads towns, but not the district's name", () => {
    expect(townsNamed("Bend-La Pine Schools is off")).toEqual([]);
    expect(townsNamed("New in Redmond and Bend")).toEqual(["Bend", "Redmond"]);
  });
  it("finds a shared run of words", () => {
    expect(
      sharedRun(
        "Sign-ups for winter and spring recreation programs open Tuesday",
        MAIN[REG_URL],
      ),
    ).toBe("for winter and spring recreation programs");
  });
  it("tells a repeat of a short headline by its words", () => {
    expect(sameHeadline("Skate rink open", "Skate rink is open")).toBe(true);
    expect(sameHeadline("Skate rink open", "Library closed Monday")).toBe(
      false,
    );
    expect(
      sameHeadline(
        "Harmon Park is getting a new boat",
        "A new boat for Harmon Park",
      ),
    ).toBe(false);
    expect(
      sameHeadline(
        "Harmon Park is getting a new boat",
        "Harmon Park is getting a new boat soon",
      ),
    ).toBe(true);
  });
});

describe("dates", () => {
  it("labels them, with a time when the source prints one", () => {
    expect(
      whenLabel({ kind: "on", from: "2026-12-08", time: "6 am" }, SLOT),
    ).toBe("Tue, Dec 8 · 6 am");
    expect(
      whenLabel({ kind: "range", from: "2026-12-21", to: "2027-01-01" }, SLOT),
    ).toBe("Dec 21 to Jan 1");
    expect(whenLabel({ kind: "as_of" }, SLOT)).toBe("");
    expect(whenLabel({ kind: "starts", from: "2026-12-01" }, SLOT)).toBe(
      "Since Dec 1",
    );
  });
  it("refuses stale and far-off dates", () => {
    expect(whenProblem({ kind: "on", from: "2026-12-04" }, SLOT)).toMatch(
      /passed/,
    );
    expect(whenProblem({ kind: "starts", from: "2026-11-01" }, SLOT)).toMatch(
      /as_of/,
    );
    expect(whenProblem({ kind: "on", from: "2027-06-01" }, SLOT)).toMatch(
      /90 days/,
    );
  });
});

describe("validateBendNews", () => {
  it("passes one story checked on its page, with its backups", async () => {
    const r = await check(reg, [boat, skate]);
    expect(r.errors).toEqual([]);
    expect(r.cut).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.ok).toBe(true);
    const spec = r.spec!;
    expect(spec.slides.map((s) => s.t)).toEqual([
      "newsteaser",
      "newsdetail",
      "newsclose",
    ]);
    expect(spec.caption).toMatch(
      /^Bend: Winter and spring classes open for sign-ups Dec 8 at 6 am\.\n/,
    );
    expect(spec.caption).toContain(
      "Log in before 6 am to join the online waiting room.\nSign-up page: link in bio.\nChecked on BPRD's site this morning.",
    );
    expect(spec.caption).toContain("Sign-up page: link in bio.");
    expect(spec.caption).not.toMatch(/When:|Source:/);
    expect(spec.slides.at(-1)).toMatchObject({
      t: "newsclose",
      line: "The BPRD sign-up page is in our bio",
    });
    expect(spec.caption).not.toMatch(/breaking/i);
    expect(spec.facts.news?.items.map((x) => x.headline)).toEqual([
      reg.headline,
      boat.headline,
      skate.headline,
    ]);
    // The page's fingerprint, for the Monday re-check.
    expect(spec.facts.news?.items[0].page?.hash).toBe(mainHash(MAIN[REG_URL]));
    // Facebook links our post page (filled in when it's stored).
    expect(spec.fbCaption).toContain("parkroulette.quest/social?from=fb");
  });

  it("refuses a story with no primary source, and drops a backup with none", async () => {
    const r = await check({
      ...reg,
      source: { ...reg.source, url: "https://bendbuzz.com/events/sign-ups" },
    });
    expect(r.ok).toBe(false);
    expect(r.cut.join(" ")).toMatch(/bendbuzz\.com isn't a primary source/);
    const r2 = await check(reg, [
      {
        ...boat,
        source: { ...boat.source, url: "https://www.bendbulletin.com/boat" },
      },
    ]);
    expect(r2.ok).toBe(true);
    expect(r2.warnings.join(" ")).toMatch(/backups\[0\] dropped/);
    expect(r2.spec?.facts.news?.items).toHaveLength(1);
  });

  it("refuses a story whose quote isn't in the page's main content", async () => {
    const r = await check(reg, [], {
      fetch: async () =>
        page(
          "Juniper Swim & Fitness Center Larkspur Community Center Registration opens",
        ),
    });
    expect(r.cut.join(" ")).toMatch(/main content/);
  });

  it("refuses names, banned topics, numbers off the page and dashes", async () => {
    const r = await check({
      ...reg,
      what: "Pat Example says camps fill fast, so log in early — at 5 am.",
      details: [{ title: "Police reopen the rink", points: ["Youth pay $9"] }],
    });
    const all = r.errors.join(" ");
    expect(all).toMatch(/"Pat Example" reads like a person's name/);
    expect(all).toMatch(/crime or police/);
    expect(all).toMatch(/"\$9" isn't in your quotes/);
    expect(all).toMatch(/"5" isn't in your quotes/);
    expect(all).toMatch(/no dashes/);
  });

  it("keeps the hero short and refuses 'breaking'", async () => {
    const r = await check({
      ...reg,
      headline: "Breaking: sign-ups for every class open soon",
    });
    expect(r.errors.join(" ")).toMatch(/never "breaking"/);
    const r2 = await check({
      ...reg,
      headline: "Sign ups for all of the new winter classes",
    });
    expect(r2.errors.join(" ")).toMatch(/8 words at most/);
  });

  it("lets another town's story lead only when no Bend or region story is handed in", async () => {
    expect(orderProblems(["Bend", "Redmond"])).toEqual([]);
    expect(orderProblems(["Redmond"])).toEqual([]);
    expect(orderProblems(["Redmond", "Bend"]).join(" ")).toMatch(
      /a Redmond story can lead only when no Bend/,
    );
    expect(
      orderProblems(["Bend", "Sisters", "Deschutes County"]).join(" "),
    ).toMatch(/after every Bend and region-wide story/);
    const lib = {
      topic: "library",
      town: "Redmond",
      headline: "Redmond Library story time moves",
      what: "Story time is at the community room now.",
      details: [
        {
          title: "What to know",
          points: ["Story time moves to the community room."],
        },
      ],
      when: { kind: "on", from: "2026-12-15" },
      source: {
        url: "https://www.deschuteslibrary.org/redmond/story-time",
        quotes: [
          "Story time at the Redmond Library moves to the community room on Dec. 15, 2026.",
        ],
      },
    };
    const libPage = page(
      "Story time at the Redmond Library moves to the community room on Dec. 15, 2026. Bring the kids.",
    );
    const fetch = async (u: string) =>
      u.includes("deschuteslibrary") ? libPage : deps().fetch(u);
    const ok = await check(lib, [], { fetch });
    expect(ok.errors).toEqual([]);
    expect(ok.ok).toBe(true);
    // The masthead stays Bend's; the caption names the town, never Bend.
    expect(ok.spec?.slides[0]).toMatchObject({
      title: "Bend-area family news",
      town: "Redmond",
    });
    expect(ok.spec?.caption).toMatch(
      /^Heads up, Redmond: Redmond Library story time moves Dec 15\./,
    );
    const bad = await check(lib, [reg], { fetch });
    expect(bad.errors.join(" ")).toMatch(/can lead only when no Bend/);
    const r = await check({ ...skate, town: "Redmond" });
    expect(r.cut.join(" ")).toMatch(/doesn't speak for Redmond/);
    const r2 = await check({
      ...boat,
      what: "A new boat like the one in Redmond is planned.",
    });
    expect(r2.errors.join(" ")).toMatch(/names Redmond, but it's a Bend item/);
  });

  it("a statewide source must be about Central Oregon", async () => {
    const chains = {
      topic: "closure",
      town: "Central Oregon",
      headline: "A state park day-use area closes for paving",
      what: "The day-use area is closed while crews repave the lot.",
      details: [
        {
          title: "Before you go",
          points: ["Closed through Dec 12 for paving"],
        },
      ],
      when: { kind: "until", to: "2026-12-12" },
      source: { url: PARKS_URL, quotes: [MAIN[PARKS_URL]] },
    };
    const r = await check(chains);
    expect(r.ok).toBe(true);
    expect(r.spec?.slides[0]).toMatchObject({
      title: "Bend-area family news",
    });
    expect(r.spec?.caption).toMatch(/^Bend and nearby: /);
    const salem =
      "The day-use area at a state park near Salem will be closed through Dec. 12, 2026, for paving.";
    const r2 = await check(
      { ...chains, source: { url: PARKS_URL, quotes: [salem] } },
      [],
      { fetch: async () => page(salem) },
    );
    expect(r2.cut.join(" ")).toMatch(/Salem/);
  });

  it("refuses words lifted from a newsletter or the source page", async () => {
    const r = await check(reg, [], {
      tips: [
        {
          ref: "issue:1",
          text: "Heads up! No-school day camps, skating, art and more, for the new season go on sale.",
          subject: "Sign-ups open",
        },
      ],
    });
    expect(r.errors.join(" ")).toMatch(/too close to a newsletter's words/);
    const r2 = await check(reg, [], {
      tips: [
        {
          ref: "issue:2",
          text: "nothing alike",
          subject: "Winter and spring classes open now",
        },
      ],
    });
    expect(r2.errors.join(" ")).toMatch(/winter and spring classes/);
    const r3 = await check({
      ...reg,
      what: "Registration opens at 6 a.m. on Dec. 8, so be ready.",
    });
    expect(r3.errors.join(" ")).toMatch(/the source's own wording/);
  });

  it('stamps "Just in" only from the page\'s own publish date', async () => {
    const fresh = (day: string | null) =>
      check(reg, [], {
        fetch: async () => page(MAIN[REG_URL], { publishedDay: day }),
      });
    expect((await fresh("2026-12-05")).items?.[0].isNew).toBe(true);
    expect((await fresh("2026-12-05")).spec?.caption).toMatch(
      /^Bend, just in: /,
    );
    expect((await fresh("2026-11-24")).items?.[0].isNew).toBe(false);
    expect((await fresh(null)).items?.[0].isNew).toBe(false);
    // Never a day after the check.
    expect((await fresh("2026-12-07")).items?.[0].isNew).toBe(false);
  });

  it("cuts repeats: our recent news, the Thursday email, the events roundup", async () => {
    const r = await check(reg, [], {
      recent: [
        {
          slotDate: "2026-11-30",
          url: REG_URL,
          when: reg.when as never,
          headline: "Sign-ups open soon",
        },
      ],
    });
    expect(r.cut.join(" ")).toMatch(
      /already in Bend family news on 2026-11-30/,
    );
    const r2 = await check(reg, [], {
      issueUrls: new Set(["bendparksandrec.org/registration-opens-dec-8"]),
    });
    expect(r2.cut.join(" ")).toMatch(/last Thursday email/);
    const r3 = await check(reg, [], {
      eventUrls: new Set(["bendparksandrec.org/registration-opens-dec-8"]),
    });
    expect(r3.cut.join(" ")).toMatch(/Tuesday's roundup/);
  });

  it("cuts a page that redirects off its source", async () => {
    const r = await check(reg, [], {
      fetch: async () =>
        page(MAIN[REG_URL], { finalUrl: "https://www.oregon.gov/oha/x" }),
    });
    expect(r.cut.join(" ")).toMatch(/redirects to oregon\.gov\/oha\/x/);
  });

  it("checks week_of and the hashtags", async () => {
    const r = await validateBendNews(
      draft(reg, [], { week_of: "2026-12-14", hashtags: ["#BendBuzz"] }),
      at,
      deps(),
    );
    expect(r.errors.join(" ")).toMatch(/week_of must be/);
    expect(r.errors.join(" ")).toMatch(/#BendBuzz isn't on the list/);
  });
});

describe("the re-check before posting", () => {
  const stored = async (): Promise<NewsItem> => (await check(reg)).items![0];
  it("holds while the page is unchanged", async () => {
    const it0 = await stored();
    expect(recheckItem(it0, page(MAIN[REG_URL]), SLOT)).toBeNull();
  });
  it("re-checks a changed page in full", async () => {
    const it0 = await stored();
    expect(
      recheckItem(it0, page("Registration is postponed until January."), SLOT),
    ).toMatch(/now says "postponed"/);
    // Changed and no longer holding, with no change word.
    expect(
      recheckItem(
        it0,
        page("Registration for summer camps opens in March for everyone."),
        SLOT,
      ),
    ).toMatch(/changed/);
    // One more "updated" near the quotes than before: dropped.
    expect(
      recheckItem(it0, page(`${MAIN[REG_URL]} Updated with new times.`), SLOT),
    ).toMatch(/"updated" is new/);
    // A new "postponed" next to the quotes drops it, even with the quotes there.
    expect(
      recheckItem(
        it0,
        page(`${MAIN[REG_URL]} Update: registration is postponed.`),
        SLOT,
      ),
    ).toMatch(/"postponed", "update" is new|"postponed"/);
    // A harmless change elsewhere still holds.
    expect(
      recheckItem(
        it0,
        page(`${MAIN[REG_URL]} ${" More".repeat(80)} Thanks for reading.`),
        SLOT,
      ),
    ).toBeNull();
  });
  it("drops a story whose page vanished or walled us out, or whose date passed", async () => {
    const it0 = await stored();
    expect(
      recheckItem(it0, { status: 404, main: "", title: "" }, SLOT),
    ).toMatch(/404/);
    expect(
      recheckItem(it0, page(MAIN[REG_URL], { blocked: "cloudflare" }), SLOT),
    ).toMatch(/bot check/);
    expect(recheckItem(it0, null, SLOT)).toMatch(/didn't answer/);
    expect(recheckItem(it0, page(MAIN[REG_URL]), "2026-12-09")).toMatch(
      /passed/,
    );
  });
});

describe("composing", () => {
  const item = (o: Partial<NewsItem> = {}): NewsItem => ({
    topic: "registration",
    town: "Bend",
    headline: "Winter and spring classes open for sign-ups",
    what: "No-school day camps, skating, art and more.",
    details: [
      { title: "How to get a spot", points: ["Sign-ups open at 6 am"] },
    ],
    when: { kind: "on", from: "2026-12-08", time: "6 am" },
    whenLabel: "Tue, Dec 8 · 6 am",
    source: {
      name: "Bend Park & Recreation District",
      url: REG_URL,
      quotes: REG_Q,
    },
    isNew: false,
    ...o,
  });

  it("leads with Bend, truthfully, on one masthead line", () => {
    expect(newsTitle("Bend")).toBe("Bend family news");
    expect(newsTitle("Deschutes County")).toBe("Bend-area family news");
    expect(newsTitle("Sisters")).toBe("Bend-area family news");
    expect(mastheadFits("Bend-area family news")).toBe(true);
    expect(captionLead("Bend")).toBe("Bend");
    expect(captionLead("Central Oregon")).toBe("Bend and nearby");
    expect(captionLead("Sisters")).toBe("Heads up, Sisters");
  });

  it("puts a verb on the date chip", () => {
    expect(
      whenLabel(
        { kind: "on", from: "2026-12-08", time: "6 am" },
        SLOT,
        "registration",
      ),
    ).toBe("Sign-ups open Tue, Dec 8 · 6 am");
    expect(whenLabel({ kind: "on", from: "2026-12-12" }, SLOT, "closure")).toBe(
      "Closed Sat, Dec 12",
    );
    expect(
      whenLabel(
        { kind: "range", from: "2026-12-21", to: "2027-01-01" },
        SLOT,
        "school_calendar",
      ),
    ).toBe("No school Dec 21 to Jan 1");
  });

  it("packs up to 5 points on one detail slide, chips and source once", () => {
    const two = composeBendNews(
      item({
        details: [
          { title: "What opens", points: ["Camps", "Skating", "Art"] },
          { title: "How to get in", points: ["Sign-ups open at 6 am"] },
        ],
      }),
      { slotDate: SLOT },
    );
    expect(two.slides.filter((s) => s.t === "newsdetail")).toHaveLength(1);
    const six = composeBendNews(
      item({
        details: [
          { title: "What opens", points: ["Camps", "Skating", "Art"] },
          {
            title: "How to get in",
            points: ["Log in early", "Sign-ups open at 6 am", "Pick a class"],
          },
        ],
      }),
      { slotDate: SLOT },
    );
    const d = six.slides.filter((s) => s.t === "newsdetail");
    expect(d).toHaveLength(2);
    expect(d.map((s) => s.t === "newsdetail" && s.chips)).toEqual([
      false,
      true,
    ]);
  });

  it("an as_of story has no date chip; its source line says when it was checked", () => {
    const spec = composeBendNews(
      item({ when: { kind: "as_of" }, whenLabel: "" }),
      { slotDate: SLOT },
    );
    const d = spec.slides[1];
    if (d.t !== "newsdetail") throw new Error("no detail");
    expect(d.when).toBe("");
    expect(d.checked).toBe("checked Dec 7");
    expect(spec.caption).not.toMatch(/As of|When:/);
  });

  it("fits a long hero big on the teaser", () => {
    const long = "Pavilion skating sessions open early this week";
    expect(long.length).toBeLessThanOrEqual(HEADLINE_MAX);
    const f = teaserFit(
      "Bend and nearby family news",
      long,
      "Opens Tue, Dec 8 · 6 am",
    );
    expect(f.fits).toBe(true);
    expect(f.size).toBeGreaterThanOrEqual(112);
    // The widest letters at the limit still fit, at the smallest size.
    expect(
      teaserFit(
        "Bend and nearby family news",
        "WWWWW MMMMM WWWWW MMMMM WWWWW MMMMM WWWW",
        "Opens Tue, Dec 8 · 6 am",
      ).fits,
    ).toBe(true);
    expect(TEASER.head.at(-1)).toBeGreaterThanOrEqual(88);
  });

  it("fits the longest allowed detail slide", () => {
    // Real words at the limits: 3 points, 180 characters together.
    const point =
      "Swim lessons, skating and no-school day camps for kids who are ages 3 to 12, too".slice(
        0,
        POINT_MAX,
      );
    expect(point.length).toBe(POINT_MAX);
    const last = "Bring a helmet along";
    expect(point.length * 2 + last.length).toBeLessThanOrEqual(POINTS_TOTAL);
    expect(
      detailFits({
        // The fullest slide: one section at its limits (two sections that
        // don't fit one slide go on two).
        sections: [
          {
            title: "What families need to know this week",
            points: [point, point, last],
          },
        ],
        when: "Sign-ups open Tue, Dec 8 · 6 am",
        town: "Deschutes County",
        source: sourceLine(
          "Redmond Area Park and Recreation District",
          "checked Dec 7",
        ),
        chips: true,
      }),
    ).toBe(true);
    expect(WHAT_MAX).toBe(130);
  });

  it("breaks a source name wider than the line rather than never fitting", () => {
    expect(
      detailFits({
        sections: [{ title: "What to know", points: ["Bring a helmet along"] }],
        when: "",
        town: "Bend",
        source: sourceLine(
          "Bendparksandrecreationdistrictcommunityprogramsandeventsoffice",
          "checked Dec 7",
        ),
        chips: true,
      }),
    ).toBe(true);
  });

  it("refuses a hero too long for the teaser rather than draw it over", () => {
    const spec = composeBendNews(
      item({
        headline: "Mmmmmmmmmm mmmmmmmmmm mmmmmmmmmm mmmmmmmmmm ".repeat(4),
      }),
      { slotDate: SLOT },
    );
    expect(specProblems(spec).join(" ")).toMatch(/too long for the teaser/);
  });

  it("draws every slide as a Story frame with the bands above and below the card bare", async () => {
    const sharp = (await import("sharp")).default;
    const { slidePng } = await import("./render");
    const spec = composeBendNews(item(), { slotDate: SLOT });
    for (const [i, s] of spec.slides.entries()) {
      const png = await slidePng(spec.slides, i, null, "story");
      const meta = await sharp(png).metadata();
      expect([meta.width, meta.height]).toEqual([1080, 1920]);
      for (const [top, height] of [
        [0, 190],
        [1634, 286],
      ]) {
        const band = await sharp(png)
          .extract({ left: 0, top, width: 1080, height })
          .png()
          .toBuffer();
        const stats = await sharp(band).stats();
        for (const c of stats.channels.slice(0, 3))
          expect(c.max - c.min, `${s.t} rows ${top}+`).toBeLessThanOrEqual(2);
      }
    }
  }, 60_000);

  it("gives the post page the story and the source link", () => {
    const spec = composeBendNews(item(), { slotDate: SLOT });
    expect(newsView(spec, SLOT)).toMatchObject({
      headline: item().headline,
      when: "Tue, Dec 8 · 6 am",
      source: { url: REG_URL, label: "Open the BPRD sign-up page" },
    });
    // "Just in" comes off the page a week later.
    const fresh = composeBendNews(item({ isNew: true }), { slotDate: SLOT });
    expect(newsView(fresh, SLOT, "2026-12-09")?.isNew).toBe(true);
    expect(newsView(fresh, SLOT, "2026-12-14")?.isNew).toBe(false);
  });
});

describe("sources, more", () => {
  const cal = {
    topic: "school_calendar",
    town: "Bend",
    headline: "Winter break means no school",
    what: "Classes stop for the break.",
    details: [
      { title: "What to know", points: ["Winter break starts Dec 21"] },
    ],
    when: { kind: "range", from: "2026-12-21", to: "2027-01-01" },
    source: {
      url: "https://www.blschools.org/parent-resources/calendar",
      quotes: [
        "Monday, December 21 Winter Break - No School All Day",
        "Friday, January 1 Winter Break - No School All Day",
      ],
    },
  };
  const calPage = page(
    "Calendar December 2026 Monday, December 21 Winter Break - No School All Day Tuesday, December 22 Winter Break - No School All Day January 2027 Friday, January 1 Winter Break - No School All Day",
    { publishedDay: null },
  );
  it("the school district's own calendar speaks for Bend", async () => {
    const r = await check(cal, [], { fetch: async () => calPage });
    expect(r.cut).toEqual([]);
    expect(r.errors).toEqual([]);
    expect(r.items?.[0].whenLabel).toBe("No school Dec 21 to Jan 1");
    // Another district page whose quotes don't name the district or Bend: no.
    const r2 = await check(
      {
        ...cal,
        source: { ...cal.source, url: "https://www.blschools.org/news/break" },
      },
      [],
      { fetch: async () => calPage },
    );
    expect(r2.cut.join(" ")).toMatch(/don't name Bend/);
  });
  it("never a PDF", async () => {
    const r = await check({
      ...reg,
      source: { ...reg.source, url: `${BPRD}/playlist.pdf` },
    });
    expect(r.cut.join(" ")).toMatch(/PDF/);
  });
  it("tells a source that didn't answer for now from one that's gone", () => {
    expect(transientPage(null)).toMatch(/didn't answer/);
    expect(transientPage({ status: 503, main: "", title: "" })).toMatch(/503/);
    expect(transientPage({ status: 429, main: "", title: "" })).toMatch(/429/);
    expect(transientPage(page("x", { blocked: "cloudflare" }))).toMatch(
      /bot check/,
    );
    expect(transientPage({ status: 404, main: "", title: "" })).toBeNull();
    expect(transientPage(page("x"))).toBeNull();
  });
});

describe("the link in bio's grid", () => {
  const tile = (id: number, kind: string, day: string) =>
    ({ id, kind, day }) as unknown as GridTile;
  it("pins this week's news first for 7 days", () => {
    const tiles = [
      tile(3, "events_week", "2026-12-08"),
      tile(2, "bend_news", "2026-12-07"),
      tile(1, "at_home", "2026-12-05"),
    ];
    expect(pinNews(tiles, "2026-12-08").map((t) => t.id)).toEqual([2, 3, 1]);
    expect(pinNews(tiles, "2026-12-14").map((t) => t.id)).toEqual([3, 2, 1]);
    // A story its daily re-check found no longer holds: not pinned.
    const off = tiles.map((t) => (t.id === 2 ? { ...t, unpinned: true } : t));
    expect(pinNews(off, "2026-12-08").map((t) => t.id)).toEqual([3, 2, 1]);
  });
});

describe("ordinary headings aren't names", () => {
  it("lets our own fixed copy and common phrases through", () => {
    for (const h of [
      "Good to know.",
      "Heads up.",
      "What to know.",
      "Getting there.",
      "Know before you go.",
    ])
      expect(nameProblems(h), h).toEqual([]);
  });
});

/** A resolved registration story, and its draft shape. */
const regItem = (): NewsItem => ({
  topic: "registration",
  town: "Bend",
  headline: "BPRD winter sign-ups open",
  what: "No-school day camps, skating, art and more.",
  details: [{ title: "How to get a spot", points: ["Log in before 6 am"] }],
  when: { kind: "on", from: "2026-12-08", time: "6 am" },
  whenLabel: "Sign-ups open Tue, Dec 8 · 6 am",
  source: {
    name: "Bend Park & Recreation District",
    url: REG_URL,
    quotes: REG_Q,
  },
  isNew: false,
});
const draftOf = (x: NewsItem) => ({
  topic: x.topic,
  town: x.town,
  headline: x.headline,
  what: x.what,
  details: x.details,
  when: x.when,
  source: {
    url: x.source.url,
    quotes: x.source.quotes.length
      ? x.source.quotes
      : ["A long enough quote about the pool closing for repairs."],
  },
});

describe("round 4: the words", () => {
  const it0 = (o: Partial<NewsItem> = {}): NewsItem => ({
    topic: "registration",
    town: "Bend",
    headline: "BPRD winter sign-ups open",
    what: "No-school day camps, skating, art and more, January to early June.",
    details: [
      {
        title: "How to get a spot",
        points: [
          "Sign-ups open at 6 am on Tuesday, Dec 8",
          "Log in before 6 am to join the online waiting room",
        ],
      },
    ],
    when: { kind: "on", from: "2026-12-08", time: "6 am" },
    whenLabel: "Sign-ups open Tue, Dec 8 · 6 am",
    source: {
      name: "Bend Park & Recreation District",
      url: REG_URL,
      quotes: REG_Q,
    },
    isNew: false,
    ...o,
  });

  it("a plain Bend caption: a tip, where, when we checked; the date once", () => {
    const spec = composeBendNews(it0(), { slotDate: SLOT });
    expect(spec.caption!.split("\n").slice(0, 5)).toEqual([
      "Bend: BPRD winter sign-ups open Dec 8 at 6 am.",
      "No-school day camps, skating, art and more, January to early June.",
      "Log in before 6 am to join the online waiting room.",
      "Sign-up page: link in bio.",
      "Checked on BPRD's site this morning.",
    ]);
    // Sign-ups: nowhere to "go", so no "check before you go".
    expect(spec.caption).not.toMatch(/check before you go/);
    expect(
      composeBendNews(it0({ topic: "closure" }), { slotDate: SLOT }).caption,
    ).toMatch(/check before you go/);
  });

  it("slide 1's chip says it short; the detail slide drops a point that repeats it", () => {
    const spec = composeBendNews(it0(), { slotDate: SLOT });
    expect(spec.slides[0]).toMatchObject({ when: "Opens Tue, Dec 8 · 6 am" });
    expect(teaserChipSize("Opens Tue, Dec 8 · 6 am")).toBe(64);
    const d = spec.slides[1] as Extract<SlideSpec, { t: "newsdetail" }>;
    expect(d.sections[0].points).toEqual([
      "Log in before 6 am to join the online waiting room",
    ]);
    expect(
      repeatsChip(
        "Sign-ups open at 6 am on Tuesday, Dec 8",
        "Sign-ups open Tue, Dec 8 · 6 am",
      ),
    ).toBe(true);
    // The acronym is spelled out on the slide that names the source.
    expect(d.source).toBe("Bend Park & Recreation District (BPRD)");
  });

  it("another town's story: its name in the headline, a lowercase caption, its hashtag", async () => {
    const red = it0({
      topic: "closure",
      town: "Redmond",
      headline: "Redmond's Hub pool closes for repairs",
      what: "Lap and family swim are off for repairs.",
      when: { kind: "range", from: "2026-12-14", to: "2026-12-18" },
      whenLabel: "Closed Dec 14 to 18",
      isNew: true,
      source: {
        name: "Redmond Area Park and Recreation District",
        url: "https://www.raprd.org/x",
        quotes: [],
      },
    });
    const spec = composeBendNews(red, { slotDate: SLOT });
    expect(spec.slides[0]).toMatchObject({ title: "Bend-area family news" });
    expect(spec.caption).toMatch(
      /^Heads up, Redmond: the Hub pool closes for repairs Dec 14 to 18\.\n/,
    );
    expect(spec.caption).not.toMatch(/just in/i);
    expect(spec.caption).toMatch(/#RedmondOregon/);
    expect(townTag("La Pine")).toBe("#LaPineOregon");
    // The validator wants the town in a fallback's headline.
    const probs = itemWordProblems(
      BendNewsDraft.parse({
        type: "bend_news",
        week_of: SLOT,
        story: {
          ...draftOf(red),
          headline: "The Hub pool closes for repairs",
        },
      }).story,
      0,
      { month: 12, sourceName: red.source.name },
    ).join(" ");
    expect(probs).toMatch(/a Redmond story names Redmond in its headline/);
  });

  it("headlines leave the date and time to the chip, and never say Tuesday or next week", () => {
    const p = (headline: string) =>
      itemWordProblems(
        BendNewsDraft.parse({
          type: "bend_news",
          week_of: SLOT,
          story: { ...draftOf(it0()), headline },
        }).story,
        0,
        { month: 12, sourceName: "Bend Park & Recreation District" },
      ).join(" ");
    expect(p("BPRD winter sign-ups open Tuesday at 6 am")).toMatch(
      /"Tuesday" goes stale/,
    );
    expect(p("BPRD winter sign-ups open next week")).toMatch(
      /"next week" goes stale/,
    );
    expect(p("BPRD winter sign-ups open")).not.toMatch(/stale|words at most/);
    expect(headlineWords("BPRD winter sign-ups open Dec 8 at 6 am")).toBe(7);
    // The chip right under it carries the date and time: never twice.
    const twice = p("BPRD winter sign-ups open Dec 8 at 6 am");
    expect(twice).toMatch(/"Dec 8" is on the date chip/);
    expect(twice).toMatch(/"6 am" is on the date chip/);
    // The caption has no chip: its first line carries the date.
    expect(
      composeBendNews(it0(), { slotDate: SLOT }).caption!.split("\n")[0],
    ).toBe("Bend: BPRD winter sign-ups open Dec 8 at 6 am.");
  });

  it("names: sentence-initial Staff, Adults, Grown-ups, New Year's", () => {
    for (const s of [
      "Staff can help you sign up.",
      "Adults skate too.",
      "Grown-ups skate too.",
      "New Year's Day is a holiday.",
    ])
      expect(nameProblems(s), s).toEqual([]);
    expect(nameProblems("Kebler cuts the ribbon.")).toEqual(["Kebler"]);
  });

  it("ice skating at an indoor rink is fine; on a pond it never is", () => {
    expect(rinkSafe("Ice skating is open at The Pavilion.", [])).toBe(
      "skating is open at The Pavilion.",
    );
    expect(rinkSafe("Ice skating on the pond.", [])).toBe(
      "Ice skating on the pond.",
    );
  });
});

describe("round 4: sources", () => {
  it("a redirect off the site is final; too big is final; a 503 waits", () => {
    const moved: NewsPage = {
      status: 0,
      movedOff: true,
      finalUrl: "https://www.deschutescounty.gov/x",
      main: "",
      title: "",
    };
    expect(transientPage(moved)).toBeNull();
    expect(recheckItem({ ...regItem(), page: undefined }, moved, SLOT)).toMatch(
      /moved off its site \(to deschutescounty\.gov\)/,
    );
    expect(
      recheckItem(regItem(), { ...page("x"), tooBig: true }, SLOT),
    ).toMatch(/over 4 MB/);
    expect(transientPage({ status: 503, main: "", title: "" })).toMatch(/503/);
  });

  it("reads each source's health from its front page", () => {
    expect(sourceHealth(page("x".repeat(400))).state).toBe("ok");
    expect(
      sourceHealth({ status: 200, main: "", title: "", textLength: 12 }).state,
    ).toBe("empty");
    expect(
      sourceHealth({ status: 200, main: "", title: "", blocked: "cloudflare" })
        .state,
    ).toBe("walled");
    expect(sourceHealth({ status: 404, main: "", title: "" }).state).toBe(
      "error",
    );
    expect(
      sourceHealth({ status: 200, main: "", title: "", tooBig: true }).state,
    ).toBe("too_big");
    expect(
      sourceHealth({
        status: 0,
        movedOff: true,
        finalUrl: "https://x.org/",
        main: "",
        title: "",
      }).state,
    ).toBe("moved");
    expect(sourceHealth(null).state).toBe("unreachable");
  });

  it("the Monday gate: a preview he got by 6 am, or an hour ago", () => {
    const pa = slotFor("bend_news", SLOT).publishAt;
    const at = (iso: string) => new Date(iso);
    expect(previewSeen({}, pa, at("2026-12-07T15:05:00Z"))).toBe(false);
    expect(
      previewSeen(
        { previewedAt: "2026-12-06T22:00:00Z" },
        pa,
        at("2026-12-07T15:05:00Z"),
      ),
    ).toBe(true);
    // Sent at 7:10 am: not before 8:10.
    const late = { previewedAt: "2026-12-07T15:10:00Z" };
    expect(previewSeen(late, pa, at("2026-12-07T15:40:00Z"))).toBe(false);
    expect(previewSeen(late, pa, at("2026-12-07T16:10:00Z"))).toBe(true);
  });
});

describe("round 5: the post page after a re-check", () => {
  it("says plans changed when the story stopped holding, not when its day passed", () => {
    const spec = composeBendNews(regItem(), { slotDate: SLOT });
    const at = (unpinned?: string) =>
      newsView(
        {
          ...spec,
          facts: { ...spec.facts, news: { ...spec.facts.news!, unpinned } },
        },
        SLOT,
      )!.plansChanged;
    expect(at()).toBe(false);
    expect(at(DATE_PASSED)).toBe(false);
    expect(at('https://x/ now says "canceled".')).toBe(true);
  });
});

describe("round 5: the chip's time", () => {
  it("is printed to the minute and a.m./p.m.", () => {
    const probs = (time: string) =>
      itemWordProblems(
        BendNewsDraft.parse({
          type: "bend_news",
          week_of: SLOT,
          story: {
            ...draftOf(regItem()),
            when: { kind: "on", from: "2026-12-08", time },
          },
        }).story,
        0,
        { month: 12, sourceName: "Bend Park & Recreation District" },
      ).join(" ");
    expect(probs("6 pm")).toMatch(/when\.time: no quote prints 6 pm/);
    expect(probs("6:45 am")).toMatch(/when\.time: no quote prints 6:45 am/);
    expect(probs("6 am")).not.toMatch(/when\.time/);
  });
});

describe("round 6: one page, however it's linked", () => {
  it("a refusal's page key keeps only the parameters that name a page", () => {
    const one = pageKey(
      "https://www.bendparksandrec.org/News/Story-1/index.html?ref=home&utm_source=x#top",
    );
    expect(one).toBe("bendparksandrec.org/news/story-1");
    expect(pageKey("https://bendparksandrec.org:443/news/story-1/")).toBe(one);
    expect(
      pageKey("https://www.deschutescounty.gov/CivicAlerts.aspx?AID=12&sort=1"),
    ).toBe("deschutescounty.gov/civicalerts.aspx?aid=12");
    expect(
      pageKey(
        "https://stateparks.oregon.gov/index.cfm?articleId=7&do=v.feature-article&lang=en",
      ),
    ).toBe("stateparks.oregon.gov/index.cfm?articleid=7&do=v.feature-article");
    expect(pageKey("https://x.org/a?id=1")).not.toBe(
      pageKey("https://x.org/a?id=2"),
    );
    // A moved source, and CivicPlus's two links to one story.
    expect(pageKey("https://www.deschutes.org/CivicAlerts.aspx?AID=12")).toBe(
      "deschutescounty.gov/civicalerts.aspx?aid=12",
    );
    expect(
      pageKey("https://www.deschutescounty.gov/m/newsflash/home/detail/12"),
    ).toBe("deschutescounty.gov/civicalerts.aspx?aid=12");
    expect(pageKey("https://ssd6.org/news/x")).toBe("district.ssd6.org/news/x");
  });
  it("the conservative key drops only how someone arrived", () => {
    expect(
      sameUrl(
        "https://www.bendparksandrec.org/News/Story-1/?utm_source=x&ref=home&fbclid=1&mc_cid=2&sort=a&view=list#top",
      ),
    ).toBe("bendparksandrec.org/News/Story-1?view=list");
    expect(sameUrl("https://x.org/a?lang=en")).not.toBe(
      sameUrl("https://x.org/a?lang=es"),
    );
  });
});

describe("round 8: repeats by page", () => {
  it("a story we told is a repeat however its page was linked", async () => {
    const r = await check(reg, [], {
      recent: [
        {
          slotDate: "2026-11-30",
          url: `${REG_URL.replace("/registration", "/Registration")}?ref=home&view=amp`,
          when: reg.when as NewsItem["when"],
          headline: "Something else entirely",
        },
      ],
    });
    expect(r.cut.join(" ")).toMatch(
      /already in Bend family news on 2026-11-30/,
    );
  });
});
