import { ImageResponse } from "next/og";
import { WheelArt } from "@/components/me/brand-art";
import { handFont } from "@/components/me/og-card";
import {
  Scribble,
  Temp,
  WeatherGlyph,
  type WeatherIcon,
} from "@/components/news/WeatherCard";
import { CRAYONS as C } from "@/lib/crayons";
import { namesTown } from "@/lib/weekend-pick";

/**
 * The Friday "Weekend Pick" text's picture (MMS), 1080 x 1080. Messages
 * shows it about 260pt wide, so every word here is at least 40 px and the
 * park's name is the biggest thing on it:
 *
 *   header   the wheel, the "Weekend Pick" wordmark, the weekend's dates
 *   hero     the park's photo (credit drawn on), or a crayon playground
 *            whose sky is the go-day's weather; an Indoor week draws a
 *            cozy house and tapes "Indoor pick" on it
 *   name     the park or venue, two lines at most, and its town
 *   strip    Saturday and Sunday; the go-day taped "Go!" in full color,
 *            the other day faded (both faded on an Indoor week)
 *
 * Solid ink on paper, no soft gradients, so carrier recompression keeps it
 * crisp.
 */

export const TEXT_CARD_SIZE = { width: 1080, height: 1080 };

export type TextCardDay = {
  date: string;
  /** "Saturday" */
  label: string;
  condition: string;
  icon: WeatherIcon;
  high: number;
  low: number | null;
};

export type TextCardInput = {
  /** "Sat, Nov 28 and Sun, Nov 29" */
  weekend: string;
  kind: "park" | "indoor";
  /** The park or venue. */
  title: string;
  town: string;
  /** The day to go (park weeks); null on Indoor weeks. */
  goDate: string | null;
  /** Saturday and Sunday (0 to 2 days). */
  days: TextCardDay[];
  /** A data URI and its credit line. */
  photo: { uri: string; credit: string } | null;
};

const INK = "#2b2a33";
const SOFT = "#5d5a6b";
const PAPER = "#fffaf0";
const CARD = "#fffdf7";
const PAD = 44;
const INNER = 1080 - PAD * 2;

/* ------------------------------------------------------------------ */
/* Crayon kit                                                          */
/* ------------------------------------------------------------------ */

let uid = 0;

/** A shape colored in: a wash, hatch strokes clipped to it, an ink outline. */
function Fill({
  d,
  color,
  wash = 0.3,
  gap = 9,
  angle = -40,
  ink = 6,
}: {
  d: string;
  color: string;
  wash?: number;
  gap?: number;
  angle?: number;
  ink?: number;
}) {
  const id = `t${++uid}`;
  const lines: string[] = [];
  for (let y = -700, i = 0; y <= 1100; y += gap, i++) {
    const j = (i % 3) - 1;
    lines.push(`M-900 ${y + j} Q500 ${y + 2 * j + 2} 1900 ${y - j}`);
  }
  return (
    <g>
      <defs>
        <clipPath id={id}>
          <path d={d} />
        </clipPath>
      </defs>
      <path d={d} fill={CARD} />
      <path d={d} fill={color} fillOpacity={wash} />
      <g clipPath={`url(#${id})`}>
        <g transform={`rotate(${angle} 500 200)`}>
          {lines.map((l) => (
            <path
              key={l}
              d={l}
              fill="none"
              stroke={color}
              strokeWidth={gap * 0.55}
              strokeLinecap="round"
            />
          ))}
        </g>
      </g>
      {ink > 0 && (
        <path
          d={d}
          fill="none"
          stroke={INK}
          strokeWidth={ink}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
    </g>
  );
}

/** A thick crayon line. */
function Line({
  d,
  color = INK,
  w = 7,
}: {
  d: string;
  color?: string;
  w?: number;
}) {
  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={w}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

/** A wobbly blob (tree crowns, bushes). */
function blob(cx: number, cy: number, rx: number, ry: number, seed = 1) {
  const n = 12;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + 0.09 * Math.sin(a * 4 + seed) + 0.04 * Math.cos(a * 7 + seed);
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  const mid = (p: [number, number], q: [number, number]) =>
    `${((p[0] + q[0]) / 2).toFixed(1)} ${((p[1] + q[1]) / 2).toFixed(1)}`;
  let d = `M${mid(pts[n - 1], pts[0])}`;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    d += ` Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${mid(p, pts[(i + 1) % n])}`;
  }
  return d + " Z";
}

/* ------------------------------------------------------------------ */
/* Hero doodles, drawn in a 1000 x 400 box                             */
/* ------------------------------------------------------------------ */

const GRASS_Y = 350;
/** The hill line, wide enough for a short, wide band. */
const GROUND = `M-500 ${GRASS_Y + 6} C-300 ${GRASS_Y - 8} -120 ${GRASS_Y + 6} -10 ${GRASS_Y} C200 ${GRASS_Y - 14} 420 ${GRASS_Y + 10} 620 ${GRASS_Y - 6} S900 ${GRASS_Y - 10} 1010 ${GRASS_Y} C1150 ${GRASS_Y + 8} 1300 ${GRASS_Y - 8} 1500 ${GRASS_Y + 4}`;

function Ground() {
  return (
    <g>
      {Fill({
        d: `${GROUND} L1500 410 L-500 410 Z`,
        color: C.green,
        wash: 0.35,
        gap: 10,
        angle: -70,
        ink: 0,
      })}
      {Line({
        d: GROUND,
        w: 6,
      })}
      {[-260, -140, 60, 150, 470, 560, 930, 1140, 1260].map((x) => (
        <g key={x}>
          {Line({
            d: `M${x} ${GRASS_Y + 2} l-8 -22 M${x + 8} ${GRASS_Y + 2} l0 -28 M${x + 16} ${GRASS_Y + 2} l8 -20`,
            color: C.green,
            w: 6,
          })}
        </g>
      ))}
    </g>
  );
}

function Tree({ x, s = 1 }: { x: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${GRASS_Y}) scale(${s})`}>
      {Fill({
        d: "M-14 4 L-10 -120 L10 -120 L14 4 Z",
        color: C.brown,
        wash: 0.5,
        gap: 8,
      })}
      {Fill({
        d: blob(0, -170, 82, 74, x),
        color: C.green,
        wash: 0.35,
        gap: 11,
        angle: -30,
      })}
    </g>
  );
}

/** Slide: a ladder up to a deck, a red slide swooping down to the right. */
function Slide({ x }: { x: number }) {
  const top = GRASS_Y - 175;
  return (
    <g transform={`translate(${x} 0)`}>
      {/* the slide */}
      {Fill({
        d: `M70 ${top} C150 ${top} 170 ${GRASS_Y - 40} 250 ${GRASS_Y - 18} L262 ${GRASS_Y - 2} L238 ${GRASS_Y + 2} C160 ${GRASS_Y - 20} 140 ${top + 32} 70 ${top + 32} Z`,
        color: C.red,
        wash: 0.45,
        gap: 9,
        angle: -25,
      })}
      {/* deck and roof */}
      {Fill({
        d: `M-6 ${top - 8} L80 ${top - 8} L80 ${top + 14} L-6 ${top + 14} Z`,
        color: C.yellow,
        wash: 0.6,
        gap: 8,
      })}
      {Fill({
        d: `M-22 ${top - 70} L37 ${top - 118} L96 ${top - 70} Z`,
        color: C.purple,
        wash: 0.45,
        gap: 8,
      })}
      {Line({
        d: `M0 ${top - 70} L0 ${GRASS_Y} M74 ${top - 70} L74 ${GRASS_Y}`,
        w: 8,
      })}
      {/* ladder */}
      {Line({
        d: `M-70 ${GRASS_Y} L-8 ${top + 8} M-36 ${GRASS_Y + 4} L22 ${top + 14}`,
        color: C.blue,
        w: 9,
      })}
      {[0.18, 0.4, 0.62, 0.84].map((t) => {
        const y = GRASS_Y - (GRASS_Y - top) * t;
        const x0 = -70 + 62 * t;
        return (
          <g key={t}>
            {Line({
              d: `M${x0} ${y} L${x0 + 30} ${y + 2}`,
              color: C.blue,
              w: 7,
            })}
          </g>
        );
      })}
    </g>
  );
}

/** Swing set: a blue A-frame, two swings, one mid-swing. */
function Swings({ x }: { x: number }) {
  const top = GRASS_Y - 190;
  return (
    <g transform={`translate(${x} 0)`}>
      {Line({
        d: `M-30 ${GRASS_Y + 4} L10 ${top} L50 ${GRASS_Y + 4}`,
        color: C.blue,
        w: 10,
      })}
      {Line({
        d: `M230 ${GRASS_Y + 4} L270 ${top} L310 ${GRASS_Y + 4}`,
        color: C.blue,
        w: 10,
      })}
      {Line({ d: `M0 ${top} L280 ${top - 2}`, color: C.blue, w: 12 })}
      {Line({
        d: `M80 ${top} L80 ${GRASS_Y - 60} M130 ${top} L130 ${GRASS_Y - 60}`,
        w: 4,
      })}
      {Fill({
        d: `M70 ${GRASS_Y - 64} L140 ${GRASS_Y - 64} L140 ${GRASS_Y - 50} L70 ${GRASS_Y - 50} Z`,
        color: C.orange,
        wash: 0.7,
        gap: 6,
        ink: 5,
      })}
      {Line({
        d: `M175 ${top} L218 ${GRASS_Y - 88} M225 ${top} L262 ${GRASS_Y - 98}`,
        w: 4,
      })}
      {Fill({
        d: `M208 ${GRASS_Y - 84} L270 ${GRASS_Y - 104} L274 ${GRASS_Y - 90} L212 ${GRASS_Y - 70} Z`,
        color: C.pink,
        wash: 0.7,
        gap: 6,
        ink: 5,
      })}
      {/* whoosh */}
      {Line({
        d: `M286 ${GRASS_Y - 130} q14 6 20 20 M300 ${GRASS_Y - 156} q20 10 28 30`,
        color: SOFT,
        w: 5,
      })}
    </g>
  );
}

/** The cozy indoor doodle: a house, a warm window, a ball by the door. */
function House({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      {Fill({
        d: `M0 ${GRASS_Y} L0 ${GRASS_Y - 170} L260 ${GRASS_Y - 170} L260 ${GRASS_Y} Z`,
        color: C.orange,
        wash: 0.35,
        gap: 10,
      })}
      {Fill({
        d: `M-34 ${GRASS_Y - 166} L130 ${GRASS_Y - 290} L294 ${GRASS_Y - 166} Z`,
        color: C.red,
        wash: 0.45,
        gap: 9,
      })}
      {Fill({
        d: `M28 ${GRASS_Y - 140} L108 ${GRASS_Y - 140} L108 ${GRASS_Y - 70} L28 ${GRASS_Y - 70} Z`,
        color: C.yellow,
        wash: 0.85,
        gap: 7,
      })}
      {Line({
        d: `M68 ${GRASS_Y - 140} L68 ${GRASS_Y - 70} M28 ${GRASS_Y - 105} L108 ${GRASS_Y - 105}`,
        w: 5,
      })}
      {Fill({
        d: `M150 ${GRASS_Y} L150 ${GRASS_Y - 120} Q185 ${GRASS_Y - 140} 220 ${GRASS_Y - 120} L220 ${GRASS_Y} Z`,
        color: C.blue,
        wash: 0.45,
        gap: 9,
      })}
      <circle cx={203} cy={GRASS_Y - 60} r={7} fill={INK} />
      {/* a chimney puff of warmth */}
      {Fill({
        d: `M200 ${GRASS_Y - 236} L200 ${GRASS_Y - 280} L232 ${GRASS_Y - 280} L232 ${GRASS_Y - 214} Z`,
        color: C.brown,
        wash: 0.5,
        gap: 7,
      })}
    </g>
  );
}

function Ball({ x }: { x: number }) {
  return (
    <g>
      {Fill({
        d: blob(x, GRASS_Y - 28, 30, 29, 3),
        color: C.teal,
        wash: 0.5,
        gap: 8,
      })}
      {Line({
        d: `M${x - 29} ${GRASS_Y - 30} Q${x} ${GRASS_Y - 44} ${x + 29} ${GRASS_Y - 30} M${x} ${GRASS_Y - 58} Q${x - 14} ${GRASS_Y - 28} ${x} ${GRASS_Y + 1}`,
        w: 5,
      })}
    </g>
  );
}

/** The scene, `height` px tall; a taller box shows more sky. */
function Playground({ indoor, height }: { indoor: boolean; height: number }) {
  // At least the scene (x 0-1000, y 30-400) always shows: a short band
  // shows more grass at the sides, a tall one more sky.
  const vw = Math.max(1000, Math.round((370 * (INNER - 12)) / height));
  const vh = Math.round((vw * height) / (INNER - 12));
  return (
    <svg
      width={INNER - 12}
      height={height}
      viewBox={`${500 - vw / 2} ${400 - vh} ${vw} ${vh}`}
    >
      {Ground()}
      {indoor ? (
        <g>
          {Tree({ x: 60, s: 0.8 })}
          {Ball({ x: 250 })}
          {House({ x: 360 })}
          {Tree({ x: 740, s: 0.8 })}
          {Tree({ x: 935, s: 0.5 })}
        </g>
      ) : (
        <g>
          {Tree({ x: -130, s: 0.65 })}
          {Tree({ x: 70, s: 0.8 })}
          {Slide({ x: 240 })}
          {Swings({ x: 520 })}
          {Tree({ x: 925, s: 0.5 })}
        </g>
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Pieces                                                              */
/* ------------------------------------------------------------------ */

/** A strip of masking tape with a word on it. */
function Tape({
  text,
  color,
  rotate,
  size = 54,
}: {
  text: string;
  color: string;
  rotate: number;
  size?: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        padding: "4px 26px 8px 26px",
        background: color,
        border: `5px solid ${INK}`,
        borderRadius: "10px 6px 12px 5px",
        transform: `rotate(${rotate}deg)`,
        fontSize: size,
        lineHeight: 1,
        color: INK,
        boxShadow: `5px 6px 0 ${INK}`,
      }}
    >
      {text}
    </div>
  );
}

/** A blank strip of see-through masking tape. */
function TapeStrip({ rotate }: { rotate: number }) {
  return (
    <div
      style={{
        display: "flex",
        width: 140,
        height: 46,
        background: C.yellow,
        opacity: 0.85,
        border: `4px solid ${INK}`,
        borderRadius: 4,
        transform: `rotate(${rotate}deg)`,
      }}
    />
  );
}

/** One day of the weekend. Full color when `pick`, faded when `faded`. */
function Day({
  day,
  pick,
  faded,
  width,
  color,
}: {
  day: TextCardDay;
  pick: boolean;
  faded: boolean;
  width: number;
  color: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        position: "relative",
        width,
        height: DAY_H,
        padding: "12px 22px 16px 24px",
        border: `${pick ? 7 : 5}px solid ${INK}`,
        borderRadius: pick ? "34px 16px 38px 14px" : "16px 30px 14px 34px",
        background: pick ? "#fff3c4" : CARD,
        boxShadow: pick ? `8px 9px 0 ${INK}` : "none",
        opacity: faded ? 0.48 : 1,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 54, lineHeight: 1 }}>
          {day.label}
        </div>
        <div style={{ display: "flex", marginTop: -4 }}>
          <Scribble color={color} width={180} />
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center" }}>
        <WeatherGlyph icon={day.icon} size={126} />
        <div
          style={{ display: "flex", alignItems: "flex-end", marginLeft: 10 }}
        >
          <Temp value={day.high} size={pick ? 110 : 94} color={INK} />
          {day.low != null && (
            <div
              style={{
                display: "flex",
                alignItems: "flex-end",
                marginLeft: 6,
                marginBottom: 10,
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: 50,
                  lineHeight: 1,
                  color: SOFT,
                  marginRight: 4,
                }}
              >
                /
              </div>
              <Temp value={day.low} size={50} color={SOFT} />
            </div>
          )}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          fontSize: day.condition.length > 15 ? 46 : 54,
          lineHeight: 1,
          color: INK,
          whiteSpace: "nowrap",
        }}
      >
        {day.condition}
      </div>
      {pick && (
        <div
          style={{
            display: "flex",
            position: "absolute",
            top: -30,
            right: -14,
          }}
        >
          <Tape text="Go!" color={C.yellow} rotate={7} size={62} />
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Layout: heights worked out up front, so nothing runs off the card   */
/* ------------------------------------------------------------------ */

const TOP = 30;
const HEADER = 112;
const HERO_GAP = 18;
const NAME_PAD = 14;
const TOWN_H = 54;
const STRIP_GAP = 28;
const DAY_H = 300;
/** Room left under the strip for its shadow and a margin. */
const FOOT = 34;
const HERO_MIN = 170;
const NAME_W = INNER - 12;
const NAME_SIZES = [112, 100, 88, 76, 66, 58, 50];

/**
 * Gochi Hand's advance widths for " " to "~", in hundredths of an em
 * (read from public/fonts/GochiHand-Regular.ttf, rounded up).
 */
const GOCHI_ADVANCE = [
  24, 26, 42, 46, 45, 65, 47, 26, 29, 29, 35, 49, 32, 32, 32, 25, 57, 41, 50,
  52, 48, 53, 51, 53, 55, 51, 32, 32, 33, 46, 33, 51, 99, 59, 52, 55, 66, 63,
  52, 64, 58, 25, 53, 56, 37, 70, 66, 61, 56, 68, 53, 47, 39, 58, 56, 86, 53,
  47, 65, 34, 30, 34, 45, 52, 43, 56, 53, 34, 59, 52, 31, 57, 54, 22, 30, 45,
  23, 71, 48, 52, 50, 60, 36, 37, 41, 47, 45, 78, 53, 50, 45, 36, 25, 36, 48,
];

/** A character's width in em, with a little slack; others count as wide. */
function em(ch: string) {
  const w = GOCHI_ADVANCE[ch.charCodeAt(0) - 32];
  return w == null ? 0.7 : (w / 100) * 1.04;
}

/** How many lines `text` wraps to at `size` px across the name's width. */
export function nameLines(text: string, size: number): number {
  const wide = (w: string) => [...w].reduce((a, ch) => a + em(ch), 0) * size;
  const space = em(" ") * size;
  let lines = 1;
  let x = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = wide(word);
    if (x > 0 && x + space + w > NAME_W) {
      lines++;
      x = w;
    } else x += (x > 0 ? space : 0) + w;
  }
  return lines;
}

export type TextCardLayout = {
  nameSize: number;
  nameLines: number;
  showTown: boolean;
  hero: number;
  /** Where the last thing on the card ends, px from the top. */
  bottom: number;
};

/**
 * The name's size and the hero's height. The name gets one line at up to
 * a step down, else the biggest size that fits in two lines (three once
 * it's down to 66 px); the hero takes what's left, up to its cap, never
 * under HERO_MIN.
 */
export function textCardLayout(input: TextCardInput): TextCardLayout {
  const strip = input.days.length ? STRIP_GAP + DAY_H : 0;
  const showTown = !!input.town && !namesTown(input.title, input.town);
  const fixed =
    TOP + HEADER + HERO_GAP + NAME_PAD + (showTown ? TOWN_H : 0) + strip;
  const room = TEXT_CARD_SIZE.height - FOOT - fixed;
  const cap = input.days.length ? (input.photo ? 320 : 270) : 500;
  const sizes = input.days.length ? NAME_SIZES : NAME_SIZES.map((n) => n + 14);
  let pick = sizes[sizes.length - 1];
  // One line a step down reads better than an orphaned word.
  const oneLine = sizes
    .slice(0, 2)
    .find((n) => nameLines(input.title, n) === 1);
  for (const size of oneLine ? [oneLine] : sizes) {
    const lines = nameLines(input.title, size);
    if (lines > (size >= 76 ? 2 : 3)) continue;
    if (room - lines * size >= HERO_MIN) {
      pick = size;
      break;
    }
  }
  const lines = nameLines(input.title, pick);
  const hero = Math.max(HERO_MIN, Math.min(cap, room - lines * pick));
  return {
    nameSize: pick,
    nameLines: lines,
    showTown,
    hero,
    bottom: fixed + hero + lines * pick,
  };
}

/* ------------------------------------------------------------------ */
/* The card                                                            */
/* ------------------------------------------------------------------ */

export function TextCard({
  weekend,
  kind,
  title,
  town,
  goDate,
  days,
  photo,
}: TextCardInput) {
  const indoor = kind === "indoor";
  const two = days.slice(0, 2);
  const picked = indoor ? null : (two.find((d) => d.date === goDate) ?? null);
  const layout = textCardLayout({
    weekend,
    kind,
    title,
    town,
    goDate,
    days,
    photo,
  });
  const heroH = layout.hero;
  // A go-day the forecast doesn't cover: no day is drawn as the pick, and
  // the hero's sky never borrows the other (bad) day's weather.
  const lost = !indoor && !!goDate && !picked;
  const heroDay = picked ?? (lost ? undefined : two[0]);
  const dayW = two.length === 2 ? (INNER - 28) / 2 : 640;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: PAPER,
        fontFamily: "Gochi",
        color: INK,
        padding: `${TOP}px ${PAD}px 0 ${PAD}px`,
      }}
    >
      {/* header: the wheel, the wordmark, the weekend */}
      <div style={{ display: "flex", alignItems: "center", height: HEADER }}>
        <WheelArt size={104} />
        <div
          style={{ display: "flex", flexDirection: "column", marginLeft: 16 }}
        >
          <div style={{ display: "flex", position: "relative", fontSize: 76 }}>
            <div
              style={{
                position: "absolute",
                left: -6,
                right: -8,
                bottom: 10,
                height: 26,
                background: C.yellow,
                opacity: 0.8,
                transform: "rotate(-1.2deg)",
                borderRadius: 8,
                display: "flex",
              }}
            />
            <div
              style={{ display: "flex", position: "relative", lineHeight: 1 }}
            >
              Weekend Pick
            </div>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 46,
              lineHeight: 1,
              marginTop: 4,
              color: SOFT,
            }}
          >
            {weekend}
          </div>
        </div>
      </div>

      {/* hero: the photo, or the crayon playground */}
      <div
        style={{
          display: "flex",
          position: "relative",
          marginTop: HERO_GAP,
          height: heroH,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            position: "relative",
            width: "100%",
            height: "100%",
            border: `6px solid ${INK}`,
            borderRadius: "30px 14px 34px 12px",
            background: CARD,
            boxShadow: `8px 9px 0 ${INK}`,
            overflow: "hidden",
            alignItems: "flex-end",
            justifyContent: "center",
          }}
        >
          {photo ? (
            <div style={{ display: "flex", position: "relative" }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- Satori */}
              <img
                src={photo.uri}
                width={INNER - 12}
                height={heroH - 12}
                alt=""
                style={{ objectFit: "cover" }}
              />
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  bottom: 0,
                  display: "flex",
                  padding: "6px 18px 10px 18px",
                  background: INK,
                  color: PAPER,
                  fontSize: 32,
                  lineHeight: 1,
                  borderTopRightRadius: 14,
                }}
              >
                {photo.credit}
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", position: "relative" }}>
              <Playground indoor={indoor} height={heroH - 12} />
            </div>
          )}
          {!photo && (
            // the sky is the go-day's weather
            <div
              style={{
                display: "flex",
                position: "absolute",
                top: 8,
                right: 22,
              }}
            >
              <WeatherGlyph
                icon={heroDay?.icon ?? "sun"}
                size={Math.min(136, Math.round(heroH * 0.44))}
              />
            </div>
          )}
          {indoor && (
            <div
              style={{
                display: "flex",
                position: "absolute",
                top: 22,
                left: 26,
              }}
            >
              <Tape text="Indoor pick" color={C.teal} rotate={-4} size={64} />
            </div>
          )}
        </div>
        {photo && (
          // masking tape holding the photo on
          <div
            style={{
              display: "flex",
              position: "absolute",
              top: 0,
              left: -30,
            }}
          >
            <TapeStrip rotate={-24} />
          </div>
        )}
        {photo && (
          <div
            style={{
              display: "flex",
              position: "absolute",
              top: 0,
              right: -30,
            }}
          >
            <TapeStrip rotate={22} />
          </div>
        )}
      </div>

      {/* the name and its town */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flexGrow: 1,
          justifyContent: "center",
          padding: `${NAME_PAD}px 6px 0 6px`,
        }}
      >
        <div
          style={{
            display: "block",
            fontSize: layout.nameSize,
            lineHeight: 1,
          }}
        >
          {title}
        </div>
        {layout.showTown && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              height: TOWN_H,
              fontSize: 46,
              lineHeight: 1,
              color: SOFT,
            }}
          >
            <svg width={30} height={40} viewBox="0 0 30 40">
              <path
                d="M15 37 C6 25 3 19 3 14 A12 12 0 0 1 27 14 C27 19 24 25 15 37 Z"
                fill={C.red}
                stroke={INK}
                strokeWidth={3.5}
                strokeLinejoin="round"
              />
              <circle
                cx={15}
                cy={14}
                r={4.5}
                fill={PAPER}
                stroke={INK}
                strokeWidth={2.5}
              />
            </svg>
            <div style={{ display: "flex", marginLeft: 10 }}>{town}</div>
          </div>
        )}
      </div>

      {/* the weekend strip */}
      {two.length > 0 && (
        <div
          style={{
            display: "flex",
            justifyContent: two.length === 2 ? "space-between" : "center",
            marginTop: STRIP_GAP,
            marginBottom: FOOT,
            flexShrink: 0,
          }}
        >
          {two.map((d, i) => (
            <Day
              key={d.date}
              day={d}
              pick={picked === d}
              faded={indoor || lost || (picked != null && picked !== d)}
              width={dayW}
              color={i ? C.green : C.blue}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** The card as a PNG (previewJpeg's sharp step turns it into a JPEG). */
export async function renderTextCard(input: TextCardInput): Promise<Buffer> {
  const res = new ImageResponse(<TextCard {...input} />, {
    ...TEXT_CARD_SIZE,
    fonts: await handFont(),
  });
  return Buffer.from(await res.arrayBuffer());
}
