/**
 * Instagram's overlays on a 1080 x 1920 reel: the top 220 px (the header),
 * the bottom 340 px (caption, buttons) and, from y 1100 down to the
 * caption, the right 140 px (like, comment, share). Nothing of ours may
 * be drawn there. Pure: works on raw pixels (scripts/reels/zones.mts
 * decodes the PNGs).
 */

export const W = 1080;
export const H = 1920;

export const ZONES = {
  top: [0, 0, 1080, 220],
  bottom: [0, 1580, 1080, 1920],
  right: [940, 1100, 1080, 1580],
} as const satisfies Record<string, readonly [number, number, number, number]>;
export type Zone = keyof typeof ZONES;

/** Paper is #fffaf0; anything further than this from it is ink. */
const PAPER = [255, 250, 240] as const;
const TOLERANCE = 60;

export type Raw = { data: Uint8Array; width: number; channels: number };

export function isInk({ data, width, channels }: Raw, x: number, y: number) {
  const o = (y * width + x) * channels;
  return (
    Math.abs(data[o] - PAPER[0]) +
      Math.abs(data[o + 1] - PAPER[1]) +
      Math.abs(data[o + 2] - PAPER[2]) >
    TOLERANCE
  );
}

/** The first inked pixel in each zone (every 2nd pixel each way), or none. */
export function inkInZones(img: Raw): { zone: Zone; x: number; y: number }[] {
  const out: { zone: Zone; x: number; y: number }[] = [];
  for (const [zone, [x0, y0, x1, y1]] of Object.entries(ZONES) as [
    Zone,
    readonly [number, number, number, number],
  ][]) {
    hunt: for (let y = y0; y < y1; y += 2)
      for (let x = x0; x < x1; x += 2)
        if (isInk(img, x, y)) {
          out.push({ zone, x, y });
          break hunt;
        }
  }
  return out;
}
