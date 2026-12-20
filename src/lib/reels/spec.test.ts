import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isIconName } from "@/components/icons";
import {
  captionLine,
  isMonday,
  isNounList,
  nameFromTitle,
  parseSpec,
  renderProblems,
  type ReelSpec,
  showOrder,
} from "./spec";
import { frames, plan, settled } from "./timeline";

const approved = JSON.parse(
  readFileSync(
    join(__dirname, "../../../scripts/reels/specs/2026-11-favorites.json"),
    "utf8",
  ),
);
/** A weekend reel drafted with --source events (December 4 to 6, 2026). */
const weekendSample = JSON.parse(
  readFileSync(join(__dirname, "__fixtures__/weekend.json"), "utf8"),
);

function spec(edit: (s: ReelSpec) => void = () => {}): ReelSpec {
  const r = parseSpec(structuredClone(approved));
  if (!r.ok) throw new Error(r.problems.join("; "));
  edit(r.spec);
  return r.spec;
}
const problems = (s: ReelSpec) => renderProblems(s, isIconName);

describe("reel specs", () => {
  it("no link, address or handle in any line (it would reach James's email)", () => {
    const linky = (edit: (s: ReelSpec) => void) =>
      problems(spec(edit))
        .filter((p) => p.includes("a link, an address or a handle"))
        .map((p) => p.split(" has ")[0]);
    expect(linky(() => {})).toEqual([]);
    expect(
      linky((s) => {
        s.items[0].say = "Go to\nevil.example.com\nnow.";
        s.songMood = "ask @someone";
        s.title = "Our *favorite* www.x";
        s.end = "see https://x";
      }),
    ).toEqual(["title", "end", "songMood", "#5 say"]);
  });

  it("the approved favorites reel is ready to render", () => {
    expect(problems(spec())).toEqual([]);
    expect(showOrder(spec()).map((i) => i.n)).toEqual([5, 4, 3, 2, 1]);
  });

  it("refuses an empty line (the drafter leaves them for the writer)", () => {
    const p = problems(spec((s) => (s.items[0].say = "")));
    expect(p).toContain("#5 Juniper Park: say is empty");
    expect(problems(spec((s) => (s.items[1].say = "  \n ")))).toContainEqual(
      expect.stringMatching(/#4 Pine Nursery: say/),
    );
  });

  it("refuses a line too long to fit, and never wraps it", () => {
    const p = problems(
      spec(
        (s) =>
          (s.items[0].say = "Spinny pods and then the pool right next door"),
      ),
    );
    expect(p.join(" ")).toMatch(/line 1 is too long .* Break it by hand/);
    expect(
      problems(spec((s) => (s.items[0].say = "a\nb\nc\nd\ne"))).join(" "),
    ).toMatch(/5 lines \(at most 4\)/);
    expect(
      problems(
        spec((s) => (s.items[0].name = "The Very Long Name Of A Park Here")),
      ).join(" "),
    ).toMatch(/name line 1 is too long/);
  });

  it("refuses HTML, unknown icons, a stray * and unbuilt themes", () => {
    expect(
      problems(spec((s) => (s.items[2].say = "Three<br/>zones"))).join(" "),
    ).toMatch(/plain text only/);
    expect(problems(spec((s) => (s.items[2].icon = "unicorn")))).toContain(
      '#3 Larkspur Park: icon "unicorn" isn\'t in the kit',
    );
    expect(
      problems(spec((s) => (s.title = "Our *favorite parks"))),
    ).toContainEqual(expect.stringMatching(/unmatched \*/));
    expect(problems(spec((s) => (s.theme = "snow")))).toContainEqual(
      expect.stringMatching(/isn't built yet/),
    );
  });

  it("a countdown is exactly 1..5", () => {
    expect(problems(spec((s) => s.items.pop())).join(" ")).toMatch(
      /exactly 5 items/,
    );
    expect(problems(spec((s) => (s.items[0].n = 4))).join(" ")).toMatch(
      /numbered 1..5/,
    );
  });

  it("a weekend event needs its time and place from data", () => {
    const weekend = spec((s) => {
      s.kind = "weekend";
      s.items = s.items.slice(0, 3).map((i, k) => ({
        ...i,
        n: k + 1,
        kind: "event",
        where: "Central Library",
        asListed: i.name,
      }));
      s.items[0].when = "SAT 10 AM";
      s.items[1].when = "SAT 2 PM";
      delete s.items[1].where;
    });
    const p = problems(weekend);
    expect(p).toContain(
      '#2 Pine Nursery: a weekend event needs "where" (from the events data, never typed)',
    );
    expect(p).toContain(
      '#3 Larkspur Park: a weekend event needs "when" (from the events data, never typed)',
    );
    expect(p).not.toContain(
      '#1 Juniper Park: a weekend event needs "when" (from the events data, never typed)',
    );
  });

  it("the sample weekend reel (drafted from events) is ready to render", () => {
    const r = parseSpec(weekendSample);
    if (!r.ok) throw new Error(r.problems.join("; "));
    expect(r.spec.kind).toBe("weekend");
    expect(problems(r.spec)).toEqual([]);
  });

  /** The sample, edited; a rename keeps its caption line in step. */
  const wk = (edit: (s: ReelSpec) => void) => {
    const r = parseSpec(structuredClone(weekendSample));
    if (!r.ok) throw new Error(r.problems.join("; "));
    edit(r.spec);
    return problems(r.spec);
  };
  const rename = (s: ReelSpec, i: number, name: string) => {
    const before = captionLine(s.items[i]);
    s.items[i].name = name;
    s.caption = s.caption.replace(before, captionLine(s.items[i]));
  };

  it("a weekend reel has 3 or 4 events, each an event drafted from data", () => {
    expect(
      wk((s) => {
        s.items = s.items.slice(0, 2);
      }),
    ).toContain("a weekend reel has 3 or 4 events (this has 2)");
    expect(
      wk((s) => {
        s.caption = s.caption.replace(`\n${captionLine(s.items[3])}`, "");
        s.items = s.items.slice(0, 3);
      }),
    ).toEqual([]);
    // A dropped event's line left in the caption is a time typed by hand.
    expect(wk((s) => (s.items = s.items.slice(0, 3))).join(" ")).toMatch(
      /outside its event lines/,
    );
    expect(wk((s) => (s.items[0].kind = "park"))).toEqual([
      `#1 Letters to Santa: a weekend reel's items are events (kind "event")`,
    ]);
    expect(wk((s) => delete s.items[0].asListed)).toEqual([
      '#1 Letters to Santa: a weekend event needs "asListed" (its stored title; draft it with --source events)',
    ]);
  });

  it("a weekend event's name may cut its title, never retitle it", () => {
    const w = (name: string) => wk((s) => rename(s, 3, name));
    // Listed as "Community Christmas Tree Lighting".
    expect(w("Community Christmas Tree Lighting").join(" ")).toMatch(
      /too long/,
    );
    expect(w("Tree Lighting")).toEqual([]);
    expect(w("Christmas Tree")).toEqual([]);
    expect(w("Tree Lights").join(" ")).toMatch(
      /uses words that aren't in its title/,
    );
    expect(w("Santa Parade").join(" ")).toMatch(/never retitle/);
  });

  it("the caption carries each event's line exactly as drafted", () => {
    expect(
      wk((s) => {
        s.caption = s.caption.replace("Fri 3 pm", "Fri 3:00 pm");
      }),
    ).toEqual([
      'caption has a time, a price or "free" outside its event lines: those come from data',
      '#2 Sticker Creation 101: the caption needs its line exactly as drafted: "Sticker Creation 101: Fri 3 pm, Central Library"',
    ]);
    // A chip changed by hand changes the line it needs, so both must agree,
    // and publish checks the chips against the stored events.
    expect(
      wk((s) => {
        s.items[1].where = "The Library";
      }).join(" "),
    ).toMatch(/caption needs its line/);
  });

  it("the sub is the weekend's dates, from the week", () => {
    expect(wk((s) => (s.sub = "This weekend"))).toEqual([
      'sub must be "Dec 4 to 6" (the weekend\'s dates, from data)',
    ]);
  });

  it("a weekend line never carries a time, a price or free", () => {
    for (const bad of [
      "We'd go at 10 am.",
      "We'd go at 5:30pm sharp.",
      "Our kids love noon.",
      "Only $5 for us!",
      "It's free, so we go.",
    ])
      expect(wk((s) => (s.items[0].say = bad)).join(" ")).toMatch(
        /a time, a price or "free"/,
      );
    expect(wk((s) => (s.hook = "We go at 9 am.")).join(" ")).toMatch(
      /hook has a time/,
    );
    // "Freezing" and "10 amazing" aren't data.
    expect(
      wk((s) => (s.items[0].say = "We'd go even\nwhen it's freezing.")),
    ).toEqual([]);
  });

  it("a caption has no links and no handle but ours", () => {
    expect(
      wk((s) => (s.caption += "\nTickets: https://evil.test/x")).join(" "),
    ).toMatch(/has a link/);
    expect(wk((s) => (s.caption += "\nSee example.com")).join(" ")).toMatch(
      /has a link/,
    );
    expect(wk((s) => (s.caption += "\nThanks @someone!")).join(" ")).toMatch(
      /only @bendplaypassport/,
    );
    expect(wk((s) => (s.caption += "\nFollow @bendplaypassport"))).toEqual([]);
    // The old name points at a placeholder now: never in a caption.
    expect(wk((s) => (s.caption += "\nFollow @park_roulette"))).toEqual([
      expect.stringMatching(/only @bendplaypassport/),
    ]);
    expect(wk((s) => (s.caption += "\nFree hot cocoa!")).join(" ")).toMatch(
      /outside its event lines/,
    );
  });

  it("events, times and places only go in a weekend reel", () => {
    expect(
      problems(
        spec((s) => {
          s.items[0].when = "SAT 10 AM";
          s.items[1].kind = "event";
        }),
      ),
    ).toEqual([
      "#5 Juniper Park: events, times and places belong in a weekend reel (drafted with --source events)",
      "#4 Pine Nursery: events, times and places belong in a weekend reel (drafted with --source events)",
    ]);
  });

  it("no reel's line has a time or a price, countdowns included", () => {
    expect(
      problems(
        spec((s) => (s.items[0].say = "We go at 9 am.\nEvery time.")),
      ).join(" "),
    ).toMatch(/a time, a price or "free"/);
  });

  it("our big kid counts as our family talking", () => {
    expect(
      wk(
        (s) => (s.items[2].say = "Our big kid\nwould draw\ncartoons all day."),
      ),
    ).toEqual([]);
  });

  it("a weekend line is our family talking, not a list of things", () => {
    expect(
      wk((s) => (s.items[0].say = "Santa's mailbox.\nSo good.")).join(" "),
    ).toMatch(/our family talking/);
    expect(
      wk(
        (s) => (s.items[0].say = "Our lights,\nmusic, snacks\nand cocoa."),
      ).join(" "),
    ).toMatch(/list of things/);
    expect(isNounList("We'd go for the lights, and stay for the music.")).toBe(
      false,
    );
  });

  it("names match their titles word for word, ignoring case and quotes", () => {
    expect(nameFromTitle("Scrooge's Show", "Ebenezer Scrooge’s Big Show")).toBe(
      true,
    );
    expect(nameFromTitle("LEGO hour", "LEGO Hour")).toBe(true);
    expect(nameFromTitle("Art & Tea", "Art and Tea Party")).toBe(true);
    expect(nameFromTitle("Art Party!", "Art and Tea")).toBe(false);
  });

  it("checks a kid line like any other", () => {
    expect(
      problems(
        spec((s) => (s.items[0].sayKid = "The spinny one.\nObviously.")),
      ),
    ).toEqual([]);
    expect(problems(spec((s) => (s.items[0].sayKid = "")))).toContain(
      "#5 Juniper Park: sayKid is empty",
    );
    // Paired cards hold 3 lines each.
    expect(
      problems(spec((s) => (s.items[1].sayKid = "Forts."))).join(" "),
    ).toMatch(/say has 4 lines \(at most 3\)/);
  });
});

describe("reel timeline", () => {
  it("keeps the approved countdown's timings: 37.4 s", () => {
    const f = frames(spec());
    expect(f.length).toBe(1122);
    expect(plan(spec()).map((b) => b.kind)).toEqual([
      "hook",
      ...[
        "reveal",
        "card",
        "reveal",
        "card",
        "reveal",
        "card",
        "reveal",
        "card",
      ],
      "drum",
      "reveal",
      "card",
      "end",
    ]);
    // #1 is circled at the end; the line boils every 4 frames.
    const last = f[f.length - 1];
    expect(last).toMatchObject({ screen: "list", call: "end" });
    expect(last.screen === "list" && last.rows[1].ring).toBe(1);
    expect(new Set(f.slice(0, 12).map((x) => x.seed))).toEqual(
      new Set([1, 2, 3]),
    );
  });

  it("a weekend reel has no list: hook, a card per event, end", () => {
    const w = spec((s) => {
      s.kind = "weekend";
      s.items = s.items
        .slice(0, 4)
        .map((i, k) => ({ ...i, n: k + 1, when: "SAT" }));
    });
    expect(plan(w).map((b) => b.kind)).toEqual([
      "hook",
      "card",
      "card",
      "card",
      "card",
      "end",
    ]);
    expect(frames(w).every((f) => f.screen !== "list")).toBe(true);
    expect(settled(w)).toHaveLength(6);
  });
});

describe("reel spec limits", () => {
  it("week is a real date that's a Monday", () => {
    expect(isMonday("2026-11-30")).toBe(true);
    for (const d of [
      "2026-12-01",
      "2026-02-30",
      "2026-13-02",
      "30-11-2026",
      "",
    ])
      expect(isMonday(d)).toBe(false);
    const r = parseSpec({ ...approved, week: "2026-12-02" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems.join(" ")).toMatch(/Monday/);
  });

  it("the caption fits Instagram: 2,200 characters, 30 hashtags", () => {
    const long = spec((s) => (s.caption = "a".repeat(2201)));
    expect(problems(long).join(" ")).toMatch(/2201 characters/);
    const tags = spec(
      (s) =>
        (s.caption = Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(
          " ",
        )),
    );
    expect(problems(tags).join(" ")).toMatch(/31 hashtags/);
    // "#1" isn't a hashtag.
    expect(problems(spec())).toEqual([]);
  });
});
