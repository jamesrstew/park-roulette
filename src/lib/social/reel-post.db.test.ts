import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureRows, fixtureSpec } from "@/lib/reels/__fixtures__/list-week";

/**
 * The weekly list reel on the social publisher (lib/reels/autopost.ts,
 * lib/social/store.ts reelStep) against a real (local) Postgres. Opt-in:
 * set TEST_DATABASE_URL. Meta is a stub that records every call; Blob
 * links are stubbed. Nothing ever reaches the real Instagram API.
 */
const URL_ = process.env.TEST_DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);

const alerts: { key: string; subject: string; text: string }[] = [];
vi.mock("@/lib/alerts", () => ({
  alertLater: (a: { key: string; subject: string; text: string }) =>
    alerts.push(a),
  sendAlert: async () => {},
}));
vi.mock("@/lib/photos", () => ({
  privateLink: async (p: string) => `https://blob.test/${p}?sig=1`,
}));

type Call = { method: string; path: string; body: URLSearchParams };
const calls: Call[] = [];
/** Each container's status, by id (default: FINISHED). */
const state = new Map<string, string>();
/** Containers whose status can't be read (Meta errors). */
const unreadable = new Set<string>();
let audioFails = false;
let quota = 1;
/** Runs while Meta's quota is read (mid-run, before the claim). */
let onQuota: (() => Promise<void>) | null = null;
let tracks: Record<string, unknown>[] = [];
const meta = async (u: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(u));
  const path = url.pathname.replace(/^\/v\d+\.\d+\//, "");
  const body = new URLSearchParams(String(init?.body ?? ""));
  calls.push({ method: init?.method ?? "GET", path, body });
  if (path.endsWith("/content_publishing_limit")) {
    await onQuota?.();
    return Response.json({ data: [{ quota_usage: quota }] });
  }
  if (path === "ig_audio")
    return audioFails
      ? Response.json(
          { error: { message: "nope", code: 100 } },
          { status: 400 },
        )
      : Response.json({ audio: tracks });
  if (path.endsWith("/media_publish")) return Response.json({ id: "IGREEL1" });
  if (path.endsWith("/media")) return Response.json({ id: `C${calls.length}` });
  if (path === "IGREEL1")
    return Response.json({
      permalink: "https://www.instagram.com/reel/ABC123/",
      timestamp: "2026-12-04T03:46:00+0000",
    });
  if (/^C\d+$/.test(path))
    return unreadable.has(path)
      ? Response.json({ error: { message: "oops", code: 1 } }, { status: 500 })
      : Response.json({ status_code: state.get(path) ?? "FINISHED" });
  return new Response("no", { status: 404 });
};
const fetchImpl = meta as unknown as typeof fetch;

const WEEK = "2026-11-30";
/**
 * Thursday, December 3, 2026, Pacific: 7:15 pm (the post is exactly 30
 * minutes out: not yet), 7:30 (its container), 7:45 (out), 8 pm.
 */
const T1915 = new Date("2026-12-04T03:15:00Z");
const T1930 = new Date("2026-12-04T03:30:00Z");
const T1945 = new Date("2026-12-04T03:45:00Z");
const T2000 = new Date("2026-12-04T04:00:00Z");
/** Over 2 hours after 7:45 pm. */
const TOO_LATE = new Date("2026-12-04T05:46:00Z");

/** Alerts about the reel. */
const reelAlerts = () => alerts.filter((a) => /reel/i.test(a.subject));
const creates = () =>
  calls.filter((c) => c.method === "POST" && c.path.endsWith("/media"));
const publishes = () => calls.filter((c) => c.path.endsWith("/media_publish"));

describe.skipIf(!local)(
  "the weekly reel on the publisher, against Postgres",
  () => {
    let social: typeof import("./store");
    let settings: typeof import("./settings");
    let reels: typeof import("@/lib/reels/store");
    let specHash: typeof import("@/lib/reels/publish").specHash;
    let q: (s: string) => Promise<Record<string, unknown>[]>;
    const spec = fixtureSpec();

    beforeAll(async () => {
      process.env.DATABASE_URL = URL_;
      process.env.IG_USER_ID = "17841400000000";
      social = await import("./store");
      settings = await import("./settings");
      reels = await import("@/lib/reels/store");
      specHash = (await import("@/lib/reels/publish")).specHash;
      const { db } = await import("@/db");
      const { sql } = await import("drizzle-orm");
      q = (s) =>
        db.execute(sql.raw(s)) as unknown as Promise<Record<string, unknown>[]>;
    });

    beforeEach(async () => {
      calls.length = 0;
      alerts.length = 0;
      state.clear();
      unreadable.clear();
      audioFails = false;
      quota = 1;
      onQuota = null;
      tracks = [
        {
          audio_id: "1111111111",
          title: "Christmas Remix",
          display_artist: "DJ",
          duration_in_ms: 120000,
          audio_type: "music",
        },
        {
          audio_id: "2222222222",
          title: "Happy Days",
          display_artist: "Giulio Cercato",
          duration_in_ms: 144000,
          audio_type: "music",
        },
      ];
      delete process.env.SOCIAL_PUBLISH;
      delete process.env.REELS_MODE;
      process.env.IG_ACCESS_TOKEN = "test-token";
      process.env.VERCEL_ENV = "production";
      await q(
        "truncate social_posts, reels, news_settings, kid_events restart identity cascade",
      );
      await q(
        `insert into news_settings (id, social_dry_run) values (1, false)`,
      );
      const { db } = await import("@/db");
      const { kidEvents } = await import("@/db/schema");
      await db.insert(kidEvents).values(
        fixtureRows().map((r) => ({
          slug: r.slug,
          kind: r.kind,
          seriesKey: r.slug,
          data: r.data,
          status: r.status,
          confirm: r.confirm,
          factsChangedAt: r.factsChangedAt,
        })),
      );
    });

    /** reel:publish --auto, as the Mac does it. */
    async function queueReel(o: { publishAt?: Date; version?: number } = {}) {
      const v = o.version ?? 1;
      return reels.upsertAutoReel({
        spec,
        week: WEEK,
        videoPath: `reels/${spec.id}/v${v}-t/reel.mp4`,
        coverPath: `reels/${spec.id}/v${v}-t/cover.png`,
        expectedVersion: v === 1 ? null : v - 1,
        keepFlagged: false,
        forcePosted: false,
        specHash: specHash(spec),
        seconds: 35,
        publishAt: o.publishAt,
      });
    }
    const post = async () =>
      (await q(`select * from social_posts where kind = 'reel'`))[0] as Record<
        string,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        any
      >;
    const reelRow = async () =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (await q(`select * from reels`))[0] as Record<string, any>;
    const setPostSql = (set: string) =>
      q(`update social_posts set ${set} where kind = 'reel'`);

    it("queues the reel for Thursday 7:45 pm, never emailed, and replaces it only while queued", async () => {
      const r = await queueReel();
      const p = await post();
      expect(p.status).toBe("queued");
      expect(p.slot_date).toBe("2026-12-03");
      expect(new Date(p.publish_at)).toEqual(T1945);
      expect(p.body).toMatchObject({
        reelId: spec.id,
        version: 1,
        video: `reels/${spec.id}/v1-t/reel.mp4`,
        specHash: specHash(spec),
      });
      const row = await reelRow();
      expect(row.auto).toBe(true);
      expect(row.emailed_at).not.toBeNull();
      expect(await reels.unemailedReels()).toEqual([]);
      expect(
        (await reels.unmatchedReels()).find((u) => u.id === spec.id),
      ).toBeUndefined();
      // James's Posted toggle doesn't touch an automatic reel.
      expect(await reels.setPosted(spec.id, true)).toBe(false);

      // A re-draft that changed: replaced in place (same post, version 2).
      const r2 = await queueReel({ version: 2 });
      expect(r2.postId).toBe(r.postId);
      expect(r2.replaced).toEqual([
        `reels/${spec.id}/v1-t/reel.mp4`,
        `reels/${spec.id}/v1-t/cover.png`,
      ]);
      expect((await post()).body.version).toBe(2);
      expect(
        Number((await q(`select count(*) n from social_posts`))[0].n),
      ).toBe(1);

      // Once the server has claimed it: refused, and the reels row untouched.
      await setPostSql(`status = 'creating'`);
      await expect(queueReel({ version: 3 })).rejects.toThrow(/creating/);
      expect((await reelRow()).version).toBe(2);
      await expect(reels.skipReelWeek(WEEK, "thin")).rejects.toThrow(
        /creating/,
      );
      await expect(reels.rescheduleReel(WEEK)).rejects.toThrow(/creating/);
      expect(await reels.stopReelPost(r.postId)).toBe(false);
    });

    it("records a thin week as a skip, which a later render may replace", async () => {
      await reels.skipReelWeek(WEEK, "only 4 events this weekend");
      let p = await post();
      expect(p.status).toBe("skipped");
      expect(p.reason).toBe("only 4 events this weekend");
      expect(p.body).toEqual({ skip: true, week: WEEK });
      expect(p.report.why).toBe("thin");
      // A second skip (the 2:37 pm run) is refused; the runner checks first.
      await expect(reels.skipReelWeek(WEEK, "again")).rejects.toThrow();
      await expect(reels.rescheduleReel(WEEK)).rejects.toThrow(/no reel/);
      await queueReel();
      p = await post();
      expect(p.status).toBe("queued");
      // No alert for a week that's decided.
      await social.runSocial(T1930, { fetchImpl });
      expect(alerts.filter((a) => /nothing for this/.test(a.subject))).toEqual(
        [],
      );
    });

    it("live: makes the container with music at the first run inside 30 minutes, publishes at 7:45, copies the post back, and never publishes twice", async () => {
      await settings.setReelsMode("live");
      await queueReel();
      // 7:15 is exactly 30 minutes out: not yet.
      await social.runSocial(T1915, { fetchImpl });
      expect(creates()).toHaveLength(0);

      await social.runSocial(T1930, { fetchImpl });
      expect(creates()).toHaveLength(1);
      const c = creates()[0].body;
      expect(c.get("media_type")).toBe("REELS");
      expect(c.get("share_to_feed")).toBe("true");
      expect(c.get("video_url")).toBe(
        `https://blob.test/reels/${spec.id}/v1-t/reel.mp4?sig=1`,
      );
      expect(c.get("cover_url")).toContain("cover.png");
      expect(c.get("caption")).toBe(spec.caption);
      expect(JSON.parse(c.get("audio_configuration")!)).toEqual({
        audio_id: "2222222222",
        audio_volume: 100,
        video_volume: 1,
      });
      expect(calls.find((x) => x.path === "ig_audio")).toBeDefined();
      let p = await post();
      expect(p.status).toBe("creating");
      expect(p.report.audio).toMatchObject({
        id: "2222222222",
        from: "search",
      });
      expect(p.report.tried).toEqual(["2222222222"]);
      expect(p.report.previous).toEqual([p.container_id]);

      await social.runSocial(T1945, { fetchImpl });
      expect(publishes()).toHaveLength(1);
      p = await post();
      expect(p.status).toBe("published");
      expect(p.ig_media_id).toBe("IGREEL1");
      const row = await reelRow();
      expect(row.status).toBe("posted");
      expect(row.ig_media_id).toBe("IGREEL1");
      expect(row.ig_permalink).toBe("https://www.instagram.com/reel/ABC123/");
      expect(new Date(row.ig_posted_at)).toEqual(
        new Date("2026-12-04T03:46:00Z"),
      );

      await social.runSocial(T2000, { fetchImpl });
      expect(publishes()).toHaveLength(1);
      expect(creates()).toHaveLength(1);
      expect(reelAlerts()).toEqual([]);
    });

    it("practice (stage, the default): a real container with music, waited to FINISHED, never published, no alert", async () => {
      expect(await settings.getReelsMode()).toBe("stage");
      await queueReel();
      await social.runSocial(T1930, { fetchImpl });
      expect(creates()).toHaveLength(1);
      const id = (await post()).container_id;
      state.set(id, "IN_PROGRESS");
      await social.runSocial(T1945, { fetchImpl });
      expect((await post()).status).toBe("creating");
      state.set(id, "FINISHED");
      await social.runSocial(T2000, { fetchImpl });
      const p = await post();
      expect(p.status).toBe("staged");
      expect(p.reason).toMatch(
        /Practice worked: Meta finished it with "Happy Days"/,
      );
      expect(p.report.staged.containerId).toBe(id);
      expect(publishes()).toHaveLength(0);
      expect((await reelRow()).status).toBe("ready");
      expect(reelAlerts()).toEqual([]);

      // Try again (after switching to live) sends it; the staged container
      // is asked first, and stays on record.
      await reels.retryReelPost(p.id, T2000);
      const again = await post();
      expect(again.status).toBe("queued");
      expect(again.container_id).toBeNull();
      expect(again.report.previous).toEqual([id]);
    });

    it("the Instagram dry run caps live at practice", async () => {
      await settings.setReelsMode("live");
      await q(`update news_settings set social_dry_run = true`);
      expect(await settings.getReelsMode()).toBe("stage");
      const st = await settings.reelsState();
      expect(st).toMatchObject({
        stored: "live",
        env: null,
        dryRun: true,
        effective: "stage",
      });
      await queueReel();
      await social.runSocial(T1930, { fetchImpl });
      await social.runSocial(T1945, { fetchImpl });
      expect((await post()).status).toBe("staged");
      expect(publishes()).toHaveLength(0);
    });

    it("REELS_MODE in the environment wins, and off leaves the post alone", async () => {
      await settings.setReelsMode("live");
      process.env.REELS_MODE = "off";
      expect(await settings.reelsState()).toMatchObject({
        stored: "live",
        env: "off",
        effective: "off",
      });
      await queueReel();
      await social.runSocial(T1930, { fetchImpl });
      expect(calls).toEqual([]);
      expect((await post()).status).toBe("queued");
      // Past its window, it's skipped quietly.
      await social.runSocial(TOO_LATE, { fetchImpl });
      const p = await post();
      expect(p.status).toBe("skipped");
      expect(p.report.why).toBe("off");
      expect(reelAlerts()).toEqual([]);
    });

    it("an ERROR with music makes it once more without; a second ERROR fails it", async () => {
      await settings.setReelsMode("live");
      await queueReel();
      await social.runSocial(T1930, { fetchImpl });
      const first = (await post()).container_id;
      state.set(first, "ERROR");
      await social.runSocial(T1945, { fetchImpl });
      expect(creates()).toHaveLength(2);
      expect(creates()[1].body.get("audio_configuration")).toBeNull();
      let p = await post();
      expect(p.status).toBe("creating");
      expect(p.container_id).not.toBe(first);
      expect(p.report.droppedAudio).toBe(true);
      expect(p.report.previous).toEqual([first, p.container_id]);
      state.set(p.container_id, "ERROR");
      await social.runSocial(T2000, { fetchImpl });
      p = await post();
      expect(p.status).toBe("failed");
      expect(publishes()).toHaveLength(0);
      expect(reelAlerts().at(-1)!.text).toMatch(/--auto --at now/);
      // The song still counts as used (the next reel won't pick it).
      expect(p.report.tried).toEqual(["2222222222"]);
    });

    it("posts with no music when the search fails, and says so", async () => {
      await settings.setReelsMode("live");
      audioFails = true;
      await queueReel();
      await social.runSocial(T1930, { fetchImpl });
      expect(creates()).toHaveLength(1);
      expect(creates()[0].body.get("audio_configuration")).toBeNull();
      const p = await post();
      expect(p.report.audio).toBeNull();
      expect(p.report.music).toMatch(/music search failed/);
    });

    it("doesn't use a song from the last 8 reels that had one (quiet weeks don't count)", async () => {
      await settings.setReelsMode("live");
      await q(`insert into social_posts (kind, slot_date, publish_at, origin, status, body, spec, report)
      values ('reel', '2026-10-01', '2026-10-02T02:45:00Z', 'mac', 'published', '{}', '{}',
        '{"errors":[],"warnings":[],"audio":{"id":"2222222222","title":"Happy Days","artist":"x","from":"search"}}')`);
      // Eight newer quiet weeks: they don't push it out of the 8.
      for (let i = 0; i < 8; i++)
        await q(`insert into social_posts (kind, slot_date, publish_at, origin, status, body, spec, report)
        values ('reel', '2026-11-${String(5 + i).padStart(2, "0")}', '2026-11-${String(6 + i).padStart(2, "0")}T03:45:00Z', 'mac', 'skipped', '{"skip":true}', '{}', '{"errors":[],"warnings":[],"why":"thin"}')`);
      await queueReel();
      await social.runSocial(T1930, { fetchImpl });
      // Happy Days was used; the remix is out; the allowlist's first goes.
      expect(
        JSON.parse(creates()[0].body.get("audio_configuration")!).audio_id,
      ).toBe("1912542116107236");
    });

    it("skips (and tells James, with the runbook) when an event changed", async () => {
      await settings.setReelsMode("live");
      await queueReel();
      const slug = spec.items[0].slug!;
      await q(
        `update kid_events set status = 'canceled' where slug = '${slug}'`,
      );
      await social.runSocial(T1930, { fetchImpl });
      const p = await post();
      expect(p.status).toBe("skipped");
      expect(p.reason).toMatch(/events changed/);
      expect(p.report.why).toBe("facts");
      expect(creates()).toHaveLength(0);
      const a = reelAlerts().find((x) => /skipped/.test(x.subject))!;
      expect(a.subject).toBe("Instagram reel for 2026-12-03: skipped");
      expect(a.text).toMatch(/pnpm reel:publish --auto --at now/);
    });

    it("loses the claim when the Mac replaced the post mid-run (the new one goes next run)", async () => {
      await settings.setReelsMode("live");
      await queueReel();
      onQuota = async () => {
        onQuota = null;
        await queueReel({ version: 2 });
      };
      const r = await social.runSocial(T1930, { fetchImpl });
      expect(r.notes.join(" ")).toMatch(/changed while this run read it/);
      expect(creates()).toHaveLength(0);
      expect((await post()).status).toBe("queued");
      await social.runSocial(T1945, { fetchImpl });
      expect(creates()).toHaveLength(1);
      expect(creates()[0].body.get("video_url")).toContain("/v2-t/");
    });

    it("settles a publish that crashed: PUBLISHED is out, copied back, never published again", async () => {
      await settings.setReelsMode("live");
      await queueReel();
      await setPostSql(
        `status = 'publishing', container_id = 'C77', report = '{"errors":[],"warnings":[],"previous":["C77"]}'`,
      );
      state.set("C77", "PUBLISHED");
      await social.runSocial(T2000, { fetchImpl });
      expect((await post()).status).toBe("published");
      expect(publishes()).toHaveLength(0);
      expect((await reelRow()).status).toBe("posted");
    });

    it("an unconfirmed publish is never resent", async () => {
      await settings.setReelsMode("live");
      await queueReel();
      await setPostSql(
        `status = 'publishing', container_id = 'C88', report = '{"errors":[],"warnings":[],"previous":["C88"]}'`,
      );
      unreadable.add("C88");
      await social.runSocial(T2000, { fetchImpl });
      expect((await post()).status).toBe("publishing"); // still asking
      await social.runSocial(TOO_LATE, { fetchImpl });
      const p = await post();
      expect(p.status).toBe("failed");
      expect(p.report.unconfirmed).toBe(true);
      expect(reelAlerts().at(-1)!.text).toMatch(
        /Check @bendplaypassport first. Don't resend./,
      );
      await expect(reels.rescheduleReel(WEEK)).rejects.toThrow(
        /may already be up/,
      );
      await expect(reels.retryReelPost(p.id)).rejects.toThrow(
        /may already be up/,
      );
      await expect(queueReel({ version: 2, publishAt: T2000 })).rejects.toThrow(
        /may already be up/,
      );
      expect(publishes()).toHaveLength(0);
    });

    it("asks earlier containers before making a new one: one that went out is the post", async () => {
      await settings.setReelsMode("live");
      await queueReel();
      // A failed try whose container, it turns out, went out after all.
      await setPostSql(
        `status = 'failed', report = '{"errors":[],"warnings":[],"previous":["C99"]}'`,
      );
      state.set("C99", "PUBLISHED");
      await reels.rescheduleReel(WEEK, T1930);
      await social.runSocial(T1930, { fetchImpl });
      expect(creates()).toHaveLength(0);
      expect((await post()).status).toBe("published");
      expect((await reelRow()).status).toBe("posted");
    });

    it("a creating reel past its window is skipped, with an alert", async () => {
      await settings.setReelsMode("live");
      await queueReel();
      await social.runSocial(T1930, { fetchImpl });
      state.set((await post()).container_id, "IN_PROGRESS");
      await social.runSocial(TOO_LATE, { fetchImpl });
      const p = await post();
      expect(p.status).toBe("skipped");
      expect(p.report.why).toBe("late");
      expect(reelAlerts().at(-1)!.subject).toMatch(/skipped/);
    });

    it("skips when Meta's daily limit is used up", async () => {
      await settings.setReelsMode("live");
      quota = 50;
      await queueReel();
      await social.runSocial(T1930, { fetchImpl });
      const p = await post();
      expect(p.status).toBe("skipped");
      expect(p.report.why).toBe("quota");
      expect(creates()).toHaveLength(0);
      expect(reelAlerts().at(-1)!.text).toMatch(/limit is used up/);
    });

    it("tells James when production has no Instagram token (never a quiet dry run)", async () => {
      await settings.setReelsMode("live");
      delete process.env.IG_ACCESS_TOKEN;
      await queueReel();
      await social.runSocial(T1930, { fetchImpl });
      const p = await post();
      expect(p.status).toBe("failed");
      expect(p.reason).toMatch(/IG_ACCESS_TOKEN/);
      expect(reelAlerts().at(-1)!.subject).toMatch(/not sent/);
      // Not production: a quiet dry run, as before.
      await setPostSql(`status = 'queued', reason = null`);
      process.env.VERCEL_ENV = "preview";
      alerts.length = 0;
      await social.runSocial(T1930, { fetchImpl });
      expect((await post()).status).toBe("dry_run");
      expect(reelAlerts()).toEqual([]);
    });

    it("a mode change while in flight: practice never publishes one that's publishing", async () => {
      await settings.setReelsMode("live");
      await queueReel();
      await setPostSql(
        `status = 'publishing', container_id = 'C55', report = '{"errors":[],"warnings":[],"previous":["C55"]}'`,
      );
      state.set("C55", "FINISHED");
      await settings.setReelsMode("stage");
      await social.runSocial(T2000, { fetchImpl });
      const p = await post();
      expect(p.status).toBe("failed");
      // Its publish may have gone through: never resent, no runbook.
      expect(p.report.unconfirmed).toBe(true);
      expect(publishes()).toHaveLength(0);
      expect(reelAlerts().at(-1)!.subject).toMatch(/not sent/);
      expect(reelAlerts().at(-1)!.text).toMatch(/Don't resend\.$/);
      expect(reelAlerts().at(-1)!.text).not.toMatch(/Try again|--at now/);
      // And creating, switched to practice: FINISHED is staged, not published.
      await setPostSql(
        `status = 'creating', container_id = 'C56', report = '{"errors":[],"warnings":[]}'`,
      );
      await social.runSocial(T2000, { fetchImpl });
      expect((await post()).status).toBe("staged");
      expect(publishes()).toHaveLength(0);
    });

    it("Thursday evening runs only the reel: other kinds wait for their own windows", async () => {
      await settings.setReelsMode("live");
      await q(`insert into social_posts (kind, slot_date, publish_at, origin, status, body, spec)
        values ('park_post', '2026-12-03', '2026-12-04T03:40:00Z', 'writer', 'queued', '{}', '{"kind":"park_post","slides":[],"facts":{"parks":[],"events":[],"venues":[],"issue":null}}')`);
      await queueReel();
      await social.runSocial(T1930, { fetchImpl });
      const other = (
        await q(`select status from social_posts where kind = 'park_post'`)
      )[0];
      expect(other.status).toBe("queued");
      expect(creates()).toHaveLength(1); // the reel's only
      expect(alerts.filter((a) => /teaser/.test(a.subject))).toEqual([]);
    });

    it("James's stop: only while queued", async () => {
      const r = await queueReel();
      expect(await reels.stopReelPost(r.postId)).toBe(true);
      const p = await post();
      expect(p.status).toBe("skipped");
      expect(p.report.why).toBe("james");
      expect(await reels.stopReelPost(r.postId)).toBe(false);
    });

    it("tells James on Thursday evening when the week has no reel post, and at 9:30 pm when one isn't out", async () => {
      await social.runSocial(new Date("2026-12-04T01:30:00Z"), { fetchImpl });
      expect(reelAlerts()).toEqual([]); // 5:30 pm: not yet
      await social.runSocial(new Date("2026-12-04T02:15:00Z"), { fetchImpl });
      expect(reelAlerts().map((a) => a.key)).toEqual([
        "social:reel-missing:2026-12-03",
      ]);
      alerts.length = 0;
      await queueReel();
      await social.runSocial(T1930, { fetchImpl });
      state.set((await post()).container_id, "IN_PROGRESS");
      await social.runSocial(new Date("2026-12-04T05:30:00Z"), { fetchImpl });
      expect(reelAlerts().map((a) => a.key)).toEqual([
        "social:reel-stuck:2026-12-03",
      ]);
    });
  },
);
