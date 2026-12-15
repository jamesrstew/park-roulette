import type { Catalog } from "@/lib/news/catalog";
import { type ParkProfile, postTraits } from "@/lib/park-profiles";
import { outingMonths } from "@/lib/season";
import {
  indoorAnchors,
  MASHUP_TOWNS,
  postableParks,
} from "@/lib/social/mashup";

/** A park as data/parks.json has it (approved and open on the map). */
type PoolPark = {
  slug: string;
  name: string;
  city: string;
  lat: number;
  lng: number;
  play: string;
  confidence?: string;
};

/**
 * The pairing pool for each month: park anchors by town with season draws
 * off and on, and the indoor anchors. Pure (the CI floor and
 * scripts/season-pool.mts read it).
 */
export function seasonPool(
  parks: readonly PoolPark[],
  profiles: ReadonlyMap<string, ParkProfile>,
  catalog: Pick<Catalog, "parks">,
) {
  const open = parks
    .filter((p) => p.confidence !== "unverified")
    .map((p) => ({ ...p, approved: true, status: "active" }));
  const byTown = (xs: { city: string }[]) => {
    const out: Record<string, number> = {};
    for (const t of MASHUP_TOWNS) out[t] = 0;
    for (const x of xs) out[x.city] = (out[x.city] ?? 0) + 1;
    return out;
  };
  const indoor = indoorAnchors().length;
  return Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    const off = postableParks(open, profiles, catalog, month);
    const on = postableParks(open, profiles, catalog, month, new Set(), [
      month,
    ]);
    return {
      month,
      off: byTown(off),
      on: byTown(on),
      totalOff: off.length,
      totalOn: on.length,
      indoor,
      indoorByTown: byTown(indoorAnchors()),
    };
  });
}

/**
 * What season draws would change for the coming weekend, while they're
 * off: park anchors that would sit out of the pairings, park lines that
 * would change, and traits the plans would leave out. Short and bounded
 * (a few names a line). Empty: nothing would change.
 */
export function seasonDigest(
  parks: readonly PoolPark[],
  profiles: ReadonlyMap<string, ParkProfile>,
  catalog: Pick<Catalog, "parks">,
  today: string,
): string[] {
  const draws = outingMonths(today);
  const month = draws[0];
  const open = parks
    .filter((p) => p.confidence !== "unverified")
    .map((p) => ({ ...p, approved: true, status: "active" }));
  const off = postableParks(open, profiles, catalog, month);
  const on = postableParks(open, profiles, catalog, month, new Set(), draws);
  const onBy = new Map(on.map((p) => [p.slug, p]));
  const names = (xs: string[], max = 8) =>
    xs.length > max
      ? `${xs.slice(0, max).join(", ")} and ${xs.length - max} more`
      : xs.join(", ");
  const out: string[] = [];
  const sitOut = off.filter((p) => !onBy.has(p.slug)).map((p) => p.name);
  if (sitOut.length)
    out.push(
      `Park pairings: ${sitOut.length} of ${off.length} parks would sit out (${names(sitOut)}).`,
    );
  const lines = off.flatMap((p) => {
    const n = onBy.get(p.slug);
    return n && n.trait !== p.trait
      ? [`${p.name}: "${p.trait}" would read "${n.trait}"`]
      : [];
  });
  if (lines.length) out.push(`Pairing lines: ${names(lines, 5)}.`);
  const dropped = open.flatMap((p) => {
    const prof = profiles.get(p.slug);
    const kept = postTraits(prof, month, draws);
    const gone = postTraits(prof, month)
      .filter((t) => !kept.includes(t))
      .map((t) => t.text);
    return gone.length ? [`${p.name} (${gone.join("; ")})`] : [];
  });
  if (dropped.length)
    out.push(
      `The email, Instagram plan and top 5 would leave out: ${names(dropped, 10)}.`,
    );
  return out;
}
