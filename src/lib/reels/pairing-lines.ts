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
 * A line opens with a recommendation: one of these verbs (each names
 * something to eat or a place to sit), or one of the openers that gives a
 * point of view without "we" (`LINE_OPENERS`). Each line opens its own way.
 */
export const LINE_VERBS = [
  "Get",
  "Grab",
  "Order",
  "Try",
  "Split",
  "Share",
  "Snag",
  "Save",
  "Bring",
  "Claim",
  "Pick",
  "Start",
  "Score",
  "Fuel",
  "Eat",
] as const;

/** Openers with a point of view ("Worth it for the pierogis"). */
export const LINE_OPENERS = [
  "Worth it for",
  "Don't skip",
  "Save room for",
  "Go for",
  "Come for",
  "Stay for",
  "The move is",
] as const;

/** How a line opens, lowercased ("get", "worth it for"), or null. */
export function opener(line: string): string | null {
  const t = line.trim();
  const phrase = LINE_OPENERS.find((o) =>
    t.toLowerCase().startsWith(`${o.toLowerCase()} `),
  );
  if (phrase) return phrase.toLowerCase();
  const first = t.split(/\s+/)[0] ?? "";
  return (LINE_VERBS as readonly string[]).includes(first)
    ? first.toLowerCase()
    : null;
}

/**
 * Words that say nothing about a place (Google's and marketing's), and
 * the voice guide's never-words: a line with one isn't ours. "Best" only
 * as "best seat" or "best table".
 */
export const GENERIC =
  /\b(lively|vibrant|vibe|vibes|chill|cozy|cosy|bustling|delicious|tasty|yummy|great|amazing|awesome|perfect|nice|lovely|wonderful|fantastic|incredible|wide variety|variety|diverse|options|offers?|offering|features?|featuring|atmosphere|ambiance|ambience|spot|hub|something for everyone|whole family|local favorite|hidden gem|nestled|must-see|don't miss|boasts?|unforgettable|elevate|unwind|adventure awaits|fun|best(?! (?:seat|table)s?\b)|top-notch|quality|friendly|plenty|quick|easy|casual|laid-back|welcoming|inviting|popular|unique|eclectic|rotating|selection|assortment|spacious|convenient|family-friendly|kid-friendly|fresh|eats|grub|bites|eatery|hangout|staff|service|known for|praised|a range of|range of|meal)\b/i;

/**
 * Lines a writer has seen as examples (reel-week.md section 4P, for
 * made-up places): a line that copies one isn't written for its place.
 */
export const EXAMPLE_LINES = [
  "Split a plate of pierogis at the picnic tables",
  "Worth it for the wood-fired pizza by the fire pit",
  "Save room for a cinnamon roll on the way out",
  "Claim the covered bench by the play corner",
] as const;

/**
 * Google's words too common to ground a line: the place's kind and
 * reviewers' boilerplate ("friendly staff", "food trucks").
 */
const NOT_GROUNDS = new Set(
  "food foods truck trucks cart carts lot lots pod pods park court place places spot staff service friendly options option variety selection people guests visitors great good local atmosphere vibe area areas meal meals menu say says said highlight highlights mention mentions also offers offer complex location".split(
    " ",
  ),
);

/** Food words: a place whose own name for itself has one isn't drinks-led. */
const FOOD =
  /\b(food|foods|cart|carts|truck|trucks|kitchen|cafe|caf\u00e9|bakery|pizza\w*|taco\w*|burger\w*|grill|deli|diner|bistro|restaurant|eatery|bbq|barbecue|sandwich\w*|donut\w*|doughnut\w*|ice cream|creamery|coffee|bagel\w*|crepe\w*|noodle\w*|ramen|sushi|poke|waffle\w*|pie|pies|dessert\w*|treat\w*)\b/i;

/**
 * Is the place drinks-led, by Google's own name for it (each summary's
 * head, before "featuring", "with", "serving", "offering", "plus" or a
 * comma: "Community-focused taphouse")? Then it gets no line: there's
 * nothing to recommend that isn't a drink.
 */
export function drinksLed(google: PlaceTexts | null | undefined): boolean {
  const heads = [google?.editorial, google?.generative]
    .filter((x): x is string => !!x)
    .map((x) => x.split(/,|\s(?:featuring|with|serving|offering|plus)\s/i)[0]);
  return heads.some(
    (h) => (NO_DRINKS.test(h) || ABOUT_DRINKS.test(h)) && !FOOD.test(h),
  );
}

/** Weather: the reel is evergreen (a heated bench is a feature, not weather). */
export const WEATHER =
  /\b(rain\w*|snow\w*|sunny|sunshine|cold|colder|chilly|freezing|frosty|storm\w*|wet|icy|gray days?|grey days?|dry (?:day|spell)|winter\w*|summer\w*|hot days?|heat wave|forecast|weather)\b/i;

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
    .split(/[^\p{L}\p{N}'-]+/u)
    .filter(Boolean);

/** Words and each hyphenated word's parts ("tree-studded": "tree", "studded"). */
const withParts = (ws: string[]) =>
  ws.flatMap((w) => (w.includes("-") ? [w, ...w.split("-")] : [w]));

/** A word's stem, enough to match "tacos" with "taco", "heated" with "heat". */
const stem = (w: string) => w.replace(/(ies|es|s|ed|ing)$/, "").slice(0, 6);

/** A line's own words: 4 letters or more, not a stop word or its opener. */
const content = (line: string) =>
  words(line)
    .slice((opener(line) ?? "x").split(" ").length)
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
  if (/[.!?…]$/.test(t)) out.push("remove the end punctuation");
  const weather = WEATHER.exec(t);
  if (weather)
    out.push(`"${weather[0]}" is the weather (the reel is evergreen)`);
  if (!opener(t))
    out.push(
      `opens with "${t.split(/\s+/)[0] ?? ""}", not a recommendation (${LINE_VERBS.slice(0, 6).join(", ")}..., or "${LINE_OPENERS[0]}"...)`,
    );
  if (/,\s*with\b/i.test(t)) out.push('a ", with" tail (say one thing)');
  if (drinksLed(google))
    out.push("a drinks-led place (Google's own name for it): no line");
  const copied = EXAMPLE_LINES.find(
    (e) =>
      content(e).filter((w) => content(t).some((x) => stem(x) === stem(w)))
        .length >= 3,
  );
  if (copied) out.push(`copies the example "${copied}"`);
  if (FIRST_PERSON.test(t)) out.push("first person (no I, we, our)");
  if (NO_DRINKS.test(t) || ABOUT_DRINKS.test(t)) out.push("a drinks word");
  const generic = GENERIC.exec(t.replace(/’/g, "'"));
  if (generic) out.push(`"${generic[0]}" says nothing about the place`);
  if (/[^\x20-\x7e’—–\p{L}]/u.test(t)) out.push("an emoji or odd character");
  out.push(
    ...textProblems(t, { month, label: "line", plural: false }).map((p) =>
      p.replace(/^line: /, ""),
    ),
  );
  // Grounded: two of its words (a dish, a seat, a feature) are in
  // Google's words about the place, not counting boilerplate, so most of
  // it is specific and true (one match would let half a line be made up).
  const facts = [google?.editorial, google?.generative, google?.review]
    .filter(Boolean)
    .join(" ");
  const known = new Set(
    withParts(words(facts))
      .filter((w) => w.length >= 4 && !NOT_GROUNDS.has(w))
      .map(stem),
  );
  const grounded = new Set(
    withParts(content(t))
      .filter((w) => !NOT_GROUNDS.has(w) && known.has(stem(w)))
      .map(stem),
  );
  if (grounded.size < 2)
    out.push(
      grounded.size
        ? "only one thing on it is in Google's words about the place (two, so it's true)"
        : "nothing on it is in Google's words about the place",
    );
  return out;
}

/**
 * The lines together: each opens its own way, no two share a word of 4
 * letters or more (stems: "tacos" and "taco") or a pair of words, and
 * only one has an "X and Y" list or a ", then", so no card reads like
 * another.
 */
export function setProblems(
  lines: readonly { n: number; line: string }[],
): { n: number; why: string }[] {
  const out: { n: number; why: string }[] = [];
  for (let i = 0; i < lines.length; i++)
    for (let j = 0; j < i; j++) {
      const a = lines[j];
      const b = lines[i];
      const fa = opener(a.line) ?? a.line.split(/\s+/)[0]?.toLowerCase();
      const fb = opener(b.line) ?? b.line.split(/\s+/)[0]?.toLowerCase();
      if (fa && fa === fb)
        out.push({ n: b.n, why: `opens like pair ${a.n}'s ("${fa}")` });
      // One shape a set: a two-thing list ("X and Y") or a ", then" once.
      for (const [shape, re] of [
        ['an "X and Y" list', /\band\b/i],
        ['a ", then"', /,\s*then\b/i],
      ] as const)
        if (re.test(a.line) && re.test(b.line))
          out.push({ n: b.n, why: `${shape} again (pair ${a.n}'s has one)` });
      const sa = new Set(content(a.line).map(stem));
      const shared = content(b.line).find((w) => sa.has(stem(w)));
      if (shared)
        out.push({ n: b.n, why: `shares "${shared}" with pair ${a.n}'s` });
      // Past the opener (the opener rule says that once).
      const pairs = (s: string) => {
        const w = words(s).slice((opener(s) ?? "x").split(" ").length);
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
