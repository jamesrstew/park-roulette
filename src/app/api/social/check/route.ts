import { z } from "zod";
import { json, nope, readJson } from "@/lib/news/http";
import { socialOk } from "@/lib/social/settings";
import { parseWeekDraft } from "@/lib/social/model";
import { handleDrafts } from "@/lib/social/store";

export const maxDuration = 120;

/**
 * The routine's self-check: the same validator as /drafts, with the
 * resolved caption and slides in the answer, and nothing stored or
 * rendered. A retired Monday park post is refused on its own.
 */
export async function POST(req: Request) {
  if (!socialOk(req)) return nope();
  const parsed = parseWeekDraft(await readJson(req));
  if (!parsed.ok)
    return json({ ok: false, error: z.prettifyError(parsed.error) }, 400);
  const posts = [
    ...parsed.refused,
    ...(parsed.draft
      ? await handleDrafts(parsed.draft, new Date(), { store: false })
      : []),
  ];
  return json({ ok: posts.every((p) => p.ok), posts });
}
