import { describe, expect, it } from "vitest";
import parksJson from "../../data/parks.json";
import { CATALOG } from "./news/catalog";
import { type PickPark, wheelPick } from "./news/cooldowns";
import {
  oneLinerFor,
  planProfile,
  postKinds,
  postTraits,
  PROFILES,
} from "./park-profiles";
import { parkCandidates, type ParkRow } from "./reels/draft";
import { cardRow } from "./reels/pairing";
import { anchorFacts } from "./reels/pairing-lines";
import { featureDraw, outingMonths } from "./season";
import { seasonDigest, seasonPool } from "./season-pool";
import type { MashupRow } from "./social/compose";
import { mashupPark, parkLine, withCardLines } from "./social/mashup";
import { fitWords } from "./weekend-pick";

const P = (slug: string) => PROFILES.get(slug)!;
const PARKS = parksJson as unknown as (ParkRow & {
  lat: number;
  lng: number;
})[];
const park = (slug: string) => {
  const p = PARKS.find((x) => x.slug === slug)!;
  return { ...p, approved: true, status: "active" };
};
const open = { closed: false, noPick: false, cooling: false };
const texts = (ts: { text: string }[]) => ts.map((t) => t.text);

describe("season draws on recommending surfaces", () => {
  it("gives Harmon no line in December, so it isn't postable", () => {
    const h = P("harmon-park-bend");
    expect(parkLine(h, 12)?.text).toMatch(/river access gate/);
    expect(parkLine(h, 12, [12])).toBeNull();
    expect(mashupPark(park("harmon-park-bend"), h, 12, open)).not.toBeNull();
    expect(
      mashupPark(park("harmon-park-bend"), h, 12, { ...open, draws: [12] }),
    ).toBeNull();
    // July: the gate and the shade are both draws again.
    expect(
      mashupPark(park("harmon-park-bend"), h, 7, { ...open, draws: [7] }),
    ).not.toBeNull();
  });

  it("sells Alpenglow's splash pad from May, not in April", () => {
    const a = P("alpenglow-park-bend");
    expect(featureDraw("splash_pad", [4], a.traits)).toBe(false);
    expect(featureDraw("splash_pad", [5], a.traits)).toBe(true);
    expect(texts(postTraits(a, 4, [4]))).not.toContain(
      "A seasonal sprayground (summer only)",
    );
    // Stryker's own season starts in June (ccprd.org).
    const s = P("stryker-park-prineville");
    expect(featureDraw("splash_pad", [5], s.traits)).toBe(false);
    expect(featureDraw("splash_pad", [6], s.traits)).toBe(true);
    // A park with no splash trait falls back to SPLASH (May to September).
    expect(featureDraw("splash_pad", [5])).toBe(true);
    expect(featureDraw("splash_pad", [10])).toBe(false);
  });

  it("sells Farewell Bend's river beach in July, not May", () => {
    const f = P("farewell-bend-park-bend");
    const beach = "A small river beach for play";
    expect(texts(postTraits(f, 5))).toContain(beach);
    expect(texts(postTraits(f, 5, [5]))).not.toContain(beach);
    expect(texts(postTraits(f, 7, [7]))).toContain(beach);
    // Its one-liner names the beach: hidden in May, shown in July.
    expect(oneLinerFor(f, 5, [5])).toBeNull();
    expect(oneLinerFor(f, 7, [7])).toBe(f.one_liner);
    // Park pages never pass draws: the fact stands all year.
    expect(oneLinerFor(f, 5)).toBe(f.one_liner);
  });

  it("hides Stone Creek's one-liner while its water trough is off", () => {
    const s = P("stone-creek-park-bend");
    expect(oneLinerFor(s, 12, [12])).toBeNull();
    expect(oneLinerFor(s, 7, [7])).toBe(s.one_liner);
    expect(planProfile(s, 12, [12])?.one_liner).toBeNull();
    expect(texts(planProfile(s, 12, [12])!.traits)).not.toContain(
      "A water trough in the natural play area",
    );
  });

  it("counts kinds from draws only", () => {
    expect(postKinds(P("harmon-park-bend"), 12)).toBe(2);
    expect(postKinds(P("harmon-park-bend"), 12, [12])).toBe(0);
  });

  it("needs a draw in every month of a weekend that spans two", () => {
    const f = P("farewell-bend-park-bend");
    // Saturday, Sep 30 and Sunday, Oct 1, 2023: the beach ends in September.
    const months = outingMonths("2023-09-28");
    expect(months).toEqual([9, 10]);
    expect(texts(postTraits(f, 9, months))).not.toContain(
      "A small river beach for play",
    );
  });

  it("drops off-season features from the Friday text's fit words", () => {
    const f = ["swings", "splash_pad", "shade", "restrooms"];
    const a = P("alpenglow-park-bend").traits;
    expect(fitWords(f, 5)).toContain("a splash pad");
    expect(
      fitWords(f, 5, (x) =>
        featureDraw(x, [5], P("stryker-park-prineville").traits),
      ),
    ).not.toContain("a splash pad");
    expect(fitWords(f, 5, (x) => featureDraw(x, [5], a))).toContain(
      "a splash pad",
    );
  });

  it("leaves non-draws out of the top 5 candidates and their icons", () => {
    const rows = [PARKS.find((p) => p.slug === "harmon-park-bend")!];
    expect(parkCandidates(rows, PROFILES, 12)).toHaveLength(1);
    expect(parkCandidates(rows, PROFILES, 12, [12])).toHaveLength(0);
    const pn = [PARKS.find((p) => p.slug === "pine-nursery-park-bend")!];
    const [c] = parkCandidates(pn, PROFILES, 1, [1]);
    expect(c.facts.join(" ")).not.toMatch(/pond/i);
  });

  it("prefers a park with a draw for the Wheel Pick, softly", () => {
    const pick = (slug: string): PickPark => ({
      slug,
      name: slug,
      city: "Bend",
      status: "active",
      play: "playground",
      approved: true,
      features: [],
    });
    const parks = [pick("harmon-park-bend"), pick("al-moody-park-bend")];
    for (const day of [
      "2027-12-02",
      "2027-12-09",
      "2027-12-16",
      "2027-12-23",
    ]) {
      const r = wheelPick(parks, [], day, [], [], {
        profiles: PROFILES,
        draws: outingMonths(day),
      })!;
      expect(r.park.slug).toBe("al-moody-park-bend");
      // Internal: readers never see why.
      expect(r.reasons.join(" ")).not.toMatch(/season|worth|trip/i);
    }
    // A park with no traits stays neutral (it isn't skipped).
    const bare = pick("no-traits-park-bend");
    const seen = new Set(
      [
        "2027-12-02",
        "2027-12-09",
        "2027-12-16",
        "2027-12-23",
        "2027-12-30",
      ].map(
        (day) =>
          wheelPick([bare, pick("al-moody-park-bend")], [], day, [], [], {
            profiles: PROFILES,
            draws: [12],
          })!.park.slug,
      ),
    );
    expect(seen.has("no-traits-park-bend")).toBe(true);
    // Soft: with only Harmon, it's still the pick.
    expect(
      wheelPick([pick("harmon-park-bend")], [], "2027-12-02", [], [], {
        profiles: PROFILES,
        draws: [12],
      })?.park.slug,
    ).toBe("harmon-park-bend");
  });

  it("nudges a hot week to a splash pad by the park's own season", () => {
    const pick = (slug: string, features: string[]): PickPark => ({
      slug,
      name: slug,
      city: "Prineville",
      status: "active",
      play: "playground",
      approved: true,
      features,
    });
    const parks = [
      pick("stryker-park-prineville", ["splash_pad"]),
      pick("harwood-park-prineville", ["swings"]),
    ];
    const hot = (day: string, draws?: number[]) =>
      wheelPick(parks, [], day, ["hot"], [], {
        profiles: PROFILES,
        draws,
      })!.reasons.some((r) => /hot week/i.test(r));
    // Stryker runs June to September, so a late-May hot week skips it.
    expect(hot("2027-05-27", [5])).toBe(false);
    expect(hot("2027-06-10", [6])).toBe(true);
  });

  it("fixes each park's evergreen card line at make time, and drops a park with none", () => {
    const anchors = ["harmon-park-bend", "al-moody-park-bend"].map((slug) =>
      mashupPark(park(slug), P(slug), 7, { ...open, draws: [7] })!,
    );
    // July: Harmon is postable, but its gate and shade are seasonal, so
    // an evergreen card would be blank: it sits out.
    expect(anchors.map((a) => a.slug)).toEqual([
      "harmon-park-bend",
      "al-moody-park-bend",
    ]);
    const kept = withCardLines(anchors, PROFILES, 7);
    expect(kept.map((a) => [a.slug, a.cardLine])).toEqual([
      [
        "al-moody-park-bend",
        "Tree-house play garden and a train engine for preschoolers",
      ],
    ]);
    // The card shows the stored line, never today's profile.
    const row = {
      kind: "park",
      parkSlug: "al-moody-park-bend",
      trait: "A winter sledding area",
      cardLine: "Stored at make time",
    } as MashupRow;
    expect(cardRow(row).trait).toBe("Stored at make time");
  });

  it("keeps Stone Creek's water trough out of an evergreen card's facts", () => {
    const r = {
      kind: "park",
      parkSlug: "stone-creek-park-bend",
      trait: "A mini excavator, sandboxes and log steppers",
    };
    const now = new Date("2027-07-15T19:00:00Z");
    expect(anchorFacts(r, 7, now)).toMatch(/water trough/);
    expect(anchorFacts(r, 7, now, { evergreen: true })).not.toMatch(
      /water trough/,
    );
  });
});

describe("the pairing pool with season draws on (the CI floor)", () => {
  const pool = seasonPool(PARKS, PROFILES, CATALOG);

  // Flag-on numbers (December 2026): 27 to 31 park anchors a month, 20 to
  // 22 in Bend, plus 7 indoor anchors. A carousel needs 3 to 5 pairs (at
  // most 3 a town), so 25 leaves room for a trait edit or two, and still
  // fails loudly if a bad tag empties a town.
  it("keeps 25 or more park anchors every month, 18 in Bend", () => {
    for (const m of pool) {
      expect(m.totalOn, `month ${m.month}`).toBeGreaterThanOrEqual(25);
      expect(m.on.Bend, `month ${m.month}`).toBeGreaterThanOrEqual(18);
      expect(m.on.Redmond, `month ${m.month}`).toBeGreaterThanOrEqual(2);
      expect(m.on.Prineville, `month ${m.month}`).toBeGreaterThanOrEqual(2);
    }
  });

  it("never grows the pool (draws only take away)", () => {
    for (const m of pool)
      expect(m.totalOn, `month ${m.month}`).toBeLessThanOrEqual(m.totalOff);
  });
});

describe("the weekly dry-run digest", () => {
  it("says what December would change, briefly", () => {
    const lines = seasonDigest(PARKS, PROFILES, CATALOG, "2027-12-06");
    expect(lines.join("\n")).toMatch(/Harmon Park/);
    expect(lines.length).toBeLessThanOrEqual(3);
    for (const l of lines) expect(l.length).toBeLessThan(1200);
  });

  it("has nothing to say for a July weekend that sells everything", () => {
    const lines = seasonDigest(PARKS, PROFILES, CATALOG, "2027-07-12");
    expect(lines.join("\n")).not.toMatch(/sit out/);
  });
});
