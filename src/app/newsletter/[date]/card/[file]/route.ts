import { storedCard } from "@/lib/news/preview-store";
import { isIsoDate } from "@/lib/news/time";

/**
 * The Friday Weekend Pick's picture (its MMS), /newsletter/{date}/card/
 * {key}.jpg: the card the sender drew and stored before the text went
 * (lib/news/preview-store.ts storeCard). The key is a hash of what's on
 * the card, so the bytes at an address never change: cached for good.
 * Anything else is a 404 (Twilio then re-sends the words as plain SMS);
 * a Blob error is a 503, never cached.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ date: string; file: string }> },
) {
  const { date, file } = await params;
  const key = /^([0-9a-f]{12})\.jpg$/.exec(file)?.[1];
  let jpeg: Buffer | null = null;
  if (isIsoDate(date) && key)
    try {
      jpeg = await storedCard(date, key);
    } catch (e) {
      // A Blob hiccup isn't a missing card: don't let anything cache it.
      console.error("[card] Blob read failed", e);
      return new Response("Try again", {
        status: 503,
        headers: { "cache-control": "no-store" },
      });
    }
  if (!jpeg)
    return new Response("Not found", {
      status: 404,
      headers: { "cache-control": "public, max-age=60" },
    });
  const forever = "public, max-age=31536000, immutable";
  return new Response(new Uint8Array(jpeg), {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": forever,
      "cdn-cache-control": forever,
    },
  });
}
