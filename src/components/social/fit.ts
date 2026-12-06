/**
 * Will the words fit? A conservative estimate of wrapped lines and block
 * heights for the idea and event slides, so each slide can pick the
 * largest type that fits, and tests can prove the longest allowed copy
 * never overflows the 4:5 card. Pure: no Satori here.
 *
 * Widths are Gochi Hand's own advance widths (em, read from
 * public/fonts/GochiHand-Regular.ttf's hmtx table for printable ASCII),
 * with a 6% margin so the estimate errs toward more lines. Other
 * characters count as a wide 0.75 em.
 */

const ADVANCE = [
  0.237, 0.254, 0.415, 0.454, 0.449, 0.644, 0.461, 0.254, 0.283, 0.283, 0.345,
  0.486, 0.314, 0.314, 0.314, 0.24, 0.568, 0.404, 0.49, 0.519, 0.473, 0.526,
  0.507, 0.52, 0.548, 0.501, 0.314, 0.314, 0.327, 0.454, 0.327, 0.503, 0.988,
  0.59, 0.511, 0.542, 0.652, 0.623, 0.512, 0.631, 0.571, 0.24, 0.53, 0.551,
  0.366, 0.694, 0.653, 0.602, 0.552, 0.672, 0.524, 0.464, 0.385, 0.577, 0.556,
  0.85, 0.53, 0.464, 0.647, 0.336, 0.294, 0.336, 0.447, 0.513, 0.424, 0.555,
  0.528, 0.34, 0.586, 0.516, 0.306, 0.569, 0.537, 0.217, 0.291, 0.446, 0.22,
  0.71, 0.475, 0.519, 0.492, 0.598, 0.354, 0.368, 0.408, 0.469, 0.441, 0.775,
  0.526, 0.492, 0.441, 0.359, 0.25, 0.359, 0.474,
];
const MARGIN = 1.06;

/** A text's width in px at this size. */
export function textWidth(text: string, size: number, margin = MARGIN): number {
  let em = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    em += c >= 32 && c < 127 ? ADVANCE[c - 32] : 0.75;
  }
  return em * size * margin;
}

/**
 * One spacing scale for every slide, px on the 1080-wide canvas. The
 * words of one thing sit xs to s apart, the blocks of one group m, and
 * groups at least l. A gap between groups grows with spare room up to xl
 * (Slides.tsx Gap), so a slide with short copy spreads out evenly instead
 * of opening one big hole, and long copy closes up to the minimums.
 */
export const SPACE = { xs: 8, s: 16, m: 24, l: 40, xl: 72 } as const;

/**
 * Instagram's own bars over a 1080 x 1920 Story: the progress bar, name
 * and close button on top, the reply bar and send button at the foot.
 * Every word, button and the footer stay between them.
 */
export const STORY_SAFE = { top: 250, bottom: 1920 - 340 } as const;

/**
 * The card's content box (Frame: left 90, right 100, top 92, bottom 186):
 * it ends SPACE.l above the footer at the fullest, and further whenever
 * a slide has room (its gaps grow), so nothing ever sits on the logo.
 */
export const CONTENT = { width: 890, height: 1072 } as const;

/**
 * The same card on a 9:16 Story frame (the Story echo, lib/social/echo.ts):
 * the same width, taller, and inside STORY_SAFE (content from 254, the
 * footer's foot at 1580). Slides.tsx Frame draws it.
 */
export const STORY_CONTENT = { width: 890, height: 1222 } as const;

/**
 * Story frames try a step or two larger type first (the taller card has
 * the room), then the feed's own sizes, so a frame never sets smaller
 * type than its feed slide.
 */
export const STORY_TYPE = {
  ideaBody: [64, 62, 60],
  eventBody: [74, 72, 70],
  eventTitle: [128, 122],
  itemWhat: [76, 72],
  itemName: [120, 116],
} as const;

/** Lines a text wraps to at this size in this width (greedy, by words). */
export function lines(text: string, size: number, width: number): number {
  const space = textWidth(" ", size);
  let n = 1;
  let cur = 0;
  for (const w of text.trim().split(/\s+/)) {
    const ww = textWidth(w, size);
    if (cur === 0) cur = ww;
    else if (cur + space + ww <= width) cur += space + ww;
    else {
      n++;
      cur = ww;
    }
  }
  return n;
}

// --- The "at home" idea slide -------------------------------------------------

export const IDEA = {
  /** Body type, largest first: steps, what you need, the payoff. */
  body: [58, 56, 54, 52, 50],
  /** The title on one line if it can be, else two at the smallest. */
  title: [96, 88, 80, 72],
  needLabelW: 170,
  stepIndent: 76,
  payoffIndent: 80,
  /**
   * The least space between the blocks (each grows with spare room; see
   * Slides.tsx IdeaSlide): the title to "You need", that box to the
   * steps, the steps to the payoff, the payoff to the safety line. Steps
   * sit `step` apart.
   */
  gaps: { need: SPACE.m, steps: SPACE.m, payoff: SPACE.m, safety: SPACE.m },
  step: SPACE.m,
  /** The boxes' padding above and below their words (plus the border). */
  boxPad: { top: 8, bottom: 14 },
  /** The kicker row: "Idea 1 of 4", the ages chip, the icon. */
  header: 84,
} as const;

export type IdeaCopy = {
  title: string;
  need: string;
  steps: readonly string[];
  /** Old queued posts have none: then no payoff box. */
  payoff?: string;
  safety: string | null;
};

export function ideaTitleSize(title: string): { size: number; lines: number } {
  for (const size of IDEA.title)
    if (lines(title, size, CONTENT.width) === 1) return { size, lines: 1 };
  const size = IDEA.title[IDEA.title.length - 1];
  return { size, lines: lines(title, size, CONTENT.width) };
}

/** The idea slide's estimated height at one body size. */
export function ideaHeight(s: IdeaCopy, body: number): number {
  const t = ideaTitleSize(s.title);
  const header = IDEA.header + 8 + t.lines * t.size * 1.08 + 26;
  const pad = IDEA.boxPad.top + IDEA.boxPad.bottom;
  const needW = CONTENT.width - 2 * 24 - 8 - IDEA.needLabelW - 16;
  const need = lines(s.need, body, needW) * body * 1.18 + pad + 8;
  const stepW = CONTENT.width - IDEA.stepIndent;
  const steps =
    s.steps.reduce(
      (h, st) => h + Math.max(60, lines(st, body, stepW) * body * 1.16),
      0,
    ) +
    IDEA.step * (s.steps.length - 1);
  const pw = CONTENT.width - IDEA.payoffIndent - 2 * 22 - 8;
  const payoff = s.payoff
    ? 40 * 1.1 + lines(s.payoff, body + 2, pw) * (body + 2) * 1.16 + pad + 12
    : 0;
  const safety = s.safety ? 46 * 1.3 + 24 : 0;
  const g = IDEA.gaps;
  const gaps =
    g.need +
    g.steps +
    (s.payoff ? g.payoff : 0) +
    (s.safety ? (s.payoff ? g.safety : g.payoff) : 0);
  return header + need + steps + payoff + safety + gaps;
}

/** The largest body size whose estimate fits the card (the smallest, else). */
export function ideaFit(
  s: IdeaCopy,
  bodies: readonly number[] = IDEA.body,
  height: number = CONTENT.height,
): {
  body: number;
  title: number;
  fits: boolean;
} {
  const title = ideaTitleSize(s.title).size;
  for (const body of bodies)
    if (ideaHeight(s, body) <= height) return { body, title, fits: true };
  const body = bodies[bodies.length - 1];
  return { body, title, fits: ideaHeight(s, body) <= height };
}

// --- The roundup's event slide ------------------------------------------------

export const EVENT = {
  /**
   * Where the block's space starts, under the date block (which ends near
   * 205): about 50 px clear, matching the space to the footer's logo.
   */
  top: 256,
  title: [116, 104, 92, 80, 72, 68, 64],
  /** The descriptor, the venue, then "Hosted by" and "Also". */
  body: [68, 66, 64, 62, 60, 58, 56, 54, 52],
  chip: 48,
  /** Title to descriptor: tight, so they read as one thought. */
  descGap: 8,
  /** Venue to "Hosted by" (a pair), then to the chips. */
  hostGap: 14,
  chipGap: 24,
  /**
   * Room kept under the block, inside the content box (which already ends
   * SPACE.l above the footer).
   */
  foot: 0,
  /** A short crayon rule above the venue, so the space between reads as a pause. */
  rule: 30,
  /** Titles stop short of the right edge, matching the left margin. */
  titleWidth: 860,
  /** The descriptor (or title) to the short rule: a fixed gap, never a hole. */
  ruleGap: 32,
} as const;

export type EventCopy = {
  title: string;
  desc: string | null;
  /** "At Sisters Library", "At Fir Street Park, Sisters". */
  place: string;
  chips: readonly string[];
  host: string | null;
  also: string | null;
};

/** Chip rows: chips wrap across the width (each about its text plus 64 px). */
function chipRows(chips: readonly string[]): number {
  let rows = 1;
  let x = 0;
  for (const c of chips) {
    const w = textWidth(c, EVENT.chip) + 64;
    if (x && x + 18 + w > CONTENT.width) {
      rows++;
      x = w;
    } else x += (x ? 18 : 0) + w;
  }
  return rows;
}

/** The venue line's size (ink), and the quieter host line's (gray, 0.85x the venue). */
export const venueSize = (body: number) => body + 2;
export const hostSize = (body: number) => Math.round(venueSize(body) * 0.85);

export function eventHeight(s: EventCopy, title: number, body: number): number {
  // What it is, from the top: the title, its scribble, the descriptor.
  const t = lines(s.title, title, EVENT.titleWidth) * title * 1.06 + 32;
  const desc = s.desc
    ? lines(s.desc, body, CONTENT.width) * body * 1.2 + EVENT.descGap
    : 0;
  // Where and for whom, from the foot: rule, venue, host, chips.
  const v = venueSize(body);
  const venue = EVENT.rule + lines(s.place, v, CONTENT.width) * v * 1.15;
  // A chip: its line, 16 px of padding and a 5 px border top and bottom.
  const chips =
    chipRows(s.chips) * (EVENT.chip * 1.2 + 26) +
    (chipRows(s.chips) - 1) * 18 +
    EVENT.chipGap;
  // "Also Sat, Sun" sits up top under the time, so only the host is here.
  const h = hostSize(body);
  const foot = s.host
    ? lines(`Hosted by ${s.host}`, h, CONTENT.width) * h * 1.15 + EVENT.hostGap
    : 0;
  return (
    EVENT.top + t + desc + EVENT.ruleGap + venue + foot + chips + EVENT.foot
  );
}

/** The descriptor is one or two lines, never three (a third reads as a paragraph). */
export const DESC_LINES = 2;
const descLines = (s: EventCopy, body: number) =>
  s.desc ? lines(s.desc, body, CONTENT.width) : 0;

/** A title always reads as the title: at least this much bigger than the body. */
export const TITLE_OVER_BODY = 1.35;

/**
 * The largest sizes that fit: the title gives way first, the body text
 * last, and the title never drops below 1.3x the body (if it would, the
 * body steps down instead).
 */
export function eventFit(
  s: EventCopy,
  bodies: readonly number[] = EVENT.body,
  titles: readonly number[] = EVENT.title,
  height: number = CONTENT.height,
): {
  title: number;
  body: number;
  fits: boolean;
} {
  for (const body of bodies)
    for (const title of titles)
      if (
        title >= body * TITLE_OVER_BODY &&
        descLines(s, body) <= DESC_LINES &&
        eventHeight(s, title, body) <= height
      )
        return { title, body, fits: true };
  const body = bodies[bodies.length - 1];
  const title =
    [...titles].reverse().find((t) => t >= body * TITLE_OVER_BODY) ?? titles[0];
  return {
    title,
    body,
    fits:
      descLines(s, body) <= DESC_LINES && eventHeight(s, title, body) <= height,
  };
}

/**
 * One body size for a whole carousel, so its slides read as a set: the
 * largest that fits every slide.
 */
export function commonBody(
  fits: readonly { body: number }[],
): number | undefined {
  return fits.length ? Math.min(...fits.map((f) => f.body)) : undefined;
}

/** The event slide's top row, beside the date block: the time and "Also". */
export const TOP_ROW = {
  width: CONTENT.width - 250 - 40,
  time: 68,
  also: 50,
} as const;

/** The largest size, up to `max`, at which a text stays on one line in `width`. */
export function oneLine(text: string, max: number, width: number): number {
  let size = max;
  while (size > 30 && textWidth(text, size) > width) size -= 2;
  return size;
}

// --- The Unpack carousel's item slide -----------------------------------------

export const ITEM = {
  /** The number blob and the big icon. */
  header: 250,
  /** The "what kids do" line, largest first. */
  what: [68, 64, 60, 56, 52],
  name: [108, 92, 80, 72],
  chip: 48,
  /** Name to scribble to what; what to the where-and-who lines. */
  whatGap: 22,
  placeGap: 26,
  hostGap: 10,
  /** The middle column to the chips. */
  chipsGap: 24,
} as const;

/** An event item's venue line (ink) and host line (gray, 0.9x), from the what size. */
export const itemPlaceSize = (what: number) => Math.round(what * 0.85);
export const itemHostSize = (what: number) =>
  Math.round(itemPlaceSize(what) * 0.9);

export type ItemCopy = {
  name: string;
  what: string;
  place?: string;
  host?: string | null;
  facts: readonly string[];
};

export function itemHeight(s: ItemCopy, name: number, what: number): number {
  const middle =
    lines(s.name, name, CONTENT.width) * name * 1.04 +
    38 +
    ITEM.whatGap +
    lines(s.what, what, CONTENT.width) * what * 1.2 +
    (s.place
      ? ITEM.placeGap +
        lines(s.place, itemPlaceSize(what), CONTENT.width) *
          itemPlaceSize(what) *
          1.15
      : 0) +
    (s.host
      ? ITEM.hostGap +
        lines(`Hosted by ${s.host}`, itemHostSize(what), CONTENT.width) *
          itemHostSize(what) *
          1.15
      : 0);
  const chips = s.facts.length
    ? chipRows(s.facts) * (ITEM.chip * 1.2 + 26) +
      (chipRows(s.facts) - 1) * 16 +
      ITEM.chipsGap
    : 0;
  return ITEM.header + middle + chips;
}

/**
 * The item slide's sizes: the largest "what" that fits (the name gives way
 * first and stays 1.35x the "what"), so the where-and-who lines and the
 * chips never collide.
 */
export function itemFit(
  s: ItemCopy,
  {
    whats = ITEM.what,
    names = ITEM.name,
    height = CONTENT.height,
  }: {
    whats?: readonly number[];
    names?: readonly number[];
    height?: number;
  } = {},
): {
  name: number;
  what: number;
  fits: boolean;
} {
  for (const what of whats)
    for (const name of names)
      if (name >= what * TITLE_OVER_BODY && itemHeight(s, name, what) <= height)
        return { name, what, fits: true };
  const what = whats[whats.length - 1];
  const name = names[names.length - 1];
  return { name, what, fits: itemHeight(s, name, what) <= height };
}

// --- The park pairing slide (mashup) --------------------------------------------

export const PAIR = {
  /** The number blob and the two icons. */
  header: 200,
  /** The two names (the place, then "+ the park"), largest first. */
  name: [104, 96, 88, 80, 72, 66],
  /** The park's trait line, largest first. */
  body: [64, 60, 58, 56, 52, 48, 46],
  /** The "At the park" label over the trait. */
  label: 46,
  /** The "+" before the park's name, in ems of the name type. */
  plus: 0.62,
  chip: 48,
  /** Names to scribble; scribble to chips; chips to the park's line. */
  scribble: 38,
  chipsGap: 26,
  traitGap: 34,
} as const;

/** Story frames: a step larger first (the taller card), then the feed's sizes. */
export const STORY_PAIR = {
  name: [120, 112],
  body: [64, 60],
} as const;

export type PairCopy = {
  place: string;
  park: string;
  chips: readonly string[];
  trait: string;
};

/** A row of chips wraps when it's wider than the card (48 px type). */
function pairChipRows(chips: readonly string[]): number {
  let rows = 1;
  let x = 0;
  for (const c of chips) {
    const w = textWidth(c, PAIR.chip) + 44 + 10;
    if (x && x + 16 + w > CONTENT.width) {
      rows++;
      x = w;
    } else x += (x ? 16 : 0) + w;
  }
  return rows;
}

export function pairHeight(s: PairCopy, name: number, body: number): number {
  const names =
    (lines(s.place, name, CONTENT.width) +
      lines(s.park, name, CONTENT.width - name * PAIR.plus)) *
    name *
    1.04;
  const rows = pairChipRows(s.chips);
  const chips = rows * (PAIR.chip * 1.2 + 26) + (rows - 1) * 16;
  const trait =
    PAIR.label * 1.2 + 6 + lines(s.trait, body, CONTENT.width) * body * 1.2;
  return (
    PAIR.header +
    names +
    PAIR.scribble +
    PAIR.chipsGap +
    chips +
    PAIR.traitGap +
    trait
  );
}

/**
 * A pair slide's sizes: the largest trait line that fits, with names at
 * least 1.35 times it (the names give way first).
 */
export function pairFit(
  s: PairCopy,
  {
    names = PAIR.name,
    bodies = PAIR.body,
    height = CONTENT.height,
  }: {
    names?: readonly number[];
    bodies?: readonly number[];
    height?: number;
  } = {},
): { name: number; body: number; fits: boolean } {
  for (const body of bodies)
    for (const name of names)
      if (name >= body * TITLE_OVER_BODY && pairHeight(s, name, body) <= height)
        return { name, body, fits: true };
  const body = bodies[bodies.length - 1];
  const name = names[names.length - 1];
  return { name, body, fits: pairHeight(s, name, body) <= height };
}

/**
 * The cover's top row (Slides.tsx HeadlineSlide): the context label and
 * date chip on the left, the icon (or the pairings' icon, "+", icon) on
 * the right. What's left for the label block, px.
 */
export const COVER = {
  icon: 170,
  pairIcon: 160,
  plus: 100,
  gap: 24,
  /** The tape's padding, each side. */
  labelPad: 26,
  labelSizes: [56, 52, 48, 44] as const,
  /** A label that won't fit one line at the last size wraps to two at this. */
  wrapSize: 48,
  chipSizes: [64, 60, 56, 52, 48, 44] as const,
  /** Chip padding (24 + 16), border (2 x 5) and the icon's gap (12). */
  chipChrome: 62,
} as const;

/** The label block's width beside the cover's icons. */
export function coverLabelWidth(pair: boolean): number {
  const icons = pair
    ? 2 * COVER.pairIcon + 8 + textWidth("+", COVER.plus)
    : COVER.icon;
  return CONTENT.width - icons - COVER.gap;
}

/** Words in lines no wider than `width` at `size` (greedy). */
function wrapWords(text: string, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const w of text.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last && textWidth(`${last} ${w}`, size) <= width)
      lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  return lines;
}

/**
 * The cover label's type: the largest size that keeps it on one line,
 * else two lines at COVER.wrapSize; and the chip's (its icon the same
 * size). `fits`: false only when even that overflows (tests hold every
 * label code writes to true).
 */
export function coverFit(
  kicker: string,
  date: string | undefined,
  width: number,
): { label: number; lines: string[]; chip: number; fits: boolean } {
  const inner = width - 2 * COVER.labelPad;
  const one = COVER.labelSizes.find((z) => textWidth(kicker, z) <= inner);
  // Two lines break after a district's colon when they can ("Jefferson
  // County:" over "November break"), else wherever the words run out.
  const colon = kicker.indexOf(": ");
  const atColon =
    colon > 0 ? [kicker.slice(0, colon + 1), kicker.slice(colon + 2)] : [];
  const lines = one
    ? [kicker]
    : atColon.length &&
        atColon.every((l) => textWidth(l, COVER.wrapSize) <= inner)
      ? atColon
      : wrapWords(kicker, COVER.wrapSize, inner);
  const label = one ?? COVER.wrapSize;
  const chipW = (z: number) =>
    date ? textWidth(date, z) + z + COVER.chipChrome : 0;
  const chip = COVER.chipSizes.find((z) => chipW(z) <= width) ?? 44;
  return {
    label,
    lines,
    chip,
    fits:
      lines.length <= 2 &&
      lines.every((l) => textWidth(l, label) <= inner) &&
      chipW(chip) <= width,
  };
}

// --- The cover's headline -------------------------------------------------------

/**
 * The cover's headline type, largest first: as big as the card holds, so
 * a short headline fills the space a long one would (no hole above and
 * below it), in four lines at most.
 */
export const HEADLINE = {
  sizes: [168, 160, 152, 144, 136, 128, 120, 112, 104, 96, 88] as const,
  lineHeight: 1.08,
  /** The space between words, in ems (Slides.tsx HeadlineWords). */
  gap: 0.26,
  maxLines: 4,
  /** The town lines under it ("Bend · Redmond · Sisters"). */
  sub: 54,
  subLineHeight: 1.25,
  /** "Swipe" and its arrow, at the foot of a feed cover. */
  swipe: 70,
} as const;

/**
 * How many words each line of a headline holds (its words are flex items,
 * `gap` ems apart, wrapping greedily).
 */
export function headlineLines(
  words: string,
  size: number,
  width: number,
): number[] {
  const gap = size * HEADLINE.gap;
  const out: number[] = [];
  let x = 0;
  for (const w of words.trim().split(/\s+/)) {
    const ww = textWidth(w, size);
    if (out.length && x + gap + ww <= width) {
      out[out.length - 1]++;
      x += gap + ww;
    } else {
      out.push(1);
      x = ww;
    }
  }
  return out;
}

/**
 * The cover's top row height: the icon, or the label (on its tape) with
 * the date chip or the scribble under it, whichever is taller.
 */
export function coverTopHeight(
  kicker: string,
  date: string | undefined,
  pair: boolean,
): number {
  const fit = coverFit(kicker, date, coverLabelWidth(pair));
  // The label's lines (1.1) and its tape's padding (2 + 10).
  const label = fit.lines.length * fit.label * 1.1 + 12;
  // The chip: its line, its padding (4 + 10) and border (5 + 5), 20 below
  // the label; else the scribble, SPACE.xs below.
  const under = date ? 20 + fit.chip * 1.25 + 24 : SPACE.xs + 34;
  return Math.max(pair ? COVER.pairIcon : COVER.icon, label + under);
}

/**
 * The cover's band for the headline: the content box less the top row
 * (under SPACE.m of margin), the least gaps around the headline, the
 * swipe row and the town lines.
 */
export function headlineBand(
  story: boolean,
  subLines: number,
  top: number,
): number {
  const box = story ? STORY_CONTENT.height : CONTENT.height;
  const swipe = story ? 0 : HEADLINE.swipe;
  const sub = subLines
    ? SPACE.m + subLines * HEADLINE.sub * HEADLINE.subLineHeight
    : 0;
  return box - SPACE.m - top - 2 * SPACE.l - swipe - sub;
}

/**
 * The headline's size: the largest whose lines fit the band and whose
 * longest word fits the card's width, passing over
 * a size that leaves one word alone on the last line ("ideas at" over
 * "home") when a smaller one that fits doesn't.
 */
export function headlineFit(words: string, band: number): number {
  // The widest word fits the card with the marker's 12 px each side.
  const widest = (size: number) =>
    Math.max(
      ...words
        .trim()
        .split(/\s+/)
        .map((w) => textWidth(w, size)),
    );
  const fits = HEADLINE.sizes.filter((size) => {
    const n = headlineLines(words, size, CONTENT.width).length;
    return (
      widest(size) <= CONTENT.width - 24 &&
      n <= HEADLINE.maxLines &&
      n * size * HEADLINE.lineHeight <= band
    );
  });
  const orphan = (size: number) => {
    const l = headlineLines(words, size, CONTENT.width);
    return l.length > 1 && l[l.length - 1] === 1 && l.some((n) => n > 1);
  };
  return (
    fits.find((size) => !orphan(size)) ??
    fits[0] ??
    HEADLINE.sizes[HEADLINE.sizes.length - 1]
  );
}

// --- Friday's Weekend Pick Story -------------------------------------------------

/**
 * The Weekend Pick Story (Slides.tsx StorySlide), drawn inside STORY_SAFE:
 * the picture with "Weekend Pick" taped on its corner, the park and town,
 * the weekend in one compact forecast box, then the invite and the reply
 * button. The picture takes every pixel the words leave (at least
 * picture.min, about 2:1), so a long name or a wordy forecast steps the
 * name down first, and nothing ever reaches Instagram's bars.
 */
export const STORY_PICK = {
  width: 920,
  picture: { min: 440, max: 640 },
  /** The tilted picture's high corner, kept under Instagram's top bar. */
  tilt: 12,
  /** The picture's border (2 x 7), tilt (top and foot) and shadow. */
  pictureChrome: 14 + 12 + 12 + 12,
  /** The "Weekend Pick" label: opaque enough to read over a photo. */
  label: 72,
  /** The label on a small photo's print, smaller so it covers less. */
  printLabel: 60,
  /** One line at the first size it fits; else two lines at the rest. */
  name: { one: [104, 96, 88], two: [84, 76, 68, 60, 54] },
  nameLineHeight: 1.08,
  town: 50,
  /** The weekend in one box: a half per day, a crayon line between. */
  forecast: {
    /** Border (2 x 6) and padding (2 x 16), top and bottom. */
    chrome: 12 + 32,
    /** Each half's inner width: the box less its border, padding, divider. */
    half: Math.floor((920 - 12 - 48 - 28) / 2),
    label: 54,
    /** The scribble under the day's name. */
    scribble: 12,
    glyph: 80,
    temp: 58,
    /** The condition (and the chance of rain or snow) steps down to two lines. */
    cond: [34, 30] as const,
    pop: 34,
    lineHeight: 1.2,
    gap: 4,
  },
  line: 52,
  button: 76,
  /** The button's padding, border and shadow, top and bottom. */
  buttonChrome: 6 + 16 + 14 + 10,
} as const;

/**
 * The park's name sizes that work, largest first, with their lines: one
 * line at the `one` sizes, else two (balanced, centered) at the `two`.
 */
export function storyNameFits(name: string): { size: number; lines: number }[] {
  const w = STORY_PICK.width;
  const one = STORY_PICK.name.one
    .filter((size) => lines(name, size, w) === 1)
    .map((size) => ({ size, lines: 1 }));
  const two = STORY_PICK.name.two
    .map((size) => ({ size, lines: lines(name, size, w) }))
    .filter((f) => f.lines <= 2);
  const all = [...one, ...two];
  if (all.length) return all;
  const size = STORY_PICK.name.two[STORY_PICK.name.two.length - 1];
  return [{ size, lines: lines(name, size, w) }];
}

type StoryDay = {
  condition: string;
  high: number | null;
  precip?: number | null;
  icon?: string;
  missing?: boolean;
};

const forecastOk = (d: StoryDay) => !d.missing && d.high != null;

/** A day's condition line, with its chance of rain or snow when it's real. */
export function storyCondLine(d: StoryDay): {
  cond: string;
  pop: string | null;
} {
  if (!forecastOk(d)) return { cond: "No forecast yet", pop: null };
  const pop =
    d.precip != null && d.precip >= 20
      ? `${d.precip}% ${d.icon === "snow" ? "snow" : "rain"}`
      : null;
  return { cond: d.condition, pop };
}

/** The condition size for the box: the largest that keeps each day in two lines. */
export function storyCondSize(days: readonly StoryDay[]): number {
  const F = STORY_PICK.forecast;
  const words = (d: StoryDay) => {
    const c = storyCondLine(d);
    return c.pop ? `${c.cond}, ${c.pop}` : c.cond;
  };
  return (
    F.cond.find((z) => days.every((d) => lines(words(d), z, F.half) <= 2)) ??
    F.cond[F.cond.length - 1]
  );
}

/** The forecast box's height (its halves take the taller day). */
export function storyForecastHeight(days: readonly StoryDay[]): number {
  if (!days.length) return 0;
  const F = STORY_PICK.forecast;
  const z = storyCondSize(days);
  const tallest = Math.max(
    ...days.map((d) => {
      const c = storyCondLine(d);
      const n = lines(c.pop ? `${c.cond}, ${c.pop}` : c.cond, z, F.half);
      return Math.min(2, n) * z * F.lineHeight;
    }),
  );
  return Math.ceil(
    F.chrome +
      F.label * F.lineHeight +
      F.scribble +
      F.gap +
      F.glyph +
      F.gap +
      tallest,
  );
}

/**
 * The Story's picture height, and whether it all fits the safe band: the
 * band less the name, town, forecast box, invite line and button, and the
 * least gaps between them. The credit sits on the picture (no height).
 */
export function storyPickFit(s: { park: string; days: readonly StoryDay[] }): {
  picture: number;
  name: number;
  nameLines: number;
  forecast: number;
  fits: boolean;
} {
  const P = STORY_PICK;
  const forecast = storyForecastHeight(s.days.slice(0, 2));
  const roomFor = (name: { size: number; lines: number }) =>
    Math.floor(
      STORY_SAFE.bottom -
        STORY_SAFE.top -
        (P.pictureChrome +
          SPACE.l +
          name.lines * name.size * P.nameLineHeight +
          SPACE.xs +
          P.town * 1.2 +
          (forecast ? SPACE.l + forecast : 0) +
          SPACE.l +
          P.line * 1.2 +
          SPACE.s +
          P.button * 1.2 +
          P.buttonChrome +
          SPACE.m),
    );
  // The name steps down (a long name, a wordy forecast) before the
  // picture would drop under its least height.
  const names = storyNameFits(s.park);
  const name =
    names.find((n) => n.lines <= 2 && roomFor(n) >= P.picture.min) ??
    names[names.length - 1];
  const room = roomFor(name);
  return {
    picture: Math.max(P.picture.min, Math.min(P.picture.max, room)),
    name: name.size,
    nameLines: name.lines,
    forecast,
    fits: room >= P.picture.min && name.lines <= 2,
  };
}

/**
 * Does the Story draw this prepared photo? Yes when it fills its band, or
 * as a print at least half the band's width; a smaller print looks like
 * a mistake there, so the crayon card goes instead.
 */
export function storyShowsPhoto(photo: Box, box: Box): boolean {
  return !isPrint(photo, box) || photo.width >= box.width / 2;
}

/** The boxes the Story's photo may fill (one: the band the words leave). */
export function storyPickBoxes(s: Parameters<typeof storyPickFit>[0]): Box[] {
  return [{ width: STORY_PICK.width, height: storyPickFit(s).picture }];
}

// --- The teaser's park slide -----------------------------------------------------

/**
 * The teaser's park slide (Slides.tsx ParkSlide): the picture, "This
 * week's pick", the park and town (one or two lines), and why now. The
 * name steps down to stay in two lines, the why steps down to fit what's
 * left, and the picture gives up height last, so words never overprint.
 * A photo fills the tallest box it can without going soft (photoFit),
 * else the shorter one, else it's a print in the tallest.
 */
export const PARK_PICK = {
  width: 890,
  picture: {
    feed: 680,
    story: 760,
    /** The shorter box a smaller photo can still fill. */
    feedShort: 560,
    storyShort: 600,
    min: 380,
  },
  /** The border, the tilt's reach and the shadow, beyond the picture. */
  pictureChrome: 14 + 12 + 12,
  /** The credit: right under the picture's shadow, small. */
  credit: { gap: 10, size: 30 },
  label: 48,
  names: [84, 76, 68] as const,
  whys: [54, 46, 40, 36, 32] as const,
} as const;

export function parkPickFit(
  s: { park: string; town: string; why: string },
  o: {
    story: boolean;
    credit: boolean;
    /** A shorter picture than the slide's tallest (a smaller photo). */
    picture?: number;
  },
): { picture: number; name: number; why: number; fits: boolean } {
  const P = PARK_PICK;
  const box = o.story ? STORY_CONTENT.height : CONTENT.height;
  const title = `${s.park}, ${s.town}`;
  const name =
    P.names.find((z) => lines(title, z, P.width) <= 2) ??
    P.names[P.names.length - 1];
  const fixed =
    P.pictureChrome +
    (o.credit ? P.credit.gap + P.credit.size * 1.25 : 0) +
    SPACE.l +
    P.label * 1.2 +
    lines(title, name, P.width) * name * 1.04 +
    12;
  const whyH = (z: number) => lines(s.why, z, P.width) * z * 1.2;
  const max = Math.min(
    o.story ? P.picture.story : P.picture.feed,
    o.picture ?? Infinity,
  );
  for (const why of P.whys)
    if (box - fixed - whyH(why) >= max)
      return { picture: max, name, why, fits: true };
  const why = P.whys[P.whys.length - 1];
  const room = Math.floor(box - fixed - whyH(why));
  return {
    picture: Math.max(P.picture.min, Math.min(max, room)),
    name,
    why,
    fits: room >= P.picture.min,
  };
}

/**
 * The boxes the teaser's photo may fill, tallest first: the room the
 * words leave, then the shorter box (when that's smaller).
 */
export function parkPickBoxes(
  s: Parameters<typeof parkPickFit>[0],
  story: boolean,
): Box[] {
  const P = PARK_PICK;
  const h = parkPickFit(s, { story, credit: true }).picture;
  const short = Math.min(h, story ? P.picture.storyShort : P.picture.feedShort);
  return short < h
    ? [
        { width: P.width, height: h },
        { width: P.width, height: short },
      ]
    : [{ width: P.width, height: h }];
}

// --- A photo in its box ----------------------------------------------------------

/**
 * A photo fills its box when that takes at most this much enlarging (a
 * little softness reads fine at phone size); past it, it's a print.
 */
export const PHOTO_FILL_UPSCALE = 1.5;

/** A print is never drawn more than this much bigger than its own pixels. */
export const PHOTO_MAX_UPSCALE = 1.15;

/**
 * A print's paper mat and ink edge, and the room its tilt, shadow and
 * tape take, on each side, inside the box it sits in.
 */
export const PRINT = { mat: 16, border: 6, room: 22 } as const;

export type Box = { width: number; height: number };

/**
 * How a photo of `src` pixels goes on a slide whose picture may be any of
 * `boxes` (tallest first): it fills the tallest box it can cover with at
 * most PHOTO_FILL_UPSCALE. With two boxes, the height between them is
 * open too: a photo too short for the tallest fills as tall a box as 1.5x
 * its height allows (never under the shorter). Else it's a smaller print
 * inside the last (the words get the rest), with its mat, never enlarged
 * past PHOTO_MAX_UPSCALE. The size is the
 * pixels to prepare (render.tsx loadPhoto), so the slide draws them 1:1.
 */
export function photoFit(
  src: Box,
  boxes: Box | readonly Box[],
): { mode: "cover" | "print"; width: number; height: number } {
  const list: readonly Box[] = "width" in boxes ? [boxes] : boxes;
  const fits = (b: Box) =>
    Math.max(b.width / src.width, b.height / src.height) <= PHOTO_FILL_UPSCALE;
  const [tall, short] = [list[0], list[list.length - 1]];
  if (fits(tall)) return { mode: "cover", ...tall };
  if (list.length > 1) {
    // As tall as the photo allows, between the two boxes.
    const height = Math.max(
      short.height,
      Math.min(tall.height, Math.floor(src.height * PHOTO_FILL_UPSCALE)),
    );
    const between = { width: tall.width, height };
    if (fits(between)) return { mode: "cover", ...between };
  }
  const box = short;
  const edge = 2 * (PRINT.mat + PRINT.border + PRINT.room);
  const scale = Math.min(
    PHOTO_MAX_UPSCALE,
    (box.width - edge) / src.width,
    (box.height - edge) / src.height,
  );
  return {
    mode: "print",
    width: Math.max(1, Math.floor(src.width * scale)),
    height: Math.max(1, Math.floor(src.height * scale)),
  };
}

/**
 * Where a prepared photo goes among a slide's boxes: the box it was cut
 * to fill (any height from the shorter box to the tallest, as photoFit
 * cuts it), or null when it's a print (smaller than them all).
 */
export function filledBox(photo: Box, boxes: readonly Box[]): Box | null {
  const [tall, short] = [boxes[0], boxes[boxes.length - 1]];
  return photo.width === tall.width &&
    photo.height <= tall.height &&
    photo.height >= short.height
    ? { width: photo.width, height: photo.height }
    : null;
}

/**
 * The height a print takes on the teaser: the print with its mat and
 * edge, and its room for the tilt, shadow and tapes.
 */
export const printHeight = (photo: Box) =>
  photo.height + 2 * (PRINT.mat + PRINT.border + PRINT.room);

/**
 * A prepared photo drawn in `box`: a print when it's smaller than the box
 * (photoFit made it so), else it covers the box.
 */
export const isPrint = (photo: Box, box: Box) =>
  photo.width < box.width || photo.height < box.height;
