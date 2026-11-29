import { milesBetween } from "./geo";

/**
 * Is this Google place the same as ours? For scripts/park-place-ids.mts,
 * which keeps only a place id (Google lets us keep ids) and only for a
 * confident match: a close name and, for a park, a point within
 * PARK_MATCH_METERS of ours inside Central Oregon.
 */

/** Central Oregon (the same box as social/places.ts REGION). */
export const MATCH_REGION = {
  low: { latitude: 43.4, longitude: -122.0 },
  high: { latitude: 44.9, longitude: -120.6 },
} as const;

export const PARK_MATCH_METERS = 300;

/** Words that don't tell two parks apart. */
const GENERIC = new Set(["park", "parks", "the", "and", "of", "at", "a"]);
/**
 * Words Google may add to a park's name that we'd still call the same
 * park. Not "playground", "trailhead", "center" or "community": "Larkspur
 * Park" and "Larkspur Community Center" are two places.
 */
export const PARK_HARMLESS = new Set([
  "bend",
  "redmond",
  "sisters",
  "oregon",
  "or",
  "city",
  "area",
  "natural",
]);
/** A venue's extras: "Central Library" is Deschutes Public Library's. */
export const VENUE_HARMLESS = new Set([
  ...PARK_HARMLESS,
  "community",
  "public",
  "library",
  "deschutes",
  "center",
  "centre",
]);

/** Google primary types that are a park (a match must be one of them). */
export const PARK_TYPES = new Set([
  "park",
  "city_park",
  "playground",
  "dog_park",
  "state_park",
  "national_park",
  "garden",
  "botanical_garden",
  "hiking_area",
  "picnic_ground",
  "sports_complex",
  "athletic_field",
  "skateboard_park",
  "nature_preserve",
  "wildlife_park",
  "marina",
  "plaza",
]);

export function nameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !GENERIC.has(w));
}

/** Our name, and its part before "&" or a parenthetical ("Drake Park"). */
export function nameVariants(...names: (string | null | undefined)[]) {
  const out = new Set<string>();
  for (const n of names) {
    if (!n) continue;
    out.add(n);
    out.add(n.replace(/\s*\([^)]*\)\s*/g, " ").trim());
    const before = n.split(/\s+(?:&|and)\s+/i)[0];
    if (before && before !== n) out.add(before);
  }
  return [...out].filter((n) => nameTokens(n).length > 0);
}

/**
 * Do these names say the same place? The same distinctive words, or ours
 * with only harmless extras on Google's side ("Bend" or "Playground"). A
 * numeral or another word ("Hillside Park II" for "Hillside Park") is not
 * the same place.
 */
export function sameName(
  ours: string,
  theirs: string,
  harmless: ReadonlySet<string> = PARK_HARMLESS,
): boolean {
  const a = new Set(nameTokens(ours));
  const b = new Set(nameTokens(theirs));
  if (!a.size || !b.size) return false;
  for (const w of a) if (!b.has(w)) return false;
  for (const w of b) if (!a.has(w) && !harmless.has(w)) return false;
  return true;
}

export function inRegion(p: { lat: number; lng: number }): boolean {
  const r = MATCH_REGION;
  return (
    p.lat >= r.low.latitude &&
    p.lat <= r.high.latitude &&
    p.lng >= r.low.longitude &&
    p.lng <= r.high.longitude
  );
}

export const metersBetween = (
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
) => milesBetween(a, b) * 1609.344;

export type Candidate = {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  address?: string | null;
  /** Google's primaryType (a park must be a park-like type). */
  type?: string | null;
};

export type Verdict =
  | { ok: true; id: string; name: string; meters: number | null }
  | { ok: false; why: string; best?: { name: string; meters: number | null } };

/**
 * The one candidate that is our park (close name, within 300 m, inside
 * Central Oregon), or why none is. Two that both qualify is ambiguous:
 * no match. `others` are our other parks' names: a candidate that is one
 * of them exactly isn't this park.
 */
export function matchPark(
  park: { name: string; lat: number; lng: number },
  candidates: readonly Candidate[],
  others: readonly string[] = [],
): Verdict {
  const names = nameVariants(park.name);
  const scored = candidates.map((c) => ({
    c,
    meters:
      c.lat != null && c.lng != null
        ? metersBetween(park, { lat: c.lat, lng: c.lng })
        : null,
  }));
  const ok = scored.filter(
    ({ c, meters }) =>
      meters != null &&
      meters <= PARK_MATCH_METERS &&
      inRegion({ lat: c.lat!, lng: c.lng! }) &&
      !!c.type &&
      PARK_TYPES.has(c.type) &&
      names.some((n) => sameName(n, c.name)) &&
      !others.some(
        (o) =>
          o !== park.name &&
          nameTokens(o).join(" ") === nameTokens(c.name).join(" "),
      ),
  );
  if (ok.length === 1)
    return {
      ok: true,
      id: ok[0].c.id,
      name: ok[0].c.name,
      meters: ok[0].meters,
    };
  if (ok.length > 1 && new Set(ok.map((o) => o.c.id)).size === 1)
    return {
      ok: true,
      id: ok[0].c.id,
      name: ok[0].c.name,
      meters: ok[0].meters,
    };
  const near = [...scored].sort(
    (x, y) => (x.meters ?? Infinity) - (y.meters ?? Infinity),
  )[0];
  return {
    ok: false,
    why:
      ok.length > 1
        ? "ambiguous"
        : candidates.length
          ? "no close match"
          : "no results",
    best: near ? { name: near.c.name, meters: near.meters } : undefined,
  };
}

/** The street number our address starts with ("59800 South Highway 97"). */
const streetNumber = (address: string | null | undefined) =>
  address?.trim().match(/^(\d+)\b/)?.[1] ?? null;

/**
 * A catalog venue (no point of ours): a close name, inside Central
 * Oregon, in our town, and at our street number when we have one.
 */
export function matchVenue(
  venue: {
    name: string;
    short_name?: string;
    town: string;
    address: string | null;
  },
  candidates: readonly Candidate[],
): Verdict {
  const names = nameVariants(venue.name, venue.short_name);
  const num = streetNumber(venue.address);
  const ok = candidates.filter((c) => {
    const addr = (c.address ?? "").toLowerCase();
    return (
      c.lat != null &&
      c.lng != null &&
      inRegion({ lat: c.lat, lng: c.lng }) &&
      names.some((n) => sameName(n, c.name, VENUE_HARMLESS)) &&
      addr.includes(venue.town.toLowerCase()) &&
      (!num || new RegExp(`(^|\\D)${num}(\\D|$)`).test(addr))
    );
  });
  const ids = new Set(ok.map((c) => c.id));
  if (ids.size === 1)
    return { ok: true, id: ok[0].id, name: ok[0].name, meters: null };
  return {
    ok: false,
    why:
      ids.size > 1
        ? "ambiguous"
        : candidates.length
          ? "no close match"
          : "no results",
    best: candidates[0]
      ? { name: candidates[0].name, meters: null }
      : undefined,
  };
}
