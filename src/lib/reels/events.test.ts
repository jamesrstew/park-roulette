import { describe, expect, it } from "vitest";
import type { EventRow, StoredEvent } from "@/lib/events/model";
import { draftSpec } from "./draft";
import {
  cardName,
  comingWeekend,
  eventIcons,
  weekendLabel,
  sendLine,
  weekendDataProblems,
  weekendPicks,
  weekOfWeekend,
  whenChip,
  whereChip,
} from "./events";
import { parseSpec } from "./spec";

/** Thursday, December 3, 2026, 7 am in Bend (the weekly run). */
const THU = new Date("2026-12-03T15:00:00Z");
const WK = { from: "2026-12-04", to: "2026-12-06" };

let id = 0;
function ev(
  slug: string,
  o: Partial<StoredEvent> & {
    kind?: EventRow["kind"];
    status?: EventRow["status"];
    confirm?: EventRow["confirm"];
    town?: string;
    at?: string;
  } = {},
): EventRow {
  const { kind, status, confirm, town, at, ...data } = o;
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
      dates: [{ day: "2026-12-05", start: "10:00", end: "11:00" }],
      venue: { name: at ?? `${slug} hall`, town: town ?? "Bend" },
      what: "Kids make something fun with the help of a friendly grown-up.",
      url: `https://example.org/${slug}`,
      evidence: [{ url: `https://example.org/${slug}`, quote: "Sat Dec 5" }],
      ages: null,
      point: null,
      checkQuote: "Sat Dec 5",
      ...data,
    } as StoredEvent,
  };
}

const pick = (rows: EventRow[], count = 4) =>
  weekendPicks(rows, { now: THU, weekend: WK, count }).picks;

describe("the weekend reel's weekend", () => {
  it("is the Friday on or after today, through Sunday", () => {
    expect(comingWeekend(THU)).toEqual(WK);
    // Friday morning: this weekend. Saturday or Sunday: next.
    expect(comingWeekend(new Date("2026-12-04T16:00:00Z")).from).toBe(
      "2026-12-04",
    );
    expect(comingWeekend(new Date("2026-12-05T16:00:00Z")).from).toBe(
      "2026-12-11",
    );
    expect(comingWeekend(new Date("2026-11-29T20:00:00Z")).from).toBe(
      "2026-12-04",
    );
    // Thursday 11 pm in Bend is already Friday in UTC: still this Friday.
    expect(comingWeekend(new Date("2026-12-04T07:00:00Z")).from).toBe(
      "2026-12-04",
    );
    expect(weekOfWeekend("2026-12-04")).toBe("2026-11-30");
    expect(weekendLabel(WK)).toBe("Dec 4 to 6");
    expect(weekendLabel({ from: "2027-01-29", to: "2027-01-31" })).toBe(
      "Jan 29 to 31",
    );
    expect(weekendLabel({ from: "2026-10-30", to: "2026-11-01" })).toBe(
      "Oct 30 to Nov 1",
    );
  });
});

describe("chips come from data", () => {
  it("when: days and a shared start, never longer than the chip", () => {
    expect(whenChip([{ day: "2026-12-05", start: "10:00" }], WK)).toBe(
      "SAT 10 AM",
    );
    expect(whenChip([{ day: "2026-12-05", start: "12:00" }], WK)).toBe(
      "SAT NOON",
    );
    expect(whenChip([{ day: "2026-12-04", start: "17:30" }], WK)).toBe(
      "FRI 5:30 PM",
    );
    expect(whenChip([{ day: "2026-12-06" }], WK)).toBe("SUN");
    expect(
      whenChip(
        [
          { day: "2026-12-05", start: "11:00" },
          { day: "2026-12-06", start: "11:00" },
        ],
        WK,
      ),
    ).toBe("SAT + SUN 11 AM");
    expect(
      whenChip(
        [
          { day: "2026-12-05", start: "10:00" },
          { day: "2026-12-05", start: "14:00" },
        ],
        WK,
      ),
    ).toBe("SAT 10 AM + 2 PM");
    // Different times on different days: just the days.
    expect(
      whenChip(
        [
          { day: "2026-12-05", start: "10:00" },
          { day: "2026-12-06", start: "13:00" },
        ],
        WK,
      ),
    ).toBe("SAT + SUN");
    // A run of days with daily hours, clipped to the weekend.
    expect(
      whenChip(
        [{ day: "2026-12-01", end_day: "2026-12-20", start: "16:00" }],
        WK,
      ),
    ).toBe("ALL WEEKEND 4 PM");
    // The same opening hours every day of the weekend.
    expect(
      whenChip(
        [
          {
            day: "2026-11-27",
            end_day: "2026-12-13",
            start: "11:00",
            end: "16:00",
          },
        ],
        WK,
      ),
    ).toBe("ALL WEEKEND · 11AM–4PM");
    // A day of 12 hours or more isn't opening hours.
    expect(
      whenChip(
        [
          {
            day: "2026-11-27",
            end_day: "2026-12-13",
            start: "08:00",
            end: "20:00",
          },
        ],
        WK,
      ),
    ).toBe("ALL WEEKEND 8 AM");
    // Different hours on one day: no hours.
    expect(
      whenChip(
        [
          { day: "2026-12-04", start: "11:00", end: "16:00" },
          { day: "2026-12-05", start: "11:00", end: "16:00" },
          { day: "2026-12-06", start: "12:00", end: "16:00" },
        ],
        WK,
      ),
    ).toBe("ALL WEEKEND");
    // Dates outside the weekend don't count.
    expect(
      whenChip(
        [
          { day: "2026-12-02", start: "09:00" },
          { day: "2026-12-05", start: "10:30" },
        ],
        WK,
      ),
    ).toBe("SAT 10:30 AM");
  });

  it("where: the venue, a clean cut of it, its park or its town", () => {
    expect(whereChip({ name: "Central Library", town: "Bend" }, null)).toBe(
      "Central Library",
    );
    expect(whereChip({ name: "Sisters Library", town: "Sisters" }, null)).toBe(
      "Sisters Library",
    );
    expect(whereChip({ name: "Lodge", town: "Sunriver" }, null)).toBe(
      "Lodge, Sunriver",
    );
    expect(
      whereChip(
        { name: "Deschutes Public Library - Downtown Bend", town: "Bend" },
        null,
      ),
    ).toBe("Deschutes Public Library");
    expect(
      whereChip(
        { name: "The Big Meadow Event Lawn and Plaza", town: "Bend" },
        "Drake Park",
      ),
    ).toBe("Drake Park");
    expect(
      whereChip({ name: "Old Mill District Center Plaza", town: "Bend" }, null),
    ).toBe("Bend");
    expect(
      whereChip(
        { name: "The Lodge at Sunriver Resort", town: "Sunriver" },
        null,
      ),
    ).toBe("Sunriver");
  });

  it("a name is the title, cut cleanly when it's too long for a card", () => {
    expect(cardName("LEGO Hour")).toBe("LEGO Hour");
    expect(cardName("The Winter Lantern: Legend of Caerwyn")).toBe(
      "The Winter Lantern",
    );
    expect(cardName("Holiday Light Show at The Lodge Sunriver")).toBe(
      "Holiday Light Show",
    );
    // No clean cut: the whole title, for the writer to cut by hand.
    expect(cardName("Community Christmas Tree Lighting")).toBe(
      "Community Christmas Tree Lighting",
    );
  });

  it("an icon fits the event, never a word inside another word", () => {
    expect(eventIcons("Family Story Time", "")[0]).toBe("book");
    expect(eventIcons("Community Christmas Tree Lighting", "")[0]).toBe("tree");
    expect(eventIcons("Disney Princess Tea Party", "")[0]).toBe("cupcake");
    // "start" isn't a star, "party" isn't art.
    expect(eventIcons("Start of the party", "")).not.toContain("star");
    expect(eventIcons("A party", "")).not.toContain("crayon");
    expect(eventIcons("Mystery thing", "Nothing to see")).toEqual(["calendar"]);
    // Specific doodles beat the last resorts (party, the brand crayon).
    expect(eventIcons("Sticker Creation 101", "Kids make stickers")[0]).toBe(
      "star",
    );
    expect(
      eventIcons("Celebrate Walt Disney", "Kids learn to draw cartoons")[0],
    ).toBe("pencil");
    expect(eventIcons("Letters to Santa", "Kids write to Santa")[0]).toBe(
      "mail",
    );
    expect(eventIcons("Holiday Market", "Shop and stroll")[0]).toBe("party");
  });
});

describe("weekendPicks", () => {
  it("uses the newsletter's pool: listed, scheduled, not listing-verified", () => {
    const rows = [
      ev("good-one"),
      ev("unconfirmed", { confirm: "unconfirmed" }),
      ev("grown-ups-only", {
        ages: { kids: false } as StoredEvent["ages"],
      }),
      ev("listing-only", { verified_via: "listing" }),
      ev("canceled-saturday", {
        statusByDay: { "2026-12-05": "canceled" },
      }),
      ev("next-weekend", { dates: [{ day: "2026-12-12", start: "10:00" }] }),
      ev("thursday", { dates: [{ day: "2026-12-03", start: "16:00" }] }),
    ];
    const { picks, pool } = weekendPicks(rows, {
      now: THU,
      weekend: WK,
      count: 4,
    });
    expect(picks.map((p) => p.slug)).toEqual(["good-one"]);
    expect(pool).toBe(1);
  });

  it("leaves out an event whose data looks like a link, and takes the next", () => {
    const rows = [
      ev("good-one"),
      ev("linky", { at: "kidsfun.com" }),
      ev("another", { dates: [{ day: "2026-12-06", start: "10:00" }] }),
    ];
    const { picks, left } = weekendPicks(rows, {
      now: THU,
      weekend: WK,
      count: 4,
    });
    expect(picks.map((p) => p.slug)).toEqual(["good-one", "another"]);
    expect(left).toEqual([
      'linky: "kidsfun.com" looks like a link or an address',
    ]);
  });

  it("puts Bend first, then one-offs before regulars, in the order they happen", () => {
    const rows = [
      ev("sisters-fair", { town: "Sisters" }),
      ev("story-time", {
        kind: "series",
        dates: [{ day: "2026-12-04", start: "10:00" }],
      }),
      ev("tree-lighting", {
        kind: "annual",
        dates: [{ day: "2026-12-05", start: "17:00" }],
      }),
      ev("ornament-class", {
        dates: [{ day: "2026-12-06", start: "13:00" }],
      }),
      ev("parade", { dates: [{ day: "2026-12-05", start: "09:00" }] }),
    ];
    expect(pick(rows, 3).map((p) => p.slug)).toEqual([
      "parade",
      "tree-lighting",
      "ornament-class",
    ]);
    // With room for four, the Bend regular beats Sisters.
    expect(pick(rows, 4).map((p) => p.slug)).toEqual([
      "story-time",
      "parade",
      "tree-lighting",
      "ornament-class",
    ]);
  });

  it("never two at one venue, two of one program, or three on one day while others have something", () => {
    const sat = (h: string) => [{ day: "2026-12-05", start: h }];
    const rows = [
      ev("craft-a", { at: "Library", dates: sat("09:00") }),
      ev("craft-b", { at: "Library", dates: sat("10:00") }),
      ev("lego-hour-downtown", {
        title: "LEGO Hour",
        at: "Downtown",
        dates: sat("11:00"),
      }),
      ev("lego-hour-east", {
        title: "LEGO Hour",
        at: "East",
        dates: sat("12:00"),
      }),
      ev("sat-show", { at: "Theater", dates: sat("13:00") }),
      ev("sunday-hike", {
        kind: "series",
        dates: [{ day: "2026-12-06", start: "09:00" }],
      }),
    ];
    expect(pick(rows).map((p) => p.slug)).toEqual([
      "craft-a",
      "lego-hour-downtown",
      // Saturday is full at two in the first pass; Sunday's regular gets in
      // before a third Saturday one fills the last spot.
      "sat-show",
      "sunday-hike",
    ]);
  });

  it("fills each card from data, with a different doodle each", () => {
    const rows = [
      ev("tree-lighting-a", {
        title: "Tree Lighting at the Plaza",
        at: "Brandis Square",
        dates: [{ day: "2026-12-05", start: "17:00", end: "19:30" }],
        cost: { text: "Free", prices: [], free: true },
      }),
      ev("tree-lighting-b", {
        title: "Christmas Tree Farm Day",
        at: "Farm",
        dates: [{ day: "2026-12-06", start: "10:00" }],
      }),
    ];
    const [a, b] = pick(rows);
    expect(a).toMatchObject({
      name: "Tree Lighting",
      asListed: "Tree Lighting at the Plaza",
      when: "SAT 5 PM",
      where: "Brandis Square",
      icon: "tree",
    });
    expect(a.facts).toContain("When: Sat, Dec 5 · 5 pm to 7:30 pm");
    expect(a.facts).toContain("Cost (never on screen): Free");
    expect(b.icon).not.toBe("tree");
  });

  it("drafts a weekend spec: data in every chip, lines empty, the end set", () => {
    const picks = pick([
      ev("one", { dates: [{ day: "2026-12-04", start: "15:00" }] }),
      ev("two"),
      ev("three", { dates: [{ day: "2026-12-06" }] }),
    ]);
    const spec = draftSpec({
      id: "2026-11-30-weekend",
      week: "2026-11-30",
      topic: "weekend",
      source: "events",
      kind: "weekend",
      sub: weekendLabel(WK),
      picks,
    });
    const r = parseSpec(spec);
    if (!r.ok) throw new Error(r.problems.join("; "));
    expect(r.spec.kind).toBe("weekend");
    // Friday, Saturday and Sunday events: the send names the weekend.
    expect(r.spec.end).toBe("Send this to your\nweekend crew.");
    expect(sendLine([{ when: "SAT 10 AM" }, { when: "SAT" }])).toBe(
      "Send this to your\nSaturday crew.",
    );
    expect(sendLine([{ when: "ALL WEEKEND" }])).toBe(
      "Send this to your\nweekend crew.",
    );
    expect(r.spec.sub).toBe("Dec 4 to 6");
    expect(r.spec.items.map((i) => [i.n, i.kind, i.when, i.say])).toEqual([
      [1, "event", "FRI 3 PM", ""],
      [2, "event", "SAT 10 AM", ""],
      [3, "event", "SUN", ""],
    ]);
    expect(r.spec.items.every((i) => i.where && i.asListed)).toBe(true);
    // The caption starts as the event list, made from the chips.
    expect(r.spec.caption).toBe(
      "one: Fri 3 pm, one hall\ntwo: Sat 10 am, two hall\nthree: Sun, three hall",
    );
  });

  it("prefers events with a real place over ones that are only a town", () => {
    const rows = [
      ev("plaza-thing", {
        at: "Old Mill District Center Plaza Event Lawn",
        dates: [{ day: "2026-12-05", start: "09:00" }],
      }),
      ev("library-thing", { dates: [{ day: "2026-12-05", start: "15:00" }] }),
    ];
    expect(pick(rows, 1).map((p) => p.slug)).toEqual(["library-thing"]);
  });
});

describe("publish checks a weekend reel against the stored events", () => {
  const rows = [
    ev("one", { dates: [{ day: "2026-12-04", start: "15:00" }] }),
    ev("two"),
    ev("three", { dates: [{ day: "2026-12-06" }] }),
  ];
  const drafted = () => {
    const r = parseSpec(
      draftSpec({
        id: "2026-11-30-weekend",
        week: "2026-11-30",
        topic: "weekend",
        source: "events",
        kind: "weekend",
        sub: weekendLabel(WK),
        picks: pick(rows),
      }),
    );
    if (!r.ok) throw new Error(r.problems.join("; "));
    return r.spec;
  };

  it("passes a spec that says what the data says", () => {
    expect(weekendDataProblems(drafted(), rows, { now: THU })).toEqual([]);
  });

  it("refuses a time, place or title typed by hand, and a stale event", () => {
    const s = drafted();
    s.items[0].when = "FRI 4 PM";
    s.items[1].where = "My house";
    s.items[2].asListed = "Something else";
    s.sub = "Soon";
    expect(weekendDataProblems(s, rows, { now: THU })).toEqual([
      'sub must be "Dec 4 to 6" (the weekend\'s dates)',
      '#1 one: when is "FRI 4 PM"; the data says "FRI 3 PM"',
      '#2 two: where is "My house"; the data says "two hall"',
      '#3 three: asListed is "Something else"; the data says "three"',
    ]);
    const canceled = rows.map((r) =>
      r.slug === "two" ? { ...r, confirm: "unconfirmed" as const } : r,
    );
    expect(weekendDataProblems(drafted(), canceled, { now: THU })).toEqual([
      "#2 two: no longer on this weekend (canceled, moved or unconfirmed)",
    ]);
    expect(
      weekendDataProblems(
        drafted(),
        rows.filter((r) => r.slug !== "three"),
        { now: THU },
      ),
    ).toEqual(['#3 three: no stored event "three"']);
  });

  it("a fix on Saturday or Sunday still checks the whole weekend", () => {
    // Friday's event is over by Sunday; the reel was right about it.
    for (const now of [
      new Date("2026-12-05T18:00:00Z"),
      new Date("2026-12-06T22:00:00Z"),
    ])
      expect(weekendDataProblems(drafted(), rows, { now })).toEqual([]);
    const sunCanceled = rows.map((r) =>
      r.slug === "three"
        ? {
            ...r,
            data: {
              ...r.data,
              statusByDay: { "2026-12-06": "canceled" as const },
            },
          }
        : r,
    );
    expect(weekendDataProblems(drafted(), sunCanceled, { now: THU })).toEqual([
      "#3 three: no longer on this weekend (canceled, moved or unconfirmed)",
      '#3 three: when is "SUN"; the data says ""',
    ]);
  });
});
