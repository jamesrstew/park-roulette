import "server-only";
import { and, desc, eq, gte, lt, lte } from "drizzle-orm";
import { db } from "@/db";
import { newsSettings, seasonPhraseFindings } from "@/db/schema";
import { type AlertOutcome, sendAlert } from "@/lib/alerts";
import { pacific } from "@/lib/news/time";
import type { PhraseFinding } from "@/lib/season-phrases";

/**
 * Does the season phrase check refuse (news_settings.season_phrases_refuse)?
 * Off, unreadable or no settings row: warn-only. A plain read, no insert.
 */
export async function getSeasonPhrasesRefuse(): Promise<boolean> {
  try {
    const [s] = await db
      .select({ on: newsSettings.seasonPhrasesRefuse })
      .from(newsSettings)
      .where(eq(newsSettings.id, 1));
    return s?.on === true;
  } catch {
    return false;
  }
}

/** Keep a draft's findings for the Monday email (never blocks a hand-in). */
export async function recordPhraseFindings(
  surface: string,
  day: string,
  findings: readonly Pick<PhraseFinding, "phrase" | "message">[] | undefined,
): Promise<void> {
  if (!findings?.length) return;
  await db
    .insert(seasonPhraseFindings)
    .values(
      findings.map((f) => ({
        surface,
        day,
        phrase: f.phrase.toLowerCase(),
        message: f.message,
      })),
    )
    .onConflictDoNothing()
    .catch((e) =>
      console.error("[season-phrases] record failed", (e as Error)?.name),
    );
}

/** Lines in one Monday email, at most (the rest are counted). */
export const PHRASE_EMAIL_MAX = 12;
/** Findings are kept this long, then pruned. */
const KEEP_DAYS = 60;

/**
 * Mondays (the daily cleanup cron): what the season phrase check flagged
 * in the last 7 days, the list it would have refused. Its own short email,
 * apart from the season draws preview: that one stops three weeks after
 * the switch moves, and this one must run through the two warn-only
 * weeks whatever the switch says. No findings: no email.
 */
export async function seasonPhrasesWeekly(
  now: Date,
): Promise<"not monday" | "nothing found" | AlertOutcome> {
  const today = pacific(now);
  if (today.weekday !== 1) return "not monday";
  const since = new Date(now.getTime() - 7 * 86_400_000);
  await db
    .delete(seasonPhraseFindings)
    .where(
      lt(
        seasonPhraseFindings.foundAt,
        new Date(now.getTime() - KEEP_DAYS * 86_400_000),
      ),
    );
  const rows = await db
    .select()
    .from(seasonPhraseFindings)
    .where(
      and(
        gte(seasonPhraseFindings.foundAt, since),
        lte(seasonPhraseFindings.foundAt, now),
      ),
    )
    .orderBy(desc(seasonPhraseFindings.foundAt));
  if (!rows.length) return "nothing found";
  const shown = rows.slice(0, PHRASE_EMAIL_MAX);
  const refusing = await getSeasonPhrasesRefuse();
  return sendAlert({
    key: `season:phrases:${today.date}`,
    subject: `Season check: ${rows.length} ${rows.length === 1 ? "phrase" : "phrases"} this week`,
    text: [
      refusing
        ? "The season check refused these drafts this week:"
        : "The season check would have refused these this week (it only warns for now):",
      ...shown.map((r) => `- ${r.surface} for ${r.day}: ${r.message}`),
      ...(rows.length > shown.length
        ? [`- and ${rows.length - shown.length} more`]
        : []),
      "",
      refusing
        ? "It refuses now (news_settings.season_phrases_refuse)."
        : "After two clean weeks it can start refusing: see lib/season-phrases.ts.",
    ].join("\n"),
    everyMinutes: 6 * 24 * 60,
  });
}
