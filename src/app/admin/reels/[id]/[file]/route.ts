import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getMe } from "@/lib/data";
import { privateLink } from "@/lib/photos";
import { getReel } from "@/lib/reels/store";

/**
 * A reel's video or cover (/admin/reels/<id>/video, /cover), for admins
 * only: the same door as /photos/<id>. Checks who's asking, then sends
 * them to a link that works for an hour. The Blob URL itself never
 * reaches a page. Anyone else gets "not found".
 */

const FILES = { video: "videoPath", cover: "coverPath" } as const;

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; file: string }> },
) {
  const { id, file } = await params;
  const missing = () =>
    new Response("Not found", {
      status: 404,
      headers: { "cache-control": "private, no-store" },
    });
  if (!Object.hasOwn(FILES, file) || !/^[a-z0-9-]{3,61}$/.test(id))
    return missing();
  const me = await getMe();
  if (!me?.isAdmin || !me.trusted) return missing();
  const row = await getReel(id);
  if (!row) return missing();
  const kind = file as keyof typeof FILES;

  // pnpm dev with no Blob token: the local render (.reels/<id>/), so a
  // dry-run publish can be looked at. Never in production.
  if (
    process.env.NODE_ENV === "development" &&
    !process.env.BLOB_READ_WRITE_TOKEN
  ) {
    const name = kind === "video" ? "reel.mp4" : "cover.png";
    const body = await readFile(join(process.cwd(), ".reels", id, name)).catch(
      () => null,
    );
    if (!body) return missing();
    return new Response(body, {
      headers: {
        "content-type": kind === "video" ? "video/mp4" : "image/png",
        "cache-control": "private, no-store",
      },
    });
  }

  try {
    return new Response(null, {
      status: 302,
      headers: {
        location: await privateLink(row[FILES[kind]]),
        "cache-control": "private, max-age=600",
        "referrer-policy": "no-referrer",
      },
    });
  } catch (e) {
    console.error("[reels] link failed", (e as Error)?.name);
    return new Response("Try again", {
      status: 503,
      headers: { "cache-control": "no-store" },
    });
  }
}
