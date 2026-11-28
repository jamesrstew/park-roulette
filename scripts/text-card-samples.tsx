/**
 * Render sample Friday text pictures (the Weekend Pick card) to a folder,
 * for design review (no database, no Twilio). Each comes out as the JPEG we
 * send and a 270 px copy, about the size Messages shows it.
 *
 *   pnpm exec tsx --conditions react-server scripts/text-card-samples.tsx <out-dir>
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import {
  renderTextCard,
  TEXT_CARD_SIZE,
  textCardLayout,
  type TextCardDay,
  type TextCardInput,
} from "../src/components/news/TextCard";

const out = process.argv[2] ?? "/tmp/text-card-samples";
const MAX_BYTES = 600 * 1024;

const sat = (d: Omit<TextCardDay, "date" | "label">): TextCardDay => ({
  date: "2026-11-28",
  label: "Saturday",
  ...d,
});
const sun = (d: Omit<TextCardDay, "date" | "label">): TextCardDay => ({
  date: "2026-11-29",
  label: "Sunday",
  ...d,
});
const weekend = "Sat, Nov 28 and Sun, Nov 29";

/** A BPRD playground photo (no people), or a plain stand-in if offline. */
async function samplePhoto(): Promise<string> {
  let raw: Buffer;
  try {
    const r = await fetch(
      "https://www.bendparksandrec.org/wp-content/uploads/2015/05/Harvest-Park-11-1024x685.jpg",
      { signal: AbortSignal.timeout(8_000) },
    );
    if (!r.ok) throw new Error(String(r.status));
    raw = Buffer.from(await r.arrayBuffer());
  } catch {
    raw = await sharp({
      create: { width: 992, height: 388, channels: 3, background: "#3aa35b" },
    })
      .png()
      .toBuffer();
  }
  const jpeg = await sharp(raw)
    .resize(992, 388, { fit: "cover" })
    .jpeg({ quality: 85 })
    .toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}

async function jpeg(png: Buffer): Promise<Buffer> {
  for (const quality of [86, 78, 70, 60]) {
    const j = await sharp(png)
      .resize(TEXT_CARD_SIZE.width, TEXT_CARD_SIZE.height)
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    if (j.length <= MAX_BYTES || quality === 60) return j;
  }
  throw new Error("unreachable");
}

async function main() {
  await mkdir(out, { recursive: true });
  const photo = await samplePhoto();
  const samples: Record<string, TextCardInput> = {
    "1-sisters": {
      weekend,
      kind: "park",
      title: "Sisters Community Park",
      town: "Sisters",
      goDate: "2026-11-28",
      days: [
        sat({ condition: "Foggy", icon: "fog", high: 51, low: 37 }),
        sun({ condition: "Rain", icon: "rain", high: 51, low: 39 }),
      ],
      photo: null,
    },
    // Two good days: no Go tape, both days in full color.
    "2-wildflower": {
      weekend,
      kind: "park",
      title: "Wildflower Park",
      town: "Bend",
      goDate: null,
      days: [
        sat({ condition: "Sunny", icon: "sun", high: 47, low: 25 }),
        sun({ condition: "Sunny", icon: "sun", high: 49, low: 26 }),
      ],
      photo: null,
    },
    "2b-wildflower-go": {
      weekend,
      kind: "park",
      title: "Wildflower Park",
      town: "Bend",
      goDate: "2026-11-28",
      days: [
        sat({ condition: "Sunny", icon: "sun", high: 47, low: 25 }),
        sun({ condition: "Sunny", icon: "sun", high: 49, low: 26 }),
      ],
      photo: null,
    },
    "3-big-sky": {
      weekend,
      kind: "park",
      title: "Big Sky Park & Luke Damon Sports Complex",
      town: "Bend",
      goDate: "2026-11-29",
      days: [
        sat({ condition: "Rain", icon: "rain", high: 40, low: null }),
        sun({ condition: "Partly sunny", icon: "partly", high: 44, low: null }),
      ],
      photo: null,
    },
    "4-indoor": {
      weekend,
      kind: "indoor",
      title: "Juniper Swim & Fitness Center",
      town: "Bend",
      goDate: null,
      days: [
        sat({ condition: "Rain", icon: "rain", high: 40, low: 33 }),
        sun({ condition: "Snow", icon: "snow", high: 31, low: 22 }),
      ],
      photo: null,
    },
    "5-photo": {
      weekend,
      kind: "park",
      title: "Harvest Park",
      town: "Bend",
      goDate: "2026-11-28",
      days: [
        sat({ condition: "Sunny", icon: "sun", high: 44, low: 21 }),
        sun({ condition: "Snow showers", icon: "snow", high: 36, low: 20 }),
      ],
      photo: { uri: photo, credit: "Photo: Bend Park & Recreation District" },
    },
    "6-one-day": {
      weekend: "Sun, Nov 29",
      kind: "park",
      title: "Pine Nursery Park",
      town: "Bend",
      goDate: "2026-11-29",
      days: [
        sun({ condition: "Mostly sunny", icon: "sun", high: 45, low: 24 }),
      ],
      photo: null,
    },
    "8-very-long": {
      weekend,
      kind: "park",
      title:
        "Ponderosa Park Pickleball Courts, Splash Pad & Inclusive Adventure Playground",
      town: "La Pine",
      goDate: "2026-11-28",
      days: [
        sat({ condition: "Mostly cloudy", icon: "cloudy", high: 42, low: 30 }),
        sun({ condition: "Wind", icon: "wind", high: 39, low: 28 }),
      ],
      photo: null,
    },
    "7-no-days": {
      weekend,
      kind: "park",
      title: "Hollinshead Park",
      town: "Bend",
      goDate: null,
      days: [],
      photo: null,
    },
  };
  for (const [name, input] of Object.entries(samples)) {
    const layout = textCardLayout(input);
    if (layout.bottom > TEXT_CARD_SIZE.height)
      throw new Error(`${name} runs off the card: bottom ${layout.bottom}`);
    const j = await jpeg(await renderTextCard(input));
    await writeFile(join(out, `${name}.jpg`), j);
    await sharp(j)
      .resize(270)
      .toFile(join(out, `${name}-270.png`));
    console.log(
      `${name}.jpg ${(j.length / 1024).toFixed(0)} KB, bottom ${layout.bottom}, name ${layout.nameSize}px x ${layout.nameLines}, hero ${layout.hero}`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
