import "server-only";
import parksJson from "../../data/parks.json";
import { alertLater } from "@/lib/alerts";
import { CATALOG } from "@/lib/news/catalog";
import { pacific } from "@/lib/news/time";
import { currentProfiles } from "@/lib/park-profiles-check";
import { seasonDigest } from "@/lib/season-pool";
import { getSeasonDrawsOn } from "@/lib/social/settings";

/**
 * Season draws' dry run (step 1b): while they're off, once a week (the
 * daily cleanup cron, on Mondays) tell James what turning them on would
 * change for the coming weekend. Pure math over our own data: no Places,
 * no posts touched. Nothing to say, or draws already on: no email.
 */
export async function seasonDigestWeekly(now: Date): Promise<void> {
  const today = pacific(now);
  if (today.weekday !== 1) return;
  if (await getSeasonDrawsOn()) return;
  const lines = seasonDigest(
    parksJson as unknown as Parameters<typeof seasonDigest>[0],
    await currentProfiles(now),
    CATALOG,
    today.date,
  );
  if (!lines.length) return;
  alertLater({
    key: "season:digest",
    subject: "With season draws on, these would change",
    text: [
      `For the weekend after ${today.date}, season draws would change:`,
      ...lines.map((l) => `- ${l}`),
      "",
      "Turn them on (or leave them off) under Instagram in /admin.",
    ].join("\n"),
    everyMinutes: 6 * 24 * 60,
  });
}
