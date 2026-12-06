import { type Catalog, isClosedPark } from "@/lib/news/catalog";
import type { ParkInfo } from "./compose";

/**
 * Parks the plan offers for Unpack items: open on the map, with play,
 * not closed for now in the catalog, outside the Instagram cooldown.
 */
export function listableParks(
  all: ReadonlyMap<string, ParkInfo>,
  catalog: Catalog,
  cooling: ReadonlySet<string>,
): ParkInfo[] {
  return [...all.values()].filter(
    (p) =>
      p.approved &&
      p.status === "active" &&
      p.play !== "none" &&
      !isClosedPark(p.slug, catalog) &&
      !cooling.has(p.slug),
  );
}
