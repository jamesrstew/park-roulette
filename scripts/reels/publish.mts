/**
 * Publishes a rendered reel to James (docs/reels.md, "Making and handing
 * off"):
 *
 *   pnpm reel:publish <outdir> <spec.json> [--dry-run]
 *
 * Uploads reel.mp4 and cover.png to the private Blob store under
 * reels/<id>/ (BLOB_READ_WRITE_TOKEN), upserts the reels row
 * (DATABASE_URL), deletes the files a re-publish replaced, and emails
 * James the /admin/reels/<id> link through Resend (RESEND_API_KEY, from
 * the alerts sender to ALERT_EMAIL, like the Monday growth digest). A
 * re-publish to the same id bumps the version and says "Updated".
 *
 * --keep-flagged re-publishes even when a line James flagged is unchanged
 * (otherwise it stops). --dry-run uploads, deletes and emails nothing: it prints the email. It
 * writes the row only to a local database (so /admin/reels can be looked
 * at in pnpm dev), never to production. The spec must be the one that was
 * rendered (render.json carries its hash) with a clean zone check.
 *
 * Production: pnpm reel:publish with the production env (vercel env pull
 * --environment=production <file>, then --env-file=<file>); never print it.
 */
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { del, put } from "@vercel/blob";
import { isIconName } from "../../src/components/icons/index";
import { isLocalDb } from "../../src/lib/local-db";
import { sendOne } from "../../src/lib/news/resend";
import { publishReel, type RenderSummary } from "../../src/lib/reels/publish";
import { SITE_URL } from "../../src/lib/site";

/** The alerts sender and inbox (lib/alerts.ts), without its Next imports. */
const FROM = "Park Roulette <alerts@parkroulette.quest>";
const TO = process.env.ALERT_EMAIL || "hello@parkroulette.quest";

function fail(msg: string): never {
  console.error(`\nreel:publish: ${msg}`);
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const [outArg, specArg] = args.filter((a) => !a.startsWith("--"));
  if (!outArg || !specArg)
    fail("usage: pnpm reel:publish <outdir> <spec.json> [--dry-run]");
  const outDir = resolve(outArg);
  const spec: unknown = JSON.parse(await readFile(specArg, "utf8"));

  const url = process.env.DATABASE_URL ?? "";
  const local = !!url && isLocalDb(url);
  if (!url && !dryRun) fail("DATABASE_URL isn't set");
  if (!dryRun && !process.env.BLOB_READ_WRITE_TOKEN)
    fail("BLOB_READ_WRITE_TOKEN isn't set");
  if (!dryRun && !process.env.RESEND_API_KEY)
    fail("RESEND_API_KEY isn't set (James would never hear about it)");
  const store = url ? await import("../../src/lib/reels/store") : null;

  const result = await publishReel(
    {
      spec,
      outDir,
      site: SITE_URL,
      dryRun,
      writeDb: local,
      isIcon: isIconName,
      keepFlagged: args.includes("--keep-flagged"),
    },
    {
      readFile: (p) => readFile(p),
      readSummary: async (dir) => {
        try {
          return JSON.parse(
            await readFile(join(dir, "render.json"), "utf8"),
          ) as RenderSummary;
        } catch {
          return null;
        }
      },
      state: async (id) => (store ? store.reelState(id) : null),
      upload: async (pathname, body, contentType) => {
        await put(pathname, Buffer.from(body), {
          access: "private",
          contentType,
          addRandomSuffix: false,
          allowOverwrite: true,
        });
      },
      remove: async (paths) => {
        // Pathnames in our private store; a failure leaves an orphan, not a break.
        await del(paths).catch((e) =>
          console.error(`couldn't delete old files: ${(e as Error).message}`),
        );
      },
      upsert: async (o) => {
        if (!store) throw new Error("no database");
        return store.upsertReel(o);
      },
      send: async (email) => {
        const r = await sendOne({
          from: FROM,
          to: [TO],
          subject: email.subject,
          text: email.text,
          html: email.html,
        });
        if (!r.ok) console.error(`Resend said ${r.status} (${r.error})`);
        return r.ok;
      },
      log: (line) => console.log(line),
    },
  );

  console.log(
    `\n${result.updated ? "Updated" : "Published"} ${result.id} v${result.version}` +
      `${result.wroteDb ? "" : " (row not written)"}` +
      `${dryRun ? " [dry run]" : result.emailed ? `, emailed ${TO}` : ", EMAIL FAILED"}` +
      `\n  ${SITE_URL}/admin/reels/${result.id}`,
  );
  if (!dryRun && !result.emailed) process.exit(1);
  process.exit(0);
}

await main().catch((e: Error) => fail(e.message));
