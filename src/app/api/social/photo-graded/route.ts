import { nope } from "@/lib/news/http";
import { CATALOG, socialPhoto } from "@/lib/news/catalog";
import { socialOk } from "@/lib/social/settings";
import { gradedReceipt } from "@/lib/social/graded-receipt";
import { gradedPreview } from "@/lib/social/render";

export const maxDuration = 120;

/**
 * A catalog park photo graded exactly as the slides grade it, for the
 * Sunday people check (social-week.md step 2): the grade lifts shade, so the
 * check looks at what Instagram will show. Only the routine (SOCIAL_TOKEN)
 * and only catalog photos as Instagram draws them (never any other URL).
 * The source file's sha256 is in the X-Source-Sha256 header, and
 * X-Graded-Receipt proves this graded copy was served (graded-receipt.ts):
 * the routine sends it back with its verdict, or a clear won't draw.
 */
export async function GET(req: Request) {
  if (!socialOk(req)) return nope();
  const src = new URL(req.url).searchParams.get("src") ?? "";
  const known = CATALOG.parks.some(
    (p) => p.photo && socialPhoto(p.photo).src === src,
  );
  if (!known) return new Response("not a catalog park photo", { status: 404 });
  const t = Date.now();
  const got = await gradedPreview(src);
  console.log(
    `[social] graded preview ${got ? "ok" : "failed"} in ${Date.now() - t} ms`,
  );
  if (!got) return new Response("the photo didn't load", { status: 502 });
  return new Response(new Uint8Array(got.jpeg), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store",
      "X-Source-Sha256": got.sha256,
      "X-Graded-Receipt": gradedReceipt(src, got.sha256) ?? "",
    },
  });
}
