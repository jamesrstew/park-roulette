/**
 * Bend family news (lib/social/bend-news.ts) for next/og: one story a
 * post. Slide 1 is the teaser (the Bend masthead, the headline as the
 * hero, the topic's icon and the date); then 1 or 2 detail slides (what
 * to know, the date, the town, the source). Inline styles and plain SVG
 * only (Satori), Gochi Hand, crayon colors, the hand-drawn icons. No
 * photos (no faces, ever), and never "BREAKING": a story the page proves
 * new gets a small "Just in" stamp.
 */

import { WeatherGlyph } from "@/components/news/WeatherCard";
import { CRAYONS } from "@/lib/crayons";
import type { NewsSlideSpec } from "@/lib/social/bend-news-types";
import { CONTENT, SPACE, textWidth } from "./fit";
import {
  DETAIL,
  detailSizes,
  mastheadRest,
  sourceLine,
  TEASER,
  teaserFit,
} from "./news-fit";
import {
  CARD,
  Frame,
  Gap,
  INK,
  NumberBlob,
  Scribble,
  SlideIcon,
  SOFT,
  SwipeArrow,
  Tape,
  tint,
} from "./Slides";

type Where = { page?: { n: number; of: number }; story?: boolean };

const MARKER = "rgba(247, 201, 51, 0.85)";

function Icon({ name, size }: { name: string; size: number }) {
  return name === "snow" ? (
    <WeatherGlyph icon="snow" size={size} />
  ) : (
    <SlideIcon name={name} size={size} />
  );
}

/**
 * Words that wrap only between words, never at a hyphen inside one
 * ("sign-ups" stays whole), in balanced lines: each word is a flex item
 * and the box is the narrowest that keeps the same number of lines.
 */
function WholeWords({
  text,
  size,
  lineHeight,
  max = CONTENT.width,
  balance = true,
}: {
  text: string;
  size: number;
  lineHeight: number;
  max?: number;
  /** Narrow the box to even lines (off: fill each line, as fit.ts counts). */
  balance?: boolean;
}) {
  const words = text.trim().split(/\s+/);
  const gap = Math.round(size * 0.24);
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
  let box = Math.max(...widths);
  while (n > 1 && box < max && linesAt(box) > n) box += 4;
  // Slack for the font's real widths, so a balanced box never adds a line.
  const width =
    balance && n > 1 ? Math.min(max, box + gap + Math.round(size * 0.3)) : max;
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        flexShrink: 0,
        width,
        fontSize: size,
        lineHeight,
        columnGap: gap,
      }}
    >
      {words.map((w, i) => (
        <span key={i}>{w}</span>
      ))}
    </div>
  );
}

/** The red "Just in" stamp: only when the page proves the story new. */
function JustIn({ size }: { size: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexShrink: 0,
        alignSelf: "flex-start",
        fontSize: size,
        lineHeight: 1,
        color: CRAYONS.red,
        padding: `${Math.round(size * 0.12)}px ${Math.round(size * 0.35)}px ${Math.round(size * 0.22)}px`,
        border: `${size > 40 ? 6 : 4}px solid ${CRAYONS.red}`,
        borderRadius: "18px 12px 20px 10px",
        transform: "rotate(-4deg)",
        background: CARD,
      }}
    >
      Just in
    </div>
  );
}

function NewsChip({
  icon,
  text,
  fill,
  size = DETAIL.chip,
}: {
  icon: string;
  text: string;
  fill: string;
  size?: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        alignSelf: "flex-start",
        gap: 12,
        fontSize: size,
        padding: "6px 22px 10px 16px",
        border: `5px solid ${INK}`,
        borderRadius: "26px 18px 28px 16px",
        background: fill,
      }}
    >
      <SlideIcon name={icon} size={size} />
      <span>{text}</span>
    </div>
  );
}

/** A wobbly double rule under the masthead, like a newspaper's. */
function MastRule({ width }: { width: number }) {
  return (
    <svg width={width} height={TEASER.rule} viewBox={`0 0 ${width} 34`}>
      <path
        d={`M4 10 C ${width * 0.3} 4, ${width * 0.6} 16, ${width - 4} 8`}
        stroke={INK}
        strokeWidth={9}
        fill="none"
        strokeLinecap="round"
      />
      <path
        d={`M6 27 C ${width * 0.35} 31, ${width * 0.7} 22, ${width - 8} 28`}
        stroke={CRAYONS.red}
        strokeWidth={5}
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** "Bend" big over a crayon marker, the rest of the masthead beside it. */
function Masthead({ title }: { title: string }) {
  const rest = mastheadRest(title);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-end",
        flexWrap: "wrap",
        columnGap: SPACE.m,
        flexShrink: 0,
      }}
    >
      <div style={{ display: "flex", position: "relative" }}>
        <div
          style={{
            position: "absolute",
            left: -12,
            right: -14,
            bottom: TEASER.bend * 0.12,
            height: TEASER.bend * 0.42,
            background: MARKER,
            transform: "rotate(-1.5deg)",
            borderRadius: "14px 6px 16px 8px",
            display: "flex",
          }}
        />
        <span
          style={{
            position: "relative",
            fontSize: TEASER.bend,
            lineHeight: 1.05,
          }}
        >
          Bend
        </span>
      </div>
      <span
        style={{
          fontSize: TEASER.rest,
          lineHeight: 1.1,
          paddingBottom: 18,
          maxWidth: CONTENT.width - textWidth("Bend", TEASER.bend) - SPACE.m,
        }}
      >
        {rest}
      </span>
    </div>
  );
}

export function NewsTeaserSlide({
  s,
  page,
  story,
}: Where & { s: Extract<NewsSlideSpec, { t: "newsteaser" }> }) {
  const size = s.size ?? teaserFit(s.title, s.headline).size;
  return (
    <Frame page={page} color={CRAYONS.red} story={story}>
      {/* A strip of crayon tape on the masthead's corner: drawn, not set. */}
      <Tape left={CONTENT.width - 130} top={-58} width={170} rotate={6} />
      <Masthead title={s.title} />
      <div style={{ display: "flex", marginTop: 4, flexShrink: 0 }}>
        <MastRule width={CONTENT.width} />
      </div>
      <Gap min={SPACE.l} />
      <WholeWords
        text={s.headline}
        size={size}
        lineHeight={TEASER.headLine}
        balance={false}
      />
      <Gap min={SPACE.l} />
      <div
        style={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          flexShrink: 0,
          height: TEASER.foot,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: SPACE.m,
          }}
        >
          {s.isNew ? <JustIn size={50} /> : null}
          {s.when ? (
            <NewsChip
              icon="calendar"
              text={s.when}
              fill={tint(CRAYONS.yellow, 0.35)}
              size={52}
            />
          ) : (
            <NewsChip icon="pin" text={s.town} fill={CARD} size={52} />
          )}
          {story ? null : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 48,
                color: SOFT,
              }}
            >
              <span>Swipe</span>
              <div style={{ display: "flex", transform: "scale(0.6)" }}>
                <SwipeArrow color={CRAYONS.red} />
              </div>
            </div>
          )}
        </div>
        <div
          style={{
            display: "flex",
            transform: "rotate(-6deg)",
            marginBottom: -10,
          }}
        >
          <Icon name={s.icon} size={TEASER.icon} />
        </div>
      </div>
    </Frame>
  );
}

const DETAIL_CRAYONS = [CRAYONS.blue, CRAYONS.green, CRAYONS.purple];

export function NewsDetailSlide({
  s,
  page,
  story,
}: Where & { s: Extract<NewsSlideSpec, { t: "newsdetail" }> }) {
  const color = DETAIL_CRAYONS[(s.n - 1) % DETAIL_CRAYONS.length];
  const fit =
    s.titleSize && s.body
      ? { title: s.titleSize, body: s.body }
      : detailSizes([
          {
            title: s.title,
            points: s.points,
            when: s.when,
            town: s.town,
            source: sourceLine(s.source, s.checked),
          },
        ]);
  // The scribble under the heading, about as long as its last line.
  const scribble = Math.round(
    Math.max(
      200,
      Math.min(
        520,
        0.6 * Math.min(textWidth(s.title, fit.title), CONTENT.width),
      ),
    ),
  );
  return (
    <Frame page={page} color={color} story={story}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexShrink: 0,
          height: DETAIL.top,
          gap: SPACE.m,
        }}
      >
        <NumberBlob n={s.n} color={color} size={92} />
        <div style={{ display: "flex", fontSize: 50, color: SOFT }}>
          {s.of > 1 ? `Good to know, ${s.n} of ${s.of}` : "Good to know"}
        </div>
      </div>
      {/* Short copy sits in the middle of the card, not at its top. */}
      <Gap min={SPACE.l} />
      <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
        <WholeWords
          text={s.title}
          size={fit.title}
          lineHeight={DETAIL.titleLine}
        />
        <div style={{ display: "flex", marginTop: 4 }}>
          <Scribble width={scribble} color={color} />
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: SPACE.m,
            marginTop: SPACE.m,
          }}
        >
          {s.points.map((p, i) => (
            <div key={i} style={{ display: "flex", alignItems: "flex-start" }}>
              <div
                style={{
                  display: "flex",
                  flexShrink: 0,
                  width: 22,
                  height: 22,
                  marginTop: fit.body * 0.42,
                  marginRight: DETAIL.dot - 22,
                  borderRadius: "50% 40% 55% 45%",
                  background: color,
                }}
              />
              <WholeWords
                text={p}
                size={fit.body}
                lineHeight={DETAIL.bodyLine}
                max={CONTENT.width - DETAIL.dot}
              />
            </div>
          ))}
        </div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: SPACE.s,
            marginTop: SPACE.l,
          }}
        >
          {s.when ? (
            <NewsChip icon="calendar" text={s.when} fill={tint(color, 0.22)} />
          ) : null}
          <NewsChip icon="pin" text={s.town} fill={CARD} />
        </div>
        <div
          style={{
            display: "flex",
            marginTop: SPACE.m,
            fontSize: DETAIL.source,
            lineHeight: 1.2,
            color: SOFT,
          }}
        >
          {sourceLine(s.source, s.checked)}
        </div>
      </div>
      <Gap />
    </Frame>
  );
}
