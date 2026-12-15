import {
  COLD,
  FISHING,
  type MonthSet,
  SPLASH,
  WADING,
  WARM,
} from "@/lib/season";
import { INDOOR } from "@/lib/social/indoor";

/**
 * The season phrase check (step 1c): a narrow, draft-time look at writer
 * prose for phrases that sell a draw out of its season in the outing's
 * months ("splash pad" in December). Never a word list of places: names
 * (parks, venues, indoor places, towns, events) are masked first, so
 * "Stone Creek", "Mirror Pond" or an event called "Sledding at Wanoga"
 * never count. Never weather ("snow" and "First snow" are fine), and
 * never winter's own versions ("snow tubing", "ice fishing", "wade
 * through the snow"). Never code-made text, never at publish time. Pure.
 *
 * Words in double quotes don't count: in our copy a quoted phrase is a
 * name or a sign ("the 'Splash Zone' room"), not something we're selling.
 *
 * Event titles are masked whole; a writer who shortens one ("the Fishing
 * Derby" for "Annual Fishing Derby") may still trip it. That's a warning
 * for the writer to note, accepted while the check only warns.
 *
 * Warn-only while news_settings.season_phrases_refuse is off (the
 * default). After two clean weeks of the Monday "season check" email,
 * turn it on by hand (no UI yet):
 *   update news_settings set season_phrases_refuse = true where id = 1;
 * and every finding refuses the draft instead.
 */

type SeasonPhrase = {
  re: RegExp;
  /** The draw it sells, as the message says it. */
  what: string;
  /** The draw kind it belongs to (lib/park-profiles TraitKind). */
  kind: string;
  /** When that draw is worth selling (lib/season month sets). */
  months: MonthSet;
};

/**
 * Each phrase with the draw it sells and that draw's months. Sledding
 * prose is the cold months (November to March), wider than the sledding
 * hills' traits (December to March): an early snow is a real plan.
 */
export const SEASON_PHRASES: readonly SeasonPhrase[] = [
  {
    re: /\bsplash(?:[- ]?pads?| parks?| play)\b|\bspray ?(?:grounds?|parks?)\b|\bsprinklers?\b/i,
    what: "a splash pad",
    kind: "splash_pad",
    months: SPLASH,
  },
  {
    re: /\bsledding(?: hills?| runs?)?\b|\bsled (?:hills?|runs?)\b/i,
    what: "sledding",
    kind: "sledding",
    months: COLD,
  },
  {
    // Not "wade through" (snow, a pile of leaves), not "snow tubing".
    re: /\bwad(?:e|es|ing)\b(?! (?:through|across|into)\b)|\briver beach(?:es)?\b|\bswimming holes?\b|(?<!\bsnow )(?<!\bsnow-)\btubing\b/i,
    what: "wading or a river beach",
    kind: "water",
    months: WADING,
  },
  {
    // Not "ice fishing", a "magnet fishing" game, or "fishing for" a word.
    re: /(?<!\bice )(?<!\bice-)(?<!\bmagnet )(?<!\bmagnetic )\bfishing\b(?! (?:for|game)\b)(?: ponds?| docks?)?|\bstocked ponds?\b|\bcast a line\b/i,
    what: "fishing",
    kind: "water",
    months: FISHING,
  },
  {
    re: /\bshade (?:sails?|structures?|trees?)\b|\bshady\b|\b(?:cool|escape) (?:off )?(?:in|under|from) the (?:shade|heat)\b/i,
    what: "shade from the heat",
    kind: "shade",
    months: WARM,
  },
];

/** Places in our copy that aren't on the map's town list. */
export const SEASON_TOWNS = [
  "Bend",
  "Redmond",
  "Sisters",
  "Prineville",
  "Madras",
  "Culver",
  "La Pine",
  "Sunriver",
  "Terrebonne",
  "Metolius",
  "Crooked River Ranch",
  "Tumalo",
  "Powell Butte",
  "Camp Sherman",
  "Black Butte Ranch",
  "Mirror Pond",
  "Deschutes River",
  "Crooked River",
];

/**
 * Every name the check masks, for both the social and the newsletter
 * checks: parks, venues, indoor places, event titles and towns.
 */
export function seasonNameList(o: {
  parks: Iterable<string>;
  venues: Iterable<string>;
  events: Iterable<string>;
}): string[] {
  return [
    ...o.parks,
    ...o.venues,
    ...INDOOR.map((p) => p.name),
    ...o.events,
    ...SEASON_TOWNS,
  ];
}

const MONTH_NAMES =
  "January February March April May June July August September October November December".split(
    " ",
  );

const escapeRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Text with these names blanked out, longest first, never inside a word
 * (a name may start or end with punctuation: "Kids Fest!", "Gym (Bend)").
 * The same mask mashupProblems uses for our parks and towns.
 */
export function maskNames(text: string, names: Iterable<string>): string {
  return [...new Set([...names].map((n) => n.trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .reduce(
      (acc, nm) =>
        acc.replace(new RegExp(`(?<!\\w)${escapeRe(nm)}(?!\\w)`, "gi"), " "),
      text,
    );
}

/** Words in double quotes, blanked (a name or a sign, not a pitch). */
const QUOTED = /"[^"\n]*"|“[^”\n]*”/g;

export type PhraseFinding = {
  /** The words as written ("splash pad"). */
  phrase: string;
  what: string;
  kind: string;
  /** The outing months it doesn't hold in. */
  off: number[];
  message: string;
};

/**
 * Phrases in a writer's text that sell a draw out of its season in any
 * of the outing's months. `names`: every name to mask first.
 */
export function seasonPhraseFindings(
  text: string,
  o: { months: readonly number[]; names: Iterable<string>; label: string },
): PhraseFinding[] {
  const masked = maskNames(text, o.names).replace(QUOTED, " ");
  const out: PhraseFinding[] = [];
  for (const p of SEASON_PHRASES) {
    const off = o.months.filter((m) => !p.months.has(m));
    if (!off.length) continue;
    const m = new RegExp(p.re.source, "gi").exec(masked);
    if (!m) continue;
    const when = off.map((x) => MONTH_NAMES[x - 1]).join(" and ");
    out.push({
      phrase: m[0],
      what: p.what,
      kind: p.kind,
      off,
      message: `${o.label}: "${m[0]}" sells ${p.what}, which isn't in season in ${when}. Lead with what's good this month instead (the plan's traits are in season).`,
    });
  }
  return out;
}
