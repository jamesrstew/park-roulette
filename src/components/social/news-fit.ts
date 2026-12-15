import type { NewsSlideSpec } from "@/lib/social/bend-news-types";
import { CONTENT, SPACE, textWidth } from "./fit";

const MONTH =
  "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
/**
 * A news text's words, with a date ("Dec 14") and a time ("6 am") kept
 * whole, so a line never ends on "Dec". The slides and the fit agree.
 */
export function newsWords(
  text: string,
  glue?: { size: number; width: number },
): string[] {
  const words = text
    .trim()
    .replace(new RegExp(`\\b(${MONTH}) (\\d)`, "gi"), "$1\u00a0$2")
    .replace(/\b(\d{1,2}(?::\d\d)?) ([ap]m)\b/gi, "$1\u00a0$2")
    .split(/[ \t\n\r]+/)
    .filter(Boolean);
  // With `glue`, the last word never sits alone on a line: the last two
  // go together (a no-break space), when together they fit the line.
  const pair = `${words.at(-2)} ${words.at(-1)}`;
  if (glue && words.length >= 3 && textWidth(pair, glue.size) <= glue.width)
    words.splice(-2, 2, pair.replace(" ", NBSP));
  return words;
}

const NBSP = String.fromCharCode(0xa0);

/**
 * Lines a news text wraps to at this size in this width (greedy, by
 * words). A word wider than the line never fits (Infinity), unless
 * `breakLong`: then it breaks across lines, as the source line does (a
 * long site name never makes a slide impossible).
 */
export function lines(
  text: string,
  size: number,
  width: number,
  {
    breakLong = false,
    glueLast = false,
  }: { breakLong?: boolean; glueLast?: boolean } = {},
): number {
  const space = textWidth(" ", size);
  let n = 1;
  let cur = 0;
  for (const w of newsWords(text, glueLast ? { size, width } : undefined)) {
    let ww = textWidth(w.replace(/\u00a0/g, " "), size);
    if (ww > width) {
      if (!breakLong) return Infinity;
      // Its own lines: the full ones, and what's left starts the next.
      n += (cur ? 1 : 0) + Math.floor(ww / width);
      ww = ww % width;
      cur = ww;
      continue;
    }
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
 * A headline's greedy wrap leaves a short word alone on a line below the
 * first ("Harmon Park / is getting a / new / play boat"). Its last two
 * words already go together.
 */
export function stranded(text: string, size: number, width: number) {
  const space = textWidth(" ", size);
  const rows: string[][] = [];
  let cur = 0;
  for (const w of newsWords(text, { size, width })) {
    const ww = textWidth(w.replace(/ /g, " "), size);
    if (rows.length && cur + space + ww <= width) {
      rows[rows.length - 1].push(w);
      cur += space + ww;
    } else {
      rows.push([w]);
      cur = ww;
    }
  }
  return rows.slice(1).some((r) => r.length === 1 && r[0].length < 6);
}

/**
 * Will Bend family news fit? Conservative estimates for the teaser (slide
 * 1), the detail slides and the close (NewsSlides.tsx), in the same Gochi
 * Hand metrics as fit.ts, so each post picks the largest type that fits
 * and tests can prove the longest allowed copy never overflows the 4:5
 * card. Pure.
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
  /**
   * The most spare room above or below the hero, a share of the card, the
   * fit aims for: under the layout check's 25% with room for its estimate.
   */
  hole: 0.16,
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

/** The teaser's height with the hero at `size`; `when` is the date chip ("" for none). */
export function teaserHeight(
  title: string,
  headline: string,
  size: number,
  when: string,
) {
  return (
    TEASER.bend * 1.05 +
    TEASER.rule +
    SPACE.l +
    lines(headline, size, CONTENT.width, { glueLast: true }) *
      size *
      TEASER.headLine +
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
  when: string,
  height: number = CONTENT.height,
): { size: number; fits: boolean } {
  if (!mastheadFits(title))
    return { size: TEASER.head[TEASER.head.length - 1], fits: false };
  const fits = TEASER.head.filter(
    (size) => teaserHeight(title, headline, size, when) <= height,
  );
  // The largest that leaves no short word alone on a line and no big hole
  // around the hero (the spare room is split above and below it); else
  // the largest with no big hole; else the largest that fits.
  const hole = (size: number) =>
    (height - teaserHeight(title, headline, size, when)) / 2 + SPACE.l;
  const snug = fits.filter((s) => hole(s) <= TEASER.hole * height);
  const size =
    snug.find((s) => !stranded(headline, s, CONTENT.width)) ??
    snug[0] ??
    fits[0];
  if (size) return { size, fits: true };
  return { size: TEASER.head[TEASER.head.length - 1], fits: false };
}

// --- The detail slides ------------------------------------------------------------

export const DETAIL = {
  /**
   * The ladder, a title and a body size a step, largest first: a slide
   * with little to say sets it big and fills the card (James, 2026-12-15:
   * three short points used to sit at the top of a half-empty card). The
   * heading is always at least 1.35x the points, and the points never go
   * under 44 px.
   */
  title: [144, 132, 120, 110, 104, 98, 94, 88, 82, 76, 72, 66, 60],
  body: [104, 96, 88, 80, 76, 72, 68, 64, 60, 56, 52, 48, 44],
  titleLine: 1.06,
  bodyLine: 1.22,
  /** A point's dot column. */
  dot: 44,
  scribble: 38,
  chip: 48,
  chipH: 48 * 1.25 + 16 + 10,
  source: 40,
  sourceLine: 1.2,
  chipIcon: 48 + 12,
  chipPad: 22 * 2 + 10,
} as const;

/**
 * Two sections share one slide only when their points stay this big;
 * else each gets its own slide (bend-news.ts composeBendNews).
 */
export const ONE_SLIDE_BODY = 56;

/**
 * A detail slide with one point is a statement: the heading small above
 * it as a label, the point big with no bullet, the chips under it, the
 * whole block centered and the story's doodle pinned in the card's
 * corner. The words keep clear of the doodle's column, so the block can
 * fill the card's height without ever running into it.
 */
export const STATEMENT = {
  /** The heading, as the point's label: 84 px, and at least 0.55 of the point. */
  label: 84,
  /** The point, largest first (a short one sets bigger), across the card. */
  sizes: [152, 144, 136, 128, 120, 112, 104, 96, 88, 80, 72, 64, 56, 48, 44],
  /** A point of 2 to 4 words may go bigger still. */
  short: [192, 176, 160],
  line: 1.1,
  doodle: 160,
  /** The chips' and source's width: the doodle's corner beside them. */
  foot: CONTENT.width - 160 - SPACE.m,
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

/** One section, one point: the slide is a statement. */
export const isStatement = (s: Pick<DetailCopy, "sections">) =>
  s.sections.length === 1 && s.sections[0].points.length === 1;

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

/** The chips and the source line (the last detail slide), at this width. */
function footHeight(s: DetailCopy, width: number = CONTENT.width): number {
  if (!s.chips) return 0;
  const chips = [s.when, s.town]
    .filter(Boolean)
    .map((t) => DETAIL.chipIcon + textWidth(t, DETAIL.chip) + DETAIL.chipPad);
  return (
    (chips.length ? chipRows(chips, width) * (DETAIL.chipH + SPACE.s) : 0) +
    SPACE.s +
    lines(s.source, DETAIL.source, width, { breakLong: true }) *
      DETAIL.source *
      DETAIL.sourceLine
  );
}

export function detailHeight(
  s: DetailCopy,
  title: number,
  body: number,
): number {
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
          lines(pt, body, CONTENT.width - DETAIL.dot, { glueLast: true }) *
            body *
            DETAIL.bodyLine +
          SPACE.s,
        0,
      ),
    0,
  );
  return sections + (s.chips ? SPACE.xl + footHeight(s) : 0);
}

/** The statement's label size with its point at `size`. */
export const statementLabel = (size: number) =>
  Math.max(STATEMENT.label, Math.ceil(size * 0.55));

/** A statement slide's height with its point at `size`. */
export function statementHeight(
  s: DetailCopy,
  size: number,
  doodle = true,
): number {
  const sec = s.sections[0];
  const foot = Math.max(
    doodle ? STATEMENT.doodle : 0,
    footHeight(s, doodle ? STATEMENT.foot : CONTENT.width),
  );
  return (
    lines(sec.title, statementLabel(size), CONTENT.width) *
      statementLabel(size) *
      DETAIL.titleLine +
    DETAIL.scribble +
    SPACE.m +
    lines(sec.points[0], size, CONTENT.width, { glueLast: true }) *
      size *
      STATEMENT.line +
    (foot ? SPACE.l + foot : 0)
  );
}

/**
 * The statement's type: the largest at which it fits the card, and no
 * bigger than `max` (a cap from its neighbor slides, bend-news.ts).
 */
export function statementFit(
  s: DetailCopy,
  max = Infinity,
): { size: number; fits: boolean } {
  const words = newsWords(s.sections[0]?.points[0] ?? "").length;
  const ladder = [
    ...(words >= 2 && words <= 4 ? STATEMENT.short : []),
    ...STATEMENT.sizes,
  ].filter((size) => size <= max);
  for (const size of ladder)
    if (statementHeight(s, size) <= CONTENT.height) return { size, fits: true };
  return { size: STATEMENT.sizes.at(-1)!, fits: false };
}

/** The ladder step at which a detail slide fits (the last when none does). */
export function detailStep(s: DetailCopy, height: number = CONTENT.height) {
  const n = DETAIL.body.length;
  for (let i = 0; i < n; i++)
    if (detailHeight(s, DETAIL.title[i], DETAIL.body[i]) <= height) return i;
  return n - 1;
}

/** The slide fits its card at the smallest type (or as a statement). */
export function detailFits(s: DetailCopy, height: number = CONTENT.height) {
  if (isStatement(s))
    return statementHeight(s, STATEMENT.sizes.at(-1)!) <= height;
  return detailHeight(s, DETAIL.title.at(-1)!, DETAIL.body.at(-1)!) <= height;
}

/**
 * One size for every list slide of a post: the step the fullest needs
 * (a statement slide sets its own).
 */
export function detailSizes(
  all: readonly DetailCopy[],
  height: number = CONTENT.height,
): { title: number; body: number } {
  const lists = all.filter((s) => !isStatement(s));
  const step = Math.max(0, ...lists.map((s) => detailStep(s, height)));
  return { title: DETAIL.title[step], body: DETAIL.body[step] };
}

// --- The close ------------------------------------------------------------------

export const CLOSE = {
  /** The note's line, largest first. */
  line: [120, 112, 104, 96, 88, 84, 76, 68],
  lineHeight: 1.08,
  arrow: 140,
  tap: 60,
  /** The note's padding and border, top and bottom. */
  pad: 52 + 44 + 12,
  /** The note's words' width (its padding and border off the card's). */
  width: CONTENT.width - 2 * 44 - 12 - 2 * 16,
  /** The note's inset each side (its tilt stays inside the box). */
  inset: 16,
  /** "Plus: free weekend picks every Thursday.", just over the footer. */
  plus: 46,
} as const;

/** The close's note type: the largest that leaves the note and arrow room. */
export function closeFit(line: string, plus: string): number {
  const room =
    CONTENT.height -
    lines(plus, CLOSE.plus, CONTENT.width, { breakLong: true }) *
      CLOSE.plus *
      1.2 -
    SPACE.xl;
  for (const size of CLOSE.line) {
    const note =
      CLOSE.pad +
      lines(line, size, CLOSE.width) * size * CLOSE.lineHeight +
      SPACE.m +
      CLOSE.tap * 1.2;
    if (CLOSE.arrow + SPACE.m + note <= room) return size;
  }
  return CLOSE.line.at(-1)!;
}

// --- What the layout check leaves out -------------------------------------------

/**
 * A news slide's decorations, in its content box's px (lib/social/
 * layout-check): the teaser's icon (or stamp) corner and a statement's
 * doodle aren't words, so they can't fill a hollow card.
 */
export function newsDecorations(
  s: NewsSlideSpec,
): (readonly [number, number, number, number])[] {
  const corner = (size: number) =>
    [
      CONTENT.width - size - 40,
      CONTENT.height - size - 30,
      CONTENT.width + 30,
      CONTENT.height + 20,
    ] as const;
  if (s.t === "newsteaser") return [corner(TEASER.icon + 40)];
  if (s.t === "newsdetail" && s.icon && isStatement(s)) {
    return [corner(STATEMENT.doodle)];
  }
  return [];
}

/** A detail slide's copy, as the fit reads it. */
export function detailCopy(
  s: Extract<NewsSlideSpec, { t: "newsdetail" }>,
): DetailCopy {
  return {
    sections: s.sections,
    when: s.when,
    town: s.town,
    source: sourceLine(s.source, s.checked),
    chips: s.chips,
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
