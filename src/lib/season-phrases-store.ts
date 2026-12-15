import "server-only";
import { and, desc, eq, gte, lt, lte, sql } from "drizzle-orm";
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

/**
 * Keep a draft's findings for the Monday email, once per draft (surface
 * and day) and phrase: a check records it, and a hand-in still carrying
 * it marks it handed in. Never throws: a failed write never blocks a
 * check or a hand-in.
 */
export async function recordPhraseFindings(
  surface: string,
  day: string,
  findings: readonly Pick<PhraseFinding, "phrase" | "message">[] | undefined,
  { handedIn }: { handedIn: boolean },
): Promise<void> {
  if (!findings?.length) return;
  try {
    await db
      .insert(seasonPhraseFindings)
      .values(
        findings.map((f) => ({
          surface,
          day,
          phrase: f.phrase.toLowerCase(),
          message: f.message,
          handedIn,
        })),
      )
      .onConflictDoUpdate({
        target: [
          seasonPhraseFindings.surface,
          seasonPhraseFindings.day,
          seasonPhraseFindings.phrase,
        ],
        set: {
          message: sql`excluded.message`,
          handedIn: sql`${seasonPhraseFindings.handedIn} or excluded.handed_in`,
        },
      });
  } catch (e) {
    console.error("[season-phrases] record failed", (e as Error)?.name);
  }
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
  // Handed-in ones first: those are what refusing would have stopped.
  rows.sort((a, b) => Number(b.handedIn) - Number(a.handedIn));
  const shown = rows.slice(0, PHRASE_EMAIL_MAX);
  const kept = rows.filter((r) => r.handedIn).length;
  const refusing = await getSeasonPhrasesRefuse();
  return sendAlert({
    key: `season:phrases:${today.date}`,
    subject: `Season check: ${rows.length} flagged, ${kept} still in a hand-in`,
    text: [
      `Flagged at a check this week: ${rows.length}. Still in the draft that was handed in: ${kept}.`,
      refusing
        ? "The season check refused these:"
        : "Refusing would have stopped the handed-in ones (it only warns for now):",
      ...shown.map(
        (r) =>
          `- ${r.handedIn ? "[handed in] " : ""}${r.surface} for ${r.day}: ${r.message}`,
      ),
      ...(rows.length > shown.length
        ? [`- and ${rows.length - shown.length} more`]
        : []),
      "",
      refusing
        ? "It refuses now (news_settings.season_phrases_refuse)."
        : "After two clean weeks it can start refusing: see lib/season-phrases.ts.",
    ].join("\n"),
    everyMinutes: 6 * 24 * 60,
    // Once a week (its key), never held back by the hourly budget.
    priority: true,
  });
}

/** An issue report's season findings, as recordPhraseFindings takes them. */
export function seasonFindings(report: {
  warnings: readonly { rule: string; path: string; message: string }[];
  errors: readonly { rule: string; path: string; message: string }[];
}): { phrase: string; message: string }[] {
  return [...report.warnings, ...report.errors]
    .filter((f) => f.rule === "season")
    .map((f) => ({
      // The message quotes the phrase first ('wheel_pick: "splash pad" ...').
      phrase: /"([^"]+)"/.exec(f.message)?.[1] ?? f.path,
      message: f.message,
    }));
}
