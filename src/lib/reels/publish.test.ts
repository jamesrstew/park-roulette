import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { Feedback } from "./package";
import { type PublishDeps, publishReel, specHash } from "./publish";
import { parseSpec, type ReelSpec } from "./spec";

const raw = JSON.parse(
  readFileSync(
    join(__dirname, "../../../scripts/reels/specs/2026-11-favorites.json"),
    "utf8",
  ),
);
const parsed = parseSpec(raw);
if (!parsed.ok) throw new Error("approved spec doesn't parse");
const SPEC = parsed.spec;

function deps(
  o: {
    stored?: { version: number; feedback: Feedback; spec: unknown } | null;
    summary?: Partial<{ id: string; specHash: string; zones: unknown }>;
  } = {},
) {
  const logs: string[] = [];
  const d = {
    readFile: vi.fn(async () => new Uint8Array([1, 2, 3])),
    readSummary: vi.fn(async () => ({
      id: SPEC.id,
      specHash: specHash(SPEC),
      zones: "clean",
      ...o.summary,
    })),
    state: vi.fn(async () => o.stored ?? null),
    upload: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    upsert: vi.fn(async () => ({
      replaced: o.stored
        ? [
            `reels/${SPEC.id}/park-roulette-${SPEC.id}-v1.mp4`,
            `reels/${SPEC.id}/park-roulette-${SPEC.id}-cover-v1.png`,
          ]
        : [],
    })),
    send: vi.fn(async () => true),
    log: (l: string) => logs.push(l),
  } satisfies PublishDeps;
  return { d, logs };
}

const base = {
  spec: raw,
  outDir: "/tmp/reel",
  site: "https://parkroulette.quest",
  isIcon: () => true,
  now: new Date("2026-11-29T12:00:00Z"),
};

describe("publishing a reel", () => {
  it("a dry run uploads, deletes and emails nothing, and prints the email", async () => {
    const { d, logs } = deps();
    const r = await publishReel({ ...base, dryRun: true, writeDb: false }, d);
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.remove).not.toHaveBeenCalled();
    expect(d.send).not.toHaveBeenCalled();
    expect(d.upsert).not.toHaveBeenCalled();
    expect(r).toMatchObject({
      emailed: false,
      wroteDb: false,
      version: 1,
      updated: false,
    });
    const printed = logs.join("\n");
    expect(printed).toContain(
      "Subject: Your reel is ready: Our family's favorite parks in Bend",
    );
    expect(printed).toContain(
      "https://parkroulette.quest/admin/reels/2026-11-favorites",
    );
    expect(printed).toContain(
      "#1 Quail Park: Half the park is still wild forest. Don't tell everyone.",
    );
  });

  it("a dry run against a local database writes the row (to look at in dev)", async () => {
    const { d } = deps();
    await publishReel({ ...base, dryRun: true, writeDb: true }, d);
    expect(d.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        week: "2026-11-30",
        version: 1,
        videoPath:
          "reels/2026-11-favorites/park-roulette-2026-11-favorites-v1.mp4",
        coverPath:
          "reels/2026-11-favorites/park-roulette-2026-11-favorites-cover-v1.png",
      }),
    );
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.send).not.toHaveBeenCalled();
  });

  it("publishes: uploads both files privately, then emails James", async () => {
    const { d } = deps();
    const r = await publishReel({ ...base, dryRun: false, writeDb: false }, d);
    expect(d.upload).toHaveBeenCalledWith(
      r.paths.video,
      expect.any(Uint8Array),
      "video/mp4",
    );
    expect(d.upload).toHaveBeenCalledWith(
      r.paths.cover,
      expect.any(Uint8Array),
      "image/png",
    );
    expect(d.send).toHaveBeenCalledOnce();
    expect(r.emailed).toBe(true);
  });

  it("a re-publish bumps the version, replaces the old files and says Updated", async () => {
    const old: ReelSpec = structuredClone(SPEC);
    old.items.find((i) => i.n === 2)!.say = "Old line\nabout trains.";
    const { d } = deps({
      stored: {
        version: 1,
        spec: old,
        feedback: {
          "1": { ok: true, note: "" },
          "2": { ok: false, note: "Our kids love the tree house more" },
        },
      },
    });
    const r = await publishReel({ ...base, dryRun: false, writeDb: false }, d);
    expect(r.version).toBe(2);
    expect(r.paths.video).toMatch(/-v2\.mp4$/);
    expect(d.remove).toHaveBeenCalledWith([
      "reels/2026-11-favorites/park-roulette-2026-11-favorites-v1.mp4",
      "reels/2026-11-favorites/park-roulette-2026-11-favorites-cover-v1.png",
    ]);
    // The unchanged #1 keeps its check; the rewritten #2 starts fresh.
    expect(d.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ feedback: { "1": { ok: true, note: "" } } }),
    );
    expect(r.email.subject).toBe(
      "Updated reel: Our family's favorite parks in Bend",
    );
    expect(r.email.text).toContain("I fixed the lines you flagged (#2)");
  });

  it("won't re-send a line James flagged until it's rewritten", async () => {
    const stored = {
      version: 1,
      spec: SPEC,
      feedback: { "2": { ok: false, note: "We go for the tree house" } },
    };
    await expect(
      publishReel(
        { ...base, dryRun: false, writeDb: false },
        deps({ stored }).d,
      ),
    ).rejects.toThrow(/#2 \("We go for the tree house"\).*rewrite it first/);
    const { d } = deps({ stored });
    const r = await publishReel(
      { ...base, dryRun: false, writeDb: false, keepFlagged: true },
      d,
    );
    expect(r.email.text).toContain("Here's a new version.");
    expect(d.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ feedback: stored.feedback }),
    );
  });

  it("refuses a spec that isn't the one rendered, or a dirty render", async () => {
    await expect(
      publishReel(
        { ...base, dryRun: true, writeDb: false },
        deps({ summary: { specHash: "0000" } }).d,
      ),
    ).rejects.toThrow(/re-render/);
    await expect(
      publishReel(
        { ...base, dryRun: true, writeDb: false },
        deps({ summary: { zones: ["top"] } }).d,
      ),
    ).rejects.toThrow(/overlays/);
    const unfinished = structuredClone(raw);
    unfinished.items[0].say = "";
    await expect(
      publishReel(
        { ...base, spec: unfinished, dryRun: true, writeDb: false },
        deps().d,
      ),
    ).rejects.toThrow(/say is empty/);
  });
});
