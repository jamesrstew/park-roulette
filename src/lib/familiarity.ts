/**
 * Place familiarity: is a place a local staple (readers already know it),
 * known, or a discovery (worth introducing)? James, November 2026: "Be
 * careful about talking about certain places like it's the first time the
 * reader has heard of it."
 *
 * Google terms: place ids may be kept for good, but `userRatingCount` is
 * Google Maps Content, and so is anything worked out from it. So the count
 * and the tier are made fresh for each plan build or check, live in memory
 * for that one request (familiarityLookup's memo), go to the writer in the
 * plan response only, and are never written anywhere: no column, no JSON
 * field, no cache. Like social/places.ts, the count is used only to choose
 * how we talk about a place; it is never shown.
 *
 * Billing: `userRatingCount` is a Place Details Enterprise field (1,000
 * free a month, then about $20 per 1,000), and a field mask bills at its
 * priciest field's SKU, so the mask is exactly FAMILIARITY_FIELDS and
 * every request is counted against its own small budget first
 * (familiarity-data.ts, places_usage.familiarity). No key, a spent budget,
 * a failed request or a place with no id: the tier is null ("unknown"),
 * the writers use neutral words, and nothing fails or waits on it.
 */

export const TIERS = ["staple", "known", "discovery"] as const;
export type Tier = (typeof TIERS)[number];
export type PlaceKind = "park" | "venue" | "business";
export type TownSize = "bend" | "mid" | "small";

/**
 * Google review counts, by kind of place and size of town: at or over
 * `staple` the place is a local staple; under `discovery` it may be
 * introduced; between them it's known (neutral words).
 *
 * Why these numbers: a review count tracks foot traffic, and foot traffic
 * tracks the town. Bend (about 105,000 people, plus its visitors) has the
 * big parks families all know (Pine Nursery, Farewell Bend, Drake) in the
 * high hundreds to thousands, while a pocket neighborhood park has a few
 * dozen. Redmond (about 38,000) has roughly half the reviewers, and the
 * small towns (Sisters, La Pine, Prineville, Madras, Sunriver, Tumalo and
 * the rest, a few thousand people each) far fewer, so the same count means
 * more there. Venues (a museum, a pool, a climbing gym) draw visitors from
 * the whole region and from out of town, so they need more reviews to be
 * a staple than a park; businesses (a cafe, a brewery) sit in between.
 *
 * These are a first guess, meant to be tuned: if a plan calls a place
 * families obviously know "known", lower its `staple`; if it calls a
 * pocket park a staple, raise it.
 */
export const FAMILIARITY: Record<
  PlaceKind,
  Record<TownSize, { staple: number; discovery: number }>
> = {
  park: {
    bend: { staple: 500, discovery: 100 },
    mid: { staple: 250, discovery: 50 },
    small: { staple: 120, discovery: 25 },
  },
  venue: {
    bend: { staple: 1200, discovery: 200 },
    mid: { staple: 600, discovery: 100 },
    small: { staple: 300, discovery: 50 },
  },
  business: {
    bend: { staple: 1000, discovery: 150 },
    mid: { staple: 500, discovery: 75 },
    small: { staple: 250, discovery: 40 },
  },
};

/**
 * Our own data (storable): a park this many families have stamped in the
 * last year is well visited by our readers, so its tier moves one step
 * toward staple (discovery to known, known to staple). Only with a Google
 * count: our stamps alone never make a tier.
 */
export const OUR_HEAVY_FAMILIES = 20;

/** Bend is big, Redmond is middling, every other town is small. */
export function townSize(town: string | null | undefined): TownSize {
  const t = (town ?? "").trim().toLowerCase();
  if (t === "bend") return "bend";
  if (t === "redmond" || t === "") return "mid";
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
  /** Families with a stamp here in the last year (parks only). */
  families?: number | null;
};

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
  /** No request starts after this instant (ms). */
  deadline?: number;
};

/** One Place Details read: the place's review count (null: Google has none). */
export async function ratingCount(
  placeId: string,
  { key, fetchImpl = fetch, spend, deadline }: LookupOpts,
): Promise<number | null> {
  if (!key) throw new FamiliarityError("No Places key", true, "no_key");
  if (deadline != null && Date.now() > deadline)
    throw new FamiliarityError("Out of time", true, "api_error");
  await spend?.();
  const res = await fetchImpl(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
    {
      headers: {
        "x-goog-api-key": key,
        "x-goog-fieldmask": FAMILIARITY_FIELDS.join(","),
      },
      signal: AbortSignal.timeout(5_000),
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
 * key, the budget) nothing more is asked. Make a new one per plan build
 * or check; never keep it.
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

// --- What the writers do with it -----------------------------------------

/** The writer guidance, in the plans and the routines' files. */
export const FAMILIARITY_GUIDANCE = {
  staple:
    'A local staple: most readers already know it. Talk about it like they do ("you know Pine Nursery"), or give a reason to go back now (this weekend\'s thing, the season, what changed). Never meet, discover, have you heard of, tucked away, little-known, you might not know, introducing, a new favorite or worth finding.',
  known:
    "Known around town: neutral words. Say what it has and why this week, without introducing it or assuming everyone's been.",
  discovery:
    "Less trafficked: you may introduce it (where it is, what it's like, why it's worth the drive) so families can find it. Still never hidden gem.",
  unknown:
    "No familiarity this time (null): neutral words, as for known. Don't introduce it and don't assume everyone's been.",
} as const;

// --- The checkers' rule --------------------------------------------------

/**
 * Words that introduce a place as new to the reader: fine for a
 * discovery, wrong for a staple. Tight on purpose (each one tested both
 * ways): "kids discover fossils", "the children's discovery space", "meet
 * Santa" and "worth the drive" all pass.
 */
const INTRO_PHRASES: RegExp[] = [
  /\b(?:have you|you(?:'ve| have)? (?:probably )?never|you (?:may|might) not have|ever) heard of\b/i,
  /\btucked[- ]away\b/i,
  /\b(?:little|lesser)[- ]known\b/i,
  /\byou (?:may|might) not (?:know|have (?:been|tried|found|seen))\b|\byou probably don't know\b/i,
  /\b(?:most|many) (?:families|parents|people|locals|folks) (?:haven't|have not|have never|never|don't know|do not know)\b/i,
  /\b(?:few|not many) (?:families|parents|people|locals|folks) (?:know|have (?:been|tried|found))\b/i,
  /\bintroduce (?:you|your family|your kids|y'all) to\b/i,
  /\b(?:a|your) new (?:family |local )?favorite\b/i,
  /\bworth (?:finding|seeking out|tracking down|hunting down|discovering)\b/i,
  /\b(?:best|well)[- ]kept secret\b|\b(?:local|little) secret\b|\bsecret spot\b/i,
  /\boff the beaten (?:path|track)\b|\b(?:under|off) the radar\b/i,
  /\b(?:yet|waiting) to be (?:discovered|found)\b|\bwaiting for you to (?:discover|find)\b/i,
  /\bif you haven't (?:been|tried it|tried|found it|discovered it)(?: there)? yet\b/i,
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

/** Words that introduce this place in this sentence ([] when none). */
export function introPhrases(
  sentence: string,
  names: readonly string[],
  /** The sentence sits under the place's own heading (it's about it). */
  implied = false,
): string[] {
  const s = norm(sentence);
  const out: string[] = [];
  for (const re of INTRO_PHRASES) {
    const m = s.match(re);
    if (m) out.push(m[0]);
  }
  // Meet, discover, introducing, say hello to, get to know: only right
  // before the place (or "this park" under its heading), so "meet Santa"
  // and "kids discover fossils" pass.
  const verbs = "meet|discover|introducing|say hello to|get to know";
  const targets = [
    ...names.map(esc),
    ...(implied
      ? ["(?:this|our|a) (?:park|playground|spot|place|museum|pool|library)"]
      : []),
  ];
  if (targets.length) {
    const re = new RegExp(
      `\\b(?:${verbs})\\s+(?:the\\s+)?(?:${targets.join("|")})\\b`,
      "i",
    );
    const m = s.match(re);
    if (m) out.push(m[0]);
  }
  return [...new Set(out)];
}

/** Sentences, for the rule: a phrase counts only next to the place. */
export function sentencesIn(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Does this sentence name the place (any of its names, whole words)? */
export function namesPlace(sentence: string, names: readonly string[]) {
  const s = norm(sentence);
  return names.some((n) =>
    new RegExp(`(?<![\\w'])${esc(norm(n))}(?![\\w])`, "i").test(s),
  );
}

/**
 * Introduction words next to a staple in this text: each sentence that
 * names a staple (or every sentence, under that staple's own heading)
 * and introduces it. One message per sentence.
 */
export function stapleIntroProblems(
  text: string,
  staples: readonly Pick<FamiliarPlace, "name" | "aliases" | "ref">[],
  /** The staple this text sits under (the Wheel Pick's why now), if any. */
  heading?: string | null,
): { place: string; phrase: string; sentence: string }[] {
  const out: { place: string; phrase: string; sentence: string }[] = [];
  for (const sentence of sentencesIn(text))
    for (const p of staples) {
      const names = placeNames(p);
      const implied = heading === p.ref;
      if (!implied && !namesPlace(sentence, names)) continue;
      const phrases = introPhrases(sentence, names, implied);
      if (phrases.length) {
        out.push({ place: p.name, phrase: phrases[0], sentence });
        break;
      }
    }
  return out;
}

/** The checkers' message (the rule, never a count). */
export function stapleIntroMessage(p: { place: string; phrase: string }) {
  return `"${p.phrase}" introduces ${p.place} as if it's new to readers. The plan's familiarity says most already know it: talk about it like they do, or give a reason to go back now.`;
}
