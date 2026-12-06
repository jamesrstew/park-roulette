/**
 * Bend family news (lib/social/bend-news.ts) for next/og: the news-desk
 * cover and one slide per story, in the crayon brand. Inline styles and
 * plain SVG only (Satori), Gochi Hand, crayon colors, the hand-drawn
 * icons. No photos (no faces, ever) and never a "BREAKING" label: a
 * proven-new item gets a small "Just in" stamp.
 */

import { WeatherGlyph } from "@/components/news/WeatherCard";
import { CRAYONS } from "@/lib/crayons";
import type { NewsSlideSpec } from "@/lib/social/bend-news-types";
import { CONTENT, SPACE } from "./fit";
import {
  COVER_NEWS,
  mastheadLines,
  mastheadSize,
  NEWS,
  newsCoverFit,
  newsSizes,
  sourceLine,
} from "./news-fit";
import {
  CARD,
  Frame,
  Gap,
  HeadlineWords,
  INK,
  NumberBlob,
  PAPER,
  Scribble,
  SlideIcon,
  SOFT,
  SwipeArrow,
  tint,
} from "./Slides";

type Where = { page?: { n: number; of: number }; story?: boolean };

/** One crayon per story, so a set reads like a crayon box. */
const STORY_CRAYONS = [
  CRAYONS.blue,
  CRAYONS.green,
  CRAYONS.orange,
  CRAYONS.purple,
  CRAYONS.teal,
  CRAYONS.pink,
];

function Icon({ name, size }: { name: string; size: number }) {
  return name === "snow" ? (
    <WeatherGlyph icon="snow" size={size} />
  ) : (
    <SlideIcon name={name} size={size} />
  );
}

/**
 * Words that wrap only between words, never at a hyphen inside one
 * ("sign-ups" stays whole): each word is its own flex item.
 */
function WholeWords({
  text,
  size,
  lineHeight,
}: {
  text: string;
  size: number;
  lineHeight: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        flexShrink: 0,
        fontSize: size,
        lineHeight,
        columnGap: Math.round(size * 0.24),
      }}
    >
      {text
        .trim()
        .split(/\s+/)
        .map((w, i) => (
          <span key={i}>{w}</span>
        ))}
    </div>
  );
}

/** The red "Just in" stamp: only on items the source proved are new. */
function JustIn({ size }: { size: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexShrink: 0,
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
}: {
  icon: string;
  text: string;
  fill: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        fontSize: NEWS.chip,
        padding: "6px 22px 10px 16px",
        border: `5px solid ${INK}`,
        borderRadius: "26px 18px 28px 16px",
        background: fill,
      }}
    >
      <SlideIcon name={icon} size={NEWS.chip} />
      <span>{text}</span>
    </div>
  );
}

/** A wobbly double rule under the masthead, like a newspaper's. */
function MastRule({ width }: { width: number }) {
  return (
    <svg width={width} height={COVER_NEWS.rule} viewBox={`0 0 ${width} 34`}>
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

export function NewsCoverSlide({
  s,
  page,
  story,
}: Where & { s: Extract<NewsSlideSpec, { t: "newscover" }> }) {
  const towns = s.index.some((x) => x.town !== "Bend");
  const size = s.size ?? newsCoverFit(s.title, s.index, towns).size;
  const mast = mastheadSize(s.title);
  const [place, rest] = mastheadLines(s.title);
  const chipSize = COVER_NEWS.townChip;
  return (
    <Frame page={page} color={CRAYONS.red} story={story}>
      <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
        {/* "Bend" leads, over a marker stroke: locals see it's for them. */}
        <HeadlineWords words={place} highlight="Bend" size={mast} />
        {rest ? (
          <div
            style={{
              display: "flex",
              fontSize: mast,
              lineHeight: 1.0,
              marginTop: -Math.round(mast * 0.06),
            }}
          >
            {rest}
          </div>
        ) : null}
        <div style={{ display: "flex", marginTop: 4 }}>
          <MastRule width={CONTENT.width} />
        </div>
        <div
          style={{
            display: "flex",
            marginTop: SPACE.s,
            fontSize: COVER_NEWS.dateline,
            color: SOFT,
          }}
        >
          {s.dateline}
        </div>
      </div>
      <Gap min={SPACE.l} />
      <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
        {s.index.map((x, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              alignItems: "flex-start",
              marginTop: i ? COVER_NEWS.entryGap : 0,
            }}
          >
            <div
              style={{
                display: "flex",
                width: COVER_NEWS.numberCol,
                flexShrink: 0,
                fontSize: size,
                lineHeight: COVER_NEWS.entryLine,
                color: STORY_CRAYONS[i % STORY_CRAYONS.length],
              }}
            >
              {`${i + 1}.`}
            </div>
            <div
              style={{
                display: "flex",
                flexGrow: 1,
                flexShrink: 1,
                flexBasis: 0,
              }}
            >
              <WholeWords
                text={x.headline}
                size={size}
                lineHeight={COVER_NEWS.entryLine}
              />
            </div>
            {(towns && x.town !== "Bend") || x.isNew ? (
              <div
                style={{
                  display: "flex",
                  flexShrink: 0,
                  gap: SPACE.xs,
                  marginLeft: SPACE.s,
                  marginTop: Math.max(0, (size * 1.12 - chipSize * 1.4) / 2),
                }}
              >
                {x.isNew ? <JustIn size={chipSize} /> : null}
                {towns && x.town !== "Bend" ? (
                  <div
                    style={{
                      display: "flex",
                      fontSize: chipSize,
                      lineHeight: 1,
                      padding: "4px 12px 8px",
                      border: `4px solid ${INK}`,
                      borderRadius: "16px 10px 18px 10px",
                      background: CARD,
                    }}
                  >
                    {x.town}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <Gap min={SPACE.l} />
      {/* The ticker: a crayon band, like a news channel's crawl. */}
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          alignItems: "center",
          justifyContent: "space-between",
          height: COVER_NEWS.ticker,
          padding: "0 18px 6px 28px",
          background: CRAYONS.red,
          color: PAPER,
          border: `6px solid ${INK}`,
          borderRadius: "30px 14px 26px 12px",
          transform: "rotate(-1deg)",
          fontSize: 48,
        }}
      >
        <span>{s.ticker}</span>
        {story ? null : (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span>Swipe</span>
            <div style={{ display: "flex", transform: "scale(0.7)" }}>
              <SwipeArrow color={PAPER} />
            </div>
          </div>
        )}
      </div>
    </Frame>
  );
}

export function NewsSlide({
  s,
  page,
  story,
}: Where & { s: Extract<NewsSlideSpec, { t: "news" }> }) {
  const color = STORY_CRAYONS[(s.n - 1) % STORY_CRAYONS.length];
  const fit =
    s.headSize && s.body
      ? { head: s.headSize, body: s.body }
      : newsSizes([
          {
            headline: s.headline,
            what: s.what,
            when: s.when,
            town: s.town,
            source: s.source,
          },
        ]);
  return (
    <Frame page={page} color={color} story={story}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexShrink: 0,
          height: NEWS.top,
          gap: SPACE.m,
        }}
      >
        <NumberBlob n={s.n} color={color} size={100} />
        <Icon name={s.icon} size={84} />
        <div
          style={{
            display: "flex",
            flexGrow: 1,
            fontSize: 52,
            color: SOFT,
          }}
        >
          {s.topic}
        </div>
        {s.isNew ? <JustIn size={50} /> : null}
      </div>
      <Gap min={SPACE.l} max={SPACE.xl} />
      <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
        {/* Balanced lines, whole words (no highlight: the cover has Bend's). */}
        <HeadlineWords words={s.headline} highlight="" size={fit.head} />
        <div style={{ display: "flex", marginTop: 4 }}>
          <Scribble width={360} color={color} />
        </div>
      </div>
      <Gap min={SPACE.m} max={SPACE.l} />
      <WholeWords text={s.what} size={fit.body} lineHeight={NEWS.bodyLine} />
      <Gap min={SPACE.l} max={SPACE.xl} />
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          flexShrink: 0,
          gap: SPACE.s,
        }}
      >
        <NewsChip icon="calendar" text={s.when} fill={tint(color, 0.22)} />
        <NewsChip icon="pin" text={s.town} fill={CARD} />
      </div>
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          marginTop: SPACE.m,
          fontSize: NEWS.source,
          lineHeight: 1.2,
          color: SOFT,
        }}
      >
        {sourceLine(s.source)}
      </div>
      <Gap />
    </Frame>
  );
}
