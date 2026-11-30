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
 */

export const FPS = 30;
/** The line boil: the wobble filter is re-seeded every 4 frames (3 seeds). */
export const BOIL = 4;

export type Beat =
  | { kind: "hook" | "drum" | "end"; s: number }
  | { kind: "reveal" | "card"; s: number; n: number };

export const sec = (s: number) => Math.round(s * FPS);
const ramp = (f: number, a: number, b: number) =>
  Math.max(0, Math.min(1, (f - a) / (b - a)));

export function plan(spec: Pick<ReelSpec, "kind" | "items">): Beat[] {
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
  | { screen: "cover" };

export type Frame = FrameState & { seed: number };

export function frames(spec: Pick<ReelSpec, "kind" | "items">): Frame[] {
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

/**
 * The cover: the countdown's hook, settled, with the ranking hidden; the
 * weekend's own grid-sized design (two giant words, the dates, a doodle).
 */
export function cover(spec: Pick<ReelSpec, "kind">): Frame {
  return spec.kind === "weekend"
    ? { screen: "cover", seed: 1 }
    : { screen: "list", rows: {}, call: "hook", callTop: 1120, seed: 1 };
}

/** Each beat's settled frame (2 frames before it ends), for review sheets. */
export function settled(spec: Pick<ReelSpec, "kind" | "items">) {
  let f = 0;
  return plan(spec).map((b) => {
    const at = f + sec(b.s) - 2;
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
export function beatMarks(spec: Pick<ReelSpec, "kind" | "items">): {
  seconds: number;
  beats: { label: string | null; start: number }[];
} {
  const beats: { label: string | null; start: number }[] = [];
  let t = 0;
  for (const b of plan(spec)) {
    const start = +t.toFixed(2);
    if (b.kind === "hook") beats.push({ label: null, start });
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
