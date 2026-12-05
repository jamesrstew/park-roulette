import { LIST, pageSeconds } from "./list-format";
import { PAIRING, pairHolds } from "./pairing";
import type { ReelSpec } from "./spec";

/**
 * A reel's timeline: the plan of beats, then one state per frame. The
 * template (scripts/reels/frame.html) draws a state; frames with the same
 * state are screenshotted once. Pure, so the timings are tested.
 *
 * Countdown (approved November 2026): hook 2.6 s, then for #5..#2 the name
 * is written onto the list (1.2 s) and its card holds 4.6 s, a 1.2 s beat
 * ("And #1 is..."), #1 written and circled (1.8 s), its card 5.2 s, and
 * the end 3.4 s: 37.4 s in all.
 *
 * Weekend: a hook card 2.6 s, each event's card 4.6 s, and an end card
 * that holds 5.5 s (it's the one people screenshot): about 26.5 s.
 * No ranks and no list.
 *
 * List ("This weekend with kids"): the hook 3.0 s, each page 1.6 s plus
 * 1.5 s per event (5 s to 9.1 s), and the end card 4.5 s, at most 45 s.
 *
 * Pairing (the park pairings): the hook 2 s, each pair 3 s plus 0.09 s
 * a word on its card (4 to 6.5 s, squeezed to keep the reel within 26 s;
 * the next card is dealt on top of the last over its first 0.28 s), and
 * the end card 3 s (its card fades in the last 0.3 s, so the replay's
 * cut to the hook is soft): about 22 s for 4 pairs.
 */

export const FPS = 30;
/** The line boil: the wobble filter is re-seeded every 4 frames (3 seeds). */
export const BOIL = 4;

export type Beat =
  | { kind: "hook" | "drum" | "end"; s: number }
  | { kind: "reveal" | "card"; s: number; n: number }
  /** A list reel's page (n is the page, from 1). */
  | { kind: "page"; s: number; n: number }
  /** A pairing reel's pair (n from 1). */
  | { kind: "pair"; s: number; n: number };

type Planned = Pick<ReelSpec, "kind" | "items"> &
  Partial<Pick<ReelSpec, "pages" | "pairing">>;

export const sec = (s: number) => Math.round(s * FPS);
const ramp = (f: number, a: number, b: number) =>
  Math.max(0, Math.min(1, (f - a) / (b - a)));

export function plan(spec: Planned): Beat[] {
  if (spec.kind === "pairing")
    return [
      { kind: "hook", s: PAIRING.hookSeconds },
      ...pairHolds(spec).map((s, i) => ({
        kind: "pair" as const,
        s,
        n: i + 1,
      })),
      { kind: "end", s: PAIRING.endSeconds },
    ];
  if (spec.kind === "list")
    return [
      { kind: "hook", s: LIST.hookSeconds },
      ...(spec.pages ?? []).map((p, i) => ({
        kind: "page" as const,
        s: pageSeconds(p.items.length),
        n: i + 1,
      })),
      { kind: "end", s: LIST.endSeconds },
    ];
  if (spec.kind === "weekend") {
    const order = [...spec.items].sort((a, b) => a.n - b.n);
    return [
      { kind: "hook", s: 2.6 },
      ...order.map((i) => ({ kind: "card" as const, s: 4.6, n: i.n })),
      { kind: "end", s: 5.5 },
    ];
  }
  const out: Beat[] = [{ kind: "hook", s: 2.6 }];
  for (const n of [5, 4, 3, 2])
    out.push({ kind: "reveal", s: 1.2, n }, { kind: "card", s: 4.6, n });
  out.push(
    { kind: "drum", s: 1.2 },
    { kind: "reveal", s: 1.8, n: 1 },
    { kind: "card", s: 5.2, n: 1 },
    { kind: "end", s: 3.4 },
  );
  return out;
}

export type ListRow = { wipe: number; hl?: boolean; ring?: number };

/** What one frame shows. Text and icons come from the spec (set up once). */
export type FrameState =
  | {
      screen: "list";
      rows: Record<number, ListRow>;
      call?: "hook" | "drum" | "end";
      callTop?: number;
      callIn?: number;
    }
  | { screen: "card"; n: number; t: number }
  /** Weekend's hook and end cards: t seconds into the beat. */
  | { screen: "hook" | "end"; t: number }
  /** The weekend cover: its own design for the profile grid. */
  | { screen: "cover" }
  /**
   * A list reel (an overlay over B-roll), t seconds in (held once it
   * settles): the hook (its circle scribbles on); a page and its crayon
   * wipe out (0..1); the end card (a hard cut back to the hook loops it);
   * the cover.
   */
  | { screen: "lhook"; t: number }
  | { screen: "lpage"; page: number; t: number; wipe: number }
  | { screen: "lend"; t: number }
  | { screen: "lcover" }
  /**
   * A pairing reel, over B-roll too: its hook, a pair (n) dealt on top of
   * the last one (deal 0..1), the end card (its card fading out, 0..1)
   * and the cover.
   */
  | { screen: "phook"; t: number }
  | { screen: "ppair"; n: number; t: number; deal: number; thud: boolean }
  | { screen: "pend"; t: number; fade: number }
  | { screen: "pcover" };

export type Frame = FrameState & { seed: number };

export function frames(spec: Planned): Frame[] {
  const out: Frame[] = [];
  const shown = new Set<number>();
  for (const beat of plan(spec)) {
    const len = sec(beat.s);
    const snap = new Set(shown);
    for (let i = 0; i < len; i++) {
      const seed = (Math.floor(out.length / BOIL) % 3) + 1;
      out.push({ ...state(spec.kind, beat, i, snap), seed });
    }
    if (beat.kind === "reveal") shown.add(beat.n);
  }
  return out;
}

function state(
  kind: ReelSpec["kind"],
  beat: Beat,
  i: number,
  snap: Set<number>,
): FrameState {
  if (kind === "list") return listState(beat, i);
  if (kind === "pairing") return pairingState(beat, i);
  const t = +(i / FPS).toFixed(2);
  if (beat.kind === "card") return { screen: "card", n: beat.n, t };
  if (kind === "weekend")
    return { screen: beat.kind === "end" ? "end" : "hook", t };
  const rows: Record<number, ListRow> = {};
  for (const m of snap) rows[m] = { wipe: 1 };
  if (beat.kind === "hook")
    return { screen: "list", rows, call: "hook", callTop: 1120, callIn: 1 };
  if (beat.kind === "reveal") {
    rows[beat.n] = { wipe: ramp(i, 0, sec(0.3)), hl: true };
    if (beat.n === 1) rows[1].ring = ramp(i, sec(0.4), sec(0.75));
    return { screen: "list", rows };
  }
  if (beat.kind === "drum")
    return {
      screen: "list",
      rows,
      call: "drum",
      callIn: ramp(i, 0, sec(0.15)),
    };
  rows[1] = { ...rows[1], ring: 1 };
  return {
    screen: "list",
    rows,
    call: "end",
    callTop: 1120,
    callIn: ramp(i, 0, sec(0.13)),
  };
}

/** Everything on a list page has landed by then: later frames hold. */
const LIST_SETTLE = 0.8;

function listState(beat: Beat, i: number): FrameState {
  const len = sec(beat.s);
  const t = +(Math.min(i, sec(LIST_SETTLE)) / FPS).toFixed(2);
  if (beat.kind === "page")
    return {
      screen: "lpage",
      page: beat.n,
      t,
      wipe: +ramp(i, len - sec(LIST.wipeSeconds), len - 1).toFixed(3),
    };
  if (beat.kind === "end") return { screen: "lend", t };
  return { screen: "lhook", t };
}

/** Everything on a pair's card has landed by then: later frames hold. */
const PAIR_SETTLE = 1;

function pairingState(beat: Beat, i: number): FrameState {
  const len = sec(beat.s);
  const t = +(Math.min(i, sec(PAIR_SETTLE)) / FPS).toFixed(2);
  if (beat.kind === "pair")
    return {
      screen: "ppair",
      n: beat.n,
      t,
      deal: +ramp(i, 0, sec(PAIRING.dealSeconds)).toFixed(3),
      // The two frames after it lands: its shadow thuds.
      thud: i >= sec(PAIRING.dealSeconds) && i < sec(PAIRING.dealSeconds) + 2,
    };
  if (beat.kind === "end")
    return {
      screen: "pend",
      t,
      fade: +ramp(i, len - sec(PAIRING.endFade), len - 1).toFixed(3),
    };
  return { screen: "phook", t };
}

/**
 * The cover: the countdown's hook, settled, with the ranking hidden; the
 * weekend's own grid-sized design (two giant words, the dates, a doodle).
 */
export function cover(spec: Pick<ReelSpec, "kind">): Frame {
  if (spec.kind === "list") return { screen: "lcover", seed: 1 };
  if (spec.kind === "pairing") return { screen: "pcover", seed: 1 };
  return spec.kind === "weekend"
    ? { screen: "cover", seed: 1 }
    : { screen: "list", rows: {}, call: "hook", callTop: 1120, seed: 1 };
}

/**
 * Each beat's settled frame (2 frames before it ends; a list page's
 * before its wipe), for review sheets.
 */
export function settled(spec: Planned) {
  let f = 0;
  return plan(spec).map((b) => {
    const out =
      spec.kind === "list" && b.kind === "page"
        ? sec(LIST.wipeSeconds)
        : spec.kind === "pairing" && b.kind === "end"
          ? sec(PAIRING.endFade)
          : 0;
    const at = f + sec(b.s) - out - 2;
    f += sec(b.s);
    return { beat: b, frame: at };
  });
}

const ORDINAL = ["", "first", "second", "third", "fourth", "fifth"];

/**
 * Where each card starts, in seconds, and the reel's length: how the
 * reel page says how far people watched ("until #4", "until the second
 * event", "until the end card"). The hook has no label.
 */
export function beatMarks(spec: Planned): {
  seconds: number;
  beats: { label: string | null; start: number }[];
} {
  const beats: { label: string | null; start: number }[] = [];
  let t = 0;
  for (const b of plan(spec)) {
    const start = +t.toFixed(2);
    if (b.kind === "hook") beats.push({ label: null, start });
    else if (b.kind === "page") beats.push({ label: `page ${b.n}`, start });
    else if (b.kind === "pair")
      beats.push({ label: `the ${ORDINAL[b.n]} pair`, start });
    else if (b.kind === "card")
      beats.push({
        label:
          spec.kind === "countdown"
            ? `#${b.n}, the ${ORDINAL[6 - b.n]} park`
            : `the ${ORDINAL[b.n]} event`,
        start,
      });
    else if (b.kind === "end") beats.push({ label: "the end card", start });
    t += b.s;
  }
  return { seconds: +t.toFixed(2), beats };
}

/** A reel's length in seconds, as rendered (every beat in whole frames). */
export const reelSeconds = (spec: Planned) =>
  plan(spec).reduce((n, b) => n + sec(b.s), 0) / FPS;
