/**
 * Bend first (James, December 2026): the newsletter's readers are mostly
 * in Bend, so the Wheel Pick and the weekend's events come from Bend
 * first, then the towns next door, then the far ones. Rings by drive from
 * downtown Bend (44.0582, -121.3153), from the towns in data/parks.json
 * and the events:
 *
 *   0  Bend (and anything that says Bend: "NW Bend", "Bend, OR")
 *   1  about 15 to 25 minutes: Tumalo (and Tumalo State Park), Deschutes
 *      River Woods, Sunriver, Redmond, Eagle Crest, Sisters, Three
 *      Rivers, Black Butte (Ranch)
 *   2  about 25 to 40 minutes: Terrebonne, La Pine, Prineville,
 *      Crooked River Ranch, Powell Butte, Mt. Bachelor
 *   3  everything else (Madras, Culver, Metolius, Warm Springs, Camp
 *      Sherman, and any town we don't know yet, logged once)
 */
export const TOWN_RINGS: readonly (readonly string[])[] = [
  ["bend"],
  [
    "tumalo",
    "deschutes river woods",
    "sunriver",
    "redmond",
    "eagle crest",
    "sisters",
    "three rivers",
    "black butte",
  ],
  [
    "terrebonne",
    "la pine",
    "prineville",
    "crooked river ranch",
    "powell butte",
    "mount bachelor",
  ],
];

/**
 * "NW Bend, OR 97703" -> "nw bend"; "Mt. Bachelor" -> "mount bachelor";
 * "La Pine (south of Bend)" -> "la pine". Only a trailing state is cut
 * (", OR", " OR 97701"), never an "or" inside a name.
 */
function normalTown(town: string): string {
  return town
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/(,\s*|\s+)(or|oregon)(\s+\d{5}(-\d{4})?)?\s*$/, "")
    .replace(/,.*$/, "")
    .replace(/\bmt\.?\s/g, "mount ")
    .replace(/[^a-z ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const hasWords = (text: string, words: string) =>
  ` ${text} `.includes(` ${words} `);

/** Places named for somewhere else that are in Bend. */
const IN_BEND = ["mount bachelor village"];

/**
 * Bend itself: "bend", or Bend after a part-of-town word ("NW Bend",
 * "Downtown Bend", "Old Mill Bend"), never Bend somewhere later in the
 * name ("La Pine, south of Bend").
 */
const BEND_ITSELF =
  /^(?:(?:nw|ne|sw|se|n|s|e|w|north|south|east|west|northwest|northeast|southwest|southeast|downtown|old mill|central|westside|eastside)\s)?bend$/;

/** Towns we've already logged as unknown (once per server). */
const unknownLogged = new Set<string>();

/**
 * The ring a town is in (0 is Bend). Bend is Bend itself (BEND_ITSELF)
 * or a Bend place (IN_BEND); the other rings match whole words, so
 * "Sunriver Resort" and "Tumalo State Park" count. An unknown town is
 * the farthest, and is logged once so it can be added.
 */
export function townRing(town: string): number {
  const t = normalTown(town);
  if (BEND_ITSELF.test(t) || IN_BEND.includes(t)) return 0;
  const i = TOWN_RINGS.findIndex(
    (r, ring) => ring > 0 && r.some((x) => hasWords(t, x)),
  );
  if (i >= 0) return i;
  if (t && !unknownLogged.has(t)) {
    unknownLogged.add(t);
    console.info(
      `[news] town not in a ring yet: "${town}" (lib/news/rings.ts)`,
    );
  }
  return TOWN_RINGS.length;
}

/** The writer's word for a ring: "bend", "nearby" or "farther". */
export function townArea(town: string): "bend" | "nearby" | "farther" {
  const r = townRing(town);
  return r === 0 ? "bend" : r === 1 ? "nearby" : "farther";
}

/**
 * Events in the order the writer should consider them: this weekend's
 * first, then Bend, the towns next door and the far ones, then soonest
 * (the order they came in) within each, each marked with its `area`.
 * Pure (the reels keep their own ranking in lib/reels/events.ts).
 */
export function bendFirst<T extends { town: string; weekend?: boolean }>(
  events: readonly T[],
): (T & { area: "bend" | "nearby" | "farther" })[] {
  return events
    .map((e, i) => ({ e, i, ring: townRing(e.town) }))
    .sort(
      (a, b) =>
        Number(!a.e.weekend) - Number(!b.e.weekend) ||
        a.ring - b.ring ||
        a.i - b.i,
    )
    .map(({ e }) => ({ ...e, area: townArea(e.town) }));
}
