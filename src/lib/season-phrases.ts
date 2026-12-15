import {
  COLD,
  FISHING,
  type MonthSet,
  SPLASH,
  WADING,
  WARM,
} from "@/lib/season";

/**
 * The season phrase check (step 1c): a narrow, draft-time look at writer
 * prose for phrases that sell a draw out of its season in the outing's
 * months ("splash pad" in December). Never a word list of places: names
 * (parks, venues, towns, events) are masked first, so "Stone Creek",
 * "Mirror Pond" or an event called "Sledding at Wanoga" never count.
 * Never weather ("snow" and "First snow" are fine). Never code-made text,
 * never at publish time. Pure.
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
    re: /\bwad(?:e|es|ing)\b|\briver beach(?:es)?\b|\bswimming holes?\b|\btubing\b/i,
    what: "wading or a river beach",
    kind: "water",
    months: WADING,
  },
  {
    re: /\bfishing(?: ponds?| docks?)?\b|\bstocked ponds?\b|\bcast a line\b/i,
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

const MONTH_NAMES =
  "January February March April May June July August September October November December".split(
    " ",
  );

const escapeRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Text with these names blanked out, longest first, on word boundaries
 * (the same mask mashupProblems uses for our parks and towns).
 */
export function maskNames(text: string, names: Iterable<string>): string {
  return [...new Set([...names].map((n) => n.trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .reduce(
      (acc, nm) => acc.replace(new RegExp(`\\b${escapeRe(nm)}\\b`, "gi"), " "),
      text,
    );
}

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
  const masked = maskNames(text, o.names);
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
