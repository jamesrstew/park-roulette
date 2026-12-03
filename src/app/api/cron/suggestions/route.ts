import { syncSuggestionDms } from "@/lib/news/suggestions";
import { bearerOk } from "@/lib/news/tokens";

/**
 * Daily (vercel.json, 3:05 am Pacific in winter, before Thursday's 4:30
 * am plan): read the posts James shared with @park_roulette by Instagram
 * DM into news_ig_suggestions (lib/news/suggestions.ts). Meta takes 2 to
 * 13 seconds a message, far more than the plan can wait, so the reading
 * happens here, stored one message at a time, and each new
 * suggestion's account and media id are found; the plan reads what's
 * stored and only re-checks each post. Read only on Instagram. James
 * hears (at most daily, with the message ids) when nothing could be
 * read, when Meta newly refuses a message, when one it tried has waited
 * 3 days, or when every message (or more than 3) came back gone.
 */
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!bearerOk(req, process.env.CRON_SECRET))
    return new Response("Nope", { status: 401 });
  const r = await syncSuggestionDms({ now: new Date() });
  console.info(`[news] suggestion DMs ${JSON.stringify(r)}`);
  return Response.json(r, { status: r.status === "api_error" ? 500 : 200 });
}
