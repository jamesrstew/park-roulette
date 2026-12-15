/**
 * Visual QA for drawn slides: where the words sit in the card's content
 * box, read from the rendered pixels, so a slide with a big hollow (three
 * points crammed at the top of a half-empty card, a teaser with a hole in
 * its middle) or words running off the card is caught before it posts
 * (James, 2026-12-15, the Harmon Park boat post). Pure: it works on raw
 * pixels (render.tsx decodes each PNG and hands over the slide's boxes).
 *
 * Every band is a share of the content box's height. A row counts as
 * inked when a few of its pixels differ clearly from the card's paper.
 * Decorations (the tape, a slide's doodle, the footer) aren't words:
 * they sit outside the box or in `ignore` rects, and never count.
 */

/** The card's paper (Slides.tsx CARD, #fffdf7). */
const CARD = [255, 253, 247] as const;
/** Summed channel difference from the paper that counts as ink. */
const TOLERANCE = 60;
/** Inked pixels a row needs (every 2nd column): JPEG specks don't count. */
const ROW_INK = 3;
/** Inked pixels (every 2nd each way) that make a margin overflowed. */
const SPILL_INK = 6;

export type Raw = {
  data: Uint8Array;
  width: number;
  height: number;
  channels: number;
};

/** A rect in pixels: [left, top, right, bottom). */
export type Box = readonly [number, number, number, number];

export type LayoutMetrics = {
  /** Empty above the first ink, and below the last. */
  top: number;
  bottom: number;
  /** The biggest empty hole between two inked rows. */
  gap: number;
  /** The ink's middle (its extent's center) from the box's middle; + is low. */
  offset: number;
  /** The share of the box's pixels that are ink (the words' weight). */
  coverage: number;
  /** Ink in a margin that should stay clear: words ran off the box. */
  overflow: boolean;
  /** No ink at all. */
  blank: boolean;
};

export type Regions = {
  /** The content box. */
  box: Box;
  /** Decorations inside it that don't count (a doodle in its corner). */
  ignore?: readonly Box[];
  /** Margins that must stay clear (between the box and the footer, the card's edge). */
  clear?: readonly Box[];
};

function inkAt({ data, width, channels }: Raw, x: number, y: number) {
  const o = (y * width + x) * channels;
  return (
    Math.abs(data[o] - CARD[0]) +
      Math.abs(data[o + 1] - CARD[1]) +
      Math.abs(data[o + 2] - CARD[2]) >
    TOLERANCE
  );
}

const inside = (r: readonly Box[], x: number, y: number) =>
  r.some(([l, t, rr, b]) => x >= l && x < rr && y >= t && y < b);

/** Where the ink sits in the box. */
export function measureLayout(
  img: Raw,
  { box, ignore = [], clear = [] }: Regions,
): LayoutMetrics {
  const [x0, y0, x1, y1] = box;
  const h = y1 - y0;
  let first = -1;
  let last = -1;
  let gap = 0;
  let inked = 0;
  let seen = 0;
  for (let y = y0; y < y1; y++) {
    let n = 0;
    for (let x = x0; x < x1; x += 2) {
      if (ignore.length && inside(ignore, x, y)) continue;
      seen++;
      if (inkAt(img, x, y)) n++;
    }
    inked += n;
    if (n < ROW_INK) continue;
    const row = y - y0;
    if (first < 0) first = row;
    else gap = Math.max(gap, row - last - 1);
    last = row;
  }
  let overflow = false;
  for (const [l, t, r, b] of clear) {
    let n = 0;
    for (let y = Math.max(0, t); y < Math.min(img.height, b); y += 2)
      for (let x = Math.max(0, l); x < Math.min(img.width, r); x += 2)
        if (inkAt(img, x, y)) n++;
    if (n >= SPILL_INK) overflow = true;
  }
  const coverage = seen ? inked / seen : 0;
  if (first < 0)
    return {
      top: 1,
      bottom: 1,
      gap: 0,
      offset: 0,
      coverage,
      overflow,
      blank: true,
    };
  return {
    top: first / h,
    bottom: (h - 1 - last) / h,
    gap: gap / h,
    offset: ((first + last) / 2 - (h - 1) / 2) / h,
    coverage,
    overflow,
    blank: false,
  };
}

/**
 * How a slide may sit. "fill": its type grows to fill the card and it
 * sits balanced (Bend family news's teaser and detail slides). "loose":
 * every other slide, where only a gross hole, a lopsided card or words
 * off the card count (a close or a cover is built with air around it).
 */
export type LayoutRule = "fill" | "loose";

/**
 * Calibrated on real renders (2026-12-15); see layout-check.test.ts for
 * every sample and its headroom.
 */
export const LIMITS = {
  /** One empty band (top, bottom or a hole between blocks). */
  band: { fill: 0.25, loose: 0.32 },
  /** The top and bottom bands together. */
  edges: { fill: 0.45, loose: 0.55 },
  /** The ink's middle off the box's middle. */
  offset: { fill: 0.13, loose: 0.2 },
  /** The least ink: a few lines spread thin over the card don't pass. */
  coverage: { fill: 0.05, loose: 0.04 },
  /** Slides of one kind in one post: their first ink this far apart. */
  set: 0.05,
} as const;

/** What kind of thing is wrong (the advice for the writer depends on it). */
export type ProblemKind =
  "blank" | "hollow" | "thin" | "offcenter" | "overflow" | "uneven";

export type LayoutProblem = {
  /** 1-based slide number. */
  slide: number;
  kind: ProblemKind;
  text: string;
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** What's wrong with where one slide's ink sits; empty when it's fine. */
export function layoutProblems(
  m: LayoutMetrics,
  rule: LayoutRule,
): { kind: ProblemKind; text: string }[] {
  if (m.blank) return [{ kind: "blank", text: "nothing is drawn on the card" }];
  const out: { kind: ProblemKind; text: string }[] = [];
  if (m.overflow)
    out.push({ kind: "overflow", text: "words run off the card's box" });
  const band = LIMITS.band[rule];
  const hollow = (text: string) => out.push({ kind: "hollow", text });
  if (m.top > band) hollow(`${pct(m.top)} empty at the top`);
  if (m.bottom > band) hollow(`${pct(m.bottom)} empty at the bottom`);
  if (m.gap > band) hollow(`a ${pct(m.gap)} empty hole between blocks`);
  if (!out.length && m.top + m.bottom > LIMITS.edges[rule])
    hollow(`${pct(m.top + m.bottom)} empty above and below the words`);
  if (m.coverage < LIMITS.coverage[rule])
    out.push({
      kind: "thin",
      text: `too little on the card (${(m.coverage * 100).toFixed(1)}% ink)`,
    });
  if (Math.abs(m.offset) > LIMITS.offset[rule])
    out.push({
      kind: "offcenter",
      text: `the words sit ${m.offset > 0 ? "low" : "high"} (${pct(Math.abs(m.offset))} off center)`,
    });
  return out;
}

/** Which rule a slide type follows. */
export const ruleFor = (t: string): LayoutRule =>
  t === "newsteaser" || t === "newsdetail" ? "fill" : "loose";

/**
 * A post's slides, measured: each slide's problems, and "fill" slides of
 * one kind that start at different heights (one heading at the top, the
 * next mid-card). A news detail slide pins its heading to the top, so
 * every one of them starts at the same place.
 */
export function postLayoutProblems(
  slides: readonly { t: string; m: LayoutMetrics }[],
): LayoutProblem[] {
  const out: LayoutProblem[] = [];
  slides.forEach(({ t, m }, i) => {
    for (const p of layoutProblems(m, ruleFor(t)))
      out.push({ slide: i + 1, ...p });
  });
  for (const t of new Set(slides.map((s) => s.t))) {
    if (ruleFor(t) !== "fill") continue;
    const same = slides
      .map((s, i) => ({ ...s, n: i + 1 }))
      .filter((s) => s.t === t && !s.m.blank);
    if (same.length < 2) continue;
    const hi = same.reduce((a, b) => (b.m.top > a.m.top ? b : a));
    const lo = same.reduce((a, b) => (b.m.top < a.m.top ? b : a));
    if (hi.m.top - lo.m.top > LIMITS.set)
      out.push({
        slide: Math.min(lo.n, hi.n),
        kind: "uneven",
        text: `slides ${Math.min(lo.n, hi.n)} and ${Math.max(lo.n, hi.n)} start at different heights (${pct(lo.m.top)} and ${pct(hi.m.top)} down)`,
      });
  }
  return out;
}

/** Problems as one line each: "Slide 2: 45% empty at the bottom." */
export const problemLines = (ps: readonly LayoutProblem[]) =>
  ps.map((p) => `Slide ${p.slide}: ${p.text}.`);

/** What a slide is, in the writer's words ("the headline", "What opens"). */
function slideName(s: Record<string, unknown> | undefined): string {
  if (!s) return "";
  const sections = s.sections as { title: string }[] | undefined;
  if (s.t === "newsdetail" && sections?.length)
    return ` ("${sections.map((x) => x.title).join('", "')}")`;
  if (s.t === "newsteaser") return " (the headline)";
  if (s.t === "newsclose") return " (the close)";
  for (const k of ["name", "title", "words", "headline"])
    if (typeof s[k] === "string") return ` ("${s[k]}")`;
  return "";
}

/** What the writer can change about a slide with this problem. */
function advice(t: string, kind: ProblemKind): string {
  const news = t === "newsdetail";
  if (kind === "overflow")
    return news
      ? "Use fewer or shorter points."
      : t === "newsteaser"
        ? "Say the headline shorter."
        : "Say it shorter.";
  if (kind === "uneven")
    return "Make the sections closer in length (move a point, or say one a little more fully).";
  if (kind === "offcenter")
    return "Change its copy's length a little (a word or two more or less) and check again.";
  // Hollow, thin or blank: too little on the card.
  if (news)
    return "Add a point, or say more in each (who it's for, when, what to do).";
  if (t === "newsteaser")
    return "Say the headline with a few more words (it sets as big as it fits).";
  return "Say a little more on it.";
}

/**
 * The problems as hand-in errors, a line a slide, each with what to
 * change: "Slide 2 ("What's happening"): 45% empty at the bottom. Add a
 * point, or say more in each (who it's for, when, what to do)."
 */
export function layoutErrors(
  slides: readonly { t: string }[],
  problems: readonly LayoutProblem[],
): string[] {
  const by = new Map<number, LayoutProblem[]>();
  for (const p of problems) by.set(p.slide, [...(by.get(p.slide) ?? []), p]);
  return [...by].map(([n, ps]) => {
    const s = slides[n - 1] as Record<string, unknown> & { t: string };
    const what = ps.map((p) => p.text).join(", ");
    const fixes = [...new Set(ps.map((p) => advice(s?.t ?? "", p.kind)))];
    return `Slide ${n}${slideName(s)}: ${what}. ${fixes.join(" ")}`;
  });
}
