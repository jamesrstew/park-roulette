import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { EventRow, StoredEvent } from "@/lib/events/model";
import { listEligible, weekendDataProblems } from "./events";
import { feedbackAllowed, flagged, reelEmail } from "./package";
import {
  listIcons,
  type ListMeasure,
  draftList,
  layout,
  listEvents,
  listPicks,
  packDay,
} from "./list";
import {
  brollClip,
  brollLoop,
  CAPTION_MORE,
  captionHead,
  isoWeek,
  listHook,
  listLine,
  listCaption,
  listDates,
  listSeconds,
  metaOptions,
  musicKeyword,
  nameCuts,
  nameOrder,
  placeOptions,
  pageSeconds,
  screenWhen,
  teaserOptions,
  townTag,
} from "./list-format";
import {
  parseSpec,
  type ReelItem,
  type ReelSpec,
  renderProblems,
  weekCheck,
} from "./spec";
import { beatMarks, frames, plan, settled } from "./timeline";

/** Thursday, December 3, 2026, 7 am in Bend (the weekly run). */
const THU = new Date("2026-12-03T15:00:00Z");
const WK = { from: "2026-12-04", to: "2026-12-06" };
const [FRI, SAT, SUN] = ["2026-12-04", "2026-12-05", "2026-12-06"];

let id = 0;
function ev(
  slug: string,
  o: Partial<StoredEvent> & {
    kind?: EventRow["kind"];
    status?: EventRow["status"];
    confirm?: EventRow["confirm"];
    town?: string;
    at?: string;
    day?: string;
    start?: string;
    minAge?: number;
  } = {},
): EventRow {
  const { kind, status, confirm, town, at, day, start, minAge, ...data } = o;
  return {
    id: ++id,
    slug,
    kind: kind ?? "one_off",
    status: status ?? "scheduled",
    confirm: confirm ?? "ok",
    lastSeenAt: null,
    factsChangedAt: THU,
    stateChangedAt: null,
    data: {
      title: slug.replace(/-/g, " "),
      dates: [{ day: day ?? SAT, start: start ?? "10:00", end: "11:00" }],
      venue: { name: at ?? `${slug} hall`, town: town ?? "Bend" },
      what: "Kids make something fun with the help of a friendly grown-up.",
      url: `https://example.org/${slug}`,
      evidence: [{ url: `https://example.org/${slug}`, quote: "Sat Dec 5" }],
      ages:
        minAge === undefined
          ? null
          : { kids: true, tags: ["Ages 8-12"], range: [minAge, 18] },
      point: null,
      checkQuote: "Sat Dec 5",
      ...data,
    } as StoredEvent,
  };
}

/** Eight ordinary events across the weekend, one all weekend. */
const weekend = () => [
  ev("tree-lighting", { kind: "annual", day: FRI, start: "17:00" }),
  ev("lights-walk", {
    dates: [
      { day: FRI, start: "16:00", end: "20:00" },
      { day: SAT, start: "16:00", end: "20:00" },
      { day: SUN, start: "16:00", end: "20:00" },
    ],
  }),
  ev("cookie-decorating", { day: FRI, start: "15:00" }),
  ev("story-time", { kind: "series", day: SAT, start: "10:30" }),
  ev("puppet-show", { day: SAT, start: "13:00" }),
  ev("pancake-breakfast", { day: SAT, start: "08:00" }),
  ev("menorah-lighting", { kind: "annual", day: SUN, start: "16:00" }),
  ev("ornament-craft", { day: SUN, start: "11:00", town: "Redmond" }),
];

const picks = (rows: EventRow[]) =>
  listPicks(rows, { now: THU, weekend: WK }).events;

/** A stand-in for Chrome: about 24 name and 28 meta characters a line. */
const measure: ListMeasure = {
  nameLines: (n) => Math.ceil(n.length / 24),
  metaFits: (m) => m.split("\n").every((l) => l.length <= 28),
  teaserFits: (t) => t.length <= 40,
  eventHeight: (nl, ml) => 68 * nl + 52 * ml,
  chip: 110,
  gap: 28,
};

describe("the list's events", () => {
  it("takes the whole newsletter pool, best first", () => {
    const got = picks(weekend());
    expect(got).toHaveLength(8);
    expect(got.map((e) => e.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    // Bend first, one-offs and annual events before a weekly regular.
    expect(got.at(-1)!.town).toBe("Redmond");
    expect(got.findIndex((e) => e.slug === "story-time")).toBe(6);
    const lights = got.find((e) => e.slug === "lights-walk")!;
    expect(lights.when).toBe("ALL WEEKEND · 4PM–8PM");
    expect(lights.days).toEqual([FRI, SAT, SUN]);
  });

  it("ranks a store's promotion and a Friday class before 3 pm last", () => {
    const got = picks([
      ev("sugar-plum", { at: "Anthropologie", kind: "annual", day: SAT }),
      ev("morning-art", { day: FRI, start: "09:30" }),
      ev("puppet-show", { day: SAT, start: "13:00" }),
      ev("bike-parade", { day: SUN, start: "11:00", kind: "series" }),
    ]).map((e) => e.slug);
    // The two good ones by grade, then the two pushed back, by grade.
    expect(got).toEqual([
      "puppet-show",
      "bike-parade",
      "sugar-plum",
      "morning-art",
    ]);
  });

  it("leaves out events for 13 and up", () => {
    const got = picks([
      ...weekend(),
      ev("teen-robotics", { minAge: 13 }),
      ev("tween-art", { minAge: 9 }),
    ]);
    expect(got.map((e) => e.slug)).toContain("tween-art");
    expect(got.map((e) => e.slug)).not.toContain("teen-robotics");
  });

  it("one per program, and one per venue on a page's day", () => {
    const got = picks([
      ...weekend(),
      ev("story-time-again", {
        title: "Story Time: Snow Day",
        day: SUN,
        kind: "series",
      }),
      ev("lego-club", { at: "Art Station", day: SAT }),
      ev("chess-club", { at: "Art Station", day: SAT, start: "14:00" }),
      ev("paint-club", { at: "Art Station", day: SUN }),
    ]).map((e) => e.slug);
    // The snow day outranks the plain story time; one of them goes.
    expect(got.filter((s) => /story-time/.test(s))).toEqual([
      "story-time-again",
    ]);
    expect(got.filter((s) => /club/.test(s))).toEqual([
      "lego-club",
      "paint-club",
    ]);
  });

  it("Bend's good events fill it, up to 15; other towns and regulars stay out", () => {
    const rows: EventRow[] = [];
    for (let i = 0; i < 8; i++)
      rows.push(ev(`sat-${i}`, { day: SAT, start: `1${i}:00` }));
    for (let i = 0; i < 7; i++)
      rows.push(
        ev(`regular-${i}`, { kind: "series", day: SUN, start: `0${i + 1}:00` }),
      );
    // 3 pm: a Friday class before then is held back, 7 pm is late.
    for (let i = 0; i < 9; i++)
      rows.push(ev(`fri-${i}`, { day: FRI, start: `15:0${i}` }));
    rows.push(ev("sisters-fair", { town: "Sisters", day: SAT }));
    rows.push(ev("la-pine-sled", { town: "La Pine", day: SUN }));
    const got = picks(rows);
    expect(got).toHaveLength(15);
    expect(got.every((e) => e.town === "Bend")).toBe(true);
    expect(got.filter((e) => e.kind === "series")).toEqual([]);
  });

  it("short in Bend: the towns next door, then Bend's regulars, up to 8", () => {
    const got = picks([
      ev("tree-lighting", { kind: "annual", day: FRI, start: "17:00" }),
      ev("puppet-show", { day: SAT, start: "13:00" }),
      ev("pancake-breakfast", { day: SAT, start: "08:00" }),
      ev("menorah-lighting", { kind: "annual", day: SUN, start: "16:00" }),
      ev("sisters-fair", { town: "Sisters", day: SAT }),
      ev("madras-parade", { town: "Madras", day: SUN }),
      ev("story-time", { kind: "series", day: SAT, start: "10:30" }),
      ev("art-class", { kind: "series", day: SUN, start: "10:30" }),
      ev("lego-club", { kind: "series", day: SUN, start: "13:30" }),
      ev("sisters-crafts", { kind: "series", town: "Sisters", day: SUN }),
    ]).map((e) => e.slug);
    expect(got).toHaveLength(8);
    for (const s of [
      "sisters-fair",
      "madras-parade",
      "story-time",
      "art-class",
    ])
      expect(got).toContain(s);
    expect(got).not.toContain("sisters-crafts");
  });

  it("English first, and at most 2 library events", () => {
    const got = picks([
      ev("tree-lighting", { kind: "annual", day: FRI, start: "17:00" }),
      ev("puppet-show", { day: SAT, start: "13:00" }),
      ev("pancake-breakfast", { day: SAT, start: "08:00" }),
      ev("menorah-lighting", { kind: "annual", day: SUN, start: "16:00" }),
      ev("cookie-decorating", { day: FRI, start: "15:00" }),
      ev("club-de-lego-en-espanol", {
        title: "Club de LEGO en Español",
        day: SAT,
        start: "14:00",
      }),
      ev("lib-a", { at: "Downtown Library", day: FRI, start: "18:00" }),
      ev("lib-b", { at: "East Bend Library", day: SAT, start: "15:00" }),
      ev("lib-c", {
        at: "Northwest Crossing Library",
        day: SUN,
        start: "13:00",
      }),
    ]).map((e) => e.slug);
    // Five good ones, then two library events to reach 8 (the third
    // would break the cap, and 7 is already over the minimum of 6).
    expect(got).toHaveLength(7);
    expect(got).not.toContain("club-de-lego-en-espanol");
    expect(got.filter((s) => s.startsWith("lib-"))).toHaveLength(2);
  });
});

describe("the list's words", () => {
  it("dates, weeks and the song search", () => {
    expect(listDates(WK)).toBe("Dec 4–6");
    expect(listDates({ from: "2027-01-29", to: "2027-01-31" })).toBe(
      "Jan 29–31",
    );
    expect(listDates({ from: "2026-10-30", to: "2026-11-01" })).toBe(
      "Oct 30–Nov 1",
    );
    expect(isoWeek("2026-12-04")).toBe(49);
    expect(isoWeek("2027-01-01")).toBe(53);
    expect(isoWeek("2027-01-04")).toBe(1);
    // December 1 to 24: the holiday search every other week.
    expect(musicKeyword("2026-11-30")).toBe("acoustic sunny");
    expect(musicKeyword("2026-12-07")).toBe("holiday instrumental");
    expect(musicKeyword("2026-12-28")).not.toBe("holiday instrumental");
  });

  it("a name is its title or a cut of it, never retitled", () => {
    expect(nameCuts("The Winter Lantern: Legend of Caerwyn")).toEqual([
      "The Winter Lantern: Legend of Caerwyn",
      "The Winter Lantern",
      "The Winter Lantern: Legend",
      "The Winter",
    ]);
    // Never ends on "and" or "of".
    expect(nameCuts("Hydro Dipping Ornaments and Cards Playshop")).toEqual([
      "Hydro Dipping Ornaments and Cards Playshop",
      "Hydro Dipping Ornaments and Cards",
      "Hydro Dipping Ornaments",
      "Hydro Dipping",
    ]);
  });

  it("a page drops its own day from the time", () => {
    expect(screenWhen("SAT 10 AM", SAT)).toBe("10 AM");
    expect(screenWhen("SAT 10 AM + 2 PM", SAT)).toBe("10 AM + 2 PM");
    expect(screenWhen("SAT", SAT)).toBe("");
    expect(screenWhen("SAT + SUN 11 AM", SAT)).toBe("Sat + Sun 11 AM");
    expect(screenWhen("ALL WEEKEND · 11AM–5PM", FRI)).toBe(
      "All weekend · 11AM–5PM",
    );
    const it: Pick<ReelItem, "when" | "where" | "town" | "venue"> = {
      when: "SAT 10:30 AM",
      where: "Redmond Library",
      town: "Redmond",
      venue: "Redmond Library",
    };
    expect(metaOptions(it, SAT)).toEqual([
      "10:30 AM · Redmond Library",
      "10:30 AM · Redmond",
      "10:30 AM\nRedmond Library",
      "10:30 AM\nRedmond",
    ]);
    expect(metaOptions({ ...it, when: "SAT" }, SAT)).toEqual([
      "Redmond Library",
      "Redmond",
    ]);
  });

  it("a place: the stored chip, then the venue's short name, then the town", () => {
    // A long venue gets its short name before the town.
    expect(
      placeOptions({
        where: "TEAL Tea + Art Lounge",
        town: "Bend",
        venue: "TEAL Tea + Art Lounge",
      }),
    ).toEqual(["TEAL Tea + Art Lounge", "TEAL Art Lounge", "Bend"]);
    // A chip that's only the town: the venue from the data first.
    expect(
      placeOptions({
        where: "Bend",
        town: "Bend",
        venue: "Old Mill District Center Plaza",
      }),
    ).toEqual(["Old Mill District", "Bend"]);
    expect(
      placeOptions({
        where: "Sunriver",
        town: "Sunriver",
        venue: "The Lodge at Sunriver Resort",
      }),
    ).toEqual(["Sunriver Lodge", "Sunriver"]);
    expect(
      placeOptions({
        where: "Madras",
        town: "Madras",
        venue: "Jefferson County Library",
      }),
    ).toEqual([
      "Jefferson County Library, Madras",
      "Jefferson County Library",
      "Madras",
    ]);
  });

  it('a name drops a trailing "at <its place>" first', () => {
    expect(
      nameOrder("Sugar Plum Sunday at Anthropologie", ["Anthropologie"])[0],
    ).toBe("Sugar Plum Sunday");
    expect(nameOrder("Breakfast at Tiffany's", ["Tower Theatre"])[0]).toBe(
      "Breakfast at Tiffany's",
    );
  });

  it("doodles: music, gifts and blocks words, never the calendar", () => {
    expect(listIcons("Christmas Carolers Rove the District", "")[0]).toBe(
      "sound_on",
    );
    expect(listIcons("Joyful Noise", "")[0]).toBe("sound_on");
    expect(listIcons("Kids' Entrepreneur Holiday Market", "")[0]).toBe("heart");
    expect(listIcons("LEGO Hour", "")[0]).toBe("blocks");
    expect(listIcons("Build a Snowman Workshop", "")[0]).toBe("blocks");
    // The title's own doodle beats a word in our line.
    expect(
      listIcons(
        "Holiday Light Show",
        "Carolers sing while the lights glow.",
      )[0],
    ).toBe("sparkles");
    expect(listIcons("Sugar Plum Sunday", "A morning out.")).not.toContain(
      "calendar",
    );
  });

  it("the hook: in Bend only when every event is; the teaser from the best", () => {
    const at = (towns: string[]) =>
      towns.map((town, i) => ({ n: i + 1, rank: i + 1, name: `E${i}`, town }));
    expect(listHook(at(["Bend", "Bend"]))).toBe(
      "kid things in Bend\nthis weekend",
    );
    expect(listHook(at(["Bend", "Bend", "Redmond"]))).toBe(
      "kid things around\nBend this weekend",
    );
    expect(teaserOptions(at(["Bend", "Bend", "Bend", "Bend"]))).toEqual([
      "E0, E1 + 2 more",
      "E0, E2 + 2 more",
      "E0, E3 + 2 more",
      "E1, E2 + 2 more",
      "E1, E3 + 2 more",
      "E2, E3 + 2 more",
      "E0 + 3 more",
    ]);
  });

  it("the teaser leads with annual events, then one-offs, never a regular first", () => {
    const kinds = ["series", "one_off", "annual", "series", "annual"] as const;
    const items = kinds.map((eventKind, i) => ({
      n: i + 1,
      rank: i + 1,
      name: `E${i}`,
      eventKind,
    }));
    // Annual events by rank (E2, E4), then the one-off (E1), then E0.
    expect(teaserOptions(items)[0]).toBe("E2, E4 + 3 more");
    expect(teaserOptions(items).at(-1)).toBe("E2 + 4 more");
    expect(teaserOptions(items).some((t) => t.startsWith("E0"))).toBe(false);
  });

  it("the caption's first line names the towns, under 125 characters", () => {
    expect(captionHead(12, ["Bend", "Redmond", "Sisters"], "Dec 5–7")).toBe(
      "12 things to do with kids this weekend in Bend, Redmond and Sisters (Dec 5–7).",
    );
    expect(
      captionHead(9, ["Bend", "Redmond", "Sisters", "Madras"], "Dec 5–7"),
    ).toBe(
      "9 things to do with kids this weekend in Bend, Redmond, Sisters and nearby towns (Dec 5–7).",
    );
    expect(townTag(["Bend"], "2026-11-30")).toBe("#centraloregonkids");
  });
});

describe("pages and timing", () => {
  it("a page holds 1.6 s plus 1.5 s an event, 5 s to 9.1 s", () => {
    expect([1, 2, 3, 4, 5].map(pageSeconds)).toEqual([5, 5, 6.1, 7.6, 9.1]);
    // The hook (3 s) and the end card (4.5 s) count toward the 45 s cap.
    expect(listSeconds([5, 5, 2, 3])).toBe(36.8);
    expect(listSeconds([5, 5, 5, 5])).toBe(43.9);
    expect(listSeconds([5, 5, 5, 5, 1])).toBe(48.9);
  });

  it("splits a day into the fewest pages, evenly", () => {
    const m = { chip: 110, gap: 28 };
    expect(packDay([120, 120, 120], m)).toEqual([3]);
    // Six is two pages of three, never five and one.
    expect(packDay(Array(6).fill(120), m)).toEqual([3, 3]);
    expect(packDay(Array(7).fill(120), m)).toEqual([4, 3]);
    // Tall events: by height, not only by count.
    expect(packDay(Array(5).fill(175), m)).toEqual([5]);
    expect(packDay(Array(5).fill(240), m)).toEqual([3, 2]);
    expect(() => packDay([2000], m)).toThrow();
  });

  it("lays the events out by day, the all-weekend ones on Friday", () => {
    const { items, pages } = layout(picks(weekend()), measure);
    expect(pages.map((p) => p.day)).toEqual([FRI, SAT, SUN]);
    expect(pages.flatMap((p) => p.items)).toEqual(items.map((i) => i.n));
    expect(items[0].slug).toBe("lights-walk");
    expect(items[0].meta).toBe("All weekend · 4PM–8PM · Bend");
    // No doodle twice on a page.
    for (const p of pages) {
      const icons = p.items.map((n) => items[n - 1].icon);
      expect(new Set(icons).size).toBe(icons.length);
    }
    // In time order on each page.
    expect(items.filter((i) => i.days![0] === SAT).map((i) => i.slug)).toEqual([
      "pancake-breakfast",
      "story-time",
      "puppet-show",
    ]);
  });

  it("a list beat plan, its held frames and its settled frames", () => {
    const spec = {
      kind: "list" as const,
      items: [],
      pages: [
        { day: FRI, items: [1, 2, 3] },
        { day: SAT, items: [4, 5, 6, 7, 8] },
      ],
    };
    expect(plan(spec).map((b) => [b.kind, b.s])).toEqual([
      ["hook", 3],
      ["page", 6.1],
      ["page", 9.1],
      ["end", 4.5],
    ]);
    const all = frames(spec);
    expect(all).toHaveLength(Math.round(22.7 * 30));
    // The hook holds 3 s: the first page comes in at frame 90.
    expect(all[89]).toMatchObject({ screen: "lhook" });
    expect(all[90]).toMatchObject({ screen: "lpage", page: 1, t: 0 });
    // The hook is there on frame 0 (its circle scribbles on from 0.3 s),
    // and a page holds once settled.
    expect(all[0]).toMatchObject({ screen: "lhook", t: 0 });
    const page1 = all.slice(90, 90 + 183);
    expect(page1[0]).toMatchObject({ screen: "lpage", page: 1, t: 0, wipe: 0 });
    expect(page1[100]).toMatchObject({ t: 0.8, wipe: 0 });
    expect(page1.at(-1)).toMatchObject({ wipe: 1 });
    // A hard cut back to the hook: the end card holds to its last frame.
    expect(all.at(-1)).toMatchObject({ screen: "lend", t: 0.8 });
    const s = settled(spec);
    expect(s.map((x) => x.beat.kind)).toEqual(["hook", "page", "page", "end"]);
    expect(all[s[1].frame]).toMatchObject({ screen: "lpage", wipe: 0 });
    expect(all[s[3].frame]).toMatchObject({ screen: "lend" });
    expect(beatMarks(spec).beats.map((b) => b.label)).toEqual([
      null,
      "page 1",
      "page 2",
      "the end card",
    ]);
  });

  it("B-roll: one clip a reel, turning over week to week", () => {
    const clips = ["c", "a", "b", "d"];
    // ISO weeks 49, 50, 51, 52 of 2026: each clip in turn.
    const weeks = ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"];
    expect(weeks.map((w) => brollClip(clips, w))).toEqual(["b", "c", "d", "a"]);
    // The manifest's order doesn't matter.
    expect(brollClip(["d", "b", "a", "c"], "2026-11-30")).toBe("b");
    expect(brollClip(["a"], "2026-11-30")).toBe("a");
  });

  it("B-roll loops at real speed, each copy fading in over the last's tail", () => {
    // Long enough: one copy.
    expect(brollLoop(40, 33.8)).toEqual([0]);
    // 10.6 s of clip for 33.8 s of reel: four copies, 9.9 s apart.
    const starts = brollLoop(10.6, 33.8, 0.7);
    expect(starts).toEqual([0, 9.9, 19.8, 29.7]);
    expect(starts.at(-1)! + 10.6).toBeGreaterThanOrEqual(33.8);
    expect(() => brollLoop(0.5, 10, 0.7)).toThrow();
  });
});

const draft = (rows = weekend()) => {
  const r = draftList({
    id: "2026-11-30-list",
    weekend: WK,
    events: listPicks(rows, { now: THU, weekend: WK }).events,
    measure,
  });
  if (!r) throw new Error("no draft");
  const p = parseSpec(r.spec);
  if (!p.ok) throw new Error(p.problems.join("; "));
  return { ...r, spec: p.spec };
};
const anyIcon = () => true;

describe("draftList", () => {
  it("makes a finished spec, every word from data", () => {
    const { spec, seconds } = draft();
    expect(renderProblems(spec, anyIcon)).toEqual([]);
    expect(spec.kind).toBe("list");
    expect(spec.week).toBe("2026-11-30");
    expect(spec.sub).toBe("Dec 4–6");
    expect(spec.hook).toBe("kid things around\nBend this weekend");
    expect(spec.end).toBe("Save this for the weekend.");
    expect(teaserOptions(spec.items)).toContain(spec.teaser);
    expect(seconds).toBe(listSeconds(spec.pages!.map((p) => p.items.length)));
    expect(spec.items.every((i) => i.say === "")).toBe(true);
    expect(spec.caption.split("\n").slice(0, 4)).toEqual([
      "8 things to do with kids this weekend in Bend and Redmond (Dec 4–6).",
      "",
      "Friday, Dec 4",
      "lights walk: All weekend · 4PM–8PM, lights-walk hall",
    ]);
    // A blank line before each day, and no day on a line under it.
    expect(spec.caption).toContain(
      "\n\nSaturday, Dec 5\npancake breakfast: 8 AM,",
    );
    expect(spec.caption).toContain(
      "Our free Thursday newsletter has every kids' event: link in bio.",
    );
    expect(spec.caption).toContain(
      "Times and places are from each event's own page. Plans change, so check before you go.",
    );
    expect(spec.caption.match(/#\w+/g)).toHaveLength(5);
  });

  it("refuses a list reel anyone edited", () => {
    const { spec } = draft();
    const bad = (edit: (s: ReelSpec) => void) => {
      const s = structuredClone(spec);
      edit(s);
      return renderProblems(s, anyIcon);
    };
    expect(bad((s) => (s.caption += "\nWe love these!")).join()).toMatch(
      /caption isn't the one/,
    );
    expect(bad((s) => (s.hook = "fun things")).join()).toMatch(/hook must be/);
    expect(bad((s) => (s.items[1].name = "Cookie Party")).join()).toMatch(
      /never retitled/,
    );
    expect(bad((s) => (s.items[1].meta = "Noon · Downtown")).join()).toMatch(
      /isn't made from its time and place/,
    );
    expect(bad((s) => (s.items[2].say = "We love it")).join()).toMatch(
      /no written lines/,
    );
    expect(bad((s) => s.pages![1].items.pop()).join()).toMatch(
      /once each, in order/,
    );
    expect(bad((s) => (s.items[1].when = "SAT http://x.co")).join()).toMatch(
      /a link, an address or a handle/,
    );
  });

  it("drops the lowest-ranked events past 45 seconds, and gives up under 6", () => {
    const rows: EventRow[] = [];
    // Fifteen one-line events, one a page: far past 45 s.
    const tall: ListMeasure = { ...measure, eventHeight: () => 700 };
    for (let i = 0; i < 15; i++)
      rows.push(
        ev(`event-${i}`, {
          day: [SAT, SUN][i % 2],
          start: `1${i % 9}:00`,
        }),
      );
    const events = listPicks(rows, { now: THU, weekend: WK }).events;
    expect(events).toHaveLength(15);
    const r = draftList({ id: "x-list", weekend: WK, events, measure: tall });
    // Two events a page at most is 5 s a page: 7 pages (6.5 + 35 s).
    expect(r).not.toBeNull();
    expect(r!.seconds).toBeLessThanOrEqual(45);
    expect(r!.dropped.length).toBeGreaterThan(0);
    const worst = [...events].sort((a, b) => b.rank - a.rank)[0].slug;
    expect(r!.dropped[0]).toEqual({ slug: worst, why: "past 45 seconds" });
    expect(
      draftList({
        id: "x-list",
        weekend: WK,
        events: events.slice(0, 5),
        measure,
      }),
    ).toBeNull();
  });

  it("cuts the caption at 2,200 characters, the lowest-ranked lines first", () => {
    const base = draft().spec;
    const long = base.items.map((i) => ({
      ...i,
      name: `${i.name} ${"x".repeat(300)}`,
    }));
    const text = listCaption({ week: base.week!, items: long });
    expect(text.length).toBeLessThanOrEqual(2200);
    expect(text).toContain(CAPTION_MORE);
    // The best-ranked event is still there.
    const best = long.find((i) => i.rank === 1)!;
    expect(text).toContain(best.name);
  });
});

describe("publish checks a list reel against the stored events", () => {
  const check = (spec: ReelSpec, rows: EventRow[]) =>
    weekendDataProblems(spec, rows, { now: THU });

  it("passes a spec that says what the data says", () => {
    expect(check(draft().spec, weekend())).toEqual([]);
  });

  it("a changed time, a changed place or a canceled event is a problem", () => {
    const { spec } = draft();
    const target = spec.items.find((i) => i.slug === "puppet-show")!;
    const moved = weekend().map((r) =>
      r.slug === "puppet-show"
        ? { ...r, data: { ...r.data, dates: [{ day: SAT, start: "14:00" }] } }
        : r,
    );
    expect(check(spec, moved).join()).toMatch(
      new RegExp(`#${target.n} .*when is "SAT 1 PM"; the data says "SAT 2 PM"`),
    );
    const elsewhere = weekend().map((r) =>
      r.slug === "puppet-show"
        ? {
            ...r,
            data: {
              ...r.data,
              venue: { name: "Old Mill District", town: "Bend" },
            },
          }
        : r,
    );
    expect(check(spec, elsewhere).join()).toMatch(
      /where is "puppet-show hall"/,
    );
    const canceled = weekend().map((r) =>
      r.slug === "puppet-show" ? { ...r, status: "canceled" as const } : r,
    );
    expect(check(spec, canceled).join()).toMatch(/no longer on this weekend/);
    const moreDays = weekend().map((r) =>
      r.slug === "puppet-show"
        ? {
            ...r,
            data: {
              ...r.data,
              dates: [
                { day: SAT, start: "13:00" },
                { day: SUN, start: "13:00" },
              ],
            },
          }
        : r,
    );
    expect(check(spec, moreDays).join()).toMatch(/days is/);
    const gone = weekend().filter((r) => r.slug !== "puppet-show");
    expect(check(spec, gone).join()).toMatch(/no stored event "puppet-show"/);
  });
});

describe("check-week", () => {
  it("finds the week's list reel by its id and kind; a list isn't a top 5", () => {
    expect(
      weekCheck({
        week: "2026-11-30",
        kind: "list",
        row: { kind: "list", version: 2 },
        countdownWeek: ["list", "weekend"],
      }),
    ).toEqual({
      id: "2026-11-30-list",
      exists: true,
      version: 2,
      countdown: false,
    });
    expect(
      weekCheck({
        week: "2026-11-30",
        kind: "list",
        row: { kind: "weekend", version: 1 },
        countdownWeek: ["countdown", undefined],
      }),
    ).toMatchObject({ exists: false, countdown: true });
    expect(
      weekCheck({
        week: "2026-11-30",
        kind: "weekend",
        row: null,
        countdownWeek: null,
      }),
    ).toEqual({
      id: "2026-11-30-weekend",
      exists: false,
      version: null,
      countdown: false,
    });
  });
});

/** The events in the posted December 4 to 6 list reel. */
const POSTED_DEC_4 = [
  "sticker-creation-101-central-library-2026",
  "celebrate-walt-disney-teal-tea-art-lounge-2026",
  "community-christmas-tree-lighting-brandis-square",
  "kids-entrepreneur-holiday-market-central-library-2026",
  "letters-to-santa-old-mill-district",
  "menorah-lighting-old-mill-district-center-plaza",
  "family-story-time-central-library",
  "the-winter-lantern-tower-theatre",
  "hydro-dipping-ornaments-and-cards-playshop-teal-tea-art-lounge-2026",
  "christmas-carolers-rove-the-district-old-mill-district",
  "toddlers-and-tots-cascade-indoor-sports",
  "joyful-noise-redmond-library-2026",
  "lego-hour-jefferson-county-library-2026",
  "holiday-light-show-the-lodge-at-sunriver-resort-2026",
  "gingerbread-junction-the-lodge-at-sunriver-resort",
];

describe("the caption formula (approved by James, 2026-12-02)", () => {
  /** The production rows for December 4 to 6, 2026, trimmed to that weekend. */
  const rows = (
    JSON.parse(
      readFileSync(
        join(__dirname, "__fixtures__/list-2026-12-04-rows.json"),
        "utf8",
      ),
    ) as Record<string, unknown>[]
  ).map((r): EventRow => ({
    id: Number(r.id),
    slug: String(r.slug),
    kind: r.kind as EventRow["kind"],
    data: r.data as EventRow["data"],
    status: r.status as EventRow["status"],
    confirm: r.confirm as EventRow["confirm"],
    lastSeenAt: r.last_seen_at ? new Date(String(r.last_seen_at)) : null,
    factsChangedAt: new Date(String(r.facts_changed_at)),
    stateChangedAt: null,
  }));
  const posted = readFileSync(
    join(__dirname, "__fixtures__/list-2026-12-04-caption.txt"),
    "utf8",
  );
  const parks = JSON.parse(
    readFileSync(join(__dirname, "../../../data/parks.json"), "utf8"),
  ) as { slug: string; name: string }[];
  // Names wrap at about 20 characters a line, as Chrome's measure cut
  // them that week ("Hydro Dipping Ornaments and Cards Playshop" is three
  // lines whole, two cut); the caption doesn't depend on anything else
  // the measure decides.
  const chromeLike: ListMeasure = {
    ...measure,
    nameLines: (n) => Math.ceil(n.length / 20),
    metaFits: (m) => m.split("\n").every((l) => l.length <= 30),
  };
  const drafted = () => {
    const r = draftList({
      id: "2026-11-30-list",
      weekend: WK,
      // The 15 that went up that week (before the Bend-first curation of
      // December 8): the caption formula is what's checked here.
      events: listEvents(
        rows,
        listEligible(rows, {
          now: new Date("2026-12-03T13:37:00Z"),
          weekend: WK,
        }).order.filter((e) => POSTED_DEC_4.includes(e.slug)),
        { weekend: WK, parkNames: new Map(parks.map((p) => [p.slug, p.name])) },
      ),
      measure: chromeLike,
    });
    if (!r) throw new Error("no draft");
    const p = parseSpec(r.spec);
    if (!p.ok) throw new Error(p.problems.join("; "));
    return { ...r, spec: p.spec };
  };

  it("rebuilds the posted Dec 4–6 caption byte for byte", () => {
    const { spec, dropped } = drafted();
    expect(dropped).toEqual([]);
    expect(spec.caption).toBe(posted);
    expect(renderProblems(spec, () => true)).toEqual([]);
  });

  it("holds every part of the formula", () => {
    const lines = drafted().spec.caption.split("\n");
    // A pure search hook under 125 characters.
    expect(lines[0]).toMatch(
      /^\d+ things to do with kids this weekend in .+ \(\w{3} \d+–\d+\)\.$/,
    );
    expect(lines[0].length).toBeLessThan(125);
    // A blank line before each day heading.
    for (const [i, l] of lines.entries())
      if (/^(Friday|Saturday|Sunday), /.test(l)) expect(lines[i - 1]).toBe("");
    // The en dash only after a name that has its own ": ".
    expect(lines).toContain(
      "The Winter Lantern: Legend of Caerwyn – Sat + Sun, Tower Theatre",
    );
    expect(lines).toContain("Toddlers & Tots: Cascade Indoor Sports");
    expect(lines).toContain("Holiday Light Show: All weekend, Sunriver Lodge");
    // The three closing lines and five hashtags, the first four fixed.
    expect(lines.slice(-5)).toEqual([
      "Times and places are from each event's own page. Plans change, so check before you go.",
      "Our free Thursday newsletter has every kids' event: link in bio.",
      "Save this, and send it to a friend.",
      "",
      "#bendoregon #centraloregon #thingstodoinbend #bendkids #redmondoregon",
    ]);
    // Never an emoji, a link, a handle or a price.
    const text = lines.join("\n");
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(text).not.toMatch(/https?:|www\.|@|\$\s?\d/);
  });

  it("refuses a caption that isn't the rebuilt one", () => {
    const { spec } = drafted();
    for (const edit of [
      (c: string) => c.replace(" – Sat + Sun", ": Sat + Sun"),
      (c: string) => c.replace("#bendkids", "#bendmoms"),
      (c: string) => c.replace("\n\nSaturday", "\nSaturday"),
      (c: string) => `${c} \u{1F384}`,
    ]) {
      const s = structuredClone(spec);
      s.caption = edit(s.caption);
      expect(s.caption).not.toBe(spec.caption);
      expect(renderProblems(s, () => true).join()).toMatch(
        /caption isn't the one its events make/,
      );
    }
  });

  it("the fifth tag turns over the list's other towns", () => {
    expect(townTag(["Bend"], "2026-11-30")).toBe("#centraloregonkids");
    expect(townTag(["Bend", "Redmond"], "2026-11-30")).toBe("#redmondoregon");
  });
});

describe("review: list reel safety checks", () => {
  const recheck = (spec: ReelSpec, rows: EventRow[], now = THU) =>
    weekendDataProblems(spec, rows, { now }).join("\n");
  /** The rows with one event changed. */
  const change = (
    slug: string,
    edit: (r: EventRow) => EventRow,
    rows = weekend(),
  ) => rows.map((r) => (r.slug === slug ? edit(r) : r));
  const withData = (d: Partial<StoredEvent>) => (r: EventRow) => ({
    ...r,
    data: { ...r.data, ...d },
  });

  it("refuses a past weekend's list reel, and one whose weekend has started", () => {
    const { spec } = draft();
    expect(recheck(spec, weekend(), new Date("2026-12-20T18:00:00Z"))).toMatch(
      /weekend is over/,
    );
    // Saturday morning in Bend: too late to post this weekend's list.
    expect(recheck(spec, weekend(), new Date("2026-12-05T17:00:00Z"))).toMatch(
      /weekend has started/,
    );
    // Thursday night and a Friday retry are fine.
    expect(recheck(spec, weekend(), new Date("2026-12-04T03:45:00Z"))).toBe("");
    expect(recheck(spec, weekend(), new Date("2026-12-04T17:00:00Z"))).toBe("");
  });

  it("re-checks that every event can still be on the list", () => {
    const { spec } = draft();
    const slug = "puppet-show";
    const cases: [string, EventRow[]][] = [
      [
        "kids: false",
        change(
          slug,
          withData({ ages: { kids: false, tags: [], range: [18, 99] } }),
        ),
      ],
      [
        "ages 14-18",
        change(
          slug,
          withData({ ages: { kids: true, tags: [], range: [14, 18] } }),
        ),
      ],
      [
        "verified on a listing",
        change(slug, withData({ verified_via: "listing" })),
      ],
      ["unconfirmed", change(slug, (r) => ({ ...r, confirm: "unconfirmed" }))],
      [
        "canceled that day",
        change(
          slug,
          withData({
            statusByDay: { [SAT]: "canceled" },
          } as Partial<StoredEvent>),
        ),
      ],
      [
        "now titled canceled",
        change(slug, withData({ title: "puppet show - CANCELED" })),
      ],
    ];
    for (const [why, rows] of cases)
      expect(recheck(spec, rows), why).toMatch(
        new RegExp(
          `#\\d+ puppet show: (can't be on the list|no longer on this weekend)`,
        ),
      );
  });

  it("keeps list reels out of the line feedback path", () => {
    const { spec } = draft();
    expect(feedbackAllowed(spec)).toBe(false);
    expect(flagged(spec, { "2": { ok: false, note: "not us" } })).toEqual([]);
    const email = reelEmail({ spec, site: "https://x.test", updated: false });
    expect(email.text).not.toMatch(/check each line/i);
    expect(email.text).not.toMatch(/: $/m);
    expect(email.text).toContain(listLine(spec.items[0]));
  });

  it("drops an event no cut of whose name fits, and still needs 6", () => {
    const long = ev("wordy", {
      title: "Supercalifragilisticexpialidociousness-Extravaganza-Spectacular",
      day: SUN,
      start: "12:00",
    });
    const wide: ListMeasure = {
      ...measure,
      nameLines: (n) => (n.split(" ").some((w) => w.length > 24) ? 99 : 1),
    };
    const events = picks([...weekend(), long]);
    const r = draftList({ id: "x-list", weekend: WK, events, measure: wide });
    expect(r).not.toBeNull();
    expect(r!.dropped).toContainEqual({
      slug: "wordy",
      why: expect.stringMatching(/fits two lines/),
    });
    expect(r!.spec.items?.map((i) => i.slug)).not.toContain("wordy");
    // Five that fit and one that doesn't: no reel.
    const six = picks([...weekend().slice(0, 5), long]);
    expect(
      draftList({ id: "x-list", weekend: WK, events: six, measure: wide }),
    ).toBeNull();
  });

  it("refuses items numbered twice or the same event twice", () => {
    const { spec } = draft();
    const dupN = structuredClone(spec);
    dupN.items[3].n = dupN.items[2].n;
    dupN.caption = listCaption({ week: dupN.week!, items: dupN.items });
    expect(renderProblems(dupN, anyIcon).join()).toMatch(
      /numbered 1\.\.8 once each/,
    );
    const dupSlug = structuredClone(spec);
    dupSlug.items[3].slug = dupSlug.items[2].slug;
    expect(renderProblems(dupSlug, anyIcon).join()).toMatch(/twice/);
  });

  it("never lists, or cuts the meaning out of, a canceled or grown-up title", () => {
    const got = picks([
      ...weekend(),
      ev("bazaar", { title: "Holiday Bazaar - CANCELED this year", day: SUN }),
      ev("teen-night", { title: "Teen Night (Ages 13-18 only)", day: SAT }),
      ev("wine-walk", { title: "Holiday Wine Walk (21+)", day: FRI }),
      ev("sold-out", { title: "Nutcracker Tea: Sold Out", day: SAT }),
    ]).map((e) => e.slug);
    for (const s of ["bazaar", "teen-night", "wine-walk", "sold-out"])
      expect(got).not.toContain(s);
    const { spec } = draft();
    const cut = structuredClone(spec);
    cut.items[0].asListed = `${cut.items[0].name} - Canceled`;
    expect(renderProblems(cut, anyIcon).join()).toMatch(/hides/);
  });
});
