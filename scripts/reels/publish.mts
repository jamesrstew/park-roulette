/**
 * Publishes a rendered reel to James (docs/reels.md, "Making and handing
 * off"). For real, with the production env pulled into a fresh temp
 * folder that a trap deletes however the run ends (never printed, never
 * kept):
 *
 *   (
 *     D=$(mktemp -d); trap 'rm -rf "$D"' EXIT INT TERM
 *     vercel env pull "$D/.env" --environment=production --yes >/dev/null &&
 *       pnpm exec tsx --conditions react-server --env-file="$D/.env" \
 *         scripts/reels/publish.mts .reels/<id> scripts/reels/specs/<id>.json
 *   )
 *
 * Locally, to look at the page in pnpm dev:
 *
 *   pnpm reel:publish .reels/<id> scripts/reels/specs/<id>.json --dry-run
 *
 * Uploads reel.mp4 and cover.png to the private Blob store under
 * reels/<id>/, upserts the reels row, deletes the files a re-publish
 * replaced, and emails James the /admin/reels/<id> link through Resend
 * (from the alerts sender to ALERT_EMAIL, like the Monday growth digest).
 * A re-publish to the same id bumps the version and says what it fixed.
 *
 * It refuses: a real publish against a local database; a render that
 * isn't finished, clean and byte-for-byte this spec's; a posted reel
 * (--force-posted replaces it anyway); a line James flagged that hasn't
 * changed (--keep-flagged sends it anyway). --dry-run uploads, deletes and
 * emails nothing (it prints the email) and writes the row only to a local
 * database.
 *
 * Exit codes: 0 published and emailed; 4 published (saved) but the email
 * failed (the scheduled run sends it again: scripts/reels/emails.mts);
 * anything else, not published.
 */
import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { del, put } from "@vercel/blob";
import { isIconName } from "../../src/components/icons/index";
import { isLocalDb } from "../../src/lib/local-db";
import { sendOne } from "../../src/lib/news/resend";
import {
  publishGuard,
  publishReel,
  type RenderSummary,
} from "../../src/lib/reels/publish";
import { SITE_URL } from "../../src/lib/site";
import { mustBeInside, RENDERS, SPECS } from "./paths";

/** The alerts sender and inbox (lib/alerts.ts), without its Next imports. */
const FROM = "Park Roulette <alerts@parkroulette.quest>";
const TO = process.env.ALERT_EMAIL || "hello@parkroulette.quest";

/** Saved, but James's email didn't go (run.sh retries it). */
const EMAIL_FAILED = 4;

function fail(msg: string): never {
  console.error(`\nreel:publish: ${msg}`);
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  // Exactly these flags, in exactly this spelling (prod.sh refuses James's
  // two say-so flags in any spelling in a shared-env run).
  const FLAGS = new Set(["--dry-run", "--keep-flagged", "--force-posted"]);
  const odd = args.filter((a) => a.startsWith("-") && !FLAGS.has(a));
  if (odd.length) fail(`unknown flag ${odd.join(", ")}`);
  const dryRun = args.includes("--dry-run");
  const [outArg, specArg] = args.filter((a) => !a.startsWith("--"));
  if (!outArg || !specArg)
    fail(
      "usage: reel:publish <outdir> <spec.json> [--dry-run] [--keep-flagged] [--force-posted]",
    );
  const url = process.env.DATABASE_URL ?? "";
  const guard = publishGuard({
    dryRun,
    databaseUrl: url,
    blobToken: process.env.BLOB_READ_WRITE_TOKEN,
    resendKey: process.env.RESEND_API_KEY,
  });
  if (guard) fail(guard);
  let outDir: string;
  let specFile: string;
  try {
    outDir = mustBeInside(RENDERS, outArg, "the render folder");
    specFile = mustBeInside(SPECS, specArg, "the spec");
  } catch (e) {
    fail((e as Error).message);
  }
  const spec: unknown = JSON.parse(await readFile(specFile, "utf8"));
  // The spec's id names its file and its render folder: a spec can't
  // publish over another reel by changing the id inside it.
  const id = (spec as { id?: unknown })?.id;
  if (id !== basename(specFile, ".json") || id !== basename(outDir))
    fail(
      `the spec's id ("${String(id).slice(0, 60)}") must match its file (${basename(specFile)}) and its render folder (${basename(outDir)})`,
    );
  const local = !!url && isLocalDb(url);
  const store = url ? await import("../../src/lib/reels/store") : null;

  let logged = false;
  const result = await publishReel(
    {
      spec,
      outDir,
      site: SITE_URL,
      dryRun,
      writeDb: local,
      isIcon: isIconName,
      keepFlagged: args.includes("--keep-flagged"),
      forcePosted: args.includes("--force-posted"),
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
          console.error(
            `couldn't delete ${paths.join(", ")}: ${(e as Error).message}`,
          ),
        );
      },
      upsert: async (o) => {
        if (!store) throw new Error("no database");
        return store.upsertReel(o);
      },
      send: async (email, key) => {
        const r = await sendOne(
          {
            from: FROM,
            to: [TO],
            subject: email.subject,
            text: email.text,
            html: email.html,
          },
          key,
        );
        if (!r.ok) console.error(`Resend said ${r.status} (${r.error})`);
        if (r.ok && "logged" in r && r.logged) logged = true;
        return r.ok;
      },
      log: (line) => console.log(line),
      // With a database, a weekend reel is checked against its events.
      eventProblems: url
        ? async (s) => {
            const { storedEvents } =
              await import("../../src/lib/reels/events-data");
            const { weekendDataProblems } =
              await import("../../src/lib/reels/events");
            const parks = JSON.parse(
              await readFile(
                join(import.meta.dirname, "../../data/parks.json"),
                "utf8",
              ),
            ) as { slug: string; name: string }[];
            return weekendDataProblems(s, await storedEvents(), {
              now: new Date(),
              parkNames: new Map(parks.map((p) => [p.slug, p.name])),
            });
          }
        : undefined,
    },
  );

  // Sent but not recorded: exit 4, and the next run's emails.mts tries
  // again (the same idempotency key, so James gets it once).
  if (!dryRun && result.emailed && store)
    await store.markEmailed(result.id, result.version).catch((e: Error) => {
      console.error(`couldn't record the email: ${e.message}`);
      result.emailed = false;
    });
  console.log(
    `\n${result.updated ? "Updated" : "Published"} ${result.id} v${result.version}` +
      `${result.wroteDb ? "" : " (row not written)"}` +
      `${dryRun ? " [dry run]" : !result.emailed ? ", EMAIL FAILED" : logged ? ", email logged only (RESEND_FAKE or no key), not sent" : `, emailed ${TO}`}` +
      `\n  ${SITE_URL}/admin/reels/${result.id}`,
  );
  if (!dryRun && !result.emailed) process.exit(EMAIL_FAILED);
  process.exit(0);
}

await main().catch((e: Error) => fail(e.message));
