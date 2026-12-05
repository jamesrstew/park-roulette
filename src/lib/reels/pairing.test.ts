import { describe, expect, it } from "vitest";
import { isIconName } from "@/components/icons";
import { pagePairsFromSlides } from "@/lib/pairing-pages";
import { CLEARS_UP } from "@/lib/social/compose";
import type { PostSpec } from "@/lib/social/model";
import {
  CAROUSEL_MADE,
  fixtureCarousel,
  fixtureRows,
  PAIRING_WEEK,
} from "./__fixtures__/pairing-week";
import { musicKeyword } from "./list-format";
import {
  carouselMismatch,
  hookLines,
  pairingLine,
  pairingMusicKeyword,
  pairingProblems,
  pairingSeconds,
  pairingSource,
  pairingSpec,
  pairingView,
  pairSlides,
} from "./pairing";
import { parseSpec, renderProblems, type ReelSpec } from "./spec";
import { beatMarks, frames, plan, reelSeconds, settled } from "./timeline";

const source = () => pairingSource(fixtureCarousel())!;
const drafted = (): ReelSpec => {
  const parsed = parseSpec(pairingSpec({ week: PAIRING_WEEK, ...source() }));
  if (!parsed.ok) throw new Error(parsed.problems.join("; "));
  return parsed.spec;
};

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
      hook: "4 cafes near\na playground",
      end: "Save this for the weekend.",
      source: "pairings",
      topic: "coffee",
    });
    expect(spec.items.map((i) => [i.n, i.name, i.icon, i.icon2])).toEqual([
      [1, "Thump Coffee", "cup", "playground"],
      [2, "Megaphone Coffee Company and Roastery", "cup", "playground"],
      [3, "Lone Pine Coffee Roasters", "cup", "playground"],
      [4, "Sparrow Bakery Northwest Crossing", "cup", "playground"],
    ]);
  });

  it("captions it as the carousel, with Link in bio (a reel has no keyword DMs)", () => {
    const spec = drafted();
    const carousel = fixtureCarousel().spec.caption!;
    expect(carousel).toContain("Comment PARK");
    expect(spec.caption).not.toContain("Comment PARK");
    expect(spec.caption).toBe(
      carousel.replace(
        "Comment PARK and we'll DM you every link. Follow us first so it reaches you.",
        "Link in bio.",
      ),
    );
    expect(spec.caption).toContain(
      "1. Thump Coffee + Farewell Bend Park, Bend (6-minute walk)",
    );
    expect(spec.caption).toContain(
      "Hours change with the seasons, so check before you go.",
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
    const spec = drafted();
    expect(renderProblems(spec, isIconName)).toEqual([]);
    const s = structuredClone(spec);
    s.caption = s.caption.replace("@bendparks", "@someoneelse");
    expect(renderProblems(s, isIconName)).toContainEqual(
      expect.stringMatching(/caption names @someoneelse/),
    );
  });

  it("never has a drinks word, even in a row", () => {
    const rows = fixtureRows();
    rows[0] = { ...rows[0], trait: "A beer garden next to the swings" };
    const s = pairingSpec({
      week: PAIRING_WEEK,
      ...pairingSource(fixtureCarousel(rows))!,
    });
    expect(pairingProblems(s, isIconName)).toContainEqual(
      expect.stringMatching(/drinks word/),
    );
  });

  it("goes only on a park pairings week", () => {
    const s = pairingSpec({ week: "2026-12-07", ...source() });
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

describe("the hook's lines", () => {
  it("breaks the headline by hand, never after a or the", () => {
    expect(hookLines("4 cafes near a playground")).toBe(
      "4 cafes near\na playground",
    );
    expect(hookLines("5 food truck lots near somewhere to play")).toBe(
      "5 food truck lots near\nsomewhere to play",
    );
    expect(hookLines("3 breweries + something for the kids")).toBe(
      "3 breweries\n+ something for\nthe kids",
    );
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
  it("is a 3 s hook, 5 s a pair and a 4.5 s end card", () => {
    const spec = drafted();
    expect(plan(spec).map((b) => `${b.kind}:${b.s}`)).toEqual([
      "hook:3",
      "pair:5",
      "pair:5",
      "pair:5",
      "pair:5",
      "end:4.5",
    ]);
    expect(reelSeconds(spec)).toBe(pairingSeconds(4));
    expect(pairingSeconds(4)).toBe(27.5);
    expect(frames(spec)).toHaveLength(825);
    expect(settled(spec).map((s) => s.frame)).toEqual([
      88, 227, 377, 527, 677, 823,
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

  it("holds each pair once it settles, then wipes it out", () => {
    const f = frames(drafted());
    const pair1 = f.slice(90, 240);
    expect(pair1[0]).toMatchObject({ screen: "ppair", n: 1, t: 0, wipe: 0 });
    expect(
      new Set(
        pair1.slice(40, 100).map((x) => JSON.stringify({ ...x, seed: 0 })),
      ).size,
    ).toBe(1);
    expect(pair1.at(-1)).toMatchObject({ wipe: 1 });
    expect(f[0]).toMatchObject({ screen: "phook" });
    expect(f.at(-1)).toMatchObject({ screen: "pend" });
  });
});

describe("what the template draws", () => {
  it("draws each pair from its row, with a park's label in a bad-weather set", () => {
    const v = pairingView(drafted());
    expect(v.pairs).toHaveLength(4);
    expect(v.pairs[1]).toMatchObject({
      n: 2,
      of: 4,
      place: "Megaphone Coffee Company and Roastery",
      park: "Al Moody Park",
      apart: "Short drive",
      walk: false,
      label: "At the park",
      trait: "Tree-house play garden and a train engine for preschoolers",
    });
    expect(v).toMatchObject({
      title: "Park pairings",
      dates: "Dec 18–20",
      highlight: "playground",
      towns: "Bend",
      icon: "cup",
      anchor: "playground",
    });
    // Rain, with indoor places leading: the parks are for a dry spell.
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
    const wet = pairingSpec({ week: PAIRING_WEEK, ...src });
    expect(pairingProblems(wet, isIconName)).toEqual([]);
    const view = pairingView(wet);
    expect(view.pairs.map((p) => p.label)).toEqual([
      "At the library",
      "At the library",
      CLEARS_UP,
      CLEARS_UP,
    ]);
    expect(view).toMatchObject({ title: "Rainy-day pairings", anchor: "rain" });
    // Dry, the same set is plain.
    expect(pairingView(drafted()).pairs[2].label).toBe("At the park");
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
