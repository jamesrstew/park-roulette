/**
 * Renders a reel from its spec (docs/reels.md):
 *
 *   pnpm reel:render <spec.json> [--out <dir>]
 *
 * Writes reel.mp4 (silent, 1080 x 1920, 30 fps; James adds the song in
 * Instagram), cover.png, sheet.png (each beat's settled frame, with
 * Instagram's overlay zones shaded red) and render.json to the out dir
 * (default .reels/<id>/). Each distinct frame is screenshotted once with
 * Playwright and Chrome (CHROME_PATH, else the Mac's Google Chrome), then
 * ffmpeg (on PATH) encodes them.
 *
 * Refuses an unfinished spec (an empty line, a line too long, an unknown
 * icon, a weekend event with no time), a line that doesn't fit even after
 * shrinking, and any ink under Instagram's overlays. Shantell Sans comes
 * from Google Fonts, so it needs the network.
 */
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";
import {
  parseSpec,
  renderProblems,
  type ReelSpec,
} from "../../src/lib/reels/spec";
import {
  cover,
  FPS,
  type Frame,
  frames,
  settled,
} from "../../src/lib/reels/timeline";
import { inkInZones, ZONES } from "../../src/lib/reels/zones";
import { fileHash, specHash } from "../../src/lib/reels/publish";
import { iconMarkup, iconNames, isIconName } from "./icons";
import { RENDERS, SPECS, mustBeInside } from "./paths";

const HERE = dirname(fileURLToPath(import.meta.url));
export const MAC_CHROME =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function fail(msg: string): never {
  console.error(`\nreel:render: ${msg}`);
  process.exit(1);
}

export async function loadSpec(path: string): Promise<ReelSpec> {
  let json: unknown;
  try {
    json = JSON.parse(await readFile(path, "utf8"));
  } catch (e) {
    fail(`can't read ${path}: ${(e as Error).message}`);
  }
  const r = parseSpec(json);
  if (!r.ok) fail(`${path} isn't a reel spec:\n  ${r.problems.join("\n  ")}`);
  return r.spec;
}

function tools() {
  const chrome = process.env.CHROME_PATH || MAC_CHROME;
  if (!existsSync(chrome))
    fail(`no Chrome at ${chrome}. Set CHROME_PATH to a Chrome or Chromium.`);
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
  } catch {
    fail("ffmpeg isn't on PATH (brew install ffmpeg).");
  }
  return { chrome };
}

async function main() {
  const args = process.argv.slice(2);
  const outAt = args.indexOf("--out");
  const specPath = args.find(
    (a, i) => !a.startsWith("--") && (outAt < 0 || i !== outAt + 1),
  );
  if (!specPath) fail("usage: pnpm reel:render <spec.json> [--out <dir>]");
  let specFile: string;
  let out: string;
  try {
    specFile = mustBeInside(SPECS, specPath, "the spec");
  } catch (e) {
    fail((e as Error).message);
  }
  const spec = await loadSpec(specFile);
  try {
    out = mustBeInside(
      RENDERS,
      outAt >= 0 ? args[outAt + 1] : join(RENDERS, spec.id),
      "--out",
    );
  } catch (e) {
    fail((e as Error).message);
  }
  const problems = renderProblems(spec, isIconName);
  if (problems.length)
    fail(`the spec isn't ready to render:\n  ${problems.join("\n  ")}`);
  // A list or pairing reel is an overlay over B-roll: its own renderer.
  if (spec.kind === "list" || spec.kind === "pairing") {
    const { renderList } = await import("./render-list");
    return renderList(spec, out);
  }
  // A doodle drawn more than twice reads as a pattern, not a picture.
  const counts = new Map<string, number>();
  for (const i of spec.items)
    for (const name of [i.icon, i.icon2].filter(Boolean) as string[])
      counts.set(name, (counts.get(name) ?? 0) + 1);
  for (const [name, n] of counts)
    if (n > 2)
      console.warn(
        `warning: the "${name}" doodle is on ${n} cards; pick another for some (preview at /icons)`,
      );
  const { chrome } = tools();

  const dir = join(out, "frames");
  // Nothing from an older render survives a failed one: publish only
  // trusts a render.json written after a clean, finished encode.
  for (const old of ["render.json", "reel.mp4", "cover.png", "sheet.png"])
    rmSync(join(out, old), { force: true });
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  const all = frames(spec);
  const browser = await chromium.launch({ executablePath: chrome });
  const unique: string[] = [];
  try {
    const page = await browser.newPage({
      viewport: { width: 1080, height: 1920 },
    });
    await page.goto(`file://${join(HERE, "frame.html")}`);
    await page.evaluate(
      ([s, i]) =>
        (
          window as unknown as {
            setup: (a: unknown, b: unknown) => Promise<void>;
          }
        ).setup(s, i),
      [spec, iconMarkup(iconNames(spec))] as const,
    );
    const shoot = async (f: Frame, file: string) => {
      const p = await page.evaluate(
        (st) =>
          (
            window as unknown as { draw: (a: unknown) => Promise<string[]> }
          ).draw(st),
        f,
      );
      if (p.length) fail(`a line doesn't fit:\n  ${p.join("\n  ")}`);
      await page.screenshot({ path: file });
    };
    const cache = new Map<string, string>();
    for (let f = 0; f < all.length; f++) {
      const key = JSON.stringify(all[f]);
      const file = join(dir, `f${String(f).padStart(5, "0")}.png`);
      const hit = cache.get(key);
      if (hit) copyFileSync(hit, file);
      else {
        await shoot(all[f], file);
        cache.set(key, file);
        unique.push(file);
      }
    }
    await shoot(cover(spec), join(out, "cover.png"));
  } finally {
    await browser.close();
  }

  // Instagram's overlays: every distinct frame and the cover.
  const bad: string[] = [];
  for (const file of [...unique, join(out, "cover.png")]) {
    const { data, info } = await sharp(file)
      .raw()
      .toBuffer({ resolveWithObject: true });
    for (const z of inkInZones({
      data,
      width: info.width,
      channels: info.channels,
    }))
      bad.push(
        `${z.zone} zone: ink at ${z.x},${z.y} in ${file.split("/").pop()}`,
      );
  }

  // The review sheet: each hook, card and end, settled, zones shaded.
  const shade = Object.values(ZONES)
    .map(
      ([x0, y0, x1, y1]) =>
        `drawbox=x=${x0}:y=${y0}:w=${x1 - x0}:h=${y1 - y0}:color=red@0.18:t=fill`,
    )
    .join(",");
  const picks = settled(spec).filter((s) =>
    ["hook", "card", "end"].includes(s.beat.kind),
  );
  const inputs = picks.flatMap((s) => [
    "-i",
    join(dir, `f${String(s.frame).padStart(5, "0")}.png`),
  ]);
  const graph =
    picks.map((_, i) => `[${i}:v]${shade}[v${i}];`).join("") +
    picks.map((_, i) => `[v${i}]`).join("") +
    `hstack=inputs=${picks.length},scale=${400 * picks.length}:-1`;
  execFileSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    ...inputs,
    "-filter_complex",
    graph,
    join(out, "sheet.png"),
  ]);

  if (bad.length)
    fail(
      `ink under Instagram's overlays (see ${join(out, "sheet.png")}):\n  ${bad.slice(0, 12).join("\n  ")}`,
    );

  execFileSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-framerate",
    String(FPS),
    "-i",
    join(dir, "f%05d.png"),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "18",
    "-movflags",
    "+faststart",
    join(out, "reel.mp4"),
  ]);

  // Last, and only now: publish trusts these exact bytes.
  const summary = {
    id: spec.id,
    specHash: specHash(spec),
    seconds: all.length / FPS,
    frames: all.length,
    unique: unique.length,
    zones: "clean",
    files: {
      "reel.mp4": fileHash(readFileSync(join(out, "reel.mp4"))),
      "cover.png": fileHash(readFileSync(join(out, "cover.png"))),
    },
    beats: settled(spec).map(
      (s) => `${s.beat.kind}${"n" in s.beat ? s.beat.n : ""}:${s.frame}`,
    ),
  };
  writeFileSync(
    join(out, "render.json"),
    JSON.stringify(summary, null, 2) + "\n",
  );
  // The frames are encoded: they'd only fill the disk.
  rmSync(dir, { recursive: true, force: true });
  console.log(
    `${spec.id}: ${summary.seconds} s, ${summary.unique} distinct frames, zones clean\n` +
      `  ${join(out, "reel.mp4")}\n  ${join(out, "cover.png")}\n  ${join(out, "sheet.png")}\n` +
      `  settled frames: ${summary.beats.join(" ")}`,
  );
}

await main();
