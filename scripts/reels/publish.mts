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
 *
 * The weekly list reel posts itself (docs/reels.md, "Posting"):
 *
 *   publish.mts --auto .reels/<id> scripts/reels/specs/<id>.json [--at now]
 *       uploads as above, saves the reels row (auto, never emailed) and
 *       queues its Instagram post (social_posts, kind reel) for Thursday
 *       7:45 pm Pacific, or replaces this week's while it's still queued.
 *       --at now: at the next cron run instead, and it may replace one
 *       that never went out (skipped, failed, a dry run, staged).
 *   publish.mts --auto --skip "<reason>" [--week <Monday>]
 *       no reel this week (a thin week): a skipped reel post says so.
 *   publish.mts --auto --at now [--week <Monday>]
 *       the runbook: this week's reel post that never went out goes again
 *       at the next cron run, as it is.
 *
 * The pairing reel (kind pairing) is queued for its Wednesday, 7:45 pm
 * Pacific, in its park pairings carousel's place, and only while that
 * carousel is still queued with the same pairs (the server checks again
 * before it goes; if the reel can't, the carousel goes).
 *
 * The week is the coming weekend's (as check-week.mts has it), or --week.
 * Exit 5: the week's post has moved on (claimed by the server, or out),
 * so nothing was handed in.
 */
import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { del, put } from "@vercel/blob";
import { isIconName } from "../../src/components/icons/index";
import { isLocalDb } from "../../src/lib/local-db";
import { reelSlot } from "../../src/lib/reels/autopost";
import { comingWeekend, weekOfWeekend } from "../../src/lib/reels/events";
import { listSeconds } from "../../src/lib/reels/list-format";
import { carouselMismatch } from "../../src/lib/reels/pairing";
import { reelSeconds } from "../../src/lib/reels/timeline";
import type { PostSpec } from "../../src/lib/social/model";
import { isMonday } from "../../src/lib/reels/spec";
import { LATE_LIMIT_MIN } from "../../src/lib/social/model";
import { sendOne } from "../../src/lib/news/resend";
import {
  publishGuard,
  publishReel,
  type RenderSummary,
  specHash,
} from "../../src/lib/reels/publish";
import { SITE_URL } from "../../src/lib/site";
import { mustBeInside, RENDERS, SPECS } from "./paths";

/** The alerts sender and inbox (lib/alerts.ts), without its Next imports. */
const FROM = "Park Roulette <alerts@parkroulette.quest>";
const TO = process.env.ALERT_EMAIL || "hello@parkroulette.quest";

/** Saved, but James's email didn't go (run.sh retries it). */
const EMAIL_FAILED = 4;

function fail(msg: string, code = 1): never {
  console.error(`\nreel:publish: ${msg}`);
  process.exit(code);
}

/**
 * Exit 5: this week's reel post has moved on (the server claimed it, or
 * it's out): nothing to hand in, and nothing wrong (run.sh says so and
 * stops cleanly).
 */
const POST_MOVED_ON = 5;
const moved = (e: unknown) =>
  (e as Error)?.name === "ReelPostError" ? POST_MOVED_ON : 1;

/** --skip, --at, --week and --kind take a value (the next argument). */
const VALUED = new Set(["--skip", "--at", "--week", "--kind"]);

function valueOf(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (v === undefined || v.startsWith("--")) fail(`${flag} needs a value`);
  return v;
}

/** --auto with no render: a thin week's skip, or the runbook's resend. */
async function autoWithoutRender(args: string[]) {
  const skip = valueOf(args, "--skip");
  const at = valueOf(args, "--at");
  const kind = valueOf(args, "--kind") ?? "list";
  if (kind !== "list" && kind !== "pairing")
    fail('--kind is "list" or "pairing"');
  // A pairing reel is never skipped or sent again by hand: when it can't
  // go, its carousel goes in its place.
  if (kind === "pairing")
    fail(
      "a pairing reel isn't skipped or sent again: when it can't go, its carousel goes in its place",
    );
  const week =
    valueOf(args, "--week") ?? weekOfWeekend(comingWeekend(new Date()).from);
  if (!isMonday(week)) fail("--week is a Monday, YYYY-MM-DD");
  if (!process.env.DATABASE_URL) fail("DATABASE_URL isn't set");
  if (args.includes("--dry-run"))
    fail("--dry-run is for a render (these only write the database)");
  const store = await import("../../src/lib/reels/store");
  try {
    if (skip !== undefined) {
      const id = await store.skipReelWeek(week, skip);
      console.log(
        `Skipped the reel for the week of ${week} (post ${id}): ${skip}`,
      );
    } else if (at === "now") {
      const id = await store.rescheduleReel(week, new Date(), kind);
      console.log(
        `Post ${id} (the week of ${week}'s reel) goes at the next cron run. Its events are checked again first.`,
      );
    } else fail('--auto with no render needs --skip "<reason>" or --at now');
  } catch (e) {
    fail((e as Error).message, moved(e));
  }
  process.exit(0);
}

async function main() {
  const args = process.argv.slice(2);
  // Exactly these flags, in exactly this spelling (prod.sh refuses James's
  // two say-so flags in any spelling in a shared-env run).
  const FLAGS = new Set([
    "--dry-run",
    "--keep-flagged",
    "--force-posted",
    "--auto",
    ...VALUED,
  ]);
  const values = new Set(
    args.flatMap((a, i) => (VALUED.has(a) ? [i + 1] : [])),
  );
  const odd = args.filter(
    (a, i) => a.startsWith("-") && !FLAGS.has(a) && !values.has(i),
  );
  if (odd.length) fail(`unknown flag ${odd.join(", ")}`);
  const dryRun = args.includes("--dry-run");
  const auto = args.includes("--auto");
  const at = valueOf(args, "--at");
  if (at !== undefined && at !== "now") fail('--at takes "now"');
  if (
    !auto &&
    (at !== undefined ||
      args.includes("--skip") ||
      args.includes("--week") ||
      args.includes("--kind"))
  )
    fail("--skip, --at, --week and --kind go with --auto");
  if (
    auto &&
    (args.includes("--keep-flagged") || args.includes("--force-posted"))
  )
    fail("--keep-flagged and --force-posted are for reels James posts");
  const [outArg, specArg] = args.filter(
    (a, i) => !a.startsWith("--") && !values.has(i),
  );
  if (auto && args.includes("--skip") && outArg)
    fail("--skip records a week with no reel: give it no render");
  if (auto && !outArg) return autoWithoutRender(args);
  if (auto && (args.includes("--week") || args.includes("--kind")))
    fail(
      "--week and --kind go with --skip or --at now alone (a render's week and kind are its spec's)",
    );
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
    auto,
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
      auto,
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
        if (!auto) return store.upsertReel(o);
        // The reel's Instagram post, queued for its day (or now).
        const kind = o.spec.kind === "pairing" ? "pairing" : "list";
        const slot = reelSlot(o.week, kind);
        const publishAt = at === "now" ? new Date() : undefined;
        if (
          !publishAt &&
          Date.now() > slot.publishAt.getTime() + LATE_LIMIT_MIN * 60_000
        )
          throw new Error(
            `the week of ${o.week}'s reel was due ${slot.publishAt.toISOString()}: too late (--at now sends it at the next cron run)`,
          );
        // A pairing reel goes only in its carousel's place: still queued,
        // with the same pairs (the server asks again before it goes).
        if (kind === "pairing") {
          const carousel = await store.pairingCarousel(o.week);
          const why = !carousel
            ? "there's no park pairings carousel this week"
            : carousel.id !== o.spec.pairing?.source.postId
              ? "the carousel was made again since this reel was drafted"
              : carousel.status !== "queued"
                ? `the carousel is ${carousel.status}`
                : carouselMismatch(o.spec, carousel.spec as PostSpec);
          if (why)
            throw new Error(
              `the pairing reel can't go in its carousel's place: ${why}. Draft it again.`,
            );
        }
        return store.upsertAutoReel({
          ...o,
          specHash: specHash(o.spec),
          seconds:
            kind === "pairing"
              ? reelSeconds(o.spec)
              : listSeconds((o.spec.pages ?? []).map((p) => p.items.length)),
          publishAt,
        });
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
  if (auto) {
    console.log(
      `\n${result.updated ? "Updated" : "Published"} ${result.id} v${result.version}` +
        `${result.wroteDb ? "" : " (row not written)"}${dryRun ? " [dry run]" : ""}` +
        (result.postId != null
          ? `\n  Instagram post ${result.postId}: ${at === "now" ? "at the next cron run" : `${(spec as { kind?: string })?.kind === "pairing" ? "Wednesday" : "Thursday"} 7:45 pm Pacific`}`
          : "") +
        `\n  ${SITE_URL}/admin/reels/${result.id}`,
    );
    process.exit(0);
  }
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

await main().catch((e: Error) => fail(e.message, moved(e)));
