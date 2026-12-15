import { pacific } from "./news/time";
import { monthOf } from "./season";

/**
 * This month in Pacific time, for the seasonal labels on fact surfaces.
 * Local dev can pin it for screenshots with SEASON_MONTH=7 (never on
 * Vercel, where it's always the real month).
 */
export function seasonMonth(now: Date = new Date()): number {
  const pin = Number(process.env.SEASON_MONTH);
  if (!process.env.VERCEL && Number.isInteger(pin) && pin >= 1 && pin <= 12)
    return pin;
  return monthOf(pacific(now).date);
}
