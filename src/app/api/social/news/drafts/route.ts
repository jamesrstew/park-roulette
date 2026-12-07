import { json, nope, readJson } from "@/lib/news/http";
import { handleNewsDraft } from "@/lib/social/bend-news-store";
import { socialOk } from "@/lib/social/settings";

/** Fetching every source, then rendering the carousel. */
export const maxDuration = 300;

/**
 * The news routine hands in Monday's Bend family news (bearer
 * SOCIAL_TOKEN). Checked like /check, then drawn, stored in Blob by hash
 * and queued (replacing a queued one for the same Monday). 409 when the
 * switch is off or the slot has closed; 422 when a check fails.
 */
export async function POST(req: Request) {
  if (!socialOk(req)) return nope();
  const r = await handleNewsDraft(await readJson(req), new Date(), {
    store: true,
  });
  return json(r.body, r.status);
}
