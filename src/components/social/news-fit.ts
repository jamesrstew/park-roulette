import { CONTENT, SPACE, textWidth } from "./fit";

const MONTH =
  "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
/**
 * A news text's words, with a date ("Dec 14") and a time ("6 am") kept
 * whole, so a line never ends on "Dec". The slides and the fit agree.
 */
export function newsWords(text: string): string[] {
  return text
    .trim()
    .replace(new RegExp(`\\b(${MONTH}) (\\d)`, "gi"), "$1\u00a0$2")
    .replace(/\b(\d{1,2}(?::\d\d)?) ([ap]m)\b/gi, "$1\u00a0$2")
    .split(/[ \t\n\r]+/)
    .filter(Boolean);
}

/** Lines a news text wraps to at this size in this width (greedy, by words). */
export function lines(text: string, size: number, width: number): number {
  const space = textWidth(" ", size);
  let n = 1;
  let cur = 0;
  for (const w of newsWords(text)) {
    const ww = textWidth(w.replace(/\u00a0/g, " "), size);
    // A word wider than the box never fits at this size (it would run off).
    if (ww > width) return Infinity;
    if (cur === 0) cur = ww;
    else if (cur + space + ww <= width) cur += space + ww;
    else {
      n++;
      cur = ww;
    }
  }
  return n;
}

/**
 * Will Bend family news fit? Conservative estimates for the teaser (slide
 * 1) and the detail slides (NewsSlides.tsx), in the same Gochi Hand
 * metrics as fit.ts, so each post picks the largest type that fits and
 * tests can prove the longest allowed copy never overflows the 4:5 card.
 * Pure.
 */

// --- Slide 1: the teaser --------------------------------------------------------

export const TEASER = {
  /** "Bend", the masthead's big word. */
  bend: 132,
  /** The rest of the masthead, beside it on one line: largest first. */
  rest: [60, 56, 52, 48, 44, 40],
  /** The double crayon rule under the masthead. */
  rule: 34,
  /**
   * The hero headline, largest first: a short one grows to fill the card
   * (no hollow between the headline and the foot).
   */
  head: [
    240, 220, 200, 184, 168, 160, 152, 144, 136, 128, 120, 112, 104, 96, 88,
  ],
  headLine: 1.06,
  /** The date chip's type (1.3x a detail chip). */
  chip: 64,
  /** The foot: the date chip (and stamp) over the row of "Swipe" and the icon. */
  foot: 300,
  /** The foot with no date chip: the one row, "Swipe" beside the icon. */
  footBare: 170,
  icon: 150,
} as const;

/** The masthead after "Bend": "family news", "+ nearby family news". */
/** The space between "Bend" and the rest (a hair at a hyphen: "Bend-area"). */
const mastGap = (title: string) =>
  mastheadRest(title).startsWith("-") ? 16 : SPACE.m;

export function mastheadRest(title: string): string {
  return title.replace(/^Bend\s*/, "");
}

/** The rest's type: the largest that keeps the masthead on one line. */
export function mastheadRestSize(title: string): number {
  const room = CONTENT.width - textWidth("Bend", TEASER.bend) - mastGap(title);
  const rest = mastheadRest(title);
  for (const s of TEASER.rest) if (textWidth(rest, s) <= room) return s;
  return TEASER.rest[TEASER.rest.length - 1];
}

/** The masthead fits on one line at all. */
export function mastheadFits(title: string): boolean {
  const room = CONTENT.width - textWidth("Bend", TEASER.bend) - mastGap(title);
  return textWidth(mastheadRest(title), mastheadRestSize(title)) <= room;
}

/** The foot's height: shorter when there's no date chip to hold. */
export const teaserFoot = (when: string) =>
  when ? TEASER.foot : TEASER.footBare;

export function teaserHeight(
  title: string,
  headline: string,
  size: number,
  when = "x",
) {
  return (
    TEASER.bend * 1.05 +
    TEASER.rule +
    SPACE.l +
    lines(headline, size, CONTENT.width) * size * TEASER.headLine +
    SPACE.l +
    teaserFoot(when)
  );
}

/**
 * The hero's type: the largest at which the teaser fits. `when` is the
 * date chip ("" for none: the foot is one row, so the hero gets its room).
 */
export function teaserFit(
  title: string,
  headline: string,
  when = "x",
  height: number = CONTENT.height,
): { size: number; fits: boolean } {
  if (!mastheadFits(title))
    return { size: TEASER.head[TEASER.head.length - 1], fits: false };
  for (const size of TEASER.head)
    if (teaserHeight(title, headline, size, when) <= height)
      return { size, fits: true };
  return { size: TEASER.head[TEASER.head.length - 1], fits: false };
}

// --- The detail slides ------------------------------------------------------------

export const DETAIL = {
  /**
   * The ladder, a title and a body size a step, largest first: a slide
   * with little to say sets it big and fills the card (James, 2026-12-15:
   * three short points used to sit at the top of a half-empty card).
   */
  title: [120, 112, 108, 100, 94, 88, 84, 84, 78, 72, 66, 60, 60],
  body: [96, 88, 80, 76, 71, 66, 62, 58, 55, 52, 49, 46, 43],
  titleLine: 1.06,
  bodyLine: 1.22,
  /** A point's dot column. */
  dot: 44,
  scribble: 38,
  chip: 48,
  chipH: 48 * 1.25 + 16 + 10,
  source: 40,
  /**
   * Under this share of the card (at the biggest type), a slide is sparse:
   * the story's doodle goes under its words, this big at most.
   */
  sparse: 0.62,
  doodle: 240,
  chipIcon: 48 + 12,
  chipPad: 22 * 2 + 10,
} as const;

export type DetailCopy = {
  sections: readonly { title: string; points: readonly string[] }[];
  when: string;
  town: string;
  /** The whole source line ("Source: ... · checked Dec 7"). */
  source: string;
  /** The chips and the source line show (on the last detail slide). */
  chips: boolean;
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
  const sections = s.sections.reduce(
    (h, sec, i) =>
      h +
      (i ? SPACE.l : 0) +
      lines(sec.title, title, CONTENT.width) * title * DETAIL.titleLine +
      DETAIL.scribble +
      SPACE.s +
      sec.points.reduce(
        (p, pt) =>
          p +
          lines(pt, body, CONTENT.width - DETAIL.dot) * body * DETAIL.bodyLine +
          SPACE.s,
        0,
      ),
    0,
  );
  return (
    sections +
    (s.chips
      ? SPACE.l +
        (chips.length
          ? chipRows(chips, CONTENT.width) * (DETAIL.chipH + SPACE.s)
          : 0) +
        SPACE.s +
        lines(s.source, DETAIL.source, CONTENT.width) * DETAIL.source * 1.2
      : 0)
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

/** The "Just in" stamp's width at a type size (its padding and border). */
export const justInWidth = (size: number) =>
  textWidth("Just in", size) + Math.round(size * 0.7) + 2 * (size > 40 ? 6 : 4);

/**
 * The teaser's date chip type: 64 px, smaller only to stay one line
 * (beside the "Just in" stamp when `reserve` holds its room).
 */
export function teaserChipSize(text: string, reserve = 0): number {
  for (const s of [64, 60, 56, 52, 48, 44])
    if (s + 12 + textWidth(text, s) + 54 + reserve <= CONTENT.width) return s;
  return 44;
}
