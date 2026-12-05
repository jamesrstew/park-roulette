import { listLine } from "./list-format";
import { pairingLine } from "./pairing";
import { parseSpec, plainTitle, type ReelSpec, showOrder } from "./spec";

/**
 * The delivery package (scripts/reels/publish.mts): where a reel's files
 * go in the private Blob store, and the email that tells James it's
 * ready. Pure, so the dry run is tested.
 */

export type Feedback = Record<string, { ok: boolean; note: string }>;

/**
 * Does this reel take James's line-by-line verdicts? A list or pairing
 * reel has no written lines (every word is from data), so never.
 */
export const feedbackAllowed = (spec: Pick<ReelSpec, "kind">) =>
  spec.kind !== "list" && spec.kind !== "pairing";

/**
 * Blob pathnames. The file name is what James's phone saves it as; the
 * version keeps a re-render from ever being served from a cache, and the
 * tag (random per publish) means two publishes racing never share a file,
 * so the loser's cleanup can't delete the winner's.
 */
export function blobPaths(id: string, version: number, tag: string) {
  return {
    video: `reels/${id}/park-roulette-${id}-v${version}-${tag}.mp4`,
    cover: `reels/${id}/park-roulette-${id}-cover-v${version}-${tag}.png`,
  };
}

/** The Monday of the week a date falls in (YYYY-MM-DD, UTC). */
export function mondayOf(d: Date): string {
  const x = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
}

export const reelUrl = (site: string, id: string) =>
  `${site}/admin/reels/${id}`;

export function reelEmail(o: {
  spec: ReelSpec;
  site: string;
  updated: boolean;
  /** Lines James flagged that this version rewrote. */
  rewrote?: number[];
}) {
  const title = plainTitle(o.spec.title).replace(/\n/g, " ");
  const url = reelUrl(o.site, o.spec.id);
  const subject = o.updated
    ? `Updated reel: ${title}`
    : `Your reel is ready: ${title}`;
  const list = o.spec.kind === "list";
  const lines = showOrder(o.spec).map((i) => {
    // A list reel's lines are its events, from data (as in its caption).
    if (list) return listLine(i);
    if (o.spec.kind === "pairing") return pairingLine(i);
    const who = o.spec.kind === "countdown" ? `#${i.n}` : `${i.when ?? ""}`;
    const say = (i.sayKid ? `Kid: ${i.sayKid} / Me: ${i.say}` : i.say).replace(
      /\n/g,
      " ",
    );
    return `${who} ${i.name}: ${say}`;
  });
  const text = [
    o.updated
      ? o.rewrote?.length
        ? `I fixed the lines you flagged (${o.rewrote.map((n) => `#${n}`).join(", ")}) and re-rendered it.`
        : "Here's a new version."
      : "This week's reel is ready.",
    "",
    list
      ? "Every word in it is from the events data. Watch it, then save the video and post:"
      : "Check each line (tap Fix it on anything that isn't true for us), then save the video and post:",
    url,
    "",
    ...lines,
    "",
    `Song: ${o.spec.songMood}`,
    "",
    "(Park Roulette reels)",
  ].join("\n");
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const html = text
    .split("\n\n")
    .map(
      (p) =>
        `<p>${esc(p)
          .replace(esc(url), `<a href="${esc(url)}">Open this week's reel</a>`)
          .replace(/\n/g, "<br/>")}</p>`,
    )
    .join("");
  return { subject, text, html };
}

/**
 * James's verdicts that still apply after a re-render: a line that didn't
 * change keeps its check or note; a rewritten line starts fresh.
 */
export function carryFeedback(
  old: ReelSpec | null,
  next: ReelSpec,
  feedback: Feedback,
): Feedback {
  if (!old) return {};
  const out: Feedback = {};
  for (const item of next.items) {
    const before = old.items.find((i) => i.n === item.n);
    const f = feedback[String(item.n)];
    if (
      f &&
      before &&
      before.name === item.name &&
      before.say === item.say &&
      before.sayKid === item.sayKid
    )
      out[String(item.n)] = f;
  }
  return out;
}

/** What's stored for a reel, as a re-publish sees it. */
export type Stored = {
  version: number;
  status: "draft" | "ready" | "posted";
  feedback: Feedback;
  spec: unknown;
};

export class RepublishError extends Error {}

/**
 * Whether a new version may replace the stored one, and what carries
 * over: James's verdicts on unchanged lines, and which flagged lines it
 * rewrote. Refuses a posted reel (unless forcePosted) and a flagged line
 * that hasn't changed (unless keepFlagged). Run before uploading and
 * again inside the upsert's transaction, on the locked row.
 */
export function planRepublish(
  before: Stored | null,
  spec: ReelSpec,
  o: { keepFlagged?: boolean; forcePosted?: boolean } = {},
): { version: number; feedback: Feedback; rewrote: number[] } {
  if (!before) return { version: 1, feedback: {}, rewrote: [] };
  if (before.status === "posted" && !o.forcePosted)
    throw new RepublishError(
      `${spec.id} is already posted. Make a new reel, or pass --force-posted to replace it anyway`,
    );
  const old = parseSpec(before.spec);
  const feedback = carryFeedback(
    old.ok ? old.spec : null,
    spec,
    before.feedback,
  );
  const still = Object.entries(feedback).filter(([, f]) => !f.ok);
  if (still.length && !o.keepFlagged)
    throw new RepublishError(
      `James flagged ${still.map(([n, f]) => `#${n} ("${f.note}")`).join(", ")} and it hasn't changed: rewrite it first, or pass --keep-flagged`,
    );
  const rewrote = Object.entries(before.feedback)
    .filter(([n, f]) => !f.ok && !(n in feedback))
    .map(([n]) => Number(n))
    .sort((a, b) => a - b);
  return { version: before.version + 1, feedback, rewrote };
}

/** Flagged lines, for the rewrite (pnpm reel:revise). Never a data reel's. */
export function flagged(spec: ReelSpec, feedback: Feedback) {
  if (!feedbackAllowed(spec)) return [];
  return showOrder(spec)
    .filter((i) => feedback[String(i.n)]?.ok === false)
    .map((i) => ({
      n: i.n,
      name: i.name,
      say: i.say,
      sayKid: i.sayKid,
      note: feedback[String(i.n)]!.note,
      facts: i.facts ?? [],
    }));
}
