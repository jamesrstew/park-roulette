/**
 * Instagram slides for next/og (Satori): inline styles and plain SVG only.
 * 1080 x 1350 feed slides (4:5) and the 1080 x 1920 Story frame,
 * every word inside the center 1012 px. The design system: paper #fffaf0,
 * ink #2b2a33, the crayon box, Gochi Hand, the hand-drawn icon set. No
 * emoji, ever.
 *
 * The @nowbam pattern: a 4 to 8 word headline with one highlighted word,
 * then one point per slide, then the close.
 */

import type { ReactNode } from "react";
import { WheelArt } from "@/components/me/brand-art";
import { WeatherGlyph, type WeatherIcon } from "@/components/news/WeatherCard";
import { ALIASES, DRAWINGS } from "@/components/icons/drawings";
import { compile, type Mark } from "@/components/icons/kit";
import { CRAYONS } from "@/lib/crayons";
import {
  commonBody,
  CONTENT,
  COVER,
  type Box,
  coverFit,
  coverLabelWidth,
  coverTopHeight,
  EVENT,
  eventFit,
  HEADLINE,
  headlineBand,
  headlineFit,
  hostSize,
  IDEA,
  filledBox,
  ideaFit,
  isPrint,
  ITEM,
  lines,
  itemFit,
  itemHostSize,
  itemPlaceSize,
  oneLine,
  PAIR,
  pairFit,
  PARK_PICK,
  PRINT,
  parkPickBoxes,
  parkPickFit,
  printHeight,
  SPACE,
  STORY_CONTENT,
  STORY_PAIR,
  STORY_PICK,
  STORY_SAFE,
  STORY_TYPE,
  storyCondLine,
  storyCondSize,
  storyPickBoxes,
  storyPickFit,
  storyShowsPhoto,
  textWidth,
  TOP_ROW,
  venueSize,
} from "./fit";
import { NewsCloseSlide, NewsDetailSlide, NewsTeaserSlide } from "./NewsSlides";
import { placeLine } from "@/lib/social/compose";
import { COPY, FEED, type SlideSpec, STORY } from "@/lib/social/model";

export const INK = "#2b2a33";
export const PAPER = "#fffaf0";
export const CARD = "#fffdf7";
export const SOFT = "#5d5a6b";
/** The event slide's host line: one step darker than SOFT, still quieter than ink. */
const HOST_GRAY = "#4a4756";
/** The date tile's height on an event slide (header, date, borders). */
const DATE_TILE_HEIGHT = 196;
const MARKER = "rgba(247, 201, 51, 0.8)";
const TAPE = "rgba(247, 201, 51, 0.55)";
/** A label's tape: near opaque, so its words read over a photo. */
const LABEL_TAPE = "rgba(247, 201, 51, 0.85)";

/** A crayon washed into the card color (Satori has no color-mix). */
export function tint(hex: string, share: number, base = CARD): string {
  const rgb = (h: string) =>
    [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [a, b] = [rgb(hex), rgb(base)];
  const mix = a.map((v, i) => Math.round(v * share + b[i] * (1 - share)));
  return `rgb(${mix.join(", ")})`;
}

/** One crayon per slide, in order, so a carousel reads like a crayon box. */
const SLIDE_CRAYONS = [
  CRAYONS.orange,
  CRAYONS.blue,
  CRAYONS.green,
  CRAYONS.pink,
  CRAYONS.purple,
  CRAYONS.teal,
  CRAYONS.red,
];

// --- Icons (the app's crayon set, compiled for Satori) --------------------

const iconCache = new Map<string, Mark[]>();

export function SlideIcon({ name, size }: { name: string; size: number }) {
  const named = Object.hasOwn(ALIASES, name)
    ? ALIASES[name as keyof typeof ALIASES]
    : name;
  const key = (
    Object.hasOwn(DRAWINGS, named) ? named : "sparkles"
  ) as keyof typeof DRAWINGS;
  let marks = iconCache.get(key);
  if (!marks) {
    marks = compile(key, DRAWINGS[key]);
    iconCache.set(key, marks);
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="-1 -1 26 26"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {marks.map((m, i) => (
        <path
          key={i}
          d={m.d}
          fill={m.fill ?? "none"}
          fillRule={m.rule}
          stroke={m.stroke}
          strokeWidth={m.sw}
          strokeDasharray={m.dash}
          opacity={m.opacity}
          transform={m.t}
        />
      ))}
    </svg>
  );
}

/** A crayon icon, or a weather glyph for the weather words (snow, rain, sun). */
function AnyIcon({ name, size }: { name: string; size: number }) {
  // "sun" in the crayon set is the frowning no-shade sun: draw the weather one.
  return name === "snow" || name === "rain" || name === "sun" ? (
    <WeatherGlyph icon={name} size={size} />
  ) : (
    <SlideIcon name={name} size={size} />
  );
}

// --- Shared pieces -----------------------------------------------------------

export function Tape({
  left,
  top,
  width = 190,
  rotate = -4,
}: {
  left: number;
  top: number;
  width?: number;
  rotate?: number;
}) {
  return (
    <div
      style={{
        position: "absolute",
        left,
        top,
        width,
        height: 54,
        background: TAPE,
        transform: `rotate(${rotate}deg)`,
        display: "flex",
      }}
    />
  );
}

/** A hand-drawn arrow pointing right, for "Swipe". */
export function SwipeArrow({ color }: { color: string }) {
  return (
    <svg width={150} height={70} viewBox="0 0 150 70">
      <path
        d="M6 38 C 40 30, 80 44, 132 34"
        stroke={color}
        strokeWidth={9}
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M108 12 L 140 34 L 106 58"
        stroke={color}
        strokeWidth={9}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A two-pass crayon scribble underline. */
export function Scribble({ width, color }: { width: number; color: string }) {
  return (
    <svg width={width} height={34} viewBox={`0 0 ${width} 34`}>
      <path
        d={`M6 20 C ${width * 0.25} 8, ${width * 0.5} 30, ${width * 0.75} 14 S ${width - 20} 22, ${width - 6} 12`}
        stroke={color}
        strokeWidth={10}
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Where the card, its content and its footer sit: on the 4:5 feed slide,
 * and on the 9:16 Story frame (the Story echo). The content box ends
 * at least SPACE.l above the footer (64 px tall). On a Story, Instagram's own bars
 * cover the top 250 and the bottom 340 px (STORY_SAFE), so the words and
 * the footer stay between 254 and 1580; only the card's edge reaches
 * into the bars.
 */
const FOOTER = 64;
export const FRAME = {
  feed: {
    ...FEED,
    card: { top: 34, bottom: 48 },
    stripe: 120,
    content: { top: 92, bottom: 1350 - 92 - CONTENT.height },
    foot: 82,
  },
  story: {
    ...STORY,
    card: { top: 196, bottom: 1920 - STORY_SAFE.bottom - 34 },
    stripe: 282,
    content: { top: 254, bottom: 1920 - 254 - STORY_CONTENT.height },
    foot: 1920 - STORY_SAFE.bottom,
  },
} as const;
// The content box always ends SPACE.l above the footer's top.
for (const f of [FRAME.feed, FRAME.story])
  if (f.content.bottom !== f.foot + FOOTER + SPACE.l)
    throw new Error(
      "Slides: the content box must end SPACE.l above the footer",
    );

/**
 * Space between two groups: at least `min`, growing with the slide's spare
 * room up to `max`. With `max` left out it takes whatever is left (an
 * outer spacer, so a group sits centered). Every gap on a slide grows
 * alike, so spare room spreads evenly instead of pooling in one hole.
 */
export function Gap({ min = 0, max }: { min?: number; max?: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexGrow: 1,
        flexShrink: 0,
        flexBasis: `${min}px`,
        minHeight: min,
        ...(max != null ? { maxHeight: max } : {}),
      }}
    />
  );
}

/** Props every slide takes: its page count, and whether it's a Story frame. */
type Where = { page?: { n: number; of: number }; story?: boolean };

/** The paper card every slide sits on, with the brand and page count. */
export function Frame({
  children,
  page,
  color,
  story = false,
}: {
  children: ReactNode;
  page?: { n: number; of: number };
  color: string;
  story?: boolean;
}) {
  const f = story ? FRAME.story : FRAME.feed;
  return (
    <div
      style={{
        width: f.width,
        height: f.height,
        display: "flex",
        background: PAPER,
        fontFamily: "Gochi",
        color: INK,
        position: "relative",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 34,
          top: f.card.top,
          right: 48,
          bottom: f.card.bottom,
          display: "flex",
          border: `7px solid ${INK}`,
          borderRadius: "46px 20px 52px 18px",
          background: CARD,
          boxShadow: `12px 14px 0 ${INK}`,
        }}
      />
      {/* a crayon stripe down the left edge: this slide's color */}
      <div
        style={{
          position: "absolute",
          left: 34,
          top: f.stripe,
          width: 14,
          height: 220,
          background: color,
          borderRadius: 8,
          display: "flex",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 90,
          top: f.content.top,
          right: 100,
          bottom: f.content.bottom,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {children}
      </div>
      <div
        style={{
          position: "absolute",
          left: 86,
          bottom: f.foot,
          display: "flex",
          alignItems: "center",
          gap: 12,
          fontSize: 40,
          color: SOFT,
        }}
      >
        <WheelArt size={64} />
        <span>Park Roulette</span>
      </div>
      {page ? (
        <div
          style={{
            position: "absolute",
            right: 104,
            bottom: f.foot + 8,
            display: "flex",
            fontSize: 38,
            color: SOFT,
          }}
        >
          {`${page.n} / ${page.of}`}
        </div>
      ) : null}
    </div>
  );
}

/** Headline words in a wrapping row, one of them over a marker stroke. */
export function HeadlineWords({
  words,
  highlight,
  size,
}: {
  words: string;
  highlight: string;
  size: number;
}) {
  const want = highlight.toLowerCase().replace(/[^a-z0-9'-]/g, "");
  const parts = words.split(/\s+/);
  const clean = (w: string) => w.toLowerCase().replace(/[^a-z0-9'-]/g, "");
  const markAt = parts.findIndex((w) => clean(w) === want);
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        fontSize: size,
        lineHeight: HEADLINE.lineHeight,
        columnGap: size * HEADLINE.gap,
        width: balancedWidth(parts, size, size * HEADLINE.gap),
      }}
    >
      {parts.map((w, i) => {
        const hit = i === markAt;
        return (
          <div key={i} style={{ display: "flex", position: "relative" }}>
            {hit ? (
              <div
                style={{
                  position: "absolute",
                  left: -12,
                  right: -12,
                  bottom: size * 0.1,
                  height: size * 0.42,
                  background: MARKER,
                  transform: "rotate(-2deg)",
                  borderRadius: 10,
                  display: "flex",
                }}
              />
            ) : null}
            <span style={{ position: "relative" }}>{w}</span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Town names in lines we break ourselves (about 30 characters each, the
 * width of the card at 50 px), joined by " · " inside a line only, so no
 * line starts or ends on a dot and no town splits.
 */
export function townLines(towns: readonly string[], max = 30): string[] {
  const wrap = (limit: number) => {
    const lines: string[] = [];
    for (const t of towns) {
      const last = lines[lines.length - 1];
      if (last != null && `${last} · ${t}`.length <= limit)
        lines[lines.length - 1] = `${last} · ${t}`;
      else lines.push(t);
    }
    return lines;
  };
  // As many lines as the width needs, then as even as they'll go: never
  // one town alone under a full line ("Bend · Sisters · Sunriver /
  // Redmond" becomes "Bend · Sisters / Sunriver · Redmond").
  const n = wrap(max).length;
  const longest = Math.max(...towns.map((t) => t.length));
  for (let limit = longest; limit < max; limit++)
    if (wrap(limit).length === n) return wrap(limit);
  return wrap(max);
}

/** A line never breaks right before "&": it stays with the word before it. */
const keepAmp = (t: string) => t.replace(/ &/g, "\u00a0&");

/**
 * A width that wraps these words into balanced lines (never a last word
 * alone): the even share of their width per line, plus the widest word's
 * slack, capped at the card. Words are flex items here, so CSS balance
 * can't do it.
 */
function balancedWidth(
  words: string[],
  size: number,
  gap: number,
  max: number = CONTENT.width,
): number {
  // The font's own widths, no safety margin: this aims for balance, and
  // the box is never wider than the card, so nothing can overflow.
  const widths = words.map((w) => textWidth(w, size, 1));
  const linesAt = (box: number) => {
    let n = 1;
    let x = 0;
    for (const w of widths) {
      if (x && x + gap + w > box) {
        n++;
        x = w;
      } else x += (x ? gap : 0) + w;
    }
    return n;
  };
  const n = linesAt(max);
  if (n <= 1) return max;
  // The narrowest box that still wraps into the same number of lines.
  let box = Math.max(...widths);
  while (box < max && linesAt(box) > n) box += 4;
  return Math.min(max, box + 6);
}

/** The crayon park card: drawn when there's no checked photo. */
export function CrayonParkArt({
  width,
  height,
  seed = 0,
  ground = 0.64,
  sunTop,
}: {
  width: number;
  height: number;
  seed?: number;
  /** Where the grass starts, from the top (0 to 1). */
  ground?: number;
  /** The sun's top, px (default: near the top edge). */
  sunTop?: number;
}) {
  const g = height * ground;
  // The drawings scale with the width, or with the height on a short,
  // wide picture, so the playground's roof stays clear of the top edge
  // (and any tape on it) and the sun clear of the swings.
  const z = Math.min(width, height * 1.28);
  const sky = [CRAYONS.blue, CRAYONS.teal, CRAYONS.purple][seed % 3];
  const grass = tint(CRAYONS.green, 0.45);
  // The hill: highest mid-picture, dipping toward both edges.
  const dip = Math.round(height * 0.07);
  const hill = `M -10 ${g + dip} Q ${width / 2} ${g - dip} ${width + 10} ${g + dip}`;
  const skyTint = tint(sky, 0.14);
  const edge = Math.round(((g + dip) / height) * 100);
  return (
    <div
      style={{
        width,
        height,
        display: "flex",
        position: "relative",
        // Sky down to where the hill meets the edges, grass below it, so
        // a tilted frame's edge shows the right color at every corner.
        background: `linear-gradient(to bottom, ${skyTint} 0%, ${skyTint} ${edge}%, ${grass} ${edge}%, ${grass} 100%)`,
        overflow: "hidden",
      }}
    >
      {/* the hill, with its crayon line */}
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <path
          d={`${hill} L ${width + 10} ${height + 10} L -10 ${height + 10} Z`}
          fill={grass}
        />
        <path
          d={hill}
          fill="none"
          stroke={INK}
          strokeWidth={9}
          strokeLinecap="round"
        />
      </svg>
      <div
        style={{
          position: "absolute",
          right: width * 0.08,
          top: sunTop ?? height * 0.06,
          display: "flex",
        }}
      >
        <WeatherGlyph icon="sun" size={Math.round(z * 0.22)} />
      </div>
      <div
        style={{
          position: "absolute",
          left: width * 0.04,
          top: g - z * 0.22,
          display: "flex",
        }}
      >
        <SlideIcon name="park" size={Math.round(z * 0.24)} />
      </div>
      <div
        style={{
          position: "absolute",
          left: width / 2 - z * 0.22,
          top: g - z * 0.36,
          display: "flex",
        }}
      >
        <SlideIcon name="playground" size={Math.round(z * 0.46)} />
      </div>
      <div
        style={{
          position: "absolute",
          right: width * 0.03,
          top: g - z * 0.17,
          display: "flex",
        }}
      >
        <SlideIcon name="swings" size={Math.round(z * 0.2)} />
      </div>
    </div>
  );
}

/**
 * A checked photo, ready to draw: a data: URL already cut to its box
 * (render.tsx loadPhoto, by fit.ts photoFit), with its pixel size.
 */
export type SlidePhoto = { src: string; width: number; height: number };

/**
 * A photo filling its box, or the crayon card when there's none. (A
 * small photo isn't drawn here as a print: the slides lay a Print on
 * their paper instead, with no frame.)
 */
function Picture({
  photo,
  width,
  height,
  seed,
  ground,
  sunTop,
}: {
  photo: SlidePhoto | null;
  width: number;
  height: number;
  seed: number;
  ground?: number;
  sunTop?: number;
}) {
  if (photo && isPrint(photo, { width, height }))
    // The retired park post's full bleed only: a print on a crayon board.
    return (
      <div
        style={{
          width,
          height,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: tint(CRAYONS.yellow, 0.22),
        }}
      >
        <Print photo={photo} tilt={2} />
      </div>
    );
  return photo ? (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    <img
      src={photo.src}
      width={width}
      height={height}
      style={{ width, height, objectFit: "cover" }}
    />
  ) : (
    <CrayonParkArt
      width={width}
      height={height}
      seed={seed}
      ground={ground}
      sunTop={sunTop}
    />
  );
}

/**
 * A small photo as a print: near its own size (never past fit.ts
 * PHOTO_MAX_UPSCALE), on a paper mat with an ink edge and a shadow,
 * tilted, taped at two corners. `children` sit on it (a taped label, a
 * credit chip), placed against the print's own edges.
 */
function Print({
  photo,
  tilt,
  tapes = true,
  children,
}: {
  photo: SlidePhoto;
  tilt: number;
  tapes?: boolean;
  children?: ReactNode;
}) {
  const w = photo.width + 2 * (PRINT.mat + PRINT.border);
  const h = photo.height + 2 * (PRINT.mat + PRINT.border);
  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        flexShrink: 0,
        transform: `rotate(${tilt}deg)`,
      }}
    >
      <div
        style={{
          display: "flex",
          padding: PRINT.mat,
          background: CARD,
          border: `${PRINT.border}px solid ${INK}`,
          borderRadius: "12px 6px 14px 5px",
          boxShadow: `10px 12px 0 ${INK}`,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img
          src={photo.src}
          width={photo.width}
          height={photo.height}
          style={{ width: photo.width, height: photo.height }}
        />
      </div>
      {tapes ? <Tape left={-34} top={-8} width={110} rotate={-38} /> : null}
      {tapes ? (
        <Tape left={w - 76} top={h - 46} width={110} rotate={-38} />
      ) : null}
      {children}
    </div>
  );
}

// --- Feed slides -------------------------------------------------------------

/**
 * What the list is, and when: the context line in ink on a strip of
 * crayon-tinted tape ("This weekend"), and under it the date chip ("Nov
 * 28 to 29"), so the cover says it at a glance. The headline stays the
 * hero. Sizes come from fit.ts coverFit.
 */
function CoverLabel({
  kicker,
  date,
  color,
  width,
}: {
  kicker: string;
  date?: string;
  color: string;
  width: number;
}) {
  const fit = coverFit(kicker, date, width);
  const size = fit.label;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        gap: 20,
        maxWidth: width,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          position: "relative",
          padding: `2px ${COVER.labelPad}px 10px`,
          fontSize: size,
          lineHeight: 1.1,
          color: INK,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: size * 0.18,
            bottom: 2,
            // The slide's crayon, not the marker's yellow: the headline's
            // highlighted word stays the one marked thing on the cover.
            background: tint(color, 0.34),
            transform: "rotate(-2deg)",
            display: "flex",
          }}
        />
        {fit.lines.map((line) => (
          <span key={line} style={{ position: "relative" }}>
            {line}
          </span>
        ))}
      </div>
      {date ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            fontSize: fit.chip,
            padding: "4px 24px 10px 16px",
            border: `5px solid ${INK}`,
            borderRadius: "26px 18px 28px 16px",
            background: CARD,
          }}
        >
          <SlideIcon name="calendar" size={fit.chip} />
          <span>{date}</span>
        </div>
      ) : null}
    </div>
  );
}

function HeadlineSlide({
  s,
  page,
  story,
}: Where & {
  s: Extract<SlideSpec, { t: "headline" }>;
}) {
  const color = SLIDE_CRAYONS[0];
  const pair = !!(s.pairIcon && s.icon);
  const subLines = s.sub?.length ? townLines(s.sub) : [];
  const size = headlineFit(
    s.words,
    headlineBand(
      !!story,
      subLines.length,
      coverTopHeight(s.kicker, s.date, pair),
    ),
  );
  const swipe = s.swipe && !story;
  return (
    <Frame page={page} color={color} story={story}>
      <Gap />
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexShrink: 0,
          // A little lower than the other slides' tops, and the cluster
          // centers below that, so a grid crop toward the middle keeps
          // the label on most covers.
          marginTop: SPACE.m,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <CoverLabel
            kicker={s.kicker}
            date={s.date}
            color={color}
            width={coverLabelWidth(pair)}
          />
          {/* The date chip does the scribble's work: one mark up there, not two. */}
          {s.date ? null : (
            <div style={{ display: "flex", marginTop: SPACE.xs }}>
              <Scribble width={300} color={color} />
            </div>
          )}
        </div>
        {pair && s.icon ? (
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <AnyIcon name={s.icon} size={COVER.pairIcon} />
            <div
              style={{
                display: "flex",
                fontSize: COVER.plus,
                color: CRAYONS.red,
                marginTop: -10,
              }}
            >
              +
            </div>
            <AnyIcon name={s.pairIcon2 ?? "playground"} size={COVER.pairIcon} />
          </div>
        ) : (
          <AnyIcon name={s.icon ?? "spin"} size={COVER.icon} />
        )}
      </div>
      {/*
        The headline is as big as the band holds (fit.ts headlineFit), so
        short and long headlines fill the card alike. The label row and the
        headline stay one cluster (SPACE.l apart, growing to SPACE.xl);
        what's left spreads above the cluster and below it.
      */}
      <Gap min={SPACE.l} max={SPACE.xl} />
      <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
        <HeadlineWords words={s.words} highlight={s.highlight} size={size} />
        {subLines.length ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: HEADLINE.sub,
              color: SOFT,
              marginTop: SPACE.m,
              lineHeight: HEADLINE.subLineHeight,
            }}
          >
            {subLines.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
        ) : null}
      </div>
      <Gap min={SPACE.l} />
      {/* A swipe on a Story skips to the next account: no "Swipe" there. */}
      {swipe ? (
        <div
          style={{
            display: "flex",
            alignSelf: "flex-end",
            alignItems: "center",
            flexShrink: 0,
            height: HEADLINE.swipe,
            gap: 16,
            fontSize: 58,
          }}
        >
          <span>{COPY.swipe}</span>
          <SwipeArrow color={CRAYONS.red} />
        </div>
      ) : null}
    </Frame>
  );
}

function ItemSlide({
  s,
  page,
  story,
}: Where & {
  s: Extract<SlideSpec, { t: "item" }>;
}) {
  const color = SLIDE_CRAYONS[s.n % SLIDE_CRAYONS.length];
  const fit = story
    ? itemFit(s, {
        whats: [...STORY_TYPE.itemWhat, ...ITEM.what],
        names: [...STORY_TYPE.itemName, ...ITEM.name],
        height: STORY_CONTENT.height,
      })
    : itemFit(s);
  const chips = (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        flexShrink: 0,
        gap: SPACE.s,
      }}
    >
      {s.facts.map((f, i) => (
        <div
          key={i}
          style={{
            display: "flex",
            fontSize: 48,
            padding: "6px 22px 10px",
            border: `5px solid ${INK}`,
            borderRadius: "26px 18px 28px 16px",
            background: i === 0 ? tint(color, 0.22) : CARD,
          }}
        >
          {f}
        </div>
      ))}
    </div>
  );
  return (
    <Frame page={page} color={color} story={story}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            width: 120,
            height: 120,
            borderRadius: "50% 46% 52% 48%",
            border: `7px solid ${INK}`,
            background: tint(color, 0.35),
            fontSize: 76,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {String(s.n)}
        </div>
        <SlideIcon name={s.icon} size={250} />
      </div>
      {/*
        One block under the header: what it is, where and who, then the
        chips, kept together and centered. Spare room grows every gap at
        once: the ones between its parts up to their caps (SPACE.l before
        the venue, SPACE.xl before the chips), the rest above and below.
      */}
      <Gap />
      <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            fontSize: fit.name,
            lineHeight: 1.04,
            textWrap: "balance",
          }}
        >
          {keepAmp(s.name)}
        </div>
        <div style={{ display: "flex", flexShrink: 0, marginTop: 4 }}>
          <Scribble width={360} color={color} />
        </div>
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            fontSize: fit.what,
            lineHeight: 1.2,
            marginTop: ITEM.whatGap,
            textWrap: "balance",
          }}
        >
          {keepAmp(s.what)}
        </div>
      </div>
      {/* An event's where and who, as the roundup prints them. */}
      {s.place ? <Gap min={ITEM.placeGap} max={SPACE.l} /> : null}
      <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
        {s.place ? (
          <div
            style={{
              display: "flex",
              flexShrink: 0,
              fontSize: itemPlaceSize(fit.what),
              lineHeight: 1.15,
              textWrap: "balance",
            }}
          >
            {keepAmp(s.place)}
          </div>
        ) : null}
        {s.place && s.host ? (
          <div
            style={{
              display: "flex",
              flexShrink: 0,
              fontSize: itemHostSize(fit.what),
              color: HOST_GRAY,
              lineHeight: 1.15,
              marginTop: ITEM.hostGap,
              textWrap: "balance",
            }}
          >
            {keepAmp(`Hosted by ${s.host}`)}
          </div>
        ) : null}
      </div>
      {s.facts.length ? <Gap min={ITEM.chipsGap} max={SPACE.xl} /> : null}
      {s.facts.length ? chips : null}
      <Gap />
    </Frame>
  );
}

/**
 * One park pairing: the place, "+" the park, in big type; how far apart
 * (our own measure) as a chip; then the park's own trait under a
 * small label. The theme's icon and the playground meet in the top row.
 */
function PairSlide({
  s,
  page,
  story,
}: Where & {
  s: Extract<SlideSpec, { t: "pair" }>;
}) {
  const color = SLIDE_CRAYONS[s.n % SLIDE_CRAYONS.length];
  const copy = {
    place: s.place,
    park: s.park,
    chips: [s.apart],
    trait: s.trait,
  };
  // The carousel's own sizes (storySizes sets a Story frame's); a slide
  // stored without them fits itself.
  const fit =
    s.nameSize && s.body
      ? { name: s.nameSize, body: s.body }
      : pairFit(copy, story ? { height: STORY_CONTENT.height } : {});
  return (
    <Frame page={page} color={color} story={story}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          height: PAIR.header - 30,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 26 }}>
          <NumberBlob n={s.n} color={color} size={120} />
          <div style={{ display: "flex", fontSize: 54, color: SOFT }}>
            {s.town}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <AnyIcon name={s.icon} size={150} />
          <div
            style={{
              display: "flex",
              fontSize: 96,
              color: CRAYONS.red,
              marginTop: -10,
            }}
          >
            +
          </div>
          <AnyIcon name={s.anchorIcon ?? "playground"} size={150} />
        </div>
      </div>
      {/* Centered between the header and the footer: with one chip row on
          every slide, the names and chips only shift by a name line. */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          justifyContent: "center",
          paddingBottom: 40,
        }}
      >
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            width: CONTENT.width,
            fontSize: fit.name,
            lineHeight: 1.04,
            textWrap: "balance",
          }}
        >
          {keepAmp(s.place)}
        </div>
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            width: CONTENT.width,
            fontSize: fit.name,
            lineHeight: 1.04,
          }}
        >
          <div
            style={{
              display: "flex",
              flexShrink: 0,
              color: CRAYONS.red,
              width: fit.name * PAIR.plus,
            }}
          >
            +
          </div>
          <div
            style={{
              display: "flex",
              flexShrink: 1,
              width: CONTENT.width - fit.name * PAIR.plus,
              textWrap: "balance",
            }}
          >
            {keepAmp(s.park)}
          </div>
        </div>
        <div style={{ display: "flex", flexShrink: 0, marginTop: 4 }}>
          <Scribble width={360} color={color} />
        </div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            flexShrink: 0,
            gap: 16,
            marginTop: PAIR.chipsGap,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              fontSize: PAIR.chip,
              padding: "6px 22px 10px 14px",
              border: `5px solid ${INK}`,
              borderRadius: "26px 18px 28px 16px",
              background: tint(color, 0.3),
            }}
          >
            <SlideIcon name={s.walk ? "trail" : "car"} size={52} />
            <span>{s.apart}</span>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            fontSize: PAIR.label,
            color: SOFT,
            marginTop: PAIR.traitGap,
          }}
        >
          {s.label ?? "At the park"}
        </div>
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            fontSize: fit.body,
            lineHeight: 1.2,
            marginTop: 6,
            textWrap: "balance",
          }}
        >
          {keepAmp(s.trait)}
        </div>
      </div>
    </Frame>
  );
}

/** A number in a hand-drawn circle (the slide's place, or a step). */
export function NumberBlob({
  n,
  color,
  size,
}: {
  n: number;
  color: string;
  size: number;
}) {
  return (
    <div
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: "50% 46% 52% 48%",
        border: `${size > 80 ? 7 : 5}px solid ${INK}`,
        background: tint(color, 0.35),
        fontSize: Math.round(size * 0.62),
        lineHeight: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {String(n)}
    </div>
  );
}

function Chip({
  text,
  fill,
  size = 48,
}: {
  text: string;
  fill: string;
  size?: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        fontSize: size,
        padding: "6px 22px 10px",
        border: `5px solid ${INK}`,
        borderRadius: "26px 18px 28px 16px",
        background: fill,
      }}
    >
      {text}
    </div>
  );
}

/** The small line above a slide's title ("Idea 1 of 4"). */
function Kicker({ text }: { text: string }) {
  return (
    <div style={{ display: "flex", fontSize: 50, color: SOFT }}>{text}</div>
  );
}

/**
 * An "at home" idea, laid out like a recipe card: the place and ages, the
 * name, what you need, 2 or 3 numbered steps, then the payoff as the
 * ending, in its own starred box, and code's safety line last. Type sizes
 * come from fit.ts: the largest that fits this idea's words.
 */
function IdeaSlide({
  s,
  page,
  story,
}: Where & {
  s: Extract<SlideSpec, { t: "idea" }>;
}) {
  const color = SLIDE_CRAYONS[s.n % SLIDE_CRAYONS.length];
  const payoff = s.payoff ?? "";
  const fit = ideaFit(
    { ...s, payoff },
    s.body ? [s.body] : undefined,
    story ? STORY_CONTENT.height : undefined,
  );
  const body = fit.body;
  return (
    <Frame page={page} color={color} story={story}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          height: IDEA.header,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <Kicker text={`Idea ${s.n} of ${s.of}`} />
          <Chip text={s.ages} fill={tint(color, 0.3)} />
        </div>
        <AnyIcon name={s.icon} size={100} />
      </div>
      <div
        style={{
          display: "flex",
          fontSize: fit.title,
          lineHeight: 1.04,
          marginTop: 8,
        }}
      >
        {s.title}
      </div>
      <div style={{ display: "flex", flexShrink: 0, marginTop: -8 }}>
        <Scribble width={300} color={color} />
      </div>
      {/*
        The recipe under the title: what you need, the steps, the best
        part, the safety line. Each gap starts at its IDEA.gaps minimum and
        grows alike with spare room: the inner ones up to SPACE.xl (the
        safety line's to SPACE.l), the ones above and below the block
        without a cap, so the block sits centered in what's left.
      */}
      <Gap min={IDEA.gaps.need} />
      <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 16,
            background: tint(color, 0.12),
            border: `4px solid ${INK}`,
            borderRadius: "24px 16px 26px 14px",
            padding: `${IDEA.boxPad.top}px 24px ${IDEA.boxPad.bottom}px`,
          }}
        >
          <div
            style={{
              display: "flex",
              width: IDEA.needLabelW,
              flexShrink: 0,
              fontSize: 42,
              color: SOFT,
              marginTop: Math.round((body - 42) / 2) + 4,
            }}
          >
            You need
          </div>
          <div
            style={{
              display: "flex",
              fontSize: body,
              lineHeight: 1.18,
              flex: 1,
            }}
          >
            {s.need}
          </div>
        </div>
      </div>
      <Gap min={IDEA.gaps.steps} max={SPACE.xl} />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flexShrink: 0,
          gap: IDEA.step,
        }}
      >
        {s.steps.map((step, i) => (
          <div
            key={i}
            style={{ display: "flex", alignItems: "flex-start", gap: 20 }}
          >
            <NumberBlob n={i + 1} color={color} size={56} />
            <div
              style={{
                display: "flex",
                fontSize: body,
                lineHeight: 1.16,
                flex: 1,
              }}
            >
              {step}
            </div>
          </div>
        ))}
      </div>
      {payoff ? <Gap min={IDEA.gaps.payoff} max={SPACE.xl} /> : null}
      {payoff ? (
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            alignItems: "center",
            gap: 20,
            background: tint(color, 0.35),
            border: `6px solid ${INK}`,
            borderRadius: "30px 18px 34px 16px",
            boxShadow: `8px 10px 0 ${INK}`,
            padding: `${IDEA.boxPad.top}px 22px ${IDEA.boxPad.bottom}px`,
          }}
        >
          <SlideIcon name="star" size={60} />
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div
              style={{
                display: "flex",
                fontSize: 40,
                lineHeight: 1.1,
                color: SOFT,
              }}
            >
              {COPY.payoffLabel}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: body + 2,
                lineHeight: 1.16,
              }}
            >
              {payoff}
            </div>
          </div>
        </div>
      ) : null}
      {s.safety ? (
        <Gap min={payoff ? IDEA.gaps.safety : IDEA.gaps.payoff} max={SPACE.l} />
      ) : null}
      {s.safety ? (
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            alignItems: "center",
            gap: 14,
            fontSize: 46,
            background: tint(CRAYONS.yellow, 0.35),
            border: `4px solid ${INK}`,
            borderRadius: "20px 14px 22px 12px",
            padding: "8px 20px 12px",
          }}
        >
          <SlideIcon name="heads_up" size={52} />
          <span>{s.safety}</span>
        </div>
      ) : null}
      <Gap />
    </Frame>
  );
}

/**
 * One event of the roundup. Every event slide has the same fixed layout
 * (date block, title from the same line, the same chip row), so no event
 * stands out from the others.
 */
function EventSlide({
  s,
  page,
  story,
}: Where & {
  s: Extract<SlideSpec, { t: "event" }>;
}) {
  // One crayon a day, so a day's events read as a set.
  const color = SLIDE_CRAYONS[(s.tone ?? s.n) % SLIDE_CRAYONS.length];
  const place = placeLine(s.venue, s.town);
  const fit = eventFit(
    {
      title: s.title,
      desc: s.desc,
      place,
      chips: [...s.ages, ...(s.cost ? [s.cost] : [])],
      host: s.host,
      also: s.also,
    },
    s.body ? [s.body] : undefined,
    s.titleSize ? [s.titleSize] : undefined,
    story ? STORY_CONTENT.height : undefined,
  );
  return (
    <Frame page={page} color={color} story={story}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 40 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            width: 250,
            flexShrink: 0,
            border: `7px solid ${INK}`,
            borderRadius: "26px 16px 30px 14px",
            background: CARD,
            boxShadow: `8px 10px 0 ${INK}`,
            overflow: "hidden",
            transform: "rotate(-2deg)",
          }}
        >
          <div
            style={{
              display: "flex",
              width: "100%",
              justifyContent: "center",
              background: tint(color, 0.75),
              borderBottom: `6px solid ${INK}`,
              fontSize: 60,
              padding: "2px 0 6px",
            }}
          >
            {s.weekday}
          </div>
          <div style={{ display: "flex", fontSize: 68, padding: "6px 0 12px" }}>
            {s.date}
          </div>
        </div>
        {/* The time lines up with the date block's top on every slide. */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            // With "Also": both lines from the tile's top. Without: the
            // time alone, centered on the tile's height.
            ...(s.also
              ? { marginTop: 4 }
              : { height: DATE_TILE_HEIGHT, justifyContent: "center" }),
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: oneLine(s.time, TOP_ROW.time, TOP_ROW.width),
              lineHeight: 1.1,
            }}
          >
            {s.time}
          </div>
          {s.also ? (
            <div
              style={{
                display: "flex",
                fontSize: oneLine(s.also, TOP_ROW.also, TOP_ROW.width),
                color: SOFT,
                marginTop: 6,
              }}
            >
              {s.also}
            </div>
          ) : null}
        </div>
      </div>
      {/*
        One connected block under the date and time: what it is (title,
        scribble, descriptor), a short rule, then where and for whom (venue,
        host, chips). The gaps around the rule and before the chips start
        at their EVENT minimums and grow with spare room (a Story frame's
        tall card); past their caps the block sits centered between the
        header and the footer.
      */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          position: "absolute",
          left: 0,
          right: 0,
          top: EVENT.top,
          bottom: EVENT.foot,
        }}
      >
        <Gap />
        {/*
          Words as items, broken only at spaces ("Sing-Along" never splits
          at its hyphen; the font has no non-breaking hyphen), in balanced
          lines no wider than the title measure.
        */}
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            flexWrap: "wrap",
            width: balancedWidth(
              keepAmp(s.title).split(/ +/),
              fit.title,
              fit.title * 0.24,
              EVENT.titleWidth,
            ),
            fontSize: fit.title,
            lineHeight: 1.06,
            columnGap: fit.title * 0.24,
          }}
        >
          {keepAmp(s.title)
            .split(/ +/)
            .map((w, i) => (
              <span key={i}>{w}</span>
            ))}
        </div>
        <div style={{ display: "flex", flexShrink: 0, marginTop: -2 }}>
          <Scribble width={340} color={color} />
        </div>
        {s.desc ? (
          <div
            style={{
              display: "flex",
              flexShrink: 0,
              fontSize: fit.body,
              lineHeight: 1.2,
              marginTop: EVENT.descGap,
              textWrap: "balance",
            }}
          >
            {keepAmp(s.desc)}
          </div>
        ) : null}
        <Gap min={EVENT.ruleGap} max={SPACE.xl} />
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            width: 120,
            height: 6,
            borderRadius: 3,
            background: tint(SOFT, 0.45),
          }}
        />
        <Gap min={EVENT.rule - 6} max={SPACE.l} />
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            fontSize: venueSize(fit.body),
            lineHeight: 1.15,
            textWrap: "balance",
          }}
        >
          {keepAmp(place)}
        </div>
        {s.host ? (
          <div
            style={{
              display: "flex",
              flexShrink: 0,
              fontSize: hostSize(fit.body),
              color: HOST_GRAY,
              marginTop: EVENT.hostGap,
              lineHeight: 1.15,
              textWrap: "balance",
            }}
          >
            {keepAmp(`Hosted by ${s.host}`)}
          </div>
        ) : null}
        <Gap min={EVENT.chipGap} max={SPACE.l} />
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            flexWrap: "wrap",
            alignItems: "center",
            gap: 18,
          }}
        >
          {s.ages.map((a) => (
            <Chip key={a} text={a} fill={tint(color, 0.3)} size={EVENT.chip} />
          ))}
          {s.cost ? <Chip text={s.cost} fill={CARD} size={EVENT.chip} /> : null}
        </div>
        <Gap />
      </div>
    </Frame>
  );
}

function CtaSlide({
  s,
  page,
  story,
}: Where & {
  s: Extract<SlideSpec, { t: "cta" }>;
}) {
  // A Story has no comments (and a Story reply only answers PICK): its
  // close points at the bio link instead.
  const cta = story && s.cta === COPY.commentSlide ? COPY.bio : s.cta;
  return (
    <Frame page={page} color={CRAYONS.blue} story={story}>
      {/*
        The close is one group centered on the card, feed and Story alike:
        icon, line, link, tagline, fine print, then the button under them,
        a group's gap (SPACE.l, growing to SPACE.xl) below the words.
      */}
      <Gap />
      <div style={{ display: "flex", flexShrink: 0, justifyContent: "center" }}>
        <SlideIcon name={s.icon ?? "mail"} size={s.url ? 190 : 230} />
      </div>
      <div
        style={{
          display: "flex",
          fontSize: s.url ? 84 : s.line.length > 30 ? 84 : 120,
          lineHeight: 1.1,
          textAlign: "center",
          justifyContent: "center",
          flexShrink: 0,
          marginTop: SPACE.m,
        }}
      >
        {s.line}
      </div>
      {s.url ? (
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            fontSize: 66,
            whiteSpace: "nowrap",
            marginTop: 6,
          }}
        >
          <span
            style={{
              borderBottom: `6px solid ${CRAYONS.blue}`,
              paddingBottom: 2,
            }}
          >
            {s.url}
          </span>
        </div>
      ) : null}
      {s.sub ? (
        <div
          style={{
            display: "flex",
            fontSize: 58,
            color: SOFT,
            justifyContent: "center",
            textAlign: "center",
            textWrap: "balance",
            flexShrink: 0,
            marginTop: SPACE.m,
          }}
        >
          {s.sub}
        </div>
      ) : null}
      {s.fine ? (
        <div
          style={{
            display: "flex",
            fontSize: 40,
            color: SOFT,
            justifyContent: "center",
            textAlign: "center",
            textWrap: "balance",
            flexShrink: 0,
            marginTop: SPACE.s,
          }}
        >
          {s.fine}
        </div>
      ) : null}
      <Gap min={SPACE.l} max={SPACE.xl} />
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          alignSelf: "center",
          fontSize: 56,
          background: CRAYONS.yellow,
          border: `7px solid ${INK}`,
          borderRadius: "34px 22px 38px 20px",
          boxShadow: `8px 10px 0 ${INK}`,
          padding: "18px 40px 24px",
          textAlign: "center",
        }}
      >
        {cta}
      </div>
      <Gap />
    </Frame>
  );
}

function WeatherSlide({
  s,
  page,
  story,
}: Where & {
  s: Extract<SlideSpec, { t: "weather" }>;
}) {
  const colors = [CRAYONS.orange, CRAYONS.blue, CRAYONS.green];
  return (
    <Frame page={page} color={CRAYONS.teal} story={story}>
      <div style={{ display: "flex", fontSize: 96, marginTop: 10 }}>
        {s.title}
      </div>
      <div style={{ display: "flex" }}>
        <Scribble width={420} color={CRAYONS.teal} />
      </div>
      {/* The forecast and its source, one group centered under the title. */}
      <Gap min={SPACE.l} />
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          // One height for every day's card, tops and feet in line.
          alignItems: "stretch",
          justifyContent: "space-between",
        }}
      >
        {s.days.slice(0, 3).map((d, i) => (
          <DayCard key={d.label} d={d} color={colors[i]} width={282} tall />
        ))}
      </div>
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          fontSize: 42,
          color: SOFT,
          marginTop: SPACE.l,
        }}
      >
        Forecast: National Weather Service, Bend
      </div>
      <Gap min={SPACE.l} />
    </Frame>
  );
}

/**
 * The crayon card's sky for a park: the same on Thursday's teaser and
 * Friday's Story.
 */
function parkSeed(park: string): number {
  let n = 0;
  for (const ch of park) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  return n;
}

/** A photo's credit, small and right-aligned under the picture (feed). */
function CreditLine({ credit, width }: { credit: string; width: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexShrink: 0,
        width,
        alignSelf: "center",
        justifyContent: "flex-end",
        fontSize: PARK_PICK.credit.size,
        lineHeight: 1.25,
        color: SOFT,
        // Under the picture's shadow (12 px), then a small gap.
        marginTop: 12 + PARK_PICK.credit.gap,
      }}
    >
      {credit}
    </div>
  );
}

/**
 * The teaser's park slide: the picture (the checked photo filling its
 * box, the crayon card, or a small photo laid on the paper as a print),
 * the credit under it, "This week's pick", the park and town, and why.
 */
function ParkSlide({
  s,
  photo,
  page,
  story,
}: Where & {
  s: Extract<SlideSpec, { t: "park" }>;
  photo: SlidePhoto | null;
}) {
  const w = PARK_PICK.width;
  const credit = photo && s.photo?.credit ? s.photo.credit : null;
  const boxes = parkPickBoxes(s, !!story);
  const filled = photo ? filledBox(photo, boxes) : null;
  const print = photo && !filled ? photo : null;
  // The Story frame's taller card gives the picture the room; long words
  // take it back (fit.ts parkPickFit), so nothing overprints. A shorter
  // picture (a smaller photo, a print) gives the words more.
  const fit = parkPickFit(s, {
    story: !!story,
    credit: !!credit,
    // A print takes only its own height (and its credit under it).
    picture: filled?.height ?? (print ? printHeight(print) : undefined),
  });
  const h = fit.picture;
  // A picture shorter than the tallest leaves room: it's shared above the
  // picture and under the words (the Story frame always centers).
  const loose = !!story || h < PARK_PICK.picture.feed;
  const printW = print ? print.width + 2 * (PRINT.mat + PRINT.border) : w;
  return (
    <Frame page={page} color={CRAYONS.green} story={story}>
      {/* On a Story frame the picture and its words sit centered on the card. */}
      {print ? (
        // A small photo: no frame, just the print on the card's paper.
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            width: w,
            height: h,
            alignSelf: "center",
            alignItems: "center",
            justifyContent: "center",
            ...(loose ? { marginTop: "auto" } : {}),
          }}
        >
          <Print photo={print} tilt={-3} />
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            position: "relative",
            flexShrink: 0,
            alignSelf: "center",
            ...(loose ? { marginTop: "auto" } : {}),
          }}
        >
          <div
            style={{
              display: "flex",
              border: `7px solid ${INK}`,
              borderRadius: "26px 14px 30px 12px",
              overflow: "hidden",
              transform: "rotate(-1.5deg)",
              boxShadow: `10px 12px 0 ${INK}`,
            }}
          >
            <Picture
              photo={filled ? photo : null}
              width={w}
              height={h}
              seed={parkSeed(s.park)}
            />
          </div>
          <Tape left={w / 2 - 95} top={-26} />
        </div>
      )}
      {/* Under the picture, right-aligned to its right edge (a print's too). */}
      {credit ? <CreditLine credit={credit} width={printW} /> : null}
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          fontSize: PARK_PICK.label,
          color: SOFT,
          // Clear of the tilted photo's low corner.
          marginTop: SPACE.l,
        }}
      >
        This week&apos;s pick
      </div>
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          fontSize: fit.name,
          lineHeight: 1.04,
          textWrap: "balance",
        }}
      >
        {`${s.park}, ${s.town}`}
      </div>
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          fontSize: fit.why,
          lineHeight: 1.2,
          marginTop: 12,
          textWrap: "balance",
          ...(loose ? { marginBottom: "auto" } : {}),
        }}
      >
        {s.why}
      </div>
    </Frame>
  );
}

// --- The retired park post, and the Story ---------------------------------------

/**
 * The retired Monday park post (its old rows still draw, and echo): the
 * checked photo (or the crayon park card) full bleed, a taped crayon
 * label, and the credit only when the photo itself is drawn. A preview of
 * an old one redrawn now shows its 1024 px photo as a print (its stored
 * slides are untouched).
 */
function ParkCardSlide({
  s,
  photo,
  story,
}: {
  s: Extract<SlideSpec, { t: "parkcard" }>;
  photo: SlidePhoto | null;
  story?: boolean;
}) {
  if (story) return <ParkCardStory s={s} photo={photo} />;
  const credit = photo ? s.photo?.credit : null;
  return (
    <div
      style={{
        width: FEED.width,
        height: FEED.height,
        display: "flex",
        position: "relative",
        fontFamily: "Gochi",
        color: INK,
        background: PAPER,
      }}
    >
      <Picture photo={photo} width={FEED.width} height={FEED.height} seed={0} />
      {/*
        The label, and the credit SPACE.m under it, as one column on the
        photo's foot. Without a credit the label keeps its place, about
        150 px up from the foot.
      */}
      <div
        style={{
          position: "absolute",
          left: 70,
          right: 70,
          bottom: credit ? 70 : 150,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
        }}
      >
        <ParkLabel park={s.park} town={s.town} />
        {credit ? (
          <div
            style={{
              display: "flex",
              // Clear of the tilted label's low corner and its shadow.
              marginTop: SPACE.m + LABEL_TILT,
              fontSize: 36,
              background: "rgba(255, 253, 247, 0.92)",
              border: `4px solid ${INK}`,
              borderRadius: 16,
              padding: "4px 16px 8px",
            }}
          >
            {credit}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * How far the park label's tilt (-2 degrees across about 940 px) and its
 * 14 px shadow reach below its box.
 */
const LABEL_TILT = 30;

/** The park post's taped label: the name (one line, or two balanced) and the town. */
function ParkLabel({ park, town }: { park: string; town: string }) {
  // The label's inner width: the card less its sides, border and padding.
  const inner = 1080 - 2 * 70 - 2 * 7 - 2 * 30;
  const size =
    [100, 92, 84].find((z) => lines(park, z, inner) === 1) ??
    [80, 72, 64].find((z) => lines(park, z, inner) <= 2) ??
    64;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        alignSelf: "stretch",
        background: CARD,
        border: `7px solid ${INK}`,
        borderRadius: "40px 18px 46px 16px",
        boxShadow: `12px 14px 0 ${INK}`,
        padding: "22px 30px 28px",
        transform: "rotate(-2deg)",
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize: size,
          lineHeight: 1.08,
          textAlign: "center",
          justifyContent: "center",
          textWrap: "balance",
        }}
      >
        {keepAmp(park)}
      </div>
      <div
        style={{
          display: "flex",
          fontSize: 56,
          lineHeight: 1.2,
          color: SOFT,
          marginTop: SPACE.xs,
        }}
      >
        {`${town}, Oregon`}
      </div>
    </div>
  );
}

/**
 * The park post on a Story frame: the photo (or the crayon card) fills the
 * top of the frame at about the feed's own scale (the catalog photos are
 * landscape: a full 9:16 bleed would blow them up), and the same taped
 * label sits across its foot, with the credit under it, all above the
 * band Instagram draws over the bottom.
 */
const PARKCARD_STORY = { picture: 1400 } as const;

function ParkCardStory({
  s,
  photo,
}: {
  s: Extract<SlideSpec, { t: "parkcard" }>;
  photo: SlidePhoto | null;
}) {
  return (
    <div
      style={{
        width: STORY.width,
        height: STORY.height,
        display: "flex",
        position: "relative",
        fontFamily: "Gochi",
        color: INK,
        background: PAPER,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          display: "flex",
          borderBottom: `7px solid ${INK}`,
        }}
      >
        <Picture
          photo={photo}
          width={STORY.width}
          height={PARKCARD_STORY.picture}
          seed={0}
          // Below Instagram's own top bar and its close button.
          sunTop={300}
        />
      </div>
      {/*
        The label across the picture's foot, the credit SPACE.m under it,
        one column whose foot rests on Instagram's reply bar (STORY_SAFE),
        so a two-line name grows up the picture, never under the bar.
      */}
      <div
        style={{
          position: "absolute",
          left: 70,
          right: 70,
          // Without a credit the tilted label is last: its corner and
          // shadow need the room too.
          bottom:
            STORY.height -
            STORY_SAFE.bottom +
            (photo && s.photo?.credit ? 0 : LABEL_TILT),
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        <ParkLabel park={s.park} town={s.town} />
        {photo && s.photo?.credit ? (
          <div
            style={{
              display: "flex",
              marginTop: SPACE.m + LABEL_TILT,
              fontSize: 36,
              color: SOFT,
            }}
          >
            {s.photo.credit}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function DayCard({
  d,
  color,
  width,
  tall = false,
}: {
  d: Extract<SlideSpec, { t: "story" }>["days"][number];
  color: string;
  width: number;
  /** On a Story frame's taller card: a bigger glyph and more air. */
  tall?: boolean;
}) {
  const ok = !d.missing && d.high != null;
  const pop = ok && d.precip != null && d.precip >= 20 ? d.precip : null;
  const big = width > 320;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        width,
        background: CARD,
        border: `6px solid ${INK}`,
        borderRadius: "34px 18px 38px 16px",
        boxShadow: `6px 8px 0 ${INK}`,
        padding: tall ? "24px 8px 34px" : "10px 8px 18px",
        gap: tall ? 10 : 0,
      }}
    >
      <div style={{ display: "flex", fontSize: big || tall ? 58 : 52 }}>
        {d.label}
      </div>
      <div style={{ display: "flex", marginTop: -6 }}>
        <Scribble width={160} color={color} />
      </div>
      <WeatherGlyph
        icon={ok ? (d.icon as WeatherIcon) : "unknown"}
        size={tall ? 200 : big ? 140 : 150}
      />
      <div
        style={{
          display: "flex",
          fontSize: big ? 44 : 40,
          textAlign: "center",
          justifyContent: "center",
        }}
      >
        {ok ? d.condition : "No forecast yet"}
      </div>
      {ok ? (
        <div style={{ display: "flex", fontSize: big ? 58 : tall ? 68 : 62 }}>
          {`${d.high}°${d.low != null ? ` / ${d.low}°` : ""}`}
        </div>
      ) : null}
      {pop != null ? (
        <div style={{ display: "flex", fontSize: 34, color: SOFT }}>
          {`${pop}% ${d.icon === "snow" ? "snow" : "rain"}`}
        </div>
      ) : null}
    </div>
  );
}

/** One day in the Weekend Pick's forecast box (fit.ts STORY_PICK.forecast). */
function StoryDay({
  d,
  color,
  cond,
}: {
  d: Extract<SlideSpec, { t: "story" }>["days"][number];
  color: string;
  /** The box's condition size (fit.ts storyCondSize). */
  cond: number;
}) {
  const F = STORY_PICK.forecast;
  const ok = !d.missing && d.high != null;
  const line = storyCondLine(d);
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        width: F.half,
        lineHeight: F.lineHeight,
      }}
    >
      <div style={{ display: "flex", fontSize: F.label }}>{d.label}</div>
      <div style={{ display: "flex", marginTop: -10, height: F.scribble }}>
        <Scribble width={150} color={color} />
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          height: F.glyph,
          marginTop: F.gap,
        }}
      >
        <WeatherGlyph
          icon={ok ? (d.icon as WeatherIcon) : "unknown"}
          size={F.glyph}
        />
        {ok ? (
          <div style={{ display: "flex", fontSize: F.temp }}>
            {`${d.high}°${d.low != null ? ` / ${d.low}°` : ""}`}
          </div>
        ) : null}
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          textAlign: "center",
          textWrap: "balance",
          fontSize: cond,
          marginTop: F.gap,
        }}
      >
        {line.pop ? `${line.cond}, ` : line.cond}
        {line.pop ? (
          <span
            style={{
              color: SOFT,
              fontSize: Math.min(cond, F.pop),
              marginLeft: 8,
            }}
          >
            {line.pop}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** The weekend in one doodle box: a half per day, a crayon line between. */
function StoryForecast({
  days,
  height,
}: {
  days: Extract<SlideSpec, { t: "story" }>["days"];
  height: number;
}) {
  const cond = storyCondSize(days);
  return (
    <div
      style={{
        display: "flex",
        flexShrink: 0,
        width: STORY_PICK.width,
        height,
        alignItems: "flex-start",
        justifyContent: "space-around",
        background: CARD,
        border: `6px solid ${INK}`,
        borderRadius: "34px 18px 38px 16px",
        boxShadow: `6px 8px 0 ${INK}`,
        padding: "16px 24px",
      }}
    >
      {days.map((d, i) => [
        i ? (
          // The crayon line between the days.
          <div
            key={`line-${d.label}`}
            style={{
              display: "flex",
              alignSelf: "stretch",
              width: 6,
              margin: "6px 11px",
              borderRadius: 4,
              background: tint(CRAYONS.orange, 0.7),
              transform: "rotate(1.5deg)",
            }}
          />
        ) : null,
        <StoryDay
          key={d.label}
          d={d}
          color={i ? CRAYONS.green : CRAYONS.blue}
          cond={cond}
        />,
      ])}
    </div>
  );
}

/**
 * The "Weekend Pick" label, taped across the picture's corner (on a
 * print, half off its top edge, so it covers less of a small photo).
 */
function PickLabel({ print = false }: { print?: boolean }) {
  const size = print ? STORY_PICK.printLabel : STORY_PICK.label;
  // On a print: flush with its left edge, half above its top, so it
  // covers only a sliver of the photo.
  const height = size * 1.1 + 16;
  return (
    <div
      style={{
        position: "absolute",
        left: print ? 0 : 22,
        top: print ? -Math.round(height / 2) : 18,
        display: "flex",
        padding: "4px 30px 12px",
        fontSize: size,
        lineHeight: 1.1,
        // Opaque enough to read over a photo; corner tapes stay sheer.
        background: LABEL_TAPE,
        transform: "rotate(-3deg)",
      }}
    >
      {COPY.storyKicker}
    </div>
  );
}

/** The credit on a small paper chip over the picture's low right corner. */
function CreditChip({
  credit,
  print = false,
}: {
  credit: string;
  print?: boolean;
}) {
  return (
    <div
      style={{
        position: "absolute",
        right: 30,
        bottom: -20,
        display: "flex",
        fontSize: print ? 24 : 26,
        lineHeight: 1.2,
        color: SOFT,
        background: PAPER,
        border: `3px solid ${INK}`,
        borderRadius: 10,
        padding: "2px 12px 4px",
        transform: "rotate(-2deg)",
      }}
    >
      {credit}
    </div>
  );
}

/**
 * Friday's Weekend Pick Story, all of it inside STORY_SAFE (clear of
 * Instagram's top bar and reply bar): the picture with "Weekend Pick"
 * taped on its corner and the credit on a chip, the park, the weekend in
 * one forecast box, then the invite and the reply button. The picture
 * takes the room the words leave (fit.ts storyPickFit). A small photo is
 * laid straight on the paper as a print; one that would be under half
 * the band's width isn't worth it, and the crayon card goes instead.
 */
function StorySlide({
  s,
  photo,
}: {
  s: Extract<SlideSpec, { t: "story" }>;
  photo: SlidePhoto | null;
}) {
  const P = STORY_PICK;
  const fit = storyPickFit(s);
  if (!fit.fits)
    console.warn(
      `Weekend Pick Story: "${s.park}" and its forecast overflow the safe band`,
    );
  const days = s.days.slice(0, 2);
  const box = { width: P.width, height: fit.picture };
  const fills = photo && !isPrint(photo, box) ? photo : null;
  const print = photo && !fills && storyShowsPhoto(photo, box) ? photo : null;
  const credit = (fills || print) && s.photo?.credit ? s.photo.credit : null;
  return (
    <div
      style={{
        width: STORY.width,
        height: STORY.height,
        display: "flex",
        position: "relative",
        background: PAPER,
        fontFamily: "Gochi",
        color: INK,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: STORY_SAFE.top,
          bottom: STORY.height - STORY_SAFE.bottom,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        {print ? (
          <div
            style={{
              display: "flex",
              flexShrink: 0,
              width: box.width,
              height: box.height + P.pictureChrome,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Print photo={print} tilt={0} tapes={false}>
              <PickLabel print />
              {credit ? <CreditChip credit={credit} print /> : null}
            </Print>
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              position: "relative",
              flexShrink: 0,
              marginTop: P.tilt,
              marginBottom: P.pictureChrome - 14 - P.tilt,
            }}
          >
            <div
              style={{
                display: "flex",
                border: `7px solid ${INK}`,
                borderRadius: "26px 14px 30px 12px",
                overflow: "hidden",
                transform: "rotate(1.5deg)",
                boxShadow: `10px 12px 0 ${INK}`,
              }}
            >
              <Picture
                photo={fills}
                width={box.width}
                height={box.height}
                seed={parkSeed(s.park)}
              />
            </div>
            <PickLabel />
            {credit ? <CreditChip credit={credit} /> : null}
          </div>
        )}
        <Gap min={SPACE.l} max={SPACE.xl} />
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            width: P.width,
            justifyContent: "center",
            textAlign: "center",
            textWrap: "balance",
            fontSize: fit.name,
            lineHeight: P.nameLineHeight,
          }}
        >
          {keepAmp(s.park)}
        </div>
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            fontSize: P.town,
            lineHeight: 1.2,
            color: SOFT,
            marginTop: SPACE.xs,
          }}
        >
          {`${s.town}, Oregon`}
        </div>
        {days.length ? <Gap min={SPACE.l} max={SPACE.xl} /> : null}
        {days.length ? (
          <StoryForecast days={days} height={fit.forecast} />
        ) : null}
        <Gap min={SPACE.l} max={SPACE.xl} />
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            fontSize: P.line,
            lineHeight: 1.2,
          }}
        >
          {COPY.story}
        </div>
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            marginTop: SPACE.s,
            fontSize: P.button,
            lineHeight: 1.2,
            background: CRAYONS.yellow,
            border: `7px solid ${INK}`,
            borderRadius: "40px 24px 44px 22px",
            boxShadow: `8px 10px 0 ${INK}`,
            padding: "6px 56px 16px",
          }}
        >
          {s.cta}
        </div>
        {/* Air above the reply bar. */}
        <Gap min={SPACE.m} />
      </div>
    </div>
  );
}

// --- One entry point -----------------------------------------------------------

/**
 * A slide's pixel size: Stories 9:16, everything else 4:5, and any slide
 * drawn as a Story frame (the Story echo) 9:16.
 */
export function slideSize(
  s: SlideSpec,
  frame: SlideFrame = "feed",
): { width: number; height: number } {
  return s.t === "story" || frame === "story" ? { ...STORY } : { ...FEED };
}

/** How a slide is drawn: as the feed post's slide, or as a Story frame. */
export type SlideFrame = "feed" | "story";

/**
 * The boxes slide `i`'s photo may fill, in px and tallest first, as the
 * slide will lay them out, or null for a slide with no picture. The photo
 * is cut for exactly one of them, or as a print (render.tsx loadPhoto).
 */
export function photoBox(
  slides: SlideSpec[],
  i: number,
  frame: SlideFrame = "feed",
): Box[] | null {
  const story = frame === "story";
  const s = story ? storySizes(slides)[i] : slides[i];
  switch (s?.t) {
    case "park":
      return parkPickBoxes(s, story);
    case "story":
      return storyPickBoxes(s);
    case "parkcard":
      return story
        ? [{ width: STORY.width, height: PARKCARD_STORY.picture }]
        : [{ width: FEED.width, height: FEED.height }];
    default:
      return null;
  }
}

/**
 * A carousel's slides with their Story-frame type sizes: one body (and
 * one event title) for the whole set, as on the feed, but the largest
 * that fits the taller Story card, never smaller than the feed's.
 */
export function storySizes(slides: SlideSpec[]): SlideSpec[] {
  const ideas = slides.flatMap((s) => (s.t === "idea" ? [s] : []));
  const events = slides.flatMap((s) => (s.t === "event" ? [s] : []));
  const ideaCopy = (s: Extract<SlideSpec, { t: "idea" }>) => ({
    ...s,
    payoff: s.payoff ?? "",
  });
  const ideaBody = commonBody(
    ideas.map((s) =>
      ideaFit(
        ideaCopy(s),
        [
          ...STORY_TYPE.ideaBody,
          ...IDEA.body.filter((b) => b >= (s.body ?? 0)),
        ],
        STORY_CONTENT.height,
      ),
    ),
  );
  const eventCopy = (s: Extract<SlideSpec, { t: "event" }>) => ({
    title: s.title,
    desc: s.desc,
    place: placeLine(s.venue, s.town),
    chips: [...s.ages, ...(s.cost ? [s.cost] : [])],
    host: s.host,
    also: s.also,
  });
  const atLeast = (ladder: readonly number[], floor?: number) =>
    ladder.filter((v) => v >= (floor ?? 0));
  const eventBody = commonBody(
    events.map((s) =>
      eventFit(
        eventCopy(s),
        [...STORY_TYPE.eventBody, ...atLeast(EVENT.body, s.body)],
        [...STORY_TYPE.eventTitle, ...atLeast(EVENT.title, s.titleSize)],
        STORY_CONTENT.height,
      ),
    ),
  );
  const eventTitle =
    eventBody === undefined
      ? undefined
      : Math.min(
          ...events.map(
            (s) =>
              eventFit(
                eventCopy(s),
                [eventBody],
                [
                  ...STORY_TYPE.eventTitle,
                  ...atLeast(EVENT.title, s.titleSize),
                ],
                STORY_CONTENT.height,
              ).title,
          ),
        );
  const pairs = slides.flatMap((s) => (s.t === "pair" ? [s] : []));
  const pairCopy = (s: Extract<SlideSpec, { t: "pair" }>) => ({
    place: s.place,
    park: s.park,
    chips: [s.apart],
    trait: s.trait,
  });
  const pairBody = commonBody(
    pairs.map((s) =>
      pairFit(pairCopy(s), {
        names: [...STORY_PAIR.name, ...atLeast(PAIR.name, s.nameSize)],
        bodies: [...STORY_PAIR.body, ...atLeast(PAIR.body, s.body)],
        height: STORY_CONTENT.height,
      }),
    ),
  );
  const pairName =
    pairBody === undefined
      ? undefined
      : Math.min(
          ...pairs.map(
            (s) =>
              pairFit(pairCopy(s), {
                names: [...STORY_PAIR.name, ...atLeast(PAIR.name, s.nameSize)],
                bodies: [pairBody],
                height: STORY_CONTENT.height,
              }).name,
          ),
        );
  return slides.map((s) =>
    s.t === "pair" && pairBody !== undefined
      ? { ...s, body: pairBody, nameSize: pairName }
      : s.t === "idea" && ideaBody !== undefined
        ? { ...s, body: ideaBody }
        : s.t === "event" && eventBody !== undefined
          ? { ...s, body: eventBody, titleSize: eventTitle }
          : s,
  );
}

/**
 * Draw slide `i` of `slides`. `photo` is a data: URL of the checked photo
 * the slide names (null draws the crayon card, with no credit). `frame`
 * "story" draws the same slide re-laid out for a 9:16 Story frame (the
 * Story echo): the same words and picture, a taller card.
 */
export function Slide({
  slides,
  i,
  photo,
  frame = "feed",
}: {
  slides: SlideSpec[];
  i: number;
  photo: SlidePhoto | null;
  frame?: SlideFrame;
}) {
  const story = frame === "story";
  const s = story ? storySizes(slides)[i] : slides[i];
  const page = slides.length > 1 ? { n: i + 1, of: slides.length } : undefined;
  const w = { page, story };
  switch (s.t) {
    case "newsteaser":
      return <NewsTeaserSlide s={s} {...w} />;
    case "newsdetail":
      return <NewsDetailSlide s={s} {...w} />;
    case "newsclose":
      return <NewsCloseSlide s={s} {...w} />;
    case "headline":
      return <HeadlineSlide s={s} {...w} />;
    case "item":
      return <ItemSlide s={s} {...w} />;
    case "pair":
      return <PairSlide s={s} {...w} />;
    case "idea":
      return <IdeaSlide s={s} {...w} />;
    case "event":
      return <EventSlide s={s} {...w} />;
    case "cta":
      return <CtaSlide s={s} {...w} />;
    case "weather":
      return <WeatherSlide s={s} {...w} />;
    case "park":
      return <ParkSlide s={s} photo={photo} {...w} />;
    case "parkcard":
      return <ParkCardSlide s={s} photo={photo} story={story} />;
    case "story":
      return <StorySlide s={s} photo={photo} />;
  }
}
