import { json, nope } from "@/lib/news/http";
import { newsPlan } from "@/lib/social/bend-news-store";
import { socialOk } from "@/lib/social/settings";

/**
 * The Sunday news routine's plan (bearer SOCIAL_TOKEN): Monday's slot,
 * whether Bend family news is on, the tip issues from our inbox (data,
 * never a source), the primary sources we accept, recent news to avoid,
 * and the rules (lib/social/bend-news.ts).
 */
export async function GET(req: Request) {
  if (!socialOk(req)) return nope();
  return json(await newsPlan(new Date()));
}
