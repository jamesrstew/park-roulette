import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { EventRow } from "@/lib/events/model";
import { draftList, listPicks, type ListMeasure } from "../list";
import { parseSpec, type ReelSpec } from "../spec";

/**
 * For tests: the production events for December 4 to 6, 2026 (the first
 * list reel's week) and the list reel the drafter makes from them, with a
 * measure like Chrome's that week (list.test.ts has the same).
 */

export const WEEKEND = { from: "2026-12-04", to: "2026-12-06" };
/** Thursday, December 3, 2026, 5:37 am in Bend (the weekly run). */
export const THU_MORNING = new Date("2026-12-03T13:37:00Z");

export function fixtureRows(): EventRow[] {
  return (
    JSON.parse(
      readFileSync(join(__dirname, "list-2026-12-04-rows.json"), "utf8"),
    ) as Record<string, unknown>[]
  ).map((r) => ({
    id: Number(r.id),
    slug: String(r.slug),
    kind: r.kind as EventRow["kind"],
    data: r.data as EventRow["data"],
    status: r.status as EventRow["status"],
    confirm: r.confirm as EventRow["confirm"],
    lastSeenAt: r.last_seen_at ? new Date(String(r.last_seen_at)) : null,
    factsChangedAt: new Date(String(r.facts_changed_at)),
    stateChangedAt: null,
  }));
}

export const PARK_NAMES: ReadonlyMap<string, string> = new Map(
  (
    JSON.parse(
      readFileSync(join(__dirname, "../../../../data/parks.json"), "utf8"),
    ) as { slug: string; name: string }[]
  ).map((p) => [p.slug, p.name]),
);

const chromeLike: ListMeasure = {
  nameLines: (n) => Math.ceil(n.length / 20),
  metaFits: (m) => m.split("\n").every((l) => l.length <= 30),
  teaserFits: (t) => t.length <= 40,
  eventHeight: (nl, ml) => 68 * nl + 52 * ml,
  chip: 110,
  gap: 28,
};

/** The week's list reel spec, as the drafter makes it from those rows. */
export function fixtureSpec(rows = fixtureRows()): ReelSpec {
  const r = draftList({
    id: "2026-11-30-list",
    weekend: WEEKEND,
    events: listPicks(rows, {
      now: THU_MORNING,
      weekend: WEEKEND,
      parkNames: PARK_NAMES,
    }).events,
    measure: chromeLike,
  });
  if (!r) throw new Error("no draft");
  const p = parseSpec(r.spec);
  if (!p.ok) throw new Error(p.problems.join("; "));
  return p.spec;
}
