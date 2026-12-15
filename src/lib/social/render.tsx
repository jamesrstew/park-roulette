import "server-only";
import { createHash } from "node:crypto";
import { put } from "@vercel/blob";
import { ImageResponse } from "next/og";
import sharp, { type Sharp } from "sharp";
import { handFont } from "@/components/me/og-card";
import { type Box, photoFit } from "@/components/social/fit";
import {
  FRAME,
  photoBox,
  Slide,
  type SlideFrame,
  type SlidePhoto,
  slideSize,
} from "@/components/social/Slides";
import { fetchImage } from "@/lib/news/fetcher";
import { newsDecorations } from "@/components/social/news-fit";
import type { NewsSlideSpec } from "./bend-news-types";
import {
  type LayoutMetrics,
  type LayoutProblem,
  measureLayout,
  postLayoutProblems,
} from "./layout-check";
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

// The grade's cost is pixels × local-contrast window (libvips hist_local):
// the 2400 px preview with a ~370 px window burned ~16 s of CPU and 1.7 GB
// across a Mac's 10 threads ("2 s"), far past 60 s on one Vercel vCPU.
// Now: window ≤ 128 px, preview ≤ 1600 px on its long side, and one
// libvips thread (same CPU, a fraction of the memory): ~1.9 s, 137 MB.
sharp.concurrency(1);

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
 * sharp runs one pipeline's steps in its own fixed order (recomb, modulate,
 * linear, normalise, then CLAHE), and they're written in that order here:
 * that is the look James approved. Black-and-white photos skip the warmth
 * and the color boost, so they don't turn sepia.
 */
export async function gradePhoto(
  img: Sharp,
  size: { width: number; height: number },
  gray = false,
): Promise<Buffer> {
  // The local-contrast window: wide and gentle, so no halos round trees.
  // Capped at 128 px: libvips' local histogram costs grow with the window.
  const win = Math.min(
    128,
    Math.round(Math.min(size.width, size.height) * 0.23),
  );
  // Standard 8-bit color first: the local-contrast step can't read 16-bit
  // files, and sharp would otherwise convert only at the very end.
  const base = await img
    .toColourspace("srgb")
    .withIccProfile("srgb")
    .removeAlpha()
    .raw({ depth: "uchar" })
    .toBuffer({ resolveWithObject: true });
  let step = sharp(base.data, {
    raw: {
      width: base.info.width,
      height: base.info.height,
      channels: base.info.channels as 3,
    },
  });
  // Written in the order sharp runs them.
  if (!gray)
    step = step.recomb([
      [1.05, 0.02, 0],
      [0, 1.02, 0],
      [0, 0, 0.93],
    ]);
  step = step
    .modulate({ brightness: 1.07 })
    .linear(1.16, -18)
    .normalise({ lower: 1, upper: 99 });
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
    const gain = GAIN[(Math.max(r, g, b) << 8) | Math.min(r, g, b)];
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

/**
 * Vibrance by (brightest, dullest) channel: dull pixels gain the most.
 * A table, so the per-pixel loop never calls Math.pow (millions a photo).
 */
const GAIN = Float32Array.from({ length: 65536 }, (_, k) => {
  const hi = k >> 8,
    lo = k & 255;
  const sat = hi ? (hi - lo) / hi : 0;
  return 1 + 0.5 * Math.pow(1 - Math.max(0, sat), 1.5) + 0.12;
});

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
 * Black and white, even when stored as color: every pixel's channels
 * within a couple of levels of each other (sampled small).
 */
async function grayLike(bytes: Uint8Array): Promise<boolean> {
  const { data, info } = await sharp(bytes)
    .resize(48, 48, { fit: "inside" })
    .flatten({ background: "#fffaf0" })
    .toColourspace("srgb")
    .removeAlpha()
    .raw({ depth: "uchar" })
    .toBuffer({ resolveWithObject: true });
  if (info.channels < 3) return true;
  for (let i = 0; i < data.length; i += info.channels)
    if (
      Math.max(data[i], data[i + 1], data[i + 2]) -
        Math.min(data[i], data[i + 1], data[i + 2]) >
      3
    )
      return false;
  return true;
}

type Grader = typeof gradePhoto;

/**
 * A photo's bytes cut to `size` (cover) and graded, as a JPEG. A grade that
 * fails falls back to the plain cut (those bytes passed their check), and
 * says so in the log.
 */
async function gradedCut(
  bytes: Uint8Array,
  size: { width: number; height: number },
  grade: Grader = gradePhoto,
  /** The people check's preview: a failed grade fails, never plain. */
  strict = false,
): Promise<Buffer> {
  // Flattened onto the paper (a transparent PNG would otherwise go black).
  const cut = () =>
    sharp(bytes)
      .rotate()
      .resize({ width: size.width, height: size.height, fit: "cover" })
      .flatten({ background: "#fffaf0" });
  const gray = await grayLike(bytes).catch(() => false);
  return grade(cut(), size, gray).catch((e: unknown) => {
    if (strict) throw e;
    console.error("[social] photo grade failed; trying it plain", e);
    return cut().jpeg({ quality: 86 }).toBuffer();
  });
}

/**
 * The full-size photo graded exactly as the slides grade it (at most 1600
 * px wide), for the Sunday people check (/api/social/photo-graded): the
 * grade lifts shade, so the check looks at what Instagram will show.
 */
export async function gradedPreview(
  src: string,
  fetcher: PhotoFetcher = fetchPhoto,
  grade: Grader = gradePhoto,
): Promise<{ jpeg: Buffer; sha256: string } | null> {
  const got = await fetcher(src).catch(() => null);
  if (!got) return null;
  try {
    const meta = await sharp(got.bytes).metadata();
    if (!meta.width || !meta.height) return null;
    const turned = (meta.orientation ?? 1) >= 5;
    const w = turned ? meta.height : meta.width;
    const h = turned ? meta.width : meta.height;
    // 1600 px on the long side: bigger than any slide; with the same 128 px
    // window the shade lifts about as much as on the slide (measured: equal
    // or brighter except the smallest boxes, 1-3 levels).
    const k = Math.min(1, 1600 / Math.max(w, h));
    // Strict: a preview that couldn't be graded must not pass as graded.
    const jpeg = await gradedCut(
      got.bytes,
      { width: Math.round(w * k), height: Math.round(h * k) },
      grade,
      true,
    );
    return { jpeg, sha256: sha256(got.bytes) };
  } catch (e) {
    console.error("[social] graded preview failed", e);
    return null;
  }
}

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
  /** The grade (tests swap in one that fails). */
  grade: Grader = gradePhoto,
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
    const jpg = await gradedCut(got.bytes, fit, grade);
    return {
      src: `data:image/jpeg;base64,${jpg.toString("base64")}`,
      width: fit.width,
      height: fit.height,
    };
  } catch (e) {
    console.error("[social] photo didn't draw", e);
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

/** Slides whose photo fills the card: their margins aren't checked. */
const PHOTO_SLIDES = new Set(["park", "parkcard", "story"]);

/**
 * Where the ink sits on one drawn slide, in its card's content box (at
 * any scale: a 9:16 Story frame or a 4:5 feed slide). The slide's own
 * decorations (a news slide's doodle) don't count, and the margins
 * between the box and the footer and the card's edges must stay clear.
 */
export async function slideLayout(
  png: Buffer,
  slide?: SlideSpec,
): Promise<LayoutMetrics> {
  const { data, info } = await sharp(png)
    .flatten({ background: "#fffaf0" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const f = info.height / info.width > 1.5 ? FRAME.story : FRAME.feed;
  const k = info.width / f.width;
  const px = (n: number) => Math.round(n * k);
  // Slides.tsx Frame: the box is 90 px in from the left, 100 from the right.
  const left = 90;
  const top = f.content.top;
  const right = f.width - 100;
  const bottom = f.height - f.content.bottom;
  const footTop = f.height - f.foot - 64;
  // The card's bottom border, from the slide's foot.
  const cardFoot = f.card.bottom + 7;
  const rect = (l: number, t: number, r: number, b: number) =>
    [px(l), px(t), px(r), px(b)] as const;
  const decorations =
    slide && slide.t.startsWith("news")
      ? newsDecorations(slide as NewsSlideSpec)
      : [];
  return measureLayout(
    { data, width: info.width, height: info.height, channels: info.channels },
    {
      box: rect(left, top, right, bottom),
      ignore: decorations.map(([l, t, r, b]) =>
        rect(left + l, top + t, left + r, top + b),
      ),
      clear:
        slide && PHOTO_SLIDES.has(slide.t)
          ? []
          : [
              // Under the box, above the footer.
              rect(left, bottom + 12, right, footTop - 8),
              // The footer row between the brand and the page count.
              rect(left + 400, footTop, right - 120, f.height - f.foot),
              // Under the footer, above the card's bottom border.
              rect(left, f.height - f.foot + 6, right, f.height - cardFoot - 4),
              // Right of the box, inside the card's border.
              rect(right + 12, top, f.width - 48 - 7 - 6, bottom),
            ],
    },
  );
}

/** A post's drawn slides against the layout rules. */
export async function layoutCheck(
  slides: readonly SlideSpec[],
  pngs: readonly Buffer[],
): Promise<LayoutProblem[]> {
  const measured: { t: string; m: LayoutMetrics }[] = [];
  for (let i = 0; i < pngs.length; i++)
    measured.push({
      t: slides[i].t,
      m: await slideLayout(pngs[i], slides[i]),
    });
  return postLayoutProblems(measured);
}

/**
 * Every slide of a post as a JPEG. `photos` are the photos the caller
 * already loaded (photosFor), one per slide, null for the crayon card.
 * Unchecked: posts go through renderChecked, except a privacy redraw.
 */
export async function renderPost(
  spec: PostSpec,
  photos: (SlidePhoto | null)[] = [],
): Promise<Rendered[]> {
  const pngs: Buffer[] = [];
  for (let i = 0; i < spec.slides.length; i++)
    pngs.push(await slidePng(spec.slides, i, photos[i] ?? null));
  return toFiles(spec, pngs);
}

/**
 * Every slide of a post as a JPEG, and what the layout check saw on the
 * drawn slides (lib/social/layout-check). The caller decides: a writer's
 * hand-in is refused, a post code makes goes out and James hears.
 */
export async function renderChecked(
  spec: PostSpec,
  photos: (SlidePhoto | null)[] = [],
  check: typeof layoutCheck = layoutCheck,
): Promise<{
  files: Rendered[];
  problems: LayoutProblem[];
  /** The check itself broke (never the post's fault): it goes unchecked. */
  checkError?: string;
}> {
  const pngs: Buffer[] = [];
  for (let i = 0; i < spec.slides.length; i++)
    pngs.push(await slidePng(spec.slides, i, photos[i] ?? null));
  const files = await toFiles(spec, pngs);
  try {
    return { files, problems: await check(spec.slides, pngs) };
  } catch (e) {
    console.error("[social] layout check failed", (e as Error)?.message);
    // Never the post's fault, but James hears the check is down (once a
    // day). Imported here: scripts that draw slides have no database.
    const { alertLater } = await import("@/lib/alerts");
    alertLater({
      key: "social:layout:broken",
      subject: "Instagram: the layout check is broken",
      text: `The layout check threw (${(e as Error)?.message ?? e}), so posts go out with their slides unchecked until it's fixed (src/lib/social/layout-check.ts, render.tsx renderChecked).`,
      everyMinutes: 24 * 60,
    });
    return {
      files,
      problems: [],
      checkError: `The layout check couldn't run (${(e as Error)?.message ?? e}); the slides went unchecked.`,
    };
  }
}

async function toFiles(spec: PostSpec, pngs: Buffer[]): Promise<Rendered[]> {
  const out: Rendered[] = [];
  for (let i = 0; i < pngs.length; i++) {
    const bytes = await toJpeg(pngs[i]);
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
