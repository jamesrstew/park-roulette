/**
 * Visual QA for drawn slides: where the ink sits in the card's content
 * box, read from the rendered pixels, so a slide with a big hollow (three
 * points crammed at the top of a half-empty card, a teaser with a hole in
 * its middle) is caught before it posts (James, 2026-12-15, the Harmon
 * Park boat post). Pure: it works on raw pixels (render.tsx decodes each
 * PNG and hands over the slide's content box).
 *
 * Every measure is a share of the content box's height. A row counts as
 * inked when a few of its pixels differ clearly from the card's paper.
 */

/** The card's paper (Slides.tsx CARD, #fffdf7). */
const CARD = [255, 253, 247] as const;
/** Summed channel difference from the paper that counts as ink. */
const TOLERANCE = 60;
/** Inked pixels a row needs (every 2nd column): JPEG specks don't count. */
const ROW_INK = 3;

export type Raw = {
  data: Uint8Array;
  width: number;
  height: number;
  channels: number;
};

/** The content box, in pixels: [left, top, right, bottom). */
export type Box = readonly [number, number, number, number];

export type LayoutMetrics = {
  /** Empty above the first ink, and below the last. */
  top: number;
  bottom: number;
  /** The biggest empty hole between two inked rows. */
  gap: number;
  /** The ink's middle (its extent's center) from the box's middle; + is low. */
  offset: number;
  /** No ink at all. */
  blank: boolean;
};

/** Where the ink sits in the box. */
export function measureLayout(img: Raw, [x0, y0, x1, y1]: Box): LayoutMetrics {
  const { data, width, channels } = img;
  const h = y1 - y0;
  let first = -1;
  let last = -1;
  let gap = 0;
  for (let y = y0; y < y1; y++) {
    let n = 0;
    for (let x = x0; x < x1 && n < ROW_INK; x += 2) {
      const o = (y * width + x) * channels;
      if (
        Math.abs(data[o] - CARD[0]) +
          Math.abs(data[o + 1] - CARD[1]) +
          Math.abs(data[o + 2] - CARD[2]) >
        TOLERANCE
      )
        n++;
    }
    if (n < ROW_INK) continue;
    const row = y - y0;
    if (first < 0) first = row;
    else gap = Math.max(gap, row - last - 1);
    last = row;
  }
  if (first < 0) return { top: 1, bottom: 1, gap: 0, offset: 0, blank: true };
  return {
    top: first / h,
    bottom: (h - 1 - last) / h,
    gap: gap / h,
    offset: ((first + last) / 2 - (h - 1) / 2) / h,
    blank: false,
  };
}

/**
 * How a slide may sit. "fill": its type grows to fill the card and it
 * sits balanced (Bend family news's teaser and detail slides). "loose":
 * every other slide, where only a gross hole or lopsided card counts
 * (a close or a cover is built with air around it).
 */
export type LayoutRule = "fill" | "loose";

/**
 * Calibrated on real renders (2026-12-15): the old Harmon Park slides
 * fail (teaser hole 26%, detail 45% empty at the bottom, the next detail
 * slide 19% lower than it); every sample of every other kind passes with
 * room (biggest band 22%, top and bottom together 38%, 8% off center).
 */
export const LIMITS = {
  /** One empty band (top, bottom or a hole between blocks). */
  band: { fill: 0.25, loose: 0.32 },
  /** The top and bottom bands together. */
  edges: { fill: 0.45, loose: 0.55 },
  /** The ink's middle off the box's middle. */
  offset: { fill: 0.1, loose: 0.2 },
  /** Slides of one kind in one post: their tops this far apart. */
  set: 0.1,
} as const;

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** What's wrong with where one slide's ink sits, in words; empty when fine. */
export function layoutProblems(m: LayoutMetrics, rule: LayoutRule): string[] {
  if (m.blank) return ["nothing is drawn on the card"];
  const out: string[] = [];
  const band = LIMITS.band[rule];
  if (m.top > band) out.push(`${pct(m.top)} empty at the top`);
  if (m.bottom > band) out.push(`${pct(m.bottom)} empty at the bottom`);
  if (m.gap > band) out.push(`a ${pct(m.gap)} empty hole between blocks`);
  if (!out.length && m.top + m.bottom > LIMITS.edges[rule])
    out.push(`${pct(m.top + m.bottom)} empty above and below the words`);
  if (Math.abs(m.offset) > LIMITS.offset[rule])
    out.push(
      `the words sit ${m.offset > 0 ? "low" : "high"} (${pct(Math.abs(m.offset))} off center)`,
    );
  return out;
}

/** Which rule a slide type follows. */
export const ruleFor = (t: string): LayoutRule =>
  t === "newsteaser" || t === "newsdetail" ? "fill" : "loose";

/**
 * A post's slides, measured: each slide's problems ("Slide 2: 45% empty
 * at the bottom"), and slides of one "fill" kind that sit differently
 * from each other (one at the top, the next floating mid-card).
 */
export function postLayoutProblems(
  slides: readonly { t: string; m: LayoutMetrics }[],
): string[] {
  const out: string[] = [];
  slides.forEach(({ t, m }, i) => {
    const p = layoutProblems(m, ruleFor(t));
    if (p.length) out.push(`Slide ${i + 1}: ${p.join(", ")}.`);
  });
  const kinds = new Set(slides.map((s) => s.t));
  for (const t of kinds) {
    if (ruleFor(t) !== "fill") continue;
    const same = slides
      .map((s, i) => ({ ...s, n: i + 1 }))
      .filter((s) => s.t === t && !s.m.blank);
    if (same.length < 2) continue;
    const hi = same.reduce((a, b) => (b.m.top > a.m.top ? b : a));
    const lo = same.reduce((a, b) => (b.m.top < a.m.top ? b : a));
    if (hi.m.top - lo.m.top > LIMITS.set)
      out.push(
        `Slides ${lo.n} and ${hi.n} sit differently: ${pct(lo.m.top)} and ${pct(hi.m.top)} empty at the top.`,
      );
  }
  return out;
}
