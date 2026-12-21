/**
 * Bend family news (lib/social/bend-news.ts) for next/og: one story a
 * post. Slide 1 is the teaser (the one-line Bend masthead, the headline
 * as the hero, the date chip and the topic's icon); then the detail
 * slide (two only when the points don't fit one: the chips and the
 * source sit once, on the last); then the close, built from the story's
 * source ("The BPRD sign-up page is in our bio"). Inline styles and plain
 * SVG only (Satori), Gochi Hand, crayon colors, the hand-drawn icons. No
 * photos (no faces, ever), and never "BREAKING": a story the page proves
 * new gets a small "Just in" stamp.
 */

import type { ReactNode } from "react";
import { WeatherGlyph } from "@/components/news/WeatherCard";
import { CRAYONS } from "@/lib/crayons";
import type { NewsSlideSpec } from "@/lib/social/bend-news-types";
import { CONTENT, SPACE, textWidth } from "./fit";
import {
  CLOSE,
  closeFit,
  DETAIL,
  detailCopy,
  detailSizes,
  isStatement,
  mastheadRest,
  mastheadRestSize,
  newsWords,
  justInWidth,
  teaserChipSize,
  sourceLine,
  STATEMENT,
  statementFit,
  statementLabel,
  TEASER,
  teaserFit,
  teaserFoot,
} from "./news-fit";
import {
  CARD,
  Frame,
  Gap,
  INK,
  PAPER,
  Scribble,
  SlideIcon,
  SOFT,
  SwipeArrow,
  Tape,
  tint,
} from "./Slides";

type Where = { page?: { n: number; of: number }; story?: boolean };

/** The close's tap line on a Story frame, where the account name sits up top. */
export const STORY_TAP = "Tap our name up top";

const MARKER = "rgba(247, 201, 51, 0.85)";

function Icon({ name, size }: { name: string; size: number }) {
  return name === "snow" ? (
    <WeatherGlyph icon="snow" size={size} />
  ) : (
    <SlideIcon name={name} size={size} />
  );
}

/**
 * A Story echo frame: the card a little smaller (95%), so the chips and
 * the footer clear Instagram's reply bar and "Bend" stays below its top
 * bar, with no page counter (a Story has its own progress bar).
 */
function StoryFit({
  story,
  children,
}: {
  story?: boolean;
  children: ReactNode;
}) {
  if (!story) return <>{children}</>;
  return (
    <div
      style={{
        display: "flex",
        width: 1080,
        height: 1920,
        background: PAPER,
      }}
    >
      <div
        style={{
          display: "flex",
          // 20 px up: the card's foot clears the reply bar with room to spare.
          transform: "translateY(-20px) scale(0.95)",
          transformOrigin: "50% 50%",
        }}
      >
        {children}
      </div>
    </div>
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
  center = false,
  glueLast = false,
}: {
  text: string;
  size: number;
  lineHeight: number;
  max?: number;
  /** Narrow the box to even lines (off: fill each line, as fit.ts counts). */
  balance?: boolean;
  /** Center each line (the close's words). */
  center?: boolean;
  /** Keep the last two words together (a headline: no word alone below). */
  glueLast?: boolean;
}) {
  // A date ("Dec 14") and a time ("6 am") stay on one line, and each
  // piece is one nowrap item.
  const words = newsWords(
    text,
    glueLast ? { size, width: max } : undefined,
  ).map((w) => w.replace(/\u00a0/g, " "));
  const gap = Math.round(size * 0.24);
  // The fit's own widths (fit.ts textWidth, a little generous), so the box
  // keeps the number of lines the fit counted: no word left alone below.
  const widths = words.map((w) => textWidth(w, size));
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
        justifyContent: center ? "center" : "flex-start",
      }}
    >
      {words.map((w, i) => (
        <span key={i} style={{ whiteSpace: "nowrap" }}>
          {w}
        </span>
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

/** "Bend" big over a crayon marker, the rest beside it on one line. */
function Masthead({ title }: { title: string }) {
  const rest = mastheadRest(title);
  const size = mastheadRestSize(title);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-end",
        // "Bend-area": the hyphen sits just clear of the marker's edge.
        columnGap: rest.startsWith("-") ? 16 : SPACE.m,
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
          fontSize: size,
          lineHeight: 1.1,
          paddingBottom: 18,
          whiteSpace: "nowrap",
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
  const size = s.size ?? teaserFit(s.title, s.headline, s.when).size;
  // "Just in" sits beside the date chip when both stay big; else it takes
  // the icon's corner. Either way the stamp replaces the doodle.
  const stampRoom = justInWidth(50) + SPACE.m;
  const beside = s.isNew && !!s.when && teaserChipSize(s.when, stampRoom) >= 56;
  const chip = s.when ? (
    <NewsChip
      icon="calendar"
      text={s.when}
      fill={tint(CRAYONS.yellow, 0.35)}
      size={teaserChipSize(s.when, beside ? stampRoom : 0)}
    />
  ) : null;
  return (
    <StoryFit story={story}>
      <Frame page={story ? undefined : page} color={CRAYONS.red} story={story}>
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
          // Wrapped as the fit wrapped it (news-fit.ts teaserFit): the last
          // two words together, no short word alone on a line.
          balance={false}
          glueLast
        />
        <Gap min={SPACE.l} />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-end",
            gap: SPACE.m,
            flexShrink: 0,
            height: teaserFoot(s.when),
          }}
        >
          {beside ? (
            <div
              style={{ display: "flex", alignItems: "center", gap: SPACE.m }}
            >
              {chip}
              <JustIn size={50} />
            </div>
          ) : (
            chip
          )}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div
              style={{ display: "flex", alignItems: "center", gap: SPACE.m }}
            >
              {/* Another town's story names the town on slide 1 too. */}
              {s.town !== "Bend" || !s.when ? (
                <NewsChip icon="pin" text={s.town} fill={CARD} size={48} />
              ) : null}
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
            {s.isNew ? (
              beside ? null : (
                <JustIn size={50} />
              )
            ) : (
              <div style={{ display: "flex", transform: "rotate(-6deg)" }}>
                <Icon name={s.icon} size={TEASER.icon} />
              </div>
            )}
          </div>
        </div>
      </Frame>
    </StoryFit>
  );
}

const DETAIL_CRAYONS = [CRAYONS.blue, CRAYONS.green, CRAYONS.purple];

/** A heading's crayon underline, about as long as its last line. */
function HeadScribble({
  text,
  size,
  color,
}: {
  text: string;
  size: number;
  color: string;
}) {
  return (
    <div style={{ display: "flex", marginTop: 4, flexShrink: 0 }}>
      <Scribble
        width={Math.round(
          Math.max(
            180,
            Math.min(480, 0.6 * Math.min(textWidth(text, size), CONTENT.width)),
          ),
        )}
        color={color}
      />
    </div>
  );
}

/** The date and town chips and the source line (the last detail slide). */
function DetailFoot({
  s,
  color,
  width = CONTENT.width,
}: {
  s: Extract<NewsSlideSpec, { t: "newsdetail" }>;
  color: string;
  width?: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flexShrink: 0,
        width,
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", gap: SPACE.s }}>
        {s.when ? (
          <NewsChip icon="calendar" text={s.when} fill={tint(color, 0.22)} />
        ) : null}
        <NewsChip icon="pin" text={s.town} fill={CARD} />
      </div>
      <div
        style={{
          display: "flex",
          marginTop: SPACE.s,
          fontSize: DETAIL.source,
          lineHeight: DETAIL.sourceLine,
          color: SOFT,
          // A long site name breaks rather than running off the card.
          wordBreak: "break-word",
        }}
      >
        {sourceLine(s.source, s.checked)}
      </div>
    </div>
  );
}

/**
 * One point: a single big statement. The heading sits at the top as its
 * label, the point big across the card with no bullet, and at the foot
 * the chips and source with the story's doodle in its corner beside them.
 */
function StatementSlide({
  s,
  page,
  story,
  color,
}: Where & {
  s: Extract<NewsSlideSpec, { t: "newsdetail" }>;
  color: string;
}) {
  const sec = s.sections[0];
  // The point's size as composed (capped beside its neighbors), else its fit.
  const fit = { size: s.body ?? statementFit(detailCopy(s)).size };
  const label = statementLabel(fit.size);
  return (
    <Frame page={page} color={color} story={story}>
      <WholeWords text={sec.title} size={label} lineHeight={DETAIL.titleLine} />
      <HeadScribble text={sec.title} size={label} color={color} />
      <Gap min={SPACE.m} />
      <WholeWords
        text={sec.points[0]}
        size={fit.size}
        lineHeight={STATEMENT.line}
        balance={false}
        glueLast
      />
      <Gap min={SPACE.l} />
      {s.chips || s.icon ? (
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            flexShrink: 0,
          }}
        >
          {s.chips ? (
            <DetailFoot s={s} color={color} width={STATEMENT.foot} />
          ) : (
            <div style={{ display: "flex" }} />
          )}
          {s.icon ? (
            <div style={{ display: "flex", transform: "rotate(-6deg)" }}>
              <Icon name={s.icon} size={STATEMENT.doodle} />
            </div>
          ) : null}
        </div>
      ) : null}
    </Frame>
  );
}

export function NewsDetailSlide({
  s,
  page,
  story,
}: Where & { s: Extract<NewsSlideSpec, { t: "newsdetail" }> }) {
  const color = DETAIL_CRAYONS[(s.n - 1) % DETAIL_CRAYONS.length];
  if (isStatement(s))
    return <StatementSlide s={s} page={page} story={story} color={color} />;
  const fit =
    s.titleSize && s.body
      ? { title: s.titleSize, body: s.body }
      : detailSizes([detailCopy(s)]);
  // One rule on every list slide: the first heading pinned to the top (it
  // sits at the same place on every slide), the type as big as the slide
  // allows (news-fit.ts), and the points spread a little and centered in
  // the room under the heading.
  const blocks: ReactNode[] = [];
  s.sections.forEach((sec, k) => {
    if (k) blocks.push(<Gap key={`s${k}`} min={SPACE.l} max={SPACE.xl} />);
    blocks.push(
      <div
        key={`h${k}`}
        style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}
      >
        <WholeWords
          text={sec.title}
          size={fit.title}
          lineHeight={DETAIL.titleLine}
        />
        <HeadScribble text={sec.title} size={fit.title} color={color} />
      </div>,
    );
    // Under the first heading, the room splits above the points and below
    // them; between points it grows a little.
    // The room left (a slide capped beside a fuller neighbor has some)
    // spreads evenly under the heading, between the points and above the
    // chips, which sit at the foot; with no chips, below the points too.
    if (!k) blocks.push(<Gap key="top" min={SPACE.s} />);
    sec.points.forEach((p, i) => {
      if (i || k) blocks.push(<Gap key={`g${k}-${i}`} min={SPACE.s} />);
      blocks.push(
        <div
          key={`p${k}-${i}`}
          style={{ display: "flex", alignItems: "flex-start", flexShrink: 0 }}
        >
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
            glueLast
          />
        </div>,
      );
    });
  });
  return (
    <Frame page={page} color={color} story={story}>
      {blocks}
      {/* The chips stand apart from the points (no fragment: Satori lays
          a fragment's children out in a row). */}
      {s.chips ? <Gap min={SPACE.xl} /> : null}
      {s.chips ? <DetailFoot s={s} color={color} /> : <Gap />}
    </Frame>
  );
}

/** A doodled arrow pointing up (at the profile, where the bio is). */
function UpArrow({ color }: { color: string }) {
  return (
    <svg width={90} height={140} viewBox="0 0 90 140">
      <path
        d="M46 132 C 40 100, 52 70, 44 18"
        stroke={color}
        strokeWidth={9}
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M16 44 L 44 12 L 74 42"
        stroke={color}
        strokeWidth={9}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * The close: the arrow and the taped note as one group, as big as the
 * card allows and centered over "Plus: ...", which sits just above the
 * footer in full ink. No band of empty card anywhere.
 */
export function NewsCloseSlide({
  s,
  page,
  story,
}: Where & { s: Extract<NewsSlideSpec, { t: "newsclose" }> }) {
  const size = closeFit(s.line, s.plus);
  return (
    <Frame page={page} color={CRAYONS.blue} story={story}>
      <Gap />
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          flexShrink: 0,
          height: CLOSE.arrow,
        }}
      >
        <UpArrow color={CRAYONS.red} />
      </div>
      {/* A taped note: where the source's page is. */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          position: "relative",
          flexShrink: 0,
          marginTop: SPACE.m,
          padding: "52px 44px 44px",
          // Inset a little: its tilted corners stay inside the card's box.
          marginLeft: CLOSE.inset,
          marginRight: CLOSE.inset,
          background: tint(CRAYONS.yellow, 0.3),
          border: `6px solid ${INK}`,
          borderRadius: "30px 16px 34px 14px",
          transform: "rotate(-1.5deg)",
        }}
      >
        <Tape left={330} top={-26} width={190} rotate={-3} />
        <WholeWords
          text={s.line}
          size={size}
          lineHeight={CLOSE.lineHeight}
          max={CLOSE.width}
          center
        />
        <div
          style={{
            display: "flex",
            marginTop: SPACE.m,
            fontSize: CLOSE.tap,
            color: CRAYONS.red,
          }}
        >
          {/* A handle in a Story can't be tapped; our name up top can. */}
          {story ? STORY_TAP : s.tap}
        </div>
      </div>
      <Gap min={SPACE.xl} />
      <div style={{ display: "flex", justifyContent: "center", flexShrink: 0 }}>
        <WholeWords text={s.plus} size={CLOSE.plus} lineHeight={1.2} center />
      </div>
    </Frame>
  );
}
