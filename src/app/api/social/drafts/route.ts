import { z } from "zod";
import { json, nope, readJson } from "@/lib/news/http";
import { socialOk } from "@/lib/social/settings";
import { parseWeekDraft } from "@/lib/social/model";
import { handleDrafts } from "@/lib/social/store";

/** Rendering a carousel takes a while. */
export const maxDuration = 300;

/**
 * The Sunday routine hands in Wednesday's and Saturday's carousels
 * (bearer SOCIAL_TOKEN). Each post is validated on its own; a good
 * one is rendered, stored in Blob by hash and queued (replacing a queued
 * post in the same slot). The answer lists each post with its report and,
 * when stored, keyed preview links. 422 when any post failed (a retired
 * Monday park post is refused on its own; the rest still go in).
 */
export async function POST(req: Request) {
  if (!socialOk(req)) return nope();
  const parsed = parseWeekDraft(await readJson(req));
  if (!parsed.ok)
    return json({ stored: false, error: z.prettifyError(parsed.error) }, 400);
  const posts = [
    ...parsed.refused,
    ...(parsed.draft
      ? await handleDrafts(parsed.draft, new Date(), { store: true })
      : []),
  ];
  const ok = posts.every((p) => p.stored);
  return json({ ok, posts }, ok ? 200 : 422);
}
