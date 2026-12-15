import { del, list } from "@vercel/blob";
import { inArray } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { db } from "@/db";
import { media } from "@/db/schema";
import { alertLater } from "@/lib/alerts";
import { pruneIssues } from "@/lib/inbox/store";
import { newsDailyChecks } from "@/lib/news/sender";
import { seasonDigestWeekly } from "@/lib/season-digest";
import { seasonPhrasesWeekly } from "@/lib/season-phrases-store";
import { sweep } from "@/lib/sms";

/**
 * Daily (vercel.json): delete sign-in rate-limit rows older than two days
 * (they hold phone numbers and IPs), and photo files nobody saved. A photo uploads the
 * moment it's picked, so a closed tab or a removed thumbnail leaves a file
 * with no review. Anything over a day old with no `media` row goes.
 * Also Bend Playground Passport's part: alert if Thursday's sender never
 * ran, and delete old send logs, webhook ids and confirmation records.
 * And the newsletter inbox's: stored issues over 120 days old go.
 * Mondays, season draws' weekly dry-run digest (lib/season-digest.ts), and
 * the season phrase check's week (lib/season-phrases-store.ts).
 */
const DAY = 24 * 60 * 60 * 1000;

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  return (
    !!secret &&
    got.length === want.length &&
    timingSafeEqual(Buffer.from(got), Buffer.from(want))
  );
}

export async function GET(req: Request) {
  if (!authorized(req)) return new Response("Nope", { status: 401 });
  try {
    return await cleanup();
  } catch (e) {
    console.error("[cleanup] failed", (e as Error)?.name);
    alertLater({
      key: "error:cron-cleanup",
      subject: "Daily cleanup job failed",
      text: "The daily cleanup (old sign-in records, unsaved photo uploads) failed. Check the Vercel logs for [cleanup]. Sign-in records older than 2 days may be lingering, which the Privacy Policy promises won't happen.",
      everyMinutes: 23 * 60,
    });
    return new Response("Failed", { status: 500 });
  }
}

async function cleanup() {
  await sweep();
  // Never let the newsletter's checks stop the privacy cleanup below.
  await newsDailyChecks().catch((e) =>
    console.error("[cleanup] news checks failed", (e as Error)?.name),
  );
  // Mondays, while season draws are off: what turning them on would change.
  await seasonDigestWeekly(new Date()).catch((e) =>
    console.error("[cleanup] season digest failed", (e as Error)?.name),
  );
  // Mondays: what the season phrase check flagged in writer drafts.
  await seasonPhrasesWeekly(new Date()).catch((e) =>
    console.error("[cleanup] season phrases failed", (e as Error)?.name),
  );
  // Newsletter issues are kept 120 days (lib/inbox/store.ts).
  const pruned = await pruneIssues().catch((e) => {
    console.error("[cleanup] issue prune failed", (e as Error)?.name);
    return 0;
  });
  if (pruned) console.info(`[cleanup] pruned ${pruned} newsletter issue(s)`);
  let cursor: string | undefined;
  let checked = 0;
  let deleted = 0;
  const cutoff = Date.now() - DAY;
  do {
    const page = await list({ prefix: "reviews/", cursor, limit: 1000 });
    cursor = page.hasMore ? page.cursor : undefined;
    const old = page.blobs.filter((b) => b.uploadedAt.getTime() < cutoff);
    checked += page.blobs.length;
    if (!old.length) continue;
    const kept = await db
      .select({ url: media.url })
      .from(media)
      .where(
        inArray(
          media.url,
          old.map((b) => b.url),
        ),
      );
    const keep = new Set(kept.map((k) => k.url));
    const orphans = old.filter((b) => !keep.has(b.url)).map((b) => b.url);
    if (orphans.length) {
      await del(orphans);
      deleted += orphans.length;
    }
  } while (cursor);
  console.info(`[cleanup] checked ${checked} files, deleted ${deleted}`);
  return Response.json({ checked, deleted });
}
