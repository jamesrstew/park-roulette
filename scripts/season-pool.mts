/**
 * The pairing pool by month, season draws off vs on: how many park
 * anchors each pairing town has (postableParks), plus its indoor anchors
 * (which never change by season). Places come from Google at make time,
 * so they aren't counted here; every theme searches the same anchors.
 *
 *   pnpm exec tsx scripts/season-pool.mts
 */
import parksJson from "../data/parks.json" with { type: "json" };
import { CATALOG } from "../src/lib/news/catalog";
import { PROFILES } from "../src/lib/park-profiles";
import { seasonPool } from "../src/lib/season-pool";

const rows = seasonPool(
  parksJson as unknown as Parameters<typeof seasonPool>[0],
  PROFILES,
  CATALOG,
);
const towns = [...new Set(rows.flatMap((r) => Object.keys(r.off)))];
console.log(
  `| Month | ${towns.map((t) => `${t} off/on`).join(" | ")} | Parks off/on | Indoor |`,
);
console.log(`|---|${towns.map(() => "---").join("|")}|---|---|`);
for (const r of rows)
  console.log(
    `| ${r.month} | ${towns.map((t) => `${r.off[t] ?? 0}/${r.on[t] ?? 0}`).join(" | ")} | ${r.totalOff}/${r.totalOn} | ${r.indoor} |`,
  );
