import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Proof that the Sunday routine was served the graded photo it says it
 * looked at (/api/social/photo-graded): an HMAC of the photo's URL and the
 * source file's sha256, with the time, under the routine's own token. A
 * clear only draws (method "graded") with a receipt for those exact bytes
 * from the last day, so a look at the plain file, a graded link that
 * didn't load, or a file swapped between the two downloads never counts.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

function mac(src: string, sha256: string, at: number): string | null {
  const token = process.env.SOCIAL_TOKEN;
  if (!token) return null;
  // A key of its own, derived from the token (never the bearer itself).
  const key = createHmac("sha256", token).update("graded-receipt").digest();
  return createHmac("sha256", key)
    .update(`graded\n${src}\n${sha256}\n${at}`)
    .digest("hex");
}

export function gradedReceipt(
  src: string,
  sha256: string,
  now = Date.now(),
): string | null {
  const m = mac(src, sha256, now);
  return m ? `${now}.${m}` : null;
}

export function receiptHolds(
  receipt: string | undefined,
  src: string,
  sha256: string,
  now = Date.now(),
): boolean {
  const hit = receipt?.match(/^(\d{13})\.([0-9a-f]{64})$/);
  if (!hit) return false;
  const at = Number(hit[1]);
  if (!(at <= now && now - at <= DAY_MS)) return false;
  const want = mac(src, sha256, at);
  if (!want) return false;
  return timingSafeEqual(Buffer.from(hit[2], "hex"), Buffer.from(want, "hex"));
}
