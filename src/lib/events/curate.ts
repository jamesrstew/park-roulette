import { townArea } from "@/lib/news/rings";
import { titleStem, venueKey } from "./model";

/**
 * Which kids' events make a short list worth posting (James, 2026-12-08:
 * "too many library events", "Bend first", "prioritize English"). One rule
 * for every code-made list: Tuesday's roundup (lib/social/roundup.ts), and
 * the weekend and list reels (lib/reels/events.ts, lib/reels/list.ts).
 * Pure.
 *
 *  - **English first.** A Spanish-language program goes only when the
 *    list would otherwise fall short of its minimum.
 *  - **Bend first.** Bend's good events fill the list. The towns next
 *    door (then the far ones) come in only while it's short of its
 *    target, so a week with enough in Bend is all Bend.
 *  - **The real thing over the regular.** An event is graded from its
 *    own data: a holiday, show, museum or festival (`special`), an annual
 *    or one-off date, over a weekly regular (a series that isn't
 *    special), and a library program is marked down. "Good" is a grade
 *    above zero: a library story time never is.
 *  - **A parent's list, not a ticket office** (the UX review, same day):
 *    a known-free event is marked up; one over $30 a person, an evening
 *    start at 7 pm or later (worse on a school night) and a paid class are
 *    marked down.
 *  - **No pile-ups.** At most 2 library events, at most 2 (the roundup:
 *    1) at one venue, 2 from one host, one per program (a title stem:
 *    Family Story Time at four branches is one program) and one per theme
 *    (a Santa visit, a stage show, a bar or brewery venue). These give way
 *    only to reach the minimum.
 */

export type Curatable = {
  title: string;
  /** The venue's name. */
  venue: string;
  town: string;
  /** The organizer's name, when stored. */
  organizer?: string | null;
  kind: "one_off" | "series" | "annual";
  /** Its first date in the window ("2026-12-12"), for spreading days. */
  day: string;
  /** A sortable start ("2026-12-1210:30"), the earlier first among equals. */
  at: string;
  /** Our summary and the printed ages, read for "en español". */
  about?: string;
  /** What the page prints: known free, and the lowest price over $0. */
  price?: { free: boolean; min: number | null } | null;
  /**
   * A caller's own reason to hold it back (the list reel's store
   * promotions and Friday classes before 3 pm): never good.
   */
  demoted?: boolean;
};

/**
 * A title that names a date worth crossing town for. The title only: a
 * venue called "Market of Choice" or "Snow Creek Studio" says nothing
 * about the event.
 */
const SPECIAL =
  /\b(santa(land)?|christmas|holidays?|hanukkah|menorah|kwanzaa|solstice|winter|snow|lights|lighting|lantern|parade|festival|fest|carol(s|ers|ing)?|nutcracker|scrooge|grinch|gingerbread|ornaments?|new year'?s?|halloween|pumpkins?|easter|egg hunt|thanksgiving|valentine'?s?|fireworks|show|concert|musical|broadway|circus|movie|film|open house|fair|market|celebration|birthday|sleigh|rodeo)\b/i;
/** Venues that are the outing themselves. */
const SPECIAL_VENUE = /\b(theat(er|re)|museum|zoo)\b/i;
/**
 * What makes a library series more than its weekly program: a real event
 * word, not a season ("Winter Story Time" is still story time).
 */
const EVENT_WORDS =
  /\b(concert|show|festival|fest|parade|celebration|party|fair|market|menorah|tree lighting|open house)\b/i;
/** "Show and Tell" is no show. */
const NOT_SPECIAL = /\bshow (and|&|n) tell\b/gi;

const LIBRARY = /\blibrar(y|ies)\b/i;

/** One of each in a list: two Santa visits or two stage shows read as one. */
const THEMES: [string, RegExp][] = [
  ["Santa visit", /\b(santa(land)?|sleigh|north pole)\b/i],
  [
    "stage show",
    /\b(nutcracker|ballet|symphony|broadway|concert|musical|theat(er|re|rical))\b/i,
  ],
  [
    "bar venue",
    /\b(brew(s|ing|ery|pub)?|tap ?(room|house)|on tap|pub|saloon|bar|cidery|distillery)\b/i,
  ],
];

/** A class you pay to sign up for (a $30 playshop is no community event). */
const CLASS = /\b(playshop|workshop|class|camp|lessons?)\b/i;

/** The lowest price over $0 and whether the page says it's free. */
export function priceOf(
  cost:
    | { free?: boolean; prices?: readonly { amount: number }[] }
    | null
    | undefined,
): { free: boolean; min: number | null } | null {
  if (!cost) return null;
  const paid = (cost.prices ?? []).map((p) => p.amount).filter((a) => a > 0);
  return {
    free: !!cost.free && !paid.length,
    min: paid.length ? Math.min(...paid) : null,
  };
}

/** Spanish-language markers ("en español", "(Spanish)", "in Spanish"). */
const SPANISH_MARK =
  /\ben espa[nñ]ol\b|\(spanish\)|\bin spanish\b|\bspanish[- ]language\b/i;
/** Spanish words that don't occur in English titles. */
const SPANISH_WORDS = new Set([
  "y",
  "de",
  "en",
  "para",
  "tu",
  "los",
  "las",
  "el",
  "con",
  "del",
  "familiares",
  "familia",
  "cuentos",
  "cuentacuentos",
  "cuentitos",
  "niños",
  "ninos",
  "hora",
  "español",
  "espanol",
  "taller",
  "lectura",
  "juegos",
  "bebés",
  "bebes",
  "libros",
  "arte",
  "manualidades",
  "navideñas",
  "noche",
  "lotería",
  "loteria",
  "mesa",
]);
/** Spanish names English speakers use too. */
const SPANISH_NAMES = /\bd[ií]a de (los )?muertos\b|\bpi[ñn]ata\b|\bfiesta\b/gi;

/**
 * A program held in Spanish: a marker, or two Spanish words in its title
 * ("Cuentitos familiares", "Modela y pinta tu gatito"). A bilingual
 * program is in English too, so it isn't one.
 */
export function inSpanish(title: string, about = ""): boolean {
  if (/\bbilingual\b/i.test(`${title} ${about}`)) return false;
  // Our own summary or the printed ages may say it too ("en español").
  if (SPANISH_MARK.test(`${title} ${about}`) || /\bspanish\b/i.test(title))
    return true;
  const words = new Set(
    title
      .replace(SPANISH_NAMES, " ")
      .toLowerCase()
      .split(/[^a-zà-ÿñ]+/)
      .filter((w) => SPANISH_WORDS.has(w)),
  );
  return words.size >= 2;
}

export const atLibrary = (e: Pick<Curatable, "venue" | "organizer">) =>
  LIBRARY.test(e.venue) || LIBRARY.test(e.organizer ?? "");

export type Grade = {
  area: "bend" | "nearby" | "farther";
  english: boolean;
  library: boolean;
  special: boolean;
  /** A weekly regular: a series that isn't special. */
  regular: boolean;
  /** Its themes (one of each in a list). */
  themes: string[];
  score: number;
  good: boolean;
};

export function grade(e: Curatable): Grade {
  const title = e.title.replace(NOT_SPECIAL, " ");
  const special = SPECIAL.test(title) || SPECIAL_VENUE.test(e.venue);
  const library = atLibrary(e);
  const regular =
    e.kind === "series" && (!special || (library && !EVENT_WORDS.test(title)));
  const start = e.at.slice(10);
  // Sunday (0) to Thursday (4): a school night.
  const wd = new Date(`${e.day}T12:00:00Z`).getUTCDay();
  const late = start >= "19:00" ? (wd <= 4 ? 3 : 1) : 0;
  const pricey = (e.price?.min ?? 0) > 30;
  const paidClass = CLASS.test(e.title) && (e.price?.min ?? 0) >= 30;
  const score =
    (special ? 3 : 0) +
    (e.kind === "annual" ? 2 : e.kind === "one_off" ? 1 : 0) +
    (e.price?.free ? 1 : 0) -
    (regular ? 2 : 0) -
    (library ? 2 : 0) -
    late -
    (pricey ? 2 : 0) -
    (paidClass ? 2 : 0) -
    (e.demoted ? 3 : 0);
  const english = !inSpanish(e.title, e.about);
  return {
    area: townArea(e.town),
    english,
    library,
    special,
    regular,
    themes: THEMES.filter(([, re]) => re.test(`${e.title} ${e.venue}`)).map(
      ([name]) => name,
    ),
    score,
    good: english && score > 0 && !e.demoted,
  };
}

/** Why an event isn't good: "a library weekly regular". */
const lowWhy = (g: Grade) =>
  [
    "a",
    g.library ? "library" : null,
    g.regular ? "weekly regular" : g.library ? "program" : "listing",
  ]
    .filter(Boolean)
    .join(" ");

export const CURATE = {
  libraryCap: 2,
  venueCap: 2,
  hostCap: 2,
};

/**
 * The list, best first by the rules above: up to `max`, other towns only
 * while short of `target`, and the caps and Spanish-language programs
 * given up only while short of `min`. `left` says why each one that's
 * out is out. The picks come best first; callers put them in date order.
 */
export function curate<T>(
  items: readonly T[],
  view: (t: T) => Curatable,
  o: { max: number; target: number; min: number; venueCap?: number },
): { picks: T[]; left: { item: T; why: string }[] } {
  const venueCap = o.venueCap ?? CURATE.venueCap;
  const all = items.map((item, i) => {
    const v = view(item);
    return {
      item,
      i,
      v,
      g: grade(v),
      // "Downtown Bend Library" is "Bend Downtown Library".
      venue: venueKey({ name: v.venue, town: v.town }),
      host: (v.organizer ?? "").toLowerCase(),
    };
  });
  type C = (typeof all)[number];
  const picks: C[] = [];
  const has = (c: C) => picks.includes(c);
  const count = (f: (p: C) => boolean) => picks.filter(f).length;
  const stems = () => new Set(picks.map((p) => titleStem(p.v.title)));
  /** The cap it would break, or null. */
  const capOf = (c: C): string | null =>
    c.g.library && count((p) => p.g.library) >= CURATE.libraryCap
      ? `library cap (${CURATE.libraryCap})`
      : count((p) => p.venue === c.venue) >= venueCap
        ? `venue cap (${venueCap})`
        : c.host && count((p) => p.host === c.host) >= CURATE.hostCap
          ? `host cap (${CURATE.hostCap})`
          : (c.g.themes
              .filter((t) => picks.some((p) => p.g.themes.includes(t)))
              .map((t) => `one ${t} a list`)[0] ?? null);
  const capped = (c: C) => capOf(c) !== null;
  // Best first: a higher grade, then the day with fewer picks so far
  // (spread), then the earlier start, then the order given.
  const best = (pool: C[]) =>
    [...pool].sort(
      (a, b) =>
        b.g.score - a.g.score ||
        count((p) => p.v.day === a.v.day) - count((p) => p.v.day === b.v.day) ||
        a.v.at.localeCompare(b.v.at) ||
        a.i - b.i,
    )[0];
  const fill = (until: number, ok: (c: C) => boolean, caps: boolean = true) => {
    for (;;) {
      if (picks.length >= Math.min(until, o.max)) return;
      const s = stems();
      const pool = all.filter(
        (c) =>
          !has(c) &&
          ok(c) &&
          !s.has(titleStem(c.v.title)) &&
          (!caps || !capped(c)),
      );
      if (!pool.length) return;
      picks.push(best(pool));
    }
  };
  const english = (c: C) => c.g.english;
  // Bend's good events, then the towns next door's, then the far ones'.
  fill(o.max, (c) => c.g.good && c.g.area === "bend");
  for (const area of ["nearby", "farther"] as const)
    fill(o.target, (c) => c.g.good && c.g.area === area);
  // Still short: Bend's regulars, then anyone's, in town order.
  fill(o.target, (c) => english(c) && c.g.area === "bend");
  fill(o.target, (c) => english(c) && c.g.area !== "farther");
  fill(o.target, english);
  // Short of the minimum: the caps go, then Spanish-language programs.
  fill(o.min, english, false);
  fill(o.min, () => true, false);

  const bendPicks = count((p) => p.g.area === "bend");
  const left = all
    .filter((c) => !has(c))
    .map((c) => ({
      item: c.item,
      why: !c.g.english
        ? "in Spanish (English first)"
        : stems().has(titleStem(c.v.title))
          ? "same program as another pick"
          : capped(c)
            ? capOf(c)!
            : c.v.demoted
              ? "held back (a store's promotion or a Friday daytime class)"
              : c.g.good && c.g.area !== "bend"
                ? `${c.v.town} (Bend first: ${bendPicks} from Bend, ${picks.length} in all)`
                : c.g.good
                  ? `over ${o.max}`
                  : `${c.g.area === "bend" ? "" : `${c.v.town}, `}${lowWhy(c.g)} (grade ${c.g.score})`,
    }));
  return { picks: picks.map((c) => c.item), left };
}
