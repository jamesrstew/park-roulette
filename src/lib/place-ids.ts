import parks from "../../data/parks.json";
import indoor from "../../data/indoor-places.json";

/**
 * Google place ids for our places (Google lets us keep ids for good;
 * nothing else of Google's is kept). Parks get theirs from
 * scripts/park-place-ids.mts, written into data/parks.json only for a
 * confident match; family-added parks and unmatched ones have none, and
 * every caller treats a missing id as "unknown".
 */

type ParkRow = {
  slug: string;
  name: string;
  city: string;
  place_id?: string | null;
};

const PARKS = new Map((parks as ParkRow[]).map((p) => [p.slug, p]));

/** A park's place id (data/parks.json), or null. */
export function parkPlaceId(slug: string): string | null {
  const id = PARKS.get(slug)?.place_id;
  return typeof id === "string" && id ? id : null;
}

/** A curated park's name and town (data/parks.json), or null. */
export function parkRecord(
  slug: string,
): { name: string; city: string } | null {
  const p = PARKS.get(slug);
  return p ? { name: p.name, city: p.city } : null;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const INDOOR_IDS = (
  indoor as { name: string; town: string; place_id?: string }[]
).filter((p) => p.place_id);

/**
 * A catalog venue's place id: its own `place_id` (data/news-catalog.json),
 * else the indoor place with the same name in the same town
 * (data/indoor-places.json), else null.
 */
export function venuePlaceId(v: {
  name: string;
  short_name?: string;
  town: string;
  place_id?: string | null;
}): string | null {
  if (v.place_id) return v.place_id;
  const names = new Set([norm(v.name), norm(v.short_name ?? "")]);
  return (
    INDOOR_IDS.find(
      (p) => norm(p.town) === norm(v.town) && names.has(norm(p.name)),
    )?.place_id ?? null
  );
}
