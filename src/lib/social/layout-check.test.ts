import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fixtureCarousel } from "@/lib/reels/__fixtures__/pairing-week";
import { composeBendNews } from "./bend-news";
import type { NewsItem } from "./bend-news-types";
import {
  type LayoutMetrics,
  layoutProblems,
  measureLayout,
  postLayoutProblems,
  ruleFor,
} from "./layout-check";
import { LayoutError, renderPost, slideLayout } from "./render";

const FIX = join(__dirname, "__fixtures__/layout");
const fixture = (name: string) => readFile(join(FIX, `${name}.jpg`));

/** A paper card 100 x 100 with ink on the given rows. */
function card(inked: number[]) {
  const width = 100;
  const height = 100;
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 3;
      const ink = inked.includes(y) && x % 3 === 0;
      data.set(ink ? [43, 42, 51] : [255, 253, 247], o);
    }
  return { data, width, height, channels: 3 };
}
const BOX = [0, 0, 100, 100] as const;
const rows = (a: number, b: number) =>
  Array.from({ length: b - a }, (_, i) => a + i);

describe("measureLayout", () => {
  it("finds the empty bands and where the ink's middle sits", () => {
    const m = measureLayout(card([...rows(10, 30), ...rows(60, 70)]), BOX);
    expect(m.top).toBeCloseTo(0.1);
    expect(m.bottom).toBeCloseTo(0.3);
    expect(m.gap).toBeCloseTo(0.3);
    expect(m.offset).toBeCloseTo(-0.1);
    expect(m.blank).toBe(false);
  });

  it("ignores a few stray specks, and knows a blank card", () => {
    const img = card([]);
    img.data.set([0, 0, 0], (50 * 100 + 10) * 3);
    expect(measureLayout(img, BOX).blank).toBe(true);
  });
});

describe("layoutProblems", () => {
  const m = (over: Partial<LayoutMetrics>): LayoutMetrics => ({
    top: 0.05,
    bottom: 0.05,
    gap: 0.05,
    offset: 0,
    blank: false,
    ...over,
  });
  it("holds a news slide to the fill rule and others to the loose one", () => {
    expect(ruleFor("newsdetail")).toBe("fill");
    expect(ruleFor("cta")).toBe("loose");
    expect(layoutProblems(m({ bottom: 0.3 }), "fill")).toEqual([
      "30% empty at the bottom",
    ]);
    expect(layoutProblems(m({ bottom: 0.3 }), "loose")).toEqual([]);
    expect(layoutProblems(m({ top: 0.24, bottom: 0.24 }), "fill")).toEqual([
      "48% empty above and below the words",
    ]);
    expect(layoutProblems(m({ offset: 0.15 }), "fill")[0]).toMatch(/low/);
    expect(layoutProblems(m({ blank: true }), "loose")).toEqual([
      "nothing is drawn on the card",
    ]);
  });

  it("flags slides of one kind that sit differently in a post", () => {
    const p = postLayoutProblems([
      { t: "newsteaser", m: m({}) },
      { t: "newsdetail", m: m({ top: 0.01 }) },
      { t: "newsdetail", m: m({ top: 0.19, bottom: 0.19 }) },
    ]);
    expect(p).toEqual([
      "Slides 2 and 3 sit differently: 1% and 19% empty at the top.",
    ]);
  });
});

/**
 * Real slides, drawn by our renderer (half size). "news-old" is the
 * Harmon Park post as it went out (post 22, Dec 14, 2026); the rest are
 * today's good slides of every kind.
 */
describe("the layout check on real slides", () => {
  const measure = async (names: string[]) =>
    Promise.all(names.map(async (n) => slideLayout(await fixture(n))));
  const news = (ms: LayoutMetrics[]) =>
    ms.map((m, i) => ({
      t:
        i === 0
          ? "newsteaser"
          : i === ms.length - 1
            ? "newsclose"
            : "newsdetail",
      m,
    }));

  it("fails the Harmon Park post as it went out: slides 1, 2 and 3", async () => {
    const p = postLayoutProblems(
      news(await measure([1, 2, 3, 4].map((i) => `news-old-${i}`))),
    );
    expect(p.join(" ")).toMatch(/^Slide 1: a 2\d% empty hole between blocks/);
    expect(p.join(" ")).toMatch(/Slide 2: 4\d% empty at the bottom/);
    expect(p.join(" ")).toMatch(/Slides 2 and 3 sit differently/);
    expect(p.join(" ")).not.toMatch(/Slide 4/);
  });

  it("passes the same post in the new layout", async () => {
    expect(
      postLayoutProblems(
        news(await measure([1, 2, 3, 4].map((i) => `news-new-${i}`))),
      ),
    ).toEqual([]);
    const [sparse] = await measure(["news-sparse-2"]);
    expect(layoutProblems(sparse, "fill")).toEqual([]);
  });

  it("passes today's good slides of every other kind", async () => {
    const names = [
      "events-1",
      "events-6",
      "teaser-1",
      "teaser-4",
      "at-home-1",
      "at-home-6",
      "unpack-2",
      "story-1",
      "mashup-2",
      "mashup-6",
    ];
    const ms = await measure(names);
    ms.forEach((m, i) =>
      expect(layoutProblems(m, "loose"), names[i]).toEqual([]),
    );
  });
});

/** The Harmon Park story, as it was handed in (Dec 14, 2026). */
const HARMON: NewsItem = {
  topic: "park_project",
  town: "Bend",
  headline: "Harmon Park is getting a new play boat",
  what: "A new boat-themed play piece is planned.",
  details: [
    {
      title: "What's happening",
      points: [
        "A new boat-themed play piece is planned for the park",
        "Concepts should go up on the project page by the end of 2026",
        "The build is tentatively set for summer 2027",
      ],
    },
    {
      title: "How to weigh in",
      points: [
        "Sign up for project emails on the BPRD project page",
        "Rank your favorite in a survey once the concepts are up",
      ],
    },
  ],
  when: { kind: "as_of" },
  whenLabel: "",
  source: {
    name: "Bend Park & Recreation District",
    url: "https://www.bendparksandrec.org/x/",
    quotes: [],
  },
  isNew: false,
};

// Real rendering: GitHub's runners are several times slower than a Mac.
describe("renderPost runs the layout check", { timeout: 90_000 }, () => {
  it("draws the Harmon Park post, and a one-point story, without a hollow", async () => {
    const spec = composeBendNews(HARMON, { slotDate: "2026-12-14" });
    await expect(renderPost(spec)).resolves.toHaveLength(4);
    const sparse = composeBendNews(
      {
        ...HARMON,
        headline: "Pool closes",
        details: [{ title: "Know", points: ["Closed all week"] }],
        when: { kind: "on", from: "2026-12-16" },
        whenLabel: "Wed, Dec 16",
      },
      { slotDate: "2026-12-14" },
    );
    await expect(renderPost(sparse)).resolves.toHaveLength(3);
  });

  it("draws the park pairings carousel", async () => {
    const { spec } = fixtureCarousel();
    await expect(renderPost(spec)).resolves.toHaveLength(spec.slides.length);
  });

  it("holds a slide set too small for its card (a LayoutError)", async () => {
    const spec = composeBendNews(
      {
        ...HARMON,
        details: [{ title: "Know", points: ["Closed all week"] }],
      },
      { slotDate: "2026-12-14" },
    );
    // The type an old spec stored, and no doodle: a hollow card.
    spec.slides = spec.slides.map((s) =>
      s.t === "newsdetail"
        ? { ...s, titleSize: 60, body: 43, icon: undefined }
        : s,
    );
    const got = await renderPost(spec).catch((e) => e);
    expect(got).toBeInstanceOf(LayoutError);
    expect((got as LayoutError).problems.join(" ")).toMatch(/Slide 2: /);
  });
});
