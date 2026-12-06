import { CONTENT, lines, SPACE, textWidth } from "./fit";

/**
 * Will Bend family news fit? Conservative estimates for the teaser (slide
 * 1) and the detail slides (NewsSlides.tsx), in the same Gochi Hand
 * metrics as fit.ts, so each post picks the largest type that fits and
 * tests can prove the longest allowed copy never overflows the 4:5 card.
 * Pure.
 */

// --- Slide 1: the teaser --------------------------------------------------------

export const TEASER = {
  /** "Bend", the masthead's big word, and the rest of the masthead. */
  bend: 132,
  rest: 60,
  /** The double crayon rule under the masthead. */
  rule: 34,
  /** The hero headline, largest first. */
  head: [152, 144, 136, 128, 120, 112, 104, 96, 88],
  headLine: 1.06,
  /** The foot row: the date chip and the stamp beside the big icon. */
  foot: 220,
  icon: 210,
} as const;

/** The masthead after "Bend": "family news", "and nearby family news". */
export function mastheadRest(title: string): string {
  return title.replace(/^Bend\s*/, "");
}

/** The masthead's height: "Bend" and the rest beside it, wrapping under. */
export function mastheadHeight(title: string): number {
  const rest = mastheadRest(title);
  const bendW = textWidth("Bend", TEASER.bend) + SPACE.m;
  const restLines = lines(rest, TEASER.rest, CONTENT.width - bendW);
  return Math.max(TEASER.bend * 1.05, restLines * TEASER.rest * 1.1 + 30);
}

export function teaserHeight(title: string, headline: string, size: number) {
  return (
    mastheadHeight(title) +
    TEASER.rule +
    SPACE.l +
    lines(headline, size, CONTENT.width) * size * TEASER.headLine +
    SPACE.l +
    TEASER.foot
  );
}

/** The hero's type: the largest at which the teaser fits. */
export function teaserFit(
  title: string,
  headline: string,
  height: number = CONTENT.height,
): { size: number; fits: boolean } {
  for (const size of TEASER.head)
    if (teaserHeight(title, headline, size) <= height)
      return { size, fits: true };
  return { size: TEASER.head[TEASER.head.length - 1], fits: false };
}

// --- The detail slides ------------------------------------------------------------

export const DETAIL = {
  title: [92, 86, 80, 74, 68],
  body: [60, 57, 54, 51, 48, 45],
  titleLine: 1.06,
  bodyLine: 1.22,
  /** A point's dot column. */
  dot: 44,
  /** The top row: number, label. */
  top: 96,
  scribble: 38,
  chip: 46,
  chipH: 46 * 1.25 + 16 + 10,
  source: 40,
  chipIcon: 46 + 12,
  chipPad: 22 * 2 + 10,
} as const;

export type DetailCopy = {
  title: string;
  points: readonly string[];
  when: string;
  town: string;
  /** The whole source line ("Source: ... · checked Dec 7"). */
  source: string;
};

/** "Source: Bend Park & Recreation District". */
export const sourceLine = (name: string, checked?: string) =>
  `Source: ${name}${checked ? ` · ${checked}` : ""}`;

function chipRows(chips: number[], width: number): number {
  let rows = 1;
  let cur = 0;
  for (const w of chips) {
    if (cur === 0) cur = w;
    else if (cur + SPACE.s + w <= width) cur += SPACE.s + w;
    else {
      rows++;
      cur = w;
    }
  }
  return rows;
}

export function detailHeight(
  s: DetailCopy,
  title: number,
  body: number,
): number {
  const chips = [s.when, s.town]
    .filter(Boolean)
    .map((t) => DETAIL.chipIcon + textWidth(t, DETAIL.chip) + DETAIL.chipPad);
  const pointsH = s.points.reduce(
    (h, p) =>
      h +
      lines(p, body, CONTENT.width - DETAIL.dot) * body * DETAIL.bodyLine +
      SPACE.m,
    0,
  );
  return (
    DETAIL.top +
    SPACE.l +
    lines(s.title, title, CONTENT.width) * title * DETAIL.titleLine +
    DETAIL.scribble +
    SPACE.m +
    pointsH +
    SPACE.l +
    (chips.length
      ? chipRows(chips, CONTENT.width) * (DETAIL.chipH + SPACE.s)
      : 0) +
    SPACE.m +
    lines(s.source, DETAIL.source, CONTENT.width) * DETAIL.source * 1.2
  );
}

/** The ladder step at which a detail slide fits (the last when none does). */
export function detailStep(s: DetailCopy, height: number = CONTENT.height) {
  const n = Math.max(DETAIL.title.length, DETAIL.body.length);
  for (let i = 0; i < n; i++) {
    const t = DETAIL.title[Math.min(i, DETAIL.title.length - 1)];
    const b = DETAIL.body[Math.min(i, DETAIL.body.length - 1)];
    if (detailHeight(s, t, b) <= height) return i;
  }
  return n - 1;
}

export function detailFits(s: DetailCopy, height: number = CONTENT.height) {
  return (
    detailHeight(
      s,
      DETAIL.title[DETAIL.title.length - 1],
      DETAIL.body[DETAIL.body.length - 1],
    ) <= height
  );
}

/** One size for every detail slide of a post: the step the fullest needs. */
export function detailSizes(
  all: readonly DetailCopy[],
  height: number = CONTENT.height,
): { title: number; body: number } {
  const step = Math.max(0, ...all.map((s) => detailStep(s, height)));
  return {
    title: DETAIL.title[Math.min(step, DETAIL.title.length - 1)],
    body: DETAIL.body[Math.min(step, DETAIL.body.length - 1)],
  };
}
