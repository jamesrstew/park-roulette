import { createHash, randomBytes } from "node:crypto";
import { isLocalDb } from "@/lib/local-db";
import {
  blobPaths,
  mondayOf,
  planRepublish,
  reelEmail,
  type Stored,
} from "./package";
import { parseSpec, renderProblems, type ReelSpec } from "./spec";

/**
 * Publishing a rendered reel (scripts/reels/publish.mts): upload the video
 * and cover to the private Blob store under reels/<id>/, upsert the row,
 * delete the files a re-render replaced, and email James the link. The
 * outside world comes in as `deps`, so the dry run is tested: a dry run
 * uploads, deletes and emails nothing (it prints the email), and writes
 * the row only when asked (the script asks only for a local database).
 */

/** The spec as rendered: render.json carries this, publish checks it. */
export const specHash = (spec: ReelSpec) =>
  createHash("sha256").update(JSON.stringify(spec)).digest("hex").slice(0, 16);

export const fileHash = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

/** render.json, written last by a render that finished clean. */
export type RenderSummary = {
  id: string;
  specHash?: string;
  zones: unknown;
  /** sha256 of reel.mp4 and cover.png as encoded. */
  files?: { "reel.mp4"?: string; "cover.png"?: string };
  /** "list" or "pairing" from the B-roll renderer (scripts/reels/render-list.ts). */
  kind?: string;
};

/**
 * Why a render can't go out (null when it can): it must be this spec's,
 * finished, clean, and (given the files) these exact bytes. publishReel
 * and the scheduled run's polish check (scripts/reels/check-render.mts).
 */
export function renderProblem(
  spec: ReelSpec,
  summary: RenderSummary | null,
  outDir: string,
  files?: { video: Uint8Array; cover: Uint8Array },
): string | null {
  if (!summary || summary.id !== spec.id)
    return `No finished render of ${spec.id} in ${outDir} (run pnpm reel:render first)`;
  // A list or pairing reel goes out over B-roll from its own renderer,
  // whose summary says so; any other render of it is an old one.
  if (
    (spec.kind === "list" || spec.kind === "pairing") &&
    summary.kind !== spec.kind
  )
    return `That render isn't a ${spec.kind} render (B-roll and all): re-render it`;
  if (summary.zones !== "clean")
    return "That render has ink under Instagram's overlays; fix and re-render";
  if (summary.specHash !== specHash(spec))
    return "The spec changed since it was rendered (a line was edited?): re-render it first, so the video says what the page says";
  if (
    files &&
    (summary.files?.["reel.mp4"] !== fileHash(files.video) ||
      summary.files?.["cover.png"] !== fileHash(files.cover))
  )
    return "reel.mp4 or cover.png isn't the file that render made (a render stopped partway, or a file was swapped): re-render it";
  return null;
}

/** One email per reel version, however often it's retried (Resend). */
export const reelEmailKey = (id: string, version: number) =>
  `reel-${id}-v${version}`;

export type UpsertInput = {
  spec: ReelSpec;
  week: string;
  videoPath: string;
  coverPath: string;
  /** The version this publish read (null: new). The upsert aborts if it moved. */
  expectedVersion: number | null;
  keepFlagged: boolean;
  forcePosted: boolean;
};

export type PublishDeps = {
  readFile: (path: string) => Promise<Uint8Array>;
  readSummary: (outDir: string) => Promise<RenderSummary | null>;
  state: (id: string) => Promise<Stored | null>;
  upload: (
    pathname: string,
    body: Uint8Array,
    contentType: string,
  ) => Promise<void>;
  remove: (pathnames: string[]) => Promise<void>;
  upsert: (o: UpsertInput) => Promise<{
    replaced: string[];
    version: number;
    rewrote: number[];
    /** An automatic reel's Instagram post (social_posts). */
    postId?: number;
  }>;
  /** The key makes a retry of the same version's email a no-op at Resend. */
  send: (
    email: {
      subject: string;
      text: string;
      html: string;
    },
    idempotencyKey: string,
  ) => Promise<boolean>;
  log: (line: string) => void;
  /** A weekend or list spec against the stored events (empty: it matches). */
  eventProblems?: (spec: ReelSpec) => Promise<string[]>;
};

export type PublishResult = {
  id: string;
  version: number;
  updated: boolean;
  paths: { video: string; cover: string };
  replaced: string[];
  wroteDb: boolean;
  emailed: boolean;
  /** An automatic reel's Instagram post (null: none written). */
  postId: number | null;
  email: { subject: string; text: string; html: string };
};

/**
 * Why the script must not run as asked, or null. A real publish needs the
 * production database (never a local one: James would get a link to a
 * reel that isn't there), the Blob store and Resend.
 */
export function publishGuard(o: {
  dryRun: boolean;
  databaseUrl: string | undefined;
  blobToken: string | undefined;
  resendKey: string | undefined;
  /** An automatic reel emails no one, so it needs no Resend key. */
  auto?: boolean;
}): string | null {
  if (o.dryRun) return null;
  if (!o.databaseUrl) return "DATABASE_URL isn't set";
  if (isLocalDb(o.databaseUrl))
    return "DATABASE_URL is a local database: a real publish goes to production (or use --dry-run)";
  if (!o.blobToken) return "BLOB_READ_WRITE_TOKEN isn't set";
  if (!o.resendKey && !o.auto)
    return "RESEND_API_KEY isn't set (James would never hear about it)";
  return null;
}

export async function publishReel(
  o: {
    spec: unknown;
    outDir: string;
    site: string;
    dryRun: boolean;
    /** Write the row even in a dry run (a local database only). */
    writeDb: boolean;
    isIcon: (name: string) => boolean;
    /** Re-publish even with a flagged line unchanged. */
    keepFlagged?: boolean;
    /** Replace a reel that's already posted. */
    forcePosted?: boolean;
    /**
     * The weekly list reel or the pairing reel, posted by the social publisher with no one in
     * the loop (`reel:publish --auto`): no email, and `upsert` writes its
     * Instagram post too.
     */
    auto?: boolean;
    now?: Date;
    /** This publish's random path tag (tests pass their own). */
    tag?: string;
  },
  d: PublishDeps,
): Promise<PublishResult> {
  // The spec, checked before anything leaves this machine (the week too).
  const parsed = parseSpec(o.spec);
  if (!parsed.ok)
    throw new Error(`Not a reel spec: ${parsed.problems.join("; ")}`);
  const spec = parsed.spec;
  const problems = renderProblems(spec, o.isIcon);
  if (problems.length)
    throw new Error(`The spec isn't finished: ${problems.join("; ")}`);
  // A weekend or list reel's chips must be what the stored events say, today
  // (lib/reels/events.ts weekendDataProblems): a real publish never goes
  // without that check.
  if (spec.kind === "weekend" || spec.kind === "list") {
    if (!d.eventProblems) {
      if (!o.dryRun)
        throw new Error(
          "A weekend or list reel is checked against the stored events before it goes: run it with the production database",
        );
      d.log("(dry run: the events weren't checked against the database)");
    } else {
      const bad = await d.eventProblems(spec);
      if (bad.length)
        throw new Error(
          `The ${spec.kind} reel doesn't match the events data: ${bad.join("; ")}. Draft it again (--source events --force); never retype a time or place`,
        );
    }
  }
  const week = spec.week ?? mondayOf(o.now ?? new Date());

  // The render: this spec, clean, finished, and these exact bytes.
  const summary = await d.readSummary(o.outDir);
  const early = renderProblem(spec, summary, o.outDir);
  if (early) throw new Error(early);
  const [video, cover] = await Promise.all([
    d.readFile(`${o.outDir}/reel.mp4`),
    d.readFile(`${o.outDir}/cover.png`),
  ]);
  const late = renderProblem(spec, summary, o.outDir, { video, cover });
  if (late) throw new Error(late);

  // What's there now: the upsert checks it again, under a lock.
  const before = await d.state(spec.id);
  const opts = { keepFlagged: !!o.keepFlagged, forcePosted: !!o.forcePosted };
  const plan = planRepublish(before, spec, opts);
  const paths = blobPaths(
    spec.id,
    plan.version,
    o.tag ?? randomBytes(4).toString("hex"),
  );

  if (!o.dryRun) {
    await d.upload(paths.video, video, "video/mp4");
    await d.upload(paths.cover, cover, "image/png");
  } else
    d.log(
      `(dry run) would upload ${paths.video} (${video.length} bytes) and ${paths.cover}`,
    );

  if (o.auto && spec.kind !== "list" && spec.kind !== "pairing")
    throw new Error("Only a list or pairing reel posts by itself (--auto)");
  let replaced: string[] = [];
  let postId: number | null = null;
  // What the locked upsert decided wins over the early check.
  let rewrote = plan.rewrote;
  const writeDb = !o.dryRun || o.writeDb;
  if (writeDb) {
    try {
      const got = await d.upsert({
        spec,
        week,
        videoPath: paths.video,
        coverPath: paths.cover,
        expectedVersion: before?.version ?? null,
        ...opts,
      });
      ({ replaced, rewrote } = got);
      postId = got.postId ?? null;
    } catch (e) {
      // Nothing points at the new files: take them back out.
      if (!o.dryRun) await d.remove([paths.video, paths.cover]);
      throw e;
    }
  } else d.log("(dry run) not writing the row (not a local database)");

  if (replaced.length) {
    if (!o.dryRun) await d.remove(replaced);
    else d.log(`(dry run) would delete ${replaced.join(", ")}`);
  }

  const email = reelEmail({ spec, site: o.site, updated: !!before, rewrote });
  let emailed = false;
  if (o.auto) d.log("(automatic: posts by itself; no email)");
  else if (o.dryRun)
    d.log(
      `(dry run) the email, not sent:\nSubject: ${email.subject}\n\n${email.text}`,
    );
  else emailed = await d.send(email, reelEmailKey(spec.id, plan.version));

  return {
    id: spec.id,
    version: plan.version,
    updated: !!before,
    paths,
    replaced,
    wroteDb: writeDb,
    emailed,
    postId,
    email,
  };
}
