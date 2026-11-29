import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isIconName } from "@/components/icons";
import {
  isMonday,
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
    expect(problems(weekend)).toEqual([
      '#2 Pine Nursery: a weekend event needs "where" (from the events data, never typed)',
      '#3 Larkspur Park: a weekend event needs "when" (from the events data, never typed)',
    ]);
  });

  it("the sample weekend reel (drafted from events) is ready to render", () => {
    const r = parseSpec(weekendSample);
    if (!r.ok) throw new Error(r.problems.join("; "));
    expect(r.spec.kind).toBe("weekend");
    expect(problems(r.spec)).toEqual([]);
    expect(r.spec.end).toBe("Full list in\nThursday's email.\nLink in bio.");
  });

  it("a weekend reel has 3 or 4 events, each an event drafted from data", () => {
    const w = (edit: (s: ReelSpec) => void) => {
      const r = parseSpec(structuredClone(weekendSample));
      if (!r.ok) throw new Error(r.problems.join("; "));
      edit(r.spec);
      return problems(r.spec);
    };
    expect(w((s) => (s.items = s.items.slice(0, 2)))).toContain(
      "a weekend reel has 3 or 4 events (this has 2)",
    );
    expect(w((s) => (s.items = s.items.slice(0, 3)))).toEqual([]);
    expect(w((s) => (s.items[0].kind = "park"))).toEqual([
      `#1 Sticker Creation 101: a weekend reel's items are events (kind "event")`,
    ]);
    expect(w((s) => delete s.items[0].asListed)).toEqual([
      '#1 Sticker Creation 101: a weekend event needs "asListed" (its stored title; draft it with --source events)',
    ]);
  });

  it("a weekend event's name may cut its title, never retitle it", () => {
    const w = (name: string) => {
      const r = parseSpec(structuredClone(weekendSample));
      if (!r.ok) throw new Error(r.problems.join("; "));
      r.spec.items[2].name = name;
      return problems(r.spec);
    };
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
