/**
 * Bend first (James, December 2026): the newsletter's readers are mostly
 * in Bend, so the Wheel Pick and the weekend's events come from Bend
 * first, then the towns next door, then the far ones. Rings by drive from
 * downtown Bend (44.0582, -121.3153), from the towns in data/parks.json
 * and the events:
 *
 *   0  Bend
 *   1  about 15 to 25 minutes: Tumalo, Deschutes River Woods, Sunriver,
 *      Redmond, Sisters (and Three Rivers, Black Butte Ranch)
 *   2  about 25 to 40 minutes: Terrebonne, La Pine, Prineville,
 *      Crooked River Ranch, Powell Butte
 *   3  everything else (Madras, Culver, Metolius, Warm Springs, Camp
 *      Sherman, and any town we don't know yet)
 */
export const TOWN_RINGS: readonly (readonly string[])[] = [
  ["bend"],
  [
    "tumalo",
    "deschutes river woods",
    "sunriver",
    "redmond",
    "sisters",
    "three rivers",
    "black butte ranch",
  ],
  [
    "terrebonne",
    "la pine",
    "prineville",
    "crooked river ranch",
    "powell butte",
  ],
];

/** The ring a town is in (0 is Bend); an unknown town is the farthest. */
export function townRing(town: string): number {
  const t = town.trim().toLowerCase();
  const i = TOWN_RINGS.findIndex((r) => r.includes(t));
  return i < 0 ? TOWN_RINGS.length : i;
}

/** The writer's word for a ring: "bend", "nearby" or "farther". */
export function townArea(town: string): "bend" | "nearby" | "farther" {
  const r = townRing(town);
  return r === 0 ? "bend" : r === 1 ? "nearby" : "farther";
}

/**
 * Events in the order the writer should consider them: Bend, then the
 * towns next door, then the far ones, soonest first within each, each
 * marked with its `area`. Stable, and pure (the reels keep their own
 * ranking in lib/reels/events.ts).
 */
export function bendFirst<T extends { town: string }>(
  events: readonly T[],
): (T & { area: "bend" | "nearby" | "farther" })[] {
  return events
    .map((e, i) => ({ e, i, ring: townRing(e.town) }))
    .sort((a, b) => a.ring - b.ring || a.i - b.i)
    .map(({ e }) => ({ ...e, area: townArea(e.town) }));
}
