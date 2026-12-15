import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ParkSummary } from "@/lib/data";

// The real components, with actions, sound and confetti stubbed out
// (never called while rendering).
vi.mock("@/lib/client-actions", () => ({
  updateFeatures: vi.fn(),
  logVisit: vi.fn(),
}));
vi.mock("@/lib/sound", () => ({ sfx: {} }));
vi.mock("canvas-confetti", () => ({ default: vi.fn() }));

const { ReportCard } = await import("./park/ReportCard");
const { ParkSheet } = await import("./map/ParkSheet");

/** Each <li>: its text, and whether it's muted (resting for the season). */
function chips(html: string) {
  return [...html.matchAll(/<li([^>]*)>([\s\S]*?)<\/li>/g)].map((m) => ({
    text: m[2]
      .replace(/<span class="sr-only">[^<]*<\/span>/g, "")
      .replace(/<[^>]+>/g, "")
      .replace(/\s*·\s*/g, " · ")
      .replace(/\s+/g, " ")
      .trim(),
    muted: /text-ink-soft/.test(m[1]) && /opacity-50/.test(m[2]),
  }));
}

describe("ReportCard", () => {
  const card = (month: number) =>
    renderToStaticMarkup(
      createElement(ReportCard, {
        parkId: 1,
        features: ["splash_pad", "swings", "shade"],
        confidence: "confirmed",
        reports: {},
        signedIn: false,
        month,
        seasons: { splash_pad: [6, 7, 8, 9] },
        traits: [
          {
            kind: "sledding",
            label: "Sledding hill",
            off: month === 7 ? "back in December" : null,
          },
        ],
      }),
    );

  it("mutes the resting splash pad, last, with when it's back", () => {
    const c = chips(card(12));
    expect(c.map((x) => x.text)).toEqual([
      "Swings",
      "Nice and shady",
      "Sledding hill",
      "Splash pad · back in June",
    ]);
    expect(c.map((x) => x.muted)).toEqual([false, false, false, true]);
  });

  it("shows it fresh in season, and mutes the sledding hill instead", () => {
    const c = chips(card(7));
    expect(c.find((x) => x.text === "Splash pad")?.muted).toBe(false);
    expect(c.at(-1)).toEqual({
      text: "Sledding hill · back in December",
      muted: true,
    });
  });
});

describe("ParkSheet", () => {
  const park: ParkSummary = {
    id: 1,
    slug: "stryker-park-prineville",
    name: "Stryker Park",
    city: "Prineville",
    lat: 44.3,
    lng: -120.8,
    kind: "park",
    features: [
      "splash_pad",
      "swings",
      "slides",
      "shade",
      "picnic",
      "toddler_area",
      "accessible",
      "sports_courts",
    ],
    confidence: "confirmed",
    avgTenths: null,
    reviewCount: 0,
    lastVisit: null,
    visitCount: 0,
    reports: {},
    play: "playground",
    notes: null,
    status: "active",
    statusNote: null,
    approved: true,
    seasons: { splash_pad: [6, 7, 8, 9] },
  };
  const sheet = (month: number) =>
    renderToStaticMarkup(
      createElement(ParkSheet, {
        park,
        signedIn: false,
        here: null,
        onClose: () => {},
        onHeight: () => {},
        month,
      }),
    );

  it("puts +N more after the fresh chips, then the resting one", () => {
    const c = chips(sheet(12));
    expect(c.slice(-2).map((x) => x.text)).toEqual([
      "+1 more",
      "Splash pad · back in June",
    ]);
    expect(c.at(-1)?.muted).toBe(true);
    expect(c.filter((x) => x.muted)).toHaveLength(1);
  });

  it("counts the splash pad among the fresh ones in season", () => {
    const c = chips(sheet(7));
    expect(c.at(-1)?.text).toBe("+2 more");
    expect(c.some((x) => x.muted)).toBe(false);
  });
});
