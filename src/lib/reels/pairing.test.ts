import { describe, expect, it } from "vitest";
import { isIconName } from "@/components/icons";
import { pagePairsFromSlides } from "@/lib/pairing-pages";
import { CLEARS_UP, type MashupRow } from "@/lib/social/compose";
import type { PostSpec } from "@/lib/social/model";
import {
  CAROUSEL_MADE,
  fixtureCarousel,
  fixtureRows,
  PAIRING_WEEK,
} from "./__fixtures__/pairing-week";
import { brollCuts, musicKeyword } from "./list-format";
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
      title: "Park pairings",
      sub: "Dec 18–20",
      // The payoff first: what the grown-ups get, then the kids.
      hook: "A warm cup for you.\nA playground\nfor them.",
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
      [4, "Sparrow Bakery Northwest Crossing", "cup", "playground"],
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
    expect(shortPlace("Big Sky Bagels Coffee House")).toBe(
      "Big Sky Bagels Coffee",
    );
    expect(shortPlace("Roasters")).toBe("Roasters");
    expect(shortPlace("Thump Coffee")).toBe("Thump Coffee");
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
      line: "Kids build gingerbread houses",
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

describe("the pairing reel's music", () => {
  it("is a holiday search in December (never the list reel's), else a cafe sound", () => {
    expect(pairingMusicKeyword("2026-12-14")).toBe("holiday instrumental");
    expect(pairingMusicKeyword("2026-11-30")).toBe("holiday instrumental");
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
  it("holds a card 3.4 s plus 0.09 s a word, 4 to 6.5 s", () => {
    expect(cardSeconds(5)).toBe(4);
    expect(cardSeconds(14)).toBe(4.7);
    expect(cardSeconds(60)).toBe(6.5);
  });

  it("is a 2 s hook, each card's hold and a 3 s end card", () => {
    const spec = drafted();
    const holds = pairHolds(spec);
    expect(holds).toEqual([4.9, 4.9, 4.9, 5.3]);
    expect(plan(spec).map((b) => `${b.kind}:${b.s}`)).toEqual([
      "hook:2",
      ...holds.map((s) => `pair:${s}`),
      "end:3",
    ]);
    expect(reelSeconds(spec)).toBe(pairingSeconds(spec));
    expect(pairingSeconds(spec)).toBe(25);
    expect(frames(spec)).toHaveLength(750);
    expect(settled(spec).map((s) => s.frame)).toEqual([
      58, 205, 352, 499, 658, 739,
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
    const pair2 = f.slice(207, 354);
    expect(pair2[0]).toMatchObject({ screen: "ppair", n: 2, t: 0, deal: 0 });
    expect(pair2[8]).toMatchObject({ deal: 1 });
    expect(
      new Set(pair2.slice(40).map((x) => JSON.stringify({ ...x, seed: 0 })))
        .size,
    ).toBe(1);
    expect(f[0]).toMatchObject({ screen: "phook" });
    expect(f.at(-1)).toMatchObject({ screen: "pend", fade: 1 });
    expect(f.at(-12)).toMatchObject({ screen: "pend", fade: 0 });
  });

  it("cuts the B-roll on each card, the end card back on the hook's clip", () => {
    const cuts = brollCuts(
      ["a", "b", "c", "d"],
      PAIRING_WEEK,
      [60, 147, 147, 159, 90],
    );
    expect(cuts.map((c) => c.frames)).toEqual([60, 147, 147, 159, 90]);
    expect(new Set(cuts.slice(0, 4).map((c) => c.clip)).size).toBe(4);
    expect(cuts.at(-1)!.clip).toBe(cuts[0].clip);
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
      line: "Tree-house play garden and a train engine for preschoolers",
    });
    expect(v.pairs.map((p) => p.tilt)).toEqual([-1.5, 1, -0.5, -1.5]);
    expect(v).toMatchObject({
      title: "Park pairings",
      dates: "Dec 18–20",
      highlight: "playground",
      spots: "4 spots in Bend",
      icon: "cup",
      anchor: "playground",
      cover: { word: "Coffee", pill: "4 cafes + playgrounds", towns: "Bend" },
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
    expect(view).toMatchObject({ title: "Rainy-day pairings", anchor: "rain" });
    expect(wet.hook).toBe("A warm cup for you.\nRoom to play\nfor them.");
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
