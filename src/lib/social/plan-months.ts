import { monthOf, RESTROOMS } from "@/lib/season";
import { slotFor } from "./model";

/**
 * The months a week's Instagram plan writes for: each post's own slot,
 * never the Monday's. Pure.
 *
 * `unpack` is every slot the Unpack may take (Wednesday, unless it's a
 * pairings week, and the holiday Sunday before the Monday when a break
 * offers it); its parks and venues must hold in all of them. `posts` adds
 * Saturday's at home, for rules every caption follows (restrooms).
 */
export function planMonths(
  weekOf: string,
  o: { mashupWeek: boolean; sundayOk: boolean },
): { unpack: number[]; posts: number[] } {
  const wed = slotFor("unpack", weekOf).date;
  const days = [
    ...(o.mashupWeek ? [] : [wed]),
    ...(o.sundayOk ? [slotFor("unpack", weekOf, true).date] : []),
  ];
  const unpack = [...new Set((days.length ? days : [wed]).map(monthOf))];
  const sat = slotFor("at_home", weekOf).date;
  return { unpack, posts: [...new Set([...unpack, monthOf(sat)])] };
}

/** A venue open in every one of these months. */
export const venueHolds = (
  v: { months: readonly number[] },
  months: readonly number[],
) => months.every((m) => v.months.includes(m));

/** The plan's restroom rule: none while any post's month is a closed one. */
export const restroomRule = (months: readonly number[]) =>
  months.some((m) => !RESTROOMS.has(m))
    ? "No restroom claims (November to March)."
    : "Restroom claims only when the park's features list restrooms.";
