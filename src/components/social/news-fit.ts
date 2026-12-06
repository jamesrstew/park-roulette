import { CONTENT, lines, SPACE, textWidth } from "./fit";

/**
 * Will Bend family news fit? Conservative estimates for the news cover
 * and the story slides (NewsSlides.tsx), in the same Gochi Hand metrics
 * as fit.ts, so each post picks the largest type that fits and tests can
 * prove the longest allowed copy never overflows the 4:5 card. Pure.
 */

export const NEWS = {
  /** Headline and body type, stepped down together. */
  head: [104, 96, 88, 80, 74, 68],
  body: [58, 54, 50, 47, 44, 42],
  headLine: 1.08,
  bodyLine: 1.22,
  /** The top row: number blob, topic label, stamp. */
  top: 112,
  /** The scribble under the headline (with its margin). */
  scribble: 38,
  chip: 46,
  /** A chip's height: its type, padding and border. */
  chipH: 46 * 1.25 + 16 + 10,
  source: 40,
  /** The date chip's icon and gap, and a chip's side padding and border. */
  chipIcon: 46 + 12,
  chipPad: 22 * 2 + 10,
} as const;

export type NewsCopy = {
  headline: string;
  what: string;
  when: string;
  town: string;
  source: string;
};

/** "Source: Bend Park & Recreation District". */
export const sourceLine = (name: string) => `Source: ${name}`;

/** Rows the chips wrap to in this width. */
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

/** A news slide's estimated height at one step of the ladder. */
export function newsHeight(
  s: NewsCopy,
  head: number,
  body: number,
  width: number = CONTENT.width,
): number {
  const chips = [
    NEWS.chipIcon + textWidth(s.when, NEWS.chip) + NEWS.chipPad,
    NEWS.chipIcon + textWidth(s.town, NEWS.chip) + NEWS.chipPad,
  ];
  return (
    NEWS.top +
    SPACE.l +
    lines(s.headline, head, width) * head * NEWS.headLine +
    NEWS.scribble +
    SPACE.m +
    lines(s.what, body, width) * body * NEWS.bodyLine +
    SPACE.l +
    chipRows(chips, width) * (NEWS.chipH + SPACE.s) +
    SPACE.m +
    lines(sourceLine(s.source), NEWS.source, width) * NEWS.source * 1.2
  );
}

/**
 * The ladder step (0 = largest type) at which this slide fits, or the
 * last step when nothing does (validation refuses that copy first).
 */
export function newsStep(s: NewsCopy, height: number = CONTENT.height): number {
  for (let i = 0; i < NEWS.head.length; i++)
    if (newsHeight(s, NEWS.head[i], NEWS.body[i]) <= height) return i;
  return NEWS.head.length - 1;
}

export function newsFits(s: NewsCopy, height: number = CONTENT.height) {
  const last = NEWS.head.length - 1;
  return newsHeight(s, NEWS.head[last], NEWS.body[last]) <= height;
}

/** One size for every story slide of a post: the step the fullest one needs. */
export function newsSizes(
  all: readonly NewsCopy[],
  height: number = CONTENT.height,
): { head: number; body: number } {
  const step = Math.max(0, ...all.map((s) => newsStep(s, height)));
  return { head: NEWS.head[step], body: NEWS.body[step] };
}

// --- The cover -----------------------------------------------------------------

export const COVER_NEWS = {
  /** The masthead, largest first. */
  title: [150, 140, 128, 118, 108, 100, 92, 84],
  /** The index entries. */
  entry: [64, 60, 56, 52, 48, 44, 40, 37],
  entryLine: 1.12,
  /** The number column, and the space between entries. */
  numberCol: 64,
  entryGap: 14,
  /** The double crayon rule under the masthead. */
  rule: 34,
  dateline: 46,
  /** The ticker band at the foot. */
  ticker: 96,
  townChip: 34,
} as const;

/**
 * The masthead's two lines: the place ("Bend", "Bend and Redmond") over
 * "family news".
 */
export function mastheadLines(title: string): [string, string] {
  const m = /^(.*?)\s+(family news)$/i.exec(title);
  return m ? [m[1], m[2]] : [title, ""];
}

/** The masthead's type: the largest that keeps each line to one line. */
export function mastheadSize(title: string): number {
  const parts = mastheadLines(title).filter(Boolean);
  for (const size of COVER_NEWS.title)
    if (parts.every((p) => textWidth(p, size) <= CONTENT.width)) return size;
  return COVER_NEWS.title[COVER_NEWS.title.length - 1];
}

export type CoverEntry = { headline: string; town: string; isNew: boolean };

/** An entry's words width: the card less the number and its chips. */
function entryWidth(e: CoverEntry, towns: boolean): number {
  const chip = (t: string) => textWidth(t, COVER_NEWS.townChip) + 30 + SPACE.s;
  return (
    CONTENT.width -
    COVER_NEWS.numberCol -
    // Only another town gets a chip: the masthead already says Bend.
    (towns && e.town !== "Bend" ? chip(e.town) : 0) -
    (e.isNew ? chip("Just in") : 0)
  );
}

export function coverHeight(
  title: string,
  entries: readonly CoverEntry[],
  size: number,
  towns: boolean,
): number {
  const m = mastheadSize(title);
  return (
    mastheadLines(title).filter(Boolean).length * m * 1.02 +
    COVER_NEWS.rule +
    SPACE.s +
    COVER_NEWS.dateline * 1.2 +
    SPACE.l +
    entries.reduce(
      (h, e) =>
        h +
        Math.max(
          lines(e.headline, size, entryWidth(e, towns)) *
            size *
            COVER_NEWS.entryLine,
          COVER_NEWS.townChip * 1.6,
        ) +
        COVER_NEWS.entryGap,
      0,
    ) +
    SPACE.l +
    COVER_NEWS.ticker
  );
}

/** The index's type: the largest at which the whole cover fits. */
export function newsCoverFit(
  title: string,
  entries: readonly CoverEntry[],
  towns: boolean,
  height: number = CONTENT.height,
): { size: number; fits: boolean } {
  for (const size of COVER_NEWS.entry)
    if (coverHeight(title, entries, size, towns) <= height)
      return { size, fits: true };
  return {
    size: COVER_NEWS.entry[COVER_NEWS.entry.length - 1],
    fits: false,
  };
}
