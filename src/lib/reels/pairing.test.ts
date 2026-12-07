import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { textWidth } from "@/components/social/fit";
import { isIconName } from "@/components/icons";
import { pagePairsFromSlides } from "@/lib/pairing-pages";
import {
  CLEARS_UP,
  composeMashup,
  fridayToSunday,
  type MashupRow,
  rowFacts,
} from "@/lib/social/compose";
import { openerFor } from "@/lib/social/greeting";
import { CATALOG } from "@/lib/news/catalog";
import { mashupCopy } from "@/lib/social/mashup";
import type { PostSpec } from "@/lib/social/model";
import {
  CAROUSEL_MADE,
  fixtureCarousel,
  fixtureRows,
  PAIRING_DAY,
  PAIRING_WEEK,
} from "./__fixtures__/pairing-week";
import { brollCuts, listDates, musicKeyword } from "./list-format";
import {
  comboWord,
  eventAnchorsAllowed,
  mashupKicker,
  pairsLine,
  setPhrase,
  townLead,
  weekendOf,
} from "@/lib/social/mashup";
import {
  carouselMismatch,
  cardSeconds,
  pairCard,
  pairHolds,
  pairingLine,
  pairingMusicKeyword,
  pairingProblems,
  pairingSeconds,
  pairingSource,
  pairingSpec,
  pairingFollow,
  pairingHook,
  pairingView,
  pairSlides,
  shortPlace,
  wrapLine,
} from "./pairing";
import {
  parseSpec,
  renderProblems,
  type ReelSpec,
  type ReelSpecInput,
} from "./spec";
import { beatMarks, frames, plan, reelSeconds, settled } from "./timeline";

const source = (rows = fixtureRows()) => pairingSource(fixtureCarousel(rows))!;
const parsed = (s: ReelSpecInput): ReelSpec => {
  const p = parseSpec(s);
  if (!p.ok) throw new Error(p.problems.join("; "));
  return p.spec;
};
const drafted = (rows = fixtureRows()): ReelSpec =>
  parsed(pairingSpec({ week: PAIRING_WEEK, ...source(rows) }));

describe("the pairing reel's spec, from its carousel", () => {
  it("takes the carousel's rows, theme, cycle, tags and when its names were read", () => {
    const s = source();
    expect(s.rows.map((r) => r.place)).toEqual(
      fixtureRows().map((r) => r.place),
    );
    expect(s.pairing).toMatchObject({
      theme: "coffee",
      cycle: 1,
      variant: 0,
      weather: null,
      source: { postId: 41, namesAt: CAROUSEL_MADE.toISOString() },
    });
    expect(s.pairing.tags.map((t) => t.handle)).toEqual(["bendparks"]);
  });

  it("isn't made from anything but a park pairings carousel of 3 to 5 pairs", () => {
    const c = fixtureCarousel();
    expect(pairingSource({ ...c, kind: "unpack" })).toBeNull();
    expect(
      pairingSource(fixtureCarousel(fixtureRows().slice(0, 2))),
    ).toBeNull();
  });

  it("drafts a finished spec: every word from the carousel, ready to render", () => {
    const spec = drafted();
    expect(renderProblems(spec, isIconName)).toEqual([]);
    expect(spec).toMatchObject({
      id: "2026-12-14-pairing",
      kind: "pairing",
      week: PAIRING_WEEK,
      // Bend, in the first second (every pair is in Bend).
      title: "Bend park mashups",
      sub: "Dec 18–20",
      // The payoff first: what the grown-ups get, then the kids.
      hook: "Warm cups for you.\nPlaygrounds\nfor them.",
      end: "Save this for the weekend.",
      source: "pairings",
      topic: "coffee",
    });
    // No countdown beat in the file it writes.
    expect("drum" in pairingSpec({ week: PAIRING_WEEK, ...source() })).toBe(
      false,
    );
    // Names on screen lose their business suffix; the caption keeps them.
    expect(spec.items.map((i) => [i.n, i.name, i.icon, i.icon2])).toEqual([
      [1, "Thump Coffee", "cup", "playground"],
      [2, "Megaphone Coffee", "cup", "playground"],
      [3, "Lone Pine Coffee", "cup", "playground"],
      [4, "Sparrow Bakery", "cup", "playground"],
    ]);
    expect(spec.caption).toContain("Megaphone Coffee Company and Roastery");
  });

  it("captions it as the carousel, with Link in bio (a reel has no keyword DMs)", () => {
    const spec = drafted();
    const carousel = fixtureCarousel().spec.caption!;
    expect(carousel).toContain("Comment PARK");
    expect(spec.caption).toBe(
      carousel.replace(
        "Comment PARK and we'll DM you every link. Follow us first so it reaches you.",
        "Link in bio.",
      ),
    );
    expect(spec.caption).toContain(
      "1. Thump Coffee + Farewell Bend Park, Bend (6-minute walk)",
    );
    expect(spec.caption).toContain("On this list: @bendparks");
    expect(spec.caption).toMatch(/#BendOregon #CentralOregon #BendKids$/);
  });

  it("refuses any hand edit: a name, a line, the caption, the hook", () => {
    const spec = drafted();
    const edit = (f: (s: ReelSpec) => void) => {
      const s = structuredClone(spec);
      f(s);
      return pairingProblems(s, isIconName);
    };
    expect(edit((s) => (s.items[0].name = "Thump"))).toContainEqual(
      expect.stringMatching(/pair 1: its words/),
    );
    expect(edit((s) => (s.items[1].say = "We love it here"))).toContainEqual(
      expect.stringMatching(/pair 2: its words/),
    );
    expect(edit((s) => (s.caption += "\nSo good!"))).toContainEqual(
      expect.stringMatching(/the caption isn't/),
    );
    expect(edit((s) => (s.hook = "Coffee + a playground"))).toContainEqual(
      expect.stringMatching(/^hook must be/),
    );
    expect(edit((s) => (s.items[0].when = "SAT 10 AM"))).toContainEqual(
      expect.stringMatching(/has no when/),
    );
    expect(edit((s) => (s.songMood = "epic trailer"))).toContainEqual(
      expect.stringMatching(/^songMood must be/),
    );
  });

  it("refuses another account's handle in its caption, but tags its own", () => {
    const s = drafted();
    s.caption = s.caption.replace("@bendparks", "@someoneelse");
    expect(renderProblems(s, isIconName)).toContainEqual(
      expect.stringMatching(/caption names @someoneelse/),
    );
  });

  it("never has a drinks word, even in a row", () => {
    const rows = fixtureRows();
    rows[0] = { ...rows[0], trait: "A beer garden next to the swings" };
    expect(pairingProblems(drafted(rows), isIconName)).toContainEqual(
      expect.stringMatching(/drinks word/),
    );
  });

  it("has each place, brand and anchor once (as the carousel picks them)", () => {
    const rows = fixtureRows();
    // Two branches of one cafe, and one park twice.
    rows[3] = {
      ...rows[3],
      place: "Lone Pine Coffee Roasters",
      parkSlug: rows[2].parkSlug,
    };
    const bad = pairingProblems(drafted(rows), isIconName);
    expect(bad).toContainEqual("pair 4: its place's name is in two pairs");
    expect(bad).toContainEqual("pair 4: its anchor is in two pairs");
    rows[3] = { ...rows[3], placeId: rows[2].placeId };
    expect(pairingProblems(drafted(rows), isIconName)).toContainEqual(
      "pair 4: its place is in two pairs",
    );
  });

  it("goes only on a park pairings week", () => {
    const s = parsed(pairingSpec({ week: "2026-12-07", ...source() }));
    expect(pairingProblems(s, isIconName)).toContainEqual(
      expect.stringMatching(/park pairings week/),
    );
  });
});

describe("its carousel, before it goes", () => {
  it("matches the carousel it was made from", () => {
    expect(carouselMismatch(drafted(), fixtureCarousel().spec)).toBeNull();
  });

  it("doesn't once the carousel lost a pair or changed theme", () => {
    const fewer = fixtureCarousel(fixtureRows().slice(0, 3)).spec;
    expect(carouselMismatch(drafted(), fewer)).toMatch(/pairs changed/);
    const other: PostSpec = structuredClone(fixtureCarousel().spec);
    other.facts.mashup!.theme = "treats";
    expect(carouselMismatch(drafted(), other)).toMatch(/theme changed/);
  });
});

describe("the words on a card", () => {
  it("trims a business suffix while two words are left", () => {
    expect(shortPlace("Megaphone Coffee Company and Roastery")).toBe(
      "Megaphone Coffee",
    );
    expect(shortPlace("Lone Pine Coffee Roasters")).toBe("Lone Pine Coffee");
    expect(shortPlace("Bend Brewing Co.")).toBe("Bend Brewing");
    // A trailing generic "Coffee House", "Coffee Co." or "Cafe" goes too.
    expect(shortPlace("Big Sky Bagels Coffee House")).toBe("Big Sky Bagels");
    expect(shortPlace("Sisters Bakery Cafe")).toBe("Sisters Bakery");
    expect(shortPlace("Looney Bean Coffee Co.")).toBe("Looney Bean");
    expect(shortPlace("Thump Coffee House")).toBe("Thump Coffee House");
    expect(shortPlace("Roasters")).toBe("Roasters");
    expect(shortPlace("Thump Coffee")).toBe("Thump Coffee");
    // A branch's part of town goes too.
    expect(shortPlace("Sparrow Bakery Northwest Crossing")).toBe(
      "Sparrow Bakery",
    );
    expect(shortPlace("Thump Coffee NWX")).toBe("Thump Coffee");
    expect(shortPlace("Bend Burger Company Old Mill")).toBe("Bend Burger");
    expect(shortPlace("Thump Coffee The Box Factory")).toBe("Thump Coffee");
    // One word left would be too few: the whole name stays.
    expect(shortPlace("Kebaba The Box Factory")).toBe("Kebaba The Box Factory");
    expect(shortPlace("Spoken Moto Bend")).toBe("Spoken Moto");
    expect(shortPlace("Downtown")).toBe("Downtown");
  });

  it("names an event's day, time and place, and keeps its line short", () => {
    const ev: MashupRow = {
      ...fixtureRows()[0],
      kind: "event",
      park: "Gingerbread Workshop",
      parkSlug: "gingerbread@2026-12-19",
      label: "This weekend",
      sheltered: true,
      anchorIcon: "calendar",
      trait:
        "Saturday at 10:30 AM, at Downtown Bend Library. Kids build gingerbread houses.",
      event: {
        slug: "gingerbread",
        day: "2026-12-19",
        start: "10:30",
        venue: "Downtown Bend Library",
      },
    };
    expect(pairCard(ev, null)).toMatchObject({
      label: "Sat 10:30 am · Downtown Bend Library",
      line: "Kids build gingerbread\u00a0houses",
    });
    // A park's name says it's a park: no label. A drive is "Quick drive".
    const park = pairCard(fixtureRows()[1], null);
    expect(park).toMatchObject({ label: "", chip: "Quick drive" });
    expect(pairCard(fixtureRows()[1], "wet").label).toBe(CLEARS_UP);
  });

  it("breaks the hook by hand, never after a or the, and never leaves one word alone", () => {
    expect(wrapLine("A playground for them.", 16)).toEqual([
      "A playground",
      "for them.",
    ]);
    expect(wrapLine("Indoor play for them.", 16)).toEqual([
      "Indoor play",
      "for them.",
    ]);
  });
});

describe("Monday, and Bend first", () => {
  it("the hook's tab fits every kicker with the longest weekend, at its smallest type", () => {
    const html = readFileSync(
      join(__dirname, "../../../scripts/reels/list.html"),
      "utf8",
    );
    const m =
      /class="pkick paper fit1" data-max="\d+" data-min="(\d+)" data-w="(\d+)"/.exec(
        html,
      );
    expect(m).not.toBeNull();
    const [min, w] = [Number(m![1]), Number(m![2])];
    // fit.ts's widths (6% over), with Gochi Hand's own advances for the
    // two marks it counts as a wide 0.75 em (its hmtx: en dash 0.613 em,
    // middle dot 0.314 em), plus the tab's padding (34 px) and the dot's
    // margins (14 px), as list.html's .pkick draws them.
    const MARKS: Record<string, number> = { "–": 0.613, "·": 0.314 };
    const tab = (k: string, d: string) => {
      const s = `${k}·${d}`;
      const marks = [...s].reduce((a, ch) => a + (MARKS[ch] ?? 0), 0);
      return (
        textWidth(s.replace(/[–·]/g, ""), min) +
        marks * min * 1.06 +
        2 * 34 +
        2 * 14
      );
    };
    // Every weekend of a year: the longest dates cross a month.
    const dates = Array.from({ length: 53 }, (_, i) =>
      listDates(
        fridayToSunday(
          new Date(Date.UTC(2027, 0, 4 + 7 * i)).toISOString().slice(0, 10),
        ),
      ),
    );
    expect(dates).toContain("Apr 30–May 2");
    const towns = [["Bend"], ["Bend", "Redmond"], ["Redmond", "Sisters"]];
    for (const word of ["combos", "mashups"] as const)
      for (const weather of ["wet", "snow", "cold", null] as const)
        for (const t of towns)
          for (const d of dates) {
            const k = mashupKicker(word, weather, t);
            expect(tab(k, d), `${k} · ${d}`).toBeLessThanOrEqual(w);
          }
  });

  it("on a mashups week, the carousel and its reel say mashup alike (variant 1)", () => {
    // Variant 1's intro says the word ("Each mashup is ..."). mashupCopy
    // finds it from the slot date, wherever the copy is drawn: the
    // morning's carousel, its redraw (pruneMashup) and the reel.
    const carousel = fixtureCarousel(fixtureRows(), 1);
    expect(carousel.spec.modelText).toContain("Each mashup is");
    expect(carousel.spec.slides[0]).toMatchObject({
      kicker: "Bend park mashups",
    });
    const reel = parsed(
      pairingSpec({ week: PAIRING_WEEK, ...pairingSource(carousel)! }),
    );
    expect(reel.title).toBe("Bend park mashups");
    expect(carouselMismatch(reel, carousel.spec)).toBeNull();
    // The captions differ only in the call to action (a reel has no DMs).
    const ours = reel.caption.split("\n");
    const theirs = carousel.spec.caption!.split("\n");
    expect(ours).toHaveLength(theirs.length);
    expect(ours.filter((l, i) => l !== theirs[i])).toEqual(["Link in bio."]);
    // The pairing week's copy, drawn again for its date, says it too.
    const facts = rowFacts(fixtureRows(), { weather: null, shops: null });
    expect(mashupCopy("coffee", facts, 12, 1, PAIRING_DAY).intro).toContain(
      "Each mashup is",
    );
    expect(mashupCopy("coffee", facts, 12, 1, "2026-12-28").intro).toContain(
      "Each combo is",
    );
  });

  it("says combos and mashups by turns, the reel and its carousel alike", () => {
    // One word a post, by turns over the pairing weeks.
    expect(
      ["2026-11-30", "2026-12-14", "2026-12-28", "2027-01-11"].map(comboWord),
    ).toEqual(["combos", "mashups", "combos", "mashups"]);
    const facts = {
      count: 4,
      walks: 4,
      shops: null,
      allParks: true,
      allSheltered: false,
      anyEvent: false,
      weather: null,
    } as unknown as Parameters<typeof mashupCopy>[1];
    expect(mashupCopy("coffee", facts, 6, 1, "2026-12-14").intro).toBe(
      "Start with a cup, then the playground. Each mashup is a short walk apart.",
    );
    expect(mashupCopy("coffee", facts, 6, 1, "2026-11-30").intro).toMatch(
      /Each combo is/,
    );
    // Any day of the week gives its word.
    expect(comboWord("2026-12-18")).toBe("mashups");
    expect(comboWord("2027-01-01")).toBe("combos");
    expect(pairingFollow("2026-12-28")).toBe("New combos every other Monday.");
    expect(pairingFollow(PAIRING_WEEK)).toBe("New mashups every other Monday.");
    // The fixture's week says mashups: the carousel's cover and the
    // reel's tab, cover and end card all alike.
    const head = fixtureCarousel().spec.slides[0];
    const reel = drafted();
    expect(head.t === "headline" && head.kicker).toBe("Bend park mashups");
    expect(reel.title).toBe("Bend park mashups");
    expect(pairingView(reel).follow).toBe("New mashups\nevery other Monday.");
  });

  it("pairs a Monday set with the coming weekend, and no events", () => {
    expect(weekendOf("2026-12-14")).toEqual([
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
    expect(weekendOf("2026-12-16")).toEqual([
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
    expect(eventAnchorsAllowed("2026-12-14")).toBe(false);
    expect(eventAnchorsAllowed("2026-12-16")).toBe(true);
  });

  it("says Bend when it's true, and never calls another town Bend", () => {
    // The cover pill and the caption's line two say the set the same way.
    const facts = {
      count: 4,
      walks: 1,
      shops: null,
      allParks: false,
      allSheltered: false,
      anyEvent: true,
    };
    expect(setPhrase("coffee", facts, 4)).toBe("4 coffee stops + fun stuff");
    expect(pairsLine("coffee", facts as Parameters<typeof pairsLine>[1])).toBe(
      "4 coffee stops + fun stuff, each a short walk or drive apart.",
    );
    expect(
      setPhrase("treats", { ...facts, anyEvent: false, allSheltered: true }, 3),
    ).toBe("3 bakeries + indoor play");
    expect(setPhrase("food_trucks", { ...facts, anyEvent: false }, 5)).toBe(
      "5 food truck lots + play spots",
    );
    expect(mashupKicker("combos", null, ["Bend"])).toBe("Bend park combos");
    expect(mashupKicker("combos", null, ["Bend", "Redmond"])).toBe(
      "Bend-area combos",
    );
    expect(mashupKicker("combos", null, ["Redmond", "Sisters"])).toBe(
      "Park combos",
    );
    expect(mashupKicker("combos", "wet", ["Bend"])).toBe("Rainy Bend combos");
    expect(mashupKicker("combos", "snow", ["Bend", "Sisters"])).toBe(
      "Snow-day combos",
    );
    expect(mashupKicker("mashups", null, ["Bend"])).toBe("Bend park mashups");
    expect(mashupKicker("mashups", "cold", ["Bend"])).toBe("Cold Bend mashups");
    expect(townLead(["Bend", "Bend"])).toBe("Bend parents");
    expect(townLead(["Bend", "Redmond"])).toBe("Bend and nearby");
    expect(townLead(["Redmond"])).toBe("Redmond parents");
    expect(townLead(["Redmond", "Sisters"])).toBe(
      "Redmond and Sisters parents",
    );
    expect(townLead(["Redmond", "Sisters", "Madras"])).toBe(
      "Central Oregon parents",
    );
  });

  it("leads the caption with Bend, even with the holiday opener the publisher would add", () => {
    const opener = openerFor("mashup", "2026-12-14", {
      breaks: CATALOG.breaks,
      previous: null,
    });
    const rows = fixtureRows();
    const facts = rowFacts(rows, { weather: null, shops: null });
    const post = composeMashup(
      "coffee",
      rows,
      mashupCopy("coffee", facts, 12, 0, "2026-11-30"),
      {
        month: 12,
        cycle: 1,
        dms: true,
        tags: [],
        variant: 0,
        weather: null,
        shops: null,
        slotDate: "2026-12-14",
        opener,
      },
    );
    const lines = post.caption!.split("\n");
    expect(lines[0]).toBe(
      "Bend parents: warm cups for you, playgrounds for them.",
    );
    // What the set is, said once, on the second line (no headline, no
    // intro repeating the payoff).
    expect(lines[1]).toBe(
      "4 coffee stops + playgrounds, each a short walk or drive apart.",
    );
    expect(post.caption).not.toContain("A warm cup for you");
    expect(post.caption).not.toContain("4 cafes near a playground");
    if (opener) expect(post.caption).not.toContain(opener);
  });

  it("leads the caption with Bend and the payoff, the carousel's and the reel's", () => {
    const spec = drafted();
    expect(spec.caption.split("\n")[0]).toBe(
      "Bend parents: warm cups for you, playgrounds for them.",
    );
    expect(fixtureCarousel().spec.caption!.split("\n")[0]).toBe(
      "Bend parents: warm cups for you, playgrounds for them.",
    );
    expect(fixtureCarousel().spec.slides[0]).toMatchObject({
      kicker: "Bend park mashups",
    });
  });
});

describe("the hook", () => {
  it("is 8 words at most, for every theme, season and set", () => {
    const facts = [
      { allParks: true, anyEvent: false, allSheltered: false },
      { allParks: false, anyEvent: true, allSheltered: false },
      { allParks: false, anyEvent: false, allSheltered: true },
      { allParks: false, anyEvent: false, allSheltered: false },
    ];
    for (const theme of [
      "coffee",
      "food_trucks",
      "breweries",
      "treats",
    ] as const)
      for (const month of [1, 7])
        for (const f of facts) {
          const { hook, highlight } = pairingHook(
            theme,
            { count: 4, walks: 0, weather: null, shops: null, ...f },
            month,
          );
          expect(hook.split(/\s+/).length).toBeLessThanOrEqual(8);
          expect(hook.toLowerCase()).toContain(highlight);
          expect(hook).not.toMatch(/\b(beers?|pints?|drinks?|ales?)\b/i);
        }
  });
});

describe("the pairing reel's music", () => {
  it("is a holiday search in December (never the list reel's), else a cafe sound", () => {
    expect(pairingMusicKeyword("2026-12-14")).toBe("holiday instrumental");
    expect(pairingMusicKeyword("2026-11-30")).not.toMatch(/holiday/);
    expect(pairingMusicKeyword("2026-12-28")).not.toMatch(/holiday/);
    for (let w = 0; w < 30; w++) {
      const week = new Date(Date.UTC(2027, 0, 11 + 14 * w))
        .toISOString()
        .slice(0, 10);
      expect(pairingMusicKeyword(week)).not.toBe(musicKeyword(week));
    }
  });
});

describe("the pairing reel's timeline", () => {
  it("holds a card 3 s plus 0.09 s a word, 4 to 6.5 s", () => {
    expect(cardSeconds(5)).toBe(4);
    expect(cardSeconds(14)).toBe(4.3);
    expect(cardSeconds(60)).toBe(6.5);
  });

  it("squeezes five wordy cards to keep the reel within 26 s, never below 3.6 s", () => {
    const rows = [
      ...fixtureRows(),
      {
        ...fixtureRows()[0],
        place: "Bend Big Sky Bagels",
        placeId: "ChIJfixturePlace0005",
        parkSlug: "juniper-park-bend",
        park: "Juniper Park",
      },
    ].map((r) => ({
      ...r,
      trait:
        "A long line about the climbing net, the slides, the swings and the shade trees by the creek",
    }));
    const spec = drafted(rows);
    const holds = pairHolds(spec);
    expect(holds.every((h) => h >= 3.6)).toBe(true);
    expect(pairingSeconds(spec)).toBeLessThanOrEqual(26);
  });

  it("is a 2 s hook, each card's hold and a 3 s end card", () => {
    const spec = drafted();
    const holds = pairHolds(spec);
    expect(holds).toEqual([4.5, 4.5, 4.5, 4.7]);
    expect(plan(spec).map((b) => `${b.kind}:${b.s}`)).toEqual([
      "hook:2",
      ...holds.map((s) => `pair:${s}`),
      "end:3",
    ]);
    expect(reelSeconds(spec)).toBe(pairingSeconds(spec));
    expect(pairingSeconds(spec)).toBe(23.2);
    expect(frames(spec)).toHaveLength(696);
    expect(settled(spec).map((s) => s.frame)).toEqual([
      58, 193, 328, 463, 604, 685,
    ]);
    expect(beatMarks(spec).beats.map((b) => b.label)).toEqual([
      null,
      "the first pair",
      "the second pair",
      "the third pair",
      "the fourth pair",
      "the end card",
    ]);
  });

  it("deals each card on top of the last, holds it, and fades the end card out", () => {
    const f = frames(drafted());
    const pair2 = f.slice(195, 330);
    expect(pair2[0]).toMatchObject({ screen: "ppair", n: 2, t: 0, deal: 0 });
    // It lands on its 9th frame; its shadow thuds for two frames.
    expect(pair2[8]).toMatchObject({ deal: 1, thud: true });
    expect(pair2[9]).toMatchObject({ thud: true });
    expect(pair2[10]).toMatchObject({ thud: false });
    expect(
      new Set(pair2.slice(40).map((x) => JSON.stringify({ ...x, seed: 0 })))
        .size,
    ).toBe(1);
    expect(f[0]).toMatchObject({ screen: "phook" });
    expect(f.at(-1)).toMatchObject({ screen: "pend", fade: 1 });
    expect(f.at(-12)).toMatchObject({ screen: "pend", fade: 0 });
  });

  it("cuts the B-roll on each card, never the hook's clip, the end card back on it", () => {
    const beats = [60, 135, 135, 135, 141, 90];
    const cuts = brollCuts(["a", "b", "c", "d"], PAIRING_WEEK, beats);
    expect(cuts.map((c) => c.frames)).toEqual(beats);
    const hook = cuts[0].clip;
    expect(cuts.at(-1)).toMatchObject({ clip: hook, copy: 0 });
    const cards = cuts.slice(1, -1);
    expect(cards.some((c) => c.clip === hook)).toBe(false);
    // Three other clips, four cards: each is used once before any comes
    // back, and the one that comes back is flipped and starts later.
    expect(new Set(cards.slice(0, 3).map((c) => c.clip)).size).toBe(3);
    expect(cards.map((c) => c.copy)).toEqual([0, 0, 0, 1]);
    expect(cards.map((c) => c.mirror)).toEqual([false, false, false, true]);
    expect(cards[3].clip).toBe(cards[0].clip);
    expect(cuts.at(-1)!.mirror).toBe(false);
    // One clip: the cards take it from later and later points.
    expect(brollCuts(["a"], PAIRING_WEEK, beats).map((c) => c.copy)).toEqual([
      0, 1, 2, 3, 4, 0,
    ]);
  });
});

describe("what the template draws", () => {
  it("draws each card from its row", () => {
    const v = pairingView(drafted());
    expect(v.pairs).toHaveLength(4);
    expect(v.pairs[1]).toMatchObject({
      n: 2,
      of: 4,
      place: "Megaphone Coffee",
      // "Park" never alone on a line.
      park: "Al Moody Park",
      chip: "Quick drive",
      walk: false,
      label: "",
      // Its last two words stay together on the card.
      line: "Tree-house play garden and a train engine for\u00a0preschoolers",
    });
    expect(v.pairs.map((p) => p.tilt)).toEqual([-1.5, 1, -0.5, -1.5]);
    expect(v).toMatchObject({
      title: "Bend park mashups",
      dates: "Dec 18–20",
      highlight: "playgrounds",
      spots: "4 spots in Bend",
      icon: "cup",
      anchor: "playground",
      // All Bend: the kicker says it; the towns line is for a mixed set.
      cover: {
        word: "Coffee",
        pill: "4 coffee stops + playgrounds",
        towns: "",
      },
    });
  });

  it("leads a bad-weather set indoors, the parks for if it clears up", () => {
    const rows = fixtureRows();
    for (const i of [0, 1])
      rows[i] = {
        ...rows[i],
        kind: "indoor",
        label: "At the library",
        sheltered: true,
        anchorIcon: "book",
      };
    const src = pairingSource(fixtureCarousel(rows))!;
    src.pairing.weather = "wet";
    const wet = parsed(pairingSpec({ week: PAIRING_WEEK, ...src }));
    expect(pairingProblems(wet, isIconName)).toEqual([]);
    const view = pairingView(wet);
    expect(view.pairs.map((p) => p.label)).toEqual([
      "At the library",
      "At the library",
      CLEARS_UP,
      CLEARS_UP,
    ]);
    expect(view).toMatchObject({
      title: "Rainy Bend mashups",
      anchor: "rain",
    });
    expect(wet.hook).toBe("Warm cups for you.\nPlay spots\nfor them.");
  });
});

describe("its pairing page", () => {
  it("is born from the reel's pairs as from the carousel's slides", () => {
    const spec = drafted();
    expect(pagePairsFromSlides(pairSlides(spec))).toEqual(
      pagePairsFromSlides(fixtureCarousel().spec.slides),
    );
    expect(pairingLine(spec.items[0])).toBe(
      "1. Thump Coffee + Farewell Bend Park, Bend (6-minute walk)",
    );
  });
});
