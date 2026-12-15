import { ABOUT_DRINKS, NO_DRINKS, type PlaceTexts } from "@/lib/social/mashup";
import { textProblems } from "@/lib/social/validate";

/**
 * A pairing reel's place lines (James, December 15, 2026): one line per
 * food place, written on the Mac's Monday run by Claude (/reel-week
 * pairing) from Google's texts about the place (the pair's `google`,
 * read when the carousel was made), in a Bend parent's voice: a
 * recommendation with a point of view ("Get the poke bowl, then claim a
 * heated bench"), never Google's generic words ("Lively food cart pod").
 * Every line is checked here, on the Mac before the render and on the
 * server before the reel goes; a line that breaks a rule is left off its
 * card (`cleanLines`), never the reel. Pure.
 */

/** A line longer than this is more than a glance, and may not fit. */
export const LINE_MAX = 56;

/**
 * A line opens with a recommendation: one of these verbs. Each line
 * opens with a different one.
 */
export const LINE_VERBS = [
  "Get",
  "Grab",
  "Order",
  "Try",
  "Split",
  "Share",
  "Snag",
  "Go",
  "Head",
  "Save",
  "Bring",
  "Claim",
  "Pick",
  "Start",
  "Aim",
  "Ask",
  "Sit",
  "Eat",
  "Score",
  "Hit",
  "Come",
  "Plan",
  "Skip",
  "Look",
  "Load",
  "Build",
  "Warm",
  "Park",
  "Stake",
  "Take",
  "Let",
  "Find",
  "Follow",
  "Fuel",
] as const;

/**
 * Words that say nothing about a place (Google's and marketing's), and
 * the voice guide's never-words: a line with one isn't ours.
 */
export const GENERIC =
  /\b(lively|vibrant|vibe|vibes|chill|cozy|cosy|bustling|delicious|tasty|yummy|great|amazing|awesome|perfect|nice|lovely|wonderful|fantastic|incredible|wide variety|variety|diverse|options|offers?|offering|features?|featuring|atmosphere|ambiance|ambience|spot|hub|something for everyone|whole family|local favorite|hidden gem|nestled|must-see|don't miss|boasts?|unforgettable|elevate|unwind|adventure awaits|fun|best|top-notch|quality)\b/i;

/** First person: a line is a recommendation, never "we" or "our". */
const FIRST_PERSON = /\b(i|i'm|i've|we|we're|we've|our|ours|us|my|me)\b/i;

/** Words too small or too common to tell two lines apart. */
const STOP = new Set(
  "a an the and or but for with to of in on at by from up out off over into onto under near next back down around across along then than its it's it that this there here their they them you your yours one two some more most just only also once again very both all any each every while when after before about".split(
    " ",
  ),
);

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’]/g, "'")
    .split(/[^a-z0-9'-]+/)
    .filter(Boolean);

/** A word's stem, enough to match "tacos" with "taco", "heated" with "heat". */
const stem = (w: string) => w.replace(/(ies|es|s|ed|ing)$/, "").slice(0, 6);

/** A line's own words: 4 letters or more, not a stop word or its verb. */
const content = (line: string) =>
  words(line)
    .slice(1)
    .filter((w) => w.length >= 4 && !STOP.has(w));

/** One line's problems, alone (the place's own texts for grounding). */
export function lineProblems(
  line: string,
  google: PlaceTexts | null | undefined,
  month: number,
): string[] {
  const out: string[] = [];
  const t = line.trim();
  if (t !== line || /\s{2,}/.test(line)) out.push("stray spaces");
  if (t.length > LINE_MAX) out.push(`longer than ${LINE_MAX} characters`);
  if (words(t).length < 4) out.push("fewer than 4 words");
  if (/[.!?…]$/.test(t)) out.push("no end punctuation");
  const first = t.split(/\s+/)[0] ?? "";
  if (!(LINE_VERBS as readonly string[]).includes(first))
    out.push(
      `opens with "${first}", not a recommendation (${LINE_VERBS.slice(0, 6).join(", ")}...)`,
    );
  if (FIRST_PERSON.test(t)) out.push("first person (no I, we, our)");
  if (NO_DRINKS.test(t) || ABOUT_DRINKS.test(t)) out.push("a drinks word");
  const generic = GENERIC.exec(t);
  if (generic) out.push(`"${generic[0]}" says nothing about the place`);
  if (/[^\x20-\x7e’—–]/.test(t)) out.push("an emoji or odd character");
  out.push(
    ...textProblems(t, { month, label: "line", plural: false }).map((p) =>
      p.replace(/^line: /, ""),
    ),
  );
  // Grounded: something on the line is in Google's words about the place
  // (a dish, a feature), so it's specific and true.
  const facts = [google?.editorial, google?.generative, google?.review]
    .filter(Boolean)
    .join(" ");
  const known = new Set(
    words(facts)
      .filter((w) => w.length >= 4)
      .map(stem),
  );
  if (!content(t).some((w) => known.has(stem(w))))
    out.push("nothing on it is in Google's words about the place");
  return out;
}

/**
 * The lines together: each opens with its own verb, and no two share a
 * word of 4 letters or more (stems: "tacos" and "taco") or a pair of
 * words, so no card reads like another.
 */
export function setProblems(
  lines: readonly { n: number; line: string }[],
): { n: number; why: string }[] {
  const out: { n: number; why: string }[] = [];
  for (let i = 0; i < lines.length; i++)
    for (let j = 0; j < i; j++) {
      const a = lines[j];
      const b = lines[i];
      const fa = a.line.split(/\s+/)[0]?.toLowerCase();
      if (fa && fa === b.line.split(/\s+/)[0]?.toLowerCase())
        out.push({ n: b.n, why: `opens like pair ${a.n}'s ("${fa}")` });
      const sa = new Set(content(a.line).map(stem));
      const shared = content(b.line).find((w) => sa.has(stem(w)));
      if (shared)
        out.push({ n: b.n, why: `shares "${shared}" with pair ${a.n}'s` });
      const pairs = (s: string) => {
        const w = words(s);
        return new Set(w.slice(1).map((x, k) => `${w[k]} ${x}`));
      };
      const pa = pairs(a.line);
      const both = [...pairs(b.line)].find(
        (p) => pa.has(p) && p.split(" ").some((x) => !STOP.has(x)),
      );
      if (both && !shared)
        out.push({ n: b.n, why: `shares "${both}" with pair ${a.n}'s` });
    }
  return out;
}

/** Every line's problems, alone and together, by pair number. */
export function linesProblems(
  lines: readonly {
    n: number;
    line: string;
    google: PlaceTexts | null | undefined;
  }[],
  month: number,
): { n: number; why: string }[] {
  return [
    ...lines.flatMap((l) =>
      lineProblems(l.line, l.google, month).map((why) => ({ n: l.n, why })),
    ),
    ...setProblems(lines),
  ];
}

/**
 * The lines that may go: each one's own problems drop it, then, in pair
 * order, a line too like one already kept drops. What's dropped, why.
 */
export function cleanLines(
  lines: readonly {
    n: number;
    line: string;
    google: PlaceTexts | null | undefined;
  }[],
  month: number,
): { keep: Set<number>; dropped: { n: number; why: string }[] } {
  const dropped: { n: number; why: string }[] = [];
  const kept: { n: number; line: string }[] = [];
  for (const l of [...lines].sort((a, b) => a.n - b.n)) {
    const own = lineProblems(l.line, l.google, month);
    if (own.length) {
      dropped.push({ n: l.n, why: own.join("; ") });
      continue;
    }
    const clash = setProblems([...kept, l]).filter((p) => p.n === l.n);
    if (clash.length) {
      dropped.push({ n: l.n, why: clash.map((c) => c.why).join("; ") });
      continue;
    }
    kept.push(l);
  }
  return { keep: new Set(kept.map((k) => k.n)), dropped };
}

/** An item (or any record) without its place line. */
export function withoutLine<T extends object>(i: T): Omit<T, "aboutLine"> {
  const out = { ...i } as T & { aboutLine?: unknown };
  delete out.aboutLine;
  return out;
}
