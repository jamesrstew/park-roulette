import { describe, expect, it } from "vitest";
import type { AudioTrack } from "@/lib/social/graph";
import { canReplace, canReschedule } from "./autopost";
import { trackProblem } from "./music";
import {
  reelAction,
  reelChip,
  reelDetails,
  type ReelPostView,
  reelWeekOf,
  slotDateOf,
} from "./post-status";

/** Thursday, December 10, 2026: the reel's slot. */
const THU = "2026-12-10";
const at = (iso: string) => new Date(iso);
const reelBody = { reelId: "2026-12-07-list", video: "v", cover: "c" };
const view = (o: Partial<ReelPostView> = {}): ReelPostView => ({
  id: 1,
  status: "queued",
  reason: null,
  publishAt: at("2026-12-11T03:45:00Z"),
  slotDate: THU,
  body: reelBody,
  report: { errors: [], warnings: [] },
  ...o,
});
const NOON = at("2026-12-10T20:00:00Z");
const chip = (post: ReelPostView | null, mode = "live" as const, now = NOON) =>
  reelChip({ reelStatus: "ready", post, mode, slotDate: THU, now });

describe("the reel chip", () => {
  it("says when a queued reel goes, by mode", () => {
    expect(chip(view()).label).toBe("Posts Thu, Dec 10, 7:45 pm");
    expect(
      reelChip({
        reelStatus: "ready",
        post: view(),
        mode: "stage",
        slotDate: THU,
        now: NOON,
      }).label,
    ).toBe("Practice run Thu, Dec 10");
    expect(
      reelChip({
        reelStatus: "ready",
        post: view(),
        mode: "off",
        slotDate: THU,
        now: NOON,
      }).label,
    ).toBe("Won't post (reels off)");
  });

  it("keeps calm colors, red only for a failure or changed events", () => {
    const blue = "#2f78d4";
    const red = "#e5432f";
    expect(chip(view({ status: "staged" }))).toEqual({
      label: "Practice worked",
      color: blue,
    });
    expect(
      chip(
        view({
          status: "skipped",
          body: { skip: true, week: "2026-12-07" },
          report: { why: "thin" },
        }),
      ).label,
    ).toBe("Quiet week, no reel");
    expect(
      chip(view({ status: "skipped", report: { why: "facts" } })).color,
    ).toBe(red);
    expect(
      chip(view({ status: "skipped", report: { why: "late" } })).color,
    ).not.toBe(red);
    expect(chip(view({ status: "failed" })).color).toBe(red);
    expect(
      chip(view({ status: "failed", report: { unconfirmed: true } })).label,
    ).toBe("Check Instagram");
    expect(chip(view({ status: "published" })).label).toBe("Posted");
    expect(chip(view({ status: "creating" })).label).toBe("Going up now");
  });

  it("is calm with no post until Thursday 6 pm, then asks for a look", () => {
    expect(chip(null).color).toBe("#2f78d4");
    expect(chip(null, "live", at("2026-12-11T02:01:00Z")).color).toBe(
      "#f58a2c",
    );
  });
});

describe("the pairing reel's chip", () => {
  /** Wednesday, December 16, 2026: the pairing reel's slot. */
  const WED = "2026-12-16";
  const pairing = (o: Partial<ReelPostView> = {}) =>
    view({
      slotDate: WED,
      publishAt: at("2026-12-17T03:45:00Z"),
      body: { reelId: "2026-12-14-pairing", video: "v", cover: "c" },
      ...o,
    });
  const pchip = (post: ReelPostView | null, now = at("2026-12-16T20:00:00Z")) =>
    reelChip({
      reelStatus: "ready",
      post,
      mode: "live",
      slotDate: WED,
      now,
      kind: "pairing",
    });

  it("goes Wednesday, on the week's Wednesday", () => {
    expect(slotDateOf("2026-12-14", "pairing")).toBe(WED);
    expect(slotDateOf("2026-12-14")).toBe("2026-12-17");
    expect(pchip(pairing()).label).toBe("Posts Wed, Dec 16, 7:45 pm");
    // No post yet: calm until Wednesday 6 pm.
    expect(pchip(null).color).toBe("#2f78d4");
    expect(pchip(null, at("2026-12-17T02:01:00Z")).color).toBe("#f58a2c");
  });

  it("says when the carousel went in its place, and when its pairs changed", () => {
    expect(
      pchip(pairing({ status: "skipped", report: { why: "carousel" } })),
    ).toEqual({ label: "The carousel went instead", color: "#2f78d4" });
    expect(
      pchip(pairing({ status: "skipped", report: { why: "facts" } })),
    ).toEqual({ label: "Skipped: the pairs changed", color: "#e5432f" });
  });

  it("is never offered Try again: its carousel goes in its place", () => {
    for (const status of ["failed", "skipped", "dry_run"])
      expect(
        reelAction(pairing({ status }), at("2026-12-17T03:30:00Z"), "pairing"),
      ).toEqual({ kind: "next-week" });
    // Queued: still "Don't post this one".
    expect(
      reelAction(pairing(), at("2026-12-17T03:00:00Z"), "pairing"),
    ).toEqual({ kind: "stop" });
  });

  it("a list reel's Try again lasts until 30 minutes before the publisher's last run (10:15 pm in summer)", () => {
    const failed = view({
      status: "failed",
      slotDate: "2027-06-10",
      publishAt: at("2027-06-11T02:45:00Z"),
    });
    expect(reelAction(failed, at("2027-06-11T05:14:00Z"))).toEqual({
      kind: "retry",
    });
    expect(reelAction(failed, at("2027-06-11T05:16:00Z"))).toEqual({
      kind: "next-week",
    });
  });
});

describe("what James can do from his phone", () => {
  const evening = at("2026-12-11T04:00:00Z"); // 8 pm Thursday
  it("stops a queued one, and says when it's too late", () => {
    expect(reelAction(view(), evening).kind).toBe("stop");
    expect(reelAction(view({ status: "publishing" }), evening).kind).toBe(
      "too-late",
    );
  });

  it("tries again before 9:45 pm, only what surely never went out", () => {
    expect(reelAction(view({ status: "failed" }), evening).kind).toBe("retry");
    expect(
      reelAction(view({ status: "failed" }), at("2026-12-11T05:46:00Z")).kind,
    ).toBe("next-week");
    expect(
      reelAction(
        view({ status: "failed", report: { unconfirmed: true } }),
        evening,
      ).kind,
    ).toBe("check-instagram");
    expect(
      reelAction(view({ status: "skipped", report: { why: "james" } }), evening)
        .kind,
    ).toBe("none");
  });

  it("shows the song, and every container in the details", () => {
    expect(
      reelDetails(
        view({
          report: {
            audio: { id: "1", title: "Happy Time", artist: "Giulio Cercato" },
            previous: ["C1", "C2"],
          },
        }),
      ),
    ).toEqual({
      song: "Song: Happy Time (Giulio Cercato)",
      containers: ["C1", "C2"],
    });
  });

  it("calls this week's reel this week's through Sunday", () => {
    expect(reelWeekOf(at("2026-12-10T20:00:00Z"))).toBe("2026-12-07");
    expect(reelWeekOf(at("2026-12-13T20:00:00Z"))).toBe("2026-12-07");
    expect(reelWeekOf(at("2026-12-14T20:00:00Z"))).toBe("2026-12-14");
  });
});

describe("never resending a publish that may be up", () => {
  it("refuses an unconfirmed failure, even with --at now", () => {
    const unsure = {
      status: "failed",
      body: reelBody,
      report: { unconfirmed: true },
    };
    expect(canReschedule(unsure)).toBe(false);
    expect(canReplace(unsure, { now: true })).toBe(false);
    expect(canReschedule({ ...unsure, report: {} })).toBe(true);
  });
});

describe("the music words", () => {
  const t = (title: string): AudioTrack => ({
    audioId: "1",
    title,
    artist: "Someone",
    durationMs: 120_000,
    adsEligible: null,
    audioType: "music",
  });
  const o = { reelSeconds: 35, day: "2027-01-07", recent: new Set<string>() };
  it("matches whole words only", () => {
    for (const ok of ["Feathers", "Saddle Up", "Darkroom Dance", "Epicurean"])
      expect(trackProblem(t(ok), o)).toBeNull();
    for (const no of ["Song (feat. Ari)", "Sad Song", "Club Remix", "Vocals"])
      expect(trackProblem(t(no), o)).not.toBeNull();
  });
});
