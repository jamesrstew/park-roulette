import { describe, expect, it } from "vitest";
import type { AudioTrack } from "@/lib/social/graph";
import { containerParams } from "@/lib/social/graph";
import {
  fixtureRows,
  fixtureSpec,
  PARK_NAMES,
  THU_MORNING,
} from "./__fixtures__/list-week";
import {
  canReplace,
  canReschedule,
  canSkip,
  reelFactsProblem,
  reelSlot,
} from "./autopost";
import { musicKeyword } from "./list-format";
import {
  AUDIO_ALLOWLIST,
  holidaySeason,
  pickAudio,
  trackProblem,
} from "./music";

const track = (o: Partial<AudioTrack> = {}): AudioTrack => ({
  audioId: "1000000001",
  title: "Sunny Days",
  artist: "Giulio Cercato",
  durationMs: 120_000,
  adsEligible: null,
  audioType: "music",
  ...o,
});
const JAN = {
  reelSeconds: 35,
  day: "2027-01-07",
  recent: new Set<string>(),
};
const DEC = { ...JAN, day: "2026-12-03" };

describe("the reel's container", () => {
  it("is a REELS container shared to the feed, with the song when there is one", () => {
    expect(
      containerParams({
        kind: "reel",
        videoUrl: "https://blob/v.mp4?sig",
        coverUrl: "https://blob/c.png?sig",
        caption: "15 things",
        audioId: "558304531804241",
      }),
    ).toEqual({
      media_type: "REELS",
      video_url: "https://blob/v.mp4?sig",
      cover_url: "https://blob/c.png?sig",
      caption: "15 things",
      share_to_feed: true,
      audio_configuration:
        '{"audio_id":"558304531804241","audio_volume":100,"video_volume":1}',
    });
    const none = containerParams({
      kind: "reel",
      videoUrl: "v",
      coverUrl: "c",
      caption: "x",
      audioId: null,
    });
    expect(none.audio_configuration).toBeUndefined();
    expect(none.media_type).toBe("REELS");
  });
});

describe("the music picker", () => {
  it("takes the first track that passes", () => {
    const got = pickAudio(
      [
        track({ audioId: "1", title: "Let Me Love You (feat. Ariza)" }),
        track({ audioId: "2", title: "Quirky Bossa (Vocals)" }),
        track({ audioId: "3", title: "Happy Days" }),
        track({ audioId: "4", title: "Bright" }),
      ],
      JAN,
    );
    expect(got).toEqual({
      id: "3",
      title: "Happy Days",
      artist: "Giulio Cercato",
      from: "search",
    });
  });

  it("drops vocals, remixes and the wrong mood", () => {
    for (const title of [
      "Song feat. Someone",
      "Club Remix",
      "Lyric Video",
      "Explicit",
      "Sad Piano",
      "Dark Forest",
      "Epic Trailer",
    ])
      expect(trackProblem(track({ title }), JAN)).not.toBeNull();
    expect(trackProblem(track({ artist: "The Vocal Band" }), JAN)).not.toBe(
      null,
    );
  });

  it("allows holiday words only from November 25 to December 31", () => {
    const xmas = track({ title: "Jingle Bells Instrumental" });
    expect(trackProblem(xmas, JAN)).toBe("out of season");
    expect(trackProblem(xmas, { ...JAN, day: "2026-11-24" })).toBe(
      "out of season",
    );
    expect(trackProblem(xmas, { ...JAN, day: "2026-11-25" })).toBeNull();
    expect(trackProblem(xmas, DEC)).toBeNull();
    expect(holidaySeason("2026-12-31")).toBe(true);
    expect(holidaySeason("2027-01-01")).toBe(false);
  });

  it("drops licensed pop, the wrong length and anything used lately", () => {
    expect(trackProblem(track({ adsEligible: false }), JAN)).toMatch(
      /licensed/,
    );
    expect(trackProblem(track({ adsEligible: true }), JAN)).toBeNull();
    expect(trackProblem(track({ durationMs: 30_000 }), JAN)).toMatch(/shorter/);
    expect(trackProblem(track({ durationMs: 241_000 }), JAN)).toMatch(/longer/);
    expect(trackProblem(track({ durationMs: null }), JAN)).toBe("no length");
    expect(
      trackProblem(track(), { ...JAN, recent: new Set(["1000000001"]) }),
    ).toBe("used lately");
    expect(trackProblem(track({ audioType: "original_sound" }), JAN)).toBe(
      "not music",
    );
  });

  it("falls back to the allowlist, the holiday track only in season", () => {
    expect(pickAudio([track({ title: "Sad" })], JAN)?.id).toBe(
      "1912542116107236",
    );
    const happyUsed = { ...JAN, recent: new Set(["1912542116107236"]) };
    expect(pickAudio([], happyUsed)).toBeNull();
    expect(pickAudio([], { ...happyUsed, day: "2026-12-03" })).toEqual({
      id: "558304531804241",
      title: "Hark the Herald Angels Sing",
      artist: "Brian Withycombe",
      from: "allowlist",
    });
    expect(AUDIO_ALLOWLIST.filter((a) => a.holiday)).toHaveLength(1);
  });

  it("searches the week's keyword (holiday on even ISO weeks in December)", () => {
    // Dec 4 is ISO week 49, Dec 11 week 50, Dec 25 past the 24th.
    expect(musicKeyword("2026-11-30")).not.toBe("holiday instrumental");
    expect(musicKeyword("2026-12-07")).toBe("holiday instrumental");
    expect(musicKeyword("2026-12-21")).not.toBe("holiday instrumental");
    expect(musicKeyword("2027-01-04")).not.toBe("holiday instrumental");
  });
});

describe("the reel post's slot and rules", () => {
  it("goes Thursday at 7:45 pm Pacific", () => {
    expect(reelSlot("2026-11-30")).toEqual({
      slotDate: "2026-12-03",
      publishAt: new Date("2026-12-04T03:45:00Z"),
    });
    // Daylight time: 7:45 pm is 02:45 UTC.
    expect(reelSlot("2027-06-07").publishAt).toEqual(
      new Date("2027-06-11T02:45:00Z"),
    );
  });

  it("goes Wednesday at 7:45 pm Pacific for the pairing reel", () => {
    expect(reelSlot("2026-12-14", "pairing")).toEqual({
      slotDate: "2026-12-16",
      publishAt: new Date("2026-12-17T03:45:00Z"),
    });
    // The same week's list reel: Thursday, a different slot.
    expect(reelSlot("2026-12-14", "list").slotDate).toBe("2026-12-17");
  });

  it("is replaced only while it waits (or a thin week's skip)", () => {
    const reel = { reelId: "x-list", video: "v", cover: "c" };
    const skipOnly = { skip: true, week: "2026-11-30" };
    expect(canReplace(null, { now: false })).toBe(true);
    expect(canReplace({ status: "queued", body: reel }, { now: false })).toBe(
      true,
    );
    expect(
      canReplace({ status: "skipped", body: skipOnly }, { now: false }),
    ).toBe(true);
    for (const status of ["skipped", "failed", "staged", "dry_run"]) {
      expect(canReplace({ status, body: reel }, { now: false })).toBe(false);
      expect(canReplace({ status, body: reel }, { now: true })).toBe(true);
    }
    for (const status of ["creating", "publishing", "published"])
      expect(canReplace({ status, body: reel }, { now: true })).toBe(false);
    expect(canSkip(null)).toBe(true);
    expect(canSkip({ status: "queued" })).toBe(true);
    expect(canSkip({ status: "skipped" })).toBe(false);
    expect(canSkip({ status: "published" })).toBe(false);
    expect(canReschedule({ status: "failed", body: reel })).toBe(true);
    expect(canReschedule({ status: "skipped", body: skipOnly })).toBe(false);
    expect(canReschedule({ status: "published", body: reel })).toBe(false);
  });
});

describe("the facts re-check before the container", () => {
  const rows = fixtureRows();
  const spec = fixtureSpec(rows);
  const o = { now: THU_MORNING, parkNames: PARK_NAMES };
  // The best-ranked event with a printed time.
  const item = [...spec.items]
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    .find((i) => /\d/.test(i.when ?? ""))!;
  const withRow = (
    change: (r: (typeof rows)[number]) => (typeof rows)[number],
  ) => rows.map((r) => (r.slug === item.slug ? change(r) : r));

  it("holds for the events as drafted", () => {
    expect(reelFactsProblem(spec, rows, o)).toBeNull();
  });

  it("fails on a changed time", () => {
    const moved = withRow((r) => ({
      ...r,
      data: {
        ...r.data,
        dates: r.data.dates.map((d) => ({ ...d, start: "06:05" })),
      },
    }));
    expect(reelFactsProblem(spec, moved, o)).toMatch(/events changed/);
  });

  it("fails on a changed place", () => {
    const moved = withRow((r) => ({
      ...r,
      data: {
        ...r.data,
        venue: { ...r.data.venue, name: "Somewhere Else Entirely" },
      },
    }));
    expect(reelFactsProblem(spec, moved, o)).toMatch(/events changed/);
  });

  it("fails on a canceled event", () => {
    const canceled = withRow((r) => ({ ...r, status: "canceled" }));
    expect(reelFactsProblem(spec, canceled, o)).toMatch(/events changed/);
    const gone = rows.filter((r) => r.slug !== item.slug);
    expect(reelFactsProblem(spec, gone, o)).toMatch(/no stored event/);
  });

  it("fails once the weekend has started, and on a spec that was edited", () => {
    expect(
      reelFactsProblem(spec, rows, {
        ...o,
        now: new Date("2026-12-05T18:00:00Z"),
      }),
    ).toMatch(/started/);
    expect(
      reelFactsProblem({ ...spec, caption: `${spec.caption}!` }, rows, o),
    ).toMatch(/caption/);
    expect(reelFactsProblem({ nope: true }, rows, o)).toMatch(/doesn't parse/);
  });
});
