import { previewKeyOk } from "@/lib/social/key";
import type { PostSpec } from "@/lib/social/model";
import { loadSlidePhoto, slidePng } from "@/lib/social/render";
import { postById } from "@/lib/social/store";

/**
 * A slide as next/og draws it (/social/<id>/<n>.png?k=...), for the dry-run
 * email and the routine's own look. Keyed (lib/social/key.ts); Meta never
 * uses this route, it gets the stored JPEGs from /social/m/.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string; slide: string }> },
) {
  const { id, slide } = await params;
  const m = /^(\d{1,3})\.png$/.exec(slide);
  const postId = /^\d{1,9}$/.test(id) ? Number(id) : NaN;
  const notFound = () => new Response("Not found", { status: 404 });
  if (!m || !Number.isFinite(postId)) return notFound();
  if (!previewKeyOk(postId, new URL(req.url).searchParams.get("k")))
    return notFound();
  const post = await postById(postId);
  const spec = post?.spec as PostSpec | undefined;
  const i = Number(m[1]) - 1;
  // A reel's spec has no slides (its video is on Instagram, not here).
  if (
    !spec ||
    post?.kind === "reel" ||
    !Array.isArray(spec.slides) ||
    i < 0 ||
    i >= spec.slides.length
  )
    return notFound();
  const s = spec.slides[i];
  // TODO: this private preview draws the slide's photo without asking the
  // people check again (keyed link only, never Instagram-facing); check
  // verdictsOf here too if previews are ever shared wider.
  const photo = await loadSlidePhoto(
    spec.slides,
    i,
    "feed",
    "photo" in s ? s.photo : null,
  );
  const png = await slidePng(spec.slides, i, photo);
  return new Response(new Uint8Array(png), {
    headers: {
      "content-type": "image/png",
      "cache-control": "private, max-age=300",
      "x-robots-tag": "noindex",
    },
  });
}
