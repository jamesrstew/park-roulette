import {
  claimProblems,
  CONTEXT_KINDS,
  googleFresh,
  PROFILES,
  SEASONAL_WORDS,
} from "@/lib/park-profiles";
import { ABOUT_DRINKS, NO_DRINKS, type PlaceTexts } from "@/lib/social/mashup";
import { textProblems } from "@/lib/social/validate";
import { allYearDraw, COLD } from "@/lib/season";

/**
 * A pairing reel's lines (James, December 15, 2026), written on the
 * Mac's Monday run by Claude (/reel-week pairing) in a Bend parent's
 * voice, a recommendation with a point of view, never generic words:
 * - a place line for each food place, from Google's texts about it (the
 *   pair's `google`, read when the carousel was made): "Get the poke
 *   bowl at the shaded tables", not "Lively food cart pod";
 * - a play line for each park, from our own verified park profile (its
 *   in-season traits and their sources' words: `anchorFacts`): "Let the
 *   kids find the river gate behind the Boat House", not "A small river
 *   access gate behind the Boat House". An event or an indoor place keeps
 *   its own line.
 * Every line is checked here, on the Mac before the render and on the
 * server before the reel goes; a line that breaks a rule is left off its
 * card (`cleanLines`), never the reel. Lines too like the ones the same
 * place had in an earlier reel drop on the Mac (`pastProblems`). Pure.
 */

/** Which line on a card: the food place's, or the play spot's. */
export type Slot = "place" | "play";

/** A line to check: its pair, slot, words, and the facts it's from. */
export type LineIn = {
  n: number;
  slot: Slot;
  line: string;
  /** The facts it may say (Google's texts, or our park profile's). */
  facts: string;
  /** The food place is drinks-led (`drinksLed`): no line at all. */
  drinksLed?: boolean;
};

/** A line's name in a reason ("pair 2's play line"). */
export const lineName = (l: { n: number; slot: Slot }) =>
  `pair ${l.n}'s ${l.slot} line`;
/** A line's key in a set (`cleanLines`' keep). */
export const lineKey = (l: { n: number; slot: Slot }) => `${l.slot}:${l.n}`;

/** A line longer than this is more than a glance, and may not fit. */
export const LINE_MAX = 56;

/**
 * A place line opens with a recommendation: one of these verbs (each
 * names something to eat or a place to sit), or one of the openers that
 * gives a point of view without "we" (`LINE_OPENERS`). Each line opens
 * its own way.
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

/**
 * A play line's verbs: what the kids do there, with a grown-up along
 * (never "Send", which leaves them on their own).
 */
export const PLAY_VERBS = [
  "Let",
  "Climb",
  "Race",
  "Head",
  "Save",
  "Bring",
  "Aim",
  "Start",
  "Try",
  "Hit",
  "Take",
  "Point",
  "Pack",
  "Finish",
  "End",
  "Walk",
  "Explore",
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
export function opener(line: string, slot: Slot = "place"): string | null {
  const t = line.trim();
  const phrase = LINE_OPENERS.find((o) =>
    t.toLowerCase().startsWith(`${o.toLowerCase()} `),
  );
  if (phrase) return phrase.toLowerCase();
  const first = t.split(/\s+/)[0] ?? "";
  const verbs: readonly string[] = slot === "play" ? PLAY_VERBS : LINE_VERBS;
  return verbs.includes(first) ? first.toLowerCase() : null;
}

/** However a line opens, either slot's way (for comparing lines). */
const anyOpener = (line: string) =>
  opener(line, "place") ?? opener(line, "play");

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
  "Let the kids race across the rope bridge first",
  "Finish at the sandpit under the big pine",
  "Don't skip the hidden slide past the gazebo",
] as const;

/**
 * Google's words too common to ground a line: the place's kind and
 * reviewers' boilerplate ("friendly staff", "food trucks").
 */
const NOT_GROUNDS = new Set(
  "food foods truck trucks cart carts lot lots pod pods park parks court place places spot staff service friendly options option variety selection people guests visitors great good local atmosphere vibe area areas meal meals menu say says said highlight highlights mention mentions also offers offer complex location playground playgrounds play kids kid children child structure equipment".split(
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
    .slice((anyOpener(line) ?? "x").split(" ").length)
    // "kids", "play", "park": every line may say them.
    .filter((w) => w.length >= 4 && !STOP.has(w) && !NOT_GROUNDS.has(w));

/** One line's problems, alone (its own facts for grounding). */
export function lineProblems(
  l: Pick<LineIn, "line" | "slot" | "facts" | "drinksLed">,
  month: number,
): string[] {
  const { line, slot, facts } = l;
  const out: string[] = [];
  const t = line.trim();
  if (t !== line || /\s{2,}/.test(line)) out.push("stray spaces");
  if (t.length > LINE_MAX) out.push(`longer than ${LINE_MAX} characters`);
  if (words(t).length < 4) out.push("fewer than 4 words");
  if (/[.!?…]$/.test(t)) out.push("remove the end punctuation");
  const weather = WEATHER.exec(t);
  if (weather)
    out.push(`"${weather[0]}" is the weather (the reel is evergreen)`);
  if (!opener(t, slot))
    out.push(
      `opens with "${t.split(/\s+/)[0] ?? ""}", not a recommendation (${(slot === "play" ? PLAY_VERBS : LINE_VERBS).slice(0, 6).join(", ")}..., or "${LINE_OPENERS[0]}"...)`,
    );
  if (/,\s*with\b/i.test(t)) out.push('a ", with" tail (say one thing)');
  if (slot === "place" && l.drinksLed)
    out.push("a drinks-led place (Google's own name for it): no line");
  const copied = EXAMPLE_LINES.find(
    (e) =>
      content(e).filter((w) => content(t).some((x) => stem(x) === stem(w)))
        .length >= 3,
  );
  if (copied) out.push(`copies the example "${copied}"`);
  if (FIRST_PERSON.test(t)) out.push("first person (no I, we, our)");
  // The claims a park's glance never makes (a water activity, a fence,
  // safety, hours, a price, a restroom...), on every line, and nothing
  // seasonal on a play line (the reel is evergreen).
  // A place line only the claims that matter for a food stop ("baked
  // daily", "gluten-free" and an "open kitchen" are fine there).
  const claims = claimProblems(t).filter(
    (c) =>
      slot === "play" ||
      PLACE_CLAIMS.has(c) ||
      (c === "a price claim" && /\$|\b(prices?|admission|tickets?)\b/i.test(t)),
  );
  for (const c of claims) out.push(`${c} (never on a card)`);
  if (slot === "play" && SEASONAL_WORDS.test(t))
    out.push("seasonal (the reel is evergreen)");
  // Never steering kids to the water, any month (a river gate on the card
  // is a fact; a play line makes it an outing).
  if (slot === "play" && PLAY_WATER.test(t))
    out.push("water (never on a play line)");
  if (/\b(alone|by themselves|on their own|unsupervised)\b/i.test(t))
    out.push("kids on their own (a grown-up is always along)");
  if (NO_DRINKS.test(t) || ABOUT_DRINKS.test(t)) out.push("a drinks word");
  const generic = GENERIC.exec(t.replace(/’/g, "'"));
  if (generic) out.push(`"${generic[0]}" says nothing about the place`);
  if (/[^\x20-\x7e’—–\p{L}]/u.test(t)) out.push("an emoji or odd character");
  out.push(
    ...textProblems(t, { month, label: "line", plural: false }).map((p) =>
      p.replace(/^line: /, ""),
    ),
  );
  // Grounded: two of its words (a dish, a seat, a feature) are in its
  // facts (Google's words, or our park profile's), not counting
  // boilerplate, so most of it is specific and true (one match would let
  // half a line be made up).
  const where =
    slot === "play"
      ? "our facts about the park"
      : "Google's words about the place";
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
        ? `only one thing on it is in ${where} (two, so it's true)`
        : `nothing on it is in ${where}`,
    );
  return out;
}

/**
 * The lines together (a reel's place and play lines): each opens its own
 * way, no two share a word of 4 letters or more (stems: "tacos" and
 * "taco") or a pair of words, and only one has an "X and Y" list or a
 * ", then", so no card reads like another.
 */
export function setProblems(
  lines: readonly { n: number; slot: Slot; line: string }[],
): { n: number; slot: Slot; why: string }[] {
  const out: { n: number; slot: Slot; why: string }[] = [];
  for (let i = 0; i < lines.length; i++)
    for (let j = 0; j < i; j++) {
      const a = lines[j];
      const b = lines[i];
      const say = (why: string) => out.push({ n: b.n, slot: b.slot, why });
      const fa = anyOpener(a.line) ?? a.line.split(/\s+/)[0]?.toLowerCase();
      const fb = anyOpener(b.line) ?? b.line.split(/\s+/)[0]?.toLowerCase();
      if (fa && fa === fb) say(`opens like ${lineName(a)} ("${fa}")`);
      // One shape a set: a two-thing list ("X and Y") or a ", then" once.
      for (const [shape, re] of [
        ['an "X and Y" list', /\band\b/i],
        ['a ", then"', /,\s*then\b/i],
      ] as const)
        if (re.test(a.line) && re.test(b.line))
          say(`${shape} again (${lineName(a)} has one)`);
      const sa = new Set(content(a.line).map(stem));
      const shared = content(b.line).find((w) => sa.has(stem(w)));
      if (shared) say(`shares "${shared}" with ${lineName(a)}`);
      // Past the opener (the opener rule says that once).
      const pairs = (s: string) => {
        const w = words(s).slice((anyOpener(s) ?? "x").split(" ").length);
        return new Set(w.slice(1).map((x, k) => `${w[k]} ${x}`));
      };
      const pa = pairs(a.line);
      const both = [...pairs(b.line)].find(
        (p) => pa.has(p) && p.split(" ").some((x) => !STOP.has(x)),
      );
      if (both && !shared) say(`shares "${both}" with ${lineName(a)}`);
    }
  return out;
}

/**
 * A line too like one its place (or park) had in an earlier reel: two of
 * its words, or its opener and one, are the earlier line's. So a lot that
 * comes back gets something new.
 */
export function pastProblems(
  line: string,
  past: readonly string[],
): string | null {
  const mine = new Set(content(line).map(stem));
  for (const p of past) {
    const theirs = content(p).map(stem);
    const shared = theirs.filter((w) => mine.has(w)).length;
    const sameOpen = anyOpener(p) !== null && anyOpener(p) === anyOpener(line);
    if (shared >= 2 || (sameOpen && shared >= 1))
      return `too like an earlier reel's line for this place ("${p}")`;
  }
  return null;
}

/** Every line's problems, alone and together. */
export function linesProblems(
  lines: readonly LineIn[],
  month: number,
): { n: number; slot: Slot; why: string }[] {
  return [
    ...lines.flatMap((l) =>
      lineProblems(l, month).map((why) => ({ n: l.n, slot: l.slot, why })),
    ),
    ...setProblems(lines),
  ];
}

/**
 * The lines that may go: each one's own problems (and, with `past`, a
 * line too like its place's earlier ones) drop it, then, in order (place
 * then play, by pair), a line too like one already kept drops. Kept, by
 * `lineKey`; what's dropped, why.
 */
export function cleanLines(
  lines: readonly LineIn[],
  month: number,
  past?: (l: LineIn) => readonly string[],
): {
  keep: Set<string>;
  dropped: { n: number; slot: Slot; why: string }[];
} {
  const dropped: { n: number; slot: Slot; why: string }[] = [];
  const kept: LineIn[] = [];
  const order = [...lines].sort(
    (a, b) =>
      Number(a.slot === "play") - Number(b.slot === "play") || a.n - b.n,
  );
  for (const l of order) {
    const own = lineProblems(l, month);
    const old = past ? pastProblems(l.line, past(l)) : null;
    if (old) own.push(old);
    if (own.length) {
      dropped.push({ n: l.n, slot: l.slot, why: own.join("; ") });
      continue;
    }
    const clash = setProblems([...kept, l]).filter(
      (p) => p.n === l.n && p.slot === l.slot,
    );
    if (clash.length) {
      dropped.push({
        n: l.n,
        slot: l.slot,
        why: clash.map((c) => c.why).join("; "),
      });
      continue;
    }
    kept.push(l);
  }
  return { keep: new Set(kept.map(lineKey)), dropped };
}

/** Trait kinds about water: never a play line's facts, any month. */
const WATER_KINDS = new Set(["water", "splash_pad"]);

/** Water words a play line never says (compounds too: "riverbank"). */
const PLAY_WATER =
  /\b(river\w*|creek\w*|lake\w*|pond\w*|stream\w*|water\w*|\w*banks?|shore\w*|beach\w*|canal\w*|falls)\b/i;

/** The claims a place line is held to (the rest suit a park, not a cafe). */
const PLACE_CLAIMS = new Set([
  "a fence claim",
  "an accessibility claim",
  "a safety claim",
  "a restroom claim",
  "a water-activity claim",
]);

/**
 * What a play line may say about a park, snapshotted into the reel when
 * it's drafted (`playFacts`, so a profile edit later never changes what
 * the server checks): our own profile's traits that back a claim (not
 * "nearby" or "history"), there all year (a seasonal one isn't evergreen),
 * fresh (a Google one under 12 months old), no shade in the cold months
 * (as the card's own line, mashup.ts parkLine) and never water; their
 * words, keys and sources' quotes; and the card's own
 * line. An event or an indoor place has no play line: null.
 */
export function anchorFacts(
  row: { kind: string; parkSlug: string; trait: string },
  month: number,
  now: Date,
  /** Season draws on: only all-year draws (Stone Creek's trough isn't). */
  o: { evergreen?: boolean } = {},
): string | null {
  if (row.kind !== "park") return null;
  const p = PROFILES.get(row.parkSlug);
  const cold = COLD.has(month);
  const traits = (p?.traits ?? []).filter(
    (t) =>
      !t.season &&
      !CONTEXT_KINDS.has(t.kind) &&
      googleFresh(t, now) &&
      !WATER_KINDS.has(t.kind) &&
      !(cold && t.kind === "shade") &&
      (!o.evergreen || allYearDraw(t)),
  );
  return [
    row.trait,
    ...traits.flatMap((t) => [
      t.text,
      ...t.keys,
      ...t.evidence.map((e) => e.quote),
    ]),
  ].join(" ");
}

/** Google's texts as one string of facts. */
export const googleFacts = (g: PlaceTexts | null | undefined) =>
  [g?.editorial, g?.generative, g?.review].filter(Boolean).join(" ");

/** An item (or any record) without its written lines. */
export function withoutLine<T extends object>(
  i: T,
): Omit<T, "aboutLine" | "playLine"> {
  const out = { ...i } as T & { aboutLine?: unknown; playLine?: unknown };
  delete out.aboutLine;
  delete out.playLine;
  return out;
}
