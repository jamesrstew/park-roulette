import { describe, expect, it } from "vitest";
import {
  brollClip,
  brollCuts,
  listMonths,
  seasonalClips,
} from "./reels/list-format";
import {
  mediaEvergreen,
  mediaInSeason,
  mediaMonths,
  mediaSeasonText,
} from "./season";
import { PhotoCheckInput } from "./social/model";

/** The B-roll manifest as it stands (December 2026): four "any" clips. */
const TODAY = ["park-4467", "park-4468", "park-4469", "park-4470"].map(
  (id) => ({ id, season: "any" }),
);

/** Every Monday of 2027. */
const MONDAYS = Array.from({ length: 52 }, (_, i) => {
  const d = new Date(Date.UTC(2027, 0, 4 + 7 * i));
  return d.toISOString().slice(0, 10);
});

describe("media season tags", () => {
  it("reads any, summer, winter and month lists", () => {
    expect(mediaInSeason(null, [1, 7])).toBe(true);
    expect(mediaInSeason("any", [1, 7])).toBe(true);
    expect(mediaInSeason("winter", [1])).toBe(true);
    expect(mediaInSeason("winter", [7])).toBe(false);
    expect(mediaInSeason("summer", [7])).toBe(true);
    expect(mediaInSeason("summer", [12])).toBe(false);
    expect(mediaInSeason("12,1", [1])).toBe(true);
    expect(mediaInSeason([12, 1], [2])).toBe(false);
    // A weekend across two months needs both.
    expect(mediaInSeason("summer", [9, 10])).toBe(false);
    // Anything unreadable fits no month (and so falls back to "any").
    expect(mediaMonths("spring").size).toBe(0);
    expect(mediaMonths("1,13").size).toBe(0);
    expect(mediaEvergreen(undefined)).toBe(true);
    expect(mediaEvergreen("winter")).toBe(false);
  });

  it("stores a tag as text, null for any", () => {
    expect(mediaSeasonText("any")).toBeNull();
    expect(mediaSeasonText(undefined)).toBeNull();
    expect(mediaSeasonText("winter")).toBe("winter");
    expect(mediaSeasonText([12, 1, 1])).toBe("12,1");
    expect(mediaSeasonText([13])).toBeUndefined();
  });

  it("lets the photo check send a season, or none", () => {
    const check = (season?: unknown) =>
      PhotoCheckInput.safeParse({
        look: "graded-full-quarters",
        checks: [
          {
            src: "https://www.bendparksandrec.org/x.jpg",
            sha256: "a".repeat(64),
            verdict: "clear",
            ...(season === undefined ? {} : { season }),
          },
        ],
      }).success;
    expect(check()).toBe(true);
    expect(check("winter")).toBe(true);
    expect(check("summer")).toBe(true);
    expect(check("any")).toBe(true);
    expect(check([12, 1])).toBe(true);
    expect(check("spring")).toBe(false);
    expect(check([0])).toBe(false);
  });
});

describe("B-roll by season", () => {
  it("changes nothing today: every clip is any, for every week and both reels", () => {
    const all = TODAY.map((c) => c.id);
    for (const week of MONDAYS) {
      const list = seasonalClips(TODAY, listMonths(week));
      const pairing = seasonalClips(TODAY, "evergreen");
      expect(list).toEqual({ ids: all, note: null });
      expect(pairing).toEqual({ ids: all, note: null });
      expect(brollClip(list.ids, week)).toBe(brollClip(all, week));
      expect(brollCuts(pairing.ids, week, [90, 60, 60, 60, 90])).toEqual(
        brollCuts(all, week, [90, 60, 60, 60, 90]),
      );
    }
  });

  it("gives the list reel its weekend's clips, and the pairing reel only any clips", () => {
    const clips = [
      { id: "lawn", season: "any" },
      { id: "snow", season: "winter" },
      { id: "splash", season: "summer" },
      { id: "untagged" },
    ];
    expect(seasonalClips(clips, listMonths("2027-01-11")).ids).toEqual([
      "lawn",
      "snow",
      "untagged",
    ]);
    expect(seasonalClips(clips, listMonths("2027-07-12")).ids).toEqual([
      "lawn",
      "splash",
      "untagged",
    ]);
    expect(seasonalClips(clips, "evergreen").ids).toEqual(["lawn", "untagged"]);
  });

  it("falls back to the any clips, then to every clip, and never fails", () => {
    const winter = [
      { id: "snow", season: "winter" },
      { id: "lawn", season: "any" },
    ];
    // Only "any" is in season in July anyway: no note.
    expect(seasonalClips(winter, [7])).toEqual({ ids: ["lawn"], note: null });
    const onlySnow = [{ id: "snow", season: "winter" }];
    const july = seasonalClips(onlySnow, [7]);
    expect(july.ids).toEqual(["snow"]);
    expect(july.note).toMatch(/none is "any"/);
    expect(seasonalClips(onlySnow, "evergreen").ids).toEqual(["snow"]);
    // In season but no "any": used as is.
    expect(seasonalClips(onlySnow, [1])).toEqual({ ids: ["snow"], note: null });
  });
});
