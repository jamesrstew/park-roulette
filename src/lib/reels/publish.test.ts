import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { planRepublish, RepublishError, type Stored } from "./package";
import {
  fileHash,
  type PublishDeps,
  publishGuard,
  publishReel,
  renderProblem,
  type RenderSummary,
  specHash,
} from "./publish";
import { parseSpec, type ReelSpec } from "./spec";
import { fixtureSpec } from "./__fixtures__/list-week";

const raw = JSON.parse(
  readFileSync(
    join(__dirname, "../../../scripts/reels/specs/2026-11-favorites.json"),
    "utf8",
  ),
);
const parsed = parseSpec(raw);
if (!parsed.ok) throw new Error("approved spec doesn't parse");
const SPEC = parsed.spec;
const VIDEO = new Uint8Array([1, 2, 3]);
const COVER = new Uint8Array([4, 5]);
const TAG = "0a1b2c3d";
const V1 = `reels/${SPEC.id}/park-roulette-${SPEC.id}-v1-${TAG}.mp4`;
const C1 = `reels/${SPEC.id}/park-roulette-${SPEC.id}-cover-v1-${TAG}.png`;

function deps(
  o: {
    stored?: Stored | null;
    summary?: Partial<RenderSummary>;
    upsertFails?: boolean;
    /** What the locked upsert decided was rewritten. */
    rewrote?: number[];
  } = {},
) {
  const logs: string[] = [];
  const d = {
    readFile: vi.fn(async (p: string) => (p.endsWith(".mp4") ? VIDEO : COVER)),
    readSummary: vi.fn(async (): Promise<RenderSummary> => ({
      id: SPEC.id,
      specHash: specHash(SPEC),
      zones: "clean",
      files: { "reel.mp4": fileHash(VIDEO), "cover.png": fileHash(COVER) },
      ...o.summary,
    })),
    state: vi.fn(async () => o.stored ?? null),
    upload: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    upsert: vi.fn(async () => {
      if (o.upsertFails) throw new RepublishError("changed while publishing");
      return {
        replaced: o.stored ? [V1, C1] : [],
        version: (o.stored?.version ?? 0) + 1,
        rewrote: o.rewrote ?? [],
      };
    }),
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
  tag: TAG,
};
const real = { ...base, dryRun: false, writeDb: false };
const stored = (o: Partial<Stored> = {}): Stored => ({
  version: 1,
  status: "ready",
  spec: SPEC,
  feedback: {},
  ...o,
});

describe("publishing a reel", () => {
  it("a dry run uploads, deletes and emails nothing, and prints the email", async () => {
    const { d, logs } = deps();
    const r = await publishReel({ ...base, dryRun: true, writeDb: false }, d);
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.remove).not.toHaveBeenCalled();
    expect(d.send).not.toHaveBeenCalled();
    expect(d.upsert).not.toHaveBeenCalled();
    expect(r).toMatchObject({ emailed: false, wroteDb: false, version: 1 });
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
    // James never runs a command: none in his email.
    expect(printed).not.toMatch(/pnpm|tsx|vercel/);
  });

  it("a dry run against a local database writes the row (to look at in dev)", async () => {
    const { d } = deps();
    await publishReel({ ...base, dryRun: true, writeDb: true }, d);
    expect(d.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        week: "2026-11-30",
        expectedVersion: null,
        videoPath: V1,
        coverPath: C1,
      }),
    );
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.send).not.toHaveBeenCalled();
  });

  it("publishes: uploads the rendered bytes privately, then emails James", async () => {
    const { d } = deps();
    const r = await publishReel(real, d);
    expect(d.upload).toHaveBeenCalledWith(r.paths.video, VIDEO, "video/mp4");
    expect(d.upload).toHaveBeenCalledWith(r.paths.cover, COVER, "image/png");
    expect(d.send).toHaveBeenCalledOnce();
    // One key per version, so a retried email reaches James once.
    expect(d.send).toHaveBeenCalledWith(
      expect.anything(),
      `reel-${r.id}-v${r.version}`,
    );
    expect(r.emailed).toBe(true);
  });

  it("a re-publish bumps the version, replaces the old files and says what it fixed", async () => {
    const old: ReelSpec = structuredClone(SPEC);
    old.items.find((i) => i.n === 2)!.say = "Old line\nabout trains.";
    const { d } = deps({
      rewrote: [2],
      stored: stored({
        spec: old,
        feedback: {
          "1": { ok: true, note: "" },
          "2": { ok: false, note: "Our kids love the tree house more" },
        },
      }),
    });
    const r = await publishReel(real, d);
    expect(r.version).toBe(2);
    expect(r.paths.video).toMatch(/-v2-0a1b2c3d\.mp4$/);
    expect(d.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ expectedVersion: 1 }),
    );
    expect(d.remove).toHaveBeenCalledWith([V1, C1]);
    expect(r.email.subject).toBe(
      "Updated reel: Our family's favorite parks in Bend",
    );
    expect(r.email.text).toContain("I fixed the lines you flagged (#2)");
  });

  it("if the row can't be written, the new files come back out", async () => {
    const { d } = deps({ stored: stored(), upsertFails: true });
    await expect(publishReel(real, d)).rejects.toThrow(/changed while/);
    const v2 = [
      `reels/${SPEC.id}/park-roulette-${SPEC.id}-v2-${TAG}.mp4`,
      `reels/${SPEC.id}/park-roulette-${SPEC.id}-cover-v2-${TAG}.png`,
    ];
    expect(d.remove).toHaveBeenCalledWith(v2);
    expect(d.send).not.toHaveBeenCalled();
  });

  it("refuses a posted reel, or an unchanged flagged line, before uploading", async () => {
    const posted = deps({ stored: stored({ status: "posted" }) });
    await expect(publishReel(real, posted.d)).rejects.toThrow(
      /already posted.*--force-posted/,
    );
    expect(posted.d.upload).not.toHaveBeenCalled();
    const forced = deps({ stored: stored({ status: "posted" }) });
    await publishReel({ ...real, forcePosted: true }, forced.d);
    expect(forced.d.upload).toHaveBeenCalled();

    const flag = { "2": { ok: false, note: "We go for the tree house" } };
    const f = deps({ stored: stored({ feedback: flag }) });
    await expect(publishReel(real, f.d)).rejects.toThrow(
      /#2 \("We go for the tree house"\).*rewrite it first/,
    );
    expect(f.d.upload).not.toHaveBeenCalled();
    const kept = deps({ stored: stored({ feedback: flag }) });
    const r = await publishReel({ ...real, keepFlagged: true }, kept.d);
    expect(r.email.text).toContain("Here's a new version.");
  });

  it("refuses a render that isn't this spec's, isn't clean, or isn't these bytes", async () => {
    const dry = { ...base, dryRun: true, writeDb: false };
    await expect(
      publishReel(dry, deps({ summary: { specHash: "0000" } }).d),
    ).rejects.toThrow(/re-render/);
    await expect(
      publishReel(dry, deps({ summary: { zones: ["top"] } }).d),
    ).rejects.toThrow(/overlays/);
    await expect(
      publishReel(
        dry,
        deps({ summary: { files: { "reel.mp4": "x", "cover.png": "y" } } }).d,
      ),
    ).rejects.toThrow(/isn't the file that render made/);
    await expect(
      publishReel(dry, deps({ summary: { files: undefined } }).d),
    ).rejects.toThrow(/isn't the file/);
    const unfinished = structuredClone(raw);
    unfinished.items[0].say = "";
    await expect(
      publishReel({ ...dry, spec: unfinished }, deps().d),
    ).rejects.toThrow(/say is empty/);
  });

  it("refuses a week that isn't a real Monday, before anything", async () => {
    for (const week of ["2026-12-01", "2026-02-30", "next week"]) {
      const { d } = deps();
      await expect(
        publishReel({ ...real, spec: { ...raw, week } }, d),
      ).rejects.toThrow(/Monday/);
      expect(d.upload).not.toHaveBeenCalled();
      expect(d.readSummary).not.toHaveBeenCalled();
    }
  });
});

describe("the publish guard", () => {
  const env = {
    databaseUrl: "postgres://u:p@db.railway.app:5432/railway",
    blobToken: "vercel_blob_rw_x_y",
    resendKey: "re_x",
  };
  it("a real publish never goes to a local database", () => {
    expect(publishGuard({ ...env, dryRun: false })).toBeNull();
    for (const url of [
      "postgres://postgres@localhost:5544/park_roulette",
      "postgresql://postgres@127.0.0.1/db",
      "postgres://[::1]/db",
    ])
      expect(publishGuard({ ...env, dryRun: false, databaseUrl: url })).toMatch(
        /local database/,
      );
    expect(
      publishGuard({
        dryRun: true,
        databaseUrl: "postgres://localhost/x",
        blobToken: undefined,
        resendKey: undefined,
      }),
    ).toBeNull();
  });
  it("needs the store and Resend", () => {
    expect(
      publishGuard({ ...env, dryRun: false, blobToken: undefined }),
    ).toMatch(/BLOB/);
    expect(
      publishGuard({ ...env, dryRun: false, resendKey: undefined }),
    ).toMatch(/RESEND/);
    expect(
      publishGuard({ ...env, dryRun: false, databaseUrl: undefined }),
    ).toMatch(/DATABASE_URL/);
  });
});

describe("planRepublish", () => {
  it("a new reel is version 1 with nothing carried over", () => {
    expect(planRepublish(null, SPEC)).toEqual({
      version: 1,
      feedback: {},
      rewrote: [],
    });
  });
  it("keeps verdicts on unchanged lines and names the rewritten ones", () => {
    const old: ReelSpec = structuredClone(SPEC);
    old.items.find((i) => i.n === 3)!.say = "Old\nline.";
    expect(
      planRepublish(
        stored({
          version: 4,
          spec: old,
          feedback: {
            "1": { ok: true, note: "" },
            "3": { ok: false, note: "Nope" },
          },
        }),
        SPEC,
      ),
    ).toEqual({
      version: 5,
      feedback: { "1": { ok: true, note: "" } },
      rewrote: [3],
    });
  });
});

describe("blob paths", () => {
  it("every publish gets its own files, so racing publishes never share one", async () => {
    const a = deps();
    const b = deps();
    const one = await publishReel({ ...real, tag: undefined }, a.d);
    const two = await publishReel({ ...real, tag: undefined }, b.d);
    expect(one.paths.video).toMatch(/-v1-[0-9a-f]{8}\.mp4$/);
    expect(one.paths.video).not.toBe(two.paths.video);
    expect(one.paths.cover).not.toBe(two.paths.cover);
  });

  it("the email's fixes come from the locked upsert, not the early read", async () => {
    const { d } = deps({ stored: stored(), rewrote: [4] });
    const r = await publishReel(real, d);
    expect(r.email.text).toContain("I fixed the lines you flagged (#4)");
  });
});

describe("a weekend reel is checked against the stored events", () => {
  const wkRaw = JSON.parse(
    readFileSync(join(__dirname, "__fixtures__/weekend.json"), "utf8"),
  );
  const wk = parseSpec(wkRaw);
  if (!wk.ok) throw new Error("weekend fixture doesn't parse");
  const wkSpec = wk.spec;
  const wkDeps = () => {
    const { d } = deps();
    d.readSummary = vi.fn(async (): Promise<RenderSummary> => ({
      id: wkSpec.id,
      specHash: specHash(wkSpec),
      zones: "clean",
      files: { "reel.mp4": fileHash(VIDEO), "cover.png": fileHash(COVER) },
    }));
    return d;
  };

  it("a real publish refuses to go unchecked", async () => {
    await expect(
      publishReel({ ...real, spec: wkRaw }, wkDeps()),
    ).rejects.toThrow(/checked against the stored events/);
  });

  it("refuses chips that don't match the data, and uploads nothing", async () => {
    const d = {
      ...wkDeps(),
      eventProblems: vi.fn(async () => [
        '#1 Letters to Santa: when is "SAT 9 AM"; the data says "FRI to SUN"',
      ]),
    };
    await expect(publishReel({ ...real, spec: wkRaw }, d)).rejects.toThrow(
      /doesn't match the events data/,
    );
    expect(d.upload).not.toHaveBeenCalled();
  });

  it("publishes when the data agrees", async () => {
    const d = { ...wkDeps(), eventProblems: vi.fn(async () => []) };
    const r = await publishReel({ ...real, spec: wkRaw }, d);
    expect(r.emailed).toBe(true);
    expect(d.eventProblems).toHaveBeenCalledOnce();
  });
});

describe("a list reel's render", () => {
  it("must come from the list renderer", () => {
    const list = { ...SPEC, kind: "list" as const };
    const summary = (kind?: string): RenderSummary => ({
      id: SPEC.id,
      specHash: specHash(list),
      zones: "clean",
      ...(kind ? { kind } : {}),
    });
    expect(renderProblem(list, summary(), "out")).toMatch(/list render/);
    expect(renderProblem(list, summary("list"), "out")).toBeNull();
    // A countdown's render needs no kind.
    expect(
      renderProblem(SPEC, { ...summary(), specHash: specHash(SPEC) }, "out"),
    ).toBeNull();
  });
});

describe("publishing the weekly list reel (--auto)", () => {
  const list = fixtureSpec();
  const listDeps = () => {
    const { d, logs } = deps();
    d.readSummary.mockImplementation(async () => ({
      id: list.id,
      kind: "list",
      specHash: specHash(list),
      zones: "clean",
      files: { "reel.mp4": fileHash(VIDEO), "cover.png": fileHash(COVER) },
    }));
    return { d: { ...d, eventProblems: async () => [] }, logs, raw: d };
  };

  it("emails no one, needs no Resend key, and returns its Instagram post", async () => {
    const { d, logs, raw } = listDeps();
    raw.upsert.mockImplementation(async () => ({
      replaced: [],
      version: 1,
      rewrote: [],
      postId: 7,
    }));
    const r = await publishReel({ ...real, spec: list, auto: true }, d);
    expect(raw.send).not.toHaveBeenCalled();
    expect(r.emailed).toBe(false);
    expect(r.postId).toBe(7);
    expect(raw.upload).toHaveBeenCalledTimes(2);
    expect(logs.join("\n")).toMatch(/no email/);
    expect(
      publishGuard({
        dryRun: false,
        databaseUrl: "postgres://u:p@db.example.com:5432/x",
        blobToken: "t",
        resendKey: undefined,
        auto: true,
      }),
    ).toBeNull();
  });

  it("refuses a reel that isn't a list or pairing reel", async () => {
    const { d } = deps();
    await expect(publishReel({ ...real, auto: true }, d)).rejects.toThrow(
      /Only a list or pairing reel/,
    );
    expect(d.upsert).not.toHaveBeenCalled();
  });

  it("takes its files back out when the post can't be replaced", async () => {
    const { d, raw } = listDeps();
    raw.upsert.mockImplementation(async () => {
      throw new Error("this week's reel post (3) is creating");
    });
    await expect(
      publishReel({ ...real, spec: list, auto: true }, d),
    ).rejects.toThrow(/creating/);
    expect(raw.remove).toHaveBeenCalledTimes(1);
  });
});
