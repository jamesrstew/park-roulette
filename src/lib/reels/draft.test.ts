import { describe, expect, it } from "vitest";
import parks from "../../../data/parks.json";
import favorites from "../../../data/reels-favorites.json";
import indoor from "../../../data/indoor-places.json";
import { PROFILES } from "@/lib/park-profiles";
import {
  type Candidate,
  draftSpec,
  indoorCandidates,
  parkCandidates,
  rank,
  readTopic,
  realName,
} from "./draft";
import { parseSpec, renderProblems } from "./spec";

const NOVEMBER = 11;
const cands = parkCandidates(parks, PROFILES, NOVEMBER);

describe("the reel drafter's picks", () => {
  it("only parks with a playground, a real name and verified facts", () => {
    expect(cands.length).toBeGreaterThan(20);
    for (const c of cands) {
      expect(realName(c.name)).toBe(true);
      expect(c.facts.length).toBeGreaterThan(0);
      expect(PROFILES.get(c.slug)?.traits.length).toBeGreaterThan(0);
    }
    const slugs = new Set(cands.map((c) => c.slug));
    // No playground, or no facts: never picked.
    expect(slugs.has("drake-park-and-mirror-pond-bend")).toBe(false);
    expect(slugs.has("foxborough-park-bend")).toBe(false);
    expect(realName("River Rim Park Site")).toBe(false);
    expect(realName("Playground")).toBe(false);
  });

  it("James's favorites lead, in his order", () => {
    const picks = rank(cands, {
      topic: readTopic("favorites"),
      favorites: favorites.parks,
      count: 5,
    });
    expect(picks.map((p) => p.slug).slice(0, 3)).toEqual([
      "quail-park-bend",
      "al-moody-park-bend",
      "larkspur-park-bend",
    ]);
    expect(picks).toHaveLength(5);
    expect(new Set(picks.map((p) => p.slug)).size).toBe(5);
  });

  it("a favorite that doesn't fit the topic doesn't lead it", () => {
    const picks = rank(cands, {
      topic: readTopic("parks with a view"),
      favorites: favorites.parks,
      count: 5,
    });
    expect(picks.map((p) => p.slug)).not.toContain("quail-park-bend");
    for (const p of picks) expect(p.kinds).toContain("view");
  });

  it("orders by familiarity: known parks for a list, unknown ones for a discovery", () => {
    const pick = (slug: string): Candidate => ({
      kind: "park",
      slug,
      name: slug,
      town: "Bend",
      placeId: null,
      facts: ["A fact"],
      kinds: ["other"],
      restroom: false,
      icon: "park",
    });
    const all = [pick("a"), pick("b"), pick("c")];
    const tiers = new Map([
      ["a", "discovery" as const],
      ["b", "staple" as const],
      ["c", null],
    ]);
    const known = rank(all, {
      topic: readTopic("favorites"),
      favorites: [],
      tiers,
      count: 3,
    });
    expect(known.map((p) => p.slug)).toEqual(["b", "c", "a"]);
    const hidden = rank(all, {
      topic: readTopic("parks you've driven past and never stopped at"),
      favorites: [],
      tiers,
      count: 3,
    });
    expect(hidden.map((p) => p.slug)).toEqual(["a", "c", "b"]);
  });

  it("a topic stays in Bend unless it says otherwise", () => {
    const venues = indoorCandidates(indoor);
    const inBend = rank(venues, {
      topic: readTopic("places our kids burn energy when it's freezing"),
      favorites: [],
      count: 5,
    });
    expect(inBend.length).toBeGreaterThan(0);
    expect(inBend.every((v) => v.town === "Bend")).toBe(true);
    const anywhere = rank(venues, {
      topic: readTopic(
        "places in Central Oregon our kids burn energy when it's freezing",
      ),
      favorites: [],
      count: 5,
    });
    expect(anywhere).toHaveLength(5);
    const away = rank(cands, {
      topic: readTopic("parks worth leaving Bend for"),
      favorites: favorites.parks,
      count: 5,
    });
    expect(away.every((p) => p.town !== "Bend")).toBe(true);
    const parksInBend = rank(cands, {
      topic: readTopic("favorites"),
      favorites: [],
      count: 30,
    });
    expect(parksInBend.every((p) => p.town === "Bend")).toBe(true);
  });

  it("indoor places carry their one verified line", () => {
    const venues = indoorCandidates(indoor);
    expect(venues.length).toBe(indoor.length);
    expect(
      venues.every((v) => v.facts.length === 1 && v.kind === "venue"),
    ).toBe(true);
  });

  it("drafts a spec with every line empty, which the renderer refuses", () => {
    const picks = rank(cands, {
      topic: readTopic("favorites"),
      favorites: favorites.parks,
      count: 5,
    });
    const draft = draftSpec({
      id: "2026-12-07-favorites",
      week: "2026-12-07",
      topic: "favorites",
      source: "parks",
      kind: "countdown",
      picks,
    });
    const r = parseSpec(draft);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.spec.items.map((i) => i.say)).toEqual(["", "", "", "", ""]);
    expect(r.spec.items[0]).toMatchObject({ n: 1, slug: "quail-park-bend" });
    expect(r.spec.items[0].facts?.length).toBeGreaterThan(0);
    // No familiarity tier is ever written down (Google's terms).
    expect(JSON.stringify(draft)).not.toMatch(/tier|staple|discovery/);
    const p = renderProblems(r.spec, () => true);
    expect(p).toContain("#1 Quail Park: say is empty");
    expect(p).toContain("hook is empty");
  });
});
