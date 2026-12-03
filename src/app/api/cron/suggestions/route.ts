import { syncSuggestionDms } from "@/lib/news/suggestions";
import { bearerOk } from "@/lib/news/tokens";

/**
 * Daily (vercel.json, 3:05 am Pacific in winter, before Thursday's 4:30
 * am plan): read the posts James shared with @park_roulette by Instagram
 * DM into news_ig_suggestions (lib/news/suggestions.ts). The only reader
 * of the inbox: Meta takes 2 to 13 seconds a message, far more than the
 * plan can wait, so the reading happens here, stored one message at a
 * time, and each new suggestion's account and media id are found; the
 * plan reads only what's stored. A message Meta won't give us is never
 * marked read: it's tried again tomorrow. Read only on Instagram. James
 * hears (at most every 23 hours, with the message ids and Meta's words)
 * when listing the inbox fails, when a message has been unreadable for
 * 3 days, or when every message a run tried errored.
 */
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!bearerOk(req, process.env.CRON_SECRET))
    return new Response("Nope", { status: 401 });
  const r = await syncSuggestionDms({ now: new Date() });
  console.info(`[news] suggestion DMs ${JSON.stringify(r)}`);
  return Response.json(r, { status: r.status === "api_error" ? 500 : 200 });
}
