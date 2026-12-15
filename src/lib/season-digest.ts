import "server-only";
import parksJson from "../../data/parks.json";
import { type AlertOutcome, sendAlert } from "@/lib/alerts";
import { CATALOG } from "@/lib/news/catalog";
import { addDays, pacific } from "@/lib/news/time";
import { currentProfiles } from "@/lib/park-profiles-check";
import { seasonDigest } from "@/lib/season-pool";
import {
  getSeasonDigestUntil,
  seasonDrawsState,
  setSeasonDigestUntil,
} from "@/lib/social/settings";

/** Weekly previews after the switch last moved: the first, then two more. */
export const DIGEST_WEEKS = 3;

export type DigestOutcome =
  | "not monday"
  | "draws on"
  | "unknown"
  | "ended"
  | "nothing to say"
  | AlertOutcome;

/**
 * Season draws' dry run (step 1b): while they're off, on Mondays (the
 * daily cleanup cron), tell James what turning them on would change for
 * the coming weekend. Three weeks of previews after the switch last
 * moved, the third marked the last; then quiet until it's touched again.
 * Pure math over our own data: no Places, no posts touched.
 */
export async function seasonDigestWeekly(now: Date): Promise<DigestOutcome> {
  const today = pacific(now);
  if (today.weekday !== 1) return "not monday";
  const state = await seasonDrawsState();
  if (state === "on") return "draws on";
  if (state === "unknown") return "unknown";
  const until = await getSeasonDigestUntil();
  if (until && today.date > until) return "ended";
  const lines = seasonDigest(
    parksJson as unknown as Parameters<typeof seasonDigest>[0],
    await currentProfiles(now),
    CATALOG,
    today.date,
  );
  if (!lines.length) return "nothing to say";
  const last = until ?? addDays(today.date, 7 * (DIGEST_WEEKS - 1));
  const sent = await sendAlert({
    key: `season:digest:${today.date}`,
    ...digestEmail(lines, today.date, last),
    everyMinutes: 6 * 24 * 60,
  });
  // The three weeks start with the first preview James actually gets.
  if (!until && sent === "sent") await setSeasonDigestUntil(last);
  return sent;
}

/** The preview's words; the one whose next Monday is past `last` says so. */
export function digestEmail(
  lines: readonly string[],
  today: string,
  last: string,
): { subject: string; text: string } {
  const final = addDays(today, 7) > last;
  return {
    subject: `${final ? "Last preview: w" : "W"}ith season draws on, these would change`,
    text: [
      `For the weekend after ${today}, "Only sell what's in season" would change:`,
      ...lines.map((l) => `- ${l}`),
      "",
      final
        ? "This is the last preview. It starts again if the switch is touched in /admin (All channels)."
        : "Turn it on (or leave it off) under All channels in /admin.",
    ].join("\n"),
  };
}
