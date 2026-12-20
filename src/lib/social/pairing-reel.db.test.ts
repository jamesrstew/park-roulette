import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fixtureCarousel,
  fixtureRows,
  PAIRING_WEEK,
} from "@/lib/reels/__fixtures__/pairing-week";
import { pairingSource, pairingSpec } from "@/lib/reels/pairing";
import { parseSpec, type ReelSpec } from "@/lib/reels/spec";

/**
 * The pairing reel on the social publisher (docs/reels.md, "The pairing
 * reel"): it goes in its park pairings carousel's place on a Monday,
 * the carousel goes when it can't, and the two never both go. Against a
 * real (local) Postgres; opt-in with TEST_DATABASE_URL. Meta is a stub
 * that records every call; nothing reaches the real Instagram API.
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

type Call = { method: string; path: string; body: URLSearchParams; url: URL };
const calls: Call[] = [];
const state = new Map<string, string>();
/** Containers whose status can't be read (Meta errors). */
const unreadable = new Set<string>();
const meta = async (u: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(u));
  const path = url.pathname.replace(/^\/v\d+\.\d+\//, "");
  const body = new URLSearchParams(String(init?.body ?? ""));
  calls.push({ method: init?.method ?? "GET", path, body, url });
  if (path.endsWith("/content_publishing_limit"))
    return Response.json({ data: [{ quota_usage: 1 }] });
  if (path === "ig_audio")
    return Response.json({
      audio: [
        {
          audio_id: "3333333333",
          title: "Morning Walk",
          display_artist: "Giulio Cercato",
          duration_in_ms: 144000,
          audio_type: "music",
        },
      ],
    });
  // Business Discovery: the park operator's account, as registered.
  if (/business_discovery/.test(url.searchParams.get("fields") ?? ""))
    return Response.json({
      business_discovery: { id: "17841403154725905", username: "bendparks" },
    });
  if (path.endsWith("/media_publish"))
    return Response.json({ id: `IG${calls.length}` });
  if (path.endsWith("/media")) return Response.json({ id: `C${calls.length}` });
  if (/^IG\d+$/.test(path))
    return Response.json({
      permalink: "https://www.instagram.com/reel/PAIR1/",
      timestamp: "2026-12-15T03:46:00+0000",
    });
  if (/^C\d+$/.test(path))
    return unreadable.has(path)
      ? Response.json({ error: { message: "oops", code: 1 } }, { status: 500 })
      : Response.json({ status_code: state.get(path) ?? "FINISHED" });
  return new Response("no", { status: 404 });
};
const fetchImpl = meta as unknown as typeof fetch;

/** Monday, December 14, 2026, Pacific. */
const T1800 = new Date("2026-12-15T02:00:00Z");
const T1930 = new Date("2026-12-15T03:30:00Z");
const T1945 = new Date("2026-12-15T03:45:00Z");
const T2000 = new Date("2026-12-15T04:00:00Z");

const creates = () =>
  calls.filter((c) => c.method === "POST" && c.path.endsWith("/media"));
const reelCreates = () =>
  creates().filter((c) => c.body.get("media_type") === "REELS");
const carouselCreates = () =>
  creates().filter((c) => c.body.get("media_type") === "CAROUSEL");
const publishes = () => calls.filter((c) => c.path.endsWith("/media_publish"));

describe.skipIf(!local)(
  "the pairing reel on the publisher, against Postgres",
  () => {
    let social: typeof import("./store");
    let settings: typeof import("./settings");
    let reels: typeof import("@/lib/reels/store");
    let specHash: typeof import("@/lib/reels/publish").specHash;
    let q: (s: string) => Promise<Record<string, unknown>[]>;
    let carouselId = 0;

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
      delete process.env.SOCIAL_PUBLISH;
      delete process.env.REELS_MODE;
      process.env.IG_ACCESS_TOKEN = "test-token";
      process.env.VERCEL_ENV = "production";
      await q(
        "truncate social_posts, reels, news_settings, parks, pairing_pages, pairing_places restart identity cascade",
      );
      await q(
        `insert into news_settings (id, social_dry_run, reels_mode) values (1, false, 'live')`,
      );
      await q(`insert into parks (slug, name, city, lat, lng, approved_at, features) values
        ('farewell-bend-park-bend', 'Farewell Bend Park', 'Bend', 44.04112, -121.32568, now(), '{}'),
        ('al-moody-park-bend', 'Al Moody Park', 'Bend', 44.07216, -121.27835, now(), '{}'),
        ('compass-park-bend', 'Compass Park', 'Bend', 44.05912, -121.35105, now(), '{}'),
        ('canal-row-park-bend', 'Canal Row Park', 'Bend', 44.08105, -121.28212, now(), '{}')`);
      // The carousel the server made that morning.
      const c = fixtureCarousel();
      const media = c.spec.slides.map((_, i) => ({
        sha: `sha${i}`,
        ext: "jpg",
        role: "slide",
        width: 1080,
        height: 1350,
        alt: `slide ${i}`,
      }));
      const { db } = await import("@/db");
      const { socialPosts } = await import("@/db/schema");
      const [row] = await db
        .insert(socialPosts)
        .values({
          kind: "mashup",
          slotDate: c.slotDate,
          publishAt: T1945,
          origin: "code",
          status: "queued",
          body: c.spec.facts.mashup!,
          spec: c.spec,
          media,
          caption: c.spec.caption,
          report: { errors: [], warnings: [], cut: [] },
          createdAt: c.createdAt,
        })
        .returning({ id: socialPosts.id });
      carouselId = row.id;
    });

    /** The pairing reel, drafted from the carousel and handed in by the Mac. */
    function reelSpec(): ReelSpec {
      const parsed = parseSpec(
        pairingSpec({
          week: PAIRING_WEEK,
          ...pairingSource({ ...fixtureCarousel(), id: carouselId })!,
        }),
      );
      if (!parsed.ok) throw new Error(parsed.problems.join("; "));
      return parsed.spec;
    }
    async function queueReel(spec = reelSpec()) {
      return reels.upsertAutoReel({
        spec,
        week: PAIRING_WEEK,
        videoPath: `reels/${spec.id}/v1-t/reel.mp4`,
        coverPath: `reels/${spec.id}/v1-t/cover.png`,
        expectedVersion: null,
        keepFlagged: false,
        forcePosted: false,
        specHash: specHash(spec),
        seconds: 27.5,
      });
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    type Row = Record<string, any>;
    const reelPost = async () =>
      (await q(`select * from social_posts where kind = 'reel'`))[0] as Row;
    const carousel = async () =>
      (await q(`select * from social_posts where kind = 'mashup'`))[0] as Row;
    const run = async (now: Date) => {
      const r = await social.runSocial(now, { fetchImpl });
      if (process.env.DEBUG_RUN) console.log(JSON.stringify(r.notes));
      return r;
    };

    it("queues on the Monday, apart from the Thursday list reel", async () => {
      const r = await queueReel();
      const p = await reelPost();
      expect(p).toMatchObject({ id: r.postId, status: "queued" });
      expect(p.slot_date).toBe("2026-12-14");
      expect(new Date(p.publish_at)).toEqual(T1945);
      expect(await reels.reelPost(PAIRING_WEEK, "pairing")).toMatchObject({
        id: r.postId,
      });
      expect(await reels.reelPost(PAIRING_WEEK, "list")).toBeNull();
      // A thin list week on the same Monday is its own Thursday post.
      await reels.skipReelWeek(PAIRING_WEEK, "only 4 events");
      expect(
        (await q(`select slot_date from social_posts where kind = 'reel'`))
          .map((x) => String(x.slot_date))
          .sort(),
      ).toEqual(["2026-12-14", "2026-12-17"]);
      expect((await reels.pairingCarousel(PAIRING_WEEK))?.id).toBe(carouselId);
      // The queued carousel and its reel are one set in the rotation.
      expect(await social.mashupHistory("2026-12-30")).toHaveLength(1);
    });

    it("uses the trending song picked on the Mac, unless it's stale (December 15, 2026)", async () => {
      await queueReel();
      const week = PAIRING_WEEK;
      const pick = {
        id: "4444444444",
        title: "Rivers and Roads",
        artist: "The Head And The Heart",
        at: "2026-12-14T15:00:00Z",
      };
      expect(await reels.setReelPick(week, "pairing", pick)).toBe(true);
      await run(T1930);
      const c = reelCreates()[0].body;
      expect(JSON.parse(c.get("audio_configuration")!).audio_id).toBe(
        "4444444444",
      );
      const p = await reelPost();
      expect(p.report.audio).toMatchObject({
        id: "4444444444",
        from: "trending",
      });
      expect(p.report.music).toBe(
        "Trending: Rivers and Roads (The Head And The Heart), picked on the Mac.",
      );
      // Once it isn't queued, a pick isn't kept.
      expect(await reels.setReelPick(week, "pairing", pick)).toBe(false);
    });

    it("never keeps a pick on a queued post that already has its song", async () => {
      await queueReel();
      await q(
        `update social_posts set report = report || '{"audio": null}'::jsonb where kind = 'reel'`,
      );
      expect(
        await reels.setReelPick(PAIRING_WEEK, "pairing", {
          id: "4444444444",
          title: "T",
          artist: "A",
          at: "2026-12-14T15:00:00Z",
        }),
      ).toBe(false);
    });

    it("a trending song Meta won't take gives way to the week's search, not to silence", async () => {
      await queueReel();
      await reels.setReelPick(PAIRING_WEEK, "pairing", {
        id: "4444444444",
        title: "Rivers and Roads",
        artist: "The Head And The Heart",
        at: "2026-12-14T15:00:00Z",
      });
      await run(T1930);
      state.set((await reelPost()).container_id, "ERROR");
      await run(T1945);
      const creates = reelCreates();
      expect(creates).toHaveLength(2);
      expect(
        JSON.parse(creates[1].body.get("audio_configuration")!).audio_id,
      ).toBe("3333333333");
      const p = await reelPost();
      expect(p.report.droppedAudio).toBeUndefined();
      expect(p.report.tried).toContain("4444444444");
    });

    it("a stale pick gives way to the week's search", async () => {
      await queueReel();
      await reels.setReelPick(PAIRING_WEEK, "pairing", {
        id: "4444444444",
        title: "Old",
        artist: "Song",
        at: "2026-12-01T15:00:00Z",
      });
      await run(T1930);
      const c = reelCreates()[0].body;
      expect(JSON.parse(c.get("audio_configuration")!).audio_id).toBe(
        "3333333333",
      );
      expect((await reelPost()).report.music).toMatch(/^"jingle bell rock"/);
    });

    it(
      "goes in the carousel's place: the carousel waits, then is skipped, and only the reel publishes",
      { timeout: 30_000 },
      async () => {
        await queueReel();
        await run(T1930);
        expect(reelCreates()).toHaveLength(1);
        expect(carouselCreates()).toHaveLength(0);
        const c = reelCreates()[0].body;
        // Its tags were asked again, and the caption keeps them.
        expect(c.get("caption")).toContain("On this list: @bendparks");
        expect(c.get("caption")).toContain("Link in bio.");
        expect(JSON.parse(c.get("audio_configuration")!).audio_id).toBe(
          "3333333333",
        );
        expect((await carousel()).status).toBe("queued");
        const p = await reelPost();
        expect(p.status).toBe("creating");
        expect(p.report.music).toMatch(/^"jingle bell rock"/);

        await run(T1945);
        expect(publishes()).toHaveLength(1);
        expect((await reelPost()).status).toBe("published");
        const k = await carousel();
        expect(k.status).toBe("skipped");
        expect(k.reason).toBe("The pairing reel went out in its place.");

        await run(T2000);
        expect(publishes()).toHaveLength(1);
        expect(carouselCreates()).toHaveLength(0);
        expect(alerts.filter((a) => /pairing/i.test(a.subject))).toEqual([]);

        // Its pairing page is born from the reel, and the history and the
        // cooldown count it (the skipped carousel doesn't double it).
        const pages = await q(`select slug, post_id from pairing_pages`);
        expect(pages).toHaveLength(1);
        expect(pages[0].post_id).toBe(p.id);
        expect(String(pages[0].slug)).toMatch(/^coffee/);
        const history = await social.mashupHistory("2026-12-30");
        expect(history).toEqual([
          {
            slotDate: "2026-12-14",
            theme: "coffee",
            cycle: 1,
            placeIds: fixtureRows().map((r) => r.placeId),
          },
        ]);
        expect([...(await social.coolingParks("2026-12-30"))].sort()).toEqual([
          "al-moody-park-bend",
          "canal-row-park-bend",
          "compass-park-bend",
          "farewell-bend-park-bend",
        ]);
      },
    );

    it("a carousel only made after the Mac's last run: the 6 pm alert says so, not that the Mac failed", async () => {
      await q(
        `update social_posts set created_at = '2026-12-14T19:00:00Z' where kind = 'mashup'`,
      );
      await run(T1800);
      const told = alerts.find((a) => /none this week/.test(a.subject));
      expect(told?.text).toMatch(
        /only made at 11:00 am, after the Mac's last pairing run/,
      );
    });

    it("no reel handed in: James hears at 6 pm, and the carousel goes as before", async () => {
      await run(T1800);
      expect(alerts.map((a) => a.subject)).toContain(
        "Instagram pairing reel: none this week, the carousel goes",
      );
      await run(T1930);
      expect(carouselCreates()).toHaveLength(1);
      expect((await carousel()).status).toBe("creating");
    });

    it("a closed park skips the reel and its carousel both, and James hears no carousel goes", async () => {
      await queueReel();
      await q(
        `update parks set status = 'closed' where slug = 'compass-park-bend'`,
      );
      await run(T1930);
      const p = await reelPost();
      expect(p.status).toBe("skipped");
      expect(p.report.why).toBe("facts");
      expect(reelCreates()).toHaveLength(0);
      const told = alerts.find((a) => /pairing reel skipped/.test(a.subject));
      expect(told?.text).toMatch(/compass-park-bend/);
      // The carousel has the same park: it can't go either, and the alert
      // says so (no promise of a fallback, no runbook).
      expect(told?.text).toMatch(/carousel won't go in its place/);
      expect(told?.text).not.toMatch(/Try again/);
      expect(carouselCreates()).toHaveLength(0);
      expect((await carousel()).status).toBe("skipped");
    });

    it("a carousel redrawn since (an event changed) skips the reel; the carousel goes", async () => {
      await queueReel();
      // The redraw dropped a pair.
      const fewer = fixtureCarousel(fixtureRows().slice(0, 3)).spec;
      await q(
        `update social_posts set spec = '${JSON.stringify(fewer).replace(/'/g, "''")}'::jsonb where kind = 'mashup'`,
      );
      await run(T1930);
      expect((await reelPost()).status).toBe("skipped");
      expect((await reelPost()).reason).toMatch(/pairs changed/);
      expect(carouselCreates()).toHaveLength(1);
    });

    it("a reel Meta can't process fails, and the carousel goes in its place", async () => {
      await queueReel();
      await run(T1930);
      const id = (await reelPost()).container_id;
      state.set(id, "ERROR");
      await run(T1945);
      // Made again without music, which errors too.
      state.set((await reelPost()).container_id, "ERROR");
      await run(T2000);
      expect((await reelPost()).status).toBe("failed");
      // Reels go first in a run: the carousel goes in this same one.
      expect(carouselCreates()).toHaveLength(1);
      expect(publishes()).toHaveLength(0);
      expect(
        alerts.find((a) => /pairing reel failed/.test(a.subject))?.text,
      ).toMatch(/carousel goes out in its place/);
      // Never sent again from /admin: its carousel went.
      await expect(reels.retryReelPost((await reelPost()).id)).rejects.toThrow(
        /isn't sent again/,
      );
    });

    it("reels leave Live while it's going up: unconfirmed (it may be up), and the carousel stays home", async () => {
      await queueReel();
      await run(T1930);
      // Its publish was claimed, and then reels went to Practice.
      await q(
        `update social_posts set status = 'publishing' where kind = 'reel'`,
      );
      await settings.setReelsMode("stage");
      await run(T1945);
      const p = await reelPost();
      expect(p.status).toBe("failed");
      expect(p.report.unconfirmed).toBe(true);
      expect(carouselCreates()).toHaveLength(0);
      expect((await carousel()).status).toBe("skipped");
      expect((await carousel()).reason).toMatch(/may be up/);
      // The alert and the publisher agree: the carousel stays home.
      const told = alerts.find((a) => /pairing reel not sent/.test(a.subject));
      expect(told?.text).toMatch(
        /The carousel stays home because the reel may be up\. Check @bendplaypassport\./,
      );
      expect(told?.text).not.toMatch(/goes out in its place|no pairings/);
      // It may be up: the rotation and the cooldown count it, and so does
      // the Thursday Wheel Pick's one-park-a-week rule.
      expect(await social.mashupHistory("2026-12-30")).toHaveLength(1);
      const { recentInstagramParks } = await import("@/lib/news/data");
      expect([...(await recentInstagramParks("2026-12-17"))].sort()).toEqual([
        "al-moody-park-bend",
        "canal-row-park-bend",
        "compass-park-bend",
        "farewell-bend-park-bend",
      ]);
      expect(await social.coolingParks("2026-12-30")).toContain(
        "compass-park-bend",
      );
    });

    it("at the give-up time, a container that went out after all is settled as out, and the carousel stays home", async () => {
      await queueReel();
      await run(T1930);
      const id = (await reelPost()).container_id;
      state.set(id, "IN_PROGRESS");
      await run(T1945);
      // Its publish's answer was lost: Meta says it's out.
      state.set(id, "PUBLISHED");
      await settings.setReelsMode("off");
      await run(new Date("2026-12-15T04:30:00Z"));
      expect((await reelPost()).status).toBe("published");
      expect(carouselCreates()).toHaveLength(0);
      expect((await carousel()).status).toBe("skipped");
    });

    it("a publish that never answered may be up: the carousel never goes", async () => {
      await queueReel();
      await q(
        `update social_posts set status = 'failed', report = '{"errors":[],"warnings":[],"unconfirmed":true}'::jsonb where kind = 'reel'`,
      );
      await run(T1930);
      expect(carouselCreates()).toHaveLength(0);
      expect((await carousel()).status).toBe("skipped");
    });

    it("with reels off the carousel goes, and the reel is left alone", async () => {
      await settings.setReelsMode("off");
      await queueReel();
      await run(T1930);
      expect(carouselCreates()).toHaveLength(1);
      expect(reelCreates()).toHaveLength(0);
      expect((await reelPost()).status).toBe("queued");
      // Switched back on after the carousel went: the reel gives way.
      await settings.setReelsMode("live");
      await run(T1945);
      const p = await reelPost();
      expect(p.status).toBe("skipped");
      expect(p.report.why).toBe("carousel");
      expect(reelCreates()).toHaveLength(0);
      // James hears the carousel went, not that the week has no pairings.
      const told = alerts.find((a) => /pairing reel skipped/.test(a.subject));
      expect(told?.text).toMatch(/carousel went \(or is going\) out/);
      expect(told?.text).not.toMatch(/no pairings/);
    });

    it("James's Don't post this one on the reel keeps the carousel home too", async () => {
      const r = await queueReel();
      expect(await reels.stopReelPost(r.postId)).toBe(true);
      await run(T1930);
      expect(creates()).toHaveLength(0);
      const k = await carousel();
      expect(k.status).toBe("skipped");
      expect(k.reason).toMatch(/James said not this week's pairings/);
    });

    it("a container that can't be read at the give-up time waits, and the carousel waits with it", async () => {
      await queueReel();
      await run(T1930);
      const id = (await reelPost()).container_id;
      unreadable.add(id);
      await run(new Date("2026-12-15T04:30:00Z"));
      expect((await reelPost()).status).toBe("creating");
      expect(carouselCreates()).toHaveLength(0);
      expect((await carousel()).status).toBe("queued");
    });

    it("still unreadable 2 hours on (the last run, exactly 9:45 pm): unconfirmed, the carousel stays home, and James hears it may be up", async () => {
      await queueReel();
      await run(T1930);
      unreadable.add((await reelPost()).container_id);
      await run(new Date("2026-12-15T05:45:00Z"));
      const p = await reelPost();
      expect(p.status).toBe("failed");
      expect(p.report.unconfirmed).toBe(true);
      expect(carouselCreates()).toHaveLength(0);
      expect((await carousel()).status).toBe("skipped");
      const told = alerts.find((a) => /unconfirmed/.test(a.subject));
      expect(told?.text).toMatch(/It may be up: check @bendplaypassport first/);
      expect(told?.text).toMatch(
        /The carousel stays home because the reel may be up/,
      );
      expect(told?.text).not.toMatch(/no pairings|Try again/);
    });

    it("at the give-up time, an earlier container that went out is the post: settled, and the carousel stays home", async () => {
      await queueReel();
      await run(T1930);
      const id = (await reelPost()).container_id;
      state.set(id, "IN_PROGRESS");
      // An earlier try's container (its answer lost) is out.
      state.set("C900", "PUBLISHED");
      await q(
        `update social_posts set report = jsonb_set(report, '{previous}', '["C900"]'::jsonb || (report -> 'previous')) where kind = 'reel'`,
      );
      await run(new Date("2026-12-15T04:30:00Z"));
      expect((await reelPost()).status).toBe("published");
      expect(carouselCreates()).toHaveLength(0);
      expect((await carousel()).status).toBe("skipped");
      expect(
        alerts.find((a) => /published \(no media id\)/.test(a.subject)),
      ).toBeDefined();
    });

    it("a fresh render never brings back a pairing reel that gave way, nor goes now", async () => {
      const r = await queueReel();
      await q(
        `update social_posts set status = 'skipped', report = '{"errors":[],"warnings":[],"why":"carousel"}' where kind = 'reel'`,
      );
      await expect(queueReel()).rejects.toThrow(
        /replaced only while it's queued/,
      );
      await expect(
        reels.upsertAutoReel({
          spec: reelSpec(),
          week: PAIRING_WEEK,
          videoPath: "reels/x/v.mp4",
          coverPath: "reels/x/c.png",
          expectedVersion: 1,
          keepFlagged: false,
          forcePosted: false,
          specHash: specHash(reelSpec()),
          seconds: 23,
          publishAt: new Date(),
        }),
      ).rejects.toThrow(/isn't sent again/);
      expect((await reelPost()).id).toBe(r.postId);
      expect((await reelPost()).status).toBe("skipped");
    });

    it("practice: the reel stages, then the carousel goes", async () => {
      await settings.setReelsMode("stage");
      await queueReel();
      await run(T1930);
      expect(reelCreates()).toHaveLength(1);
      expect(carouselCreates()).toHaveLength(0);
      await run(T1945);
      expect((await reelPost()).status).toBe("staged");
      // Staged (reels go first): the carousel's container is made in the
      // same run, and it publishes at the next (the reel never does).
      expect(carouselCreates()).toHaveLength(1);
      expect(publishes()).toHaveLength(0);
      await run(T2000);
      expect(publishes()).toHaveLength(1);
      expect((await carousel()).status).toBe("published");
      expect((await reelPost()).status).toBe("staged");
    });

    it("a container Meta never finishes: given up 40 minutes past its time, and the carousel publishes", async () => {
      await queueReel();
      await run(T1930);
      const id = (await reelPost()).container_id;
      state.set(id, "IN_PROGRESS");
      await run(T1945);
      await run(T2000);
      await run(new Date("2026-12-15T04:15:00Z"));
      expect((await reelPost()).status).toBe("creating");
      expect(carouselCreates()).toHaveLength(0);
      // 8:30 pm: past the give-up time. Skipped, and the carousel goes.
      await run(new Date("2026-12-15T04:30:00Z"));
      const p = await reelPost();
      expect(p.status).toBe("skipped");
      expect(p.report.why).toBe("late");
      expect(carouselCreates()).toHaveLength(1);
      expect(
        alerts.find((a) => /pairing reel skipped/.test(a.subject))?.text,
      ).toMatch(/carousel goes out in its place/);
      // Meta finishing it later never publishes it.
      state.set(id, "FINISHED");
      await run(new Date("2026-12-15T04:45:00Z"));
      expect(publishes()).toHaveLength(1);
      expect((await carousel()).status).toBe("published");
      expect((await reelPost()).status).toBe("skipped");
    });

    it("reels turned Off while the reel is being made: it's skipped, and the carousel goes", async () => {
      await queueReel();
      await run(T1930);
      expect((await reelPost()).status).toBe("creating");
      await settings.setReelsMode("off");
      await run(T1945);
      const p = await reelPost();
      expect(p.status).toBe("skipped");
      expect(p.report.why).toBe("off");
      expect(carouselCreates()).toHaveLength(1);
      expect(publishes()).toHaveLength(0);
    });

    it("refuses a stale spec at the server: names read over 30 days ago", async () => {
      const spec = reelSpec();
      spec.pairing!.source.namesAt = "2026-11-10T13:00:00.000Z";
      await queueReel(spec);
      await run(T1930);
      const p = await reelPost();
      expect(p.status).toBe("skipped");
      expect(p.reason).toMatch(/over 30 days ago/);
      expect(carouselCreates()).toHaveLength(1);
    });
  },
);
