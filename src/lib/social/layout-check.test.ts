import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { DETAIL, isStatement } from "@/components/social/news-fit";

const alerts = vi.hoisted(() => [] as { key: string }[]);
vi.mock("@/lib/alerts", () => ({
  alertLater: (a: { key: string }) => alerts.push(a),
}));
import { fixtureCarousel } from "@/lib/reels/__fixtures__/pairing-week";
import { CASES, HEADLINES } from "./__fixtures__/news-cases";
import { composeBendNews } from "./bend-news";
import {
  type LayoutMetrics,
  LIMITS,
  layoutErrors,
  layoutProblems,
  measureLayout,
  postLayoutProblems,
  ruleFor,
} from "./layout-check";
import type { SlideSpec } from "./model";
import { drawNews } from "./news-draw";
import { renderChecked, slideLayout } from "./render";

const FIX = join(__dirname, "__fixtures__/layout");
const fixture = (name: string) => readFile(join(FIX, `${name}.jpg`));

/** A paper card 100 x 100 with ink on the given rows. */
function card(inked: number[]) {
  const width = 100;
  const height = 100;
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const ink = inked.includes(y) && x % 3 === 0;
      data.set(ink ? [43, 42, 51] : [255, 253, 247], (y * width + x) * 3);
    }
  return { data, width, height, channels: 3 };
}
const box = [0, 0, 100, 100] as const;
const rows = (a: number, b: number) =>
  Array.from({ length: b - a }, (_, i) => a + i);

describe("measureLayout", () => {
  it("finds the empty bands, where the ink's middle sits and how much there is", () => {
    const m = measureLayout(card([...rows(10, 30), ...rows(60, 70)]), { box });
    expect(m.top).toBeCloseTo(0.1);
    expect(m.bottom).toBeCloseTo(0.3);
    expect(m.gap).toBeCloseTo(0.3);
    expect(m.offset).toBeCloseTo(-0.1);
    expect(m.coverage).toBeGreaterThan(0.09);
    expect(m.blank).toBe(false);
  });

  it("leaves decorations out, and sees ink in a margin that should be clear", () => {
    const img = card([...rows(10, 40), ...rows(80, 95)]);
    // The low block is a doodle in the corner: the words end at row 40.
    const m = measureLayout(img, { box, ignore: [[0, 75, 100, 100]] });
    expect(m.bottom).toBeCloseTo(0.6);
    expect(m.overflow).toBe(false);
    const spill = measureLayout(img, {
      box: [0, 0, 100, 70],
      clear: [[0, 78, 100, 100]],
    });
    expect(spill.overflow).toBe(true);
  });

  it("ignores a few stray specks, and knows a blank card", () => {
    const img = card([]);
    img.data.set([0, 0, 0], (50 * 100 + 10) * 3);
    expect(measureLayout(img, { box }).blank).toBe(true);
  });
});

describe("layoutProblems", () => {
  const m = (over: Partial<LayoutMetrics>): LayoutMetrics => ({
    top: 0.05,
    bottom: 0.05,
    gap: 0.05,
    offset: 0,
    coverage: 0.12,
    overflow: false,
    blank: false,
    ...over,
  });
  const kinds = (x: LayoutMetrics, rule: "fill" | "loose") =>
    layoutProblems(x, rule).map((p) => p.kind);

  it("holds a news slide to the fill rule and others to the loose one", () => {
    expect(ruleFor("newsdetail")).toBe("fill");
    expect(ruleFor("cta")).toBe("loose");
    expect(layoutProblems(m({ bottom: 0.3 }), "fill")).toEqual([
      { kind: "hollow", text: "30% empty at the bottom" },
    ]);
    expect(kinds(m({ bottom: 0.3 }), "loose")).toEqual([]);
    expect(kinds(m({ top: 0.24, bottom: 0.24 }), "fill")).toEqual(["hollow"]);
    expect(kinds(m({ offset: 0.15 }), "fill")).toEqual(["offcenter"]);
    expect(kinds(m({ coverage: 0.03 }), "fill")).toEqual(["thin"]);
    // Words off the card never read as a perfect fill.
    expect(kinds(m({ top: 0, bottom: 0, overflow: true }), "loose")).toEqual([
      "overflow",
    ]);
    expect(kinds(m({ blank: true }), "loose")).toEqual(["blank"]);
  });

  it("wants one post's detail slides to start at one height", () => {
    // Headings pinned to the top: a sparer slide only ends higher.
    expect(
      postLayoutProblems([
        { t: "newsdetail", m: m({ top: 0.01, bottom: 0.02 }) },
        { t: "newsdetail", m: m({ top: 0.02, bottom: 0.2, offset: -0.09 }) },
      ]),
    ).toEqual([]);
    const p = postLayoutProblems([
      { t: "newsteaser", m: m({}) },
      { t: "newsdetail", m: m({ top: 0.01, bottom: 0.2, offset: -0.1 }) },
      { t: "newsdetail", m: m({ top: 0.19, bottom: 0.19 }) },
    ]);
    expect(p.map((x) => x.kind)).toEqual(["uneven"]);
    expect(p[0].text).toMatch(/slides 2 and 3 start at different heights/);
  });

  it("tells the writer which slide and what to change", () => {
    const slides = [
      { t: "newsteaser" },
      {
        t: "newsdetail",
        sections: [{ title: "What's happening", points: [] }],
      },
    ];
    expect(
      layoutErrors(slides, [
        { slide: 2, kind: "hollow", text: "45% empty at the bottom" },
      ]),
    ).toEqual([
      `Slide 2 ("What's happening"): 45% empty at the bottom. Add a point, or say more in each (who it's for, when, what to do).`,
    ]);
    expect(
      layoutErrors(slides, [
        { slide: 1, kind: "overflow", text: "words run off the card's box" },
      ])[0],
    ).toMatch(/^Slide 1 \(the headline\): .*Say the headline shorter\.$/);
  });
});

/**
 * Real slides, drawn by our renderer (half size). "news-old" is the
 * Harmon Park post as it went out (post 22, Dec 14, 2026); "news-new" is
 * the same story drawn now; the rest are today's slides of other kinds.
 */
describe("the layout check on real slides", () => {
  const harmon = composeBendNews(CASES.p22, { slotDate: "2026-12-14" });
  const measure = (names: string[], slides?: SlideSpec[]) =>
    Promise.all(
      names.map(async (n, i) => slideLayout(await fixture(n), slides?.[i])),
    );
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
    expect(p.map((x) => [x.slide, x.kind])).toEqual([
      [1, "hollow"],
      [2, "hollow"],
      [2, "offcenter"],
      [2, "uneven"],
    ]);
    expect(p[3].text).toMatch(/slides 2 and 3/);
  });

  it("passes the same post as drawn now, and a one-point statement", async () => {
    const ms = await measure(
      [1, 2, 3, 4].map((i) => `news-new-${i}`),
      harmon.slides,
    );
    expect(postLayoutProblems(news(ms))).toEqual([]);
    const short = composeBendNews(CASES.one_short, { slotDate: "2026-12-14" });
    const [statement] = await measure(["news-statement-2"], [short.slides[1]]);
    expect(layoutProblems(statement, "fill")).toEqual([]);
  });

  const OTHERS = [
    "events-1",
    "events-6",
    "teaser-1",
    "teaser-4",
    "at-home-1",
    "at-home-6",
    "unpack-2",
    "mashup-2",
    "mashup-6",
  ];

  it("keeps its limits clear of the good slides, with room to spare", async () => {
    const worst = (ms: LayoutMetrics[]) => ({
      band: Math.max(...ms.map((m) => Math.max(m.top, m.bottom, m.gap))),
      edges: Math.max(...ms.map((m) => m.top + m.bottom)),
      offset: Math.max(...ms.map((m) => Math.abs(m.offset))),
      coverage: Math.min(...ms.map((m) => m.coverage)),
    });
    const short = composeBendNews(CASES.one_short, { slotDate: "2026-12-14" });
    const news = worst([
      ...(await measure(
        [1, 2, 3].map((i) => `news-new-${i}`),
        harmon.slides,
      )),
      ...(await measure(["news-statement-2"], [short.slides[1]])),
    ]);
    const others = worst(await measure(OTHERS));
    for (const [w, rule] of [
      [news, "fill"],
      [others, "loose"],
    ] as const) {
      expect(LIMITS.band[rule] - w.band, rule).toBeGreaterThanOrEqual(0.03);
      expect(LIMITS.edges[rule] - w.edges, rule).toBeGreaterThanOrEqual(0.05);
      expect(LIMITS.offset[rule] - w.offset, rule).toBeGreaterThanOrEqual(0.05);
      expect(w.coverage - LIMITS.coverage[rule], rule).toBeGreaterThanOrEqual(
        0.02,
      );
    }
  });

  it("passes today's slides of every other kind", async () => {
    const ms = await measure(OTHERS);
    ms.forEach((m, i) =>
      expect(layoutProblems(m, "loose"), OTHERS[i]).toEqual([]),
    );
    // The Story's photo fills its card: its margins aren't checked.
    const [story] = await measure(["story-1"], [{ t: "story" } as SlideSpec]);
    expect(layoutProblems(story, "loose")).toEqual([]);
  });
});

// Real rendering: GitHub's runners are several times slower than a Mac.
describe(
  "Bend family news draws cleanly for every split",
  { timeout: 180_000 },
  () => {
    it("passes the layout check with every realistic story", async () => {
      for (const [name, item] of Object.entries(CASES)) {
        const { spec, files, problems } = await drawNews(
          composeBendNews(item, { slotDate: "2026-12-14" }),
        );
        expect(files).toHaveLength(spec.slides.length);
        expect(problems, name).toEqual([]);
        for (const s of spec.slides) {
          if (s.t !== "newsdetail") continue;
          if (isStatement(s)) {
            // The label at least 0.55 of the point (and 84 px).
            expect(s.titleSize! / s.body!, name).toBeGreaterThanOrEqual(0.55);
            expect(s.titleSize!, name).toBeGreaterThanOrEqual(84);
            continue;
          }
          // Points never under 44 px, headings 1.35x the points at least.
          expect(s.body!, name).toBeGreaterThanOrEqual(44);
          expect(s.titleSize! / s.body!, name).toBeGreaterThanOrEqual(1.35);
        }
      }
    });

    it("splits as planned: five points at the heading, a lone point as a statement", () => {
      const details = (k: keyof typeof CASES) =>
        composeBendNews(CASES[k], { slotDate: "2026-12-14" }).slides.filter(
          (s) => s.t === "newsdetail",
        );
      expect(details("five")).toHaveLength(2);
      expect(details("s33_date")).toHaveLength(2);
      const [, lone] = details("s31_date");
      expect(lone.t === "newsdetail" && isStatement(lone)).toBe(true);
      // Four points would set under 56 px together: one slide a heading.
      expect(details("s22_date")).toHaveLength(2);
      expect(details("two_points")).toHaveLength(1);
      expect(details("one_date")).toHaveLength(1);
    });

    it("flags words that run off the card", async () => {
      const spec = composeBendNews(CASES.max, { slotDate: "2026-12-14" });
      // Type far too big for this copy (as a stale stored size could be).
      spec.slides = spec.slides.map((s) =>
        s.t === "newsdetail"
          ? { ...s, titleSize: DETAIL.title[0], body: DETAIL.body[0] }
          : s,
      );
      const { problems } = await renderChecked(spec);
      expect(problems.map((p) => [p.slide, p.kind])).toContainEqual([
        2,
        "overflow",
      ]);
    });

    it("fits every realistic teaser headline, new or not, dated or not", async () => {
      // The teaser alone, drawn as the hand-in draws it (refit when hollow).
      const failed: string[] = [];
      for (const headline of HEADLINES)
        for (const isNew of [false, true])
          for (const base of [CASES.one_date, CASES.one_nodate]) {
            const spec = composeBendNews(
              { ...base, headline, isNew },
              { slotDate: "2026-12-14" },
            );
            spec.slides = spec.slides.slice(0, 1);
            const { problems } = await drawNews(spec);
            if (problems.length)
              failed.push(`${headline} (new ${isNew}, ${base.whenLabel})`);
          }
      expect(failed).toEqual([]);
    });

    it("never loses a post to the check itself breaking", async () => {
      const spec = composeBendNews(CASES.p22, { slotDate: "2026-12-14" });
      const got = await renderChecked(spec, [], async () => {
        throw new Error("sharp fell over");
      });
      expect(got.files).toHaveLength(spec.slides.length);
      expect(got.problems).toEqual([]);
      expect(got.checkError).toMatch(/couldn't run \(sharp fell over\)/);
      // James hears the check is down.
      expect(alerts.map((a) => a.key)).toContain("social:layout:broken");
    });

    it("keeps one post's detail slides within a step of each other", () => {
      for (const [name, item] of Object.entries(CASES)) {
        const d = composeBendNews(item, {
          slotDate: "2026-12-14",
        }).slides.flatMap((s) => (s.t === "newsdetail" ? [s] : []));
        for (let i = 1; i < d.length; i++) {
          const [a, b] = [d[i - 1], d[i]];
          if (isStatement(a) || isStatement(b)) {
            // A statement's point at most 1.2x the heading (or point) beside it.
            const [st, other] = isStatement(a) ? [a, b] : [b, a];
            const near = isStatement(other) ? other.body! : other.titleSize!;
            expect(st.body!, name).toBeLessThanOrEqual(Math.round(near * 1.2));
            continue;
          }
          const step = (x: typeof a) =>
            (DETAIL.body as readonly number[]).indexOf(x.body!);
          expect(Math.abs(step(a) - step(b)), name).toBeLessThanOrEqual(1);
        }
      }
    });

    it("refits a teaser drawn too small: up the ladder until it passes", async () => {
      const spec = composeBendNews(
        { ...CASES.one_nodate, headline: "Big Sky Park gets new swings" },
        { slotDate: "2026-12-14" },
      );
      spec.slides = spec.slides.slice(0, 1);
      if (spec.slides[0].t === "newsteaser") spec.slides[0].size = 88;
      const got = await drawNews(spec);
      const size =
        got.spec.slides[0].t === "newsteaser" && got.spec.slides[0].size;
      expect(size).toBeGreaterThan(88);
      expect(got.problems).toEqual([]);
    });

    it("stops the refit at the first size that runs off the card", async () => {
      const spec = composeBendNews(
        { ...CASES.one_short, headline: "Pool closes" },
        { slotDate: "2026-12-14" },
      );
      spec.slides = spec.slides.slice(0, 1);
      if (spec.slides[0].t === "newsteaser") spec.slides[0].size = 88;
      const tried: number[] = [];
      const got = await drawNews(spec, {
        measure: async (slides) => {
          const size = slides[0].t === "newsteaser" ? slides[0].size! : 0;
          tried.push(size);
          return size >= 112
            ? [{ slide: 1, kind: "overflow", text: "off" }]
            : [{ slide: 1, kind: "hollow", text: "hollow" }];
        },
      });
      // 96 and 104 still hollow, 112 runs off: it stops there, as drawn.
      expect(tried).toEqual([96, 104, 112]);
      expect(
        got.spec.slides[0].t === "newsteaser" && got.spec.slides[0].size,
      ).toBe(88);
      expect(got.problems.map((p) => p.kind)).toContain("hollow");
    });

    it("draws the park pairings carousel cleanly", async () => {
      const { spec } = fixtureCarousel();
      const { problems } = await renderChecked(spec);
      expect(problems).toEqual([]);
    });
  },
);
