import { describe, expect, it } from "vitest";
import type { AudioTrack } from "@/lib/social/graph";
import { pickProblem, pickUsable, readPick, trendingCandidates } from "./music";

const track = (
  o: Partial<AudioTrack> & { audioId: string; title: string },
): AudioTrack => ({
  artist: "Someone",
  durationMs: 180_000,
  adsEligible: false,
  audioType: "music",
  ...o,
});

// Instagram's trending list as it was on December 15, 2026 (a few).
const LIST = [
  track({
    audioId: "10001",
    title: "Rivers and Roads",
    artist: "The Head And The Heart",
    durationMs: 284_000,
  }),
  track({
    audioId: "10002",
    title: "Happy Friday",
    artist: "JAMESG",
    durationMs: 71_000,
  }),
  track({ audioId: "10003", title: "MONEY 4 CHRISTMAS", artist: "Chlöe" }),
  track({
    audioId: "10004",
    title: "Hot Cocoa Swing",
    artist: "Peaceful Reveries",
    durationMs: 146_000,
  }),
  track({ audioId: "10005", title: "Short One", durationMs: 20_000 }),
  track({ audioId: "10006", title: "A sound", audioType: "original_sound" }),
];

describe("a trending song for a queued reel (James, December 15, 2026)", () => {
  it("may be any trending song that fits the reel, its season and our account", () => {
    const ids = (day: string, recent: string[] = []) =>
      trendingCandidates(LIST, {
        reelSeconds: 30,
        day,
        recent: new Set(recent),
      }).map((t) => t.audioId);
    // Too long (over 4 minutes), "money", too short, not music: out.
    expect(ids("2026-12-17")).toEqual(["10002", "10004"]);
    // Used lately: out.
    expect(ids("2026-12-17", ["10002"])).toEqual(["10004"]);
  });

  it("is kept only when it's one of the candidates", () => {
    const c = trendingCandidates(LIST, {
      reelSeconds: 30,
      day: "2026-12-17",
      recent: new Set(),
    });
    expect(pickProblem({ id: "10002" }, c)).toBeNull();
    expect(pickProblem({ id: "10003" }, c)).toMatch(/not one of/);
    expect(pickProblem({ id: 1002 }, c)).toMatch(/no audio id/);
  });

  it("is used at its container while fresh and not used lately", () => {
    const pick = {
      id: "10002",
      title: "Happy Friday",
      artist: "JAMESG",
      at: "2026-12-17T15:00:00Z",
    };
    const now = new Date("2026-12-18T03:45:00Z");
    expect(pickUsable(pick, { now, recent: new Set() })).toBe(true);
    expect(pickUsable(pick, { now, recent: new Set(["10002"]) })).toBe(false);
    expect(
      pickUsable(pick, {
        now: new Date("2026-12-22T03:45:00Z"),
        recent: new Set(),
      }),
    ).toBe(false);
    expect(pickUsable(undefined, { now, recent: new Set() })).toBe(false);
  });

  it("never lets a title or artist that isn't ours through, and keeps the clean ones", () => {
    const pass = (title: string, artist = "Someone") =>
      trendingCandidates([track({ audioId: "200000", title, artist })], {
        reelSeconds: 30,
        day: "2026-12-17",
        recent: new Set(),
      }).length === 1;
    for (const t of [
      "Fuck It",
      "Shit Talk",
      "WAP",
      "Cocaine",
      "Glock in My Purse",
      "Murder on My Mind",
      "Pound Town",
      "Sexyy Red",
      "Shots",
      "Money 4 Christmas",
      "Motherfucker",
      "Motherf*cker",
      "B*tch Better Have",
      "N*gga",
      "Slut Me Out",
      "Whore",
      "Horny",
      "Big Dick Energy",
      "Pimp",
      "S&M",
      "Percocet",
      "Xanax",
      "Kush",
      "Hennessy",
      "Tequila",
      "Tipsy",
    ])
      expect(pass(t), t).toBe(false);
    for (const [t, a] of [
      ["Hello", "Adele"],
      ["Strobe", "Deadmau5"],
      ["Happy", "Pharrell Williams"],
      ["Hot Cocoa Swing", "Peaceful Reveries"],
      ["Lean On Me", "Bill Withers"],
    ])
      expect(pass(t, a), t).toBe(true);
  });

  it("reads a saved pick's shape, never trusting the jsonb", () => {
    const ok = {
      id: "123456",
      title: "T",
      artist: "A",
      at: "2026-12-17T15:00:00Z",
    };
    expect(readPick(ok)).toEqual(ok);
    expect(readPick({ ...ok, id: "abc" })).toBeNull();
    expect(readPick({ ...ok, title: "x".repeat(201) })).toBeNull();
    expect(readPick({ ...ok, at: "soon" })).toBeNull();
    expect(readPick("123456")).toBeNull();
  });
});
