import { json, nope, readJson } from "@/lib/news/http";
import { handleNewsDraft } from "@/lib/social/bend-news-store";
import { socialOk } from "@/lib/social/settings";

/** Every item's source page is fetched. */
export const maxDuration = 120;

/**
 * The news routine's self-check (bearer SOCIAL_TOKEN): the same checks as
 * /drafts, every source fetched, with the caption and slides in the
 * answer. Nothing is drawn or stored. Works while the switch is off.
 */
export async function POST(req: Request) {
  if (!socialOk(req)) return nope();
  const r = await handleNewsDraft(await readJson(req), new Date(), {
    store: false,
  });
  return json(r.body, r.status);
}
