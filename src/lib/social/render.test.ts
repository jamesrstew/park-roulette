import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import {
  filledBox,
  PHOTO_FILL_UPSCALE,
  PHOTO_MAX_UPSCALE,
  photoFit,
  PRINT,
} from "@/components/social/fit";
import { gradedPreview, loadPhoto, sha256 } from "./render";
import { mashupKicker } from "./mashup";

const jpeg = async (width: number, height: number) =>
  new Uint8Array(
    await sharp({
      create: { width, height, channels: 3, background: "#3aa35b" },
    })
      .jpeg()
      .toBuffer(),
  );
const BOX = { width: 890, height: 560 };

/** loadPhoto with real JPEG bytes (no render mock): the hash pins the photo. */
// Real image work: GitHub's runners are several times slower than a Mac.
describe("loadPhoto", { timeout: 30_000 }, () => {
  it("draws the photo only when the bytes hash to what the vision check saw", async () => {
    const bytes = await jpeg(40, 30);
    const src = "https://www.bendparksandrec.org/x.jpg";
    const fetcher = async () => ({ bytes, type: "image/jpeg" });
    const ok = await loadPhoto(
      { src, sha256: sha256(bytes), credit: null },
      BOX,
      fetcher,
    );
    expect(ok?.src).toMatch(/^data:image\/jpeg;base64,/);
    const swapped = await loadPhoto(
      { src, sha256: "0".repeat(64), credit: null },
      BOX,
      fetcher,
    );
    expect(swapped).toBeNull();
    const gone = await loadPhoto(
      { src, sha256: sha256(bytes), credit: null },
      BOX,
      async () => null,
    );
    expect(gone).toBeNull();
    const junk = new Uint8Array([1, 2, 3]);
    expect(
      await loadPhoto(
        { src, sha256: sha256(junk), credit: null },
        BOX,
        async () => ({ bytes: junk, type: "image/jpeg" }),
      ),
    ).toBeNull();
    expect(await loadPhoto(null, BOX)).toBeNull();
  });

  it("cuts a big photo to exactly its box, and keeps a small one a print", async () => {
    const load = async (w: number, h: number) => {
      const bytes = await jpeg(w, h);
      const got = await loadPhoto(
        { src: "https://x.test/p.jpg", sha256: sha256(bytes), credit: null },
        BOX,
        async () => ({ bytes, type: "image/jpeg" }),
      );
      const meta = await sharp(
        Buffer.from(got!.src.split(",")[1], "base64"),
      ).metadata();
      return { got: got!, meta };
    };
    // A full-size original: down to the box, never the old 1600 px.
    const big = await load(3872, 2592);
    expect([big.got.width, big.got.height]).toEqual([890, 560]);
    expect([big.meta.width, big.meta.height]).toEqual([890, 560]);
    // Goodrich's 450 x 300: a print no bigger than 1.15x its pixels.
    const small = await load(450, 300);
    expect(small.got.width).toBeLessThan(BOX.width);
    expect(small.got.width / 450).toBeLessThanOrEqual(PHOTO_MAX_UPSCALE);
    expect([small.meta.width, small.meta.height]).toEqual([
      small.got.width,
      small.got.height,
    ]);
  });

  it("keeps a black-and-white photo gray, and a transparent one light", async () => {
    const load = async (bytes: Uint8Array) => {
      const got = await loadPhoto(
        { src: "https://x.test/p.png", sha256: sha256(bytes), credit: null },
        BOX,
        async () => ({ bytes, type: "image/png" }),
      );
      return sharp(Buffer.from(got!.src.split(",")[1], "base64"))
        .raw()
        .toBuffer();
    };
    const gray = new Uint8Array(
      await sharp({
        create: {
          width: 1200,
          height: 800,
          channels: 3,
          background: "#777777",
        },
      })
        .composite([
          {
            input: await sharp({
              create: {
                width: 600,
                height: 800,
                channels: 3,
                background: "#bbbbbb",
              },
            })
              .png()
              .toBuffer(),
            top: 0,
            left: 0,
          },
        ])
        .toColourspace("b-w")
        .png()
        .toBuffer(),
    );
    const g = await load(gray);
    let tint = 0;
    for (let i = 0; i < g.length; i += 3)
      tint = Math.max(tint, Math.abs(g[i] - g[i + 2]));
    expect(tint).toBeLessThanOrEqual(2);
    const clear = new Uint8Array(
      await sharp({
        create: {
          width: 1200,
          height: 800,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        },
      })
        .png()
        .toBuffer(),
    );
    // A 16-bit PNG with transparency gets the look too, not a fallback.
    const deep = new Uint8Array(
      await sharp({
        create: {
          width: 1200,
          height: 800,
          channels: 4,
          background: { r: 120, g: 140, b: 110, alpha: 1 },
        },
      })
        .toColourspace("rgb16")
        .png()
        .toBuffer(),
    );
    const errors: unknown[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a) => {
      errors.push(a);
    });
    await load(deep);
    spy.mockRestore();
    expect(errors).toEqual([]);
    const c = await load(clear);
    let darkest = 255;
    for (const v of c) darkest = Math.min(darkest, v);
    expect(darkest).toBeGreaterThan(200);
  });

  it("draws the plain checked photo when the grade fails, and a B&W photo stored as color stays gray", async () => {
    const bytes = await jpeg(1200, 800);
    const ref = {
      src: "https://x.test/p.jpg",
      sha256: sha256(bytes),
      credit: null,
    };
    const fetcher = async () => ({ bytes, type: "image/jpeg" });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const got = await loadPhoto(ref, BOX, fetcher, async () => {
      throw new Error("grade broke");
    });
    spy.mockRestore();
    expect(got?.src).toMatch(/^data:image\/jpeg;base64,/);
    expect([got?.width, got?.height]).toEqual([890, 560]);
    // A wrong hash still never draws, grade or no grade.
    expect(
      await loadPhoto({ ...ref, sha256: "0".repeat(64) }, BOX, fetcher),
    ).toBeNull();
    const rgbGray = new Uint8Array(
      await sharp({
        create: {
          width: 1200,
          height: 800,
          channels: 3,
          background: "#959595",
        },
      })
        .jpeg()
        .toBuffer(),
    );
    const g = await loadPhoto(
      { src: "https://x.test/g.jpg", sha256: sha256(rgbGray), credit: null },
      BOX,
      async () => ({ bytes: rgbGray, type: "image/jpeg" }),
    );
    const px = await sharp(Buffer.from(g!.src.split(",")[1], "base64"))
      .raw()
      .toBuffer();
    let tint = 0;
    for (let i = 0; i < px.length; i += 3)
      tint = Math.max(tint, Math.abs(px[i] - px[i + 2]));
    expect(tint).toBeLessThanOrEqual(3);
  });

  it("previews the full photo graded for the people check, with its source hash", async () => {
    // Just over the 2400 px cap (a bigger file only costs time).
    const bytes = await jpeg(2600, 1300);
    const got = await gradedPreview("https://x.test/p.jpg", async () => ({
      bytes,
      type: "image/jpeg",
    }));
    expect(got?.sha256).toBe(sha256(bytes));
    const meta = await sharp(got!.jpeg).metadata();
    expect([meta.width, meta.height]).toEqual([2400, 1200]);
    expect(
      await gradedPreview("https://x.test/p.jpg", async () => null),
    ).toBeNull();
    // Strict: a grade that fails never passes the plain photo off as graded.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const broke = await gradedPreview(
      "https://x.test/p.jpg",
      async () => ({ bytes, type: "image/jpeg" }),
      async () => {
        throw new Error("grade broke");
      },
    );
    spy.mockRestore();
    expect(broke).toBeNull();
  });

  it("gives every photo the pop+ look: more contrast and color, same size", async () => {
    // A flat, overcast-looking photo: a dull green field under a gray sky.
    const flat = new Uint8Array(
      await sharp({
        create: {
          width: 1200,
          height: 800,
          channels: 3,
          background: "#8a9a86",
        },
      })
        .composite([
          {
            input: await sharp({
              create: {
                width: 1200,
                height: 300,
                channels: 3,
                background: "#c8cbcc",
              },
            })
              .png()
              .toBuffer(),
            top: 0,
            left: 0,
          },
        ])
        .jpeg()
        .toBuffer(),
    );
    const plain = await sharp(flat)
      .resize({ width: 890, height: 560, fit: "cover" })
      .raw()
      .toBuffer();
    const got = await loadPhoto(
      { src: "https://x.test/p.jpg", sha256: sha256(flat), credit: null },
      BOX,
      async () => ({ bytes: flat, type: "image/jpeg" }),
    );
    const graded = await sharp(Buffer.from(got!.src.split(",")[1], "base64"))
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect([graded.info.width, graded.info.height]).toEqual([890, 560]);
    // Spread of tones (contrast) and of channels (color) both grow.
    const stats = (px: Buffer) => {
      let lo = 255,
        hi = 0,
        chroma = 0;
      for (let i = 0; i < px.length; i += 3) {
        const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
        const l = (r + g + b) / 3;
        lo = Math.min(lo, l);
        hi = Math.max(hi, l);
        chroma += Math.max(r, g, b) - Math.min(r, g, b);
      }
      return { range: hi - lo, chroma: chroma / (px.length / 3) };
    };
    const before = stats(plain);
    const after = stats(graded.data);
    expect(after.range).toBeGreaterThan(before.range * 1.2);
    expect(after.chroma).toBeGreaterThan(before.chroma * 1.3);
  });
});

describe("photoFit", () => {
  it("fills a box up to 1.5x, the shorter box next, else prints at 1.15x at most", () => {
    const tall = { width: 890, height: 680 };
    const short = { width: 890, height: 560 };
    // WordPress's 1024 copy in the Story echo's 890 x 760 box: 1.11x.
    expect(
      photoFit({ width: 1024, height: 685 }, { width: 890, height: 760 }),
    ).toEqual({ mode: "cover", width: 890, height: 760 });
    // A full-size original fills the teaser's tall box.
    expect(photoFit({ width: 3872, height: 2592 }, [tall, short])).toEqual({
      mode: "cover",
      ...tall,
    });
    // Ponderosa's 640 x 429 needs 1.59x for the tall box: as tall as
    // 1.5x its height allows (643), and the slide finds that same box.
    const ponderosa = photoFit({ width: 640, height: 429 }, [tall, short]);
    expect(ponderosa).toEqual({ mode: "cover", width: 890, height: 643 });
    expect(filledBox(ponderosa, [tall, short])).toEqual({
      width: 890,
      height: 643,
    });
    // Anywhere between the two: 380 px tall fills 570.
    expect(photoFit({ width: 900, height: 380 }, [tall, short])).toEqual({
      mode: "cover",
      width: 890,
      height: 570,
    });
    // Too short for even the short box at 1.5x: a print.
    expect(photoFit({ width: 900, height: 360 }, [tall, short]).mode).toBe(
      "print",
    );
    // Goodrich's 450 x 300: a print, in the short box (the words get the rest).
    const goodrich = photoFit({ width: 450, height: 300 }, [tall, short]);
    expect(goodrich).toMatchObject({ mode: "print", width: 517, height: 345 });
    expect(filledBox(goodrich, [tall, short])).toBeNull();
    expect(PHOTO_FILL_UPSCALE).toBe(1.5);
    // The same copy full bleed in 1080 x 1350: about 2x, so a print.
    const card = photoFit(
      { width: 1024, height: 685 },
      { width: 1080, height: 1350 },
    );
    expect(card.mode).toBe("print");
    expect(card.width / 1024).toBeLessThanOrEqual(PHOTO_MAX_UPSCALE);
    // Farewell Bend's 1278 x 855 covers the teaser's box.
    expect(photoFit({ width: 1278, height: 855 }, BOX).mode).toBe("cover");
    // The print, its mat and its room always fit inside the box.
    for (const src of [
      { width: 560, height: 360 },
      { width: 450, height: 300 },
      { width: 300, height: 900 },
    ]) {
      const f = photoFit(src, BOX);
      expect(f.mode).toBe("print");
      const edge = 2 * (PRINT.mat + PRINT.border + PRINT.room);
      expect(f.width + edge).toBeLessThanOrEqual(BOX.width);
      expect(f.height + edge).toBeLessThanOrEqual(BOX.height);
      expect(f.width / src.width).toBeLessThanOrEqual(PHOTO_MAX_UPSCALE);
    }
  });
});

describe("the Friday Story and a small photo", () => {
  it("draws the crayon card for a print under half the band's width, and the print above it", async () => {
    const { slidePng } = await import("./render");
    const { storyShowsPhoto, storyPickBoxes } =
      await import("@/components/social/fit");
    const s = {
      t: "story" as const,
      park: "Goodrich Pasture Park",
      town: "Bend",
      days: [],
      photo: {
        src: "https://x.test/p.jpg",
        sha256: "a".repeat(64),
        credit: null,
      },
      cta: "Link in bio",
    };
    const toData = async (w: number, h: number) => {
      const b = Buffer.from(await jpeg(w, h));
      return {
        src: `data:image/jpeg;base64,${b.toString("base64")}`,
        width: w,
        height: h,
      };
    };
    const box = storyPickBoxes(s)[0];
    const narrow = await toData(300, 200);
    const wide = await toData(517, 345);
    expect(storyShowsPhoto(narrow, box)).toBe(false);
    expect(storyShowsPhoto(wide, box)).toBe(true);
    const crayon = await slidePng([s], 0, null);
    expect((await slidePng([s], 0, narrow)).equals(crayon)).toBe(true);
    expect((await slidePng([s], 0, wide)).equals(crayon)).toBe(false);
  });
});

/** A post queued before payoffs existed still renders (the preview route). */
describe("an old-shape at home slide (no payoff)", () => {
  it("draws without the payoff box, and its alt text says nothing about one", async () => {
    const { slidePng } = await import("./render");
    const { slideAlt } = await import("./compose");
    const old = {
      t: "idea" as const,
      n: 1,
      of: 3,
      icon: "home" as const,
      title: "Hand turkeys",
      ages: "Ages 2 to 6",
      need: "paper, crayons",
      steps: ["Trace a hand on paper.", "Color each finger as a feather."],
      safety: null,
    };
    const png = await slidePng([old], 0, null);
    expect(png.length).toBeGreaterThan(1000);
    expect(slideAlt(old)).not.toMatch(/undefined|best part/i);
  });
});

/** Every cover label code writes fits its row, and the worst case draws. */
describe("the cover's label and date chip", () => {
  it("fit beside the icon, on one line or two, for every label code writes", async () => {
    const { coverFit, coverLabelWidth } =
      await import("@/components/social/fit");
    const { breakName } = await import("./compose");
    const { CATALOG } = await import("@/lib/news/catalog");
    const { COPY } = await import("./model");
    const labels = [
      COPY.coverWeekendEvents,
      COPY.coverWeekend,
      COPY.coverWeek,
      COPY.coverNextWeek,
      COPY.coverWeekendAndBeyond,
      COPY.coverWeekAndBeyond,
      COPY.coverPlaces,
      COPY.atHomeKicker,
      ...CATALOG.breaks.map((b) => breakName(b)),
    ];
    const worstChip = "Oct 30 to Nov 1";
    for (const k of labels) {
      const f = coverFit(k, worstChip, coverLabelWidth(false));
      expect(f.fits, k).toBe(true);
      expect(f.label, k).toBeGreaterThanOrEqual(44);
    }
    // Every park pairings kicker, Bend's longest forms included.
    const towns = [
      ["Bend"],
      ["Bend", "Redmond"],
      ["Sunriver"],
      ["La Pine"],
      ["Redmond", "Sisters"],
    ];
    // In both of the post's words (mashup.ts comboWord).
    const kickers = (["combos", "mashups"] as const).flatMap((word) =>
      (["wet", "snow", "cold", null] as const).flatMap((w) =>
        towns.map((t) => mashupKicker(word, w, t)),
      ),
    );
    for (const k of [...new Set(kickers)]) {
      const f = coverFit(k, worstChip, coverLabelWidth(true));
      expect(f.fits, k).toBe(true);
      expect(f.lines, k).toHaveLength(1);
    }
  });

  it("draws the worst case, feed and Story: two-line label, chip, 8 words, sub lines", async () => {
    const { slidePng } = await import("./render");
    const s = {
      t: "headline" as const,
      words: "Helicopter Santa, glowing parades, cocoa and twinkling stars",
      highlight: "glowing",
      kicker: "Jefferson County: November break",
      date: "Oct 30 to Nov 1",
      span: { from: "2026-10-30", to: "2026-11-01" },
      swipe: true,
      sub: ["Central Oregon"],
    };
    for (const frame of ["feed", "story"] as const) {
      const png = await slidePng([s, s], 0, null, frame);
      expect(png.length).toBeGreaterThan(1000);
    }
  });
});
