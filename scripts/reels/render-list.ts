/**
 * Renders a list reel ("This weekend with kids", docs/reels.md "The list
 * reel") or a pairing reel ("The pairing reel"); render.mts hands a spec
 * of kind "list" or "pairing" here. Both are the same overlay over the
 * same B-roll, drawn by the same template's own screens.
 *
 * The overlay (list.html: the header, the paper panel, the pages, the
 * hook and end card) is screenshotted in Chrome as transparent PNGs, one
 * per distinct frame. ffmpeg builds the backdrop from the B-roll
 * manifest (REELS_BROLL_DIR, default ~/park-roulette-data/broll: only
 * clips with approved: true, and only those whose `season` fits: "any"
 * for the pairing reel, the weekend's months for the list reel, falling
 * back to "any"): one clip for the whole reel, turning over
 * by ISO week, at its real speed (no slow-down, no push: those made the
 * frames tick). A reel longer than its clip loops it: each copy
 * cross-fades its head over the last one's tail (0.7 s), so no frame is
 * repeated and no seam stutters. Then it lays the overlay on top.
 *
 * Writes reel.mp4 (H.264 high, yuv420p, 30 fps, 1080 x 1920, +faststart,
 * with a silent AAC track: see below), cover.png (solid paper, for the
 * profile grid), sheet.png (each beat's settled frame as encoded, outside
 * the safe zone shaded red) and render.json (the same contract as every
 * reel: publish trusts its hashes). Refuses ink outside the safe zone
 * (x 96..904, y 262..1556) on any overlay frame, and a page, name or line
 * that doesn't fit.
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
import { homedir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { fileHash, specHash } from "../../src/lib/reels/publish";
import {
  brollClip,
  brollCuts,
  brollLoop,
  listMonths,
  seasonalClips,
  COVER_SAFE,
  LIST_SAFE,
  listView,
} from "../../src/lib/reels/list-format";
import { pairingView } from "../../src/lib/reels/pairing";
import type { ReelSpec } from "../../src/lib/reels/spec";
import {
  cover,
  FPS,
  type Frame,
  frames,
  plan,
  sec,
  settled,
} from "../../src/lib/reels/timeline";
import { inkOutside, opaqueOutside } from "../../src/lib/reels/zones";
import { iconMarkup, iconNames } from "./icons";
import { openList } from "./list-chrome";

/** Seconds each loop of the clip cross-fades into the next. */
const SEAM = 0.7;

/** Seconds a clip must last, at least (its loop seams take 0.7 s). */
const MIN_CLIP = 1;

/** A clip's video length in seconds (its video stream, not the container). */
function seconds(file: string): number {
  let out = "";
  try {
    out = execFileSync("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=duration",
      "-of",
      "default=nw=1:nk=1",
      file,
    ])
      .toString()
      .trim();
  } catch (e) {
    fail(`ffprobe can't read ${file}: ${(e as Error).message}`);
  }
  const s = Number(out);
  if (!Number.isFinite(s) || s <= 0)
    fail(`${file} has no video stream with a length ("${out}")`);
  if (s < MIN_CLIP)
    fail(
      `${file} is ${s.toFixed(2)} s: a B-roll clip needs ${MIN_CLIP} s or more`,
    );
  return s;
}

/** What ffprobe says reel.mp4 is: its frames, size and whether it has audio. */
function probe(file: string) {
  const json = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-count_frames",
      "-show_entries",
      "stream=codec_type,width,height,nb_read_frames",
      "-of",
      "json",
      file,
    ]).toString(),
  ) as {
    streams?: {
      codec_type?: string;
      width?: number;
      height?: number;
      nb_read_frames?: string;
    }[];
  };
  const streams = json.streams ?? [];
  const v = streams.find((x) => x.codec_type === "video");
  return {
    frames: Number(v?.nb_read_frames ?? 0),
    width: v?.width ?? 0,
    height: v?.height ?? 0,
    audio: streams.some((x) => x.codec_type === "audio"),
  };
}

function fail(msg: string): never {
  console.error(`\nreel:render: ${msg}`);
  process.exit(1);
}

type Clip = {
  id: string;
  file: string;
  approved?: boolean;
  /** "any" (or none), "summer", "winter" or a month list (lib/season.ts). */
  season?: unknown;
};

/** The approved clips in the manifest, each one there on disk. */
function brollClips(): { dir: string; clips: Clip[] } {
  const dir =
    process.env.REELS_BROLL_DIR || join(homedir(), "park-roulette-data/broll");
  let manifest: { clips?: Clip[] };
  try {
    manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  } catch (e) {
    fail(
      `no readable B-roll manifest at ${join(dir, "manifest.json")} (set REELS_BROLL_DIR): ${(e as Error).message}`,
    );
  }
  if (!Array.isArray(manifest?.clips) || !manifest.clips.length)
    fail(`the B-roll manifest at ${join(dir, "manifest.json")} lists no clips`);
  const clips = manifest.clips.filter(
    (c) =>
      c.approved === true &&
      typeof c.id === "string" &&
      typeof c.file === "string" &&
      !c.file.includes("/") &&
      existsSync(join(dir, c.file)),
  );
  if (!clips.length)
    fail(
      `none of the clips in ${dir}/manifest.json is approved: true and there on disk`,
    );
  return { dir, clips };
}

const pad = (f: number) => `f${String(f).padStart(5, "0")}.png`;

export async function renderList(spec: ReelSpec, out: string) {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
  } catch {
    fail("ffmpeg isn't on PATH (brew install ffmpeg).");
  }
  const { dir: brollDir, clips } = brollClips();

  const dir = join(out, "frames");
  // Nothing from an older render survives a failed one.
  for (const old of ["render.json", "reel.mp4", "cover.png", "sheet.png"])
    rmSync(join(out, old), { force: true });
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  const all = frames(spec);
  const unique: string[] = [];
  let browser;
  let failed: string | null = null;
  try {
    const opened = await openList();
    browser = opened.browser;
    const page = opened.page;
    await page.evaluate(
      ([v, i]) =>
        (
          window as unknown as {
            setup: (a: unknown, b: unknown) => Promise<void>;
          }
        ).setup(v, i),
      [
        spec.kind === "pairing" ? pairingView(spec) : listView(spec),
        iconMarkup(iconNames(spec)),
      ] as const,
    );
    const shoot = async (f: Frame, file: string, clear: boolean) => {
      const p = await page.evaluate(
        (st) =>
          (
            window as unknown as { draw: (a: unknown) => Promise<string[]> }
          ).draw(st),
        f,
      );
      if (p.length) throw new Error(`a page doesn't fit:\n  ${p.join("\n  ")}`);
      await page.screenshot({ path: file, omitBackground: clear });
    };
    const cache = new Map<string, string>();
    for (let f = 0; f < all.length; f++) {
      const key = JSON.stringify(all[f]);
      const file = join(dir, pad(f));
      const hit = cache.get(key);
      if (hit) copyFileSync(hit, file);
      else {
        await shoot(all[f], file, true);
        cache.set(key, file);
        unique.push(file);
      }
    }
    await shoot(cover(spec), join(out, "cover.png"), false);
  } catch (e) {
    failed = (e as Error).message;
  } finally {
    // Chrome closes before anything exits.
    await browser?.close();
  }
  if (failed) fail(failed);

  // Ink only in the safe zone: every distinct overlay frame (the video
  // underneath isn't ink), and the cover inside the grid's 3:4 crop.
  const bad: string[] = [];
  for (const file of unique) {
    const { data, info } = await sharp(file)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const at = opaqueOutside(
      { data, width: info.width, channels: info.channels },
      info.height,
      LIST_SAFE,
    );
    if (at) bad.push(`ink at ${at.x},${at.y} in ${file.split("/").pop()}`);
  }
  {
    const { data, info } = await sharp(join(out, "cover.png"))
      .raw()
      .toBuffer({ resolveWithObject: true });
    const at = inkOutside(
      { data, width: info.width, channels: info.channels },
      info.height,
      COVER_SAFE,
    );
    if (at) bad.push(`cover: ink at ${at.x},${at.y}, outside the grid's crop`);
  }
  if (bad.length)
    fail(`ink outside the safe zone:\n  ${bad.slice(0, 12).join("\n  ")}`);

  // The backdrop: the week's one clip, at real speed, looped by
  // cross-fading its head over its tail when the reel outlasts it. Only
  // clips that look right: "any" ones for the evergreen pairing reel, in
  // season on the weekend's days for the list reel (seasonalClips).
  const picked = seasonalClips(
    clips,
    spec.kind === "pairing" ? "evergreen" : listMonths(spec.week ?? ""),
  );
  if (picked.note) console.warn(`reel:render: ${picked.note}`);
  const ids = picked.ids;
  const total = all.length;
  const fileOf = (id: string) =>
    join(brollDir, clips.find((c) => c.id === id)!.file);
  // The list reel: one clip, looped by cross-fading (brollLoop). The
  // pairing reel: a cut to the next approved clip on each card's deal
  // (brollCuts), the end card back on the hook's clip for the replay.
  const cuts =
    spec.kind === "pairing"
      ? brollCuts(
          ids,
          spec.week ?? "",
          plan(spec).map((b) => sec(b.s)),
        )
      : null;
  const clip = cuts ? cuts[0].clip : brollClip(ids, spec.week ?? "");
  const clipFile = fileOf(clip);
  const starts = cuts
    ? [0]
    : brollLoop(
        // A frame short of its length: the last frame is never a held one.
        seconds(clipFile) - 1 / FPS,
        total / FPS,
        SEAM,
      );
  const backdrop = cuts
    ? cuts.flatMap((c) => {
        const len = seconds(fileOf(c.clip));
        const need = c.frames / FPS;
        // A clip used again starts later in (one card's length on, while
        // it has room), so the same frames never come back.
        const start = Math.max(0, Math.min(c.copy * need, len - need - 0.1));
        return [
          // A clip shorter than its card loops (none is, today).
          ...(len < need ? ["-stream_loop", "-1"] : []),
          ...(start > 0 ? ["-ss", start.toFixed(3)] : []),
          "-i",
          fileOf(c.clip),
        ];
      })
    : ["-i", clipFile];
  const nb = cuts ? cuts.length : 1;
  const inputs = [
    ...backdrop,
    "-framerate",
    String(FPS),
    "-i",
    join(dir, "f%05d.png"),
    // Instagram's Audio API refuses a video with no audio stream (REELS
    // containers with audio_configuration fail with ERROR 2207082), and
    // takes one with a silent AAC track: Instagram's music replaces it.
    "-f",
    "lavfi",
    "-t",
    String(total / FPS),
    "-i",
    "anullsrc=r=44100:cl=stereo",
  ];
  const norm = `settb=1/${FPS},setpts=N`;
  // Constant 30 fps, timestamps from 0: every frame once, in order. Any
  // clip fills the frame: scaled to cover 1080 x 1920, then cropped.
  const fit = `fps=${FPS},scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920,setsar=1,format=yuv420p,setpts=PTS-STARTPTS`;
  let back: string[];
  if (cuts)
    back = [
      ...cuts.map(
        (c, i) =>
          `[${i}:v]${fit}${c.mirror ? ",hflip" : ""},trim=end_frame=${c.frames},${norm}[s${i}]`,
      ),
      `${cuts.map((_, i) => `[s${i}]`).join("")}concat=n=${cuts.length}:v=1:a=0,trim=end_frame=${total},${norm}[bg]`,
    ];
  else {
    const copies = starts.map((_, i) => `[c${i}]`).join("");
    const seams = starts.slice(1).map((at, k) => {
      const from = k ? `[x${k}]` : "[c0]";
      return `${from}[c${k + 1}]xfade=transition=fade:duration=${SEAM}:offset=${at.toFixed(4)}[x${k + 1}]`;
    });
    const joined = starts.length > 1 ? `[x${starts.length - 1}]` : "[c0]";
    back = [
      `[0:v]${fit}${starts.length > 1 ? `,split=${starts.length}${copies}` : "[c0]"}`,
      ...seams,
      `${joined}trim=end_frame=${total},${norm}[bg]`,
    ];
  }
  const graph = [
    ...back,
    `[${nb}:v]${norm}[o]`,
    `[bg][o]overlay=0:0:format=auto,format=yuv420p[v]`,
  ].join(";");
  const audio = nb + 1;
  try {
    execFileSync("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      ...inputs,
      "-filter_complex",
      graph,
      "-map",
      "[v]",
      "-map",
      `${audio}:a`,
      "-frames:v",
      String(total),
      "-r",
      String(FPS),
      "-c:v",
      "libx264",
      "-profile:v",
      "high",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "18",
      "-maxrate",
      "12M",
      "-bufsize",
      "24M",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-shortest",
      "-movflags",
      "+faststart",
      join(out, "reel.mp4"),
    ]);
  } catch (e) {
    fail(`ffmpeg couldn't make the reel: ${(e as Error).message}`);
  }
  // Only a whole reel goes out: every frame, full size, with its track.
  const made = probe(join(out, "reel.mp4"));
  if (
    made.frames !== total ||
    made.width !== 1080 ||
    made.height !== 1920 ||
    !made.audio
  ) {
    rmSync(join(out, "reel.mp4"), { force: true });
    fail(
      `reel.mp4 isn't whole: ${made.frames} of ${total} frames, ${made.width} x ${made.height}, ${made.audio ? "with" : "no"} audio track`,
    );
  }

  // The review sheet: each beat's settled frame as encoded (B-roll and
  // all), outside the safe zone shaded red.
  const picks = settled(spec);
  const [x0, y0, x1, y1] = LIST_SAFE;
  const shade = [
    [0, 0, 1080, y0],
    [0, y1, 1080, 1920 - y1],
    [0, y0, x0, y1 - y0],
    [x1, y0, 1080 - x1, y1 - y0],
  ]
    .map(
      ([x, y, w, h]) =>
        `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=red@0.15:t=fill`,
    )
    .join(",");
  execFileSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-i",
    join(out, "reel.mp4"),
    "-vf",
    `select='${picks.map((p) => `eq(n\\,${p.frame})`).join("+")}',${shade},tile=${picks.length}x1,scale=${400 * picks.length}:-1`,
    "-frames:v",
    "1",
    "-fps_mode",
    "passthrough",
    join(out, "sheet.png"),
  ]);

  // Last, and only now: publish trusts these exact bytes.
  const summary = {
    id: spec.id,
    kind: spec.kind,
    specHash: specHash(spec),
    seconds: total / FPS,
    frames: total,
    unique: unique.length,
    zones: "clean",
    files: {
      "reel.mp4": fileHash(readFileSync(join(out, "reel.mp4"))),
      "cover.png": fileHash(readFileSync(join(out, "cover.png"))),
    },
    broll: cuts ? [...new Set(cuts.map((c) => c.clip))].join(" ") : clip,
    brollLoops: starts.length,
    pages: (spec.pages ?? []).map((p) => p.items.length),
    pairs: spec.kind === "pairing" ? spec.items.length : undefined,
    beats: picks.map(
      (s) => `${s.beat.kind}${"n" in s.beat ? s.beat.n : ""}:${s.frame}`,
    ),
  };
  writeFileSync(
    join(out, "render.json"),
    JSON.stringify(summary, null, 2) + "\n",
  );
  rmSync(dir, { recursive: true, force: true });
  console.log(
    `${spec.id}: ${summary.seconds} s, ${spec.kind === "pairing" ? `${spec.items.length} pairs` : `${summary.pages.length} pages (${summary.pages.join(" + ")} events)`}, ${summary.unique} distinct frames, zones clean\n` +
      `  B-roll: ${summary.broll} (${cuts ? `a cut on each card` : starts.length > 1 ? `looped ${starts.length} times` : "once"})\n` +
      `  ${join(out, "reel.mp4")}\n  ${join(out, "cover.png")}\n  ${join(out, "sheet.png")}\n` +
      `  settled frames: ${summary.beats.join(" ")}`,
  );
}
