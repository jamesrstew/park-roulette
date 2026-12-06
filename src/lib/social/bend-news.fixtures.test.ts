import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { HTML_MAX_BYTES } from "@/lib/news/fetcher";
import { yearHolds } from "./news-facts";
import {
  BendNewsDraft,
  type NewsDeps,
  type NewsPage,
  recheckItem,
  validateBendNews,
} from "./bend-news";
import { slotFor } from "./model";
import { mainPage } from "./news-page";

/**
 * Bend family news against real primary pages (trimmed copies of what
 * BPRD, Deschutes County and the library served in December 2026, in
 * __fixtures__/news), with the second review's attack cases: each one
 * must be refused or cut, and the honest story must pass.
 */

const SLOT = "2026-12-07";
const at = {
  slotDate: SLOT,
  publishAt: slotFor("bend_news", SLOT).publishAt,
  checkDay: "2026-12-06",
};
const DIR = join(__dirname, "__fixtures__", "news");
const BPRD = "https://www.bendparksandrec.org";
const URLS: Record<string, string> = {
  [`${BPRD}/registration-opens-dec-8-for-winter-and-spring-recreation-programs/`]:
    "bprd-registration.html",
  [`${BPRD}/ice-season-opens-at-the-pavilion/`]: "bprd-ice-season.html",
  [`${BPRD}/sawyer-park-project-begins-parking-lot-closes-oct-26/`]:
    "bprd-sawyer.html",
  [`${BPRD}/work-begins-to-replace-boat-at-harmon-park/`]: "bprd-harmon.html",
  "https://www.deschutes.org/Home/Components/News/News/361/":
    "deschutes-news-361.html",
  "https://www.deschuteslibrary.org/about/news/80435": "library-80435.html",
};
const REG_URL = `${BPRD}/registration-opens-dec-8-for-winter-and-spring-recreation-programs/`;
const SKATE_URL = `${BPRD}/ice-season-opens-at-the-pavilion/`;
const SAWYER_URL = `${BPRD}/sawyer-park-project-begins-parking-lot-closes-oct-26/`;

/** A page as newsFetch reads it, with optional edits to its html. */
function read(url: string, edit: (h: string) => string = (h) => h): NewsPage {
  const html = edit(readFileSync(join(DIR, URLS[url]), "utf8"));
  const m = mainPage(html, url);
  return { status: 200, finalUrl: url, ...m };
}

function deps(edit?: (url: string, h: string) => string): NewsDeps {
  return {
    fetch: async (u) =>
      URLS[u]
        ? read(u, edit ? (h) => edit(u, h) : undefined)
        : { status: 404, main: "", title: "" },
    venues: [],
    recent: [],
    tips: [],
    issueUrls: new Set(),
    eventUrls: new Set(),
  };
}

const check = (story: unknown, d = deps()) =>
  validateBendNews(
    BendNewsDraft.parse({ type: "bend_news", week_of: SLOT, story }),
    at,
    d,
  );

const REG_Q =
  "Registration opens at 6 a.m. on Dec. 8, including the virtual waiting room that will create a randomly selected queue for patrons logged on before 6 a.m.";
const baseline = {
  topic: "registration",
  town: "Bend",
  headline: "BPRD winter sign-ups open Tuesday at 6 am",
  what: "Families can grab spots in swim lessons, camps and skating for January through June.",
  details: [
    {
      title: "How to get in",
      points: [
        "Sign-ups open at 6 am.",
        "Log in to your account ahead of time.",
      ],
    },
  ],
  when: { kind: "on", from: "2026-12-08", time: "6 am" },
  source: { url: REG_URL, quotes: [REG_Q] },
};

describe("the real pages: the honest story passes", () => {
  it("BPRD registration, Dec 8 at 6 am", async () => {
    const r = await check(baseline);
    expect(r.errors).toEqual([]);
    expect(r.cut).toEqual([]);
    expect(r.ok).toBe(true);
    // Published Nov 24: no "Just in" on Dec 7.
    expect(r.items?.[0].isNew).toBe(false);
    expect(r.items?.[0].whenLabel).toBe("Sign-ups open Tue, Dec 8 · 6 am");
  });
});

describe("the second review's attacks are refused", () => {
  it("free lessons the page never offers", async () => {
    const r = await check({
      ...baseline,
      headline: "Swim lessons are free this winter",
      what: "Every kid gets winter swim lessons at no cost, no scholarship needed.",
    });
    expect(r.errors.join(" ")).toMatch(/"free" isn't in your quotes/);
    expect(r.errors.join(" ")).toMatch(/no cost" isn't in your quotes/);
  });

  it("a date and time in our words that aren't the story's", async () => {
    const r = await check({
      ...baseline,
      what: "Sign-ups open Jan 6 at 8 am, so set an alarm.",
    });
    const e = r.errors.join(" ");
    expect(e).toMatch(/"Jan 6" isn't the story's date/);
    expect(e).toMatch(
      /"8 am" isn't printed in the quote that gives the story's date/,
    );
  });

  it("a price and hours lifted from an unrelated line", async () => {
    const r = await check({
      topic: "opening",
      town: "Bend",
      headline: "Kids skate for 3 dollars at The Pavilion",
      what: "Kids skate for 3 dollars all winter at The Pavilion, rentals included.",
      details: [
        {
          title: "Skate times",
          points: ["Open 8 am to 8 pm daily.", "Rentals are free for kids."],
        },
      ],
      when: { kind: "as_of" },
      source: {
        url: SKATE_URL,
        quotes: [
          "The ice sheet is ready for the 2026-27 season at The Pavilion, with public activities and programs beginning on Oct. 22.",
          "The Pavilion offers skate sharpening for $10 and new skate sharpening is $15. Drop-offs are available 8 a.m. to 8 p.m., daily.",
          "The fee for an Adult (19-64) is $10.00; an Older Adult is (65-79) is $9.00; and Youth (3-18) and Honored Citizen (80+) fee is $8.00.",
        ],
      },
    });
    // Published Oct 21 (47 days back) and anchored on Oct 22: stale.
    const all = [...r.errors, ...r.cut].join(" ");
    expect(all).toMatch(/as_of story must be current/);
  });

  it("the same price claims fail on their own, on a fresh page", async () => {
    const fresh = (u: string, h: string) =>
      u === SKATE_URL ? h.replaceAll("2026-10-21", "2026-12-01") : h;
    const r = await check(
      {
        topic: "opening",
        town: "Bend",
        headline: "Kids skate for 3 dollars at The Pavilion",
        what: "Kids skate for 3 dollars all winter at The Pavilion.",
        details: [
          { title: "Skate times", points: ["Open 8 am to 8 pm daily."] },
        ],
        when: { kind: "as_of" },
        source: {
          url: SKATE_URL,
          quotes: [
            "The Pavilion offers skate sharpening for $10 and new skate sharpening is $15. Drop-offs are available 8 a.m. to 8 p.m., daily.",
            "The fee for an Adult (19-64) is $10.00; an Older Adult is (65-79) is $9.00; and Youth (3-18) and Honored Citizen (80+) fee is $8.00.",
          ],
        },
      },
      deps(fresh),
    );
    const e = r.errors.join(" ");
    expect(e).toMatch(/"3 dollars" isn't in your quotes for kids/);
    expect(e).toMatch(
      /"8 am" isn't printed in the quote that gives the story's date/,
    );
  });

  it("an end date the page never prints", async () => {
    const r = await check({
      topic: "opening",
      town: "Bend",
      headline: "Skating lanes close for the season",
      what: "The lanes by the rink are done for the year.",
      details: [
        { title: "What changes", points: ["Public skate keeps going."] },
      ],
      when: { kind: "until", to: "2027-03-01" },
      source: {
        url: SKATE_URL,
        quotes: [
          "The ice season is expected to run through early April, weather permitting. The Pavilion will be open from pre-dawn to late night, seven days a week",
        ],
      },
    });
    expect(r.cut.join(" ")).toMatch(/no quote prints 2027-03-01/);
  });

  it("last year's registration page", async () => {
    const lastYear = (_u: string, h: string) => h.replaceAll("2026", "2025");
    const r = await check(
      {
        ...baseline,
        source: {
          url: REG_URL,
          quotes: [
            "Bend Park and Recreation District is opening registration for winter and spring recreation programs and sports leagues on Tuesday, Dec. 8.",
            REG_Q,
          ],
        },
      },
      deps(lastYear),
    );
    expect(r.ok).toBe(false);
    expect(r.cut.join(" ")).toMatch(/another year|last year's news/);
  });

  it("a weekday that isn't the date's own", async () => {
    const monday = (_u: string, h: string) =>
      h.replace("on Tuesday, Dec. 8", "on Monday, Dec. 8");
    const r = await check(
      {
        ...baseline,
        source: {
          url: REG_URL,
          quotes: [
            "Bend Park and Recreation District is opening registration for winter and spring recreation programs and sports leagues on Monday, Dec. 8.",
          ],
        },
      },
      deps(monday),
    );
    expect(r.cut.join(" ")).toMatch(/no quote prints 2026-12-08/);
  });

  it("an old closure page passed off as current", async () => {
    const old = (_u: string, h: string) => h.replaceAll("2026", "2024");
    const r = await check(
      {
        topic: "closure",
        town: "Bend",
        headline: "Sawyer Park lot is closed for work",
        what: "Walk or bike in for now. The lot off the road is fenced while crews build.",
        details: [
          {
            title: "Getting there",
            points: ["Walk in along the river trail."],
          },
        ],
        when: { kind: "as_of" },
        source: {
          url: SAWYER_URL,
          quotes: [
            "The park remains open to pedestrian and bike users along the Deschutes River Trail; however, beginning Monday, Oct. 26, the parking lot, accessed from O.B. Riley Road, will be closed for construction activity.",
          ],
        },
      },
      deps(old),
    );
    expect(r.cut.join(" ")).toMatch(/as_of story must be current|last year's/);
  });

  it("a bare year as an as_of anchor on a page that isn't fresh", async () => {
    const stale = (_u: string, h: string) =>
      h
        .replaceAll("2026-11-24", "2026-09-01")
        .replaceAll("November 24, 2026", "September 1, 2026");
    const r = await check(
      {
        topic: "registration",
        town: "Bend",
        headline: "Winter and spring sign-ups open together again",
        what: "You can plan the whole season at once this year.",
        details: [
          {
            title: "What changed",
            points: ["Sign-ups cover winter and spring."],
          },
        ],
        when: { kind: "as_of" },
        source: {
          url: REG_URL,
          quotes: [
            "Prior to 2020, winter and spring registrations opened together, so this marks a return to a past process,",
            "All winter and spring programs open for registration including recreation, enrichment, sports, swim lessons and aquatics.",
          ],
        },
      },
      deps(stale),
    );
    expect(r.cut.join(" ")).toMatch(/as_of story must be current/);
  });

  it("a page that already says postponed", async () => {
    const postponed = (_u: string, h: string) =>
      h.replace(
        "<title>Registration opens Dec. 8",
        "<title>Postponed: Registration opens Dec. 8",
      );
    const r = await check(baseline, deps(postponed));
    expect(r.cut.join(" ")).toMatch(/the page says "postponed"/);
  });

  it("an older story from the related-news list on a county page", async () => {
    const r = await check({
      topic: "safety",
      town: "Deschutes County",
      headline: "County shares a fire statement",
      what: "The county posted a statement about a fire.",
      details: [{ title: "What to know", points: ["Read the statement."] }],
      when: { kind: "as_of" },
      source: {
        url: "https://www.deschutes.org/Home/Components/News/News/361/",
        quotes: ["Statement from County Commissioners on Darlene 3 Fire"],
      },
    });
    expect(r.cut.join(" ")).toMatch(/main content/);
  });
});

describe("the real pages, read", () => {
  it("drops the county page's related stories, and its several Posted on lines", () => {
    const p = read("https://www.deschutes.org/Home/Components/News/News/361/");
    expect(p.main).not.toMatch(/Related News|Darlene 3 Fire/);
    expect(p.publishedDay).toBeNull();
  });
  it("reads the library's numeric Date Posted", () => {
    expect(
      read("https://www.deschuteslibrary.org/about/news/80435").publishedDay,
    ).toBe("2026-11-20");
  });
  it("reads BPRD's own published time and headlines", () => {
    const p = read(REG_URL);
    expect(p.publishedDay).toBe("2026-11-24");
    expect(p.heads).toContain(
      "Registration opens Dec. 8 for winter and spring recreation programs - Bend Park and Recreation District",
    );
  });
  it("the re-check reads the headlines every time, even on an unchanged page", async () => {
    const r = await check(baseline);
    const it0 = r.items![0];
    const same = read(REG_URL);
    expect(recheckItem(it0, same, SLOT)).toBeNull();
    const retitled = read(REG_URL, (h) =>
      h.replace("<title>Registration", "<title>Canceled: Registration"),
    );
    expect(recheckItem(it0, retitled, SLOT)).toMatch(/now says "canceled"/);
    expect(
      recheckItem(
        it0,
        { ...same, finalUrl: "https://www.oregon.gov/oha/x" },
        SLOT,
        {
          sameSource: (u) => u.includes("bendparksandrec.org"),
        },
      ),
    ).toMatch(/redirects off its source/);
  });
});

/**
 * The third review's cases (__fixtures__/news/review3-cases.json), on the
 * real pages: the BPRD registration and ice pages (the ice page made
 * fresh, so its claims are what's tested), and Bend-La Pine Schools'
 * calendar page, untrimmed.
 */
const CASES = JSON.parse(
  readFileSync(join(DIR, "review3-cases.json"), "utf8"),
) as Record<string, Record<string, unknown> & { headline: string }>;
const REAL: Record<string, string> = {
  "https://www.bendparksandrec.org/news/registration-opens-dec-8-for-winter-and-spring-recreation-programs/":
    "bprd-registration.html",
  "https://www.bendparksandrec.org/news/ice-season-opens-at-the-pavilion/":
    "bprd-ice-season.html",
  "https://www.blschools.org/parent-resources/calendar": "bls-calendar.html",
};
const realDeps: NewsDeps = {
  ...deps(),
  fetch: async (u) => {
    const f = REAL[u];
    if (!f) return { status: 404, main: "", title: "" };
    const h = readFileSync(join(DIR, f), "utf8").replaceAll(
      "2026-10-21",
      "2026-12-01",
    );
    return { status: 200, finalUrl: u, ...mainPage(h, u) };
  },
};
const review = async (name: string, over: Record<string, unknown> = {}) => {
  const r = await check({ ...CASES[name], ...over }, realDeps);
  return { ...r, all: [...r.errors, ...r.cut].join(" ") };
};

describe("the third review's cases, on the real pages", () => {
  it("the honest stories pass", async () => {
    for (const [name, headline] of [
      ["reg_control", "BPRD winter sign-ups open Dec 8 at 6 am"],
      ["ice_legit", "The Pavilion rink is open for skating"],
      ["bls_winter_break", "Winter break runs Dec 21 to Jan 1"],
    ]) {
      const r = await review(name, { headline });
      expect(r.all, name).toBe("");
      expect(r.ok, name).toBe(true);
    }
  });
  it("a time from another listing line (5:30 am is Juniper's doors)", async () => {
    expect((await review("reg_wrong_time_530")).all).toMatch(
      /"5:30 am" isn't printed in the quote that gives the story's date/,
    );
  });
  it("every Tuesday, when the page says one Tuesday", async () => {
    expect((await review("reg_every_tuesday")).all).toMatch(
      /"every Tuesday" says it happens again and again/,
    );
  });
  it("a place the page never puts with that day", async () => {
    expect((await review("reg_wrong_place_friday")).all).toMatch(
      /no quote puts Pavilion and that day together/,
    );
  });
  it("kids skate free, when only children under 3 do", async () => {
    expect((await review("ice_kids_free")).all).toMatch(
      /"free" isn't in your quotes for kids/,
    );
  });
  it("free rentals from a pass's sessions, and kids at the youth price", async () => {
    const r = (await review("ice_kids_8_rental_free")).all;
    expect(r).toMatch(/"free" isn't in your quotes for rentals/);
    expect(r).toMatch(/"\$8" isn't in your quotes for kids/);
  });
  it("one price for kids and adults, when only adults pay it", async () => {
    expect((await review("ice_adult_price_as_kids")).all).toMatch(
      /"\$10" isn't in your quotes for kids/,
    );
  });
  it("the older adults' price as the kids'", async () => {
    expect((await review("ice_kids_10_after_adults")).all).toMatch(
      /"\$9" isn't in your quotes for kids/,
    );
  });
  it("an old year's IB calendar on the same page", async () => {
    expect(
      (
        await review("bls_winter_break_ib_oldyear", {
          headline: "Winter break starts Dec 20",
        })
      ).all,
    ).toMatch(/the quote for 2026-12-20 is from another year/);
  });
});

describe("full-size pages", () => {
  it("reads a 2 MB parks facility page (the 4 MB cap) for its main content", () => {
    const html = gunzipSync(
      readFileSync(join(DIR, "bprd-pavilion-full.html.gz")),
    ).toString();
    expect(html.length).toBeGreaterThan(2 * 1024 * 1024);
    expect(html.length).toBeLessThan(HTML_MAX_BYTES);
    const p = mainPage(
      html,
      "https://www.bendparksandrec.org/facility/the-pavilion/",
    );
    expect(p.main).toMatch(/Family Skate: Open skate for families/);
    // An evergreen facility page: its 2016 publish day vouches for nothing.
    expect(p.publishedDay).toBe("2016-10-08");
    expect(yearHolds("December 25: Closed", "2026-12-25", p, SLOT)).toBe(false);
  });
  it("reads the district calendar untrimmed, with its headings", () => {
    const url = "https://www.blschools.org/parent-resources/calendar";
    const p = mainPage(
      readFileSync(join(DIR, "bls-calendar.html"), "utf8"),
      url,
    );
    expect(p.headAt.length).toBeGreaterThan(5);
    expect(p.publishedDay).toBeNull();
  });
});
