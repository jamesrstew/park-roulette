/**
 * Place familiarity: how well known is a place to a Bend reader? A local
 * staple (readers already know it), known, or a discovery (worth
 * introducing). James, November 2026: "Be careful about talking about
 * certain places like it's the first time the reader has heard of it."
 *
 * Google terms: place ids may be kept for good, but `userRatingCount` is
 * Google Maps Content, and so is anything worked out from it. So the count
 * and the tier are made fresh for each plan build or check, live in memory
 * for that one request only (familiarityLookup's memo; never an in-process
 * cache across requests), go to the writer in the plan response, and are
 * never written anywhere: no column, no JSON field, no stored report
 * (validate.ts storableReport). Like social/places.ts, the count is used
 * only to choose how we talk about a place; it is never shown.
 *
 * Billing: `userRatingCount` is a Place Details Enterprise field (1,000
 * free a month, then about $20 per 1,000), and a field mask bills at its
 * priciest field's SKU, so the mask is exactly FAMILIARITY_FIELDS and
 * every request is counted against its own small budget first
 * (familiarity-data.ts, places_familiarity_usage). No key, a spent
 * budget, a failed request or a place with no id: the tier is null
 * ("unknown"), the writers use neutral words, and nothing fails or waits
 * on it. The 7 am send never looks familiarity up at all.
 */

export const TIERS = ["staple", "known", "discovery"] as const;
export type Tier = (typeof TIERS)[number];
export type PlaceKind = "park" | "venue" | "business";
/** Bend, a tourist town (Sisters, Sunriver), or another town. */
export type TownSize = "bend" | "redmond" | "tourist" | "small";

/**
 * Google review counts, by kind of place and town: at or over `staple`
 * the place is a local staple; under `discovery` it may be introduced;
 * between them it's known (plain words).
 *
 * "Staple" means known to a Bend reader (most of our readers), so the
 * bar is regional, not per town: a big Redmond or Prineville park is as
 * well known in Bend as a big Bend one, at about the same count. Sisters
 * and Sunriver get far more reviews from visitors than from locals, so
 * their bar is higher. The discovery line follows each town's size: a
 * few dozen reviews is a pocket park in Bend, an ordinary one in La Pine.
 * Venues (a museum, a pool, a gym) draw reviews from the whole region and
 * from out of town, so they need more than a park; businesses (a cafe, a
 * brewery) the most. Civic staples Google under-reviews (a library, the
 * district pool) are marked by hand in the catalog (`familiar`).
 *
 * A first guess, meant to be tuned once with scripts/park-place-ids.mts
 * --tiers against James's own sense of each place.
 */
export const FAMILIARITY: Record<
  PlaceKind,
  Record<TownSize, { staple: number; discovery: number }>
> = {
  park: {
    bend: { staple: 400, discovery: 75 },
    redmond: { staple: 400, discovery: 50 },
    tourist: { staple: 600, discovery: 100 },
    small: { staple: 400, discovery: 40 },
  },
  venue: {
    bend: { staple: 600, discovery: 150 },
    redmond: { staple: 600, discovery: 100 },
    tourist: { staple: 1000, discovery: 200 },
    small: { staple: 600, discovery: 75 },
  },
  business: {
    bend: { staple: 800, discovery: 100 },
    redmond: { staple: 800, discovery: 100 },
    tourist: { staple: 1200, discovery: 200 },
    small: { staple: 800, discovery: 100 },
  },
};

/**
 * Our own data (storable): a park this many families have stamped in the
 * last year is well visited by our readers, so its tier moves one step
 * toward staple (discovery to known, known to staple). Only with a Google
 * count: our stamps alone never make a tier.
 */
export const OUR_HEAVY_FAMILIES = 20;

/** Bend (and an unknown town), Redmond, Sisters and Sunriver, the rest. */
export function townSize(town: string | null | undefined): TownSize {
  const t = (town ?? "").trim().toLowerCase();
  if (t === "" || t === "bend") return "bend";
  if (t === "redmond") return "redmond";
  if (t === "sisters" || t === "sunriver") return "tourist";
  return "small";
}

/** The tier for a review count (null when there's no count). */
export function tierFor(
  count: number | null | undefined,
  kind: PlaceKind,
  town: string | null | undefined,
  families?: number | null,
): Tier | null {
  if (count == null || !Number.isFinite(count) || count < 0) return null;
  const t = FAMILIARITY[kind][townSize(town)];
  const tier: Tier =
    count >= t.staple ? "staple" : count < t.discovery ? "discovery" : "known";
  if (families != null && families >= OUR_HEAVY_FAMILIES)
    return tier === "discovery" ? "known" : "staple";
  return tier;
}

// --- The lookup ----------------------------------------------------------

/**
 * The only fields asked for (Place Details Enterprise, for
 * userRatingCount). `rating` is left out: we don't use it.
 */
export const FAMILIARITY_FIELDS = [
  "id",
  "userRatingCount",
  "businessStatus",
] as const;

/** A place the writer may name, with what we know of it (ours, storable). */
export type FamiliarPlace = {
  /** "park:<slug>", "venue:<id>": how the plan and the checker name it. */
  ref: string;
  name: string;
  /** Other names it goes by in copy ("Pine Nursery", "SHARC"). */
  aliases?: string[];
  town: string | null;
  kind: PlaceKind;
  /** Google's place id (ours to keep), or null: the tier is unknown. */
  placeId: string | null;
  /**
   * Our own judgment (the catalog's `familiar`): wins over Google, and
   * costs no request. For civic staples Google under-reviews.
   */
  familiar?: Tier | null;
  /** Families with a stamp here in the last year (parks only). */
  families?: number | null;
};

/** Does this place need a request (an id, and no tier of our own)? */
export const needsLookup = (p: FamiliarPlace) => !!p.placeId && !p.familiar;

/**
 * ok: every place with an id got a tier. Otherwise why some are null:
 * no_key, budget (ours is spent), api_error (Google failed or refused).
 */
export type FamiliarityStatus = "ok" | "no_key" | "budget" | "api_error";

export class FamiliarityError extends Error {
  constructor(
    message: string,
    /** Won't get better in this request (no key, a spent budget). */
    readonly fatal = false,
    readonly kind: Exclude<FamiliarityStatus, "ok"> = "api_error",
  ) {
    super(message);
  }
}

export type LookupOpts = {
  /** GOOGLE_PLACES_KEY; missing: every tier is null and nothing is fetched. */
  key: string | undefined;
  fetchImpl?: typeof fetch;
  /** Called before every request: throws a fatal FamiliarityError when spent. */
  spend?: () => Promise<void>;
  /** Nothing starts after this instant (ms), and one in flight is aborted. */
  deadline?: number;
};

/** One Place Details read: the place's review count (null: closed for good). */
export async function ratingCount(
  placeId: string,
  { key, fetchImpl = fetch, spend, deadline }: LookupOpts,
): Promise<number | null> {
  if (!key) throw new FamiliarityError("No Places key", true, "no_key");
  if (deadline != null && Date.now() >= deadline)
    throw new FamiliarityError("Out of time", true, "api_error");
  await spend?.();
  const signals = [AbortSignal.timeout(5_000)];
  if (deadline != null)
    signals.push(AbortSignal.timeout(Math.max(1, deadline - Date.now())));
  const res = await fetchImpl(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
    {
      headers: {
        "x-goog-api-key": key,
        "x-goog-fieldmask": FAMILIARITY_FIELDS.join(","),
      },
      signal: AbortSignal.any(signals),
      cache: "no-store",
    },
  );
  const body = (await res.json().catch(() => null)) as {
    userRatingCount?: unknown;
    businessStatus?: unknown;
    error?: { status?: string };
  } | null;
  if (!res.ok || !body || body.error) {
    const daily = JSON.stringify(body?.error ?? "").includes("PerDay");
    // The status only: never the request (it carries the key).
    throw new FamiliarityError(
      `Places details failed (${res.status} ${body?.error?.status ?? ""})`.trim(),
      daily || res.status === 401 || res.status === 403,
    );
  }
  // A business that closed for good isn't a place to send anyone.
  if (body.businessStatus === "CLOSED_PERMANENTLY") return null;
  const n = body.userRatingCount;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}

/**
 * A request-scoped lookup: each place id is read at most once, every
 * failure is a null tier (never a throw), and after a fatal problem (no
 * key, the budget, the deadline) nothing more is asked. Make a new one
 * per plan build or check; never keep it past the request.
 */
export function familiarityLookup(o: LookupOpts) {
  const memo = new Map<string, Promise<number | null>>();
  let status: FamiliarityStatus = o.key ? "ok" : "no_key";
  let stopped = !o.key;
  const count = (placeId: string) => {
    let p = memo.get(placeId);
    if (!p) {
      p = stopped
        ? Promise.resolve(null)
        : ratingCount(placeId, o).catch((e: unknown) => {
            const err =
              e instanceof FamiliarityError
                ? e
                : new FamiliarityError((e as Error)?.message ?? "error");
            if (status === "ok" || err.fatal) status = err.kind;
            if (err.fatal) stopped = true;
            return null;
          });
      memo.set(placeId, p);
    }
    return p;
  };
  return {
    async tier(place: FamiliarPlace): Promise<Tier | null> {
      if (place.familiar) return place.familiar;
      if (!place.placeId) return null;
      return tierFor(
        await count(place.placeId),
        place.kind,
        place.town,
        place.kind === "park" ? place.families : null,
      );
    },
    status: () => status,
  };
}

/** Tiers for a few places, by ref (each failure a null). */
export async function tiersFor(
  places: readonly FamiliarPlace[],
  lookup: ReturnType<typeof familiarityLookup>,
): Promise<Map<string, Tier | null>> {
  const out = new Map<string, Tier | null>();
  // One at a time: a fatal problem stops the rest without spending.
  for (const p of places) out.set(p.ref, await lookup.tier(p));
  return out;
}

/**
 * The first `max` places that cost a request, plus places that cost
 * nothing (no id, or a tier of our own), in order.
 */
export function capLookups<T extends FamiliarPlace>(
  places: readonly T[],
  max: number,
  freeMax = max * 2,
): T[] {
  let paid = 0;
  let free = 0;
  return places.filter((p) =>
    needsLookup(p) ? ++paid <= max : ++free <= freeMax,
  );
}

// --- What the writers do with it -----------------------------------------

const NO_TEMPLATES =
  "Don't introduce it, and don't say 'you know', 'needs no introduction', 'an old favorite' or 'a classic'.";

/** The Thursday writer's guidance (plan.familiarity.guidance). */
export const FAMILIARITY_GUIDANCE = {
  staple: `A local staple. Name it the way a neighbor would, with no setup: lead with this week's reason or one insider detail from the plan (a change only when the plan or Heads up has it). ${NO_TEMPLATES}`,
  known:
    "Known around town. Name it plainly. A one-clause pointer to where it is is fine.",
  discovery:
    "Less well known: you may introduce it. Say where it is and what it has. Call it worth the drive only for a real destination or when it's paired with another stop; for a small park, give a reason you'd be nearby. Never claim most families haven't been, and never hidden gem.",
  unknown:
    "Unknown this time (null): neutral words. Name it plainly; don't introduce it, and don't assume everyone's been.",
} as const;

/**
 * The Instagram park post's guidance (rules.familiarity). The park post
 * refuses events, days and superlatives, so nothing about this weekend,
 * what changed or the drive.
 */
export const SOCIAL_FAMILIARITY_GUIDANCE = {
  staple: `A local staple. Lead with the trait that fits this season. No setup, no introduction. ${NO_TEMPLATES}`,
  known:
    "Known around town. Name it plainly. A one-clause pointer to where it is (its neighborhood trait) is fine.",
  discovery:
    "Less well known: you may introduce it. Say where it is (its neighborhood trait) and what it has. Never hidden gem.",
  unknown:
    "Unknown this time (null): neutral words. Name it plainly; don't introduce it, and don't assume everyone's been.",
} as const;

// --- The checkers' rule --------------------------------------------------

type PhraseRule = { re: RegExp; unless?: RegExp };

/** A "most families haven't" claim is about news, not the place, with these. */
const ABOUT_NEWS = /\b(?:new|since)\b/i;

/**
 * Words that introduce a place as new to the reader: fine for a
 * discovery, wrong for a staple. Tight on purpose (each one tested both
 * ways): "kids discover fossils", "the children's discovery space", "meet
 * Santa", "did you know", "check out", "worth the drive", "tucked away
 * from the wind" and "most families don't know the restrooms close" all
 * pass.
 */
const INTRO_PHRASES: PhraseRule[] = [
  {
    re: /\b(?:have you|you(?:'ve| have)? (?:probably )?never|you (?:may|might) not have|ever) heard of\b/i,
  },
  // Placed somewhere out of the way, not sheltered ("tucked away from the
  // wind") or a description ("the tucked-away toddler area").
  {
    re: /\btucked[- ]away(?=\s*(?:[.,;:!?)]|$)|\s+(?:in|off|behind)\b)/i,
  },
  // "Little-known fact: ..." is about a fact, not the place.
  { re: /\b(?:little|lesser)[- ]known\b(?! facts?\b)/i },
  {
    re: /\byou (?:may|might) not (?:know|have (?:been|tried|found|seen))\b|\byou probably don't know\b/i,
  },
  {
    re: /\b(?:most|many) (?:families|parents|people|locals|folks) (?:haven't|have not|have never|never|don't|do not)(?: yet)? (?:been|tried|found|heard of|know about (?:it|this|the place))\b/i,
    unless: ABOUT_NEWS,
  },
  {
    re: /\b(?:few|not many) (?:families|parents|people|locals|folks) (?:know|have (?:been|tried|found))\b/i,
    unless: ABOUT_NEWS,
  },
  {
    re: /\bintroduce (?:you|your family|your kids|y'all) to\b|\b(?:let me|let us|allow (?:me|us) to) introduce\b/i,
  },
  {
    // New or next only: "a kids' favorite" says it's known.
    re: /\b(?:a|your)(?: family's| kids'| family| local)? (?:next|new)(?: family| local)? favorite\b/i,
  },
  {
    re: /\bworth (?:finding|seeking out|tracking down|hunting down|discovering)\b/i,
  },
  { re: /\b(?:best|well)[- ]kept secret\b|\blocal secret\b|\bsecret spot\b/i },
  {
    re: /\boff the beaten (?:path|track)\b|\b(?:under|off)[- ]the[- ]radar\b/i,
  },
  {
    re: /\b(?:yet|waiting) to be (?:discovered|found)\b|\bwaiting for you to (?:discover|find)\b/i,
  },
  {
    // Negated only: "if you've been to Pine Nursery, you know the hill"
    // talks to someone who has.
    re: /\bif you(?:'ve not|'ve never| have not| have never| never| haven't) (?:been|tried|made it|visited)\b/i,
  },
  { re: /^(?:you )?haven't been (?:to|out)\b[^.!?]*\byet\b/i },
  {
    // "Have you tried the new zipline?" is about the news, not the place.
    re: /\b(?:ever|have you) (?:been|tried|visited|made it)\b/i,
    unless: ABOUT_NEWS,
  },
  { re: /\bhaven't made it (?:to|out)\b/i },
  // The place itself overlooked, not "an overlooked back field".
  {
    re: /\b(?:underrated|unsung)\b|\b(?:often|most|so|is|gets|goes) overlooked\b|\bstumbled (?:on|upon)\b/i,
  },
  { re: /\b(?:add|put) (?:it|this one) (?:to|on) your list\b/i },
  // "Hidden eggs" are fine; a hidden spot is an introduction.
  { re: /\bhidden (?:gem|spot|treasure)s?\b/i },
];

/**
 * Templates that tell instead of show, at any tier: a nudge (a warning),
 * never a cut. "You know Pine Nursery", "needs no introduction".
 */
const TELLING: RegExp[] = [
  // "You know <a place>" (checked against place names below).
  /\b[Yy]ou (?:already |all )?know (?=[A-Z])/,
  /\bneeds no introduction\b/i,
  /\beveryone(?:'s| has) been\b/i,
  /\bold favorite\b/i,
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const norm = (s: string) => s.replace(/[‘’]/g, "'");

/**
 * Names a place goes by in copy: its name, plus the name without a
 * trailing "Park" when two or more words are left ("Pine Nursery").
 */
export function placeNames(p: Pick<FamiliarPlace, "name" | "aliases">) {
  const out = new Set([p.name, ...(p.aliases ?? [])]);
  const short = p.name.replace(/\s+(?:Park|Community Park)$/i, "");
  if (short !== p.name && short.split(/\s+/).length >= 2) out.add(short);
  return [...out].filter((n) => n.trim().length >= 3);
}

type Span = { start: number; end: number };
type Hit = Span & { phrase: string };

/** Every place of these names in the sentence. */
function nameSpans(s: string, names: readonly string[]): Span[] {
  const out: Span[] = [];
  for (const n of names)
    for (const m of s.matchAll(
      new RegExp(`(?<![\\w'])${esc(norm(n))}(?![\\w])`, "gi"),
    ))
      out.push({ start: m.index, end: m.index + m[0].length });
  return out;
}

/** Introduction words in this sentence, where they are. */
function introHits(s: string, names: readonly string[], implied: boolean) {
  const out: Hit[] = [];
  for (const { re, unless } of INTRO_PHRASES) {
    if (unless?.test(s)) continue;
    const m = s.match(re);
    if (m?.index != null)
      out.push({ phrase: m[0], start: m.index, end: m.index + m[0].length });
  }
  // Meet, discover, introducing, say hello to, get to know: only right
  // before the place (or "this park" under its heading), so "meet Santa",
  // "meet a park ranger" and "kids discover fossils" pass.
  const verbs = "meet|discover|introducing|say hello to|get to know";
  const targets = [
    ...names.map((n) => esc(norm(n))),
    ...(implied
      ? ["(?:this|our) (?:park|playground|spot|place|museum|pool|library)"]
      : []),
  ];
  if (targets.length) {
    const m = s.match(
      new RegExp(
        `\\b(?:${verbs})\\s+(?:the\\s+)?(?:${targets.join("|")})\\b`,
        "i",
      ),
    );
    if (m?.index != null)
      out.push({ phrase: m[0], start: m.index, end: m.index + m[0].length });
  }
  return out;
}

/** Words that introduce this place in this sentence ([] when none). */
export function introPhrases(
  sentence: string,
  names: readonly string[],
  /** The sentence sits under the place's own heading (it's about it). */
  implied = false,
): string[] {
  return [
    ...new Set(introHits(norm(sentence), names, implied).map((h) => h.phrase)),
  ];
}

const gap = (a: Span, b: Span) =>
  a.end <= b.start ? b.start - a.end : b.end <= a.start ? a.start - b.end : 0;
const inside = (a: Span, b: Span) => a.start >= b.start && a.end <= b.end;

/** Sentences, for the rule: a phrase counts only next to the place. */
export function sentencesIn(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Does this sentence name the place (any of its names, whole words)? */
export function namesPlace(sentence: string, names: readonly string[]) {
  return nameSpans(norm(sentence), names).length > 0;
}

export type StapleProblem = {
  place: string;
  /** Every introduction phrase found for this place in the sentence. */
  phrases: string[];
  sentence: string;
};

/**
 * Introduction words for a staple in this text, per sentence. A phrase
 * belongs to the nearest place name in its sentence: "Pine Nursery is
 * packed, so try little-known Larkspur Park" is about Larkspur. With no
 * name in the sentence, a phrase belongs to the staple whose heading the
 * text sits under (the Wheel Pick's why now). Words inside a name
 * ("Hidden Hills Park") never count.
 */
export function stapleIntroProblems(
  text: string,
  staples: readonly Pick<FamiliarPlace, "name" | "aliases" | "ref">[],
  /** The staple this text sits under, if any. */
  heading?: string | null,
  /** Every other place name the copy could name (parks, venues). */
  others: readonly string[] = [],
): StapleProblem[] {
  const out: StapleProblem[] = [];
  for (const sentence of sentencesIn(text)) {
    const s = norm(sentence);
    for (const p of staples) {
      const names = placeNames(p);
      const own = new Set(names.map((n) => n.toLowerCase()));
      const mine = nameSpans(s, names);
      const theirs = nameSpans(
        s,
        others.filter((o) => !own.has(o.toLowerCase())),
      ).filter((o) => !mine.some((m) => inside(o, m)));
      const implied = heading === p.ref;
      if (!mine.length && !(implied && !theirs.length)) continue;
      const phrases = introHits(s, names, implied)
        .filter((h) => ![...mine, ...theirs].some((n) => inside(h, n)))
        .filter((h) => {
          if (!mine.length) return true;
          const near = Math.min(...mine.map((m) => gap(h, m)));
          return !theirs.some((o) => gap(h, o) < near);
        })
        .map((h) => h.phrase);
      if (phrases.length) {
        out.push({ place: p.name, phrases: [...new Set(phrases)], sentence });
        break;
      }
    }
  }
  return out;
}

/**
 * "You know Pine Nursery", "needs no introduction": telling, any tier.
 * "You know" counts only before one of these place names ("you know the
 * drill" and "You know Saturday's the day" pass).
 */
export function tellingPhrases(
  text: string,
  names: readonly string[] = [],
): string[] {
  const t = norm(text);
  const all = names.flatMap((n) => placeNames({ name: n }));
  const out: string[] = [];
  for (const re of TELLING) {
    const m = t.match(re);
    if (!m || m.index == null) continue;
    if (re === TELLING[0]) {
      const rest = t.slice(m.index + m[0].length).toLowerCase();
      if (
        !all.some((n) => {
          const nn = norm(n).toLowerCase();
          return rest.startsWith(nn) && !/\w/.test(rest[nn.length] ?? "");
        })
      )
        continue;
    }
    out.push(m[0].trim());
  }
  return out;
}

export const TELLING_MESSAGE = (phrase: string) =>
  `"${phrase}" tells the reader they know the place instead of showing it. Name it the way a neighbor would and lead with this week's reason or one detail from the plan.`;

/** The example fix, in every staple message. */
const FIX_EXAMPLE = `"Pine Nursery's big field is the snow-fort spot Saturday."`;

/**
 * The writer-facing message: which part, what happens, every phrase, the
 * sentence and the fix (the rule, never a count). `what` is "fails the
 * check" or "will be cut".
 */
export function stapleIntroMessage(
  label: string,
  what: string,
  p: StapleProblem,
): string {
  const words = p.phrases.map((w) => `"${w}"`).join(", ");
  const short = placeNames({ name: p.place }).at(-1) ?? p.place;
  return `${label} ${what}: ${words} ${p.phrases.length > 1 ? "set" : "sets"} up ${p.place} as new. In: "${p.sentence}". Drop the setup and lead with this week's reason or one detail from the plan, e.g. ${FIX_EXAMPLE} Don't write "you know ${short}."`;
}
