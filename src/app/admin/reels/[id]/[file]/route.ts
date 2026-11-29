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

const FILES = {
  video: { column: "videoPath", local: "reel.mp4", type: "video/mp4" },
  cover: { column: "coverPath", local: "cover.png", type: "image/png" },
} as const;

const noStore = { "cache-control": "private, no-store" };

/**
 * pnpm dev only: the local render (.reels/<id>/), so a dry-run publish can
 * be looked at. Used when it's there, or always with REELS_LOCAL=1.
 */
async function localFile(id: string, name: string) {
  if (process.env.NODE_ENV !== "development") return undefined;
  const body = await readFile(join(process.cwd(), ".reels", id, name)).catch(
    () => null,
  );
  if (body) return body;
  return process.env.REELS_LOCAL === "1" ? null : undefined;
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; file: string }> },
) {
  const missing = () =>
    new Response("Not found", { status: 404, headers: noStore });
  try {
    const { id, file } = await params;
    if (!Object.hasOwn(FILES, file) || !/^[a-z0-9-]{3,61}$/.test(id))
      return missing();
    const me = await getMe();
    if (!me?.isAdmin || !me.trusted) return missing();
    const row = await getReel(id);
    if (!row) return missing();
    const f = FILES[file as keyof typeof FILES];

    const local = await localFile(id, f.local);
    if (local === null) return missing();
    if (local)
      return new Response(new Uint8Array(local), {
        headers: { "content-type": f.type, ...noStore },
      });

    return new Response(null, {
      status: 302,
      headers: {
        location: await privateLink(row[f.column]),
        "cache-control": "private, max-age=600",
        "referrer-policy": "no-referrer",
      },
    });
  } catch (e) {
    console.error("[reels] file failed", (e as Error)?.name);
    return new Response("Try again", { status: 503, headers: noStore });
  }
}
