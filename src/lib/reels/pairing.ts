import {
  CLEARS_UP,
  composeMashup,
  fridayToSunday,
  type MashupRow,
  rowFacts,
  rowsOf,
} from "@/lib/social/compose";
import {
  cleanName,
  type CopyFacts,
  mashupCopy,
  mashupKicker,
  mashupParity,
  mashupPayoff,
  MASHUP_EPOCH,
  comboWord,
  NO_DRINKS,
  PAIRS_MAX,
  PAIRS_MIN,
  THEME_ICON,
  setPhrase,
} from "@/lib/social/mashup";
import { type PostSpec, type SlideSpec, slotFor } from "@/lib/social/model";
import { MENTION_LINE } from "@/lib/social/handles";
import { clock } from "@/lib/events/model";
import { daysBetween, weekdayOf } from "@/lib/news/time";
import {
  HOLIDAY_KEYWORD,
  isoWeek,
  KEYWORDS,
  LIST_END,
  LIST_SEND,
  listDates,
  musicKeyword,
  WEEK_COLORS,
} from "./list-format";
import {
  anchorFacts,
  drinksLed,
  googleFacts,
  type LineIn,
  lineName,
  linesProblems,
} from "./pairing-lines";
import type { ReelItem, ReelPair, ReelSpec, ReelSpecInput } from "./spec";

/**
 * The pairing reel (docs/reels.md, "The pairing reel"): every other
 * Monday, the park pairings carousel's pairs as a reel over B-roll, in
 * the carousel's slot and in its place. The server makes the pairs in the
 * morning as the carousel (lib/social/store.ts ensureMashup: Places, the
 * budget, the rules); the Mac drafts this reel from that queued carousel,
 * renders it and hands it in. If no reel is handed in, or it can't go,
 * the carousel goes out instead, as it always did.
 *
 * Every word on screen and in the caption is made by code from the
 * carousel's rows: the place's name (its business suffix trimmed on
 * screen), the anchor's name and line, our own walk or drive chip, a hook
 * that leads with the payoff in the carousel's own terms, and the
 * carousel's caption with "Link in bio." (a reel has no keyword DMs). The
 * spec is finished as drafted, and anything that differs from what its
 * rows make is refused (pairingProblems). Pure.
 */

export const PAIRING = {
  /**
   * The hook: where (Bend, big, on the first frame), the payoff and the
   * two doodles stamping on. James, December 15, 2026: the 2 s hook was
   * "way too fast for humans... longer than you think."
   */
  hookSeconds: 5,
  /**
   * A pair holds 3 s plus 0.12 s for each word on its card (a real
   * reading pace, the deal included)...
   */
  pairBase: 3,
  pairPerWord: 0.12,
  /** ...between 4.5 and 7 s. */
  pairMin: 4.5,
  pairMax: 7,
  /**
   * The whole reel stays within 40 s: longer, every hold is squeezed by
   * the same share, never below 4.5 s.
   */
  maxSeconds: 40,
  squeezeMin: 4.5,
  /** The next card is dealt on top of the last over this long. */
  dealSeconds: 0.28,
  /** The end card (people screenshot it); its card fades in the last 0.3 s. */
  endSeconds: 4,
  endFade: 0.3,
} as const;

export const PAIRING_END = LIST_END;
export const PAIRING_SEND = LIST_SEND;
/**
 * The end card's last line: plain words, not the week's "combos" or
 * "mashups" (James, December 15, 2026: no extra commentary).
 */
export const pairingFollow = () => "New spots every other Monday.";

/** The week's pairing day (the carousel's slot, and the reel's: SLOTS.mashup). */
export const pairingDay = (week: string) => slotFor("mashup", week).date;

/** The id the drafter gives a week's pairing reel. */
export const pairingId = (week: string) => `${week}-pairing`;

/**
 * The reel's title (the admin's name for it; the screens say where
 * instead): Bend in it when it's true (mashup.ts mashupKicker), never the
 * weather. The weather still shapes the set (indoor picks first), but a
 * reel stays evergreen on screen (James, December 15, 2026).
 */
export function pairingKicker(week: string, towns: readonly string[]): string {
  return mashupKicker(comboWord(pairingDay(week)), null, towns);
}

/**
 * Where, big, on the hook's first frame and the cover (James, December
 * 15, 2026: someone scrolling wants to see where they live, in the first
 * half second). Bend first, and only when it's true: "Bend", "Bend &
 * Redmond", "Bend & nearby"; with no Bend, the town, else "Central
 * Oregon".
 */
export function pairingWhere(towns: readonly string[]): string {
  const t = [...new Set(towns)].sort(
    (a, b) => Number(b === "Bend") - Number(a === "Bend"),
  );
  if (t[0] === "Bend")
    return t.length === 1
      ? "Bend"
      : t.length === 2
        ? `Bend & ${t[1]}`
        : "Bend & nearby";
  return t.length === 1 ? t[0] : "Central Oregon";
}

export type ReelPairingMeta = NonNullable<ReelSpec["pairing"]>;

/**
 * A place's name for the screen: Google's name (as the carousel prints
 * it) without a business suffix ("Company", "and Roastery", "Roasters",
 * "Co.", a trailing "Coffee House", "Coffee Co." or "Cafe": "Big Sky
 * Bagels Coffee House" is "Big Sky Bagels") or a branch's part of town
 * ("Northwest Crossing", "NWX", "Old Mill", "Downtown", "Eastside",
 * "Westside", "Midtown", "The Box Factory", a last "Bend"), so long as
 * two words are left. The caption keeps the whole name.
 */
export function shortPlace(name: string): string {
  const SUFFIX =
    /\s+(?:(?:and|&)\s+roastery|roastery|roasters|roasting(?:\s+(?:co\.?|company))?|coffee\s+house|coffee\s+co\.?|caf[eé]|company|co\.?|northwest\s+crossing|nwx|old\s+mill|downtown|eastside|westside|midtown|(?:the\s+)?box\s+factory|bend)$/i;
  const words = (s: string) => s.trim().split(/\s+/).length;
  let n = name.trim();
  while (SUFFIX.test(n) && words(n.replace(SUFFIX, "")) >= 2)
    n = n.replace(SUFFIX, "");
  return n;
}

/**
 * The hook leads with the payoff, in two short lines of our words (8
 * words at most, as every Instagram hook: docs/voice.md): what the
 * grown-ups get, then what the kids get ("Coffee for you. / Playgrounds
 * for them."; lib/social/mashup.ts mashupPayoff, which the caption's
 * first line shares). The highlighter goes under the kids' word.
 */
export function pairingHook(
  theme: ReelPairingMeta["theme"],
  f: CopyFacts,
  month: number,
): { hook: string; highlight: string } {
  const p = mashupPayoff(theme, f, month);
  return {
    // The kids' line breaks by hand, so the card keeps its big type.
    hook: [`${p.you} for you.`, ...wrapLine(`${p.them} for them.`, 16)].join(
      "\n",
    ),
    highlight: p.word,
  };
}

/**
 * A line broken greedily at `max` characters, "a", "an", "the" and "+"
 * kept with the word after them and no one word left alone on the last
 * line ("Indoor play / for them.", not "Indoor play for / them.").
 */
export function wrapLine(text: string, max: number): string[] {
  const words: string[] = [];
  let glue = "";
  for (const w of text.trim().split(/\s+/)) {
    if (/^(a|an|the|\+)$/i.test(w)) glue += `${w} `;
    else {
      words.push(`${glue}${w}`);
      glue = "";
    }
  }
  if (glue) words.push(glue.trim());
  const lines: string[][] = [];
  for (const w of words) {
    const last = lines.at(-1);
    if (last && [...last, w].join(" ").length <= max) last.push(w);
    else lines.push([w]);
  }
  const end = lines.at(-1)!;
  const prev = lines.at(-2);
  if (end.length === 1 && prev && prev.length >= 2) end.unshift(prev.pop()!);
  return lines.map((l) => l.join(" "));
}

/**
 * The week's music search (lib/reels/music.ts pickAudio): an upbeat
 * search (list-format.ts KEYWORDS), turning over by pairing week; the
 * holiday one from December 1 to 24. Never the list reel's keyword the
 * same week.
 */
const PAIRING_KEYWORDS = KEYWORDS;

export function pairingMusicKeyword(week: string): string {
  const wed = pairingDay(week);
  const [, m, d] = wed.split("-").map(Number);
  const list = musicKeyword(week);
  if (m === 12 && d <= 24)
    return list === HOLIDAY_KEYWORD ? "festive upbeat" : HOLIDAY_KEYWORD;
  const n = PAIRING_KEYWORDS.length;
  const k = Math.floor(daysBetween(MASHUP_EPOCH, week) / 14);
  const at = ((k % n) + n) % n;
  return PAIRING_KEYWORDS[at] === list
    ? PAIRING_KEYWORDS[(at + 1) % n]
    : PAIRING_KEYWORDS[at];
}

/** The rows, in order, from a pairing spec's items. */
export function pairingRows(spec: Pick<ReelSpec, "items">): MashupRow[] {
  return pairingCards(spec).map((c) => c.row);
}

/** Each row with its item's written lines, from the same item, in order. */
export function pairingCards(
  spec: Pick<ReelSpec, "items">,
): { row: MashupRow; aboutLine: string; playLine: string }[] {
  return [...spec.items]
    .sort((a, b) => a.n - b.n)
    .flatMap((i) =>
      i.pair
        ? [
            {
              row: i.pair as MashupRow,
              aboutLine: i.aboutLine ?? "",
              playLine: i.playLine ?? "",
            },
          ]
        : [],
    );
}

/**
 * A spec's written lines to check (lib/reels/pairing-lines.ts), each with
 * the facts it may say: a place line Google's texts about its place, a
 * play line our park profile (`anchorFacts`; an event or indoor place has
 * none, so a play line there has no facts and fails). Also each line
 * that can't be checked at all: a place line with no Google texts.
 */
export function specLines(spec: Pick<ReelSpec, "items" | "week">): {
  lines: LineIn[];
  orphans: { n: number; slot: "place" | "play" }[];
} {
  const lines: LineIn[] = [];
  const orphans: { n: number; slot: "place" | "play" }[] = [];
  if (!spec.week) return { lines, orphans };
  for (const it of [...spec.items].sort((a, b) => a.n - b.n)) {
    if (!it.pair) continue;
    if (it.aboutLine !== undefined) {
      if (!it.pair.google) orphans.push({ n: it.n, slot: "place" });
      else
        lines.push({
          n: it.n,
          slot: "place",
          line: it.aboutLine,
          facts: googleFacts(it.pair.google),
          drinksLed: drinksLed(it.pair.google),
        });
    }
    if (it.playLine !== undefined) {
      // The facts as they were when it was drafted (never today's
      // profiles: the server and the Mac check the same words).
      const facts = it.playFacts ?? null;
      if (facts === null) orphans.push({ n: it.n, slot: "play" });
      else lines.push({ n: it.n, slot: "play", line: it.playLine, facts });
    }
  }
  return { lines, orphans };
}

const DAY3 = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * One pair as its card shows it: the place's short name and town, the
 * way between them ("6-minute walk", shown beside the town; a drive has
 * no minutes in our data, so "Short drive", never shown: it tells
 * nobody anything), the anchor's label (only an event's day,
 * time and place, "Sat 10:30 am · Downtown Bend Library": a park's or a
 * play gym's name says what it is, and the weather never shows), its
 * name, and its line (an event's: what it is, without the day and place
 * the label has).
 */
export function pairCard(r: MashupRow) {
  let label = "";
  let line = r.trait.replace(/[.\s]+$/, "");
  if (r.kind === "event" && r.event) {
    const day = DAY3[weekdayOf(r.event.day)];
    label = `${day} ${clock(r.event.start)}${r.event.venue ? ` · ${r.event.venue}` : ""}`;
    // "Saturday at 10:30 AM, at the library. Kids build..." is "Kids build..."
    const m = /^[A-Z][a-z]+day at [^.]*\.\s+(.+)$/.exec(line);
    if (m) line = m[1].replace(/[.\s]+$/, "");
  }
  return {
    place: shortPlace(r.place),
    town: r.town,
    chip: r.walk ? r.apart : "Short drive",
    walk: r.walk,
    label,
    park: r.park,
    // The last two words stay together: never one word alone on the
    // card's last line ("for / preschoolers"); nor a number and its
    // words ("ages 6 / and under").
    line: keepLastTwo(keepNumbers(line)),
  };
}

/**
 * A park row as an evergreen reel card has it: the all-year line fixed
 * when its carousel was made (mashup.ts withCardLines), never the
 * month's, and never read from today's profiles (a profile edit between
 * draft and publish can't change it). Indoor places and events keep
 * theirs.
 */
export function cardRow(r: MashupRow): MashupRow {
  return r.kind === "park" ? { ...r, trait: r.cardLine ?? "" } : r;
}

/** A number never parts from the two words after it ("6 and under"). */
const keepNumbers = (s: string) =>
  s.replace(/\b(\d+) (\S+) (\S+)/g, "$1\u00a0$2\u00a0$3");

/**
 * A name on a card: "&" stays with the word after it, and a short last
 * word (4 letters or fewer) with the one before ("Midtown Yacht Club",
 * never "Club" alone on a line).
 */
export const keepName = (s: string) =>
  s.replace(/ & /g, " &\u00a0").replace(/ (\S{1,4})$/, "\u00a0$1");

/** A line whose last two words never part (a no-break space between). */
export const keepLastTwo = (s: string) => s.replace(/ (\S+)$/, "\u00a0$1");

/**
 * The words a card shows (its hold time grows with them), its place line
 * (`about`, the item's written line) too.
 */
export function cardWords(c: ReturnType<typeof pairCard>, about = ""): number {
  return [c.place, c.town, about, c.chip, c.label, c.park, c.line]
    .join(" ")
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** How long a card holds: 3 s + 0.12 s a word, 4.5 to 7 s (tenths). */
export function cardSeconds(words: number): number {
  const s = PAIRING.pairBase + PAIRING.pairPerWord * words;
  return +Math.min(PAIRING.pairMax, Math.max(PAIRING.pairMin, s)).toFixed(1);
}

/**
 * Each pair's hold, in order, from a spec's rows: by its words, and
 * squeezed by one share when the reel would run past 40 s (never below
 * 4.5 s a card).
 */
export function pairHolds(spec: Pick<ReelSpec, "items">): number[] {
  const holds = pairingCards(spec).map((c) => {
    const card = pairCard(c.row);
    return cardSeconds(
      cardWords(c.playLine ? { ...card, line: c.playLine } : card, c.aboutLine),
    );
  });
  const room = PAIRING.maxSeconds - PAIRING.hookSeconds - PAIRING.endSeconds;
  const total = holds.reduce((a, b) => a + b, 0);
  if (total <= room) return holds;
  return holds.map((h) =>
    Math.max(PAIRING.squeezeMin, Math.floor((h * room * 10) / total) / 10),
  );
}

/** The reel's length: the hook, each pair's hold and the end card. */
export const pairingSeconds = (spec: Pick<ReelSpec, "items">) =>
  +(
    PAIRING.hookSeconds +
    pairHolds(spec).reduce((a, b) => a + b, 0) +
    PAIRING.endSeconds
  ).toFixed(2);

/** Everything a pairing reel says, made from its week, meta and rows. */
export function pairingFields(o: {
  week: string;
  pairing: ReelPairingMeta;
  rows: readonly ReelPair[];
}): Pick<
  ReelSpec,
  "title" | "sub" | "hook" | "end" | "caption" | "songMood" | "topic"
> & {
  items: ReelItem[];
  headline: string;
  highlight: string;
} {
  const wed = pairingDay(o.week);
  const month = Number(wed.slice(5, 7));
  const m = o.pairing;
  // The reel stays evergreen (James, December 15, 2026): the weather chose
  // its pairs (indoor picks first) but is never said, on screen or in the
  // caption (the carousel's own caption still says it, and its rows'
  // "If it clears up" is "At the park" here).
  const rows = (o.rows as readonly MashupRow[]).map((r) =>
    r.kind === "park" && r.label === CLEARS_UP
      ? { ...r, label: "At the park" }
      : r,
  );
  const facts = rowFacts(rows, { weather: null, shops: m.shops });
  const copy = mashupCopy(m.theme, facts, month, m.variant, wed);
  const post = composeMashup(m.theme, rows, copy, {
    month,
    cycle: m.cycle,
    // A reel has no keyword DMs: "Link in bio."
    dms: false,
    tags: m.tags,
    variant: m.variant,
    weather: facts.weather,
    shops: m.shops,
    slotDate: wed,
    opener: m.opener,
  });
  const hook = pairingHook(m.theme, facts, month);
  return {
    title: pairingKicker(
      o.week,
      rows.map((r) => r.town),
    ),
    sub: listDates(fridayToSunday(wed)),
    hook: hook.hook,
    end: PAIRING_END,
    caption: post.caption ?? "",
    songMood: pairingMusicKeyword(o.week),
    topic: m.theme,
    headline: copy.headline,
    highlight: hook.highlight,
    items: o.rows.map((r, i) => {
      // With season draws on (stamped on its carousel), a park's card
      // says only an all-year draw, or nothing: never the month's line.
      const row = m.seasonDraws ? cardRow(r as MashupRow) : r;
      const c = pairCard(row as MashupRow);
      // What a play line may say about a park, as it stands now (the
      // server checks the line against this, never its own profiles).
      const playFacts = anchorFacts(
        row as MashupRow,
        month,
        new Date(`${wed}T12:00:00Z`),
        { evergreen: m.seasonDraws === true },
      );
      return {
        n: i + 1,
        kind: "place" as const,
        name: c.place,
        icon: THEME_ICON[m.theme],
        icon2: r.anchorIcon,
        say: c.line,
        town: r.town,
        pair: r,
        ...(playFacts !== null ? { playFacts } : {}),
      };
    }),
  };
}

/**
 * The reel spec for a week, from its carousel's rows and meta (as the
 * drafter writes it: parse it for a full ReelSpec).
 */
export function pairingSpec(o: {
  week: string;
  pairing: ReelPairingMeta;
  rows: readonly ReelPair[];
}): ReelSpecInput {
  const f = pairingFields(o);
  return {
    id: pairingId(o.week),
    kind: "pairing",
    theme: "crayon",
    week: o.week,
    topic: f.topic,
    source: "pairings",
    title: f.title,
    sub: f.sub,
    hook: f.hook,
    end: f.end,
    items: f.items,
    caption: f.caption,
    songMood: f.songMood,
    songIdeas: [],
    pairing: o.pairing,
  };
}

/**
 * The carousel (a queued park pairings post) as a pairing reel's source:
 * its rows, theme, cycle, copy variant, weather, shops, opener and tags,
 * and when Google's names were read (its make). Null when it isn't one.
 */
export function pairingSource(post: {
  id: number;
  kind: string;
  createdAt: Date;
  spec: unknown;
}): { pairing: ReelPairingMeta; rows: ReelPair[] } | null {
  if (post.kind !== "mashup") return null;
  const spec = post.spec as PostSpec;
  const m = spec?.facts?.mashup;
  if (!m || !Array.isArray(spec.slides)) return null;
  const rows = rowsOf(spec);
  if (rows.length < PAIRS_MIN || rows.length > PAIRS_MAX) return null;
  return {
    rows: rows.map((r) => ({ ...r }) as ReelPair),
    pairing: {
      theme: m.theme as ReelPairingMeta["theme"],
      cycle: m.cycle,
      variant: m.variant ?? 0,
      weather: m.weather ?? null,
      shops: m.shops ?? null,
      opener: spec.opener ?? null,
      ...(m.seasonDraws === true ? { seasonDraws: true as const } : {}),
      tags: (spec.tags ?? []).map((t) => ({
        domain: t.domain,
        handle: t.handle,
        igId: t.igId,
        role: t.role,
      })),
      source: { postId: post.id, namesAt: post.createdAt.toISOString() },
    },
  };
}

/** A pair as its identity: the place, the anchor, the event date it holds. */
const pairKey = (r: MashupRow | ReelPair) =>
  JSON.stringify([
    r.placeId,
    r.parkSlug,
    r.kind,
    r.event?.slug ?? null,
    r.event?.day ?? null,
    r.event?.start ?? null,
  ]);

/**
 * Is the carousel still the one the reel was made from (the same pairs,
 * in order, and theme)? Null when it is. The publisher asks right before
 * the reel's container: a carousel redrawn since (an event changed) or
 * made again means the reel's video is out of date.
 */
export function carouselMismatch(
  spec: Pick<ReelSpec, "items" | "pairing">,
  carousel: PostSpec,
): string | null {
  const theirs = rowsOf(carousel).map(pairKey);
  const ours = pairingRows(spec).map(pairKey);
  if (carousel.facts?.mashup?.theme !== spec.pairing?.theme)
    return "The carousel's theme changed since the reel was made.";
  if (theirs.join("|") !== ours.join("|"))
    return "The carousel's pairs changed since the reel was made (an event moved or a pair dropped).";
  // Made with the season switch on or off, as its carousel was.
  if (
    (spec.pairing?.seasonDraws === true) !==
    (carousel.facts?.mashup?.seasonDraws === true)
  )
    return "The carousel's season stamp isn't the reel's.";
  // Every word the reel shows from its rows is the carousel's, and so
  // are the facts its place lines were written from: a spec drafted from
  // a stale copy is out of date.
  const shown = (r: MashupRow | ReelPair) =>
    JSON.stringify([
      r.place,
      r.park,
      r.town,
      r.apart,
      r.trait,
      r.label,
      // The evergreen card line, fixed when the carousel was made.
      r.cardLine ?? null,
      // By value: the carousel's jsonb keeps its keys in its own order.
      r.google
        ? [
            r.google.editorial ?? null,
            r.google.generative ?? null,
            r.google.review ?? null,
          ]
        : null,
    ]);
  const want = rowsOf(carousel).map(shown);
  if (pairingRows(spec).some((r, i) => shown(r) !== want[i]))
    return "The carousel's words changed since the reel was made.";
  return null;
}

/**
 * Everything that stops a pairing reel, in words: the week, its pairs
 * (each place, brand and anchor once, as the carousel picks them:
 * lib/social/mashup.ts pickPairs), and every word exactly as its rows
 * make it (it's never edited by hand: draft it again).
 */
export function pairingProblems(
  spec: ReelSpec,
  isIcon: (name: string) => boolean,
): string[] {
  const out: string[] = [];
  if (!spec.week || !mashupParity(spec.week))
    out.push(
      `a pairing reel's week is a park pairings week (every other Monday from ${MASHUP_EPOCH})`,
    );
  if (!spec.pairing)
    return [...out, "a pairing reel needs its pairing (draft it again)"];
  if (spec.week && spec.id !== pairingId(spec.week))
    out.push(`a pairing reel's id is ${pairingId(spec.week)}`);
  const items = [...spec.items].sort((a, b) => a.n - b.n);
  if (items.length < PAIRS_MIN || items.length > PAIRS_MAX)
    out.push(
      `a pairing reel has ${PAIRS_MIN} to ${PAIRS_MAX} pairs (this has ${items.length})`,
    );
  if (items.some((it, i) => it.n !== i + 1))
    out.push("pairs must be numbered 1, 2, 3... once each");
  if (items.some((it) => !it.pair))
    return [...out, "every pair needs its row (draft it again)"];
  const twice = (key: (p: ReelPair) => string, what: string) => {
    const seen = new Set<string>();
    for (const it of items) {
      const k = key(it.pair!);
      if (seen.has(k)) out.push(`pair ${it.n}: ${what} is in two pairs`);
      seen.add(k);
    }
  };
  twice((p) => p.placeId, "its place");
  twice((p) => cleanName(p.place).toLowerCase(), "its place's name");
  twice((p) => p.parkSlug, "its anchor");
  if (spec.pages !== undefined || spec.teaser !== undefined)
    out.push("a pairing reel has no pages or teaser");
  if (spec.songIdeas.length) out.push("a pairing reel has no song ideas");
  if (!spec.week) return out;
  const want = pairingFields({
    week: spec.week,
    pairing: spec.pairing,
    rows: items.map((i) => i.pair!),
  });
  for (const k of ["title", "sub", "hook", "end", "songMood", "topic"] as const)
    if (spec[k] !== want[k])
      out.push(`${k} must be "${want[k]}" (made from its pairs, never typed)`);
  if (spec.source !== "pairings") out.push('source must be "pairings"');
  if (spec.caption !== want.caption)
    out.push(
      "the caption isn't the one its pairs make (lib/reels/pairing.ts): draft it again",
    );
  items.forEach((it, i) => {
    const w = want.items[i];
    const shown = (x: ReelItem) =>
      JSON.stringify([x.n, x.kind, x.name, x.icon, x.icon2, x.say, x.town]);
    if (shown(it) !== shown(w))
      out.push(`pair ${it.n}: its words aren't the ones its row makes`);
    const extra = (
      [
        "slug",
        "sayKid",
        "when",
        "where",
        "asListed",
        "facts",
        "days",
        "venue",
        "eventKind",
        "meta",
        "rank",
      ] as const
    ).filter((k) => it[k] !== undefined);
    if (extra.length)
      out.push(`pair ${it.n}: a pairing reel has no ${extra.join(", ")}`);
    for (const name of [it.icon, it.icon2 ?? ""])
      if (!isIcon(name))
        out.push(`pair ${it.n}: icon "${name}" isn't in the kit`);
  });
  // The lines written on the Monday run: each by every rule
  // (lib/reels/pairing-lines.ts), together too, and only from its facts
  // (Google's texts for a place line, our park profile for a play line).
  const { lines, orphans } = specLines(spec);
  for (const o of orphans)
    out.push(`${lineName(o)}: there are no facts to write it from`);
  for (const p of linesProblems(
    lines,
    Number(pairingDay(spec.week).slice(5, 7)),
  ))
    out.push(`${lineName(p)}: ${p.why}`);
  // No drinks talk, ever, in anything shown or said (lib/social/mashup.ts).
  const shown = [
    spec.title,
    spec.hook,
    ...items.flatMap((i) => [
      i.name,
      i.say,
      i.aboutLine ?? "",
      i.playLine ?? "",
      i.pair!.park,
      i.pair!.label,
      i.pair!.town,
    ]),
    ...spec.caption.split("\n").filter((l) => !MENTION_LINE.test(l)),
  ];
  for (const s of shown)
    if (NO_DRINKS.test(s))
      out.push(`"${s.slice(0, 60)}" has a drinks word: never in a pairing`);
  return out;
}

const PAIR_COLORS = ["#e5432f", "#2f78d4", "#3aa35b", "#8a5cc6", "#f58a2c"];
/** Each card's tilt, in turn, so the cards read as a hand-dealt stack. */
const PAIR_TILTS = [-1.5, 1, -0.5];

/**
 * The hook's second doodle: what the kids get, a playground (indoors, a
 * house). Never the weather (a rain cloud dates the reel).
 */
function anchorDoodle(rows: readonly MashupRow[]): string {
  return rows.every((r) => r.sheltered) ? "home" : "playground";
}

/**
 * The cover's pill: "4 coffee stops + playgrounds" (no dates: it stays
 * fresh on the grid), the caption's own words (mashup.ts setPhrase).
 */
const coverPill = (theme: ReelPairingMeta["theme"], f: CopyFacts, n: number) =>
  setPhrase(theme, f, n);

/** "Farewell Bend Park" never leaves "Park" alone on a line. */
const keepPark = (s: string) => s.replace(/ (Park)$/, "\u00a0$1");

/**
 * What the template (scripts/reels/list.html, its pairing screens) draws,
 * all from the spec: the hook, one card per pair, the end card and the
 * cover.
 */
export function pairingView(spec: ReelSpec) {
  const m = spec.pairing!;
  const rows = pairingRows(spec);
  const facts = rowFacts(rows, { weather: null, shops: m.shops });
  const week = spec.week ?? "2026-11-30";
  const month = Number(pairingDay(week).slice(5, 7));
  const icon = THEME_ICON[m.theme];
  const wc = WEEK_COLORS[isoWeek(pairingDay(week)) % WEEK_COLORS.length];
  return {
    title: spec.title,
    where: pairingWhere(rows.map((r) => r.town)),
    hook: spec.hook,
    highlight: pairingHook(m.theme, facts, month).highlight,
    icon,
    anchor: anchorDoodle(rows),
    pairs: rows.map((r, i) => {
      const c = pairCard(r);
      // The lines the Monday run wrote (none: the card goes without a
      // place line, and with the park's own line).
      const w = pairingCards(spec)[i];
      return {
        n: i + 1,
        of: rows.length,
        ...c,
        about: w?.aboutLine ?? "",
        line: w?.playLine ? keepLastTwo(keepNumbers(w.playLine)) : c.line,
        place: keepName(c.place),
        park: keepName(keepPark(c.park)),
        anchorIcon: r.anchorIcon,
        color: PAIR_COLORS[i % PAIR_COLORS.length],
        tilt: PAIR_TILTS[i % PAIR_TILTS.length],
      };
    }),
    end: spec.end.replace(" for ", "\nfor "),
    send: PAIRING_SEND.replace(" it to ", " it\nto "),
    follow: pairingFollow().replace(" every ", "\nevery "),
    // The list reel's crayon, on the end card's corner.
    endIcon: "crayon",
    // The cover leads with where, as the hook does (pcover: V.where),
    // then the set ("4 food truck lots + play spots").
    cover: {
      color: wc,
      pill: coverPill(m.theme, facts, rows.length),
    },
  };
}
export type PairingView = ReturnType<typeof pairingView>;

/** One pair as a line ("Thump Coffee + Drake Park, Bend (6-minute walk)"). */
export function pairingLine(i: Pick<ReelItem, "n" | "pair">): string {
  const p = i.pair;
  if (!p) return `${i.n}.`;
  return `${i.n}. ${p.place} + ${p.park}, ${p.town} (${p.apart.toLowerCase()})`;
}

/**
 * A published pairing reel's pairs as the carousel's pair slides (its
 * pairing page is born from them: lib/pairing-pages-data.ts).
 */
export function pairSlides(spec: Pick<ReelSpec, "items" | "pairing">) {
  const rows = pairingRows(spec);
  const icon = spec.pairing ? THEME_ICON[spec.pairing.theme] : "cup";
  return rows.map((r, i): Extract<SlideSpec, { t: "pair" }> => ({
    t: "pair",
    n: i + 1,
    of: rows.length,
    icon,
    place: r.place,
    park: r.park,
    town: r.town,
    apart: r.apart,
    walk: r.walk,
    trait: r.trait,
    placeId: r.placeId,
    parkSlug: r.parkSlug,
    site: r.site,
    kind: r.kind,
    label: r.label,
    sheltered: r.sheltered,
    href: r.href,
    anchorIcon: r.anchorIcon,
  }));
}
