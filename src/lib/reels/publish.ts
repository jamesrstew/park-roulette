import { createHash } from "node:crypto";
import {
  blobPaths,
  carryFeedback,
  type Feedback,
  mondayOf,
  reelEmail,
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

export type RenderSummary = { id: string; specHash?: string; zones: unknown };

export type PublishDeps = {
  readFile: (path: string) => Promise<Uint8Array>;
  readSummary: (outDir: string) => Promise<RenderSummary | null>;
  state: (
    id: string,
  ) => Promise<{ version: number; feedback: Feedback; spec: unknown } | null>;
  upload: (
    pathname: string,
    body: Uint8Array,
    contentType: string,
  ) => Promise<void>;
  remove: (pathnames: string[]) => Promise<void>;
  upsert: (o: {
    spec: ReelSpec;
    week: string;
    videoPath: string;
    coverPath: string;
    version: number;
    feedback: Feedback;
  }) => Promise<{ replaced: string[] }>;
  send: (email: {
    subject: string;
    text: string;
    html: string;
  }) => Promise<boolean>;
  log: (line: string) => void;
};

export type PublishResult = {
  id: string;
  version: number;
  updated: boolean;
  paths: { video: string; cover: string };
  replaced: string[];
  wroteDb: boolean;
  emailed: boolean;
  email: { subject: string; text: string; html: string };
};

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
    now?: Date;
  },
  d: PublishDeps,
): Promise<PublishResult> {
  const parsed = parseSpec(o.spec);
  if (!parsed.ok)
    throw new Error(`Not a reel spec: ${parsed.problems.join("; ")}`);
  const spec = parsed.spec;
  const problems = renderProblems(spec, o.isIcon);
  if (problems.length)
    throw new Error(`The spec isn't finished: ${problems.join("; ")}`);

  const summary = await d.readSummary(o.outDir);
  if (!summary || summary.id !== spec.id)
    throw new Error(
      `No render of ${spec.id} in ${o.outDir} (run pnpm reel:render first)`,
    );
  if (summary.zones !== "clean")
    throw new Error(
      "That render has ink under Instagram's overlays; fix and re-render",
    );
  if (summary.specHash !== specHash(spec))
    throw new Error(
      "The spec changed since it was rendered (a line was edited?): re-render it first, so the video says what the page says",
    );

  const before = await d.state(spec.id);
  const oldSpec = before ? parseSpec(before.spec) : null;
  const updated = !!before;
  const version = (before?.version ?? 0) + 1;
  const paths = blobPaths(spec.id, version);
  const feedback = carryFeedback(
    oldSpec?.ok ? oldSpec.spec : null,
    spec,
    before?.feedback ?? {},
  );
  // A line James flagged goes out again only rewritten (or on purpose).
  const stillFlagged = Object.entries(feedback).filter(([, f]) => !f.ok);
  if (stillFlagged.length && !o.keepFlagged)
    throw new Error(
      `James flagged ${stillFlagged.map(([n, f]) => `#${n} ("${f.note}")`).join(", ")} and it hasn't changed: rewrite it first (pnpm reel:revise ${spec.id}), or pass --keep-flagged`,
    );
  const rewrote = Object.entries(before?.feedback ?? {})
    .filter(([n, f]) => !f.ok && !(n in feedback))
    .map(([n]) => Number(n));
  const email = reelEmail({ spec, site: o.site, updated, rewrote });

  const [video, cover] = await Promise.all([
    d.readFile(`${o.outDir}/reel.mp4`),
    d.readFile(`${o.outDir}/cover.png`),
  ]);
  if (!o.dryRun) {
    await d.upload(paths.video, video, "video/mp4");
    await d.upload(paths.cover, cover, "image/png");
  } else
    d.log(
      `(dry run) would upload ${paths.video} (${video.length} bytes) and ${paths.cover}`,
    );

  let replaced: string[] = [];
  const writeDb = !o.dryRun || o.writeDb;
  if (writeDb) {
    ({ replaced } = await d.upsert({
      spec,
      week: spec.week ?? mondayOf(o.now ?? new Date()),
      videoPath: paths.video,
      coverPath: paths.cover,
      version,
      feedback,
    }));
  } else d.log("(dry run) not writing the row (not a local database)");

  if (replaced.length) {
    if (!o.dryRun) await d.remove(replaced);
    else d.log(`(dry run) would delete ${replaced.join(", ")}`);
  }

  let emailed = false;
  if (o.dryRun)
    d.log(
      `(dry run) the email, not sent:\nSubject: ${email.subject}\n\n${email.text}`,
    );
  else emailed = await d.send(email);

  return {
    id: spec.id,
    version,
    updated,
    paths,
    replaced,
    wroteDb: writeDb,
    emailed,
    email,
  };
}
