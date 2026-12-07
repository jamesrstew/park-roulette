import "server-only";
import { createHash } from "node:crypto";
import { put } from "@vercel/blob";
import { ImageResponse } from "next/og";
import sharp, { type Sharp } from "sharp";
import { handFont } from "@/components/me/og-card";
import { type Box, photoFit } from "@/components/social/fit";
import {
  photoBox,
  Slide,
  type SlideFrame,
  type SlidePhoto,
  slideSize,
} from "@/components/social/Slides";
import { fetchImage } from "@/lib/news/fetcher";
import {
  mediaPath,
  type PhotoRef,
  type PostSpec,
  type SlideSpec,
} from "./model";

/**
 * Slides to files: next/og draws each slide (PNG), sharp turns it into a
 * JPEG (Instagram takes JPEG only), and the bytes go to our private Blob
 * store under their own sha256, written once. Meta fetches them from
 * /social/m/<sha>.jpg. Only server code that renders imports this module
 * (always lazily), so sharp and next/og stay out of page functions.
 */

export type MediaFile = {
  sha: string;
  ext: "jpg";
  role: "slide";
  width: number;
  height: number;
  alt: string;
};

/** Where photos may come from: BPRD's site and Wikimedia Commons. */
export const PHOTO_DOMAINS = [
  "bendparksandrec.org",
  "upload.wikimedia.org",
] as const;

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

type PhotoFetcher = (
  url: string,
) => Promise<{ bytes: Uint8Array; type: string } | null>;

const fetchPhoto: PhotoFetcher = (url) => fetchImage(url, PHOTO_DOMAINS, "*/*");

/**
 * The look every park photo gets on a slide ("pop+", James, 2026-12-07):
 * BPRD's photos are mostly overcast and flat, so stretch the tones, lift
 * local contrast, add color and a little warmth. Color and light only;
 * nothing in the picture changes. It runs after the hash check, on the cut
 * the slide draws, so the checked file itself is never altered.
 *
 * The color boost is vibrance (dull pixels gain the most, so lawns don't go
 * neon while faded equipment still pops), and the ends of the tone curve
 * roll off rather than clip: an overcast sky stays just under the paper's
 * white and dark pines keep their needles.
 *
 * sharp runs one pipeline's steps in its own fixed order, whatever order
 * they're called in (recomb, modulate, linear, normalise, then CLAHE), and
 * that is the look James approved. Black-and-white photos skip the warmth
 * and the color boost, so they don't turn sepia.
 */
export async function gradePhoto(
  img: Sharp,
  size: { width: number; height: number },
  gray = false,
): Promise<Buffer> {
  // The local-contrast window: wide and gentle, so no halos round trees.
  const win = Math.min(128, Math.floor(Math.min(size.width, size.height) / 3));
  // Standard 8-bit color first: the local-contrast step can't read 16-bit
  // files, and sharp would otherwise convert only at the very end.
  const base = await img
    .toColourspace("srgb")
    .removeAlpha()
    .raw({ depth: "uchar" })
    .toBuffer({ resolveWithObject: true });
  let step = sharp(base.data, {
    raw: {
      width: base.info.width,
      height: base.info.height,
      channels: base.info.channels as 3,
    },
  })
    .linear(1.16, -18)
    .modulate({ brightness: 1.07 });
  if (!gray)
    step = step.recomb([
      [1.05, 0.02, 0],
      [0, 1.02, 0],
      [0, 0, 0.93],
    ]);
  step = step.normalise({ lower: 1, upper: 99 });
  if (win >= 8) step = step.clahe({ width: win, height: win, maxSlope: 2 });
  const { data, info } = await step
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 3 || data.length !== info.width * info.height * 3)
    throw new Error(`unexpected raw photo: ${info.channels} channels`);
  for (let i = 0; i < data.length; i += 3) {
    if (gray) {
      data[i] = TONE[data[i]];
      data[i + 1] = TONE[data[i + 1]];
      data[i + 2] = TONE[data[i + 2]];
      continue;
    }
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const hi = Math.max(r, g, b);
    const sat = hi ? (hi - Math.min(r, g, b)) / hi : 0;
    const gain = 1 + 0.5 * Math.pow(1 - sat, 1.5) + 0.12;
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    data[i] = TONE[clamp255(l + (r - l) * gain)];
    data[i + 1] = TONE[clamp255(l + (g - l) * gain)];
    data[i + 2] = TONE[clamp255(l + (b - l) * gain)];
  }
  return sharp(data, {
    raw: { width: info.width, height: info.height, channels: 3 },
  })
    .sharpen({ sigma: 0.6 })
    .jpeg({ quality: 86 })
    .toBuffer();
}

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

/** Soft knees: 0–24 lifts to 8–24, 224–255 rolls into 224–250. */
const TONE = Uint8Array.from({ length: 256 }, (_, v) =>
  v < 24
    ? Math.round(8 + (v * 16) / 24)
    : v > 224
      ? Math.round(224 + ((v - 224) * 26) / 31)
      : v,
);

/**
 * A checked photo cut for the box it fills on the slide, as a data: URL
 * with its size, or null. The bytes must hash to what the vision check
 * looked at; anything else (a swapped file, a failed fetch, bytes sharp
 * can't read) draws the crayon card instead.
 *
 * The photo is cut once here, from the full file, to exactly the pixels
 * the slide draws (fit.ts photoFit): cropped to fill the first box that
 * needs at most a 1.5x enlargement, else kept near its own size (1.15x
 * at most) as a print. The slide then draws it 1:1, never upscaled twice.
 */
export async function loadPhoto(
  ref: PhotoRef | null,
  /** The box it fills, or the slide's boxes, tallest first (photoBox). */
  box: Box | readonly Box[],
  fetcher: PhotoFetcher = fetchPhoto,
): Promise<SlidePhoto | null> {
  if (!ref) return null;
  const got = await fetcher(ref.src).catch(() => null);
  if (!got || sha256(got.bytes) !== ref.sha256) return null;
  try {
    // The size we see: EXIF orientations 5 to 8 turn it a quarter.
    const meta = await sharp(got.bytes).metadata();
    if (!meta.width || !meta.height) return null;
    const turned = (meta.orientation ?? 1) >= 5;
    const fit = photoFit(
      turned
        ? { width: meta.height, height: meta.width }
        : { width: meta.width, height: meta.height },
      box,
    );
    // The checked cut, flattened onto the paper (a transparent PNG would
    // otherwise go black).
    const cut = () =>
      sharp(got.bytes)
        .rotate()
        .resize({ width: fit.width, height: fit.height, fit: "cover" })
        .flatten({ background: "#fffaf0" });
    const gray = meta.channels !== undefined && meta.channels < 3;
    // A grade that fails falls back to the plain cut: those bytes passed
    // the hash, so the photo still draws.
    const jpg = await gradePhoto(cut(), fit, gray).catch((e: unknown) => {
      console.error("[social] photo grade failed; drawing it plain", e);
      return cut().jpeg({ quality: 86 }).toBuffer();
    });
    return {
      src: `data:image/jpeg;base64,${jpg.toString("base64")}`,
      width: fit.width,
      height: fit.height,
    };
  } catch {
    return null;
  }
}

/**
 * The sha256 of what a photo URL serves now, or null when it doesn't load
 * (to tell a swapped file from a hiccup when loadPhoto says no).
 */
export async function photoHash(
  src: string,
  fetcher: PhotoFetcher = fetchPhoto,
): Promise<string | null> {
  const got = await fetcher(src).catch(() => null);
  return got ? sha256(got.bytes) : null;
}

/** Slide `i`'s photo, cut for the box that slide (or its Story frame) draws. */
export async function loadSlidePhoto(
  slides: SlideSpec[],
  i: number,
  frame: SlideFrame,
  ref: PhotoRef | null,
  fetcher?: PhotoFetcher,
): Promise<SlidePhoto | null> {
  const box = photoBox(slides, i, frame);
  return box ? loadPhoto(ref, box, fetcher) : null;
}

/**
 * One slide as a PNG (the preview route and the JPEG both start here).
 * `frame` "story": the same slide as a 9:16 Story frame (the Story echo).
 */
export async function slidePng(
  slides: SlideSpec[],
  i: number,
  photo: SlidePhoto | null,
  frame: SlideFrame = "feed",
): Promise<Buffer> {
  const res = new ImageResponse(
    <Slide slides={slides} i={i} photo={photo} frame={frame} />,
    { ...slideSize(slides[i], frame), fonts: await handFont() },
  );
  return Buffer.from(await res.arrayBuffer());
}

/** PNG to an sRGB baseline JPEG on paper (no transparency). */
export async function toJpeg(pngBytes: Buffer): Promise<Buffer> {
  return sharp(pngBytes)
    .flatten({ background: "#fffaf0" })
    .toColorspace("srgb")
    .jpeg({ quality: 90, mozjpeg: true, chromaSubsampling: "4:4:4" })
    .toBuffer();
}

export type Rendered = { bytes: Buffer; file: MediaFile };

/**
 * Every slide of a post as a JPEG. `photos` are the photos the caller
 * already loaded (photosFor), one per slide, null for the crayon card.
 */
export async function renderPost(
  spec: PostSpec,
  photos: (SlidePhoto | null)[] = [],
): Promise<Rendered[]> {
  const out: Rendered[] = [];
  for (let i = 0; i < spec.slides.length; i++) {
    const bytes = await toJpeg(
      await slidePng(spec.slides, i, photos[i] ?? null),
    );
    out.push({
      bytes,
      file: {
        sha: sha256(bytes),
        ext: "jpg",
        role: "slide",
        ...slideSize(spec.slides[i]),
        alt: spec.alts[i] ?? "",
      },
    });
  }
  return out;
}

/** The photo each slide names, cut for its boxes, loaded once per photo and boxes. */
export async function photosFor(
  spec: PostSpec,
): Promise<(SlidePhoto | null)[]> {
  const cache = new Map<string, Promise<SlidePhoto | null>>();
  return Promise.all(
    spec.slides.map((s, i) => {
      const ref = "photo" in s ? s.photo : null;
      const box = photoBox(spec.slides, i);
      if (!ref || !box) return null;
      const key = `${ref.src}#${ref.sha256}#${box.map((b) => `${b.width}x${b.height}`).join(",")}`;
      if (!cache.has(key)) cache.set(key, loadPhoto(ref, box));
      return cache.get(key)!;
    }),
  );
}

/** Store each file under its own hash (never overwritten: same hash, same bytes). */
export async function storeMedia(files: Rendered[]): Promise<MediaFile[]> {
  for (const { bytes, file } of files) {
    try {
      await put(mediaPath(file), bytes, {
        access: "private",
        contentType: "image/jpeg",
        addRandomSuffix: false,
        allowOverwrite: false,
      });
    } catch (e) {
      if (!/already exists/i.test((e as Error)?.message ?? "")) throw e;
    }
  }
  return files.map((f) => f.file);
}
